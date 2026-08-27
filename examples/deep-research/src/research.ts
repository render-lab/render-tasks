import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { fetchUrl, extractContent } from "@render-lab/tasks-scrape";
import { summarize, complete } from "@render-lab/tasks-llm";
import { upsertPage } from "@render-lab/tasks-notion";
import { loadConfig, type ResearchInput } from "./config.js";

/** Max characters of source text handed to the summarizer per page. */
const MAX_SOURCE_CHARS = 8_000;
const USER_AGENT = "Mozilla/5.0 (compatible; RenderTasksBot/0.1; +https://render.com)";

export interface ResearchSummary {
  topic: string;
  sourcesRequested: number;
  sourcesRead: number;
  sourcesFailed: number;
  reportChars: number;
  dryRun: boolean;
  /** URL of the Notion page written, or null when dry-run / no database. */
  notionUrl: string | null;
}

/**
 * research.runResearch — the stretch demo. It composes THREE packages and reuses
 * @render-lab/tasks-llm with zero changes (same summarize/complete the triage demo
 * uses). Every `await` on a package task is a durable chained run on its own
 * instance; the fetch/extract/summarize steps fan out across sources in parallel,
 * so the dashboard shows one parent with N independent chained runs per stage.
 */
export const runResearch = task(
  { name: "research.runResearch" },
  async function runResearch(ctx: TaskContext, input: ResearchInput = {}): Promise<ResearchSummary> {
    const cfg = loadConfig(input);

    // 1) Fan-out fetch: each URL is its own durable run with scrape's retry policy.
    const fetched = await Promise.all(
      cfg.urls.map((url) => ctx.run(fetchUrl, { url, headers: { "user-agent": USER_AGENT } })),
    );
    const ok = fetched.filter((r) => r.ok && r.body.length > 0);

    // 2) Fan-out extract: HTML -> readable text, one chained run per page.
    const extracted = await Promise.all(
      ok.map((page) => ctx.run(extractContent, { html: page.body, baseUrl: page.url })),
    );
    const sources = extracted
      .map((e, i) => ({ url: ok[i]!.url, title: e.title || ok[i]!.url, text: e.text }))
      .filter((s) => s.text.length > 0);

    if (sources.length === 0) {
      throw new Error(
        `No readable content from ${cfg.urls.length} source(s) for "${cfg.topic}".`,
      );
    }

    // 3) Fan-out summarize — REUSED tasks-llm, untouched. One run per source.
    const summaries = await Promise.all(
      sources.map((s) =>
        ctx.run(summarize, {
          text: s.text.slice(0, MAX_SOURCE_CHARS),
          instructions: `Summarize this source for research on "${cfg.topic}". Keep concrete facts, numbers, and claims; drop navigation and boilerplate.`,
          maxWords: 120,
          model: cfg.model,
        }),
      ),
    );

    // 4) Synthesize the per-source summaries into one markdown report — REUSED
    //    tasks-llm again (llm.complete). A single chained run.
    const brief = sources
      .map((s, i) => `## ${s.title}\n${s.url}\n\n${summaries[i]!.summary}`)
      .join("\n\n");
    const { text: report } = await ctx.run(complete, {
      system:
        "You are a research analyst. Write a concise markdown report from the provided source summaries only: a one-paragraph synthesis, then '## Key findings' as bullets, then '## Sources' listing each title and URL. Do not invent facts.",
      prompt: `Topic: ${cfg.topic}\n\nSource summaries:\n\n${brief}`,
      maxTokens: 1_200,
      model: cfg.model,
    });

    // 5) Sink: upsert into Notion (idempotent by title), or print in dry-run.
    const title = `Research: ${cfg.topic}`;
    let notionUrl: string | null = null;
    if (!cfg.dryRun && cfg.notionDatabaseId) {
      const page = await ctx.run(upsertPage, {
        databaseId: cfg.notionDatabaseId,
        title,
        titleProperty: cfg.notionTitleProperty,
        markdown: report,
      });
      notionUrl = page.url;
    } else {
      console.log(`\n# ${title}\n\n${report}\n`);
    }

    return {
      topic: cfg.topic,
      sourcesRequested: cfg.urls.length,
      sourcesRead: sources.length,
      sourcesFailed: cfg.urls.length - sources.length,
      reportChars: report.length,
      dryRun: cfg.dryRun,
      notionUrl,
    };
  },
);
