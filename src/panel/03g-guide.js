// 0.15.6: the guidance system of the Floorplan Editor.
// Level 1 = the guide line next to the steps: what to do now, with its action.
// Level 2 = the Quick Guide, a floating window on the Editor's top layer: every activity of the step as a row (how it
// works, why it matters, optional or not, the effort). The details of an activity open right under it (0.15.7): the
// current one is always open, one other can be opened next to it. It opens by itself on the first visit to a step,
// can be minimised to its header (which keeps the live status), stays closed once closed, and "?" opens it at the
// current activity. Both levels read the same real state of the plan, so they never contradict each other. What's
// New is the same window and the same kind of list: by itself on the first visit to Place devices after an update,
// and any time from Settings & tools.
// Statuses (0.15.7, one standard for all steps): what has been achieved first, then what can be improved. Success,
// information, refinement (optional), warning (possibly wrong), error (failed). An optional thing is never a warning.
// Texts: the doc "DF Quick Guide texts" (edited by John, 8 Dec 2026).

/** What's New is shown once per value; a first-time user never sees it. */
const QG_NEWS = "0.16";
const QG_W = 520; // the guide's width; a minimised guide is narrower and keeps its right edge

/** Activities per step: [id, title, how it works, why it matters, labels, picture, chips [icon, word, hover],
 *  rows [picture, title, text]]. */
