/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface EnrichInput {
  /** The Sanity document `_id` to enrich (usually supplied by the webhook). */
  documentId?: string;
  /** Field to read the source text from (string or Portable Text). Default `body`. */
  sourceField?: string;
  /** Field to write the generated summary to. Default `excerpt`. */
  summaryField?: string;
  /** Target summary length. Default 60 words. */
  maxWords?: number;
  model?: string;
  /** When true (the default), generate but do not write back. */
  dryRun?: boolean;
}

export interface EnrichConfig {
  documentId: string;
  sourceField: string;
  summaryField: string;
  maxWords: number;
  model?: string;
  dryRun: boolean;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * DRY_RUN defaults to true: the workflow generates a summary but does NOT patch
 * it back to Sanity unless DRY_RUN is explicitly "false".
 */
export function loadConfig(
  input: EnrichInput = {},
  env: NodeJS.ProcessEnv = process.env,
): EnrichConfig {
  const documentId = input.documentId ?? env.CMS_ENRICH_DOCUMENT_ID;
  if (!documentId) {
    throw new Error(
      "No documentId configured. Pass { documentId } to cms.enrichDocument (the Sanity " +
        "webhook supplies it) or set CMS_ENRICH_DOCUMENT_ID.",
    );
  }
  return {
    documentId,
    sourceField: input.sourceField ?? env.CMS_ENRICH_SOURCE_FIELD ?? "body",
    summaryField: input.summaryField ?? env.CMS_ENRICH_SUMMARY_FIELD ?? "excerpt",
    maxWords: input.maxWords ?? numberFromEnv(env.CMS_ENRICH_MAX_WORDS, 60),
    model: input.model ?? env.LLM_MODEL,
    dryRun: input.dryRun ?? env.DRY_RUN !== "false",
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Flatten a Sanity field into plain text: a string passes through; a Portable
 * Text array (blocks of `{ children: [{ text }] }`) is joined into paragraphs.
 * Returns "" for anything else.
 */
export function toPlainText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value
    .map((block) => {
      const children = (block as { children?: unknown }).children;
      if (!Array.isArray(children)) return "";
      return children
        .map((span) => (typeof (span as { text?: unknown }).text === "string" ? (span as { text: string }).text : ""))
        .join("");
    })
    .filter((line) => line !== "")
    .join("\n\n");
}
