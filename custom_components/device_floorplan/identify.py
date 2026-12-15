"""Device identification: what a device physically is (SPEC-DEVICE-IDENTIFICATION-V2, SPEC-DEVICE-KNOWLEDGE-BASE).

0.15.5: evidence-driven. Every source Home Assistant offers becomes evidence with a tier: T1 explicit (a type field such
as DEVICE_WASHER, a model naming a device type, HA's service flag), T2 strong (what its entities can do, the device's own
entity and icon, a single-purpose integration), T3 semantic (the integration's icons, keys and entity names), T4 the
names people give. The category with the most evidence wins (one vote per source); the kind is the most specific one in
that category. The knowledge (kinds, words in 12 languages, type patterns, Zigbee models, integration hints) lives in
dkb.json, the Device Knowledge Base; this file holds the logic only.

Effective category = the user's choice › the pinned category (what an older version showed, for devices set up before
0.15.4) › this detection. Nothing changes until the user accepts an improvement.
"""

from __future__ import annotations

import re
from typing import Any

from .regattr import own_attr

# 0.15.5: integration knowledge lives in the Device Knowledge Base (dkb.json, made by tools/dkb/build.py).
SAFETY = {"smoke", "gas", "carbon_monoxide", "moisture", "safety"}
CONTACT = {"door", "window", "opening", "garage_door"}
PRESENCE = {"motion", "occupancy", "presence", "moving"}
METER = {"power", "energy", "voltage", "current", "power_factor", "frequency", "apparent_power", "reactive_power"}
AIR = {"pm25", "pm10", "pm1", "co2", "volatile_organic_compounds", "volatile_organic_compounds_parts", "aqi", "nitrogen_dioxide"}

R_DISPLAY = re.compile(r"\b(display|screen|tft|lcd|backlight|page|wallpaper)\b", re.IGNORECASE)
R_SUPPORT_LIGHT = re.compile(r"(backlight|display|screen|indicator|status|led|chamber|night ?light|ring)", re.IGNORECASE)
R_RELAY = re.compile(r"(relay|channel|output|socket|outlet|plug|\bswitch ?\d|\bl\d\b|\bch\d|\bout\d|switch status|^\s*switch\s*$)", re.IGNORECASE)
R_INPUT = re.compile(r"(button|input|key|press|click|action|scene)", re.IGNORECASE)
R_PROGRAMME = re.compile(r"(run_state|operation_state|current_status|\bprogram|remaining time)", re.IGNORECASE)
R_CAR = re.compile(r"(mileage|odometer|range|tire|tyre|fuel|tank|charging|state of charge|\bsoc\b)", re.IGNORECASE)
R_VIN = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")

def _dom(e: dict) -> str:
    return e["entity_id"].split(".", 1)[0]


def _dc(e: dict) -> str | None:
    return e.get("device_class") or e.get("original_device_class")


def _ename(e: dict) -> str:
    """The integration's own name (never the user's rename): structure must not depend on renaming."""
    return e.get("original_name") or (e.get("translation_key") or "").replace("_", " ")