const QG = {
  measure: {
    icon: "mdi:ruler", title: "Measure your home", step: 1,
    acts: [
      { id: "one", t: "Measure one length", how: "Set the scale using a known distance.",
        why: "Accurate room sizes, device coverage, indoor positioning and robot vacuum maps.",
        lab: ["A few seconds"], pic: "m1",
        chips: [["mdi:cursor-default-click-outline", "Click start", "Click where the thing you know starts"], ["mdi:cursor-default-click-outline", "Click end", "Click where it ends"], ["mdi:form-textbox", "Type length", "Type its real length in the label of the line"], ["mdi:keyboard-esc", "Esc = cancel", "Esc or ✕ cancels a line you are drawing"]],
        rows: [["m1a", "Pick something you know", "Click both ends of a wall or door whose length you know."], ["m1", "Enter its real length", "Type the distance in the label. Click it again to make changes."]] },
      { id: "two", t: "Measure the other direction", how: "Add a second measurement in the other direction for greater accuracy.",
        why: "Improves accuracy when your floorplan is stretched or not perfectly to scale, without changing its appearance.",
        lab: ["Optional", "A few seconds"], pic: "m2",
        chips: [["mdi:arrow-all", "Drag an end", "Drag the ends of a line to adjust it"], ["mdi:form-textbox", "Click the label", "Click a line's label to change its length or to delete it"], ["mdi:swap-horizontal", "Draw again = replace", "A new line in the same direction replaces the old one"]],
        rows: [["m2", "One across, one down", "Draw the second line in the other direction. It starts with an estimate from the first."], ["m2a", "Adjust any time", "Drag the ends of a line to adjust it. A new line in the same direction replaces the old one."]] },
    ],
  },
  rooms: {
    icon: "mdi:view-grid-outline", title: "Give your rooms shape", step: 2, foot: `Auto-Shape · Powered by <button class="link qgabout" data-act="reshapeabout" title="About ${RESHAPE.name}">${RESHAPE.name}</button>, by ${RESHAPE.by}`,
    acts: [
      { id: "place", t: "Place room pins", how: "Drag each room's pin to the centre of the room, using the crosshair as a guide.",
        why: "Helps DF locate your rooms and automatically place their devices.", lab: ["A few seconds per room"], pic: "r1",
        chips: [["mdi:cursor-move", "Drag & drop", "Drag a room from the list, or click it and then click on the plan"], ["mdi:crosshairs", "Centre", "The crosshair turns green when the pin is centred"], ["mdi:arrow-expand-vertical", "Alignment", "The pin stays level with a centre you found, or with a pin already placed"], ["mdi:keyboard-outline", "Alt = free placement", "Hold Alt to place freely"]],
        rows: [["r1", "Find the centre", "Drag the pin until the crosshair turns green."], ["r1b", "Keep your alignment", "A blue line keeps the pin level with a centre you already found, or with a pin already placed."]] },
      { id: "shape", t: "Watch them take shape", how: "Press Auto-Shape to find your room shapes.",
        why: "Gives your rooms comfort overlays, realistic lighting, occupancy highlights and accurate room sizes.", lab: ["A few seconds"], pic: "r2",
        chips: [["mdi:eye-check-outline", "Review", "Tap a room to see its shape"], ["mdi:vector-polygon", "Edit shape", "The shape button on a room's row opens it for changes"], ["mdi:creation", "Auto-Shape again", "After you add or move a pin"]],
        rows: [["r2", "Review your rooms", "Check that each coloured area follows its room."], ["r2b", "A room takes too much space?", "A room next to it has no pin yet. Place it and press Auto-Shape again."], ["r2c", "No shape found", "The picture gave no shape for this pin, for example outside the walls. Draw it by hand."]] },
      { id: "yours", t: "Make it yours", how: "Review and adjust room shapes where needed. Your manual changes are preserved.",
        why: "Makes lighting effects, comfort overlays and occupancy highlights follow the actual shape of your rooms.", lab: ["Optional", "Less than a minute where needed"], pic: "r3", conn: true,
        chips: [["mdi:arrow-all", "Corner", "Drag a corner to move it"], ["mdi:arrow-expand-vertical", "Wall", "Drag a wall to move it"], ["mdi:plus-circle-outline", "Add", "Click + on a wall to add a corner"], ["mdi:vector-curve", "Bend", "Drag + sideways to bend a wall into an arc; drag it back to the line to make it straight"], ["mdi:minus-circle-outline", "Double-click", "Double-click a corner to remove it"], ["mdi:angle-acute", "Alt = free angle", "Edges snap straight; hold Alt for a free angle"]],
        rows: [["r3", "Adjust if needed", "Only where Auto-Shape missed. Open a room with its shape button and correct it. Your manual changes are kept."]] },
      { id: "focus", t: "Focus on this plan", how: "Hide rooms that don't belong to this floorplan.",
        why: "Keeps your room and device lists relevant to this space.", lab: ["Optional"], pic: "i:mdi:eye-off-outline",
        chips: [],
        rows: [["i:mdi:eye-off-outline", "Hide a room", "The eye on a room's row hides it on this plan. Its devices leave the list."], ["i:mdi:eye-outline", "Bring it back", "Hidden rooms are at the end of the list. The eye shows a room again."]] },
    ],
  },
  doors: {
    icon: "mdi:door", title: "Doors & windows", step: 3, opt: true,
    foot: "This step is optional. Set up only the doors and windows that matter to you.",
    acts: [
      { id: "connect", t: "Assign your devices", how: "Drag a door or window sensor, a shutter or a lock onto its door or window. DF finds the opening for you, or helps you add one.",
        why: "Your doors and windows come alive on your dashboard: see what is open, closed or locked, and control your shutters.", lab: ["Optional", "Seconds per device"], pic: "i:mdi:gesture-tap-hold",
        chips: [["mdi:cursor-move", "Drag & drop", "Drag a device from the list onto its door or window on the plan"], ["mdi:gesture-tap", "Or click", "Under a device, click its door or window. On a door or window's card, + assigns a device"], ["mdi:link-variant", "Suggested", "Where DF is sure, it suggests where a device belongs."], ["mdi:eye-off-outline", "Not on an opening", "A gate or a mailbox sensor leaves the list"]],
        rows: [["i:mdi:gesture-tap-hold", "Drop it on its door or window", "No door or window there? DF proposes one: check its ends, then Create & assign."], ["i:mdi:check-circle-outline", "One device after another", "A door or window can take several devices, like a contact and a shutter."]] },
      { id: "check", t: "Check your openings", how: "Open a door or window to rename it, change its type or its size, or remove it. Add one DF didn't find with + Opening.",
        why: "The doors and windows DF found are proposals. Only the ones you confirm show on your dashboards. The others change nothing.", lab: ["Optional"], pic: "i:mdi:window-closed-variant",
        chips: [["mdi:arrow-expand-horizontal", "Ends", "Drag the round ends of a selected opening to fit it"], ["mdi:pencil-outline", "Rename", "Click the pen next to its name, in its card"], ["mdi:door", "+ Opening", "Click where a door or window is"], ["mdi:trash-can-outline", "Remove", "Not a door or window? Remove it. Undo brings it back"]],
        rows: [["i:mdi:door", "Door, window or passage", "A passage is open floor between rooms. Doors and windows open and close."], ["i:mdi:help-circle-outline", "Not a real door or window?", "Leave it, it changes nothing. Or remove it: DF won't propose it again on this plan."]] },
    ],
  },
  place: {
    icon: "mdi:map-marker-outline", title: "Bring your home to life", step: 4,
    acts: [
      { id: "place", t: "Place your devices", how: "Put your devices where they really are.",
        why: "Your devices show on the dashboard where they really are.", lab: ["One click with Auto-place"], pic: "p1",
        chips: [["mdi:cursor-default-click-outline", "Click to place", "Click a device in the Device Explorer, then click on the plan"], ["mdi:auto-fix", "Auto-place", "Auto-place puts all devices near their room's pin"], ["mdi:magic-staff", "Room wand", "A room's wand auto-places only that room"], ["mdi:magnify", "Search", "Type a name or an entity id to find a device"]],
        rows: [["p1a", "One by one", "Click a device in the list, then click its spot on the plan."], ["p1", "All at once", "Auto-place puts every device near its room's pin. You fine-tune afterwards."]] },
      { id: "spots", t: "Get the spots right", how: "Move approximate devices to their exact spot.",
        why: "Light and effects come from the right place. With every device where it really is, you can see how your Wi-Fi, Zigbee and Bluetooth networks perform and whether a device or a repeater should move. AI assistants understand where things are in your home.",
        lab: ["Optional", "seconds per device"], pic: "p2",
        chips: [["mdi:arrow-all", "Drag", "Drag a device to its exact spot"], ["mdi:check-circle-outline", "Confirm", "Confirm an approximate spot as it is"], ["mdi:eye-off-outline", "Skip", "Skip a device that should not be on the plan"]],
        rows: [["p2", "Dashed amber rings are approximate", "Drag them to the exact spot, or confirm them."], ["i:mdi:close-circle-outline", "Not for the plan?", "Skip a device. You find it again under More."]] },
      { id: "dash", t: "Put it on a dashboard", how: "Show your plan on a dashboard.", why: "Your floorplan becomes a live card.", lab: ["One click"], pic: "p3",
        chips: [],
        rows: [["p3", "I'm ready", "Everything is saved automatically. Press \"I'm ready\" at the top to put the plan on a dashboard."], ["i:mdi:new-box", "Come back any time", "New devices you add to Home Assistant show up here marked New."]] },
    ],
  },
};

/** SN-1 (John 15 Dec 17:26-18:39, DESIGN-DF-SOMETHING-NOT-RIGHT-V1): "Something not right?" at the very end of every
 *  Quick Guide. The user's thought as the title, a friendly answer under it (paragraphs). No links to actions: it
 *  explains and points to where things are. The three usual cases stay in their activities (r2b, r2c, "Not a real
 *  door or window?"), so they are not repeated here. */
