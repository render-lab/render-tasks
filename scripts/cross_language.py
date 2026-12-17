"""Report TypeScript drift and import a reviewed Python compatibility baseline."""

import argparse
import hashlib
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GLOBAL_INPUTS = {
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "tsconfig.base.json",
    ".npmrc",
}


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()


def revision(repo, ref):
    # Resolve before passing the revision to other git commands.
    return git(repo, "rev-parse", "--verify", f"{ref}^{{commit}}")


def read_at(repo, ref, path):
    return subprocess.check_output(["git", "-C", str(repo), "show", f"{ref}:{path}"])


def inventory(repo, ref):
    paths = git(
        repo, "ls-tree", "-r", "--name-only", ref, "--", "packages"
    ).splitlines()
    result = {}
    for path in paths:
        if re.fullmatch(r"packages/[^/]+/package.json", path):
            metadata = json.loads(read_at(repo, ref, path))
            result[path.split("/")[1]] = metadata
    return result


def dependencies(pack, projects):
    names = {value["name"]: key for key, value in projects.items()}
    found = set()

    def visit(current):
        if current in found or current not in projects:
            return
        found.add(current)
        for group in ("dependencies", "peerDependencies", "devDependencies"):
            for name in projects[current].get(group, {}):
                if name in names:
                    visit(names[name])

    visit(pack)
    return found


def relevant(path, pack):
    prefix = f"packages/{pack}/"
    if not path.startswith(prefix):
        return False
    relative = path[len(prefix) :]
    return (
        relative == "package.json"
        or relative == "tsconfig.json"
        or relative.startswith(("src/", "test/", "tests/"))
    )


# Categorize evidence, never infer behavioral equivalence from filenames.
METADATA_KEYS = {
    "version", "description", "license", "author", "repository", "homepage",
    "bugs", "keywords", "contributors", "funding",
}
DEPENDENCY_KEYS = {
    "dependencies", "devDependencies", "peerDependencies", "optionalDependencies",
    "peerDependenciesMeta", "overrides", "packageManager",
}


def manifest_categories(before, after):
    keys = {key for key in before.keys() | after.keys() if before.get(key) != after.get(key)}
    categories = set()
    if keys & DEPENDENCY_KEYS:
        categories.add("dependencies")
    if keys & METADATA_KEYS:
        categories.add("metadata")
    if keys - DEPENDENCY_KEYS - METADATA_KEYS:
        categories.add("configuration")
    return categories or {"metadata"}


def categories_for(path, old, current):
    if path.startswith("contracts/"):
        return {"contract"}
    if path == "pnpm-lock.yaml":
        return {"dependencies"}
    if path in GLOBAL_INPUTS or path.endswith("/tsconfig.json"):
        return {"configuration"}
    _, owner, relative = path.split("/", 2)
    if relative == "package.json":
        return manifest_categories(old.get(owner, {}), current.get(owner, {}))
    if owner == "test-utils" or relative.startswith(("test/", "tests/")):
        return {"tests"}
    return {"source"}


def group_files(files, old, current):
    groups = {}
    for path in files:
        for category in sorted(categories_for(path, old, current)):
            groups.setdefault(category, []).append(path)
    return dict(sorted(groups.items()))


def report(repo, baseline, head="HEAD"):
    head = revision(repo, head)
    current = inventory(repo, head)
    comparisons = {}
    rows = []
    for pack in sorted(current.keys() | baseline["packages"].keys()):
        previous = baseline["packages"].get(pack)
        if previous is None:
            rows.append(
                {
                    "package": pack,
                    "status": "new",
                    "files": [f"packages/{pack}/package.json"],
                    "changes": {"inventory": [f"packages/{pack}/package.json"]},
                }
            )
            continue
        base = previous["typescriptCommit"]
        if not re.fullmatch(r"[a-f0-9]{40}", base):
            raise ValueError(f"Invalid baseline revision for {pack}")
        if base not in comparisons:
            revision(repo, base)  # A missing commit is an error, never a clean report.
            comparisons[base] = (
                inventory(repo, base),
                git(
                    repo, "diff", "--name-only", "--no-renames", base, head, "--"
                ).splitlines(),
            )
        old, changed = comparisons[base]
        if pack not in old:
            raise ValueError(f"{pack} is absent from its claimed baseline {base}")
        affected = dependencies(pack, current) | dependencies(pack, old)
        contract = previous.get("sharedContract", {}).get("path")
        files = sorted(
            path
            for path in changed
            if path in GLOBAL_INPUTS
            or path == contract
            or any(relevant(path, dep) for dep in affected)
        )
        status = (
            "removed"
            if pack not in current
            else "needs-review"
            if files
            else "unchanged"
        )
        changes = group_files(files, old, current)
        if status == "removed":
            changes["inventory"] = [f"packages/{pack}/package.json"]
        rows.append(
            {
                "package": pack,
                "changes": changes,
                "status": status,
                "typescriptCommit": base,
                "files": files,
            }
        )
    return {"head": head, "pythonCommit": baseline["pythonCommit"], "packages": rows}


