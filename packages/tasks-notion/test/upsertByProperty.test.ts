import { describe, expect, it, vi } from "vitest";
import { fakeCtx } from "@render-lab/test-utils";

import { upsertByPropertyImpl } from "../src/upsertByProperty.js";
import type { NotionDeps, NotionPort } from "../src/client.js";

function fakeDeps(port: Partial<NotionPort>): NotionDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    notion: {
      queryDatabase: port.queryDatabase ?? (notCalled("queryDatabase") as any),
      queryDataSource: port.queryDataSource ?? (notCalled("queryDataSource") as any),
      createPage: port.createPage ?? (notCalled("createPage") as any),
      updatePage: port.updatePage ?? (notCalled("updatePage") as any),
      appendChildren: port.appendChildren ?? (notCalled("appendChildren") as any),
      listChildren: port.listChildren ?? (notCalled("listChildren") as any),
      retrievePage: port.retrievePage ?? (notCalled("retrievePage") as any),
      search: port.search ?? (notCalled("search") as any),
      archivePage: port.archivePage ?? (notCalled("archivePage") as any),
      createDatabase: port.createDatabase ?? (notCalled("createDatabase") as any),
      listUsers: port.listUsers ?? (notCalled("listUsers") as any),
      createComment: port.createComment ?? (notCalled("createComment") as any),
      listComments: port.listComments ?? (notCalled("listComments") as any),
    } as NotionPort,
  };
}

/** A raw Notion page, minimal but shaped the way simplifyPage expects. */
const rawPage = (id: string, createdTime: string, props: Record<string, unknown> = {}) => ({
  id,
  url: `https://notion.so/${id}`,
  created_time: createdTime,
  last_edited_time: createdTime,
  properties: props,
});

const INPUT = {
  dataSourceId: "ds-1",
  databaseId: "db-1",
  matchProperty: "Thread ID",
  matchValue: "thread-abc",
};

