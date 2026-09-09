import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadCatalog } from "./catalog.js";

const roots: string[] = [];

async function fixture(
  options: {
    index?: string;
    taskName?: string;
    exportName?: string;
  } = {},
): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "render-tasks-catalog-"));
  roots.push(root);
  const packageRoot = join(root, "packages", "tasks-demo");
  await mkdir(join(packageRoot, "src"), { recursive: true });
  await writeFile(
    join(packageRoot, "package.json"),
    JSON.stringify({
      name: "@render-lab/tasks-demo",
      version: "0.1.0",
      description: "Durable demo tasks.",
    }),
  );
  await writeFile(join(packageRoot, "README.md"), "# Demo\n");
  await writeFile(
    join(packageRoot, "src", "index.ts"),
    options.index ?? `export { runDemo, runDemoImpl } from "./runDemo.js";\n`,
  );
  await writeFile(
    join(packageRoot, "src", "runDemo.ts"),
    `import { task } from "@renderinc/sdk/workflows";
export interface DemoInput { value: string }
export interface DemoResult { accepted: boolean }
export async function runDemoImpl(ctx: TaskContext, input: DemoInput): Promise<DemoResult> {
  return { accepted: input.value.length > 0 };
}
/** Run the demo operation. */
export const ${options.exportName ?? "runDemo"} = task(
  { name: "${options.taskName ?? "demo.runDemo"}", retry: { maxRetries: 1 } },
  runDemoImpl,
);
`,
  );
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

describe("loadCatalog", () => {
  it("extracts registered tasks and implementation types", async () => {
    const catalog = await loadCatalog(await fixture());
    expect(catalog.packages[0]).toMatchObject({
      slug: "demo",
      name: "@render-lab/tasks-demo",
      tasks: [
        {
          exportName: "runDemo",
          registeredName: "demo.runDemo",
          summary: "Run the demo operation.",
          inputType: "DemoInput",
          outputType: "DemoResult",
          sourcePath: "packages/tasks-demo/src/runDemo.ts",
        },
      ],
    });
  });

  it("rejects a task missing from the package index", async () => {
    const root = await fixture({ index: "export {};\n" });
    await expect(loadCatalog(root)).rejects.toThrow(
      "demo.runDemo is not exported from packages/tasks-demo/src/index.ts",
    );
  });

  it("reads the input after context when the implementation lives in a helper", async () => {
    const root = await fixture();
    const src = join(root, "packages", "tasks-demo", "src");
    await writeFile(join(src, "runDemo.ts"), `
import { task } from "@renderinc/sdk/workflows";
import { runDemoImpl } from "./helper.js";
export const runDemo = task({ name: "demo.runDemo" }, runDemoImpl);
`);
    await writeFile(join(src, "helper.ts"), `
export async function runDemoImpl(ctx: TaskContext, input: HelperInput, deps = {}): Promise<HelperResult> {}
`);
    const catalog = await loadCatalog(root);
    expect(catalog.packages[0].tasks[0]).toMatchObject({
      inputType: "HelperInput",
      outputType: "HelperResult",
    });
  });

  it("shows void for a task that takes only context", async () => {
    const root = await fixture();
    await writeFile(join(root, "packages", "tasks-demo", "src", "runDemo.ts"), `
export async function runDemoImpl(ctx: TaskContext): Promise<string> { return "ok"; }
export const runDemo = task({ name: "demo.runDemo" }, runDemoImpl);
`);
    expect((await loadCatalog(root)).packages[0].tasks[0].inputType).toBe("void");
  });

  it("rejects a same-named export from the wrong source module", async () => {
    const root = await fixture({
      index: `export { runDemo } from "./other.js";\n`,
    });
    await writeFile(
      join(root, "packages", "tasks-demo", "src", "other.ts"),
      `export const runDemo = "not the task";\n`,
    );

    await expect(loadCatalog(root)).rejects.toThrow(
      "demo.runDemo is not exported from packages/tasks-demo/src/index.ts",
    );
  });

  it("uses an aliased package export as the public task name", async () => {
    const catalog = await loadCatalog(
      await fixture({
        index: `export { runDemo as demo, runDemoImpl } from "./runDemo.js";\n`,
      }),
    );

    expect(catalog.packages[0]?.tasks[0]?.exportName).toBe("demo");
  });

  it("excludes scaffolds until they expose a package index", async () => {
    const root = await fixture();
    const scaffoldRoot = join(root, "packages", "tasks-scaffold");
    await mkdir(join(scaffoldRoot, "src"), { recursive: true });
    await writeFile(join(scaffoldRoot, "package.json"), "not json");

    await expect(loadCatalog(root)).resolves.toMatchObject({
      packages: [{ name: "@render-lab/tasks-demo" }],
    });

    await writeFile(join(scaffoldRoot, "src", "index.ts"), "export {};\n");
    await expect(loadCatalog(root)).rejects.toThrow(
      "Unable to parse package packages/tasks-scaffold/package.json",
    );
  });

  it("rejects duplicate registered names", async () => {
    const root = await fixture();
    const secondRoot = join(root, "packages", "tasks-other");
    await mkdir(join(secondRoot, "src"), { recursive: true });
    await writeFile(
      join(secondRoot, "package.json"),
      JSON.stringify({
        name: "@render-lab/tasks-other",
        version: "0.1.0",
        description: "Other tasks.",
      }),
    );
    await writeFile(join(secondRoot, "README.md"), "# Other\n");
    await writeFile(
      join(secondRoot, "src", "index.ts"),
      `export { other, otherImpl } from "./other.js";\n`,
    );
    await writeFile(
      join(secondRoot, "src", "other.ts"),
      `import { task } from "@renderinc/sdk/workflows";
export async function otherImpl(ctx: TaskContext, input: string): Promise<string> { return input; }
export const other = task({ name: "demo.runDemo" }, otherImpl);
`,
    );
    await expect(loadCatalog(root)).rejects.toThrow(
      'Duplicate registered task name "demo.runDemo"',
    );
  });
});
