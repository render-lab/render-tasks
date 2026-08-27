import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_NO_RETRY } from "./retry.js";
import type { CreatePortalLinkInput, PortalLinkDTO } from "./types.js";

/** Raw impl of workos.createPortalLink — a thin typed delegation to the port. */
export async function createPortalLinkImpl(
  ctx: TaskContext,
  input: CreatePortalLinkInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<PortalLinkDTO> {
  return deps.workos.createPortalLink(input);
}

/**
 * Generate a short-lived Admin Portal link. Zero
 * retries: each call mints a new link, so a retry would waste a fresh one.
 */
export const createPortalLink = task(
  { name: "workos.createPortalLink", retry: WORKOS_NO_RETRY },
  createPortalLinkImpl,
);
