"""Read task annotations from the pinned Python source without importing it."""

import ast
import json
import subprocess
import sys
import tarfile
import urllib.request


def public_type(annotation, local_types):
    # A pack may use "from . import types as t" in its implementation.
    if isinstance(annotation, ast.Attribute) and isinstance(annotation.value, ast.Name):
        if annotation.value.id in local_types:
            return annotation.attr
    return ast.unparse(annotation)


def signatures(stream):
    result = {}
    with tarfile.open(fileobj=stream, mode="r|*") as archive:
        for member in archive:
            if not member.isfile() or "/src/" not in member.name or not member.name.endswith(".py"):
                continue
            tree = ast.parse(archive.extractfile(member).read(), filename=member.name)
            local_types = {
                alias.asname or alias.name
                for stmt in tree.body
                if isinstance(stmt, ast.ImportFrom) and stmt.level == 1 and stmt.module is None
                for alias in stmt.names
                if alias.name == "types"
            }
            for fn in tree.body:
                if not isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    continue
                for dec in fn.decorator_list:
                    if not isinstance(dec, ast.Call) or ast.unparse(dec.func) != "app.task":
                        continue
                    name = next(ast.literal_eval(k.value) for k in dec.keywords if k.arg == "name")
                    if name in result:
                        raise ValueError(f"Duplicate task {name}")
                    args = fn.args.args[1:]  # Exclude TaskContext.
                    result[name] = {
                        "symbol": fn.name,
                        "input": ", ".join(public_type(arg.annotation, local_types) for arg in args) or "None",
                        "output": public_type(fn.returns, local_types),
                    }
    return result


if __name__ == "__main__":
    ref = sys.argv[1]
    if len(sys.argv) == 3:
        with subprocess.Popen(
            ["git", "-C", sys.argv[2], "archive", ref, "packages"], stdout=subprocess.PIPE
        ) as process:
            data = signatures(process.stdout)
            if process.wait():
                raise SystemExit("Unable to read Python source")
    else:
        url = f"https://github.com/render-lab/render-tasks-python/archive/{ref}.tar.gz"
        with urllib.request.urlopen(url, timeout=30) as response:
            data = signatures(response)
    print(json.dumps(data))
