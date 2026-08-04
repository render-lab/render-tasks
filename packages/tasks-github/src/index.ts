// @render-lab/tasks-github — durable GitHub tasks.
//
// Importing this module registers the github.* tasks (listNewIssues,
// applyLabels, openPR, reviewPR, mergeWhenGreen, dispatchWorkflow, searchCode,
// searchRepositories, createIssue, getIssue, commentOnIssue, updateIssue,
// getPR, getFileContents, commitFile, getRepository,
// ensureOrganizationRepository, updateRepository, deleteRepository,
// listOrganizationRepositories, getBranch, createBranch, deleteBranch,
// listPRs, commitFiles, and listTree) with the Workflows TaskRegistry as a
// side effect.

export * from "./types.js";
export {
  parseRepo,
  isPullRequest,
  toIssueDTO,
  toPullRequestDetailDTO,
  toFileContentsDTO,
  toRepositoryDTO,
  toBranchDTO,
  combineChecksState,
  octokitPort,
  defaultDeps,
  type GitHubPort,
  type GitHubDeps,
  type ChecksState,
} from "./client.js";
export { GITHUB_RETRY } from "./retry.js";
export { listNewIssues, listNewIssuesImpl } from "./listNewIssues.js";
export { applyLabels, applyLabelsImpl } from "./applyLabels.js";
export { openPR, openPRImpl } from "./openPR.js";
export { reviewPR, reviewPRImpl } from "./reviewPR.js";
export { mergeWhenGreen, mergeWhenGreenImpl } from "./mergeWhenGreen.js";
export { dispatchWorkflow, dispatchWorkflowImpl } from "./dispatchWorkflow.js";
export { searchCode, searchCodeImpl } from "./searchCode.js";
export { searchRepositories, searchRepositoriesImpl } from "./searchRepositories.js";
export { createIssue, createIssueImpl } from "./createIssue.js";
export { getIssue, getIssueImpl } from "./getIssue.js";
export { commentOnIssue, commentOnIssueImpl } from "./commentOnIssue.js";
export { updateIssue, updateIssueImpl } from "./updateIssue.js";
export { getPR, getPRImpl } from "./getPR.js";
export { getFileContents, getFileContentsImpl } from "./getFileContents.js";
export { commitFile, commitFileImpl } from "./commitFile.js";
export { getRepository, getRepositoryImpl } from "./getRepository.js";
export {
  ensureOrganizationRepository,
  ensureOrganizationRepositoryImpl,
} from "./ensureOrganizationRepository.js";
export { updateRepository, updateRepositoryImpl } from "./updateRepository.js";
export { deleteRepository, deleteRepositoryImpl } from "./deleteRepository.js";
export {
  listOrganizationRepositories,
  listOrganizationRepositoriesImpl,
} from "./listOrganizationRepositories.js";
export { getBranch, getBranchImpl } from "./getBranch.js";
export { createBranch, createBranchImpl } from "./createBranch.js";
export { deleteBranch, deleteBranchImpl } from "./deleteBranch.js";
export { listPRs, listPRsImpl } from "./listPRs.js";
export { commitFiles, commitFilesImpl } from "./commitFiles.js";
export { listTree, listTreeImpl } from "./listTree.js";
