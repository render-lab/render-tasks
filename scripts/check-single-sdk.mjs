import { readdirSync, readFileSync, realpathSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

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

// version -> list of packages resolving to it
const byVersion = new Map();

for (const dir of workspaceDirs()) {
  const link = join(dir, "node_modules", "@renderinc", "sdk");
  if (!existsSync(link)) continue;
  const real = realpathSync(link);
  // Identify a copy by its resolved path, so two links to the same install
  // count once. Read the version from the manifest: pnpm encodes it in the
  // store path but npm does not, and consumers use npm.
  let version = real;
  try {
    version = JSON.parse(readFileSync(join(real, "package.json"), "utf8")).version ?? real;
  } catch {
    const m = real.match(/@renderinc\+sdk@([^/\\]+)/);
    if (m) version = m[1].split("_")[0];
  }
  if (!byVersion.has(version)) byVersion.set(version, []);
  byVersion.get(version).push(dir.replace(repoRoot + "/", "") || ".");
}

if (byVersion.size === 0) {
  console.error(
    "check-single-sdk: no workspace package resolves @renderinc/sdk. Run `pnpm install` first.",
  );
  process.exit(1);
}

if (byVersion.size > 1) {
  console.error(
    `check-single-sdk: @renderinc/sdk resolves to ${byVersion.size} different copies.`,
  );
  for (const [version, dirs] of [...byVersion].sort()) {
    console.error(`  ${version}: ${dirs.length} package(s)`);
    for (const d of dirs.slice(0, 10)) console.error(`      ${d}`);
    if (dirs.length > 10) console.error(`      ... and ${dirs.length - 10} more`);
  }
  console.error(
    "\nEvery package must use the SAME exact devDependency (and examples the same\n" +
      "dependency) version. Mixed versions give each\n" +
      "copy its own TaskRegistry and tasks stop registering, without an error.",
  );
  process.exit(1);
}

const [version, dirs] = [...byVersion][0];
console.log(`check-single-sdk: ok, one copy (${version}) across ${dirs.length} package(s).`);