const QG_HELP = {
  measure: [
    ["My measurements don't look right", ["A single wrong end point or length changes the scale of your whole floorplan.", "Select the measurement's label to correct its length, or drag its ends to the right points. You can correct it at any time; DF updates room sizes, distances and light reach."]],
    ["My floorplan looks stretched", ["Many floorplan images aren't drawn to the same scale horizontally and vertically.", "Measure the other direction too. When the two scales differ, select Adjust proportions under Scale difference in the Measurements panel to show your floorplan in its true shape. Your devices and rooms stay where they are, and your image file isn't changed.", "Select Reset proportions at any time to return to the original shape."]],
    ["I don't know any real distance", ["Doors are a good reference: most interior doors are about 80 cm wide, and entrance doors about 90 cm.", "You can also continue without measuring. DF then estimates the size of your lights, but room sizes, indoor positioning and robot vacuum maps won't be available until you measure."]],
  ],
  rooms: [
    ["Auto-Shape didn't get my room right", ["Move the room pin towards the centre of the room until the crosshair turns green, then try Auto-Shape again. A pin too close to a wall or doorway may prevent Auto-Shape from finding the correct shape.", "You can also use the room's shape button to adjust its shape manually. DF remembers your changes."]],
    ["Some walls are missing or incorrectly detected", ["Open-plan spaces, gaps in walls and furniture drawn on your floorplan can sometimes make it difficult for DF to recognise room shapes.", "You can draw or adjust the affected room shape manually without changing any of your other rooms."]],
    ["My room shapes overlap or leave gaps", ["Use Glue Rooms to bring overlapping room shapes together along a shared line. Existing gaps are preserved as walls.", "You can also fine-tune the shapes by dragging individual corners or edges."]],
    ["I can't get my room shape right", ["Don't worry — room shapes are optional. Room pins are enough to continue placing your devices.", "Without a room shape, DF uses the detected walls for lighting, but room-based Comfort visualisation and occupancy highlighting won't be available for that room."]],
    ["Lighting doesn't follow my room shapes", ["The walls detected from your floorplan image may not always match the room shapes you've defined.", "Open the floor's menu → General → Lighting boundaries to choose how DF uses detected walls and room shapes to control the spread of light. Select the information icon (ⓘ) to learn how each option works."]],
    ["I can't find one of my rooms", ["DF uses the areas assigned to this floor in Home Assistant. If a room is missing, check that its area exists and is assigned to the correct floor.", "Previously hidden rooms appear at the bottom of the list. Select the eye icon to make them visible again."]],
  ],
  doors: [
    ["I can't find one of my doors or windows", ["DF automatically detects doors and windows from your floorplan image, but some may not be recognised.", "Select + Opening and click where the missing door or window is located. Alternatively, drag its device onto the floorplan. DF will suggest an opening for you to review before selecting Create &amp; assign."]],
    ["My door or window is in the wrong place", ["Drag the round handles at either end of the opening to match its position and size on your floorplan.", "If you see Not on a wall, select Snap to wall to automatically position the opening in the centre of the nearest wall."]],
    ["DF suggested the wrong device", ["Device suggestions are there to help you, but they may not always be correct.", "Open the suggested opening and select Dismiss. DF will remember your decision and won't suggest those devices for that opening again. You can still assign the correct devices manually."]],
    ["My shutter appears on the wrong side", ["DF uses the detected walls to determine which side of an opening faces outside.", "If the shutter appears on the wrong side, check Joins in the opening's settings. Make sure the correct room or Outside is selected for each side."]],
    ["My door opens the wrong way", ["DF tries to recognise the opening direction from your floorplan image.", "You can correct it in the door's settings by changing Opens into or Hinge side."]],
    ["My device is assigned to the wrong part of an opening", ["An opening can have several connected devices, representing the door or window itself, an external shutter, an internal curtain or blind, and a lock.", "Drag the device to the correct part of the opening, or use its ↑ ↓ arrows to move it."]],
    ["My door or window doesn't appear on my dashboard", ["DF shows an opening on your dashboards once you confirm what it is.", "Open its card and choose its kind, or add it yourself with + Opening. Openings DF found by itself stay as proposals until you confirm them. It doesn't need a device: without one, it can show the state of a nearby door or window (Shows the state of)."]],
    ["Light passes through my closed door", ["DF needs a contact sensor to know whether a door is open or closed.", "A closed solid door blocks light, while open doors, glass doors and passages allow light to pass through. Without a contact sensor, DF cannot determine whether your door is closed."]],
  ],
  place: [
    ["My device is in the wrong place", ["Drag the device to its actual location on your floorplan.", "Devices positioned using Auto-place appear near their room's pin with a dashed amber ring. This indicates an estimated position until you move or confirm the device.", "For wall-mounted devices, select the device and use Snap to wall under Position &amp; placement to position it on the nearest wall of its room."]],
    ["I can't find one of my devices", ["Search the Device Explorer by device name, room, model or entity. Check the To place, Placed and More tabs, as your device may already be placed, skipped or assigned to another floor.", "DF normally shows devices belonging to areas on the current floor. Enable Devices from all floors to include devices from other floors.", "New devices added to Home Assistant are automatically highlighted as New."]],
    ["DF hasn't identified my device correctly", ["DF uses information from Home Assistant to identify your devices, but it may not always get it right.", "Select the device and change What is it? in the Device Inspector. This determines its icon, category and how it appears on your dashboards."]],
    ["I have several devices that represent the same thing", ["A lamp and its smart plug, or several Zigbee bulbs in the same light fixture, can be represented by a single marker on your floorplan.", "When DF identifies devices that may belong together, it displays Looks like one thing and suggests creating a Bond.", "You can also position the devices together and select Bond with… under Position &amp; placement.", "Your devices remain independent and continue to work as before in Home Assistant."]],
    ["One of my devices controls several things", ["A two-gang switch or a multi-channel light controller may control lights in different locations.", "Open Device parts in the Device Inspector to represent each controlled item separately and place it where it physically belongs on your floorplan."]],
    ["I don't want a particular device on my floorplan", ["Select Skip to exclude the device from your floorplan without changing anything in Home Assistant.", "You can bring it back at any time from More → Skipped in the Device Explorer."]],
  ],
};
const QG_GH = "https://github.com/JohnKotrolos/ha-device-floorplan";