def fingerprint(ents: list[dict], children: int, sax_targets: set[str]) -> dict[str, dict[str, list[str]]]:
    """Capabilities in four roles; each with the entities that show it."""
    cap: dict[str, dict[str, list[str]]] = {"primary": {}, "support": {}, "external": {}, "infra": {}}

    def add(role: str, k: str, e: dict) -> None:
        cap[role].setdefault(k, []).append(e["entity_id"])

    for e in ents:
        if e.get("entity_category") is not None:
            continue  # only operational entities (disabled included) say what it is
        d, dc, nm = _dom(e), _dc(e), _ename(e)
        if e.get("platform") == "switch_as_x":
            if d == "light":
                add("primary", "light", e)  # the user said this output is a light
            continue
        if d in ("climate", "water_heater", "humidifier", "vacuum", "lawn_mower", "lock", "alarm_control_panel",
                 "camera", "media_player", "valve", "siren", "fan"):
            add("primary", d, e)
        elif d == "cover":
            add("primary", f"cover:{dc or 'cover'}", e)
        elif d == "light":
            part = bool(R_SUPPORT_LIGHT.search(nm))
            add("support" if part else "primary", "light_part" if part else "light", e)
        elif d == "switch":
            if dc == "outlet":
                add("external", "outlet", e)
            elif e["entity_id"] in sax_targets or (not e.get("original_name") and e.get("translation_key") in (None, "switch", "relay")):
                add("external", "relay", e)
            elif R_RELAY.search(nm):
                add("external", "relay_by_name", e)
            else:
                add("support", "feature_switch", e)
        elif d in ("event", "remote"):
            if dc == "doorbell":
                add("primary", "doorbell", e)
            elif d == "remote" or dc == "button" or R_INPUT.search(nm):
                add("support", "input", e)
            else:
                add("support", "event", e)
        elif d == "binary_sensor":
            if dc in SAFETY:
                add("primary", f"safety:{dc}", e)
            elif dc in CONTACT:
                add("primary", "contact", e)
            elif dc in PRESENCE:
                add("primary", "presence", e)
            elif dc == "vibration":
                add("primary", "vibration", e)
            elif not dc and R_INPUT.search(nm):
                add("support", "input", e)
            else:
                add("support", f"bs:{dc or '-'}", e)
        elif d == "sensor":
            if dc == "battery":
                pass
            elif dc in METER:
                add("support", "metering", e)
            elif dc in ("temperature", "humidity"):
                add("support", dc, e)
            elif dc in AIR:
                add("support", "air", e)
            elif dc == "illuminance":
                add("support", "illuminance", e)
            elif dc in ("moisture", "conductivity"):
                add("support", "soil", e)
            elif R_PROGRAMME.search(f"{e.get('translation_key') or ''} {nm}"):
                add("support", "programme", e)
            elif not dc and nm.lower() == "action":
                add("support", "input", e)
            else:
                add("support", "sensor", e)
        elif d == "device_tracker":
            add("support", "tracker", e)
    for e in ents:
        if _dc(e) == "battery":
            add("infra", "battery", e)
            break
    for e in ents:  # any tracker of its own (diagnostic ones too): only the car rule reads this
        if _dom(e) == "device_tracker":
            add("infra", "own_tracker", e)
            break
    for e in ents:  # the display: by name, from any entity (config ones too), only ever supporting
        if R_DISPLAY.search(_ename(e)):
            add("support", "display", e)
            break
    if children >= 2:
        cap["infra"]["hub"] = [f"{children} devices behind it"]
    return cap


