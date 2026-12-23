"""Persistent storage for plans, positions and planner state."""

from __future__ import annotations

import asyncio
import hashlib
import math
import os
import re
import shutil
import time
import uuid
from math import atan2, cos, degrees, hypot, radians, sin
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

from homeassistant.components import persistent_notification
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import slugify

from .const import (
    DOMAIN,
    IMAGES_DIR,
    IMAGES_URL,
    MAX_WWW_IMAGES,
    SIGNAL_DEVICES_CHANGED,
    SIGNAL_PLAN_ADDED,
    SIGNAL_PLAN_REMOVED,
    SIGNAL_PLAN_UPDATED,
    START_NOTIFICATION_ID,
    STORAGE_KEY,
    STORAGE_VERSION,
    WWW_IMAGE_EXT,
)
from .shapes import flat_shape

PLAN_KINDS = ("floor", "view")
IMAGE_KINDS = ("top", "angled")
LIGHT_BOUNDS = ("auto", "walls", "both")  # Lighting boundaries (John 15 Dec); "walls" (0.16.1 test builds) is read as auto


def find_plan_device(hass: HomeAssistant, plan_id: str):
    """0.11: the plan's HA device, without the deprecated identifier lookup."""
    from homeassistant.helpers import device_registry as dr

    key = (DOMAIN, plan_id)
    reg = dr.async_get(hass)
    for device in reg.devices:  # iterating gives the entries on current HA (older HA: the ids)
        if isinstance(device, str):
            device = reg.async_get(device)
        if device and key in device.identifiers:
            return device
    return None


