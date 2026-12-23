"""Device listing, classification, linking and the per-plan payload."""

from __future__ import annotations

import logging
import re
from typing import Any

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import (
    area_registry as ar,
)
from homeassistant.helpers import (
    device_registry as dr,
)
from homeassistant.helpers import (
    entity_registry as er,
)

from .const import DOMAIN
from .identify import (
    device_facts,
    dkb_version,
    entity_facts,
    identify,
    switch_as_x_sources,
)
from .regattr import own_attr
from .robots import PACE, due_rooms
from .shapes import area_m2, flat_shape, union_area_m2
from .store import FloorplanData

_LOGGER = logging.getLogger(__name__)

BLE_INTEGRATIONS = {
    "bluetooth", "bthome", "xiaomi_ble", "govee_ble", "inkbird", "sensorpush",
    "switchbot", "ibeacon", "private_ble_device", "oralb", "bluemaestro",
    "qingping", "thermobeacon", "yalexs_ble", "led_ble", "ld2410_ble",
    "thermopro", "moat", "mopeka", "kegtron", "rapt_ble", "airthings_ble",
    "bermuda", "nespresso",
}
# Devices that are software/cloud entries rather than things on a wall.
VIRTUAL_INTEGRATIONS = {
    "browser_mod", "spoolman", "places", "ha_mcp_tools", "cardata",
    "template", "group", "sun", "met", "workday", "google_travel_time",
    "waze_travel_time", "local_todo", "local_calendar", "remote_calendar",
    "caldav", "systemmonitor", "backup", "hassio", "cloud", "mcp_server",
    "openweathermap", "google_translate", "radio_browser", "shopping_list",
    "proxmoxve", "llama_conversation", "openai_conversation",
    "google_generative_ai_conversation", "anthropic", "ollama", "wyoming",
    "google_air_quality", "tod", "history_stats", "utility_meter", "hacs",
    "icloud", "glances", "xiaozhi_mcp", "bermuda_global",
}
# Always software, even when they bring lights or media players (browser_mod: one device per
# browser, with a "screen" light and a media player; a new one appears for every new browser).
ALWAYS_VIRTUAL = {"browser_mod", "hacs", "ha_mcp_tools", "mcp_server", "spoolman", "places"}
NETWORK_INTEGRATIONS = {
    "esphome", "shelly", "tuya", "tuya_local", "tasmota", "wled", "tplink",
    "cast", "sonos", "fritz", "mobile_app", "xiaomi_miio", "xiaomi_miot",
    "homekit_controller", "unifi", "hue", "nanoleaf", "yeelight", "broadlink",
    "samsungtv", "androidtv", "androidtv_remote", "apple_tv", "lg_thinq",
    "home_connect", "reolink", "onvif", "dlna_dmr", "webostv", "bosch_shc",
    "nuki", "elgato", "tado", "netatmo", "ring", "doorbird", "wiz",
    "synology_dsm", "bambu_lab", "nut", "fully_kiosk", "tapo", "wemo",
    "fritzbox", "roku", "kodi", "plex", "jellyfin", "frigate", "octoprint",
    "moonraker", "upnp", "xiaomi_aqara",
}


def _room_m2(pts: Any, width: float, height: float, scale: dict[str, Any]) -> float | None:
    """0.15.2: a room's floor area in m² (shape × the plan's measurement); None on a plan that isn't measured."""
    if not (width and height and scale.get("x") and scale.get("y")):
        return None
    return area_m2(pts, {"image_width": width, "image_height": height, "metres_per_px_x": scale["x"], "metres_per_px_y": scale["y"]})

def room_names(area_reg: ar.AreaRegistry) -> set[str]:
    """The names of the areas, lowercased (to spot software room devices)."""
    return {a.name.strip().lower() for a in area_reg.async_list_areas() if a.name}


def is_room_device(device: dr.DeviceEntry, conns: list[str], area_names: set[str]) -> bool:
    """0.14.9.7: one device per room made by software (room presence, e.g. Sextant): named exactly like an
    area and no network or radio link. A real speaker named "Kitchen" has a link. 0.15.3: a model no longer
    disqualifies it (Sextant now sets model "Room"); the integration's own name counts, not the user's rename."""
    name = (device.name or "").strip().lower()
    return bool(name) and name in area_names and not conns


# 0.14.9.6: what a router makes for each device on the network (besides its presence tracker).
NET_CLIENT_DOMAINS = {"device_tracker", "switch", "button"}

# Boxes that are computers rather than smart-home gadgets (own type in the list).
COMPUTER_INTEGRATIONS = {
    "synology_dsm", "qnap", "qnap_qsw", "unraid", "truenas", "bambu_lab", "octoprint",
    "moonraker", "prusalink", "nut", "apcupsd", "asuswrt_pc", "pi_hole", "adguard",
    "elkm1_pc", "remote_rpi_gpio", "rpi_power",
}

# Entities that never go on a plan on their own (search "entities without a device").
_LOOSE_EXCLUDE = {
    "automation", "script", "scene", "zone", "person", "device_tracker", "sun", "update",
    "tts", "stt", "conversation", "wake_word", "assist_satellite", "ai_task", "notify",
    "image", "todo", "calendar", "weather", "event", "persistent_notification", "group",
}

# Entity kinds that are real appliances: a device with one is never "virtual", and an
# entity of this kind without a device (SmartIR AC, IR fan…) is listed like a device.
PHYSICAL_DOMAINS = {
    "climate", "light", "cover", "fan", "lock", "vacuum", "media_player", "water_heater",
    "humidifier", "valve", "lawn_mower", "switch", "siren", "camera", "alarm_control_panel",
}
_LOOSE_GROUP = {
    "light": "lights", "switch": "plugs_switches", "climate": "climate", "fan": "climate",
    "water_heater": "climate", "humidifier": "climate", "cover": "covers", "valve": "covers",
    "lock": "security", "alarm_control_panel": "security", "siren": "security",
    "camera": "cameras", "media_player": "media", "vacuum": "appliances",
    "lawn_mower": "appliances",
}

# Roles the card uses to pick entities per overlay.
_ROLE_DC = {
    "temperature": "temperature", "humidity": "humidity", "battery": "battery",
    "signal_strength": "signal", "power": "power", "energy": "energy",
    "illuminance": "illuminance", "carbon_dioxide": "co2", "pm25": "pm25",
}

# Connection kinds, in display order.
CONNECTIONS = ("zigbee", "zwave", "matter", "network", "bluetooth")

_GROUP_BY_DOMAIN = (
    ("climate", "climate"),
    ("fan", "climate"),
    ("water_heater", "climate"),
    ("humidifier", "climate"),
    ("cover", "covers"),
    ("valve", "covers"),
    ("lock", "security"),
    ("alarm_control_panel", "security"),
    ("siren", "security"),
    # 0.14.9.30 (#3): a robot with a map camera is a robot, so vacuum and
    # lawn_mower come before camera.
    ("vacuum", "appliances"),
    ("lawn_mower", "appliances"),
    ("camera", "cameras"),
    ("media_player", "media"),
)

# Which entity represents a device (icon, state, more-info).
# #122: what defines a device comes first (an AC with a dozen feature switches is a climate).
# 0.15: a camera leads before its light / switches (a Tapo C110 is a camera, not its privacy switch).
_MAIN_DOMAINS = (
    "climate", "cover", "lock", "vacuum", "media_player", "alarm_control_panel",
    "water_heater", "humidifier", "lawn_mower", "valve", "camera", "fan",
    "light", "switch", "siren", "binary_sensor", "sensor", "event",
    "number", "select", "button", "update",
)
_GOOD_BINARY = {"door", "window", "opening", "garage_door", "motion", "occupancy", "presence", "moisture", "smoke", "gas"}
_WEAK_SENSOR = {"battery", "signal_strength", "voltage", "timestamp", "date", "duration"}


def _pairs(items) -> list[tuple[str, str]]:
    """(type, value) pairs; tolerates legacy 3-tuples in identifiers."""
    out: list[tuple[str, str]] = []
    for item in items or ():
        if len(item) >= 2:
            out.append((str(item[0]), str(item[1])))
        elif item:
            out.append((str(item[0]), ""))
    return out


def is_zha_group(device: Any, integrations: list[str] | None) -> bool:
    """0.8.2: a ZHA group (a device since HA 2026.11): from ZHA, but without a Zigbee address of its own."""
    return bool(integrations) and "zha" in integrations and device_ieee(device) is None and not isinstance(device, ChildDevice)


def device_ieee(device: dr.DeviceEntry) -> str | None:
    """Zigbee IEEE in 0x-prefixed hex form (as used by zigbee2mqtt / most cards)."""
    raw = None
    for ctype, value in _pairs(device.connections):
        if ctype == dr.CONNECTION_ZIGBEE:
            raw = value
    if raw is None:
        for domain, value in _pairs(device.identifiers):
            if domain == "zha":
                raw = value
    if raw is None:
        return None
    raw = str(raw).lower()
    if raw.startswith("0x"):
        return raw
    return "0x" + raw.replace(":", "")


def entity_roles(hass: HomeAssistant, entity_ids: list[str]) -> dict[str, str]:
    """First entity per role (temperature, humidity, battery, signal, power, …)."""
    ent_reg = er.async_get(hass)
    roles: dict[str, str] = {}
    for eid in entity_ids:
        ent = ent_reg.async_get(eid)
        state = hass.states.get(eid)
        dc = None
        if ent is not None:
            dc = ent.device_class or ent.original_device_class
        if dc is None and state is not None:
            dc = state.attributes.get("device_class")
        role = _ROLE_DC.get(dc or "")
        low = eid.lower()
        if role is None and eid.startswith("sensor.") and (
            low.endswith(("_linkquality", "_lqi", "_rssi")) or "signal" in low
        ):
            role = "signal"
        if role and role not in roles:
            roles[role] = eid
    return roles


def _own_connection(device: dr.DeviceEntry) -> bool:
    """The device talks to HA itself (MAC, Zigbee, Bluetooth, Matter, Z-Wave id)."""
    if _pairs(device.connections):
        return True
    ids = {domain for domain, _ in _pairs(device.identifiers)}
    return bool(ids & {"zha", "matter", "zwave_js", "deconz"})