def _classify(dev: dict, ents: list[dict], integration: str, children: int, sax_targets: set[str], flags: dict) -> dict[str, Any]:
    """What the device does, from its capabilities only (one source of evidence for identify())."""
    cap = fingerprint(ents, children, sax_targets)
    hint = _DKB.hints.get(integration)
    computers = _DKB.computer_integrations
    P, S, X = cap["primary"], cap["support"], cap["external"]
    pk = set(P)

    def has(role: str, k: str) -> bool:
        return k in cap[role]

    def out(cat: str, kind: str, conf: str, *why: str) -> dict[str, Any]:
        return {"category": cat, "kind": kind, "confidence": conf, "reasons": list(why)}

    # 0. what Home Assistant and DF already know structurally
    if dev.get("entry_type") == "service" and integration not in computers:
        return out("helpers", "Software service", "high", "Home Assistant marks it a service (no hardware)")
    if hint == "printer_3d":
        return out("appliances", "3D printer", "high", f"From the {integration} integration")
    if hint == "phone":
        return out("moving", "Phone / watch", "high", f"From the {integration} integration")
    if hint in ("solar", "home_battery", "ev_charger", "energy_meter"):
        return out("energy", "Energy device", "high", f"From the {integration} integration")
    if hint in ("plant_sensor", "valve", "garden_device"):
        return out("garden", "Garden device", "high", f"From the {integration} integration")
    if flags.get("room_device") and not (pk & {"camera", "media_player"}):
        return out("helpers", "Room presence (software)", "high", "Named like a room, no hardware link")
    if has("infra", "own_tracker") and "contact" in pk and any(R_CAR.search(n or "") for n in flags.get("names", [])):
        why = ["Own location tracker", "Doors / windows", "Range, mileage or charge"]
        if any(R_VIN.match(str(v)) for _, v in dev.get("identifiers") or []):
            why.append("A vehicle number (VIN) as its identifier")
        return out("moving", "Car", "high", *why)
    if flags.get("net_client"):
        return out("network", "Network client", "high", "Seen by a router only")
    # 1. what it exists to do: the primary domain
    if "vacuum" in pk:
        return out("appliances", "Robot vacuum", "high", "A vacuum")
    if "lawn_mower" in pk:
        return out("appliances", "Robot mower", "high", "A lawn mower")
    if pk & {"climate", "water_heater", "humidifier"}:
        kind = "Water heater" if "water_heater" in pk else "Humidifier" if "humidifier" in pk else "Thermostat" if not X else "Climate device"
        return out("climate", kind, "high", "A climate control")
    if "lock" in pk or "alarm_control_panel" in pk:
        if "lock" in pk and has("support", "tracker"):
            return out("moving", "Car", "high", "A lock and a location tracker")
        return out("security", "Lock" if "lock" in pk else "Alarm panel", "high", "A lock" if "lock" in pk else "An alarm panel")
    if "doorbell" in pk:
        return out("security", "Doorbell", "high", "A doorbell press")
    relays = len(X.get("relay", [])) + len(X.get("outlet", [])) + len(X.get("relay_by_name", []))
    inputs = has("support", "input")
    if relays and inputs and has("support", "display"):
        return out("buttons", "Control panel", "high", f"{_count(relays, 'output')} switching other things", "Buttons", "A display")
    if has("support", "display") and "camera" in pk:
        # 0.15.5: a screen device (display settings and a camera): the camera is a side feature, not its job
        return out("moving", "Tablet", "medium", "A screen with a camera")
    if "camera" in pk:
        return out("cameras", "Camera", "high", "A camera")
    # 0.15.5: outputs for two or more different jobs (lights and covers…) make it a controller, not one of its jobs
    jobs = {"lights" if k == "light" else "covers" if k.startswith("cover:") else k for k in pk if k == "light" or k.startswith("cover:") or k == "valve"}
    if len(jobs) >= 2:
        return out("buttons", "Controller", "high", f"Controls {' and '.join(sorted(jobs))}")
    if "media_player" in pk:
        return out("media", "Media player", "high", "A media player")
    covers = [k for k in pk if k.startswith("cover:")]
    if covers:
        if {c.split(":")[1] for c in covers} & {"garage", "gate", "door"}:
            return out("contacts", "Garage door / gate", "high", "A garage door or gate")
        if has("support", "metering"):
            return out("covers", "Shutter / blind controller", "high", "A cover", "Power metering")
        return out("covers", "Cover", "high", "A cover")
    if "valve" in pk:
        return out("garden", "Valve", "high", "A valve")
    if "fan" in pk:
        if has("support", "air"):
            return out("climate", "Air purifier", "high", "A fan", "Air quality sensors")
        return out("climate", "Fan", "high", "A fan")
    if integration in computers:
        return out("computers", "Computer / server", "high", f"From the {integration} integration")
    # 2. lights and outputs
    if "light" in pk:
        if (relays or inputs) and has("support", "metering"):
            return out("lights", "Wall switch", "high", "A light output", "Power metering", "Buttons" if inputs else "A relay")
        return out("lights", "Light", "high" if not relays else "medium", "A light")
    if relays:
        if len(X.get("outlet", [])) >= 2:
            return out("plugs_switches", "Power strip", "high", f"{len(X['outlet'])} outlets")
        if X.get("outlet"):
            return out("plugs_switches", "Smart plug", "high", "An outlet")
        if cap["infra"].get("hub"):
            return out("network", "Hub with relay", "medium", cap["infra"]["hub"][0], "A relay")
        by_name = not X.get("relay") and not X.get("outlet")
        conf = "ambiguous" if by_name and not has("support", "metering") else "high" if relays >= 2 or inputs or has("support", "metering") else "medium"
        why = [f"{_count(relays, 'relay output')}" + (" (by its name only)" if by_name else "")]
        if inputs:
            why.append("Buttons")
        return out("plugs_switches", "Relay module" if relays >= 2 or inputs else "Switch / relay", conf, *why)
    if has("support", "programme") and (has("support", "metering") or has("support", "feature_switch") or has("support", "temperature")):
        return out("appliances", "Appliance", "medium", "Programme / run state")
    # 3. dedicated sensors
    saf = sorted(k.split(":")[1] for k in pk if k.startswith("safety:"))
    if saf:
        return out("safety", "Safety sensor", "high", f"A {' / '.join(saf).replace('_', ' ')} sensor")
    if "contact" in pk:
        return out("contacts", "Door / window contact", "high", "A door / window sensor")
    if "presence" in pk:
        if has("support", "illuminance"):
            return out("motion", "Presence sensor", "high", "A motion / presence sensor", "Light level")
        return out("motion", "Motion sensor", "high", "A motion / presence sensor")
    if "vibration" in pk:
        return out("motion", "Vibration sensor", "high", "A vibration sensor")
    if has("support", "soil"):
        return out("garden", "Plant sensor", "high", "Soil moisture / fertility")
    if inputs:
        return out("buttons", "Remote / button", "high", "Buttons")
    if "siren" in pk:
        return out("safety", "Siren", "high", "A siren")
    if has("support", "metering") and set(S) <= {"metering", "sensor", "temperature"}:
        return out("energy", "Energy meter", "medium", "Only power / energy sensors")
    if cap["infra"].get("hub"):
        return out("network", "Hub / bridge", "high", cap["infra"]["hub"][0])
    env = len(S.get("temperature", [])) + len(S.get("humidity", []))
    measures = sum(len(v) for k, v in S.items() if k in ("temperature", "humidity", "metering", "air", "illuminance", "soil", "sensor", "programme"))
    if env and env * 3 >= measures:  # 0.15.5: its job only when it's a good part of what it measures
        return out("sensors", "Environment sensor", "high", "Temperature / humidity")
    if has("support", "air"):
        return out("sensors", "Air quality sensor", "high", "Air quality sensors")
    if has("support", "illuminance"):
        return out("sensors", "Light sensor", "high", "Light level")
    if "light_part" in S:
        return out("lights", "Light", "medium", "Only a light of its own (a display or status light)")
    if has("support", "tracker") and set(S) <= {"tracker", "sensor"}:
        return out("moving", "Tracker", "medium", "A location tracker")
    if any(k.startswith("bs:") or k == "sensor" for k in S):
        return out("sensors", "Sensor", "ambiguous", "Sensors without a type")
    if has("support", "feature_switch"):
        return out("plugs_switches", "Switch", "ambiguous", "Switches, but no relay or outlet")
    if has("infra", "battery"):
        return out("buttons", "Remote / button", "medium", "A battery and nothing else (events only)")
    # 4. fallbacks: a link without entities
    links = set(flags.get("conns") or []) - {"other"}
    if hint == "router":
        return out("network", "Network device", "medium", f"From the {integration} integration")
    if links:
        kind = (
            "Bluetooth proxy" if {"network", "bluetooth"} <= links
            else "Repeater / router" if links & {"zigbee", "matter", "thread", "zwave"}
            else "Bluetooth adapter" if links == {"bluetooth"}
            else "Network node"
        )
        return out("network", kind, "medium", f"No entities of its own, but a {' / '.join(sorted(links))} link")
    return out("network", "Device", "ambiguous", "No entities that say what it is")


