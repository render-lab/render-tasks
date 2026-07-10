// JSON-serializable DTOs for the sentry.* tasks. Never return raw Sentry API
// responses across a task boundary — map them to these shapes in the port.

/** A Sentry issue (error group), flattened to the fields a workflow needs. */
export interface SentryIssue {
  id: string;
  /** Human-readable short id, e.g. "BACKEND-1A". */
  shortId: string;
  title: string;
  /** The transaction/function Sentry blames for the error. */
  culprit: string;
  /** Severity level: "error", "warning", "info", … */
  level: string;
  /** Number of events in the group. */
  count: number;
  /** Web URL of the issue. */
  permalink: string;
  firstSeen: string;
  lastSeen: string;
  status: string;
}

/** GET /projects/{org}/{project}/issues/?query=&limit= */
export interface ListNewErrorsInput {
  project: string;
  /** Sentry search query, e.g. "is:unresolved". */
  query?: string;
  limit?: number;
}

/** GET /issues/{id}/ */
export interface GetIssueInput {
  issueId: string;
}

/** PUT /issues/{id}/ { status: "resolved" } */
export interface ResolveIssueInput {
  issueId: string;
}

export interface ResolveResult {
  issueId: string;
  status: string;
}

/** PUT /issues/{id}/ { assignedTo } */
export interface AssignIssueInput {
  issueId: string;
  assignee: string;
}

export interface AssignResult {
  issueId: string;
  assignee: string;
}

/**
 * A single Sentry event (one occurrence within an issue group), flattened to a
 * summary a workflow — or an LLM triaging the error — can read directly.
 */
export interface SentryEvent {
  /** Internal event id. */
  id: string;
  /** The 32-char event id used in permalinks. */
  eventId: string;
  message: string;
  title: string;
  dateCreated: string;
  /** The transaction/function Sentry blames for the error. */
  culprit: string;
  /**
   * Newline-joined `path:line in function` frames pulled from the exception
   * stacktrace (Sentry order: oldest frame first, crashing frame last).
   */
  stacktrace: string;
  /** Flattened event tags, e.g. `{ environment: "prod", release: "1.2.3" }`. */
  tags: Record<string, string>;
}

/** A Sentry project, flattened to the fields a workflow needs. */
export interface SentryProject {
  id: string;
  slug: string;
  name: string;
}

/** GET /issues/{id}/events/latest/ */
export interface GetLatestEventInput {
  issueId: string;
}

/** PUT /issues/{id}/ { status: "ignored" } */
export interface IgnoreIssueInput {
  issueId: string;
}

/** POST /issues/{id}/comments/ { text } */
export interface AddCommentInput {
  issueId: string;
  text: string;
}

export interface CommentResult {
  id: string;
}

/** GET /issues/{id}/events/?limit= */
export interface ListEventsInput {
  issueId: string;
  limit?: number;
}

/** GET /organizations/{org}/projects/ */
export type ListProjectsInput = Record<string, never>;
