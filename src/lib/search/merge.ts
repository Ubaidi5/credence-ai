import type { SearchHit } from "./types";

/** Same page = same key: no www, no tracking parameters, no #hash or trailing slash. */
export function urlKey(url: string): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref$|ved$|sa$)/i.test(k)) u.searchParams.delete(k);
    }
    const path = u.pathname.replace(/\/+$/, "");
    const qs = u.searchParams.toString();
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${path}${qs ? `?${qs}` : ""}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

/** Joins lists in the given order, drops duplicates and junk, keeps `limit`. */
export function mergeHits(lists: SearchHit[][], limit: number): SearchHit[] {
  const seen = new Set<string>();
  const out: SearchHit[] = [];
  for (const list of lists) {
    for (const h of list) {
      if (!/^https?:\/\//.test(h.url) || !h.title.trim()) continue;
      const key = urlKey(h.url);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...h, title: h.title.trim(), snippet: h.snippet.trim() });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export const stripTags = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** "Fri, 27 Nov 2026 14:13:00 GMT" or ISO → "2026-11-27". */
export function shortDate(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}
