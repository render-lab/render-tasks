import catalog from "../generated/catalog.json";
import { pythonPackage } from "./python-packages.js";
import { sdk } from "./sdk.js";

export function installs(names: string[]) {
  const packs = names.map((name) => {
    const entry = catalog.packages.find((p) => p.name === name);
    if (!entry) throw new Error(`Unknown task pack: ${name}`);
    return entry;
  });
  const python = names.map(pythonPackage);
  return {
    TypeScript: [
      `pnpm add --save-exact @renderinc/sdk@${sdk.TypeScript}`,
      ...packs.map((p) => `${p.name}@${p.version}`),
    ].join(" "),
    Python: python.every((p) => p.publishedVersion === p.sourceVersion)
      ? [
          `python -m pip install render==${sdk.Python}`,
          ...python.map((p) => `${p.distribution}==${p.publishedVersion}`),
        ].join(" ")
      : null,
  };
}
