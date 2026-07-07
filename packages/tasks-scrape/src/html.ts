import type { ExtractResult } from "./types.js";

// Minimal, dependency-free HTML extraction. This is deliberately NOT a full DOM
// parser — it strips tags with regex and collapses whitespace, which is enough to
// hand readable text to an LLM. For JS-rendered pages or precise DOM queries, swap
// in a Firecrawl/Browserbase-backed ScrapePort. Kept pure so it unit-tests cleanly.

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;|&lt;|&gt;|&quot;|&#39;|&apos;|&nbsp;/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)));
}

function stripElement(html: string, tag: string): string {
  return html.replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, "gi"), " ");
}

function resolveUrl(href: string, base?: string): string {
  if (!base) return href;
  try {
    return new URL(href, base).toString();
  } catch {
    return href;
  }
}

/** Contents of the first <title> tag, decoded and trimmed. */
export function extractTitle(html: string): string {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1]!).trim() : "";
}

/**
 * Absolute hrefs from <a> tags, de-duplicated. Skips in-page anchors and
 * javascript:/mailto: links; resolves relative hrefs against `baseUrl`.
 */
export function extractLinks(html: string, baseUrl?: string): string[] {
  const out = new Set<string>();
  const re = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const href = m[1]!.trim();
    if (href === "" || /^(javascript:|mailto:|tel:|#)/i.test(href)) continue;
    out.add(resolveUrl(href, baseUrl));
  }
  return [...out];
}

/** Strip script/style/tags to visible text, decode entities, collapse whitespace. */
export function htmlToText(html: string): string {
  let s = html;
  s = stripElement(s, "script");
  s = stripElement(s, "style");
  s = stripElement(s, "noscript");
  s = stripElement(s, "title"); // extracted separately; keep it out of body text
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|section|article|h[1-6]|li|tr|blockquote)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  s = s.replace(/[^\S\n]+/g, " "); // collapse runs of spaces/tabs, keep newlines
  s = s.replace(/\n{3,}/g, "\n\n"); // cap consecutive blank lines
  return s
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
}

/** Title + visible text + links from a page's HTML. */
export function extract(html: string, baseUrl?: string): ExtractResult {
  return {
    title: extractTitle(html),
    text: htmlToText(html),
    links: extractLinks(html, baseUrl),
  };
}
