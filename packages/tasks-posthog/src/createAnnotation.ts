import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_NO_RETRY } from "./retry.js";
import type { AnnotationDTO, CreateAnnotationInput } from "./types.js";

/**
 * Raw implementation of posthog.createAnnotation — add a timeline annotation
 * (for example, "deploy v2.3.0"). Thin typed delegation. Zero retries: an
 * annotation create can duplicate after an ambiguous timeout.
 */
export async function createAnnotationImpl(
  ctx: TaskContext,
  input: CreateAnnotationInput,
  deps: PostHogDeps = defaultDeps,
): Promise<AnnotationDTO> {
  return deps.posthog.createAnnotation(input);
}

/** Add a timeline annotation. */
export const createAnnotation = task(
  { name: "posthog.createAnnotation", retry: POSTHOG_NO_RETRY },
  createAnnotationImpl,
);
