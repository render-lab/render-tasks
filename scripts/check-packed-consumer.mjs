// Run after the workspace build. Exercise the public tarballs with npm's resolver.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const sdkVersion = process.argv[2];
if (!sdkVersion) throw new Error("Pass the SDK version to test");
const root = resolve(import.meta.dirname, "..");
const tmp = mkdtempSync(join(tmpdir(), "render-pack-consumer-"));
try {
  const packed = join(tmp, "packages");
  mkdirSync(packed);
  const dependencies = { "@renderinc/sdk": sdkVersion };
  const names = [];
  for (const dir of readdirSync(join(root, "packages"))) {
    const cwd = join(root, "packages", dir);
    const { name, version } = JSON.parse(readFileSync(join(cwd, "package.json")));
    execFileSync("pnpm", ["pack", "--pack-destination", packed], { cwd });
    const archive = name.slice(1).replace("/", "-") + "-" + version + ".tgz";
    dependencies[name] = pathToFileURL(join(packed, archive)).href;
    names.push(name);
  }
  writeFileSync(join(tmp, "package.json"), JSON.stringify({ private: true, type: "module", dependencies }));
  execFileSync("npm", ["install", "--strict-peer-deps", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: tmp, stdio: "inherit" });
  const catalog = JSON.parse(readFileSync(join(root, "website/src/generated/catalog.json")));
  const expected = catalog.packages.flatMap(pack => pack.tasks.map(task => task.registeredName)).sort();
  const imports = names.map(name => `import "${name}";`).join("\n");
  writeFileSync(join(tmp, "consumer.ts"), imports);
  execFileSync(join(root, "node_modules/.bin/tsc"), ["--strict", "--noEmit", "--module", "NodeNext", "--target", "es2022", "--skipLibCheck", "false", "consumer.ts"], { cwd: tmp, stdio: "inherit" });
  writeFileSync(join(tmp, "registry.mjs"), imports + `
import assert from "node:assert/strict";
import { TaskRegistry } from "@renderinc/sdk/workflows";
assert.deepEqual(TaskRegistry.getInstance().getAllTaskNames().sort(), ${JSON.stringify(expected)});
`);
  execFileSync(process.execPath, ["registry.mjs"], { cwd: tmp, stdio: "inherit" });
  console.log(`Verified ${names.length} packages and ${expected.length} registered tasks on SDK ${sdkVersion}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
