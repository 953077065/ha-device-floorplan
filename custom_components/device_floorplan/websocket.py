"""Websocket API used by the planner panel."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv

from .const import DOMAIN, TEMPLATES_DIR, VERSION
from .devices import build_plan_payload, list_devices
from .sextant import import_floor, sextant_positions, sync_get, sync_set
from .spatial import WALKABLE, Home
from .store import IMAGE_KINDS, PLAN_KINDS, FloorplanData

_PCT = vol.All(vol.Coerce(float), vol.Range(min=0, max=100))
_POSITION = {
    vol.Required("x"): _PCT,
    vol.Required("y"): _PCT,
    vol.Optional("approx"): cv.boolean,
    vol.Optional("z"): vol.Coerce(int),
    vol.Optional("box"): vol.Any(None, {vol.Required("x"): _PCT, vol.Required("y"): _PCT, vol.Optional("h"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0, max=10)))}),
    vol.Optional("h"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0, max=10))),  # 0.13.9.8: mounting height in metres
    vol.Optional("light"): vol.Any(None, dict),
    vol.Optional("air"): vol.Any(None, dict),
    vol.Optional("touch"): vol.Any(None, dict),
    vol.Optional("pic"): vol.Any(None, dict),  # 0.12.2: the device's picture  # 0.12.1: touch area {w, h}
    vol.Optional("of"): vol.Any(None, str),  # split device (#91): entity spot of this device
    vol.Optional("as"): vol.Any(None, vol.In(("light", "switch", "fan", "other", "door", "window", "shutter", "washer", "dryer", "dishwasher", "none_appl"))),
    vol.Optional("opening"): vol.Any(None, dict),
    vol.Optional("label"): vol.Any(None, vol.All(str, vol.Length(max=60))),  # 0.8.0: name on the plan
    # 0.14.9.16: the Mobile card's own picture and choice (the store validates the picture's source)
    vol.Optional("photo"): vol.Any(None, vol.All(str, vol.Length(max=120))),
    vol.Optional("mobile_pic"): vol.Any(None, vol.In(("plan", "icon", "photo"))),
}
_ANCHOR = {vol.Required("x"): _PCT, vol.Required("y"): _PCT}
_REF = {
    vol.Required("ax"): _PCT,
    vol.Required("ay"): _PCT,
    vol.Required("bx"): _PCT,
    vol.Required("by"): _PCT,
    vol.Required("length"): vol.All(vol.Coerce(float), vol.Range(min=0.01, max=10000)),
    vol.Required("dir"): vol.In(("h", "v")),
}
_LEVEL = vol.Any(None, vol.All(vol.Coerce(int), vol.Range(min=-20, max=200)))


@callback
def async_register(hass: HomeAssistant) -> None:
    for handler in (
        ws_state,
        ws_devices,
        ws_payload,
        ws_plan_create,
        ws_plan_update,
        ws_plan_delete,
        ws_plan_image_url,
        ws_plan_image_template,
        ws_images_list,
        ws_pics_list,
        ws_pic_delete,
        ws_skip,
        ws_seen,
        ws_main_entity,
        ws_device_opts,
        ws_device_together,
        ws_setup_complete,
        ws_setup_reset,
        ws_setup_rule,
        ws_overlay_subscribe,
        ws_card_state_get,
        ws_card_state_set,
        ws_ai_share,
        ws_ai_text,
        ws_plan_readiness,
        ws_property_check,
        ws_property_save,
        ws_property_delete,
        ws_restarts,
        ws_sextant,
        ws_sextant_sync,
        ws_sextant_import,
    ):
        websocket_api.async_register_command(hass, handler)


def _data(hass: HomeAssistant, connection, msg) -> FloorplanData | None:
    data: FloorplanData | None = hass.data.get(DOMAIN)
    if data is None:
        connection.send_error(msg["id"], "not_loaded", "Device Floorplan is not set up")
    return data


def _plan_or_error(data: FloorplanData, connection, msg) -> bool:
    if msg["plan_id"] not in data.plans:
        connection.send_error(msg["id"], "not_found", f"Unknown plan {msg['plan_id']}")
        return False
    return True


@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/state"})
@callback
def ws_state(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], {**data.state_public(), "version": VERSION})


@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/restarts"})
@callback
def ws_restarts(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """0.14.9.42: HA's last restarts (ms) so history can leave out what a restart restores."""
    if (data := _data(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], {"restarts": list(getattr(data, "restarts", []))})

