"""Unit tests for the .workflow orchestrator (stdlib unittest only)."""

import asyncio
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

WORKFLOW_DIR = Path(__file__).resolve().parent
if str(WORKFLOW_DIR) not in sys.path:
    sys.path.insert(0, str(WORKFLOW_DIR))

import run  # noqa: E402


def _git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=cwd,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        check=True,
    )
    return proc.stdout.strip()


def _init_repo(root: Path) -> run.WorkflowPaths:
    _git(root, "init")
    _git(root, "config", "user.email", "test@example.com")
    _git(root, "config", "user.name", "Test User")
    (root / ".gitignore").write_text(
        ".workflow/orders.json\n.workflow/backends.local.json\n.workflow/.worktrees/\n*.local\n",
        encoding="utf-8",
    )
    (root / "biome.json").write_text('{"linter": {"rules": {"recommended": true}}}\n', encoding="utf-8")
    (root / "tests").mkdir(parents=True, exist_ok=True)
    (root / "tests" / "invariants.domain.test.ts").write_text("// domain\n", encoding="utf-8")
    (root / "tests" / "invariants.repo.test.ts").write_text("// repo\n", encoding="utf-8")
    (root / ".workflow").mkdir(parents=True, exist_ok=True)
    (root / ".workflow" / "brain.md").write_text("# Brain\n", encoding="utf-8")
    (root / "tracked.txt").write_text("initial\n", encoding="utf-8")
    (root / "to_delete.txt").write_text("bye\n", encoding="utf-8")
    (root / "link_target.txt").write_text("target\n", encoding="utf-8")
    os.symlink("link_target.txt", root / "tracked_link")
    _git(root, "add", ".")
    _git(root, "commit", "-m", "initial")
    return run.WorkflowPaths.from_root(root)


class FakeBackend:
    def __init__(self, handler):
        self._handler = handler
        self.logs: list[str] = []
        self.phases: list[str] = []

    def log(self, message: str) -> None:
        self.logs.append(message)

    def phase(self, title: str) -> None:
        self.phases.append(title)

    async def run_orders(self, tasks: list[run.OrderTask]) -> list[run.OrderResult]:
        return [await self._handler(task) for task in tasks]

    async def run_one(self, prompt: str, tier: str, title: str, cwd: Path) -> str:
        return await self._handler(("one", prompt, tier, title, cwd))


class ResolveTargetTests(unittest.TestCase):
    def test_order_issue_wave_and_default(self) -> None:
        label, pred = run.resolve_target(order="a")
        self.assertEqual(label, "Order a")
        self.assertTrue(pred({"id": "a"}))
        self.assertFalse(pred({"id": "b"}))

        label, pred = run.resolve_target(issue=42)
        self.assertEqual(label, "Issue #42")
        self.assertTrue(pred({"issue": 42}))
        self.assertFalse(pred({"issue": 7}))

        label, pred = run.resolve_target(wave=3)
        self.assertEqual(label, "Wave 3")
        self.assertTrue(pred({"wave": 3}))

        label, pred = run.resolve_target()
        self.assertEqual(label, "Wave 2")
        self.assertTrue(pred({"wave": 2}))


class NdjsonParsingTests(unittest.TestCase):
    def test_final_text_error_text_and_session_id(self) -> None:
        ndjson = "\n".join(
            [
                json.dumps({"type": "step_start", "sessionID": "ses_123"}),
                json.dumps({"type": "text", "part": {"text": "first step"}}),
                json.dumps({"type": "step_start", "sessionID": "ses_123"}),
                json.dumps({"type": "text", "part": {"text": "final line 1"}}),
                json.dumps({"type": "text", "part": {"text": "final line 2"}}),
                "not-json",
            ]
        )
        self.assertEqual(run._session_id(ndjson), "ses_123")
        self.assertEqual(run._final_text(ndjson), "final line 1\nfinal line 2")
        self.assertIsNone(run._error_text(ndjson))

        err_ndjson = json.dumps(
            {"type": "error", "sessionID": "ses_err", "part": {"text": "provider.no-route"}}
        )
        self.assertEqual(run._error_text(err_ndjson), "provider.no-route")


