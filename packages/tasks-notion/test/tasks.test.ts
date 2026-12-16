import { TaskRegistry } from "@renderinc/sdk/workflows";
import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { appendBlockImpl } from "../src/appendBlock.js";
import { archivePageImpl } from "../src/archivePage.js";
import { createDatabaseImpl } from "../src/createDatabase.js";
import { getPageImpl } from "../src/getPage.js";
import { createCommentImpl } from "../src/createComment.js";
import { listBlocksImpl } from "../src/listBlocks.js";
import { listCommentsImpl } from "../src/listComments.js";
import { listUsersImpl } from "../src/listUsers.js";
import { pageToMarkdownImpl } from "../src/pageToMarkdown.js";
import { queryDatabaseImpl } from "../src/queryDatabase.js";
import { queryDataSourceImpl } from "../src/queryDataSource.js";
import { searchImpl } from "../src/search.js";
import { updatePropertiesImpl } from "../src/updateProperties.js";
import { upsertPageImpl } from "../src/upsertPage.js";
import { simplifyComment, type NotionPort, type RawComment, type RawPage } from "../src/client.js";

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
    retrievePage: vi.fn(async () => rawPage),
    search: vi.fn(async () => []),
    archivePage: vi.fn(async () => rawPage),
    createDatabase: vi.fn(async () => ({ id: "db_1", url: "https://notion.so/db_1" })),
    listUsers: vi.fn(async () => []),
    queryDataSource: vi.fn(async () => ({
      results: [],
      hasMore: false,
      nextCursor: null,
    })),
    createComment: vi.fn(async () => ({
      id: "comment_1",
      parent: { type: "page_id", page_id: "page_1" },
      rich_text: [{ plain_text: "Hello" }],
      created_time: "2026-07-01T00:00:00Z",
      last_edited_time: "2026-07-01T00:00:00Z",
    })),
    listComments: vi.fn(async () => ({
      results: [],
      hasMore: false,
      nextCursor: null,
    })),
    listBlocks: vi.fn(async () => ({
      results: [],
      hasMore: false,
      nextCursor: null,
    })),
    ...over,
  };
}

describe("queryDatabaseImpl", () => {
  it("delegates with the default limit and simplifies the pages", async () => {
    const queryDatabase = vi.fn(async () => [rawPage]);
    const res = await queryDatabaseImpl(fakeCtx(), { databaseId: "db_1" }, { notion: fakePort({ queryDatabase }) });
    expect(queryDatabase).toHaveBeenCalledWith("db_1", undefined, undefined, 50);
    expect(res).toEqual([expect.objectContaining({ id: "page_1", title: "Hello" })]);
  });
});

describe("queryDataSourceImpl", () => {
  it("passes filters and sorts through, starts from a cursor, and simplifies pages", async () => {
    const filter = { property: "Done", checkbox: { equals: false } };
    const sorts = [{ property: "Name", direction: "ascending" }];
    const queryDataSource = vi.fn(async () => ({
      results: [rawPage],
      hasMore: true,
      nextCursor: "next_1",
    }));

    const res = await queryDataSourceImpl(
      fakeCtx(),
      {
        dataSourceId: "ds_1",
        filter,
        sorts,
        pageSize: 25,
        startCursor: "cursor_1",
        limit: 25,
      },
      { notion: fakePort({ queryDataSource }) },
    );

    expect(queryDataSource).toHaveBeenCalledWith({
      dataSourceId: "ds_1",
      filter,
      sorts,
      pageSize: 25,
      startCursor: "cursor_1",
      limit: 25,
    });
    expect(res).toEqual({
      pages: [expect.objectContaining({ id: "page_1", title: "Hello" })],
      hasMore: true,
      nextCursor: "next_1",
    });
  });

  it("rejects invalid page sizes and limits", async () => {
    await expect(
      queryDataSourceImpl(fakeCtx(), { dataSourceId: "ds_1", pageSize: 101 }),
    ).rejects.toThrow(/pageSize/);
    await expect(
      queryDataSourceImpl(fakeCtx(), { dataSourceId: "ds_1", limit: 0 }),
    ).rejects.toThrow(/limit/);
  });
});

