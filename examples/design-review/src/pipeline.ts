import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  getFile,
  getComponents,
  getStyles,
  listComments,
  getVersions,
  postComment,
} from "@render-lab/tasks-figma";
import { complete } from "@render-lab/tasks-llm";
import { postMessage as slackPost } from "@render-lab/tasks-slack";
import { loadConfig, type DesignReviewInput } from "./config.js";

/** Max characters of the critique written back as a Figma comment. */
const COMMENT_LIMIT = 1000;
/** Max characters of the critique carried in the returned result / Slack digest. */
const EXCERPT_LIMIT = 280;

export interface DesignReviewResult {
  /** The Figma file that was reviewed. */
  fileKey: string;
  /** The file's display name. */
  fileName: string;
  /** Published components counted in the file. */
  components: number;
  /** Published styles counted in the file. */
  styles: number;
  /** Unresolved comments found on the file. */
  openComments: number;
  /** Label of the file's most recent saved version, if any. */
  latestVersion: string | null;
  /** A short, single-line excerpt of the LLM critique. */
  critiqueExcerpt: string;
  /** true if the critique was written back into the file as a Figma comment. */
  posted: boolean;
  /** true if the Slack digest was delivered (false if it fell back to console). */
  alerted: boolean;
}

/** Assemble a compact, LLM-friendly text context from the file's structure. */
function buildContext(
  fileName: string,
  documentName: string,
  components: number,
  styles: number,
  latestVersion: string | null,
  openComments: { user: string; message: string }[],
): string {
  const lines = [
    `File: ${fileName}`,
    `Root document: ${documentName}`,
    `Published components: ${components}`,
    `Published styles: ${styles}`,
    `Latest saved version: ${latestVersion ?? "(none)"}`,
    `Open comments: ${openComments.length}`,
  ];
  if (openComments.length > 0) {
    lines.push("", "Open comment threads:");
    for (const c of openComments.slice(0, 20)) {
      lines.push(`- @${c.user}: ${c.message}`);
    }
  }
  return lines.join("\n");
}

/**
 * design.review — the demo workflow. A handful of `await`s composing three task
 * packages: pull a Figma file's structure + comments (fanned out), ask the LLM
 * for a free-form critique of it, optionally write that critique back into the
 * file as a comment, then post a digest to Slack. tasks-llm is reused verbatim —
 * `llm.complete` does the critique, no LLM glue lives here. Every `await` on a
 * package task is a durable chained run with that package's own retry policy,
 * visible in the dashboard.
 */
export const run = task(
  { name: "design.review" },
  async function run(ctx: TaskContext, input: DesignReviewInput = {}): Promise<DesignReviewResult> {
    const cfg = loadConfig(input);

    // 1) Fan out over the file's structure — five independent chained runs.
    const [file, components, styles, comments, versions] = await Promise.all([
      ctx.run(getFile, { fileKey: cfg.fileKey }),
      ctx.run(getComponents, { fileKey: cfg.fileKey }),
      ctx.run(getStyles, { fileKey: cfg.fileKey }),
      ctx.run(listComments, { fileKey: cfg.fileKey }),
      ctx.run(getVersions, { fileKey: cfg.fileKey }),
    ]);

    const openComments = comments.filter((c) => !c.resolved);
    const latestVersion = versions[0]?.label || versions[0]?.id || null;

    const context = buildContext(
      file.name,
      file.documentName,
      components.length,
      styles.length,
      latestVersion,
      openComments,
    );

    // 2) Chained run: ask the LLM for a free-form design critique of the context.
    const { text: critique } = await ctx.run(complete, {
      model: cfg.model,
      system:
        "You are a senior product designer running a design review. Given a summary " +
        "of a Figma file's structure and its open comments, give a concise, actionable " +
        "critique: call out design-system consistency (components/styles), unaddressed " +
        "comment threads, and concrete next steps. Use short bullet points.",
      prompt: `Review this Figma file and critique it:\n\n${context}`,
    });

    const critiqueExcerpt = truncate(critique.replace(/\s+/g, " ").trim(), EXCERPT_LIMIT);

    // 3) Optionally write the critique back into the file as a Figma comment.
    let posted = false;
    if (cfg.postBack) {
      await ctx.run(postComment, {
        fileKey: cfg.fileKey,
        message: `Automated design review:\n\n${truncate(critique, COMMENT_LIMIT)}`,
      });
      posted = true;
    }

    // 4) Post a digest to Slack.
    const { delivered } = await ctx.run(slackPost, {
      text: `Design review - ${file.name}`,
      title: "Design review",
      context: [
        `File: ${file.name}`,
        `Components: ${components.length}`,
        `Styles: ${styles.length}`,
        `Open comments: ${openComments.length}`,
        `Posted to Figma: ${posted ? "yes" : "no"}`,
      ],
      markdown: critique,
      channel: cfg.slackChannel,
    });

    return {
      fileKey: cfg.fileKey,
      fileName: file.name,
      components: components.length,
      styles: styles.length,
      openComments: openComments.length,
      latestVersion,
      critiqueExcerpt,
      posted,
      alerted: delivered,
    };
  },
);

/** Truncate `text` to `max` chars, appending an ellipsis when it was cut. */
function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