describe("upsertByPropertyImpl", () => {
  it("filters on the match property with rich_text by default", async () => {
    const queryDataSource = vi.fn(async () => ({
      results: [rawPage("p-1", "2026-01-01T00:00:00Z")],
      hasMore: false,
      nextCursor: undefined,
    }));
    const updatePage = vi.fn(async () => rawPage("p-1", "2026-01-01T00:00:00Z"));

    await upsertByPropertyImpl(
      fakeCtx(),
      { ...INPUT, properties: { Status: "Drafted" } },
      fakeDeps({ queryDataSource, updatePage }),
    );

    expect(queryDataSource).toHaveBeenCalledWith(
      expect.objectContaining({
        dataSourceId: "ds-1",
        filter: { property: "Thread ID", rich_text: { equals: "thread-abc" } },
      }),
    );
  });

  it("honours an explicit matchType, since the filter must suit the column", async () => {
    const queryDataSource = vi.fn(async () => ({
      results: [rawPage("p-1", "2026-01-01T00:00:00Z")],
      hasMore: false,
      nextCursor: undefined,
    }));

    await upsertByPropertyImpl(
      fakeCtx(),
      { ...INPUT, matchType: "url" },
      fakeDeps({ queryDataSource }),
    );

    expect(queryDataSource).toHaveBeenCalledWith(
      expect.objectContaining({ filter: { property: "Thread ID", url: { equals: "thread-abc" } } }),
    );
  });

  it("updates an existing row rather than creating a second one", async () => {
    const queryDataSource = vi.fn(async () => ({
      results: [rawPage("p-1", "2026-01-01T00:00:00Z")],
      hasMore: false,
      nextCursor: undefined,
    }));
    const updatePage = vi.fn(async () => rawPage("p-1", "2026-01-01T00:00:00Z"));

    const res = await upsertByPropertyImpl(
      fakeCtx(),
      { ...INPUT, properties: { Status: "Drafted" } },
      fakeDeps({ queryDataSource, updatePage }),
    );

    expect(updatePage).toHaveBeenCalledWith("p-1", {
      Status: { rich_text: [{ type: "text", text: { content: "Drafted" } }] },
    });
    expect(res.created).toBe(false);
    expect(res.matched).toBe(1);
    // createPage is un-stubbed, so creating would have thrown.
  });

  it("treats the oldest row as canonical when duplicates already exist", async () => {
    const queryDataSource = vi.fn(async () => ({
      results: [
        rawPage("newer", "2026-02-01T00:00:00Z"),
        rawPage("older", "2026-01-01T00:00:00Z"),
      ],
      hasMore: false,
      nextCursor: undefined,
    }));
    const updatePage = vi.fn(async () => rawPage("older", "2026-01-01T00:00:00Z"));

    const res = await upsertByPropertyImpl(
      fakeCtx(),
      { ...INPUT, properties: { Status: "Replied" } },
      fakeDeps({ queryDataSource, updatePage }),
    );

    expect(updatePage.mock.calls[0]![0]).toBe("older");
    expect(res.matched).toBe(2);
  });

  it("creates when nothing matches, writing the body only on create", async () => {
    let call = 0;
    const queryDataSource = vi.fn(async () => {
      call++;
      return call === 1
        ? { results: [], hasMore: false, nextCursor: undefined }
        : { results: [rawPage("new-1", "2026-03-01T00:00:00Z")], hasMore: false, nextCursor: undefined };
    });
    const createPage = vi.fn(async () => rawPage("new-1", "2026-03-01T00:00:00Z"));

    const res = await upsertByPropertyImpl(
      fakeCtx(),
      { ...INPUT, title: "Acme sponsorship", markdown: "# notes" },
      fakeDeps({ queryDataSource, createPage }),
    );

    expect(createPage).toHaveBeenCalledTimes(1);
    const [dbId, props, children] = createPage.mock.calls[0]!;
    expect(dbId).toBe("db-1");
    expect(props).toHaveProperty("Name");
    expect(Array.isArray(children)).toBe(true);
    expect(res.created).toBe(true);
    expect(res.deduped).toBe(false);
  });

  it("falls back to the match value as the title when none is given", async () => {
    let call = 0;
    const queryDataSource = vi.fn(async () => {
      call++;
      return call === 1
        ? { results: [], hasMore: false, nextCursor: undefined }
        : { results: [rawPage("new-1", "2026-03-01T00:00:00Z")], hasMore: false, nextCursor: undefined };
    });
    const createPage = vi.fn(async () => rawPage("new-1", "2026-03-01T00:00:00Z"));

    await upsertByPropertyImpl(fakeCtx(), INPUT, fakeDeps({ queryDataSource, createPage }));

    const props = createPage.mock.calls[0]![1] as Record<string, any>;
    expect(props.Name.title[0].text.content).toBe("thread-abc");
  });

  it("resolves a create race by updating the older row and archiving its own duplicate", async () => {
    // First query: empty, so this call creates. Second query: a concurrent run
    // created an older row too.
    let call = 0;
    const queryDataSource = vi.fn(async () => {
      call++;
      if (call === 1) return { results: [], hasMore: false, nextCursor: undefined };
      return {
        results: [
          rawPage("mine", "2026-01-01T00:00:02Z"),
          rawPage("theirs", "2026-01-01T00:00:01Z"),
        ],
        hasMore: false,
        nextCursor: undefined,
      };
    });
    const createPage = vi.fn(async () => rawPage("mine", "2026-01-01T00:00:02Z"));
    const updatePage = vi.fn(async () => rawPage("theirs", "2026-01-01T00:00:01Z"));
    const archivePage = vi.fn(async () => rawPage("mine", "2026-01-01T00:00:02Z"));

    const res = await upsertByPropertyImpl(
      fakeCtx(),
      { ...INPUT, properties: { Status: "New" } },
      fakeDeps({ queryDataSource, createPage, updatePage, archivePage }),
    );

    // The older row wins and receives the properties.
    expect(updatePage.mock.calls[0]![0]).toBe("theirs");
    // This call cleans up only the duplicate it created itself.
    expect(archivePage).toHaveBeenCalledWith("mine");
    expect(res.id).toBe("theirs");
    expect(res.created).toBe(false);
    expect(res.deduped).toBe(true);
  });

  it("keeps its own row and archives nothing when it won the race", async () => {
    let call = 0;
    const queryDataSource = vi.fn(async () => {
      call++;
      if (call === 1) return { results: [], hasMore: false, nextCursor: undefined };
      return {
        results: [rawPage("mine", "2026-01-01T00:00:00Z")],
        hasMore: false,
        nextCursor: undefined,
      };
    });
    const createPage = vi.fn(async () => rawPage("mine", "2026-01-01T00:00:00Z"));

    const res = await upsertByPropertyImpl(fakeCtx(), INPUT, fakeDeps({ queryDataSource, createPage }));

    // archivePage is un-stubbed, so archiving anything would have thrown.
    expect(res.created).toBe(true);
    expect(res.deduped).toBe(false);
  });

  it("skips the update call entirely when no properties are given", async () => {
    const queryDataSource = vi.fn(async () => ({
      results: [rawPage("p-1", "2026-01-01T00:00:00Z")],
      hasMore: false,
      nextCursor: undefined,
    }));

    // updatePage is un-stubbed: calling it would throw.
    const res = await upsertByPropertyImpl(fakeCtx(), INPUT, fakeDeps({ queryDataSource }));

    expect(res.created).toBe(false);
    expect(res.id).toBe("p-1");
  });
});
