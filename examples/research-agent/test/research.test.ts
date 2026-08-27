import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { runResearchImpl, type ResearchOperations } from "../src/pipeline.js";

describe("research-agent config", () => {
  it("throws with guidance when no topic is set", () => {
    expect(() => loadConfig({}, {})).toThrow(/RESEARCH_TOPIC/);
    expect(() => loadConfig({}, {})).toThrow(/research\.run/);
  });

  it("lets input override the environment", () => {
    const cfg = loadConfig(
      { topic: "from input", model: "input/model" },
      { RESEARCH_TOPIC: "from env", LLM_MODEL: "env/model" },
    );
    expect(cfg.topic).toBe("from input");
    expect(cfg.model).toBe("input/model");
  });

  it("applies the documented defaults", () => {
    const cfg = loadConfig({ topic: "t" }, {});
    expect(cfg.maxSources).toBe(8);
    expect(cfg.maxSourceChars).toBe(8_000);
    expect(cfg.notionTitleProperty).toBe("Name");
    expect(cfg.dryRun).toBe(true);
  });

  it("clamps maxSources to 1 through 25", () => {
    expect(loadConfig({ topic: "t", maxSources: 0 }, {}).maxSources).toBe(1);
    expect(loadConfig({ topic: "t", maxSources: 100 }, {}).maxSources).toBe(25);
    expect(loadConfig({ topic: "t", maxSources: 5 }, {}).maxSources).toBe(5);
  });

  it("clamps maxSourceChars to 1,000 through 50,000", () => {
    expect(loadConfig({ topic: "t", maxSourceChars: 10 }, {}).maxSourceChars).toBe(
      1_000,
    );
    expect(
      loadConfig({ topic: "t", maxSourceChars: 999_999 }, {}).maxSourceChars,
    ).toBe(50_000);
    expect(
      loadConfig({ topic: "t", maxSourceChars: 4_000 }, {}).maxSourceChars,
    ).toBe(4_000);
  });

  it("reads DRY_RUN=false as a real write", () => {
    expect(loadConfig({ topic: "t" }, { DRY_RUN: "false" }).dryRun).toBe(false);
    expect(loadConfig({ topic: "t" }, { DRY_RUN: "true" }).dryRun).toBe(true);
  });
});

