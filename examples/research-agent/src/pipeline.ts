import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { searchImpl } from "@render-lab/tasks-exa";
import {
  awaitBatchScrapeImpl,
  getJobResultsImpl,
  startBatchScrapeImpl,
} from "@render-lab/tasks-firecrawl";
import { completeImpl, summarizeImpl } from "@render-lab/tasks-llm";
import { upsertPageImpl } from "@render-lab/tasks-notion";
import type { SearchInput, SearchResult } from "@render-lab/tasks-exa";
import type {
  AwaitJobInput,
  FirecrawlDocument,
  FirecrawlJobRef,
  FirecrawlJobState,
  GetJobResultsInput,
  JobResultsPage,
  StartBatchScrapeInput,
} from "@render-lab/tasks-firecrawl";
import type {
  CompleteInput,
  CompleteResult,
  SummarizeInput,
  SummarizeResult,
} from "@render-lab/tasks-llm";
import type { PageDTO, UpsertPageInput } from "@render-lab/tasks-notion";
import { loadConfig, type ResearchInput } from "./config.js";

export interface ResearchRunResult {
  topic: string;
  sourcesDiscovered: number;
  sourcesRead: number;
  reportChars: number;
  notionUrl: string | null;
  dryRun: boolean;
}

/**
 * The seam that keeps orchestration hermetically testable: every package task
 * this workflow composes is reached through one injected method. Tier 1 tests
 * pass fakes; production passes `defaultOperations`, which delegates to each
 * package's raw `*Impl` (and thus its durable retry policy when wrapped).
 */
export interface ResearchOperations {
  search(input: SearchInput): Promise<SearchResult>;
  startBatchScrape(input: StartBatchScrapeInput): Promise<FirecrawlJobRef>;
  awaitBatchScrape(input: AwaitJobInput): Promise<FirecrawlJobState>;
  getJobResults(input: GetJobResultsInput): Promise<JobResultsPage>;
  summarize(input: SummarizeInput): Promise<SummarizeResult>;
  complete(input: CompleteInput): Promise<CompleteResult>;
  upsertPage(input: UpsertPageInput): Promise<PageDTO>;
}

// A factory, not a constant: each impl now needs the calling task's context.
const defaultOperations = (ctx: TaskContext): ResearchOperations => ({
  search: (input) => searchImpl(ctx, input),
  startBatchScrape: (input) => startBatchScrapeImpl(ctx, input),
  awaitBatchScrape: (input) => awaitBatchScrapeImpl(ctx, input),
  getJobResults: (input) => getJobResultsImpl(ctx, input),
  summarize: (input) => summarizeImpl(ctx, input),
  complete: (input) => completeImpl(ctx, input),
  upsertPage: (input) => upsertPageImpl(ctx, input),
});

/**
 * research.run — the demo workflow. Composes four packages into one durable
 * research pipeline:
 *
 *   1. exa.search              discover bounded source URLs for the topic
 *   2. firecrawl.startBatchScrape  start ONE observable batch scrape job
 *   3. firecrawl.awaitBatchScrape  wait for terminal completion
 *   4. firecrawl.getJobResults     consume bounded pages by opaque nextCursor
 *   5. llm.summarize (fan-out)     summarize each source's Markdown
 *   6. llm.complete                synthesize one cited Markdown report
 *   7. notion.upsertPage           write the report (skipped on dryRun)
 *
 * Every `await` on a package task is a durable chained run with that package's
 * retry policy; the pagination loop keeps each page under the 4 MB payload cap.
 */
