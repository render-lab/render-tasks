import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { listNewErrorsImpl, type SentryIssue } from "@render-lab/tasks-sentry";
import { classifyImpl } from "@render-lab/tasks-llm";
import type { ChatRequest, ChatResult } from "@render-lab/tasks-llm";
import { createIssueImpl } from "@render-lab/tasks-jira";
import { triggerImpl } from "@render-lab/tasks-pagerduty";
import { postMessageImpl } from "@render-lab/tasks-slack";
import { DEFAULT_LABELS, severityFor, shouldPage } from "../src/config.js";

// Tier 1: composition test. Wires the package *impls* together with fakes
// injected at each vendor boundary — no network, no secrets. Proves the data
// flows Sentry error -> classification -> Jira issue -> PagerDuty page (dedup on
// the Sentry shortId) -> Slack digest (with the Jira key).

const chatReturning =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

const criticalError: SentryIssue = {
  id: "1",
  shortId: "BACKEND-1A",
  title: "TypeError: undefined is not a function",
  culprit: "handleRequest(server.ts)",
  level: "error",
  count: 42,
  permalink: "https://sentry.io/organizations/acme/issues/1/",
  firstSeen: "2026-07-08T00:00:00Z",
  lastSeen: "2026-07-08T01:00:00Z",
  status: "unresolved",
};

describe("incident-response composition", () => {
  it("files a Jira issue, pages PagerDuty with the Sentry shortId, and links the key in the digest", async () => {
    // 1) List errors from a fake Sentry port; query/limit must reach the port.
    const listIssues = vi.fn(async () => [criticalError]);
    const errors = await listNewErrorsImpl(
      fakeCtx(),
      { project: "backend", limit: 10 },
      { sentry: { listIssues } } as any,
    );
    expect(listIssues).toHaveBeenCalledTimes(1);
    expect(listIssues.mock.calls[0]).toEqual(["backend", undefined, 10]);
    expect(errors).toHaveLength(1);

    // 2) Classify severity with a fake LLM chat.
    const classified = await classifyImpl(
      fakeCtx(),
      { text: errors[0]!.title, labels: DEFAULT_LABELS, maxLabels: 1 },
      { chat: chatReturning('{"labels":["critical"],"reasoning":"unhandled type error in request handler"}') },
    );
    const severity = severityFor(classified.labels);
    expect(severity).toBe("critical");
    expect(shouldPage(severity)).toBe(true);

    // 3) File a Jira issue with a fake Jira port; the browse url is built from the key.
    const createIssue = vi.fn(async () => ({ id: "10001", key: "OPS-7" }));
    const issue = await createIssueImpl(
      fakeCtx(),
      {
        projectKey: "OPS",
        summary: `[${severity}] ${errors[0]!.title}`,
        description: "boom",
      },
      { jira: { createIssue, baseUrl: "https://acme.atlassian.net" } } as any,
    );
    expect(createIssue).toHaveBeenCalledTimes(1);
    expect(issue.key).toBe("OPS-7");
    expect(issue.url).toBe("https://acme.atlassian.net/browse/OPS-7");

    // 4) Page PagerDuty; the Sentry shortId becomes the dedup key + severity flows through.
    const enqueue = vi.fn(async () => ({ dedupKey: errors[0]!.shortId, status: "success" }));
    const event = await triggerImpl(
      fakeCtx(),
      { summary: issue.key, source: "sentry", severity, dedupKey: errors[0]!.shortId },
      { pagerduty: { enqueue } } as any,
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0]![0]).toBe("trigger");
    expect(enqueue.mock.calls[0]![1].dedupKey).toBe("BACKEND-1A");
    expect(enqueue.mock.calls[0]![1].severity).toBe("critical");
    expect(event.dedupKey).toBe("BACKEND-1A");

    // 5) Post the digest to Slack with a fake webhook port; the Jira key must
    //    reach the payload.
    const post = vi.fn(async () => true);
    await postMessageImpl(
      fakeCtx(),
      {
        text: `Sentry incidents - backend (1)`,
        markdown: `- ${issue.key} (${severity}, paged) ${issue.url}`,
      },
      { slack: { post } },
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(post.mock.calls[0]![0])).toContain(issue.key);
  });
});
