import type { RawBlock } from "./client.js";

/** A Notion block payload for blocks.children.append / pages.create children. */
export type NotionBlock = { object: "block"; type: string } & Record<string, unknown>;

/** Extract plain text from a Notion rich_text array. */
export function richTextToPlain(
  rich: Array<{ plain_text?: string; text?: { content?: string } }>,
): string {
  return (rich ?? []).map((r) => r.plain_text ?? r.text?.content ?? "").join("");
}

function block(type: string, content: string): NotionBlock {
  return {
    object: "block",
    type,
    [type]: { rich_text: [{ type: "text", text: { content } }] },
  } as NotionBlock;
}

/**
 * Convert *minimal* markdown to Notion blocks. Supported per line: `#`/`##`/`###`
 * headings (Notion caps at heading_3, so deeper `#` collapse to it), `-`/`*`
 * bullets, `1.` numbered items; everything else becomes a paragraph. Blank lines
 * are dropped. Pure and line-oriented — no inline formatting, tables, or fenced
 * code — so it stays testable and predictable rather than a full markdown engine.
 */
export function markdownToBlocks(markdown: string): NotionBlock[] {
  const blocks: NotionBlock[] = [];
  for (const rawLine of markdown.split("\n")) {
    const line = rawLine.trimEnd();
    if (line.trim() === "") continue;
    let m: RegExpExecArray | null;
    if ((m = /^#{3,}\s+(.*)$/.exec(line))) blocks.push(block("heading_3", m[1]!));
    else if ((m = /^##\s+(.*)$/.exec(line))) blocks.push(block("heading_2", m[1]!));
    else if ((m = /^#\s+(.*)$/.exec(line))) blocks.push(block("heading_1", m[1]!));
    else if ((m = /^\s*[-*]\s+(.*)$/.exec(line)))
      blocks.push(block("bulleted_list_item", m[1]!));
    else if ((m = /^\s*\d+\.\s+(.*)$/.exec(line)))
      blocks.push(block("numbered_list_item", m[1]!));
    else blocks.push(block("paragraph", line));
  }
  return blocks;
}

/**
 * Render top-level Notion blocks back to minimal markdown — the inverse of
 * markdownToBlocks for the block types it emits, plus a few common read-only
 * types (to_do, code, quote, divider). Nested children are not descended into.
 */
export function blocksToMarkdown(blocks: RawBlock[]): string {
  const lines: string[] = [];
  for (const b of blocks) {
    const type = b.type ?? "";
    const data = (b as Record<string, { rich_text?: unknown[]; checked?: boolean }>)[type] ?? {};
    const text = richTextToPlain((data.rich_text as Parameters<typeof richTextToPlain>[0]) ?? []);
    switch (type) {
      case "heading_1":
        lines.push(`# ${text}`);
        break;
      case "heading_2":
        lines.push(`## ${text}`);
        break;
      case "heading_3":
        lines.push(`### ${text}`);
        break;
      case "bulleted_list_item":
        lines.push(`- ${text}`);
        break;
      case "numbered_list_item":
        lines.push(`1. ${text}`);
        break;
      case "to_do":
        lines.push(`- [${data.checked ? "x" : " "}] ${text}`);
        break;
      case "code":
        lines.push("```\n" + text + "\n```");
        break;
      case "quote":
        lines.push(`> ${text}`);
        break;
      case "divider":
        lines.push("---");
        break;
      default:
        if (text) lines.push(text);
    }
  }
  return lines.join("\n");
}
