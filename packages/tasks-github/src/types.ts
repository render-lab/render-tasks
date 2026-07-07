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
