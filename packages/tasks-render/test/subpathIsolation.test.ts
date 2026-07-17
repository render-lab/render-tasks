import { describe, expect, it } from "vitest";
import { TaskRegistry } from "@renderinc/sdk/workflows";

/**
 * createProject and deleteProject live in their own task-free-dependency modules
 * (they import only client/types/retry, never the barrel or a sibling task
 * module) so the wildcard subpath export exposes
 * `@render-lab/tasks-render/createProject` and `/deleteProject`, and importing
 * one registers ONLY that task. Regression guard for that isolation.
 */
describe("render subpath registration isolation", () => {
  it("importing createProject registers only render.createProject", async () => {
    TaskRegistry.getInstance().clear();
    await import("../src/createProject.js");
    expect(TaskRegistry.getInstance().getAllTaskNames()).toEqual(["render.createProject"]);
  });

  it("importing deleteProject registers only render.deleteProject", async () => {
    TaskRegistry.getInstance().clear();
    await import("../src/deleteProject.js");
    expect(TaskRegistry.getInstance().getAllTaskNames()).toEqual(["render.deleteProject"]);
  });
});