describe("upsertPageImpl", () => {
  it("creates a page (with body blocks) when no row matches the title", async () => {
    const createPage = vi.fn(async () => rawPage);
    const notion = fakePort({ queryDatabase: vi.fn(async () => []), createPage });

    const res = await upsertPageImpl(
      fakeCtx(),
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
      fakeCtx(),
      { databaseId: "db_1", title: "Hello", markdown: "should be ignored" },
      { notion },
    );

    expect(createPage).not.toHaveBeenCalled();
    expect(updatePage).toHaveBeenCalledWith("existing_1", {
      Name: { title: [{ type: "text", text: { content: "Hello" } }] },
    });
  });

  it("chunks a long markdown body: first 100 blocks on create, the rest appended", async () => {
    const createPage = vi.fn(async () => rawPage);
    const appendChildren = vi.fn(async (_pageId: string, children: unknown[]) => children.length);
    const notion = fakePort({ queryDatabase: vi.fn(async () => []), createPage, appendChildren });

    const markdown = Array.from({ length: 150 }, (_, i) => `line ${i}`).join("\n");
    await upsertPageImpl(fakeCtx(), { databaseId: "db_1", title: "Long", markdown }, { notion });

    expect((createPage.mock.calls[0]![2] as unknown[]).length).toBe(100);
    expect(appendChildren).toHaveBeenCalledTimes(1);
    const [pageId, rest] = appendChildren.mock.calls[0]!;
    expect(pageId).toBe("page_1");
    expect((rest as unknown[]).length).toBe(50);
  });

  it("honors a custom titleProperty", async () => {
    const notion = fakePort();
    await upsertPageImpl(fakeCtx(), { databaseId: "db_1", title: "T", titleProperty: "Task" }, { notion });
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

    const res = await appendBlockImpl(fakeCtx(), { pageId: "page_1", markdown: "# H\n- item" }, { notion });

    const [pageId, blocks] = appendChildren.mock.calls[0]!;
    expect(pageId).toBe("page_1");
    expect((blocks as unknown[]).map((b) => (b as { type: string }).type)).toEqual([
      "heading_1",
      "bulleted_list_item",
    ]);
    expect(res).toEqual({ pageId: "page_1", appended: 2 });
  });

  it("chunks appends at Notion's 100-block request limit", async () => {
    const appendChildren = vi.fn(async (_pageId: string, children: unknown[]) => children.length);
    const notion = fakePort({ appendChildren });

    const markdown = Array.from({ length: 250 }, (_, i) => `line ${i}`).join("\n");
    const res = await appendBlockImpl(fakeCtx(), { pageId: "page_1", markdown }, { notion });

    expect(appendChildren).toHaveBeenCalledTimes(3);
    expect(appendChildren.mock.calls.map((c) => (c[1] as unknown[]).length)).toEqual([
      100, 100, 50,
    ]);
    expect(appendChildren.mock.calls.every((c) => c[0] === "page_1")).toBe(true);
    expect(res).toEqual({ pageId: "page_1", appended: 250 });
  });
});

describe("pageToMarkdownImpl", () => {
  it("reads child blocks and renders markdown, separating top-level blocks with a blank line", async () => {
    const notion = fakePort({
      listChildren: vi.fn(async () => [
        { type: "heading_1", heading_1: { rich_text: [{ plain_text: "Title" }] } },
        { type: "paragraph", paragraph: { rich_text: [{ plain_text: "body" }] } },
      ]),
    });

    const res = await pageToMarkdownImpl(fakeCtx(), { pageId: "page_1" }, { notion });
    expect(res).toEqual({ markdown: "# Title\n\nbody", blocks: 2 });
  });

  it("recursively fetches and nests children for blocks with has_children", async () => {
    const listChildren = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: "b1",
          type: "bulleted_list_item",
          has_children: true,
          bulleted_list_item: { rich_text: [{ plain_text: "Parent" }] },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "b1a",
          type: "bulleted_list_item",
          bulleted_list_item: { rich_text: [{ plain_text: "Child" }] },
        },
      ]);
    const notion = fakePort({ listChildren });

    const res = await pageToMarkdownImpl(fakeCtx(), { pageId: "page_1" }, { notion });

    expect(listChildren).toHaveBeenNthCalledWith(1, "page_1");
    expect(listChildren).toHaveBeenNthCalledWith(2, "b1");
    expect(res.markdown).toBe("- Parent\n  - Child");
    expect(res.blocks).toBe(1);
  });

  it("does not descend into a child_page's own block tree", async () => {
    const listChildren = vi.fn(async () => [
      {
        id: "cp1",
        type: "child_page",
        has_children: true,
        child_page: { title: "Sub page" },
      },
    ]);
    const notion = fakePort({ listChildren });

    await pageToMarkdownImpl(fakeCtx(), { pageId: "page_1" }, { notion });

    expect(listChildren).toHaveBeenCalledTimes(1);
    expect(listChildren).toHaveBeenCalledWith("page_1");
  });

  it("caps recursion depth against a pathologically deep (or cyclic) nesting", async () => {
    const listChildren = vi.fn(async () => [
      {
        id: "b1",
        type: "bulleted_list_item",
        has_children: true,
        bulleted_list_item: { rich_text: [{ plain_text: "nested" }] },
      },
    ]);
    const notion = fakePort({ listChildren });

    await pageToMarkdownImpl(fakeCtx(), { pageId: "page_1" }, { notion });

    // Every call returns another has_children block, so without a depth cap
    // this would recurse forever. It must terminate after a bounded number
    // of calls.
    expect(listChildren.mock.calls.length).toBeGreaterThan(1);
    expect(listChildren.mock.calls.length).toBeLessThanOrEqual(10);
  });
});

