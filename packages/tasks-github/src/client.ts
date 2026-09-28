import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";
import type {
  CodeHitDTO,
  CommentResult,
  CommitFileResult,
  CommitFilesFileInput,
  DispatchResult,
  FileContentsDTO,
  IssueDTO,
  ListOrganizationRepositoriesInput,
  ListOrganizationRepositoriesResult,
  MergeResult,
  PullRequestDTO,
  PullRequestDetailDTO,
  BranchDTO,
  RepositoryDTO,
  RepositoryVisibility,
  ReviewCommentInput,
  ReviewResult,
  UpdateRepositoryInput,
  EnsureOrganizationRepositoryInput,
} from "./types.js";

/** Aggregate CI state of a PR's head commit. */
export type ChecksState = "green" | "pending" | "failing";

/**
 * The slice of GitHub the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps Octokit.
 */
export interface GitHubPort {
  listIssues(
    owner: string,
    repo: string,
    sinceISO: string | undefined,
    limit: number,
  ): Promise<IssueDTO[]>;
  addLabels(
    owner: string,
    repo: string,
    issueNumber: number,
    labels: string[],
  ): Promise<void>;
  openPR(
    owner: string,
    repo: string,
    input: {
      title: string;
      head: string;
      base: string;
      body?: string;
      draft?: boolean;
    },
  ): Promise<PullRequestDTO>;
  reviewPR(
    owner: string,
    repo: string,
    number: number,
    event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT",
    body: string | undefined,
    comments: ReviewCommentInput[] | undefined,
  ): Promise<ReviewResult>;
  getPRChecksState(
    owner: string,
    repo: string,
    number: number,
  ): Promise<ChecksState>;
  mergePR(
    owner: string,
    repo: string,
    number: number,
    method: "merge" | "squash" | "rebase",
  ): Promise<MergeResult>;
  dispatchWorkflow(
    owner: string,
    repo: string,
    workflowId: string,
    ref: string,
    inputs: Record<string, string> | undefined,
  ): Promise<DispatchResult>;
  searchCode(query: string, limit: number): Promise<CodeHitDTO[]>;
  searchRepositories(query: string, limit: number): Promise<RepositoryDTO[]>;
  createIssue(
    owner: string,
    repo: string,
    input: {
      title: string;
      body?: string;
      labels?: string[];
      assignees?: string[];
    },
  ): Promise<IssueDTO>;
  getIssue(owner: string, repo: string, number: number): Promise<IssueDTO>;
  commentOnIssue(
    owner: string,
    repo: string,
    number: number,
    body: string,
  ): Promise<CommentResult>;
  updateIssue(
    owner: string,
    repo: string,
    number: number,
    patch: {
      state?: "open" | "closed";
      body?: string;
      assignees?: string[];
      labels?: string[];
    },
  ): Promise<IssueDTO>;
  getPR(
    owner: string,
    repo: string,
    number: number,
  ): Promise<PullRequestDetailDTO>;
  getFileContents(
    owner: string,
    repo: string,
    path: string,
    ref: string | undefined,
  ): Promise<FileContentsDTO>;
  commitFile(
    owner: string,
    repo: string,
    input: {
      path: string;
      content: string;
      message: string;
      branch?: string;
      sha?: string;
    },
  ): Promise<CommitFileResult>;
  getRepository(owner: string, repo: string): Promise<RepositoryDTO>;
  createOrganizationRepository(
    org: string,
    input: Omit<EnsureOrganizationRepositoryInput, "org">,
  ): Promise<RepositoryDTO>;
  updateRepository(
    owner: string,
    repo: string,
    input: Omit<UpdateRepositoryInput, "owner" | "repo">,
  ): Promise<RepositoryDTO>;
  deleteRepository(owner: string, repo: string): Promise<{ alreadyMissing: boolean }>;
  listOrganizationRepositories(
    org: string,
    input: Omit<ListOrganizationRepositoriesInput, "org">,
  ): Promise<ListOrganizationRepositoriesResult>;
  getBranch(owner: string, repo: string, branch: string): Promise<BranchDTO>;
  getRef(
    owner: string,
    repo: string,
    branch: string,
  ): Promise<{ sha: string; treeSha: string }>;
  createRef(
    owner: string,
    repo: string,
    branch: string,
    sha: string,
  ): Promise<{ created: boolean }>;
  deleteRef(owner: string, repo: string, branch: string): Promise<{ alreadyMissing: boolean }>;
  listPRs(
    owner: string,
    repo: string,
    input: { head?: string; base?: string; state?: "open" | "closed" | "all"; limit?: number },
  ): Promise<PullRequestDTO[]>;
  createBlob(
    owner: string,
    repo: string,
    input: Pick<CommitFilesFileInput, "content" | "encoding">,
  ): Promise<{ sha: string }>;
  createTree(
    owner: string,
    repo: string,
    input: {
      baseTree: string;
      tree: Array<{ path: string; mode: "100644" | "100755"; type: "blob"; sha: string }>;
    },
  ): Promise<{ sha: string }>;
  createCommit(
    owner: string,
    repo: string,
    input: { message: string; treeSha: string; parentSha: string },
  ): Promise<{ sha: string }>;
  updateRef(owner: string, repo: string, branch: string, sha: string): Promise<void>;
  listTree(
    owner: string,
    repo: string,
    ref: string | undefined,
    recursive: boolean,
  ): Promise<{ paths: string[]; truncated: boolean }>;
}

