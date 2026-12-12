# 3 · Place devices

Pick a device, put it where it really is. The **Device Explorer** on the right is your to-do list; the plan fills up as you go.

## The Device Explorer

<div class="legend">
  <div><img src="/legend/onplan.webp" alt=""><b>On plan</b><span>Placed and confirmed. The row is dimmed.</span></div>
  <div><img src="/legend/approx.webp" alt=""><b>Approx</b><span>Auto-placed: right room, not the exact spot yet.</span></div>
  <div><img src="/legend/chips.webp" alt=""><b>All · To place · Placed · More</b><span>The tabs choose what you see (More: other floors, skipped). Type and Connection narrow it. <i>7 left</i> or ✓ shows progress.</span></div>
  <div><img src="/legend/collapse.webp" alt=""><b>▴</b><span>Hides search and filters; one line shows what's active.</span></div>
  <div><img src="/legend/info.webp" alt=""><b>ⓘ</b><span>Home Assistant's details of the device.</span></div>
  <div><img src="/legend/ready.webp" alt=""><b>I'm ready · 37 placed</b><span>Appears after the first device: put the plan on a dashboard.</span></div>
</div>

**Search finds everything**: a name, room, model, manufacturer, an entity name or an entity id (paste `binary_sensor.dryer_running`). While you search, filters, skipped devices, hidden rooms and other floors are ignored, and every match shows its status and action.

::: details More about the list
- The tabs are views, one at a time: **To place**, **Placed** (with *Approximate* inside it), **All**, and **More** → *On another floor* / *Skipped*. The Explorer remembers your view per plan.
- **Type** and **Connection** filter inside the view; their button shows how many are ticked. **Clear all** resets the filters, the view stays.
- A room row shows ✓ placed · ◌ approximate · new · skipped; open it for **To place** and **Placed**, and its wand auto-places only that room. Placed devices that don't match stay visible, faded (switch them off under Layers → *Devices outside the filter*).
- **Group by** Room, Type or Connection. **Devices from all floors** shows devices of other floors too (floor plans only).
- With a filter or search active, **Skip the N not on the plan** skips all shown devices that aren't placed. Placed devices are never skipped this way; every skip can be undone.
:::

## Three ways to place

| Way | How |
|---|---|
| **Auto-place** | The **Auto-place** button (wand) next to the *Place devices* step: all devices shown in the list go next to their room pin, marked *approximate*. Respects your filters. |
| **Click to place** | Click a device in the list, then the plan. With *then the next one* ticked, the next device is picked. |
| **Drag** | Drag a row onto the plan, or a marker on the plan. |

Placing doesn't open the device's card, so the next device is right there: the new marker flashes and a message says *✓ … placed · Undo*. **Off the plan:** drag the marker back onto the list. **Zoomed in?** Drag the plan to move around; a click still places.

![After Auto-place](/screens/place-auto.webp){.shot}

## On the plan

<div class="legend">
  <div><img src="/legend/marker.webp" alt=""><b>Marker</b><span>Ring colour = connection (Zigbee orange, Wi-Fi blue…).</span></div>
  <div><img src="/legend/two.webp" alt=""><b>Two connections</b><span>Double ring.</span></div>
  <div><img src="/legend/approx-marker.webp" alt=""><b>Approximate</b><span>Dashed ring with an amber glow. Drag it, nudge it with the arrow keys or press <i>Confirm position</i>.</span></div>
  <div><img src="/legend/stack.webp" alt=""><b>Same spot</b><span>Grey count. Click it for the list of devices there.</span></div>
  <div><img src="/legend/bond-badge.webp" alt=""><b>Bond</b><span>Green ×N: several devices that are one thing.</span></div>
  <div><img src="/legend/phantom.webp" alt=""><b>Phantom</b><span>A combined value from several devices.</span></div>
</div>

## Same spot or bond?

Drop a device onto another one and it lands on **exactly the same spot**. Then a question appears and stays until you answer:

![Bond them?](/screens/bond-ask.webp){.shot}

- **Keep separate – just the same spot**: two devices, a grey count. Two wall switches on one plate that drive different lamps.
- **Bond them – one device on the card**: one marker, a green ×N. Three bulbs in one lamp.

Changed your mind? *Bond with …* in a device's Inspector asks again; a bond's Inspector has ✕ per member and **Unbond all**. All of it with Undo. More in [Bonds](/together/bonds).

## The Device Inspector

Click a marker (or a device in the list) and the **Device Inspector** opens over the list. It looks the same for every kind of item: a device, an entity without a device, a bond, a phantom, a split part.

![The Device Inspector, sections folded with their summaries](/screens/inspector.webp){.shot}

