import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { renderTemplate } from "./render.js";
import type { TemplateInput, TemplateResult } from "./types.js";

/** Raw implementation of resend.template — pure `{{var}}` rendering, no port. */
export async function templateImpl(
  ctx: TaskContext,
  input: TemplateInput,
): Promise<TemplateResult> {
  return renderTemplate(input.subject, input.body, input.data ?? {});
}

/** Render subject/body with `{{var}}` substitution (pure, no retry). */
export const template = task(
  { name: "resend.template", retry: { maxRetries: 0, waitDurationMs: 0 } },
  templateImpl,
);
