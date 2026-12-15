"""Check that a plan backup can be restored: its content goes through DF's real plan/update schema.

RELEASE-RULES rule 2 (F-8, 14 Dec 2026): the demo's fake server accepts anything, so the backup round trip is also
checked against the schema the real server uses (custom_components/device_floorplan/websocket.py).

Usage: python3 tools/restore-check.py <backup.json> [...]   (needs: pip install voluptuous)
Exit code 0 when every file would be accepted.
"""

import ast
import json
import pathlib
import re
import sys
import types

import voluptuous as vol

ROOT = pathlib.Path(__file__).resolve().parent.parent
WS = ROOT / "custom_components" / "device_floorplan" / "websocket.py"
STORE = ROOT / "custom_components" / "device_floorplan" / "store.py"
# the plan settings a backup carries: read from PLAN_SETTINGS in src/panel/00-head.js, so the two never drift apart
_HEAD = (ROOT / "src" / "panel" / "00-head.js").read_text(encoding="utf-8")
SETTINGS_KEYS = tuple(re.findall(r'"([a-z_]+)"', re.search(r"const PLAN_SETTINGS = \[([^\]]*)\]", _HEAD).group(1)))


def plan_update_schema() -> vol.Schema:
    """The plan/update schema as websocket.py writes it, with stand-ins for Home Assistant's own checks."""
    src = WS.read_text()
    cv = types.SimpleNamespace(
        string=vol.Coerce(str), boolean=vol.Coerce(bool), entity_id=vol.Coerce(str)
    )
    ns: dict = {"vol": vol, "cv": cv}
    for mod in (ast.parse(STORE.read_text()), ast.parse(src)):
        for node in mod.body:
            if isinstance(node, ast.Assign):
                try:
                    exec(compile(ast.Module([node], []), "df", "exec"), ns)  # noqa: S102 - our own source
                except Exception:  # noqa: BLE001, S112 - helpers that need Home Assistant are not schema parts
                    continue
    i = src.index('"device_floorplan/plan/update"')
    start = src.rindex("@websocket_api.websocket_command(", 0, i) + len(
        "@websocket_api.websocket_command("
    )
    end = src.index("\n@callback", i)
    expr = src[start:end].rstrip().rstrip(")").strip()
    return vol.Schema(eval("(" + expr + ")", ns))  # our own source


def main(paths: list[str]) -> int:
    schema = plan_update_schema()
    bad = 0
    for p in paths:
        data = json.loads(pathlib.Path(p).read_text())
        plan = data.get("plan") or {}
        body = {
            "type": "device_floorplan/plan/update",
            "plan_id": "check",
            **(plan.get("work") or {}),
        }
        body.update({k: plan[k] for k in SETTINGS_KEYS if plan.get(k) is not None})
        try:
            schema(body)
            print(f"OK  {p}")
        except vol.MultipleInvalid as err:
            bad += 1
            for e in err.errors:
                print(f"REFUSED  {p}: {'.'.join(str(x) for x in e.path)}: {e.msg}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