def _count(n: int, word: str) -> str:
    words = {1: "One", 2: "Two", 3: "Three", 4: "Four"}
    return f"{words.get(n, n)} {word}{'s' if n != 1 else ''}"


# ---------------------------------------------------------------- Home Assistant adapter
def entity_facts(ent: Any, state_dc: str | None = None) -> dict[str, Any]:
    """The facts of an entity registry entry the rules read (disabled ones too)."""
    return {
        "entity_id": ent.entity_id,
        "entity_category": ent.entity_category,
        "platform": ent.platform,
        "original_name": ent.original_name,
        "translation_key": ent.translation_key,
        "device_class": ent.device_class,
        "original_device_class": ent.original_device_class or state_dc,
        "original_icon": getattr(ent, "original_icon", None),
        "name": ent.name,
    }


def switch_as_x_sources(hass: Any) -> set[str]:
    """The switches that a "Show as" (switch_as_x) entity is made from: real outputs."""
    return {src for entry in hass.config_entries.async_entries("switch_as_x") if (src := (entry.options or {}).get("entity_id"))}


def device_facts(device: Any) -> dict[str, Any]:
    et = own_attr(device, "entry_type")
    return {
        "entry_type": getattr(et, "value", et),
        "identifiers": list(own_attr(device, "identifiers", ()) or ()),
        "model": own_attr(device, "model"),
        "model_id": own_attr(device, "model_id"),
        "hw_version": own_attr(device, "hw_version"),
        "manufacturer": own_attr(device, "manufacturer"),
        "name": own_attr(device, "name"),
        "name_by_user": own_attr(device, "name_by_user"),
        "connections": list(own_attr(device, "connections", ()) or ()),
    }


