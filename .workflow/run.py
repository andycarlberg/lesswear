import json
import subprocess
from pathlib import Path

ROOT = Path(args["root"]).resolve() if "root" in args else Path.cwd()
WORKFLOW_DIR = ROOT / ".workflow"
ORDERS_PATH = WORKFLOW_DIR / "orders.json"
BRAIN_PATH = WORKFLOW_DIR / "brain.md"
BIOME_PATH = ROOT / "biome.json"
INVARIANTS_PATH = ROOT / "tests" / "invariants.test.ts"


def run_cmd(cmd: list[str]) -> tuple[int, str]:
    proc = subprocess.run(
        cmd,
        cwd=ROOT,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        check=False,
    )
    return proc.returncode, proc.stdout.strip()


def load_orders() -> dict:
    if not ORDERS_PATH.exists():
        raise FileNotFoundError(
            f"Missing {ORDERS_PATH}. .workflow/orders.json is gitignored local runtime state; "
            "author the current issue's orders there before running .workflow/run.py."
        )
    return json.loads(ORDERS_PATH.read_text(encoding="utf-8"))


def save_orders(data: dict) -> None:
    ORDERS_PATH.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def build_order_prompt(order: dict, brain_text: str) -> str:
    owned = ", ".join(order["owned_paths"])
    details = order.get("details", "")
    details_block = f"Implementation spec:\n{details}\n\n" if details else ""
    return (
        f"Execute order {order['id']}: {order['title']}\n\n"
        f"Project root: {ROOT}\n"
        f"Owned paths (ONLY create/edit these files under Project root): {owned}\n"
        f"Acceptance criteria: {order['acceptance']}\n\n"
        f"{details_block}"
        "Constraints:\n"
        "- Follow tsconfig strict rules, Biome rules (no any, no console, type-only imports, a11y), and existing types in src/types/wardrobe.ts.\n"
        "- Do NOT edit files outside your owned paths.\n"
        "- Do NOT run git commit or git push.\n\n"
        f"Project judgment notes (.workflow/brain.md):\n{brain_text}\n\n"
        "When finished, call finish with a short summary of files changed."
    )


def run_coderabbit() -> tuple[str, str]:
    """Return (status, output) where status is 'ok', 'findings', or 'skipped'."""
    code, out = run_cmd(
        [
            "coderabbit",
            "review",
            "--uncommitted",
            "--include-untracked",
            "--agent",
            "--gate",
            "major",
        ]
    )
    if code == 0:
        return "ok", out
    if code == 2:
        return "findings", out
    lowered = out.lower()
    if any(
        tok in lowered
        for tok in (
            "rate limit",
            "limit exceeded",
            "auth",
            "login",
            "network",
            "unknown revision",
            "getbranchinfo",
        )
    ):
        return "skipped", out
    return "findings", out


if "order" in args:
    target_id = str(args["order"])
    run_label = f"Order {target_id}"

    def matches(order: dict) -> bool:
        return order.get("id") == target_id
elif "issue" in args:
    target_issue = int(args["issue"])
    run_label = f"Issue #{target_issue}"

    def matches(order: dict) -> bool:
        return order.get("issue") == target_issue
else:
    wave_num = int(args.get("wave", 2))
    run_label = f"Wave {wave_num}"

    def matches(order: dict) -> bool:
        return order.get("wave") == wave_num


orders_doc = load_orders()
orders = orders_doc["orders"]
matched_orders = [o for o in orders if matches(o)]
if not matched_orders:
    raise ValueError(f"No orders matched {run_label}")

brain_text = BRAIN_PATH.read_text(encoding="utf-8") if BRAIN_PATH.exists() else ""

phase(f"{run_label}: Execute DAG")
wave_history: list[str] = []

