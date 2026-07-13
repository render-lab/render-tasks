import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const repoRoot = resolve(process.argv[2] ?? ".");
const apply = process.argv.includes("--apply");
const onlyPackage = process.argv.find((a) => a.startsWith("--package="))?.split("=")[1];

/** Rewrite a single-line task JSDoc summary: drop the redundant "name —"
 * prefix, remove "durable/durably", and eliminate em/en dashes. */
function cleanSummary(raw) {
  let s = raw.trim();
  s = s.replace(/^[\w.]+\s*[—–]\s*/, ""); // strip "name — " prefix
  s = s.replace(/\bdurabl[ey]\b[, ]*/gi, ""); // drop durable/durably
  s = s.replace(/\s*[—–]\s*/g, " - "); // any remaining em/en dashes
  s = s.replace(/\s{2,}/g, " ").trim();
  if (s) s = s[0].toUpperCase() + s.slice(1);
  return s;
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".live.test.ts") &&
      entry.name !== "index.ts"
    )
      files.push(full);
  }
  return files;
}

const pattern = /\/\*\* (.+?) \*\/\n(export const \w+ = task\()/g;
const multiPattern =
  /\/\*\*\n((?:(?!\*\/)[\s\S])*?)\n \*\/\n(export const \w+ = task\()/g;

function cleanBlock(block) {
  let stripped = false;
  return block
    .split("\n")
    .map((line) => {
      let body = line.replace(/^ \* ?/, "");
      if (!stripped && body.trim()) {
        body = body.replace(/^[\w.]+\s*[—–]\s*/, "");
        body = body.charAt(0).toUpperCase() + body.slice(1);
        stripped = true;
      }
      body = body.replace(/\bdurabl[ey]\b[, ]*/gi, "");
      body = body.replace(/\s*[—–]\s*/g, " - ");
      body = body.replace(/\s{2,}/g, " ");
      return body ? ` * ${body}` : " *";
    })
    .join("\n");
}
const pkgDir = join(repoRoot, "packages");
const pkgs = (await readdir(pkgDir, { withFileTypes: true }))
  .filter((d) => d.isDirectory() && d.name.startsWith("tasks-"))
  .filter((d) => !onlyPackage || d.name === onlyPackage)
  .map((d) => join(pkgDir, d.name, "src"));

let changed = 0;
for (const src of pkgs) {
  let files;
  try {
    files = await walk(src);
  } catch {
    continue;
  }
  for (const file of files) {
    const text = await readFile(file, "utf8");
    let dirty = false;
    let next = text.replace(pattern, (match, summary, tail) => {
      const cleaned = cleanSummary(summary);
      if (cleaned === summary) return match;
      dirty = true;
      if (!apply) console.log(`\n${file}\n- ${summary}\n+ ${cleaned}`);
      return `/** ${cleaned} */\n${tail}`;
    });
    next = next.replace(multiPattern, (match, block, tail) => {
      const cleaned = cleanBlock(block);
      if (cleaned === block) return match;
      dirty = true;
      if (!apply) console.log(`\n${file} (multiline)\n${cleaned}`);
      return `/**\n${cleaned}\n */\n${tail}`;
    });
    if (dirty) {
      changed += 1;
      if (apply) await writeFile(file, next);
    }
  }
}
console.log(`\n${apply ? "Updated" : "Would update"} ${changed} files.`);
