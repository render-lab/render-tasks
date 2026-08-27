import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { classifyImpl } from "@render-lab/tasks-llm";
import type { ChatRequest, ChatResult } from "@render-lab/tasks-llm";
import { createIssueImpl } from "@render-lab/tasks-linear";
import { postMessageImpl } from "@render-lab/tasks-slack";
import { DEFAULT_LABELS, priorityFor } from "../src/config.js";

// Tier 1: composition test. Wires the three package *impls* together with fakes
// injected at the vendor boundary — no network, no secrets. Proves the data flows
// error text -> classification -> Linear issue -> Slack alert (with the issue url).

const chatReturning =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

describe("error-to-linear composition", () => {
  it("classifies an error, files a Linear issue, and links it in the Slack alert", async () => {
    // 1) Classify with a fake LLM chat port.
    const classified = await classifyImpl(
      fakeCtx(),
      { text: "TypeError: cannot read 'id' of undefined", labels: DEFAULT_LABELS },
      { chat: chatReturning('{"labels":["crash"],"reasoning":"null dereference in handler"}') },
    );
    expect(classified.labels).toEqual(["crash"]);
    expect(priorityFor(classified.labels)).toBe(2); // crash -> high

    // 2) File a Linear issue with a fake Linear port.
    const createIssue = vi.fn(async () => ({
      id: "iss_1",
      identifier: "ENG-42",
      url: "https://linear.app/acme/issue/ENG-42",
      title: "[crash] TypeError: cannot read 'id' of undefined",
    }));
    const issue = await createIssueImpl(
      fakeCtx(),
      {
        teamId: "team_1",
        title: `[${classified.labels.join(", ")}] boom`,
        description: classified.reasoning,
        priority: priorityFor(classified.labels),
      },
      { linear: { createIssue } } as any,
    );
    expect(createIssue).toHaveBeenCalledTimes(1);
    expect(createIssue.mock.calls[0]![0].priority).toBe(2);

    // 3) Alert Slack with a fake webhook port; the issue url must reach the payload.
    const post = vi.fn(async () => true);
    await postMessageImpl(
      fakeCtx(),
      {
        text: `New Linear issue ${issue.identifier}: ${issue.title}`,
        markdown: `<${issue.url}|${issue.identifier}> — ${issue.title}`,
      },
      { slack: { post } },
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(post.mock.calls[0]![0])).toContain(issue.url);
  });
});
