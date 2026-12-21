"""Harness-agnostic .workflow orchestrator.

Runs the declarative order DAG in .workflow/orders.json through a fixed
pipeline: Execute DAG -> Quality & Bounded Repair (pnpm check + CodeRabbit,
up to 2 repairs) -> Additive Reflect (pro tier, auto-revert on breakage),
stopping uncommitted for human diff review.

Each worker (order, repair, or Reflect) executes in an isolated git worktree
under .workflow/.worktrees/ seeded with the root's dirty/untracked state. Only
changes within that call's allowed paths are applied back to the project root.

Two agent backends share this single pipeline:

- OpencodeBackend (CLI): `python3 .workflow/run.py --issue N` spawns each
  order agent as a headless `opencode run` session. Tier -> model mapping
  lives in .workflow/backends.json, overlaid by the gitignored
  .workflow/backends.local.json when present.
- InjectedBackend (Antigravity): .workflow/antigravity.py is executed by the
  Antigravity Script tool with `agent`/`parallel`/`phase`/`log`/`args`
  injected; that binding forwards the injected globals to this module.
"""

import argparse
import asyncio
import fnmatch
import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

AGENT_TIMEOUT_SECONDS = 3600
CODERABBIT_TIMEOUT_SECONDS = 600
CODERABBIT_PROBE_TIMEOUT_SECONDS = 60
MAX_PARALLEL_ORDERS = 4
MAX_REPAIRS = 2

FileState = tuple[str, bytes] | tuple[str, str] | None


@dataclass(frozen=True)
class WorkflowPaths:
    root: Path
    workflow_dir: Path
    orders: Path
    brain: Path
    biome: Path
    backends: Path
    backends_local: Path
    worktrees_dir: Path

    @classmethod
    def from_root(cls, root: Path) -> "WorkflowPaths":
        resolved = root.resolve()
        workflow_dir = resolved / ".workflow"
        return cls(
            root=resolved,
            workflow_dir=workflow_dir,
            orders=workflow_dir / "orders.json",
            brain=workflow_dir / "brain.md",
            biome=resolved / "biome.json",
            backends=workflow_dir / "backends.json",
            backends_local=workflow_dir / "backends.local.json",
            worktrees_dir=workflow_dir / ".worktrees",
        )


@dataclass(frozen=True)
class Worktree:
    path: Path
    pre_status: dict[str, FileState]


@dataclass(frozen=True)
class OrderTask:
    order: dict
    prompt: str
    cwd: Path


@dataclass(frozen=True)
class OrderResult:
    order_id: str
    summary: str | None = None
    error: Exception | None = None


def run_cmd(cmd: list[str], cwd: Path) -> tuple[int, str]:
    proc = subprocess.run(
        cmd,
        cwd=cwd,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        check=False,
    )
    return proc.returncode, proc.stdout.strip()


def load_orders(paths: WorkflowPaths) -> dict:
    if not paths.orders.exists():
        raise FileNotFoundError(
            f"Missing {paths.orders}. .workflow/orders.json is gitignored local runtime state; "
            "author the current issue's orders there before running .workflow/run.py."
        )
    return json.loads(paths.orders.read_text(encoding="utf-8"))


def save_orders(paths: WorkflowPaths, data: dict) -> None:
    paths.orders.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def load_opencode_models(paths: WorkflowPaths) -> dict[str, str]:
    """flash/pro tier -> OpenCode model id, with local overrides."""
    if not paths.backends.exists():
        raise FileNotFoundError(
            f"Missing {paths.backends}; it maps the flash/pro tiers to OpenCode models."
        )
    models = json.loads(paths.backends.read_text(encoding="utf-8"))["opencode"]
    if paths.backends_local.exists():
        local = json.loads(paths.backends_local.read_text(encoding="utf-8"))
        models.update(local.get("opencode", {}))
    return models


# (run label, order predicate)
Target = tuple[str, Callable[[dict], bool]]


def resolve_target(
    order: str | None = None, issue: int | None = None, wave: int | None = None
) -> Target:
    if order is not None:
        target_id = str(order)
        return f"Order {target_id}", (lambda o: o.get("id") == target_id)
    if issue is not None:
        target_issue = int(issue)
        return f"Issue #{target_issue}", (lambda o: o.get("issue") == target_issue)
    target_wave = int(wave if wave is not None else 2)
    return f"Wave {target_wave}", (lambda o: o.get("wave") == target_wave)


def build_order_prompt(order: dict, brain_text: str, project_root: Path) -> str:
    owned = ", ".join(order["owned_paths"])
    details = order.get("details", "")
    details_block = f"Implementation spec:\n{details}\n\n" if details else ""
    return (
        f"Execute order {order['id']}: {order['title']}\n\n"
        f"Project root: {project_root}\n"
        f"Owned paths (ONLY create/edit these files under Project root): {owned}\n"
        f"Acceptance criteria: {order['acceptance']}\n\n"
        f"{details_block}"
        "Constraints:\n"
        "- Follow tsconfig strict rules, Biome rules (no any, no console, type-only imports, a11y), and existing types in src/types/wardrobe.ts.\n"
        "- Do NOT edit files outside your owned paths.\n"
        "- Do NOT run git commit or git push.\n\n"
        f"Project judgment notes (.workflow/brain.md):\n{brain_text}\n\n"
        "When finished, reply with a short summary of files changed."
    )


