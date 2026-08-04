import { describe, it, expect } from "vitest";
import { toRepositoryDTO } from "../src/client.js";

describe("toRepositoryDTO", () => {
  it("surfaces stars, forks, fork flag, language, topics, open issues", () => {
    const dto = toRepositoryDTO({
      id: 1, node_id: "n", name: "app", full_name: "alice/app",
      html_url: "https://github.com/alice/app", owner: { login: "alice" },
      stargazers_count: 42, forks_count: 7, fork: false,
      language: "TypeScript", topics: ["render", "postgres"],
      open_issues_count: 3, default_branch: "main", pushed_at: "2026-07-01T00:00:00Z",
    } as never);
    expect(dto.stars).toBe(42);
    expect(dto.forks).toBe(7);
    expect(dto.isFork).toBe(false);
    expect(dto.language).toBe("TypeScript");
    expect(dto.topics).toEqual(["render", "postgres"]);
    expect(dto.openIssues).toBe(3);
  });
});
