import { describe, expect, it, vi } from "vitest";
import { appendBlockImpl } from "../src/appendBlock.js";
import { pageToMarkdownImpl } from "../src/pageToMarkdown.js";
import { queryDatabaseImpl } from "../src/queryDatabase.js";
import { upsertPageImpl } from "../src/upsertPage.js";
import type { NotionPort, RawPage } from "../src/client.js";

const rawPage: RawPage = {
  id: "page_1",
  url: "https://notion.so/page_1",
  created_time: "2026-07-01T00:00:00Z",
  last_edited_time: "2026-07-01T00:00:00Z",
  properties: { Name: { type: "title", title: [{ plain_text: "Hello" }] } },
};

function fakePort(over: Partial<NotionPort> = {}): NotionPort {
  return {
    queryDatabase: vi.fn(async () => []),
    createPage: vi.fn(async () => rawPage),
    updatePage: vi.fn(async () => rawPage),
    appendChildren: vi.fn(async () => 0),
    listChildren: vi.fn(async () => []),
    ...over,
  };
}

describe("queryDatabaseImpl", () => {
  it("delegates with the default limit and simplifies the pages", async () => {
    const queryDatabase = vi.fn(async () => [rawPage]);
    const res = await queryDatabaseImpl({ databaseId: "db_1" }, { notion: fakePort({ queryDatabase }) });
    expect(queryDatabase).toHaveBeenCalledWith("db_1", undefined, undefined, 50);
    expect(res).toEqual([expect.objectContaining({ id: "page_1", title: "Hello" })]);
  });
});

describe("upsertPageImpl", () => {
  it("creates a page (with body blocks) when no row matches the title", async () => {
    const createPage = vi.fn(async () => rawPage);
    const notion = fakePort({ queryDatabase: vi.fn(async () => []), createPage });

    const res = await upsertPageImpl(
      { databaseId: "db_1", title: "Hello", properties: { Priority: "P1" }, markdown: "# Hi\nbody" },
      { notion },
    );

    expect(notion.queryDatabase).toHaveBeenCalledWith(
      "db_1",
      { property: "Name", title: { equals: "Hello" } },
      undefined,
      1,
    );
    const [dbId, properties, children] = createPage.mock.calls[0]!;
    expect(dbId).toBe("db_1");
    expect(properties).toMatchObject({
      Name: { title: [{ type: "text", text: { content: "Hello" } }] },
      Priority: { rich_text: [{ type: "text", text: { content: "P1" } }] },
    });
    expect((children as unknown[]).map((b) => (b as { type: string }).type)).toEqual([
      "heading_1",
      "paragraph",
    ]);
    expect(res.id).toBe("page_1");
  });

  it("updates the matched row and ignores markdown on update", async () => {
    const updatePage = vi.fn(async () => rawPage);
    const createPage = vi.fn(async () => rawPage);
    const notion = fakePort({
      queryDatabase: vi.fn(async () => [{ id: "existing_1" } as RawPage]),
      updatePage,
      createPage,
    });

    await upsertPageImpl(
      { databaseId: "db_1", title: "Hello", markdown: "should be ignored" },
      { notion },
    );

    expect(createPage).not.toHaveBeenCalled();
    expect(updatePage).toHaveBeenCalledWith("existing_1", {
      Name: { title: [{ type: "text", text: { content: "Hello" } }] },
    });
  });

  it("honors a custom titleProperty", async () => {
    const notion = fakePort();
    await upsertPageImpl({ databaseId: "db_1", title: "T", titleProperty: "Task" }, { notion });
    expect(notion.queryDatabase).toHaveBeenCalledWith(
      "db_1",
      { property: "Task", title: { equals: "T" } },
      undefined,
      1,
    );
  });
});

describe("appendBlockImpl", () => {
  it("converts markdown to blocks, appends, and echoes the count", async () => {
    const appendChildren = vi.fn(async () => 2);
    const notion = fakePort({ appendChildren });

    const res = await appendBlockImpl({ pageId: "page_1", markdown: "# H\n- item" }, { notion });

    const [pageId, blocks] = appendChildren.mock.calls[0]!;
    expect(pageId).toBe("page_1");
    expect((blocks as unknown[]).map((b) => (b as { type: string }).type)).toEqual([
      "heading_1",
      "bulleted_list_item",
    ]);
    expect(res).toEqual({ pageId: "page_1", appended: 2 });
  });
});

describe("pageToMarkdownImpl", () => {
  it("reads child blocks and renders markdown", async () => {
    const notion = fakePort({
      listChildren: vi.fn(async () => [
        { type: "heading_1", heading_1: { rich_text: [{ plain_text: "Title" }] } },
        { type: "paragraph", paragraph: { rich_text: [{ plain_text: "body" }] } },
      ]),
    });

    const res = await pageToMarkdownImpl({ pageId: "page_1" }, { notion });
    expect(res).toEqual({ markdown: "# Title\nbody", blocks: 2 });
  });
});
