import { LinearClient, LinearDocument, type Issue } from "@linear/sdk";
import type {
  AddLabelInput,
  AssignIssueInput,
  CommentInput,
  CommentResult,
  CreateIssueInput,
  CreateProjectInput,
  GetIssueInput,
  IssueDetail,
  IssueRef,
  LinkPRInput,
  LinkPRResult,
  ListCycleIssuesInput,
  ListTeamsInput,
  MoveIssueInput,
  ProjectRef,
  SearchIssuesInput,
  SetPriorityInput,
  TeamRef,
} from "./types.js";

/**
 * The slice of Linear the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps `@linear/sdk`.
 * Every method returns a JSON-serializable DTO — never a raw SDK object.
 */
export interface LinearPort {
  createIssue(input: CreateIssueInput): Promise<IssueRef>;
  moveIssue(input: MoveIssueInput): Promise<IssueRef>;
  commentOnIssue(input: CommentInput): Promise<CommentResult>;
  listCycleIssues(input: ListCycleIssuesInput): Promise<IssueRef[]>;
  linkPR(input: LinkPRInput): Promise<LinkPRResult>;
  getIssue(input: GetIssueInput): Promise<IssueDetail>;
  searchIssues(input: SearchIssuesInput): Promise<IssueDetail[]>;
  assignIssue(input: AssignIssueInput): Promise<IssueDetail>;
  setPriority(input: SetPriorityInput): Promise<IssueDetail>;
  addLabel(input: AddLabelInput): Promise<IssueDetail>;
  listTeams(input: ListTeamsInput): Promise<TeamRef[]>;
  createProject(input: CreateProjectInput): Promise<ProjectRef>;
}

export interface LinearDeps {
  linear: LinearPort;
}

/** Flatten a Linear SDK issue into our JSON-serializable DTO. */
function toIssueRef(issue: {
  id: string;
  identifier: string;
  url: string;
  title: string;
}): IssueRef {
  return {
    id: issue.id,
    identifier: issue.identifier,
    url: issue.url,
    title: issue.title,
  };
}

/**
 * Flatten a Linear SDK issue into the richer status DTO. `state` and `assignee`
 * are async relations on the SDK object, so we resolve them before mapping —
 * never returning the raw SDK object across the task boundary.
 */
async function toIssueDetail(issue: Issue): Promise<IssueDetail> {
  const [state, assignee] = await Promise.all([issue.state, issue.assignee]);
  return {
    id: issue.id,
    identifier: issue.identifier,
    url: issue.url,
    title: issue.title,
    state: state?.name ?? null,
    assignee: assignee?.displayName ?? null,
    priority: issue.priority,
  };
}

/**
 * Default Linear port backed by `@linear/sdk`. The client is constructed lazily
 * on first use, so importing the package never requires a LINEAR_API_KEY — the
 * key is only read when a task actually calls the API (fail-close at first use).
 */
export function linearSdkPort(): LinearPort {
  let client: LinearClient | undefined;
  const get = () =>
    (client ??= new LinearClient({ apiKey: process.env.LINEAR_API_KEY }));

  return {
    async createIssue(input) {
      const payload = await get().createIssue({
        teamId: input.teamId,
        title: input.title,
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.assigneeId !== undefined
          ? { assigneeId: input.assigneeId }
          : {}),
        ...(input.labelIds !== undefined ? { labelIds: input.labelIds } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
        ...(input.stateId !== undefined ? { stateId: input.stateId } : {}),
      });
      const issue = await payload.issue;
      if (!issue) throw new Error("Linear createIssue returned no issue");
      return toIssueRef(issue);
    },

    async moveIssue(input) {
      const payload = await get().updateIssue(input.issueId, {
        stateId: input.stateId,
      });
      const issue = await payload.issue;
      if (!issue) throw new Error("Linear moveIssue returned no issue");
      return toIssueRef(issue);
    },

    async commentOnIssue(input) {
      const payload = await get().createComment({
        issueId: input.issueId,
        body: input.body,
      });
      const comment = await payload.comment;
      if (!comment) throw new Error("Linear commentOnIssue returned no comment");
      return {
        commentId: comment.id,
        issueId: input.issueId,
        url: comment.url,
      };
    },

    async listCycleIssues(input) {
      const limit = input.limit ?? 50;
      let cycle;
      if (input.cycleId) {
        cycle = await get().cycle(input.cycleId);
      } else {
        const team = await get().team(input.teamId);
        cycle = await team.activeCycle;
      }
      if (!cycle) return [];
      const connection = await cycle.issues({ first: limit });
      return connection.nodes.map(toIssueRef);
    },

    async linkPR(input) {
      const payload = await get().attachmentLinkURL(
        input.issueId,
        input.prUrl,
        input.title !== undefined ? { title: input.title } : {},
      );
      const attachment = await payload.attachment;
      if (!attachment) throw new Error("Linear linkPR returned no attachment");
      return {
        issueId: input.issueId,
        attachmentId: attachment.id,
        url: attachment.url,
      };
    },

    async getIssue(input) {
      const issue = await get().issue(input.id);
      if (!issue) throw new Error(`Linear getIssue found no issue ${input.id}`);
      return toIssueDetail(issue);
    },

    async searchIssues(input) {
      const limit = input.limit ?? 50;
      const filter: LinearDocument.IssueFilter = {};
      if (input.query !== undefined)
        filter.searchableContent = { contains: input.query };
      if (input.teamId !== undefined) filter.team = { id: { eq: input.teamId } };
      if (input.state !== undefined)
        filter.state = { name: { eq: input.state } };
      if (input.assigneeId !== undefined)
        filter.assignee = { id: { eq: input.assigneeId } };
      const connection = await get().issues({ first: limit, filter });
      return Promise.all(connection.nodes.map(toIssueDetail));
    },

    async assignIssue(input) {
      const payload = await get().updateIssue(input.issueId, {
        assigneeId: input.assigneeId,
      });
      const issue = await payload.issue;
      if (!issue) throw new Error("Linear assignIssue returned no issue");
      return toIssueDetail(issue);
    },

    async setPriority(input) {
      const payload = await get().updateIssue(input.issueId, {
        priority: input.priority,
      });
      const issue = await payload.issue;
      if (!issue) throw new Error("Linear setPriority returned no issue");
      return toIssueDetail(issue);
    },

    async addLabel(input) {
      // Merge with the issue's existing labels — updateIssue replaces the set,
      // so read-then-write to avoid clobbering labels already on the issue.
      const current = await get().issue(input.issueId);
      if (!current)
        throw new Error(`Linear addLabel found no issue ${input.issueId}`);
      const labelIds = Array.from(
        new Set([...current.labelIds, input.labelId]),
      );
      const payload = await get().updateIssue(input.issueId, { labelIds });
      const issue = await payload.issue;
      if (!issue) throw new Error("Linear addLabel returned no issue");
      return toIssueDetail(issue);
    },

    async listTeams(input) {
      const limit = input.limit ?? 50;
      const connection = await get().teams({ first: limit });
      return connection.nodes.map((team) => ({
        id: team.id,
        key: team.key,
        name: team.name,
      }));
    },

    async createProject(input) {
      const payload = await get().createProject({
        name: input.name,
        teamIds: input.teamIds,
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
      });
      const project = await payload.project;
      if (!project) throw new Error("Linear createProject returned no project");
      return { id: project.id, name: project.name, url: project.url };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: LinearDeps = { linear: linearSdkPort() };