# ---------------------------------------------------------------- 0.15.5 Device Knowledge Base + evidence engine
class _Dkb:
    """The compiled Device Knowledge Base, loaded once (off the event loop) by load_dkb()."""

    def __init__(self, data: dict | None = None) -> None:
        d = data or {}
        self.version: str = d.get("version", "0")
        self.kinds: dict[str, dict] = d.get("kinds", {})
        self.alias: dict[str, str] = d.get("alias", {})
        self.hints: dict[str, str] = d.get("hints", {})
        self.computer_integrations: set[str] = set(d.get("computer_integrations", []))
        self.icons: dict[str, str] = d.get("icons", {})
        self.tkeys: dict[str, str] = d.get("translation_keys", {})
        self.zigbee: dict[str, str] = d.get("zigbee", {})
        self.patterns = [(re.compile(p["regex"]), p["fields"]) for p in d.get("patterns", [])]
        self.relation = set(d.get("relation_words", []))
        self.view_words = [tuple(_tokens(w)) for w in d.get("view_words", [])]
        # all languages are always matched: one index of word tuples -> {kind: weight}; Chinese by substring
        self.index: dict[tuple[str, ...], dict[str, float]] = {}
        self.cjk: list[tuple[str, dict[str, float]]] = []
        for ws in d.get("words", {}).values():
            for w, ks in ws.items():
                if re.search(r"[\u4e00-\u9fff]", w):
                    self.cjk.append((w, ks))
                    continue
                key = tuple(_tokens(w))
                if key:
                    cur = self.index.setdefault(key, {})
                    for k, x in ks.items():
                        cur[k] = max(cur.get(k, 0.0), x)
        self.maxlen = max((len(k) for k in self.index), default=1)

    def spec(self, kind: str) -> int:
        return self.kinds.get(kind, {}).get("spec", 2)

    def cat(self, kind: str) -> str | None:
        return self.kinds.get(kind, {}).get("category")


_SPLIT = re.compile(r"[^\w+]+", re.UNICODE)


def _tokens(text: str) -> list[str]:
    return [t for t in _SPLIT.split((text or "").lower().replace("_", " ")) if t]


_DKB = _Dkb()


def load_dkb(path: str) -> str:
    """Read dkb.json (blocking: call it in the executor). Returns the version, or '0' when missing / broken."""
    global _DKB
    import json

    try:
        with open(path, encoding="utf-8") as f:
            _DKB = _Dkb(json.load(f))
    except (OSError, ValueError):
        _DKB = _Dkb()
    _MATCH_CACHE.clear()
    return _DKB.version


def dkb_version() -> str:
    return _DKB.version


_CJK = re.compile(r"[\u4e00-\u9fff]")


def match(text: str, cut_relations: bool = False) -> list[tuple[str, float, str]]:
    """Cached front of _match (entity names repeat a lot: "Temperature", "Battery"…)."""
    key = (text or "", cut_relations, _DKB.version)
    hit = _MATCH_CACHE.get(key)
    if hit is None:
        if len(_MATCH_CACHE) > 20000:
            _MATCH_CACHE.clear()
        hit = _MATCH_CACHE[key] = _match(text, cut_relations)
    return hit


_MATCH_CACHE: dict[tuple, list] = {}


def _match(text: str, cut_relations: bool = False) -> list[tuple[str, float, str]]:
    """Kinds a text names: (kind, weight, phrase). Longest phrases first; a word inside a longer phrase doesn't count
    again. cut_relations: "Distance to <proxy>" names another thing, so everything after the relation word is dropped."""
    toks = _tokens(text)
    if cut_relations:
        for i, t in enumerate(toks):
            if t in _DKB.relation:
                toks = toks[:i]
                break
    out: list[tuple[str, float, str]] = []
    i = 0
    while i < len(toks):
        for n in range(min(_DKB.maxlen, len(toks) - i), 0, -1):
            ks = _DKB.index.get(tuple(toks[i:i + n]))
            if ks:
                out.extend((k, x, " ".join(toks[i:i + n])) for k, x in ks.items())
                i += n
                break
        else:
            i += 1
    if _CJK.search(text or ""):
        out.extend((k, x, w) for w, ks in _DKB.cjk if w in text for k, x in ks.items())
    return out


