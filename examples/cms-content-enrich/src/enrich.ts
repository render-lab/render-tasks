import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { getDocument, patchDocument } from "@render-lab/tasks-sanity";
import { summarize } from "@render-lab/tasks-llm";
import { loadConfig, toPlainText, type EnrichInput } from "./config.js";

export interface EnrichSummary {
  documentId: string;
  /** The generated summary, or null when there was no source text. */
  summary: string | null;
  /** Whether the summary was written back to Sanity (false in dry-run). */
  applied: boolean;
  dryRun: boolean;
}

/**
 * cms.enrichDocument — the demo workflow. ~30 lines of glue composing two task
 * packages: read a just-published Sanity document, generate an SEO/social
 * summary with an LLM, and patch it back. Every `await` on a package task is a
 * durable chained run on its own instance, with that package's retry policy.
 */
export const enrichDocument = task(
  { name: "cms.enrichDocument" },
  async function enrichDocument(ctx: TaskContext, input: EnrichInput = {}): Promise<EnrichSummary> {
    const cfg = loadConfig(input);

    // 1) Chained run: fetch the document from Sanity.
    const doc = await ctx.run(getDocument, { id: cfg.documentId });
    if (!doc) {
      throw new Error(`Sanity document ${cfg.documentId} not found.`);
    }

    // 2) Flatten the source field (string or Portable Text) to plain text.
    const text = toPlainText(doc[cfg.sourceField]);
    if (text.trim() === "") {
      return { documentId: cfg.documentId, summary: null, applied: false, dryRun: cfg.dryRun };
    }

    // 3) Chained run: summarize with the LLM pack.
    const { summary } = await ctx.run(summarize, {
      text,
      instructions:
        "Write a concise SEO/social excerpt for this CMS article: plain prose, no hashtags.",
      maxWords: cfg.maxWords,
      model: cfg.model,
    });

    // 4) Chained run: patch the summary back — unless this is a dry run (default).
    if (cfg.dryRun) {
      return { documentId: cfg.documentId, summary, applied: false, dryRun: true };
    }
    await ctx.run(patchDocument, { id: cfg.documentId, set: { [cfg.summaryField]: summary } });
    return { documentId: cfg.documentId, summary, applied: true, dryRun: false };
  },
);