export interface GitHubDeps {
  github: GitHubPort;
}

/** Parse "owner/name" into its parts. Throws on anything malformed. */
export function parseRepo(repo: string): { owner: string; repo: string } {
  const match = /^([^/\s]+)\/([^/\s]+)$/.exec(repo.trim());
  if (!match) {
    throw new Error(`Invalid repo "${repo}". Expected "owner/name".`);
  }
  return { owner: match[1]!, repo: match[2]! };
}

/** The GitHub issues endpoint also returns PRs; this filters them out. */
export function isPullRequest(raw: { pull_request?: unknown }): boolean {
  return raw.pull_request != null;
}

export interface RawIssue {
  number: number;
  title: string;
  body?: string | null;
  html_url: string;
  created_at: string;
  user?: { login: string } | null;
  labels: Array<string | { name?: string | null }>;
  pull_request?: unknown;
}

/** Flatten an Octokit issue into our JSON-serializable DTO. */
export function toIssueDTO(raw: RawIssue): IssueDTO {
  return {
    number: raw.number,
    title: raw.title,
    body: raw.body ?? "",
    url: raw.html_url,
    labels: raw.labels
      .map((l) => (typeof l === "string" ? l : (l.name ?? "")))
      .filter((name) => name.length > 0),
    createdAt: raw.created_at,
    author: raw.user?.login ?? null,
  };
}

export interface RawPullRequest {
  number: number;
  title?: string;
  html_url: string;
  state: string;
  merged?: boolean;
  merged_at?: string | null;
  merged_by?: { login: string } | null;
  mergeable?: boolean | null;
  draft?: boolean;
  additions?: number;
  deletions?: number;
  comments?: number;
  user?: { login: string } | null;
  head: { ref: string };
  base: { ref: string };
}

/** Flatten an Octokit pull request into our review- and analytics-relevant DTO. */
export function toPullRequestDetailDTO(
  raw: RawPullRequest,
): PullRequestDetailDTO {
  return {
    number: raw.number,
    title: raw.title ?? "",
    url: raw.html_url,
    state: raw.state,
    merged: raw.merged ?? false,
    mergeable: raw.mergeable ?? null,
    draft: raw.draft ?? false,
    head: raw.head.ref,
    base: raw.base.ref,
    author: raw.user?.login ?? null,
    mergedAt: raw.merged_at ?? null,
    mergedBy: raw.merged_by?.login ?? null,
    additions: raw.additions ?? 0,
    deletions: raw.deletions ?? 0,
    comments: raw.comments ?? 0,
  };
}

export interface RawFileContent {
  path: string;
  /** File contents, base64-encoded (GitHub's `encoding: "base64"`). */
  content: string;
  sha: string;
  encoding: string;
}

/**
 * Decode an Octokit file-content blob into our DTO. GitHub returns file bodies
 * base64-encoded; we decode to UTF-8 so callers get plain text, and report the
 * resulting encoding as "utf-8".
 */
