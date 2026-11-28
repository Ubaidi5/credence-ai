import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { engineOrder, resetSearchState, searchWeb, type Deps } from "./coordinator";
import { classifyQuery, needsFreshInfo } from "./intent";
import { mergeHits, urlKey } from "./merge";
import type { EngineId, HelperId, ProviderResult, SearchProvider } from "./types";

const NOW = new Date("2026-11-28T12:00:00Z");

function fake(id: EngineId | HelperId, results: ProviderResult[] | ((interactive: boolean) => ProviderResult), opts: Partial<SearchProvider> = {}) {
  const calls: { query: string; interactive: boolean }[] = [];
  let i = 0;
  const p: SearchProvider = {
    id,
    label: id,
    available: () => true,
    async search(query, ctx) {
      calls.push({ query, interactive: ctx.interactive });
      if (typeof results === "function") return results(ctx.interactive);
      return results[Math.min(i++, results.length - 1)];
    },
    ...opts,
  };
  return { p, calls };
}

const hits = (source: EngineId | HelperId, n: number, prefix = source): ProviderResult => ({
  ok: true,
  hits: Array.from({ length: n }, (_, k) => ({ title: `${prefix} ${k}`, url: `https://${prefix}.example/${k}`, snippet: "s", source })),
});
const captcha: ProviderResult = { ok: false, reason: "captcha" };

function deps(engines: Partial<Record<EngineId, SearchProvider>>, helpers: Partial<Record<HelperId, SearchProvider>> = {}, now = NOW.getTime()): Deps {
  const off = (id: EngineId | HelperId): SearchProvider => ({ id, label: id, available: () => false, search: async () => captcha });
  return {
    engines: { google: off("google"), bing: off("bing"), duckduckgo: off("duckduckgo"), tavily: off("tavily"), brave: off("brave"), ...engines },
    helpers: { "bing-news": off("bing-news"), wikipedia: off("wikipedia"), ...helpers },
    now: () => now,
  };
}

const settings = (patch: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...patch });

beforeEach(() => resetSearchState());

describe("classifyQuery", () => {
  it("spots fresh questions in English and Roman Urdu", () => {
    expect(classifyQuery("Pakistan petrol price today", NOW).fresh).toBe(true);
    expect(classifyQuery("aaj karachi ka mausam", NOW).fresh).toBe(true);
    expect(classifyQuery("best laptops 2026", NOW).fresh).toBe(true);
    expect(classifyQuery("python asyncio gather vs wait", NOW).fresh).toBe(false);
  });
  it("spots fact questions", () => {
    expect(classifyQuery("who is the prime minister of pakistan", NOW).factual).toBe(true);
    expect(classifyQuery("pakistan ka prime minister kaun hai", NOW).factual).toBe(true);
    expect(classifyQuery("tauri 2 updater setup", NOW).factual).toBe(false);
  });
});

describe("needsFreshInfo", () => {
  it("searches by itself for prices, weather and news", () => {
    expect(needsFreshInfo("iPhone 17 ki qeemat kya hai?", NOW)).toBe(true);
    expect(needsFreshInfo("Karachi weather tomorrow", NOW)).toBe(true);
    expect(needsFreshInfo("latest AI news", NOW)).toBe(true);
  });
  it("leaves normal chat and writing alone", () => {
    expect(needsFreshInfo("hello, kaise ho?", NOW)).toBe(false);
    expect(needsFreshInfo("write a poem about the latest rain", NOW)).toBe(false);
    expect(needsFreshInfo("explain recursion", NOW)).toBe(false);
  });
});

describe("merge", () => {
  it("treats www, tracking params and trailing slash as the same page", () => {
    expect(urlKey("https://www.a.com/x/?utm_source=z")).toBe(urlKey("https://a.com/x"));
  });
  it("drops duplicates and keeps the limit", () => {
    const a = { title: "A", url: "https://a.com/", snippet: "", source: "google" as const };
    const b = { title: "B", url: "https://b.com", snippet: "", source: "bing" as const };
    expect(mergeHits([[a, b], [{ ...a, url: "https://www.a.com" }]], 5)).toHaveLength(2);
    expect(mergeHits([[a, b]], 1)).toHaveLength(1);
  });
});

