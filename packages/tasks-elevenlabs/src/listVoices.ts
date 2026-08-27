import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_READ_RETRY } from "./retry.js";
import type { ListVoicesInput, ListVoicesResult } from "./types.js";

/** Raw implementation of elevenlabs.listVoices — a thin typed delegation to the port. */
export async function listVoicesImpl(
  ctx: TaskContext,
  input: ListVoicesInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<ListVoicesResult> {
  return { voices: await deps.elevenlabs.listVoices(input) };
}

/** List the account's voices, optionally filtered by search. */
export const listVoices = task(
  { name: "elevenlabs.listVoices", retry: ELEVENLABS_READ_RETRY },
  listVoicesImpl,
);
