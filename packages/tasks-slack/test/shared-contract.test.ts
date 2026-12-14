import { readFileSync } from "node:fs";
import { TaskRegistry } from "@renderinc/sdk/workflows";
import { fakeCtx } from "@render-lab/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as tasks from "../src/index.js";
import { webApiPort, webhookPort, type SlackDeps, type WebFetchLike } from "../src/client.js";

const fixtures = JSON.parse(readFileSync(new URL("../../../contracts/slack.json", import.meta.url), "utf8"));

afterEach(() => vi.restoreAllMocks());

describe("shared TypeScript/Python Slack contract", () => {
  it("covers every registered Slack task", () => {
    expect([...new Set(fixtures.map((c: any) => c.task))].sort()).toEqual(
      TaskRegistry.getInstance().getAllTaskNames().filter((name) => name.startsWith("slack.")).sort(),
    );
  });

  for (const fixture of fixtures) {
    it(fixture.id, async () => {
      const responses = structuredClone(fixture.responses);
      const requests: unknown[] = [];
      vi.spyOn(console, "log").mockImplementation(() => {});
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => { throw new Error("Network forbidden in contract tests"); });
      const fetchImpl: WebFetchLike = async (url, init) => {
        const response = responses.shift();
        if (!response) throw new Error(`Unexpected request: ${url}`);
        let body: unknown = init.body ?? null;
        if (init.headers["content-type"]?.startsWith("application/json") && init.body) {
          body = JSON.parse(init.body);
        }
        requests.push({ url, method: init.method, headers: init.headers, body });
        return new Response(response.json === undefined ? response.text ?? "" : JSON.stringify(response.json), {
          status: response.status ?? 200,
          headers: response.headers,
        });
      };
      const env = fixture.environment;
      const deps: SlackDeps = {
        slack: webhookPort({ fetchImpl, env }),
        ...(env.SLACK_BOT_TOKEN ? { web: webApiPort({ fetchImpl, env }) } : {}),
      };
      const operation = fixture.task.split(".")[1];
      const impl = (tasks as unknown as Record<string, Function>)[`${operation}Impl`];
      if (fixture.expected.errorContains) {
        const result = impl(fakeCtx(), fixture.input, deps);
        for (const part of fixture.expected.errorContains) await expect(result).rejects.toThrow(part);
      } else if (fixture.expected.error !== undefined) {
        await expect(impl(fakeCtx(), fixture.input, deps)).rejects.toThrow(fixture.expected.error);
      } else {
        const result = await impl(fakeCtx(), fixture.input, deps);
        expect(JSON.parse(JSON.stringify(result))).toEqual(fixture.expected.output);
      }
      expect(responses).toEqual([]);
      expect(requests).toEqual(fixture.expected.requests);
      const retry = TaskRegistry.getInstance().get(fixture.task)?.options?.retry;
      expect({ maxRetries: retry?.max_retries, waitDurationMs: retry?.wait_duration_ms, backoffScaling: retry?.factor }).toEqual(fixture.expected.retry);
    });
  }
});
