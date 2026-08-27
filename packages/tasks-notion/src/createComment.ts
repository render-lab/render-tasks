import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifyComment, type NotionDeps } from "./client.js";
import { NOTION_NO_RETRY } from "./retry.js";
import type { CreateCommentInput, CommentDTO, NotionRichTextInput } from "./types.js";

function textToRichText(text: string): NotionRichTextInput[] {
  return [{ type: "text", text: { content: text } }];
}

/** Raw implementation of notion.createComment. */
export async function createCommentImpl(
  ctx: TaskContext,
  input: CreateCommentInput,
  deps: NotionDeps = defaultDeps,
): Promise<CommentDTO> {
  const hasText = input.text !== undefined;
  const hasRichText = input.richText !== undefined;
  if (hasText === hasRichText) {
    throw new Error("notion.createComment requires either text or richText, but not both.");
  }
  const richText = hasText ? textToRichText(input.text!) : input.richText!;
  if (richText.length === 0) {
    throw new Error("notion.createComment requires non-empty comment content.");
  }
  const raw = await deps.notion.createComment({
    parent: input.parent,
    richText,
  });
  return simplifyComment(raw);
}

/** Create a Notion page or block comment. */
export const createComment = task(
  { name: "notion.createComment", retry: NOTION_NO_RETRY },
  createCommentImpl,
);
