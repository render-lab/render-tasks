import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { FileContentsDTO, GetFileContentsInput } from "./types.js";

/** Raw implementation of github.getFileContents. Reads a file at a ref. */
export async function getFileContentsImpl(
  ctx: TaskContext,
  input: GetFileContentsInput,
  deps: GitHubDeps = defaultDeps,
): Promise<FileContentsDTO> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.getFileContents(owner, repo, input.path, input.ref);
}

/** Read a file's decoded UTF-8 contents at a ref. */
export const getFileContents = task(
  { name: "github.getFileContents", retry: GITHUB_RETRY },
  getFileContentsImpl,
);
