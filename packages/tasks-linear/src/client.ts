import { LinearClient } from "@linear/sdk";
import type {
  CommentInput,
  CommentResult,
  CreateIssueInput,
  IssueRef,
  LinkPRInput,
  LinkPRResult,
  ListCycleIssuesInput,
  MoveIssueInput,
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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: LinearDeps = { linear: linearSdkPort() };
