import { readFile } from "node:fs/promises";
import { basename, dirname, relative, resolve, sep } from "node:path";
import fg from "fast-glob";

interface ExamplePackageJson {
  name?: string;
  description?: string;
  dependencies?: Record<string, string>;
}

export interface ExampleEntry {
  slug: string;
  name: string;
  description: string;
  packages: string[];
  readmePath: string;
}

function repositoryPath(repoRoot: string, path: string): string {
  return relative(repoRoot, path).split(sep).join("/");
}

export async function loadExamples(repoRoot: string): Promise<ExampleEntry[]> {
  const packagePaths = await fg("examples/*/package.json", {
    absolute: true,
    cwd: repoRoot,
  });

  return Promise.all(
    packagePaths.sort().map(async (packagePath) => {
      const packageRoot = dirname(packagePath);
      const parsed = JSON.parse(
        await readFile(packagePath, "utf8"),
      ) as ExamplePackageJson;
      const slug = basename(packageRoot);

      return {
        slug,
        name: parsed.name?.replace("@render-lab/", "") ?? slug,
        description: parsed.description ?? "Render Workflow example.",
        packages: Object.keys(parsed.dependencies ?? {})
          .filter((name) => name.startsWith("@render-lab/tasks-"))
          .sort(),
        readmePath: repositoryPath(repoRoot, resolve(packageRoot, "README.md")),
      };
    }),
  );
}
