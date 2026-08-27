import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { CreateNamespaceInput, NamespaceDTO } from "./types.js";

/**
 * Raw implementation of pinecone.createNamespace. Validates a nonempty name,
 * then delegates. Replay-safe: the port recovers a same-name conflict by
 * describing the existing namespace, so a retried create converges on the same
 * NamespaceDTO instead of failing.
 */
export async function createNamespaceImpl(
  ctx: TaskContext,
  input: CreateNamespaceInput,
  deps: PineconeDeps = defaultDeps,
): Promise<NamespaceDTO> {
  if (input.name.trim() === "") {
    throw new Error("pinecone.createNamespace requires a nonempty namespace name.");
  }
  return deps.pinecone.createNamespace(input);
}

/** Create (or converge on) a namespace in an index. */
export const createNamespace = task(
  { name: "pinecone.createNamespace", retry: PINECONE_RETRY },
  createNamespaceImpl,
);
