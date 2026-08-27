import { fakeCtx } from "@render-lab/test-utils";
import { describe, it, expect, vi } from "vitest";
import { searchRepositoriesImpl } from "../src/searchRepositories.js";

describe("searchRepositories", () => {
  it("maps repo-search items through RepositoryDTO", async () => {
    const github = {
      searchRepositories: vi.fn().mockResolvedValue([
        { fullName: "bob/site", stars: 100 } as never,
      ]),
    };
    const out = await searchRepositoriesImpl(fakeCtx(), { query: "topic:render", limit: 10 }, { github } as never);
    expect(github.searchRepositories).toHaveBeenCalledWith("topic:render", 10);
    expect(out[0]?.stars).toBe(100);
  });
});
