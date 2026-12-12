# Bonds

**Several devices on the same spot, treated as one device.**

Three smart bulbs in one fixture, a 3D printer with its filament unit, a NAS with its drives: in Home Assistant they are separate devices, in your home they are one thing. A bond makes them **one device** on the plan and on the card: one name, one spot, one marker.

<div class="legend">
  <div><img src="/legend/bond-badge.webp" alt=""><b>Bond</b><span>In the Editor: one marker with a green ×N.</span></div>
  <div><img src="/legend/stack.webp" alt=""><b>Same spot</b><span>Separate devices on one spot: grey count. Not a bond.</span></div>
</div>

## When to use it

| Bond them | Keep them separate |
|---|---|
| Bulbs in one lamp | Two wall switches on one plate that drive different lamps |
| A plug right under the device it powers | Devices that only happen to be close |
| A printer and its filament unit (automatic) | Anything you want to see or tap on its own |

::: tip Already have a light group in Home Assistant?
A group helper (e.g. *Dinner table* = 3 bulbs) works like a lamp on its own: it has its own light shape, and a tap switches all of them. Choose one of the two:
- **Use the helper**: place the group and skip its bulbs in the Editor, or
- **Use a bond**: bond the bulbs and leave the helper off the plan.

Not both, or the same lamp appears several times.
:::

## Make a bond

1. In **3 · Place devices**, drag a device onto another one.
2. It lands on exactly the same spot and asks: **Bond them – one device on the card** or **Keep separate – just the same spot**.
3. Choose *Bond them*. Add more by dragging them onto the bond.

![Bond or keep separate](/screens/bond-ask.webp){.shot}

**Bonded automatically.** Device Floorplan bonds a device to another one by itself when it is connected through it, comes from the same integration, has no network connection of its own and its name starts with the other's name or model (*P2S AMS* belongs to *P2S*). Its Inspector shows it in **Bonded devices**, like any bond, with the note *Bonded automatically by Device Floorplan*; ✕ takes one out if the guess is wrong (it becomes its own device on the same spot, and stays out; **Bond again** in its Inspector brings it back). A device is in one kind of bond at a time.

## The bond in the Device Inspector

Click a bonded marker and the [Device Inspector](/using/devices#the-device-inspector) shows the bond: rename it (*Dining lights*), **Bonded devices** with each member and its state (with three or more, ✕ takes one out; it stays on the same spot as its own device; two devices are split with Unbond), the **Primary device** a tap opens, and the usual sections (Position, On the plan it shows, Light on the plan, Picture on the Mobile card). **Unbond…** sits at the bottom (each device gets its own marker at the same spot); to take the devices off the plan, unbond them and remove each. Click a member to open its own details (*‹ Back to bond*): at its bottom, **Take out of the bond…** (it keeps its own marker on the same spot). The Delete key does the same: on a member it takes it out of the bond, on the bond it asks to Unbond.

![A bond in the Device Inspector](/screens/bond-card.webp){.shot}

### Place a member apart

A bond is one marker, but its devices don't always sit in one place: the dryer's plug is behind the machine, its door sensor on the door. Under **Bonded devices → Own spot**, **Place … apart** and click on the plan where that device really is. It gets its own marker **only in the Network and Health overlays**, joined to the bond by a dashed line, so its signal and battery show where it is. Everywhere else the bond stays one marker that shows everything. **Back on the bond's marker** undoes it.

## On the card

A bond is always **one marker**, its members never appear separately; in the card editor's device list it is called *Name (bonded)*, automatic bonds too. Its value comes from its members:

| Members | The bond shows |
|---|---|
| Lights, switches, plugs, covers | Switched together; *2 of 3* in the popup when only some are on |
| Motion / presence | Detected if any |
| Doors and windows | Open if any |
| Temperature / humidity | One chip: average (or lowest, highest, one sensor: set in the card) |
| Batteries (Health) | The lowest battery; offline if any member is offline |

A bond can also be shown outside the plan with the [chip card](/reference/chip) (*2 of 3 on*, tap switches them all).

## Examples

- **Three bulbs in one dining-table lamp**: one lamp above the table; tap switches all three, hold shows each bulb.
- **Printer + filament unit**: bonded automatically; one marker with all its sensors. In **Edit markers** choose what it shows per overlay, e.g. Live: leads with the print status, also shows the remaining time and the AMS humidity; Lights: the chamber light.
- **A plug under the washing machine**: bond them, one marker *Washing machine*.
