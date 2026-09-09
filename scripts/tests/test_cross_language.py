import hashlib
import importlib.util
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "cross_language", Path(__file__).parents[1] / "cross_language.py"
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class DriftTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Path(self.temp.name) / "ts"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Test")
        self.git("config", "user.email", "test@example.invalid")
        self.pack("tasks-core")
        self.pack("tasks-slack", {"@render-lab/tasks-core": "workspace:*"})
        self.pack("tasks-other")
        self.base = self.commit()
        self.baseline = {
            "pythonCommit": "a" * 40,
            "packages": {
                p: {"typescriptCommit": self.base}
                for p in module.inventory(self.repo, self.base)
            },
        }

    def git(self, *args):
        return module.git(self.repo, *args)

    def write(self, name, text):
        path = self.repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def pack(self, name, deps=None):
        self.write(
            f"packages/{name}/package.json",
            json.dumps({"name": "@render-lab/" + name, "dependencies": deps or {}}),
        )
        self.write(f"packages/{name}/src/index.ts", "export {};\n")

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-qm", "fixture")
        return self.git("rev-parse", "HEAD")

    def statuses(self):
        return {
            p["package"]: p["status"]
            for p in module.report(self.repo, self.baseline)["packages"]
        }

    def test_shared_dependency_changes_reach_consumers(self):
        self.write("packages/tasks-core/src/index.ts", "export const changed = 1;\n")
        self.commit()
        self.assertEqual(
            self.statuses(),
            {
                "tasks-core": "needs-review",
                "tasks-slack": "needs-review",
                "tasks-other": "unchanged",
            },
        )

    def test_advancing_one_pack_does_not_hide_other_drift(self):
        self.write("packages/tasks-core/src/index.ts", "export const changed = 1;\n")
        checked = self.commit()
        self.baseline["packages"]["tasks-slack"]["typescriptCommit"] = checked
        self.assertEqual(self.statuses()["tasks-slack"], "unchanged")
        self.assertEqual(self.statuses()["tasks-core"], "needs-review")

    def test_docs_do_not_trigger_porting_work(self):
        self.write("packages/tasks-core/README.md", "Updated prose")
        self.commit()
        self.assertEqual(set(self.statuses().values()), {"unchanged"})

    def test_new_and_removed_packs(self):
        self.git("rm", "-qr", "packages/tasks-other")
        self.pack("tasks-new")
        self.commit()
        self.assertEqual(self.statuses()["tasks-new"], "new")
        self.assertEqual(self.statuses()["tasks-other"], "removed")

    def test_lockfile_changes_flag_all_packs(self):
        self.write("pnpm-lock.yaml", "changed")
        self.commit()
        self.assertEqual(set(self.statuses().values()), {"needs-review"})

    def test_old_dependency_edges_remain_visible(self):
        self.pack("tasks-slack")
        self.write("packages/tasks-core/src/index.ts", "changed")
        self.commit()
        row = next(
            p
            for p in module.report(self.repo, self.baseline)["packages"]
            if p["package"] == "tasks-slack"
        )
        self.assertIn("packages/tasks-core/src/index.ts", row["files"])

    def test_contract_change_is_scoped_to_its_pack(self):
        self.baseline["packages"]["tasks-slack"]["sharedContract"] = {
            "path": "contracts/slack.json"
        }
        self.write("contracts/slack.json", "[]")
        self.commit()
        self.assertEqual(self.statuses()["tasks-slack"], "needs-review")
        self.assertEqual(self.statuses()["tasks-other"], "unchanged")

    def test_missing_baseline_is_an_error(self):
        self.baseline["packages"]["tasks-core"]["typescriptCommit"] = "b" * 40
        with self.assertRaises(subprocess.CalledProcessError):
            module.report(self.repo, self.baseline)

    def test_sync_uses_committed_files_and_rejects_fixture_mismatch(self):
        self.write("contracts/slack.json", "[]\n")
        ref = self.commit()
        py = Path(self.temp.name) / "python"
        subprocess.run(["git", "clone", "-q", str(self.repo), str(py)], check=True)
        for key, value in [
            ("user.name", "Test"),
            ("user.email", "test@example.invalid"),
        ]:
            module.git(py, "config", key, value)
        parity = {
            "sourceCommit": ref,
            "packages": [
                {
                    "sourceDistribution": "@render-lab/tasks-slack",
                    "pythonDistribution": "render-lab-tasks-slack",
                    "version": "0.1.1",
                    "sharedContract": {
                        "path": "contracts/slack.json",
                        "sha256": hashlib.sha256(b"[]\n").hexdigest(),
                    },
                }
            ],
        }
        (py / "parity.json").write_text(json.dumps(parity))
        module.git(py, "add", ".")
        module.git(py, "commit", "-qm", "parity")
        self.assertEqual(len(module.sync_baseline(self.repo, py)["packages"]), 1)
        (py / "contracts/slack.json").write_text("[1]\n")
        self.assertEqual(len(module.sync_baseline(self.repo, py)["packages"]), 1)
        module.git(py, "add", ".")
        module.git(py, "commit", "-qm", "bad contract")
        with self.assertRaisesRegex(ValueError, "mismatch"):
            module.sync_baseline(self.repo, py)


if __name__ == "__main__":
    unittest.main()