def find_parts(
    hass: HomeAssistant,
    data: FloorplanData,
    entries: dict[str, dr.DeviceEntry],
    skip: set[str],
) -> dict[str, str]:
    """child id -> root parent id for devices that are parts of another one.

    A part is "connected via" a device of the same integration, has no connection
    of its own and is named after its parent (P2S…_AMS_1, cloudy (Drive 1)). Hubs
    and bridges don't qualify: their children have own radios or own names.
    The user can override per device (device_opts part = "own" / "part").
    """
    parent_of: dict[str, str] = {}
    for device in entries.values():
        if device.id in skip:
            continue
        if isinstance(device, ChildDevice):
            # 0.8.1: a child device (one outlet of a strip) is part of its parent, unless the user gave it
            # an area of its own, then it is its own marker. "part" / "own" in the device options still win.
            pid = device.parent_device_id
            override = data.device_opts.get(device.id, {}).get("part")
            if pid in entries and override != "own" and (override == "part" or not device.own_area):
                parent_of[device.id] = pid
            continue
        pid = device.via_device_id
        parent = entries.get(pid) if pid else None
        if parent is None:
            continue
        override = data.device_opts.get(device.id, {}).get("part")
        if override == "own":
            continue
        if override != "part":
            if _entry_ids(device).isdisjoint(_entry_ids(parent)):
                continue
            if _own_connection(device):
                continue
            name = (device.name_by_user or device.name or "").lower()
            pnames = [
                (parent.name_by_user or "").lower(),
                (parent.name or "").lower(),
                (parent.model or "").lower(),
            ]
            if not any(n and len(n) >= 3 and name.startswith(n) and name != n for n in pnames):
                continue
        parent_of[device.id] = parent.id
    # Resolve chains to the top-most parent.
    roots: dict[str, str] = {}
    for child, root in parent_of.items():
        seen = {child}
        while root in parent_of and root not in seen:
            seen.add(root)
            root = parent_of[root]
        roots[child] = root
    return roots


def _entry_ids(device: Any) -> set[str]:
    """Config entries of a device (HA 2026.10+: one, config_entry_id; older: config_entries)."""
    single = own_attr(device, "config_entry_id")
    if single is not None:
        return {single}
    return set(own_attr(device, "config_entries", ()) or ())


class ChildDevice:
    """0.8.1: a child device (HA 2026.9+, e.g. one outlet of a power strip) seen like a device.

    It has its own id, name, area and entities, no hardware data of its own (taken from its parent, but not
    the parent's radio identifiers, so it never doubles the parent on the Network map), and its parent's
    area when it has none of its own. `own_area` says whether the user gave it an area of its own.
    """

    _df_child = True  # #33: own_attr asks it the normal way (its parent fallback)

    def __init__(self, child: Any, parent: Any) -> None:
        self._c = child
        self._p = parent
        self.id = child.id
        self.parent_device_id = own_attr(child, "parent_device_id")
        own = own_attr(child, "area_id")
        self.own_area = bool(own) and (parent is None or own != own_attr(parent, "area_id"))
        self.area_id = own or (own_attr(parent, "area_id") if parent is not None else None)
        self.via_device_id = None
        self.connections: set = set()
        self.identifiers: set = set()

    def __getattr__(self, key: str) -> Any:
        val = own_attr(self._c, key)  # #33: never through HA's shim
        if val is None and self._p is not None and key in ("manufacturer", "model", "name", "entry_type", "config_entry_id", "config_entries", "primary_config_entry", "hw_version", "sw_version"):
            val = own_attr(self._p, key)
        return val


def _iter_reg(coll: Any, dev_reg: Any) -> list[Any]:
    """Entries of a registry collection: old HA iterates ids (a mapping), new HA iterates entries."""
    if coll is None:
        return []
    out = []
    for item in coll:
        out.append(dev_reg.async_get(item) if isinstance(item, str) else item)
    return [d for d in out if d is not None]


def active_devices(dev_reg: Any) -> dict[str, Any]:
    """All enabled devices incl. child devices (HA 2026.9+), without our own plan devices."""
    out: dict[str, Any] = {}
    children = []
    for device in _iter_reg(dev_reg.devices, dev_reg):
        if own_attr(device, "parent_device_id"):
            children.append(device)  # in case a registry lists children with the devices
        elif device.disabled_by is None and not is_plan_device(device):
            out[device.id] = device
    for child in children + _iter_reg(getattr(dev_reg, "child_devices", None), dev_reg):
        if own_attr(child, "disabled_by") is not None or child.id in out:
            continue
        pid = own_attr(child, "parent_device_id")
        parent = out.get(pid) if pid else None
        if pid and parent is None:
            continue  # parent disabled: its parts too
        out[child.id] = ChildDevice(child, parent)
    return out


def device_entry(dev_reg: Any, device_id: str) -> Any:
    """#33: a device by id as DF reads it: a child device (HA 2026.9+) comes wrapped, like in active_devices."""
    device = dev_reg.async_get(device_id)
    pid = own_attr(device, "parent_device_id") if device is not None else None
    return ChildDevice(device, dev_reg.async_get(pid)) if pid else device


def entity_name(hass: HomeAssistant, entity_id: str) -> str:
    state = hass.states.get(entity_id)
    if state is not None and state.attributes.get("friendly_name"):
        return str(state.attributes["friendly_name"])
    # 0.8.1: friendly_name is planned to go (HA 2026.11): device name + entity name from the registries.
    ent = er.async_get(hass).async_get(entity_id)
    if ent is not None:
        own = ent.name or ent.original_name
        dev = dr.async_get(hass).async_get(ent.device_id) if ent.device_id else None
        dname = (dev.name_by_user or dev.name) if dev is not None else None
        return " ".join(x for x in (dname, own) if x) or entity_id
    return entity_id


def is_plan_device(device: dr.DeviceEntry) -> bool:
    """The device Device Floorplan creates for each plan."""
    return any(domain == DOMAIN for domain, _ in _pairs(device.identifiers))


def replacement_entity(hass: HomeAssistant, entity_id: str) -> str | None:
    """#106: the entity that replaced a hidden one via "Show as" (switch_as_x), if any."""
    ent_reg = er.async_get(hass)
    for entry in hass.config_entries.async_entries("switch_as_x"):
        if (entry.options or {}).get("entity_id") != entity_id:
            continue
        for e in er.async_entries_for_config_entry(ent_reg, entry.entry_id):
            return e.entity_id
    return None


def wrapped_source(hass: HomeAssistant, entity_id: str) -> str | None:
    """0.7.4: the switch a "Show as" (switch_as_x) entity is made from, if it is one."""
    ent = er.async_get(hass).async_get(entity_id)
    if ent is None or ent.platform != "switch_as_x" or not ent.config_entry_id:
        return None
    entry = hass.config_entries.async_get_entry(ent.config_entry_id)
    return (entry.options or {}).get("entity_id") if entry else None


def migrate_replaced(hass: HomeAssistant, data: FloorplanData) -> None:
    """Move entity spots whose entity is now shown as another one (switch → light)."""
    ent_reg = er.async_get(hass)
    changed = False
    for plan in data.plans.values():
        pos_all = plan.get("positions", {})
        for key in list(pos_all):
            if not key.startswith("entity:"):
                continue
            ent = ent_reg.async_get(key[7:])
            if ent is None or ent.hidden_by is None:
                continue
            new = replacement_entity(hass, key[7:])
            if new and f"entity:{new}" not in pos_all:
                pos_all[f"entity:{new}"] = pos_all.pop(key)
                changed = True
    if changed:
        data._save()


def _dropped(hass: HomeAssistant, eid: str) -> bool:
    """GN-1: Home Assistant keeps the entity only from before ("restored"): its integration no longer provides it."""
    st = hass.states.get(eid)
    return st is None or bool(st.attributes.get("restored"))


def default_main_entity(hass: HomeAssistant, data: FloorplanData, device_id: str) -> str | None:
    """The user's choice, else the best-ranked entity of the device."""
    chosen = data.main_entity.get(device_id)
    ent_reg = er.async_get(hass)
    entities = [e for e in er.async_entries_for_device(ent_reg, device_id) if e.disabled_by is None]

    # GN-1 (John 12 Dec 16:27): an entity its integration no longer provides (Home Assistant keeps it as "restored")
    # leads a device only when nothing else of it is still provided; a choice of the user's comes back by itself
    def dropped(eid: str) -> bool:
        return _dropped(hass, eid)

    live = [e for e in entities if not dropped(e.entity_id)]
    if chosen and (chosen in {e.entity_id for e in entities} or hass.states.get(chosen) is not None) and not (dropped(chosen) and live):
        return chosen  # also an entity of another device or a helper ("Other entity…")
    ranked = sorted(live or entities, key=_entity_rank)
    return ranked[0].entity_id if ranked else None


def device_mac(device: dr.DeviceEntry) -> str | None:
    for ctype, value in _pairs(device.connections):
        if ctype in (dr.CONNECTION_NETWORK_MAC, dr.CONNECTION_BLUETOOTH):
            return str(value).lower()
    return None


def _norm(text: Any) -> str:
    return re.sub(r"[^a-z0-9]", "", str(text or "").lower())


def router_trackers(hass: HomeAssistant) -> dict[str, Any]:
    """0.7.3: device trackers of routers that report the access point (FRITZ!Box and others)."""
    out: dict[str, Any] = {"all": {}, "mac": {}, "name": {}}
    for st in hass.states.async_all("device_tracker"):
        attrs = st.attributes
        if "connected_to" not in attrs and "connection_type" not in attrs:
            continue
        out["all"][st.entity_id] = {"ap": attrs.get("connected_to") or ""}
        mac = re.sub(r"[^0-9a-f]", "", str(attrs.get("mac") or "").lower())
        if len(mac) == 12:
            out["mac"][mac] = st.entity_id
        for nm in (attrs.get("host_name"), attrs.get("friendly_name")):
            if _norm(nm):
                out["name"].setdefault(_norm(nm), st.entity_id)
    return out


def _router_for(trackers: dict[str, Any], mac: str | None, ids: list[str], name: str) -> str | None:
    if not trackers["all"]:
        return None
    if mac:
        m = re.sub(r"[^0-9a-f]", "", mac.lower())
        if m in trackers["mac"]:
            return trackers["mac"][m]
    for eid in ids:
        if eid in trackers["all"]:
            return eid
    return trackers["name"].get(_norm(name))


def _integrations(hass: HomeAssistant, device: dr.DeviceEntry) -> list[str]:
    out: list[str] = []
    single = own_attr(device, "config_entry_id")
    if single is not None:
        entry_ids = [single]
    else:
        primary = own_attr(device, "primary_config_entry")
        entry_ids = list(own_attr(device, "config_entries", ()) or ())
        if primary in entry_ids:
            entry_ids.remove(primary)
            entry_ids.insert(0, primary)
    for entry_id in entry_ids:
        entry = hass.config_entries.async_get_entry(entry_id)
        if entry and entry.domain not in out:
            out.append(entry.domain)
    return out


