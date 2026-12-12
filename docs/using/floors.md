# Floors and plans

Each plan is one picture: usually a floor of your home, or a free **view** (garden, a single room, a network overview). One card can show several floors.

## Plan types

| This plan is | Level | Devices offered |
|---|---|---|
| A Home Assistant floor | Follows the floor's level in HA | Devices whose area is on that floor |
| A floor, by level number | The number you choose | All devices |
| Not a floor (a view) | – | All devices; a device can also be on other plans |

A device can be on **one floor plan** at a time. If you place it on another floor, *Move to this floor* moves it. Views allow duplicates.

## A home with several floors

1. **One plan per floor.** In the Floorplan Editor, **+ New plan** for each floor and pick its Home Assistant floor under *This plan is*. The floor tabs are sorted by level.
2. **Rooms on floors in Home Assistant** (optional but helpful): with your areas assigned to floors (**Settings → Areas, labels & zones**), each plan offers only the devices of its floor and Auto-place works per floor. Without it, every plan offers all devices.
3. **Place devices on each floor.** A device placed on the ground floor shows *On Ground floor* in the other floors' lists; *Devices from all floors* shows them, *Move to this floor* moves one.
4. **One card for all floors.** At the top of the card editor, the floor tabs **1 · 2 · +**: add a tab per floor and choose its plan. On the card, the floor button under Layers switches floors (or swipe up / down).

![A card with two floors and the floor rail](/screens/card-floors.webp){.shot}

5. **Switch from outside** (optional): `floor:` in `device_floorplan.show_overlay`, or `?floor=1` in a link. See [Switch the overlay from other cards](/reference/card#switch-the-overlay-from-other-cards).

Device settings in the card (icon, name, tap, overlays) belong to the device and apply on every floor.

## The floor menu

The **⋮** next to the plan's name in the header:

![The floor menu](/screens/floor-menu.webp){.shot}

- **Floor settings**: name, Home Assistant floor and level, image (**Replace**: a new picture keeps all positions, they are stored as percentages of the image) and perspective.
- **Frame the house** / **Frame the plan**: the space around the plan on the dashboard cards.
- **90° left / 90° right**: turn the plan.
- **Robots**: line a robot vacuum's or mower's map up with the plan. See [Robot vacuums](/using/robots).
- **Duplicate floor**: copy the whole plan, or a selected part of it.
- **Export floor**: image, JSON, CSV or AI description. See [Export and import](/using/export).
- **Delete floor…**: removes the plan, its image and its positions, plus its device and entities in Home Assistant. Your devices themselves are not touched.

A small dot on a tab means that floor has new devices waiting.

## Settings & tools

The **⚙** on the far right of the header: **Build your property** / **Manage property**, **Device inclusion** (which devices the Editor offers), **AI assistants**, a new **Floorplan Dashboard** or **Mobile dashboard**, and **Show introduction**. The **?** next to the steps shows or hides the step-by-step guide.

## Tip: outdoor areas on their own floor

When you build a property from a detailed site plan (Option 1), the site plan's Home Assistant floor moves to the new house floorplan, and the site plan keeps no floor. Its rooms (garden, driveway, pool…) stay on the site plan.

If you like, give those outdoor areas their own Home Assistant floor, for example **Outside** (Settings → Areas, labels & zones in Home Assistant). Then link the site plan to it in its **Floor settings**. Its lists will then offer the outdoor areas first, and voice or automations can name it like any other floor.

## Send a floor to Sextant

With [Sextant](https://github.com/davidcoulson/sextant) **2026.12.8.1 or newer**, **Settings & tools → Send to Sextant** sends the open floor to Sextant's own import: the floor's picture and scale (measure the floor first), its rooms (small gaps under 30 cm between rooms are closed in what is sent; your plan stays as drawn), anchor points that line up the floors of your house (*DF anchor 1–3*, the same points on every floor), and the Bluetooth proxies placed on it (an approximate place isn't sent).

- You always see first what Sextant would create, update, remove or skip, then press **Send**.
- What Sextant already had (drawn in Sextant: the same room, anchor or proxy) is **skipped**, unless you tick **Take over what is already in Sextant**: then DF updates it, and from then on it is DF's.
- Only what changed since the last send goes again; Sextant's whole layout is kept before every send (**Undo last send**).
- Changed in Sextant: a proxy DF sent that you move in Sextant moves in DF too (Undo); new room shapes ask first.
- Sextant refuses a floor name with a slash or ending like a file name (*.png*), and two rooms with the same name on one floor: DF tells you before sending.
