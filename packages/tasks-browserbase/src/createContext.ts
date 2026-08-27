import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_NO_RETRY } from "./retry.js";
import type { CreateContextInput, CreateContextResult } from "./types.js";

/**
 * Raw implementation of browserbase.createContext — a thin typed delegation to
 * the port. Only `contextId` crosses the boundary.
 */
export async function createContextImpl(
  ctx: TaskContext,
  input: CreateContextInput = {},
  deps: BrowserbaseDeps = defaultDeps,
): Promise<CreateContextResult> {
  return deps.browserbase.createContext(input.projectId);
}

/**
 * Provision a persistent browser context.
 *
 * Zero retries: Browserbase has no find-or-create for contexts, so a silent
 * replay after an ambiguous failure would leak a second paid context. Resume
 * by re-issuing the create explicitly if it failed.
 */
export const createContext = task(
  { name: "browserbase.createContext", retry: BROWSERBASE_NO_RETRY },
  createContextImpl,
);
