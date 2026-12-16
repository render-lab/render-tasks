import { afterEach, expect, it, vi } from "vitest";
import { fakeCtx } from "@render-lab/test-utils";
import { octokitPort } from "../src/client.js";
import { mergeWhenGreenImpl } from "../src/mergeWhenGreen.js";

afterEach(() => vi.unstubAllGlobals());

const pass = { status: "completed", conclusion: "success" };
const first = Array.from({ length: 100 }, (_, i) => ({ ...pass, id: i + 1 }));
const last = { ...pass, id: 101 };

it.each([
  { name: "empty", total: 0, tail: [], status: false, outcome: "pending" },
  { name: "truncated", total: 101, tail: [], status: false, outcome: "pending" },
  { name: "overlap", total: 101, tail: [first[99]], status: false, outcome: "pending" },
  { name: "late failure", total: 101, tail: [{ ...last, conclusion: "failure" }], status: false, outcome: "failing" },
  { name: "green", total: 101, tail: [last], status: false, outcome: "merged" },
  { name: "status only", total: 0, tail: [], status: true, outcome: "merged" },
  { name: "head moved", total: 101, tail: [last], status: false, outcome: "conflict" },
])(
  "merges only the checked head with complete results ($name)",
  async ({ total, tail, status, outcome }) => {
    const merges: unknown[] = [];
    const pages: string[] = [];
    const sha = "a".repeat(40);
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith("/pulls/7")) return Response.json({ head: { sha } });
      if (pathname.endsWith("/merge")) {
        merges.push(JSON.parse(String(init.body)));
        if (outcome === "conflict") {
          return Response.json({ message: "Head changed" }, { status: 409 });
        }
        return Response.json({ merged: true });
      }
      expect(pathname).toContain(`/commits/${sha}/`);
      if (pathname.endsWith("/status")) {
        return Response.json(status
          ? { total_count: 1, state: "success" }
          : { total_count: 0, state: "pending" });
      }
      expect(pathname).toMatch(/check-runs$/);
      const page = searchParams.get("page")!;
      pages.push(page);
      return Response.json({
        total_count: total,
        check_runs: total === 0 ? [] : page === "1" ? first : tail,
      });
    });
    const result = mergeWhenGreenImpl(fakeCtx(), { repo: "o/r", number: 7 }, { github: octokitPort() });
    if (outcome === "conflict") {
      await expect(result).rejects.toMatchObject({ status: 409 });
      expect(merges).toEqual([{ merge_method: "merge", sha }]);
    } else if (outcome === "merged") {
      await expect(result).resolves.toMatchObject({ merged: true });
      expect(merges).toEqual([{ merge_method: "merge", sha }]);
    } else {
      await expect(result).rejects.toThrow(outcome);
      expect(merges).toEqual([]);
    }
    expect(pages).toEqual(total === 0 ? ["1"] : ["1", "2"]);
  },
);
