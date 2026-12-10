// Compare the built TypeScript packs with the installed Python workspace.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const pythonRepo = process.argv[2];
if (!pythonRepo) throw new Error("Pass the path to the Python repository with its workspace installed.");
const packages = fileURLToPath(new URL("../packages/", import.meta.url));
const require = createRequire(join(packages, "tasks-slack", "package.json"));
const { TaskRegistry } = await import(pathToFileURL(require.resolve("@renderinc/sdk/workflows")));
for (const pack of readdirSync(packages)) {
  if (pack.startsWith("tasks-") && pack !== "tasks-core") {
    await import(pathToFileURL(join(packages, pack, "dist", "index.js")));
  }
}
const ts = {};
for (const { name, options } of TaskRegistry.getInstance().getAllTasks()) {
  const retry = options?.retry;
  if (!retry) throw new Error(`${name} must declare a retry policy`);
  ts[name] = retry.max_retries ? [retry.max_retries, retry.wait_duration_ms, retry.factor] : [0];
}
const py = JSON.parse(execFileSync("uv", ["run", "--no-sync", "python", "scripts/registered_retries.py"], {
  cwd: pythonRepo, encoding: "utf8",
}));
const differences = [];
for (const name of [...new Set([...Object.keys(ts), ...Object.keys(py)])].sort()) {
  if (JSON.stringify(ts[name]) !== JSON.stringify(py[name])) {
    differences.push(`${name}: TypeScript ${JSON.stringify(ts[name])}, Python ${JSON.stringify(py[name])}`);
  }
}
if (differences.length) throw new Error(differences.join("\n"));
console.log(`Matched ${Object.keys(ts).length} registered task names and effective retry policies.`);