def bt_proxies(ent_reg: er.EntityRegistry, entries: dict[str, dr.DeviceEntry]) -> set[str]:
    """Devices that are Bluetooth proxies (ESPHome, Shelly, …).

    Home Assistant's Bluetooth integration adds a scanner device for each proxy: no entities, a
    Bluetooth connection, "connected via" the proxy itself.
    """
    out: set[str] = set()
    for device in entries.values():
        parent = device.via_device_id
        if not parent or parent not in entries:
            continue
        if dr.CONNECTION_BLUETOOTH not in {ctype for ctype, _ in _pairs(device.connections)}:
            continue
        if er.async_entries_for_device(ent_reg, device.id, include_disabled_entities=True):
            continue
        out.add(parent)
    return out


def _connections(
    device: dr.DeviceEntry, integrations: list[str], domains: set[str] | None = None
) -> tuple[list[str], bool]:
    """All connection kinds of a device, and whether it is virtual/software."""
    ids = {domain for domain, _ in _pairs(device.identifiers)}
    conns = {ctype for ctype, _ in _pairs(device.connections)}
    ident_values = " ".join(v for _, v in _pairs(device.identifiers))
    found: set[str] = set()
    if (
        "zha" in ids
        or dr.CONNECTION_ZIGBEE in conns
        or "zigbee2mqtt" in ident_values
        or "deconz" in integrations
        or ("xiaomi_aqara" in integrations and "xiaomi_aqara" in ids and not conns)
    ):
        found.add("zigbee")
    if "zwave_js" in ids:
        found.add("zwave")
    if "matter" in ids or "thread" in integrations:
        found.add("matter")
    if dr.CONNECTION_NETWORK_MAC in conns or (
        not found and NETWORK_INTEGRATIONS.intersection(integrations)
    ):
        found.add("network")
    if dr.CONNECTION_BLUETOOTH in conns or BLE_INTEGRATIONS.intersection(integrations):
        found.add("bluetooth")
    virtual = bool(ALWAYS_VIRTUAL.intersection(integrations[:1])) or bool(
        not found
        and not (domains and domains & PHYSICAL_DOMAINS - {"switch"})
        and (
            VIRTUAL_INTEGRATIONS.intersection(integrations[:1])
            or (not integrations and VIRTUAL_INTEGRATIONS.intersection(ids))
            or device.entry_type == dr.DeviceEntryType.SERVICE
        )
    )
    return [c for c in CONNECTIONS if c in found], virtual


def _group(entities: list[er.RegistryEntry], integrations: list[str] | None = None) -> str:
    if integrations and COMPUTER_INTEGRATIONS.intersection(integrations[:1]):
        return "computers"
    primary: dict[str, list[er.RegistryEntry]] = {}
    has_battery = False
    for ent in entities:
        dc = ent.device_class or ent.original_device_class
        if ent.domain == "sensor" and dc == "battery":
            has_battery = True
        if ent.entity_category is not None:
            continue
        primary.setdefault(ent.domain, []).append(ent)

    # A lamp: lights and not much else (#84). A printer with a chamber light or a TV with a
    # backlight is not a lamp; it can still get a light shape in the Editor.
    sensors = len(primary.get("sensor", [])) + len(primary.get("binary_sensor", []))
    if "light" in primary and sensors <= 4 and not {"media_player", "camera", "vacuum", "climate", "fan"} & primary.keys():
        return "lights"
    for domain, group in _GROUP_BY_DOMAIN:
        if domain in primary:
            return group
    if "switch" in primary:
        return "plugs_switches"
    if "binary_sensor" in primary:
        dcs = {(e.device_class or e.original_device_class) for e in primary["binary_sensor"]}
        if dcs & {"door", "window", "opening", "garage_door"}:
            return "contacts"
        if dcs & {"motion", "occupancy", "presence", "moving"}:
            return "motion"
    if "event" in primary or "remote" in primary:
        return "buttons"
    if "sensor" in primary or "binary_sensor" in primary:
        return "sensors"
    if set(primary) <= {"button", "update"}:
        return "buttons" if has_battery else "network"
    return "other"


# 0.12.1: the one category list (DEVICE-CATEGORIES.md). The category decides where a device is LISTED (Floorplan
# Editor) and can be chosen per device; the older "group" keeps deciding how the card treats it, so nothing an
# existing user set up behaves differently.
CATEGORIES = (
    "lights", "plugs_switches", "climate", "covers", "contacts", "motion", "security", "safety", "cameras",
    "media", "appliances", "moving", "sensors", "energy", "garden", "buttons", "network", "computers",
    "helpers", "other",
)
_SAFETY_BINARY = {"smoke", "gas", "carbon_monoxide", "moisture", "safety"}
_ENERGY_INTEGRATIONS = {
    "enphase_envoy", "solaredge", "solaredge_local", "fronius", "sma", "huawei_solar", "solax", "goodwe",
    "growatt_server", "sungrow", "victron", "powerwall", "tesla_wall_connector", "easee", "wallbox", "zaptec",
    "ocpp", "go_echarger", "openevse", "evse", "sense", "emporia_vue", "iotawatt", "p1_monitor", "dsmr",
    "homewizard", "solarman", "foxess", "deye", "apsystems", "hoymiles", "opendtu", "alfen_wallbox", "keba",
}
_GARDEN_INTEGRATIONS = {"plant", "miflora", "rainbird", "hydrawise", "rachio", "gardena_bluetooth", "opensprinkler", "fyta"}
_PRINTER_INTEGRATIONS = {"bambu_lab", "octoprint", "prusalink", "moonraker", "creality"}


def _category(entities: list[er.RegistryEntry], integrations: list[str], group: str, children: int = 0) -> str:
    """The device's category, from what it mainly is (rule 1: one stray entity doesn't decide)."""
    integ = set(integrations[:1])
    if integ & _PRINTER_INTEGRATIONS:
        return "appliances"
    if integ & {"mobile_app"}:
        return "moving"  # a phone / watch: a person's input
    if integ & _ENERGY_INTEGRATIONS:
        return "energy"
    if integ & _GARDEN_INTEGRATIONS:
        return "garden"
    primary: dict[str, list[er.RegistryEntry]] = {}
    for ent in entities:
        if ent.entity_category is None:
            primary.setdefault(ent.domain, []).append(ent)
    dcs = lambda dom: {(e.device_class or e.original_device_class) for e in primary.get(dom, [])}
    if group == "climate" and not {"climate", "water_heater", "humidifier"} & primary.keys():
        # A fan beside a camera, a light or many sensors (a 3D printer) is no climate device.
        sensors = len(primary.get("sensor", [])) + len(primary.get("binary_sensor", []))
        if {"camera", "light"} & primary.keys() or sensors > 6:
            return "appliances"
    if group == "covers":
        if "valve" in primary and "cover" not in primary:
            return "garden"
        if dcs("cover") & {"garage", "gate", "door"}:
            return "contacts"
    if group == "security":
        if "siren" in primary and not {"lock", "alarm_control_panel"} & primary.keys():
            return "safety"
        if "lock" in primary and "device_tracker" in primary:
            return "moving"  # a car
    # 0.15 #8: robot vacuums and mowers are appliances ("Machines & robots"), as the card treats them (0.15 #4).
    if group == "cameras" and "doorbell" in dcs("event"):
        return "security"
    if group in ("sensors", "buttons", "other"):
        if dcs("binary_sensor") & _SAFETY_BINARY:
            return "safety"
        if "vibration" in dcs("binary_sensor"):
            return "motion"
        if "doorbell" in dcs("event"):
            return "security"
        sdc = dcs("sensor")
        if sdc & {"moisture", "conductivity"}:
            return "garden"
        meter = {"power", "energy", "voltage", "current", "power_factor", "frequency", "battery", "signal_strength", None}
        if sdc and sdc <= meter and sdc & {"power", "energy"}:
            return "energy"  # an energy meter
        if children >= 2:
            return "network"  # a hub / bridge with devices behind it
    if group == "plugs_switches" and children >= 2:
        return "network"
    return group if group in CATEGORIES else "other"



# ---------------------------------------------------------------- 0.15.4 device identification (SPEC-DEVICE-IDENTIFICATION)
_IDENT_CACHE: dict[str, tuple[tuple, dict[str, Any]]] = {}


def forget_identity(device_id: str) -> None:
    """0.15.5 "Identify again": the next device list works this device out from scratch."""
    _IDENT_CACHE.pop(device_id, None)


def _integration_type(hass: HomeAssistant, domain: str | None) -> str | None:
    """The integration's own type from its manifest (device / hub / service / helper), when it's loaded."""
    if not domain:
        return None
    try:
        from homeassistant.loader import async_get_loaded_integration

        return getattr(async_get_loaded_integration(hass, domain), "integration_type", None)
    except Exception:  # noqa: BLE001 - not loaded (yet): no evidence from it
        return None


def identify_device(
    hass: HomeAssistant, ent_reg: er.EntityRegistry, device: Any, integrations: list[str], children: int,
    conns: list[str], net_client: bool, area_names: set[str], sax: set[str], part_ids: list[str] | None = None,
) -> dict[str, Any]:
    """What the device physically is (identify.identify): {kind, label, category, line, confidence, reasons, nature…}.
    Reads all its entities (disabled ones too). 0.15.5: cached, and worked out again only when the device, one of its
    entities, its links or the Device Knowledge Base changed (so opening the Editor or the card costs nothing)."""
    ents = er.async_entries_for_device(ent_reg, device.id, include_disabled_entities=True)
    # 0.15.8: a device split into child devices (HA 2026.12: each outlet / channel) or with DF parts is identified
    # with its parts' entities too, so a 2-gang relay whose parent keeps only diagnostics is still a relay.
    for pid in part_ids or ():
        ents = [*ents, *er.async_entries_for_device(ent_reg, pid, include_disabled_entities=True)]
    room = is_room_device(device, conns, area_names)
    key = (own_attr(device, "modified_at"), device.name_by_user, tuple((e.entity_id, own_attr(e, "modified_at")) for e in ents),
           tuple(conns), net_client, room, children, dkb_version(), integrations[0] if integrations else None)
    hit = _IDENT_CACHE.get(device.id)
    if hit and hit[0] == key:
        return hit[1]
    facts = []
    for e in ents:
        st = None if (e.device_class or e.original_device_class) else hass.states.get(e.entity_id)
        facts.append(entity_facts(e, st.attributes.get("device_class") if st is not None else None))
    integ = integrations[0] if integrations else None
    flags = {
        "conns": conns, "net_client": net_client, "room_device": room,
        "names": [e.original_name or "" for e in ents], "integration_type": _integration_type(hass, integ),
    }
    result = identify(device_facts(device), facts, integ, children, sax, flags)
    _IDENT_CACHE[device.id] = (key, result)
    return result


