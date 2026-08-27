/**
 * Drive the publish workflow across every publishable package, in dependency
 * order, one at a time.
 *
 * The workflow publishes a single package per dispatch and the npm-publish
 * environment requires a reviewer, so publishing a wave by hand means one
 * dispatch and one approval per package. This does both, waits for each run,
 * and confirms the version actually landed on npm before moving on.
 *
 * Order matters. Packs depend on tasks-core, media-contract and triggers at
 * exact versions, so a dependent published first leaves installs broken until
 * its dependency lands. Dependencies go first here.
 *
 * Already-published versions are skipped, so a failed wave can be re-run.
 *
 * Usage:
 *   node scripts/publish-all.mjs --dry-run        # print the plan, touch nothing
 *   node scripts/publish-all.mjs                  # publish
 *   node scripts/publish-all.mjs --only=@render-lab/tasks-core
 *   node scripts/publish-all.mjs --from=@render-lab/tasks-slack
 *
 * Requires the gh CLI, authenticated with rights to dispatch the workflow and
 * approve the npm-publish environment.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const REPO = "render-lab/render-tasks";
const WORKFLOW = "publish.yml";
const dryRun = process.argv.includes("--dry-run");
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
const from = process.argv.find((a) => a.startsWith("--from="))?.slice(7);

const sh = (cmd, args) =>
  execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const gh = (args) => sh("gh", args);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Build the dependency-ordered list.
// ---------------------------------------------------------------------------
const pkgs = new Map();
for (const d of readdirSync("packages")) {
  const pj = join("packages", d, "package.json");
  if (!existsSync(pj)) continue;
  const j = JSON.parse(readFileSync(pj, "utf8"));
  if (j.private) continue;
  const deps = new Set();
  for (const field of ["dependencies", "peerDependencies"]) {
    for (const k of Object.keys(j[field] ?? {})) {
      if (k.startsWith("@render-lab/")) deps.add(k);
    }
  }
  pkgs.set(j.name, { version: j.version, deps });
}

const order = [];
const done = new Set();
const visiting = new Set();
const visit = (name) => {
  if (done.has(name)) return;
  if (visiting.has(name)) throw new Error(`dependency cycle at ${name}`);
  visiting.add(name);
  for (const d of pkgs.get(name)?.deps ?? []) if (pkgs.has(d)) visit(d);
  visiting.delete(name);
  done.add(name);
  order.push(name);
};
for (const n of [...pkgs.keys()].sort()) visit(n);

let queue = order;
if (only) queue = queue.filter((n) => n === only);
if (from) {
  const i = queue.indexOf(from);
  if (i < 0) throw new Error(`--from package not in the list: ${from}`);
  queue = queue.slice(i);
}

/**
 * Is this exact version fetchable from npm?
 *
 * --prefer-online matters: npm consults its local cache otherwise, and the
 * registry packument is CDN-cached, so a version published seconds ago reads as
 * missing. Without this the verification step false-negatives on its own
 * successful publish.
 */
