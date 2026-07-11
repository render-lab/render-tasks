/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface DesignReviewInput {
  /** Figma file key to review (the token in a file URL: figma.com/file/<key>/...). */
  fileKey?: string;
  /** Provider-prefixed model id override, e.g. "anthropic/claude-opus-4-8". */
  model?: string;
  /** Informational channel label echoed in the Slack digest. */
  slackChannel?: string;
  /** When true, the critique is also written back into the file as a Figma comment. */
  postBack?: boolean;
}

export interface DesignReviewConfig {
  fileKey: string;
  model?: string;
  slackChannel: string;
  postBack: boolean;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 * `fileKey` is required — pass it per run, or set DESIGN_FILE_KEY. `postBack`
 * defaults to false so a review is read-only unless you opt in (a real comment
 * gets written into the file when it is true).
 */
export function loadConfig(
  input: DesignReviewInput = {},
  env: NodeJS.ProcessEnv = process.env,
): DesignReviewConfig {
  const fileKey = input.fileKey ?? env.DESIGN_FILE_KEY;
  if (!fileKey) {
    throw new Error(
      "No Figma file configured. Set DESIGN_FILE_KEY or pass { fileKey } to design.review.",
    );
  }
  return {
    fileKey,
    model: input.model ?? env.LLM_MODEL,
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#design",
    postBack: input.postBack ?? boolFromEnv(env.DESIGN_POST_BACK, false),
  };
}

function boolFromEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value === "1" || value.toLowerCase() === "true";
}
