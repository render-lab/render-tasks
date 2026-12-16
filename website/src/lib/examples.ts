import { readFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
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
  sdkVersion: string;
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
      const sdkVersion = parsed.dependencies?.["@renderinc/sdk"];
      if (!sdkVersion) throw new Error(`Missing @renderinc/sdk in ${slug}`);

      return {
        slug,
        name: parsed.name?.replace("@render-lab/", "") ?? slug,
        description: parsed.description ?? "Render Workflow example.",
        packages: Object.keys(parsed.dependencies ?? {})
          .filter((name) => name.startsWith("@render-lab/tasks-"))
          .sort(),
        sdkVersion,
      };
    }),
  );
}
