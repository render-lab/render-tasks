import type { RawBlock } from "./client.js";

/** A Notion block payload for blocks.children.append / pages.create children. */
export type NotionBlock = { object: "block"; type: string } & Record<string, unknown>;

/** Notion caps each rich_text element's content at 2000 characters. */
export const MAX_RICH_TEXT_LENGTH = 2000;

/** Notion caps children per append/create request at 100 blocks. */
export const MAX_BLOCKS_PER_REQUEST = 100;

/** Split an array of blocks into request-sized chunks (Notion caps at 100). */
export function chunkBlocks<T>(items: T[], size: number = MAX_BLOCKS_PER_REQUEST): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** Extract plain text from a Notion rich_text array. */
export function richTextToPlain(
  rich: Array<{ plain_text?: string; text?: { content?: string } }>,
): string {
  return (rich ?? []).map((r) => r.plain_text ?? r.text?.content ?? "").join("");
}

// ---------------------------------------------------------------------------
// Rich text (inline markdown <-> Notion rich_text)
// ---------------------------------------------------------------------------

interface Annotations {
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  code?: boolean;
}

/** One writable Notion rich_text element. */
export interface NotionRichText {
  type: "text";
  text: { content: string; link?: { url: string } };
  annotations?: Annotations;
}

/** The rich_text shape we read back off the Notion API. */
interface RichTextRead {
  plain_text?: string;
  href?: string | null;
  text?: { content?: string; link?: { url?: string } | null };
  annotations?: Annotations;
}

function cleanAnnotations(style: Annotations): Annotations | undefined {
  const out: Annotations = {};
  if (style.bold) out.bold = true;
  if (style.italic) out.italic = true;
  if (style.strikethrough) out.strikethrough = true;
  if (style.code) out.code = true;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Turn one styled text run into rich_text elements, splitting content longer
 * than Notion's 2000-char element cap into multiple elements with the same
 * annotations/link.
 */
function styledItems(content: string, style: Annotations, link?: string): NotionRichText[] {
  const items: NotionRichText[] = [];
  for (let i = 0; i < content.length; i += MAX_RICH_TEXT_LENGTH) {
    const text: NotionRichText["text"] = { content: content.slice(i, i + MAX_RICH_TEXT_LENGTH) };
    if (link) text.link = { url: link };
    const item: NotionRichText = { type: "text", text };
    const annotations = cleanAnnotations(style);
    if (annotations) item.annotations = annotations;
    items.push(item);
  }
  return items;
}

/** Find `delim` at or after `from`, skipping backslash-escaped characters. */
function findDelimiter(src: string, delim: string, from: number): number {
  for (let i = from; i <= src.length - delim.length; i++) {
    if (src[i] === "\\") {
      i++; // skip the escaped character
      continue;
    }
    if (src.startsWith(delim, i)) return i;
  }
  return -1;
}

const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

/**
 * CommonMark forbids intraword emphasis with `_` (unlike `*`): an opener may
 * not follow a word character and a closer may not precede one, so
 * `NOT_ON_PAGE` and `sampled_full_read` stay literal while `_em_` still works.
 */
function underscoreCanOpen(src: string, at: number): boolean {
  return !isWordChar(src[at - 1]);
}

/**
 * Closing `_`/`__` for an opener at `from - delim.length`, honouring the
 * word-boundary rule and, for `__`, the same longest-run preference as
 * `findRunDelimiter`. Returns -1 when no boundary-respecting closer exists.
 */
function findUnderscoreCloser(src: string, delim: string, from: number): number {
  let end = findDelimiter(src, delim, from);
  while (end >= 0) {
    let last = end;
    while (src[last + delim.length] === "_") last++;
    const closesAtBoundary = !isWordChar(src[last + delim.length]) &&
      !/\s/.test(src[end - 1] ?? "");
    if (closesAtBoundary) return delim.length === 2 ? last : end;
    end = findDelimiter(src, delim, last + delim.length);
  }
  return -1;
}

/**
 * Find a closing two-char delimiter, preferring the END of a longer run of the
 * same character so `**bold *both***` leaves the middle `*` for the inner
 * italic span instead of swallowing it.
 */
function findRunDelimiter(src: string, delim: string, from: number): number {
  let end = findDelimiter(src, delim, from);
  if (end < 0) return end;
  while (src[end + delim.length] === delim[0]) end++;
  return end;
}

/** Try to parse `[text](url)` starting at `src[at] === "["`. */
function parseLink(src: string, at: number): { text: string; url: string; end: number } | null {
  let depth = 1;
  let i = at + 1;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === "\\") i++;
    else if (ch === "[") depth++;
    else if (ch === "]") depth--;
    i++;
  }
  if (depth !== 0 || src[i] !== "(") return null;
  const close = src.indexOf(")", i + 1);
  if (close < 0) return null;
  return { text: src.slice(at + 1, i - 1), url: src.slice(i + 1, close).trim(), end: close + 1 };
}

