import { afterEach, expect, it, vi } from "vitest";
import { fakeCtx } from "@render-lab/test-utils";
import { octokitPort } from "../src/client.js";
import { mergeWhenGreenImpl } from "../src/mergeWhenGreen.js";

afterEach(() => vi.unstubAllGlobals());

it.each(["empty", "truncated", "late failure", "green", "status only", "head moved"])(
  "merges only the checked head with complete results (%s)",
  async (scenario) => {
    const merges: unknown[] = [];
    const pages: string[] = [];
    const sha = "a".repeat(40);
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith("/pulls/7")) return Response.json({ head: { sha } });
      if (pathname.endsWith("/merge")) {
        merges.push(JSON.parse(String(init.body)));
        if (scenario === "head moved") {
          return Response.json({ message: "Head changed" }, { status: 409 });
        }
        return Response.json({ merged: true });
      }
      expect(pathname).toContain(`/commits/${sha}/`);
      if (pathname.endsWith("/status")) {
        return Response.json(scenario === "status only"
          ? { total_count: 1, state: "success" }
          : { total_count: 0, state: "pending" });
      }
      expect(pathname).toMatch(/check-runs$/);
      const page = searchParams.get("page")!;
      pages.push(page);
      if (scenario === "empty" || scenario === "status only") {
        return Response.json({ total_count: 0, check_runs: [] });
      }
      const pass = { status: "completed", conclusion: "success" };
      const last = { ...pass, conclusion: scenario === "late failure" ? "failure" : "success" };
      return Response.json({
        total_count: 101,
        check_runs: page === "1" ? Array(100).fill(pass) : scenario === "truncated" ? [] : [last],
      });
    });
    const result = mergeWhenGreenImpl(fakeCtx(), { repo: "o/r", number: 7 }, { github: octokitPort() });
    if (scenario === "head moved") {
      await expect(result).rejects.toMatchObject({ status: 409 });
      expect(merges).toEqual([{ merge_method: "merge", sha }]);
    } else if (scenario === "green" || scenario === "status only") {
      await expect(result).resolves.toMatchObject({ merged: true });
      expect(merges).toEqual([{ merge_method: "merge", sha }]);
    } else {
      await expect(result).rejects.toThrow(scenario === "late failure" ? /failing/ : /pending/);
      expect(merges).toEqual([]);
    }
    expect(pages).toEqual(["empty", "status only"].includes(scenario) ? ["1"] : ["1", "2"]);
  },
);
