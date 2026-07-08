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
