import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadExamples } from "./examples.js";

const roots: string[] = [];

async function fixture(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "render-tasks-examples-"));
  roots.push(root);
  const exampleRoot = join(root, "examples", "issue-triage");
  await mkdir(exampleRoot, { recursive: true });
  await writeFile(
    join(exampleRoot, "package.json"),
    JSON.stringify({
      name: "@render-lab/issue-triage",
      description: "Triage GitHub issues with durable tasks.",
      dependencies: {
        "@render-lab/tasks-github": "workspace:*",
        "@render-lab/tasks-llm": "workspace:*",
        "@render-lab/triggers": "workspace:*",
        "@renderinc/sdk": "1.2.3",
      },
    }),
  );
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

describe("loadExamples", () => {
  it("loads an example's public metadata and task-pack dependencies", async () => {
    await expect(loadExamples(await fixture())).resolves.toEqual([
      {
        slug: "issue-triage",
        name: "issue-triage",
        description: "Triage GitHub issues with durable tasks.",
        packages: ["@render-lab/tasks-github", "@render-lab/tasks-llm"],
        sdkVersion: "1.2.3",
      },
    ]);
  });

  it("loads repository examples from their package metadata", async () => {
    const examples = await loadExamples(resolve(process.cwd(), ".."));

    expect(examples).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          slug: "issue-triage",
          packages: expect.arrayContaining(["@render-lab/tasks-github"]),
        }),
      ]),
    );
  });
});
