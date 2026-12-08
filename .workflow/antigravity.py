"""Antigravity binding for the .workflow orchestrator.

Antigravity executes this file via its Script tool (run_workflow) with
`args`, `agent`, `parallel`, `phase`, `log` injected and top-level `await`
support. All pipeline logic lives in run.py; this adapter forwards the
injected globals to it.

Do NOT run this file with plain python3: it relies on the harness's
top-level-await execution and therefore cannot compile standalone.
"""

import hashlib
import importlib.util
import sys
from pathlib import Path

_injected = dict(globals())
_args = _injected["args"]
try:
    _here = Path(__file__).resolve().parent
except NameError:
    _root = Path(_args.get("root") or Path.cwd()).resolve()
    _here = _root / ".workflow"

# Load run.py under a checkout-unique module name: if a Script invocation
# shares this interpreter with another checkout, a plain `import run` could
# reuse the other checkout's cached module and orchestrate against its paths.
_module_name = "lesswear_workflow_run_" + hashlib.sha1(str(_here).encode()).hexdigest()[:12]
_spec = importlib.util.spec_from_file_location(_module_name, _here / "run.py")
run = importlib.util.module_from_spec(_spec)
sys.modules[_module_name] = run
_spec.loader.exec_module(run)

_paths = run.WorkflowPaths.from_root(Path(_args["root"]).resolve() if "root" in _args else Path.cwd())

await run.orchestrate(
    _paths,
    run.resolve_target(**{key: _args[key] for key in ("order", "issue", "wave") if key in _args}),
    run.InjectedBackend(_injected),
    dry_run=bool(_args.get("dry_run")),
)