_MOUNT = {"floor": 0.0, "desk": 0.8, "wall": 1.5, "high": 2.2}


def _mount_of(kind: str | None, dcs: list[str | None]) -> str | None:
    from .identify import kind_mount

    m = kind_mount(kind)
    if m == "ceiling" and "moisture" in dcs and not {"smoke", "gas", "carbon_monoxide"} & set(dcs):
        m = "floor"
    return m


def mount_height(kind: str | None, dcs: list[str | None], plan: dict[str, Any]) -> float | None:
    """0.15.8: the usual mounting height of a kind (DKB `mount`), in metres; ceiling = the plan's ceiling height.
    A smoke / leak detector: on the ceiling, but a water-leak sensor (moisture only) on the floor."""
    m = _mount_of(kind, dcs)
    if m == "ceiling":
        return float(plan.get("ceiling") or 2.6)
    return _MOUNT.get(m) if m else None


def auto_category(data: FloorplanData, device_id: str, ident: dict[str, Any] | None) -> tuple[str, bool]:
    """The automatic category: the pinned one (what an older version showed, kept until the user accepts the new
    detection) or the detection. And whether it is pinned."""
    was = data.device_opts.get(device_id, {}).get("category_was")
    if was:
        return was, True
    return (ident or {}).get("category") or "other", False


def ident_improves(data: FloorplanData, device_id: str, ident: dict[str, Any] | None) -> bool:
    """A pinned real device whose detection is another category: offered as an improvement, unless the user chose its
    type or kept the old one for this very detection."""
    opts = data.device_opts.get(device_id, {})
    if not ident or not opts.get("category_was") or opts.get("category") or opts.get("kind") or opts.get("appliance"):
        return False
    if ident.get("nature", "physical") != "physical" or ident.get("confidence") == "ambiguous" or ident.get("line", ":").endswith(":"):
        return False  # 0.15.5: only real devices, with enough evidence and a precise type (never software, router entries or "Other …")
    if ident.get("stands_for") and opts["category_was"] == "appliances":
        return False  # 0.15.6: a plug shown as its appliance stays so (no step back); "Show as …" covers it
    return ident["category"] != opts["category_was"] and opts.get("ident_kept") != ident["line"]


# ---------------------------------------------------------------- 0.15.6 appliance suggestions (SPEC-APPLIANCE-BONDS)
APPLIANCES = ("washer", "dryer", "dishwasher", "oven", "fridge", "coffee", "air_purifier", "dehumidifier", "printer", "vacuum", "mower")
_MEMBER_CATS = {"plugs_switches", "contacts", "appliances", "energy", "motion", "sensors"}
_METERING = {"power", "energy", "current"}


def _automations_using(hass: HomeAssistant, device_id: str, entity_ids: list[str]) -> set[str]:
    """The automations that use a device or one of its entities (HA's own helpers; cheap, asked for candidates only)."""
    try:
        from homeassistant.components import automation
    except ImportError:  # pragma: no cover
        return set()
    found: set[str] = set()
    try:
        found |= set(automation.automations_with_device(hass, device_id))
        for eid in entity_ids:
            found |= set(automation.automations_with_entity(hass, eid))
    except Exception:
        _LOGGER.debug("Could not read the automations of %s", device_id, exc_info=True)
    return found


def _common_name(names: list[str]) -> str:
    """The words the names start with ("Bosch Dryer" + "Bosch Dryer Door" → "Bosch Dryer")."""
    words = [n.split() for n in names if n]
    out: list[str] = []
    for col in zip(*words):
        if len({w.lower() for w in col}) != 1:
            break
        out.append(col[0])
    return " ".join(out)