_W = {"T1": 100, "T2": 70, "T3": 35, "T4": 20}


def identify(dev: dict, ents: list[dict], integration: str | None, children: int, sax_targets: set[str], flags: dict) -> dict[str, Any]:
    """The device's profile: {kind, label, category, line, confidence, reasons, nature, represents?, dkb}.
    dev: entry_type, identifiers, connections, manufacturer, model, model_id, hw_version, name, name_by_user;
    ents: entity facts (entity_facts()); flags: net_client, room_device, conns, names, integration_type."""
    integration = integration or ""
    st = _classify(dev, ents, integration, children, sax_targets, flags)
    st_kind = _DKB.alias.get(st["kind"])
    ev: list[dict] = []
    view = False

    def add(src: str, tier: str, kind: str | None, why: str, w: float | None = None) -> None:
        if not kind or kind not in _DKB.kinds:
            return
        w = w if w is not None else _W[tier]
        if tier == "T1" and _DKB.spec(kind) < 2:  # an explicit field that only says "switch" is no better than a word
            tier, w = "T3", 35
        if _DKB.spec(kind) <= 1 and src != "capabilities":
            w = min(w, 15)  # generic words never add up to beat specific evidence
        ev.append({"src": src, "tier": tier, "kind": kind, "w": w, "why": why})

    if dev.get("entry_type") == "service":
        add("ha", "T1", "software_service", "Home Assistant marks it a service (no hardware)", 90)
    for rx, fields in _DKB.patterns:
        for f in fields:
            for m in rx.findall(dev.get(f) or ""):
                for k, x, ph in match(m):
                    add("type field", "T1", k, f"Its {f.replace('_', ' ')} declares '{m}'", 100 * x)
    soft = flags.get("integration_type") == "service" and not dev.get("connections")
    for f in ("model", "model_id", "hw_version"):
        v = dev.get(f) or ""
        toks = _tokens(v)
        if any(toks[i:i + len(w)] == list(w) for w in _DKB.view_words for i in range(len(toks))):
            add("model", "T1", "network_client", f"Its model '{v}' is a router's / tracker's view of a device", 95)
            view = True
            continue
        z = _DKB.zigbee.get(v)
        if z:
            add("model", "T1", z, f"Known Zigbee model '{v}'", 95)
        for k, x, ph in match(re.sub(r"DEVICE_[A-Z_]+", "", v)):
            # a specific type in the maker's model is explicit; "hub" / "bridge" in a software entry's model is not
            strong = _DKB.spec(k) >= 3 and not _DKB.kinds[k].get("carrier") and not (soft and _DKB.kinds[k].get("family") == "infrastructure")
            add("model", "T1" if strong else "T2", k, f"Its model '{v}' says '{ph}'", (95 if strong else 70) * x)
    if st_kind:
        w = {"high": 80, "medium": 50, "ambiguous": 10}[st["confidence"]]
        add("capabilities", "T2" if st["confidence"] == "high" else "T3", st_kind, "; ".join(st["reasons"]), w)
    hint = _DKB.hints.get(integration)
    if hint and not flags.get("net_client") and not view:
        add("integration", "T2", hint, f"From the {integration} integration ({_DKB.kinds[hint]['label']})", 70)
    if (flags.get("integration_type") == "service" and not dev.get("connections") and integration not in _DKB.computer_integrations):
        add("nature", "T2", "software_service", f"{integration} is a service integration and it has no hardware link", 75)
    opers = [e for e in ents if not e.get("entity_category")]
    votes: dict[str, int] = {}
    seen: set[tuple[str, str]] = set()
    for e in opers:
        dom = e["entity_id"].split(".", 1)[0]
        ic = (e.get("original_icon") or "").removeprefix("mdi:") if dom not in ("button", "number", "select", "text", "update", "device_tracker") else ""
        k = None
        while ic and not k:
            k = _DKB.icons.get(ic)
            ic = ic.rpartition("-")[0] if not k else ic
        if not k:
            continue
        votes[k] = votes.get(k, 0) + 1
        if not e.get("original_name") and not e.get("translation_key") and ("own", k) not in seen:
            seen.add(("own", k))
            add("own entity", "T2", k, f"Its own entity carries the {ic} icon", 70)
        elif ("icon", k) not in seen:
            seen.add(("icon", k))
            add("entity icons", "T3", k, f"The integration gives {e['entity_id']} the {ic} icon")
    for k, n in votes.items():
        if len(opers) >= 3 and n * 2 >= len(opers):
            add("entity icons", "T2", k, f"{n} of its {len(opers)} entities carry the {k.replace('_', ' ')} icon")
    tk_hits: dict[str, list[str]] = {}
    for e in ents:  # settings and diagnostics say what a device *is*, even if they don't do its job
        k = _DKB.tkeys.get(e.get("translation_key") or "")
        if k:
            tk_hits.setdefault(k, []).append(e["translation_key"])
    for k, keys in tk_hits.items():
        add("entity keys", "T2" if len(keys) >= 3 else "T3", k, f"Its entities include {', '.join(sorted(set(keys))[:4])}", 70 if len(keys) >= 3 else 35)
    for e in opers:
        for f in ("translation_key", "original_name"):
            for k2, x, ph in match(e.get(f) or "", cut_relations=True):
                if (f, k2) not in seen:
                    seen.add((f, k2))
                    add("entity names", "T3", k2, f"An entity named '{e.get(f)}'", 25 * x)
    for f in ("name_by_user", "name"):
        for k, x, ph in match(dev.get(f) or ""):
            if ("dn", k) not in seen:
                seen.add(("dn", k))
                add("device name", "T4", k, f"Its name '{dev.get(f)}' says '{ph}'", 20 * x)
    for e in ents:
        for k, x, ph in match(e.get("name") or ""):
            if ("un", k) not in seen:
                seen.add(("un", k))
                add("user names", "T4", k, f"An entity you named '{e.get('name')}'", 10 * x)
    return _decide(ev, st, ents, {**flags, "dev_names": (dev.get("name_by_user") or "", dev.get("name") or "")})


