import type { Settings } from "../settings";
import { classifyQuery } from "./intent";
import { mergeHits } from "./merge";
import { DEFAULT_ENGINE_ORDER, ENGINES, HELPERS } from "./registry";
import type { EngineId, FailReason, HelperId, ProviderResult, SearchHit, SearchOutcome, SearchProvider } from "./types";

// The coordinator decides everything with plain rules: which engines, in which order, when to
// move on, when to ask the user. The model only says "search this".

/** Stop trying more engines once we have this many results. */
const ENOUGH = 4;
/** An engine that showed a CAPTCHA or rate limit is skipped for this long. */
const REST_MS = 10 * 60_000;
const CACHE_MS = 10 * 60_000;
/** Per-engine time limit when the user is not involved. */
const QUIET_TIMEOUT_MS = 25_000;
/** When the user is solving a CAPTCHA (the Rust side has its own 90 s limit). */
const ASK_TIMEOUT_MS = 100_000;

export interface Deps {
  engines: Record<EngineId, SearchProvider>;
  helpers: Record<HelperId, SearchProvider>;
  now: () => number;
}

const defaultDeps: Deps = { engines: ENGINES, helpers: HELPERS, now: () => Date.now() };

const cache = new Map<string, { at: number; outcome: SearchOutcome }>();
const restUntil = new Map<string, number>();

/** For tests. */
export function resetSearchState() {
  cache.clear();
  restUntil.clear();
}

function timed(p: Promise<ProviderResult>, ms: number): Promise<ProviderResult> {
  return Promise.race([
    p.catch((e: unknown): ProviderResult => ({ ok: false, reason: "network", detail: String(e) })),
    new Promise<ProviderResult>((res) => setTimeout(() => res({ ok: false, reason: "network", detail: "timed out" }), ms)),
  ]);
}

/** The user's engine order, with new engines added at the end and turned-off ones removed. */
export function engineOrder(settings: Settings): EngineId[] {
  const known = settings.searchEngines.filter((id): id is EngineId => id in ENGINES);
  const all = [...new Set([...known, ...DEFAULT_ENGINE_ORDER])];
  return all.filter((id) => !settings.searchOff.includes(id));
}

const isBlock = (r: FailReason) => r === "captcha" || r === "rate_limit";

export async function searchWeb(query: string, settings: Settings, opts: { limit?: number; deps?: Deps } = {}): Promise<SearchOutcome> {
  const deps = opts.deps ?? defaultDeps;
  const limit = opts.limit ?? 6;
  const q = query.trim().replace(/\s+/g, " ");
  const key = `${q.toLowerCase()}|${limit}`;
  const now = deps.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return { ...hit.outcome, cached: true };

  const intent = classifyQuery(q, new Date(now));
  const failures: SearchOutcome["failures"] = [];
  const used: SearchOutcome["used"] = [];
  const pctx = { settings, interactive: false, limit };

  // Helpers run next to the main engines (plain HTTP, they don't block anything).
  const helperJobs: { id: HelperId; job: Promise<ProviderResult> }[] = [];
  const addHelper = (id: HelperId) => {
    const p = deps.helpers[id];
    if (p.available(settings)) helperJobs.push({ id, job: timed(p.search(q, pctx), QUIET_TIMEOUT_MS) });
  };
  if (intent.fresh && settings.searchNews) addHelper("bing-news");
  if (intent.factual && settings.searchWikipedia) addHelper("wikipedia");

  // Main engines, one after another.
  const order = engineOrder(settings)
    .map((id) => deps.engines[id])
    .filter((p) => p.available(settings));
  const awake = order.filter((p) => (restUntil.get(p.id) ?? 0) <= now);
  const chain = awake.length ? awake : order; // all resting: try anyway rather than give nothing

  const main: SearchHit[][] = [];
  let answer: string | undefined;
  let count = 0;
  const blocked: SearchProvider[] = [];

  const take = (p: SearchProvider, r: ProviderResult) => {
    if (r.ok) {
      restUntil.delete(p.id);
      if (r.hits.length) {
        main.push(r.hits);
        used.push(p.id);
        count += r.hits.length;
      }
      answer ??= r.answer;
    } else {
      failures.push({ id: p.id, reason: r.reason, detail: r.detail });
      if (isBlock(r.reason)) {
        restUntil.set(p.id, deps.now() + REST_MS);
        if (p.canAskUser && r.reason === "captcha") blocked.push(p);
      }
    }
  };

  for (const p of chain) {
    if (count >= ENOUGH) break;
    take(p, await timed(p.search(q, pctx), QUIET_TIMEOUT_MS));
  }

  // Nothing at all and an engine wants a CAPTCHA: let the user solve it once (if allowed).
  if (count === 0 && blocked.length && settings.searchShowCaptcha) {
    const p = blocked[0];
    const r = await timed(p.search(q, { ...pctx, interactive: true }), ASK_TIMEOUT_MS);
    take(p, r);
  }

  const helpers = await Promise.all(helperJobs.map(async (h) => ({ id: h.id, r: await h.job })));
  const news = helpers.find((h) => h.id === "bing-news");
  const wiki = helpers.find((h) => h.id === "wikipedia");
  for (const h of helpers) {
    if (h.r.ok && h.r.hits.length) used.push(h.id);
    if (!h.r.ok) failures.push({ id: h.id, reason: h.r.reason, detail: h.r.detail });
  }
  const list = (h?: { r: ProviderResult }, n = 99) => (h?.r.ok ? h.r.hits.slice(0, n) : []);

  // Order: for news questions the newest articles first; for facts Wikipedia's top page first.
  const lists = [list(news, 3), list(wiki, 1), ...main, list(wiki)];
  const outcome: SearchOutcome = { hits: mergeHits(lists, limit), answer, intent, used, failures, cached: false };
  if (outcome.hits.length) cache.set(key, { at: deps.now(), outcome });
  return outcome;
}