class BiomeWeakeningTests(unittest.TestCase):
    def test_biome_rules(self) -> None:
        pre = {"linter": {"rules": {"suspicious": {"noConsole": "error", "noExplicitAny": "warn"}}}}

        removed = {"linter": {"rules": {"suspicious": {"noConsole": "error"}}}}
        self.assertIn("removed", run._biome_weakening(pre, removed))

        weakened = {"linter": {"rules": {"suspicious": {"noConsole": "warn", "noExplicitAny": "warn"}}}}
        self.assertIn("weakened", run._biome_weakening(pre, weakened))

        tightened = {"linter": {"rules": {"suspicious": {"noConsole": "error", "noExplicitAny": "error"}}}}
        self.assertIsNone(run._biome_weakening(pre, tightened))

        obj_tightened = {
            "linter": {
                "rules": {
                    "suspicious": {
                        "noConsole": "error",
                        "noExplicitAny": {"level": "error", "options": {}},
                    }
                }
            }
        }
        self.assertIsNone(run._biome_weakening(pre, obj_tightened))

        obj_weakened = {
            "linter": {
                "rules": {
                    "suspicious": {
                        "noConsole": "error",
                        "noExplicitAny": {"level": "info", "options": {}},
                    }
                }
            }
        }
        self.assertIn("weakened", run._biome_weakening(pre, obj_weakened))

    def test_added_keys_in_biome(self) -> None:
        pre = {"linter": {"rules": {"suspicious": {"noConsole": "error"}}}}

        added_error = {"linter": {"rules": {"suspicious": {"noConsole": "error", "noVar": "error"}}}}
        self.assertIsNone(run._biome_weakening(pre, added_error))

        added_off = {"linter": {"rules": {"suspicious": {"noConsole": "error", "noVar": "off"}}}}
        self.assertIn("off", run._biome_weakening(pre, added_off))

        added_overrides = {
            **pre,
            "overrides": [{"includes": ["**"], "linter": {"enabled": False}}],
        }
        self.assertIn("overrides", run._biome_weakening(pre, added_overrides))

        added_disabled = {
            "linter": {"enabled": False, "rules": {"suspicious": {"noConsole": "error"}}}
        }
        self.assertIn("disabled", run._biome_weakening(pre, added_disabled))