SKIP_TOKENS = (
    "rate limit",
    "limit exceeded",
    "auth",
    "login",
    "network",
    "unknown revision",
    "getbranchinfo",
    "quota",
    "429",
    "throttl",
    "capacity",
)


def _coderabbit_quota_remaining(root: Path) -> int | None:
    """Best-effort read of the rolling included-review quota; None when unknown."""
    try:
        proc = subprocess.run(
            ["coderabbit", "usage"],
            cwd=root,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            check=False,
            timeout=CODERABBIT_PROBE_TIMEOUT_SECONDS,
        )
    except (subprocess.TimeoutExpired, FileNotFoundError):
        return None
    match = re.search(r"Remaining\s*:\s*(\d+)", proc.stdout)
    if proc.returncode != 0 or match is None:
        return None
    return int(match.group(1))


def run_coderabbit(root: Path) -> tuple[str, str]:
    """Return (status, output) where status is 'ok', 'findings', or 'skipped'."""
    quota = _coderabbit_quota_remaining(root)
    if quota == 0:
        return (
            "skipped",
            "CodeRabbit included-review quota exhausted for this rolling window; "
            "skipping the gate review.",
        )
    try:
        proc = subprocess.run(
            [
                "coderabbit",
                "review",
                "--uncommitted",
                "--include-untracked",
                "--agent",
                "--gate",
                "major",
            ],
            cwd=root,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            check=False,
            timeout=CODERABBIT_TIMEOUT_SECONDS,
        )
    except FileNotFoundError:
        return "skipped", "coderabbit CLI not found on PATH; skipping."
    except subprocess.TimeoutExpired:
        return (
            "skipped",
            f"coderabbit review produced no output within {CODERABBIT_TIMEOUT_SECONDS}s "
            "(throttle or outage); skipping.",
        )
    code, out = proc.returncode, proc.stdout.strip()
    if code == 0:
        return "ok", out
    if code == 2:
        return "findings", out
    lowered = out.lower()
    if not out or any(tok in lowered for tok in SKIP_TOKENS):
        return "skipped", out or "(coderabbit produced no output)"
    return "findings", out


def _prompt_dir() -> Path:
    base = Path("/tmp/opencode")
    try:
        base.mkdir(parents=True, exist_ok=True)
        return base
    except OSError:
        return Path(tempfile.gettempdir())


def _slug(title: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "-", title).strip("-") or "order"


def _events(jsonl: str):
    for line in jsonl.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            yield json.loads(line)
        except json.JSONDecodeError:
            continue


def _final_text(jsonl: str) -> str:
    """Last assistant step's text from `opencode run --format json` NDJSON."""
    step_texts: list[str] = []
    all_texts: list[str] = []
    for event in _events(jsonl):
        part = event.get("part") or {}
        if event.get("type") == "step_start":
            step_texts = []
        elif event.get("type") == "text" and isinstance(part.get("text"), str):
            step_texts.append(part["text"])
            all_texts.append(part["text"])
    return "\n".join(step_texts or all_texts).strip()


def _session_id(jsonl: str) -> str | None:
    for event in _events(jsonl):
        sid = event.get("sessionID")
        if sid:
            return sid
    return None


def _error_text(jsonl: str) -> str | None:
    """First `type: "error"` event's message, if the stream contains one."""
    for event in _events(jsonl):
        if event.get("type") == "error":
            part = event.get("part") or {}
            text = part.get("text") if isinstance(part, dict) else None
            return str(text) if text else json.dumps(part)[:500]
    return None


_FINISH_SUFFIX = (
    "\n\nWhen finished, call the finish tool with a short summary of files changed."
)


class InjectedBackend:
    """Antigravity Script mode: drives the harness-injected agent primitives."""

    def __init__(self, injected: dict):
        self._injected = injected

    def log(self, message: str) -> None:
        self._injected["log"](message)

    def phase(self, title: str) -> None:
        self._injected["phase"](title)

    async def run_orders(self, tasks: list[OrderTask]) -> list[OrderResult]:
        async def _run(task: OrderTask) -> OrderResult:
            order_id = task.order["id"]
            try:
                summary = await self._injected["agent"](
                    task.prompt + _FINISH_SUFFIX,
                    schema={"type": "string"},
                    role=order_id,
                    workspace="inherit",
                    model=task.order.get("model", "flash"),
                )
                return OrderResult(order_id=order_id, summary=summary)
            except Exception as exc:
                return OrderResult(order_id=order_id, error=exc)

        results = await self._injected["parallel"](tasks, _run)
        return list(results)

    async def run_one(self, prompt: str, tier: str, title: str, cwd: Path) -> str:
        del cwd  # prompt already specifies Project root
        return await self._injected["agent"](
            prompt + _FINISH_SUFFIX,
            schema={"type": "string"},
            role=title,
            workspace="inherit",
            model=tier,
        )