def _decide(ev: list[dict], st: dict, ents: list[dict], flags: dict) -> dict[str, Any]:
    cat_of = _DKB.cat
    best: dict[str, dict[str, dict]] = {}
    for e in ev:
        c = cat_of(e["kind"])
        if c and e["w"] > best.setdefault(c, {}).get(e["src"], {"w": 0})["w"]:
            best[c][e["src"]] = e
    if not best:
        return _profile("unknown", "ambiguous", ["No evidence of what it is"], ents)
    score = {c: sum(x["w"] for x in v.values()) for c, v in best.items()}
    ranked = sorted(score.items(), key=lambda t: -t[1])
    cat, top = ranked[0]
    t1 = {cat_of(e["kind"]) for e in ev if e["tier"] == "T1"}
    if len(t1) > 1:  # an explicit type field beats words in the model, which beat HA's service flag (a VM is a computer)
        for src in ("type field", "model"):
            if any(e["src"] == src and e["tier"] == "T1" for e in ev):
                t1 = {cat_of(e["kind"]) for e in ev if e["src"] == src and e["tier"] == "T1"}
                break
    if len(t1) == 1:
        cat = next(iter(t1))
        top = score[cat]
    virtual = any(e["src"] in ("ha", "nature") for e in ev)
    if virtual and "helpers" in score and not any(e["tier"] == "T1" and e["src"] not in ("ha",) for e in ev) and st["confidence"] != "high":
        cat, top = "helpers", score["helpers"]  # a service integration's entry with no hardware link and nothing explicit: software
    if flags.get("net_client"):
        cat = "network"  # the network side of a real device: listed as a network client (with its likely kind)
        top = score.get(cat, 0)
    elif virtual and cat == "network" and "helpers" in score:
        cat, top = "helpers", score["helpers"]
    support = sorted(best.get(cat, {}).values(), key=lambda x: -x["w"])
    kinds: dict[str, float] = {}
    for e in ev:
        if cat_of(e["kind"]) == cat:
            kinds[e["kind"]] = max(kinds.get(e["kind"], 0), e["w"])
    kind = max(kinds, key=lambda k: (_DKB.spec(k), kinds[k])) if kinds else "network_client"
    if flags.get("net_client") or (cat == "network" and "network_client" in kinds and kinds["network_client"] >= 90):
        kind = "network_client"
    second = max(((c, s) for c, s in score.items() if c != cat), key=lambda t: t[1], default=(None, 0))
    strong = any(x["tier"] in ("T1", "T2") for x in support)
    conflict = bool(second[0]) and second[1] >= 0.7 * top and second[1] >= 50
    conf = "high" if strong and not conflict and top >= 80 else "medium" if top >= 50 or strong else "ambiguous"
    # a plug / relay switches power for something else: its own name says what it stands for on the plan
    represents = None
    if _DKB.kinds.get(kind, {}).get("host"):
        # hardware that runs a role (a tablet running a kiosk app is a wall panel): the integration says the role
        role = [e for e in ev if e["src"] == "integration" and cat_of(e["kind"]) != cat]
        if role:
            represents = role[0]
            support = [*support, represents]
    # 0.15.6 (SPEC-APPLIANCE-BONDS): a plug / relay stays what it is; the appliance its name points to is only noted
    # (stands_for), for the "Show as a dishwasher?" and appliance-bond suggestions.
    stands_for = None
    # 0.15.7: a plug / relay that Home Assistant itself shows as a light (xiaomi_miot, switch_as_x, a Shelly set to
    # "light") has the lighting role: listed as a Light, the hardware kept (the same pattern as a tablet's role).
    if _DKB.kinds.get(kind, {}).get("carrier") and "light" in _DKB.kinds and any(
            _dom(e) == "light" and not e.get("entity_category") for e in ents):
        represents = {"kind": "light", "why": "Home Assistant shows it as a light", "src": "ha", "w": 80}
        support = [*support, represents]
    elif _DKB.kinds.get(kind, {}).get("carrier"):
        stands_for = appliance_in_name(*flags.get("dev_names", ()))
    reasons = [s["why"] for s in support[:4]]
    if conflict:
        alt = max((e for e in ev if cat_of(e["kind"]) == second[0]), key=lambda e: e["w"])
        reasons.append(f"Also looks like: {_DKB.kinds[alt['kind']]['label']}")
    p = _profile(represents["kind"] if represents else kind, conf, reasons, ents)
    if represents:
        p["hardware"] = _DKB.kinds[kind]["label"]
        p["represents"] = _DKB.kinds[represents["kind"]]["label"]
    if stands_for:
        p["stands_for"] = stands_for
    p["nature"] = "network_view" if flags.get("net_client") else "service" if virtual and p["category"] == "helpers" else _DKB.kinds.get(kind, {}).get("nature", "physical")
    p["sources"] = sorted({s["src"] for s in support})
    return p


