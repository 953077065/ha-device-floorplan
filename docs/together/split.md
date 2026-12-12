# Device parts (split devices)

**One device, more than one place: the device sits where its hardware is, what it switches sits where it acts.**

A relay behind the wall switch that powers the ceiling lamp. A wall panel with two relays: one for the WC light, one for the corridor light. A smart plug in the socket, its lamp across the room.

## The rule

- The **device** stays where its hardware is (the wall, the socket). Network and Health show it there: that's where the radio and the battery are.
- Anything it **switches** (a light, switch, cover, fan or climate entity) can get its own spot **where it acts**.
- Each entity shows in **exactly one place** on the card: at its own spot if it has one, otherwise at the device.
- A part's light glows **only where the part is placed**. The device (the *controller*) lights only what you choose for it by hand in its own **Light on the plan** (for example a panel's **Screen glow**), from its own main entity. A part that isn't placed yet shows no light: place it, or use **Auto-place**.

## Make one

1. Place the device where the hardware is.
2. A device with two or more controllable parts (lights, switches, covers, fans, valves) shows **Device parts** at the top of its Device Inspector. Not for a camera, robot, climate, media device or appliance: "What is it?" decides.
3. **Auto-place** puts each part near its room (its Home Assistant area, else the room named in its name, one of the area's aliases, or a word only one room on the plan has: "Living shutter" → Living Room), approximate (amber dot). Or press **Place** next to one part and click on the plan (the lamp on the ceiling).
4. Every member of a split (the device and each part) carries a small deep rose branch badge at its top left on the plan, and the legend explains it. Selecting the device or a part draws deep rose dashed lines between them. The device and every part show the same **Device parts** section: the device (marked *Controller*) and all its parts, the one you are on marked *This part*, each with a button to show it on the plan. While it has parts on the plan, the device shows as a *Controller* in the Editor, unless you chose its type yourself.
5. Click a part: it has its own **Light on the plan** (shape, size, colour), independent of the device and of the other parts. A new light part starts with the light you had set on the device. The light sits where the part is: to move the light, move the part. A relay that switches a lamp: set **Acts as: Light** (Advanced) and the card treats it as a lamp (bulb icon, Lights overlay, glow).
6. A device that isn't detected (one relay switching a lamp elsewhere): **Advanced → Place a part elsewhere**.

## Take parts off the plan

- **Several parts** (a controller): **Device parts → Remove parts from the plan…** lets you tick the ones to take off (Select all for all of them); on a part's own card, **Remove from the plan…**. They stay parts of the controller, shown as *Not placed*, ready to place again.
- **One part** (made with *Place a part elsewhere*): **Unsplit…**, on the part's card or in Device parts. The part goes and the device is one marker again; it takes back the part's light (type, size, colour), on its own marker: drag the light where it belongs.
- **The controller itself**: **Remove from the plan** takes only the controller off; its placed parts stay where they act.
- The Delete key does the same as these buttons. Every action asks first (except the Delete key) and Undo brings it back.

Even better, if you like: in Home Assistant open the relay's entity → ⚙ → **Show as → Light**. Device Floorplan moves the spot to the new light by itself, and every other dashboard sees a light too. The device at its hardware spot stays what it is (a wall switch never turns into a lamp).

Searching for an entity also helps: a row says *Relay 2 · part of this device · can sit where it acts*.

## On the card

| Overlay | Shows |
|---|---|
| Live, Lights, Security, custom | Each placed entity as its own marker (its own icon and name; tap switches that entity) |
| Network, Health | The device only, at its hardware spot |

The device itself shows only what's left (sensors, signal, battery), and nothing in Live if nothing is left. Hover a relay's marker: *Through Wall panel · Wi-Fi*. If the device goes offline, its placed entities show as unavailable.

## Lights behind a wall switch

A wall switch with light channels (Aqara, Sonoff, Shelly…) is one device in Home Assistant, and its lights belong to it. In the Editor:

1. Place the **switch** where it is on the wall. The *Type → Lights* filter shows it too, because it has a light.
2. Open its card → **📍 Split: it controls something elsewhere** → **Place where it acts** for each light (the lamp over the coffee table, the ceiling light).
3. Click each light spot to give it its shape and colour.

The lights then glow where the lamps are, and the switch stays a switch on the wall.

## Buttons and remotes are not split devices

A wireless button or remote (Aqara, Hue Dimmer, IKEA, Matter buttons…) has no switch in Home Assistant: it only sends **events** (*pressed once*, *pressed twice*), and an automation turns the lights on. Home Assistant doesn't know which lamp it controls, so there is nothing to split:

- place the **button where it physically is** (the wall, the coffee table): Network and Health show it there (battery, signal);
- place the **lights where they are**: they are normal lights on the card (Live, Lights, glow).

Split devices are only for devices that switch something themselves (a relay, a wall switch with light channels, a panel with relays).

## Examples

- **Relay behind the wall switch**: device at the wall, its light on the ceiling.
- **Wall panel with two relays**: the panel on the corridor wall, *Relay 1* in the WC, *Relay 2* in the corridor: three places, one device.
- **Plug and lamp**: either split it (plug at the socket, the lamp spot where the lamp is), or simply place the plug at the lamp: easier, only the Network view is slightly off.