class OpencodeBackend:
    """CLI mode: spawns each agent as a headless `opencode run` session."""

    def __init__(self, paths: WorkflowPaths, models: dict[str, str]):
        self._paths = paths
        self._models = models

    def log(self, message: str) -> None:
        print(message, flush=True)

    def phase(self, title: str) -> None:
        print(f"== {title} ==", flush=True)

    def _model_for(self, tier: str) -> str:
        if tier not in self._models:
            raise RuntimeError(
                f"No OpenCode model mapped for tier '{tier}'. "
                f"Add it under 'opencode' in {self._paths.backends} "
                "(or the gitignored backends.local.json override)."
            )
        return self._models[tier]

    def _invoke(self, prompt: str, tier: str, title: str, cwd: Path) -> str:
        model = self._model_for(tier)
        # Unique file per invocation: parallel orders can share a slug
        # (e.g. "task/a" and "task:a"), so a deterministic name would let one
        # worker overwrite the prompt before another reads it.
        fd, raw_prompt_path = tempfile.mkstemp(
            prefix=f"{_slug(title)}-", suffix="-prompt.md", dir=_prompt_dir()
        )
        prompt_path = Path(raw_prompt_path)
        with os.fdopen(fd, "w", encoding="utf-8") as prompt_file:
            prompt_file.write(prompt)
        cmd = [
            "opencode",
            "run",
            "--format",
            "json",
            "--auto",
            "--archived",
            "--title",
            title,
            "--model",
            model,
            "--file",
            str(prompt_path),
            "Execute the task described in the attached file.",
        ]
        self.log(f"Spawning opencode session for {title} (tier {tier} -> {model})")
        try:
            proc = subprocess.run(
                cmd,
                cwd=cwd,
                text=True,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=AGENT_TIMEOUT_SECONDS,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            partial = exc.stdout or ""
            if isinstance(partial, bytes):
                partial = partial.decode(errors="replace")
            sid = _session_id(partial)
            note = (
                f" (opencode session {sid} may still be running server-side; inspect it)"
                if sid
                else ""
            )
            raise RuntimeError(
                f"opencode run timed out for {title} after {AGENT_TIMEOUT_SECONDS}s{note}"
            ) from exc
        finally:
            prompt_path.unlink(missing_ok=True)
        if proc.returncode != 0:
            raise RuntimeError(
                f"opencode run failed for {title} (exit {proc.returncode}):\n"
                f"{(proc.stderr or proc.stdout)[-2000:]}"
            )
        sid = _session_id(proc.stdout)
        if sid:
            self.log(f"{title}: opencode session {sid}")
        error = _error_text(proc.stdout)
        if error:
            raise RuntimeError(
                f"opencode run for {title} failed (exit 0 with error event): {error[:1000]}"
            )
        summary = _final_text(proc.stdout)
        if not summary:
            raise RuntimeError(
                f"opencode run for {title} produced no assistant text; treating as failure."
            )
        return summary

    async def run_orders(self, tasks: list[OrderTask]) -> list[OrderResult]:
        with ThreadPoolExecutor(max_workers=min(MAX_PARALLEL_ORDERS, len(tasks))) as pool:
            futures = [
                (
                    task.order["id"],
                    pool.submit(
                        self._invoke,
                        task.prompt,
                        task.order.get("model", "flash"),
                        task.order["id"],
                        task.cwd,
                    ),
                )
                for task in tasks
            ]
            results: list[OrderResult] = []
            for order_id, future in futures:
                try:
                    results.append(OrderResult(order_id=order_id, summary=future.result()))
                except Exception as exc:
                    results.append(OrderResult(order_id=order_id, error=exc))
        return results

    async def run_one(self, prompt: str, tier: str, title: str, cwd: Path) -> str:
        return self._invoke(prompt, tier, title, cwd)


def _dry_run(
    paths: WorkflowPaths, run_label: str, matched_orders: list[dict], all_orders: list[dict]
) -> None:
    """Resolve the DAG and print planned invocations; spawn nothing, save nothing."""
    print(
        f"== {run_label}: Dry run (no agents spawned, orders.json untouched) ==",
        flush=True,
    )
    by_id = {order["id"]: order for order in all_orders}
    models: dict[str, str] = {}
    try:
        models = load_opencode_models(paths)
    except (FileNotFoundError, KeyError, json.JSONDecodeError):
        pass
    done = {order["id"] for order in all_orders if order["status"] == "done"}
    remaining = {order["id"] for order in matched_orders if order["status"] != "done"}
    for order in matched_orders:
        if order["status"] == "done":
            print(f"Done: {order['id']} (already complete, skipping)", flush=True)
    wave_no = 1
    while remaining:
        ready_ids = [
            order_id
            for order_id in remaining
            if all(dep in done for dep in by_id[order_id]["deps"])
        ]
        if not ready_ids:
            blocked = "; ".join(
                f"{order_id} (unmet deps: "
                f"{[dep for dep in by_id[order_id]['deps'] if dep not in done]})"
                for order_id in sorted(remaining)
            )
            raise RuntimeError(f"{run_label} dry run has blocked unfinished orders: {blocked}")
        for order_id in ready_ids:
            order = by_id[order_id]
            tier = order.get("model", "flash")
            print(
                f"Wave {wave_no}: {order_id} [tier {tier} -> {models.get(tier, tier)}] "
                f"'{order['title']}' owned_paths={order['owned_paths']}",
                flush=True,
            )
        done.update(ready_ids)
        remaining.difference_update(ready_ids)
        wave_no += 1
    print("Dry run OK.", flush=True)


def _porcelain_paths(z_output: str) -> list[str]:
    """Parse `git status --porcelain -z` records into repo-relative paths."""
    paths: list[str] = []
    records = z_output.split("\0")
    index = 0
    while index < len(records):
        record = records[index]
        index += 1
        if len(record) < 4:
            continue
        status, path = record[:2], record[3:]
        if status[0] in ("R", "C") and index < len(records):
            paths.append(records[index])
            index += 1
        if path:
            paths.append(path)
    return paths


def _file_state(path: Path) -> FileState:
    """Content of a path, its symlink target, or None when it does not exist."""
    try:
        if path.is_symlink():
            return ("link", os.readlink(path))
        if path.is_file():
            return ("file", path.read_bytes())
        return None
    except OSError:
        return None


def _status_snapshot(cwd: Path, *, include_ignored: bool = False) -> dict[str, FileState]:
    """Snapshot of dirty/untracked (and optionally ignored) paths in `cwd`."""
    cmd = ["git", "status", "--porcelain", "-z", "--untracked-files=all"]
    if include_ignored:
        cmd.append("--ignored=matching")
    status = subprocess.run(
        cmd,
        cwd=cwd,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if status.returncode != 0:
        raise RuntimeError(f"git status failed in {cwd}: {status.stderr.strip()}")
    return {
        path: _file_state(cwd / path)
        for path in _porcelain_paths(status.stdout)
        if not path.endswith("/")
        and not path.startswith(".workflow/.worktrees/")
        and not path.startswith(".workflow/__pycache__/")
    }


_CLEAN = object()


def _head_file_paths(cwd: Path) -> set[str]:
    """Paths tracked in the HEAD commit of `cwd`."""
    code, out = run_cmd(
        ["git", "ls-tree", "-r", "--name-only", "-z", "HEAD"],
        cwd,
    )
    if code != 0:
        raise RuntimeError(f"git ls-tree failed in {cwd}: {out.strip()}")
    return {path for path in out.split("\0") if path}


def _cleanup_worktree_path(root: Path, wt_path: Path) -> None:
    """Remove a worktree directory and its git registration."""
    wt_node_modules = wt_path / "node_modules"
    if wt_node_modules.is_symlink():
        wt_node_modules.unlink()
    run_cmd(["git", "worktree", "remove", "--force", str(wt_path)], root)
    if wt_path.exists():
        shutil.rmtree(wt_path, ignore_errors=True)
        run_cmd(["git", "worktree", "prune"], root)


def create_worktree(paths: WorkflowPaths, label: str) -> Worktree:
    """Create a detached git worktree seeded with root's dirty/untracked state."""
    paths.worktrees_dir.mkdir(parents=True, exist_ok=True)
    wt_path = paths.worktrees_dir / f"{_slug(label)}-{secrets.token_hex(4)}"
    code, out = run_cmd(
        ["git", "worktree", "add", "--detach", str(wt_path), "HEAD"],
        paths.root,
    )
    if code != 0:
        raise RuntimeError(f"git worktree add failed for {label}: {out}")

    try:
        root_dirty = _status_snapshot(paths.root)
        for rel, state in root_dirty.items():
            src = paths.root / rel
            dst = wt_path / rel
            if state is None and not src.exists() and not src.is_symlink():
                dst.unlink(missing_ok=True)
            elif isinstance(state, tuple) and state[0] == "link":
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.unlink(missing_ok=True)
                os.symlink(state[1], dst)
            elif isinstance(state, tuple) and state[0] == "file":
                dst.parent.mkdir(parents=True, exist_ok=True)
                if dst.is_symlink():
                    dst.unlink()
                dst.write_bytes(state[1])
                os.chmod(dst, src.stat().st_mode)

        root_node_modules = paths.root / "node_modules"
        wt_node_modules = wt_path / "node_modules"
        if root_node_modules.exists() and not wt_node_modules.exists():
            os.symlink(root_node_modules, wt_node_modules)

        pre_status = _status_snapshot(wt_path)

        return Worktree(path=wt_path, pre_status=pre_status)
    except BaseException:
        _cleanup_worktree_path(paths.root, wt_path)
        raise


def remove_worktree(paths: WorkflowPaths, wt: Worktree) -> None:
    """Remove a worktree cleanly, including any shared node_modules symlink."""
    _cleanup_worktree_path(paths.root, wt.path)


def collect_worktree_changes(
    wt: Worktree,
    allowed: set[str],
    new_file_globs: tuple[str, ...] = (),
) -> tuple[list[str], list[str]]:
    """Return (in_scope_paths, out_of_scope_paths) changed inside `wt`.

    Paths in `allowed` are always in scope. A changed path counts as newly
    created by the worker — and is admitted when it matches any
    `new_file_globs` pattern — only if it was absent from the worktree's
    pre-status, still exists, and is not tracked in HEAD: a committed,
    unmodified file appears in neither status snapshot, so the HEAD check
    keeps existing files closed to modification. Globs additionally must
    match the path's nesting depth, because fnmatch's `*` crosses `/` while
    the rollback globs (e.g. `_invariants_files`) do not.
    """
    post_status = _status_snapshot(wt.path)
    allowed_norm = {Path(p).as_posix() for p in allowed}
    changed = sorted(
        p
        for p in set(wt.pre_status) | set(post_status)
        if wt.pre_status.get(p, _CLEAN) != post_status.get(p, _CLEAN)
    )

    head_paths: set[str] | None = None

    def _head_paths() -> set[str]:
        nonlocal head_paths
        if head_paths is None:
            head_paths = _head_file_paths(wt.path)
        return head_paths

    def _matching_globs(path: str) -> tuple[str, ...]:
        return tuple(
            glob
            for glob in new_file_globs
            if fnmatch.fnmatch(path, glob)
            and path.count("/") == glob.count("/")
        )

    def _admit_new_file(path: str) -> bool:
        return (
            not wt.pre_status.get(path)
            and bool(_matching_globs(path))
            and path not in _head_paths()
        )

    in_scope = [p for p in changed if p in allowed_norm or _admit_new_file(p)]
    out_of_scope = [
        p for p in changed if p not in allowed_norm and not _admit_new_file(p)
    ]
    return in_scope, out_of_scope


def _restore_root_escape(
    root: Path, pre_root: dict[str, FileState], label: str
) -> list[str]:
    """Detect and revert any direct writes to `root` made outside a worktree."""
    del label
    post_root = _status_snapshot(root, include_ignored=True)
    escaped = sorted(
        p
        for p in set(pre_root) | set(post_root)
        if pre_root.get(p, _CLEAN) != post_root.get(p, _CLEAN)
    )
    for rel in escaped:
        target = root / rel
        orig = pre_root.get(rel, _CLEAN)
        if target.is_symlink():
            target.unlink()
        if orig is _CLEAN:
            tracked = run_cmd(
                ["git", "--literal-pathspecs", "cat-file", "-e", f"HEAD:{rel}"],
                root,
            )
            if tracked[0] == 0:
                run_cmd(
                    ["git", "--literal-pathspecs", "checkout", "HEAD", "--", rel],
                    root,
                )
            else:
                target.unlink(missing_ok=True)
        elif orig is None:
            target.unlink(missing_ok=True)
        elif isinstance(orig, tuple) and orig[0] == "link":
            target.parent.mkdir(parents=True, exist_ok=True)
            target.unlink(missing_ok=True)
            os.symlink(orig[1], target)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(orig[1])
    return escaped


def apply_worktree_changes(
    wt_path: Path, root: Path, rel_paths: list[str]
) -> None:
    """Copy `rel_paths` (creates, edits, symlinks, deletions) from worktree to root."""
    for rel in rel_paths:
        src = wt_path / rel
        dst = root / rel
        if src.is_symlink():
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.unlink(missing_ok=True)
            os.symlink(os.readlink(src), dst)
        elif src.is_file():
            dst.parent.mkdir(parents=True, exist_ok=True)
            if dst.is_symlink():
                dst.unlink()
            dst.write_bytes(src.read_bytes())
            os.chmod(dst, src.stat().st_mode)
        else:
            dst.unlink(missing_ok=True)


_SEVERITY_RANK = {"off": 0, "info": 1, "warn": 2, "error": 3}


def _check_added_biome_value(value, entry: str, key: str = "") -> str | None:
    if key == "overrides":
        return f"biome overrides added: {entry}"
    if key == "enabled" and value is False:
        return f"biome feature disabled: {entry}"
    if value == "off":
        return f"biome rule added as off: {entry}"
    if isinstance(value, dict):
        if value.get("level") == "off":
            return f"biome rule added as off: {entry}"
        for k, v in value.items():
            problem = _check_added_biome_value(v, f"{entry}.{k}", k)
            if problem:
                return problem
    elif isinstance(value, list):
        if key == "includes" and any(isinstance(x, str) and x.startswith("!") for x in value):
            return f"biome exclusion added: {entry}"
        for idx, item in enumerate(value):
            if isinstance(item, dict):
                problem = _check_added_biome_value(item, f"{entry}[{idx}]")
                if problem:
                    return problem
    return None


def _biome_weakening(pre: dict, post: dict, path: str = "") -> str | None:
    for key, pre_value in pre.items():
        if key == "$schema":
            continue
        entry = f"{path}{key}"
        if key not in post:
            return f"biome rule removed: {entry}"
        post_value = post[key]
        if isinstance(pre_value, dict) and isinstance(post_value, dict):
            problem = _biome_weakening(pre_value, post_value, f"{entry}.")
            if problem:
                return problem
        elif (
            isinstance(pre_value, str)
            and pre_value in _SEVERITY_RANK
            and isinstance(post_value, str)
            and post_value in _SEVERITY_RANK
        ):
            if _SEVERITY_RANK[post_value] < _SEVERITY_RANK[pre_value]:
                return f"biome rule weakened: {entry} ({pre_value} -> {post_value})"
        elif (
            isinstance(pre_value, str)
            and pre_value in _SEVERITY_RANK
            and isinstance(post_value, dict)
            and isinstance(post_value.get("level"), str)
            and post_value["level"] in _SEVERITY_RANK
        ):
            post_level = post_value["level"]
            if _SEVERITY_RANK[post_level] < _SEVERITY_RANK[pre_value]:
                return f"biome rule weakened: {entry} ({pre_value} -> {post_level})"
        elif pre_value != post_value:
            return f"biome setting changed: {entry} ({pre_value!r} -> {post_value!r})"
    for key, post_value in post.items():
        if key == "$schema" or key in pre:
            continue
        problem = _check_added_biome_value(post_value, f"{path}{key}", key)
        if problem:
            return problem
    return None


def _invariants_files(root: Path) -> list[Path]:
    """Every file in the tests/invariants.*.test.ts suite, sorted."""
    return sorted(root.glob("tests/invariants.*.test.ts"))


def _invariant_passed_count(paths: WorkflowPaths) -> int | None:
    """Run Vitest on the tests/invariants.*.test.ts suite and return numPassedTests if successful."""
    files = _invariants_files(paths.root)
    if not files:
        return None
    fd, raw_path = tempfile.mkstemp(prefix="vitest-inv-", suffix=".json")
    os.close(fd)
    report_path = Path(raw_path)
    try:
        code, _ = run_cmd(
            [
                "pnpm",
                "exec",
                "vitest",
                "run",
                # Derive filters from the discovered suite files so a retained
                # tests/invariants.test.ts monolith is never counted.
                *[str(path.relative_to(paths.root)) for path in files],
                "--reporter=json",
                f"--outputFile={report_path}",
            ],
            paths.root,
        )
        if code != 0 or not report_path.exists():
            return None
        data = json.loads(report_path.read_text(encoding="utf-8"))
        if not data.get("success"):
            return None
        passed = data.get("numPassedTests")
        return int(passed) if isinstance(passed, int) else None
    except (OSError, json.JSONDecodeError, ValueError):
        return None
    finally:
        report_path.unlink(missing_ok=True)


def _restore_rule_files(
    paths: WorkflowPaths, pre_biome: str, pre_invariants: dict[str, str]
) -> None:
    """Revert rule files to their pre-Reflect state.

    Restores biome.json plus every snapshotted suite file, and deletes any
    tests/invariants.*.test.ts file that was not in the snapshot, so
    Reflect-created suite files are reverted too.
    """
    paths.biome.write_text(pre_biome, encoding="utf-8")
    for rel, content in pre_invariants.items():
        (paths.root / rel).write_text(content, encoding="utf-8")
    for path in _invariants_files(paths.root):
        if str(path.relative_to(paths.root)) not in pre_invariants:
            path.unlink()


def _finding_files(coderabbit_output: str) -> set[str]:
    """Files referenced by `type: "finding"` events in CodeRabbit agent output."""
    files: set[str] = set()
    for line in coderabbit_output.splitlines():
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if event.get("type") == "finding" and event.get("fileName"):
            files.add(event["fileName"])
    return files


async def orchestrate(
    paths: WorkflowPaths, target: Target, backend, dry_run: bool = False
) -> None:
    run_label, matches = target

    orders_doc = load_orders(paths)
    orders = orders_doc["orders"]
    matched_orders = [o for o in orders if matches(o)]
    if not matched_orders:
        raise ValueError(f"No orders matched {run_label}")

    brain_text = paths.brain.read_text(encoding="utf-8") if paths.brain.exists() else ""

    if dry_run:
        _dry_run(paths, run_label, matched_orders, orders)
        return

    backend.phase(f"{run_label}: Execute DAG")
    wave_history: list[str] = []

    while True:
        done_ids = {o["id"] for o in orders if o["status"] == "done"}
        ready = [
            o
            for o in matched_orders
            if o["status"] != "done" and all(dep in done_ids for dep in o["deps"])
        ]
        if not ready:
            remaining = [o for o in matched_orders if o["status"] != "done"]
            if remaining:
                blocked = "; ".join(
                    f"{o['id']} (unmet deps: {[dep for dep in o['deps'] if dep not in done_ids]})"
                    for o in remaining
                )
                raise RuntimeError(
                    f"{run_label} has blocked unfinished orders: {blocked}"
                )
            break

        backend.log(f"Running sub-wave batch: {[o['id'] for o in ready]}")
        worktrees: list[Worktree] = []
        try:
            for order in ready:
                worktrees.append(create_worktree(paths, order["id"]))

            tasks = [
                OrderTask(
                    order=order,
                    prompt=build_order_prompt(order, brain_text, wt.path),
                    cwd=wt.path,
                )
                for order, wt in zip(ready, worktrees, strict=True)
            ]
            batch_label = f"{run_label} batch {[o['id'] for o in ready]}"
            pre_root = _status_snapshot(paths.root, include_ignored=True)
            try:
                results = await backend.run_orders(tasks)
            except BaseException:
                _restore_root_escape(paths.root, pre_root, batch_label)
                raise
            escaped = _restore_root_escape(paths.root, pre_root, batch_label)
            if escaped:
                raise RuntimeError(
                    f"{batch_label} wrote directly to the root workspace outside its worktree: "
                    f"{escaped}; root changes were reverted."
                )

            failures: list[Exception] = []
            progressed = False
            for order, wt, res in zip(ready, worktrees, results, strict=True):
                if res.error is not None:
                    failures.append(res.error)
                    continue
                in_scope, out_of_scope = collect_worktree_changes(
                    wt, set(order["owned_paths"])
                )
                if out_of_scope:
                    failures.append(
                        RuntimeError(
                            f"Order {order['id']} edited files outside its owned paths "
                            f"{sorted(order['owned_paths'])}: {out_of_scope}. "
                            "Changes were discarded; rerun the target after fixing."
                        )
                    )
                    continue
                apply_worktree_changes(wt.path, paths.root, in_scope)
                order["status"] = "done"
                progressed = True
                summary = res.summary or ""
                wave_history.append(f"[{order['id']}] {summary}")
                backend.log(f"Completed {order['id']}: {summary}")

            if progressed:
                save_orders(paths, orders_doc)

            if failures:
                if len(failures) == 1:
                    raise failures[0]
                details = "\n- ".join(str(exc) for exc in failures)
                raise RuntimeError(
                    f"{run_label} batch failed with {len(failures)} errors:\n- {details}"
                )
        finally:
            for wt in worktrees:
                remove_worktree(paths, wt)

    backend.phase(f"{run_label}: Quality & Bounded Repair")
    failure_signals: list[str] = []
    scoped_paths = sorted({p for o in matched_orders for p in o["owned_paths"]})

    for attempt in range(MAX_REPAIRS + 1):
        check_code, check_out = run_cmd(["pnpm", "check"], paths.root)
        cr_status, cr_out = ("ok", "") if check_code != 0 else run_coderabbit(paths.root)
        backend.log(f"Gate attempt {attempt}: pnpm check={check_code}, coderabbit={cr_status}")

        if check_code == 0 and cr_status in ("ok", "skipped"):
            if cr_status == "skipped":
                backend.log(f"CodeRabbit skipped (rate/auth/env): {cr_out[:400]}")
            break

        signal = (
            f"Attempt {attempt}:\npnpm check ({check_code}):\n{check_out}"
            f"\n\nCodeRabbit ({cr_status}):\n{cr_out}"
        )
        failure_signals.append(signal)

        if check_code == 0 and cr_status == "findings":
            finding_files = _finding_files(cr_out)
            if finding_files and not (finding_files & set(scoped_paths)):
                raise RuntimeError(
                    f"{run_label} gate blocked by findings entirely outside the order's "
                    f"owned paths (findings touch {sorted(finding_files)}; scoped to "
                    f"{scoped_paths}). Repair agents cannot fix these; resolve them "
                    "directly (e.g. commit or fix the unrelated work) and rerun.\n\n"
                    f"{signal}"
                )

        if attempt == MAX_REPAIRS:
            raise RuntimeError(f"{run_label} failed after {MAX_REPAIRS} repair attempts:\n{signal}")

        repair_label = f"{run_label} Repair {attempt + 1}"
        wt = create_worktree(paths, repair_label)
        try:
            pre_root = _status_snapshot(paths.root, include_ignored=True)
            try:
                repair_summary = await backend.run_one(
                    f"Fix the {run_label} verification failures below.\n"
                    f"Project root: {wt.path}\n"
                    f"ONLY create or edit files in this exact list (nothing else): {', '.join(scoped_paths)}\n"
                    "Do NOT weaken Biome rules, TS flags, or existing invariant tests, and do NOT run git commit/push.\n\n"
                    f"Project judgment notes (.workflow/brain.md):\n{brain_text}\n\n"
                    f"{signal}",
                    tier="flash",
                    title=repair_label,
                    cwd=wt.path,
                )
            except BaseException:
                _restore_root_escape(paths.root, pre_root, repair_label)
                raise
            escaped = _restore_root_escape(paths.root, pre_root, repair_label)
            if escaped:
                raise RuntimeError(
                    f"{repair_label} wrote directly to the root workspace outside its worktree: "
                    f"{escaped}; root changes were reverted."
                )
            in_scope, out_of_scope = collect_worktree_changes(wt, set(scoped_paths))
            if out_of_scope:
                raise RuntimeError(
                    f"{repair_label} edited files outside its allowed paths "
                    f"{scoped_paths}: {out_of_scope}. Changes were discarded."
                )
            apply_worktree_changes(wt.path, paths.root, in_scope)
        finally:
            remove_worktree(paths, wt)
        wave_history.append(f"[repair-{attempt + 1}] {repair_summary}")

    backend.phase(f"{run_label}: Additive Reflect")
    pre_biome = paths.biome.read_text(encoding="utf-8")
    pre_invariants = {
        str(path.relative_to(paths.root)): path.read_text(encoding="utf-8")
        for path in _invariants_files(paths.root)
    }
    pre_inv_count = _invariant_passed_count(paths)

    reflect_label = f"{run_label} Reflect"
    reflect_scope = {"biome.json", ".workflow/brain.md"} | set(pre_invariants)
    wt = create_worktree(paths, reflect_label)
    try:
        pre_root = _status_snapshot(paths.root, include_ignored=True)
        try:
            reflect_out = await backend.run_one(
                f"Perform an additive-only reflect pass for {run_label}.\n"
                f"Project root: {wt.path}\n"
                "Review the execution history and failure signals below.\n"
                "- If a repeatable bug class occurred, tighten biome.json or add a deterministic assertion to the tests/invariants.*.test.ts suite.\n"
                "- NEVER delete or weaken existing rules/tests.\n"
                "- Only update .workflow/brain.md for genuinely non-automatable aesthetic/domain judgment.\n"
                "- If nothing needs updating, make no edits.\n"
                "- IMPORTANT: When finished, you MUST reply with a short summary (or 'No rule changes needed.').\n\n"
                f"Project judgment notes (.workflow/brain.md):\n{brain_text}\n\n"
                f"Execution history:\n{chr(10).join(wave_history)}\n\n"
                f"Failure signals:\n{chr(10).join(failure_signals) if failure_signals else 'None (clean pass).'}",
                tier="pro",
                title=reflect_label,
                cwd=wt.path,
            )
        except BaseException:
            _restore_root_escape(paths.root, pre_root, reflect_label)
            raise
        escaped = _restore_root_escape(paths.root, pre_root, reflect_label)
        if escaped:
            raise RuntimeError(
                f"{reflect_label} wrote directly to the root workspace outside its worktree: "
                f"{escaped}; root changes were reverted."
            )
        # Reflect may create a new suite file (e.g.
        # tests/invariants.reflect.test.ts); admit creations matching the
        # suite glob — additivity checks and _restore_rule_files govern them.
        in_scope, out_of_scope = collect_worktree_changes(
            wt,
            reflect_scope,
            new_file_globs=("tests/invariants.*.test.ts",),
        )
        if out_of_scope:
            raise RuntimeError(
                f"{reflect_label} edited files outside its allowed paths "
                f"{sorted(reflect_scope)} (new files permitted only under "
                f"tests/invariants.*.test.ts): {out_of_scope}. "
                "Changes were discarded."
            )
        apply_worktree_changes(wt.path, paths.root, in_scope)
    finally:
        remove_worktree(paths, wt)
    backend.log(f"Reflect summary: {reflect_out}")

    def _defer_proposal(reason: str) -> None:
        backend.log(f"{reason}; reverting biome.json and the tests/invariants.*.test.ts suite.")
        _restore_rule_files(paths, pre_biome, pre_invariants)
        current_brain = paths.brain.read_text(encoding="utf-8") if paths.brain.exists() else ""
        paths.brain.write_text(
            current_brain.rstrip()
            + f"\n\n## {run_label} Deferred Rule Proposal\n{reflect_out}\n",
            encoding="utf-8",
        )

    additivity_problem: str | None = None
    if "biome.json" in in_scope:
        try:
            pre_parsed = json.loads(pre_biome)
            post_parsed = json.loads(paths.biome.read_text(encoding="utf-8"))
            if not isinstance(pre_parsed, dict) or not isinstance(post_parsed, dict):
                additivity_problem = "biome.json root must be a JSON object"
            else:
                additivity_problem = _biome_weakening(pre_parsed, post_parsed)
        except json.JSONDecodeError as exc:
            additivity_problem = f"biome.json no longer parses: {exc}"

    invariants_scope = {p for p in in_scope if p.startswith("tests/invariants.")}
    if additivity_problem is None and invariants_scope and pre_inv_count is not None:
        post_inv_count = _invariant_passed_count(paths)
        if post_inv_count is not None and post_inv_count < pre_inv_count:
            additivity_problem = (
                f"invariant test count decreased ({pre_inv_count} -> {post_inv_count})"
            )

    if additivity_problem:
        _defer_proposal(f"Reflect was not additive ({additivity_problem})")
    elif in_scope:
        post_code, _ = run_cmd(["pnpm", "check"], paths.root)
        if post_code != 0:
            _defer_proposal("Reflect rule broke passing code")
            verify_code, verify_out = run_cmd(["pnpm", "check"], paths.root)
            if verify_code != 0:
                raise RuntimeError(f"Checks still failing after reflect revert:\n{verify_out}")

    backend.log(f"{run_label} complete. Stopping at boundary for human diff review and git commit.")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="run.py",
        description="Harness-agnostic .workflow orchestrator (see module docstring).",
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--issue", type=int, help="Run all orders for an issue number.")
    group.add_argument("--order", help="Run a single order by id.")
    group.add_argument("--wave", type=int, help="Run all orders in a wave (default: 2).")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Resolve the DAG and print planned invocations without spawning agents or touching orders.json.",
    )
    parser.add_argument("--root", help="Project root (default: current directory).")
    ns = parser.parse_args(argv)

    paths = WorkflowPaths.from_root(Path(ns.root) if ns.root else Path.cwd())
    backend = None if ns.dry_run else OpencodeBackend(paths, load_opencode_models(paths))
    target = resolve_target(order=ns.order, issue=ns.issue, wave=ns.wave)
    asyncio.run(orchestrate(paths, target, backend, dry_run=ns.dry_run))


if __name__ == "__main__":
    main()
