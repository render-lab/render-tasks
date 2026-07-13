import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "../src/lib/catalog.js";

const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(websiteRoot, "..");
const outputPath = resolve(websiteRoot, "src/generated/catalog.json");
const catalog = await loadCatalog(repoRoot);

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(
  `Generated ${catalog.packages.length} packages and ${catalog.packages.reduce(
    (total, entry) => total + entry.tasks.length,
    0,
  )} tasks.`,
);
