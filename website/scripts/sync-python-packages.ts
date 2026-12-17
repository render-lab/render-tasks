import { validateVerification } from "../src/lib/verification.js";
import { parse as parseToml } from "smol-toml";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import type { PythonSnapshot } from "../src/lib/python-packages.js";

const { values } = parseArgs({ options: { ref: { type: "string" }, repo: { type: "string" } } });
const ref = values.ref;
const checkedAt = new Date();
if (!ref || !/^[a-f0-9]{40}$/.test(ref)) {
  throw new Error("Pass --ref with the full Python repository commit SHA to verify.");
}

async function get(url: string, allowMissing = false): Promise<any> {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) throw new Error(`${response.status} fetching ${url}`);
  return response.json();
}

const parity = values.repo
  ? JSON.parse(execFileSync("git", ["-C", values.repo, "show", `${ref}:parity.json`], { encoding: "utf8" }))
  : await get(`https://raw.githubusercontent.com/render-lab/render-tasks-python/${ref}/parity.json`);
const names = new Set<string>();
for (const pack of parity.packages) {
  for (const name of Object.keys(pack.tasks)) names.add(name);
}
validateVerification(parity.verification, names);
const signatures = JSON.parse(execFileSync("python3", [
  fileURLToPath(new URL("./python-signatures.py", import.meta.url)),
  ref,
  ...(values.repo ? [values.repo] : []),
], { encoding: "utf8" }));
const snapshot: PythonSnapshot = {
  verification: parity.verification,
  sourceCommit: ref,
  typescriptSourceCommit: parity.sourceCommit,
  checkedAt: checkedAt.toISOString().slice(0, 10),
  packages: {},
};
for (const entry of parity.packages) {
  if (!/^@render-lab\/[a-z0-9-]+$/.test(entry.sourceDistribution) ||
      !/^render-lab-[a-z0-9-]+$/.test(entry.pythonDistribution)) {
    throw new Error("Invalid package identity in Python parity manifest");
  }
  const path = `packages/${entry.sourceDistribution.slice("@render-lab/".length)}/pyproject.toml`;
  const manifest = values.repo
    ? execFileSync("git", ["-C", values.repo, "show", `${ref}:${path}`], { encoding: "utf8" })
    : await fetch(`https://raw.githubusercontent.com/render-lab/render-tasks-python/${ref}/${path}`, { signal: AbortSignal.timeout(30_000) }).then(response => {
        if (!response.ok) throw new Error(`Cannot read ${path} at ${ref}: ${response.status}`);
        return response.text();
      });
  const project = parseToml(manifest).project as { name?: string; version?: string };
  if (project?.name !== entry.pythonDistribution || typeof project.version !== "string") {
    throw new Error(`Invalid Python project identity or version in ${path}`);
  }
  const published = await get(
    `https://pypi.org/pypi/${entry.pythonDistribution}/json?checked=${encodeURIComponent(checkedAt.toISOString())}`,
    true,
  );
  if (published && !published.urls.some((file: { yanked: boolean; packagetype: string }) =>
    !file.yanked && file.packagetype === "bdist_wheel")) {
    throw new Error(`${entry.pythonDistribution} has no usable wheel in its latest release`);
  }
  snapshot.packages[entry.sourceDistribution] = {
    distribution: entry.pythonDistribution,
    sourceVersion: project.version,
    publishedVersion: published?.info.version ?? null,
    taskCount: Object.keys(entry.tasks).length,
    module: entry.pythonImport,
    exports: Object.fromEntries(Object.entries(entry.tasks).map(([name, task]) => {
      const symbol = (task as { pythonExport?: string }).pythonExport;
      if (!symbol || !/^[a-zA-Z_]\w*$/.test(symbol)) throw new Error(`Invalid Python export for ${name}`);
      const signature = signatures[name];
      if (signature?.symbol !== symbol) throw new Error(`Python signature mismatch for ${name}`);
      return [name, signature];
    })),
  };
}
// Write only after every lookup succeeds. Network failures must not mark packs unpublished.
await writeFile(
  fileURLToPath(new URL("../src/data/python-packages.json", import.meta.url)),
  `${JSON.stringify(snapshot, null, 2)}\n`,
);
console.log(`Checked ${Object.keys(snapshot.packages).length} Python packages against PyPI.`);