@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/sextant"})
@websocket_api.async_response
async def ws_sextant(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """0.14.9.43: people and things placed by Sextant, on our plans (any user; Sextant's own map is admin-only)."""
    if (data := _data(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], await sextant_positions(hass, data))

@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/sextant_sync",
        vol.Optional("backup"): vol.Any(None, dict),
        vol.Optional("sent"): {str: vol.Any(None, dict)},
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_sextant_sync(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Send to Sextant: read, or keep / clear, the layout backup and what was last sent per plan."""
    if "backup" in msg or "sent" in msg:
        await sync_set(hass, msg.get("backup", ...), msg.get("sent"))
    connection.send_result(msg["id"], await sync_get(hass))

@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/sextant_import",
        vol.Required("plan_id"): cv.string,
        vol.Required("floor"): dict,
        vol.Optional("dry_run", default=True): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_sextant_import(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """0.15.11: one floor into Sextant with its import (dry run first: the Editor shows the report, the user sends)."""
    if (data := _data(hass, connection, msg)) is None:
        return
    try:
        res = await import_floor(hass, data, msg["plan_id"], msg["floor"], msg["dry_run"])
    except Exception as err:  # noqa: BLE001 - Sextant refuses the whole call (duplicate names, a floor name rule …)
        connection.send_error(msg["id"], "sextant_refused", str(err) or type(err).__name__)
        return
    connection.send_result(msg["id"], res)


@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/devices"})
@callback
def ws_devices(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], list_devices(hass, data))


@websocket_api.websocket_command(
    {vol.Required("type"): "device_floorplan/payload", vol.Required("plan_id"): cv.string}
)
@callback
def ws_payload(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Resolved positions of one plan (same content as the plan's sensor)."""
    if (data := _data(hass, connection, msg)) is None:
        return
    plan = data.find_plan(msg["plan_id"])
    if plan is None:
        connection.send_error(msg["id"], "not_found", f"Unknown plan {msg['plan_id']}")
        return
    connection.send_result(msg["id"], build_plan_payload(hass, data, plan))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/plan/create",
        vol.Required("name"): vol.All(cv.string, vol.Length(min=1, max=60)),
        vol.Optional("kind", default="floor"): vol.In(PLAN_KINDS),
        vol.Optional("floor_id"): vol.Any(None, cv.string),
        vol.Optional("level"): _LEVEL,
        vol.Optional("image_type", default="top"): vol.In(IMAGE_KINDS),
    }
)
@callback
def ws_plan_create(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    plan = data.create_plan(
        msg["name"], msg["kind"], msg.get("floor_id"), msg.get("level"), msg["image_type"]
    )
    connection.send_result(msg["id"], data.plan_public(plan["id"]))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/plan/update",
        vol.Required("plan_id"): cv.string,
        vol.Optional("name"): vol.All(cv.string, vol.Length(min=1, max=60)),
        vol.Optional("kind"): vol.In(PLAN_KINDS),
        vol.Optional("floor_id"): vol.Any(None, cv.string),
        vol.Optional("level"): _LEVEL,
        vol.Optional("image_type"): vol.In(IMAGE_KINDS),
        vol.Optional("positions"): {cv.string: _POSITION},
        vol.Optional("bonds"): {cv.string: [cv.string]},
        vol.Optional("bond_meta"): {cv.string: dict},
        vol.Optional("phantoms"): {cv.string: dict},
        vol.Optional("anchors"): {cv.string: _ANCHOR},
        vol.Optional("refs"): [_REF],
        vol.Optional("hidden_rooms"): [cv.string],
        vol.Optional("sort"): vol.Coerce(int),
        vol.Optional("anchors_centered"): cv.boolean,
        vol.Optional("shapes"): {cv.string: [[vol.Coerce(float)]]},
        # 0.15.12: Doors & windows (checked in the store)
        vol.Optional("openings"): {cv.string: dict},
        vol.Optional("op_skip"): dict,
        vol.Optional("op_legacy"): dict,  # MG-1: old bars kept after Upgrade (support only)
        # 0.15.3: rooms from the picture (Floorplan Editor): which names are the middle of their room, and the
        # outlines the reader gave. 0.15.5: none = the names Auto-Shape found no shape for. F-8 (0.16.1): sig = the
        # Editor's own note of the names the reading used; accepted (backups hold it) and not stored.
        vol.Optional("reader"): {vol.Optional("mid"): [cv.string], vol.Optional("read"): {cv.string: [[vol.Coerce(float)]]}, vol.Optional("none"): [cv.string], vol.Optional("unsure"): {cv.string: [cv.string]}, vol.Optional("from"): [cv.string], vol.Optional("links"): [list], vol.Optional("walls"): dict, vol.Optional("ops"): [list], vol.Optional("sig"): cv.string},
        # 0.8.2: the plan's default frame, % of the image per side (+ space around, - trim).
        vol.Optional("frame"): {vol.Optional(k): vol.Coerce(float) for k in ("t", "r", "b", "l")},
        # W = the width set by eye (% of the reference), with fit "visual".
        vol.Optional("align"): {**{vol.Optional(k): vol.Coerce(float) for k in ("x", "y", "w")}, vol.Optional("fit"): vol.In(("visual",))},
        vol.Optional("frame_ref"): cv.boolean,
        vol.Optional("main_ref"): cv.boolean,  # The house's reference floor, floors kept in place
        vol.Optional("own"): cv.boolean,  # 0.14.9.29: a floor outside the house (Remove from property)
        vol.Optional("cut_from"): vol.Any(None, str),  # Option 1, cut out of the site plan
        # 0.15 Property: where the main floor sits on the site plan ({} = not on it). The site plan itself is
        # chosen in the Property wizard only (device_floorplan/property/save).
        vol.Optional("on_site"): vol.Any(
            {},
            {
                vol.Required("x"): vol.Coerce(float),
                vol.Required("y"): vol.Coerce(float),
                vol.Optional("w"): vol.Coerce(float),
                vol.Optional("a"): vol.Coerce(float),
                vol.Optional("fit"): vol.In(("visual",)),
            },
        ),
        vol.Optional("robots"): {cv.string: dict},
        vol.Optional("pace"): {cv.string: vol.Coerce(float)},
        vol.Optional("pace_default"): vol.Coerce(float),
        # 0.11 Fix proportions: the picture's shape (px), both together.
        vol.Inclusive("width", "size"): vol.All(vol.Coerce(int), vol.Range(min=1, max=100000)),
        vol.Inclusive("height", "size"): vol.All(vol.Coerce(int), vol.Range(min=1, max=100000)),
        vol.Optional("reset_size"): cv.boolean,
        vol.Optional("north"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0, max=360))),
        # Lighting boundaries (John 15 Dec); None: as before (the detected walls)
        vol.Optional("light_bounds"): vol.Any(None, vol.In(["auto", "walls", "both"])),
        # A live map behind the plan; None removes it
        vol.Optional("basemap"): vol.Any(
            None,
            {
                vol.Required("source"): vol.In(["street", "aerial"]),
                vol.Optional("dim"): vol.All(vol.Coerce(float), vol.Range(min=0, max=0.9)),
                vol.Optional("boundary"): vol.All([vol.All([vol.Coerce(float)], vol.Length(min=2, max=2))], vol.Length(max=64)),
            },
        ),
        # Align on map: the picture's centre on the map; None removes it
        vol.Optional("geo"): vol.Any(
            None,
            {
                vol.Required("lat"): vol.All(vol.Coerce(float), vol.Range(min=-85.0511, max=85.0511)),
                vol.Required("lon"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
            },
        ),
        vol.Optional("ceiling"): vol.All(vol.Coerce(float), vol.Range(min=1.8, max=8)),
        vol.Optional("op_mask"): vol.In(("auto", "light", "dark", "off")),  # removed setting: older backups still restore
    }
)
@callback
def ws_plan_update(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    if not _plan_or_error(data, connection, msg):
        return
    changes = {k: v for k, v in msg.items() if k not in ("id", "type", "plan_id")}
    data.update_plan(msg["plan_id"], changes)
    connection.send_result(msg["id"], data.plan_public(msg["plan_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {vol.Required("type"): "device_floorplan/plan/delete", vol.Required("plan_id"): cv.string}
)
@websocket_api.async_response
async def ws_plan_delete(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    if not _plan_or_error(data, connection, msg):
        return
    await data.async_delete_plan(msg["plan_id"])
    connection.send_result(msg["id"], {"deleted": msg["plan_id"]})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/plan/image_url",
        vol.Required("plan_id"): cv.string,
        vol.Required("url"): vol.All(cv.string, vol.Match(r"^(/|https?://)")),
        vol.Required("width"): vol.All(vol.Coerce(int), vol.Range(min=1)),
        vol.Required("height"): vol.All(vol.Coerce(int), vol.Range(min=1)),
    }
)
@websocket_api.async_response
async def ws_plan_image_url(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    if not _plan_or_error(data, connection, msg):
        return
    await data.async_set_image_url(msg["plan_id"], msg["url"], msg["width"], msg["height"])
    connection.send_result(msg["id"], data.plan_public(msg["plan_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/devices/skip",
        vol.Required("device_ids"): [cv.string],
        vol.Required("skipped"): cv.boolean,
    }
)
@callback
def ws_skip(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    data.set_skipped(msg["device_ids"], msg["skipped"])
    connection.send_result(msg["id"], {"skipped": sorted(data.skipped)})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {vol.Required("type"): "device_floorplan/devices/seen", vol.Required("device_ids"): [cv.string]}
)
@callback
def ws_seen(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    data.mark_seen(msg["device_ids"])
    connection.send_result(msg["id"], {})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/devices/main_entity",
        vol.Required("device_id"): cv.string,
        vol.Required("entity_id"): vol.Any(None, cv.entity_id),
    }
)
@callback
def ws_main_entity(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    data.set_main_entity(msg["device_id"], msg["entity_id"])
    connection.send_result(msg["id"], {})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/devices/options",
        vol.Required("device_id"): cv.string,
        vol.Optional("only_main"): cv.boolean,
        vol.Optional("part"): vol.Any(None, vol.In(("own", "part"))),
        vol.Optional("merge"): vol.Any(None, vol.In(("off",))),  # 0.15.5 (was "twin"): "Separate"
        vol.Optional("category"): vol.Any(None, cv.string),
        vol.Optional("kind"): vol.Any(None, vol.Match(r"^[a-z_]{1,20}$")),  # 0.15 #8: "What is it?" sub-choice
        vol.Optional("ident"): vol.Any("accept", "again", "undo", vol.Match(r"^keep:[a-z_]{1,20}:[a-z_]{0,20}$")),  # 0.15.4; "again" 0.15.5
        vol.Optional("appliance"): vol.Any(None, vol.In(("washer", "dryer", "dishwasher", "oven", "fridge", "coffee", "air_purifier", "dehumidifier", "printer", "vacuum", "mower", "other"))),  # 0.13.9.18: appliance type
    }
)
@callback
def ws_device_opts(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    changes = {k: msg[k] for k in ("only_main", "part", "merge", "category", "appliance", "kind", "ident") if k in msg}
    if changes.get("ident") == "again":
        # 0.15.5 "Identify again": forget what was worked out (and a "Keep" for it); the next device list redoes it
        from .devices import forget_identity

        forget_identity(msg["device_id"])
    data.set_device_opts(msg["device_id"], changes)
    connection.send_result(msg["id"], {"device_opts": data.device_opts})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/devices/together",
        vol.Required("key"): vol.All(cv.string, vol.Length(max=400)),
        vol.Required("no"): cv.boolean,
    }
)
@callback
def ws_device_together(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """0.15.6: "Not together" / "Keep current" for an appliance suggestion (no=True), Undo (no=False)."""
    if (data := _data(hass, connection, msg)) is None:
        return
    data.set_together(msg["key"], msg["no"])
    connection.send_result(msg["id"], {"together_no": sorted(data.together_no)})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/setup/complete",
        vol.Required("skip_ids"): [cv.string],
        vol.Required("seen_ids"): [cv.string],
    }
)
@callback
def ws_setup_complete(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    data.complete_setup(msg["skip_ids"], msg["seen_ids"])
    connection.send_result(msg["id"], data.state_public())


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/setup/rule",
        vol.Required("rule"): vol.Schema(
            {
                vol.Optional("groups", default=list): [cv.string],
                vol.Optional("conns", default=list): [cv.string],
                vol.Optional("ints", default=list): [cv.string],
                vol.Optional("cats", default=list): [cv.string],
                vol.Optional("auto", default=dict): {cv.string: cv.boolean},
            }
        ),
    }
)
@callback
def ws_setup_rule(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """0.15.9: Device inclusion as a rule that lasts (what is unticked; checked for devices added later)."""
    if (data := _data(hass, connection, msg)) is None:
        return
    data.set_inclusion(msg["rule"])
    connection.send_result(msg["id"], {"inclusion": data.inclusion})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/setup/reset"})
@callback
def ws_setup_reset(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    data.reset_setup()
    connection.send_result(msg["id"], data.state_public())


def _templates_dir() -> Path:
    return Path(__file__).parent / "frontend" / TEMPLATES_DIR


def _load_templates() -> dict[str, dict[str, Any]]:
    data = json.loads((_templates_dir() / "templates.json").read_text(encoding="utf-8"))
    return {t["id"]: t for t in data.get("templates", [])}


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/plan/image_template",
        vol.Required("plan_id"): cv.string,
        vol.Required("template_id"): vol.All(cv.string, vol.Match(r"^[a-z0-9-]+$")),
    }
)
@websocket_api.async_response
async def ws_plan_image_template(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Use one of the bundled sample plans as the plan image (copied, so it can be replaced)."""
    if (data := _data(hass, connection, msg)) is None:
        return
    if not _plan_or_error(data, connection, msg):
        return
    templates = await hass.async_add_executor_job(_load_templates)
    tpl = templates.get(msg["template_id"])
    if tpl is None:
        connection.send_error(msg["id"], "not_found", "Unknown sample plan")
        return
    src = _templates_dir() / Path(tpl["file"]).name
    await data.async_set_image_file(msg["plan_id"], src, tpl["width"], tpl["height"])
    connection.send_result(msg["id"], data.plan_public(msg["plan_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/images/list"})
@websocket_api.async_response
async def ws_images_list(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Images already in Home Assistant (config/www, shown as /local/...)."""
    if (data := _data(hass, connection, msg)) is None:
        return
    images = await hass.async_add_executor_job(data.list_www_images)
    connection.send_result(msg["id"], {"images": images})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/pictures/list"})
@websocket_api.async_response
async def ws_pics_list(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """0.12.3: the user's own device pictures, newest first, and whether a device uses each."""
    if (data := _data(hass, connection, msg)) is None:
        return
    pics = await hass.async_add_executor_job(data.list_pics)
    connection.send_result(msg["id"], {"pictures": pics})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/pictures/delete", vol.Required("name"): cv.string})
@websocket_api.async_response
async def ws_pic_delete(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """0.12.3: delete an own picture that no device uses."""
    if (data := _data(hass, connection, msg)) is None:
        return
    ok = await hass.async_add_executor_job(data.delete_pic, msg["name"])
    if not ok:
        connection.send_error(msg["id"], "in_use", "This picture is used by a device, or isn't yours")
        return
    pics = await hass.async_add_executor_job(data.list_pics)
    connection.send_result(msg["id"], {"pictures": pics})


@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/overlay/subscribe"})
@callback
def ws_overlay_subscribe(hass: HomeAssistant, connection, msg) -> None:
    """Cards listen here for the device_floorplan.show_overlay action (any user, #47)."""

    @callback
    def _forward(event) -> None:
        connection.send_message(
            websocket_api.event_message(
                msg["id"],
                {
                    "card_id": event.data.get("card_id"),
                    "overlay": event.data.get("overlay"),
                    "floor": event.data.get("floor"),
                },
            )
        )

    connection.subscriptions[msg["id"]] = hass.bus.async_listen(
        f"{DOMAIN}_show_overlay", _forward
    )
    connection.send_result(msg["id"])


def _clean_windows(value: dict | None) -> dict | None:
    """Camera window spots: {device id: {"x": %, "y": %} or 0 (back at its automatic spot)}."""
    if not value:
        return None
    out: dict[str, Any] = {}
    for dev_id, pos in list(value.items())[:200]:
        if not isinstance(dev_id, str) or len(dev_id) > 120:
            continue
        if pos == 0:
            out[dev_id] = 0
        elif isinstance(pos, dict):
            try:
                x, y = float(pos["x"]), float(pos["y"])
            except (KeyError, TypeError, ValueError):
                continue
            if 0 <= x <= 100 and 0 <= y <= 100:
                out[dev_id] = {"x": round(x, 1), "y": round(y, 1)}
    return out or None


# 0.11: card state shared by all screens (appliance done / unloaded).
@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/card_state/get"})
@callback
def ws_card_state_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], {"card_state": data.card_state})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/card_state/set",
        vol.Required("key"): vol.All(cv.string, vol.Length(max=120)),
        vol.Required("value"): vol.Any(None, dict),
    }
)
@callback
def ws_card_state_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    key, value = msg["key"], msg["value"]
    if key.startswith("win_"):
        # 0.14.2: camera windows moved on a dashboard (admins only); kept here, never in the dashboard config.
        if not connection.user.is_admin:
            connection.send_error(msg["id"], "unauthorized", "Admins only")
            return
        value = _clean_windows(value)
    elif not key.startswith("appl_"):
        connection.send_error(msg["id"], "invalid_key", "Unknown card state")
        return
    data.set_card_state(key, value)
    connection.send_result(msg["id"], {"ok": True})


