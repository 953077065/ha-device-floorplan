"""Notice devices added to HA after the planner was set up.

When a new physical device shows up we wait a little (pairing usually adds
several devices in a row, and the area is often set a moment later), then:
  * optionally put it on the plan as "approximate" next to its room's pin,
  * fire `device_floorplan_new_device` for automations / the blueprint,
  * optionally raise one HA notification for the whole batch.
The notification is dismissed once every device in it was placed or skipped.
"""

from __future__ import annotations

import logging
from math import hypot
from typing import Any

from homeassistant.components import persistent_notification
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.event import async_call_later

from .const import (
    CONF_AUTO_PLACE_NEW,
    CONF_NOTIFY_NEW,
    DEFAULT_AUTO_PLACE_NEW,
    DEFAULT_NOTIFY_NEW,
    EVENT_NEW_DEVICE,
    NAME,
    NEW_DEVICE_BATCH_SECONDS,
    NOTIFICATION_ID,
    PANEL_URL_PATH,
    SIGNAL_DEVICES_CHANGED,
)
from .devices import (
    NET_CLIENT_DOMAINS,
    VIRTUAL_INTEGRATIONS,
    _connections,
    _integrations,
    device_entry,
    is_plan_device,
    is_room_device,
    list_devices,
    room_names,
)
from .store import FloorplanData

_LOGGER = logging.getLogger(__name__)


