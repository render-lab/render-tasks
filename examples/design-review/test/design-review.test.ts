import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import {
  getFileImpl,
  getComponentsImpl,
  getStylesImpl,
  listCommentsImpl,
  getVersionsImpl,
  postCommentImpl,
  type FigmaPort,
} from "@render-lab/tasks-figma";
import { completeImpl } from "@render-lab/tasks-llm";
import type { ChatRequest, ChatResult } from "@render-lab/tasks-llm";
import { postMessageImpl } from "@render-lab/tasks-slack";

// Tier 1: composition test. Wires the package *impls* together with fakes
// injected at each vendor boundary — no network, no secrets. Proves the data
// flows Figma file + comments -> LLM critique -> (postComment when postBack) ->
// Slack digest carrying the file name and the critique.

const chatReturning =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

/** A fake Figma port with a file, one open + one resolved comment, and structure. */
function fakePort(overrides: Partial<FigmaPort> = {}): FigmaPort {
  return {
    getFile: async (_key) => ({
      name: "Checkout Redesign",
      lastModified: "2026-07-08T00:00:00Z",
      version: "9001",
      documentName: "Document",
    }),
    getComponents: async (_key) => [
      { key: "c1", name: "Button", nodeId: "1:1", description: "" },
      { key: "c2", name: "Input", nodeId: "1:2", description: "" },
    ],
    getStyles: async (_key) => [
      { key: "s1", name: "Primary", styleType: "FILL" },
    ],
    listComments: async (_key) => [
      {
        id: "cm1",
        message: "Spacing on the pay button feels off",
        user: "dana",
        createdAt: "2026-07-08T00:00:00Z",
        resolved: false,
      },
      {
        id: "cm2",
        message: "Fixed the header",
        user: "lee",
        createdAt: "2026-07-07T00:00:00Z",
        resolved: true,
      },
    ],
    getVersions: async (_key) => [
      { id: "v9", label: "Ship candidate", createdAt: "2026-07-08T00:00:00Z", user: "dana" },
    ],
    exportImage: async () => ({ url: "https://example.com/x.png" }),
    postComment: async (_key, message) => ({
      id: "new",
      message,
      user: "bot",
      createdAt: "2026-07-09T00:00:00Z",
      resolved: false,
    }),
    getFileNodes: async () => ({ nodes: [] }),
    ...overrides,
  };
}

const CRITIQUE =
  "- Consolidate the Button and Input into a shared component set.\n" +
  "- Resolve the open thread about pay-button spacing.\n" +
  "- Only one FILL style is published; add tokens for text/effects.";

describe("design-review composition", () => {
  it("pulls file + comments, critiques them, posts back, and digests the file name + critique to Slack", async () => {
    const fileKey = "abc123";
    const figma = fakePort();
    const deps = { figma };

    // 1) Fan out over the file's structure via the figma impls.
    const [file, components, styles, comments, versions] = await Promise.all([
      getFileImpl(fakeCtx(), { fileKey }, deps),
      getComponentsImpl(fakeCtx(), { fileKey }, deps),
      getStylesImpl(fakeCtx(), { fileKey }, deps),
      listCommentsImpl(fakeCtx(), { fileKey }, deps),
      getVersionsImpl(fakeCtx(), { fileKey }, deps),
    ]);
    expect(file.name).toBe("Checkout Redesign");
    expect(components).toHaveLength(2);
    expect(styles).toHaveLength(1);
    const openComments = comments.filter((c) => !c.resolved);
    expect(openComments).toHaveLength(1);
    expect(versions[0]!.label).toBe("Ship candidate");

    // 2) Critique the assembled context with a fake LLM chat; the open comment
    //    must reach the prompt.
    const chat = vi.fn(chatReturning(CRITIQUE));
    const { text: critique } = await completeImpl(
      fakeCtx(),
      {
        system: "You are a senior product designer.",
        prompt: `Review this Figma file:\n\nFile: ${file.name}\nOpen comments:\n- @${openComments[0]!.user}: ${openComments[0]!.message}`,
      },
      { chat },
    );
    expect(chat).toHaveBeenCalledTimes(1);
    expect(chat.mock.calls[0]![0].messages[0]!.content).toContain("pay button");
    expect(critique).toBe(CRITIQUE);

    // 3) postBack: write the critique into the file as a Figma comment.
    const postComment = vi.fn(figma.postComment);
    const posted = await postCommentImpl(
      fakeCtx(),
      { fileKey, message: `Automated design review:\n\n${critique}` },
      { figma: { ...figma, postComment } },
    );
    expect(postComment).toHaveBeenCalledTimes(1);
    expect(postComment.mock.calls[0]![1]).toContain("Consolidate the Button");
    expect(posted.message).toContain(critique);

    // 4) Post the digest to Slack with a fake webhook port; the file name and the
    //    critique must reach the payload.
    const post = vi.fn(async () => true);
    const { delivered } = await postMessageImpl(
      fakeCtx(),
      {
        text: `Design review - ${file.name}`,
        context: [`File: ${file.name}`, `Open comments: ${openComments.length}`],
        markdown: critique,
        channel: "#design",
      },
      { slack: { post } },
    );
    expect(delivered).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
    const payload = JSON.stringify(post.mock.calls[0]![0]);
    expect(payload).toContain("Checkout Redesign");
    expect(payload).toContain("Consolidate the Button");
  });
});
