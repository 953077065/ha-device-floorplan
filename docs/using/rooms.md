# 2 · Mark rooms

Room pins tell Device Floorplan where each Home Assistant area is on the plan. Auto-place uses them to put every device in the right room.

## Place the rooms

The right column lists **Rooms on this floor**: the Home Assistant areas on this floor, with their placement status (**All placed** when every room has its pin) and one bar: rooms with a shape solid, rooms with only their pin lighter. **Show devices** shows the markers and each room's device counts while you work on rooms. Rooms with devices come first; areas without devices are listed under **Empty rooms** (you can still pin them, their name shows on the card).

- **Drag** a room onto the plan: the room's pin lands centred under the pointer, exactly where the card will show it. Drop it in the middle of that room, or
- **click** a room, then click on the plan. With *then next* ticked, the next room is picked automatically. Press **Esc** to stop.

![All rooms on the plan](/screens/rooms-done.webp){.shot}

**Aim for the centre.** While you drag a room's pin, a crosshair shows the exact spot: four lines run from it to the nearest walls. A pair of lines turns **green** when the spot is in the centre between its two walls, and the crosshair snaps there lightly. A centre you found is kept while you move on: move down and the crosshair stays between the left and right wall (the line it holds on turns **blue**), even where the room gets wider. Hold **Alt** to place freely.

**Auto-Shape: the room shapes come from the picture.** Nothing is drawn while you place the names. The line next to the steps says what to do now, and its **Auto-Shape** button reads the walls from your plan's picture and gives every room on the plan its shape, all at once. **Undo** takes them back. Review them and adjust where needed. A room's row then says *On plan · Auto-Shape*; a room with only its name says *Pin placed*, and *No shape found* when the picture gave none (a name outside the walls, like a balcony): draw that one by hand.

- Every name on the plan takes part: the space is shared among them. A room that takes too much space has a neighbour without a pin: place it and press **Auto-Shape** again.
- A shape you draw or change yourself is yours: Auto-Shape never touches it. Shapes you drew before are not touched either.
- After you add, move or remove a room's pin, the line says *Rooms changed* and **Auto-Shape** updates the shapes.
- While you adjust a shape, the same line shows the room's name and size, with **Reset**, **Remove** and **Done**.

**Remove a room from the plan.** Tap its pin on the plan: it gets a blue ring and an **×**. The × removes the room at once, its pin and its shape together; the notice that follows has **Undo**, which brings both back. Dragging the pin back onto the list, or *Remove … from the plan* in the room's menu, does the same. To keep the pin and drop only the shape, use *Remove the shape* in the room's menu: it also acts at once, with Undo.