- **The header:** the name, room and integration, its connection and placement status, and **More info**, **Device page**, **Snap to wall**, **Remove from plan**.
- **What is it?** One choice for what the device is (the detected type is shown first). It decides where it is listed, its icon and what it does on the card: lights glow, appliances run, a TV glows. **Why?** shows what the detection is based on ("Two outputs switching other things · Buttons · A display") and how sure it is.
  - **How it's detected (Device Identification Intelligence):** Device Floorplan weighs every clue Home Assistant has: a type the integration states (DEVICE_WASHER), the maker's model, what the entities can do, the icons and names the integration gives them, and, lowest, the names you gave it. The knowledge behind it (kinds of devices, words in 12 languages, Matter device types, Zigbee models) ships with DF as its Device Knowledge Base. A plug is always a Smart plug, even when it is named after an appliance ("Bosch Dryer"); the appliance comes with an appliance suggestion.
  - **Devices you set up before 0.15.2 keep their type.** When the new detection finds a better one, the Inspector shows "Suggested type: … · Review ›" (it opens **Advanced → Identification**: what it is now, the suggestion with Why ▾ · Keep current · Accept, and Run identification again with its result) and the Device Explorer shows **N device suggestions · Review** (also in the ⋯ menu). **Review device suggestions** has two sections: **What your devices are** (old → new type, what changes, Why ▾, Keep current) and **Devices that work together** (appliance bonds such as "Bosch Dryer · Dryer" made of the dryer's plug and door sensor, or "Show as a dishwasher?" for a plug alone; Not together stops a suggestion). Each section has "N of M selected · Select all · Clear"; nothing is ticked until you choose. Accept N selected asks once, then applies, and Undo brings everything back. Position, look and parts are kept. **Keep current** stops offering that suggestion. Only real devices are offered (never software or router entries), and never a vaguer type than the one they have. **Run identification again** (Advanced → Identification) works one device out again, for example after you changed it in Home Assistant; the result shows right under the button. Your own choice in "What is it?" always wins.
- **Sections that fold**, each with a one-line summary of what is set, so you see everything at a glance:
  - **Position & placement:** mounting height (Floor, Desk, Wall, High, Ceiling or metres), Bring to front / Send to back on a shared spot, Bond with a device on the same spot, Move to this floor.
  - **On the plan it shows:** an **icon**, a **picture** from the library or your own (size, turn, colour, tint), or a **touch area** for something already drawn in your plan (a TV, an AC).
  - **Light on the plan:** see [Light shapes](/using/light-shapes).
  - **The device's effect**, when it has one: TV glow, air flow for an AC, a washer's, dryer's or dishwasher's machine glow (**Machine glow on the plan**: Drum, Line or None; **Something else** turns it off), a door or window opening.
  - **State & visibility:** how it looks when on, off or unavailable.
  - **Picture on the Mobile card:** the plan picture, an icon or a photo of the real device.
  - **Advanced:** split it (*it controls something elsewhere*, see [Split devices](/together/split)), skip it, and more options.
- **Expand all / Collapse all**, and **ⓘ** tips for the details instead of long texts.
- *Connected through …* / *N devices connect through it* for hubs and bridges.

Opening, closing and looking through the sections never changes anything; your settings only change when you change them.

What a marker shows on the card, its name and its tap are set on the dashboard card: see [Edit markers on the plan](/reference/card#edit-markers-on-the-plan). A **bond** shows its members on top, a **phantom** its sources: see [Bonds, phantoms & split devices](/together/).

## Changed your mind? Get skipped devices back

Skipping changes nothing in Home Assistant, and it's easy to undo:

1. **Search** finds skipped devices too: open one and press **Add to plan**, or drag its row onto the plan.
2. **More → Skipped** in the Device Explorer lists them all (also the devices of hidden rooms), by room.
3. **⚙ → Device inclusion** adds whole categories, connection types or integrations back. Devices already on the plan stay where they are. Your choices there are kept as a rule: the dialog opens as you left it, and a device added to Home Assistant later whose category, connection type or integration is unticked is skipped by itself, without a *New* mark or a notification.

## Helpers and entities without a device

Real appliances without a device in Home Assistant (SmartIR air conditioners, IR lamps and fans) are **listed like devices** when the entity has an area. Template sensors and other helpers are found by the search, under **Entities without a device**: drag one onto the plan and the card shows it at that spot.

## Statuses

| Status | Meaning |
|---|---|
| To place | On your list, not on the plan yet. |
| Approximate | Auto-placed, dashed amber ring. |
| Placed | Confirmed position (green ✓). |
| On another floor | Placed on another floor plan. *Move to this floor* moves it. |
| New | Added to Home Assistant since your last visit (a marker on the row, in any view). |
| Skipped | Not wanted on any plan. Nothing changes in Home Assistant. |

## One marker per physical device

A device that is "connected via" another device and has no entities of its own (the Bluetooth side of an ESP32) is merged into it (see [Same device](#same-device) below). Devices that belong to another one, like a printer's filament unit or a NAS's drives, are [bonded automatically](/together/bonds): one row, one marker, a green ×N, *Unbond* if the guess is wrong. Hubs and bridges are not affected.

## Snap to wall

Wall switches, thermostats, sockets or a doorbell belong on a wall. Select the marker and press **Snap to wall** in its card: its centre moves onto the nearest edge of the Room it is in, so it sits on the wall line at every zoom. Devices stacked on the same spot move together. It's a one-time move; drag it anywhere afterwards.

## Same device

One physical device can appear twice in Home Assistant: an ESP32's Wi-Fi device and its Bluetooth side, a camera that the router also lists. When both entries share a MAC address, Device Floorplan treats them as **one device**: one marker, and every overlay gets the values it needs from either entry (battery → Health, sensors → Live). It's offline only when all its entries are. A router's view of it only adds "Seen by FRITZ!" on its Wi-Fi chip.

- Advanced shows **Also in Home Assistant as: …** with **Separate**, if two devices share a MAC but aren't the same; **Treat as the same device** brings them back together.
- Both entries already on the plan? The Device Inspector says **Placed twice** and offers **Keep one marker** (the real device keeps its identity and its spot).
- Dropping one device onto another also offers **Same device** for entries Home Assistant can't match.

