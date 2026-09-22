import { describe, expect, it } from "vitest";
import {
  blocksToMarkdown,
  chunkBlocks,
  inlineToRichText,
  mapCodeLanguage,
  markdownToBlocks,
  richTextToMarkdown,
  richTextToPlain,
  type NotionBlock,
} from "../src/markdown.js";
import type { RawBlock } from "../src/client.js";

type AnyData = Record<
  string,
  {
    rich_text: Array<{
      text: { content: string; link?: { url: string } };
      annotations?: Record<string, boolean>;
    }>;
    checked?: boolean;
    language?: string;
    children?: NotionBlock[];
  }
>;

const data = (b: NotionBlock) => (b as unknown as AnyData)[b.type]!;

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

describe("inlineToRichText", () => {
  it("parses bold, italic, strikethrough, code, and links", () => {
    const rich = inlineToRichText(
      "plain **bold** *it* _em_ ~~gone~~ `x()` [Render](https://render.com)",
    );
    expect(rich).toEqual([
      { type: "text", text: { content: "plain " } },
      { type: "text", text: { content: "bold" }, annotations: { bold: true } },
      { type: "text", text: { content: " " } },
      { type: "text", text: { content: "it" }, annotations: { italic: true } },
      { type: "text", text: { content: " " } },
      { type: "text", text: { content: "em" }, annotations: { italic: true } },
      { type: "text", text: { content: " " } },
      { type: "text", text: { content: "gone" }, annotations: { strikethrough: true } },
      { type: "text", text: { content: " " } },
      { type: "text", text: { content: "x()" }, annotations: { code: true } },
      { type: "text", text: { content: " " } },
      { type: "text", text: { content: "Render", link: { url: "https://render.com" } } },
    ]);
  });

  it("handles nested combinations: bold inside a link and a link inside bold", () => {
    expect(inlineToRichText("[**Docs** here](https://x.dev)")).toEqual([
      { type: "text", text: { content: "Docs", link: { url: "https://x.dev" } }, annotations: { bold: true } },
      { type: "text", text: { content: " here", link: { url: "https://x.dev" } } },
    ]);
    expect(inlineToRichText("**[Docs](https://x.dev)**")).toEqual([
      { type: "text", text: { content: "Docs", link: { url: "https://x.dev" } }, annotations: { bold: true } },
    ]);
    expect(inlineToRichText("**bold *and italic***")).toEqual([
      { type: "text", text: { content: "bold " }, annotations: { bold: true } },
      { type: "text", text: { content: "and italic" }, annotations: { bold: true, italic: true } },
    ]);
  });

  it("leaves backslash-escaped characters literal", () => {
    expect(inlineToRichText("\\*not italic\\* and \\[no link\\](x)")).toEqual([
      { type: "text", text: { content: "*not italic* and [no link](x)" } },
    ]);
  });

  it("treats inline code content as opaque", () => {
    expect(inlineToRichText("`**not bold**`")).toEqual([
      { type: "text", text: { content: "**not bold**" }, annotations: { code: true } },
    ]);
  });

  it("keeps unmatched delimiters as plain text", () => {
    expect(inlineToRichText("2 * 3 and a_var")).toEqual([
      { type: "text", text: { content: "2 * 3 and a_var" } },
    ]);
  });

  it("keeps intraword underscores literal (CommonMark: `_` needs a word boundary)", () => {
    expect(inlineToRichText("NOT_ON_PAGE and sampled_full_read")).toEqual([
      { type: "text", text: { content: "NOT_ON_PAGE and sampled_full_read" } },
    ]);
    expect(inlineToRichText("quality_below_threshold: evidence_research_incomplete")).toEqual([
      { type: "text", text: { content: "quality_below_threshold: evidence_research_incomplete" } },
    ]);
    expect(inlineToRichText("x__y__z and a__b stay literal")).toEqual([
      { type: "text", text: { content: "x__y__z and a__b stay literal" } },
    ]);
    // Word-boundary underscores still emphasize, and `*` keeps CommonMark's intraword behavior.
    expect(inlineToRichText("say _em_ and in*tra*word")).toEqual([
      { type: "text", text: { content: "say " } },
      { type: "text", text: { content: "em" }, annotations: { italic: true } },
      { type: "text", text: { content: " and in" } },
      { type: "text", text: { content: "tra" }, annotations: { italic: true } },
      { type: "text", text: { content: "word" } },
    ]);
  });
});