def markdown(data):
    changed = [p for p in data["packages"] if p["status"] != "unchanged"]
    counts = Counter(key for pack in changed for key in pack["changes"])
    lines = [
        "# Cross-language drift report",
        "",
        f"TypeScript: `{data['head']}`",
        f"Recorded Python revision: `{data['pythonCommit']}`",
        "",
        f"{len(changed)} package(s) need review against the recorded baseline.",
        "",
        "This compares tracked source, tests, dependency declarations, "
        "and shared contracts. "
        "It does not prove a behavior change or inspect newer Python commits.",
        "",
    ]
    if changed:
        lines.extend(["| Change category | Packages |", "| --- | ---: |"])
        for category, count in sorted(counts.items()):
            lines.append(f"| {category} | {count} |")
        lines.extend([
            "",
            "Counts overlap. Review source, contract and inventory changes first. "
            "Source includes comments. Dependencies and configuration can also affect behavior.",
            "",
        ])
    priority = {"source", "contract", "inventory"}
    for pack in sorted(changed, key=lambda row: priority.isdisjoint(row["changes"])):
        lines.extend([f"## {pack['package']} ({pack['status']})", ""])
        for category, paths in pack["changes"].items():
            lines.append(f"**{category}**")
            lines.extend(f"- `{path.replace('`', '')}`" for path in paths)
            lines.append("")
    if not changed:
        lines.append("No relevant changes found since the recorded baselines.")
    return "\n".join(lines) + "\n"


def sync_baseline(ts_repo, python_repo):
    python_commit = revision(python_repo, "HEAD")
    parity = json.loads(read_at(python_repo, python_commit, "parity.json"))
    packages = {}
    for entry in parity["packages"]:
        name = entry["sourceDistribution"]
        if not re.fullmatch(r"@render-lab/[a-z0-9-]+", name):
            raise ValueError(f"Invalid source distribution: {name}")
        pack = name.removeprefix("@render-lab/")
        base = entry.get("typescriptCommit", parity["sourceCommit"])
        if not re.fullmatch(r"[a-f0-9]{40}", base):
            raise ValueError(f"Invalid TypeScript baseline for {pack}")
        revision(ts_repo, base)
        metadata = json.loads(read_at(ts_repo, base, f"packages/{pack}/package.json"))
        if metadata["name"] != name:
            raise ValueError(f"Mismatched package identity: {name}")
        value = {
            "typescriptCommit": base,
            "pythonDistribution": entry["pythonDistribution"],
            "pythonVersion": entry["version"],
        }
        if contract := entry.get("sharedContract"):
            path = contract["path"]
            if not re.fullmatch(r"contracts/[a-z0-9-]+\.json", path):
                raise ValueError(f"Invalid contract path: {path}")
            ts_bytes = read_at(ts_repo, base, path)
            py_bytes = read_at(python_repo, python_commit, path)
            if (
                ts_bytes != py_bytes
                or hashlib.sha256(py_bytes).hexdigest() != contract["sha256"]
            ):
                raise ValueError(f"Shared contract mismatch for {pack}")
            value["sharedContract"] = contract
        packages[pack] = value
    return {"schemaVersion": 1, "pythonCommit": python_commit, "packages": packages}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["report", "sync-baseline"])
    parser.add_argument("--repo", type=Path, default=ROOT)
    parser.add_argument(
        "--baseline", type=Path, default=ROOT / "contracts/python-baseline.json"
    )
    parser.add_argument("--python-repo", type=Path)
    parser.add_argument("--head", default="HEAD")
    parser.add_argument("--output", type=Path, default=ROOT / "drift-report")
    parser.add_argument("--fail-on-drift", action="store_true")
    args = parser.parse_args()
    if args.command == "sync-baseline":
        if args.python_repo is None:
            parser.error("sync-baseline requires --python-repo")
        data = sync_baseline(args.repo, args.python_repo)
        args.baseline.write_text(json.dumps(data, indent=2) + "\n")
        print(
            f"Imported {len(data['packages'])} recorded Python baselines; "
            "shared fixture hashes match."
        )
    else:
        data = report(args.repo, json.loads(args.baseline.read_text()), args.head)
        args.output.mkdir(parents=True, exist_ok=True)
        (args.output / "report.json").write_text(json.dumps(data, indent=2) + "\n")
        (args.output / "report.md").write_text(markdown(data))
        print(markdown(data))
        if args.fail_on_drift and any(
            p["status"] != "unchanged" for p in data["packages"]
        ):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
