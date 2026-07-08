import { Octokit } from "@octokit/rest";
import type {
  CodeHitDTO,
  DispatchResult,
  IssueDTO,
  MergeResult,
  PullRequestDTO,
  ReviewResult,
} from "./types.js";

/** Aggregate CI state of a PR's head commit. */
export type ChecksState = "green" | "pending" | "failing";

/**
 * The slice of GitHub the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps Octokit.
 */
export interface GitHubPort {
  listIssues(
    owner: string,
    repo: string,
    sinceISO: string | undefined,
    limit: number,
  ): Promise<IssueDTO[]>;
  addLabels(
    owner: string,
    repo: string,
    issueNumber: number,
    labels: string[],
  ): Promise<void>;
  openPR(
    owner: string,
    repo: string,
    input: {
      title: string;
      head: string;
      base: string;
      body?: string;
      draft?: boolean;
    },
  ): Promise<PullRequestDTO>;
  reviewPR(
    owner: string,
    repo: string,
    number: number,
    event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT",
    body: string | undefined,
  ): Promise<ReviewResult>;
  getPRChecksState(
    owner: string,
    repo: string,
    number: number,
  ): Promise<ChecksState>;
  mergePR(
    owner: string,
    repo: string,
    number: number,
    method: "merge" | "squash" | "rebase",
  ): Promise<MergeResult>;
  dispatchWorkflow(
    owner: string,
    repo: string,
    workflowId: string,
    ref: string,
    inputs: Record<string, string> | undefined,
  ): Promise<DispatchResult>;
  searchCode(query: string, limit: number): Promise<CodeHitDTO[]>;
}

export interface GitHubDeps {
  github: GitHubPort;
}

/** Parse "owner/name" into its parts. Throws on anything malformed. */
export function parseRepo(repo: string): { owner: string; repo: string } {
  const match = /^([^/\s]+)\/([^/\s]+)$/.exec(repo.trim());
  if (!match) {
    throw new Error(`Invalid repo "${repo}". Expected "owner/name".`);
  }
  return { owner: match[1]!, repo: match[2]! };
}

/** The GitHub issues endpoint also returns PRs; this filters them out. */
export function isPullRequest(raw: { pull_request?: unknown }): boolean {
  return raw.pull_request != null;
}

export interface RawIssue {
  number: number;
  title: string;
  body?: string | null;
  html_url: string;
  created_at: string;
  user?: { login: string } | null;
  labels: Array<string | { name?: string | null }>;
  pull_request?: unknown;
}

/** Flatten an Octokit issue into our JSON-serializable DTO. */
export function toIssueDTO(raw: RawIssue): IssueDTO {
  return {
    number: raw.number,
    title: raw.title,
    body: raw.body ?? "",
    url: raw.html_url,
    labels: raw.labels
      .map((l) => (typeof l === "string" ? l : (l.name ?? "")))
      .filter((name) => name.length > 0),
    createdAt: raw.created_at,
    author: raw.user?.login ?? null,
  };
}

/**
 * Walk paginated issue responses and collect up to `limit` real issues.
 *
 * The GitHub issues endpoint returns issues AND pull requests interleaved, so we
 * must accumulate across pages — a single page of `limit` items can contain
 * fewer than `limit` actual issues (or none), which would otherwise silently
 * shrink or empty the result. Extracted as a pure function so the accumulation
 * logic is unit-testable without Octokit.
 */