def appliance_in_name(*names: str) -> dict[str, str] | None:
    """The appliance a name points to ("Dishwasher Plug" → dishwasher): {kind, label, appliance}; the appliance is
    the Editor's Appliance kind (the line after "appliances:"). Only precise appliances (never "Appliance")."""
    for name in names:
        hits = [(k, x) for k, x, ph in match(name or "") if _DKB.cat(k) == "appliances" and _DKB.spec(k) >= 3]
        if hits:
            k = max(hits, key=lambda t: (_DKB.spec(t[0]), t[1]))[0]
            line = _DKB.kinds[k]["line"]
            return {"kind": k, "label": _DKB.kinds[k]["label"], "appliance": line.split(":", 1)[1]}
    return None


def kind_mount(kind: str | None) -> str | None:
    """0.15.8: where a kind is usually mounted (DKB `mount`: floor / desk / wall / high / ceiling), else None."""
    return _DKB.kinds.get(kind or "", {}).get("mount")


def appliance_label(appliance: str) -> str:
    """The Device Knowledge Base's name of an Appliance kind ("washer" → "Washing machine")."""
    return next((k["label"] for k in _DKB.kinds.values() if k.get("line") == f"appliances:{appliance}"), appliance.replace("_", " ").capitalize())


def _profile(kind: str, conf: str, reasons: list[str], ents: list[dict]) -> dict[str, Any]:
    k = _DKB.kinds.get(kind) or {"label": "Device", "category": "network", "line": "network:"}
    line = k["line"]
    if line == "contacts:door":
        dcs = {_dc(e) for e in ents if _dom(e) == "binary_sensor" and e.get("entity_category") is None}
        if "window" in dcs and "door" not in dcs:
            line = "contacts:window"
    return {"kind": kind, "label": k["label"], "category": k["category"], "line": line, "confidence": conf,
            "reasons": reasons, "dkb": _DKB.version}
