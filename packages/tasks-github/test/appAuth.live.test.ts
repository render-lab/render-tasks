import { Octokit } from "@octokit/rest";
import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { octokitOptions, octokitPort } from "../src/client.js";
import { getRepositoryImpl } from "../src/getRepository.js";

// Tier 2: opt-in live integration (ADR-0010). Skipped unless RUN_LIVE=1. Needs
// GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, and GITHUB_APP_INSTALLATION_ID for an
// app installed on the private repo GITHUB_APP_TEST_REPO (owner/name). Set
// GITHUB_APP_TEST_ISSUE to also add a label to that issue. It never gates `pnpm -r test`.
const TEST_LABEL = "taskpack-test";

// Leave out GITHUB_TOKEN, so that a pass proves app auth.
function appEnv(): NodeJS.ProcessEnv {
  return {
    GITHUB_APP_ID: process.env.GITHUB_APP_ID,
    GITHUB_APP_PRIVATE_KEY: process.env.GITHUB_APP_PRIVATE_KEY,
    GITHUB_APP_INSTALLATION_ID: process.env.GITHUB_APP_INSTALLATION_ID,
  };
}

function testRepo(): { owner: string; repo: string } {
  const [owner = "", repo = ""] = (process.env.GITHUB_APP_TEST_REPO ?? "").split("/");
  return { owner, repo };
}

describe.skipIf(!process.env.RUN_LIVE)("github app auth live", () => {
  it("reads a repository as the app installation", async () => {
    // Without these, the read could pass on GITHUB_TOKEN or unauthenticated.
    const required = [
      "GITHUB_APP_ID",
      "GITHUB_APP_PRIVATE_KEY",
      "GITHUB_APP_INSTALLATION_ID",
      "GITHUB_APP_TEST_REPO",
    ];
    for (const name of required) {
      expect(process.env[name], name).toBeTruthy();
    }
    const { owner, repo } = testRepo();
    const { repository } = await getRepositoryImpl(fakeCtx(), { owner, repo });
    expect(repository.fullName.toLowerCase()).toBe(`${owner}/${repo}`.toLowerCase());
  });

  it("reads a private repository, its issues, and code search with app auth only", async () => {
    const { owner, repo } = testRepo();
    const github = octokitPort(appEnv());
    // A public repository returns data without auth, so it proves nothing.
    expect((await github.getRepository(owner, repo)).visibility).not.toBe("public");
    expect(await github.listIssues(owner, repo, undefined, 1)).toBeInstanceOf(Array);
    // A new repository can take minutes to index, so an empty result also passes.
    expect(await github.searchCode(`repo:${owner}/${repo} README`, 1)).toBeInstanceOf(Array);
  });

  it("rejects a wrong installation ID with a 404", async () => {
    const { owner, repo } = testRepo();
    const github = octokitPort({ ...appEnv(), GITHUB_APP_INSTALLATION_ID: "1" });
    await expect(github.getRepository(owner, repo)).rejects.toMatchObject({ status: 404 });
  });

  it("names the missing variables when the app config is partial", async () => {
    const { owner, repo } = testRepo();
    const github = octokitPort({ GITHUB_APP_ID: process.env.GITHUB_APP_ID });
    await expect(github.getRepository(owner, repo)).rejects.toThrow(
      "Missing: GITHUB_APP_PRIVATE_KEY, GITHUB_APP_INSTALLATION_ID.",
    );
  });

  it.skipIf(!process.env.GITHUB_APP_TEST_ISSUE)(
    "adds a label as the app's bot account",
    async () => {
      const { owner, repo } = testRepo();
      const issue_number = Number(process.env.GITHUB_APP_TEST_ISSUE);
      const octokit = new Octokit(octokitOptions(appEnv()));
      // GitHub records no event when the label is already on the issue.
      await octokit.issues
        .removeLabel({ owner, repo, issue_number, name: TEST_LABEL })
        .catch((err: { status?: number }) => {
          if (err.status !== 404) throw err;
        });
      await octokitPort(appEnv()).addLabels(owner, repo, issue_number, [TEST_LABEL]);
      const events = await octokit.paginate(octokit.issues.listEvents, {
        owner,
        repo,
        issue_number,
        per_page: 100,
      });
      const labeled = events
        .filter(
          (event) =>
            event.event === "labeled" && "label" in event && event.label?.name === TEST_LABEL,
        )
        .at(-1);
      expect(labeled?.actor?.type).toBe("Bot");
      expect(labeled?.actor?.login).toMatch(/\[bot\]$/);
    },
  );
});
