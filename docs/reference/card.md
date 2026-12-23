# Dashboard card

The easiest way to add the card is **I'm ready → Add to dashboard** in the Floorplan Editor. You can also add it like any other card: search for **Device Floorplan** in the card picker.

![The card on a dashboard](/screens/card.webp){.shot}

::: tip What a tap does
**Lights, switches, plugs and fans** switch on / off. **Covers, locks, ACs and thermostats** open their controls (open / stop / close, position, mode, target). **Readings** open a popup with the last 24 hours. **Hold** (or right-click) always opens the details. Change it per kind or per device in the card editor.
:::

## On the dashboard: calm by design

The card shows your plan and its **overlay buttons**. That's all there is to do on the dashboard:

| Overlay | What it shows |
|---|---|
| **Plan** | The plan with your room names. |
| **Live** | **What is happening at home right now**: lights that are on (just their glow), switches and plugs that are on, covers while they move, ACs that run, motion (in a room with a [shape](/using/rooms#room-shapes-optional) the whole room gently pulses: a breathing outline while motion is detected, steady for presence, fading out after; open-plan neighbours stay clear. Option *Motion as*: pulse, icons or both), open doors and windows, unlocked locks, media playing, appliances running. Things that are off are hidden (option: faint), lights can show as markers instead of glow. Shutters appear only while they move; doors, windows and shutters with a drawn [opening](/using/openings) show as bars instead of markers. |
| **Lights** | Only lights (and switches or plugs that run lights), with a soft **light pool** where each lamp shines. Tap to switch; **All off** (asks first), **All on** and your own **light scenes** below the plan. |
| **Comfort** | Room temperature and humidity per sensor, as calm chips (*21.0 °C · 69.6 %*). ACs and thermostats get a [climate chip](#climate-chips). |
| **Security** | Doors and windows, motion, locks, alarm panels, smoke / leak / gas sensors and cameras. Alerts are highlighted. |
| **Network** | How each device connects (Zigbee, Wi-Fi / LAN, Matter, Bluetooth, Z-Wave), at its box spot for [split devices](/together/split). See [Network](#network). |
| **Health** | Battery levels (red when low) and devices that are offline. |
| *Your own* | [Custom overlays](#custom-overlays) you create in the card editor. |

**One device, one marker per overlay.** Each overlay shows a device once, using one of its entities (the *leading* one: icon, colour, on/off, tap). Its other sensors are in its popup, or shown as small extra lines if you add them (see [Edit markers](#edit-markers)). The look follows the kind of device everywhere: round markers for lights, switches, doors and motion; the climate chip for ACs and thermostats (compact in Live and your own overlays, full in Comfort); reading chips for temperature and humidity; battery chips.

Close markers spread out side by side so each stays readable; a thin line points to the real spot. Markers get smaller with the card: in a narrow column or the editor's preview they scale down instead of covering the plan.

### Tapping

| Tap on | Does (default) |
|---|---|
| A light, switch, plug or fan | Switches it on / off ([bonds](/together/bonds): all of them) |
| A cover (blind, shutter, garage door, gate) | Its controls: open / stop / close and the position. Bonded covers: each one plus *All* |
| A reading (temperature, humidity, battery) | A popup: each reading with its value and the last 24 hours |
| An AC, thermostat or lock | Home Assistant's controls |
| A phantom | Its devices with their values (and a graph for readings) |
| A device in Network | Its connection, role, signal, the path to the coordinator and the devices connected through it |
| A person | Home Assistant's details of the person |
| Anything else | Home Assistant's details (more-info) |

### What works with what

| | All integrations | Signal sensor enabled | ZHA + admin user | Zigbee2MQTT | Users without admin rights |
|---|:-:|:-:|:-:|:-:|:-:|
| States, values, taps, popups | ✓ | ✓ | ✓ | ✓ | ✓ |
| Connection icon in Network | ✓ | ✓ | ✓ | ✓ | ✓ |
| Signal in the popup (dBm, %, LQI) | | ✓ | ✓ | ✓ (linkquality sensor) | ✓ |
| Zigbee roles, LQI ring, links, path | | | ✓ | not yet | |
| *N new · Place them* hint | | | admins only | | |

## How the plan is built

Everything on the plan sits in one of five layers. Each layer has its own rules, so things never fight over the same spot.

| Layer (bottom → top) | What's in it | How it behaves |
|---|---|---|
| 1. **Plan** | The picture of your floor, the night look | Doesn't react to taps |
| 2. **Rooms** | Room shading (heatmap, energy, last cleaned), motion and presence glow, room names | Tap a room for its details |
| 3. **Markers** | Device icons, info chips (temperatures, energy…), camera dots | Spread out automatically so none overlap |
| 4. **Windows** | Camera pictures, appliance status ("Drying · 2 min", "Ready to unload") | Attached to their marker with a connecting line, placed after the markers; never pushed around by markers, they only avoid each other and the plan's edges |
| 5. **Popups and menus** | Info cards, device lists, the Layers menu | Above everything; tap outside or ✕ to close |

## Several floors

A card can show several plans: at the top of the card editor, floor tabs **1 · 2 · +** like Home Assistant's stack editors, each tab one plan from the Floorplan Editor. The card opens the first floor (or the one you last looked at on that screen).

On the card a round **floor button** sits right next to the **Layers** button, on its right (with one floor, Layers keeps that spot), with the floor's level from Home Assistant as a badge (0, 1, -1…). Tap it: it turns into a slim floor rail opening towards the plan (▲ · floors, highest on top · ▼); pick a floor and it folds back into the button. Swipe up / down on a touch screen also changes floors. The plan always keeps its full width.

Switch floors from other cards too: `floor:` in the action, or `?floor=first_floor` in a link (see below).

**With a [property](/using/property)** the floor rail shows the whole place: the site plan, the house's floors, other buildings and side views. **Floor when the card opens** (card editor) chooses where the card starts. On the site plan the house's devices sit in place on the house, and with **House picture over the site plan** (Look) the house's own picture shows on top, at the strength you choose; viewers switch it under Layers.

## Pinch to zoom & swipe

In the card editor, next to **Tap** and **Long press**:

- **Pinch to zoom**: two fingers zoom the plan (1× to 4×), Ctrl + wheel or a trackpad pinch on a computer. While zoomed, one finger moves the plan, a quick tap still opens a marker, and **Fit** (bottom right) glides back. Markers, people and labels keep their size; the plan and its light effects grow. **Off by default**, so wall panels stay as they are. In YAML: `zoom: true`.
- **Swipe to change floor**: up / down for the next floor, left / right between plans of one floor (touch screens, on by default, `floor_swipe: false` turns it off). While zoomed in, a swipe moves the plan instead.

## Network

- **Icon** = connection: Zigbee, Wi-Fi / LAN, Matter, Bluetooth, Z-Wave. No values on the plan; the signal is in the device's popup.
- **Colour and shape** = role: coordinator (amber diamond), router / repeater (blue square), hub or bridge (blue square), end device (green), other devices (grey), unavailable (red).
- **Ring** = Zigbee link quality: 0–99 red, 100–149 orange, 150–199 yellow-green, 200–255 green. It comes straight from ZHA; you don't need to enable any LQI sensor.
- **Lines**: Zigbee links between placed devices (ZHA), coloured by LQI, and dashed lines from devices to their hub or bridge.
- **Links to another floor**: a device here whose router, coordinator, access point or hub is on another floor shows that device **faded at its spot** from its own floor, with a normal line. Hover it for its name and floor. For Zigbee this is shown for devices without a router next to them on this floor, with their strongest link. It works best when your floor plans line up (same outline and scale).
- **Wi-Fi / LAN from your router**: with a router integration that tracks network devices and reports the access point (FRITZ!Box: *Configure* → device tracking on), each Wi-Fi / LAN device gets a line to the router or repeater it's connected to: **solid = cable, dotted = Wi-Fi**, one colour per access point. The router and repeaters are found by name among the devices on your plan and show as diamonds (*Router / access point*). The legend counts the devices per access point (*FRITZ!Box: 30 Wi-Fi, 6 cable*), the popup shows the access point, cable or Wi-Fi, the Wi-Fi network and the IP. The ring is the device's own signal sensor (good / fair / weak), when it has one.
- **Legend** under the plan: tap a role to hide or show it, tap an **LQI range** to hide or show its Zigbee links, **Refresh** reloads the Zigbee data (the time of the last update is next to it; it also refreshes by itself every few minutes while Network is open).
- **Layers**: show **several connections at once** (Zigbee + Matter, for example) or *Default*, lines and legend on or off. Only what applies to the connections shown is offered: with just Wi-Fi / LAN there's no Zigbee links, LQI or Refresh. What a viewer picks is remembered on that screen.
- **Popup**: connection, role, LQI / RSSI, the **path** to the coordinator, and **Connected devices**: for a router, the Zigbee devices that connect through it; for a hub or bridge, the devices behind it. Tap one to highlight it on the plan.

## Climate chips

ACs and thermostats get one chip: the mode as a word and colour (*Cooling* blue, *Heating* orange, *Dry* / *Fan* teal, *Off* grey and dimmed), the target (*Set 24°*) under it, then the room temperature large with the humidity under it. It uses what the unit reports: *Idle* when the mode is on but it isn't running; no humidity (or 0 %) → no humidity line; no target → no *Set* line. On a narrow card only the icon and the numbers stay.

Temperature and humidity readings use the same look as the right half of a climate chip: the temperature large, *💧 68%* small under it.

## Bonds, phantoms and split devices

A [bond](/together/bonds) is always **one** marker, with the bond's name from the Floorplan Editor (no badge on the card: it is one device). Its value is combined: lights *2 of 3* in the popup, sensors one chip with the average, batteries the lowest. A [phantom](/together/phantoms) looks like any other reading or marker; its devices keep their own markers and its popup lists them. A [split device](/together/split) shows each placed entity where it acts; Network and Health show the device at its hardware spot.

For sensors you choose how a combined value shows: **Comfort → Bonds and phantoms with several sensors show** average, lowest or highest (default for all), or per bond / phantom in the device list (**Value on the plan**, including *one sensor*). The popup shows the combined value large and every sensor below it.

## Day & night

Your home follows the natural rhythm of the day: at night the plan darkens and the lights that are on glow where they are, in their own colour and brightness; by day daylight comes in through your windows and doors, the sun draws its patches on the floor, and at night the moon shines in.

![The Lights overlay at night](/screens/card-night.webp){.shot}

Card editor → **Day & night** (the switch at the top turns it all on or off):

| Setting | Default | What it does |
|---|---|---|
| **Preview** | Live | **Day**, **Live** or **Night**: how the card looks, right away, in the card editor only. Day shows your shutters and curtains open; your real devices don't move. |
| **Night begins** | Follow the sun | **Follow the sun**: day until sunset, then gradually darker until the sun is 6° below the horizon (and the other way round at dawn). **Scheduled**: night from *Night starts* to *Night ends*, with a 30-minute fade. **Match HA theme**: night while Home Assistant uses its dark theme. **Always night**. |
| **Darkness** | 70 % | How dark the night gets. Viewers can change it on their own screen in Layers → **Night**. |
| **Night tone** | Cool blue | **Cool blue** or **Neutral** (darker, no colour). |
| **Dim inactive devices** | On | Devices that are off or idle get softer at night; active ones (a lamp on, motion, an open door) stay bright. |
| **Sunrise & sunset colours** | Off | With *Follow the sun*: a soft blue tint at sunrise and a warm one at sunset while the light changes. |
| **Sunlight & moonlight** | On | Natural light enters through your windows, following the position of the sun and moon: soft light inside the windows, sun patches on the floor (long in the morning and evening, short at noon), moonlight at night, stronger the fuller the moon. Roller shutters and blinds shorten a sun patch, curtains and sliding shutters narrow it. Needs [True North](/using/property). |
| **Weather** | Automatic | Clouds soften the daylight and the sun. Automatic uses your first weather entity; or pick one. |
| **Doors & windows** | On | Daylight comes in through your doors and windows and fades into your rooms. Closed shutters and curtains keep it out. Rooms the daylight doesn't reach are darker by day, up to about half. |
| **Apply to overlays** | Live, Lights | The overlays that show the night. Comfort, Security, Network and Health stay in daylight unless you add them. |

How the light finds its way:

- **Walls** stop light; **openings** let it through: every door, window and passage DF found in your floorplan, and the ones you set up. A **closed solid door** stops it; windows and **glass** doors let it through, open or closed. A door without a sensor follows its **[When no sensor is connected](/using/openings#doors-and-windows-without-a-sensor)** setting.
- **Rooms:** a room with a [shape](/using/rooms) is its shape; a room with only its pin is the floor its walls close in. Only the inside of your home changes: walls get half the night, and everything outside the home, and every see-through part of your floorplan picture, keeps its colour.
- **Lamps** light the darkness that is there: at night, and by day in a dark room (shutters down, deep inside the home). Their glow fades out softly. The shape of each light pool comes from the Floorplan Editor ([light shapes](/using/light-shapes)); without one, a lamp is a bulb of about 1.5 m.
- **After updating to 0.16.2:** open the Floorplan Editor once on each floor, so DF keeps the doors and windows it finds there. Until then rooms aren't darkened by day.

### Sun & Moon layer

In **Live** and **Comfort**, **Layers → Sun & Moon** shows the sun's path through the day (hour dots every 3 hours), where the sun is now, a compass and a card with **Sunrise**, **Sunset** and **Daylight**. At night: the moon's path, the moon in its phase, **Moonrise**, **Moonset** and **Phase**. It needs True North and your home's location; it's on by default in landscape, never in portrait, and hidden while you zoom in. Times follow your Home Assistant profile (12 / 24 h).

[Doors & windows](/using/openings) show in **Live** and **Security** as they are (**Realistic**: doors swing, shutters roll, curtains draw) or as bars (**Classic**), as set in Card editor → Live → *Doors & windows show as*. At night they darken with the plan. Tap one for its window with the details and controls.

Room names turn light at night and stay readable; markers and chips are never darkened by the night layer.

::: info No location in Home Assistant?
DF works out the sun and the moon from your home's location (Settings → System → General). Without it, it uses the Sun integration, and without that the times of *Scheduled*.
:::

## People

Card editor → **People** → **Add person**:

- **Person**: the person entity (picture, home / away).
- **Room sensor 1**: any entity whose state is a room: Bermuda's *Area* sensor, ESPresense, a room-presence or template sensor, a phone's area sensor.
- **Room sensor 2**: used when sensor 1 is unknown or reports a room that isn't on this plan (e.g. sensor 1 = watch, sensor 2 = phone).
- **Position from Sextant** (shown when the [Sextant](https://github.com/davidcoulson/sextant) integration is installed): the person appears where Sextant places them, inside their room, and glides when they move. When Sextant is unsure it falls back to the room sensors. Device Floorplan lines Sextant's map up with your plan by itself, from the rooms both know (same Home Assistant areas).

The state is matched to a room pin by the area's name, its id or one of its aliases. The person's picture (or initials) sits at that room's pin; several people in one room sit side by side.

| Situation | On the card |
|---|---|
| Home, room known | Avatar at the room pin |
| Room sensor reports low confidence (attribute `confidence` below 0.5 / 50 %) | Avatar faded, dashed |
| Home, no room known | In the **Home** row under the plan (Live) |
| Away | Not shown |

![People in their rooms](/screens/card-people.webp){.shot}

**Show people in these overlays** decides where they show: **Live** is ticked unless you untick it; tick other overlays to add them there too.

## In the card editor: everything adjustable

Open the dashboard's edit mode and edit the card. It has two parts:

- **Frame** (card settings): *Space around the plan*: the plan's default from the Floorplan Editor, or **custom for this card** (same on all sides, or per side; + adds space, − trims).
- **Space for the buttons** (Overlay buttons): **Reserve space** (the plan fits beside them) or **Float over the plan**; the plan then uses the whole card.
- **Per floor**, in a frame with the floor tabs: for the floor you picked, **Markers** (the **Edit markers** button) and **Rooms on this floor** (custom Room names, Rooms hidden on the card). Nothing else depends on the floor.
- **Card settings (the whole house, all floors)**: the floor the card opens with and swiping · title and card ID · **Overlay buttons on the card** · **Overlays** (each built-in overlay, Light scenes, Custom overlays) · **Rooms** (how names look, where they show) · **People** · **Day & night** · **Look and tap behaviour**. Overlays are the same on every floor.

- **Overlay buttons on the card**: which ones and in which order (drag), the one shown when the card opens, **where the buttons are** (below, above, left or right of the plan, or hidden), the **bar background** (theme, dark, transparent), the **buttons** (Pill, Tiles, Circles), the **size** (S / M / L) and **labels** (icons and labels, or icons only). **Overlay names** renames them. See [Button bar](#button-bar).
- **Live**: which kinds of devices it shows, **things that are off** hidden (default) or faint, values next to icons, **lights show as** glow only (default: no light markers, lights that are on just glow, tap the glow to switch off; switch lights on in the Lights overlay) or markers. **Doors & windows show as** Realistic (as they are; new cards) or Classic (bars, as before; cards made before 0.16).
- **Lights**: switches and plugs that run lights, brightness of lamps that are on, lamps that are off (faint, normal or hidden), All off / All on buttons.
- **Comfort**: humidity, humidity-only devices, ACs and thermostats as climate chips, how bonds and phantoms combine sensors.
- **Security**: **Alert me when doors or windows are open** (always, at night, or during specific hours: From / Until, also across midnight), **Also show alerts in** (other overlays that show the red alert of a door or window, e.g. Live; Security always does), **show all sensors when Security opens** (off: only open, active or unavailable sensors show; viewers can change it in Layers → All sensors), closed doors and idle sensors small and faint, cameras.
- **Network**: connections shown by default, the Layers button, Zigbee links and their minimum LQI, hub links, Wi-Fi / LAN links, legend, connection names next to icons, only weak signals.
- **Health**: low-battery threshold, only problems.
- **Tap behaviour** per kind: switch on/off, details, readings popup or nothing.
- **Look**: marker size (at full width; smaller cards scale down), **markers** with icon and text or icon only, reading chips (dark glass, light, follow the theme), device names, title.

### Edit markers

The **Card Editor window** shows the card with all its settings beside it. Open it from Home Assistant: **Edit dashboard** → **Edit** on the card → **Open the Card Editor**. Press **Done**, then **Save** in the card editor: Home Assistant saves the dashboard (the card itself never writes your dashboard).

**Pick an overlay** with the buttons under the plan; the chips at the top of a marker's settings switch it too.

**Click a marker on the preview** (or in the list) and its settings open on the right. A tap or long press on the preview shows what it would do on the dashboard ("Would open: details"), without switching anything. The ✕ on the selected marker hides it in this overlay.

The marker's settings show every value in use; what you didn't change says **automatic** and what it uses. *These settings are for ‹overlay› only*, except the last part:

- **Show on the plan in** (the overlay's name): whether the device's marker shows in this overlay. *Shown by default*: the overlay shows it by itself because it fits; turn it off to hide it there. *Added by you*: in Live and your own overlays you can add any device that has something to show.
- **Follows**: which of the device's entities the marker follows (icon, colour, on / off, value). Offered only where there's a real choice; settings and diagnostic entities never lead. In **Health** it's the battery: automatically the device's own (the one Home Assistant lists under *Diagnostic*); pick another one, such as a UPS's or a car's charge level, here.
- **Counts as on** (bonds, where on / off changes the marker): *if any part is on*, or *how many are on* (shows 2/5).
- **Shown as**: what the plan draws: icon, chip, picture, touch area, glow, a camera's dot. **Icon**: change it where an icon is drawn.
- **When it shows** (Health) and **When it is off** (Live): hidden, or faint so it can be tapped on again.
- **Picture** (devices with a picture): *Shows as On when [entity] is [value]* and *Highlight when [entity] is [value]*.
- **Also shows**: readings drawn under the marker, e.g. a 3D printer: *Printing* · *1 h 20 min left* · *AMS 38 %*. *Automatic* lists only lines that are really drawn. **+ Add a reading**; *Show settings entities too* for the rest. One line can be a **badge** on the marker's corner.
- **Tap** and **Long press**: *Automatic* says in words what it does here (switches it, opens its details, readings with history, info card); or pick an action, a page or a popup.
- **For all overlays**: the **Name on the card**, and *Use its temperature in Comfort* for a device whose temperature Comfort doesn't use by itself.

**The list** below the settings: search, then the markers on this overlay, the ones hidden here (**↩ Show**) and, in Live and your own overlays, devices you can add. **People**: click a person for their person, room sensors and the overlays that show people.

**Style one marker with card-mod**: see *Style one marker* above; every marker carries its name as `data-name`.

### Readings popup

Thermometers, sensors and AC chips open a readings popup (tap or long press, as set). It shows the current values large, with the last 24 hours below:

- **Temperature and humidity share one chart**: temperature on the left axis, humidity on the right. Touch or hover the chart for both values at that time.
- **It charts what the marker shows**: its own values, plus every temperature and humidity you add under *Also shows* (one line each; a second line of the same kind is dashed and named in the legend). Other readings (battery, CO₂, …) get their own small graph below.
- **A phantom of thermometers** shows its own value first (worked out the phantom's way: average, lowest, highest or one sensor), then one row per thermometer with a mini chart. Tap a row for that thermometer's chart; **‹** goes back. A tap on such a phantom opens the readings, a long press its info card.
- **Details ›** opens Home Assistant's own dialog for each sensor.
- The colours follow your theme. Change the lines with card-mod: `--dfc-rt` (temperature) and `--dfc-rh` (humidity).

### Light scenes

Under **Light scenes**, **Add scene**: a name, an icon, the lights, and a brightness (0 = off). Or set the lights the way you want them and press **Save the lights' current state**: on / off, brightness and colour of each light are kept. You can also run a Home Assistant scene or script instead. The scene buttons appear in the Lights overlay; the active one is highlighted. Scenes are stored in the card only. Scenes for one floor are in the floor menu at the top (**Buttons on this floor**), scenes for every floor under *Card settings*.

### Overlay actions

Your own buttons under the plan, shown in one overlay: a name, an icon, what a tap and a hold do (any Home Assistant action, a page, a popup on this browser with browser_mod) and a status on the button (a dot, a colour, a count or a value). Buttons for one floor are in the floor menu at the top (**Buttons on this floor**); buttons for every floor under *Card settings → Overlay Bar*. In **Cleaning** the robot's own Start / Pause / Dock come first (option: off). See [Robot vacuums](/using/robots).

### Rooms

Room names placed in the Floorplan Editor (step *Rooms*) show on the **Plan** overlay. Choose the overlays they appear in, the style (text, text on a chip, chip with the room's icon) and the size; rename single rooms under **Custom room names**, or hide them for the card.

### Custom overlays

Under **Custom overlays**, **Add overlay**: a button name, an icon, and **which devices**:

- **By kinds**: tick the kinds it shows (lights, covers, doors and windows, temperature, humidity, battery…) and put them **in order**: for each device the first kind it matches **leads** (its look and tap), every other ticked kind it matches becomes a small extra line. With *Lights · Temperature · Humidity · Battery* a lamp shows as a light, a thermometer as *21.4°* with *💧 55 %* and its battery under it. New devices of those kinds join automatically.
- **Only devices I add**: starts empty; add devices in **Edit markers** (**+ Add**). Good for *Plants* or *Kids' rooms*.

**Lights show as** markers or glow only, as in Live. Per device, Edit markers always wins.

## Switch the overlay from other cards

Use this when the card is part of your own dashboard, for example a wallpanel with a top row of chips: tapping a chip shows the matching overlay. The simplest way is the [chip card](/reference/chip), which also glows for the overlay that's showing. Set the overlay buttons to **Hidden** if you only want to switch from outside.

Overlay names: `live`, `lights`, `comfort`, `security`, `network`, `health`, your custom overlays' IDs (e.g. `custom1`), or `reset` (back to the card's default overlay).

### 1. The action (every screen)

Give the card a **Card ID** in the editor, e.g. `hall`. Then any button, chip, script or automation can call:

```yaml
action: device_floorplan.show_overlay
data:
  card_id: hall
  overlay: comfort
  floor: first_floor        # optional: also switch the floor (plan id, name or level)
```

Every screen showing that card switches: the wallpanel and your phone together.

A **Tile** card in your top row:

```yaml
type: tile
entity: sensor.indoor_temperature
tap_action:
  action: perform-action
  perform_action: device_floorplan.show_overlay
  data:
    card_id: hall
    overlay: comfort
```

An **automation** that shows Security on the wallpanel when the alarm is armed:

```yaml
triggers:
  - trigger: state
    entity_id: alarm_control_panel.home
    to: armed_away
actions:
  - action: device_floorplan.show_overlay
    data: { card_id: hall, overlay: security }
```

### 2. A link (this screen only)

Navigate to the dashboard with `?overlay=` (and / or `?floor=`) in the address. Only the screen you tap on switches. It applies every time you tap, and the card removes the parameters from the address afterwards:

```yaml
tap_action:
  action: navigate
  navigation_path: /wallpanel/home?overlay=network&floor=G
```

With several floorplan cards on one view, add `&card=hall` so only that card switches.

## Inside your own dashboard layout

Want the floorplan inside a bigger design, such as a wallpanel with its own menu rail next to the plan? Put it in one of Home Assistant's own **stacks** (horizontal stack, vertical stack, grid) and shape the layout with [card-mod](https://github.com/thomasloven/lovelace-card-mod) on the stack.

::: tip Why a stack and not a Button-Card field?
Home Assistant opens a card's visual editor only for cards it can reach: on the dashboard itself or inside its stacks and grid. A card placed in a *custom field* of another custom card (Button-Card, for example) only offers the outer card's YAML, and the ✎ **Edit markers** pen can't reach it either. In a stack: **Edit** the stack → **Show visual editor** → pick the floorplan's tab, and the full card editor, including Edit markers, is there.
:::

An example: a panel with a menu rail (1 part) and the plan (8 parts), one gradient background for both, and the floorplan blending into it. The rail buttons switch the plan's overlays with the [`device_floorplan.show_overlay`](#_1-the-action-every-screen) action, so the card's own overlay buttons are hidden.

```yaml
type: horizontal-stack
grid_options:
  columns: full
  rows: auto
card_mod:
  style: |
    :host {
      display: block;
      box-sizing: border-box;
      min-width: 0;
      background: linear-gradient(160deg, rgba(42,52,72,0.95) 0%, rgba(22,24,30,0.98) 70%);
      border: 1px solid rgba(90,169,255,0.18);
      border-radius: 14px;
      padding: 8px;
      overflow: hidden;
    }
    #root {
      display: grid !important;
      grid-template-columns: minmax(0, 1fr) minmax(0, 8fr);   /* rail : plan */
      column-gap: 8px;
      align-items: center;
    }
    #root > * {
      min-width: 0 !important;
      width: 100%;
      margin: 0 !important;
    }
cards:
  # Left: the menu rail
  - type: vertical-stack
    cards:
      - type: button
        name: Home
        icon: mdi:home
        tap_action:
          action: perform-action
          perform_action: device_floorplan.show_overlay
          data: { card_id: panel, overlay: live }
      - type: button
        name: Lights
        icon: mdi:lightbulb-group-outline
        tap_action:
          action: perform-action
          perform_action: device_floorplan.show_overlay
          data: { card_id: panel, overlay: lights }
      - type: button
        name: Comfort
        icon: mdi:thermometer
        tap_action:
          action: perform-action
          perform_action: device_floorplan.show_overlay
          data: { card_id: panel, overlay: comfort }
      - type: button
        name: Security
        icon: mdi:shield-home-outline
        tap_action:
          action: perform-action
          perform_action: device_floorplan.show_overlay
          data: { card_id: panel, overlay: security }
  # Right: the floorplan, without its own frame
  - type: custom:device-floorplan-card
    plan: ground_floor
    card_id: panel
    buttons: { position: hidden }
    card_mod:
      style: |
        :host { display: block; min-width: 0; }
        ha-card {
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
        }
```

- Change **`plan`** to your plan's id and keep the same **`card_id`** in the card and in the buttons.
- Any card works in the rail: [chip cards](/reference/chip) (they also glow for the overlay that's showing), Tile, Button-Card, Mushroom… Only the floorplan itself needs to sit directly in the stack.
- Prefer the card's own overlay buttons? Leave out `buttons: { position: hidden }` and the rail.
- Card-mod styles on the floorplan card stay in place when you switch overlays. Put the layout (grid, background) on the **stack**, as above: the stack doesn't redraw, so the layout holds.

### Style one marker

Every marker and chip on the plan carries its name (the name on the card) as `data-name`, and the card carries the overlay that's showing as `ov-<overlay>`. With card-mod you can style one device in one overlay, without touching the others:

```yaml
type: custom:device-floorplan-card
plan: ground_floor
card_mod:
  style: |
    /* The kitchen thermometer, only in Live: teal and a little see-through */
    ha-card.ov-live [data-name="Thermometer LCD Kitchen"] {
      --dfc-c: #26a69a !important; /* the card sets its colour on the marker itself */
      opacity: .8;
    }
```

- Rename a device on the card (marker settings → For all overlays → Name) and use that name here.
- `ov-live`, `ov-lights`, `ov-comfort`, `ov-security`, `ov-health`, … and your own overlays by their id. Leave it out to style the device everywhere.

## Button bar

The overlay buttons sit in **one bar, exactly as long as the plan with its frame** (as wide as the plan above or below it, as tall as the plan on its left or right) and right next to it. What doesn't fit scrolls inside the bar: a small chevron at the end shows there is more (and one at the start once you scrolled); tap it to scroll. A faint line separates the card's overlays, your own overlays and shortcuts.

- **Side Rail** (left or right, under *Where the Overlay Bar is*): instead of a bar next to the plan, a strip over the **full height of the card at its edge**, with plain icon buttons, in **Contrast** by default (dark on a light theme, light on a dark theme; or dark, or theme colour). Space and button style don't apply to it, so the editor hides them.
- **Overlay Bar background**: contrast (dark on a light theme, light on a dark theme), theme colour, dark, or transparent (the buttons alone).
- **Buttons**: Pill, Tiles or Circles; **size** S / M / L; labels or icons only.

Under **Overlay Bar → Overlay Bar: hold, status and shortcuts**, each button has its own row:

- **Overlay buttons**: tap switches the overlay as always. **Hold** can run any Home Assistant action, *Reload this page* or *Back to where you were*.
- **Shortcuts** (**Add shortcut**): your own buttons with a name and icon. **Tap** and **hold**: the details of the status entity, any Home Assistant action (open a dashboard page, a link, run an action…), a **popup on this browser only** (needs [browser_mod](https://github.com/thomasloven/hass-browser_mod); pick any card for the popup), *Reload this page* or *Back to where you were*.
- **Status** (from entities you pick) never changes a button's size; it sits on the icon:
  - **Icon colour** or **Dot**, with up to three rules, the first that matches wins, e.g. a printer: `running, prepare` → green, `failed, pause` → red.
  - **Badge**: how many entities are active, or a short value (at most 4 characters, e.g. *62%*).
  - *When* takes states (`on, open, printing`) or a number test (`>50`); empty means on / open / armed / unlocked.
- **Automatic status** (off by default, one switch for the card): Lights shows how many of the lights the Lights overlay shows are on; Security a dot when a door or window is open, the alarm armed or a lock unlocked (not shutters); Health an amber dot when a battery is low or a device offline; Network a dot when a device is offline. Each button can turn it off or use its own status instead.

In a card with a fixed height (wall panel, sections grid) the plan sits at the **top**, the space left goes below; *Frame → Plan position* can centre it instead.

```yaml
plan_position: top        # top | centre
buttons:
  position: left           # bottom | top | left | right | rail_left | rail_right | hidden
  bar: contrast           # contrast | theme | dark | clear
  shape: pill             # pill | tiles | circles
  size: m                 # s | m | l
  auto_status: false
  actions:
    live: { hold_action: { action: reload } }
    health:
      hold_action: { action: navigate, navigation_path: /home-health }
      status: { mode: custom, entity: [sensor.home_health], show: dot, rules: [{ when: critical, color: "#E5534B" }, { when: warning, color: "#f0b45c" }] }
  shortcuts:
    - name: 3D Printer
      icon: mdi:printer-3d-nozzle
      status: { mode: custom, entity: [sensor.printer_status], show: color, rules: [{ when: "running, prepare", color: "#2e9e5b" }, { when: "failed, pause", color: "#E5534B" }] }
      tap_action:
        action: fire-dom-event
        browser_mod: { service: browser_mod.popup, data: { title: 3D Printer, content: { type: entities, entities: [sensor.printer_progress] } } }
```

## YAML

Everything the editor sets is plain YAML; only what differs from the defaults is stored.

```yaml
type: custom:device-floorplan-card
plans: [ground_floor, first_floor]  # or plan: ground_floor (one floor)
title: Home
overlays: [live, lights, comfort, security, custom1]
default_overlay: live
overlay_names: { live: Home }
buttons: { position: left, style: icons, bar: dark, shape: tiles, size: s }   # see Button bar
live: { show: [lights, motion, openings, climate] }
lights:
  brightness: true
  all_on: true
  scenes:
    - name: Movie night
      icon: mdi:movie-open-outline
      lights: [light.sofa, light.tv_strip]
      brightness: 20
comfort: { humidity: true, combine: average }   # average | min | max
network: { connections: [zigbee, matter], min_lqi: 80, legend: true }
health: { low: 25, only_problems: true }
rooms: { show_in: [plan, comfort], style: pill, size: m, names: { kitchen: Kitchen & dining } }
people:
  - { entity: person.anna, room: sensor.anna_watch_area, room2: sensor.anna_phone_area }
people_in: [security]   # also in Security; Live shows people unless people_live: false
night: { mode: sun, start: "20:00", end: "07:00", overlays: [live, lights], strength: 70, style: moon, dim_quiet: true, warm_dusk: false, daylight: true, weather: weather.home, shutters: true }
custom_overlays:
  - { id: custom1, name: Downstairs, icon: mdi:stairs-down, kinds: [lights, covers] }
tap: { cover: more-info, reading: readings }
look: { size: 38, chips: auto, markers: icon, names: hover }
devices:
  <device_id>: { icon: mdi:ceiling-light, name: Dining, tap: toggle, hide_in: [security], add_to: [custom1] }
  <printer_id>:                                  # per overlay: lead, extra lines, icon, tap
    per: { live: { lead: sensor.p2s_print_status, extras: [sensor.p2s_remaining_time, sensor.ams_humidity] } }
  bond:<bond_id>: { value: max }              # bonds and phantoms (ph:<id>): average | min | max | one (+ one: sensor.x)
card_id: hall
```

Older configurations (`plan`, `show_states`, `names`, `default_view`, `look.dock`, `look.values`) keep working.

Admins see a small **N new · Place them** button when new devices are waiting. Hide it with `hide_admin_hint: true`, or the card editor's *Hide the “N new · Place them” button*.
