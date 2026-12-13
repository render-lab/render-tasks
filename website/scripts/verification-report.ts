import catalog from "../src/generated/catalog.json" with { type: "json" };
import { languages } from "../src/lib/coverage.js";
import { taskEvidence } from "../src/lib/verification.js";

const requested = new Set(process.argv.slice(2));
const packs = catalog.packages.filter((pack) => !requested.size || requested.has(pack.slug));
for (const slug of requested) {
  if (!packs.some((pack) => pack.slug === slug)) throw new Error(`Unknown pack: ${slug}`);
}

console.log("# Task verification gaps\n");
console.log(`${packs.length} packs, ${packs.reduce((sum, pack) => sum + pack.tasks.length, 0)} tasks per language.\n`);
console.log("Live means a real service check is recorded. Hosted means it also ran on Render. A dash means no live evidence.\n");
console.log("| Task | TypeScript | Python |");
console.log("| --- | --- | --- |");
const counts = languages.map(() => ({ missing: 0, needsHosted: 0 }));
for (const pack of packs) {
  for (const task of pack.tasks) {
    const cells = languages.map(({ data }, index) => {
      const { live, hosted, fixture } = taskEvidence(data, task.registeredName);
      if (hosted) return `Hosted · ${hosted.recordedAt}`;
      counts[index].needsHosted++;
      if (live) return `Live · ${live.recordedAt}`;
      counts[index].missing++;
      return fixture ? "Simulation only" : "—";
    });
    console.log(`| \`${task.registeredName}\` | ${cells.join(" | ")} |`);
  }
}
console.log("");
for (const [index, { label }] of languages.entries()) {
  const { missing, needsHosted } = counts[index];
  console.log(`- ${label} needs ${missing} first live checks and ${needsHosted - missing} additional hosted confirmations.`);
}