# 0.13.9.5: "Share the floorplan with AI assistants" (off by default).
@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/ai_share", vol.Required("on"): cv.boolean})
@callback
def ws_ai_share(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    data.ai_share = bool(msg["on"])
    data.touch()
    connection.send_result(msg["id"], {"ai_share": data.ai_share})


# 0.13.9.10: Export → "AI description": one plan as plain text, the same facts the AI tools give.
@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/ai_text", vol.Required("plan_id"): cv.string})
@callback
def ws_ai_text(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    from homeassistant.util import dt as dt_util

    from .spatial import Home, markdown

    text = markdown(Home(hass, data), msg["plan_id"], VERSION, dt_util.now().strftime("%Y-%m-%d"))
    if text is None:
        connection.send_error(msg["id"], "not_found", f"Unknown plan {msg['plan_id']}")
        return
    connection.send_result(msg["id"], {"text": text})



@websocket_api.websocket_command(
    {vol.Required("type"): "device_floorplan/plan/readiness", vol.Required("plan_id"): cv.string}
)
@callback
def ws_plan_readiness(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """0.14.9.13: how ready a plan is for AI answers, by the rules the AI itself uses (spatial.Home)."""
    if (data := _data(hass, connection, msg)) is None or not _plan_or_error(data, connection, msg):
        return
    P = next((p for p in Home(hass, data).plans if p["id"] == msg["plan_id"]), None)
    rooms = list(P["rooms"].values()) if P else []
    shaped = [r for r in rooms if r["poly"]]
    alone = [
        r["name"]
        for r in shaped
        if len(shaped) > 1 and not any(link["type"] in WALKABLE for link in r["links"].values())
    ]
    connection.send_result(
        msg["id"],
        {
            "measured": bool(P and P["measured"]),
            "unshaped": [r["name"] for r in rooms if not r["poly"]],
            "unconnected": alone,
            "names": [r["name"] for r in sorted(shaped, key=lambda r: -r["size"])][:2],
        },
    )


# 0.15 Property wizard ---------------------------------------------------------------------------------------
_ON_SITE = vol.Any(
    {},
    {
        vol.Required("x"): vol.Coerce(float),
        vol.Required("y"): vol.Coerce(float),
        vol.Optional("w"): vol.Coerce(float),
        vol.Optional("a"): vol.Coerce(float),
        vol.Optional("fit"): vol.In(("visual",)),  # Lined up by eye
    },
)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {vol.Required("type"): "device_floorplan/property/check", vol.Required("site_plan"): cv.string, vol.Required("main_plan"): cv.string}
)
@callback
def ws_property_check(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    try:
        connection.send_result(msg["id"], data.property_check(msg["site_plan"], msg["main_plan"]))
    except ValueError as err:
        connection.send_error(msg["id"], "invalid", str(err))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "device_floorplan/property/save",
        vol.Required("property"): {
            vol.Optional("name"): vol.All(str, vol.Length(max=40)),
            vol.Optional("location"): vol.Any(None, {vol.Required("lat"): vol.Coerce(float), vol.Required("lon"): vol.Coerce(float)}),
            vol.Required("site_plan"): cv.string,
            vol.Required("main_plan"): cv.string,
            vol.Optional("on_site"): _ON_SITE,
            vol.Optional("option"): vol.In((1, 2, 3)),
            vol.Optional("manage"): vol.In(("site", "move")),
            vol.Optional("linked"): [
                {
                    vol.Required("plan_id"): cv.string,
                    vol.Optional("building"): vol.All(str, vol.Length(max=40)),
                    # Property orientation v1: the building's place and turn on the site plan (Line up)
                    vol.Optional("place"): vol.Any(
                        None,
                        {vol.Optional("x"): vol.Coerce(float), vol.Optional("y"): vol.Coerce(float), vol.Optional("w"): vol.Coerce(float), vol.Required("a"): vol.Coerce(float)},
                    ),
                }
            ],
            vol.Optional("house"): [cv.string],  # The house's floors (explicit)
            vol.Optional("views"): [cv.string],  # The property's side views
            # Site plan display (0.14.9.29): the house devices and the house picture on the site plan's cards.
            vol.Optional("site_devices"): cv.boolean,
            vol.Optional("house_overlay"): cv.boolean,
            vol.Optional("house_opacity"): vol.All(vol.Coerce(int), vol.Range(min=10, max=100)),
            vol.Optional("done"): cv.boolean,
            vol.Optional("house_name"): vol.All(str, vol.Length(max=40)),  # Rename the House
        },
        vol.Optional("areas"): {cv.string: cv.string},
    }
)
@callback
def ws_property_save(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    try:
        res = data.set_property(msg["property"], msg.get("areas"))
    except ValueError as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    connection.send_result(msg["id"], {**res, "state": data.state_public()})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "device_floorplan/property/delete"})
@callback
def ws_property_delete(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    data.delete_property()
    connection.send_result(msg["id"], {"state": data.state_public()})
