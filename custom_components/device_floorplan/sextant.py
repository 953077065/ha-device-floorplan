"""0.14.9.43: people's positions from Sextant (davidcoulson/sextant), on our plans.

Sextant places people and their things in metres on its own floor plans. We ask it with its own service
``sextant.get_map`` (called by the integration itself, so every Home Assistant user can see the positions),
match each Sextant floor to our plans by Home Assistant floor, and fit how its metres sit on our picture from
the rooms both know (the same HA area): scale, turn and shift, least squares. No calibration to set.
"""

from __future__ import annotations

import math
import time
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .store import FloorplanData

CACHE_S = 3.0  # Sextant's positioning cycle is a few seconds
_cache: dict[str, Any] = {"at": 0.0, "out": None}


def _centroid(pts: list[list[float]]) -> tuple[float, float] | None:
    """The centre of a polygon (the average of its corners for a degenerate one)."""
    if not pts or len(pts) < 3:
        return None
    a = cx = cy = 0.0
    for i, (x0, y0) in enumerate(pts):
        x1, y1 = pts[(i + 1) % len(pts)]
        c = x0 * y1 - x1 * y0
        a += c
        cx += (x0 + x1) * c
        cy += (y0 + y1) * c
    if abs(a) < 1e-9:
        return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    return cx / (3 * a), cy / (3 * a)


def fit(pairs: list[tuple[tuple[float, float], tuple[float, float]]]) -> dict[str, float] | None:
    """The similarity (scale, turn, shift) that takes the first points of the pairs onto the second, least
    squares; None with fewer than two pairs. ``err``: the average distance left, in the target's units."""
    if len(pairs) < 2:
        return None
    n = len(pairs)
    mx = sum(p[0][0] for p in pairs) / n
    my = sum(p[0][1] for p in pairs) / n
    nx = sum(p[1][0] for p in pairs) / n
    ny = sum(p[1][1] for p in pairs) / n
    sxx = sxy = ss = 0.0
    for (x, y), (u, v) in pairs:
        a, b, c, d = x - mx, y - my, u - nx, v - ny
        sxx += a * c + b * d
        sxy += a * d - b * c
        ss += a * a + b * b
    if ss < 1e-12:
        return None
    k = math.hypot(sxx, sxy) / ss
    th = math.atan2(sxy, sxx)
    cos, sin = k * math.cos(th), k * math.sin(th)
    t = {"a": cos, "b": -sin, "c": sin, "d": cos, "tx": nx - (cos * mx - sin * my), "ty": ny - (sin * mx + cos * my)}
    t["err"] = sum(math.hypot(*_sub(apply(t, *p[0]), p[1])) for p in pairs) / n
    return t


def _sub(p: tuple[float, float], q: tuple[float, float]) -> tuple[float, float]:
    return p[0] - q[0], p[1] - q[1]


def apply(t: dict[str, float], x: float, y: float) -> tuple[float, float]:
    return t["a"] * x + t["b"] * y + t["tx"], t["c"] * x + t["d"] * y + t["ty"]


def _plan_fit(plan: dict[str, Any], floor: dict[str, Any]) -> dict[str, Any] | None:
    """How a Sextant floor (metres) sits on one of our plans (picture pixels), from the rooms both have."""
    w, h = plan.get("width") or 0, plan.get("height") or 0
    if not w or not h:
        return None
    anchors = plan.get("anchors") or {}
    shapes = plan.get("shapes") or {}
    pairs = []
    for room in floor.get("rooms") or []:
        aid = room.get("area_id")
        if not aid or aid not in anchors:
            continue
        src = _centroid(room.get("outline_m") or []) or tuple(room.get("centre_m") or ())
        if len(src) != 2:
            continue
        shp = shapes.get(aid)
        dst = _centroid([[p[0] * w / 100, p[1] * h / 100] for p in shp]) if shp else None
        if dst is None:
            dst = (anchors[aid]["x"] * w / 100, anchors[aid]["y"] * h / 100)
        pairs.append((src, dst))
    t = fit(pairs)
    if t is None:
        return None
    return {**t, "n": len(pairs), "w": w, "h": h}


