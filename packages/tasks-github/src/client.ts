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

interface RawIssue {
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
 * Default GitHub port backed by Octokit. The client is constructed lazily on
 * first use, so importing the package never requires a GITHUB_TOKEN (reads on
 * public repos work unauthenticated, subject to rate limits).
 */
export function octokitPort(): GitHubPort {
  let client: Octokit | undefined;
  const get = () => (client ??= new Octokit({ auth: process.env.GITHUB_TOKEN }));

  return {
    async listIssues(owner, repo, sinceISO, limit) {
      const res = await get().issues.listForRepo({
        owner,
        repo,
        state: "open",
        sort: "created",
        direction: "desc",
        per_page: Math.min(Math.max(limit, 1), 100),
        ...(sinceISO ? { since: sinceISO } : {}),
      });
      return res.data
        .filter((raw) => !isPullRequest(raw))
        .map(toIssueDTO)
        .slice(0, limit);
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
