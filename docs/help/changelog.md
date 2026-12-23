# Changelog

## 0.16.2 · Your home, in its own light

### New
- **Natural daylight:** daylight enters through windows and eligible doors and spreads through connected rooms; walls and closed solid doors block it; shutters, blinds and curtains decide how much comes in; rooms that receive less daylight are darker during the day. Room shapes are not required when DF can identify your home's boundaries from its walls and room pins. Card editor → Day & night → Natural light → **Doors & windows**. [How it works](/reference/card#day-night)
- **Sunlight & moonlight:** sunlight enters through the windows and glass doors facing the sun, with sun patches that change direction and length through the day; shutters, blinds and curtains change their shape; moonlight by the moon's position and phase; the weather softens it. Needs True North.
- **Sun & Moon layer** (Layers → Sun & Moon, Live and Comfort): the sun's path, sunrise, sunset and daylight hours; the moon's path, phase, moonrise and moonset; relative to your home's orientation.
- **Doors & windows, no sensor required:** set an opening without a sensor to **Open**, **Closed** or **Unknown**; DF draws it that way and the light follows it. A sensor's live state wins; while it is unavailable, your setting counts. [How it works](/using/openings#doors-and-windows-without-a-sensor)
- **A redesigned Day & night section** in the card editor: Preview by Day, Live or Night; when night begins; darkness and night colours; sunlight, moonlight and weather; the overlays that follow day and night.
- **Simplified Chinese**, thanks to @953077065 (#35).

### Improved
- Light follows your home's architecture: the openings DF detects let light pass between rooms, even before you set them up.
- Lamps light the darkness that is actually there, at night or in a room darkened by closed shutters by day; their light fades softly.
- Natural lighting works with detected walls and room pins, without room shapes.
- Transparent parts of the floorplan picture stay transparent by day and night.
- Preview Day shows shutters and curtains open, without moving your real devices.
- New doors to the outside start as glass, unless DF recognises the entrance.
- Device Explorer: Review shows exactly the devices it counts.
- "Warm dusk and dawn colours" is now called **Sunrise & sunset colours**.

### Fixed
- Inactive devices set to Faint were not shown faint in Live (#4).
- Appliance door sensors (a dishwasher door) could appear as doors of the house.
- Two labels showed when pointing at a door or window bar.
- The Device Explorer's Review buttons kept other filters, so the list could be empty.

### After updating
Open the Floorplan Editor once on each floor, so DF keeps the doors and windows it finds there; until then rooms aren't darkened by day.

## 0.16.1 · Housekeeping and True North

### New
- **True North for your property:** set it once in Property orientation, by **Align on map** (lay your site plan over the map and match a wall) or **Use compass**; every floorplan of the property shares it, and AI assistants understand directions such as "the north side of the garden". The Property Builder has an Orientation step to place and turn each building on the site.
- **Lighting boundaries**, per floor (floor's menu → General → Lighting boundaries): **Automatic** (room shapes where you have them, detected walls elsewhere), or **Walls and room shapes** (light also stops at detected walls inside your room shapes).
- **Something not right?** at the end of every Quick Guide: answers to the common problems of the step, and links to Discussions and Issues.

### Improved
- DF reads the walls of your floorplan more precisely: light stops right at them and passes through doorways.
- More realistic nights: lamps light the night smoothly, without rings where they meet, and walls no longer glow in the dark. A **Night** slider in **Layers** sets how dark the night gets on each screen.
- Door and window popup: the state next to the name, then the shutter and the curtains or blinds, each by its name; a shutter whose own sensor disagrees with its motor shows in red; with two shutters or two curtains, drag each one and use one row of buttons for both; sliding shutters, doors and gates slide sideways.
- Without room shapes, the walls of your home tell which side of a door or window faces outside.
- Auto-Shape gives better shapes for room pins placed before 0.16.
- The site plan's picture, plot size and background colour are edited from Buildings & floors.
- Measure shows your home's size from its outer walls; Adjust / Reset proportions sit under Scale difference in the Measurements panel.
- The Quick Guide and What's New open just below the step row.
- A room placed on another plan is no longer counted twice.

### Fixed
- Home Assistant froze for several seconds on every plan edit with child devices, such as UniFi switch ports (#33, thanks @kairoer).
- A light's "When it is off" setting had no effect in Live (#4).
- Restoring some backups failed with "not a valid option at 'reader.sig'".
- A shutter or curtain assigned with "+" was not drawn.
- The card's "New in…" note still mentioned 0.15.
- Shutters, windows and other items could not be tapped in the mobile card's landscape view.
- Dragging curtains and sliding shutters in the popup did not move them.
- The night darkened coloured walls.
- Zoomed in, an appliance's message moved off screen.

## 0.16.0 · Doors & windows, a floorplan DF understands, Auto-Shape, a guided Editor

**Your home. More alive than ever.** Doors swing, shutters roll and curtains move on your dashboard, light stops at the walls and passes through the doors, and the Floorplan Editor guides you through four steps.

### 🚪 Doors & windows (new)

A new step in the Floorplan Editor, between Mark rooms and Place devices: **Measure → Mark rooms → Doors & windows → Place devices**.

- **DF finds your openings in the picture:** doors, windows and passages (open floor), and which way a door opens where the picture shows its swing.
- **Say what each one is:** door, window, garage door, gate or passage; hinged, sliding, tilting, up-and-over or swinging; one or two panels; solid or glass; which room it opens into; a shutter outside (roller, sliding or hinged, one or two) and a curtain or blind inside (light-filtering or blackout).
- **Connect its devices:** contact sensors, the motor of a garage door or gate, shutters, curtains, blinds and locks. DF suggests which devices belong to which opening; tap a device's chip, or drag it onto the opening, and the opening's card opens for fine-tuning.
- **One opening, one place:** drag its round ends along the wall (they snap straight; **Alt** for any angle) or press **Snap to wall**.
- **An opening without a device** can follow the open or closed state of a neighbouring one, so every window of a room looks alike.
- **Floor settings → Doors and windows → Cover the plan's own drawing** (Automatic, which takes the colours from your picture, Light, Dark or Off), so the drawn door doesn't sit on top of the picture's door.

### 🪟 Your openings come to life (dashboard card)

- **Card editor → Live → Doors & windows show as:** **Realistic** (doors, windows and shutters as they are) or **Classic** (bars, as before). New cards start as Realistic; your existing cards keep Classic until you choose.
- **Realistic:** doors swing, sliding doors slide into the wall, windows tilt, shutters and garage doors roll, curtains draw. Every move is smooth, also for motors that report their position only when they stop: DF moves them at the speed it learnt from their last move, and the real position always wins.
- **Tap an opening:** one window for the whole opening. A headline says how it is now ("Shutter partly open", "Closed and locked"); the shutters or the garage door in a frame you can drag; curtains and blinds inside in their own tab; **Control both** for two of a kind; the lock with Lock / Unlock; the sensors in one line. Only what can be controlled gets a frame.
- **The lock** sits on the frame as a badge: a filled lock on green when locked, an open lock on amber when unlocked.
- **Markers step aside:** the devices of a drawn opening show through the opening. Each drawn door or window has its own settings in **Card editor → Edit markers** (Show on the plan in…, Drawn or Icon, Tap, Long press).
- **Light:** a lamp's light passes a window, a glass door or an open door into the room on the other side, and stays in that room. In the evening the drawn doors and windows darken with the plan.

### 🛡 Security alerts your way

- **Card editor → Security → Alert me when doors or windows are open:** Always, At night (sunset to sunrise) or During specific hours (From / Until, also across midnight). With the alarm armed, an open door or window is always an alert; outside your hours it is one when everyone is away.
- **Also show alerts in:** other overlays that show the alert too, for example Live.
- **One alert per opening**, whatever is open (the door, a window, a shutter, a garage door): its area in the wall in red, with a steady border and a slowly breathing glow. A closed shutter whose contact says open pulses faster.
- **Layers → Legend** in Security explains the drawings (off by default).

### 🔁 Your bars keep working

- **Nothing changes by itself:** your bars look and work exactly as before.
- When you're ready, the Device Explorer shows **Your doors and windows are ready for an upgrade · Explore**. The Doors & windows step lists **From your existing bars** first: upgrade them one by one, or keep any of them as it is. Your devices stay where they are, your bonds are kept, and your dashboard keeps the Classic look until you choose Realistic.

### 🧱 DF understands your floorplan

- **DF reads the walls of your plan's picture** and keeps them with the plan: light stops at the walls and passes through the doors, for more realistic lighting and day and night effects. Open the Floorplan Editor once for it to read them; no room pins or shapes needed.
- **A room without a shape** uses the walls. The biggest change is for plans without room shapes: their light now stays inside the walls. With room shapes, light already stayed in its room; it now also passes through glass and open doors into the next room.

### 📐 Auto-Shape (Mark rooms)

- **Place each room's pin** near the centre of its room: while you drag it, a crosshair with lines to the walls shows the centre.
- **Press Auto-Shape:** DF draws the shapes of your rooms from the picture, keeping them connected through their doors and open floor. A room the reader was unsure of says **Check the shape**.
- **Shapes you drew yourself stay as they are.** After you add, move or remove a pin, the line next to the steps says *Rooms changed* and Auto-Shape updates the shapes.
- **Tap a room's pin** for a ring and an **×** that takes the room off the plan, with Undo.

### 🧭 A guided Editor

- **The line next to the steps** says what to do now, with its action.
- **Quick Guide:** every step has one. It opens by itself the first time you visit a step, shows each activity (how it works, why it matters, whether it's optional), follows what you've done, and can be minimised. **?** opens it.
- **What's New** opens once after an update, and any time from **Settings & tools → Discover & Learn**.

### ✨ Also new

- **Complete plan backup & restore:** Export and Import keep everything DF stores for a plan (positions, heights, pictures, shapes, doors and windows, plan settings) and restore it to the same plan, so your dashboards keep working.
- **Dashboard zoom & touch:** markers, icons and the lock keep their size on screen; zoomed in, they grow a little and never get smaller. Every touch area is at least 44 px and centred on what you tap.
- **Devices no longer in Home Assistant:** a device whose integration was removed or isn't loading shows **Offline** in Health (before its battery), a tap says so, and the Device Explorer shows **N devices no longer in Home Assistant · Review**. A device counts only when all its entities are gone; an entity its integration dropped no longer leads a device that still works.
- **Live Editor updates:** new devices, areas and floors appear without refreshing.
- **Links that leave Home Assistant** (device pages in the browser, the guide) open in a new tab.
- **Ukrainian:** Device Floorplan is available in Ukrainian, thanks to **@vlavrynovych** (#27).
- **Re-Shape**, the floorplan geometry engine behind Auto-Shape, is under the Apache License 2.0 (`src/reshape/`); the rest of DF stays MIT.

### Fixes

- The Editor stays responsive when you switch browser tabs.
- Ecovacs robots: the cleaning route lines up with the map.
- Robots → Map alignment says when a map moved by hand isn't saved yet.
- The Editor opens on the step you were on after a refresh.
- Reset view no longer affects the other steps.
- The steps bar reads well in dark themes.
- The introduction window opens in its place, with its own background.
- Touch areas of markers sit centred on the marker.
- Live no longer shows the rooms' motion glow when Motion & presence isn't ticked in Live.
- People can be hidden in Live: Card editor → People → **Show people in these overlays** includes Live (ticked unless you untick it).

## 0.15.2 · Automatic Device Identification, appliance bonds, device parts, a clearer Device Inspector, curved rooms

### 🔎 Automatic Device Identification

**Less time sorting devices. More time setting up your floorplan.**

Device Floorplan uses the information already in Home Assistant to recognise what your devices are and group them by what they do. A control panel with buttons and relays appears under Controls. A doorbell appears under Security. That makes it easier to find the device you want and place it where it belongs.

For devices you've already set up, review the suggestions in the Device Explorer and apply the ones you want. Your placements, custom appearance and device parts are kept.

Device Floorplan now uses every clue Home Assistant has about a device and weighs them by how reliable they are: a type the integration states (the LG washer's model says DEVICE_WASHER), the maker's model ("YI 1080p Home Camera", "NSPanel-Easy"), what its entities can do, the icons and names its integration gives them, and, weighed lowest, the names you gave it. An NSPanel with two relays, buttons and a display is a **Control panel** (it was a Switch / plug because its first entity is a relay); a plug is always a **Smart plug**, even when it is named after the dryer it powers (the dryer comes with an appliance suggestion, below).

- **Device Knowledge Base:** what DF knows about devices now lives in one file shipped with it: 69 kinds of device, words in 12 languages (English, German, French, Spanish, Italian, Greek, Dutch, Polish, Portuguese, Swedish, Czech, Chinese), the standard Matter device types, Home Assistant's own names for device classes, and about 3,000 Zigbee models (from Zigbee2MQTT's device list) recognised by their model ID. It works fully offline and is updated with DF.
- New types in **What is it?**: Control panel, Controller (a device that switches lights *and* covers), Remote / button, Wall switch, Power strip, Relay module, Doorbell, Hub / gateway, Bluetooth proxy, Network client, 3D printer accessory, Software service, Room presence (software), each with its own icon on the Floorplan and the card.
- **Why?** next to the type shows the evidence ("Its model declares 'WASHER'", "Known Zigbee model 'lumi.switch.l2aeu1'"), how sure it is (High, Medium, Ambiguous) and what else it looks like.
- A router's view of a device (FRITZ! "Tracked device") is a **Network client**; Home Assistant's services, apps and integrations are **Software services**; Proxmox containers and disks are **Computers**.
- A tablet running a kiosk app (Fully Kiosk) is a **Control panel (hardware: Tablet)**: its camera is a side feature, not what it is. Settings and diagnostics count as clues to what a device is (screen brightness, kiosk mode), never to what it does.
- **Run identification again** in the Device Inspector's Advanced works the device out again from everything Home Assistant knows now; nothing changes without your OK.
- "Buttons & remotes" is now **Controls** (wall switches, remotes, control panels, controllers).
- Worked out once and remembered: only a device that changes in Home Assistant is looked at again, so opening the Floorplan Editor or a dashboard costs nothing extra.

### 🛡 Your setup is unchanged

- Every device you had already set up (placed, skipped, bonded, with a choice of its own) **keeps its type** after the update. New devices get the new detection.
- Where the detection is better for a **real device**, the Device Explorer shows **N device suggestions · Review** with what's inside ("7 type changes · 2 possible bonds"; dismiss it with ✕, it stays in the ⋯ menu), and the Device Inspector shows "Detected: Control panel · Why? · Keep · Accept".
- **Review device suggestions** (ⓘ next to the title explains how it works) lists the suggestions in two sections, **What your devices are** and **Devices that work together**, each with "N of M selected · Select all · Clear", as in Device inclusion. Nothing is ticked until you choose. Each row shows the old and new icon, old → new type (or category, when the type's name stays the same), the room, how sure DF is, and what changes for you: where it's listed, the phone section (in amber when it leaves one), machine status for washers, dryers and dishwashers. **Why ▾** shows the main clue, with details on demand. **Accept N selected** asks once, saying what will change, then applies; **Undo** in the message brings everything back. **Keep current** (Not together, Keep as a plug) stops offering that suggestion, with Undo. Software and router entries are never offered, and nothing is offered that is vaguer than what you have.
- **Advanced → Identification** in the Device Inspector: what the device is now, the suggestion (the same row as in the review), and Run identification again with its result right under it. At the top of the Inspector a banner says "Suggested type: Camera · Review ›" until you accept or keep it.
- A device split into **child devices** (HA 2026.12: each outlet or channel of a multi-gang switch or power strip) is identified with its children's entities.
- **Automatic mounting height:** devices whose kind is almost always mounted the same way (control panels and wall switches on the wall, cameras and motion sensors high on the wall, smoke detectors on the ceiling, washing machines and robot vacuums on the floor…) get that height until you set one ("Wall (1.5 m) · automatic"), so AI assistants and Sextant know it at once. "Not set" turns it off. Wall-mounted kinds land on the nearest wall when placed; **Snap to wall** is always shown ("✓ On the wall" when it already is).
- **Mobile card:** a room's Security group shows every camera of the room as a live picture tile, as in the Cameras section, whatever the device's type (a wall tablet stays in Other, its camera shows in Security).
- **Search** keeps the view tabs and the Type / Connection filters; each tab shows how many matches it has.
- A plug or relay that Home Assistant shows as a **light** (xiaomi_miot, Change device type of a switch, a Shelly set to light) stays a **Light** (hardware: Smart plug).

### 🔗 Devices that work together (appliance bonds)

A dryer in Home Assistant is often a smart plug plus a door sensor, both named after it. Each device keeps what it is (Smart plug, Door / window contact); DF suggests **bonding them as the appliance**: "Bosch Dryer · Dryer", one marker that shows the machine's state.

- Suggested when the devices' names point to the same appliance and they are in the same room; when an automation uses them together it is **High** confidence.
- A plug alone named after an appliance, that measures power or is used by an automation, gets **Show as a dishwasher?**: it stays a plug and looks and acts like the dishwasher on the plan.
- The door sensor of a bonded appliance is the appliance's door, so it doesn't count as an open door of the house.
- **Not together** (or **Keep as a plug**) stops the suggestion.
- **Place apart:** a bond member can get its own spot for the **Network** and **Health** overlays (Bonded devices → Own spot), joined to the bond by a dashed line; everywhere else the bond stays one marker.
- Your own choice in **What is it?** always wins and is never offered a change.

### Fixes

- Device parts: the list in the Device Inspector was centred and squeezed (an older style rule).
- **Robots:** the card no longer fails in the Cleaning overlay while a robot without a map cleans (#20).
- **Ecovacs robots** (Home Assistant's own integration): the live position, dock and path are read from the robot's map picture; line it up once in Robots → Map alignment (#20).

### ⑂ Device parts (new)

One device whose switches or covers act in different places (a 2-channel relay, a KNX actuator, a Node-RED device with lights and covers) now shows its parts right at the top of the Device Inspector.

- **Device parts** appears for a device with two or more controllable parts (lights, switches, covers, fans, valves; never its LED or child-lock settings), unless "What is it?" says it's a camera, robot, climate, media or appliance.
- Parts read like a short list of child devices: name (rename with the pencil), the room it's placed in, ✓ placed or an amber dot when approximate, **Place** when it isn't on the plan yet; a tap opens the part.
- **Auto-place** puts each part near its room in one tap: by its Home Assistant area, else the room named in its name, one of the area's **aliases**, or a word that only one room on the plan has ("Living shutter" → Living Room).
- Selecting the controller or a part draws **slate dashed lines** between them; **Connections** hides or shows them. A part has its own **Controlled by** card. Placed parts also list in the Explorer under the room they act in (counted once, with their device).
- The old "Split: it controls something elsewhere" is still in Advanced as **Place a part elsewhere**, for devices that aren't detected.
- Thanks **@bramjongen** (Discussion #28) for the Node-RED case and the idea.

### 🪪 Device Inspector header

- **Room chip** (its colour and icon; a tap shows the room on the plan), **status** and **connection** in one row. Model, maker and firmware show when you hover over the name ("NSPanel-Easy by edwardtfn · firmware 2026.10.7") and in Advanced.
- **More info**, **Device page** and **Locate** say on hover what they open.
- **"What is it?"** is a small chip when it's known; the full row only when it's a guess.
- **One context line** from Home Assistant: "Docked · 87 %", "Cooling · 23 °C", "On · 28 W", "Clear · 4 min ago".
- Counts instead of long name lists ("53 devices connect through it ⓘ"), and "2 linked devices · 1 marker on the plan" for bonds.
- Opening **Position & placement** highlights the device's room.
- "What is it?" wins: a camera with a privacy switch no longer gets a Light section.

### 🔁 Same device

- **Same MAC, same device:** two entries with the same MAC address in Home Assistant (an ESP32's Wi-Fi device and its Bluetooth side, a camera the router also lists) are one marker, and every overlay gets the values it needs from either (battery → Health, sensors → Live). The real device always leads; a router's view of it shows on the Wi-Fi chip ("Seen by FRITZ!Box"). It's offline only when all its entries are.
- Advanced says **Also in Home Assistant as: …** with **Separate** (Undo right away); **Treat as the same device** brings them back.
- Already placed both? The Device Inspector says **Placed twice** with **Keep one marker**, and a dotted grey line joins them.
- Drop a device onto another one: **Same device** is the first choice, next to Bond them and Keep separate.

### 📐 Rooms

- **Curved walls:** drag the **+** in the middle of a wall sideways to bend it into an arc (back to the line makes it straight again; a click still adds a corner). Glue Rooms never moves a bent wall (it is almost always an outside wall).
- **Room sizes in m²** (ft² with US units) on measured plans: in the room list, the shape tool, the card's room popup and the phone's room page, and as `area_m2` / `floor_area_m2` on the plan sensor (where open-plan rooms overlap, that part counts once). A robot's "% cleaned" uses it when the robot doesn't report the room size.

### 🤖 Robots and appliances

- **The robot's picture follows the robot** while it cleans, turned with its heading (it used to stay at the dock), and a robot away from the dock (cleaning, returning, paused, error) counts as On, so **On: Hidden** keeps the picture hidden for the whole run. Thanks **@jan-tdy** (#3).
- The robot's **trail runs under its picture**, and the room's glow tints the picture like the furniture in the plan.
- **Robot trail with older TapoVac-ADV versions:** the pixel path is converted through the calibration points (TapoVac-ADV 7.13+ sends `path_mm`; thanks @jan-tdy).
- **Appliance running time survives a Home Assistant restart** (it used to start again at 2 min), and long times read "3 h 53 min" / "3:53".
- Machine glow: **Something else** on a robot removes the section instead of leaving it as "Off".

### ✏️ Editor

- **Openings at an angle:** door and window bars snap straight only when nearly straight; walls at an angle keep their angle.
- **The update message says what to do:** "Reload this page" when Home Assistant already runs the new version, "Restart Home Assistant" when it doesn't yet.
- **Card editor:** tapping any marker on the plan (camera windows and robots too) opens its settings on the side and scrolls to them.
- Clearer tooltips for Preview on the plan, Tint and Outline inset.
- **Mark rooms:** the room-shape buttons wrap on a narrow panel; "Show devices" says on hover why the markers are faded.
- **Room devices** (Sextant) are recognised again now that Sextant sets a model ("Room").
- **One way to select everywhere:** Device inclusion (connection types, integrations) and the Device Explorer filters have "N of M selected · Select all · Clear", like the suggestions review.
- **Device inclusion** has one name and icon wherever it opens: the Device Explorer's ⋯ menu says "Device inclusion… 113 of 493", the gear menu "113 of 493 devices included · 380 skipped".
- **Lists in dialogs keep their place:** clicking inside a dialog (Why ▾, a tick box) no longer jumps its list back to the top.
- **Info pop-ups (ⓘ)** close first (Esc or a click outside closes only the pop-up), and long ones are wider.
- The **What is it?** list opened with the pencil closes like any other menu (outside click, Esc, choosing).
- **Bonds in the Device Inspector:** with two devices, **Unbond…** splits them (no ✕ that leaves a bond of one); with three or more, ✕ takes one out. Remove from plan sits at the bottom.
- **Round room** is gone from the room shapes: bend a wall instead (Curved walls, above).

## 0.15.1 · Fixes for the property

- **Align with … did nothing after a property was deleted.** A floor you had taken out of the property kept its "outside the house" mark once the property itself was deleted, with no way to undo it. Deleting a property now brings those floors back into the house. Floors cut out of the site plan stay separate, as before.
- **The Editor no longer shows "Align with …" on a floor that is outside the house.** You get **Frame the house** instead, so the button always works.
- **3D Home on the phone: floors below ground now go under the site plan.** A basement or an underground garage (level −1 and lower) used to stand on top of the site like a ground floor. It now sits under it, a little in front so you can see it, and the site turns see-through while there is one.
- **Building alignment fits on shorter screens.** The map leaves room for the Rotation and Size controls, so you no longer have to scroll to reach them.
- **Forms inside Build your property and Buildings & floors** (Add a view, Rename, Assign existing plan, Create new plan) no longer show a black box in dark mode.
- **Build your property → Areas** explains how to move a room to another floorplan.

## 0.15.0 · 🎉 Welcome to the Marketplace (HACS), and to the Whole Property

**Device Floorplan is now in the Marketplace (HACS) default store**, and celebrates with its biggest release yet: search "Device Floorplan" in HACS and install it, no custom repository needed. A warm welcome to everyone joining with this release, and thank you to everyone who tested the early versions.

The biggest update since the start: your floorplans become **one property**, the site plan with the house and its floors on it, and every card and the phone show it the same way. The mobile card gets **Activity** and **settings of your own**, and the plan finally zooms.

### 🏡 Property (new)

- **Settings & tools → Property** builds it in a few steps, whichever plans you have:
  1. **A detailed plan of the whole property:** outline the house, and it is cut out as its own floorplan, with its rooms and devices.
  2. **A site plan and separate house floorplans:** link and line up the house on the site plan.
  3. **House floorplans only:** make a site plan from a picture or a plain background, then place the house.
- **Buildings & floors:** the house's floors, other buildings (garage, guest house), and **Views** (side views without a floor level). Set the main floor, replace a floorplan, add or remove floors.
- **Line it up once:** the house on the site plan (drag, turn, size), then every floor on the main floor. **Adjust scale** shows the house and the site at their measured sizes and asks which measurements to keep when they don't match. A floor always adapts to its reference.
- **One home for every room:** a room on two plans is kept on one, and its devices move with it.
- **The site plan shows the house:** its devices in place on the house, and (Options 2 and 3) the house's own picture over it, at the strength you choose.
- **Remove property** takes the property away and undoes what it made; your plans, rooms and devices stay.
- Floors line up without a property too: **Set as main floor** on any floor.

### 🗺️ Floorplan card

- **The whole property on one card:** the floor rail shows the site plan, the house's floors, other buildings and the views; **"Floor when the card opens"**.
- **Pinch to zoom** (two fingers; Ctrl + wheel on a computer), off by default so wall panels stay as they are. It sits with **Tap** and **Long press** in the card editor, next to **Swipe to change floor**, which now waits while you are zoomed in.
- **People from Sextant** (davidcoulson/sextant): in People, choose a person's **Position from Sextant**. They appear where Sextant places them, inside their room, gliding when they move; when Sextant is unsure, back to the room pin. Lined up automatically from the rooms both know.

### 📱 Mobile card

- **New bottom navigation:** the place you are in (it opens the **Navigator**: home, floors, rooms), and **Control**. In portrait, ‹ › and swipe go through the building in order: top floor → ground floor → site plan → views.
- **Landscape property view:** the house stacked on its site plan in 3D, with a label per floor.
- **Pinch to zoom** on the landscape plan.
- **Activity** (the pulse button at the top):
  - **Just happened:** what changed in the last hours in plain sentences (doors, lights, appliances, robots, people, alarms, leaks, air, a sudden temperature change), grouped so you don't read the same thing twice. Tap a row for the device.
  - **Home review:** today's notable events (air poor for a while, a door open for long, a leak and how long it lasted, appliances and robots, who came home, devices offline) and the current issues.
  - Home Assistant's notifications as one row.
- **Display settings** (the gear), saved per user: **Density** (Compact: more rooms on one screen; Detailed: everything a room has to say), **Look** (Light / Dark / Follow HA), and the **order of the Home sections**.
- **Header:** the greeting at the top, "6/10 home · 2 need attention".
- **Rooms:** temperature and humidity from Home Assistant's area sensors when you set them.

### 🛠️ Floorplan Editor, rebuilt

The Editor got its biggest makeover since the first release: a new **Device Explorer** to find and place devices, and a new **Device Inspector** to set them up.

- **Device Explorer** (the right panel, replacing "Devices to place"):
  - views **All · To place · Placed · More** (On another floor, Skipped), remembered per plan, with Type and Connection filters inside each view;
  - **progress** at the top: confirmed, approximate and still to place, each number opens its list;
  - **rooms as rows** with their own icon and counts ("3 left" / "All placed"); open a room to see what's to place and what's placed, with Auto-place for just that room;
  - **"N new devices · Review"** shows only what arrived since your last visit;
  - shortcuts to **Completed groups**, **Skipped devices** and **Overlay points**;
  - **one colour per status everywhere:** to place blue, confirmed green, approximate amber, on another floor slate, skipped grey (Zigbee moved to cyan).
- **Device Inspector**, one look for every item (device, entity, bond, phantom, split part):
  - a header with the name, room, connection and placement status;
  - **"What is it?"** as one simple choice, with the detected type shown;
  - folding sections with a **live summary** each: Position & placement · On the plan it shows (Icon / Picture / Touch area) · Light on the plan · the device's effect (TV glow, air flow, appliance, opening) · State & visibility · Picture on the Mobile card · Advanced;
  - **Expand all / Collapse all**, ⓘ tips instead of long help paragraphs, and removal kept apart at the bottom with a clear confirmation;
  - nothing you saved before changes: the Inspector only shows it in a new way.
- **Placing is clearer:** "Placing *the device* · click on the plan" with **Stop (Esc)**, then straight on to the next one.
- **Hidden devices** are never offered or auto-placed; **Auto-place** keeps devices inside the room's shape.
- **One dashboard dialog** for plans, name, icon and the look of a card.
- **Bonds take their category** (a 3D printer bond is one Appliances tile).
- **Robot vacuums and lawn mowers** in Appliances, with a picture per type; a lawn mower mows.
- **8 new pictures** in the library, a separate photo for the mobile card, pictures fitted with a margin.
- **Open door / window / shutter alerts** with your own rule (Security).
- **The Delete dialog** says exactly what goes: the plan, its picture and the sensor Device Floorplan made for it. Your devices are never touched.

### ✨ Everything else

- **Home Assistant restarts are recognised:** a restart is one "Home Assistant restarted" line in Activity, and the times it resets ("5 min ago", an appliance's elapsed time) are left out.
- **Download diagnostics** on the integration's page: your setup in one file for a bug report (no positions, pictures or location).
- **Smaller downloads:** the card and the Editor ship without our development comments.
- Many fixes from your reports: sheets that let the page behind them move, Home review sliding sideways, labels and buttons styled as the mobile card, and more.

### 🙏 Thank you

- **@jan-tdy** for the Bermuda support idea, which became people positions from Sextant (#26).
- **@vlavrynovych** for the Ukrainian translation (#27, in the next release) and for the idea of the whole site with the house on it.
- **@mpopovych-thinkhome** for pinch to zoom (Discussion #25).

## 0.14.2 · The dashboard is yours

From the Home Assistant review for the HACS default list, plus two fixes on the mobile card.

- **The card never writes your dashboard.** Only Home Assistant's own card editor saves dashboards now.
  - **Camera windows** you drag on the dashboard are kept by Device Floorplan itself (per card). Positions saved before stay where they are.
  - **The old "Edit markers" button** on the live card is gone. Edit markers the Home Assistant way: Edit dashboard → Edit on the card → Open the Card Editor → Save.
  - **"New overlay: add it?"** is now asked in the Card Editor, and saved with the card.
- **Mobile card · Appliances:** "Last run" comes from Home Assistant's history, so a restart no longer resets it. When there's nothing to go on, the tile says Idle.
- **Mobile card · rows:** after a Home Assistant restart, devices no longer all say "· 5 minutes ago": a time that is only the restart is left out, and real changes show their age as before.
- **Mobile card · tiles:** a long name no longer widens a tile: it wraps to two lines at most, then "…".

## 0.14.1 · Security hardening

A fix release from the Home Assistant review for the HACS default list. Nothing to change on your side.

- **Card settings are checked before use.** `buttons.position` and `buttons.bar` accept only their known values (`top` / `bottom` / `left` / `right` / `hidden`, and `theme` / `dark` / `clear` / `contrast`). Anything else falls back to the default instead of reaching the page.
- **Covers popup:** the position reported by a cover integration is shown only when it is a number.

## 0.14.0 · Ho-Ho-Home in Your Pocket (Rudolph Found Every Room)

Santa came early this year: over a hundred gifts since 0.13.0. The big one is a dashboard made for your phone. There are Christmas lights and trees for the plan, and a floorplan that AI assistants and automations can finally read.

### 📱 The mobile card and dashboard (new)

- **A dashboard for your phone**, built only from your floorplans: Floorplan Editor → **⋮ → Create a new mobile dashboard…**. Everything is filled in (name *Mobile*, its own icon `dfp:mobile`, the Floorplan card it takes its settings from). Press **Create**, and in the Home Assistant app choose it as the dashboard the phone opens with. **⋮ → Create a new dashboard…** does the same for a desktop dashboard with all your floors.
- **Portrait: what is happening at home now.**
  - A greeting, who's home, and the first thing that needs a look.
  - A climate card and the floor's plan.
  - A bar on top **only for what needs a look** (offline, low battery, warnings). Each tile opens exactly those devices.
  - A bar under the plan for the floor's state: lights, openings, shutters, alarm.
  - Rooms by activity, Home control, appliances and cameras. Cameras open Home Assistant's own window.
- **Room pages**: the room cut out of the plan and every device below it, grouped by what it is, with switches and sliders. Swipe for the next room.
- **Landscape: the house explorer.**
  - The whole plan, edge to edge, beside the phone's notch.
  - The floors and **⌂ Home** (all levels stacked in 3D) on the left.
  - The overlays on the right.
  - Each overlay's tools under the floors: scenes, network filters (Zigbee / Wi-Fi / Bluetooth / Matter), cleaning actions, and ⓘ for the legend.
  - Tap a room to choose it; turn the phone back to open its page.
  - A tall, narrow plan scrolls.
- **Home Replay on the phone**: one round button. Replay stays on as you move between overlays; press it again for Now.
- **Edit dashboard** opens its settings: Settings from, Layout, Room order, Home sections, Household, Hide Home Assistant's top bar.
- Also as a card on its own: **Add card → Device Floorplan (mobile)**.
- **Appliances**: give a device its type (washer, dryer, dishwasher, oven, fridge, coffee, air purifier, dehumidifier, printer…) in the Floorplan Editor and it shows as one: running, program, time left, done.

### 🎄 Christmas lights and trees (new)

- **Christmas lights**: a light shape for any light or plug. **Line** (railings, windows), **Rings** or **Spiral** (trees, wreaths).
  - Multicolour, warm to cool white, or the light's own colour.
  - Steady / Twinkle / Chase / Flash at three speeds, and still with "reduce motion".
  - Bulbs stay inside their room, sized in cm.
  - Drawn on the card, in the Editor preview and in Home Replay.
- **Christmas trees**: 8 new pictures. **🎄 Add lights on the tree** wraps a spiral of bulbs around one.
- **Sparkle** and **Spin** highlights for pictures (a ceiling fan that really turns). Animations no longer restart when the plan redraws.

### 🦌 Your floorplan for AI assistants and automations (new)

- **Actions** `device_floorplan.get_layout`, `locate`, `nearest` and `between`. They know rooms, walls, doors and distances: "which lights are near the sofa?", "where is the robot?", "what is between the kitchen and the hallway?".
- **AI assistants** (Assist, local or cloud LLMs) get the same answers as tools. You switch this on and off in the Floorplan Editor (**⋮ → AI assistants**), which also exports a plain description of your home.
- Mounting height per spot, left / right at openings, bonds as one thing.

### 🧭 Floorplan Editor

- **Turn picture left / right (90°)** in every plan's ⋮ menu. Everything placed on the plan turns with it.
- **Zoom** in the Align, Frame and robot-map windows (buttons, Ctrl / ⌘ + wheel, pinch). Arrow keys move a floor while aligning.
- **Phantoms** get pictures and touch areas.
- **Press a button** as a tap action (asks first, by default).

### 🌍 In your language

- **The dashboard cards** (the Floorplan card and the mobile card) speak **Greek** and **German** when that is your Home Assistant language, English otherwise; so do the integration's own texts in Home Assistant (setup, options). The Floorplan Editor is still in English: it comes next.

### 🛠️ Smaller gifts and fixes

- Hidden entities never lead a device. A thermometer leads with its temperature.
- One room-climate rule everywhere: no chip or diagnostic temperatures, no impossible zeros.
- **Energy** has no Replay button (it is built from statistics, not states). Scenes are hidden while you replay.
- Themes with a bottom navigation bar (e.g. Material You) no longer cover the Overlay Bar.
- Bond counts, marker search, the room of a device standing on a wall, and a picture counted as "on" because of a setting entity are all fixed.

### ⚠️ Changes you may notice

- **Hidden entities**: a device whose main entity is hidden in Home Assistant now leads with a visible one. Pick its main entity in the Floorplan Editor if you want the hidden one.
- **Energy**: no Replay button on the Energy overlay.

## 0.13.0 · You asked, we drew it

### 🖼️ Device pictures (new)

<img width="1389" alt="Assign Pictures to Devices" src="https://github.com/user-attachments/assets/80a22f2e-c1fa-4201-8038-57bbc82fdca2" />

- **A device or entity can stand on the plan as a top-down picture** instead of an icon: 50 built-in pictures, or your own transparent PNG / WebP (up to 2 MB). Select the device or entity in the Floorplan Editor (on the device/entity menu 'Choose' Picture), then set size and turn. Tint it to adjust the colour. Your own pictures are reused across devices and stored privately in `config/device_floorplan/pictures`.
- **Looks per state**: On, Off and Unavailable each as full picture, faint, outline, dotted outline or hidden; an optional tint to change its colour; a traced outline.
- **Highlight**: a fourth look when something else happens (a car's door open, a printer printing): *Glow*, *Breathing*, *Flow* or *Tint*. Still with "reduce motion".
- **On / Off from any entity**: *Shows as On when [entity] is [value]* in the card's marker settings, with the entity's real values to pick.
- The Floorplan Editor previews the picture the way the card draws it (**Preview: On · Off · Unavailable · Highlight**). Pictures also for bonds and for entities placed on their own, *can show up in Live Overlay and in Home Replay*.
- See [How devices behave](/using/device-rules).

### 👆 Touch areas (new)

- **Your plan picture already shows the TV or the AC?** Give it a touch area in the Floorplan Editor and tap it right where it's drawn, also when it's off. *Touch areas show*: a short flash (default), a faint outline, or nothing. Works also in Live Overlay.
- After a tap, a device **pulses until it answers** (slow IR air conditioners, shutters). A tap on an unavailable device says so.

### 🧭 Floorplan Editor

- **Side plans**: several plans per floor (a garden, a garage), switched with ◀ ▶ on the floor rail.
- **One list of 20 categories**, picked from what a device mainly is; change it per device under **Category** (it also decides Light / Switch / Fan on the card). The Editor lists and filters by category.
- **Bond lights**: one light for the whole bond or one per lamp; light centres can be moved.

### 🖊️ Marker settings, reworked

- **The Card Editor window acts like the card**: click a marker on the preview and its settings open; a tap or long press shows what it would do. Live states stay live.
- **Every value is shown**, and what you didn't change says *automatic* and what it uses. *These settings are per ‹overlay› only*; the name sits under **For all overlays** and can be used for card-mod styling.
- **Follows**, **Counts as on**, **Shown as**, **When it is off**, **Also shows**, **Tap** and **Long press** (new, per kind and per device), all as plain drop-downs. Settings say what the plan really draws.
- **Settings and diagnostic entities never lead** a marker, never count as a bond's part (a LED strip with a router's "Internet access" switch is a lamp again) and never fill the info card.
- **Add your own devices/sensors in Live**: a thermometer as its temperature and humidity chip, the same in the preview as on the dashboard. Devices with nothing to draw aren't offered.
- **Style one marker** with card-mod: every marker carries its name as `data-name` (see [the card reference](/reference/card)).

### 📈 Readings popup
<img width="625" height="477" alt="Popup Readings Graph" src="https://github.com/user-attachments/assets/082a0b1f-7224-4a6f-bb22-e818614e5c97" />

- **Temperature and humidity in one chart**, current values large on top; touch the chart for the values at any time. Follows your light or dark theme.
- **It charts what the marker shows**, plus every temperature and humidity you add under *Also shows*. Works the same for thermometers, sensors and AC chips.
- **Phantoms of thermometers**: you have more than one thermometer in a room and you want just to show the average on your floorplan for that room: Create a Phantom device in Floorplan Editor & put it in the middle of the room. In the Floorplan Card, tap on it for the total with its chart, then one row per thermometer that opens its own chart. Long press: the info card.

### 🩺 Health and 🌡️ Comfort

- **Health follows the device's own battery** (the one Home Assistant lists under *Diagnostic*). A car's or a UPS's charge level is no longer a "low battery" by itself; pick it under **Follows** if you want it there. Settings say when Health shows a device.
- **Comfort uses room temperatures only**: no more NAS, computer or smart-plug chip temperatures. *Use its temperature in Comfort* adds one where you want it.
- A thermometer's chip shows the temperature first, whichever entity Home Assistant calls its main one.

### 🗂️ Info card

- A chip's info card shows its value; readings come before switches; names are shortened, but keep the device name where a bond or phantom has several; no duplicate rows; no technical texts.

### ⚠️ Changes you may notice

- **Bonds** show "2/5" only when you choose *how many are on*; otherwise they're on when any part is on, as the setting says.
- **Health**: a battery Home Assistant doesn't list under *Diagnostic* (e.g. an EV's charge) needs **Follows** to show there.
- **A phantom of thermometers** opens its readings on tap (its info card moved to long press), unless you set its tap.

## 0.12.0 · Your home, now, REPLAYED!

### ⏪ Home Replay (new)

- **Go back in time on the plan**: a round button beside Layers (or in the Overlay Bar) turns the Overlay Bar into the replay rail. Lights, doors, motion, temperatures, the robot and people play back where they happened. Play, pause, speed, 6 to 48 hours; **← Now** returns to the present.
- **Each overlay has its own timeline**: Live events; Lights: how many lights were on; Comfort: the average room temperature (in the heatmap's colours, from the same sensors as the chips) with heating and cooling; Security: openings, motion, the doorbell; Health: offline devices and low batteries; Cleaning: robot runs; Network: devices that dropped off; your own overlays: what ran and what happened.
- **Drag the timeline**: slowly for minute by minute, fast to jump in whole steps; hour marks show where it snaps. ◀ ▶ jump to the next moment of this overlay.
- **The time pill** shows the replayed day and time; tap it to type an exact day and time.
- **Floors**: changing floor during Replay loads that floor at once and keeps the time.
- **Network in Replay**: online and offline per device for every protocol; a signal ring only where the signal was recorded; no links (they are only known for now).
- Nothing is switched in the past: a tap tells you how to get back to Now. Cameras don't show in Replay.

### 🖊️ Card Editor

- **One Card Editor window**, from Home Assistant's card editor and from ✎: card settings, a live preview, and every marker of the overlay to pick, hide or tune.
- **Hide a shortcut** from the Overlay Bar without deleting it (*Show in the Overlay Bar*).
- **Home Replay button**: beside Layers (default), in the Overlay Bar, or hidden.
- **Round buttons** (floors · Layers · Replay): next to a side Overlay Bar they move to the plan's other side, in mirrored order, so the rail keeps its full height.
- **"Acts as"** (light, switch, fan) for any device, in the Floorplan Editor.
- **Bonded lamps** switch together with one tap; a long press lists every member.
- **Camera windows** can be moved and resized; a camera strip layout is available.

### 📡 Network

- **A calmer map**: hubs, coordinators and access points full size, routers a bit smaller, end devices small (the touch area stays).
- **Wi-Fi signal as bars** on the mark; **Matter devices** get the Matter mark.
- **Bluetooth proxies** (ESPHome, Shelly, …) show under Bluetooth like an access point; Bluetooth sensors and beacons as end devices.

### ⚡ Energy

- **The last 24 hours** under the plan again, hour by hour, stacked by source in Home Assistant's Energy colours; tap an hour to see it on the plan. Battery in the legend.

### 🧭 Floorplan Editor

- **Tall (portrait) plans**: zooming in widens the plan to the full width and it scrolls up and down (wheel, trackpad or drag) [#16](https://github.com/JohnKotrolos/ha-device-floorplan/discussions/16).

### 🐞 Fixes

- Temperature and humidity sensors without a device class are recognised (°C / °F, a % sensor named "humid…").
- A device with any camera counts as a camera.
- A device whose sensor has no reading (*unknown*) is no longer shown as offline; offline means unavailable.
- The ✨ *New overlay* banner saves *Add to this card* / *Not now* (and says so when it can't).

## 0.11.0 · …And on the Eleventh Day, Energy Was Created

### ⚡ Energy, a new overlay

Built on your Home Assistant Energy settings, no extra setup.

- **Today, per device and room**: every device from the Energy dashboard shows its kWh on the plan, in Home Assistant's energy colours; rooms with a drawn shape are shaded by what they used.
- **Matches Home Assistant**: a device's energy is found through its own sensors, or the plug it's measured with. Devices with no marker show as one chip per room (tap for the list); what's on no room of this plan is listed as *Not on this plan*. A room's total shows only when it has more than one chip.
- **Under the plan**: the time you look at, the total on the plan, solar or battery, and what the room shading means; the chips and their colours say the rest. Hovering a chip shows its name.
- **Day scrubber**: one compact row right under the plan, from *Today* hour by hour to *Now*; drag or tap, it snaps to full hours. *Now* shows live watts. The summary below it stays on one line, so nothing moves while you drag.
- **Flow lines** (Layers), in the style of Home Assistant's energy distribution: thin lines with a rounded corner and one travelling dot, from the electrical panel to every device and from solar or battery when you have them. The lines start at your **Energy points** (Editor, Step 3, top of *Devices to place*): **Electrical panel**, **Solar** and **Battery**, each the real meter / inverter / battery when Home Assistant's Energy names one (its device, or the sensor itself), otherwise a point you set (dashed, like phantoms). A real one added later can **Replace** the point. Lines as in Home Assistant: devices → panel, solar → panel, battery → panel when discharging, solar → battery when charging. Without an electrical panel there are no lines; admins see a hint.
- **Sub-meters and plugs** follow Home Assistant's *Upstream device*: a plug's line runs into its sub-meter, and nothing is counted twice in totals or room shading.
- **At *Now*, every device using power shows** (the minimum is now 0 W; set one in the card editor to hide standby). A device at 0 W never shows. The card editor shows the values in use.
- **The electrical panel shows the total**: Home Assistant's grid total (all grid meters together), or the total of the devices on the plan when there is no grid meter. Solar and battery show theirs; a point you set is dashed.
- Energy: the dots travel from each device to the electrical panel, as in Home Assistant.
- A new overlay is announced once in the card (admins only) and marked ✨ new in the card editor; for Energy, the announcement points to the Energy points in the Editor.

### 📹 Cameras

Asked for in [#12](https://github.com/JohnKotrolos/ha-device-floorplan/issues/12): cameras in Security and Live, and any device added to Live.

- **Security** shows each camera as its dot, with its picture like in Live (when its trigger fires, or with Layers → Cameras); an unavailable camera is red. *Show cameras* switches them off. Shutters are no longer a security alert: their bar shows the position.
- **Live** shows a camera only while something happens: its own motion, person or ring sensor, or any sensor you pick under **Show in Live when…** (a doorbell with the hallway motion sensor, say). It appears as a small dot where the camera is, with its picture next to it, joined by a line; tap for the big view. **✕** closes it until the next event. For each camera you choose: *show the picture when something happens* or *only with Layers → Cameras*. The trigger list offers motion, door, ring and similar sensors first (*Show all entities* for the rest).
- Camera pictures show up to 2 readings at the top right: a low battery automatically (in orange), or the ones you pick in Edit markers → *Also show* (on the picture; no label / badge for a camera in Live). They never get cut off; the name has the whole bottom bar.
- With 2 or more cameras, Layers → Cameras lists each one with its own tick (per screen); triggers still pop up any camera.
- Each camera has its own colour (dot, line, picture border), so stacked pictures are easy to match; the picture keeps the last frame while the next one loads.
- **Cameras** (Layers in Live, off by default): all your cameras with their picture, refreshed every 10 seconds, whether or not they have a trigger. No video on the panel; unavailable cameras stay out of Live.

### 🃏 Card

- **Add any device to Live**: Edit markers → *Shows in* → Live. It shows while it's active, or while a sensor you pick is on (a 3D printer while its sound sensor hears it). Live and your custom overlays are open for any device; the other overlays show what fits them, and you can hide devices there.
- **Chip counts** match Home Assistant: a light group inside your group counts as one, and bulbs bonded into one lamp count as one (a wall panel showed 10 lights on instead of 7).
- **Appliance status** sits just above the washer / dryer, joined by a line in the status colour (one line per appliance when a pill covers two).
- **Edit markers**: the selected marker always draws with its real name, also when it's hidden or idle in your own overlays (it showed "undefined").
- **Edit markers** lists devices in three collapsible groups per overlay: *On*, *Hidden in*, *Not shown in*.
- **Layers on the plan**: room-wide visuals at the bottom, markers above, windows (camera pictures, appliance status) above the markers and never pushed around by them, popups on top.
- **Picking an entity** in Edit markers uses Home Assistant's own picker: search, full names, device and area.
- Changing a layer's default in the card editor now also applies to screens where a viewer had switched it before.
- **Info chips** (temperatures, ACs, batteries, energy): style Dark, Light, Auto (theme) or Custom, background and size, in their own section with **Reset Info chips**.
- The old *Preview* button in Frame is gone (it opened behind Home Assistant's editor); a full editor with a large live preview is planned for 0.12.
- **The preview keeps the overlay** you're working on (Home Assistant's own preview in the card editor), instead of jumping back to Live after each change.
- **Title**: shows when you fill it in; the extra on/off switch is gone.
- **Security**: "All secure" under the plan when nothing needs attention.
- Card editor: space between a section's header and a box inside it.
- **Card editor sections**: the card settings are clear sections, each with a one-line explanation, one open at a time; **Overlays** starts with your own overlays (+ New overlay).
- Card editor: clearer wording for markers and devices an overlay doesn't show; scroll-edge fades no longer cover settings; dividers line up.
- Shutter positions, AC activity and batteries update right away (any change of an entity redraws it).

### ✏️ Floorplan Editor

- **Fix proportions**: when horizontal and vertical measurements disagree, one click stretches the plan to its true shape, and **Reset proportions** undoes it. Everything placed stays in place.
- **Energy points** (electrical panel, solar / battery): at the top of *Devices to place* in Step 3 until they're placed, then at the bottom with ✓ on plan, like any placed device. A real meter, inverter or battery looks like itself (its own icon and name, as on the plan); without one, a dashed point. Several grid meters in one board: all are listed, **Bond to the panel** seats them together (they stay full devices).
- Floors are listed highest first, then views; a hint shows when a plan isn't linked to a Home Assistant floor (Mark rooms then lists every room).
- A failed save shows **Not saved · Retry**, and is sent again when the connection comes back.

### 🐞 Fixes from your issues

- **Cameras** in Security and Live, and any device in Live (see Cameras above). [#12](https://github.com/JohnKotrolos/ha-device-floorplan/issues/12)
- **Tap area**: every marker is at least 44 px to tap, also when it shows text only (the dishwasher's was tiny). [#9](https://github.com/JohnKotrolos/ha-device-floorplan/issues/9)
- **Drag handles** sit above names and labels in the Editor, so a label no longer blocks placing precisely. [#5](https://github.com/JohnKotrolos/ha-device-floorplan/issues/5)
- **Lamp colours**: a colour set in the Editor always wins; Auto uses the bulb's own colour. [#6](https://github.com/JohnKotrolos/ha-device-floorplan/issues/6)
- **Live undo**: a light you turn off in Live stays a few seconds, faded, so one more tap turns it back on. [#4](https://github.com/JohnKotrolos/ha-device-floorplan/issues/4)
- **Demo**: dialogs close on a tap outside [#8](https://github.com/JohnKotrolos/ha-device-floorplan/issues/8); the robot drives smoother turns instead of stiff zigzags [#7](https://github.com/JohnKotrolos/ha-device-floorplan/issues/7).

### 🛡️ Reliability

- A change made right before a reload is no longer lost; a new plan image replaces the old one only once it's safely saved.
- The appliance "done" state is kept in Home Assistant, shared by every screen (it was in the browser).
- No more background work after a card or the Editor is closed; large robot maps are read off Home Assistant's main loop.
- Ready for upcoming Home Assistant changes to the device registry; stored lamp colours are validated.

### 📝 Documentation

- New [Discussions](https://github.com/JohnKotrolos/ha-device-floorplan/discussions) for help, ideas and show and tell; the issue form points there.
- Guide: a new **Energy** page, with several meters in one board.
- README: one-click install, reference tables (Editor, card, YAML options, card-mod names) and how the project is built.

### 🎮 Demo

- Energy with sample data; scale lines in the tour can be drawn anywhere.

## 0.10.3 · Counting downloads

- Each release now carries a `device_floorplan.zip`, which the Marketplace (and HACS) installs from, so the Marketplace can show how many times Device Floorplan was downloaded. Nothing changes in the integration itself; updating works as usual.

## 0.10.2 · Housekeeping

**Cleaner code and a few fixes.**

- **Shutters**: tapping a device with a shutter opens the card's shutter controls (open / stop / close, position), also when the device's main entity is a sensor (e.g. a Shelly 2PM drawn as a bar).
- **Floorplan Editor**: when the connection to Home Assistant drops and comes back, it reloads by itself; errors show a readable message instead of *[object Object]*.
- **Security, calmer**: by default only what needs attention shows (open, motion, unlocked, alarm). **Layers → All sensors** shows every sensor again; the card editor sets the default.
- **Unavailable sensors in Security** always show, in red with a dashed ring: a sensor that went silent may be a threat.
- **Relays aren't doors**: the "opening" input of a switch or light relay (e.g. a Sonoff ZBMINIR2's wall-switch input) no longer lands in Security, unless it's drawn as an opening or picked in Edit markers.
- **Hidden entities are skipped**: an entity you hid in Home Assistant (e.g. a raw sensor behind a template) is no longer picked automatically in any overlay; picked by hand in Edit markers it still shows.
- **Labels near the edge**: a marker's readings open inwards only when the card really has no room; the space around the plan now counts.
- **Edit markers**: each extra reading has a **Label | Badge** switch (was a small ○).
- The "Edit card → Edit markers on the plan" hint is gone: in the dashboard's edit mode Home Assistant's own overlay covers the card.
- **Floorplan Editor**: the light's Colour row shows on one line again.
- **card-mod**: the card carries the overlay it shows as a class (`ov-live`, `ov-comfort`, …), so you can style one overlay.
- Unused code removed (also the old "The marker shows" selector in the Editor); problems that were silently ignored are now written to Home Assistant's log.
- Every change is now checked automatically with Ruff (Python) and ESLint (JavaScript), next to Home Assistant's and HACS's own checks.

## 0.10.1

Maintenance release: validation without exceptions, README updates. No changes to the integration.

## 0.10.0 · Cleaning the house

**Robot vacuums on the plan: live, with their path, and every room's last cleaning.**

- **Cleaning overlay**: your robot vacuum at its live position and direction, its dock (green while charging) and the **path of the last run**. Works with map integrations that report the robot's position (Xiaomi Cloud Map Extractor, Dreame Vacuum, Roborock Custom Map, AnyVac…).
- **Valetudo** out of the box: Device Floorplan finds Valetudo's map camera (MQTT) and makes a map sensor on the robot's device, with rooms, robot, dock, path and a map picture.
- **Robot vacuum… in the Floorplan Editor** (the plan's ⋮ menu): line the robot's map up with your plan. **Auto-align** from the rooms (by name or Home Assistant's room mapping, also when your plan is drawn a bit narrower than the robot measures it), or by hand: drag, stretch, squeeze, turn, mirror, **Fit to plan**, with the robot's own map picture underneath. The robot's map is never changed. Several robots per plan, and robots that do several floors.
- **Last cleaned**: rooms turn green after cleaning and fade, turn **amber when due** (how often per room: every day … every 30 days, or never), and blue with *cleaning · 40%* while a robot is in them. A legend with a strength slider under the plan.
- **A room counts as cleaned at the end of the run, when the robot did at least 60% of it**: from the robot's cleaned-area sensor or its path, against the robot's own room size (Valetudo) or what it usually cleans there. A quick pass keeps the last real cleaning.
- **Tap a room**: when and by which robot, m² and %, how often in the last 7 days, how long it usually takes, when it is due, and **Clean now** (`vacuum.clean_area`, Home Assistant 2026.3+). Rooms started from the card count as cleaned even for robots that don't say where they are.
- **Tap the robot**: battery, last cleaning, suction / water / mode, consumables (low ones highlighted), dock and station problems, Start / Pause / Dock.
- **Two or more robots on a floor**: each has its own colour (marker, path, buttons).
- **Robots in Live and Health**: the robot moves in Live while it cleans; Health shows its battery at the dock. Without a map it stays where you place it.
- **`due` on the plan sensor**: the rooms due for cleaning, for an automation that cleans them ([example](/reference/automations#clean-what-is-due)). Also `cleaned`, `now`, `clean_log`, `robots`, `pace`.
- **Overlay actions**: your own buttons under the plan in any overlay (tap, hold, status), per floor or for every floor.
- **Floor menu in the card editor**: everything that differs per floor is at the top, now also **Buttons on this floor** (overlay actions and light scenes for that floor); settings for every floor stay below.
- **Room names** follow the Layers menu in every overlay, and step aside when a marker sits on them.
- **Robots in Edit markers**: name and icon also for a robot that isn't placed.

## 0.9.1

- **Contrast background for the Overlay Bar and Side Rail**: dark on a light theme, light on a dark theme, switching with Home Assistant's light / dark mode. The Side Rail's default; *Dark* stays available.
- **No hairline between glued rooms**: where two Rooms meet on one line, the night look and the shutter shading no longer leave a faint line between them.

## 0.9.0

**A tidier Floorplan Editor, Rooms that meet on one line, one frame for the whole house, the Overlay Bar with shortcuts and the Side Rail, and ZHA groups as bonds.**

- **Editor layout**: the top row (with the Device Floorplan icon) runs the full width; the steps, guide and plan sit on the left; the right column starts right under the top row.
- **Selected device in its own card** at the top of the right column; *Devices to place* below it. It closes with ✕ or when you click an empty spot on the plan.
- **Groups start collapsed** (Room, Type, Connection), also after changing the grouping. They open while you search, when there is only one group, or when you open one.
- **✨ Auto-place** sits right next to the *Place devices* step (when there is something to place); **Type**, **Connection** and **Status** are bold.
- **Snap to wall**: the marker's centre moves onto the nearest edge of its Room (it stays on the wall line at every zoom); devices stacked on the same spot move together. A one-time move.
- **Glue Rooms together** ends step 2: draw Room shapes roughly, overlap where Rooms are open to each other, leave a gap for walls. While overlaps are left, the top bar shows **Glue Rooms · N overlaps** and *Place devices* waits. Overlapping Rooms then meet on one line (an edge the overlap covers completely moves onto the other Room's edge, otherwise both meet in the middle); gaps stay walls. Check the result, then *Looks good* or *Undo*; the right column lists what changes.
- **Frame the plan** (after adding an image, or the plan's ⋮ menu): drag four lines to add space around the plan or trim its margin; markers and Rooms never move. Cards use it, or set their own (**Frame and preview** in the card editor).
- **Float over the plan**: the overlay buttons can float over the plan (see-through bar or buttons only) instead of reserving space.
- **Preview** in the card editor: the whole card at a real screen size (wall panel, tablet, desktop, phone or custom).
- **Devices to place** explains the search and the Type / Connection / Status filters; the selected device card has one clean frame; line icons on the buttons.
- **Transparent background**: the image dialog recommends a plan with a transparent background, and says so when an uploaded image has a solid one.
- **ZHA groups** (devices since Home Assistant 2026.11): never on the Network map (no radio of their own); in the Editor a group's card lists its devices and offers **Bond them as one marker**.
- **Appliance progress**: washers and dryers with a progress sensor in % (Midea, SmartThings) show "45% done" when there is no time-left sensor.
- **Drag a wall of a Room shape**: grab an edge (not only a corner) and drag it; it moves straight out or in and its neighbouring edges stretch or shrink.
- **Glue highlights**: overlaps show as orange stripes on the plan (they pulse when you point at *Glue Rooms · N overlaps*); click a pair in the right column to centre the plan on it. After gluing, the moved edges light up green for a moment.
- **One frame for the whole house**: *Frame the plan* on the first floor frames the house. Later floors get no frame dialog: they take the same outer size, and once measured the same scale (1 m is just as long on every floor). **Align with …** shows the first floor faint underneath so you drag the picture into place (skipping keeps it centred); this also puts the network's other-floor markers in the right spot. A later floor that is larger grows the house frame for all floors.
- **Measure per direction**: horizontal and vertical scale are matched separately; when they differ by more than 5% the Measure step warns that the picture may be stretched.
- **The plan fits the card**: in a card with a fixed height (panel, sections grid, wall panels) the plan takes the free space left by title, buttons and legend, never stretched. Masonry cards are unchanged.
- **People overlay removed**: people show in **Live** (and in any overlay picked under *Also show people in*). Cards that opened on People open on Live.
- **Overlay Bar Reloaded**: the buttons sit in **one bar exactly as long as the plan with its frame**, right next to it; what doesn't fit scrolls, with a small chevron at the end. **Bar background** (theme, dark, transparent) and **buttons** (Pill, Tiles, Circles; S / M / L) are separate settings. A faint line separates card overlays, your own overlays and shortcuts. **Hold actions** on overlay buttons (any Home Assistant action, *Reload this page*, *Back to where you were*); **shortcuts** with tap and hold (pages, links, actions, a **browser_mod popup on this browser only**). A **status** on the icon that never changes the button's size: icon colour or dot with up to three rules (printing → green, error → red), or a badge (a count or a short value). **Automatic status** for Lights, Security, Health and Network is one switch, off by default.
- **Side Rail**: the Overlay Bar as a full-height strip at the card's left or right edge, plain icon buttons, dark by default. The editor calls it all the **Overlay Bar** now (where it is, its space, its background).
- **Plan at the top**: in a fixed-height card (also inside a stack or layout that sets the card's height) the plan sits at the top and the bar right next to it; the space left goes below (option: centred).

## 0.8.1

**Floors without losing space, overlays for the whole house, and a comfort colour for every room.**

- **Floor button**: the floor switch is now a round button right next to **Layers**, on its right, never on the plan, with the floor's level from Home Assistant as a small badge (0, 1, -1…). Tap it and a slim floor rail (▲ · floors · ▼) opens towards the plan; pick a floor and it folds back. The plan keeps its full width.
- **Card editor in two parts**: **Per floor**, framed with the floor tabs: the floor's **Markers** and **Rooms on this floor** (custom names, hidden Rooms). Then **Card settings (the whole house, all floors)**: overlays, Rooms look, People, Day & night, Look and tap. *Edit markers* opens on the floor you picked.
- **Network across floors**: a device whose router, coordinator, access point or hub is on another floor shows that device faded at its spot, with a normal line; hover it for its name and floor.
- **Network legend**: smaller and grouped, and it shows only what's drawn (no Wi-Fi or hub entries while only Zigbee is shown). Tap an LQI range (0–99, 100–149…) to hide or show its Zigbee links, like the roles. The Minimum LQI slider and the *Show* section are gone from the Layers menu; a long Layers menu now scrolls.
- **Comfort heatmap**: rooms are open to each other where their shapes touch or overlap (also a thin overlap), and a room without a thermometer (a hallway) gets a gradient from the rooms it opens into, also step by step, slightly faded as an estimate.
- **Appliances**: *Done* clears by itself after 30 minutes (per appliance: 30 min, 1 hour, or only when unloaded); hovering a drum, line or label shows "name · state · time".
- **Device before room**: the AC air flow can be tapped (details) and held, and hover names it; room-wide layers (the motion pulse) sit below the devices.
- **Bond names**: an unnamed bond has the same name on the card as in the Floorplan Editor ("Kitchen Spot ×3", else the first member).
- **Home Assistant 2026.11**:
  - **Child devices** (one outlet of a power strip, one channel of a switch) are part of their parent's marker; give a child a Room of its own in Home Assistant and it becomes its own marker (you can still choose per device).
  - **Main entity of the device**: the entity you mark as the device's main entity in Home Assistant leads its marker automatically.
  - **Green Power** battery-free Zigbee switches show as their own role in Network, without lines.
  - Names: friendly names are on their way out; the card and the Editor now take names from one place that falls back to device + entity name.
  - Install from the **Marketplace** (it replaced HACS): guide and README updated.
- **Edit markers**: works on the values from when it opened (nothing redraws while you edit); *Also show* starts from what the marker shows now, so adding a reading keeps the others. On the dashboard, the info card stays put while its values update.

## 0.8.0

**Comfort heatmap, appliances and a card that tells you more with a tap.**

- **Comfort heatmap**: every room with a shape is coloured from the temperatures on the plan (cool to warm), estimated between sensors, with a legend and a strength slider. Layers in Comfort: room names, heatmap, temperature labels, **climate devices** and AC air flow.
- **A room thermometer beats a built-in sensor**: an AC or thermostat bonded with a thermometer shows the room's temperature and humidity on its chip and in the heatmap. A unit's own (wrong) reading can be left out everywhere (*Count this unit's own temperature*).
- **Appliances** (washer, dryer, dishwasher): draw a drum or a line in the Editor and Live shows what the machine does (water, heat, spin, finished, error). Its label shows for a few minutes after a change, or *Always* / *Never*; **finished stays** ("Done · tap to unload", amber) until you tap *Unloaded*. The label and card follow *Leads in Live*.
- **Info card**: a tap on a bond, phantom or appliance opens a small card next to it: its state, the readings you picked under *Also show* (or all its members), buttons (Unloaded, press buttons, on/off for lamp groups) and *Open ›* for Home Assistant's details. Single devices keep their own tap action; a long press opens the details. Configuration and diagnostic entities are never listed or switched.
- **Hover and explore**: one tooltip for everything on the plan, "name · state". On a touch screen: hold, then slide your finger.
- **AC air flow from the real unit**: draw the AC as a line along the wall (two handles) and set its reach; the air leaves it as a trapezoid with the moving arcs. Auto / Heat-Cool have their own colour unless the unit reports what it's doing. In Live an AC shows only its air flow (temperatures are in Comfort).
- **TV glow**: a TV that is on lights the room from its screen line.
- **Layers for viewers**: each overlay's layers are switched by whoever looks at the card (kept in that browser). The Plan overlay is gone: room names are a layer in every overlay. The Layers button shares the row or column of the overlay buttons when it sits on their side; the overlay buttons use at most ~70% and scroll inside.
- **Edit markers**: devices in alphabetical order, settings open under the row you clicked, the selected marker is always drawn (faded when hidden here), its info card shows as a live preview, and choosing what leads takes it out of *Also show*.
- **Floorplan Editor**: trackpad pinch / Ctrl-⌘ + wheel zooms at the pointer, two-finger swipe pans, arrow keys pan (Shift = bigger steps), + / − zoom, 0 fits. Automatic bonds can get their own name on the plan.
- **Chip card**: tap and hold actions, icon glow while something is on, short value style ("3 on").
- **Fixes**: shutters as a white bar for the closed part; no "Nothing to show" text on an empty overlay; the plan image no longer blinks on updates.

## 0.7.3

- **Room pulse**: motion in a room with a shape shows as a soft breathing outline of the room (presence stays steady, it fades out after motion ends); open-plan neighbours stay clear. Card option *Live → Motion as*: pulse, icons or both.
- **Move whole shapes and bars**: in the Floorplan Editor, press and hold inside a room shape or the middle of a bar to move it as a whole.
- **Combine into one bar**: a shutter and a window contact of the same window can share one bar, driven by the shutter. Shutter closed but the contact open? The bar pulses orange-red.
- **Wi-Fi / LAN map**: with router device tracking (FRITZ!Box and others that report the access point), Network draws each device's link to its router or repeater, solid for cable, dotted for Wi-Fi, a colour per access point, with a count per access point in the legend and the details in the popup.
- **Network layers**: only the options that apply to the connections shown (no Zigbee links, LQI or Refresh with only Wi-Fi / LAN).
- **Card editor**: a switch to hide the *N new · Place them* button.
- **"On this spot" list** opens upwards near the bottom of the plan and stays inside it.
- **Markers near the edge**: extra lines, values and names of a marker close to the bottom, top or sides of the plan now open towards the inside, so they're no longer cut off.

## 0.7.2

- **Daylight that spreads**: closed shutters darken their room, and the rooms next to it too. Windows always let light in, shutters by how far they're open, doors don't count; a corridor or entrance without windows takes the average of the rooms it touches. Light passes where room shapes touch or overlap, never through a gap (a wall). One even layer: no extra darkness where shapes overlap, soft between rooms, crisp at walls.
- **Two sensors, one bar**: put a window sensor and a shutter on the same spot and draw the bar once; the other gets a twin bar beside it, same length, moving with it. **Switch side**, **Next to…** for sensors in different places, and bar ends snap to each other.

## 0.7.1

- **Softer shutter shading**: a room with closed shutters is less dark (about half at most, a little lighter again when it's open to another room), and where it's one open space with the next room (overlapping shapes) the shade fades smoothly across instead of stopping at a hard line. Real walls stay crisp.

## 0.7.0

**Doors, windows and shutters on the plan.** Draw where an opening is, and the card shows it as a bar: light blue while a door or window is open, a white outlined bar for an open shutter, filled as far as an electric shutter is closed. Closed shutters darken their room by day, now also manual ones with a contact sensor. [How it works](/using/openings)

- **Night look**: with a shape for every room, only the inside of the home darkens; walls and the outside keep their colour. Follow the sun now stays in daylight until sunset; the warm dusk tint is an option.
- **Live**: shutters show only while they move.
- **Backup (JSON)** now also keeps room shapes, split spots, *Acts as*, air flow and openings.
- **Fixes**: ACs with many feature switches (Haier, Midea, Tuya…) now pick the climate entity as their main one, so Live shows their climate chip; the chip card's phantom value counts like the card (*5 of 9 on*); Browser Mod sessions are no longer offered as new devices; card-mod styles on the floorplan card survive overlay switches.
- **Guide**: requirements by feature (Install page), doors, windows and shutters.

## 0.6.0 – first public release (beta)

Device Floorplan puts your Home Assistant devices on your own floorplan image and shows what's happening at home, live, on a dashboard card. Lights glowing in their room, night and day, air flow, people, interactive Zigbee map (ZHA): all set up with clicks, no coding.

**Floorplan Editor** (in the sidebar)

- Use the floorplan image you already have, an image from `config/www`, or one of seven sample plans.
- Three guided steps: **Measure** (optional), **Mark rooms** (drag your Home Assistant areas onto the plan, optionally draw a room shape), **Place devices** (Auto-place, click-to-place or drag).
- One plan per Home Assistant floor; export as CSV, JSON backup or PNG.
- **Bond** (several devices on one spot are one device), **Phantom** (one combined value from devices anywhere), **Split device** (each switch or light sits where it acts); no helpers or template sensors to create, nothing changes in Home Assistant.
- Light shapes and colours, AC air flow, new devices placed next to their room automatically.

**Dashboard card**

- Overlays: **Plan · Live · Lights · Comfort · Security · Network · Health · People**, plus your own.
- **Live** shows what's happening right now: lights that are on glow in their real colour, things that are off stay hidden.
- One marker per device per overlay; choose what it shows (leading value, extra readings, badge, icon, tap) with **✎ Edit markers** right on the plan.
- **Day & night**: at night the plan darkens and lights glow, staying inside their room when it has a shape; by day, closed shutters darken their room.
- Several floors in one card, people in their rooms, cover controls, climate chips, an interactive Zigbee map (ZHA) in Network, and a companion chip card.

Best on PC (Editor) and tablets / wall panels (card); phones work but aren't optimised yet. Feedback welcome as [GitHub issues](https://github.com/JohnKotrolos/ha-device-floorplan/issues).
