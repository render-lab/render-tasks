import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getDocumentImpl, patchDocumentImpl, type SanityPort } from "@render-lab/tasks-sanity";
import { summarizeImpl } from "@render-lab/tasks-llm";
import type { ChatRequest, ChatResult } from "@render-lab/tasks-llm";
import { loadConfig, toPlainText } from "../src/config.js";

// Tier 1: composition test. Wires the two package *impls* together with fakes
// injected at the vendor boundary — no network, no secrets. Proves the data flows
// Sanity document (Portable Text body) -> LLM summary -> Sanity patch (excerpt).

const chatReturning =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

describe("cms-content-enrich composition", () => {
  it("reads a document, summarizes its body, and patches the excerpt back", async () => {
    const cfg = loadConfig({ documentId: "post_1", dryRun: false });

    // 1) Read the document with a fake Sanity port. Body is Portable Text.
    const getDocument = vi.fn(async () => ({
      _id: "post_1",
      _type: "post",
      title: "Durable workflows",
      body: [
        { _type: "block", children: [{ _type: "span", text: "Render Workflows make tasks durable." }] },
        { _type: "block", children: [{ _type: "span", text: "Each await is a chained run." }] },
      ],
    }));
    const doc = await getDocumentImpl(fakeCtx(), { id: cfg.documentId }, {
      sanity: { getDocument } as unknown as SanityPort,
    });
    expect(getDocument).toHaveBeenCalledWith("post_1");

    const text = toPlainText(doc!.body);
    expect(text).toContain("Render Workflows make tasks durable.");
    expect(text).toContain("Each await is a chained run.");

    // 2) Summarize with a fake LLM chat port.
    const { summary } = await summarizeImpl(
      fakeCtx(),
      { text, maxWords: cfg.maxWords },
      { chat: chatReturning("A concise excerpt about durable Render Workflows.") },
    );
    expect(summary).toBe("A concise excerpt about durable Render Workflows.");

    // 3) Patch the summary back with a fake Sanity port; the excerpt field must
    //    carry the generated summary.
    const patch = vi.fn(async () => ({ _id: "post_1", _type: "post", excerpt: summary }));
    const updated = await patchDocumentImpl(
      fakeCtx(),
      { id: cfg.documentId, set: { [cfg.summaryField]: summary } },
      { sanity: { patch } as unknown as SanityPort },
    );
    expect(patch).toHaveBeenCalledWith({ id: "post_1", set: { excerpt: summary } });
    expect(updated.excerpt).toBe(summary);
  });

  it("defaults to a dry run and reads config from the environment", () => {
    const cfg = loadConfig({ documentId: "post_1" }, { CMS_ENRICH_SUMMARY_FIELD: "seoDescription" } as NodeJS.ProcessEnv);
    expect(cfg.dryRun).toBe(true);
    expect(cfg.summaryField).toBe("seoDescription");
    expect(cfg.sourceField).toBe("body");
  });

  it("toPlainText passes strings through and ignores non-text", () => {
    expect(toPlainText("hello")).toBe("hello");
    expect(toPlainText(42)).toBe("");
    expect(toPlainText([{ children: [{ text: "a" }, { text: "b" }] }])).toBe("ab");
  });
});