/** The small pictures, drawn in code so they follow the theme (one style for all: see .qgp in the styles). */
const QG_ROOM = '<rect x="4" y="6" width="66" height="32" class="qw"/>';
const QG_PICS = {
  m1a: `${QG_ROOM}<path d="M14 14H54" class="qa qd"/><circle cx="14" cy="14" r="2.6" class="qaf"/><circle cx="54" cy="14" r="2.6" class="qaf"/>`,
  m1: `${QG_ROOM}<path d="M12 13H62" class="qa"/><circle cx="12" cy="13" r="2.2" class="qaf"/><circle cx="62" cy="13" r="2.2" class="qaf"/><rect x="16" y="18" width="42" height="16" rx="8" class="qpill"/><text x="37" y="30" class="qt">3.2 m</text>`,
  m2: `${QG_ROOM}<path d="M14 14H54M61 11V33" class="qa"/><circle cx="14" cy="14" r="2.2" class="qaf"/><circle cx="54" cy="14" r="2.2" class="qaf"/><circle cx="61" cy="11" r="2.2" class="qaf"/><circle cx="61" cy="33" r="2.2" class="qaf"/>`,
  m2a: `${QG_ROOM}<path d="M14 22H48" class="qa"/><circle cx="14" cy="22" r="2.2" class="qaf"/><circle cx="48" cy="22" r="4" class="qh"/><path d="M54 22h8M59 19l3 3-3 3" class="qa"/>`,
  r1: `${QG_ROOM}<path d="M5 22H69M37 7V37" class="qok"/><circle cx="37" cy="22" r="5.5" class="qokc"/><path d="M34 22h6M37 19v6" class="qok"/>`,
  r1b: `${QG_ROOM}<path d="M37 7V37" class="qa"/><path d="M5 27H69" class="qno"/><rect x="24" y="22.5" width="26" height="9" rx="4.5" class="qpill"/>`,
  r2: '<rect x="4" y="6" width="32" height="15" class="q1"/><rect x="38" y="6" width="32" height="15" class="q2"/><rect x="4" y="23" width="32" height="15" class="q3"/><rect x="38" y="23" width="32" height="15" class="q4"/><circle cx="20" cy="13.5" r="2" class="qaf"/><circle cx="54" cy="13.5" r="2" class="qaf"/><circle cx="20" cy="30.5" r="2" class="qaf"/><circle cx="54" cy="30.5" r="2" class="qaf"/>',
  r2b: '<path d="M4 6H70V21H36V38H4Z" class="q1"/><rect x="38" y="23" width="32" height="15" class="q2"/><path d="M38 6V21" class="qno"/><circle cx="20" cy="22" r="2" class="qaf"/><circle cx="54" cy="30.5" r="2" class="qaf"/>',
  r2c: '<rect x="4" y="6" width="44" height="32" class="qw"/><rect x="51" y="17.5" width="20" height="9" rx="4.5" class="qpill"/><circle cx="56" cy="22" r="1.6" class="qaf"/>',
  r3: '<path d="M8 8H50V22H66V36H8Z" class="q1"/><circle cx="8" cy="8" r="2.6" class="qh"/><circle cx="50" cy="8" r="2.6" class="qh"/><circle cx="50" cy="22" r="2.6" class="qh"/><circle cx="66" cy="22" r="2.6" class="qh"/><circle cx="66" cy="36" r="2.6" class="qh"/><circle cx="8" cy="36" r="2.6" class="qh"/>',
  p1a: `${QG_ROOM}<circle cx="37" cy="26" r="4.5" class="qokc"/><circle cx="37" cy="26" r="1.6" class="qokf"/><path d="M37 9v9M34 15l3 3 3-3" class="qa"/>`,
  p1: `${QG_ROOM}<path d="M37 6V38" class="qno"/><circle cx="18" cy="18" r="3.5" class="qokc"/><circle cx="26" cy="29" r="3.5" class="qokc"/><circle cx="52" cy="16" r="3.5" class="qokc"/><circle cx="58" cy="28" r="3.5" class="qokc"/>`,
  p2: '<circle cx="20" cy="22" r="9" class="qam"/><path d="M33 22h8M38 19l3 3-3 3" class="qa"/><circle cx="54" cy="22" r="9" class="qokc"/><circle cx="54" cy="22" r="2.2" class="qokf"/>',
  p3: '<rect x="9" y="5" width="56" height="34" rx="5" class="qcard"/><rect x="15" y="11" width="20" height="10" class="q1"/><rect x="37" y="11" width="22" height="10" class="q2"/><rect x="15" y="23" width="44" height="10" class="q3"/><circle cx="25" cy="16" r="1.6" class="qaf"/><circle cx="48" cy="16" r="1.6" class="qaf"/><circle cx="37" cy="28" r="1.6" class="qaf"/>',
  px: '<rect x="11" y="13" width="52" height="18" rx="9" class="qpill qsel"/><circle cx="20" cy="22" r="2.2" class="qaf"/><path d="M26 22h18" class="qa"/><path d="M50 18.5l7 7M57 18.5l-7 7" class="qa"/>',
};

