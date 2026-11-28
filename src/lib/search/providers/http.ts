import { isTauri, webFetch, type WebPage } from "../../platform";
import { shortDate, stripTags } from "../merge";
import type { ProviderResult, SearchHit, SearchProvider } from "../types";

const decode = (s: string) => {
  const t = document.createElement("textarea");
  t.innerHTML = s;
  return t.value;
};

function statusFail(page: WebPage, what: string): ProviderResult | null {
  if (page.status === 429) return { ok: false, reason: "rate_limit", detail: `${what} said: too many requests.` };
  if (page.status === 401 || page.status === 403) return { ok: false, reason: "no_key", detail: `${what} refused the key (${page.status}).` };
  if (page.status >= 400) return { ok: false, reason: "network", detail: `${what} returned ${page.status}.` };
  return null;
}

async function get(url: string, opts?: Parameters<typeof webFetch>[1]): Promise<WebPage | ProviderResult> {
  try {
    return await webFetch(url, opts);
  } catch (e) {
    return { ok: false, reason: "network", detail: String(e) };
  }
}
const isFail = (x: WebPage | ProviderResult): x is ProviderResult => "ok" in x;

// ---- Bing News RSS: fresh news with dates, no key ----

function bingNewsLink(link: string): string {
  try {
    const u = new URL(link);
    return u.searchParams.get("url") ?? link;
  } catch {
    return link;
  }
}

export const bingNews: SearchProvider = {
  id: "bing-news",
  label: "Bing News",
  available: () => isTauri(),
  async search(query, ctx) {
    const page = await get(`https://www.bing.com/news/search?format=rss&setlang=en&q=${encodeURIComponent(query)}`);
    if (isFail(page)) return page;
    const bad = statusFail(page, "Bing News");
    if (bad) return bad;
    const doc = new DOMParser().parseFromString(page.body, "text/xml");
    const hits: SearchHit[] = [...doc.querySelectorAll("item")]
      .map((item) => ({
        title: stripTags(item.querySelector("title")?.textContent ?? ""),
        url: bingNewsLink(item.querySelector("link")?.textContent?.trim() ?? ""),
        snippet: stripTags(decode(item.querySelector("description")?.textContent ?? "")),
        date: shortDate(item.querySelector("pubDate")?.textContent ?? undefined),
        source: "bing-news" as const,
      }))
      .filter((h) => h.url.startsWith("http"))
      .slice(0, Math.min(ctx.limit, 4));
    return { ok: true, hits };
  },
};

// ---- Wikipedia: facts, official API ----

const WIKI_UA: [string, string] = ["User-Agent", "CredenceAI/0.1 (desktop assistant; contact via GitHub Ubaidi5/credence-ai)"];

export const wikipedia: SearchProvider = {
  id: "wikipedia",
  label: "Wikipedia",
  available: () => isTauri(),
  async search(query) {
    const page = await get(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=2&srsearch=${encodeURIComponent(query)}`,
      { headers: [WIKI_UA] },
    );
    if (isFail(page)) return page;
    const bad = statusFail(page, "Wikipedia");
    if (bad) return bad;
    try {
      const data = JSON.parse(page.body) as { query?: { search?: { title: string; snippet: string }[] } };
      const hits = (data.query?.search ?? []).map((r) => ({
        title: `${r.title} - Wikipedia`,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}`,
        snippet: stripTags(decode(r.snippet)),
        source: "wikipedia" as const,
      }));
      return { ok: true, hits };
    } catch {
      return { ok: false, reason: "network", detail: "Wikipedia sent something unexpected." };
    }
  },
};

// ---- Tavily: optional free key (1,000 searches a month) ----

export const tavily: SearchProvider = {
  id: "tavily",
  label: "Tavily",
  available: (s) => isTauri() && !!s.tavilyKey.trim(),
  async search(query, ctx) {
    const key = ctx.settings.tavilyKey.trim();
    if (!key) return { ok: false, reason: "no_key" };
    const page = await get("https://api.tavily.com/search", {
      json: { query, max_results: ctx.limit, search_depth: "basic", include_answer: true },
      headers: [["Authorization", `Bearer ${key}`]],
    });
    if (isFail(page)) return page;
    const bad = statusFail(page, "Tavily");
    if (bad) return bad;
    try {
      const data = JSON.parse(page.body) as {
        answer?: string;
        results?: { title: string; url: string; content: string; published_date?: string }[];
      };
      return {
        ok: true,
        answer: data.answer || undefined,
        hits: (data.results ?? []).map((r) => ({
          title: r.title,
          url: r.url,
          snippet: r.content.slice(0, 500),
          date: shortDate(r.published_date),
          source: "tavily" as const,
        })),
      };
    } catch {
      return { ok: false, reason: "network", detail: "Tavily sent something unexpected." };
    }
  },
};

// ---- Brave Search API: optional key ----

export const brave: SearchProvider = {
  id: "brave",
  label: "Brave Search API",
  available: (s) => isTauri() && !!s.braveKey.trim(),
  async search(query, ctx) {
    const key = ctx.settings.braveKey.trim();
    if (!key) return { ok: false, reason: "no_key" };
    const page = await get(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${ctx.limit}`, {
      headers: [
        ["Accept", "application/json"],
        ["X-Subscription-Token", key],
      ],
    });
    if (isFail(page)) return page;
    const bad = statusFail(page, "Brave");
    if (bad) return bad;
    try {
      const data = JSON.parse(page.body) as { web?: { results?: { title: string; url: string; description?: string; age?: string }[] } };
      return {
        ok: true,
        hits: (data.web?.results ?? []).map((r) => ({
          title: stripTags(r.title),
          url: r.url,
          snippet: decode(stripTags(r.description ?? "")),
          source: "brave" as const,
        })),
      };
    } catch {
      return { ok: false, reason: "network", detail: "Brave sent something unexpected." };
    }
  },
};

// ---- DuckDuckGo HTML page: old method, kept as a last fallback ----

function ddgTarget(href: string): string {
  try {
    const u = new URL(href, "https://duckduckgo.com");
    const real = u.searchParams.get("uddg");
    return real ? decodeURIComponent(real) : u.href;
  } catch {
    return href;
  }
}

export async function duckduckgoHtml(query: string, limit: number): Promise<ProviderResult> {
  const page = await get("https://html.duckduckgo.com/html/", { form: [["q", query], ["kl", "wt-wt"]] });
  if (isFail(page)) return page;
  // 202 = DuckDuckGo's "are you a bot" page.
  if (page.status === 202 || /bots use DuckDuckGo|anomaly/i.test(page.body.slice(0, 20_000))) return { ok: false, reason: "captcha" };
  const bad = statusFail(page, "DuckDuckGo");
  if (bad) return bad;
  const doc = new DOMParser().parseFromString(page.body, "text/html");
  const hits: SearchHit[] = [...doc.querySelectorAll(".result")]
    .filter((r) => !r.classList.contains("result--ad"))
    .map((r) => {
      const a = r.querySelector<HTMLAnchorElement>("a.result__a");
      return {
        title: decode(a?.textContent?.trim() ?? ""),
        url: ddgTarget(a?.getAttribute("href") ?? ""),
        snippet: decode(r.querySelector(".result__snippet")?.textContent?.trim() ?? ""),
        source: "duckduckgo" as const,
      };
    })
    .filter((r) => r.url.startsWith("http") && !r.url.includes("duckduckgo.com/y.js"))
    .slice(0, limit);
  return { ok: true, hits };
}