function published(name, version) {
  try {
    sh("npm", ["view", `${name}@${version}`, "version", "--prefer-online"]);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------
const plan = queue.map((name) => {
  const { version } = pkgs.get(name);
  return { name, version, skip: published(name, version) };
});

console.log(`${plan.length} package(s) in dependency order:\n`);
for (const [i, p] of plan.entries()) {
  const n = String(i + 1).padStart(2);
  console.log(`${n}. ${p.name.padEnd(34)} ${p.version.padEnd(7)} ${p.skip ? "already published, skip" : ""}`);
}
const todo = plan.filter((p) => !p.skip);
console.log(`\n${todo.length} to publish, ${plan.length - todo.length} already up to date.`);

if (dryRun) {
  console.log("\ndry run. re-run without --dry-run to publish.");
  process.exit(0);
}
if (todo.length === 0) process.exit(0);

// ---------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------
/** Newest workflow run created at or after `since`, or null. */
function findRun(since) {
  const runs = JSON.parse(
    gh(["run", "list", "--workflow", WORKFLOW, "--limit", "10", "--json", "databaseId,createdAt,status"]),
  );
  const hit = runs
    .filter((r) => new Date(r.createdAt).getTime() >= since - 15_000)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
  return hit ?? null;
}

/** Approve the environment gate if the run is waiting on one. */
function approve(runId) {
  let pending;
  try {
    pending = JSON.parse(gh(["api", `repos/${REPO}/actions/runs/${runId}/pending_deployments`]));
  } catch {
    return false;
  }
  if (!Array.isArray(pending) || pending.length === 0) return false;
  const ids = pending
    .filter((p) => p.current_user_can_approve)
    .map((p) => p.environment?.id)
    .filter(Boolean);
  if (ids.length === 0) return false;
  gh([
    "api", "--method", "POST", `repos/${REPO}/actions/runs/${runId}/pending_deployments`,
    "-f", "state=approved",
    "-f", "comment=automated wave publish",
    ...ids.flatMap((id) => ["-F", `environment_ids[]=${id}`]),
  ]);
  return true;
}

/**
 * Dependency levels: everything in a level can publish concurrently, and a
 * level only starts once the one before it has landed. That keeps a dependent
 * from being installable before its dependency exists, while still overlapping
 * the ~3 minutes each run costs.
 */
function levelOf(name, memo = new Map()) {
  if (memo.has(name)) return memo.get(name);
  const deps = [...(pkgs.get(name)?.deps ?? [])].filter((d) => pkgs.has(d));
  const lvl = deps.length === 0 ? 0 : 1 + Math.max(...deps.map((d) => levelOf(d, memo)));
  memo.set(name, lvl);
  return lvl;
}

const CONCURRENCY = Number(
  process.argv.find((a) => a.startsWith("--concurrency="))?.slice(14) ?? 6,
);

const levels = new Map();
for (const p of todo) {
  const l = levelOf(p.name);
  if (!levels.has(l)) levels.set(l, []);
  levels.get(l).push(p);
}

/**
 * Dispatching and identifying a run has to be serialized: the API cannot tell
 * us which run belongs to which dispatch, so each is claimed as the newest
 * unclaimed run created after its own dispatch.
 */
const claimed = new Set();
let dispatchLock = Promise.resolve();
function dispatchAndIdentify(p) {
  const task = dispatchLock.then(async () => {
    const since = Date.now();
    gh(["workflow", "run", WORKFLOW, "-f", `package=${p.name}`]);
    for (let t = 0; t < 20; t++) {
      await sleep(3000);
      const runs = JSON.parse(
        gh(["run", "list", "--workflow", WORKFLOW, "--limit", "20", "--json", "databaseId,createdAt"]),
      )
        .filter((r) => new Date(r.createdAt).getTime() >= since - 15_000)
        .filter((r) => !claimed.has(r.databaseId))
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      if (runs.length > 0) {
        claimed.add(runs[0].databaseId);
        return runs[0].databaseId;
      }
    }
    throw new Error(`${p.name}: could not identify the dispatched run`);
  });
  dispatchLock = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

async function publishOne(p) {
  const label = `${p.name}@${p.version}`;
  const runId = await dispatchAndIdentify(p);
  console.log(`  ${label}: run ${runId}`);

  let approved = false;
  let conclusion = null;
  for (let t = 0; t < 160; t++) {
    const info = JSON.parse(gh(["run", "view", String(runId), "--json", "status,conclusion"]));
    if (!approved && info.status === "waiting") {
      approved = approve(runId);
      if (approved) console.log(`  ${label}: approved`);
    }
    if (info.status === "completed") {
      conclusion = info.conclusion;
      break;
    }
    await sleep(10_000);
  }
  if (conclusion !== "success") {
    throw new Error(`${label}: run ${runId} ended as ${conclusion ?? "timed out"}`);
  }

  // The registry can take a little while to serve a just-published version, so
  // back off rather than treating a slow read as a failed publish.
  let live = false;
  for (const wait of [3000, 5000, 10000, 15000, 20000, 30000]) {
    live = published(p.name, p.version);
    if (live) break;
    await sleep(wait);
  }
  if (!live) live = published(p.name, p.version);
  console.log(`  ${label}: ${live ? "published" : "run succeeded but npm still does not serve it"}`);
  return { name: p.name, live };
}

/** Run a pool over one level, collecting failures rather than racing to reject. */
async function runLevel(items) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const p = items[next++];
      try {
        results.push(await publishOne(p));
      } catch (err) {
        results.push({ name: p.name, live: false, error: err.message });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
}

const failures = [];
for (const lvl of [...levels.keys()].sort((a, b) => a - b)) {
  const items = levels.get(lvl);
  console.log(`\n--- level ${lvl}: ${items.length} package(s), ${Math.min(CONCURRENCY, items.length)} at a time ---`);
  const res = await runLevel(items);
  const bad = res.filter((r) => !r.live);
  failures.push(...bad);
  if (bad.length > 0) {
    console.error(`\nlevel ${lvl} had ${bad.length} failure(s):`);
    for (const b of bad) console.error(`  ${b.name}: ${b.error ?? "not visible on npm"}`);
    console.error("\nStopping: a later level depends on this one. Re-run to retry (published versions are skipped).");
    process.exit(1);
  }
}

console.log("\nwave complete.");