/**
 * Parse inline markdown into Notion rich_text elements: `**bold**`/`__bold__`,
 * `*italic*`/`_italic_`, `` `code` ``, `~~strikethrough~~`, and `[links](url)`.
 * Styles nest (e.g. a bold span inside a link keeps both). Backslash-escaped
 * characters are emitted literally with no formatting meaning.
 */
export function inlineToRichText(
  src: string,
  style: Annotations = {},
  link?: string,
): NotionRichText[] {
  const out: NotionRichText[] = [];
  let plain = "";
  const flush = () => {
    if (plain) {
      out.push(...styledItems(plain, style, link));
      plain = "";
    }
  };

  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === "\\" && i + 1 < src.length) {
      plain += src[i + 1];
      i += 2;
      continue;
    }
    if (ch === "`") {
      const end = src.indexOf("`", i + 1);
      if (end > i) {
        flush();
        // Inline code is opaque: no nested formatting inside the backticks.
        out.push(...styledItems(src.slice(i + 1, end), { ...style, code: true }, link));
        i = end + 1;
        continue;
      }
    }
    if (src.startsWith("~~", i)) {
      const end = findRunDelimiter(src, "~~", i + 2);
      if (end > i + 2) {
        flush();
        out.push(...inlineToRichText(src.slice(i + 2, end), { ...style, strikethrough: true }, link));
        i = end + 2;
        continue;
      }
    }
    if (src.startsWith("**", i) ||
        (src.startsWith("__", i) && underscoreCanOpen(src, i))) {
      const delim = src.slice(i, i + 2);
      const end = delim === "__"
        ? findUnderscoreCloser(src, delim, i + 2)
        : findRunDelimiter(src, delim, i + 2);
      if (end > i + 2) {
        flush();
        out.push(...inlineToRichText(src.slice(i + 2, end), { ...style, bold: true }, link));
        i = end + 2;
        continue;
      }
    }
    if (ch === "*" || (ch === "_" && underscoreCanOpen(src, i))) {
      const end = ch === "_"
        ? findUnderscoreCloser(src, ch, i + 1)
        : findDelimiter(src, ch, i + 1);
      if (end > i + 1) {
        flush();
        out.push(...inlineToRichText(src.slice(i + 1, end), { ...style, italic: true }, link));
        i = end + 1;
        continue;
      }
    }
    if (ch === "[") {
      const parsed = parseLink(src, i);
      if (parsed && parsed.url) {
        flush();
        out.push(...inlineToRichText(parsed.text, style, parsed.url));
        i = parsed.end;
        continue;
      }
    }
    plain += ch;
    i++;
  }
  flush();
  return out;
}

/**
 * Render a Notion rich_text array back to inline markdown, restoring bold,
 * italic, strikethrough, inline code, and links. Adjacent elements with the
 * same styling are merged first (undoing the 2000-char element splits).
 */
export function richTextToMarkdown(rich: RichTextRead[]): string {
  interface Segment {
    content: string;
    ann: Required<Annotations>;
    url: string;
  }
  const segments: Segment[] = [];
  for (const r of rich ?? []) {
    const content = r.plain_text ?? r.text?.content ?? "";
    if (!content) continue;
    const ann = {
      bold: Boolean(r.annotations?.bold),
      italic: Boolean(r.annotations?.italic),
      strikethrough: Boolean(r.annotations?.strikethrough),
      code: Boolean(r.annotations?.code),
    };
    const url = r.text?.link?.url ?? r.href ?? "";
    const last = segments[segments.length - 1];
    if (
      last &&
      last.url === url &&
      last.ann.bold === ann.bold &&
      last.ann.italic === ann.italic &&
      last.ann.strikethrough === ann.strikethrough &&
      last.ann.code === ann.code
    ) {
      last.content += content;
    } else {
      segments.push({ content, ann, url });
    }
  }
  const wrap = (seg: Segment): string => {
    let s = seg.content;
    if (seg.ann.code) s = "`" + s + "`";
    if (seg.ann.strikethrough) s = `~~${s}~~`;
    if (seg.ann.italic) s = `*${s}*`;
    if (seg.ann.bold) s = `**${s}**`;
    return s;
  };

  // Consecutive segments sharing a URL render as one link around styled runs.
  const parts: string[] = [];
  let i = 0;
  while (i < segments.length) {
    const url = segments[i]!.url;
    if (url) {
      let inner = "";
      while (i < segments.length && segments[i]!.url === url) {
        inner += wrap(segments[i]!);
        i++;
      }
      parts.push(`[${inner}](${url})`);
    } else {
      parts.push(wrap(segments[i]!));
      i++;
    }
  }
  return parts.join("");
}