export function toFileContentsDTO(raw: RawFileContent): FileContentsDTO {
  const content =
    raw.encoding === "base64"
      ? Buffer.from(raw.content, "base64").toString("utf-8")
      : raw.content;
  return { path: raw.path, content, sha: raw.sha, encoding: "utf-8" };
}

export interface RawRepository {
  id: number;
  node_id?: string;
  name: string;
  full_name: string;
  owner?: { login?: string } | null;
  html_url: string;
  clone_url?: string;
  ssh_url?: string;
  default_branch?: string;
  visibility?: string;
  private?: boolean;
  is_template?: boolean;
  archived?: boolean;
  disabled?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  pushed_at?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  fork?: boolean;
  language?: string | null;
  topics?: string[];
  open_issues_count?: number;
}

export function toRepositoryDTO(raw: RawRepository): RepositoryDTO {
  const visibility = (raw.visibility ??
    (raw.private ? "private" : "public")) as RepositoryVisibility;
  return {
    id: raw.id,
    nodeId: raw.node_id ?? "",
    owner: raw.owner?.login ?? raw.full_name.split("/")[0] ?? "",
    name: raw.name,
    fullName: raw.full_name,
    htmlUrl: raw.html_url,
    cloneUrl: raw.clone_url ?? "",
    sshUrl: raw.ssh_url ?? "",
    defaultBranch: raw.default_branch ?? "",
    visibility,
    isTemplate: raw.is_template ?? false,
    archived: raw.archived ?? false,
    disabled: raw.disabled ?? false,
    createdAt: raw.created_at ?? "",
    updatedAt: raw.updated_at ?? "",
    pushedAt: raw.pushed_at ?? null,
    stars: raw.stargazers_count ?? 0,
    forks: raw.forks_count ?? 0,
    isFork: raw.fork ?? false,
    language: raw.language ?? null,
    topics: raw.topics ?? [],
    openIssues: raw.open_issues_count ?? 0,
  };
}

export function toBranchDTO(raw: {
  name: string;
  commit: { sha: string };
  protected?: boolean;
}): BranchDTO {
  return {
    name: raw.name,
    commitSha: raw.commit.sha,
    protected: raw.protected ?? false,
  };
}

/**
 * Walk paginated issue responses and collect up to `limit` real issues.
 *
 * The GitHub issues endpoint returns issues AND pull requests interleaved, so we
 * must accumulate across pages — a single page of `limit` items can contain
 * fewer than `limit` actual issues (or none), which would otherwise silently
 * shrink or empty the result. Extracted as a pure function so the accumulation
 * logic is unit-testable without Octokit.
 */
