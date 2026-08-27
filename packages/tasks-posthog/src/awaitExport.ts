import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_EXPORT_RETRY } from "./retry.js";
import type { AwaitExportInput, ExportResultDTO } from "./types.js";

/**
 * Raw implementation of posthog.awaitExport — block until an export completes.
 * Poll-by-throwing over the fixed-interval durable retry: throw a progress error
 * while pending/running, throw a distinct terminal error on failure, and on
 * completion return only the presigned download URL — never the file bytes, so
 * the result stays well under the 4 MB boundary. Status handling is exhaustive.
 */
export async function awaitExportImpl(
  ctx: TaskContext,
  input: AwaitExportInput,
  deps: PostHogDeps = defaultDeps,
): Promise<ExportResultDTO> {
  const state = await deps.posthog.getExport(input.exportId);
  switch (state.status) {
    case "completed": {
      if (!state.downloadUrl) {
        throw new Error(
          `PostHog export ${input.exportId} is completed but has no download URL yet.`,
        );
      }
      return {
        exportId: input.exportId,
        status: "completed",
        downloadUrl: state.downloadUrl,
      };
    }
    case "pending":
    case "running":
      throw new Error(
        `PostHog export ${input.exportId} is still ${state.status}.`,
      );
    case "failed":
      throw new Error(`PostHog export ${input.exportId} failed.`);
    default: {
      const exhaustive: never = state.status;
      throw new Error(`Unknown PostHog export status: ${exhaustive}`);
    }
  }
}

/** Block until an export completes; returns a URL only. */
export const awaitExport = task(
  { name: "posthog.awaitExport", retry: POSTHOG_EXPORT_RETRY },
  awaitExportImpl,
);