def appliance_suggestions(hass: HomeAssistant, data: FloorplanData, devices: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Devices that together are one appliance (a plug and a door sensor named after the dryer, in the same room) are
    suggested as an appliance bond; a plug alone named after an appliance, with metering or used by an automation, is
    suggested "Show as a dishwasher?" (its Appliance kind). Each device keeps what it is."""
    from .identify import appliance_in_name, appliance_label

    ent_reg = er.async_get(hass)
    bonded = {m for p in data.plans.values() for ms in (p.get("bonds") or {}).values() for m in ms or []}
    groups: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for d in devices:
        ident = d.get("ident") or {}
        if d.get("virtual") or d.get("net_client") or d["id"] in bonded or ident.get("category") not in _MEMBER_CATS:
            continue
        own = ident.get("line", "").split(":", 1)[1] if ident.get("category") == "appliances" else None
        sf = ident.get("stands_for") or appliance_in_name(d["name"])
        kind = own if own in APPLIANCES else (sf or {}).get("appliance")
        if kind not in APPLIANCES or not d.get("area_id"):
            continue
        d["_appl"] = {"own": own in APPLIANCES, "carrier": ident.get("category") == "plugs_switches", "label": ident.get("label")}
        groups.setdefault((d["area_id"], kind), []).append(d)
    out: list[dict[str, Any]] = []
    for (area, kind), members in groups.items():
        members.sort(key=lambda d: (not d["_appl"]["own"], not d["_appl"]["carrier"], d["name"].lower()))
        lead = members[0]
        if not (lead["_appl"]["own"] or lead["_appl"]["carrier"]):
            continue  # a door sensor alone is not an appliance
        ids = [d["id"] for d in members]
        key = "|".join(sorted(ids)) + ("" if len(ids) > 1 else ":kind")
        if key in data.together_no:
            continue
        autos = {d["id"]: _automations_using(hass, d["id"], [e.entity_id for e in er.async_entries_for_device(ent_reg, d["id"])]) for d in members}
        label = appliance_label(kind)
        why = []
        if len(members) > 1:
            shared = set.intersection(*autos.values())
            name = lead["name"] if lead["_appl"]["own"] else (_common_name([d["name"] for d in members]) or label)
            why.append("Names point to the same appliance" if _common_name([d["name"] for d in members]) else f"Each name says {label.lower()}")
            why.append(f"All in {lead.get('area_name') or 'the same room'}")
            if shared:
                why.append(f"Used together in {len(shared)} automation{'s' if len(shared) > 1 else ''}")
            out.append({"key": key, "type": "bond", "appliance": kind, "label": label, "name": name, "members": ids,
                        "confidence": "high" if shared else "medium", "why": why})
            continue
        if lead["_appl"]["own"] or (data.device_opts.get(lead["id"], {}).get("appliance")):
            continue  # the appliance itself, or already shown as one
        metering = any((e.device_class or e.original_device_class) in _METERING for e in er.async_entries_for_device(ent_reg, lead["id"]) if e.domain == "sensor")
        if not (metering or autos[lead["id"]]):
            continue  # a name alone is not enough
        why = [f"Its name says {label.lower()}"]
        if metering:
            why.append("It measures power, so DF can show when the machine runs")
        if autos[lead["id"]]:
            why.append(f"Used in {len(autos[lead['id']])} automation{'s' if len(autos[lead['id']]) > 1 else ''}")
        out.append({"key": key, "type": "kind", "appliance": kind, "label": label, "name": lead["name"], "members": ids,
                    "confidence": "high" if metering and autos[lead["id"]] else "medium", "why": why})
    for d in devices:
        d.pop("_appl", None)
    return out


def pin_categories(hass: HomeAssistant, data: FloorplanData) -> int:
    """0.15.4 migration, once: every device already set up (placed, skipped, bonded, with options or a main entity)
    keeps the category it had (pinned as category_was), so the upgrade changes nothing. New devices are detected."""
    if data.ident_pinned:
        return 0
    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)
    entries = active_devices(dev_reg)
    configured: set[str] = set(data.skipped) | set(data.device_opts) | set(data.main_entity)
    for plan in data.plans.values():
        configured |= set(plan.get("positions") or {})
        for members in (plan.get("bonds") or {}).values():
            configured |= set(members or [])
    children: dict[str, int] = {}
    for device in entries.values():
        if device.via_device_id:
            children[device.via_device_id] = children.get(device.via_device_id, 0) + 1
    n = 0
    for dev_id in configured:
        device = entries.get(dev_id)
        if device is None or data.device_opts.get(dev_id, {}).get("category_was"):
            continue
        try:
            entities = [e for e in er.async_entries_for_device(ent_reg, dev_id) if e.disabled_by is None]
            integrations = _integrations(hass, device)
            cat = _category(entities, integrations, _group(entities, integrations), children.get(dev_id, 0))
        except Exception:
            _LOGGER.debug("Could not pin the category of %s", dev_id, exc_info=True)
            continue
        data.device_opts.setdefault(dev_id, {})["category_was"] = cat
        n += 1
    data.ident_pinned = True
    data.touch()
    return n


def _entity_rank(ent: er.RegistryEntry) -> tuple[int, int, str]:
    """Which entity leads a device: HA's main entity, then by domain and kind."""
    dc = ent.device_class or ent.original_device_class
    try:
        dom = _MAIN_DOMAINS.index(ent.domain)
    except ValueError:
        dom = len(_MAIN_DOMAINS)
    bonus = 0
    if ent.domain == "binary_sensor" and dc in _GOOD_BINARY:
        bonus = -1
    if ent.domain == "sensor" and dc in _WEAK_SENSOR:
        bonus = 2
    if ent.domain == "sensor" and dc == "temperature":
        bonus = -1  # 0.13.9.17 #66: a thermometer is its temperature, not its humidity
    if ent.domain == "button" and ent.entity_id.endswith("_identify"):
        bonus = 3
    category = 0 if ent.entity_category is None else 10
    # 0.8.1: HA 2026.11 "Main entity of the device" leads: the user said it is what the device is.
    if getattr(ent, "uses_device_name", False) is True:
        category = -1
    # 0.13.9.17 #61: an entity hidden in HA never leads while a visible one exists.
    if ent.hidden_by is not None:
        category = 20
    return (category, dom * 4 + bonus, ent.entity_id)


@callback
def list_devices(hass: HomeAssistant, data: FloorplanData) -> dict[str, Any]:
    """All physical devices (Bluetooth sides merged into their device), areas, floors."""
    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)
    area_reg = ar.async_get(hass)

    entries = active_devices(dev_reg)  # our own "plan" devices never go on a plan

    ents_by_device: dict[str, list[er.RegistryEntry]] = {}
    for device_id in entries:
        ents_by_device[device_id] = [
            e for e in er.async_entries_for_device(ent_reg, device_id) if e.disabled_by is None
        ]

    # Native linking: a device "connected via" a parent that has no entities of
    # its own is the same physical thing (e.g. an ESP32's Bluetooth side).
    merged_into: dict[str, str] = {}
    for device in entries.values():
        parent = device.via_device_id
        if parent and parent in entries and not ents_by_device[device.id]:
            merged_into[device.id] = parent
    # 0.15.2 same device: two devices with the same MAC are one physical device listed twice (ESPHome Wi-Fi
    # and its Bluetooth side, the same device through a second integration). The one with fewer entities is merged into
    # the other, its entities included, so every overlay gets its values. Not when both are already placed (then
    # the Editor says "Placed twice" and offers "Keep one marker"), not when the user chose "Separate",
    # and never a router's network-client entry (it has its own rule: skipped, read for the access point).
    placed_anywhere = {k for p in data.plans.values() for k in (p.get("positions") or {})}
    by_mac: dict[str, list[str]] = {}
    for device in entries.values():
        if device.id in merged_into:
            continue
        doms = {e.domain for e in ents_by_device[device.id]}
        if "device_tracker" in doms and doms <= NET_CLIENT_DOMAINS:
            continue
        if (mac := device_mac(device)) is not None:
            by_mac.setdefault(mac, []).append(device.id)
    mac_merged: set[str] = set()
    placed_twice: dict[str, list[str]] = {}
    kept_apart: dict[str, list[str]] = {}
    adopt: dict[str, str] = {}

    def weak(i: str) -> bool:
        """0.15.3: an entry that is only another view of a device (a router's client entry, a Bluetooth-only
        entry: no entities, or only tracker / switch / button) never leads the real device."""
        doms = {e.domain for e in ents_by_device[i]}
        return not doms or doms <= NET_CLIENT_DOMAINS

    for ids in by_mac.values():
        if len(ids) < 2:
            continue
        ids.sort(key=lambda i: (weak(i), i not in placed_anywhere, -len(ents_by_device[i])))
        parent = ids[0]
        for child in ids[1:]:
            if "off" in (data.device_opts.get(child, {}).get("merge"), data.device_opts.get(parent, {}).get("merge")):
                kept_apart.setdefault(child, []).append(parent)
                kept_apart.setdefault(parent, []).append(child)
                continue
            if child in placed_anywhere and parent not in placed_anywhere and weak(child) and not weak(parent):
                # the weak entry was the one on the plan: the real device takes over its marker (the Editor moves it)
                adopt[parent] = child
                merged_into[child] = parent
                mac_merged.add(child)
                continue
            if child in placed_anywhere:
                placed_twice.setdefault(child, []).append(parent)
                placed_twice.setdefault(parent, []).append(child)
                continue
            merged_into[child] = parent
            mac_merged.add(child)
    # Parts of one physical thing (printer + AMS, NAS + drives): one row, one marker.
    part_of = find_parts(hass, data, entries, set(merged_into))
    for child, root in list(merged_into.items()):
        if root in part_of:
            merged_into[child] = part_of[root]

    children: dict[str, int] = {}
    for device in entries.values():
        if device.via_device_id:
            children[device.via_device_id] = children.get(device.via_device_id, 0) + 1

    area_names = room_names(area_reg)
    sax = switch_as_x_sources(hass)
    out: dict[str, dict[str, Any]] = {}
    for device in entries.values():
        if device.id in merged_into or device.id in part_of:
            continue
        try:
            entities = ents_by_device[device.id]
            integrations = _integrations(hass, device)
            conns, virtual = _connections(device, integrations, {e.domain for e in entities})
            group = _group(entities, integrations)
        except Exception:
            _LOGGER.debug("Could not classify device %s", device.id, exc_info=True)
            entities, integrations, conns, virtual, group = [], [], [], False, "other"
        doms = {e.domain for e in entities}
        net_client = "device_tracker" in doms and doms <= NET_CLIENT_DOMAINS
        try:
            ident = identify_device(hass, ent_reg, device, integrations, children.get(device.id, 0), conns, net_client, area_names, sax,
                                    [c for c, r in part_of.items() if r == device.id])
        except Exception:
            _LOGGER.debug("Could not identify device %s", device.id, exc_info=True)
            ident = None
        category, pinned = auto_category(data, device.id, ident)
        if not virtual and is_room_device(device, conns, area_names):
            virtual = True  # 0.14.9.7: a software room device (e.g. Sextant), not hardware
        area = area_reg.async_get_area(device.area_id) if device.area_id else None

        part_ids = [c for c, r in part_of.items() if r == device.id]
        part_entities = [e for c in part_ids for e in ents_by_device.get(c, [])]
        # GN-1: an entity its integration no longer provides goes last; it leads only when nothing else works
        ranked = sorted(entities, key=lambda e: (_dropped(hass, e.entity_id), _entity_rank(e)))
        main = data.main_entity.get(device.id)
        other_main = False
        if main and ranked and _dropped(hass, main) and not _dropped(hass, ranked[0].entity_id):
            main = ranked[0].entity_id
        elif main not in {e.entity_id for e in entities}:
            if main and hass.states.get(main) is not None:
                other_main = True  # "Other entity…": a helper or another device's entity
            else:
                main = ranked[0].entity_id if ranked else None
        candidates = [
            {
                "entity_id": e.entity_id,
                "name": e.name or e.original_name or e.entity_id,
                "domain": e.domain,
                "dc": e.device_class or e.original_device_class,
            }
            for e in ranked + sorted(part_entities, key=_entity_rank)
            if e.entity_category is None and e.hidden_by is None
        ]
        if other_main and main:
            candidates.append({"entity_id": main, "name": entity_name(hass, main), "domain": main.split(".")[0], "other": True})
        # Everything searchable: entity ids and names of the device and its parts.
        search = " ".join(
            f"{e.entity_id} {e.name or e.original_name or ''}" for e in entities + part_entities
        ).lower()
        opts = data.device_opts.get(device.id, {})

        states = [hass.states.get(e.entity_id) for e in entities]
        live = [s for s in states if s is not None]
        unavailable = bool(live) and all(s.state in (STATE_UNAVAILABLE, STATE_UNKNOWN) for s in live)
        all_hidden = bool(entities) and all(e.hidden_by is not None for e in entities)
        # 0.14.9.6: a phone / laptop / TV seen by a router (FRITZ!, UniFi, Omada, ASUSWRT, Nmap…): its only
        # entities are a presence tracker and the router's controls for it (internet access, wake-on-LAN): net_client.
        battery = next(
            (
                e.entity_id
                for e in entities
                if e.domain == "sensor" and (e.device_class or e.original_device_class) == "battery"
            ),
            None,
        )

        out[device.id] = {
            "id": device.id,
            "name": device.name_by_user or device.name or device.id,
            "manufacturer": device.manufacturer,
            "model": device.model,
            "sw_version": device.sw_version,
            "area_id": device.area_id,
            "area_name": area.name if area else None,
            "floor_id": getattr(area, "floor_id", None) if area else None,
            "integration": integrations[0] if integrations else None,
            "conns": conns or ([] if virtual else ["other"]),
            "virtual": virtual,
            "group": group,
            "category": opts.get("category") or category,
            "category_auto": category,
            # 0.15.4: what it is (detected), whether an older version's category is kept, and whether that's worth changing
            **({"ident": ident} if ident else {}),
            **({"pinned": True} if pinned else {}),
            **({"ident_improve": True} if not virtual and ident_improves(data, device.id, ident) else {}),
            # 0.15.8: where this kind is usually mounted (the Editor shows the automatic height while none is set)
            **({"mount": m} if ident and ident.get("nature", "physical") == "physical" and ident.get("category") == (opts.get("category") or category) and (m := _mount_of(ident.get("kind"), [e.device_class or e.original_device_class for e in entities])) else {}),
            "ieee": device_ieee(device),
            "mac": device_mac(device),
            "zha_group": is_zha_group(device, integrations),
            "main_entity": main,
            "entities": candidates,
            "entity_count": len(entities),
            "battery_entity": battery,
            "unavailable": unavailable,
            "all_hidden": all_hidden,
            "net_client": net_client,
            "merged": [],
            "parts": [
                {"id": c, "name": entries[c].name_by_user or entries[c].name or c, "model": entries[c].model}
                for c in part_ids
            ],
            "search": search,
            "via": device.via_device_id,
            "only_main": bool(opts.get("only_main")),
            "labels": sorted(own_attr(device, "labels", ()) or ()),
        }

    for child_id, parent_id in merged_into.items():
        parent = out.get(parent_id)
        child = entries[child_id]
        if parent is None:
            continue
        parent["merged"].append(child.name_by_user or child.name or child_id)
        # 0.15.3: what the other entry adds (Advanced: "Also in Home Assistant as"; a router's view: "Seen by")
        try:
            c_int = _integrations(hass, child)
        except Exception:  # noqa: BLE001
            c_int = []
        c_doms = {e.domain for e in ents_by_device.get(child_id, [])}
        parent.setdefault("merged_info", []).append({
            "id": child_id,
            "name": child.name_by_user or child.name or child_id,
            "integration": c_int[0] if c_int else None,
            "real": bool(c_doms) and not c_doms <= NET_CLIENT_DOMAINS,
            "router": bool(c_doms) and c_doms <= NET_CLIENT_DOMAINS,
        })
        try:
            conns, _virtual = _connections(child, _integrations(hass, child))
        except Exception:  # noqa: BLE001
            conns = []
        for conn in conns:
            if conn not in parent["conns"]:
                parent["conns"].append(conn)
        parent["conns"] = [c for c in CONNECTIONS if c in parent["conns"]] + [
            c for c in parent["conns"] if c not in CONNECTIONS
        ]
        if len(parent["conns"]) > 1 and "other" in parent["conns"]:
            parent["conns"].remove("other")

    # 0.15.2 same device: the merged entry's entities come along (battery → Health, its sensors → Live); entries placed
    # twice and entries kept apart ("Separate") are marked for the Editor.
    for child in mac_merged:
        parent = out.get(merged_into.get(child, ""))
        if parent is None:
            continue
        parent.setdefault("also_as", []).append(child)
        have = {e["entity_id"] for e in parent["entities"]}
        for e in sorted(ents_by_device.get(child, []), key=_entity_rank):
            if e.entity_category is None and e.hidden_by is None and e.entity_id not in have:
                parent["entities"].append({"entity_id": e.entity_id, "name": e.name or e.original_name or e.entity_id, "domain": e.domain, "dc": e.device_class or e.original_device_class})
    for dev_id, others in placed_twice.items():
        if dev_id in out:
            out[dev_id]["placed_twice_with"] = [o for o in others if o in out]
    # 0.15.3: both of a pair kept apart say so (and offer "Treat as the same device"); a device kept apart on purpose
    # is never hidden as a router's client
    for dev_id, others in kept_apart.items():
        if dev_id in out:
            out[dev_id]["kept_apart_from"] = [o for o in others if o in out]
            if data.device_opts.get(dev_id, {}).get("merge") == "off":
                out[dev_id]["net_client"] = False
    for lead, child in adopt.items():
        if lead in out:
            out[lead]["adopt_pos"] = child
    # Devices that could be parts but were set to "show as its own device" keep a hint.
    for device in entries.values():
        if device.id in out and data.device_opts.get(device.id, {}).get("part") == "own":
            out[device.id]["part_override"] = "own"
    for child, root in part_of.items():
        if root in out and data.device_opts.get(child, {}).get("part") == "part":
            out[root].setdefault("forced_parts", []).append(child)

    devices = sorted(out.values(), key=lambda d: (d["area_name"] or "~", d["name"].lower()))
    areas = [
        {"area_id": a.id, "name": a.name, "floor_id": getattr(a, "floor_id", None)}
        for a in sorted(area_reg.async_list_areas(), key=lambda a: a.name.lower())
    ]
    floors: list[dict[str, Any]] = []
    try:
        from homeassistant.helpers import floor_registry as fr

        floors = [
            {"floor_id": f.floor_id, "name": f.name, "level": f.level, "icon": f.icon}
            for f in fr.async_get(hass).async_list_floors()
        ]
    except ImportError:  # pragma: no cover
        pass
    return {
        "devices": devices,
        "areas": areas,
        "floors": floors,
        "merged_into": merged_into,
        "part_of": part_of,
        "loose": loose_entities(hass),
        "appliance_suggestions": _safe_suggestions(hass, data, devices),
    }