async def sextant_positions(hass: HomeAssistant, data: FloorplanData) -> dict[str, Any]:
    """Where Sextant has people and things, on our plans: ``things`` {key: {name, plan, x, y (%), area, conf,
    presence, heard}}, ``people`` {person entity: thing key that places them}; ``available`` False without
    Sextant. Cached for a few seconds (one call to Sextant for every card)."""
    if not hass.services.has_service("sextant", "get_map"):
        return {"available": False}
    now = time.monotonic()
    if _cache["out"] is not None and now - _cache["at"] < CACHE_S:
        return _cache["out"]
    try:
        res = await hass.services.async_call("sextant", "get_map", {}, blocking=True, return_response=True)
    except Exception as err:  # noqa: BLE001 - Sextant refuses (no layout yet, an update in progress)
        out = {"available": True, "error": str(err) or type(err).__name__, "things": {}, "people": {}}
        _cache.update(at=now, out=out)
        return out
    res = res or {}
    fits: dict[str, list[tuple[dict[str, Any], dict[str, Any]]]] = {}
    for fl in res.get("floors") or []:
        if not fl.get("scaled"):
            continue
        plans = [p for p in data.plans.values() if fl.get("floor_id") and p.get("floor_id") == fl.get("floor_id") and not p.get("site")]
        for p in plans:
            f = _plan_fit(p, fl)
            if f is not None:
                fits.setdefault(fl["name"], []).append((p, f))
    things: dict[str, Any] = {}
    for t in res.get("things") or []:
        key = t.get("key")
        if not key:
            continue
        row = {"name": t.get("name") or key, "room": t.get("room"), "conf": t.get("confidence"), "presence": t.get("presence"), "heard": t.get("last_heard")}
        area = next((r.get("area_id") for fl in res.get("floors") or [] if fl.get("name") == t.get("floor") for r in fl.get("rooms") or [] if r.get("name") == t.get("room")), None)
        if area:
            row["area"] = area
        x, y = t.get("x_m"), t.get("y_m")
        best = None
        for p, f in fits.get(t.get("floor") or "", []):
            if area and area not in (p.get("anchors") or {}):
                continue
            if best is None or f["err"] < best[1]["err"]:
                best = (p, f)
        if best is not None:
            row["plan"] = best[0]["id"]
            if isinstance(x, (int, float)) and isinstance(y, (int, float)):
                px, py = apply(best[1], x, y)
                row["x"] = round(px * 100 / best[1]["w"], 2)
                row["y"] = round(py * 100 / best[1]["h"], 2)
        things[key] = row
    people = {p["person"]: p.get("via") for p in res.get("people") or [] if p.get("person")}
    out = {"available": True, "things": things, "people": people, "fits": {p["id"]: {"rooms": f["n"], "err_px": round(f["err"], 1)} for lst in fits.values() for p, f in lst}}
    _cache.update(at=now, out=out)
    return out


# Send to Sextant (0.15.11, SPEC-SEXTANT-SYNC): Sextant's own import (sextant.import_layout, Sextant 2026.12.8.1+).
# One small store in Home Assistant with
#  - backup: Sextant's whole layout as it was before our last send (plan, floor, at, layout) + the "sent" state of that
#    floor before it, so "Undo last send" puts both back;
#  - sent: per plan, what we last sent (v 2: rooms by HA area, pins by name, proxies by MAC, in the plan picture's
#    pixels), so a list whose items didn't change is left out of the next import (a sent list replaces DF's items of
#    that kind in Sextant; one left out isn't touched).
_SYNC_KEY = "device_floorplan.sextant_sync"


def _sync_store(hass: HomeAssistant) -> Store:
    return Store(hass, 1, _SYNC_KEY)


async def sync_get(hass: HomeAssistant) -> dict[str, Any]:
    got = await _sync_store(hass).async_load()
    return got if isinstance(got, dict) else {"backup": None, "sent": {}}


async def sync_set(hass: HomeAssistant, backup: Any = ..., sent: dict[str, Any] | None = None) -> None:
    """Replace the backup (None clears it; ... leaves it) and merge per-plan sent states (a None value removes one)."""
    cur = await sync_get(hass)
    if backup is not ...:
        cur["backup"] = backup
    all_sent = cur.setdefault("sent", {})
    for plan_id, state in (sent or {}).items():
        if state is None:
            all_sent.pop(plan_id, None)
        else:
            all_sent[plan_id] = state
    await _sync_store(hass).async_save(cur)


SOURCE = "device_floorplan"
IMPORT_DIR = "device_floorplan/sextant"  # under config/www, i.e. /local/device_floorplan/sextant/


def _write_if_changed(path: Any, blob: bytes) -> None:
    """Write the file only when its bytes changed (Sextant copies the picture in only when it changes)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and path.read_bytes() == blob:
        return
    path.write_bytes(blob)


async def import_floor(hass: HomeAssistant, data: FloorplanData, plan_id: str, floor: dict[str, Any], dry_run: bool) -> dict[str, Any]:
    """One floor through Sextant's import: the plan's own picture goes under /local/ (Sextant takes it as the floor's
    plan; coordinates are that picture's pixels at ``scale``), then sextant.import_layout with source
    device_floorplan. Returns Sextant's report (created / updated / removed / skipped per floor and kind, confined,
    orphaned_spots, lost, version)."""
    from pathlib import Path

    plan = data.plans.get(plan_id)
    if plan is None:
        raise ValueError(f"Unknown plan {plan_id}")
    if not hass.services.has_service("sextant", "import_layout"):
        raise ValueError("Sextant 2026.12.8.1 or newer is needed (sextant.import_layout)")
    floor = dict(floor)
    def _source() -> tuple[bytes, str] | None:
        """The plan picture's bytes and file suffix (as read_image picks it: HA's www copy, its backup, DF's own)."""
        cands = []
        if plan.get("image_external"):
            if (www := data.www_path(plan["image_external"])) is not None:
                cands.append(www)
            if plan.get("image_backup"):
                cands.append(data.images_path / plan["image_backup"])
        elif plan.get("image"):
            cands.append(data.images_path / plan["image"])
        for path in cands:
            if path.is_file():
                return path.read_bytes(), (path.suffix.lower().lstrip(".") or "png")
        return None

    img = await hass.async_add_executor_job(_source)
    if img is not None:
        blob, ext = img
        name = f"{plan_id}.{'jpg' if ext == 'jpeg' else ext}"
        # Written for a dry run too: Sextant may check that the picture exists (DF's own folder; same bytes = no write).
        target = Path(hass.config.path("www")) / IMPORT_DIR / name
        await hass.async_add_executor_job(_write_if_changed, target, blob)
        floor["image"] = f"/local/{IMPORT_DIR}/{name}"
    res = await hass.services.async_call(
        "sextant",
        "import_layout",
        {"source": SOURCE, "dry_run": dry_run, "floors": [floor]},
        blocking=True,
        return_response=True,
    )
    return res or {}