describe("getPageImpl", () => {
  it("retrieves and simplifies the page", async () => {
    const retrievePage = vi.fn(async () => rawPage);
    const res = await getPageImpl(fakeCtx(), { pageId: "page_1" }, { notion: fakePort({ retrievePage }) });
    expect(retrievePage).toHaveBeenCalledWith("page_1");
    expect(res).toEqual(expect.objectContaining({ id: "page_1", title: "Hello" }));
  });
});

describe("searchImpl", () => {
  it("delegates with the default limit and simplifies page + database hits", async () => {
    const search = vi.fn(async () => [
      {
        object: "page",
        id: "page_1",
        url: "https://notion.so/page_1",
        properties: { Name: { type: "title", title: [{ plain_text: "A Page" }] } },
      },
      {
        object: "database",
        id: "db_1",
        url: "https://notion.so/db_1",
        title: [{ plain_text: "A Database" }],
      },
    ]);
    const res = await searchImpl(
      fakeCtx(),
      { query: "hello", filter: { property: "object", value: "page" } },
      { notion: fakePort({ search }) },
    );
    expect(search).toHaveBeenCalledWith("hello", { property: "object", value: "page" }, 50);
    expect(res).toEqual([
      { id: "page_1", title: "A Page", url: "https://notion.so/page_1", object: "page" },
      { id: "db_1", title: "A Database", url: "https://notion.so/db_1", object: "database" },
    ]);
  });
});

describe("updatePropertiesImpl", () => {
  it("builds a properties payload and updates the page", async () => {
    const updatePage = vi.fn(async () => rawPage);
    const notion = fakePort({ updatePage });
    const res = await updatePropertiesImpl(
      fakeCtx(),
      { pageId: "page_1", properties: { Priority: "P1", Done: true, Skip: null } },
      { notion },
    );
    expect(updatePage).toHaveBeenCalledWith("page_1", {
      Priority: { rich_text: [{ type: "text", text: { content: "P1" } }] },
      Done: { checkbox: true },
    });
    expect(res.id).toBe("page_1");
  });
});

describe("createDatabaseImpl", () => {
  it("builds a title rich-text array, passes the schema through, and returns the ref", async () => {
    const createDatabase = vi.fn(async () => ({ id: "db_9", url: "https://notion.so/db_9" }));
    const notion = fakePort({ createDatabase });
    const schema = { Name: { title: {} }, Done: { checkbox: {} } };
    const res = await createDatabaseImpl(
      fakeCtx(),
      { parentPageId: "page_1", title: "Tracker", properties: schema },
      { notion },
    );
    expect(createDatabase).toHaveBeenCalledWith(
      "page_1",
      [{ type: "text", text: { content: "Tracker" } }],
      schema,
    );
    expect(res).toEqual({ id: "db_9", url: "https://notion.so/db_9" });
  });
});

describe("createCommentImpl", () => {
  it("creates a page comment from plain text and flattens the result", async () => {
    const createComment = vi.fn(async () => ({
      id: "comment_1",
      parent: { type: "page_id", page_id: "page_1" },
      rich_text: [{ plain_text: "Hello" }],
      created_time: "2026-07-01T00:00:00Z",
      last_edited_time: "2026-07-01T00:00:00Z",
    }));

    const res = await createCommentImpl(
      fakeCtx(),
      {
        parent: { type: "page_id", pageId: "page_1" },
        text: "Hello",
      },
      { notion: fakePort({ createComment }) },
    );

    expect(createComment).toHaveBeenCalledWith({
      parent: { type: "page_id", pageId: "page_1" },
      richText: [{ type: "text", text: { content: "Hello" } }],
    });
    expect(res).toEqual({
      id: "comment_1",
      parentType: "page_id",
      parentId: "page_1",
      text: "Hello",
      createdTime: "2026-07-01T00:00:00Z",
      lastEditedTime: "2026-07-01T00:00:00Z",
    });
  });

  it("rejects ambiguous or empty comment content", async () => {
    await expect(
      createCommentImpl(fakeCtx(), {
        parent: { type: "block_id", blockId: "block_1" },
        text: "Hello",
        richText: [{ type: "text", text: { content: "Hello" } }],
      }),
    ).rejects.toThrow(/either text or richText/);
    await expect(
      createCommentImpl(fakeCtx(), { parent: { type: "block_id", blockId: "block_1" } }),
    ).rejects.toThrow(/either text or richText/);
  });
});

