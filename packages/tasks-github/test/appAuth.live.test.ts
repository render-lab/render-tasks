import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { getRepositoryImpl } from "../src/getRepository.js";

// Tier 2: opt-in live integration (ADR-0010). Skipped unless RUN_LIVE=1. Needs
// GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, and GITHUB_APP_INSTALLATION_ID for an
// app installed on GITHUB_APP_TEST_REPO (owner/name). It never gates `pnpm -r test`.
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
    const [owner, repo] = process.env.GITHUB_APP_TEST_REPO!.split("/");
    const { repository } = await getRepositoryImpl(fakeCtx(), { owner, repo });
    expect(repository.fullName.toLowerCase()).toBe(`${owner}/${repo}`.toLowerCase());
  });
});
