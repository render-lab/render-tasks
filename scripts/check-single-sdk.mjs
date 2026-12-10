import { readdirSync, readFileSync, realpathSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { relative, join, resolve } from "node:path";

/**
 * Assert every workspace package resolves @renderinc/sdk to the same copy.
 *
 * The Workflows TaskRegistry is a module-level singleton. Two copies on disk
 * means task packs register into a different registry than the app that imports
 * them, and subtask dispatch then fails silently: no error, the tasks simply
 * never run. Every package declares the SDK as a ^1.0.0 peer and builds against
 * the same exact devDependency, so pnpm can dedupe to a single copy; this check
 * is what proves it actually happened.
 *
 * ADR-0001 and .npmrc both describe this invariant. Nothing enforced it until
 * now, which is precisely how a silent break would have shipped.
 *
 * This resolves each package's real import target rather than listing the pnpm
 * store, because the store retains orphaned directories after a version bump
 * and those would otherwise read as a second live copy.
 */

const repoRoot = resolve(process.argv[2] ?? ".");

/** Workspace package directories: any dir holding a package.json, one level under packages/ and examples/. */
function workspaceDirs() {
  const out = [repoRoot];
  for (const group of ["packages", "examples", "website"]) {
    const base = join(repoRoot, group);
    if (!existsSync(base)) continue;
    if (existsSync(join(base, "package.json"))) {
      out.push(base);
      continue;
    }
    for (const e of readdirSync(base)) {
      const p = join(base, e);
      if (statSync(p).isDirectory() && existsSync(join(p, "package.json"))) out.push(p);
    }
  }
  return out;
}

const copies = new Map();
for (const dir of workspaceDirs()) {
  const manifestPath = join(dir, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const sdk = "@renderinc/sdk";
  if (![manifest.dependencies, manifest.devDependencies, manifest.peerDependencies].some(deps => deps?.[sdk])) continue;
  const entry = realpathSync(createRequire(manifestPath).resolve(sdk + "/workflows"));
  const consumers = copies.get(entry) ?? [];
  consumers.push(relative(repoRoot, dir) || ".");
  copies.set(entry, consumers);
}

if (copies.size !== 1) {
  console.error(`Expected one physical Render SDK, found ${copies.size}. Run pnpm install and check the dependency tree.`);
  for (const [entry, consumers] of copies) console.error(entry, consumers.join(", "));
  process.exit(1);
}
const [[entry, consumers]] = copies;
console.log(`check-single-sdk: one copy across ${consumers.length} consumers: ${entry}`);