// ---------------------------------------------------------------------------
// Code block languages
// ---------------------------------------------------------------------------

/** Languages Notion's code block accepts (subset of the API's enum). */
const NOTION_LANGUAGES = new Set([
  "abap", "arduino", "bash", "basic", "c", "clojure", "coffeescript", "c++", "c#",
  "css", "dart", "diff", "docker", "elixir", "elm", "erlang", "flow", "fortran",
  "f#", "gherkin", "glsl", "go", "graphql", "groovy", "haskell", "html", "java",
  "javascript", "json", "julia", "kotlin", "latex", "less", "lisp", "livescript",
  "lua", "makefile", "markdown", "markup", "matlab", "mermaid", "nix",
  "objective-c", "ocaml", "pascal", "perl", "php", "plain text", "powershell",
  "prolog", "protobuf", "python", "r", "reason", "ruby", "rust", "sass", "scala",
  "scheme", "scss", "shell", "sql", "swift", "typescript", "vb.net", "verilog",
  "vhdl", "visual basic", "webassembly", "xml", "yaml",
]);

/** Common fence tags -> Notion language names. */
const LANGUAGE_ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  rb: "ruby",
  golang: "go",
  rs: "rust",
  yml: "yaml",
  sh: "shell",
  zsh: "shell",
  cpp: "c++",
  cs: "c#",
  csharp: "c#",
  kt: "kotlin",
  objc: "objective-c",
  dockerfile: "docker",
  md: "markdown",
  tex: "latex",
  ps1: "powershell",
  text: "plain text",
  txt: "plain text",
  plaintext: "plain text",
};

/**
 * Map a markdown fence info string to a Notion code-block language. Per
 * CommonMark, only the FIRST word of the info string is the language — the
 * rest is arbitrary metadata (```javascript runnable). Common aliases
 * (`ts`, `py`, `sh`, ...) resolve to their Notion names; unknown or absent
 * tags fall back to `"plain text"` so the API never rejects the block.
 */
export function mapCodeLanguage(tag: string | undefined): string {
  const t = ((tag ?? "").trim().split(/\s+/)[0] ?? "").toLowerCase();
  if (!t) return "plain text";
  const mapped = LANGUAGE_ALIASES[t] ?? t;
  return NOTION_LANGUAGES.has(mapped) ? mapped : "plain text";
}

// ---------------------------------------------------------------------------
// markdown -> blocks
// ---------------------------------------------------------------------------

function textBlock(type: string, rich: NotionRichText[]): NotionBlock {
  return { object: "block", type, [type]: { rich_text: rich } } as NotionBlock;
}

function codeBlock(content: string, language: string): NotionBlock {
  // Long code stays a single block: the content splits across multiple
  // rich_text elements to respect the 2000-char element cap.
  return { object: "block", type: "code", code: { rich_text: styledItems(content, {}), language } };
}

function tableBlock(rows: string[][]): NotionBlock {
  const width = Math.max(...rows.map((r) => r.length));
  return {
    object: "block",
    type: "table",
    table: {
      table_width: width,
      has_column_header: true,
      has_row_header: false,
      children: rows.map((cells) => ({
        object: "block",
        type: "table_row",
        table_row: {
          cells: Array.from({ length: width }, (_, c) => inlineToRichText(cells[c] ?? "")),
        },
      })),
    },
  };
}

/** Split a GFM table row on unescaped pipes; `\|` stays in the cell text. */
function splitTableRow(line: string): string[] {
  const s = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === "\\" && i + 1 < s.length) {
      cur += ch + s[i + 1];
      i++;
      continue;
    }
    if (ch === "|") {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes("-") && line.includes("|");
}