export async function runResearchImpl(
  ctx: TaskContext,
  input: ResearchInput = {},
  operations: ResearchOperations = defaultOperations(ctx),
): Promise<ResearchRunResult> {
  const config = loadConfig(input);

  // 1) Discover candidate URLs. We only use Exa for URLs here, so content stays
  //    bounded by maxSourceChars even though Firecrawl does the actual scraping.
  const search = await operations.search({
    query: config.topic,
    numResults: config.maxSources,
    maxContentChars: config.maxSourceChars,
  });

  // Deduplicate before slicing so maxSources counts distinct sources.
  const urls = [...new Set(search.results.map((r) => r.url))].slice(
    0,
    config.maxSources,
  );
  if (urls.length === 0) {
    throw new Error(
      `Exa returned no usable URLs for "${config.topic}". Broaden the topic or raise maxSources.`,
    );
  }

  // 2) Start one observable batch scrape for the discovered URLs (Markdown only).
  const job = await operations.startBatchScrape({
    urls,
    options: { formats: ["markdown"] },
  });

  // 3) Wait for the job to reach a terminal completed state.
  await operations.awaitBatchScrape({ jobId: job.jobId });

  // 4) Consume result pages by opaque cursor. Stop at maxSources documents or a
  //    null cursor; reject a repeated cursor so a misbehaving page can't loop.
  const documents: FirecrawlDocument[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  while (documents.length < config.maxSources) {
    const page: JobResultsPage = await operations.getJobResults({
      jobId: job.jobId,
      kind: "batch",
      cursor,
      maxResults: config.maxSources,
      maxContentChars: config.maxSources * config.maxSourceChars,
    });
    documents.push(...page.documents);
    if (page.nextCursor === null) {
      break;
    }
    if (seenCursors.has(page.nextCursor)) {
      throw new Error(
        `Firecrawl returned a repeated pagination cursor (${page.nextCursor}); aborting to avoid a loop.`,
      );
    }
    seenCursors.add(page.nextCursor);
    cursor = page.nextCursor;
  }

  // Drop empty-Markdown docs and truncate each source to its per-source budget.
  const sources = documents
    .filter((d) => d.markdown !== undefined && d.markdown.trim().length > 0)
    .slice(0, config.maxSources)
    .map((d) => ({
      url: d.url,
      title: d.title,
      markdown: d.markdown!.slice(0, config.maxSourceChars),
    }));
  if (sources.length === 0) {
    throw new Error(
      `No readable Markdown source remained for "${config.topic}" after scraping.`,
    );
  }

  // 5) Fan out summaries, preserving URL-to-summary ordering.
  const summaries = await Promise.all(
    sources.map(async (source) => {
      const result = await operations.summarize({
        text: source.markdown,
        instructions: `Summarize this source as it relates to "${config.topic}". Keep it factual and concise.`,
        model: config.model,
      });
      return { url: source.url, title: source.title, summary: result.summary };
    }),
  );

  // 6) Synthesize one cited report. The prompt carries every source link so the
  //    model can cite them; we guarantee a Sources section regardless.
  const sourceBlock = summaries
    .map((s, i) => `${i + 1}. [${s.title}](${s.url})\n${s.summary}`)
    .join("\n\n");
  const prompt = [
    `Write a research report on "${config.topic}" using only the sources below.`,
    "Structure the report with a '## Key findings' section of bullet points and a",
    "'## Sources' section listing each source as a Markdown link. Cite sources inline.",
    "",
    "Sources:",
    sourceBlock,
  ].join("\n");
  const synthesis = await operations.complete({
    prompt,
    system:
      "You are a rigorous research assistant. Ground every claim in the provided sources.",
    model: config.model,
  });

  const body = synthesis.text.trim();
  const sourcesSection = [
    "## Sources",
    ...summaries.map((s) => `- [${s.title}](${s.url})`),
  ].join("\n");
  const reportMarkdown = body.includes("## Sources")
    ? body
    : `${body}\n\n${sourcesSection}`;

  // 7) Write to Notion unless we're in dry-run or lack a database ID.
  const title = `Research: ${config.topic}`;
  let notionUrl: string | null = null;
  if (config.dryRun || !config.notionDatabaseId) {
    console.log(
      config.dryRun
        ? `[dry-run] research report for "${config.topic}":\n${reportMarkdown}`
        : `No NOTION_DATABASE_ID set; printing report for "${config.topic}":\n${reportMarkdown}`,
    );
  } else {
    const page = await operations.upsertPage({
      databaseId: config.notionDatabaseId,
      title,
      titleProperty: config.notionTitleProperty,
      markdown: reportMarkdown,
    });
    notionUrl = page.url;
  }

  return {
    topic: config.topic,
    sourcesDiscovered: urls.length,
    sourcesRead: sources.length,
    reportChars: reportMarkdown.length,
    notionUrl,
    dryRun: config.dryRun,
  };
}

/**
 * research.run — wrapped durable task. Importing this module registers it (and,
 * transitively, every package task it composes) into the shared TaskRegistry.
 */
export const run = task(
  { name: "research.run" },
  (ctx: TaskContext, input: ResearchInput = {}) => runResearchImpl(ctx, input),
);
