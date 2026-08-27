import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { AddAttachmentInput, AddAttachmentResult } from "./types.js";

/** Raw implementation of jira.addAttachment. */
export async function addAttachmentImpl(
  ctx: TaskContext,
  input: AddAttachmentInput,
  deps: JiraDeps = defaultDeps,
): Promise<AddAttachmentResult> {
  return deps.jira.addAttachment(input.issueKey, input.filename, input.content);
}

/** Attach a file to an issue (multipart POST `/issue/{key}/attachments`). */
export const addAttachment = task(
  { name: "jira.addAttachment", retry: JIRA_RETRY },
  addAttachmentImpl,
);
