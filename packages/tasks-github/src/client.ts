import { Octokit } from "@octokit/rest";
import type { IssueDTO } from "./types.js";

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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: GitHubDeps = { github: octokitPort() };
