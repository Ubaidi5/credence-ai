import { invoke, isTauri } from "../../platform";
import type { EngineId, ProviderResult, SearchProvider } from "../types";

interface BrowserResult {
  status: "ok" | "captcha" | "skipped" | "timeout" | "error";
  hits: { title: string; url: string; snippet: string }[];
  answer?: string | null;
  detail?: string | null;
}

/** How long the user gets to solve a CAPTCHA before Credence moves on. */
export const CAPTCHA_WAIT_MS = 90_000;

/** Runs the engine's normal results page in Credence's hidden browser window (Rust side). */
export async function browserSearch(engine: "google" | "bing" | "duckduckgo", query: string, interactive: boolean): Promise<ProviderResult> {
  if (!isTauri()) return { ok: false, reason: "unavailable", detail: "Needs the desktop app." };
  let r: BrowserResult;
  try {
    r = await invoke<BrowserResult>("browser_search", { engine, query, interactive, timeoutMs: CAPTCHA_WAIT_MS });
  } catch (e) {
    return { ok: false, reason: "network", detail: String(e) };
  }
  switch (r.status) {
    case "ok":
      return {
        ok: true,
        hits: r.hits.map((h) => ({ ...h, source: engine })),
        answer: r.answer ?? undefined,
      };
    case "captcha":
      return { ok: false, reason: "captcha", detail: r.detail ?? undefined };
    case "skipped":
      return { ok: false, reason: "skipped" };
    default:
      return { ok: false, reason: "network", detail: r.detail ?? undefined };
  }
}

const browserEngine = (id: "google" | "bing" | "duckduckgo", label: string): SearchProvider => ({
  id,
  label,
  canAskUser: true,
  available: () => isTauri(),
  search: (query, ctx) => browserSearch(id, query, ctx.interactive),
});

export const google = browserEngine("google", "Google");
export const bing = browserEngine("bing", "Bing");
export const duckduckgoBrowser = browserEngine("duckduckgo", "DuckDuckGo");

export const isBrowserEngine = (id: EngineId) => id === "google" || id === "bing" || id === "duckduckgo";
