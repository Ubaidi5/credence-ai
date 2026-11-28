import { bing, duckduckgoBrowser, google } from "./providers/browser";
import { bingNews, brave, duckduckgoHtml, tavily, wikipedia } from "./providers/http";
import type { EngineId, HelperId, ProviderId, SearchProvider } from "./types";

/** DuckDuckGo: real page in the hidden browser first, the old HTML page if that fails. */
const duckduckgo: SearchProvider = {
  ...duckduckgoBrowser,
  async search(query, ctx) {
    const r = await duckduckgoBrowser.search(query, ctx);
    if (r.ok || r.reason === "skipped" || r.reason === "captcha") return r;
    const html = await duckduckgoHtml(query, ctx.limit);
    return html.ok ? html : r;
  },
};

export const ENGINES: Record<EngineId, SearchProvider> = { google, bing, duckduckgo, tavily, brave };
export const HELPERS: Record<HelperId, SearchProvider> = { "bing-news": bingNews, wikipedia };

/** Default order: best free results first, key-based ones last (used only when a key is added). */
export const DEFAULT_ENGINE_ORDER: EngineId[] = ["google", "bing", "duckduckgo", "tavily", "brave"];

export const ENGINE_INFO: Record<EngineId, { label: string; hint: string; key?: "tavilyKey" | "braveKey" }> = {
  google: { label: "Google", hint: "Best results. Free, runs in a hidden browser window." },
  bing: { label: "Bing", hint: "Very good results. Free, runs in a hidden browser window." },
  duckduckgo: { label: "DuckDuckGo", hint: "Free. Used when Google and Bing are busy." },
  tavily: { label: "Tavily", hint: "Needs a free key (1,000 searches a month, no card).", key: "tavilyKey" },
  brave: { label: "Brave Search API", hint: "Needs a Brave API key.", key: "braveKey" },
};

export const providerLabel = (id: ProviderId) => (id in ENGINES ? ENGINES[id as EngineId].label : HELPERS[id as HelperId].label);