class FloorplanData:
    """All planner data, kept in memory and persisted to .storage.

    {
      "plans": {"<plan_id>": {
          "id", "name", "kind": "floor"|"view", "floor_id", "level",
          "image_type": "top"|"angled",
          "image", "image_external", "image_backup", "image_version",
          "width", "height",
          "positions": {"<device_id>" | "entity:<entity_id>":
                        {"x", "y", "approx"?, "z"?, "box"?: {"x", "y"}}},   # percent
          "anchors": {"<area_id>": {"x", "y"}},                        # percent
          "refs": [{"ax", "ay", "bx", "by", "length", "dir"}],        # scale
          "hidden_rooms": ["<area_id>", ...],   # rooms not on this plan
          "bonds": {"<bond_id>": ["<device_id>", ...]},   # one marker, controlled together
      }},
      "skipped": {"<device_id>": true},       # not wanted on any plan
      "seen": ["<device_id>", ...],           # known to the planner
      "main_entity": {"<device_id>": "<entity_id>"},   # any entity ("Other entity…")
      "device_opts": {"<device_id>": {"only_main"?: true, "part"?: "own"|"part", "category"?: str,
                                      "category_was"?: str, "ident_kept"?: "<category>:<sub>"}},   # 0.15.4
      "ident_pinned": bool,
      "split_glued": bool,
      "together_no": ["<key>", ...],   # 0.15.6: appliance suggestions answered "Not together" (sorted ids joined by "|")
      "setup_done": bool,
    }
    """

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.plans: dict[str, dict[str, Any]] = {}
        self.skipped: dict[str, bool] = {}
        self.seen: set[str] = set()
        self.main_entity: dict[str, str] = {}
        # Per device: {"only_main": bool, "part": "own" | "part"}
        self.device_opts: dict[str, dict[str, Any]] = {}
        self.setup_done = False
        # 0.15.9: Device inclusion as a rule that lasts: what is unticked there ({"groups", "conns", "ints", "cats",
        # "auto"}), or None while it was never saved. Devices added later are checked against it.
        self.inclusion: dict[str, Any] | None = None
        # 0.11: card state shared by every screen (appliance "done" / unloaded), never in the browser.
        self.card_state: dict[str, Any] = {}
        # 0.13.9.5: "Share the floorplan with AI assistants" (Floorplan Editor), off by default.
        self.ai_share = False
        # 0.15 Property: {name, location, site_plan, main_plan, option, done}; None = no property (every install today).
        self.property: dict[str, Any] | None = None
        # 0.15.4: the categories of devices set up before device identification are pinned (once).
        self.ident_pinned = False
        # 0.15.10: the one-time step for split light parts has run (see _glue_split_lights).
        self.split_glued = False
        # 0.15.6: appliance suggestions (bond / "Show as …") the user answered "Not together" / "Keep current".
        self.together_no: set[str] = set()
        self._closed = False
        self._image_locks: dict[str, asyncio.Lock] = {}
        self.images_path = Path(hass.config.path(IMAGES_DIR))

    async def async_load(self) -> None:
        data = await self._store.async_load() or {}
        self.plans = data.get("plans", {})
        for plan in self.plans.values():
            self._defaults(plan)
        self.skipped = data.get("skipped", {})
        self.seen = set(data.get("seen", []))
        self.main_entity = data.get("main_entity", {})
        self.device_opts = data.get("device_opts", {})
        # 0.15.5: "twin" became "same device" before any release; test setups saved with 0.15.2–0.15.4 are converted
        for o in self.device_opts.values():
            if o.pop("twin", None) == "own":
                o["merge"] = "off"
        self.setup_done = bool(data.get("setup_done", False))
        self.inclusion = data.get("inclusion") or None
        self.card_state = data.get("card_state", {})
        self.ai_share = bool(data.get("ai_share", False))
        self.property = data.get("property") or None
        self.ident_pinned = bool(data.get("ident_pinned", False))
        self.split_glued = bool(data.get("split_glued", False))
        self.together_no = {str(k)[:400] for k in data.get("together_no", []) if isinstance(k, str)}
        # 0.14.9.42: HA's restarts {stop, start, started} (ms), the last 20; last_stop
        # is the end of the run that is going on now (written at stop, used by the next start).
        self.restarts = [r for r in data.get("restarts", []) if isinstance(r, dict)][-20:]
        self.last_stop = data.get("last_stop")
        if self.property and not self.property.get("id"):
            self.property["id"] = uuid.uuid4().hex[:12]  # An older property gets its id once
            self._save()
        if self.property and not isinstance(self.property.get("house"), list):
            # The house's floors become an explicit list, taken from what the Editor showed.
            self.property["house"] = self._seed_house(self.property.get("main_plan"))
            self._save()
        if self._north_fill():  # one north for the site and the house; gaps filled, a conflict waits for the user
            self._save()
        if not self.split_glued:
            self._glue_split_lights()
            self.split_glued = True
            self._save()
        await self.hass.async_add_executor_job(self.move_pics)
        if await self.hass.async_add_executor_job(self._heal_sizes):
            self._save()

    def _glue_split_lights(self) -> int:
        """0.15.10, once: a split device's light part IS the light. A part whose light had been dragged away from its
        marker gets its marker moved to where the light is, and the light is glued to it again. The light stored on
        the controller is kept (it is the device's light for when the split is removed). Returns how many moved."""
        moved = 0
        for plan in self.plans.values():
            for pos in (plan.get("positions") or {}).values():
                light = pos.get("light") if isinstance(pos, dict) and pos.get("of") else None
                if not isinstance(light, dict):
                    continue
                cx, cy = light.get("cx"), light.get("cy")
                if isinstance(cx, (int, float)) and isinstance(cy, (int, float)):
                    pos["x"], pos["y"] = round(float(cx), 3), round(float(cy), 3)
                    moved += 1
                light.pop("cx", None)
                light.pop("cy", None)
        return moved

    def _heal_sizes(self) -> bool:
        """0.14.9.12: a plan whose stored size is its picture's size turned sideways (an older turn got out of step)
        gets the picture's real size back. Positions are in % of the picture, so nothing moves. Own proportions
        (orig_size) are never touched."""
        changed = False
        for plan in self.plans.values():
            w, h = plan.get("width") or 0, plan.get("height") or 0
            if not plan.get("image") or plan.get("orig_size") or not w or not h or w == h:
                continue
            try:
                data = (self.images_path / plan["image"]).read_bytes()
            except OSError:
                continue
            if data[:2] == b"\xff\xd8" and b"Exif" in data[:65536]:
                continue  # a photo may be shown turned by its EXIF; its header size is not what the browser shows
            real = image_size(data)
            if real and real[0] != real[1] and abs(w / real[1] - 1) < 0.02 and abs(h / real[0] - 1) < 0.02:
                plan["width"], plan["height"] = real
                changed = True
        return changed

    @staticmethod
    def _defaults(plan: dict[str, Any]) -> None:
        plan.setdefault("kind", "floor")
        plan.setdefault("floor_id", None)
        plan.setdefault("level", None)
        plan.setdefault("image_type", "top")
        plan.setdefault("image", None)
        plan.setdefault("image_external", None)
        plan.setdefault("image_backup", None)
        plan.setdefault("image_version", 0)
        plan.setdefault("width", 0)
        plan.setdefault("height", 0)
        plan.setdefault("positions", {})
        plan.setdefault("anchors", {})
        plan.setdefault("refs", [])
        plan.setdefault("hidden_rooms", [])
        plan.setdefault("sort", 0)
        plan.setdefault("bonds", {})
        plan.setdefault("bond_meta", {})
        for m in plan["bond_meta"].values():  # 0.15.5: a test setup's "twin" bond is now "same_device"
            if isinstance(m, dict) and m.pop("twin", None):
                m["same_device"] = "1"
        plan.setdefault("phantoms", {})
        plan.setdefault("shapes", {})

    @callback
    def restart_begin(self, t: int) -> None:
        """0.14.9.42: HA is starting (our setup runs during HA's start): a new restart, with the last stop if known
        (none after a crash or a power cut)."""
        self.restarts = [*self.restarts, {**({"stop": int(self.last_stop)} if self.last_stop else {}), "start": int(t)}][-20:]
        self.last_stop = None
        self._save()

    @callback
    def restart_started(self, t: int) -> None:
        """0.14.9.42: HA finished starting."""
        if self.restarts and "started" not in self.restarts[-1]:
            self.restarts[-1]["started"] = int(t)
            self._save()

    @callback
    def restart_stop(self, t: int) -> None:
        """0.14.9.42: HA is stopping; the next start keeps it."""
        self.last_stop = int(t)
        self._save()

    def touch(self) -> None:
        """0.10: save data changed outside update_plan (rooms cleaned by a robot)."""
        self._save()

    def _data(self) -> dict[str, Any]:
        return {
            "plans": self.plans,
            "skipped": self.skipped,
            "seen": sorted(self.seen),
            "main_entity": self.main_entity,
            "device_opts": self.device_opts,
            "setup_done": self.setup_done,
            "inclusion": self.inclusion,
            "card_state": self.card_state,
            "ai_share": self.ai_share,
            "restarts": getattr(self, "restarts", []),
            **({"ident_pinned": True} if self.ident_pinned else {}),
            **({"split_glued": True} if self.split_glued else {}),
            **({"together_no": sorted(self.together_no)} if self.together_no else {}),
            **({"last_stop": self.last_stop} if getattr(self, "last_stop", None) else {}),
            **({"property": self.property} if self.property else {}),
        }

    @callback
    def _save(self) -> None:
        if self._closed:
            return
        self._store.async_delay_save(self._data, 1)

    async def async_flush(self) -> None:
        """0.11: write now and stop this instance from writing later (unload / reload)."""
        self._closed = True
        await self._store.async_save(self._data())

    @callback
    def set_card_state(self, key: str, value: Any) -> None:
        if value is None:
            self.card_state.pop(key, None)
        else:
            self.card_state[key] = value
        self._save()

    # ------------------------------------------------------------------ plans
    @callback
    def find_plan(self, key: str) -> dict[str, Any] | None:
        """Find a plan by id or (case-insensitive) name."""
        if key in self.plans:
            return self.plans[key]
        low = key.strip().lower()
        for plan in self.plans.values():
            if plan["name"].lower() == low:
                return plan
        return None

    @callback
    def plan_level(self, plan: dict[str, Any]) -> int | None:
        """Level of a floor plan; follows the linked HA floor if there is one."""
        if plan.get("kind") != "floor":
            return None
        if plan.get("floor_id"):
            try:
                from homeassistant.helpers import floor_registry as fr

                floor = fr.async_get(self.hass).async_get_floor(plan["floor_id"])
                if floor is not None and floor.level is not None:
                    return floor.level
            except ImportError:  # pragma: no cover - very old HA
                pass
        return plan.get("level")

    @staticmethod
    def scale(plan: dict[str, Any]) -> dict[str, float | None]:
        """Metres per image pixel, horizontally and vertically."""
        width, height = plan.get("width") or 0, plan.get("height") or 0
        per_dir: dict[str, float] = {}
        if width and height:
            for ref in plan.get("refs", []):
                px = hypot((ref["bx"] - ref["ax"]) * width / 100, (ref["by"] - ref["ay"]) * height / 100)
                if px > 0 and ref.get("length", 0) > 0:
                    per_dir[ref.get("dir", "h")] = ref["length"] / px
        one = per_dir.get("h") or per_dir.get("v")
        return {"x": per_dir.get("h") or one, "y": per_dir.get("v") or one}

    # ------------------------------------------------------------------ 0.15 Property: the site plan
    def site_plan(self) -> dict[str, Any] | None:
        """0.15: the site plan (the whole property), at most one for now."""
        return next((p for p in self.plans.values() if p.get("site")), None)

    def site_links(self, plan_id: str) -> list[dict[str, Any]]:
        """0.15: the plans placed on this site plan (none when it isn't the site plan)."""
        site = self.plans.get(plan_id)
        if not site or not site.get("site"):
            return []
        return [p for p in self.plans.values() if p is not site and p.get("on_site") and p.get("width") and p.get("height")]

    def site_box(self, plan: dict[str, Any], site: dict[str, Any] | None = None) -> dict[str, Any] | None:
        """0.15: where a plan's picture sits on the site plan: centre x, y and width w, height h in % of the site
        image, angle a in degrees clockwise. Both measured: the width follows from the metres (one metre is
        equally long on both), else the stored width."""
        site = site or self.site_plan()
        on = plan.get("on_site")
        if not on or not site or site is plan or not (site.get("width") and site.get("height") and plan.get("width") and plan.get("height")):
            return None
        s, r = self.scale(plan), self.scale(site)
        # Lined up by eye: the stored width, even when both are measured.
        measured = bool(s["x"] and r["x"]) and on.get("fit") != "visual"
        w = plan["width"] * s["x"] / (site["width"] * r["x"]) * 100 if measured else float(on.get("w") or 30)
        h = w * (plan["height"] / plan["width"]) * (site["width"] / site["height"])
        return {"x": float(on["x"]), "y": float(on["y"]), "w": round(w, 4), "h": round(h, 4), "a": float(on.get("a") or 0), "measured": measured}

    def floor_on_site(self, plan: dict[str, Any]) -> dict[str, Any] | None:
        """Where a house floor's picture sits on the site plan (as site_box): the main
        floor's own box; another floor through its place in the house frame (floor_box on the reference)."""
        main = self.plans.get((self.property or {}).get("main_plan", ""))
        mb = self.site_box(main) if main else None
        if not mb or not plan.get("width") or not plan.get("height"):
            return None
        if plan is main:
            return mb
        ref = self.house_ref()
        if ref is None or plan not in self.house_floors() or main not in self.house_floors():
            return None
        fm, fp = self.floor_box(main, ref), self.floor_box(plan, ref)
        # The plan's centre and size in the main floor's image (%), then onto the site with the main's box.
        cx = (fp["x"] + fp["w"] / 2 - fm["x"]) / fm["w"]
        cy = (fp["y"] + fp["h"] / 2 - fm["y"]) / fm["h"]
        rad = radians(mb["a"])
        sw, sh = (self.plans[str(self.property["site_plan"])].get(k) or 1 for k in ("width", "height"))
        dx, dy = (cx - 0.5) * mb["w"] * sw / 100, (cy - 0.5) * mb["h"] * sh / 100
        x = mb["x"] + (dx * cos(rad) - dy * sin(rad)) * 100 / sw
        y = mb["y"] + (dx * sin(rad) + dy * cos(rad)) * 100 / sh
        return {"x": round(x, 4), "y": round(y, 4), "w": round(mb["w"] * fp["w"] / fm["w"], 4), "h": round(mb["h"] * fp["h"] / fm["h"], 4), "a": mb["a"]}

    @staticmethod
    def to_site(box: dict[str, Any], plan: dict[str, Any], site: dict[str, Any], x: float, y: float) -> tuple[float, float]:
        """0.15: a point of a plan (% of its image) as a point of the site plan (% of the site image)."""
        sw, sh = site["width"], site["height"]
        k = box["w"] / 100 * sw / plan["width"]  # site pixels per plan pixel
        dx = (x / 100 - 0.5) * plan["width"] * k
        dy = (y / 100 - 0.5) * plan["height"] * k
        a = radians(box["a"])
        rx, ry = dx * cos(a) - dy * sin(a), dx * sin(a) + dy * cos(a)  # y down: positive = clockwise
        return round((box["x"] / 100 * sw + rx) / sw * 100, 3), round((box["y"] / 100 * sh + ry) / sh * 100, 3)

    @staticmethod
    def map_pos(opos: dict[str, Any], pt: Any, dst_w: float, dst_h: float) -> dict[str, Any] | None:
        """A whole device spot of one plan drawn on another, through one point mapping
        pt(x, y) -> (x, y) | None (plan → site or back): its point, the points and sizes of its picture, light
        shape, air, opening, touch area and box, and the turn. Everything else is copied as it is."""
        p0 = pt(opos["x"], opos["y"])
        if p0 is None:
            return None
        px, py = pt(opos["x"] + 1, opos["y"]), pt(opos["x"], opos["y"] + 1)
        if px is None or py is None:
            return None
        ux, uy = (px[0] - p0[0]) * dst_w / 100, (px[1] - p0[1]) * dst_h / 100  # one % of the width, in pixels
        vx, vy = (py[0] - p0[0]) * dst_w / 100, (py[1] - p0[1]) * dst_h / 100  # one % of the height, in pixels
        fw = hypot(ux, uy) / dst_w * 100 if dst_w else 1.0  # a width-% length on the other plan
        fh = hypot(vx, vy) / dst_h * 100 if dst_h else 1.0  # a height-% length on the other plan
        turn = degrees(atan2(uy, ux))

        def point(x: Any, y: Any) -> tuple[float, float] | None:
            q = pt(float(x), float(y))
            return (round(q[0], 3), round(q[1], 3)) if q else None

        def shape(d: Any) -> Any:
            if not isinstance(d, dict):
                return d
            out = dict(d)
            for a, b in (("x", "y"), ("cx", "cy"), ("x1", "y1"), ("x2", "y2")):
                if isinstance(d.get(a), (int, float)) and isinstance(d.get(b), (int, float)):
                    q = point(d[a], d[b])
                    if q:
                        out[a], out[b] = q
            if isinstance(d.get("pts"), list):
                out["pts"] = [list(q) for q in (point(*p[:2]) for p in d["pts"] if isinstance(p, (list, tuple)) and len(p) >= 2) if q]
            for k in ("r", "w"):
                if isinstance(d.get(k), (int, float)):
                    out[k] = round(d[k] * fw, 4)
            if isinstance(d.get("h"), (int, float)):
                out["h"] = round(d["h"] * fh, 4)
            return out

        res = {k: v for k, v in opos.items() if k not in ("x", "y")} | {"x": p0[0], "y": p0[1]}
        for k in ("light", "air", "opening", "touch"):
            if isinstance(opos.get(k), dict):
                res[k] = shape(opos[k])
        if isinstance(opos.get("box"), dict):
            res["box"] = shape(opos["box"]) | {k: v for k, v in opos["box"].items() if k == "h"}  # the box's h is metres
        if isinstance(opos.get("pic"), dict):
            pic = dict(opos["pic"])
            if isinstance(pic.get("w"), (int, float)):
                pic["w"] = round(pic["w"] * fw, 4)
            pic["r"] = round((float(pic.get("r") or 0) + turn) % 360, 2)
            res["pic"] = pic
        return res

    def linked_ids(self) -> set[str]:
        """0.14.9.29: the other buildings of the property: plans linked to it, not placed on the site plan."""
        return {str(b.get("plan_id")) for b in ((self.property or {}).get("linked") or [])}

    def property_plans(self) -> list[dict[str, Any]]:
        """0.15: the plans of the property: the site plan and the house floors (none without a property)."""
        site = self.site_plan()
        if not self.property or not site:
            return []
        linked = [self.plans[i] for i in self.linked_ids() if i in self.plans]
        views = [self.plans[str(v)] for v in ((self.property or {}).get("views") or []) if str(v) in self.plans]
        return [site, *[p for p in self.house_floors() if p is not site], *[p for p in linked if p is not site], *[p for p in views if p is not site and p not in linked]]

    def property_card(self, plan: dict[str, Any]) -> dict[str, Any] | None:
        """What a card needs to show the whole property from any of its plans: the site
        plan, the house's floors (top level first; several plans on one level stay together) and the other
        buildings' floorplans. None when the property isn't finished or the plan isn't part of it."""
        pr = self.property or {}
        site = self.site_plan()
        if not pr.get("done") or not site:
            return None
        linked = pr.get("linked") or []

        def lv(p: dict[str, Any]) -> float:
            v = self.plan_level(p)
            return -float(v) if v is not None else 0.0

        house = self.house_plans()
        house.sort(key=lambda p: (lv(p), p["id"] != pr.get("main_plan")))
        rows = [{"id": site["id"], "name": site.get("name"), "group": "site", "w": site.get("width") or 0, "h": site.get("height") or 0}]
        # Each house floor's place on the site plan (the mobile's property view stacks them there).
        rows += [{"id": p["id"], "name": p.get("name"), "level": self.plan_level(p), "group": "house", "main": p["id"] == pr.get("main_plan"), "on_site": self.floor_on_site(p)} for p in house]
        order: list[str] = []
        for b in linked:
            if b.get("building") not in order:
                order.append(b.get("building"))
        for name in order:
            bl = [self.plans[str(b.get("plan_id"))] for b in linked if b.get("building") == name and str(b.get("plan_id")) in self.plans]
            bl.sort(key=lv)
            rows += [{"id": p["id"], "name": p.get("name"), "level": self.plan_level(p), "group": "building", "building": name} for p in bl]
        # The property's side views, after the buildings.
        seen = {r["id"] for r in rows}
        rows += [{"id": v, "name": self.plans[v].get("name"), "group": "view"} for v in (pr.get("views") or []) if v in self.plans and v not in seen]
        if plan.get("id") not in {r["id"] for r in rows}:
            return None
        return {"name": pr.get("name") or site.get("name"), "house": pr.get("house_name") or "House", "plans": rows}

    def plan_to_site(self, plan: dict[str, Any], x: float, y: float) -> tuple[float, float] | None:
        """0.15: a point of a property plan (% of its image) on the site plan. House floors go through the main
        floor (their house-frame alignment), the main floor through its site alignment. None = not linked."""
        site = self.site_plan()
        if not site:
            return None
        if plan is site:
            return float(x), float(y)
        main = self.plans.get((self.property or {}).get("main_plan", "")) or self.house_ref()
        if not main or not main.get("on_site"):
            return None
        if plan is not main:
            if plan not in self.house_floors():
                return None
            b = self.floor_box(plan, main)
            x, y = b["x"] + float(x) * b["w"] / 100, b["y"] + float(y) * b["h"] / 100
        box = self.site_box(main, site)
        return self.to_site(box, main, site, float(x), float(y)) if box else None

    def site_to_plan(self, plan: dict[str, Any], sx: float, sy: float) -> tuple[float, float] | None:
        """0.15: the inverse of plan_to_site."""
        site = self.site_plan()
        if not site:
            return None
        if plan is site:
            return float(sx), float(sy)
        main = self.plans.get((self.property or {}).get("main_plan", "")) or self.house_ref()
        box = main and self.site_box(main, site)
        if not box:
            return None
        sw, sh = site["width"], site["height"]
        k = box["w"] / 100 * sw / main["width"]
        dx, dy = (float(sx) - box["x"]) / 100 * sw, (float(sy) - box["y"]) / 100 * sh
        a = radians(box["a"])
        rx, ry = dx * cos(a) + dy * sin(a), -dx * sin(a) + dy * cos(a)  # turn back
        x, y = (rx / k / main["width"] + 0.5) * 100, (ry / k / main["height"] + 0.5) * 100
        if plan is not main:
            if plan not in self.house_floors():
                return None
            b = self.floor_box(plan, main)
            x, y = (x - b["x"]) * 100 / b["w"], (y - b["y"]) * 100 / b["h"]
        return round(x, 3), round(y, 3)

    def move_point(self, src: dict[str, Any], dst: dict[str, Any], x: float, y: float) -> tuple[float, float] | None:
        """0.15: a point of one property plan on another one, through the site plan."""
        s = self.plan_to_site(src, x, y)
        return self.site_to_plan(dst, *s) if s else None

    # ------------------------------------------------------------------ 0.15 Property wizard
    _GEOM = ("box", "light", "air", "opening", "touch")  # drawn in a plan's own coordinates: reset when moved

    def _item_area(self, key: str) -> str | None:
        """The HA area of a placed item (a device, or one entity of a split device)."""
        from homeassistant.helpers import device_registry as dr
        from homeassistant.helpers import entity_registry as er

        if key.startswith("entity:"):
            ent = er.async_get(self.hass).async_get(key[7:])
            if not ent:
                return None
            if ent.area_id:
                return ent.area_id
            key = ent.device_id or ""
        dev = dr.async_get(self.hass).async_get(key) if key else None
        return dev.area_id if dev else None

    @staticmethod
    def _inside(x: float, y: float, poly: list[list[float]]) -> bool:
        poly = flat_shape(poly)  # 0.15.2: curved sides (close enough without the plan's ratio, for counting)
        inside = False
        j = len(poly) - 1
        for i in range(len(poly)):
            xi, yi, xj, yj = poly[i][0], poly[i][1], poly[j][0], poly[j][1]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi:
                inside = not inside
            j = i
        return inside

    def _candidate_plans(self, site: dict[str, Any], main: dict[str, Any]) -> list[dict[str, Any]]:
        """The site plan, the main floor and the other house floors (one per level, as the house frame)."""
        floors = [p for p in self.house_floors() if p is not site and p is not main]
        return [site, main, *[p for p in floors if self.plan_level(p) != self.plan_level(main)]]

    @callback
    def property_check(self, site_id: str, main_id: str) -> dict[str, Any]:
        """0.15: what the wizard shows for a choice of site plan and main floor: every HA area that has a room
        on these plans (with its plans), and the other floors with their alignment."""
        from homeassistant.helpers import area_registry as ar

        site, main = self.plans.get(site_id), self.plans.get(main_id)
        if not site or not main or site is main:
            raise ValueError("choose two different plans")
        plans = self._candidate_plans(site, main)
        areas_reg = ar.async_get(self.hass)
        areas: dict[str, dict[str, Any]] = {}
        for p in plans:
            for aid in set(p.get("anchors") or {}) | set(p.get("shapes") or {}):
                a = areas.setdefault(aid, {"id": aid, "name": (ar_e.name if (ar_e := areas_reg.async_get_area(aid)) else aid), "plans": []})
                shape = (p.get("shapes") or {}).get(aid)
                n = sum(1 for k, v in (p.get("positions") or {}).items() if (self._inside(v["x"], v["y"], shape) if shape else self._item_area(k) == aid))
                a["plans"].append({"id": p["id"], "devices": n, "shape": bool(shape)})
        floors = [
            {"id": p["id"], "name": p.get("name"), "level": self.plan_level(p), "aligned": "x" in (p.get("align") or {})}
            for p in plans[2:]
        ]
        return {"areas": sorted(areas.values(), key=lambda a: a["name"].lower()), "floors": floors}

    def _carry_site(self, old: dict[str, Any], new: dict[str, Any], site: dict[str, Any]) -> dict[str, Any] | None:
        """Where the house sits on the site plan, expressed for another floor of the house:
        the new floor's centre and width through the old main floor's line-up; the same turn (floors share it)."""
        if not old or not old.get("on_site") or not site:
            return None
        b0 = self.site_box(old, site)
        ref = self.house_ref()
        if not b0 or ref is None or not (new.get("width") and new.get("height")):
            return None
        f0, f1 = self.floor_box(old, ref), self.floor_box(new, ref)
        if not f0["w"] or not f0["h"]:
            return None
        cx = ((f1["x"] + f1["w"] / 2) - f0["x"]) / f0["w"] * 100
        cy = ((f1["y"] + f1["h"] / 2) - f0["y"]) / f0["h"] * 100
        sx, sy = self.to_site(b0, old, site, cx, cy)
        on: dict[str, Any] = {"x": sx, "y": sy, "w": round(b0["w"] * f1["w"] / f0["w"], 3), "a": b0["a"]}
        if (old.get("on_site") or {}).get("fit") == "visual":
            on["fit"] = "visual"
        return on

    def _rebase_house(self, main: dict[str, Any]) -> None:
        """0.15: make the main floor the house frame's reference, keeping every floor where it is."""
        old = self.house_ref()
        if old is None or old is main or main not in self.house_floors():
            for p in self.plans.values():
                if p is not main:
                    p.pop("frame_ref", None)
            main["frame_ref"] = True
            return
        bm = self.floor_box(main, old)
        boxes = {p["id"]: self.floor_box(p, old) for p in self.house_floors()}
        sm = self.scale(main)
        for p in self.house_floors():
            if p is main:
                continue
            b = boxes[p["id"]]
            vis = (p.get("align") or {}).get("fit") == "visual" or (main.get("align") or {}).get("fit") == "visual"
            p["align"] = {"x": round((b["x"] - bm["x"]) * 100 / bm["w"], 3), "y": round((b["y"] - bm["y"]) * 100 / bm["h"], 3)}
            if vis:  # A size set by eye stays the same size against the new reference
                p["align"].update({"w": round(b["w"] * 100 / bm["w"], 3), "fit": "visual"})
            # Sizes between floors come from the metres; without them a floor is fitted to the
            # new reference, so its size may change: it asks to be checked (cleared when it is aligned again).
            sp = self.scale(p)
            if not (sp["x"] and sm["x"]):
                p["align_check"] = True
        main["align"] = {}
        for p in self.plans.values():
            p.pop("frame_ref", None)
        main["frame_ref"] = True

    def _resolve_areas(self, choices: dict[str, str]) -> list[dict[str, Any]]:
        """0.15: each HA area sits on one plan of the property. The other plans lose its room, and what lies in
        that room moves along (positions through the alignment; drawn shapes such as light shapes are reset)."""
        site = self.site_plan()
        main = self.plans.get((self.property or {}).get("main_plan", ""))
        if not site or not main:
            return []
        plans = self._candidate_plans(site, main)
        report: list[dict[str, Any]] = []
        for aid, wid in choices.items():
            win = self.plans.get(wid)
            if win not in plans:
                continue
            for lose in plans:
                if lose is win or not (aid in (lose.get("anchors") or {}) or aid in (lose.get("shapes") or {})):
                    continue
                shape = (lose.get("shapes") or {}).get(aid)
                anchor = (lose.get("anchors") or {}).get(aid)
                if anchor and aid not in win["anchors"] and (pt := self.move_point(lose, win, anchor["x"], anchor["y"])):
                    win["anchors"][aid] = {**anchor, "x": pt[0], "y": pt[1]}
                if shape and aid not in win["shapes"]:
                    pts = [self.move_point(lose, win, q[0], q[1]) for q in shape]
                    if all(pts):
                        win["shapes"][aid] = [[round(q[0], 3), round(q[1], 3)] for q in pts]
                moved = reset = kept = 0
                for key, pos in list((lose.get("positions") or {}).items()):
                    if not (self._inside(pos["x"], pos["y"], shape) if shape else self._item_area(key) == aid):
                        continue
                    if key not in win["positions"]:
                        pt = self.move_point(lose, win, pos["x"], pos["y"])
                        if pt is None:
                            kept += 1
                            continue
                        reset += any(k in pos for k in self._GEOM)
                        win["positions"][key] = {k: v for k, v in pos.items() if k not in self._GEOM} | {"x": pt[0], "y": pt[1]}
                        moved += 1
                    del lose["positions"][key]
                if kept:
                    continue  # not lined up: leave this room where it is
                lose["anchors"].pop(aid, None)
                lose["shapes"].pop(aid, None)
                report.append({"area": aid, "from": lose["id"], "to": win["id"], "moved": moved, "reset": reset})
        return report

    def _same_place(self, plan: dict[str, Any]) -> list[dict[str, Any]]:
        """0.15: the plans a device of this plan can be split across: the property's plans, else the plan alone."""
        plans = self.property_plans()
        return plans if any(p is plan for p in plans) else [plan]

    def placed_in_property(self, device_id: str, plan: dict[str, Any]) -> bool:
        """0.15: a split entity's device is placed on this plan or on another plan of the same property."""
        return any(device_id in (p.get("positions") or {}) for p in self._same_place(plan))

    def split_away(self, device_id: str, plan: dict[str, Any]) -> set[str]:
        """0.15: the entities of a device that have their own spot on another plan of the property."""
        out: set[str] = set()
        for p in self._same_place(plan):
            if p is plan:
                continue
            for key, pos in (p.get("positions") or {}).items():
                if key.startswith("entity:") and pos.get("of") == device_id:
                    out.add(key[7:])
        return out

    def _give_back(self, site: dict[str, Any], main: dict[str, Any]) -> list[dict[str, Any]]:
        """0.15 Option 1, back to "keep managing on the site plan": the house floorplan's rooms and devices go
        back to the site plan (through the alignment); the house then shows them from there."""
        n = 0
        for aid, a in list((main.get("anchors") or {}).items()):
            if aid.startswith("__"):
                continue
            pt = self.move_point(main, site, a["x"], a["y"])
            if pt and aid not in site["anchors"]:
                site["anchors"][aid] = {**a, "x": pt[0], "y": pt[1]}
                shape = (main.get("shapes") or {}).get(aid)
                if shape and (q := [self.move_point(main, site, p[0], p[1]) for p in shape]) and all(q):
                    site["shapes"][aid] = [[round(x, 3), round(y, 3)] for x, y in q]
            main["anchors"].pop(aid, None)
            main["shapes"].pop(aid, None)
        for key, pos in list((main.get("positions") or {}).items()):
            pt = self.move_point(main, site, pos["x"], pos["y"])
            if pt is None:
                continue
            if key not in site["positions"]:
                site["positions"][key] = {k: v for k, v in pos.items() if k not in self._GEOM} | {"x": pt[0], "y": pt[1]}
                n += 1
            del main["positions"][key]
        return [{"area": None, "from": main["id"], "to": site["id"], "moved": n, "reset": 0}] if n else []

    def container_source(self, plan: dict[str, Any]) -> dict[str, Any] | None:
        """0.15 Option 1, "keep managing on the site plan": the house floorplan shows the site plan's rooms and
        devices that lie inside it, as its own (through the alignment). Returns the site plan, else None."""
        pr = self.property or {}
        if pr.get("manage") != "site" or plan.get("id") != pr.get("main_plan"):
            return None
        site = self.plans.get(pr.get("site_plan", ""))
        return site if site is not None and site is not plan else None

    def _take_over(self, site: dict[str, Any], main: dict[str, Any], chosen: dict[str, str] | None = None) -> list[dict[str, Any]]:
        """0.15 Option 1, "move them to the house floorplan": the rooms whose pin lies inside the house go to it
        with what is in them; then the devices left inside the house's outline. a room the
        user placed (across the edge) follows that choice, and the devices in a room kept outside stay with it."""
        def inside(x: float, y: float) -> tuple[float, float] | None:
            pt = self.site_to_plan(main, x, y)
            return pt if pt and 0 <= pt[0] <= 100 and 0 <= pt[1] <= 100 else None

        chosen = chosen or {}
        choices = {aid: main["id"] for aid, a in (site.get("anchors") or {}).items() if not aid.startswith("__") and aid not in chosen and inside(a["x"], a["y"])}
        report = self._resolve_areas(choices)
        kept = [shape for aid, wid in chosen.items() if wid == site["id"] and (shape := (site.get("shapes") or {}).get(aid))]
        n = 0
        for key, pos in list((site.get("positions") or {}).items()):
            pt = inside(pos["x"], pos["y"])
            if pt is None or any(self._inside(pos["x"], pos["y"], sh) for sh in kept):
                continue
            if key not in main["positions"]:
                main["positions"][key] = {k: v for k, v in pos.items() if k not in self._GEOM} | {"x": pt[0], "y": pt[1]}
                n += 1
            del site["positions"][key]
        if n:
            report.append({"area": None, "from": site["id"], "to": main["id"], "moved": n, "reset": 0})
        return report

    @callback
    def set_property(self, prop: dict[str, Any], areas: dict[str, str] | None = None) -> dict[str, Any]:
        """0.15: save the property from the wizard: the site plan, the main floor (and where it sits on the site
        plan), and which plan each shared HA area belongs to."""
        site, main = self.plans.get(prop["site_plan"]), self.plans.get(prop["main_plan"])
        if not site or not main or site is main:
            raise ValueError("choose two different plans")
        # A new main floor takes over the house's place on the site plan (only the reference
        # changes; nothing moves), unless the save brings its own line-up.
        old_main = self.plans.get((self.property or {}).get("main_plan", ""))
        carried = self._carry_site(old_main, main, site) if "on_site" not in prop and old_main is not None and old_main is not main else None
        for p in self.plans.values():
            p.pop("site", None)
            if p is not main:
                p.pop("on_site", None)
        option = int(prop.get("option") or 2)
        was = (self.property or {}).get("manage") if (self.property or {}).get("done") else None
        # The main floor before there was a property: Remove property gives it back.
        pre_ref = (self.property or {}).get("pre_ref") if self.property else next((p["id"] for p in self.plans.values() if p.get("frame_ref")), None)
        if main.get("kind") != "floor":
            main["kind"] = "floor"
        main.pop("own", None)  # the main floor is always in the house
        if option == 1 and site.get("floor_id") and not main.get("floor_id"):
            # Option 1: the detailed plan was the ground floor in HA; that floor goes to the house floorplan.
            main["floor_id"], main["level"] = site["floor_id"], site.get("level")
        if site.get("kind") == "floor" or site.get("level") is not None:
            site.update({"kind": "view", "floor_id": None, "level": None})
        site["site"] = True
        self._rebase_house(main)
        on = prop.get("on_site") if "on_site" in prop else carried
        if on is not None:
            self.update_plan(main["id"], {"on_site": on})
        old_id = (self.property or {}).get("id")
        old_place = {str(b.get("plan_id")): b.get("place") for b in ((self.property or {}).get("linked") or [])}
        self.property = {
            # The property's own id, made once and kept (one property now; room for more later).
            "id": old_id or uuid.uuid4().hex[:12],
            "name": (prop.get("name") or "Home").strip()[:40],
            "location": prop.get("location") or None,
            "site_plan": site["id"],
            "main_plan": main["id"],
            "option": option,
            **({"pre_ref": pre_ref} if pre_ref else {}),
            **({"manage": prop["manage"]} if option == 1 and prop.get("manage") in ("site", "move") else {}),
            "linked": [
                {
                    "plan_id": b["plan_id"],
                    "building": (str(b.get("building") or self.plans[b["plan_id"]].get("name") or "Building").strip()[:40]),
                    # Where the building stands on the site plan and its turn (Line up): for north only, never drawn
                    **({"place": pl} if (pl := _clean_place(b["place"] if "place" in b else old_place.get(b["plan_id"]))) else {}),
                }
                for b in (prop.get("linked") or [])
                if b.get("plan_id") in self.plans and b["plan_id"] not in (site["id"], main["id"])
            ],
            # The house's floors (explicit; the wizard sends them on Finish / Save).
            "house": self._house_list(prop, site, main),
            # Side views of the property (plans without a level); kept when a
            # save doesn't send them.
            "views": [
                str(v) for v in (prop["views"] if isinstance(prop.get("views"), list) else (self.property or {}).get("views") or [])
                if str(v) in self.plans and str(v) not in (site["id"], main["id"])
            ],
            "site_devices": prop.get("site_devices") is not False,
            "house_overlay": prop.get("house_overlay") is not False,
            "house_opacity": int(prop.get("house_opacity") or 70),
            "done": bool(prop.get("done")),
            # The house's own name (a building of the property); "House" by default.
            "house_name": (str(prop.get("house_name") or (self.property or {}).get("house_name") or "House").strip()[:40]) or "House",
        }
        self._north_fill()
        report = self._resolve_areas(areas or {})
        if self.property["done"] and self.property.get("manage") == "move":
            report += self._take_over(site, main, areas)
        elif self.property["done"] and self.property.get("manage") == "site" and was == "move":
            report += self._give_back(site, main)  # switched back: the house shows them from the site plan
        self._save()
        for pid in self.plans:
            async_dispatcher_send(self.hass, SIGNAL_PLAN_UPDATED, pid)
        return {"property": self.property, "moved": report}

    def _house_list(self, prop: dict[str, Any], site: dict[str, Any], main: dict[str, Any]) -> list[str]:
        """The list sent, else the property's own, else the Editor's implicit house."""
        cur = (self.property or {}).get("house")
        ids = prop["house"] if isinstance(prop.get("house"), list) else cur if isinstance(cur, list) else self._seed_house(main["id"])
        linked = {str(b.get("plan_id")) for b in (prop.get("linked") or [])}
        out = [main["id"]]
        for i in ids:
            if i in self.plans and i not in out and i != site["id"] and i not in linked:
                out.append(i)
        return out

    @callback
    def delete_property(self) -> None:
        """Remove property: the property goes, and with it what it made: a plan cut out of the site plan leaves
        the house (it stays a plan, with what is on it) and the main floor from before the property comes back.
        Plans, rooms and positions stay."""
        pre_ref = (self.property or {}).get("pre_ref")
        self.property = None
        for p in self.plans.values():
            if p.get("cut_from"):
                p["own"] = True
                p.pop("frame_ref", None)
            else:
                # 0.15.1: "outside the house" only means something within a property; without one
                # there is no way to undo it, so the floor goes back to the house (Align works again).
                p.pop("own", None)
            p.pop("site", None)
            p.pop("on_site", None)
            p.pop("cut_from", None)
        if pre_ref in self.plans:
            for p in self.plans.values():
                p.pop("frame_ref", None)
            self.plans[pre_ref]["frame_ref"] = True
        self._save()
        for pid in self.plans:
            async_dispatcher_send(self.hass, SIGNAL_PLAN_UPDATED, pid)

    def north_group(self) -> dict[str, float]:
        """Property orientation v1: the site plan and the house floors, each with its turn on the site plan
        (north = site north − turn, clockwise). The house floors have the main floor's turn (floors line up
        without an angle); the site plan has none. Empty without a finished property."""
        pr = self.property or {}
        site, main = self.site_plan(), self.plans.get(pr.get("main_plan", ""))
        if not pr.get("done") or not site or not main or site is main:
            return {}
        a = float((main.get("on_site") or {}).get("a") or 0) % 360.0
        grp = {p["id"]: a for p in self.house_plans() if p is not site}
        grp[main["id"]] = a
        grp[site["id"]] = 0.0
        return grp

    def _north_bases(self, grp: dict[str, float]) -> dict[str, float]:
        """Each set north of the group, as the site north it stands for."""
        return {pid: (float(self.plans[pid]["north"]) + off) % 360.0 for pid, off in grp.items() if pid in self.plans and self.plans[pid].get("north") is not None}

    def north_check(self) -> dict[str, Any] | None:
        """An older property whose site plan and house floors have different norths: the user chooses which
        one counts (the main floor recommended). None when they agree or there is no property."""
        grp = self.north_group()
        bases = self._north_bases(grp)
        if len(bases) < 2:
            return None
        ref = next(iter(bases.values()))
        if all(min(abs(b - ref), 360.0 - abs(b - ref)) < 1.0 for b in bases.values()):
            return None
        main_id, site_id = (self.property or {}).get("main_plan"), self.site_plan()["id"]
        order = [main_id, site_id, *[i for i in grp if i not in (main_id, site_id)]]
        return {"main": main_id, "plans": [{"id": i, "name": self.plans[i].get("name"), "north": self.plans[i].get("north")} for i in order if i in bases]}

    def sync_north(self, src_id: str | None = None) -> bool:
        """One north for the property, from the site plan's north (S):
        - the site plan and the house floors: S − the house's turn on the site;
        - each other building: S − its own turn (property.linked[].place.a, from Line up). A building not lined
          up gets its turn once, from the north it had (S − that north), else 0°.

        src_id: the plan whose north the user just set. A house plan sets S (also to clear it); a building sets
        only its own turn. Without it, a set north fills the gaps; nothing changes while the site plan and the
        house disagree (north_check), and without S each building keeps its own north."""
        grp = self.north_group()
        if not grp:
            return False
        changed = False
        pr = self.property or {}
        src = None
        if src_id in grp:
            src = self.plans[src_id]
        elif self.north_check() is None:
            order = [pr.get("main_plan"), self.site_plan()["id"], *grp]
            src = next((self.plans[i] for i in order if i in grp and self.plans[i].get("north") is not None), None)
        if src is not None:
            v = src.get("north")
            S = None if v is None else (float(v) + grp[src["id"]]) % 360.0
            for pid, off in grp.items():
                p = self.plans.get(pid)
                nv = None if S is None else round((S - off) % 360.0, 1)
                if p is not None and p.get("north") != nv:
                    p["north"] = nv
                    changed = True
        sn = self.site_plan().get("north")
        if sn is None or self.north_check() is not None:
            return changed
        for b in pr.get("linked") or []:
            p = self.plans.get(str(b.get("plan_id")))
            if p is None:
                continue
            place = b.get("place") if isinstance(b.get("place"), dict) else {}
            if p["id"] == src_id and p.get("north") is not None:
                t = (float(sn) - float(p["north"])) % 360.0  # a building's own north: its turn on the site follows
            elif place.get("a") is not None:
                t = float(place["a"]) % 360.0
            else:
                t = (float(sn) - float(p["north"])) % 360.0 if p.get("north") is not None else 0.0
            if place.get("a") is None or abs(float(place["a"]) - t) > 0.004:
                b["place"] = {**place, "a": round(t, 2)}
                changed = True
            nv = round((float(sn) - t) % 360.0, 1)
            if p.get("north") != nv:
                p["north"] = nv
                changed = True
        return changed

    def _north_fill(self) -> bool:
        """At load and on a property save: the gaps filled from the north that is set (never over a conflict)."""
        return self.sync_north()

    def house_plans(self) -> list[dict[str, Any]]:
        """The house's floors with a property: the main floor and the plans in its list,
        nothing else (a new floor plan never joins by itself). Without a property: every floor plan."""
        pr = self.property
        if not pr or not isinstance(pr.get("house"), list):
            return [p for p in self.plans.values() if p.get("kind") == "floor" and not p.get("own") and p["id"] not in self.linked_ids()]
        ids = [pr.get("main_plan"), *[i for i in pr["house"] if i != pr.get("main_plan")]]
        lids = self.linked_ids()
        found = [self.plans.get(str(i)) for i in ids]
        return [q for q in found if q and q.get("kind") == "floor" and not q.get("site") and q["id"] not in lids]

    def _seed_house(self, main_id: str | None) -> list[str]:
        """A property without its own list starts from the floors the Editor showed in the
        house: the main floor and the house frame's floors (one per level). Never the site plan."""
        prop, self.property = self.property, None  # the implicit rule, without a list
        try:
            ids = [p["id"] for p in self.house_floors(lead_id=main_id)]
        finally:
            self.property = prop
        if main_id and main_id in self.plans and main_id not in ids:
            ids.insert(0, main_id)
        return [i for i in ids if not self.plans[i].get("site")]

    def house_floors(self, lead_id: str | None = None) -> list[dict[str, Any]]:
        """0.12.1: the floors that make up the house frame: one plan per level, the first of that level.
        A second plan on the same level (a garden, the other half of a big floor) sits beside it and keeps
        its own frame, so it doesn't change the size of the house on the other floors.
        with a property, only its house floors (house_plans) count."""
        out: list[dict[str, Any]] = []
        seen: set[Any] = set()
        # The main floor (else the framed reference) leads its level: another plan on the
        # same level sits beside it instead of pushing it out of the house.
        lead = self.plans.get(lead_id or (self.property or {}).get("main_plan", "")) or next((p for p in self.plans.values() if p.get("frame_ref")), None)
        members = self.house_plans()
        order = [lead, *[p for p in members if p is not lead]] if lead in members else members
        for p in order:
            lv = self.plan_level(p)
            if lv is not None and lv in seen:
                continue
            seen.add(lv)
            if p.get("width") and p.get("height"):
                out.append(p)
        return out

    def house_ref(self) -> dict[str, Any] | None:
        """0.8.2: the floor whose frame is the house frame: the one framed first, else the first floor."""
        floors = self.house_floors()
        if not floors:
            return None
        return next((p for p in floors if p.get("frame_ref")), None) or next((p for p in floors if p.get("frame")), None) or floors[0]

    def floor_box(self, plan: dict[str, Any], ref: dict[str, Any]) -> dict[str, float]:
        """Where a floor's image sits in the house, in % of the reference floor's image (x, y = top left).

        Both measured: one metre is equally long on every floor, per direction (this also evens out a slightly
        stretched picture). Otherwise the picture keeps its own shape and fits the reference's size.
        The position is the floor's own alignment, else centred."""
        if plan is ref:
            return {"x": 0.0, "y": 0.0, "w": 100.0, "h": 100.0}
        s, r = self.scale(plan), self.scale(ref)
        al = plan.get("align") or {}
        if al.get("fit") == "visual" and al.get("w"):
            # The size set by eye; the picture keeps its own shape.
            w = float(al["w"])
            h = w * (plan["height"] / plan["width"]) * (ref["width"] / ref["height"])
        elif s["x"] and s["y"] and r["x"] and r["y"]:
            w = plan["width"] * s["x"] / (ref["width"] * r["x"]) * 100
            h = plan["height"] * s["y"] / (ref["height"] * r["y"]) * 100
        else:
            a_f = plan["width"] / plan["height"]
            a_r = ref["width"] / ref["height"]
            w, h = (100.0, 100 * a_r / a_f) if a_f > a_r else (100 * a_f / a_r, 100.0)
        x = float(al["x"]) if "x" in al else (100 - w) / 2
        y = float(al["y"]) if "y" in al else (100 - h) / 2
        return {"x": x, "y": y, "w": w, "h": h}

    def effective_frame(self, plan: dict[str, Any]) -> dict[str, Any]:
        """0.8.2: the frame a plan is shown with. Floors share one house frame: every floor's picture (scaled and
        aligned as in floor_box) inside one outer box = all floors together + the space set on the reference
        floor; each floor gets that box as its own frame, so switching floors keeps the same size.
        Views (and a house with one floor) use their own frame. Values: % of this plan's image per side;
        "aspect": the outer box's width / height in screen pixels."""
        own = dict(plan.get("frame") or {})
        ref = self.house_ref()
        floors = self.house_floors()
        if plan not in floors or ref is None or len(floors) < 2:
            return own
        boxes = {p["id"]: self.floor_box(p, ref) for p in floors}
        x1 = min(b["x"] for b in boxes.values())
        y1 = min(b["y"] for b in boxes.values())
        x2 = max(b["x"] + b["w"] for b in boxes.values())
        y2 = max(b["y"] + b["h"] for b in boxes.values())
        rf = ref.get("frame") or {}
        x1 -= float(rf.get("l", 0))
        x2 += float(rf.get("r", 0))
        y1 -= float(rf.get("t", 0))
        y2 += float(rf.get("b", 0))
        b = boxes[plan["id"]]
        return {
            "t": round((b["y"] - y1) * 100 / b["h"], 3),
            "b": round((y2 - b["y"] - b["h"]) * 100 / b["h"], 3),
            "l": round((b["x"] - x1) * 100 / b["w"], 3),
            "r": round((x2 - b["x"] - b["w"]) * 100 / b["w"], 3),
            "aspect": round(((x2 - x1) * ref["width"]) / ((y2 - y1) * ref["height"]), 5),
            "house": True,
            "ref": ref["id"],
            "box": {k: round(v, 3) for k, v in b.items()},
        }

    @callback
    def _ref_box(self, plan: dict[str, Any]) -> dict[str, float] | None:
        ref = self.house_ref()
        if ref is None or plan is ref or plan not in self.house_floors():
            return None
        return {k: round(float(v), 4) for k, v in self.floor_box(plan, ref).items() if k in ("x", "y", "w", "h")}

    def plan_public(self, plan_id: str) -> dict[str, Any]:
        plan = self.plans[plan_id]
        return {
            "id": plan["id"],
            "name": plan["name"],
            "kind": plan["kind"],
            "floor_id": plan["floor_id"],
            "level": self.plan_level(plan),
            "image_type": plan["image_type"],
            "frame": plan.get("frame") or {},
            "frame_eff": self.effective_frame(plan),
            "frame_ref": bool(plan.get("frame_ref")),
            "own": bool(plan.get("own")),  # 0.14.9.29: a floor outside the house
            # One of the property's house floors (the explicit list)
            "in_house": bool(self.property) and any(p is plan for p in self.house_plans()),
            "cut_from": plan.get("cut_from"),  # Cut out of this site plan (Option 1)
            "align": plan.get("align") or {},
            "align_check": bool(plan.get("align_check")),  # re-check after a new main floor
            "site": bool(plan.get("site")),  # 0.15: the site plan
            "on_site": plan.get("on_site") or {},
            "on_site_eff": self.site_box(plan),
            "ref_box": self._ref_box(plan),  # 0.15: where this floor sits on the house reference floor (% of it)
            "image_url": self.image_url(plan),
            "image_fallback_url": self.fallback_url(plan),
            "image_source": "ha" if plan.get("image_external") else ("upload" if plan.get("image") else None),
            "width": plan.get("width") or 0,
            "height": plan.get("height") or 0,
            "orig_size": plan.get("orig_size"),
            "positions": plan["positions"],
            "anchors": plan["anchors"],
            "refs": plan["refs"],
            "hidden_rooms": plan.get("hidden_rooms", []),
            "sort": plan.get("sort", 0),
            "bonds": plan.get("bonds", {}),
            "bond_meta": plan.get("bond_meta", {}),
            "phantoms": plan.get("phantoms", {}),
            "anchors_centered": bool(plan.get("anchors_centered")),
            "shapes": plan.get("shapes", {}),
            "reader": plan.get("reader", {}),  # 0.15.3: rooms from the picture (Floorplan Editor only)
            "openings": plan.get("openings", {}),  # 0.15.12: Doors & windows (Floorplan Editor only, for now)
            "op_skip": plan.get("op_skip", {}),
            "op_legacy": plan.get("op_legacy", {}),  # MG-1: old bars kept after Upgrade, for support only
            "north": plan.get("north"),  # 0.13.9.5: where north points on the image, ° clockwise from up
            "basemap": plan.get("basemap"),  # a live map behind the plan; its place and turn are geo and north
            "geo": plan.get("geo"),  # Align on map: the picture's centre on the map; its turn is −north, its size the measurements
            "light_bounds": plan.get("light_bounds"),  # Lighting boundaries; None: as before (the detected walls)
            "ceiling": plan.get("ceiling") or 2.6,  # 0.14.9.14: the floor's ceiling height (m)
            "robots": plan.get("robots", {}),
            "cleaned": plan.get("cleaned", {}),
            "clean_log": plan.get("clean_log", {}),
            "room_area": plan.get("room_area", {}),
            "pace": plan.get("pace", {}),
            "pace_default": plan.get("pace_default", 7),
            "device_id": self.plan_device_id(plan_id),
            "image_entity": self.entity_id_for(plan_id, "image"),
            "sensor_entity": self.entity_id_for(plan_id, "sensor"),
        }

    @callback
    def plan_device_id(self, plan_id: str) -> str | None:
        """The HA device that represents this plan (created by its entities)."""
        device = find_plan_device(self.hass, plan_id)
        return device.id if device else None

    @callback
    def entity_id_for(self, plan_id: str, platform: str) -> str | None:
        from homeassistant.helpers import entity_registry as er

        unique = f"{DOMAIN}_{plan_id}" if platform == "sensor" else f"{DOMAIN}_{plan_id}_image"
        return er.async_get(self.hass).async_get_entity_id(platform, DOMAIN, unique)

    @callback
    def state_public(self) -> dict[str, Any]:
        return {
            "plans": [self.plan_public(pid) for pid in self.plans],
            "skipped": sorted(self.skipped),
            "seen": sorted(self.seen),
            "main_entity": self.main_entity,
            "device_opts": self.device_opts,
            "setup_done": self.setup_done,
            "inclusion": self.inclusion,  # 0.15.9
            "ai_share": self.ai_share,
            "property": self.property,  # 0.15
            "north_check": self.north_check(),  # existing plans of the property with different norths
        }

    @staticmethod
    def image_url(plan: dict[str, Any]) -> str | None:
        if plan.get("image_external"):
            return plan["image_external"]
        if not plan.get("image"):
            return None
        return f"{IMAGES_URL}/{plan['image']}?v={plan.get('image_version', 0)}"

    @staticmethod
    def fallback_url(plan: dict[str, Any]) -> str | None:
        """Backup copy of an image picked from HA, used if the original goes missing."""
        if not plan.get("image_external") or not plan.get("image_backup"):
            return None
        return f"{IMAGES_URL}/{plan['image_backup']}?v={plan.get('image_version', 0)}"

    def www_path(self, url: str | None) -> Path | None:
        """Disk path of a /local/... URL (inside config/www), or None."""
        if not url:
            return None
        path = unquote(urlparse(url).path)
        if not path.startswith("/local/"):
            return None
        www = Path(self.hass.config.path("www")).resolve()
        target = (www / path[len("/local/"):]).resolve()
        if www not in target.parents:
            return None
        return target

    def read_image(self, plan: dict[str, Any]) -> tuple[bytes, str] | None:
        """Bytes + content type of the plan image (blocking, run in executor)."""
        candidates: list[Path] = []
        if plan.get("image_external"):
            www = self.www_path(plan["image_external"])
            if www is not None:
                candidates.append(www)
            if plan.get("image_backup"):
                candidates.append(self.images_path / plan["image_backup"])
        elif plan.get("image"):
            candidates.append(self.images_path / plan["image"])
        for path in candidates:
            if path.is_file():
                ext = path.suffix.lower().lstrip(".")
                ctype = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}.get(ext, "image/png")
                return path.read_bytes(), ctype
        return None

    def list_www_images(self) -> list[dict[str, Any]]:
        """Images in config/www that can be used as a plan (blocking)."""
        www = Path(self.hass.config.path("www"))
        found: list[dict[str, Any]] = []
        if not www.is_dir():
            return found
        for root, dirs, files in os.walk(www):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d != "community"]
            for name in files:
                if not name.lower().endswith(WWW_IMAGE_EXT) or name.startswith("."):
                    continue
                path = Path(root) / name
                try:
                    st = path.stat()
                except OSError:
                    continue
                if st.st_size > 15 * 1024 * 1024:
                    continue
                rel = path.relative_to(www).as_posix()
                found.append({"url": f"/local/{rel}", "name": rel, "size": st.st_size, "mtime": int(st.st_mtime)})
        found.sort(key=lambda f: -f["mtime"])
        return found[:MAX_WWW_IMAGES]

    @callback
    def create_plan(
        self,
        name: str,
        kind: str = "floor",
        floor_id: str | None = None,
        level: int | None = None,
        image_type: str = "top",
    ) -> dict[str, Any]:
        base = slugify(name) or "plan"
        plan_id = base
        i = 2
        while plan_id in self.plans:
            plan_id = f"{base}_{i}"
            i += 1
        plan = {
            "id": plan_id,
            "name": name.strip() or plan_id,
            "kind": kind if kind in PLAN_KINDS else "floor",
            "floor_id": floor_id,
            "level": level,
            "image_type": image_type if image_type in IMAGE_KINDS else "top",
            # Lighting boundaries (John 15 Dec): a new plan starts on Automatic; a plan without it (made before,
            # or restored from an older backup) keeps the light it always had (the detected walls)
            "light_bounds": "auto",
        }
        self._defaults(plan)
        self.plans[plan_id] = plan
        self._save()
        persistent_notification.async_dismiss(self.hass, START_NOTIFICATION_ID)
        async_dispatcher_send(self.hass, SIGNAL_PLAN_ADDED, plan_id)
        return plan

    @callback
    def update_plan(self, plan_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        plan = self.plans[plan_id]
        if changes.get("width") and changes.get("height"):  # 0.11 Fix proportions
            if not plan.get("orig_size"):
                plan["orig_size"] = [plan.get("width") or 0, plan.get("height") or 0]
            plan["width"] = int(changes["width"])
            plan["height"] = int(changes["height"])
        if changes.get("reset_size") and plan.get("orig_size"):  # 0.11 Reset proportions
            plan["width"], plan["height"] = plan["orig_size"]
            plan.pop("orig_size", None)
        if "name" in changes and changes["name"].strip():
            plan["name"] = changes["name"].strip()
        if changes.get("kind") in PLAN_KINDS:
            plan["kind"] = changes["kind"]
        if "floor_id" in changes:
            plan["floor_id"] = changes["floor_id"] or None
        if "level" in changes:
            plan["level"] = changes["level"]
        if changes.get("image_type") in IMAGE_KINDS:
            plan["image_type"] = changes["image_type"]
        if changes.get("ceiling"):  # 0.14.9.14: devices "on the ceiling" (at the old height) follow a new ceiling
            old, new = float(plan.get("ceiling") or 2.6), round(float(changes["ceiling"]), 2)
            for pos in plan.get("positions", {}).values():
                for rec in (pos, pos.get("box") or {}):
                    if isinstance(rec.get("h"), (int, float)) and abs(rec["h"] - old) < 0.005:
                        rec["h"] = new
            plan["ceiling"] = new
        # op_mask (0.15.17 setting, removed 14 Dec): still accepted from older backups (websocket.py), not stored
        if "basemap" in changes:  # a live map behind the plan (its source, the dimming outside the boundary, the boundary)
            bm = _clean_basemap(changes["basemap"])
            if bm is None:
                plan.pop("basemap", None)
            else:
                plan["basemap"] = bm
        if "geo" in changes:  # Align on map: where the picture's centre is on the map (lat / lon); None removes it
            g = _clean_geo(changes["geo"])
            if g is None:
                plan.pop("geo", None)
            else:
                plan["geo"] = g
        if "light_bounds" in changes:  # Lighting boundaries: auto / walls / both; None = as before (the detected walls)
            lb = changes["light_bounds"]
            if lb in LIGHT_BOUNDS:
                plan["light_bounds"] = lb
            else:
                plan.pop("light_bounds", None)
        if "north" in changes:  # 0.13.9.5: compass words for AI assistants and actions
            plan["north"] = None if changes["north"] is None else round(float(changes["north"]) % 360.0, 1)
        if "positions" in changes:
            plan["positions"] = {
                key: _clean_pos(pos) for key, pos in changes["positions"].items()
            }
        if "anchors" in changes:
            plan["anchors"] = {
                key: {"x": round(float(p["x"]), 3), "y": round(float(p["y"]), 3)}
                for key, p in changes["anchors"].items()
            }
        if "shapes" in changes:
            # #111: room shapes, {area_id: [[x, y], ...]} in percent, 3..40 corners.
            shapes = {}
            for aid, pts in (changes["shapes"] or {}).items():
                if not isinstance(pts, list) or len(pts) < 3:
                    continue
                # A third value 1 = the edge from this corner to the next is open (no wall): light passes.
                # 0.15.2: a fourth value = that side's bulge (a curved wall, -1..1; shapes.py).
                def _pt(p: list) -> list:
                    xy = [round(min(100.0, max(0.0, float(p[0]))), 3), round(min(100.0, max(0.0, float(p[1]))), 3)]
                    bulge = round(max(-1.0, min(1.0, float(p[3]))), 3) if len(p) > 3 and p[3] else 0
                    if bulge:
                        return [*xy, 1 if p[2] else 0, bulge]
                    return xy + ([1] if len(p) > 2 and p[2] else [])

                shapes[str(aid)] = [_pt(p) for p in pts[:40]]
            plan["shapes"] = shapes
        if "reader" in changes:
            # 0.15.3: rooms from the picture (Floorplan Editor). mid = the rooms whose name was placed as the middle
            # of the room; read = the outlines the reader gave, as given: a shape that still equals its entry is
            # "as read" and may be read again, any other shape is the user's and is never touched.
            rd = changes["reader"] or {}
            plan["reader"] = {
                "mid": sorted({str(a) for a in rd.get("mid") or []}),
                "read": {
                    str(a): [[round(min(100.0, max(0.0, float(p[0]))), 3), round(min(100.0, max(0.0, float(p[1]))), 3)] for p in pts[:40]]
                    for a, pts in (rd.get("read") or {}).items()
                    if isinstance(pts, list) and len(pts) >= 3
                },
                # 0.15.5: the names Auto-Shape found no shape for ("No shape found")
                "none": sorted({str(a) for a in rd.get("none") or []}),
                # 0.15.8: shapes the reader marked as a guess: [kind, the other rooms of one open space…]
                "unsure": {
                    str(a): [str(x) for x in v[:24]]
                    for a, v in (rd.get("unsure") or {}).items()
                    if isinstance(v, list) and v
                },
                # 0.15.9: the rooms whose shape came from the reading (also when changed by hand since)
                "from": sorted({str(a) for a in rd.get("from") or []}),
                # 0.15.9: what the reading found between two rooms: [room, room, "open" | "door", the places of the
                # openings as boxes in % of the plan]. The light on the cards passes there.
                "links": [
                    [str(v[0]), str(v[1]), v[2], [[round(min(100.0, max(0.0, float(c))), 2) for c in box[:4]] for box in (v[3] if len(v) > 3 and isinstance(v[3], list) else [])[:8] if isinstance(box, list) and len(box) >= 4]]
                    for v in (rd.get("links") or [])[:400]
                    if isinstance(v, list) and len(v) >= 3 and v[2] in ("open", "door")
                ],
            }
            # 0.15.9: the walls read from the picture, cleaned by the rooms, as a short text (a mask w × h): they stop
            # the light of a lamp in a room without a shape.
            wl = rd.get("walls")
            if isinstance(wl, dict) and isinstance(wl.get("d"), str) and len(wl["d"]) <= 400000:
                try:
                    plan["reader"]["walls"] = {"w": int(wl["w"]), "h": int(wl["h"]), "d": wl["d"], "of": str(wl.get("of") or "")[:80]}
                except (KeyError, TypeError, ValueError):
                    pass
            # L12 (John 19 Dec 23:48): the openings the reading found that the user did not set up, for the light on the
            # cards (every kind of light passes them): [kind, x1, y1, x2, y2, outside side -1 / 0 / 1, wall thickness %]
            fo = []
            for v in (rd.get("ops") or [])[:300]:
                try:
                    if isinstance(v, list) and len(v) >= 6 and v[0] in ("door", "window", "passage"):
                        fo.append([v[0], *[round(min(100.0, max(0.0, float(c))), 2) for c in v[1:5]], int(v[5]) if int(v[5]) in (-1, 0, 1) else 0, round(min(10.0, max(0.0, float(v[6]))), 3) if len(v) > 6 and v[6] else 0])
                except (TypeError, ValueError):
                    continue
            if isinstance(rd.get("ops"), list):
                plan["reader"]["ops"] = fo
        if "openings" in changes:
            # 0.15.12: Doors & windows (Floorplan Editor step 3, first slice): the openings the user kept, each a line
            # in % of the plan, its kind, the rooms on its two sides ("out" = outside) and the devices connected to it
            # ([entity, role, position key, 1 = its bar was made when connecting]; 0.15.14: a motorised shutter sharing
            # the opening with others adds its section, from and to along the opening, 0 to 1).
            ops = {}
            for oid, o in list((changes["openings"] or {}).items())[:300]:
                if not isinstance(o, dict) or o.get("k") not in ("door", "window", "passage", "garage", "gate"):
                    continue
                try:
                    geo = {c: round(min(100.0, max(0.0, float(o[c]))), 3) for c in ("x1", "y1", "x2", "y2")}
                except (KeyError, TypeError, ValueError):
                    continue
                conns = []
                for c in (o.get("c") or [])[:12]:
                    if isinstance(c, list) and len(c) >= 3 and c[1] in ("state", "shutter", "lock", "control"):
                        row = [str(c[0])[:255], c[1], str(c[2])[:255], 1 if len(c) > 3 and c[3] else 0]
                        try:
                            if len(c) > 5 and 0 <= float(c[4]) < float(c[5]) <= 1:
                                row += [round(float(c[4]), 4), round(float(c[5]), 4)]
                        except (TypeError, ValueError):
                            pass
                        conns.append(row)
                ops[str(oid)[:64]] = {
                    "k": o["k"],
                    **geo,
                    "a": str(o.get("a") or "")[:64],
                    "b": str(o.get("b") or "")[:64],
                    "src": o.get("src") if o.get("src") in ("read", "bar", "hand") else "hand",
                    "c": conns,
                }
                # 0.15.15: the user's own name (D-12); how its kind is known (1 = from an assigned device, 2 = chosen by
                # the user; none = DF's guess from the picture, D-18); 1 = its ends were moved by the user (D-22)
                nm = str(o.get("nm") or "").strip()[:64]
                if nm:
                    ops[str(oid)[:64]]["nm"] = nm
                if o.get("kc") in (1, 2):
                    ops[str(oid)[:64]]["kc"] = o["kc"]
                if o.get("mv"):
                    ops[str(oid)[:64]]["mv"] = 1
                # FD-1: the doorway DF found that this opening took (its signature), so DF stops suggesting it
                if isinstance(o.get("fs"), str) and o["fs"]:
                    ops[str(oid)[:64]]["fs"] = o["fs"][:64]
                # 0.15.17 (openings design v1): what fills it: movement, panels, material, the shutter, which way a door
                # opens (into: room id or "out"; h: hinge end 1 or 2; src: read from the picture or set by hand) and
                # which part of it each device watches (slots: p0 / p1 panels, pw the whole, s0 / s1 shutters, l lock)
                op = ops[str(oid)[:64]]
                if o.get("mo") in ("hinged", "sliding", "tilt", "up", "swing", "pivot"):
                    op["mo"] = o["mo"]
                if o.get("pn") in (1, 2):
                    op["pn"] = o["pn"]
                if o.get("mt") in ("solid", "glass"):
                    op["mt"] = o["mt"]
                # DW3 / DW10 (John 20 Dec): its state when no sensor tells it (none, or the sensor unavailable)
                if o.get("ns") in ("open", "closed", "unknown"):
                    op["ns"] = o["ns"]
                sh = o.get("sh")
                if isinstance(sh, dict) and sh.get("t") in ("roller", "sliding", "hinged"):
                    op["sh"] = {"t": sh["t"], "n": 2 if sh.get("n") == 2 else 1}
                    if sh.get("man"):
                        op["sh"]["man"] = 1  # MS-1: a shutter without a device (drawn fully open)
                # 0.15.21 (O-21): a curtain or roller on the inside: kind, one or two parts, blackout or letting light in
                cv = o.get("cv")
                if isinstance(cv, dict) and cv.get("t") in ("curtain", "roller"):
                    op["cv"] = {"t": cv["t"], "n": 2 if cv.get("n") == 2 else 1, "lt": "dark" if cv.get("lt") == "dark" else "light"}
                    if cv.get("man"):
                        op["cv"]["man"] = 1  # MS-1: a covering without a device
                sw = o.get("sw")
                if isinstance(sw, dict) and sw.get("into"):
                    op["sw"] = {"into": str(sw["into"])[:64], "h": 2 if sw.get("h") == 2 else 1, "src": "read" if sw.get("src") == "read" else "hand"}
                # 0.15.19: the number its name got when devices were first assigned (N-1); the side a single sliding
                # door or window slides into (1 / 2: the end it goes to, O-7)
                if isinstance(o.get("no"), int) and 1 <= o["no"] <= 99:
                    op["no"] = o["no"]
                if o.get("sd") in (1, 2):
                    op["sd"] = o["sd"]
                # FO-1 (John 12 Dec 10:59): an opening without a device that shows the open / closed state of another one
                if isinstance(o.get("fo"), str) and o["fo"]:
                    op["fo"] = o["fo"][:64]
                # build B (0.15.20): what the Editor worked out for drawing it on the dashboard (sides, wall thickness in
                # % of the plan's width, Automatic masking colours, its name, the part each device watches, drawn or not)
                dr = o.get("dr")
                if isinstance(dr, dict):
                    d: dict[str, Any] = {}
                    for kk in ("into", "out"):
                        if dr.get(kk) in (1, -1):
                            d[kk] = dr[kk]
                    for kk in ("flip", "dw", "outer", "lk"):
                        if dr.get(kk) in (0, 1):
                            d[kk] = dr[kk]
                    if isinstance(dr.get("wt"), (int, float)) and 0 < dr["wt"] < 25:
                        d["wt"] = float(dr["wt"])
                    for kk in ("fill", "cap"):
                        if isinstance(dr.get(kk), str) and len(dr[kk]) <= 32:
                            d[kk] = dr[kk]
                    if dr.get("mo") in ("hinged", "sliding", "tilt", "up", "swing", "pivot"):
                        d["mo"] = dr["mo"]
                    if isinstance(dr.get("dn"), str):
                        d["dn"] = dr["dn"][:80]
                    if isinstance(dr.get("sla"), dict):
                        d["sla"] = {str(k)[:255]: v for k, v in list(dr["sla"].items())[:12] if v in ("p0", "p1", "pw", "s0", "s1", "c0", "c1", "l")}
                    op["dr"] = d
                sl = o.get("sl")
                if isinstance(sl, dict):
                    op["sl"] = {str(k)[:255]: v for k, v in list(sl.items())[:12] if v in ("p0", "p1", "pw", "s0", "s1", "c0", "c1", "l")}
            plan["openings"] = ops
        if "op_legacy" in changes:
            # MG-1 (John 18:41-18:43): an old bar's record, moved here when its opening is upgraded: nothing reads it (not
            # drawn, not edited); kept for support and for redoing an upgrade a later version finds wrong, then dropped
            # in a named later version. Plain values only, bounded.
            def _plain(v: Any, depth: int = 0) -> Any:
                if isinstance(v, bool) or v is None:
                    return v
                if isinstance(v, (int, float)):
                    return v
                if isinstance(v, str):
                    return v[:255]
                if isinstance(v, dict) and depth < 3:
                    return {str(k)[:64]: _plain(x, depth + 1) for k, x in list(v.items())[:40]}
                if isinstance(v, list) and depth < 3:
                    return [_plain(x, depth + 1) for x in v[:40]]
                return None

            plan["op_legacy"] = {str(k)[:255]: _plain(v) for k, v in list((changes["op_legacy"] or {}).items())[:500] if isinstance(v, dict)}
        if "op_skip" in changes:
            sk = changes["op_skip"] or {}
            plan["op_skip"] = {
                "bars": sorted({str(x)[:255] for x in (sk.get("bars") or [])[:500]}),
                "found": sorted({str(x)[:64] for x in (sk.get("found") or [])[:500]}),
                # 0.15.13: devices "not on an opening", and suggestions the user declined ("<key>><opening>")
                "devs": sorted({str(x)[:255] for x in (sk.get("devs") or [])[:500]}),
                "sug": sorted({str(x)[:320] for x in (sk.get("sug") or [])[:500]}),
            }
        if "site" in changes:
            # 0.15 Property: the site plan, a view of the whole property (one for now).
            if changes["site"]:
                for other in self.plans.values():
                    other.pop("site", None)
                plan.update({"site": True, "kind": "view", "floor_id": None, "level": None})
                plan.pop("on_site", None)
            else:
                plan.pop("site", None)
        if "on_site" in changes:
            # 0.15: where this plan sits on the site plan; {} = not on it.
            v = changes["on_site"] or {}
            if v and not plan.get("site"):
                plan["on_site"] = {
                    "x": round(float(v["x"]), 3),
                    "y": round(float(v["y"]), 3),
                    "w": round(min(400.0, max(1.0, float(v.get("w") or 30))), 3),
                    "a": round(float(v.get("a") or 0) % 360.0, 2),
                    # Lined up by eye: the width set by hand counts, each plan keeps its metres.
                    **({"fit": "visual"} if v.get("fit") == "visual" else {}),
                }
            else:
                plan.pop("on_site", None)
        if "align" in changes:
            # 0.8.2: where this floor's picture sits in the house, % of the reference floor (top left); {} = centred.
            al = changes["align"] or {}
            plan["align"] = {k: round(float(v), 3) for k, v in al.items() if k in ("x", "y")}
            if al.get("fit") == "visual" and float(al.get("w") or 0) > 0:
                plan["align"].update({"w": round(min(1000.0, float(al["w"])), 3), "fit": "visual"})
            plan.pop("align_check", None)  # aligned again
        if "cut_from" in changes:
            plan["cut_from"] = changes["cut_from"] or None
        if "own" in changes:
            # 0.14.9.29 "Remove from property": a floor that stays its own plan, outside the house.
            house = (self.property or {}).get("house")
            if changes["own"]:
                plan["own"] = True
                plan.pop("align", None)
                if isinstance(house, list) and plan_id in house and plan_id != self.property.get("main_plan"):
                    house.remove(plan_id)  # Out of the house's list
            else:
                plan.pop("own", None)
                if isinstance(house, list) and plan_id not in house and not plan.get("site"):
                    house.append(plan_id)  # Added to the house (Add to property, Assign)
        if changes.get("frame_ref"):
            for other in self.plans.values():
                other.pop("frame_ref", None)
            plan["frame_ref"] = True
        if changes.get("main_ref"):
            self._rebase_house(plan)  # Set as main floor, without a property
        if "frame" in changes:
            # 0.8.2: space around the plan (+) or trimmed margin (-), % of the image, per side.
            plan["frame"] = {k: round(min(60.0, max(-45.0, float(v))), 2) for k, v in (changes["frame"] or {}).items() if k in ("t", "r", "b", "l")}
        if "robots" in changes:
            # 0.10: robot vacuums on this plan: {vacuum entity: {source: map entity, m: robot units -> plan %}}.
            robots = {}
            for eid, r in (changes["robots"] or {}).items():
                if not isinstance(r, dict) or not str(eid).startswith("vacuum."):
                    continue
                m = r.get("m")
                entry: dict[str, Any] = {"source": str(r.get("source") or "")[:120]}
                if isinstance(m, list) and len(m) == 6:
                    entry["m"] = [float(v) for v in m]
                mp = r.get("map")
                if isinstance(mp, dict):
                    entry["map"] = {"name": str(mp["name"])[:80] if mp.get("name") else None, "rooms": [str(x)[:40] for x in (mp.get("rooms") or [])][:60]}
                if isinstance(r.get("op"), (int, float)):
                    entry["op"] = max(0, min(100, int(r["op"])))  # map picture opacity in the robot dialog
                robots[str(eid)] = entry
            plan["robots"] = robots
        if "pace" in changes:
            # 0.10: days between cleanings per room (0 = never due); pace_default for the others.
            plan["pace"] = {str(k): max(0.0, min(365.0, float(v))) for k, v in (changes["pace"] or {}).items() if isinstance(v, (int, float))}
        if "pace_default" in changes:
            plan["pace_default"] = max(0.0, min(365.0, float(changes["pace_default"] or 0)))
        if "anchors_centered" in changes:
            plan["anchors_centered"] = bool(changes["anchors_centered"])
        if "sort" in changes:
            plan["sort"] = int(changes["sort"])
        if "hidden_rooms" in changes:
            plan["hidden_rooms"] = sorted({str(a) for a in changes["hidden_rooms"]})
        if "bonds" in changes:
            # Bonded devices: one marker, controlled together in the card (#40).
            plan["bonds"] = {
                str(k): [str(m) for m in v][:12]
                for k, v in changes["bonds"].items()
                if isinstance(v, list) and len(v) >= 2
            }
        if "bond_meta" in changes:
            # Name / icon / card behaviour of a bond (#56); only for bonds that exist.
            meta = {}
            for k, v in (changes["bond_meta"] or {}).items():
                if str(k) not in plan.get("bonds", {}) or not isinstance(v, dict):
                    continue
                m = {kk: str(vv)[:80] for kk, vv in v.items() if kk in ("name", "icon", "tap", "show", "lights", "primary", "same_device") and vv}
                if m:
                    meta[str(k)] = m
            plan["bond_meta"] = meta
        if "phantoms" in changes:
            # Phantom devices (#60): a combined value from devices anywhere, own free spot.
            ph = {}
            for k, v in (changes["phantoms"] or {}).items():
                if not isinstance(v, dict):
                    continue
                entry = {
                    "name": str(v.get("name") or "Phantom")[:60],
                    "x": round(min(100.0, max(0.0, float(v.get("x", 50)))), 3),
                    "y": round(min(100.0, max(0.0, float(v.get("y", 50)))), 3),
                    "members": [str(m) for m in (v.get("members") or [])][:24],
                }
                for kk in ("icon", "value", "one"):
                    if v.get(kk):
                        entry[kk] = str(v[kk])[:80]
                # 0.13.2: a phantom gets a picture / touch area like every other spot (same cleaning).
                body = _clean_pos({"x": entry["x"], "y": entry["y"], "pic": v.get("pic"), "photo": v.get("photo"), "touch": v.get("touch"), "mobile_pic": v.get("mobile_pic")})
                entry.update({kk: body[kk] for kk in ("pic", "photo", "touch", "mobile_pic") if kk in body})
                uses = v.get("uses")
                if isinstance(uses, dict):
                    # #103: which entities of a member count (empty/missing = all its readings).
                    u = {str(m): [str(e) for e in es][:12] for m, es in uses.items() if isinstance(es, list) and es and str(m) in entry["members"]}
                    if u:
                        entry["uses"] = u
                ph[str(k)] = entry
            plan["phantoms"] = ph
        if "refs" in changes:
            plan["refs"] = [
                {
                    "ax": round(float(r["ax"]), 3),
                    "ay": round(float(r["ay"]), 3),
                    "bx": round(float(r["bx"]), 3),
                    "by": round(float(r["by"]), 3),
                    "length": float(r["length"]),
                    "dir": "v" if r.get("dir") == "v" else "h",
                }
                for r in changes["refs"][:2]
            ]
        # One north for the site and the house; the plans that changed with it are told below
        if {"north", "on_site"} & changes.keys() and self.sync_north(plan_id if "north" in changes else None):
            changes = {**changes, "site": True}
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_PLAN_UPDATED, plan_id)
        # 0.8.2: the house frame depends on every floor: tell the other floors too.
        if {"frame", "align", "refs", "frame_ref", "main_ref", "own", "kind", "level", "floor_id", "site", "on_site", "width", "height", "reset_size"} & changes.keys():
            for other in self.plans:
                if other != plan_id:
                    async_dispatcher_send(self.hass, SIGNAL_PLAN_UPDATED, other)
        return plan

    @callback
    def place_device(self, plan_id: str, device_id: str, x: float, y: float, approx: bool) -> None:
        plan = self.plans[plan_id]
        plan["positions"][device_id] = _clean_pos({"x": x, "y": y, "approx": approx})
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_PLAN_UPDATED, plan_id)

    async def async_delete_plan(self, plan_id: str) -> None:
        plan = self.plans.pop(plan_id)
        house = (self.property or {}).get("house")
        if isinstance(house, list) and plan_id in house:
            house.remove(plan_id)
        views = (self.property or {}).get("views")
        if isinstance(views, list) and plan_id in views:
            views.remove(plan_id)
        self._save()
        for key in ("image", "image_backup"):
            if plan.get(key):
                await self.hass.async_add_executor_job(
                    self._remove_file, self.images_path / plan[key]
                )
        async_dispatcher_send(self.hass, SIGNAL_PLAN_REMOVED, plan_id)

    def _image_lock(self, plan_id: str) -> asyncio.Lock:
        return self._image_locks.setdefault(plan_id, asyncio.Lock())

    async def _commit_image(self, plan_id: str, old_files: list[str | None]) -> None:
        """0.11: the new image is saved to disk first, only then the old files go."""
        await self._store.async_save(self._data())
        keep = {self.plans[plan_id].get("image"), self.plans[plan_id].get("image_backup")} if plan_id in self.plans else set()
        for old in old_files:
            if old and old not in keep:
                await self.hass.async_add_executor_job(self._remove_file, self.images_path / old)
        async_dispatcher_send(self.hass, SIGNAL_PLAN_UPDATED, plan_id)

    async def async_set_image(
        self, plan_id: str, body: bytes, ext: str, width: int, height: int, turn: int = 0, scale: tuple[float, float] | None = None
    ) -> None:
        """Store a new picture for a plan. 0.13.2 (#21): turn = quarter turns clockwise (1..3) when the picture is the
        same floor turned by the Floorplan Editor: everything placed on it turns with it (turn_plan)."""
        async with self._image_lock(plan_id):
            stamp = int(time.time() * 1000)
            filename = f"{plan_id}_{stamp}.{ext}"
            await self.hass.async_add_executor_job(self._write_file, filename, body)
            plan = self.plans.get(plan_id)
            if plan is None:  # deleted meanwhile
                await self.hass.async_add_executor_job(self._remove_file, self.images_path / filename)
                return
            old = [plan.get("image"), plan.get("image_backup")]
            plan["image"] = filename
            plan["image_external"] = None
            plan["image_backup"] = None
            plan["image_version"] = int(time.time())
            if not turn % 4 and not scale:
                plan.pop("geo", None)  # another picture: its map alignment no longer fits (a turn keeps it: north turns with it)
            old_px = (plan.get("width") or 0, plan.get("height") or 0)
            real = (width, height) if width > 0 and height > 0 else image_size(body)  # as the browser shows it
            if turn % 4:
                was_w, was_h = plan.get("width") or 0, plan.get("height") or 0
                turn_plan(plan, turn)
                for other in self.site_links(plan_id):  # the house keeps its place on a turned site plan
                    on, k = other["on_site"], (was_w / was_h if was_w and was_h else 1.0)
                    for _ in range(turn % 4):
                        on["x"], on["y"] = round(100.0 - float(on["y"]), 3), round(float(on["x"]), 3)
                        on["a"] = round((float(on.get("a") or 0) + 90.0) % 360.0, 2)
                        if on.get("w") is not None:
                            on["w"] = round(float(on["w"]) * k, 3)
                        k = 1.0 / k
                grp = self.north_group()
                main = self.plans.get((self.property or {}).get("main_plan", ""))
                if plan_id in grp and main is not None and plan is not main and not plan.get("site") and main.get("north") is not None:
                    plan["north"] = main["north"]  # a house floor turned to match the main floor
                for b in (self.property or {}).get("linked") or []:
                    if str(b.get("plan_id")) == plan_id and isinstance(b.get("place"), dict) and b["place"].get("a") is not None:
                        b["place"]["a"] = round((float(b["place"]["a"]) - 90.0 * (turn % 4)) % 360.0, 2)  # stays in its place
                self.sync_north()  # the buildings on a turned site plan
                # 0.14.9.12: the stored size always comes from the real picture (a turn never swaps a size that
                # was already out of step). Own proportions ("Fix proportions") are kept, turned with the plan.
                if real and not plan.get("orig_size"):
                    plan["width"], plan["height"] = real
            elif real:
                width, height = real
                plan["width"] = width
                plan["height"] = height
            if scale and not turn % 4:
                # F-9: the same place at another size; the plans placed on this site plan keep their place too
                _geo_resized(plan, self.scale({**plan, "width": old_px[0], "height": old_px[1]}), old_px, scale)
                scale_plan(plan, *scale)
                for other in self.site_links(plan_id):
                    on = other["on_site"]
                    on["x"], on["y"] = round(float(on["x"]) * scale[0], 4), round(float(on["y"]) * scale[1], 4)
                    if on.get("w") is not None:
                        on["w"] = round(float(on["w"]) * scale[0], 4)
            await self._commit_image(plan_id, old)
            if turn % 4 or scale:  # the house frame depends on every floor
                for other in self.plans:
                    if other != plan_id:
                        async_dispatcher_send(self.hass, SIGNAL_PLAN_UPDATED, other)

    @property
    def pics_path(self) -> Path:
        """0.12.3: own device pictures live in their own subfolder (config/device_floorplan/pictures)."""
        return self.images_path / "pictures"

    async def async_save_pic(self, body: bytes, ext: str) -> str:
        """0.12.2: save a device's own picture; the same picture is stored once (name from its content)."""
        name = f"pic_{hashlib.sha1(body).hexdigest()[:16]}.{ext}"
        await self.hass.async_add_executor_job(self._write_pic, name, body)
        return name

    def _write_pic(self, name: str, body: bytes) -> None:
        self.pics_path.mkdir(parents=True, exist_ok=True)
        if not (self.pics_path / name).is_file():
            tmp = self.pics_path / f".{name}.{os.getpid()}.{time.time_ns()}.tmp"
            tmp.write_bytes(body)
            tmp.replace(self.pics_path / name)

    def move_pics(self) -> None:
        """0.12.3: pictures saved by 0.12.2 next to the plan images move into the subfolder (same URL)."""
        if not self.images_path.is_dir():
            return
        for f in self.images_path.glob("pic_*"):
            if f.is_file():
                self.pics_path.mkdir(parents=True, exist_ok=True)
                f.replace(self.pics_path / f.name)

    def pic_used(self) -> set[str]:
        """File names of own pictures that a device or bond on any plan uses."""
        used = set()
        for plan in self.plans.values():
            for pos in (plan.get("positions") or {}).values():
                for src in ((pos.get("pic") or {}).get("src", ""), pos.get("photo") or ""):
                    if src.startswith(IMAGES_URL):
                        used.add(src.rsplit("/", 1)[-1])
        return used

    def list_pics(self) -> list[dict[str, Any]]:
        used = self.pic_used()
        if not self.pics_path.is_dir():
            return []
        files = sorted(self.pics_path.glob("pic_*"), key=lambda f: f.stat().st_mtime, reverse=True)
        return [{"url": f"{IMAGES_URL}/{f.name}", "used": f.name in used} for f in files if f.is_file()]

    def delete_pic(self, name: str) -> bool:
        """Delete an own picture that no device uses."""
        if not re.match(r"^pic_[0-9a-f]{16}\.(png|webp)$", name) or name in self.pic_used():
            return False
        f = self.pics_path / name
        if f.is_file():
            f.unlink()
        return True

    async def async_set_image_file(
        self, plan_id: str, src: Path, width: int, height: int
    ) -> None:
        """Copy a file from disk (a bundled sample plan) as the plan image."""
        body = await self.hass.async_add_executor_job(src.read_bytes)
        await self.async_set_image(plan_id, body, src.suffix.lower().lstrip("."), width, height)

    async def async_set_image_url(
        self, plan_id: str, url: str, width: int, height: int
    ) -> None:
        """Use an image that is already in HA (e.g. /local/plan.png).

        The plan keeps pointing at the original (so editing that file updates
        the plan) and a backup copy is stored, used if the original goes away.
        0.11: the old image stays until the new one is saved; a failed backup keeps the old backup.
        """
        async with self._image_lock(plan_id):
            src = self.www_path(url)
            backup = None
            if src is not None:
                name = f"{plan_id}_backup_{int(time.time() * 1000)}{src.suffix.lower()}"
                if await self.hass.async_add_executor_job(self._copy_file, src, name):
                    backup = name
            plan = self.plans.get(plan_id)
            if plan is None:
                if backup:
                    await self.hass.async_add_executor_job(self._remove_file, self.images_path / backup)
                return
            old = [plan.get("image")] + ([plan.get("image_backup")] if backup else [])
            plan["image"] = None
            if backup:
                plan["image_backup"] = backup
            plan["image_external"] = url
            plan["image_version"] = int(time.time())
            plan.pop("geo", None)  # another picture: its map alignment no longer fits
            plan["width"] = width
            plan["height"] = height
            await self._commit_image(plan_id, old)

    # ---------------------------------------------------------------- devices
    @callback
    def set_skipped(self, device_ids: list[str], skipped: bool) -> None:
        for device_id in device_ids:
            if skipped:
                self.skipped[device_id] = True
            else:
                self.skipped.pop(device_id, None)
            self.seen.add(device_id)
        self._save()
        self._all_plans_changed()

    @callback
    def mark_seen(self, device_ids: list[str]) -> None:
        self.seen.update(device_ids)
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_DEVICES_CHANGED)

    @callback
    @callback
    def migrate_split(self, main_of) -> bool:
        """0.5.1 (#91): box spot -> device spot, old device spot -> spot of its main entity."""
        changed = False
        for plan in self.plans.values():
            pos_all = plan.get("positions", {})
            for key in list(pos_all):
                pos = pos_all[key]
                box = pos.get("box") if isinstance(pos, dict) else None
                if not box or key.startswith("entity:"):
                    continue
                main = main_of(key)
                new = {k: v for k, v in pos.items() if k not in ("box", "light")}
                new["x"], new["y"] = box["x"], box["y"]
                new.pop("h", None)
                if box.get("h") is not None:
                    new["h"] = box["h"]  # the box's own height goes with it
                pos_all[key] = new
                if main and f"entity:{main}" not in pos_all:
                    spot = {"x": pos["x"], "y": pos["y"], "of": key, **({"h": pos["h"]} if pos.get("h") is not None else {})}
                    if pos.get("light"):
                        spot["light"] = pos["light"]
                    pos_all[f"entity:{main}"] = spot
                changed = True
        if changed:
            self._save()
        return changed

    def set_main_entity(self, device_id: str, entity_id: str | None) -> None:
        if entity_id:
            self.main_entity[device_id] = entity_id
        else:
            self.main_entity.pop(device_id, None)
        self._save()
        self._all_plans_changed()

    @callback
    def set_together(self, key: str, no: bool) -> None:
        """0.15.6: an appliance suggestion answered "Not together" (no) or brought back (Undo)."""
        key = str(key)[:400]
        if no:
            self.together_no.add(key)
        else:
            self.together_no.discard(key)
        self._save()

    @callback
    def set_device_opts(self, device_id: str, changes: dict[str, Any]) -> None:
        opts = dict(self.device_opts.get(device_id, {}))
        if "only_main" in changes:
            if changes["only_main"]:
                opts["only_main"] = True
            else:
                opts.pop("only_main", None)
        if "category" in changes:
            # 0.12.1: the category picked in the Floorplan Editor (the safety net for anything sorted wrongly).
            if changes["category"]:
                opts["category"] = str(changes["category"])[:40]
            else:
                opts.pop("category", None)
        if "appliance" in changes:
            # 0.13.9.18: the appliance type picked in the Floorplan Editor (washer, coffee machine, 3D printer…).
            if changes["appliance"] in ("washer", "dryer", "dishwasher", "oven", "fridge", "coffee", "air_purifier", "dehumidifier", "printer", "vacuum", "mower", "other"):
                opts["appliance"] = changes["appliance"]
            else:
                opts.pop("appliance", None)
        if "kind" in changes:
            # 0.15 #8: the "What is it?" line below its category (icon and words only), e.g. "door", "tv", "other".
            kind = changes["kind"]
            if isinstance(kind, str) and re.fullmatch(r"[a-z_]{1,20}", kind):
                opts["kind"] = kind
            else:
                opts.pop("kind", None)
        if "ident" in changes:
            # 0.15.4: an improvement of the detection: "accept" lets the detection decide (the older category is no
            # longer pinned); "keep:<line>" keeps the older one and stops offering this very detection.
            v = changes["ident"]
            if v == "accept":
                if opts.get("category_was"):
                    opts["ident_was"] = opts["category_was"]  # 0.15.6: kept so "Undo" can bring the older type back
                opts.pop("category_was", None)
                opts.pop("ident_kept", None)
            elif v == "undo":
                if opts.get("ident_was"):
                    opts["category_was"] = opts.pop("ident_was")
            elif isinstance(v, str) and v.startswith("keep:"):
                opts["ident_kept"] = v[5:45]
            elif v == "again":
                opts.pop("ident_kept", None)
        if "merge" in changes:  # 0.15.5 (was "twin"): "Separate": a device found by its MAC stays its own device
            if changes["merge"] == "off":
                opts["merge"] = "off"
            else:
                opts.pop("merge", None)
        if "part" in changes:
            if changes["part"] in ("own", "part"):
                opts["part"] = changes["part"]
            else:
                opts.pop("part", None)
        if opts:
            self.device_opts[device_id] = opts
        else:
            self.device_opts.pop(device_id, None)
        self._save()
        self._all_plans_changed()

    @callback
    def complete_setup(self, skip_ids: list[str], seen_ids: list[str]) -> None:
        self.skipped = {device_id: True for device_id in skip_ids}
        self.seen = set(seen_ids) | set(skip_ids)
        self.setup_done = True
        self._save()
        self._all_plans_changed()

    @callback
    def set_inclusion(self, rule: dict[str, Any]) -> None:
        """0.15.9: the Device inclusion choices, kept as a rule for devices added later."""
        self.inclusion = rule
        self._save()

    def inclusion_off(self, item: dict[str, Any]) -> bool:
        """Is this device (an entry of list_devices) of a kind that is unticked in Device inclusion?
        The category is judged by its group as the backend names it; the Editor judges the exact kind."""
        rule = self.inclusion
        if not rule or item.get("virtual"):
            return False
        conns = item.get("conns") or ["other"]
        return (
            all(c in rule.get("conns", []) for c in conns)
            or (item.get("integration") in rule.get("ints", []))
            or (item.get("category") in rule.get("cats", []))
        )

    @callback
    def reset_setup(self) -> None:
        self.setup_done = False
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_DEVICES_CHANGED)

    @callback
    def _all_plans_changed(self) -> None:
        for plan_id in self.plans:
            async_dispatcher_send(self.hass, SIGNAL_PLAN_UPDATED, plan_id)
        async_dispatcher_send(self.hass, SIGNAL_DEVICES_CHANGED)

    @callback
    def placed_anywhere(self, device_id: str) -> bool:  # also "entity:<id>" keys
        return any(device_id in plan["positions"] for plan in self.plans.values())

    # ------------------------------------------------------------------ files
    def _write_file(self, filename: str, body: bytes) -> None:
        self.images_path.mkdir(parents=True, exist_ok=True)
        tmp = self.images_path / f".{filename}.{os.getpid()}.{time.time_ns()}.tmp"
        tmp.write_bytes(body)
        tmp.replace(self.images_path / filename)

    def _copy_file(self, src: Path, filename: str) -> bool:
        try:
            self.images_path.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, self.images_path / filename)
            return True
        except OSError:
            return False

    @staticmethod
    def _remove_file(path: Path) -> None:
        try:
            path.unlink()
        except FileNotFoundError:
            pass


