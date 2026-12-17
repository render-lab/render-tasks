import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { packageSourceUrl } from "./repositories.js";
import { loadCatalog } from "./catalog.js";
import { pythonPackage, pythonSnapshot } from "./python-packages.js";

describe("Python package links", () => {
  it("covers every current task pack with an independently recorded Python task count", async () => {
    const catalog = await loadCatalog(resolve(process.cwd(), ".."));
    for (const entry of catalog.packages) {
      const python = pythonPackage(entry.name);
      expect(Object.keys(python.exports).sort()).toEqual(entry.tasks.map((t) => t.registeredName).sort());
      for (const signature of Object.values(python.exports)) {
        expect(signature.symbol).toMatch(/^[a-zA-Z_]\w*$/);
        expect(signature.input).not.toBe("TaskContext");
        expect(signature.output).toBeTruthy();
        expect(signature.input).not.toMatch(/^t\./);
        expect(signature.output).not.toMatch(/^t\./);
      }
      expect(python.module).toMatch(/^render_lab_tasks_\w+$/);
      expect(Number.isInteger(python.taskCount), entry.name).toBe(true);
      expect(python.taskCount, entry.name).toBeGreaterThan(0);
      expect(python.distribution).toBe(entry.name.replace("@render-lab/", "render-lab-"));
      expect(packageSourceUrl("TypeScript", entry.name)).toBe(
        `https://github.com/render-lab/render-tasks/tree/main/packages/tasks-${entry.slug}`,
      );
      expect(packageSourceUrl("Python", entry.name)).toBe(
        `https://github.com/render-lab/render-tasks-python/tree/main/packages/tasks-${entry.slug}`,
      );
      expect(python.pypiUrl).toBe(python.publishedVersion
        ? `https://pypi.org/project/${python.distribution}/${python.publishedVersion}/`
        : null);
      expect(entry.tasks.every((task) => task.inputType !== "TaskContext")).toBe(true);
    }
  });

  it("records a source revision and verification date", () => {
    expect(pythonSnapshot.sourceCommit).toMatch(/^[a-f0-9]{40}$/);
    expect(pythonSnapshot.typescriptSourceCommit).toMatch(/^[a-f0-9]{40}$/);
    expect(pythonSnapshot.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("rejects unmapped packs instead of inventing a PyPI link", () => {
    expect(() => pythonPackage("@render-lab/tasks-unknown")).toThrow("Missing Python package mapping");
  });
});
