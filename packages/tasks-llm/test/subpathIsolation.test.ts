import { describe, expect, it } from "vitest";
import { TaskRegistry } from "@renderinc/sdk/workflows";

/**
 * Per-task subpath exports (package.json `"./*"`) only pay off if importing a
 * single task module does NOT transitively evaluate — and therefore register —
 * its siblings. ESM evaluates the whole barrel when you touch any of its named
 * exports, so a consumer that imports one task via the barrel registers every
 * task in the package. Importing the task's own module must register just that
 * one. This test locks that invariant in at the source-module level; the
 * package.json `"./*"` entry is what exposes these modules as public subpaths.
 *
 * Vitest isolates each test file in a fresh module graph, so the SDK's
 * TaskRegistry singleton starts empty here; we clear() defensively regardless.
 */
describe("subpath registration isolation", () => {
  it("importing the complete module registers only llm.complete", async () => {
    TaskRegistry.getInstance().clear();
    await import("../src/complete.js");
    expect(TaskRegistry.getInstance().getAllTaskNames()).toEqual(["llm.complete"]);
  });

  it("importing the skill module registers only llm.loadSkill", async () => {
    // complete.js (above) imports skillCore.js, which must register nothing —
    // llm.loadSkill only appears when skill.js itself is imported.
    TaskRegistry.getInstance().clear();
    await import("../src/skill.js");
    expect(TaskRegistry.getInstance().getAllTaskNames()).toEqual(["llm.loadSkill"]);
  });
});