def _safe_suggestions(hass: HomeAssistant, data: FloorplanData, devices: list[dict[str, Any]]) -> list[dict[str, Any]]:
    try:
        return appliance_suggestions(hass, data, devices)
    except Exception:
        _LOGGER.debug("Could not work out appliance suggestions", exc_info=True)
        return []


def _loose_category(domain: str, device_class: str | None) -> str:
    """0.12.1: the category of an entity without a device."""
    group = _loose_group(domain, device_class)
    if domain == "siren":
        return "safety"
    if domain == "valve":
        return "garden"
    if domain in ("vacuum", "lawn_mower"):
        return "moving"
    if domain == "binary_sensor" and device_class in _SAFETY_BINARY:
        return "safety"
    if domain == "binary_sensor" and device_class == "vibration":
        return "motion"
    return group


def _loose_group(domain: str, device_class: str | None) -> str:
    if domain in _LOOSE_GROUP:
        return _LOOSE_GROUP[domain]
    if domain == "binary_sensor":
        if device_class in ("door", "window", "opening", "garage_door"):
            return "contacts"
        if device_class in ("motion", "occupancy", "presence", "moving"):
            return "motion"
    return "helpers"


@callback
def loose_entities(hass: HomeAssistant) -> list[dict[str, Any]]:
    """Entities without a device (helpers, YAML templates): placeable on their own."""
    ent_reg = er.async_get(hass)
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for ent in ent_reg.entities.values():
        if ent.device_id or ent.disabled_by is not None or ent.platform == DOMAIN:
            continue
        if ent.domain in _LOOSE_EXCLUDE:
            continue
        seen.add(ent.entity_id)
        out.append(
            {
                "entity_id": ent.entity_id,
                "name": entity_name(hass, ent.entity_id),
                "domain": ent.domain,
                "platform": ent.platform,
                "area_id": ent.area_id,
                "group": _loose_group(ent.domain, ent.device_class or ent.original_device_class),
                "category": _loose_category(ent.domain, ent.device_class or ent.original_device_class),
                # A real appliance without a device (SmartIR AC…) in a room: listed like a device.
                "physical": bool(ent.area_id and ent.domain in PHYSICAL_DOMAINS and ent.hidden_by is None),
            }
        )
    # YAML entities without a unique_id are not in the registry at all.
    for state in hass.states.async_all():
        eid = state.entity_id
        if eid in seen or ent_reg.async_get(eid) is not None:
            continue
        if state.domain in _LOOSE_EXCLUDE or eid.startswith(f"sensor.{DOMAIN}_"):
            continue
        out.append(
            {
                "entity_id": eid,
                "name": entity_name(hass, eid),
                "domain": state.domain,
                "platform": None,
                "area_id": None,
                "group": _loose_group(state.domain, state.attributes.get("device_class")),
                "category": _loose_category(state.domain, state.attributes.get("device_class")),
                "physical": False,
            }
        )
    out.sort(key=lambda e: e["name"].lower())
    return out[:3000]


@callback
def _basemap(plan: dict[str, Any]) -> dict[str, Any] | None:
    """A live map behind the plan, for the card: which map, the picture's centre on the map, north (the map's turn
    under the picture), the dimming outside the property and its boundary. None without a map, a place or north."""
    bm, geo = plan.get("basemap"), plan.get("geo")
    if not isinstance(bm, dict) or not isinstance(geo, dict) or plan.get("north") is None:
        return None
    return {**bm, "lat": geo["lat"], "lon": geo["lon"], "north": plan["north"]}


def _house_plan(data: FloorplanData, plan: dict[str, Any]) -> dict[str, Any] | None:
    """0.15: on the site plan, where the main floor's picture lies (% of the site picture) and its address."""
    if not plan.get("site"):
        return None
    for other in data.site_links(plan.get("id", "")):
        if other.get("cut_from") == plan.get("id"):
            continue  # Cut out of this picture: the same pixels, nothing to lay over
        box = data.site_box(other, plan)
        if box and data.image_url(other):
            pr = data.property or {}
            return {"plan_id": other["id"], "name": other.get("name"), "image_url": data.image_url(other), "on": pr.get("house_overlay") is not False, "opacity": int(pr.get("house_opacity") or 70), **{k: round(box[k], 3) for k in ("x", "y", "w", "h", "a")}}
    return None


