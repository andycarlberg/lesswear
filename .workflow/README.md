# .workflow — Harness-Agnostic Order Orchestrator

A lightweight DAG runner for executing declarative task orders through a fixed
three-phase pipeline, inspired by [Noodle](https://github.com/poteto/noodle).
All pipeline logic lives in `run.py`; agent spawning is backend-pluggable.

## Pipeline

`run.py` executes the target slice of the order DAG, then runs the quality
pipeline:

1. **Execute DAG** — resolve orders for the target and run independent orders in
   parallel (respecting `deps` and disjoint `owned_paths`), wave by wave. Each
   order, repair pass, and Reflect pass runs in its own detached git worktree
   under `.workflow/.worktrees/`, seeded with the project root's dirty and
   untracked state (plus a `node_modules` symlink). After each worker finishes,
   only changes within that order's `owned_paths` are applied back to the
   project root; any out-of-scope edit fails that order without touching the
   root. In a parallel batch, passing orders are applied and marked `done`
   immediately even if a sibling fails or violates scope.
2. **Quality & Bounded Repair** — run `pnpm check` plus
   `coderabbit review --uncommitted --include-untracked --agent --gate major`.
   On failure, up to 2 bounded repair passes (`flash` tier, each in its own
   worktree scoped to the target's `owned_paths`) before the run is declared
   failed. A `skipped` gate result (missing `coderabbit` CLI, quota exhausted,
   timeout, or rate/auth/network error) is treated as a pass.
3. **Additive Reflect** — a `pro`-tier pass runs in an isolated worktree scoped
   to `biome.json`, the `tests/invariants.*.test.ts` suite, and `.workflow/brain.md`. It
   reviews the execution history and failure signals and promotes repeatable
   bug classes into deterministic checks. Additivity is verified by checking
   that no `biome.json` rule is removed or weakened (including string-to-object
   rule upgrades) and that the `tests/invariants.*.test.ts` suite `numPassedTests` from
   Vitest does not decrease. If non-additive or if `pnpm check` fails,
   `biome.json` and the `tests/invariants.*.test.ts` suite are reverted and a
   `## <run_label> Deferred Rule Proposal` section is appended to `brain.md`.

The run always stops **uncommitted** for human diff review — the orchestrator
never commits.

## Known caveats

- **Scope enforcement is per-order and guards against root escapes.** Direct
  writes to the project root outside a worker's worktree — including
  gitignored files such as `.workflow/orders.json` and
  `.workflow/backends.local.json` — are detected via
  `git status --porcelain --ignored=matching`, reverted, and fail the run
  (files inside gitignored directories like `node_modules/` are excluded).
  Always review `git status` / `git diff` before committing.
- **Failed `opencode run` sessions surface as raised errors, not silent
  completion.** Verified on opencode v2.4.5: a session that fails inside the
  run (e.g. an unmapped model yields a `provider.no-route` error) emits a
  single `{"type": "error", ...}` NDJSON event and **exits 0**. `_invoke`
  detects that event and raises with the session's error message (the session
  ID is logged when present), and also raises when a session returns no
  assistant text — the order is never marked `done` and its dependents never
  start.
- **A `skipped` CodeRabbit gate can hide real failures.** On a non-zero,
  non-findings exit code, the gate returns `skipped` when output is empty or
  contains any `SKIP_TOKENS` substring (`auth`, `network`, `429`, `capacity`,
  …). When the run log shows `coderabbit=skipped`, review the diff yourself
  instead of trusting the gate.
- **`opencode.json` permission matching.** Deny rules cover `git commit*`,
  `git push*`, `git -C * commit*`, and `git -C * push*`. Other global flags
  before the subcommand (e.g. `git -c ... commit`) are not matched.
- **OpenCode CLI timeout vs. shared background service.** If
  `AGENT_TIMEOUT_SECONDS` terminates an `opencode run` subprocess, a
  server-side session may still be running unless `--standalone` is used.

## Files

| File | Role |
| --- | --- |
| `.workflow/run.py` | Orchestrator: `WorkflowPaths`, worktree isolation, DAG execution, quality gate, repair loop, Reflect pass. Runnable from any harness or terminal. |
| `.workflow/antigravity.py` | Antigravity-only binding. Executed via the Antigravity Script tool with `args`, `agent`, `parallel`, `phase`, `log` injected as globals and top-level `await` support. Do **not** run it with plain `python3`. |
| `.workflow/test_run.py` | Stdlib `unittest` suite covering target resolution, NDJSON parsing, `_biome_weakening`, CodeRabbit skips, worktree lifecycle, and `orchestrate` error/cancellation paths. |
| `.workflow/orders.json` | Gitignored local runtime state: the active issue's declarative task DAG (`id`, `issue`, `wave`, `title`, `deps`, `model`, `status`, `owned_paths`, `acceptance`, `details`). Replaced per issue, never committed, never appended across issues. |
| `.workflow/brain.md` | Non-automatable domain/aesthetic judgment notes. Injected into every worker prompt; also receives deferred rule proposals from failed Reflect passes. |
| `.workflow/backends.json` | Tier → model mapping for the OpenCode CLI backend (see below). |
| `.workflow/backends.local.json` | Gitignored per-machine override layered on top of `backends.json` when present. |

## CLI invocation & tests

From the project root (or pass `--root`):

```sh
python3 .workflow/run.py --issue 27          # all orders for an issue
python3 .workflow/run.py --order issue-27-a  # a single order by id
python3 .workflow/run.py --wave 2            # all orders in a wave (default: 2)
python3 .workflow/run.py --dry-run           # preview the resolved DAG without executing
python3 .workflow/run.py --issue 27 --root /path/to/project
python3 .workflow/test_run.py -v             # run orchestrator unit tests
```

## Tier → model mapping

Orders declare a `model` tier of `"flash"` or `"pro"` (never `"inherit"` under
dual-model plan/execute sessions, where child agents would inherit the
`[plan review due]` hook). `.workflow/backends.json` maps tiers to OpenCode
models:

```json
{
  "opencode": {
    "flash": "opencode-go/glm-5.3-flash",
    "pro": "opencode-go/glm-5.3"
  }
}
```

A gitignored `.workflow/backends.local.json` with the same shape overrides
these mappings per machine (useful for local model testing). Changes to
`backends.json` are safe to commit; `backends.local.json` never is.

## Antigravity binding usage

Inside Antigravity, invoke the binding instead of the CLI — same target
selection via script args:

- `{"issue": 27}`
- `{"order": "issue-27-a"}`
- `{"wave": 2}`
- `{"issue": 27, "dry_run": true}`

The binding needs the harness's Script tool execution (injected globals +
top-level await); running it with plain `python3` is unsupported.