describe("research-agent composition", () => {
  it("discovers, scrapes, summarizes, synthesizes, and upserts a report", async () => {
    const search: ResearchOperations["search"] = vi.fn(async () => ({
      requestId: "req_1",
      searchType: "auto",
      costDollars: 0.01,
      results: [
        {
          id: "https://example.com/a",
          url: "https://example.com/a",
          title: "Source A",
          publishedDate: null,
          author: null,
        },
        {
          id: "https://example.com/b",
          url: "https://example.com/b",
          title: "Source B",
          publishedDate: null,
          author: null,
        },
      ],
    }));
    const startBatchScrape: ResearchOperations["startBatchScrape"] = vi.fn(
      async () => ({
        jobId: "batch_1",
        kind: "batch",
        statusUrl: "https://api.firecrawl.dev/v2/batch/scrape/batch_1",
      }),
    );
    const awaitBatchScrape: ResearchOperations["awaitBatchScrape"] = vi.fn(
      async () => ({
        jobId: "batch_1",
        kind: "batch",
        status: "completed",
        completed: 2,
        total: 2,
        creditsUsed: 2,
        expiresAt: "2026-07-14T00:00:00Z",
      }),
    );
    const getJobResults: ResearchOperations["getJobResults"] = vi
      .fn()
      .mockResolvedValueOnce({
        job: {
          jobId: "batch_1",
          kind: "batch",
          status: "completed",
          completed: 2,
          total: 2,
          creditsUsed: 2,
          expiresAt: "2026-07-14T00:00:00Z",
        },
        documents: [{
          url: "https://example.com/a",
          title: "Source A",
          description: "",
          statusCode: 200,
          markdown: "A".repeat(12_000),
        }],
        nextCursor: "https://api.firecrawl.dev/v2/batch/scrape/batch_1?skip=1",
      })
      .mockResolvedValueOnce({
        job: {
          jobId: "batch_1",
          kind: "batch",
          status: "completed",
          completed: 2,
          total: 2,
          creditsUsed: 2,
          expiresAt: "2026-07-14T00:00:00Z",
        },
        documents: [{
          url: "https://example.com/b",
          title: "Source B",
          description: "",
          statusCode: 200,
          markdown: "Source B body",
        }],
        nextCursor: null,
      });
    const summarize: ResearchOperations["summarize"] = vi.fn(async (input) => ({
      summary: `Summary of ${input.text.slice(0, 1)}`,
      model: "test/model",
    }));
    const complete: ResearchOperations["complete"] = vi.fn(async () => ({
      text: [
        "# Durable workflows",
        "## Key findings",
        "- Finding",
        "## Sources",
        "- [Source A](https://example.com/a)",
        "- [Source B](https://example.com/b)",
      ].join("\n"),
      model: "test/model",
    }));
    const upsertPage: ResearchOperations["upsertPage"] = vi.fn(async (input) => ({
      id: "page_1",
      url: "https://notion.so/page_1",
      title: input.title,
      properties: {},
      createdTime: "2026-07-13T00:00:00Z",
      lastEditedTime: "2026-07-13T00:00:00Z",
    }));
    const operations: ResearchOperations = {
      search,
      startBatchScrape,
      awaitBatchScrape,
      getJobResults,
      summarize,
      complete,
      upsertPage,
    };

    const result = await runResearchImpl(
      fakeCtx(),
      {
        topic: "Durable workflows",
        maxSources: 2,
        maxSourceChars: 8_000,
        notionDatabaseId: "db_1",
        dryRun: false,
      },
      operations,
    );

    expect(startBatchScrape).toHaveBeenCalledWith(
      expect.objectContaining({
        urls: ["https://example.com/a", "https://example.com/b"],
      }),
    );
    expect(awaitBatchScrape).toHaveBeenCalledWith({ jobId: "batch_1" });
    expect(getJobResults).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        jobId: "batch_1",
        cursor: "https://api.firecrawl.dev/v2/batch/scrape/batch_1?skip=1",
      }),
    );
    expect(summarize).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ text: "A".repeat(8_000) }),
    );
    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining("https://example.com/a"),
      }),
    );
    expect(upsertPage).toHaveBeenCalledWith(
      expect.objectContaining({
        databaseId: "db_1",
        title: "Research: Durable workflows",
        markdown: expect.stringContaining("[Source A](https://example.com/a)"),
      }),
    );
    expect(result).toEqual({
      topic: "Durable workflows",
      sourcesDiscovered: 2,
      sourcesRead: 2,
      reportChars: expect.any(Number),
      notionUrl: "https://notion.so/page_1",
      dryRun: false,
    });
  });

  it("skips Notion and prints in dry-run mode", async () => {
    const operations = baseOperations();
    const result = await runResearchImpl(
      fakeCtx(),
      { topic: "Durable workflows", maxSources: 2, notionDatabaseId: "db_1" },
      operations,
    );
    expect(operations.upsertPage).not.toHaveBeenCalled();
    expect(result.notionUrl).toBeNull();
    expect(result.dryRun).toBe(true);
  });

  it("throws when Exa returns no usable URLs", async () => {
    const operations = baseOperations();
    operations.search = vi.fn(async () => ({
      requestId: "req_1",
      searchType: "auto",
      costDollars: null,
      results: [],
    }));
    await expect(
      runResearchImpl(fakeCtx(), { topic: "Durable workflows" }, operations),
    ).rejects.toThrow(/no usable URLs/);
  });

  it("rejects a repeated pagination cursor to avoid a loop", async () => {
    const operations = baseOperations();
    const page = (nextCursor: string | null) => ({
      job: {
        jobId: "batch_1",
        kind: "batch" as const,
        status: "completed" as const,
        completed: 3,
        total: 3,
        creditsUsed: 3,
        expiresAt: "2026-07-14T00:00:00Z",
      },
      documents: [{
        url: "https://example.com/a",
        title: "Source A",
        description: "",
        statusCode: 200,
        markdown: "body",
      }],
      nextCursor,
    });
    operations.getJobResults = vi
      .fn()
      .mockResolvedValueOnce(page("cursor_1"))
      .mockResolvedValueOnce(page("cursor_1"));
    await expect(
      runResearchImpl(
        fakeCtx(),
        { topic: "Durable workflows", maxSources: 3, dryRun: false },
        operations,
      ),
    ).rejects.toThrow(/repeated pagination cursor/);
  });

  it("throws when no readable Markdown source remains", async () => {
    const operations = baseOperations();
    operations.getJobResults = vi.fn(async () => ({
      job: {
        jobId: "batch_1",
        kind: "batch",
        status: "completed",
        completed: 2,
        total: 2,
        creditsUsed: 2,
        expiresAt: "2026-07-14T00:00:00Z",
      },
      documents: [{
        url: "https://example.com/a",
        title: "Source A",
        description: "",
        statusCode: 200,
        markdown: "   ",
      }],
      nextCursor: null,
    }));
    await expect(
      runResearchImpl(fakeCtx(), { topic: "Durable workflows" }, operations),
    ).rejects.toThrow(/No readable Markdown source/);
  });
});

/** A minimal happy-path operation set the edge-case tests selectively override. */
function baseOperations(): ResearchOperations {
  return {
    search: vi.fn(async () => ({
      requestId: "req_1",
      searchType: "auto",
      costDollars: null,
      results: [
        {
          id: "https://example.com/a",
          url: "https://example.com/a",
          title: "Source A",
          publishedDate: null,
          author: null,
        },
      ],
    })),
    startBatchScrape: vi.fn(async () => ({
      jobId: "batch_1",
      kind: "batch",
      statusUrl: "https://api.firecrawl.dev/v2/batch/scrape/batch_1",
    })),
    awaitBatchScrape: vi.fn(async () => ({
      jobId: "batch_1",
      kind: "batch",
      status: "completed",
      completed: 1,
      total: 1,
      creditsUsed: 1,
      expiresAt: "2026-07-14T00:00:00Z",
    })),
    getJobResults: vi.fn(async () => ({
      job: {
        jobId: "batch_1",
        kind: "batch",
        status: "completed",
        completed: 1,
        total: 1,
        creditsUsed: 1,
        expiresAt: "2026-07-14T00:00:00Z",
      },
      documents: [{
        url: "https://example.com/a",
        title: "Source A",
        description: "",
        statusCode: 200,
        markdown: "Source A body",
      }],
      nextCursor: null,
    })),
    summarize: vi.fn(async () => ({ summary: "summary", model: "test/model" })),
    complete: vi.fn(async () => ({
      text: "## Key findings\n- Finding\n## Sources\n- [Source A](https://example.com/a)",
      model: "test/model",
    })),
    upsertPage: vi.fn(async (input) => ({
      id: "page_1",
      url: "https://notion.so/page_1",
      title: input.title,
      properties: {},
      createdTime: "2026-07-13T00:00:00Z",
      lastEditedTime: "2026-07-13T00:00:00Z",
    })),
  };
}