describe("listCommentsImpl", () => {
  it("lists comments with cursor pagination metadata", async () => {
    const rawComment: RawComment = {
      id: "comment_1",
      parent: { type: "block_id", block_id: "block_1" },
      rich_text: [{ plain_text: "Hello" }],
      created_time: "2026-07-01T00:00:00Z",
      last_edited_time: "2026-07-01T00:00:00Z",
    };
    const listComments = vi.fn(async () => ({
      results: [rawComment],
      hasMore: true,
      nextCursor: "next_1",
    }));

    const res = await listCommentsImpl(
      fakeCtx(),
      { blockId: "block_1", pageSize: 10, startCursor: "cursor_1", limit: 10 },
      { notion: fakePort({ listComments }) },
    );

    expect(listComments).toHaveBeenCalledWith({
      blockId: "block_1",
      pageSize: 10,
      startCursor: "cursor_1",
      limit: 10,
    });
    expect(res).toEqual({
      comments: [simplifyComment(rawComment)],
      hasMore: true,
      nextCursor: "next_1",
    });
  });
});

describe("listBlocksImpl", () => {
  it("returns top-level blocks with ids, plain text, hasChildren, and cursor metadata", async () => {
    const listBlocks = vi.fn(async () => ({
      results: [
        { id: "b1", type: "heading_2", heading_2: { rich_text: [{ plain_text: "Pricing" }] } },
        {
          id: "b2",
          type: "paragraph",
          has_children: true,
          paragraph: { rich_text: [{ plain_text: "Render offers " }, { plain_text: "a free tier." }] },
        },
        { id: "b3", type: "divider", divider: {} },
      ],
      hasMore: true,
      nextCursor: "next_1",
    }));

    const res = await listBlocksImpl(fakeCtx(), { pageId: "page_1" }, { notion: fakePort({ listBlocks }) });

    expect(listBlocks).toHaveBeenCalledWith({ pageId: "page_1", pageSize: 100, limit: 200 });
    expect(res).toEqual({
      blocks: [
        { id: "b1", type: "heading_2", text: "Pricing", hasChildren: false },
        { id: "b2", type: "paragraph", text: "Render offers a free tier.", hasChildren: true },
        { id: "b3", type: "divider", text: "", hasChildren: false },
      ],
      hasMore: true,
      nextCursor: "next_1",
    });
  });

  it("passes through a custom limit and a startCursor", async () => {
    const listBlocks = vi.fn(async () => ({ results: [], hasMore: false, nextCursor: null }));
    const res = await listBlocksImpl(
      fakeCtx(),
      { pageId: "page_1", limit: 10, startCursor: "cursor_1" },
      { notion: fakePort({ listBlocks }) },
    );
    expect(listBlocks).toHaveBeenCalledWith({
      pageId: "page_1",
      pageSize: 10,
      limit: 10,
      startCursor: "cursor_1",
    });
    expect(res).toEqual({ blocks: [], hasMore: false, nextCursor: null });
  });
});

describe("archivePageImpl", () => {
  it("archives the page and echoes the id", async () => {
    const archivePage = vi.fn(async () => rawPage);
    const notion = fakePort({ archivePage });
    const res = await archivePageImpl(fakeCtx(), { pageId: "page_1" }, { notion });
    expect(archivePage).toHaveBeenCalledWith("page_1");
    expect(res).toEqual({ id: "page_1", archived: true });
  });
});

describe("listUsersImpl", () => {
  it("delegates with the default limit and simplifies each user", async () => {
    const listUsers = vi.fn(async () => [
      { id: "u1", name: "Ada", type: "person" },
      { id: "u2", name: null, type: "bot" },
    ]);
    const res = await listUsersImpl(fakeCtx(), {}, { notion: fakePort({ listUsers }) });
    expect(listUsers).toHaveBeenCalledWith(100);
    expect(res).toEqual([
      { id: "u1", name: "Ada", type: "person" },
      { id: "u2", name: "", type: "bot" },
    ]);
  });
});

it.each(["notion.appendBlock"])(
  "disables automatic retries for %s",
  (name) => {
    expect(TaskRegistry.getInstance().get(name)?.options?.retry?.max_retries).toBe(0);
  },
);
