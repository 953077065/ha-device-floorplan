"""Image upload endpoint and the authenticated image view.

Uploads are too large for a websocket message. Images are served only to
logged-in users (the frontend uses signed URLs for <img> tags), because a
floorplan with device positions is a map of someone's home.
"""

from __future__ import annotations

from http import HTTPStatus

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import (
    DOMAIN,
    IMAGE_TYPES,
    IMAGES_URL,
    MAX_IMAGE_BYTES,
    MAX_PIC_BYTES,
    UPLOAD_URL,
)

try:  # constant location differs between HA versions
    from homeassistant.components.http import KEY_HASS_USER
except ImportError:  # pragma: no cover
    KEY_HASS_USER = "hass_user"


class FloorplanUploadView(HomeAssistantView):
    """POST raw image bytes: /api/device_floorplan/upload?plan_id=..&width=..&height=.."""

    url = UPLOAD_URL
    name = "api:device_floorplan:upload"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def post(self, request: web.Request) -> web.Response:
        user = request.get(KEY_HASS_USER)
        if user is None or not user.is_admin:
            return self.json_message("Admin required", HTTPStatus.FORBIDDEN)

        data = self.hass.data.get(DOMAIN)
        if data is None:
            return self.json_message("Not set up", HTTPStatus.SERVICE_UNAVAILABLE)

        if request.query.get("pic"):
            # 0.12.2: a device's own picture (transparent PNG / WebP), stored once by its content.
            ext = IMAGE_TYPES.get(request.content_type)
            if ext not in ("png", "webp"):
                return self.json_message("Use a PNG or WebP picture", HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
            body = await request.read()
            if not body or len(body) > MAX_PIC_BYTES:
                return self.json_message("Empty or too large (max 2 MB)", HTTPStatus.BAD_REQUEST)
            name = await data.async_save_pic(body, ext)
            return self.json({"url": f"{IMAGES_URL}/{name}"})

        plan_id = request.query.get("plan_id", "")
        if plan_id not in data.plans:
            return self.json_message("Unknown plan", HTTPStatus.NOT_FOUND)

        ext = IMAGE_TYPES.get(request.content_type)
        if ext is None:
            return self.json_message(
                "Use a PNG, JPEG or WebP image", HTTPStatus.UNSUPPORTED_MEDIA_TYPE
            )

        if request.content_length and request.content_length > MAX_IMAGE_BYTES:
            return self.json_message("Image too large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        body = await request.read()
        if not body or len(body) > MAX_IMAGE_BYTES:
            return self.json_message("Empty or too large", HTTPStatus.BAD_REQUEST)

        try:
            width = int(request.query.get("width", "0"))
            height = int(request.query.get("height", "0"))
        except ValueError:
            width = height = 0

        try:
            turn = int(request.query.get("turn", "0")) % 4  # 0.13.2 (#21): the same floor, turned
        except ValueError:
            turn = 0
        scale = None
        try:  # F-9 (0.16.1): "sx,sy": the same place at another size, everything keeps its place in metres
            sx, sy = (float(v) for v in request.query.get("scale", "").split(","))
            if 0.01 <= sx <= 100 and 0.01 <= sy <= 100:
                scale = (sx, sy)
        except ValueError:
            scale = None
        await data.async_set_image(plan_id, body, ext, width, height, turn, scale)
        return self.json(data.plan_public(plan_id))


class FloorplanImageView(HomeAssistantView):
    """GET /api/device_floorplan/image/<file> (auth or signed URL required)."""

    url = IMAGES_URL + "/{filename}"
    name = "api:device_floorplan:image"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, filename: str) -> web.StreamResponse:
        data = self.hass.data.get(DOMAIN)
        if data is None:
            return self.json_message("Not set up", HTTPStatus.SERVICE_UNAVAILABLE)
        if "/" in filename or "\\" in filename or filename.startswith("."):
            return self.json_message("Not found", HTTPStatus.NOT_FOUND)
        path = (data.pics_path if filename.startswith("pic_") else data.images_path) / filename  # 0.12.3
        exists = await self.hass.async_add_executor_job(path.is_file)
        if not exists:
            return self.json_message("Not found", HTTPStatus.NOT_FOUND)
        return web.FileResponse(path, headers={"Cache-Control": "private, max-age=86400"})
