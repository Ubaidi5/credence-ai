import { webFetch } from "./platform";

const decode = (s: string) => {
  const t = document.createElement("textarea");
  t.innerHTML = s;
  return t.value;
};

export interface PageText {
  url: string;
  title: string;
  text: string;
}

const DROP = "script,style,noscript,svg,iframe,nav,header,footer,aside,form,button,[role=navigation],[aria-hidden=true],.ad,.ads,.cookie,.newsletter";

/** Readable text of a page: main content only, no menus or scripts. */
export async function readPage(url: string): Promise<PageText> {
  const page = await webFetch(url);
  if (page.status >= 400) throw new Error(`The page returned error ${page.status}.`);
  if (!/html|text\/plain|json|xml/i.test(page.contentType) && page.contentType) {
    throw new Error(`Can't read this kind of file (${page.contentType.split(";")[0]}).`);
  }
  if (/text\/plain|json/i.test(page.contentType)) {
    return { url: page.finalUrl, title: url, text: page.body.slice(0, 40_000) };
  }
  const doc = new DOMParser().parseFromString(page.body, "text/html");
  const title = doc.querySelector("meta[property='og:title']")?.getAttribute("content") || doc.title || url;
  doc.querySelectorAll(DROP).forEach((n) => n.remove());
  const root =
    doc.querySelector("article") ??
    doc.querySelector("main") ??
    doc.querySelector("[role=main]") ??
    doc.querySelector("#content, .content, #main") ??
    doc.body;
  const blocks = [...(root?.querySelectorAll("h1,h2,h3,h4,p,li,pre,blockquote,td,th,dt,dd") ?? [])]
    .map((el) => {
      const t = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!t) return "";
      if (/^H[1-4]$/.test(el.tagName)) return `\n## ${t}`;
      if (el.tagName === "LI") return `- ${t}`;
      return t;
    })
    .filter((t) => t.length > 1);
  // Drop exact duplicates (nested lists repeat text).
  const seen = new Set<string>();
  const text = blocks.filter((b) => (seen.has(b) ? false : (seen.add(b), true))).join("\n");
  return { url: page.finalUrl, title: decode(title.trim()), text: text || (root?.textContent ?? "").replace(/\s+/g, " ").trim() };
}

/** Picks the paragraphs that best match the question, in page order, within `maxChars`. */
export function relevantExcerpt(text: string, query: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const terms = query
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);
  const paras = text.split("\n").filter((p) => p.trim());
  const scored = paras.map((p, i) => {
    const low = p.toLowerCase();
    const hits = terms.reduce((n, t) => n + (low.includes(t) ? 1 : 0), 0);
    // Early paragraphs usually hold the summary.
    return { i, p, score: hits * 2 + (i < 5 ? 1.5 : 0) + Math.min(p.length, 400) / 400 };
  });
  const picked = new Set<number>();
  let used = 0;
  for (const s of [...scored].sort((a, b) => b.score - a.score)) {
    if (used + s.p.length > maxChars) continue;
    picked.add(s.i);
    used += s.p.length + 1;
  }
  return scored
    .filter((s) => picked.has(s.i))
    .map((s) => s.p)
    .join("\n");
}
