import { describe, expect, it } from "vitest";
import { blocksToMarkdown, markdownToBlocks, richTextToPlain } from "../src/markdown.js";
import type { RawBlock } from "../src/client.js";

describe("richTextToPlain", () => {
  it("prefers plain_text, falls back to text.content, joins segments", () => {
    expect(
      richTextToPlain([{ plain_text: "Hello " }, { text: { content: "world" } }]),
    ).toBe("Hello world");
  });
  it("handles an empty/undefined array", () => {
    expect(richTextToPlain([])).toBe("");
    expect(richTextToPlain(undefined as never)).toBe("");
  });
});

describe("markdownToBlocks", () => {
  it("maps headings, bullets, numbered items, and paragraphs", () => {
    const blocks = markdownToBlocks(
      ["# H1", "## H2", "### H3", "- a bullet", "1. first", "plain text"].join("\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual([
      "heading_1",
      "heading_2",
      "heading_3",
      "bulleted_list_item",
      "numbered_list_item",
      "paragraph",
    ]);
    const h1 = blocks[0] as Record<string, { rich_text: Array<{ text: { content: string } }> }>;
    expect(h1.heading_1.rich_text[0]!.text.content).toBe("H1");
  });

  it("collapses deeper headings to heading_3 and drops blank lines", () => {
    const blocks = markdownToBlocks("#### deep\n\n\n* star bullet");
    expect(blocks.map((b) => b.type)).toEqual(["heading_3", "bulleted_list_item"]);
  });

  it("emits well-formed block envelopes", () => {
    const [b] = markdownToBlocks("hello");
    expect(b).toMatchObject({ object: "block", type: "paragraph" });
  });
});

describe("blocksToMarkdown", () => {
  it("round-trips the block types markdownToBlocks emits", () => {
    const md = ["# Title", "- one", "1. two", "a paragraph"].join("\n");
    expect(blocksToMarkdown(markdownToBlocks(md) as unknown as RawBlock[])).toBe(md);
  });

  it("renders read-only types: to_do, code, quote, divider", () => {
    const blocks: RawBlock[] = [
      { type: "to_do", to_do: { rich_text: [{ plain_text: "task" }], checked: true } },
      { type: "code", code: { rich_text: [{ plain_text: "x = 1" }] } },
      { type: "quote", quote: { rich_text: [{ plain_text: "wisdom" }] } },
      { type: "divider", divider: {} },
    ];
    expect(blocksToMarkdown(blocks)).toBe(
      ["- [x] task", "```\nx = 1\n```", "> wisdom", "---"].join("\n"),
    );
  });

  it("ignores unknown empty block types", () => {
    expect(blocksToMarkdown([{ type: "unsupported", unsupported: {} }])).toBe("");
  });
});