describe("engineOrder", () => {
  it("keeps the user's order, adds new engines, removes turned-off ones", () => {
    const s = settings({ searchEngines: ["bing", "google"], searchOff: ["duckduckgo"] });
    expect(engineOrder(s)).toEqual(["bing", "google", "tavily", "brave"]);
  });
});

describe("searchWeb", () => {
  it("uses the first engine when it has enough results", async () => {
    const g = fake("google", [hits("google", 6)]);
    const b = fake("bing", [hits("bing", 6)]);
    const out = await searchWeb("tauri updater", settings(), { deps: deps({ google: g.p, bing: b.p }) });
    expect(out.used).toEqual(["google"]);
    expect(b.calls).toHaveLength(0);
    expect(out.hits).toHaveLength(6);
  });

  it("moves to the next engine on a CAPTCHA without bothering the user", async () => {
    const g = fake("google", [captcha]);
    const b = fake("bing", [hits("bing", 5)]);
    const out = await searchWeb("tauri updater", settings(), { deps: deps({ google: g.p, bing: b.p }) });
    expect(out.used).toEqual(["bing"]);
    expect(g.calls.every((c) => !c.interactive)).toBe(true);
    expect(out.failures).toEqual([{ id: "google", reason: "captcha", detail: undefined }]);
  });

  it("rests a blocked engine for the next searches", async () => {
    const g = fake("google", [captcha, hits("google", 5)]);
    const b = fake("bing", [hits("bing", 5)]);
    const d = deps({ google: g.p, bing: b.p });
    await searchWeb("first", settings(), { deps: d });
    await searchWeb("second", settings(), { deps: d });
    expect(g.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(2);
  });

  it("asks the user to solve a CAPTCHA only when nothing else worked", async () => {
    const g = fake("google", (interactive) => (interactive ? hits("google", 5) : captcha), { canAskUser: true });
    const b = fake("bing", [captcha], { canAskUser: true });
    const out = await searchWeb("q", settings(), { deps: deps({ google: g.p, bing: b.p }) });
    expect(g.calls.map((c) => c.interactive)).toEqual([false, true]);
    expect(out.used).toEqual(["google"]);
  });

  it("does not show the CAPTCHA window when the user turned it off", async () => {
    const g = fake("google", [captcha], { canAskUser: true });
    const out = await searchWeb("q", settings({ searchShowCaptcha: false }), { deps: deps({ google: g.p }) });
    expect(g.calls).toHaveLength(1);
    expect(out.hits).toHaveLength(0);
  });

  it("puts fresh news first for news questions", async () => {
    const g = fake("google", [hits("google", 5)]);
    const n = fake("bing-news", [hits("bing-news", 4)]);
    const w = fake("wikipedia", [hits("wikipedia", 2)]);
    const out = await searchWeb("petrol price today", settings(), { deps: deps({ google: g.p }, { "bing-news": n.p, wikipedia: w.p }) });
    expect(out.hits.slice(0, 3).every((h) => h.source === "bing-news")).toBe(true);
    expect(w.calls).toHaveLength(0);
    expect(out.hits).toHaveLength(6);
  });

  it("adds Wikipedia for fact questions", async () => {
    const g = fake("google", [hits("google", 5)]);
    const w = fake("wikipedia", [hits("wikipedia", 2)]);
    const out = await searchWeb("who is the prime minister of pakistan", settings(), { deps: deps({ google: g.p }, { wikipedia: w.p }) });
    expect(out.hits[0].source).toBe("wikipedia");
  });

  it("skips engines the user turned off or that have no key", async () => {
    const g = fake("google", [hits("google", 5)]);
    const t = fake("tavily", [hits("tavily", 5)], { available: (s) => !!s.tavilyKey });
    const out = await searchWeb("q", settings({ searchEngines: ["tavily", "google"], searchOff: [] }), { deps: deps({ google: g.p, tavily: t.p }) });
    expect(out.used).toEqual(["google"]);
    expect(t.calls).toHaveLength(0);
  });

  it("answers the same query from cache", async () => {
    const g = fake("google", [hits("google", 5)]);
    const d = deps({ google: g.p });
    await searchWeb("same", settings(), { deps: d });
    const again = await searchWeb("  Same ", settings(), { deps: d });
    expect(again.cached).toBe(true);
    expect(g.calls).toHaveLength(1);
  });
});
