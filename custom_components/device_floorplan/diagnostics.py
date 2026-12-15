"""Download diagnostics: the integration's setup as one file for a bug report.

Plans with their sizes, measurements, alignment and how much is placed on them; the property; HA's recorded
restarts. Positions, pictures and the home's location are left out (only counts and shapes of the data)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import DOMAIN, VERSION
from .identify import dkb_version

TO_REDACT = {"location", "lat", "lon", "latitude", "longitude"}


def _plan(p: dict[str, Any], data: Any) -> dict[str, Any]:
    anchors = p.get("anchors") or {}
    return {
        "id": p.get("id"),
        "name": p.get("name"),
        "kind": p.get("kind"),
        "level": data.plan_level(p),
        "floor_id": p.get("floor_id"),
        "size_px": [p.get("width"), p.get("height")],
        "measured": bool(p.get("refs")),
        "metres_per_px": data.scale(p),
        "frame": p.get("frame") or {},
        "frame_effective": data.effective_frame(p),
        "align": p.get("align") or {},
        "on_site": p.get("on_site"),
        "flags": {k: True for k in ("site", "own", "frame_ref", "cut_from", "align_check", "geo") if p.get(k)},
        "devices_placed": len(p.get("positions") or {}),
        "rooms_pinned": len([k for k in anchors if not k.startswith("__")]),
        "room_shapes": len(p.get("shapes") or {}),
        "phantoms": len(p.get("phantoms") or {}),
        "bonds": len(p.get("bonds") or {}),
        "robots": sorted((p.get("robots") or {}).keys()),
    }


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: ConfigEntry) -> dict[str, Any]:
    """What a bug report needs to see of Device Floorplan's setup."""
    data = hass.data.get(DOMAIN)
    if data is None:
        return {"version": VERSION, "loaded": False}
    return {
        "version": VERSION,
        "loaded": True,
        "setup_done": data.setup_done,
        "ai_share": data.ai_share,
        "plans": [_plan(p, data) for p in data.plans.values()],
        "house": {
            "reference": (data.house_ref() or {}).get("id"),
            "floors": [p.get("id") for p in data.house_floors()],
        },
        "property": async_redact_data(dict(data.property or {}), TO_REDACT),
        "restarts": len(getattr(data, "restarts", []) or []),
        "skipped_devices": len(data.skipped),
        "device_options": len(data.device_opts),
        "device_knowledge_base": dkb_version(),  # 0.15.5
    }
