import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_NO_RETRY } from "./retry.js";
import type { CreateExportInput, ExportRunDTO } from "./types.js";

/**
 * Raw implementation of posthog.createExport — start an export of an insight,
 * dashboard, or ad-hoc query. Requires exactly one source so the export target
 * is unambiguous, then delegates once. Zero retries: an export create can
 * duplicate the (potentially expensive) work after an ambiguous timeout.
 */
export async function createExportImpl(
  ctx: TaskContext,
  input: CreateExportInput,
  deps: PostHogDeps = defaultDeps,
): Promise<ExportRunDTO> {
  const sources = [
    input.insightId !== undefined,
    input.dashboardId !== undefined,
    input.query !== undefined,
  ].filter(Boolean).length;
  if (sources !== 1) {
    throw new Error(
      "createExport requires exactly one of insightId, dashboardId, or query.",
    );
  }
  return deps.posthog.createExport(input);
}

/** Start an insight, dashboard, or query export. */
export const createExport = task(
  { name: "posthog.createExport", retry: POSTHOG_NO_RETRY },
  createExportImpl,
);
