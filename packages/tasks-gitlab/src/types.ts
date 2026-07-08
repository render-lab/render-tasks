// JSON-serializable DTOs for the gitlab.* tasks. Never return raw GitLab API
// responses across a task boundary — map them to these shapes in the port.

/** A GitLab merge request, flattened to the fields a workflow needs. */
export interface MergeRequest {
  /** Project-scoped internal id (what the GitLab UI/URLs use). */
  iid: number;
  title: string;
  /** "opened", "merged", "closed", "locked". */
  state: string;
  /** Web URL of the merge request. */
  webUrl: string;
  sourceBranch: string;
  targetBranch: string;
}

/** GET /projects/{id}/merge_requests?state=&per_page= */
export interface ListMergeRequestsInput {
  /** URL-encoded `group/name` or numeric project id. */
  project: string;
  state?: "opened" | "merged" | "closed";
  limit?: number;
}

/** Poll-with-retry merge of an MR once its pipeline is green. */
export interface MergeWhenGreenInput {
  project: string;
  iid: number;
}

export interface MergeResult {
  iid: number;
  merged: boolean;
  state: string;
}

/** POST /projects/{id}/issues */
export interface CreateIssueInput {
  project: string;
  title: string;
  description?: string;
  labels?: string[];
}

export interface CreateIssueResult {
  iid: number;
  url: string;
}

/** POST /projects/{id}/{issues|merge_requests}/{iid}/notes */
export interface CommentInput {
  project: string;
  iid: number;
  body: string;
  /** Which resource to comment on; defaults to "issue". */
  kind?: "issue" | "merge_request";
}

export interface CommentResult {
  iid: number;
  noteId: number;
}
