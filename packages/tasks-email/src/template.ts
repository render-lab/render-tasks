import { task } from "@renderinc/sdk/workflows";
import { renderTemplate } from "./render.js";
import type { TemplateInput, TemplateResult } from "./types.js";

/** Raw implementation of email.template — pure `{{var}}` rendering, no port. */
export async function templateImpl(
  input: TemplateInput,
): Promise<TemplateResult> {
  return renderTemplate(input.subject, input.body, input.data ?? {});
}

/** email.template — render subject/body with `{{var}}` substitution (pure, no retry). */
export const template = task(
  { name: "email.template", retry: { maxRetries: 0, waitDurationMs: 0 } },
  templateImpl,
);