class NewDeviceWatcher:
    """Collects new devices and handles them in batches."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, data: FloorplanData) -> None:
        self.hass = hass
        self.entry = entry
        self.data = data
        self.pending: set[str] = set()
        self.notified: set[str] = set()
        self._timer: CALLBACK_TYPE | None = None

    @callback
    def async_start(self) -> None:
        self.entry.async_on_unload(
            self.hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, self._registry_event)
        )
        self.entry.async_on_unload(
            async_dispatcher_connect(self.hass, SIGNAL_DEVICES_CHANGED, self._maybe_dismiss)
        )
        self.entry.async_on_unload(self._cancel)

    @callback
    def _cancel(self) -> None:
        if self._timer:
            self._timer()
            self._timer = None

    @callback
    def _registry_event(self, event: Event) -> None:
        if not self.data.setup_done:
            return
        action = event.data.get("action")
        device_id = event.data.get("device_id")
        if action == "remove":
            self.pending.discard(device_id)
            return
        if action not in ("create", "update") or not device_id:
            return
        if action == "update" and device_id not in self.pending:
            return
        if device_id in self.data.seen or self.data.skipped.get(device_id):
            return
        self.pending.add(device_id)
        self._cancel()
        self._timer = async_call_later(self.hass, NEW_DEVICE_BATCH_SECONDS, self._flush)

    @callback
    def _flush(self, _now: Any = None) -> None:
        self._timer = None
        dev_reg = dr.async_get(self.hass)
        ent_reg = er.async_get(self.hass)
        area_reg = ar.async_get(self.hass)
        options = self.entry.options
        auto_place = options.get(CONF_AUTO_PLACE_NEW, DEFAULT_AUTO_PLACE_NEW)
        notify = options.get(CONF_NOTIFY_NEW, DEFAULT_NOTIFY_NEW)

        # 0.15.9: Device inclusion is a rule that lasts. A device of an unticked kind is no news: not placed, no
        # event, no notification. The Editor skips it the next time it opens.
        known: dict[str, Any] = {}
        if self.data.inclusion:
            try:
                known = {d["id"]: d for d in list_devices(self.hass, self.data)["devices"]}
            except Exception:
                _LOGGER.debug("Could not check new devices against Device inclusion", exc_info=True)

        batch: list[dict[str, Any]] = []
        for device_id in sorted(self.pending):
            device = device_entry(dev_reg, device_id)  # #33: a child device wrapped, no shim reads
            if device is None or device.disabled_by is not None or is_plan_device(device):
                continue
            if device_id in self.data.seen or self.data.skipped.get(device_id):
                continue
            entities = er.async_entries_for_device(ent_reg, device_id)
            # The same device through a second integration (Bluetooth side…) is merged into it: not "new".
            if device.via_device_id and not entities:
                continue
            integrations = _integrations(self.hass, device)
            conns, virtual = _connections(device, integrations)
            if virtual or VIRTUAL_INTEGRATIONS.intersection(integrations[:1]):
                continue
            if is_room_device(device, conns, room_names(area_reg)):
                continue  # 0.14.9.7: a software room device
            # 0.14.9.6: a phone / laptop seen by a router is not news (nor auto-placed).
            doms = {e.domain for e in entities}
            if "device_tracker" in doms and doms <= NET_CLIENT_DOMAINS:
                continue
            if device_id in known and self.data.inclusion_off(known[device_id]):
                continue
            area = area_reg.async_get_area(device.area_id) if device.area_id else None
            placed_on = self._auto_place(device) if auto_place else None
            name = device.name_by_user or device.name or device_id
            info = {
                "device_id": device_id,
                "name": name,
                "area_id": device.area_id,
                "area_name": area.name if area else None,
                "plan_id": placed_on,
                "auto_placed": placed_on is not None,
            }
            batch.append(info)
            self.hass.bus.async_fire(EVENT_NEW_DEVICE, info)
        self.pending.clear()

        if not batch or not notify:
            return
        self.notified.update(d["device_id"] for d in batch)
        self._notify(batch)

    @callback
    def _auto_place(self, device: dr.DeviceEntry) -> str | None:
        if not device.area_id:
            return None
        best = None
        for plan in self.data.plans.values():
            if device.area_id in plan.get("anchors", {}) and (best is None or plan.get("kind") == "floor"):
                best = plan
        if best is None:
            return None
        spot = free_spot(best, device.area_id)
        if spot is None:
            return None
        x, y = spot
        self.data.place_device(best["id"], device.id, x, y, approx=True)
        return best["id"]

    @callback
    def _notify(self, batch: list[dict[str, Any]]) -> None:
        open_ids = [d for d in self.notified if d not in self.data.seen and not self.data.skipped.get(d)]
        if not open_ids:
            return
        dev_reg = dr.async_get(self.hass)
        lines = []
        for device_id in open_ids[:10]:
            device = device_entry(dev_reg, device_id)  # #33: a child device wrapped, no shim reads
            if device is None:
                continue
            info = next((b for b in batch if b["device_id"] == device_id), None)
            name = device.name_by_user or device.name or device_id
            if info and info["auto_placed"]:
                lines.append(f"- **{name}**: placed approximately near {info['area_name']}")
            elif info and info["area_name"]:
                lines.append(f"- **{name}** ({info['area_name']}): mark that room on a plan to place it")
            else:
                lines.append(f"- **{name}**: choose where it goes")
        more = len(open_ids) - len(lines)
        if more > 0:
            lines.append(f"- and {more} more")
        count = len(open_ids)
        title = f"{NAME}: {count} new device{'s' if count != 1 else ''}"
        message = (
            "\n".join(lines)
            + f"\n\n[Open the planner](/{PANEL_URL_PATH}?new=1) to fine-tune or skip them."
        )
        persistent_notification.async_create(self.hass, message, title, NOTIFICATION_ID)

    @callback
    def _maybe_dismiss(self) -> None:
        if not self.notified:
            return
        open_ids = [d for d in self.notified if d not in self.data.seen and not self.data.skipped.get(d)]
        if not open_ids:
            persistent_notification.async_dismiss(self.hass, NOTIFICATION_ID)
            self.notified.clear()


def _in_poly(poly: list, x: float, y: float) -> bool:
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i][0], poly[i][1]
        xj, yj = poly[j][0], poly[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def free_spot(plan: dict[str, Any], area_id: str) -> tuple[float, float] | None:
    """0.15: where a NEW device of a room goes, by the Editor's Auto-place rule (panel _freeSpots).

    Inside the room's shape and off its walls; a room without a shape stays out of every other room's shape and
    closer to its own pin than to any other pin. Devices already on the plan never move: they are obstacles. Starts
    one marker apart (1/40 of the plan's width) and packs tighter until it fits. None when there is no free floor.
    """
    anchor = (plan.get("anchors") or {}).get(area_id)
    if not anchor:
        return None
    ratio = (plan.get("width") or 0) / (plan.get("height") or 1) if plan.get("width") and plan.get("height") else 1.6
    shapes = plan.get("shapes") or {}
    own = shapes.get(area_id) if isinstance(shapes.get(area_id), list) and len(shapes.get(area_id)) >= 3 else None
    others = [p for k, p in shapes.items() if k != area_id and isinstance(p, list) and len(p) >= 3]
    pins = [(p["x"], p["y"] / ratio) for k, p in (plan.get("anchors") or {}).items() if k != area_id and p and p.get("x") is not None]
    au, av = anchor["x"], anchor["y"] / ratio
    taken = [(p["x"], p["y"] / ratio) for p in (plan.get("positions") or {}).values() if isinstance(p, dict) and p.get("x") is not None and p.get("y") is not None]

    def ok_at(u: float, v: float, m: float) -> bool:
        pts = [(u, v), (u + m, v), (u - m, v), (u, v + m), (u, v - m)]
        if any(pu < 1 or pu > 99 or pv * ratio < 1 or pv * ratio > 99 for pu, pv in pts):
            return False
        if own:
            return all(_in_poly(own, pu, pv * ratio) for pu, pv in pts)
        d_a = hypot(u - au, v - av)
        if not all(hypot(u - pu, v - pv) > d_a for pu, pv in pins):
            return False
        return not any(_in_poly(p, pu, pv * ratio) for pu, pv in pts for p in others)

    if own:
        us = [q[0] for q in own]
        vs = [q[1] / ratio for q in own]
        box = (min(us), max(us), min(vs), max(vs))
    else:
        box = (au - 12, au + 12, av - 12, av + 12)
    step0 = 100 / 40
    s = step0
    while s >= step0 * 0.15:
        res = max(s / 3, 0.2 if own else 0.3)
        m = s * 0.5
        lim = s * 0.9
        best = None
        u = box[0]
        while u <= box[1]:
            v = box[2]
            while v <= box[3]:
                d = hypot(u - au, v - av)
                if (best is None or d < best[0]) and ok_at(u, v, m) and all(hypot(tu - u, tv - v) >= lim for tu, tv in taken):
                    best = (d, u, v)
                v += res
            u += res
        if best:
            return round(best[1], 2), round(best[2] * ratio, 2)
        s *= 0.8
    return None