export async function collectIssues(
  pages: AsyncIterable<{ data: RawIssue[] }>,
  limit: number,
): Promise<IssueDTO[]> {
  const out: IssueDTO[] = [];
  if (limit <= 0) return out;
  for await (const { data } of pages) {
    for (const raw of data) {
      if (isPullRequest(raw)) continue;
      out.push(toIssueDTO(raw));
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/**
 * Reduce a PR head's check runs + combined commit status into a single state.
 *
 * A run that hasn't completed → pending; any failing conclusion → failing; a
 * reported commit status of failure/error → failing, pending → pending.
 * Everything else → green. Extracted as a pure function so the merge-gate logic
 * is unit-testable without Octokit. `status.total` guards the common case where
 * the combined-status API reports "pending" simply because no legacy statuses
 * exist (a PR gated only by check runs), which would otherwise never go green.
 */
export function combineChecksState(
  checkRuns: Array<{ status: string; conclusion: string | null }>,
  status: { state: string; total: number },
): ChecksState {
  for (const run of checkRuns) {
    if (run.status !== "completed") return "pending";
  }
  for (const run of checkRuns) {
    const c = run.conclusion;
    if (
      c === "failure" ||
      c === "timed_out" ||
      c === "cancelled" ||
      c === "action_required"
    ) {
      return "failing";
    }
  }
  if (status.total > 0) {
    if (status.state === "failure" || status.state === "error") return "failing";
    if (status.state === "pending") return "pending";
  }
  return "green";
}

const SEARCH_AUTH_ERROR =
  "GitHub search requires GITHUB_TOKEN or GitHub App auth (code and repository search are authenticated endpoints)";

/** True when @octokit/auth-app could not mint an installation token. */
function isTokenExchangeError(err: unknown): boolean {
  const url = (err as { request?: { url?: string } })?.request?.url ?? "";
  return url.endsWith("/access_tokens");
}

/**
 * GitHub's search endpoints (code and repository search) always require
 * authentication, unlike most read endpoints. Recognize the resulting 401 so
 * callers get a clear, actionable error instead of Octokit's generic
 * "Requires authentication".
 */
function isUnauthenticatedSearchError(err: unknown): boolean {
  if (isTokenExchangeError(err)) return false;
  const e = err as { status?: number; message?: string };
  return e?.status === 401 || /requires authentication/i.test(e?.message ?? "");
}

export type OctokitOptions = NonNullable<ConstructorParameters<typeof Octokit>[0]>;

const APP_ENV_VARS = [
  "GITHUB_APP_ID",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_APP_INSTALLATION_ID",
] as const;

/** GitHub App config from the env, or undefined when no GITHUB_APP_* var is set. */
function appAuthFromEnv(
  env: NodeJS.ProcessEnv,
): { appId: string; privateKey: string; installationId: string } | undefined {
  const {
    GITHUB_APP_ID: appId,
    GITHUB_APP_PRIVATE_KEY: privateKey,
    GITHUB_APP_INSTALLATION_ID: installationId,
  } = env;
  if (!appId && !privateKey && !installationId) return undefined;
  if (!appId || !privateKey || !installationId) {
    const missing = APP_ENV_VARS.filter((name) => !env[name]);
    throw new Error(
      `GitHub App auth needs GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, and GITHUB_APP_INSTALLATION_ID. Missing: ${missing.join(", ")}.`,
    );
  }
  // Some platforms can't store a multi-line value, so accept `\n` escapes.
  return { appId, privateKey: privateKey.replace(/\\n/g, "\n"), installationId };
}

/**
 * Resolves Octokit auth from the env. GitHub App installation auth wins over
 * GITHUB_TOKEN; with neither set, requests go out unauthenticated. Throws on a
 * partial GitHub App config.
 */
export function octokitOptions(env: NodeJS.ProcessEnv = process.env): OctokitOptions {
  const app = appAuthFromEnv(env);
  if (app) return { authStrategy: createAppAuth, auth: app };
  return { auth: env.GITHUB_TOKEN };
}

/**
 * Default GitHub port backed by Octokit. The client is constructed lazily on
 * first use, so importing the package never requires credentials (reads on
 * public repos work unauthenticated, subject to rate limits). Search is the
 * exception: `search.code` and `search.repos` require auth even for public
 * repos, so those two methods rethrow a clearer error on 401.
 */
export function octokitPort(env: NodeJS.ProcessEnv = process.env): GitHubPort {
  let client: Octokit | undefined;
  const get = () => (client ??= new Octokit(octokitOptions(env)));

  return {
    async listIssues(owner, repo, sinceISO, limit) {
      // Paginate at 100/page and accumulate non-PR issues until we have `limit`
      // of them, so PRs in the window (and limits > 100) don't truncate results.
      const pages = get().paginate.iterator(get().issues.listForRepo, {
        owner,
        repo,
        state: "open",
        sort: "created",
        direction: "desc",
        per_page: 100,
        ...(sinceISO ? { since: sinceISO } : {}),
      });
      return collectIssues(pages, limit);
    },
    async addLabels(owner, repo, issueNumber, labels) {
      if (labels.length === 0) return;
      await get().issues.addLabels({
        owner,
        repo,
        issue_number: issueNumber,
        labels,
      });
    },
    async openPR(owner, repo, input) {
      const { data } = await get().pulls.create({
        owner,
        repo,
        title: input.title,
        head: input.head,
        base: input.base,
        ...(input.body != null ? { body: input.body } : {}),
        ...(input.draft != null ? { draft: input.draft } : {}),
      });
      return {
        number: data.number,
        title: data.title,
        url: data.html_url,
        state: data.state,
        merged: data.merged ?? false,
        mergedAt: data.merged_at ?? null,
        author: data.user?.login ?? null,
        head: data.head.ref,
        base: data.base.ref,
      };
    },
    async reviewPR(owner, repo, number, event, body, comments) {
      const { data } = await get().pulls.createReview({
        owner,
        repo,
        pull_number: number,
        event,
        ...(body != null ? { body } : {}),
        ...(comments != null && comments.length > 0 ? { comments } : {}),
      });
      return { number, reviewId: data.id, event };
    },
    async getPRChecksState(owner, repo, number) {
      const { data: pr } = await get().pulls.get({
        owner,
        repo,
        pull_number: number,
      });
      const ref = pr.head.sha;
      const [checks, combined] = await Promise.all([
        get().checks.listForRef({ owner, repo, ref, per_page: 100 }),
        get().repos.getCombinedStatusForRef({ owner, repo, ref }),
      ]);
      return combineChecksState(
        checks.data.check_runs.map((r) => ({
          status: r.status,
          conclusion: r.conclusion,
        })),
        {
          state: combined.data.state,
          total: combined.data.total_count,
        },
      );
    },
    async mergePR(owner, repo, number, method) {
      const { data } = await get().pulls.merge({
        owner,
        repo,
        pull_number: number,
        merge_method: method,
      });
      return {
        number,
        merged: data.merged,
        state: data.merged ? "closed" : "open",
        ...(data.sha ? { sha: data.sha } : {}),
      };
    },
    async dispatchWorkflow(owner, repo, workflowId, ref, inputs) {
      await get().actions.createWorkflowDispatch({
        owner,
        repo,
        workflow_id: workflowId,
        ref,
        ...(inputs ? { inputs } : {}),
      });
      return { workflowId, ref, dispatched: true };
    },
    async searchCode(query, limit) {
      try {
        const { data } = await get().search.code({ q: query, per_page: limit });
        return data.items.slice(0, limit).map((item) => ({
          repo: item.repository.full_name,
          path: item.path,
          url: item.html_url,
        }));
      } catch (err: unknown) {
        if (isUnauthenticatedSearchError(err)) {
          throw new Error(SEARCH_AUTH_ERROR);
        }
        throw err;
      }
    },
    async searchRepositories(query, limit) {
      try {
        const { data } = await get().search.repos({ q: query, per_page: limit, sort: "stars" });
        return data.items.slice(0, limit).map(toRepositoryDTO);
      } catch (err: unknown) {
        if (isUnauthenticatedSearchError(err)) {
          throw new Error(SEARCH_AUTH_ERROR);
        }
        throw err;
      }
    },
    async createIssue(owner, repo, input) {
      const { data } = await get().issues.create({
        owner,
        repo,
        title: input.title,
        ...(input.body != null ? { body: input.body } : {}),
        ...(input.labels ? { labels: input.labels } : {}),
        ...(input.assignees ? { assignees: input.assignees } : {}),
      });
      return toIssueDTO(data);
    },
    async getIssue(owner, repo, number) {
      const { data } = await get().issues.get({
        owner,
        repo,
        issue_number: number,
      });
      return toIssueDTO(data);
    },
    async commentOnIssue(owner, repo, number, body) {
      const { data } = await get().issues.createComment({
        owner,
        repo,
        issue_number: number,
        body,
      });
      return { id: data.id, url: data.html_url };
    },
    async updateIssue(owner, repo, number, patch) {
      const { data } = await get().issues.update({
        owner,
        repo,
        issue_number: number,
        ...(patch.state != null ? { state: patch.state } : {}),
        ...(patch.body != null ? { body: patch.body } : {}),
        ...(patch.assignees != null ? { assignees: patch.assignees } : {}),
        ...(patch.labels != null ? { labels: patch.labels } : {}),
      });
      return toIssueDTO(data);
    },
    async getPR(owner, repo, number) {
      const { data } = await get().pulls.get({
        owner,
        repo,
        pull_number: number,
      });
      return toPullRequestDetailDTO(data);
    },
    async getFileContents(owner, repo, path, ref) {
      const { data } = await get().repos.getContent({
        owner,
        repo,
        path,
        ...(ref ? { ref } : {}),
      });
      if (Array.isArray(data) || data.type !== "file") {
        throw new Error(`"${path}" is not a file (got "${
          Array.isArray(data) ? "directory" : data.type
        }").`);
      }
      return toFileContentsDTO({
        path: data.path,
        content: data.content,
        sha: data.sha,
        encoding: data.encoding,
      });
    },
    async commitFile(owner, repo, input) {
      // Read-modify-write: an update needs the current blob SHA, or GitHub 409s.
      // If the caller didn't supply one, look it up — treating a 404 as "the
      // file doesn't exist yet" so this doubles as a create.
      let sha = input.sha;
      if (sha == null) {
        try {
          const { data } = await get().repos.getContent({
            owner,
            repo,
            path: input.path,
            ...(input.branch ? { ref: input.branch } : {}),
          });
          if (!Array.isArray(data) && "sha" in data) sha = data.sha;
        } catch (err: unknown) {
          if ((err as { status?: number })?.status !== 404) throw err;
        }
      }
      const { data } = await get().repos.createOrUpdateFileContents({
        owner,
        repo,
        path: input.path,
        message: input.message,
        content: Buffer.from(input.content, "utf-8").toString("base64"),
        ...(input.branch ? { branch: input.branch } : {}),
        ...(sha ? { sha } : {}),
      });
      return {
        commitSha: data.commit.sha ?? "",
        contentSha: data.content?.sha ?? "",
        path: input.path,
      };
    },
    async getRepository(owner, repo) {
      const { data } = await get().repos.get({ owner, repo });
      return toRepositoryDTO(data);
    },
    async createOrganizationRepository(org, input) {
      const { data } = await get().repos.createInOrg({
        org,
        name: input.name,
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.homepage !== undefined ? { homepage: input.homepage } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.hasIssues !== undefined ? { has_issues: input.hasIssues } : {}),
        ...(input.hasProjects !== undefined ? { has_projects: input.hasProjects } : {}),
        ...(input.hasWiki !== undefined ? { has_wiki: input.hasWiki } : {}),
        ...(input.hasDiscussions !== undefined
          ? { has_discussions: input.hasDiscussions }
          : {}),
        ...(input.isTemplate !== undefined ? { is_template: input.isTemplate } : {}),
        ...(input.autoInit !== undefined ? { auto_init: input.autoInit } : {}),
        ...(input.gitignoreTemplate !== undefined
          ? { gitignore_template: input.gitignoreTemplate }
          : {}),
        ...(input.licenseTemplate !== undefined
          ? { license_template: input.licenseTemplate }
          : {}),
      } as never);
      return toRepositoryDTO(data);
    },
    async updateRepository(owner, repo, input) {
      const { data } = await get().repos.update({
        owner,
        repo,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.homepage !== undefined ? { homepage: input.homepage } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.defaultBranch !== undefined ? { default_branch: input.defaultBranch } : {}),
        ...(input.hasIssues !== undefined ? { has_issues: input.hasIssues } : {}),
        ...(input.hasProjects !== undefined ? { has_projects: input.hasProjects } : {}),
        ...(input.hasWiki !== undefined ? { has_wiki: input.hasWiki } : {}),
        ...(input.hasDiscussions !== undefined
          ? { has_discussions: input.hasDiscussions }
          : {}),
        ...(input.isTemplate !== undefined ? { is_template: input.isTemplate } : {}),
        ...(input.archived !== undefined ? { archived: input.archived } : {}),
      } as never);
      return toRepositoryDTO(data);
    },
    async deleteRepository(owner, repo) {
      try {
        await get().repos.delete({ owner, repo });
        return { alreadyMissing: false };
      } catch (err: unknown) {
        if ((err as { status?: number })?.status === 404) {
          return { alreadyMissing: true };
        }
        throw err;
      }
    },
    async listOrganizationRepositories(org, input) {
      const perPage = input.pageSize ?? 100;
      const limit = input.limit ?? 100;
      let page = input.startPage ?? 1;
      const repositories: RepositoryDTO[] = [];
      while (repositories.length < limit) {
        const { data } = await get().repos.listForOrg({
          org,
          type: input.type ?? "all",
          ...(input.sort !== undefined ? { sort: input.sort } : {}),
          ...(input.direction !== undefined ? { direction: input.direction } : {}),
          per_page: perPage,
          page,
        });
        for (const raw of data) {
          const dto = toRepositoryDTO(raw);
          if (input.namePrefix && !dto.name.startsWith(input.namePrefix)) continue;
          repositories.push(dto);
          if (repositories.length >= limit) break;
        }
        if (data.length < perPage) {
          return { repositories, nextPage: null };
        }
        page += 1;
      }
      return { repositories, nextPage: page };
    },
    async getBranch(owner, repo, branch) {
      const { data } = await get().repos.getBranch({ owner, repo, branch });
      return toBranchDTO(data);
    },
    async getRef(owner, repo, branch) {
      const { data } = await get().git.getRef({
        owner,
        repo,
        ref: `heads/${branch}`,
      });
      const object = data.object as { sha: string; type: string };
      const commit = await get().git.getCommit({ owner, repo, commit_sha: object.sha });
      return { sha: object.sha, treeSha: commit.data.tree.sha };
    },
    async createRef(owner, repo, branch, sha) {
      // Convergent: a 422 "Reference already exists" is success for a caller
      // that just needs the branch to exist (ADR-0018).
      try {
        await get().git.createRef({
          owner,
          repo,
          ref: `refs/heads/${branch}`,
          sha,
        });
        return { created: true };
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        if (e?.status === 422 && /already exists/i.test(e.message ?? "")) {
          return { created: false };
        }
        throw err;
      }
    },
    async deleteRef(owner, repo, branch) {
      // Convergent like deleteRepository: a ref that's already gone is success
      // for a caller that just needs the branch removed.
      try {
        await get().git.deleteRef({ owner, repo, ref: `heads/${branch}` });
        return { alreadyMissing: false };
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        if (e?.status === 404 || (e?.status === 422 && /does not exist/i.test(e.message ?? ""))) {
          return { alreadyMissing: true };
        }
        throw err;
      }
    },
    async listPRs(owner, repo, input) {
      const { data } = await get().pulls.list({
        owner,
        repo,
        state: input.state ?? "open",
        ...(input.head ? { head: `${owner}:${input.head}` } : {}),
        ...(input.base ? { base: input.base } : {}),
        per_page: input.limit ?? 30,
      });
      return data.map((raw) => ({
        number: raw.number,
        title: raw.title,
        url: raw.html_url,
        state: raw.state,
        merged: raw.merged_at != null,
        mergedAt: raw.merged_at ?? null,
        author: raw.user?.login ?? null,
        head: raw.head.ref,
        base: raw.base.ref,
      }));
    },
    async createBlob(owner, repo, input) {
      const { data } = await get().git.createBlob({
        owner,
        repo,
        content: input.content,
        encoding: input.encoding === "base64" ? "base64" : "utf-8",
      });
      return { sha: data.sha };
    },
    async createTree(owner, repo, input) {
      const { data } = await get().git.createTree({
        owner,
        repo,
        base_tree: input.baseTree,
        tree: input.tree,
      });
      return { sha: data.sha };
    },
    async createCommit(owner, repo, input) {
      const { data } = await get().git.createCommit({
        owner,
        repo,
        message: input.message,
        tree: input.treeSha,
        parents: [input.parentSha],
      });
      return { sha: data.sha };
    },
    async updateRef(owner, repo, branch, sha) {
      await get().git.updateRef({
        owner,
        repo,
        ref: `heads/${branch}`,
        sha,
      });
    },
    async listTree(owner, repo, ref, recursive) {
      const treeRef = ref ?? (await get().repos.get({ owner, repo })).data.default_branch;
      const { data } = await get().git.getTree({
        owner,
        repo,
        tree_sha: treeRef,
        ...(recursive ? { recursive: "1" } : {}),
      });
      return {
        paths: data.tree
          .filter((e) => e.type === "blob" && e.path)
          .map((e) => e.path as string),
        truncated: data.truncated ?? false,
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: GitHubDeps = { github: octokitPort() };
