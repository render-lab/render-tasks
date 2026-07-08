// JSON-serializable DTOs for the github.* tasks. Never return raw Octokit
// objects across a task boundary.

/** A GitHub issue, flattened to the fields a triage workflow needs. */
export interface IssueDTO {
  number: number;
  title: string;
  body: string;
  /** html_url of the issue. */
  url: string;
  /** Existing label names on the issue. */
  labels: string[];
  /** ISO 8601 creation timestamp. */
  createdAt: string;
  /** Login of the issue author, or null. */
  author: string | null;
}

export interface ListNewIssuesInput {
  /** "owner/name", e.g. "render-lab/demo". */
  repo: string;
  /** Only issues created/updated at or after this ISO timestamp. */
  sinceISO?: string;
  /** Max issues to return. Default 50. */
  limit?: number;
}

export interface ApplyLabelsInput {
  /** "owner/name". */
  repo: string;
  issueNumber: number;
  labels: string[];
}

export interface ApplyLabelsResult {
  issueNumber: number;
  /** Labels that were requested to be added. */
  labels: string[];
}

export interface OpenPRInput {
  /** "owner/name". */
  repo: string;
  title: string;
  /** Source branch (or "owner:branch" for a fork). */
  head: string;
  /** Target branch, e.g. "main". */
  base: string;
  body?: string;
  draft?: boolean;
}

/** A GitHub pull request, flattened to the fields a workflow needs. */
export interface PullRequestDTO {
  number: number;
  /** html_url of the PR. */
  url: string;
  state: string;
  merged: boolean;
  /** Head branch ref. */
  head: string;
  /** Base branch ref. */
  base: string;
}

export interface ReviewPRInput {
  /** "owner/name". */
  repo: string;
  number: number;
  event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT";
  body?: string;
}

export interface ReviewResult {
  number: number;
  reviewId: number;
  event: string;
}

export interface MergeWhenGreenInput {
  /** "owner/name". */
  repo: string;
  number: number;
  /** Merge strategy. Default "merge". */
  method?: "merge" | "squash" | "rebase";
}

/** Result of a merge. Throws-to-retry while checks are pending. */
export interface MergeResult {
  number: number;
  merged: boolean;
  state: string;
  sha?: string;
}

export interface DispatchWorkflowInput {
  /** "owner/name". */
  repo: string;
  /** Workflow file name (e.g. "ci.yml") or numeric id. */
  workflowId: string;
  /** Git ref to run against, e.g. "main". */
  ref: string;
  inputs?: Record<string, string>;
}

export interface DispatchResult {
  workflowId: string;
  ref: string;
  dispatched: boolean;
}

export interface SearchCodeInput {
  query: string;
  /** Max hits to return. Default 30. */
  limit?: number;
}

/** A single code-search hit, flattened to JSON-serializable fields. */
export interface CodeHitDTO {
  /** "owner/name" of the repo the hit is in. */
  repo: string;
  path: string;
  /** html_url of the file. */
  url: string;
}
