import { readFileSync } from "node:fs";
import { TaskRegistry } from "@renderinc/sdk/workflows";
import { fakeCtx } from "@render-lab/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { appendBlockImpl } from "../src/appendBlock.js";
import { getPageImpl } from "../src/getPage.js";
import { notionPort } from "../src/client.js";
import { pageToMarkdownImpl } from "../src/pageToMarkdown.js";

const fixtures = JSON.parse(readFileSync(new URL("../../../contracts/notion.json", import.meta.url), "utf8"));

const operations = {
  "notion.pageToMarkdown": pageToMarkdownImpl,
  "notion.appendBlock": appendBlockImpl,
  "notion.getPage": getPageImpl,
};

it("covers each Markdown and relation operation in the shared fixture", () => {
  expect(new Set(fixtures.map((f: { task: string }) => f.task))).toEqual(new Set(Object.keys(operations)));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

for (const fixture of fixtures) {
  it(fixture.id, async () => {
    const requests: unknown[] = [];
    vi.stubEnv("NOTION_TOKEN", "fixture");
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const { pathname, search } = new URL(url);
      const step = fixture.requests[requests.length];
      requests.push({
        method: init.method,
        path: pathname + search,
        ...(init.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      if (!step) throw new Error("Unexpected request to " + pathname);
      return Response.json(step.response, { status: step.status ?? 200 });
    });
    const operation = operations[fixture.task as keyof typeof operations];
    const result = operation(fakeCtx(), fixture.input, { notion: notionPort() });
    if (fixture.error) {
      await expect(result).rejects.toMatchObject({
        status: fixture.error.status,
        message: expect.stringContaining(fixture.error.detail),
      });
    } else {
      expect(await result).toEqual(fixture.expected);
    }
    expect(requests).toEqual(fixture.requests.map(
      ({ response, status, ...request }: Record<string, unknown>) => request,
    ));
    const retry = TaskRegistry.getInstance().get(fixture.task)?.options?.retry;
    expect([retry?.max_retries, retry?.wait_duration_ms, retry?.factor]).toEqual(fixture.retry);
  });
}
