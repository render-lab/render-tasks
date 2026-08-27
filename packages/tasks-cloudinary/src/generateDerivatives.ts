import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_NO_RETRY } from "./retry.js";
import type {
  GenerateDerivativesInput,
  GenerateDerivativesResult,
} from "./types.js";

/**
 * Raw implementation of cloudinary.generateDerivatives. Submits asynchronous
 * eager transformation generation and returns `accepted: true`. Cloudinary
 * reports completion through a signed notification webhook, not a polling
 * endpoint, so there is deliberately no await task. Zero durable retries: a
 * replay can enqueue and charge for duplicate transformation work.
 */
export async function generateDerivativesImpl(
  ctx: TaskContext,
  input: GenerateDerivativesInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<GenerateDerivativesResult> {
  if (input.transformations.length === 0) {
    throw new Error(
      "cloudinary.generateDerivatives requires a non-empty transformations list.",
    );
  }
  if (!input.notificationUrl) {
    throw new Error(
      "cloudinary.generateDerivatives requires a notificationUrl for async completion.",
    );
  }
  return deps.cloudinary.generateDerivatives(input);
}

/** Submit async eager transformations. */
export const generateDerivatives = task(
  { name: "cloudinary.generateDerivatives", retry: CLOUDINARY_NO_RETRY },
  generateDerivativesImpl,
);
