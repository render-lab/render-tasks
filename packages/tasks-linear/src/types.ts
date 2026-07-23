// JSON-serializable DTOs for the linear.* tasks. Never return raw @linear/sdk
// objects across a task boundary.

/** A Linear issue, flattened to the fields a workflow needs. */
export interface IssueRef {
  id: string;
  /** Human-readable key, e.g. "ENG-123". */
  identifier: string;
  /** Web URL of the issue. */
  url: string;
  title: string;
}

export interface CreateIssueInput {
  teamId: string;
  title: string;
  description?: string;
  assigneeId?: string;
  labelIds?: string[];
  priority?: 0 | 1 | 2 | 3 | 4;
  /** Project to create the issue in. */
  projectId?: string;
  /** Workflow state to create the issue in (defaults to the team's default state). */
  stateId?: string;
}

export interface MoveIssueInput {
  issueId: string;
  /** Workflow state id to move the issue into. */
  stateId: string;
}

export interface CommentInput {
  issueId: string;
  body: string;
}

export interface CommentResult {
  commentId: string;
  issueId: string;
  url: string;
}

export interface ListCycleIssuesInput {
  teamId: string;
  /** Omit to target the team's active cycle. */
  cycleId?: string;
  /** Max issues to return. Default 50. */
  limit?: number;
}

export interface LinkPRInput {
  issueId: string;
  prUrl: string;
  title?: string;
}

export interface LinkPRResult {
  issueId: string;
  attachmentId: string;
  url: string;
}

/**
 * A Linear issue with the status fields a workflow reasons about. Superset of
 * `IssueRef`. Returned by the read/mutate-single-issue tasks.
 */
export interface IssueDetail extends IssueRef {
  /** Workflow state name, e.g. "In Progress". `null` if unset. */
  state: string | null;
  /** Assignee display name, or `null` if unassigned. */
  assignee: string | null;
  /** 0 = none, 1 = urgent, 2 = high, 3 = normal, 4 = low. */
  priority: number;
}

export interface GetIssueInput {
  /** Issue id (UUID) or human-readable identifier, e.g. "ENG-123". */
  id: string;
}

export interface SearchIssuesInput {
  /** Full-text match against the issue's searchable content. */
  query?: string;
  teamId?: string;
  /** Workflow state name to filter by, e.g. "In Progress". */
  state?: string;
  assigneeId?: string;
  /** Max issues to return. Default 50. */
  limit?: number;
}

export interface AssignIssueInput {
  issueId: string;
  assigneeId: string;
}

export interface SetPriorityInput {
  issueId: string;
  priority: 0 | 1 | 2 | 3 | 4;
}

export interface AddLabelInput {
  issueId: string;
  labelId: string;
}

export interface ListTeamsInput {
  /** Max teams to return. Default 50. */
  limit?: number;
}

/** A Linear team, flattened to the fields needed to discover a `teamId`. */
export interface TeamRef {
  id: string;
  /** Short key, e.g. "ENG". */
  key: string;
  name: string;
}

export interface CreateProjectInput {
  name: string;
  teamIds: string[];
  description?: string;
}

/** A Linear project, flattened to the fields a workflow needs. */
export interface ProjectRef {
  id: string;
  name: string;
  url: string;
}
