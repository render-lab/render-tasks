import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import verification from "../../verification.json" with { type: "json" };
import { loadCatalog } from "../src/lib/catalog.js";
import { notices } from "../src/lib/notices.js";
import { coverage, levels, validateVerification } from "../src/lib/verification.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const site = "https://render-tasks-website.onrender.com";
const start = "<!-- verification:start -->";
const end = "<!-- verification:end -->";
const support = ["tasks-core", "test-utils", "triggers", "media-contract"];
const blocks = new Map<string, string[]>();
const groups = new Map(levels.map((level) => [level, [] as string[]]));
const { packages } = await loadCatalog(root);
const records: unknown = verification;
validateVerification(records, new Set(packages.flatMap((p) => p.tasks.map((t) => t.registeredName))));

for (const { slug, readmePath, tasks } of packages) {
  const names = tasks.map((task) => task.registeredName);
  const notice = notices[slug];
  if (!notice || !names.length) throw new Error(`Review tasks and warnings in ${slug}`);
  const result = coverage(records, names);
  groups.get(result.status)!.push(`[${slug}](${readmePath})`);
  const summary = result.live
    ? `${result.live}/${result.total} operations passed live checks, ${result.hosted} on Render. Latest ${result.lastLive}. Results may predate this release.`
    : `No live checks recorded for these ${result.total} operations. Unit tests use simulated dependencies.`;
  blocks.set(readmePath, [
    `> **Experimental · ${result.status} · TypeScript**`,
    `> ${summary}`,
    ...(notice.note ? [`> ${notice.note}`] : []),
    `> Pin an exact version. [See results](${site}/tasks/${slug}/#verification)`,
    ...(notice.warnings.length ? ["", "**Before running these operations**", ""] : []),
    ...notice.warnings.map(({ tasks, text }) => {
      for (const name of tasks) {
        if (!names.includes(name)) throw new Error(`Unknown warning target ${name} in ${slug}`);
      }
      return "- " + tasks.map((name) => "`" + name + "`").join(", ") + " — " + text;
    }),
  ]);
}

for (const folder of support) {
  blocks.set(`packages/${folder}/README.md`, [
    "> **Experimental · Supporting package**",
    "> This library registers no tasks. Pin a version. APIs can change.",
    `> [How task packs are tested](${site}/status/#verification)`,
  ]);
}
const folders = await readdir(resolve(root, "packages"), { withFileTypes: true });
if (Object.keys(notices).length !== packages.length ||
    folders.some((entry) => entry.isDirectory() && !blocks.has(`packages/${entry.name}/README.md`))) {
  throw new Error("Check package inventory, README paths and warning inventory");
}

blocks.set("README.md", [
  "## TypeScript verification",
  "",
  "Hosted verified means every operation passed on Render with a real service. Partially verified means some live checks passed. Unit tested means no live check is recorded. Results may come from earlier versions.",
  "",
  "| Coverage | Packs |",
  "| --- | --- |",
  ...Array.from(groups, ([level, links]) => `| ${level} (${links.length}) | ${links.sort().join(", ")} |`),
  "",
  `[Compare both languages and review connection limits](${site}/status/#verification)`,
]);

const check = process.argv.includes("--check");
for (const [file, lines] of blocks) {
  const path = resolve(root, file);
  const original = await readFile(path, "utf8");
  if (original.split(start).length !== 2 || original.split(end).length !== 2 ||
      original.indexOf(start) > original.indexOf(end)) {
    throw new Error(`Expected one verification block in ${file}`);
  }
  const updated = original.slice(0, original.indexOf(start)) +
    [start, ...lines, end].join("\n") + original.slice(original.indexOf(end) + end.length);
  if (updated === original) continue;
  if (check) throw new Error(`Stale labels in ${file}. Run pnpm -C website verification:readmes`);
  await writeFile(path, updated);
}
console.log(`Checked ${blocks.size} verification blocks.`);
