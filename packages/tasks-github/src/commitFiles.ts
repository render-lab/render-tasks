import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { CommitFilesFileInput, CommitFilesInput, CommitFilesResult } from "./types.js";

const MAX_COMMIT_FILES_BYTES = 3_500_000;

function contentBytes(file: CommitFilesFileInput): number {
  return file.encoding === "base64"
    ? Buffer.from(file.content, "base64").byteLength
    : Buffer.byteLength(file.content, "utf8");
}

function assertTotalByteLimit(totalBytes: number): void {
  if (totalBytes > MAX_COMMIT_FILES_BYTES) {
    throw new Error(
      `github.commitFiles payload is ${totalBytes} bytes, above the maxBytes limit of ${MAX_COMMIT_FILES_BYTES}. ` +
        "Narrow the request or write it to an external destination and return a reference.",
    );
  }
}

function validateFiles(files: CommitFilesFileInput[]): void {
  if (files.length === 0) {
    throw new Error("github.commitFiles requires at least one file.");
  }
  const seen = new Set<string>();
  let totalBytes = 0;
  for (const file of files) {
    if (file.path.startsWith("/") || file.path.split("/").includes("..") || file.path === "") {
      throw new Error(`Invalid repository path "${file.path}".`);
    }
    if (seen.has(file.path)) {
      throw new Error(`Duplicate file path "${file.path}".`);
    }
    seen.add(file.path);
    totalBytes += contentBytes(file);
  }
  assertTotalByteLimit(totalBytes);
}

/** Raw implementation of github.commitFiles. */
export async function commitFilesImpl(
  ctx: TaskContext,
  input: CommitFilesInput,
  deps: GitHubDeps = defaultDeps,
): Promise<CommitFilesResult> {
  validateFiles(input.files);
  const head = await deps.github.getRef(input.owner, input.repo, input.branch);
  if (input.expectedHeadSha !== undefined && input.expectedHeadSha !== head.sha) {
    throw new Error(
      `github.commitFiles expected head ${input.expectedHeadSha}, but branch ${input.branch} is at ${head.sha}.`,
    );
  }
  const tree = [];
  for (const file of input.files) {
    const blob = await deps.github.createBlob(input.owner, input.repo, {
      content: file.content,
      encoding: file.encoding,
    });
    tree.push({
      path: file.path,
      mode: file.mode ?? "100644",
      type: "blob" as const,
      sha: blob.sha,
    });
  }
  const newTree = await deps.github.createTree(input.owner, input.repo, {
    baseTree: head.treeSha,
    tree,
  });
  const commit = await deps.github.createCommit(input.owner, input.repo, {
    message: input.message,
    treeSha: newTree.sha,
    parentSha: head.sha,
  });
  await deps.github.updateRef(input.owner, input.repo, input.branch, commit.sha);
  return {
    commitSha: commit.sha,
    treeSha: newTree.sha,
    branch: input.branch,
    fileCount: input.files.length,
  };
}

/** Commit multiple bounded file updates to one branch. */
export const commitFiles = task(
  { name: "github.commitFiles", retry: GITHUB_RETRY },
  commitFilesImpl,
);