def build_plan_payload(
    hass: HomeAssistant, data: FloorplanData, plan: dict[str, Any]
) -> dict[str, Any]:
    """Positions of one plan resolved against the registries (sensor attributes)."""
    dev_reg = dr.async_get(hass)
    area_reg = ar.async_get(hass)
    width = plan.get("width") or 0
    height = plan.get("height") or 0
    scale = data.scale(plan)

    def to_px(x: float, y: float) -> tuple[int | None, int | None]:
        if not width or not height:
            return None, None
        return round(x * width / 100), round(y * height / 100)

    ent_reg = er.async_get(hass)
    entries = active_devices(dev_reg)
    part_of = find_parts(hass, data, entries, set())
    ident_ctx: tuple[set[str], set[str], dict[str, int]] | None = None  # 0.15.4: made once, when a device needs it
    parts_by_root: dict[str, list[str]] = {}
    for child, root in part_of.items():
        parts_by_root.setdefault(root, []).append(child)

    # 0.15 Property: the site plan also shows the devices of the plans placed on it, through their alignment.
    # One position per device: the plan's own spot wins; nothing is copied.
    positions: dict[str, Any] = dict(plan.get("positions", {}))
    linked: dict[str, str] = {}
    show_house = (data.property or {}).get("site_devices") is not False  # Site plan display (0.14.9.29)
    for other in data.site_links(plan.get("id", "")) if show_house else []:
        box = data.site_box(other, plan)
        if box is None:
            continue
        for key, opos in (other.get("positions") or {}).items():
            if key in positions:
                continue
            # Drawn as on its floor (shapes, picture, touch area), shrunk and turned with it.
            moved = data.map_pos(opos, lambda x, y, b=box, o=other: data.to_site(b, o, plan, x, y), plan.get("width") or 0, plan.get("height") or 0)
            if moved is None or not (0 <= moved["x"] <= 100 and 0 <= moved["y"] <= 100):
                continue
            positions[key] = moved
            linked[key] = other["id"]
    # 0.15 Option 1 container: the house floorplan shows the site plan's devices inside it as its own.
    cont = data.container_source(plan)
    if cont is not None:
        for key, spos in (cont.get("positions") or {}).items():
            if key in positions:
                continue
            moved = data.map_pos(spos, lambda x, y: data.site_to_plan(plan, x, y), plan.get("width") or 0, plan.get("height") or 0)
            if moved is None or not (0 <= moved["x"] <= 100 and 0 <= moved["y"] <= 100):
                continue
            positions[key] = moved
            linked[key] = cont["id"]
    devices: dict[str, Any] = {}
    entities_out: dict[str, Any] = {}
    zigbee: dict[str, Any] = {}
    proxies = bt_proxies(ent_reg, entries)
    trackers = router_trackers(hass)
    for key, pos in positions.items():
        x, y = pos["x"], pos["y"]
        px, py = to_px(x, y)
        approx = bool(pos.get("approx"))
        if key.startswith("entity:"):
            # A helper / entity without a device, placed on its own.
            eid = key[7:]
            if hass.states.get(eid) is None and ent_reg.async_get(eid) is None:
                continue
            of = pos.get("of")
            if of and (data.skipped.get(of) or (of not in positions and not data.placed_in_property(of, plan))):
                continue  # its device is no longer on this plan (0.15: or on another plan of the property)
            entities_out[eid] = {
                **({"of": of} if of else {}),
                **({"as": pos["as"]} if pos.get("as") else {}),
                "name": entity_name(hass, eid),
                "x": x, "y": y, "px": px, "py": py,
                "approx": approx,
                **({"h": pos["h"]} if pos.get("h") is not None else {}),
                "main_entity": eid,
                "entities": [eid],
                "roles": entity_roles(hass, [eid]),
                **({"light": pos["light"]} if pos.get("light") else {}),
                **({"air": pos["air"]} if pos.get("air") else {}),
                **({"opening": pos["opening"]} if pos.get("opening") else {}),
                **({"pic": pos["pic"]} if pos.get("pic") else {}),  # 0.12.4: a placed entity can have a picture
                **({"photo": pos["photo"]} if pos.get("photo") else {}),
                **({"mobile_pic": pos["mobile_pic"]} if pos.get("mobile_pic") else {}),
                **({"touch": pos["touch"]} if pos.get("touch") else {}),
                **({"linked": linked[key]} if key in linked else {}),
            }
            continue
        if data.skipped.get(key) or key in part_of:
            continue
        device = entries.get(key) or dev_reg.async_get(key)
        if device is None:
            continue
        name = device.name_by_user or device.name or key
        entities = [e for e in er.async_entries_for_device(ent_reg, key) if e.disabled_by is None]
        integrations: list[str] = []
        try:
            integrations = _integrations(hass, device)
            conns, _virtual = _connections(device, integrations, {e.domain for e in entities})
            group = _group(entities, integrations)
        except Exception:  # noqa: BLE001
            conns, group = [], "other"
        main = default_main_entity(hass, data, key)
        part_ids = parts_by_root.get(key, [])
        all_ids = [e.entity_id for e in sorted(entities, key=_entity_rank)]
        for child in part_ids:
            all_ids += [
                e.entity_id
                for e in sorted(er.async_entries_for_device(ent_reg, child), key=_entity_rank)
                if e.disabled_by is None
            ]
        if main and main not in all_ids:
            all_ids.insert(0, main)  # "Other entity…"
        # Split device (#91): each entity shows in one place; its own spot wins.
        away = data.split_away(key, plan)  # 0.15: split onto another plan of the property
        split = [e for e in all_ids if (f"entity:{e}" in positions and positions[f"entity:{e}"].get("of") == key) or e in away]
        if split:
            # 0.7.4: a light made from a switch ("Show as") placed elsewhere takes its switch along.
            gone = set(split) | {ws for e in split if (ws := wrapped_source(hass, e))}
            all_ids = [e for e in all_ids if e not in gone]
            if main in gone:
                main = all_ids[0] if all_ids else None
        # 0.6.0: "the card uses only this entity" is gone; the card picks per overlay (#100).
        only_main = False
        ids = all_ids
        if split:
            # Entities placed elsewhere never shape the device itself (#106).
            try:
                group = _group([e for e in entities if e.entity_id not in gone], integrations)
            except Exception:
                _LOGGER.debug("Could not group the entities of %s", device.id, exc_info=True)
        item: dict[str, Any] = {
            "name": pos.get("label") or name,  # 0.8.0: the name given on the plan wins
            "area_id": device.area_id,
            "x": x, "y": y, "px": px, "py": py,
            "approx": approx,
            **({"h": pos["h"]} if pos.get("h") is not None else {}),
            "main_entity": main,
            "entities": ids,
            "roles": entity_roles(hass, ids),
            "conns": conns,
            "group": group,
        }
        try:
            # 0.12.3: the category (the user's choice wins); the card uses it for rules such as
            # "a moving thing's doors are no openings of the house".
            if ident_ctx is None:
                kids: dict[str, int] = {}
                for dv in entries.values():
                    if dv.via_device_id:
                        kids[dv.via_device_id] = kids.get(dv.via_device_id, 0) + 1
                ident_ctx = (room_names(area_reg), switch_as_x_sources(hass), kids)
            doms = {e.domain for e in entities}
            ident = identify_device(hass, ent_reg, device, integrations, ident_ctx[2].get(device.id, 0), conns,
                                    "device_tracker" in doms and doms <= NET_CLIENT_DOMAINS, ident_ctx[0], ident_ctx[1],
                                    [c for c, r in part_of.items() if r == device.id])
            dopts = data.device_opts.get(device.id, {})
            auto, pinned = auto_category(data, device.id, ident)
            item["category"] = dopts.get("category") or auto
            # 0.15.4: the "What is it?" line that sets the card's icon: the user's choice, else a detection in force
            if dopts.get("category") and (dopts.get("kind") or dopts.get("appliance")):
                item["what"] = f"{dopts['category']}:{'' if dopts.get('kind') == 'other' else dopts.get('kind') or dopts.get('appliance')}"
            elif not dopts.get("category") and not pinned:
                item["what"] = ident["line"]
            if data.device_opts.get(device.id, {}).get("appliance"):
                item["appliance"] = data.device_opts[device.id]["appliance"]  # 0.13.9.18
            if data.device_opts.get(device.id, {}).get("kind"):
                item["kind"] = data.device_opts[device.id]["kind"]  # 0.15 #8
            # 0.15.8: a mounting height from the kind (Device Knowledge Base) while the user set none, so Sextant and AI
            # assistants get a 3D position at once. Only when the type shown is the detected one; "Not set" (h_off) wins.
            if "h" not in item and not pos.get("h_off") and ident.get("category") == item["category"] and ident.get("nature", "physical") == "physical":
                h = mount_height(ident.get("kind"), [e.device_class or e.original_device_class for e in entities], plan)
                if h is not None:
                    item["h"], item["h_auto"] = h, True
        except Exception:
            _LOGGER.debug("Could not categorise %s", device.id, exc_info=True)
        if pos.get("pic"):
            item["pic"] = pos["pic"]  # 0.12.2: the device's picture (Live)
        if pos.get("photo"):
            item["photo"] = pos["photo"]  # 0.15 #13: the mobile card's photo
        if pos.get("mobile_pic"):
            item["mobile_pic"] = pos["mobile_pic"]  # 0.15 #9
        if pos.get("touch"):
            item["touch"] = pos["touch"]  # 0.12.1: touch area (Live)
        if is_zha_group(device, integrations):
            item["zha_group"] = True  # 0.8.2: no radio of its own, never on the Network map
        if split:
            item["split"] = split
            # 0.15.11 (John 9 Dec): a controller (parts on the plan, its type not chosen by hand) lights only what is
            # chosen for it by hand, from its own main entity; its parts light only where they are placed.
            dop = data.device_opts.get(device.id, {})
            if not (dop.get("category") or dop.get("appliance") or dop.get("kind")):
                item["controller"] = True
        if part_ids:
            item["parts"] = [entries[c].name_by_user or entries[c].name or c for c in part_ids]
        if only_main:
            item["only_main"] = True
        box = pos.get("box")
        if box:
            bpx, bpy = to_px(box["x"], box["y"])
            item["box"] = {"x": box["x"], "y": box["y"], "px": bpx, "py": bpy, **({"h": box["h"]} if box.get("h") is not None else {})}
        if pos.get("z"):
            item["z"] = pos["z"]
        if pos.get("light"):
            item["light"] = pos["light"]
        if pos.get("air"):
            item["air"] = pos["air"]
        if pos.get("opening"):
            item["opening"] = pos["opening"]
        if pos.get("as"):
            item["as"] = pos["as"]
        ieee = device_ieee(device)
        mac = device_mac(device)
        if ieee:
            item["ieee"] = ieee
            # The radio sits where the box is, when the device has a separate box spot.
            rx, ry, rpx, rpy = (box["x"], box["y"], *to_px(box["x"], box["y"])) if box else (x, y, px, py)
            zigbee[ieee] = {
                "x": rpx if rpx is not None else rx,
                "y": rpy if rpy is not None else ry,
                "name": f"{name} • approx" if approx else name,
            }
        if mac:
            item["mac"] = mac
        if key in proxies:
            item["bt_proxy"] = True  # test12: shows under Bluetooth too (Network)
            if "bluetooth" not in item["conns"]:
                item["conns"] = [c for c in item["conns"] if c != "other"] + ["bluetooth"]
        if device.via_device_id:
            item["via"] = device.via_device_id  # hub / bridge (Network links, #49)
        router = _router_for(trackers, mac, ids, name)
        if router:
            item["router"] = router  # 0.7.3: router's tracker (access point, cable / Wi-Fi)
            if "network" not in item["conns"]:
                item["conns"] = [c for c in item["conns"] if c != "other"] + ["network"]
        if key in linked:
            item["linked"] = linked[key]  # 0.15: shown from a plan placed on this site plan
        devices[key] = item

    areas: dict[str, Any] = {}
    energy_points: dict[str, Any] = {}  # 0.11: "__energy_panel" / "__energy_source", placed in the Editor
    hidden_rooms = set(plan.get("hidden_rooms") or [])
    anchors = dict(plan.get("anchors", {}))
    shapes = dict(plan.get("shapes") or {})
    if cont is not None:  # 0.15 container: the site plan's rooms inside the house, in this plan's coordinates
        for aid, apos in (cont.get("anchors") or {}).items():
            if aid in anchors or aid.startswith("__"):
                continue
            pt = data.site_to_plan(plan, apos["x"], apos["y"])
            if pt is None or not (0 <= pt[0] <= 100 and 0 <= pt[1] <= 100):
                continue
            anchors[aid] = {**apos, "x": pt[0], "y": pt[1]}
            # 0.15.2: a curved room comes along as its short straight pieces (the site plan's own proportions).
            cr = (cont.get("width") or 1) / (cont.get("height") or 1)
            if (shape := (cont.get("shapes") or {}).get(aid)) and all(q := [data.site_to_plan(plan, p[0], p[1]) for p in flat_shape(shape, cr)]):
                shapes[aid] = [[round(a, 3), round(b, 3)] for a, b in q]
    for area_id, pos in anchors.items():
        if area_id.startswith("__energy_"):
            energy_points[area_id[9:]] = {"x": pos["x"], "y": pos["y"]}
            continue
        if area_id in hidden_rooms:
            continue
        area = area_reg.async_get_area(area_id)
        px, py = to_px(pos["x"], pos["y"])
        areas[area_id] = {
            "name": area.name if area else area_id,
            "icon": area.icon if area else None,
            # People (#67): a room sensor may report the name, the id or an alias.
            **({"aliases": sorted(area.aliases)} if area and getattr(area, "aliases", None) else {}),
            "x": pos["x"], "y": pos["y"], "px": px, "py": py,
            # 0.15.2: curved sides are sent as short straight pieces, so every card and automation keeps working.
            **({"shape": flat_shape(shapes[area_id], (width / height) if width and height else 1.0)} if shapes.get(area_id) else {}),
            # 0.15.2: the room's floor area from its shape, on measured plans only.
            **({"area_m2": m2} if shapes.get(area_id) and (m2 := _room_m2(shapes[area_id], width, height, scale)) is not None else {}),
        }

    # Bonds (#40): members share one position; the card shows one marker per bond.
    bonds: dict[str, Any] = {}
    for bond_id, members in (plan.get("bonds") or {}).items():
        placed = [m for m in members if m in devices or m.startswith("entity:") and m[7:] in entities_out]
        if len(placed) < 2:
            continue
        first = devices.get(placed[0]) or entities_out.get(placed[0][7:])
        mains = []
        for m in placed:
            item = devices.get(m) or entities_out.get(m[7:])
            item["bond"] = bond_id
            if item.get("main_entity"):
                mains.append(item["main_entity"])
        meta = (plan.get("bond_meta") or {}).get(bond_id, {})
        # 0.14.9.15 (handover p. 19): the primary device leads taps; its entity goes first. Membership stays as stored.
        primary = meta.get("primary") if meta.get("primary") in placed else None
        if primary:
            pitem = devices.get(primary) or entities_out.get(primary[7:])
            pmain = pitem.get("main_entity") if pitem else None
            if pmain in mains:
                mains = [pmain] + [m for m in mains if m != pmain]
        domain = mains[0].split(".")[0] if mains else None
        bopts = data.device_opts.get(f"bond:{bond_id}", {})  # 0.15 #8: the bond's own "What is it?"
        bonds[bond_id] = {
            **({"category": bopts["category"]} if bopts.get("category") else {}),
            **({"appliance": bopts["appliance"]} if bopts.get("appliance") else {}),
            **({"kind": bopts["kind"]} if bopts.get("kind") else {}),
            **({"name": meta["name"]} if meta.get("name") else {}),
            **({"icon": meta["icon"]} if meta.get("icon") else {}),
            **({"tap": meta["tap"]} if meta.get("tap") else {}),
            **({"show": meta["show"]} if meta.get("show") else {}),
            **({"lights": meta["lights"]} if meta.get("lights") == "lamp" else {}),  # 0.12.6: one light per lamp
            **({"primary": primary} if primary else {}),
            **({"same_device": True} if meta.get("same_device") else {}),  # 0.15.2: one physical device placed twice, merged by the user
            "members": placed,
            "names": [(devices.get(m) or entities_out.get(m[7:]))["name"] for m in placed],
            "entities": mains,
            "domain": domain,
            "x": first["x"], "y": first["y"], "px": first["px"], "py": first["py"],
            **({"h": first["h"]} if first.get("h") is not None else {}),  # 0.13.9.8: the bond's height
        }

    # Phantom devices (#60): members stay where they are; the phantom has its own free spot.
    phantoms: dict[str, Any] = {}
    for pid, ph in (plan.get("phantoms") or {}).items():
        members = [m for m in ph.get("members", []) if m in devices or (m.startswith("entity:") and m[7:] in entities_out)]
        px, py = to_px(ph.get("x", 50), ph.get("y", 50))
        ents: list[str] = []
        uses = ph.get("uses") or {}
        for m in members:
            item = devices.get(m) or entities_out.get(m[7:])
            mine = uses.get(m) or item.get("entities") or [item.get("main_entity")]
            ents += [e for e in mine if e and e not in ents]
        phantoms[pid] = {
            "name": ph.get("name") or "Phantom",
            "icon": ph.get("icon"),
            "x": ph.get("x", 50), "y": ph.get("y", 50), "px": px, "py": py,
            "members": members,
            "entities": ents,
            "value": ph.get("value") or "average",
            **({"one": ph["one"]} if ph.get("one") else {}),
            **({"pic": ph["pic"]} if ph.get("pic") else {}),  # 0.13.2: phantoms get pictures / touch areas too
            **({"photo": ph["photo"]} if ph.get("photo") else {}),
            **({"mobile_pic": ph["mobile_pic"]} if ph.get("mobile_pic") else {}),
            **({"touch": ph["touch"]} if ph.get("touch") else {}),
        }

    # 0.7.3: access points (the router, repeaters) as named by the router, matched to devices on the plan.
    aps: dict[str, str] = {}
    for node in {t["ap"] for t in trackers["all"].values() if t["ap"]}:
        n = _norm(node)
        if not n:
            continue
        hits = [k for k, item in devices.items() if n in _norm(item["name"])]
        hits.sort(key=lambda k: ("router" in devices[k], len(devices[k]["name"])))
        if hits:
            aps[node] = hits[0]
    # 0.15.2: the floor's room area: the visible rooms with a shape, each spot counted once (open-plan overlaps).
    floor_m2 = (
        union_area_m2([shapes[k] for k in areas if shapes.get(k)], width, height, scale.get("x"), scale.get("y")) or 0
        if any(isinstance(v.get("area_m2"), (int, float)) for v in areas.values())
        else 0
    )
    real_w = round(width * scale["x"], 2) if scale["x"] and width else None
    real_h = round(height * scale["y"], 2) if scale["y"] and height else None
    return {
        "plan_id": plan["id"],
        "plan_name": plan["name"],
        "kind": plan.get("kind"),
        "floor_id": plan.get("floor_id"),
        "level": data.plan_level(plan),
        "north": plan.get("north"),  # LC-1: True North on the picture (° clockwise from up), for natural daylight
        "image_type": plan.get("image_type"),
        "image_url": data.image_url(plan),
        "image_fallback_url": data.fallback_url(plan),
        "house_plan": _house_plan(data, plan),  # 0.15: the main floor's picture on the site plan
        "basemap": _basemap(plan),  # a live map behind the plan (not recorded: it holds the place's coordinates)
        "property": data.property_card(plan),  # The whole property, for the cards
        "image_width": width,
        "image_height": height,
        "frame": data.effective_frame(plan),
        "metres_per_px_x": round(scale["x"], 6) if scale["x"] else None,
        "metres_per_px_y": round(scale["y"], 6) if scale["y"] else None,
        "real_width_m": real_w,
        "real_height_m": real_h,
        "floor_area_m2": (round(floor_m2, 1) if floor_m2 < 10 else round(floor_m2)) if floor_m2 else None,
        "approx_count": sum(1 for d in devices.values() if d["approx"]),
        "devices": devices,
        "entities": entities_out,
        "bonds": bonds,
        "phantoms": phantoms,
        "zigbee_devices": zigbee,
        "aps": aps,
        "areas": areas,
        # 0.15.9: what the picture's reading found: the connections between read rooms, and the walls (for the light
        # of a lamp in a room without a shape)
        "links": (plan.get("reader") or {}).get("links") or [],
        "walls": {k: v for k, v in ((plan.get("reader") or {}).get("walls") or {}).items() if k != "of"} or None,
        "energy_points": energy_points,
        # build B (0.15.20): the doors and windows the card draws: those with a device whose kind the user chose
        # (decisions 12, M-3), with what the Editor worked out for drawing them (Realistic always covers the picture's
        # own drawing of them, Classic shows it)
        "openings": _card_openings(plan),
        # LI-1 (John 12 Dec 10:33): the doors and windows the user set up without a device still let light through
        # (a window, a glass door): where they are and what they are, nothing drawn
        "light_ops": _card_light_ops(plan),
        # L12 (John 19 Dec 23:48): the openings the reading found that the user did not set up: the light passes them
        # L17: None while the Editor has not read them yet (the card then darkens no room by day, as 0.16.1)
        "found_ops": [list(v) for v in (plan.get("reader") or {})["ops"]] if isinstance((plan.get("reader") or {}).get("ops"), list) else None,
        # Lighting boundaries (John 15 Dec; LB-2 15:52): Automatic, or Walls and room shapes; absent or the old "walls" = Automatic
        "light_bounds": "both" if plan.get("light_bounds") == "both" else "auto",
        "robots": _robots(hass, plan),
        # A copy: the plan's dict changes in place, and HA only writes a state whose attributes changed.
        "cleaned": {k: dict(v) for k, v in (plan.get("cleaned") or {}).items()},
        "clean_log": {k: [dict(x) for x in v] for k, v in (plan.get("clean_log") or {}).items()},
        "room_area": {k: dict(v) for k, v in (plan.get("room_area") or {}).items()},
        # Rooms a robot is cleaning right now, with progress (they count as cleaned when the run ends).
        "now": {k: dict(v) for k, v in (plan.get("now") or {}).items()},
        "pace": dict(plan.get("pace") or {}),
        "pace_default": plan.get("pace_default", PACE),
        # Rooms due for cleaning, for automations ("clean what is due").
        "due": due_rooms(plan),
    }