while True:
    done_ids = {o["id"] for o in orders if o["status"] == "done"}
    ready = [
        o
        for o in matched_orders
        if o["status"] != "done"
        and all(dep in done_ids for dep in o["deps"])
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

    log(f"Running sub-wave batch: {[o['id'] for o in ready]}")
    results = await parallel(
        ready,
        lambda o: agent(
            build_order_prompt(o, brain_text),
            schema={"type": "string"},
            role=o["id"],
            workspace="inherit",
            model=o.get("model", "flash"),
        ),
    )
    for order, res in zip(ready, results, strict=True):
        order["status"] = "done"
        wave_history.append(f"[{order['id']}] {res}")
        log(f"Completed {order['id']}: {res}")
    save_orders(orders_doc)

phase(f"{run_label}: Quality & Bounded Repair")
max_repairs = 2
failure_signals: list[str] = []

for attempt in range(max_repairs + 1):
    check_code, check_out = run_cmd(["pnpm", "check"])
    cr_status, cr_out = ("ok", "") if check_code != 0 else run_coderabbit()
    log(f"Gate attempt {attempt}: pnpm check={check_code}, coderabbit={cr_status}")

    if check_code == 0 and cr_status in ("ok", "skipped"):
        if cr_status == "skipped":
            log(f"CodeRabbit skipped (rate/auth/env): {cr_out[:400]}")
        break

    signal = f"Attempt {attempt}:\npnpm check ({check_code}):\n{check_out}\n\nCodeRabbit ({cr_status}):\n{cr_out}"
    failure_signals.append(signal)

    if attempt == max_repairs:
        raise RuntimeError(f"{run_label} failed after {max_repairs} repair attempts:\n{signal}")

    scoped_paths = sorted(
        {p for o in matched_orders for p in o["owned_paths"]}
    )
    repair_summary = await agent(
        f"Fix the {run_label} verification failures below.\n"
        f"Project root: {ROOT}\n"
        f"Scope edits to {run_label} files under Project root: {', '.join(scoped_paths)}\n"
        "Do NOT weaken Biome rules, TS flags, or existing invariant tests, and do NOT run git commit/push.\n\n"
        f"{signal}",
        schema={"type": "string"},
        role=f"{run_label} Repair {attempt + 1}",
        workspace="inherit",
        model="flash",
    )
    wave_history.append(f"[repair-{attempt + 1}] {repair_summary}")

phase(f"{run_label}: Additive Reflect")
pre_biome = BIOME_PATH.read_text(encoding="utf-8")
pre_invariants = INVARIANTS_PATH.read_text(encoding="utf-8")

reflect_out = await agent(
    f"Perform an additive-only reflect pass for {run_label}.\n"
    f"Project root: {ROOT}\n"
    "Review the execution history and failure signals below.\n"
    "- If a repeatable bug class occurred, tighten biome.json or add a deterministic assertion to tests/invariants.test.ts.\n"
    "- NEVER delete or weaken existing rules/tests.\n"
    "- Only update .workflow/brain.md for genuinely non-automatable aesthetic/domain judgment.\n"
    "- If nothing needs updating, make no edits.\n"
    "- IMPORTANT: When finished, you MUST call the finish tool with a short summary (or 'No rule changes needed.').\n\n"
    f"Execution history:\n{chr(10).join(wave_history)}\n\n"
    f"Failure signals:\n{chr(10).join(failure_signals) if failure_signals else 'None (clean pass).'}",
    schema={"type": "string"},
    role=f"{run_label} Reflect",
    workspace="inherit",
    model="pro",
)
log(f"Reflect summary: {reflect_out}")

post_code, post_out = run_cmd(["pnpm", "check"])
if post_code != 0:
    log("Reflect rule broke passing code; reverting biome.json and tests/invariants.test.ts.")
    BIOME_PATH.write_text(pre_biome, encoding="utf-8")
    INVARIANTS_PATH.write_text(pre_invariants, encoding="utf-8")
    current_brain = BRAIN_PATH.read_text(encoding="utf-8") if BRAIN_PATH.exists() else ""
    BRAIN_PATH.write_text(
        current_brain.rstrip()
        + f"\n\n## {run_label} Deferred Rule Proposal\n{reflect_out}\n",
        encoding="utf-8",
    )
    verify_code, verify_out = run_cmd(["pnpm", "check"])
    if verify_code != 0:
        raise RuntimeError(f"Checks still failing after reflect revert:\n{verify_out}")

log(f"{run_label} complete. Stopping at boundary for human diff review and git commit.")
