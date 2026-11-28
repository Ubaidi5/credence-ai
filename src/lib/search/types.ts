import type { Settings } from "../settings";

/** Main engines, tried one after another in the user's order. */
export type EngineId = "google" | "bing" | "duckduckgo" | "tavily" | "brave";
/** Extra sources added next to the main engine when the query fits them. */
export type HelperId = "bing-news" | "wikipedia";
export type ProviderId = EngineId | HelperId;

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
  /** Short date (YYYY-MM-DD) when the source gives one, e.g. news. */
  date?: string;
  /** Which provider found it. */
  source: ProviderId;
}

/** Why a provider gave nothing. The coordinator decides what to do next from this. */
export type FailReason =
  | "captcha" // the engine wants a human check
  | "rate_limit" // too many requests
  | "no_key" // needs an API key the user has not added
  | "unavailable" // not possible here (e.g. browser preview)
  | "network" // timeout, offline, server error
  | "skipped"; // the user skipped the CAPTCHA

export type ProviderResult =
  | { ok: true; hits: SearchHit[]; answer?: string }
  | { ok: false; reason: FailReason; detail?: string };

export interface ProviderContext {
  settings: Settings;
  /** May the provider show a window for the user (CAPTCHA)? Only the coordinator sets this. */
  interactive: boolean;
  limit: number;
}

/** The one contract every search source follows. */
export interface SearchProvider {
  id: ProviderId;
  label: string;
  /** Can it run right now (key present, desktop app)? */
  available: (settings: Settings) => boolean;
  /** True for engines that can show a CAPTCHA window. */
  canAskUser?: boolean;
  search: (query: string, ctx: ProviderContext) => Promise<ProviderResult>;
}

export interface QueryIntent {
  /** Needs recent information: news, prices, weather, "today", "latest". */
  fresh: boolean;
  /** A plain fact question: who/what is, kaun hai. */
  factual: boolean;
}

export interface SearchOutcome {
  hits: SearchHit[];
  /** A direct answer box from the engine (Google AI Overview), if any. */
  answer?: string;
  intent: QueryIntent;
  /** Providers that returned results, in order. */
  used: ProviderId[];
  failures: { id: ProviderId; reason: FailReason; detail?: string }[];
  cached: boolean;
}
