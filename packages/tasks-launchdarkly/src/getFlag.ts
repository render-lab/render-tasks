import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_RETRY } from "./retry.js";
import type { GetFlagInput, FeatureFlagDTO } from "./types.js";

/** Raw implementation of launchdarkly.getFlag — a thin typed delegation to the port. */
export async function getFlagImpl(
  ctx: TaskContext,
  input: GetFlagInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<FeatureFlagDTO> {
  return deps.launchdarkly.getFlag(input);
}

/** Read one feature flag's full state across environments. */
export const getFlag = task(
  { name: "launchdarkly.getFlag", retry: LAUNCHDARKLY_RETRY },
  getFlagImpl,
);
