import { readFileSync } from "node:fs";
import { fakeCtx } from "@render-lab/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { appendBlockImpl } from "../src/appendBlock.js";
import { getPageImpl } from "../src/getPage.js";
import { notionPort } from "../src/client.js";
import { pageToMarkdownImpl } from "../src/pageToMarkdown.js";

const fixtures = JSON.parse(readFileSync(new URL("../../../contracts/notion.json", import.meta.url), "utf8"));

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
      const response = fixture.requests[requests.length]?.response;
      requests.push({
        method: init.method,
        path: pathname + search,
        ...(init.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      if (!response) throw new Error("Unexpected request to " + pathname);
      return Response.json(response);
    });
    const operations = {
      "notion.pageToMarkdown": pageToMarkdownImpl,
      "notion.appendBlock": appendBlockImpl,
      "notion.getPage": getPageImpl,
    };
    const operation = operations[fixture.task as keyof typeof operations];
    const result = await operation(fakeCtx(), fixture.input, { notion: notionPort() });
    expect(requests).toEqual(fixture.requests.map(({ response, ...request }: Record<string, unknown>) => request));
    expect(result).toEqual(fixture.expected);
  });
}