export async function collectIssues(
  pages: AsyncIterable<{ data: RawIssue[] }>,
  limit: number,
): Promise<IssueDTO[]> {
  const out: IssueDTO[] = [];
  if (limit <= 0) return out;
  for await (const { data } of pages) {
    for (const raw of data) {
      if (isPullRequest(raw)) continue;
      out.push(toIssueDTO(raw));
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/**
 * Reduce a PR head's check runs + combined commit status into a single state.
 *
 * A run that hasn't completed → pending; any failing conclusion → failing; a
 * reported commit status of failure/error → failing, pending → pending.
 * Everything else → green. Extracted as a pure function so the merge-gate logic
 * is unit-testable without Octokit. `status.total` guards the common case where
 * the combined-status API reports "pending" simply because no legacy statuses
 * exist (a PR gated only by check runs), which would otherwise never go green.
 */
export function combineChecksState(
  checkRuns: Array<{ status: string; conclusion: string | null }>,
  status: { state: string; total: number },
): ChecksState {
  for (const run of checkRuns) {
    if (run.status !== "completed") return "pending";
  }
  for (const run of checkRuns) {
    const c = run.conclusion;
    if (
      c === "failure" ||
      c === "timed_out" ||
      c === "cancelled" ||
      c === "action_required"
    ) {
      return "failing";
    }
  }
  if (status.total > 0) {
    if (status.state === "failure" || status.state === "error") return "failing";
    if (status.state === "pending") return "pending";
  }
  return "green";
}

/**
 * Default GitHub port backed by Octokit. The client is constructed lazily on
 * first use, so importing the package never requires a GITHUB_TOKEN (reads on
 * public repos work unauthenticated, subject to rate limits).
 */
export function octokitPort(): GitHubPort {
  let client: Octokit | undefined;
  const get = () => (client ??= new Octokit({ auth: process.env.GITHUB_TOKEN }));

  return {
    async listIssues(owner, repo, sinceISO, limit) {
      // Paginate at 100/page and accumulate non-PR issues until we have `limit`
      // of them, so PRs in the window (and limits > 100) don't truncate results.
      const pages = get().paginate.iterator(get().issues.listForRepo, {
        owner,
        repo,
        state: "open",
        sort: "created",
        direction: "desc",
        per_page: 100,
        ...(sinceISO ? { since: sinceISO } : {}),
      });
      return collectIssues(pages, limit);
    },
    async addLabels(owner, repo, issueNumber, labels) {
      if (labels.length === 0) return;
      await get().issues.addLabels({
        owner,
        repo,
        issue_number: issueNumber,
        labels,
      });
    },
    async openPR(owner, repo, input) {
      const { data } = await get().pulls.create({
        owner,
        repo,
        title: input.title,
        head: input.head,
        base: input.base,
        ...(input.body != null ? { body: input.body } : {}),
        ...(input.draft != null ? { draft: input.draft } : {}),
      });
      return {
        number: data.number,
        url: data.html_url,
        state: data.state,
        merged: data.merged ?? false,
        head: data.head.ref,
        base: data.base.ref,
      };
    },
    async reviewPR(owner, repo, number, event, body) {
      const { data } = await get().pulls.createReview({
        owner,
        repo,
        pull_number: number,
        event,
        ...(body != null ? { body } : {}),
      });
      return { number, reviewId: data.id, event };
    },
    async getPRChecksState(owner, repo, number) {
      const { data: pr } = await get().pulls.get({
        owner,
        repo,
        pull_number: number,
      });
      const ref = pr.head.sha;
      const [checks, combined] = await Promise.all([
        get().checks.listForRef({ owner, repo, ref, per_page: 100 }),
        get().repos.getCombinedStatusForRef({ owner, repo, ref }),
      ]);
      return combineChecksState(
        checks.data.check_runs.map((r) => ({
          status: r.status,
          conclusion: r.conclusion,
        })),
        {
          state: combined.data.state,
          total: combined.data.total_count,
        },
      );
    },
    async mergePR(owner, repo, number, method) {
      const { data } = await get().pulls.merge({
        owner,
        repo,
        pull_number: number,
        merge_method: method,
      });
      return {
        number,
        merged: data.merged,
        state: data.merged ? "closed" : "open",
        ...(data.sha ? { sha: data.sha } : {}),
      };
    },
    async dispatchWorkflow(owner, repo, workflowId, ref, inputs) {
      await get().actions.createWorkflowDispatch({
        owner,
        repo,
        workflow_id: workflowId,
        ref,
        ...(inputs ? { inputs } : {}),
      });
      return { workflowId, ref, dispatched: true };
    },
    async searchCode(query, limit) {
      const { data } = await get().search.code({ q: query, per_page: limit });
      return data.items.slice(0, limit).map((item) => ({
        repo: item.repository.full_name,
        path: item.path,
        url: item.html_url,
      }));
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: GitHubDeps = { github: octokitPort() };