def _card_openings(plan: dict[str, Any]) -> dict[str, Any]:
    """Build B: the openings the dashboard card draws, with only what it needs."""
    out: dict[str, Any] = {}
    for oid, o in (plan.get("openings") or {}).items():
        dr = o.get("dr") or {}
        # NS-1 (John 12 Dec 10:35-10:38): every door and window the user set up is drawn, with or without a device
        if not dr.get("dw"):
            continue
        out[oid] = {
            **{k: o[k] for k in ("k", "x1", "y1", "x2", "y2", "mo", "pn", "mt", "sh", "cv", "sd", "fo", "ns") if k in o},
            "h": (o.get("sw") or {}).get("h", 1),
            "c": [[c[0], c[1]] for c in (o.get("c") or []) if isinstance(c, list) and len(c) >= 2],
            "dr": dr,
        }
    return out


def _card_light_ops(plan: dict[str, Any]) -> list[dict[str, Any]]:
    """LI-1: windows and glass doors the card does not draw (no device), for the light only."""
    out: list[dict[str, Any]] = []
    for o in (plan.get("openings") or {}).values():
        dr = o.get("dr") or {}
        if dr.get("dw"):
            continue  # drawn: the card has it in "openings"
        k = o.get("k")
        if not (k == "window" or (k == "door" and o.get("mt") == "glass")):
            continue
        try:
            item = {key: float(o[key]) for key in ("x1", "y1", "x2", "y2")}
        except (KeyError, TypeError, ValueError):
            continue
        item["k"] = k
        if dr.get("wt"):
            item["t"] = dr["wt"]
        # L12: its outside side, for daylight, sun beams and moonlight (0 = not to the outside)
        item["out"] = int(dr.get("out") or 0) if dr.get("outer") else 0
        out.append(item)
    return out


def _robots(hass: HomeAssistant, plan: dict[str, Any]) -> dict[str, Any]:
    """0.10: robot vacuums on this plan, with HA's room mapping (2026.3+) as {segment id: area id}."""
    out: dict[str, Any] = {}
    ent_reg = er.async_get(hass)
    for eid, r in (plan.get("robots") or {}).items():
        entry = dict(r)
        ent = ent_reg.async_get(eid)
        mapping = ((ent.options.get("vacuum") or {}).get("area_mapping") if ent else None) or {}
        seg = {str(s): area for area, segs in mapping.items() for s in (segs or [])}
        if seg:
            entry["seg"] = seg
        out[eid] = entry
    return out