**How rooms connect.** Instead of overlapping rooms, DF keeps them connected through their openings and the border line. Auto-Shape reads what lies between two rooms from the picture: a door, or open floor. On the cards the light passes there: open floor joins two rooms (a lamp's light, daylight, the Comfort colours), a door lets daylight through. Two rooms that share one open space end on the same border line. You never overlap or glue rooms that Auto-Shape made.

**Light follows the walls, the same way for every room.** DF keeps the walls it read from the picture with the plan, without the furniture inside a room's shape. A lamp's light falls in straight lines and stops at the first wall, so a doorway lets a soft wedge of light into the next room. It is the same whether a room has only its pin or a shape: a shape you adjust can only make it more exact. Furniture never casts a shadow; a piece in the wall colour that lies outside the room's shape counts as wall until the shape covers it. The layer **Walls** (Layers, in Mark rooms) shows these walls.

**Pictures that read best.** A plan with openings where the doors are reads best. A door leaf drawn half open across a doorway is read as wall: it can hide the connection between two rooms and stop the light there. You don't need doors in the picture: they come from DF itself.

**Rooms to check.** After Auto-Shape, a room says *Check the shape* when the reader itself was unsure: the room lies mostly outside the walls, or it shares one open space with other names, so the border between them is a guess. These rooms sort to the top of the list. Change the shape, or open it and press Done if it is fine.

**The Quick Guide.** The **?** next to the steps opens a small window: every activity of the step as a row (what it is, why it matters, whether it is optional), with the details of what you are doing now right under its row. It opens by itself the first time you enter a step and follows you as you work. Drag it anywhere by its header, minimise it to its header (it keeps showing your progress), or close it with the ×. **What's New** is under Settings & tools → Discover & Learn.

Drag a room's pin to adjust it. **✕** removes it from the plan. When all rooms are placed, **Done, place devices →** appears.

## Room shapes (optional)

Each pinned room's row has a shape button (*Draw the room's shape*; *Edit the room's shape* once it has one). Press it and a four-corner shape appears around the room, with a small toolbox you can move around the plan:

- drag the **corners** onto the room's inner edges; edges snap straight when they're close to horizontal or vertical (hold **Alt** for a free angle);
- press and hold **inside the shape** and drag to move the whole shape;
- drag an **edge** to move that wall straight out or in; its neighbouring edges stretch or shrink with it;
- **+** in the middle of an edge: a **click** adds a corner (L-shaped rooms), a **drag sideways bends the wall into an arc** (a bay window, a round corner); drag it back to the line to make it straight again. **Double-click** a corner to remove it;
- **Overlap or gap? (only for a shape you draw by hand)** Where two rooms are open to each other (an open-plan kitchen and living room, a corridor, a door), let their shapes **overlap a little**: light flows between them. Where there is a wall, leave a **small gap**: light stops there. All other rooms stay visible in their own colour while you draw, so you see where shapes meet;
- **Reset** (back to a rectangle around the pin), **Remove**, **Done**.

### Glue Rooms together (shapes drawn by hand that overlap)

Draw shapes **roughly**: no need to fit them exactly against each other. Where two Rooms are open to each other, let them overlap a little; where there is a wall, leave a small gap. Gluing then does the exact fitting.

While Room shapes overlap, step 2 isn't finished: the top bar shows **Glue Rooms · 3 overlaps** and *Place devices* waits. Press it: overlapping Rooms meet on one line, so they are properly connected. An edge that the overlap covers completely (a corridor against a long wall) moves onto the other Room's edge; the long edge stays where it is. When both edges are covered, they meet in the middle. **Gaps are never touched**: they stay walls. The right column lists what changes, pair by pair.

Check the shapes on the plan, then **Looks good** or **Undo** (top bar). Glued Rooms still count as open to each other (light and the Comfort heatmap pass between them). A bent wall is never moved by gluing (it is almost always an outside wall).

**Room sizes:** once the floor is measured, each room with a shape shows its size (m², or ft² with US units) in the room list and the shape tool, on the card's room popup and the phone's room page. The plan sensor has `area_m2` for each room and `floor_area_m2` for the floor (where rooms overlap in an open plan, that part counts once), for automations and assistants.

The shape is see-through while you draw. After **Done** the room shows its outline in its own colour, and its row a ✓. Overlap shapes only at an opening (a door, open floor); along a wall keep each shape just inside the wall, close to it, so no bright line shows at night. The light follows the walls read from the picture (see above); *Done, place devices →* never waits for shapes.

## Rooms that are not on this plan

A balcony on another floor, a garage in a separate building… The eye on each room shows whether it is on this plan: an open eye means visible. Press it to **hide** the room:

- its devices leave the device list, the counts and Auto-place;
- they wait in a collapsed **Hidden rooms** group at the bottom of the list, where you can still place one as an exception;
- a hidden room shows a crossed eye; press it to bring the room back.

If the room already has devices on the plan, you're asked whether to keep them or take them off too:

![Hiding a room with placed devices](/screens/hide-room.webp){.shot}

Hidden rooms are stored in Home Assistant per plan, and undo works.

## No rooms?

Rooms come from Home Assistant areas. The step's guide (**?**) links straight to them:

- **No areas yet**: **Create areas** opens Home Assistant's Areas page (your Editor work is saved), **How areas work ↗** opens Home Assistant's docs.
- **Areas, but no devices in them**: your rooms are listed under *Empty rooms*. Open a device in Home Assistant and choose its area, then come back.

Or skip this step and place devices by hand.