_PIC_SRC = re.compile(r"^(lib:[a-z0-9-]{1,40}|/api/device_floorplan/image/pic_[0-9a-f]{16}\.(png|webp))$")
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_LOOKS = ("full", "faint", "outline", "dotted", "hidden")


def image_size(data: bytes) -> tuple[int, int] | None:
    """0.14.9.12: width and height of a PNG, JPEG or WebP picture, read from its header (nothing is decoded)."""
    try:
        if data[:8] == b"\x89PNG\r\n\x1a\n":
            return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")
        if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            kind = data[12:16]
            if kind == b"VP8 ":
                return int.from_bytes(data[26:28], "little") & 0x3FFF, int.from_bytes(data[28:30], "little") & 0x3FFF
            if kind == b"VP8L":
                b = int.from_bytes(data[21:25], "little")
                return (b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1
            if kind == b"VP8X":
                return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
            return None
        if data[:2] == b"\xff\xd8":
            i = 2
            while i + 9 < len(data):
                if data[i] != 0xFF:
                    i += 1
                    continue
                marker = data[i + 1]
                if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7 or marker == 0xFF:
                    i += 1 if marker == 0xFF else 2
                    continue
                if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                    return int.from_bytes(data[i + 7 : i + 9], "big"), int.from_bytes(data[i + 5 : i + 7], "big")
                i += 2 + int.from_bytes(data[i + 2 : i + 4], "big")
    except (IndexError, ValueError):
        return None
    return None


def turn_plan(plan: dict[str, Any], quarters: int) -> None:
    """0.13.2 (#21): turn a plan by quarter turns clockwise, with everything placed on it.

    The picture itself is turned by the caller. Coordinates are % of the picture, so one clockwise turn maps
    (x, y) to (100 - y, x). Lengths kept in % of the width are rescaled (the width changes), sizes in % of width
    and height swap, directions gain 90°. The floor's alignment goes back to centred.
    """
    for _ in range(quarters % 4):
        if plan.get("north") is not None:  # 0.13.9.5: north turns with the picture
            plan["north"] = round((float(plan["north"]) + 90.0) % 360.0, 1)
        w, h = plan.get("width") or 0, plan.get("height") or 0
        on = plan.get("on_site")
        if on:  # 0.15: the plan stays where it is on the site plan: its picture turned right, so it turns back left
            on["a"] = round((float(on.get("a") or 0) - 90.0) % 360.0, 2)
            if w and h:
                on["w"] = round(float(on.get("w") or 30) * h / w, 3)
        k = w / h if w and h else 1.0  # a length in % of the old width, in % of the new width

        def pt(x: Any, y: Any) -> tuple[float, float]:
            return round(100.0 - float(y), 3), round(float(x), 3)

        def pts_in(d: dict[str, Any], pairs: tuple[tuple[str, str], ...]) -> None:
            for kx, ky in pairs:
                if d.get(kx) is not None and d.get(ky) is not None:
                    d[kx], d[ky] = pt(d[kx], d[ky])

        def ang(a: Any) -> float:
            return round((float(a) + 90.0) % 360.0, 2)

        def turn_body(d: dict[str, Any], k: float = k) -> None:
            """A spot's picture (width in % of the plan's width, turned with the floor) and touch area."""
            pic = d.get("pic")
            if isinstance(pic, dict):
                pic["w"] = round(min(100.0, float(pic.get("w", 6)) * k), 3)
                pic["r"] = ang(pic.get("r", 0))
            touch = d.get("touch")
            if isinstance(touch, dict) and touch.get("w") and touch.get("h"):
                touch["w"], touch["h"] = touch["h"], touch["w"]

        for pos in (plan.get("positions") or {}).values():
            pts_in(pos, (("x", "y"),))
            if isinstance(pos.get("box"), dict):
                pts_in(pos["box"], (("x", "y"),))
            light = pos.get("light")
            if isinstance(light, dict):
                pts_in(light, (("x1", "y1"), ("x2", "y2"), ("cx", "cy")))
                if isinstance(light.get("pts"), list):  # Christmas lights along a line
                    light["pts"] = [list(pt(q[0], q[1])) for q in light["pts"]]
                if light.get("r") is not None:
                    light["r"] = round(float(light["r"]) * k, 3)
                if light.get("w") is not None or light.get("h") is not None:
                    lw, lh = light.get("w"), light.get("h")
                    if lw is not None and lh is None:  # a square panel: its height was w × the ratio
                        lh = float(lw) * k
                    light["w"], light["h"] = (round(float(lh), 3) if lh is not None else None), (round(float(lw), 3) if lw is not None else None)
                    for kk in ("w", "h"):
                        if light[kk] is None:
                            light.pop(kk)
                if light.get("type") == "wall" and light.get("a") is not None:
                    light["a"] = ang(light["a"])  # a wall light's direction; a screen's a is its spread
                elif light.get("type") == "wall":
                    light["a"] = ang(90)
            op = pos.get("opening")
            if isinstance(op, dict):
                pts_in(op, (("x1", "y1"), ("x2", "y2")))
            air = pos.get("air")
            if isinstance(air, dict) and air.get("type") != "none":
                pts_in(air, (("x1", "y1"), ("x2", "y2")))
                if air.get("a") is not None:
                    air["a"] = ang(air["a"])
                if air.get("r") is not None:
                    air["r"] = round(float(air["r"]) * k, 2)
            turn_body(pos)
        for a in (plan.get("anchors") or {}).values():
            pts_in(a, (("x", "y"),))
        for ph in (plan.get("phantoms") or {}).values():
            pts_in(ph, (("x", "y"),))
            turn_body(ph)
        for aid, poly in list((plan.get("shapes") or {}).items()):
            plan["shapes"][aid] = [list(pt(p[0], p[1])) + list(p[2:]) for p in poly]
        for ref in plan.get("refs") or []:
            pts_in(ref, (("ax", "ay"), ("bx", "by")))
            ref["dir"] = "h" if ref.get("dir") == "v" else "v"
        fr = plan.get("frame")
        if fr:
            plan["frame"] = {nk: fr[ok] for nk, ok in (("t", "l"), ("r", "t"), ("b", "r"), ("l", "b")) if ok in fr}
        for r in (plan.get("robots") or {}).values():
            m = r.get("m")
            if isinstance(m, list) and len(m) == 6:  # robot units -> plan %, then the turn
                r["m"] = [-m[3], -m[4], 100.0 - m[5], m[0], m[1], m[2]]
        if plan.get("orig_size"):
            plan["orig_size"] = [plan["orig_size"][1], plan["orig_size"][0]]
        plan["width"], plan["height"] = h, w
        plan["align"] = {}


def scale_plan(plan: dict[str, Any], sx: float, sy: float) -> None:
    """F-9 (0.16.1): a new picture of the same place at another size (a site plan's plot made bigger or smaller):
    everything placed on it keeps its place in metres. Coordinates are % of the picture, so x is multiplied by sx and
    y by sy (the top left corner stays); lengths in % of the width by sx, of the height by sy. The walls read from
    the old picture don't fit the new one and are dropped (Auto-Shape reads the new picture again)."""

    def pts_in(d: dict[str, Any], pairs: tuple[tuple[str, str], ...]) -> None:
        for kx, ky in pairs:
            if d.get(kx) is not None and d.get(ky) is not None:
                d[kx], d[ky] = round(float(d[kx]) * sx, 3), round(float(d[ky]) * sy, 3)

    def mul(d: dict[str, Any], k: str, f: float) -> None:
        if d.get(k) is not None:
            d[k] = round(float(d[k]) * f, 3)

    def body(d: dict[str, Any]) -> None:
        if isinstance(d.get("pic"), dict):
            mul(d["pic"], "w", sx)
        if isinstance(d.get("touch"), dict):
            mul(d["touch"], "w", sx)
            mul(d["touch"], "h", sy)

    for pos in (plan.get("positions") or {}).values():
        pts_in(pos, (("x", "y"),))
        if isinstance(pos.get("box"), dict):
            pts_in(pos["box"], (("x", "y"),))
        light = pos.get("light")
        if isinstance(light, dict):
            pts_in(light, (("x1", "y1"), ("x2", "y2"), ("cx", "cy")))
            if isinstance(light.get("pts"), list):
                light["pts"] = [[round(float(q[0]) * sx, 3), round(float(q[1]) * sy, 3)] for q in light["pts"]]
            mul(light, "r", sx)
            mul(light, "w", sx)
            mul(light, "h", sy)
        for k in ("opening", "air"):
            if isinstance(pos.get(k), dict):
                pts_in(pos[k], (("x1", "y1"), ("x2", "y2")))
        if isinstance(pos.get("air"), dict):
            mul(pos["air"], "r", sx)
        body(pos)
    for a in (plan.get("anchors") or {}).values():
        pts_in(a, (("x", "y"),))
    for ph in (plan.get("phantoms") or {}).values():
        pts_in(ph, (("x", "y"),))
        body(ph)
    for aid, poly in list((plan.get("shapes") or {}).items()):
        plan["shapes"][aid] = [[round(float(p[0]) * sx, 3), round(float(p[1]) * sy, 3), *p[2:]] for p in poly]
    bm = plan.get("basemap")
    if isinstance(bm, dict) and bm.get("boundary"):
        bm["boundary"] = [[round(float(p[0]) * sx, 3), round(float(p[1]) * sy, 3)] for p in bm["boundary"]]
    for ref in plan.get("refs") or []:
        pts_in(ref, (("ax", "ay"), ("bx", "by")))
    for op in (plan.get("openings") or {}).values():
        pts_in(op, (("x1", "y1"), ("x2", "y2")))
    rd = plan.get("reader")
    if isinstance(rd, dict):
        rd["read"] = {k: [[round(float(p[0]) * sx, 3), round(float(p[1]) * sy, 3)] for p in v] for k, v in (rd.get("read") or {}).items()}
        for ln in rd.get("links") or []:
            if len(ln) > 3 and isinstance(ln[3], list):
                ln[3] = [[round(b[0] * sx, 2), round(b[1] * sy, 2), round(b[2] * sx, 2), round(b[3] * sy, 2)] for b in ln[3] if len(b) >= 4]
        rd.pop("walls", None)
        rd.pop("ops", None)  # L12: found again from the cropped picture
    for r in (plan.get("robots") or {}).values():
        m = r.get("m")
        if isinstance(m, list) and len(m) == 6:  # robot units -> plan %: x row by sx, y row by sy
            r["m"] = [m[0] * sx, m[1] * sx, m[2] * sx, m[3] * sy, m[4] * sy, m[5] * sy]


def _clean_basemap(v: Any) -> dict[str, Any] | None:
    """A live map behind the plan: which map, how dark outside the property, the property's boundary (% of the
    picture, at least 3 corners, at most 64). Where it is and how it is turned come from geo and north. None: off."""
    if not isinstance(v, dict) or v.get("source") not in ("street", "aerial"):
        return None
    try:
        dim = min(0.9, max(0.0, float(v.get("dim", 0.65))))
    except (TypeError, ValueError):
        dim = 0.65
    pts = []
    for q in v.get("boundary") or []:
        try:
            x, y = float(q[0]), float(q[1])
        except (TypeError, ValueError, IndexError):
            continue
        if math.isfinite(x) and math.isfinite(y):
            pts.append([round(min(200.0, max(-100.0, x)), 3), round(min(200.0, max(-100.0, y)), 3)])
    return {"source": v["source"], "dim": round(dim, 2), "boundary": pts[:64] if len(pts) >= 3 else []}


def _geo_resized(plan: dict[str, Any], sc: dict[str, Any], old_px: tuple[int, int], scale: tuple[float, float]) -> None:
    """A site plan's plot made bigger or smaller (F-9: the top left corner stays): its picture's centre on the map
    moves by half the change, turned like the picture lies on the map (its turn is −north)."""
    geo = plan.get("geo")
    mx, my = sc.get("x"), sc.get("y")
    if not isinstance(geo, dict) or not mx or not my or not old_px[0] or not old_px[1] or not scale[0] or not scale[1]:
        return
    w0, h0 = old_px[0] * mx, old_px[1] * my
    dx, dy = (w0 / scale[0] - w0) / 2, (h0 / scale[1] - h0) / 2
    r = math.radians(-(float(plan.get("north") or 0)))
    qx, qy = dx * math.cos(r) - dy * math.sin(r), dx * math.sin(r) + dy * math.cos(r)
    lat = float(geo["lat"])
    plan["geo"] = _clean_geo({"lat": lat - qy / 111320.0, "lon": float(geo["lon"]) + qx / (111320.0 * math.cos(math.radians(lat)))})


def _clean_geo(v: Any) -> dict[str, float] | None:
    """Align on map: the picture's centre on the map (lat / lon, WGS 84). Its turn on the map is not stored: it is
    −north, so a compass or property change turns it too; its size is the plan's measurements. None: not aligned."""
    if not isinstance(v, dict):
        return None
    try:
        lat, lon = float(v["lat"]), float(v["lon"])
    except (KeyError, TypeError, ValueError):
        return None
    if not (math.isfinite(lat) and math.isfinite(lon)) or abs(lat) > 85.0511 or abs(lon) > 180.0:
        return None
    return {"lat": round(lat, 7), "lon": round(lon, 7)}


def _clean_place(v: Any) -> dict[str, float] | None:
    """A building's place on the site plan: x / y / w (% of the site plan) and its turn a (°); a turn alone
    = not lined up yet (its north gave it)."""
    if not isinstance(v, dict) or v.get("a") is None:
        return None
    out = {"a": round(float(v["a"]) % 360.0, 2)}
    if v.get("x") is not None and v.get("y") is not None:
        out.update(x=round(float(v["x"]), 3), y=round(float(v["y"]), 3), w=round(min(400.0, max(1.0, float(v.get("w") or 30))), 3))
    return out


def _clean_pos(pos: dict[str, Any]) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "x": round(min(100.0, max(0.0, float(pos["x"]))), 3),
        "y": round(min(100.0, max(0.0, float(pos["y"]))), 3),
    }
    if pos.get("approx"):
        entry["approx"] = True
    if isinstance(pos.get("h"), (int, float)) and not isinstance(pos.get("h"), bool):
        entry["h"] = round(min(10.0, max(0.0, float(pos["h"]))), 2)  # 0.13.9.8: mounting height (m)
    elif pos.get("h_off") is True:
        entry["h_off"] = True  # 0.15.8: "Not set" chosen: no automatic height from the device's kind
    if pos.get("z"):
        entry["z"] = int(pos["z"])
    if isinstance(pos.get("label"), str) and pos["label"].strip():
        entry["label"] = pos["label"].strip()[:60]  # 0.8.0: an automatic bond's name on the plan
    light = pos.get("light")
    if isinstance(light, dict) and light.get("type") in ("bulb", "spot", "strip", "panel", "wall", "screen", "drum", "line", "xmas", "none"):
        # Light shape on the plan (#74), in percent of the image (x / y axes).
        clean: dict[str, Any] = {"type": light["type"]}
        for k in ("r", "x1", "y1", "x2", "y2", "w", "h", "a", "cx", "cy"):  # 0.12.6: cx / cy = its own centre
            if light.get(k) is not None:
                clean[k] = round(float(light[k]), 3)
        if light["type"] == "xmas":
            # 0.13.2 Christmas lights: a line through points (corners allowed) or rings; bulbs, size, effect, speed.
            choices = {"lay": ("line", "rings", "spiral", "scatter"), "bulb": ("multi", "white", "own"), "size": ("s", "m", "l"), "fx": ("steady", "twinkle", "chase", "flash"), "sp": ("slow", "normal", "fast")}
            for kk, ok in choices.items():
                if light.get(kk) in ok:
                    clean[kk] = light[kk]
            if light.get("k") is not None:
                clean["k"] = int(min(6500, max(2000, float(light["k"]))))
            if light.get("cm") is not None:  # 0.13.3: bulb size in centimetres
                clean["cm"] = round(min(8.0, max(0.5, float(light["cm"]))), 1)
            if light.get("gl") is not None:  # 0.13.6: glow around each bulb, cm
                clean["gl"] = round(min(50.0, max(0.5, float(light["gl"]))), 1)
            pts = light.get("pts")
            if isinstance(pts, list):
                good = []
                for pt in pts[:40]:
                    try:
                        good.append([round(min(100.0, max(0.0, float(pt[0]))), 3), round(min(100.0, max(0.0, float(pt[1]))), 3)])
                    except (TypeError, ValueError, IndexError):
                        continue
                if len(good) >= 2:
                    clean["pts"] = good
        col = light.get("color")
        if isinstance(col, str) and col and col != "auto":
            entry_col = col.strip()[:12]  # #112: "k:<kelvin>" or "#rrggbb"
            if re.fullmatch(r"#[0-9a-fA-F]{6}|k:\d{3,5}", entry_col):  # 0.11: nothing else gets stored
                clean["color"] = entry_col
        entry["light"] = clean
    if pos.get("of"):
        entry["of"] = str(pos["of"])  # split device (#91): this entity acts here
    if pos.get("as") in ("light", "switch", "fan", "other", "door", "window", "shutter", "washer", "dryer", "dishwasher", "none_appl"):
        entry["as"] = pos["as"]  # #105: what a split spot acts as; 0.7.0: door / window / shutter
    op = pos.get("opening")
    if isinstance(op, dict) and all(op.get(k) is not None for k in ("x1", "y1", "x2", "y2")):
        # 0.7.0: the opening (door, window, shutter) drawn on the plan as a bar, in % of the image.
        entry["opening"] = {k: round(min(100.0, max(0.0, float(op[k]))), 3) for k in ("x1", "y1", "x2", "y2")}
        if op.get("swap"):
            entry["opening"]["swap"] = True  # 0.7.2: its twins sit on the other side
        if op.get("roll") in ("sliding", "roller"):
            entry["opening"]["roll"] = op["roll"]  # 0.7.4: how a shutter closes (from one end / from the centre)
    elif isinstance(op, dict) and op.get("link"):
        # 0.7.2: shares the bar of another spot ("Next to"), on side 1 or -1.
        entry["opening"] = {"link": str(op["link"]), "side": -1 if op.get("side") == -1 else 1}
        if op.get("merge"):
            entry["opening"]["merge"] = True  # 0.7.3: one combined bar (shutter + contact)
    air = pos.get("air")
    if isinstance(air, dict):
        # #115: AC air flow: a = direction (deg), r = reach (% of width), s = spread (deg); type none = off.
        # 0.7.7: x1/y1/x2/y2 = the unit's line on the wall (%), where the trapezoid starts.
        if air.get("type") == "none":
            entry["air"] = {"type": "none"}
        else:
            entry["air"] = {k: round(float(air[k]), 2) for k in ("a", "r", "s") if air.get(k) is not None}
            line = [air.get(k) for k in ("x1", "y1", "x2", "y2")]
            if all(isinstance(v, (int, float)) for v in line):
                entry["air"].update({k: round(min(100.0, max(0.0, float(v))), 3) for k, v in zip(("x1", "y1", "x2", "y2"), line)})
    pic = pos.get("pic")
    if isinstance(pic, dict) and isinstance(pic.get("src"), str) and _PIC_SRC.match(pic["src"]):
        # 0.12.2: the device's picture on the plan: library ("lib:<name>") or own upload; size (w in % of the
        # image width, ar = width / height), rotation, tint, looks per state, outline (traced, 0..100) and its inset.
        p: dict[str, Any] = {"src": pic["src"]}
        try:
            p["w"] = round(min(100.0, max(0.5, float(pic.get("w", 6)))), 3)
            p["ar"] = round(min(20.0, max(0.05, float(pic.get("ar", 1)))), 4)
            p["r"] = round(float(pic.get("r", 0)) % 360, 1)
            p["inset"] = round(min(30.0, max(0.0, float(pic.get("inset", 4)))), 1)
        except (TypeError, ValueError):
            p.update({"w": 6.0, "ar": 1.0, "r": 0.0, "inset": 4.0})
        tint = pic.get("tint")
        if isinstance(tint, str) and _HEX.match(tint):
            p["tint"] = tint
        hl = pic.get("hl")
        if isinstance(hl, dict) and hl.get("look") in ("glow", "breathing", "flow", "tint", "pulse", "sparkle", "spin"):
            # 0.12.4: the Highlight look (shown on top while a second entity, picked on the card, is on).
            p["hl"] = {"look": hl["look"], "color": hl["color"] if isinstance(hl.get("color"), str) and _HEX.match(hl["color"]) else "#2196f3"}
            for kk in ("ox", "oy"):  # 0.13.8: Spin turns around this point (% of the picture; default its centre)
                if hl.get(kk) is not None:
                    try:
                        p["hl"][kk] = round(min(100.0, max(0.0, float(hl[kk]))), 1)
                    except (TypeError, ValueError):
                        pass
        looks = pic.get("looks")
        if isinstance(looks, dict):
            lk = {k: v for k, v in looks.items() if k in ("on", "off", "un") and v in _LOOKS}
            if lk:
                p["looks"] = lk
        outline = pic.get("outline")
        if isinstance(outline, list):
            pts = []
            for pt in outline[:200]:
                try:
                    pts.append([round(min(100.0, max(0.0, float(pt[0]))), 1), round(min(100.0, max(0.0, float(pt[1]))), 1)])
                except (TypeError, ValueError, IndexError):
                    continue
            if len(pts) >= 3:
                p["outline"] = pts
        entry["pic"] = p
    photo = pos.get("photo")
    if isinstance(photo, str) and _PIC_SRC.match(photo):
        entry["photo"] = photo  # 0.15 #13: a photo of the real device for the mobile card (not drawn on the plan)
    if pos.get("mobile_pic") in ("plan", "icon", "photo"):
        entry["mobile_pic"] = pos["mobile_pic"]  # 0.15 #9: what the Mobile card shows (else photo → plan picture → icon)
    touch = pos.get("touch")
    if isinstance(touch, dict) and touch.get("w") and touch.get("h"):
        # 0.12.1: a touch area around the marker (w / h in % of the image): the device drawn in the plan picture.
        entry["touch"] = {k: round(min(100.0, max(0.5, float(touch[k]))), 3) for k in ("w", "h")}
    box = pos.get("box")
    if box:
        entry["box"] = {
            "x": round(min(100.0, max(0.0, float(box["x"]))), 3),
            "y": round(min(100.0, max(0.0, float(box["y"]))), 3),
        }
        if isinstance(box.get("h"), (int, float)) and not isinstance(box.get("h"), bool):
            entry["box"]["h"] = round(min(10.0, max(0.0, float(box["h"]))), 2)
    return entry
