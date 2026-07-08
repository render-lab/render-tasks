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