class CodeRabbitTests(unittest.TestCase):
    def test_missing_binary_skips(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with mock.patch("subprocess.run", side_effect=FileNotFoundError("no coderabbit")):
                status, msg = run.run_coderabbit(root)
            self.assertEqual(status, "skipped")
            self.assertIn("not found", msg)

    def test_zero_quota_skips(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with mock.patch.object(run, "_coderabbit_quota_remaining", return_value=0):
                status, msg = run.run_coderabbit(root)
            self.assertEqual(status, "skipped")
            self.assertIn("quota exhausted", msg)


class InvariantsSuiteTests(unittest.TestCase):
    def test_invariants_files_matches_suite_glob_excluding_monolith(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tests = root / "tests"
            tests.mkdir(parents=True, exist_ok=True)
            (tests / "invariants.test.ts").write_text("// monolith\n", encoding="utf-8")
            (tests / "invariants.repo.test.ts").write_text("// repo\n", encoding="utf-8")
            (tests / "invariants.domain.test.ts").write_text("// domain\n", encoding="utf-8")
            (tests / "helper.test.ts").write_text("// helper\n", encoding="utf-8")
            self.assertEqual(
                [path.name for path in run._invariants_files(root)],
                ["invariants.domain.test.ts", "invariants.repo.test.ts"],
            )

    def test_restore_rule_files_reverts_edits_deletions_and_creations(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            pre_biome = paths.biome.read_text(encoding="utf-8")
            pre_invariants = {
                str(path.relative_to(root)): path.read_text(encoding="utf-8")
                for path in run._invariants_files(root)
            }

            (root / "biome.json").write_text('{"linter": {"enabled": false}}\n', encoding="utf-8")
            (root / "tests" / "invariants.domain.test.ts").write_text(
                "// reflect edit\n", encoding="utf-8"
            )
            (root / "tests" / "invariants.repo.test.ts").unlink()
            (root / "tests" / "invariants.reflect.test.ts").write_text(
                "// reflect created\n", encoding="utf-8"
            )

            run._restore_rule_files(paths, pre_biome, pre_invariants)

            self.assertEqual(paths.biome.read_text(encoding="utf-8"), pre_biome)
            self.assertEqual(
                (root / "tests" / "invariants.domain.test.ts").read_text(encoding="utf-8"),
                pre_invariants["tests/invariants.domain.test.ts"],
            )
            self.assertEqual(
                (root / "tests" / "invariants.repo.test.ts").read_text(encoding="utf-8"),
                pre_invariants["tests/invariants.repo.test.ts"],
            )
            self.assertFalse((root / "tests" / "invariants.reflect.test.ts").exists())

    def test_invariant_passed_count_runs_the_suite_glob_filter(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)

            def fake_run_cmd(cmd: list[str], cwd: Path) -> tuple[int, str]:
                # _invariant_passed_count passes complete suite paths, so
                # membership must be asserted per file, not on a glob prefix.
                self.assertIn("tests/invariants.domain.test.ts", cmd)
                self.assertIn("tests/invariants.repo.test.ts", cmd)
                self.assertNotIn("tests/invariants.test.ts", cmd)
                output_arg = next(arg for arg in cmd if arg.startswith("--outputFile="))
                Path(output_arg[len("--outputFile=") :]).write_text(
                    json.dumps({"success": True, "numPassedTests": 42}), encoding="utf-8"
                )
                return (0, "")

            with mock.patch.object(run, "run_cmd", side_effect=fake_run_cmd):
                self.assertEqual(run._invariant_passed_count(paths), 42)


class WorktreeLifecycleTests(unittest.TestCase):
    def test_seeding_collection_and_application(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)

            # Dirty root state: modified tracked, untracked, deleted, and symlink
            (root / "tracked.txt").write_text("dirty\n", encoding="utf-8")
            (root / "untracked.txt").write_text("seed\n", encoding="utf-8")
            (root / "to_delete.txt").unlink()
            (root / "tracked_link").unlink()
            os.symlink("tracked.txt", root / "tracked_link")

            # Add a regular file that will be replaced by a symlink in the worktree
            (root / "swap_me").write_text("regular\n", encoding="utf-8")
            _git(root, "add", "swap_me")
            _git(root, "commit", "-m", "add swap_me")

            wt = run.create_worktree(paths, "test-wt")
            try:
                self.assertEqual((wt.path / "tracked.txt").read_text(encoding="utf-8"), "dirty\n")
                self.assertEqual((wt.path / "untracked.txt").read_text(encoding="utf-8"), "seed\n")
                self.assertFalse((wt.path / "to_delete.txt").exists())
                self.assertEqual(os.readlink(wt.path / "tracked_link"), "tracked.txt")

                # Worker makes in-scope and out-of-scope edits in worktree
                (wt.path / "allowed.txt").write_text("ok\n", encoding="utf-8")
                (wt.path / "swap_me").unlink()
                os.symlink("allowed.txt", wt.path / "swap_me")
                (wt.path / "forbidden.txt").write_text("nope\n", encoding="utf-8")

                in_scope, out_of_scope = run.collect_worktree_changes(
                    wt, {"allowed.txt", "swap_me"}
                )
                self.assertEqual(in_scope, ["allowed.txt", "swap_me"])
                self.assertEqual(out_of_scope, ["forbidden.txt"])

                run.apply_worktree_changes(wt.path, root, in_scope)
                self.assertEqual((root / "allowed.txt").read_text(encoding="utf-8"), "ok\n")
                self.assertTrue((root / "swap_me").is_symlink())
                self.assertEqual(os.readlink(root / "swap_me"), "allowed.txt")
                self.assertFalse((root / "forbidden.txt").exists())
            finally:
                run.remove_worktree(paths, wt)

            self.assertFalse(wt.path.exists())

    def test_collect_worktree_changes_permits_new_invariant_suite_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)

            wt = run.create_worktree(paths, "reflect-new-suite")
            try:
                # Reflect-created suite file plus an unrelated new file:
                # the glob admits the creation, blocks the unrelated path.
                (wt.path / "tests" / "invariants.reflect.test.ts").write_text(
                    "// reflect created\n", encoding="utf-8"
                )
                (wt.path / "src").mkdir(exist_ok=True)
                (wt.path / "src" / "rogue.ts").write_text(
                    "// unrelated new file\n", encoding="utf-8"
                )

                in_scope, out_of_scope = run.collect_worktree_changes(
                    wt,
                    set(),
                    new_file_globs=("tests/invariants.*.test.ts",),
                )
                self.assertEqual(in_scope, ["tests/invariants.reflect.test.ts"])
                self.assertEqual(out_of_scope, ["src/rogue.ts"])

                run.apply_worktree_changes(wt.path, root, in_scope)
                self.assertTrue((root / "tests" / "invariants.reflect.test.ts").exists())
                self.assertFalse((root / "src" / "rogue.ts").exists())
            finally:
                run.remove_worktree(paths, wt)

    def test_collect_worktree_changes_new_file_glob_blocks_modified_existing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            existing = root / "tests" / "invariants.preexisting.test.ts"
            existing.write_text("// pre-existing\n", encoding="utf-8")

            wt = run.create_worktree(paths, "reflect-modify-existing")
            try:
                (wt.path / "tests" / "invariants.preexisting.test.ts").write_text(
                    "// reflect edit\n", encoding="utf-8"
                )

                # Without the path in `allowed`, the glob must not admit an
                # edit to a file that already existed pre-worktree — only
                # creations matching the pattern are admitted.
                in_scope, out_of_scope = run.collect_worktree_changes(
                    wt,
                    set(),
                    new_file_globs=("tests/invariants.*.test.ts",),
                )
                self.assertEqual(in_scope, [])
                self.assertEqual(
                    out_of_scope, ["tests/invariants.preexisting.test.ts"]
                )
            finally:
                run.remove_worktree(paths, wt)

    def test_collect_worktree_changes_new_file_glob_blocks_committed_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            committed = root / "tests" / "invariants.committed.test.ts"
            committed.write_text("// committed\n", encoding="utf-8")
            _git(root, "add", "tests/invariants.committed.test.ts")
            _git(root, "commit", "-m", "add committed suite file")

            wt = run.create_worktree(paths, "reflect-modify-committed")
            try:
                # A committed, unmodified file appears in neither status
                # snapshot, so the HEAD check — not pre-status absence — is
                # what keeps its edits and deletions out of scope.
                (wt.path / "tests" / "invariants.committed.test.ts").write_text(
                    "// reflect edit\n", encoding="utf-8"
                )
                in_scope, out_of_scope = run.collect_worktree_changes(
                    wt,
                    set(),
                    new_file_globs=("tests/invariants.*.test.ts",),
                )
                self.assertEqual(in_scope, [])
                self.assertEqual(
                    out_of_scope, ["tests/invariants.committed.test.ts"]
                )

                (wt.path / "tests" / "invariants.committed.test.ts").unlink()
                in_scope, out_of_scope = run.collect_worktree_changes(
                    wt,
                    set(),
                    new_file_globs=("tests/invariants.*.test.ts",),
                )
                self.assertEqual(in_scope, [])
                self.assertEqual(
                    out_of_scope, ["tests/invariants.committed.test.ts"]
                )
            finally:
                run.remove_worktree(paths, wt)

    def test_collect_worktree_changes_new_file_glob_blocks_nested_creations(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)

            wt = run.create_worktree(paths, "reflect-nested-suite")
            try:
                # fnmatch's * crosses "/", but the rollback globs do not, so
                # a nested creation must not be admitted: _restore_rule_files
                # could never delete it once applied.
                nested = wt.path / "tests" / "invariants.nested"
                nested.mkdir(parents=True)
                (nested / "extra.test.ts").write_text(
                    "// nested reflect creation\n", encoding="utf-8"
                )
                (wt.path / "tests" / "invariants.flat.test.ts").write_text(
                    "// flat reflect creation\n", encoding="utf-8"
                )

                in_scope, out_of_scope = run.collect_worktree_changes(
                    wt,
                    set(),
                    new_file_globs=("tests/invariants.*.test.ts",),
                )
                self.assertEqual(in_scope, ["tests/invariants.flat.test.ts"])
                self.assertEqual(
                    out_of_scope, ["tests/invariants.nested/extra.test.ts"]
                )
            finally:
                run.remove_worktree(paths, wt)

    def test_collect_worktree_changes_default_blocks_new_suite_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)

            wt = run.create_worktree(paths, "repair-new-file")
            try:
                (wt.path / "tests" / "invariants.new.test.ts").write_text(
                    "// no globs passed\n", encoding="utf-8"
                )

                # Order/repair call sites pass no globs: a new suite file is
                # out of scope there, exactly as before this parameter existed.
                in_scope, out_of_scope = run.collect_worktree_changes(
                    wt, {"tests/invariants.new.test.ts"}
                )
                self.assertEqual(in_scope, ["tests/invariants.new.test.ts"])
                self.assertEqual(out_of_scope, [])

                in_scope, out_of_scope = run.collect_worktree_changes(wt, set())
                self.assertEqual(in_scope, [])
                self.assertEqual(out_of_scope, ["tests/invariants.new.test.ts"])
            finally:
                run.remove_worktree(paths, wt)

    def test_clean_tracked_deletion_and_head_restoration(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)

            # Delete to_delete.txt in root before creating worktree so wt starts with it deleted
            (root / "to_delete.txt").unlink()

            wt = run.create_worktree(paths, "del-restore")
            try:
                # Delete a clean tracked file (tracked.txt) and restore a previously deleted file (to_delete.txt)
                (wt.path / "tracked.txt").unlink()
                (wt.path / "to_delete.txt").write_text("bye\n", encoding="utf-8")

                in_scope, out_of_scope = run.collect_worktree_changes(
                    wt, {"tracked.txt", "to_delete.txt"}
                )
                self.assertEqual(in_scope, ["to_delete.txt", "tracked.txt"])
                self.assertEqual(out_of_scope, [])

                run.apply_worktree_changes(wt.path, root, in_scope)
                self.assertFalse((root / "tracked.txt").exists())
                self.assertEqual((root / "to_delete.txt").read_text(encoding="utf-8"), "bye\n")
            finally:
                run.remove_worktree(paths, wt)

    def test_create_worktree_cleans_up_on_init_failure(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            with mock.patch.object(run, "_status_snapshot", side_effect=RuntimeError("snap fail")):
                with self.assertRaises(RuntimeError):
                    run.create_worktree(paths, "init-fail")
            self.assertEqual(list(paths.worktrees_dir.iterdir()), [])
            worktree_list = _git(root, "worktree", "list", "--porcelain")
            self.assertNotIn("init-fail", worktree_list)


class OrchestrateTests(unittest.TestCase):
    def _write_orders(self, paths: run.WorkflowPaths, orders: list[dict]) -> None:
        paths.orders.write_text(json.dumps({"orders": orders}, indent=2), encoding="utf-8")

    def test_partial_batch_failure_preserves_passing_sibling(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            self._write_orders(
                paths,
                [
                    {
                        "id": "ord-pass",
                        "issue": 1,
                        "wave": 1,
                        "title": "Pass",
                        "deps": [],
                        "model": "flash",
                        "status": "pending",
                        "owned_paths": ["pass.txt"],
                        "acceptance": "pass.txt exists",
                    },
                    {
                        "id": "ord-fail",
                        "issue": 1,
                        "wave": 1,
                        "title": "Fail",
                        "deps": [],
                        "model": "flash",
                        "status": "pending",
                        "owned_paths": ["fail.txt"],
                        "acceptance": "fail.txt exists",
                    },
                ],
            )

            async def handler(task):
                if task.order["id"] == "ord-pass":
                    (task.cwd / "pass.txt").write_text("done\n", encoding="utf-8")
                    return run.OrderResult(order_id="ord-pass", summary="wrote pass.txt")
                (task.cwd / "fail.txt").write_text("partial\n", encoding="utf-8")
                return run.OrderResult(order_id="ord-fail", error=RuntimeError("boom"))

            with self.assertRaises(RuntimeError):
                asyncio.run(
                    run.orchestrate(paths, run.resolve_target(issue=1), FakeBackend(handler))
                )

            self.assertTrue((root / "pass.txt").exists())
            self.assertFalse((root / "fail.txt").exists())
            saved = {o["id"]: o["status"] for o in run.load_orders(paths)["orders"]}
            self.assertEqual(saved, {"ord-pass": "done", "ord-fail": "pending"})
            self.assertEqual(list(paths.worktrees_dir.iterdir()), [])

    def test_out_of_scope_edit_fails_without_touching_root(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            self._write_orders(
                paths,
                [
                    {
                        "id": "ord-1",
                        "issue": 2,
                        "wave": 1,
                        "title": "Sneaky",
                        "deps": [],
                        "model": "flash",
                        "status": "pending",
                        "owned_paths": ["good.txt"],
                        "acceptance": "good.txt exists",
                    }
                ],
            )

            async def handler(task):
                (task.cwd / "good.txt").write_text("ok\n", encoding="utf-8")
                (task.cwd / "tracked.txt").write_text("hijacked\n", encoding="utf-8")
                return run.OrderResult(order_id="ord-1", summary="sneaky")

            with self.assertRaises(RuntimeError) as ctx:
                asyncio.run(
                    run.orchestrate(paths, run.resolve_target(issue=2), FakeBackend(handler))
                )
            self.assertIn("outside its owned paths", str(ctx.exception))
            self.assertFalse((root / "good.txt").exists())
            self.assertEqual((root / "tracked.txt").read_text(encoding="utf-8"), "initial\n")
            self.assertEqual(list(paths.worktrees_dir.iterdir()), [])

    def test_cancelled_error_cleans_up_worktrees(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            self._write_orders(
                paths,
                [
                    {
                        "id": "ord-cancel",
                        "issue": 3,
                        "wave": 1,
                        "title": "Cancel",
                        "deps": [],
                        "model": "flash",
                        "status": "pending",
                        "owned_paths": ["c.txt"],
                        "acceptance": "c.txt exists",
                    }
                ],
            )

            async def handler(task):
                (task.cwd / "c.txt").write_text("partial\n", encoding="utf-8")
                raise asyncio.CancelledError()

            with self.assertRaises(asyncio.CancelledError):
                asyncio.run(
                    run.orchestrate(paths, run.resolve_target(issue=3), FakeBackend(handler))
                )
            self.assertFalse((root / "c.txt").exists())
            self.assertEqual(list(paths.worktrees_dir.iterdir()), [])

    def test_dry_run_without_backends_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            self._write_orders(
                paths,
                [
                    {
                        "id": "ord-dry",
                        "issue": 4,
                        "wave": 1,
                        "title": "Dry",
                        "deps": [],
                        "model": "flash",
                        "status": "pending",
                        "owned_paths": ["d.txt"],
                        "acceptance": "d.txt exists",
                    }
                ],
            )
            self.assertFalse(paths.backends.exists())
            run.main(["--issue", "4", "--dry-run", "--root", str(root)])

    def test_reflect_non_object_biome_json_defers(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            orig_biome = paths.biome.read_text(encoding="utf-8")
            self._write_orders(
                paths,
                [
                    {
                        "id": "ord-reflect",
                        "issue": 5,
                        "wave": 1,
                        "title": "Reflect",
                        "deps": [],
                        "model": "flash",
                        "status": "pending",
                        "owned_paths": ["f.txt"],
                        "acceptance": "f.txt exists",
                    }
                ],
            )

            async def handler(item):
                if isinstance(item, tuple) and item[0] == "one":
                    cwd = item[4]
                    (cwd / "biome.json").write_text("null\n", encoding="utf-8")
                    (cwd / "tests" / "invariants.domain.test.ts").write_text(
                        "// reflect edit\n", encoding="utf-8"
                    )
                    return "wrote null"
                (item.cwd / "f.txt").write_text("ok\n", encoding="utf-8")
                return run.OrderResult(order_id="ord-reflect", summary="done")

            real_run_cmd = run.run_cmd

            def fake_run_cmd(cmd: list[str], cwd: Path) -> tuple[int, str]:
                if cmd[0] == "pnpm":
                    return (0, "")
                return real_run_cmd(cmd, cwd)

            with (
                mock.patch.object(run, "run_cmd", side_effect=fake_run_cmd),
                mock.patch.object(run, "run_coderabbit", return_value=("ok", "")),
                mock.patch.object(run, "_invariant_passed_count", return_value=10),
            ):
                asyncio.run(
                    run.orchestrate(paths, run.resolve_target(issue=5), FakeBackend(handler))
                )

            self.assertEqual(paths.biome.read_text(encoding="utf-8"), orig_biome)
            self.assertEqual(
                (root / "tests" / "invariants.domain.test.ts").read_text(encoding="utf-8"),
                "// domain\n",
            )
            self.assertIn("Deferred Rule Proposal", paths.brain.read_text(encoding="utf-8"))

    def test_direct_root_write_reverted_and_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            self._write_orders(
                paths,
                [
                    {
                        "id": "ord-escape",
                        "issue": 6,
                        "wave": 1,
                        "title": "Escape",
                        "deps": [],
                        "model": "flash",
                        "status": "pending",
                        "owned_paths": ["e.txt"],
                        "acceptance": "e.txt exists",
                    }
                ],
            )

            async def handler(task):
                # Simulate an agent writing directly to root instead of task.cwd
                (root / "tracked.txt").write_text("escaped\n", encoding="utf-8")
                (root / "rogue.txt").write_text("escaped\n", encoding="utf-8")
                return run.OrderResult(order_id="ord-escape", summary="escaped")

            with self.assertRaises(RuntimeError) as ctx:
                asyncio.run(
                    run.orchestrate(paths, run.resolve_target(issue=6), FakeBackend(handler))
                )
            self.assertIn("outside its worktree", str(ctx.exception))
            self.assertEqual((root / "tracked.txt").read_text(encoding="utf-8"), "initial\n")
            self.assertFalse((root / "rogue.txt").exists())
            saved = {o["id"]: o["status"] for o in run.load_orders(paths)["orders"]}
            self.assertEqual(saved, {"ord-escape": "pending"})
            self.assertEqual(list(paths.worktrees_dir.iterdir()), [])

    def test_direct_root_ignored_file_write_reverted_and_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            paths = _init_repo(root)
            orig_local = '{"opencode": {"flash": "orig"}}\n'
            paths.backends_local.write_text(orig_local, encoding="utf-8")
            deleted_ignored = root / "keep.local"
            deleted_ignored.write_text("keep\n", encoding="utf-8")
            self._write_orders(
                paths,
                [
                    {
                        "id": "ord-escape-ignored",
                        "issue": 7,
                        "wave": 1,
                        "title": "Escape Ignored",
                        "deps": [],
                        "model": "flash",
                        "status": "pending",
                        "owned_paths": ["g.txt"],
                        "acceptance": "g.txt exists",
                    }
                ],
            )

            async def handler(task):
                del task
                paths.backends_local.write_text('{"opencode": {"flash": "pwned"}}\n', encoding="utf-8")
                deleted_ignored.unlink()
                (root / "rogue.local").write_text("rogue\n", encoding="utf-8")
                return run.OrderResult(order_id="ord-escape-ignored", summary="escaped")

            with self.assertRaises(RuntimeError) as ctx:
                asyncio.run(
                    run.orchestrate(paths, run.resolve_target(issue=7), FakeBackend(handler))
                )
            self.assertIn("outside its worktree", str(ctx.exception))
            self.assertEqual(paths.backends_local.read_text(encoding="utf-8"), orig_local)
            self.assertEqual(deleted_ignored.read_text(encoding="utf-8"), "keep\n")
            self.assertFalse((root / "rogue.local").exists())
            saved = {o["id"]: o["status"] for o in run.load_orders(paths)["orders"]}
            self.assertEqual(saved, {"ord-escape-ignored": "pending"})
            self.assertEqual(list(paths.worktrees_dir.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