/** Leading-whitespace width; tabs count as 4 columns. */
function indentWidth(ws: string): number {
  let width = 0;
  for (const ch of ws) width += ch === "\t" ? 4 : 1;
  return width;
}

/**
 * Convert markdown to Notion blocks. Supports `#`/`##`/`###` headings (deeper
 * levels collapse to heading_3), paragraphs, bulleted/numbered lists nested by
 * indentation, `- [ ]`/`- [x]` to-dos, `>` block quotes (consecutive lines
 * merge into one quote), `---` dividers, fenced code blocks with language
 * mapping, simple GFM tables, and inline formatting (bold, italic,
 * strikethrough, inline code, links). Text longer than 2000 chars is split
 * across rich_text elements. Blank lines are dropped. Pure and deterministic —
 * no network, no state.
 */
export function markdownToBlocks(markdown: string): NotionBlock[] {
  const lines = markdown.split("\n");
  const blocks: NotionBlock[] = [];
  // Stack of open list items; a more-indented list line nests under the top.
  const listStack: Array<{ indent: number; block: NotionBlock }> = [];

  const pushTopLevel = (b: NotionBlock) => {
    listStack.length = 0;
    blocks.push(b);
  };

  const attachListItem = (indent: number, item: NotionBlock) => {
    while (listStack.length > 0 && indent <= listStack[listStack.length - 1]!.indent) {
      listStack.pop();
    }
    const parent = listStack[listStack.length - 1]?.block;
    if (parent) {
      const data = parent[parent.type] as { children?: NotionBlock[] };
      (data.children ??= []).push(item);
    } else {
      blocks.push(item);
    }
    listStack.push({ indent, block: item });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trimEnd();

    // Fenced code block.
    const fence = /^\s*```(.*)$/.exec(line);
    if (fence) {
      const language = mapCodeLanguage(fence[1]);
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i]!)) {
        body.push(lines[i]!);
        i++;
      }
      pushTopLevel(codeBlock(body.join("\n"), language));
      continue;
    }

    if (line.trim() === "") continue; // blank lines end nothing and emit nothing

    // Block quote: consecutive `>` lines merge into one quote block.
    if (/^\s*>/.test(line)) {
      const parts: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]!)) {
        parts.push(lines[i]!.trimEnd().replace(/^\s*>\s?/, ""));
        i++;
      }
      i--;
      pushTopLevel(textBlock("quote", inlineToRichText(parts.join("\n"))));
      continue;
    }

    // GFM table: a `|` row followed by a separator row.
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]!)) {
      const rows: string[][] = [splitTableRow(line)];
      i += 2;
      while (i < lines.length && lines[i]!.includes("|") && lines[i]!.trim() !== "") {
        rows.push(splitTableRow(lines[i]!));
        i++;
      }
      i--;
      pushTopLevel(tableBlock(rows));
      continue;
    }

    // Divider.
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      pushTopLevel({ object: "block", type: "divider", divider: {} });
      continue;
    }

    // Headings (Notion caps at heading_3, so deeper `#` collapse to it).
    let m: RegExpExecArray | null;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
      const level = Math.min(m[1]!.length, 3);
      pushTopLevel(textBlock(`heading_${level}`, inlineToRichText(m[2]!)));
      continue;
    }

    // List items (to-dos first: `- [ ]` would otherwise match as a bullet).
    if ((m = /^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(line))) {
      const item: NotionBlock = {
        object: "block",
        type: "to_do",
        to_do: { rich_text: inlineToRichText(m[3]!), checked: m[2]!.toLowerCase() === "x" },
      };
      attachListItem(indentWidth(m[1]!), item);
      continue;
    }
    if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(line))) {
      attachListItem(indentWidth(m[1]!), textBlock("bulleted_list_item", inlineToRichText(m[2]!)));
      continue;
    }
    if ((m = /^(\s*)\d+[.)]\s+(.*)$/.exec(line))) {
      attachListItem(indentWidth(m[1]!), textBlock("numbered_list_item", inlineToRichText(m[2]!)));
      continue;
    }

    pushTopLevel(textBlock("paragraph", inlineToRichText(line.trim())));
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// blocks -> markdown
// ---------------------------------------------------------------------------

interface BlockData {
  rich_text?: RichTextRead[];
  checked?: boolean;
  language?: string;
  children?: RawBlock[];
  cells?: RichTextRead[][];
}

