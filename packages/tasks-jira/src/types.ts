// JSON-serializable DTOs for the jira.* tasks.

export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };

/** A Jira issue as returned by a JQL search, mapped to a flat JSON DTO. */
export interface JiraIssue {
  key: string;
  summary: string;
  status: string;
  /** Browse URL, `${JIRA_BASE_URL}/browse/${key}`. */
  url: string;
}

export interface CreateIssueInput {
  /** Project key the issue is created under (e.g. "ENG"). */
  projectKey: string;
  summary: string;
  /** Plain-text description; converted to Atlassian Document Format. */
  description?: string;
  /** Issue type name; defaults to "Task". */
  issueType?: string;
  labels?: string[];
}

export interface CreateIssueResult {
  id: string;
  key: string;
  /** Browse URL, `${JIRA_BASE_URL}/browse/${key}`. */
  url: string;
}

export interface TransitionInput {
  issueKey: string;
  /** Transition name (e.g. "Done") or transition id. */
  to: string;
}

export interface TransitionResult {
  issueKey: string;
  to: string;
}

export interface CommentInput {
  issueKey: string;
  /** Plain-text comment body; converted to Atlassian Document Format. */
  body: string;
}

export interface CommentResult {
  issueKey: string;
  commentId: string;
}

export interface JqlInput {
  /** A JQL query string, e.g. `project = ENG AND status = "To Do"`. */
  jql: string;
  /** Max results to return; defaults to 50. */
  limit?: number;
}

/** A single issue fetched by key, mapped to a flat JSON DTO. */
export interface JiraIssueDetail {
  key: string;
  summary: string;
  status: string;
  /** Assignee display name, or `null` when unassigned. */
  assignee: string | null;
  /** Issue type name, e.g. "Task" or "Bug". */
  issueType: string;
  /** Browse URL, `${JIRA_BASE_URL}/browse/${key}`. */
  url: string;
}

export interface GetIssueInput {
  issueKey: string;
}

export interface UpdateIssueInput {
  issueKey: string;
  /** Raw Jira `fields` object to set (e.g. `{ summary: "…" }`). */
  fields: { [key: string]: Json };
}

export interface UpdateIssueResult {
  key: string;
  updated: true;
}

export interface AssignIssueInput {
  issueKey: string;
  /** Atlassian account id of the assignee. */
  accountId: string;
}

export interface AssignIssueResult {
  key: string;
  assigned: true;
}

export interface ListTransitionsInput {
  issueKey: string;
}

/** An available workflow transition for an issue. */
export interface JiraTransition {
  id: string;
  name: string;
  /** Name of the status the issue moves to when this transition is applied. */
  toStatus: string;
}

export interface LinkIssuesInput {
  /** Link type name, e.g. "Blocks", "Relates", "Duplicate". */
  type: string;
  /** Key of the inward issue (e.g. the one that "blocks"). */
  inwardIssue: string;
  /** Key of the outward issue (e.g. the one "blocked by"). */
  outwardIssue: string;
}

export interface LinkIssuesResult {
  linked: true;
}

export interface AddAttachmentInput {
  issueKey: string;
  /** Attachment filename as it appears in Jira. */
  filename: string;
  /** File content (text or already-decoded string) sent as the file body. */
  content: string;
}

export interface AddAttachmentResult {
  id: string;
  filename: string;
}
