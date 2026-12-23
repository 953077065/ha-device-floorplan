# Doors & windows

Your doors, windows, shutters, curtains and locks come together in one place. On the dashboard you see them move, check how they are, and control them from the floorplan.

Doors & windows is step 3 of the Floorplan Editor: **Measure → Mark rooms → Doors & windows → Place devices**. The step is optional: skip it and your plan works as before.

## Find your openings

DF reads the doors, windows and passages (open floor between rooms) from your plan's picture, and which way a door opens where the picture shows its swing. They are listed by room; each one is a **suggestion** until you confirm it.

- **+ Opening** adds one DF didn't find.
- **Drag its round ends** along the wall to fit it. Openings snap straight (within a few degrees); hold **Alt** (⌥) for any angle. **Snap to wall** puts it on the nearest gap in the wall.
- **Passages** are hidden unless you turn them on in **Layers → Passages**.

## Say what it is

Open an opening's card:

- **What it is:** door, window, garage door, gate or passage, with ready-made presets.
- **How it moves:** hinged, sliding, tilting, up-and-over (garage) or swinging (gate); one or two panels; for a door, solid or glass; which room it opens into.
- **Outside:** a shutter (roller, sliding or hinged; one or two).
- **Inside:** a curtain or a roller blind (light-filtering or blackout).

The preview in the card shows it as the dashboard will draw it.

## Connect its devices

Contact sensors, the motor of a garage door or gate, shutters, curtains and blinds, and locks belong to an opening.

- DF suggests which devices go where. Tap a device's chip to assign it to that opening; its card opens so you can check which part it is (the door, the left shutter, the curtain inside…).
- You can also drag a device onto an opening, or use **+** in the opening's card.
- An appliance's door (a dishwasher, a dryer) is never an opening: it stays with its appliance.

**An opening without a device** can follow a neighbouring one: it shows open or closed with it, so every window of a room looks alike.

**Cover the plan's own drawing:** Floor settings → Doors and windows. *Automatic* takes the colours from your picture; *Light*, *Dark* or *Off* are there too. It keeps the drawn door from sitting on the picture's door.

## Your existing bars

If you drew bars on your openings before, they keep working and look exactly as before.

- When you're ready, the Device Explorer shows **Your doors and windows are ready for an upgrade · Explore**.
- In Doors & windows, **From your existing bars** comes first. Upgrade a bar to an opening, or **Keep as is**.
- Your devices stay where they are and your bonds are kept. The dashboard keeps the **Classic** look until you choose **Realistic**.

## On the dashboard

**Card editor → Live → Doors & windows show as:**

| | |
|---|---|
| **Realistic** | Doors, windows and shutters as they are: a door swings, a sliding door slides into the wall, a window tilts, shutters and garage doors roll, curtains draw. New cards start as Realistic. |
| **Classic** | Bars, as before: a light blue bar while a door or window is open, a white bar for a shutter's closed part. |

- **Tap an opening** for its window: a headline of how it is now, the shutters or garage door in a frame you can drag, the curtains and blinds inside in their own tab, **Control both** for two of a kind, the lock with Lock / Unlock, and the sensors in one line.
- **Moving:** every part moves smoothly. A motor that reports its position only when it stops still moves on the plan, at the speed DF learnt from its last move; the real position always wins.
- **The lock** is a badge on the frame: a filled lock on green when locked, an open lock on amber when unlocked, dark grey while its state isn't known. It taps like the lock's marker.
- **Markers:** the devices of a drawn opening step aside. Each drawn door or window has its own settings in **Card editor → Edit markers**: Show on the plan in…, Shown as (Drawn / Icon), Tap, Long press.
- **Light:** every kind of light (lamps, daylight, the sun and the moon) passes a window, a glass door, a passage or an open door; a closed solid door stops it. Shutters and curtains keep daylight out as far as they are closed. See [Day & night](/reference/card#day-night).

## Doors and windows without a sensor

Not every door or window needs a smart device. In the opening's card, **When no sensor is connected** sets how it is:

| | On the dashboard | Light |
|---|---|---|
| **Open** | Drawn open | Passes |
| **Closed** | Drawn closed | A solid door stops it; a window or a glass door still lets it through |
| **Unknown** | Drawn quietly, without a state | Passes |

- **Defaults:** inside doors **Open**; windows and doors to the outside **Closed**.
- **With a sensor**, its live state always wins (**Opening state · Live sensor**). If the sensor becomes unavailable, the card shows a dashed **?** and the light follows **When sensor is unavailable**.
- An opening without a sensor never raises an alert.
- **Passages** are always open.
- **Material:** a new door to the outside starts as **Glass**, unless DF recognises your entrance (its name, its room's or its sensor's name says entrance / front door / main door, or a lock is connected): then **Solid**. Inside doors start as Solid. You can always change it.
- The **Preview** buttons (Open / Closed) only change the picture in the Editor.

## Security alerts

**Card editor → Security:**

- **Alert me when doors or windows are open:** Always, At night (sunset to sunrise), or During specific hours (From / Until, also across midnight). With the alarm armed, an open door or window is always an alert; outside your hours, it is one when everyone is away.
- **Also show alerts in:** other overlays that show the alert too, for example Live. Security always does.

An alert is one per opening, whatever is open: its area in the wall in red, with a steady border and a slowly breathing glow. A closed shutter whose contact says open pulses faster. **Layers → Legend** in Security explains the drawings.

::: tip A sensor that works the other way round
A contact that is *closed* when the door is open (or a doorbell that closes when it rings) is best turned around in Home Assistant: **Settings → Devices & services → Helpers → Create helper → Template → Template binary sensor** with this state:

```jinja
{{ is_state('binary_sensor.your_sensor', 'off') }}
```

Then use the helper; automations and history see it the right way too.
:::