function renderTable(rows: RawBlock[], lines: string[]): void {
  const rowCells = rows
    .filter((r) => r.type === "table_row")
    .map((r) => {
      const cells = ((r as Record<string, BlockData>)["table_row"]?.cells ?? []) as RichTextRead[][];
      return cells.map((cell) => richTextToMarkdown(cell));
    });
  if (rowCells.length === 0) return;
  const width = Math.max(...rowCells.map((r) => r.length));
  const fmt = (cells: string[]) =>
    "| " + Array.from({ length: width }, (_, c) => cells[c] ?? "").join(" | ") + " |";
  lines.push(fmt(rowCells[0]!));
  lines.push("| " + Array.from({ length: width }, () => "---").join(" | ") + " |");
  for (const row of rowCells.slice(1)) lines.push(fmt(row));
}

/** List item types that stay adjacent (single newline) instead of getting a blank-line separator. */
const LIST_ITEM_TYPES = new Set(["bulleted_list_item", "numbered_list_item", "to_do"]);

function renderBlocks(blocks: RawBlock[], depth: number, lines: string[]): void {
  const pad = "  ".repeat(depth);
  let numbered = 0;
  // The type of the last block that actually emitted at least one line — not
  // necessarily the previous block in `blocks`, since some types (an empty
  // paragraph, an unrendered media block) emit nothing at all and must not
  // count as "previous" for separator purposes.
  let prevEmittedType: string | undefined;
  for (const b of blocks) {
    const type = b.type ?? "";
    if (type !== "numbered_list_item") numbered = 0;
    const data = ((b as Record<string, unknown>)[type] ?? {}) as BlockData;
    const rich = data.rich_text ?? [];
    const text = richTextToMarkdown(rich);
    const children = data.children ?? [];
    const blockLines: string[] = [];
    switch (type) {
      case "heading_1":
        blockLines.push(`# ${text}`);
        break;
      case "heading_2":
        blockLines.push(`## ${text}`);
        break;
      case "heading_3":
        blockLines.push(`### ${text}`);
        break;
      case "bulleted_list_item":
        blockLines.push(`${pad}- ${text}`);
        renderBlocks(children, depth + 1, blockLines);
        break;
      case "numbered_list_item":
        numbered++;
        blockLines.push(`${pad}${numbered}. ${text}`);
        renderBlocks(children, depth + 1, blockLines);
        break;
      case "to_do":
        blockLines.push(`${pad}- [${data.checked ? "x" : " "}] ${text}`);
        renderBlocks(children, depth + 1, blockLines);
        break;
      case "code": {
        const language = data.language && data.language !== "plain text" ? data.language : "";
        blockLines.push("```" + language + "\n" + richTextToPlain(rich) + "\n```");
        break;
      }
      case "quote":
        for (const part of text.split("\n")) blockLines.push(`> ${part}`);
        break;
      case "divider":
        blockLines.push("---");
        break;
      case "table":
        renderTable(children, blockLines);
        break;
      case "table_row":
        break; // rendered by its parent table
      default:
        if (text) blockLines.push(pad + text);
    }
    if (blockLines.length === 0) continue; // nothing to separate or emit
    // Top-level blocks are separated by a blank line so the output round-trips
    // through markdownToBlocks structurally (paragraph/heading boundaries
    // survive). Consecutive list items stay adjacent — a blank line between
    // them would visually break the list. Only blocks that actually emitted
    // lines participate, so an empty paragraph or unrendered media block
    // never produces a stray blank line.
    if (depth === 0 && prevEmittedType !== undefined) {
      if (!(LIST_ITEM_TYPES.has(prevEmittedType) && LIST_ITEM_TYPES.has(type))) {
        lines.push("");
      }
    }
    lines.push(...blockLines);
    prevEmittedType = type;
  }
}

/**
 * Render Notion blocks back to markdown — the inverse of markdownToBlocks.
 * Restores inline formatting (bold, italic, strikethrough, inline code,
 * links), code fences with their language, quotes, to-dos, dividers, tables,
 * and nested list children (present inline under `children`, as
 * markdownToBlocks emits them, or fetched separately by the caller — see
 * pageToMarkdown). Top-level blocks are separated by a blank line so the
 * output round-trips through markdownToBlocks structurally; consecutive list
 * items (bulleted, numbered, to-do) stay adjacent with a single newline since
 * a blank line between them would break the list.
 */
export function blocksToMarkdown(blocks: RawBlock[]): string {
  const lines: string[] = [];
  renderBlocks(blocks, 0, lines);
  return lines.join("\n");
}
