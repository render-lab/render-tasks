import type { ExtractResult, PageMetadata } from "./types.js";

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

/** Drop all tags from a fragment and decode entities — used for inline markdown text. */
function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Convert HTML to clean markdown. Deliberately minimal (regex, not a DOM parser):
 * headings become `#`, list items `-`, `<strong>/<em>` map to markdown emphasis, and
 * `<a>` links become `[text](href)`. Good enough as RAG/agent input, not a perfect
 * converter. `baseUrl` resolves relative link hrefs to absolute ones.
 */
export function htmlToMarkdown(html: string, baseUrl?: string): string {
  let s = html;
  s = stripElement(s, "script");
  s = stripElement(s, "style");
  s = stripElement(s, "noscript");
  s = stripElement(s, "title"); // extracted separately
  for (let level = 1; level <= 6; level++) {
    const hashes = "#".repeat(level);
    s = s.replace(
      new RegExp(`<h${level}\\b[^>]*>([\\s\\S]*?)</h${level}>`, "gi"),
      (_m, inner: string) => `\n\n${hashes} ${stripTags(inner)}\n\n`,
    );
  }
  s = s.replace(
    /<li\b[^>]*>([\s\S]*?)<\/li>/gi,
    (_m, inner: string) => `\n- ${stripTags(inner)}`,
  );
  s = s.replace(
    /<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi,
    (_m, _tag: string, inner: string) => {
      const text = stripTags(inner);
      return text ? `**${text}**` : "";
    },
  );
  s = s.replace(
    /<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi,
    (_m, _tag: string, inner: string) => {
      const text = stripTags(inner);
      return text ? `*${text}*` : "";
    },
  );
  s = s.replace(
    /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_m, href: string, inner: string) => {
      const text = stripTags(inner);
      return text ? `[${text}](${resolveUrl(href.trim(), baseUrl)})` : "";
    },
  );
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|section|article|blockquote|tr|ul|ol)>/gi, "\n\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  s = s.replace(/[^\S\n]+/g, " "); // collapse spaces/tabs, keep newlines
  return s
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n") // cap consecutive blank lines
    .trim();
}

/** Parse `key="value"`/`key='value'` attribute pairs from a single tag, keyed lowercase. */
function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) {
    attrs[m[1]!.toLowerCase()] = m[3] ?? m[4] ?? "";
  }
  return attrs;
}

/** content of the first <meta> whose `attr` (name|property) equals `value`. */
function metaContent(html: string, attr: "name" | "property", value: string): string | undefined {
  const re = /<meta\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = parseAttrs(m[0]);
    if ((attrs[attr] ?? "").toLowerCase() === value && attrs.content !== undefined) {
      return decodeEntities(attrs.content).trim();
    }
  }
  return undefined;
}

/** href of the first <link> whose rel equals `rel`. */
function linkHref(html: string, rel: string): string | undefined {
  const re = /<link\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = parseAttrs(m[0]);
    if ((attrs.rel ?? "").toLowerCase() === rel && attrs.href) {
      return decodeEntities(attrs.href).trim();
    }
  }
  return undefined;
}

/**
 * Parse document metadata: <title>, <meta name="description">, OpenGraph og:title /
 * og:image, and <link rel="canonical">. Optional fields are omitted when absent.
 */
export function extractMetadata(html: string): PageMetadata {
  const meta: PageMetadata = {
    title: extractTitle(html),
    description: metaContent(html, "name", "description") ?? "",
  };
  const ogTitle = metaContent(html, "property", "og:title");
  const ogImage = metaContent(html, "property", "og:image");
  const canonical = linkHref(html, "canonical");
  if (ogTitle) meta.ogTitle = ogTitle;
  if (ogImage) meta.ogImage = ogImage;
  if (canonical) meta.canonical = canonical;
  return meta;
}

/**
 * Parse the `<loc>` entries out of a sitemap.xml (works for both `<urlset>` and
 * `<sitemapindex>` documents). Entries are entity-decoded and trimmed.
 */
export function parseSitemap(xml: string): string[] {
  const out: string[] = [];
  const re = /<loc>\s*([\s\S]*?)\s*<\/loc>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const url = decodeEntities(m[1]!.trim());
    if (url) out.push(url);
  }
  return out;
}
