import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { BroadcastResult, CreateBroadcastInput } from "./types.js";

/** Raw implementation of resend.createBroadcast. */
export async function createBroadcastImpl(
  ctx: TaskContext,
  input: CreateBroadcastInput,
  deps: EmailDeps = defaultDeps,
): Promise<BroadcastResult> {
  return deps.email.createBroadcast(input);
}

/** Create a broadcast against an audience (requires a key). */
export const createBroadcast = task(
  { name: "resend.createBroadcast", retry: EMAIL_RETRY },
  createBroadcastImpl,
);
