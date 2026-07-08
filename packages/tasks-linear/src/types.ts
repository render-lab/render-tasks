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