Object.assign(DeviceFloorplanPanel.prototype, {
  _qgPic(k) {
    if (k.startsWith("i:")) return `<span class="qgp qgi"><ha-icon icon="${k.slice(2)}"></ha-icon></span>`;
    return `<svg class="qgp" viewBox="0 0 74 44" aria-hidden="true">${QG_PICS[k] || ""}</svg>`;
  },

  /** Where the current step stands, read from the plan itself: which activities are really done, which one is the
   *  current one, and the one-line status. The guide line and the Quick Guide both use it. */
  _qgInfo() {
    const s = this.s, plan = this._plan(), tool = s.tool;
    const def = QG[tool];
    if (!def || !plan || !this.work || !plan.image_url) return null;
    const n1 = (n) => (n === 1 ? "" : "s");
    const o = { tool, def, done: {}, cur: null, status: "", x: {} };
    if (tool === "measure") {
      if (plan.image_type === "angled") return null;
      const sc = this._scale(), n = (sc.h ? 1 : 0) + (sc.v ? 1 : 0);
      // the two scales may differ: that is information, and reshaping the picture is an optional refinement
      const diff = sc.h && sc.v ? Math.abs(sc.h - sc.v) / ((sc.h + sc.v) / 2) : 0;
      o.x = { n, skipped: !n && this._stepsDone()[0], diff: Math.round(diff * 100), stretched: diff > 0.05 };
      o.done = { one: n > 0, two: n > 1 };
      o.cur = !n ? "one" : n < 2 ? "two" : null;
      o.status = n > 1 ? "Your plan is measured." : n ? "1 of 2 measured" : "Ready to measure";
    } else if (tool === "rooms") {
      const st = this._rdStand(), rooms = this._roomsForPlan(true).filter((r) => r.count && !r.ignored);
      const left = rooms.filter((r) => !r.pos && !r.mate).length, floor = !!(plan.kind === "floor" && plan.floor_id);
      const shapes = this.work.shapes || {}, shaped = this._rdIds().filter((k) => shapes[k]).length;
      const sh = s.shaped, just = !!(sh && sh.plan === plan.id && this._undo[this._undo.length - 1] === sh.top && !st.stale);
      const again = !!((st.read || st.none) && (st.pend || st.stale));
      // 0.15.8: "all placed" is the list having nothing left to place, on a floor and on a View alike; unsure =
      // shapes the reader itself marked as a guess and the user has not looked at yet
      const unsure = this._rdUnsure().length, chk = unsure ? ` · ${unsure} to check` : "";
      o.x = { st, left, floor, shaped, just, again, unsure, norooms: !this._roomsForPlan().length };
      o.done = { place: st.pins > 0 && (!left || !st.pend), shape: st.pins > 0 && !st.pend && !st.stale };
      o.cur = s.shapeEdit ? "yours" : !st.pins ? "place" : just || again ? "shape" : st.pend ? (!left ? "shape" : "place") : null;
      o.status = s.shapeEdit
        ? `Refining ${this._areaName(s.shapeEdit)}`
        : !st.pend && st.pins && !st.stale
          ? st.none ? `${shaped} room shape${n1(shaped)} generated · ${st.none} without a shape${chk}` : just || unsure ? `${shaped} room shape${n1(shaped)} generated${chk}` : "Your rooms are ready."
          : floor ? `${st.pins} of ${st.pins + left} rooms placed` : `${st.pins} room${n1(st.pins)} placed`;
    } else if (tool === "doors") {
      // 0.15.13: devices first; nothing is ticked before the user did it
      const rows = this._dwDevices().filter((x) => !x.skip), on = rows.filter((x) => x.on).length;
      // QG-1 (John 12 Dec 03:38): "Check your openings" is optional and never ticked: checking has no end, so a tick can't
      // mean anything (replaces D-22's own-actions tick, which an upgrade of old bars set by itself)
      o.x = { devs: rows.length, on, left: rows.length - on, shaped: this._dwShaped().length > 0, sug: this._dwSugg().length };
      o.done = { connect: rows.length > 0 && on === rows.length, check: false };
      o.cur = rows.length - on ? "connect" : null;
      o.status = !rows.length ? "No door or window devices" : on === rows.length ? "Your doors and windows are ready." : `${on} of ${rows.length} devices assigned`;
    } else {
      let left = 0, approx = 0, inScope = 0;
      for (const d of this.devices) {
        if (!this._inScope(d) || !this._counted(d)) continue;
        const t = this._status(d);
        if (t !== "skipped" && t !== "hiddenroom") inScope++;
        if (t === "unplaced") left++;
        else if (t === "approx") approx++;
      }
      o.x = { left, approx, inScope };
      o.done = { place: inScope > 0 && !left, spots: inScope > 0 && !left && !approx };
      o.cur = left ? "place" : approx ? "spots" : "dash";
      o.status = !inScope ? "No devices on this plan yet" : !left && !approx ? "All devices are on the plan." : `${left} to place · ${approx} approximate`;
    }
    return o;
  },

  /** Level 1: the line next to the steps. Plain words: what to do now, and information only when it applies; no
   *  promise about the result. Its buttons are the step's actions (Shape, Undo, the shape's Reset / Remove / Done). */
  _guideLineHtml() {
    const s = this.s, q = this._qgInfo();
    if (!q) return "";
    const n1 = (n) => (n === 1 ? "" : "s"), x = q.x;
    let ico = q.def.icon, b = "", sm = "", btn = "", cnt = "";
    const pd = s.placing && this.byId.get(s.placing);
    if (pd || s.placingRoom) {
      // 0.15.8: something is being carried onto the plan. One calm line instead of the blue bar; after a room the
      // next one always follows, for a device the user chooses.
      const room = !pd && !EPTS[s.placingRoom];
      ico = room ? "mdi:crosshairs" : "mdi:map-marker-outline";
      b = `Placing ${esc(pd ? pd.name : room ? this._areaName(s.placingRoom) : EPTS[s.placingRoom][0])}.`;
      sm = room ? "Click the middle of its room." : "Click its place on the plan.";
      btn = `${pd ? `<label class="rgq"><input type="checkbox" data-act="queue" ${s.queue ? "checked" : ""}>then the next one</label>${s.sel !== pd.id ? `<button class="btn" data-act="placingdetails">Details</button>` : ""}` : ""}<button class="btn" data-act="stopplace" title="Stop placing (Esc)">Stop</button>`;
    } else if (q.tool === "measure") {
      const next = `<button class="btn ok" data-act="tool" data-tool="rooms">Next: mark rooms →</button>`;
      if (!x.n) { b = "Measure something you know."; sm = "Click its start and its end, then type its real length."; btn = x.skipped ? "" : `<button class="btn" data-act="skip1">Skip this step</button>`; }
      else if (x.n < 2) { b = "One measurement is set."; sm = "Add one in the other direction for greater accuracy."; btn = next; }
      else { ico = "mdi:check-circle-outline"; b = "Your plan is measured."; btn = next; }
    } else if (q.tool === "rooms") {
      const st = x.st, gp = this._gluePending();
      // 0.15.9: the second sentence only once it applies (a shape changed by hand, or drawn before Auto-Shape)
      const own = this._ownShapes();
      const shape = (quiet) => `<button class="btn ${quiet ? "" : "primary"} autobtn" data-act="autoshape" title="Auto-Shape: reads the room shapes from your plan's picture.${own ? " Shapes you changed by hand stay as they are." : ""}"><ha-icon icon="mdi:creation"></ha-icon>Auto-Shape</button>`;
      ico = "mdi:crosshairs"; b = "Drag each room's pin to the centre of the room."; sm = "Use the crosshair to guide your placement.";
      if (s.shapeEdit) {
        const m2 = this._roomM2(s.shapeEdit);
        ico = "mdi:vector-polygon"; b = `Editing ${esc(this._areaName(s.shapeEdit))}${m2 ? ` · <span id="shm2">${m2}</span>` : ""}`; sm = "Drag corners and walls on the plan.";
        btn = `<button class="btn" data-act="shapereset" title="Back to a rectangle around the room's pin"><ha-icon icon="mdi:restore"></ha-icon>Reset</button><button class="btn danger" data-act="shapedel" title="Remove this room's shape"><ha-icon icon="mdi:trash-can-outline"></ha-icon>Remove</button><button class="btn primary" data-act="shapedone">Done</button>`;
      } else if (x.norooms && this._plan().site && this.property && !s.allFloors) {
        // changes 1–7: the site plan holds the rooms with no floor in Home Assistant; the house's are on its floors
        ico = "mdi:information-outline"; b = "No rooms to place on the site plan.";
        sm = "Your house's rooms are on its floors. A room with no floor in Home Assistant (a garden, a driveway) is placed here; All floors shows every room.";
        btn = `<a class="btn" href="/config/areas/dashboard" target="_blank" rel="noopener" data-ha>Open areas</a>`;
      } else if (x.norooms) {
        const any = this._roomsForPlan(true).length > 0;
        ico = "mdi:information-outline"; b = "No rooms to place yet.";
        sm = any ? "No device is assigned to your rooms yet: open a device in HA and choose its area, then come back." : "None of your devices has an area yet. Assign each device to an area, then come back.";
        btn = `<a class="btn" href="/config/areas/dashboard" target="_blank" rel="noopener" data-ha>${any ? "Open areas" : "Create areas"}</a><button class="btn ok" data-act="tool" data-tool="place">Place devices →</button>`;
      } else if (x.just && s.shaped.n) {
        ico = "mdi:check-circle-outline"; b = "Room shapes drawn."; sm = x.unsure ? `${x.unsure} to check, at the top of the list.` : "Review them and adjust where needed."; btn = `<button class="btn" data-act="autoundo">Undo</button>`;
      } else if (!st.pins) {
        cnt = x.floor ? `0 of ${x.left}` : "";
      } else if (x.again) {
        ico = "mdi:creation"; b = "Rooms changed."; sm = "Press Auto-Shape to update the shapes."; btn = shape(false);
      } else if (!st.pend) {
        if (st.none) { ico = "mdi:vector-polygon"; b = `No shape found for ${st.none} room${n1(st.none)}.`; sm = "Draw it by hand with Draw shape in the list."; }
        else { ico = "mdi:check-circle-outline"; b = "Your rooms have shapes."; sm = x.unsure ? `${x.unsure} to check, at the top of the list.` : ""; }
        btn = `<button class="btn ok" data-act="tool" data-tool="doors" ${gp ? 'disabled title="Glue the Rooms first"' : ""}>Next: doors &amp; windows →</button>`;
      } else if (!x.left) {
        ico = "mdi:creation"; b = "All rooms placed."; sm = "Auto-Shape draws the room shapes from your picture."; btn = shape(false);
      } else {
        btn = shape(true); cnt = x.floor ? `${st.pins} of ${st.pins + x.left}` : "";
      }
    } else if (q.tool === "doors") {
      // 0.15.14 (H7, John 10 Dec): optional; "Skip this step" (quiet) until something is connected, then "Next" quiet;
      // green only when the step is finished (every device connected or "not on an opening")
      const next = (ok) => `<button class="btn ${ok ? "ok" : ""}" data-act="tool" data-tool="place">Next: place devices${ok ? " ✓" : ""}</button>`;
      const add = `<button class="btn" data-act="dwadd" title="Add a door or window DF didn't find"><ha-icon icon="mdi:plus"></ha-icon>Opening</button>`;
      const skip = `<button class="btn" data-act="dwskipstep" title="Doors &amp; windows is optional: you can come back any time">Skip this step</button>`;
      if (s.dwAdd) { ico = "mdi:plus"; b = "Click where the door or window is."; sm = "DF proposes the opening there; you check its ends."; btn = `<button class="btn" data-act="dwaddcancel">Cancel</button>`; }
      else if (s.dwNew) { ico = "mdi:plus"; b = "Check the new opening."; sm = "Drag its round ends to fit, then Create in the panel."; }
      else if (!x.devs) { ico = "mdi:information-outline"; b = "No door or window sensors, shutters or locks here."; sm = "This step is optional."; btn = add + next(true); }
      else if (!x.on) { ico = "mdi:gesture-tap-hold"; b = "Drag a device onto its door or window."; sm = `DF finds the opening for you, or helps you add one. Optional.${x.shaped ? "" : ` Shape your rooms in ${dfGo("rooms", "Mark rooms")} and DF finds them.`}`; btn = add + skip; }
      else if (x.left) { ico = "mdi:gesture-tap-hold"; b = `${x.on} of ${x.devs} assigned`; sm = "Drag the next one, or pick its door or window."; btn = add + next(false); }
      else { ico = "mdi:check-circle-outline"; b = "Your doors and windows are ready."; btn = add + next(true); }
    } else if (!x.inScope) {
      const fl = this.floors.find((f) => f.floor_id === this._plan().floor_id);
      ico = "mdi:information-outline"; b = "No devices on this floor yet."; sm = `Devices show up here when their HA area is on ${esc(fl ? fl.name : "this floor")}. For other floors, tick “Devices from all floors” in the list.`;
    } else if (!x.left && !x.approx) {
      ico = "mdi:check-circle-outline"; b = "All devices are on the plan."; sm = "Press “I'm ready” at the top to put the plan on a dashboard.";
    } else {
      b = x.left ? "Click a device, then click on the plan." : "Drag the dashed rings to their exact spot."; sm = `${x.left} to place · ${x.approx} approximate`;
    }
    // H7: the line takes the room left and never wraps the top row; a long text ends in "…", the whole in the tooltip
    const tip = `${b}${sm ? ` · ${sm}` : ""}`.replace(/<[^>]*>/g, "").replace(/"/g, "&quot;");
    return `<span class="rguide"><ha-icon icon="${ico}"></ha-icon><span class="rgt" title="${tip}"><b>${b}</b>${sm ? `<small>${dfTerms(sm)}</small>` : ""}</span>${cnt ? `<span class="rgc">${cnt}</span>` : ""}${btn}</span>`;
  },

  /** Opens the Quick Guide by itself on the first visit to a step (per browser), and What's New on the first visit
   *  to Place devices after an update, for a user who was here before. A minimised guide stays minimised and shows
   *  the dot instead. Called before the toolbar is drawn. */
  _qgAuto() {
    const s = this.s, tool = s.tool, plan = this._plan();
    if (!plan || !plan.image_url || !QG[tool] || s.dialog || this._qgTool === tool) return;
    this._qgTool = tool;
    s.qgShow = null;
    if (tool === "place") {
      if (lsGet("qgNews", "") !== QG_NEWS) {
        lsSet("qgNews", QG_NEWS);
        if (this._wasHere) s.wn = "first"; // WN-1: the announcement
      }
      return;
    }
    if (!lsGet(`qgSeen_${tool}`, false)) {
      lsSet(`qgSeen_${tool}`, true);
      if (s.qgOpen && s.qgMin) s.qgDot = true;
      else Object.assign(s, { qgOpen: true, qgMin: false });
    }
  },

  /** The guide is a window of the Editor, not of the plan: it starts at the top right of the plan, goes where the
   *  user drags it, stays inside the screen and scrolls inside when it is taller than the room it has. It never
   *  moves by itself. Called after every draw, on a resize and while it is dragged. */
  _qgPlace() {
    const box = this.shadowRoot && this.shadowRoot.getElementById("qgbox");
    if (!box) return;
    const W = window.innerWidth, H = window.innerHeight, w = box.offsetWidth, shift = this._qgShift(box);
    let x, y;
    if (this.s.qgBox) ({ x, y } = this.s.qgBox);
    else {
      // WP-1 (John 15 Dec 21:20): a window opens just below the step row, never further down (a banner does not push
      // it), and gets all the height below; the right edge still follows the plan
      const c = this.shadowRoot.getElementById("canvas"), r = c ? c.getBoundingClientRect() : { right: W, top: 0 };
      const tb = this.shadowRoot.querySelector(".toolbar");
      x = r.right - (w + shift) - 12;
      y = (tb ? tb.getBoundingClientRect().bottom : r.top) + 8;
    }
    x = clamp(x + shift, 4, Math.max(4, W - w - 4));
    y = clamp(y, 4, Math.max(4, H - 56));
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
    box.style.maxHeight = `${Math.max(56, H - y - 8)}px`;
  },

  /** How far a minimised guide sits to the right of where the full one starts: its right edge stays, so the button
   *  that expands it is where the one that minimised it was (the stored place is always the full window's). */
  _qgShift(box) {
    return box.classList.contains("min") ? Math.max(0, Math.min(QG_W, window.innerWidth - 8) - box.offsetWidth) : 0;
  },

  /** Level 2: the Quick Guide (or What's New), a floating window in the look of DF's panels. */
  /** SN-1: "Something not right?" for a step: open the first time it is shown for that step, collapsed after that
   *  (kept as the user leaves it while the Editor is open). Each problem opens on its own; the community box last. */
  _qgHelpHtml(tool) {
    const list = QG_HELP[tool];
    if (!list) return "";
    const s = this.s, st = (s.snr = s.snr || {});
    if (!(tool in st)) {
      st[tool] = !lsGet(`qgSnr_${tool}`, false);
      lsSet(`qgSnr_${tool}`, true);
    }
    const on = (s.snrI = s.snrI || {});
    const items = list.map(([t, ps], i) => {
      const k = `${tool}:${i}`, open = !!on[k];
      return `<div class="qgsni ${open ? "open" : ""}"><button class="qgsnq" data-act="snri" data-id="${k}" aria-expanded="${open}"><span>${t}</span>${SVG.down}</button>${open ? `<div class="qgsna">${ps.map((x) => `<p>${dfTerms(x)}</p>`).join("")}</div>` : ""}</div>`;
    }).join("");
    const box = `<div class="qgcom"><b><ha-icon icon="mdi:forum-outline"></ha-icon>Every home is different.</b>
      <p>Something not working as expected, a question or an idea? Share it with screenshots in <a href="${QG_GH}/discussions" target="_blank" rel="noopener">Discussions</a>. Found a bug? Report it in <a href="${QG_GH}/issues" target="_blank" rel="noopener">Issues</a>.</p>
      <small>Please leave private information out of your screenshots.</small></div>`;
    return `<div class="qgsn ${st[tool] ? "open" : ""}"><button class="qgsnh" data-act="snr" data-id="${tool}" aria-expanded="${!!st[tool]}"><ha-icon icon="mdi:help-circle-outline"></ha-icon><span>Something not right?</span>${SVG.down}</button>${st[tool] ? `<div class="qgsnb">${items}${box}</div>` : ""}</div>`;
  },

  _qgHtml() {
    const s = this.s;
    const head = (icon, title, sub, more = "") => `<div class="shhd" data-shgrip="1" title="Drag to move this window"><span class="shgr" aria-hidden="true">⋮⋮</span><span class="asi"><ha-icon icon="${icon}"></ha-icon>${s.qgMin && s.qgDot && !s.wn ? `<i class="qgdot" aria-hidden="true"></i>` : ""}</span><span class="ast"><b>${title}</b><small>${sub}</small></span>${more}<button class="iconbtn qgx" data-act="qgclose" aria-label="Close" title="Close">${SVG.close}</button></div>`;
    if (s.wn === "menu") return this._wnHtml(); // WN-1: What's New from the menu takes the guide's window
    if (!s.qgOpen) return "";
    const q = this._qgInfo();
    if (!q) return "";
    const minBtn = `<button class="iconbtn qgx" data-act="qgmin" aria-label="${s.qgMin ? "Expand" : "Minimise"}" title="${s.qgMin ? "Expand" : "Minimise"}"><ha-icon icon="${s.qgMin ? "mdi:window-maximize" : "mdi:window-minimize"}"></ha-icon></button>`;
    // minimised: the header only, with the live status; it never expands by itself
    if (s.qgMin) return `<div class="shbox qg min" id="qgbox">${head(q.def.icon, q.def.title, esc(q.status), minBtn)}</div>`;
    // a row the user opened stays open only until the current activity changes
    const curKey = `${q.tool}:${q.cur}`;
    if (this._qgCur !== curKey) { this._qgCur = curKey; s.qgShow = null; }
    const chip = (c) => `<span class="shchip" title="${esc(c[2])}"><ha-icon icon="${c[0]}"></ha-icon>${c[1]}</span>`;
    const det = (a) => `<div class="qgdet">${a.chips.length ? `<div class="qgtip">Quick tips</div><div class="shgest">${a.chips.map(chip).join("")}</div>` : ""}${a.rows.map((r) => `<div class="qgrow2">${this._qgPic(r[0])}<span><b>${r[1]}</b><small>${dfTerms(r[2])}</small></span></div>`).join("")}${a.conn ? `<div class="qgconn"><b>Room connections</b></div>${this._connGuideHtml(true)}` : ""}</div>`;
    // Every activity is a card (0.15.8). Finished: one line. Current: always open, the light blue on its top part,
    // the details under it. Any other: opens on a click, one at a time, with an arrow to close it. The top picture
    // stands in for the details: it shows only while the activity is still to do and closed.
    // 0.15.14 (H2): each card's number in a circle on its left border, level with the title: current filled,
    // to do outlined, done green with a ✓ (it replaces the tick inside the card)
    const row = (a, i) => {
      const done = !!q.done[a.id], cur = q.cur === a.id, open = cur || s.qgShow === a.id;
      const num = `<span class="qgnum ${done ? "done" : cur ? "cur" : ""}" aria-hidden="true">${done ? "✓" : i + 1}</span>`;
      if (done && !open) return `<div class="qgact">${num}<button class="qgrow done" data-act="qgshow" data-id="${a.id}" aria-expanded="false"><b>${a.t}</b><span class="qgc">Completed</span>${SVG.down}</button></div>`;
      const top = `<span class="qgl1"><span class="qgl0">${!done && !open ? this._qgPic(a.pic) : ""}<span class="qgh"><b>${a.t}</b><small>${dfTerms(a.how)}</small></span></span><span class="qgl">${a.lab.map((l) => `<i class="${l === "Optional" ? "opt" : ""}">${l}</i>`).join("")}</span></span><span class="qgw">${dfTerms(a.why)}</span>${open && !cur ? `<span class="qgup" aria-hidden="true">${SVG.down}</span>` : ""}`;
      return `<div class="qgact ${cur ? "cur" : ""} ${open ? "open" : ""}">${num}${cur ? `<div class="qgrow">${top}</div>` : `<button class="qgrow" data-act="qgshow" data-id="${a.id}" aria-expanded="${open}">${top}</button>`}${open ? det(a) : ""}</div>`;
    };
    const fin = q.cur ? "" : `<div class="qgfin"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${q.tool === "rooms" ? `Your rooms are ready. You can go on to ${dfGo("doors", "Doors &amp; windows")}.` : q.tool === "measure" ? `Your plan is measured. You can go on to ${dfGo("rooms", "Mark rooms")}.` : q.tool === "doors" ? `Your doors and windows are ready. You can go on to ${dfGo("place", "Place devices")}.` : "Everything is on the plan."}</div>`;
    // a refinement: optional, said after what has been achieved
    const ref = q.tool === "rooms" ? this._lbGuideHtml() : q.tool === "measure" && q.x.stretched
      ? `<div class="qgref"><div class="qgrefh"><ha-icon icon="mdi:tune-variant"></ha-icon><span class="ast"><b>Adjust proportions</b><small>Optional refinement</small></span></div>
          <p>Your horizontal and vertical scales differ by ${q.x.diff}%. DF already accounts for this in its calculations.</p>
          <p>If your picture appears stretched, you can adjust its proportions. If you are unsure about a measurement, check it again.</p>
          <div class="qgrefa"><button class="btn" data-act="fixprop">Adjust proportions</button></div></div>`
      : "";
    return `<div class="shbox qg" id="qgbox">${head(q.def.icon, q.def.title, `Step ${q.def.step}${q.def.opt ? " · Optional" : ""} · Quick Guide`, minBtn)}
      <p class="qgintro">Keep this guide open as you work. It updates with your progress.</p>
      <div class="qgst"><ha-icon icon="mdi:progress-check"></ha-icon>${esc(q.status)}</div>
      <div class="qghd"><span>How it works</span><span>Why it matters</span></div>
      <div class="qgov">${q.def.acts.map(row).join("")}</div>
      ${fin}${ref}${q.def.foot ? `<div class="qgft">${q.def.foot}</div>` : ""}${this._qgHelpHtml(q.tool)}</div>`;
  },
});
