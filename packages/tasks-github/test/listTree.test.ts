import { fakeCtx } from "@render-lab/test-utils";
import { describe, it, expect, vi } from "vitest";
import { listTreeImpl } from "../src/listTree.js";

describe("listTree", () => {
  it("returns blob paths and the truncation flag", async () => {
    const github = { listTree: vi.fn().mockResolvedValue({ paths: ["Dockerfile", "apps/web/Dockerfile"], truncated: false }) };
    const out = await listTreeImpl(fakeCtx(), { repo: "a/b" }, { github } as never);
    expect(github.listTree).toHaveBeenCalledWith("a", "b", undefined, true);
    expect(out.paths).toContain("apps/web/Dockerfile");
    expect(out.truncated).toBe(false);
  });

  it("surfaces truncation rather than silently returning a partial tree", async () => {
    const github = { listTree: vi.fn().mockResolvedValue({ paths: ["a"], truncated: true }) };
    const out = await listTreeImpl(fakeCtx(), { repo: "a/b" }, { github } as never);
    expect(out.truncated).toBe(true);
  });
});
