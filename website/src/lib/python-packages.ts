import snapshot from "../data/python-packages.json";

export interface PythonPackage {
  distribution: string;
  sourceVersion: string;
  publishedVersion: string | null;
  taskCount: number;
  module: string;
  exports: Record<string, { symbol: string; input: string; output: string }>;
}

export interface PythonSnapshot {
  verification: unknown;
  sourceCommit: string;
  typescriptSourceCommit: string;
  checkedAt: string;
  packages: Record<string, PythonPackage>;
}

export const pythonSnapshot: PythonSnapshot = snapshot;
export const pythonRepository = "https://github.com/render-lab/render-tasks-python";

export function pythonPackage(name: string) {
  const entry = pythonSnapshot.packages[name];
  if (!entry) throw new Error(`Missing Python package mapping for ${name}; run sync:python`);
  return {
    ...entry,
    sourceUrl: `${pythonRepository}/tree/main/packages/${name.replace("@render-lab/", "")}`,
    pypiUrl: entry.publishedVersion
      ? `https://pypi.org/project/${entry.distribution}/${entry.publishedVersion}/`
      : null,
  };
}
