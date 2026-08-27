import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_RETRY } from "./retry.js";
import type { SetFlagEnabledInput, FeatureFlagDTO } from "./types.js";

/**
 * Raw implementation of launchdarkly.setFlagEnabled. The port converges the
 * targeting-on boolean for one environment: it reads current state, returns it
 * unchanged when the flag is already in the desired state, and otherwise sends
 * one semantic patch. A retry therefore converges rather than toggling the flag.
 */
export async function setFlagEnabledImpl(
  ctx: TaskContext,
  input: SetFlagEnabledInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<FeatureFlagDTO> {
  return deps.launchdarkly.setFlagEnabled(input);
}

/** Turn a flag on or off in one environment. */
export const setFlagEnabled = task(
  { name: "launchdarkly.setFlagEnabled", retry: LAUNCHDARKLY_RETRY },
  setFlagEnabledImpl,
);
