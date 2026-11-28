import type { QueryIntent } from "./types";

// Plain keyword rules (English + Roman Urdu). No model involved, so they work the same
// with a 1.7B model as with a large one.

const FRESH_WORDS =
  /\b(today'?s?|tonight|tomorrow|yesterday|right now|currently|current|latest|recent(ly)?|breaking|news|headlines?|this (week|month|year)|live|prices?|rates?|cost|scores?|weather|forecast|temperature|stock|shares?|index|exchange rate|election|results?|release date|launched|aaj|aj|abhi|kal|parso|taza|tazah|khabar|khabrein|khabren|qeemat|keemat|qimat|mausam|mosam|halaat|halat)\b/i;

/** Words that, on their own, mean the answer must come from the web right now. */
const MUST_SEARCH =
  /\b(prices?|qeemat|keemat|qimat|(dollar|gold|petrol|diesel|exchange|currency) rates?|rates? (today|aaj)|weather|mausam|mosam|forecast|news|khabar|khabrein|khabren|headlines|latest|breaking|scores?|live score|stock price|share price|election results?|today'?s|aaj ki|aaj ka|aaj ke)\b/i;

const FACTUAL =
  /(^|\s)(who|what|when|where|which) (is|was|are|were|did)\b|\b(kaun|kon) (hai|he|hain|tha|thi|thy|the)\b|\b(kya|kia) (hai|he|hain|tha)\b|\b(capital|population|founder|ceo|president|prime minister|meaning|definition) of\b|\b(born|founded|invented|discovered)\b/i;

/** What kind of search this is. */
export function classifyQuery(query: string, now = new Date()): QueryIntent {
  const year = now.getFullYear();
  const years = [...query.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
  const recentYear = years.some((y) => y >= year - 1);
  return { fresh: FRESH_WORDS.test(query) || recentYear, factual: FACTUAL.test(query) };
}

/**
 * True when a chat message clearly needs fresh facts from the web (prices, weather, news…).
 * The app then searches first, even if a small model would have answered from memory.
 */
export function needsFreshInfo(text: string, now = new Date()): boolean {
  const t = text.trim();
  if (t.length < 4 || t.length > 400) return false;
  // Code, files, or "write me" requests: leave them to the model.
  if (/```|\b(code|function|script|essay|poem|story|email|translate|tarjuma)\b/i.test(t)) return false;
  if (MUST_SEARCH.test(t)) return true;
  const year = now.getFullYear();
  return [...t.matchAll(/\b(20\d{2})\b/g)].some((m) => Number(m[1]) >= year);
}