describe("mapCodeLanguage", () => {
  it("maps fence tags to Notion languages, defaulting unknown/absent to plain text", () => {
    expect(mapCodeLanguage("ts")).toBe("typescript");
    expect(mapCodeLanguage("typescript")).toBe("typescript");
    expect(mapCodeLanguage("js")).toBe("javascript");
    expect(mapCodeLanguage("py")).toBe("python");
    expect(mapCodeLanguage("sh")).toBe("shell");
    expect(mapCodeLanguage("Dockerfile")).toBe("docker");
    expect(mapCodeLanguage("no-such-lang")).toBe("plain text");
    expect(mapCodeLanguage("")).toBe("plain text");
    expect(mapCodeLanguage(undefined)).toBe("plain text");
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
    expect(data(blocks[0]!).rich_text[0]!.text.content).toBe("H1");
  });

  it("collapses deeper headings to heading_3 and drops blank lines", () => {
    const blocks = markdownToBlocks("#### deep\n\n\n* star bullet");
    expect(blocks.map((b) => b.type)).toEqual(["heading_3", "bulleted_list_item"]);
  });

  it("emits well-formed block envelopes", () => {
    const [b] = markdownToBlocks("hello");
    expect(b).toMatchObject({ object: "block", type: "paragraph" });
  });

  it("parses fenced code with language mapping and preserves the body", () => {
    const blocks = markdownToBlocks(
      ["```ts", "const a = 1;", "", "const b = 2;", "```", "```", "no lang", "```"].join("\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual(["code", "code"]);
    expect(data(blocks[0]!).language).toBe("typescript");
    expect(data(blocks[0]!).rich_text[0]!.text.content).toBe("const a = 1;\n\nconst b = 2;");
    expect(data(blocks[1]!).language).toBe("plain text");
  });

  it("parses block quotes (merging consecutive lines), dividers, and to-dos", () => {
    const blocks = markdownToBlocks(
      ["> first line", "> **second** line", "---", "- [ ] open", "- [x] done"].join("\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual(["quote", "divider", "to_do", "to_do"]);
    expect(data(blocks[0]!).rich_text.map((r) => r.text.content)).toEqual([
      "first line\n",
      "second",
      " line",
    ]);
    expect(data(blocks[0]!).rich_text[1]!.annotations).toEqual({ bold: true });
    expect(data(blocks[2]!).checked).toBe(false);
    expect(data(blocks[3]!).checked).toBe(true);
  });

  it("nests list items by indentation", () => {
    const blocks = markdownToBlocks(
      [
        "- top",
        "  - child",
        "    - grandchild",
        "- second top",
        "1. one",
        "  1. one.a",
        "  2. one.b",
        "- [ ] task",
        "  - [x] subtask",
      ].join("\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual([
      "bulleted_list_item",
      "bulleted_list_item",
      "numbered_list_item",
      "to_do",
    ]);
    const top = data(blocks[0]!);
    const child = data(top.children![0]!);
    expect(top.children).toHaveLength(1);
    expect(child.rich_text[0]!.text.content).toBe("child");
    expect(data(child.children![0]!).rich_text[0]!.text.content).toBe("grandchild");
    expect(data(blocks[1]!).children).toBeUndefined();
    const one = data(blocks[2]!);
    expect(one.children!.map((c) => data(c).rich_text[0]!.text.content)).toEqual([
      "one.a",
      "one.b",
    ]);
    expect(one.children!.map((c) => c.type)).toEqual([
      "numbered_list_item",
      "numbered_list_item",
    ]);
    const task = data(blocks[3]!);
    expect(task.children![0]!.type).toBe("to_do");
    expect(data(task.children![0]!).checked).toBe(true);
  });

  it("parses a simple GFM table into a Notion table block, padding ragged rows", () => {
    const blocks = markdownToBlocks(
      ["| Name | Status |", "| --- | --- |", "| Tables | *done* |", "| Short |"].join("\n"),
    );
    expect(blocks).toHaveLength(1);
    const table = blocks[0] as unknown as {
      type: string;
      table: { table_width: number; has_column_header: boolean; children: NotionBlock[] };
    };
    expect(table.type).toBe("table");
    expect(table.table.table_width).toBe(2);
    expect(table.table.has_column_header).toBe(true);
    expect(table.table.children.map((r) => r.type)).toEqual([
      "table_row",
      "table_row",
      "table_row",
    ]);
    const cells = (table.table.children[1] as unknown as {
      table_row: { cells: Array<Array<{ text: { content: string }; annotations?: object }>> };
    }).table_row.cells;
    expect(cells[0]![0]!.text.content).toBe("Tables");
    expect(cells[1]![0]!).toEqual({
      type: "text",
      text: { content: "done" },
      annotations: { italic: true },
    });
    const ragged = (table.table.children[2] as unknown as {
      table_row: { cells: unknown[][] };
    }).table_row.cells;
    expect(ragged).toEqual([[{ type: "text", text: { content: "Short" } }], []]);
  });

  it("splits text over 2000 chars across rich_text elements, keeping annotations", () => {
    const long = "x".repeat(4500);
    const [p] = markdownToBlocks(long);
    expect(data(p!).rich_text.map((r) => r.text.content.length)).toEqual([2000, 2000, 500]);

    const [bold] = markdownToBlocks(`**${"y".repeat(2500)}**`);
    const items = data(bold!).rich_text;
    expect(items.map((r) => r.text.content.length)).toEqual([2000, 500]);
    expect(items.every((r) => r.annotations?.bold === true)).toBe(true);
  });

  it("keeps a long code block as one block with multiple rich_text elements", () => {
    const body = "z".repeat(5000);
    const blocks = markdownToBlocks(["```py", body, "```"].join("\n"));
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.type).toBe("code");
    const code = data(blocks[0]!);
    expect(code.language).toBe("python");
    expect(code.rich_text.map((r) => r.text.content.length)).toEqual([2000, 2000, 1000]);
    expect(code.rich_text.map((r) => r.text.content).join("")).toBe(body);
  });
});

describe("chunkBlocks", () => {
  it("chunks at Notion's 100-block append limit by default", () => {
    const chunks = chunkBlocks(Array.from({ length: 250 }, (_, i) => i));
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 50]);
    expect(chunks[2]![49]).toBe(249);
    expect(chunkBlocks([])).toEqual([]);
    expect(chunkBlocks([1, 2, 3], 2).map((c) => c.length)).toEqual([2, 1]);
  });
});

describe("richTextToMarkdown", () => {
  it("renders annotations and links, merging 2000-char splits", () => {
    expect(
      richTextToMarkdown([
        { plain_text: "a ", annotations: {} },
        { plain_text: "bo", annotations: { bold: true } },
        { plain_text: "ld", annotations: { bold: true } },
        { plain_text: " ", annotations: {} },
        { plain_text: "Docs", annotations: { bold: true }, href: "https://x.dev" },
        { plain_text: " here", href: "https://x.dev" },
      ]),
    ).toBe("a **bold** [**Docs** here](https://x.dev)");
  });
});

describe("blocksToMarkdown", () => {
  it("separates top-level blocks with a blank line, but keeps consecutive list items adjacent", () => {
    const md = ["# Title", "- one", "1. two", "a paragraph"].join("\n");
    expect(blocksToMarkdown(markdownToBlocks(md) as unknown as RawBlock[])).toBe(
      ["# Title", "", "- one", "1. two", "", "a paragraph"].join("\n"),
    );
  });

  it("renders read-only types: to_do, code, quote, divider, separated by blank lines", () => {
    const blocks: RawBlock[] = [
      { type: "to_do", to_do: { rich_text: [{ plain_text: "task" }], checked: true } },
      { type: "code", code: { rich_text: [{ plain_text: "x = 1" }] } },
      { type: "quote", quote: { rich_text: [{ plain_text: "wisdom" }] } },
      { type: "divider", divider: {} },
    ];
    expect(blocksToMarkdown(blocks)).toBe(
      ["- [x] task", "", "```\nx = 1\n```", "", "> wisdom", "", "---"].join("\n"),
    );
  });

  it("renders code fences with their language and numbers sequential list items, keeping the list adjacent", () => {
    const blocks: RawBlock[] = [
      { type: "code", code: { rich_text: [{ plain_text: "print(1)" }], language: "python" } },
      { type: "numbered_list_item", numbered_list_item: { rich_text: [{ plain_text: "a" }] } },
      { type: "numbered_list_item", numbered_list_item: { rich_text: [{ plain_text: "b" }] } },
    ];
    expect(blocksToMarkdown(blocks)).toBe(
      ["```python", "print(1)", "```", "", "1. a", "2. b"].join("\n"),
    );
  });

  it("separates two paragraphs and a heading with blank lines, and a round trip preserves the paragraph count", () => {
    const blocks: RawBlock[] = [
      { type: "heading_2", heading_2: { rich_text: [{ plain_text: "Section" }] } },
      { type: "paragraph", paragraph: { rich_text: [{ plain_text: "First paragraph." }] } },
      { type: "paragraph", paragraph: { rich_text: [{ plain_text: "Second paragraph." }] } },
    ];
    const rendered = blocksToMarkdown(blocks);
    expect(rendered).toBe(
      ["## Section", "", "First paragraph.", "", "Second paragraph."].join("\n"),
    );
    const reparsed = markdownToBlocks(rendered);
    expect(reparsed.filter((b) => b.type === "paragraph")).toHaveLength(2);
    expect(reparsed.map((b) => b.type)).toEqual(["heading_2", "paragraph", "paragraph"]);
  });

  it("keeps a list one list when rendered and reparsed", () => {
    const blocks: RawBlock[] = [
      { type: "bulleted_list_item", bulleted_list_item: { rich_text: [{ plain_text: "one" }] } },
      { type: "bulleted_list_item", bulleted_list_item: { rich_text: [{ plain_text: "two" }] } },
      { type: "bulleted_list_item", bulleted_list_item: { rich_text: [{ plain_text: "three" }] } },
    ];
    const rendered = blocksToMarkdown(blocks);
    expect(rendered).toBe(["- one", "- two", "- three"].join("\n"));
    const reparsed = markdownToBlocks(rendered);
    expect(reparsed.map((b) => b.type)).toEqual([
      "bulleted_list_item",
      "bulleted_list_item",
      "bulleted_list_item",
    ]);
  });

  it("indents nested list children present inline on the block", () => {
    const blocks: RawBlock[] = [
      {
        type: "bulleted_list_item",
        bulleted_list_item: {
          rich_text: [{ plain_text: "top" }],
          children: [
            {
              type: "bulleted_list_item",
              bulleted_list_item: { rich_text: [{ plain_text: "child" }] },
            },
          ],
        },
      },
    ];
    expect(blocksToMarkdown(blocks)).toBe("- top\n  - child");
  });

  it("ignores unknown empty block types", () => {
    expect(blocksToMarkdown([{ type: "unsupported", unsupported: {} }])).toBe("");
  });

  it("does not leave a stray blank line where a block renders no lines", () => {
    const blocks: RawBlock[] = [
      { type: "paragraph", paragraph: { rich_text: [{ plain_text: "A" }] } },
      { type: "paragraph", paragraph: { rich_text: [] } }, // empty paragraph renders nothing
      { type: "paragraph", paragraph: { rich_text: [{ plain_text: "B" }] } },
    ];
    expect(blocksToMarkdown(blocks)).toBe("A\n\nB");
  });

  it("does not start with a blank line when the first block renders nothing", () => {
    const blocks: RawBlock[] = [
      { type: "image", image: {} }, // unrendered media type
      { type: "paragraph", paragraph: { rich_text: [{ plain_text: "A" }] } },
    ];
    expect(blocksToMarkdown(blocks)).toBe("A");
  });

  it("markdownToBlocks(blocksToMarkdown(blocks)) yields the same block sequence for a mixed fixture, rich text included", () => {
    const blocks: RawBlock[] = [
      { type: "heading_2", heading_2: { rich_text: [{ plain_text: "Mixed fixture" }] } },
      { type: "paragraph", paragraph: { rich_text: [{ plain_text: "Intro paragraph." }] } },
      { type: "bulleted_list_item", bulleted_list_item: { rich_text: [{ plain_text: "one" }] } },
      { type: "bulleted_list_item", bulleted_list_item: { rich_text: [{ plain_text: "two" }] } },
      { type: "code", code: { rich_text: [{ plain_text: "x = 1" }], language: "python" } },
      { type: "paragraph", paragraph: { rich_text: [{ plain_text: "Outro paragraph." }] } },
    ];
    const roundTripped = markdownToBlocks(blocksToMarkdown(blocks));
    // Compare type + plain text (+ code language) rather than raw object shape:
    // fixture blocks use a RawBlock-style rich_text (`plain_text`), while
    // markdownToBlocks emits its own NotionBlock rich_text shape (`text.content`)
    // — the two are never structurally `toEqual`, by design.
    const summarize = (list: Array<{ type?: string } & Record<string, unknown>>) =>
      list.map((b) => {
        const type = b.type ?? "";
        const data = (b as Record<string, unknown>)[type] as
          | {
              rich_text?: Array<{ plain_text?: string; text?: { content?: string } }>;
              language?: string;
            }
          | undefined;
        const summary: { type: string; text: string; language?: string } = {
          type,
          text: richTextToPlain(data?.rich_text ?? []),
        };
        if (data?.language) summary.language = data.language;
        return summary;
      });
    expect(summarize(roundTripped)).toEqual(summarize(blocks));
  });
});

describe("round trip on a technical article", () => {
  const article = [
    "# Shipping the Notion converter",
    "",
    "It supports **bold**, *italic*, ~~strikethrough~~, `inline code`, and [links](https://render.com).",
    "",
    "## Getting started",
    "",
    "Read the [**Workflows** docs](https://render.com/docs/workflows) first.",
    "",
    "```ts",
    'import { task } from "@renderinc/sdk/workflows";',
    "",
    'export const hello = task({ name: "demo.hello" }, async () => "hi");',
    "```",
    "",
    "> Durable tasks retry safely.",
    "> Keep them **idempotent**.",
    "",
    "### Rollout plan",
    "",
    "1. Convert markdown",
    "2. Append blocks",
    "  1. Chunk at 100",
    "",
    "- [x] write converter",
    "- [ ] ship it",
    "",
    "| Feature | Status |",
    "| --- | --- |",
    "| Tables | *done* |",
    "| Images | not yet |",
    "",
    "---",
    "",
    "The end.",
  ].join("\n");

  it("markdown -> blocks -> markdown -> blocks is structurally lossless", () => {
    const blocks = markdownToBlocks(article);
    const rendered = blocksToMarkdown(blocks as unknown as RawBlock[]);
    const reparsed = markdownToBlocks(rendered);
    expect(reparsed).toEqual(blocks);
    // A second render is byte-identical: the markdown form is stable.
    expect(blocksToMarkdown(reparsed as unknown as RawBlock[])).toBe(rendered);
  });

  it("renders the expected markdown constructs", () => {
    const rendered = blocksToMarkdown(markdownToBlocks(article) as unknown as RawBlock[]);
    expect(rendered).toContain("# Shipping the Notion converter");
    expect(rendered).toContain(
      "**bold**, *italic*, ~~strikethrough~~, `inline code`, and [links](https://render.com)",
    );
    expect(rendered).toContain("[**Workflows** docs](https://render.com/docs/workflows)");
    expect(rendered).toContain('```typescript\nimport { task } from "@renderinc/sdk/workflows";');
    expect(rendered).toContain("> Keep them **idempotent**.");
    expect(rendered).toContain("2. Append blocks\n  1. Chunk at 100");
    expect(rendered).toContain("- [x] write converter\n- [ ] ship it");
    expect(rendered).toContain("| Feature | Status |\n| --- | --- |\n| Tables | *done* |");
    expect(rendered).toContain("---\n\nThe end.");
  });
});

describe("mapCodeLanguage info strings", () => {
  it("uses only the first word of the fence info string", async () => {
    const { mapCodeLanguage } = await import("../src/markdown.js");
    expect(mapCodeLanguage("javascript runnable")).toBe("javascript");
    expect(mapCodeLanguage("yaml runnable")).toBe("yaml");
    expect(mapCodeLanguage("ts pseudocode extra")).toBe("typescript");
    expect(mapCodeLanguage("madeup runnable")).toBe("plain text");
  });
});
