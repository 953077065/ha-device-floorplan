/*
 * Device Floorplan – planner panel (v0.5.1).
 * Plain web component, no build step. Talks to the integration through
 * hass.callWS and uploads images through the authenticated HTTP endpoint.
 */

const WS = "device_floorplan";
const VERSION = "0.16.2";

/** Colour temperature (K) → rgb (Tanner Helland approximation), for light colours (#112). */
function kelvinRgb(k) {
  const t = Math.max(1000, Math.min(12000, k)) / 100;
  const c = (v) => Math.round(Math.max(0, Math.min(255, v)));
  const r = t <= 66 ? 255 : c(329.698727446 * Math.pow(t - 60, -0.1332047592));
  const g = t <= 66 ? c(99.4708025861 * Math.log(t) - 161.1195681661) : c(288.1221695283 * Math.pow(t - 60, -0.0755148492));
  const b = t >= 66 ? 255 : t <= 19 ? 0 : c(138.5177312231 * Math.log(t - 10) - 305.0447927307);
  return [r, g, b];
}

/** A stored light colour ("k:2700" / "#ffaa00") → css colour, or null for Auto. */
function lightCss(col) {
  if (!col || col === "auto") return null;
  if (col.startsWith("#")) return col;
  if (col.startsWith("k:")) return `rgb(${kelvinRgb(Number(col.slice(2)) || 3000).join(",")})`;
  return null;
}
const DOCS = "https://johnkotrolos.github.io/ha-device-floorplan/";
const LS = "device_floorplan_";
// 0.11: the Energy overlay's two points, placed like devices (Step 3 → Energy points).
const EPTS = { __energy_panel: ["Electrical panel", "Where your electrical panel / house meter is: every device's flow line goes here."], __energy_source: ["Solar", "Where your solar inverter is: the solar flow starts here."], __energy_battery: ["Battery", "Where your home battery is: the battery flow starts here."] };
const EPT_ICON = { __energy_panel: "mdi:flash", __energy_source: "mdi:solar-power-variant", __energy_battery: "mdi:home-battery" };
// Until the 0.11 release: offer the dummy points even when a real one exists (for the release screenshots).
const STATIC = "/device_floorplan_static";
const BRANDS = "https://brands.home-assistant.io"; // 0.14.9.8: no "_/": a missing logo fails, so our own icon shows

const CONN = {
  zigbee: { label: "Zigbee", short: "ZB", color: "#0891b2" }, // 0.15 #4: off amber (amber = attention)
  network: { label: "Wi-Fi / Ethernet", short: "Wi-Fi", color: "#2563eb" },
  bluetooth: { label: "Bluetooth", short: "BT", color: "#7c3aed" },
  matter: { label: "Matter / Thread", short: "Matter", color: "#0f766e" },
  zwave: { label: "Z-Wave", short: "Z-Wave", color: "#be185d" },
  other: { label: "Other / cloud", short: "Other", color: "#6b7280" },
};
const CONN_ORDER = ["zigbee", "network", "bluetooth", "matter", "zwave", "other"];

/** 0.12.1: the one category list (Floorplan Editor, card), in its agreed order. */
// 0.13.9.19: appliance types (Floorplan Editor → Appliance type).
const APPL_KINDS = { washer: "Washing machine", dryer: "Dryer", dishwasher: "Dishwasher", oven: "Oven", fridge: "Fridge", coffee: "Coffee machine", air_purifier: "Air purifier", dehumidifier: "Dehumidifier", printer: "3D printer", vacuum: "Robot vacuum", mower: "Robot lawn mower", other: "Other appliance" };
const GROUPS = {
  lights: ["Lights", "mdi:lightbulb-outline"],
  plugs_switches: ["Switches & plugs", "mdi:power-socket-eu"],
  climate: ["Climate", "mdi:thermostat"],
  covers: ["Covers", "mdi:window-shutter"],
  contacts: ["Doors & windows", "mdi:door"],
  motion: ["Motion & presence", "mdi:motion-sensor"],
  security: ["Security", "mdi:shield-home-outline"],
  safety: ["Safety", "mdi:smoke-detector-variant"],
  cameras: ["Cameras", "mdi:cctv"],
  media: ["Media & screens", "mdi:television"],
  appliances: ["Appliances", "mdi:washing-machine"],
  moving: ["Moving things", "mdi:robot-vacuum"],
  sensors: ["Sensors", "mdi:thermometer"],
  energy: ["Energy", "mdi:lightning-bolt"],
  garden: ["Water & garden", "mdi:sprinkler-variant"],
  buttons: ["Controls", "mdi:gesture-tap-button"],
  network: ["Network & repeaters", "mdi:router-wireless"],
  computers: ["Computers & servers", "mdi:server"],
  helpers: ["Helpers & entities", "mdi:tune-variant"],
  other: ["Other", "mdi:devices"],
};

/** 0.12.2: the built-in picture library (frontend/pictures/<name>.webp), grouped for the picker. */
const PIC_LIB = {
  "Climate & air": ["ac-wall", "ac-ceiling-cassette", "fan-ceiling", "air-purifier", "humidifier", "radiator"],
  "Media & network": ["tv-wall", "tv-stand", "soundbar", "speaker-smart", "speaker", "projector", "streaming-box", "router", "access-point-ceiling", "hub-box", "nas", "server-mini", "pc-case", "ups"],
  Lights: ["light-ceiling", "light-pendant", "lamp-floor", "lamp-desk", "lamp-table"],
  "Kitchen & appliances": ["washing-machine", "dishwasher", "fridge", "cooktop", "range-hood", "coffee-machine", "kettle", "printer-3d", "printer-3d-filament-unit", "pet-feeder", "aquarium"],
  "Moving things": ["robot-vacuum", "robot-vacuum-white", "robot-vacuum-dock", "lawn-mower-robot", "car-sedan", "car-suv", "car-offroad", "car-pickup", "car-sedan-dashed", "car-suv-dashed", "motorcycle", "bicycle"],
  Security: ["camera-bullet", "camera-360", "smoke-detector"],
  Plants: ["plant-flowers", "plant-cactus"],
  Christmas: ["tree-green", "tree-green-small", "tree-decorated", "tree-decorated-small", "tree-white", "tree-white-small", "tree-white-decorated", "tree-white-decorated-small"],
  "Outside": ["solar-panels", "pool", "hot-tub", "grill", "plant-irrigation"],
};
const PIC_LOOKS = [["full", "Full picture"], ["faint", "Faint picture"], ["outline", "Outline"], ["dotted", "Dotted outline"], ["hidden", "Hidden"]];
const PIC_DEF = { on: "full", off: "faint", un: "dotted" };
const picName = (n) => n.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

/** 0.12.2: trace a picture's outline from its transparency: from the centre, the farthest solid pixel in 72
 *  directions (a star polygon, 0..100 of the picture box). Good for the mostly round / boxy shapes of devices. */
async function tracePic(url) {
  const im = await new Promise((res, rej) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Could not read that picture"));
    i.src = url;
  });
  const W = im.naturalWidth;
  const H = im.naturalHeight;
  const S = 160 / Math.max(W, H);
  const w = Math.max(8, Math.round(W * S));
  const h = Math.max(8, Math.round(H * S));
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const cx = cv.getContext("2d");
  cx.drawImage(im, 0, 0, w, h);
  let px;
  try {
    px = cx.getImageData(0, 0, w, h).data;
  } catch (_e) {
    return { ar: W / H, outline: null };
  }
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && px[(y * w + x) * 4 + 3] > 40;
  const pts = [];
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let last = 0;
    for (let r = 0; r < Math.hypot(w, h); r += 0.5) {
      if (solid(Math.round(w / 2 + dx * r), Math.round(h / 2 + dy * r))) last = r;
    }
    pts.push([+(((w / 2 + dx * last) / w) * 100).toFixed(1), +(((h / 2 + dy * last) / h) * 100).toFixed(1)]);
  }
  return { ar: +(W / H).toFixed(4), outline: pts };
}

/** 0.12.1: "Acts as" (light / switch / fan) ↔ category. */
/** 0.15 #8: ONE "What is it?" menu. Each line stores a category (+ an appliance type or a kind, for the icon and
 *  words only). Headings can't be picked, so every heading ends with "Other …": that heading, no sub-choice. All
 *  20 categories stay reachable. Line value: "category:sub" (sub = appliance type or kind, may be empty). */
const WHAT = [
  ["Lights", [["lights:light", "Light"], ["lights:", "Other light"]]],
  ["Power", [["plugs_switches:plug", "Switch / plug"], ["plugs_switches:strip", "Power strip"], ["plugs_switches:relay", "Relay module"], ["plugs_switches:", "Other power"]]],
  ["Climate", [["climate:ac", "AC / heater"], ["climate:fan", "Fan"], ["appliances:air_purifier", "Air purifier"], ["appliances:dehumidifier", "Dehumidifier"], ["climate:", "Other climate"]]],
  ["Doors & windows", [["contacts:door", "Door"], ["contacts:window", "Window"], ["covers:shutter", "Shutter / blind"], ["contacts:garage", "Garage door"], ["security:lock", "Lock"], ["contacts:", "Other door / window"]]],
  ["Sensors", [["motion:motion", "Motion / presence"], ["sensors:temp", "Temperature / humidity"], ["sensors:", "Other sensor"]]],
  ["Safety & security", [["security:alarm", "Alarm"], ["safety:smoke", "Smoke / leak"], ["cameras:camera", "Camera"], ["security:doorbell", "Doorbell"], ["security:", "Other safety / security"]]],
  ["Household appliances", [["appliances:washer", "Washing machine"], ["appliances:dryer", "Dryer"], ["appliances:dishwasher", "Dishwasher"], ["appliances:oven", "Oven"], ["appliances:fridge", "Fridge"], ["appliances:coffee", "Coffee machine"], ["appliances:other", "Other appliance"]]],
  ["Machines & robots", [["appliances:printer", "3D printer"], ["appliances:printer_part", "3D printer accessory"], ["appliances:vacuum", "Robot vacuum"], ["appliances:mower", "Robot lawn mower"], ["appliances:", "Other machine"]]],
  ["Media", [["media:tv", "TV / screen"], ["media:speaker", "Speaker"], ["media:", "Other media"]]],
  ["Network", [["network:router", "Router / repeater"], ["network:hub", "Hub / gateway"], ["network:bt_proxy", "Bluetooth proxy"], ["network:client", "Network client"], ["computers:", "Computer / server"], ["network:", "Other network"]]],
  ["Energy", [["energy:meter", "Meter"], ["energy:solar", "Solar"], ["energy:battery", "Battery"], ["energy:", "Other energy"]]],
  ["People & cars", [["moving:phone", "Phone / watch"], ["moving:car", "Car"], ["moving:", "Other (people & cars)"]]],
  ["Water & garden", [["garden:valve", "Irrigation / valve"], ["garden:plant", "Plant sensor"], ["garden:", "Other garden"]]],
  ["Controls", [["buttons:controller", "Controller"], ["buttons:virtual", "Virtual controller (no box)"], ["buttons:panel", "Control panel"], ["buttons:remote", "Remote / button"], ["lights:wall_switch", "Wall switch"], ["buttons:", "Other control"]]],
  ["Other", [["helpers:service", "Software service"], ["helpers:room", "Room presence (software)"], ["helpers:", "Helper / entity"], ["other:", "Something else"]]],
];
const WHAT_LABEL = Object.fromEntries(WHAT.flatMap(([, o]) => o));
/** 0.14.9.6: one icon per "What is it?" heading (Type filter, Group by Type). */
const WHAT_HEAD_ICON = {
  Lights: "mdi:lightbulb-outline", Power: "mdi:power-socket-eu", Climate: "mdi:thermostat", "Doors & windows": "mdi:door",
  Sensors: "mdi:motion-sensor", "Safety & security": "mdi:shield-home-outline", "Household appliances": "mdi:washing-machine",
  "Machines & robots": "mdi:robot-vacuum", Media: "mdi:television", Network: "mdi:router-wireless", Energy: "mdi:lightning-bolt-outline",
  "People & cars": "mdi:account-outline", "Water & garden": "mdi:sprinkler-variant", Controls: "mdi:light-switch", Other: "mdi:dots-horizontal-circle-outline",
};
const PRINTER_INTS = ["bambu_lab", "octoprint", "prusalink", "moonraker", "creality"];
/** 0.15 step 1: the ⓘ texts (TIPS-STEP1.md, 29 Nov). [title, text, docs page or ""]. */
const TIP_TEXT = {
  what: ["What is it?", "What this device is. It sets its icon, where it's listed, and what the dashboard shows for it. \"Detected\" is our guess from Home Assistant; pick another line if it's wrong.", ""],
  approx: ["Approximate", "Placed automatically near its room. Drag it to the exact spot, or press Confirm position.", ""],
  height: ["Mounting height", "How high it is mounted in the room. AI assistants use it to know where things are; if you have devices on the same spot, defining their height will place the highest stacked on top of the list.", ""],
  box: ["Height of its box", "For a device whose radio or hub sits somewhere else than what it controls (e.g. an electric shutter on the window and the relay on the wall). Optional.", ""],
  snap: ["Snap to wall", "Moves the marker onto the nearest wall of its room.", ""],
  front: ["Bring to front / Send to back", "Several devices share this spot and not all of them have a mounting height. Choose which one is on top and gets the click. Give them all a height and the order follows the height.", ""],
  show: ["On the plan it shows", "An icon, a picture or a touch area all do the same job: they are the spot you tap on the card to control this device (tap, long press and the rest work the same). Pick the one that looks best on your plan.", ""],
  size: ["Size", "Relative to the width of the plan.", ""],
  tint: ["Tint", "Colours the picture with the chosen colour. Works best with a bright or white picture of your device.", ""],
  light: ["Light type", "The glow drawn on the card when the light is on, in the light's colour. None draws no glow.", ""],
  lamps: ["One light for the whole bond / per lamp", "One glow for the whole group, or a separate glow at each lamp.", ""],
  looks: ["Preview on the plan", "Try how the picture looks when the device is On, Off or Unavailable. It only changes this preview: the device itself is not switched. What the card shows in each state is set under \"How it looks on the card\".", ""],
  inset: ["Outline inset", "Pulls the outline inwards, in % of the picture, so it follows the device instead of the picture's edge. Used by the Outline and Dotted outline looks and by the Sparkle highlight.", ""],
  hl: ["Highlight", "An extra effect on top of the On look, e.g. a glow or a spin while it's running.", ""],
  mobile: ["Picture on the Mobile card", "Used on the device tiles of the Mobile dashboard/card. Your floorplan always shows the plan picture or the icon.", ""],
  bond: ["Bond", "Several devices shown as one marker. A tap opens the tap target; each device keeps working on its own in Home Assistant.", "bonds"],
  devsugg: ["Device suggestions", "Device Identification reads what HA already knows about your devices and works out what each one really is, so setting up your real devices in Device Floorplan is easier. Nothing changes until you accept.\n\nIt also corrects the older detection, which relied on a device's leading entity. A tablet whose leading entity was its camera was listed under Cameras, and an NSPanel whose leading entity was a relay was listed under Switches & plugs. Now the tablet is a Control panel, and so is the NSPanel, with its relays, buttons and display.\n\nAutomatic bond suggestions. Devices that together make up one appliance can become a bond. A dryer in HA is often a smart plug (power use, running state through your automations) and a door sensor. Bonded, they show as one device on your floorplan: the Dryer. Each part can still have its own marker for the Network and Health overlays, set in the Device Inspector.", ""],
  samedevice: ["Same device", "One physical device that Home Assistant lists twice, found by its MAC address (an ESP32's Wi-Fi device and its Bluetooth side, a camera also seen by the router). It shows as one marker and every overlay gets the values it needs from either entry. Separate it if it's wrong.", ""],
  split: ["Split", "For a device that controls something elsewhere (e.g. a relay switching a light in another room). The light gets its own marker where it shines; the device stays where it is.", "split"],
  dashsrc: ["Look and settings from", "Copies its overlays, look, rooms and people from one of your Floorplan cards. The plans come from above.", ""],
  skip: ["Skip", "Leaves it off the plan. Nothing changes in Home Assistant; Restore brings it back.", ""],
  rooms: ["Rooms", "Drag each room's pin to the centre of the room, then press Auto-Shape for the room shapes. Hide a room that is not on this plan with the eye. The ? next to the steps opens the Quick Guide.", ""],
  inclusion: ["Device inclusion", "Choose which kinds of devices go on your list. The rest is skipped: nothing is deleted or changed in Home Assistant, and every skipped device can be restored from the Device Explorer (More → Skipped). Devices already on a plan are never skipped here.", ""],
  legend: ["Legend", "The ring colour is the connection (or the status). A double ring: a device with two connections. A dashed ring: placed automatically, an approximate spot; drag it to where it really is. Click a chip to show only those; hover it to see them on the plan.", ""],
  measure: ["Measurements", "Click the start and end of something you know on the plan, then type its real length. Drag the ends of a line to adjust it. One horizontal and one vertical measurement give the scale.", ""],
  glue: ["Glue Rooms", "Overlapping Rooms meet on one line, so they are properly connected; gaps stay walls. An edge the overlap covers completely moves onto the other Room's edge, otherwise both meet in the middle. The orange strips on the plan show where; click one to go there.", ""],
  place: ["Device Explorer", "All the devices of this plan. The tabs choose what you see; Type and Connection narrow it. Click a device, then the plan — or drag it there. Placed devices show a green ✓, approximate ones a dashed amber ring.", ""],
  loose: ["Entity without a device", "Home Assistant has this entity without a device around it. It is placed directly on the plan, and the card shows it at this spot.", ""],
  splitpart: ["Part of a split device", "The device stays where its hardware is; this part sits where it acts (e.g. the light a relay switches).", "split"],
  zha: ["ZHA group", "These devices are one group in Zigbee Home Automation. Bond them to show them as one marker.", "bonds"],
  hlcard: ["Highlight", "An extra effect on top of the On look while the picture is On, e.g. a glow or a spin while it's running. To follow something else (a car charging, a washer running), pick it in the card: Edit markers → Live → Highlight when.", ""],
  pool: ["Light on the card", "The card draws a soft light pool here when the light is on, in the light's colour, kept inside its room.", ""],
  phvalue: ["Phantom value", "Motion: detected if any device detects it. Doors and windows: open if any is open. Numbers: the value you pick below. The card can show it with its own popup and graph.", "phantoms"],
};
const AS_CAT = { light: "lights", switch: "plugs_switches", fan: "climate" };
const CAT_AS = { lights: "light", plugs_switches: "switch", climate: "fan" };

const STATUSES = [
  ["unplaced", "To place"],
  ["approx", "Approximate"],
  ["placed", "Confirmed"],
  ["elsewhere", "On another floor"],
  ["new", "New"],
  ["skipped", "Skipped"],
];

/** 0.10.2: readable text for any error HA hands back ({code, message}, a number, a string). */
// 0.15: a command the running integration doesn't know = HA not restarted after an update.
const RESTART_MSG = "Device Floorplan was updated. Restart Home Assistant to finish the update.";
const RELOAD_MSG = "Device Floorplan was updated. Reload this page to finish the update.";
const errText = (e) => (e && e.code === "unknown_command" ? RESTART_MSG : null) || (e && (e.message || e.code)) || (typeof e === "string" || typeof e === "number" ? String(e) : "Connection to Home Assistant was lost.");
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 0.15.12 (UI rule 17): a name inside a sentence (device, part, room, floor) stands out one way: medium weight. */
const nm = (s) => `<b class="nm">${esc(s)}</b>`;
/** 0.15.16 (H14, rule 25): DF's own terms inside a sentence stand out (semibold, normal colour), through one helper,
 *  so no text can miss one. Takes HTML (already escaped) and marks the terms in its text, never inside a tag. "DF"
 *  itself too (John 11 Dec). Used by the Quick Guide, the guide line, notices, card footer notes and help lines. */
// TX-1 (John 11 Dec 18:49): + Split part(s), Bonded devices, bonds, Phantom device(s), the styles, and "Device Floorplan"
// inside a sentence (as a title it is the logo, dfName). The style names are marked where they are written (a device
// may be called "Classic …"). Longer terms first, so "Split parts" wins over "Split part".
const DF_TERMS = ["Device Floorplan", "Device Explorer", "Device inclusion", "Mark rooms", "Place devices", "Doors &amp; windows", "Doors & windows", "Auto-Shape", "Auto-place", "Not on an opening", "Create &amp; assign", "Create & assign", "Snap to wall", "Split parts", "Split part", "Bonded devices", "bonds", "Phantom devices", "Phantom device", "Layers", "DF"];
const DF_TERM_RE = new RegExp(`(?<![\\w-])(${DF_TERMS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\w-])`, "g");
/** TX-1: the sentences (paragraphs) of a piece of HTML get dfTerms: used by the shared pieces whose bodies mix sentences
 *  with lists of names (the dialog frame, the card sections), so a new text there is marked without being remembered. */
const dfTermsP = (html) => String(html).replace(/(<p\b[^>]*>)([\s\S]*?)(<\/p>)/g, (_m, a, b, c) => a + dfTerms(b) + c);
function dfTerms(html) {
  let skip = 0; // inside a button, link or bold text: already a control or already marked
  return String(html).split(/(<[^>]*>)/).map((part, i) => {
    if (i % 2) {
      const m = /^<(\/?)(button|a|b|strong|h\d)\b/i.exec(part);
      if (m) skip = Math.max(0, skip + (m[1] ? -1 : 1));
      return part;
    }
    return skip ? part : part.replace(DF_TERM_RE, '<b class="dft">$1</b>');
  }).join("");
}
/** 0.15.16 (rule 25): a step named in a sentence that asks the user to go there now: a blue link that goes there. */
const dfGo = (tool, label) => `<button class="link dfgo" data-act="tool" data-tool="${tool}">${label}</button>`;

/** 0.7.4: TV glow: the light leaves the whole screen (a line) and widens into the room.
 *  x/y in % of the image; reach r in % of the width; spread a in degrees; it faces (tx, ty). */
/** 0.7.7: AC air flow as a trapezoid from the unit's line on the wall. Works in square units (y / ratio).
 *  c: { x, y (marker, %), x1..y2 (the unit's line, % — optional), a (direction, deg), r (reach, %), s (spread, deg), L (default length, %) }
 *  The flow leaves the line at right angles towards a, widening by s / 2 on each side; arcs are centred on
 *  the point where the two sides meet, so the waves look like before. */
function airGeom(c, ratio) {
  const rad = (d) => (d * Math.PI) / 180;
  const dir = [Math.cos(rad(c.a ?? 90)), Math.sin(rad(c.a ?? 90))];
  let e1, e2;
  if (c.x1 != null && c.x2 != null) {
    e1 = [c.x1, c.y1 / ratio];
    e2 = [c.x2, c.y2 / ratio];
  } else {
    const L = c.L || 4;
    const u = [-dir[1], dir[0]];
    const m = [c.x, c.y / ratio];
    e1 = [m[0] - (u[0] * L) / 2, m[1] - (u[1] * L) / 2];
    e2 = [m[0] + (u[0] * L) / 2, m[1] + (u[1] * L) / 2];
  }
  const dx = e2[0] - e1[0], dy = e2[1] - e1[1];
  const len = Math.hypot(dx, dy) || 0.01;
  let n = [-dy / len, dx / len];
  if (n[0] * dir[0] + n[1] * dir[1] < 0) n = [-n[0], -n[1]];
  const h = rad(Math.max(10, Math.min(60, (c.s ?? 60) / 2)));
  const mid = [(e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2];
  const d0 = len / 2 / Math.tan(h);
  const apex = [mid[0] - n[0] * d0, mid[1] - n[1] * d0];
  const R = d0 + Math.max(0.5, c.r || 10);
  const th = Math.atan2(n[1], n[0]);
  const far = (sg) => [apex[0] + Math.cos(th + sg * h) * (R / Math.cos(h)), apex[1] + Math.sin(th + sg * h) * (R / Math.cos(h))];
  const P = (q) => [q[0], q[1] * ratio];
  const f1 = far(-1), f2 = far(1);
  return { e1: P(e1), e2: P(e2), f1: P(f1), f2: P(f2), mid: P(mid), tip: P([mid[0] + n[0] * (R - d0), mid[1] + n[1] * (R - d0)]), apex: P(apex), d0, R, th: (th * 180) / Math.PI, h: (h * 180) / Math.PI, n };
}

function screenPoly(x, y, x2, y2, r, a, ratio, tx, ty) {
  const Y = (v) => v / ratio;
  const dx = x2 - x, dy = Y(y2) - Y(y);
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L;
  let nx = -uy, ny = ux;
  const mx = (x + x2) / 2, my = (Y(y) + Y(y2)) / 2;
  if (tx != null && ty != null && (tx - mx) * nx + (Y(ty) - my) * ny < 0) { nx = -nx; ny = -ny; }
  const sp = Math.tan((Math.max(0, Math.min(60, a ?? 20)) * Math.PI) / 180) * r;
  const P = [[x, Y(y)], [x2, Y(y2)], [x2 + nx * r + ux * sp, Y(y2) + ny * r + uy * sp], [x + nx * r - ux * sp, Y(y) + ny * r - uy * sp]];
  return { pts: P.map(([px, py]) => [px, py * ratio]), from: [mx, my * ratio], to: [mx + nx * r, (my + ny * r) * ratio] };
}
const clone = (o) => JSON.parse(JSON.stringify(o ?? null));
// 0.15.19 (B-1): what a plan holds that the Editor edits, with its empty value: one list for opening a plan, saving it
// and its backup, so nothing stored can be left out of a backup again (RELEASE-RULES rule 2)
const PLAN_WORK = { positions: {}, anchors: {}, refs: [], hidden_rooms: [], bonds: {}, bond_meta: {}, phantoms: {}, shapes: {}, reader: {}, openings: {}, op_skip: {}, op_legacy: {} };
// the plan's own settings a backup restores (its place in the house, the picture and the robots' history are not)
/** F-9: the colours of a plain site background: [colour, name, dark] (dark: its 5 m lines are light). */
const SITE_COLOURS = [["#eeebe3", "Light ground"], ["#d7e3c8", "Grass"], ["#dcdcd8", "Paving"], ["#2b2f33", "Dark", true]];
const PLAN_SETTINGS = ["image_type", "frame", "north", "geo", "basemap", "light_bounds", "ceiling", "robots", "pace", "pace_default", "anchors_centered"];

/** 0.15.16 (H16): the layer choices of each step. Choices saved by an older build (one set for all steps) are copied
 *  into every step once, so nobody loses them. */
/** LN-1: DF runs inside the Home Assistant app (iOS / Android / macOS companion), which has no browser tabs. */
const dfInApp = () => /Home ?Assistant\//i.test(navigator.userAgent || "") || !!(window.externalApp || (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.getExternalAuth));
const LAYERS_DEFAULT = { refs: true, rooms: true, devices: true };
/** Layers that are off unless switched on (one list for the menu, its count and the eye). PS-1: Passages. */
const LAYERS_OPT_IN = ["lightshapes", "roomdev", "walls", "passages"];
function layersByStep() {
  const by = lsGet("layersBy", null);
  if (by && typeof by === "object") return by;
  const old = lsGet("layers", null) || LAYERS_DEFAULT;
  return Object.fromEntries(["measure", "rooms", "doors", "place"].map((t) => [t, { ...old }]));
}

function lsGet(key, dflt) {
  try {
    const v = window.localStorage.getItem(LS + key);
    return v === null ? dflt : JSON.parse(v);
  } catch (_e) {
    return dflt;
  }
}
function lsSet(key, val) {
  try {
    window.localStorage.setItem(LS + key, JSON.stringify(val));
  } catch (_e) {
    /* storage unavailable */
  }
}

const SVG = {
  robot: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="8.5" r="2"/><path d="M7 15.5h10"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
  locate: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  pin: '<svg viewBox="0 0 24 24" class="fill"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z"/></svg>',
  glue: '<svg viewBox="0 0 24 24"><path d="M3 5h8v14H3zM13 5h8v14h-8M11 9h2M11 15h2"/></svg>',
  magnet: '<svg viewBox="0 0 24 24"><path d="M6 3v9a6 6 0 0 0 12 0V3M6 3h4v9a2 2 0 0 0 4 0V3h4M6 7h4M14 7h4"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/></svg>',
  skip: '<svg viewBox="0 0 24 24"><path d="M17.9 17.9A10 10 0 0 1 12 20c-7 0-10-8-10-8a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 10 8 10 8a18 18 0 0 1-2.2 3.2M1 1l22 22"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M7 17L17 7M8 7h9v9"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  okring: '<svg viewBox="0 0 24 24" class="okring"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16 9.6"/></svg>',
  undo2: '<svg viewBox="0 0 24 24"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4 4.5v4.6h4.6"/></svg>',
  redo2: '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M20 4.5v4.6h-4.6"/></svg>',
  okcircle: '<svg viewBox="0 0 24 24" class="fill"><circle cx="12" cy="12" r="11" fill="var(--df-ok)"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  dots: '<svg viewBox="0 0 24 24" class="fill"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
  panel: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M15 4.5v15"/><path d="M15 5.5h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3z" fill="currentColor" fill-opacity=".18" stroke="none"/></svg>',
  layers: '<svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/></svg>',
  dash: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  ha: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  newdash: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 9v6M9 12h6"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M6.5 10H11V2.5M13 13h4.5"/></svg>',
};

/** Signed URLs for plan images (they are served only to logged-in users). */
const _signed = new Map();
async function signUrl(hass, url) {
  if (!url || !url.startsWith("/api/")) return url;
  const hit = _signed.get(url);
  if (hit && hit.until > Date.now()) return hit.path;
  const res = await hass.callWS({ type: "auth/sign_path", path: url, expires: 24 * 3600 });
  _signed.set(url, { path: res.path, until: Date.now() + 23 * 3600 * 1000 });
  return res.path;
}

function download(name, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

const REC_TIP = "All categories except Media and Other · all connections and integrations · everything under Skipped automatically on. Only changes the choices here: nothing is applied until you press Apply / Continue.";

const STYLE = `
/* 0.14.9.11: ONE layer order for the editor. Use these, never a bare number. */
:host { --z-side:20; --z-toast:40; --z-modal:50; --z-menu:60; --z-tip:70; --z-intro:80; }
:host { display:block; height:100%; color: var(--primary-text-color); background: var(--primary-background-color);
  font-family: var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif);
  --df-primary: var(--primary-color, #03a9f4); --df-card: var(--card-background-color, #fff);
  --df-div: var(--divider-color, #e0e3e7); --df-sec: var(--secondary-text-color, #5f6368);
  --df-tint: color-mix(in srgb, var(--df-primary) 12%, var(--df-card));
  --df-ok: var(--success-color, #2e7d32); --df-warn: var(--warning-color, #d97706);
  --df-ok-tint: color-mix(in srgb, var(--df-ok) 12%, var(--df-card));
  --df-hover: color-mix(in srgb, var(--primary-text-color) 5%, transparent);
  /* 0.15 #4: ONE colour per device status, everywhere (markers, legend, Explorer, Inspector). Amber = attention. */
  --st-todo: var(--df-primary); --st-ok: var(--df-ok); --st-ap: var(--df-warn); --st-else: #64748b; --st-skip: var(--df-sec);
  /* 0.15.2: Device parts = slate (#607d8b; lighter on dark themes), never the room palette, the bond blue or red. */
  --df-parts: #b64e79; } /* 0.15.11: deep rose (John's pick), only for Device parts */
* { box-sizing: border-box; }
button { font: inherit; color: inherit; }
svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }
svg.fill { fill: currentColor; stroke: none; }
.app { height: 100vh; height: 100dvh; display: flex; flex-direction: column; overflow: hidden; }
header { display:flex; flex-wrap:nowrap; align-items:center; gap: 8px 16px; padding: 8px 12px 8px 4px; background: var(--app-header-background-color, var(--df-card)); color: var(--app-header-text-color, var(--primary-text-color)); border-bottom: 1px solid var(--df-div); }
header h1 { margin:0; font-size: 20px; font-weight: 400; white-space: nowrap; }
header h1 .ver { font-size: 11px; line-height: 1.1; color: var(--df-sec); font-weight: 400; }
/* 0.15.20 (H22, John 11:20): the version under the name */
header h1 .dfnv { display:inline-flex; flex-direction:column; line-height:1.1; vertical-align:middle; }
.menu-btn { width:40px; height:40px; border:0; background:transparent; border-radius:50%; cursor:pointer; display:flex; align-items:center; justify-content:center; }
.tabs { display:flex; gap:4px; flex-wrap:nowrap; align-items:center; flex:1 1 auto; min-width:0; overflow-x:auto; overflow-y:hidden; scrollbar-width:none; padding:4px 24px 4px 0; -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(90deg, #000 calc(100% - 28px), transparent); }
.tabs::-webkit-scrollbar { display:none; }
/* 0.14.9.13: two rows when the tabs don't fit (measured in _fitHeader); ⌄ = all plans, only when even that row is cut. */
header .tabsall { display:none; }
header.two { flex-wrap:wrap; row-gap:4px; }
header.two .tabs { order:10; flex:1 1 calc(100% - 48px); padding-left:8px; border-top:1px solid var(--df-div); padding-top:6px; }
header.two .tabsall { order:11; }
header.cut .tabsall { display:flex; }
.tabs > * { flex:none; }

.tab { border:0; background:transparent; border-radius:8px; padding:7px 12px; cursor:pointer; font-size:14px; display:inline-flex; align-items:center; gap:6px; line-height:20px; }
.tab.on { background: var(--df-tint); color: var(--df-primary); font-weight:500; }
.tab small { color: var(--df-sec); margin-left:-2px; font-size: 11px; }
.tab.new { border: 1px dashed var(--df-div); }
.hdr-right { margin-left:auto; display:flex; align-items:center; gap:8px; flex:none; white-space:nowrap; }
.iconbtn { width:38px; height:38px; border:0; background:transparent; border-radius:8px; display:flex; align-items:center; justify-content:center; cursor:pointer; color: var(--primary-text-color); }
.iconbtn:hover { background: var(--df-hover); }
.iconbtn[disabled] { opacity: .35; cursor: default; }
.save { font-size: 13px; color: var(--df-ok); padding: 0 6px; white-space:nowrap; display:inline-grid; justify-items:end; }
.save > span { grid-area: 1 / 1; }
.save .svk { visibility: hidden; }
.save.busy { color: var(--df-sec); }
.save.err { color: var(--error-color, #b3261e); }
.toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding: 8px 16px; background: var(--df-card); border-bottom: 1px solid var(--df-div); }
.toolbar .guidelink { margin-left:auto; --mdc-icon-size:22px; color: var(--df-sec); }
.toolbar .guidelink.on { color: var(--df-primary); background:transparent; }
.stepsep { align-self:center; color: var(--df-sec); opacity:.6; font-size:16px; padding:0 2px; }
.autobtn ha-icon { --mdc-icon-size:18px; display:flex; }
.toolbar .btn svg, .acts .btn svg { width:18px; height:18px; fill:none; stroke: currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
/* 0.15.16 (H13): a tint of the page over the card, so it is never black in a dark theme; the badge ring uses it too */
.steps { --df-stepbg: color-mix(in srgb, var(--primary-background-color) 55%, var(--df-card)); display:flex; gap:4px; background: var(--df-stepbg); border-radius:10px; padding:4px; flex-wrap:wrap; }
.step { display:flex; align-items:center; gap:8px; border:0; background:transparent; border-radius:7px; padding:7px 12px; font-size:14px; cursor:pointer; }
.step.on { background: var(--df-card); color: var(--df-primary); font-weight:500; box-shadow: 0 1px 3px rgba(0,0,0,.15); }
.step[disabled] { opacity:.4; cursor:not-allowed; }
.num { width:20px; height:20px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; background: var(--df-div); color: var(--primary-text-color); }
.step.on .num { background: var(--df-primary); color:#fff; }
/* 0.15.15 (H9): a finished step = its Quick Guide icon in grey with a small green ✓ (a green circle, white tick, a ring
   in the bar's colour); the current step keeps its blue number, with the badge when finished. Blue = where I am. */
.num { position:relative; }
.stok { position:absolute; right:-4px; bottom:-4px; width:12px; height:12px; border-radius:50%; background: var(--df-ok); color:#fff; display:flex; align-items:center; justify-content:center; box-shadow:0 0 0 2px var(--df-stepbg, var(--primary-background-color)); }
.stok svg { width:9px; height:9px; fill:none; stroke:currentColor; stroke-width:3.4; }
.step.on .stok { box-shadow:0 0 0 2px var(--df-card); }
.stico { position:relative; display:inline-flex; color: var(--df-sec); --mdc-icon-size:21px; }
.stico .stok { right:-5px; bottom:-5px; }
.step.mini { padding:7px 9px; transition: background-color .18s ease; }
.step.mini:hover { background: color-mix(in srgb, var(--df-card) 70%, transparent); }
.step { transition: background-color .18s ease, padding .18s ease; }
.dfname b { font-weight:700; }
.dfname { font-weight:400; } /* TX-1 (rule 31): the name as a logo: D and F heavier, the rest regular, in every header */
@media (min-width: 701px) {
  .toolbar { flex-wrap:nowrap; }
  .toolbar > * { flex:none; }
  .toolbar > .rguide { flex:1 1 auto; }
  .steps { flex-wrap:nowrap; }
  .rguide .rgt b, .rguide .rgt small { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .rguide .btn { flex:none; white-space:nowrap; }
}
/* 0.14.9.14: one status style: icon + text on one line, no background. */
.stat { display:inline-flex; align-items:center; gap:6px; font-size:13px; font-weight:500; white-space:nowrap; color: var(--df-sec); }
.stat svg, .stat .stati { width:16px; height:16px; flex:none; }
.stat svg.okring { fill:none; stroke: currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
.stat .stati { border-radius:50%; border:2px solid currentColor; box-sizing:border-box; display:inline-flex; align-items:center; justify-content:center; font-size:10px; font-weight:700; }
.stat.ok { color: var(--df-ok); } .stat.warn { color:#b45309; } .stat.tp { color: var(--st-todo); }
.grabbed { display:inline-flex; align-items:center; gap:12px; min-height:36px; }
.rguide .rgq { display:flex; align-items:center; gap:4px; font-size:12px; color: var(--df-sec); white-space:nowrap; }
.btn { border:1px solid var(--df-div); background: var(--df-card); border-radius:8px; padding:7px 12px; font-size:13px; cursor:pointer; display:inline-flex; align-items:center; gap:6px; }
.btn:hover { background: var(--df-hover); }
.btn.primary { border:0; background: var(--df-primary); color:#fff; font-weight:500; }
.btn.ok { border:0; background: var(--df-ok); color:#fff; font-weight:500; }
.btn.danger { color: var(--error-color, #b3261e); }
.btn.outline { border-color: var(--df-primary); color: var(--df-primary); font-weight:500; }
.link { border:0; background:transparent; color: var(--df-primary); font-size:13px; cursor:pointer; padding:4px; text-decoration: underline; }
.body { flex:1; min-height:0; display:flex; gap:12px; padding-right:16px; }
.lcol { flex:1; min-width:0; min-height:0; display:flex; flex-direction:column; }
main { flex:1; min-height:0; display:flex; gap:12px; padding:12px 0 12px 16px; overflow:hidden; }
.sidecol { flex: 0 0 360px; min-width:0; min-height:0; display:flex; flex-direction:column; gap:10px; margin: 12px 0; overflow-y:auto; overscroll-behavior:contain; }
.sidecol > .side { flex: none; overflow: visible; }
.imgtip { font-size:12px; line-height:1.4; color: var(--df-sec); padding:8px 10px; border-radius:8px; background: var(--primary-background-color); }
.imgtip.warn { background: color-mix(in srgb, var(--df-warn) 12%, var(--df-card)); color: var(--primary-text-color); }
.frstage { position:relative; flex: none; width: min(100%, calc(var(--sh, 45vh) * var(--ar, 1.6))); aspect-ratio: var(--ar, 1.6); margin: 0 auto; background: repeating-conic-gradient(#0000000d 0 25%, transparent 0 50%) 0 0 / 16px 16px; border-radius:10px; overflow:hidden; user-select:none; touch-action:none; }
.frstage img { position:absolute; object-fit:fill; pointer-events:none; }
.frstage .dz { position:absolute; inset:0; transform-origin:0 0; }
.frstage .dzctl { position:absolute; right:8px; bottom:8px; z-index:5; display:flex; align-items:center; gap:2px; padding:3px; border-radius:10px; background: color-mix(in srgb, var(--df-card, #1f2125) 88%, transparent); box-shadow:0 1px 6px rgba(0,0,0,.3); }
.frstage .dzctl button { border:0; background:transparent; color: var(--primary-text-color); font: inherit; font-size:15px; min-width:28px; height:28px; border-radius:7px; cursor:pointer; }
.frstage .dzctl button:hover { background: rgba(127,127,127,.18); }
.frstage .dzctl button:disabled { opacity:.35; cursor:default; background:transparent; }
.frstage .dzctl span { font-size:12px; min-width:40px; text-align:center; color: var(--df-sec); }
.frstage .frbox { position:absolute; outline: 2px solid var(--df-primary); box-shadow: 0 0 0 9999px rgba(0,0,0,.18); pointer-events:none; }
.frstage .frl { position:absolute; z-index:2; }
.frstage .frl.v { top:0; bottom:0; width:16px; margin-left:-8px; cursor:ew-resize; background: linear-gradient(90deg, transparent 7px, var(--df-primary) 7px, var(--df-primary) 9px, transparent 9px); }
.frstage .frl.h { left:0; right:0; height:16px; margin-top:-8px; cursor:ns-resize; background: linear-gradient(0deg, transparent 7px, var(--df-primary) 7px, var(--df-primary) 9px, transparent 9px); }
.alstage img { position:absolute; object-fit:fill; }
.rbstage { cursor: move; --sh: 46vh; }
.rbstage #rbdraw { position:absolute; inset:0; pointer-events:none; }
.rbsvg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
.rbsvg polygon { fill: rgba(33,150,243,.14); stroke:#2196f3; stroke-width:1.5; vector-effect: non-scaling-stroke; }
.rbsvg polyline { fill:none; stroke:#2196f3; stroke-width:1.5; opacity:.6; vector-effect: non-scaling-stroke; }
.rbname { position:absolute; transform: translate(-50%,-50%); font-size:11px; line-height:1.5; padding:0 6px; border-radius:8px; background: rgba(33,150,243,.88); color:#fff; white-space:nowrap; }
.rbdot { position:absolute; transform: translate(-50%,-50%); width:16px; height:16px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:10px; box-shadow: 0 1px 3px rgba(0,0,0,.4); }
.rbdot.dock { background:#fff; color:#f9a825; }
.rbdot.bot { background:#2196f3; border:2px solid #fff; }
.rbp { margin:0 0 8px; color: var(--df-sec); font-size:13px; }
.rbpace { margin:10px 0 0; font-size:13px; } .rbpace summary { cursor:pointer; color: var(--df-sec); } .rbprow { display:flex; align-items:center; gap:8px; margin:4px 0; } .rbprow span { flex:1; } .rbprow select { min-width:150px; }
.rbempty { margin:16px 0; color: var(--df-sec); }
.rbbar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:0 0 12px; }
.rbchip { display:flex; align-items:center; gap:8px; padding:6px 12px 6px 8px; border-radius:12px; border:1px solid var(--df-border, rgba(0,0,0,.15)); background:none; color:inherit; font:inherit; cursor:pointer; text-align:left; }
.rbchip svg { width:20px; height:20px; fill:none; stroke:currentColor; stroke-width:1.8; }
.rbchip small { display:block; font-size:11px; color: var(--df-sec); }
.rbchip.on { border-color: var(--df-primary); background: var(--df-tint); }
.rbadd { padding:8px 10px; border-radius:12px; font:inherit; }
.rbframe { position:absolute; border:1.5px dashed #2196f3; pointer-events:none; }
.rbh { position:absolute; transform: translate(-50%,-50%); pointer-events:auto; background:#fff; border:2px solid #2196f3; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
.rbh.c { width:12px; height:12px; border-radius:3px; }
.rbh.e { width:10px; height:10px; border-radius:50%; }
.rbrow { display:flex; gap:12px; flex-wrap:wrap; } .rbrow label.f { flex:1 1 220px; }
.rbtools { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin:8px 0 0; } .rbtools .btn { padding:6px 10px; } .rbpic { display:flex; align-items:center; gap:8px; font-size:13px; color: var(--df-sec); margin-left:8px; } .rbpic input { width:110px; }
.alstage .alref { opacity:.45; filter: grayscale(.6); pointer-events:none; }
.alstage .alimg { opacity:.72; cursor:move; outline: 2px solid var(--df-primary); pointer-events:auto; }
.siteang { min-width:44px; text-align:center; font-variant-numeric: tabular-nums; }
/* 0.15 Property wizard: one dialog, the editor's stepper, cards and rows in the 4/8/12/16 rhythm. */
.propsteps { width:fit-content; margin:0 0 4px; }
.propbody { display:flex; flex-direction:column; gap:12px; }
.prolead { margin:0; font-size:14px; line-height:1.5; }
.proph { margin:4px 0 0; font-size:15px; font-weight:500; }
.propopts { display:grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap:12px; }
.propopt { display:flex; flex-direction:column; gap:8px; text-align:left; padding:16px; border:1px solid var(--df-div); border-radius:12px; background: var(--df-card); color: var(--primary-text-color); font: inherit; font-size:13px; line-height:1.45; cursor:pointer; }
.propopt.on { border:2px solid var(--df-primary); padding:15px; }
.sitecols { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.sitecols small { color: var(--secondary-text-color); margin-right:2px; }
.sitesw { width:32px; height:32px; border-radius:50%; border:1px solid var(--df-div); padding:0; cursor:pointer; }
.sitesw.on { outline:2px solid var(--df-primary); outline-offset:2px; }
.propopt[disabled] { opacity:.55; cursor:not-allowed; }
.propopt b { font-size:16px; font-weight:500; }
.propopt small { color: var(--df-sec); font-size:13px; }
.propopt .pok { font-size:11px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color: var(--df-primary); }
.propopt .soon { align-self:flex-start; font-size:11px; font-weight:500; color: var(--df-sec); border:1px solid var(--df-div); border-radius:999px; padding:2px 8px; }
.proptiles { display:grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap:8px; }
.proptile { position:relative; display:flex; flex-direction:column; gap:4px; text-align:left; padding:8px; border:1px solid var(--df-div); border-radius:12px; background: var(--df-card); color: var(--primary-text-color); font: inherit; cursor:pointer; }
.proptile.on { border:2px solid var(--df-primary); padding:7px; }
.proptile .ptimg { position:relative; display:block; height:110px; border-radius:8px; overflow:hidden; background: var(--primary-background-color); }
.proptile .ptimg img { width:100%; height:100%; object-fit:cover; display:block; }
.proptile .ptok { position:absolute; top:6px; right:6px; width:22px; height:22px; border-radius:50%; background: var(--df-primary); color:#fff; display:flex; align-items:center; justify-content:center; --mdc-icon-size:16px; }
.propchosen { display:flex; align-items:center; gap:12px; padding:8px; border:1px solid var(--df-div); border-radius:12px; }
.propchosen .ptimg { width:96px; height:56px; border-radius:8px; overflow:hidden; flex:none; background: var(--primary-background-color); }
.propchosen .ptimg img { width:100%; height:100%; object-fit:cover; display:block; }
.propchosen small { display:block; font-size:12px; color: var(--df-sec); }
.proptile b { font-size:14px; font-weight:500; margin-top:4px; }
.proptile small { font-size:12px; color: var(--df-sec); }
.propinfo { margin-top:12px; }
.contbar { display:flex; align-items:center; gap:8px; padding:8px 12px; border:1px solid var(--df-div); border-radius:10px; font-size:13px; --mdc-icon-size:18px; }
.contbar span { flex:1; }
.propopts.two { grid-template-columns: repeat(2, minmax(0,1fr)); }
.propopt.pstart { gap:4px; padding:12px; } .propopt.pstart .pdraw { height:60px; } .propopt.pstart.on { padding:11px; background: var(--df-tint); }
.pohd { display:flex; align-items:center; justify-content:space-between; }
.pradio { width:18px; height:18px; border-radius:50%; border:2px solid var(--df-div); display:flex; align-items:center; justify-content:center; --mdc-icon-size:12px; color:#fff; }
.pradio.on { border-color: var(--df-primary); background: var(--df-primary); }
.pdraw { width:100%; height:72px; margin:4px 0; display:block; }
.propopt.pstart b { font-size:14px; } .propopt.pstart small { font-size:12px; }
.propopt.pstart q { font-style:italic; color: var(--df-sec); font-size:12px; line-height:1.4; quotes:"“" "”"; margin-top:4px; }
.potodo { display:flex; flex-direction:column; gap:2px; border-top:1px solid var(--df-div); padding-top:6px; margin-top:auto; font-size:12px; line-height:1.4; }
.potodo .ash { color: var(--df-primary); }
.pbenh { font-weight:600; margin-top:4px; }
.pbens { display:grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap:12px; }
.pben { display:flex; flex-direction:column; gap:2px; font-size:12px; line-height:1.4; } .pben .pdraw { height:64px; margin:0 0 4px; } .pben b { font-size:13px; font-weight:500; } .pben small { color: var(--df-sec); font-size:12px; }
.propopt.pmk { cursor:pointer; }
.propopt.pmk .proprow { gap:12px; }
.propopt.pmk label.btn { align-self:flex-start; cursor:pointer; }
.hstage { cursor:crosshair; }
.hstage .hhd { position:absolute; width:12px; height:12px; margin:-6px; background: var(--df-card); border:2px solid var(--df-primary); border-radius:3px; box-sizing:border-box; }
.hhd.tl { left:0; top:0; cursor:nwse-resize; } .hhd.t { left:50%; top:0; cursor:ns-resize; } .hhd.tr { left:100%; top:0; cursor:nesw-resize; } .hhd.r { left:100%; top:50%; cursor:ew-resize; }
.hhd.br { left:100%; top:100%; cursor:nwse-resize; } .hhd.b { left:50%; top:100%; cursor:ns-resize; } .hhd.bl { left:0; top:100%; cursor:nesw-resize; } .hhd.l { left:0; top:50%; cursor:ew-resize; }
.hrooms { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; overflow:visible; }
.hrm { fill: color-mix(in srgb, var(--df-sec) 10%, transparent); stroke: var(--df-sec); stroke-width:1.5; vector-effect:non-scaling-stroke; opacity:.6; }
.hrm.in { fill: color-mix(in srgb, var(--df-primary) 22%, transparent); stroke: var(--df-primary); opacity:1; } .hrm.x { fill: color-mix(in srgb, var(--df-warn) 25%, transparent); stroke: var(--df-warn); stroke-width:2; opacity:1; }
.hrm.pin { stroke-width:2; } .hrm.fade, .hrl.fade { opacity:.15; }
.hrl { position:absolute; transform:translate(-50%,-50%); font-size:11px; font-weight:600; padding:1px 5px; border-radius:6px; background: color-mix(in srgb, var(--df-card) 80%, transparent); pointer-events:none; white-space:nowrap; }
.hrooms.hion .hrm:not(.hi) { opacity:.15; } .hrm.hi { stroke-width:3; opacity:1; }
.hxpanel { display:flex; flex-direction:column; gap:6px; border:1px solid var(--df-div); border-radius:12px; padding:12px; background: var(--df-card); }
.hxhd { display:flex; align-items:center; justify-content:space-between; gap:8px; font-weight:600; } .hxst { font-size:12px; color: var(--df-warn); } .hxst.ok { color: var(--df-ok); }
.hxpanel .fhelp { margin:0; }
.hxrow { display:flex; align-items:center; gap:8px; padding:6px 0; border-top:1px solid var(--df-div); font-size:13px; --mdc-icon-size:18px; } .hxrow .hxn { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.hxrow.open .hxn { color: var(--df-warn); } .hxrow ha-icon { color: var(--df-ok); } .hxrow.open ha-icon { color: var(--df-warn); }
.hxseg { display:inline-flex; background: color-mix(in srgb, var(--df-sec) 12%, transparent); border-radius:999px; padding:2px; }
.hxseg button { border:0; background:none; color: var(--df-sec); font: inherit; font-size:12px; padding:3px 10px; border-radius:999px; cursor:pointer; max-width:96px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.hxseg button.on { background: var(--df-card); color: var(--df-primary); font-weight:600; box-shadow:0 1px 3px rgba(0,0,0,.18); }
.hxfoot { margin:0; font-size:12px; color: var(--df-warn); border-top:1px solid var(--df-div); padding-top:6px; }
.hprevw { display:flex; flex-direction:column; align-items:center; gap:4px; }
.hprev { position:relative; overflow:hidden; border-radius:8px; border:1px solid var(--df-div); background: var(--df-card); }
.hprev img { position:absolute; left:50%; top:50%; max-width:none; }
.dshd { font-weight:600; } .dsopt { align-items:flex-start; } .dsopt .dsic { --mdc-icon-size:20px; color: var(--df-primary); flex:none; margin-top:2px; }
.dsfollow { display:flex; align-items:center; gap:4px; color: var(--df-primary) !important; --mdc-icon-size:14px; margin-top:4px; }
.dslist { display:flex; flex-direction:column; gap:8px; border:1px solid var(--df-div); border-radius:12px; padding:10px 12px; }
.dsgrp { display:flex; flex-direction:column; gap:4px; } .dsflat { display:flex; flex-wrap:wrap; gap:6px 14px; margin-top:4px; }
.dsrow { display:flex; align-items:center; gap:8px; font-size:14px; --mdc-icon-size:18px; } .dsrow ha-icon { color: var(--df-sec); }
.hcnts { display:flex; gap:6px; flex-wrap:wrap; } .hcnt .hdot { width:8px; height:8px; border-radius:50%; background: var(--df-sec); } .hcnt.in .hdot, .hcnt.in .cnt { background: var(--df-primary); } .hcnt.x .hdot, .hcnt.x .cnt { background: var(--df-warn); } .hcnt.out .cnt { background: var(--df-sec); }
.hctl { display:flex; align-items:flex-end; gap:16px; flex-wrap:wrap; } .hfields { display:flex; gap:8px; flex:1; min-width:280px; } .hfields .f { flex:1; }
.hstage .hbox { position:absolute; border:2px solid var(--df-primary); background: color-mix(in srgb, var(--df-primary) 14%, transparent); box-shadow:0 0 0 9999px rgba(0,0,0,.22); cursor:move; }
.pachoice.propman { border:1px solid var(--df-div); border-radius:12px; padding:12px; margin-bottom:8px; }
.pachoice.propman.on { border-color: var(--df-primary); }
.pachoice.propman small + small { margin-top:4px; }
.propmap { height:180px; border-radius:var(--df-r,8px); overflow:hidden; margin:12px 0 4px; }
.propmap > * { display:block; height:100%; }
.pasum { display:flex; gap:16px; flex-wrap:wrap; font-size:13px; margin:8px 0 12px; }
.pasum .ok b { color: var(--success-color, #2e7d32); }
.pasum .warn b { color: var(--warning-color, #e65100); }
.pacards { display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:12px; }
.pacard { border:1px solid var(--divider-color); border-radius:var(--df-r,8px); padding:8px 12px; }
.pacard.conflict { border-color: var(--warning-color, #e65100); }
.pacard .pach { display:flex; align-items:center; gap:8px; margin-bottom:4px; --mdc-icon-size:20px; }
.pacard .pach small { display:block; color:var(--secondary-text-color); font-size:12px; }
.pacard ul { list-style:none; margin:0; padding:0; font-size:13px; }
.pacard li { display:flex; align-items:center; gap:4px; padding:2px 0; --mdc-icon-size:16px; }
.paok { color: var(--success-color, #2e7d32); }
.pawarn { color: var(--warning-color, #e65100); --mdc-icon-size:18px; }
.paconf { display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:12px; }
.pachoice { display:flex; gap:8px; align-items:flex-start; padding:4px 0; cursor:pointer; }
.pachoice small { display:block; color:var(--secondary-text-color); font-size:12px; }
.proph ha-icon { margin-right:4px; vertical-align:-3px; }
.proprow { display:flex; align-items:center; gap:8px; font-size:14px; line-height:1.45; }
.proparea { display:flex; align-items:center; gap:12px; padding:8px 12px; border-top:1px solid var(--df-div); font-size:14px; }
.proparea:first-child { border-top:0; }
.proparea .pan { min-width:160px; font-weight:500; }
.proparea .pap { display:flex; gap:16px; flex-wrap:wrap; color: var(--df-sec); }
.proparea.dup { background: color-mix(in srgb, var(--st-ap) 6%, transparent); }
.proparea .pach { display:inline-flex; align-items:center; gap:6px; color: var(--primary-text-color); cursor:pointer; }
.proparea .pach small { color: var(--df-sec); font-size:12px; }
.ptl { color: var(--df-sec); font-size:13px; }
.ptl { margin:0; padding-left:48px; display:flex; flex-direction:column; gap:4px; }
@media (max-width: 760px) { .propopts, .pbens { grid-template-columns: 1fr; } .proptiles { grid-template-columns: repeat(2, minmax(0,1fr)); } }
.sreset { display:inline-flex; align-items:center; gap:4px; color: var(--df-sec); --mdc-icon-size:15px; } .sreset:hover { color: var(--df-primary); }
.alrow { display:flex; align-items:center; gap:8px; flex-wrap:wrap; } .alrow .btn { --mdc-icon-size:16px; }
.frvals { display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-top:8px; font-size:13px; }
.gluebox { margin: 12px 14px 0; padding:10px 12px; border-radius:10px; background: var(--df-tint); font-size:12px; color: var(--df-sec); display:flex; flex-direction:column; gap:4px; }
.gluebox.ok { color: var(--df-ok, #43a047); }
.gluebox.warn { background: color-mix(in srgb, var(--df-warn) 12%, var(--df-card)); }
.glstrip { fill: #f59e0b; fill-opacity:.45; stroke:#d97706; stroke-width:2; stroke-dasharray: 5 3; }
.glstrip.focus { fill-opacity:.75; stroke-width:3; }
.glline { stroke:#16a34a; stroke-width:4; stroke-linecap:round; animation: glfade 4s ease-out forwards; }
@keyframes glfade { 0%, 60% { opacity:1; } 100% { opacity:.25; } }
.app:has([data-act="glue"]:hover) .glstrip { animation: glpulse .9s ease-in-out infinite alternate; }
@keyframes glpulse { from { fill-opacity:.25; } to { fill-opacity:.85; } }
.gluepair { text-align:left; font-size:12px; padding:2px 0; }
.gluebar { display:flex; align-items:center; gap:8px; font-size:13px; padding: 4px 6px 4px 12px; border-radius: 18px; background: var(--df-tint); }
.gluebox b { color: var(--primary-text-color); }
.gluebox .acts { display:flex; gap:8px; justify-content:flex-end; }
.selcard { flex:none; background: var(--df-card); border:1.5px solid var(--df-primary); border-radius:12px; overflow:hidden; }
.selcard > .details { margin:0; padding: 12px 14px; border:0; border-radius:0; background: transparent; }
/* 0.15 step 1: the inspector shell */
.selcard { border:1px solid var(--df-div); overflow:clip; }
.selcard > .details.insp { padding:0; gap:0; }
.insp .ihd { padding:12px 14px 12px; display:flex; flex-direction:column; gap:8px; border-bottom:1px solid var(--df-div); position:sticky; top:0; z-index:3; background: var(--df-card); }
.insp .ihd .back { font-size:12px; }
.insp .iico { width:40px; height:40px; border-radius:10px; background: color-mix(in srgb, var(--df-sec) 12%, transparent); display:flex; align-items:center; justify-content:center; flex:none; --mdc-icon-size:22px; }
.insp .ihd .nm { font-size:16px; font-weight:600; }
.insp .ichips { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
/* 0.15.2 Inspector header v2 */
.insp .roomchip { display:inline-flex; align-items:center; gap:5px; padding:2px 9px 2px 6px; border-radius:999px; border:1px solid color-mix(in srgb, var(--rc) 55%, var(--df-div)); background: color-mix(in srgb, var(--rc) 14%, var(--df-card)); color: var(--primary-text-color); font:inherit; font-size:12px; cursor:pointer; }
.insp .roomchip ha-icon { --mdc-icon-size:15px; color: var(--rc); }
.insp .roomchip.on { box-shadow: 0 0 0 2px var(--rc); }
.insp .ibrand { font-size:12px; color: var(--df-sec); }
.insp .ictx { flex-basis:100%; font-size:12.5px; color: var(--df-sec); }
.insp .whatchip { margin-left:6px; padding:1px 8px; border-radius:999px; border:1px solid var(--df-div); background: var(--df-hover); color: var(--df-sec); font:inherit; font-size:11.5px; cursor:pointer; vertical-align:middle; }
.insp .nm + .whatchip, .insp .nmin + .whatchip { margin-top:4px; }
.insp .ilabel { margin:10px 2px 2px; font-size:11px; letter-spacing:.06em; text-transform:uppercase; color: var(--df-sec); }
.insp .isec.prtsec .isi ha-icon { color: var(--df-parts); }
.insp .prt { display:flex; align-items:center; gap:10px; padding:6px 0; border-bottom:1px solid var(--df-div); }
.insp .prt .pico { --mdc-icon-size:18px; color: var(--df-parts); flex:none; }
.insp .prt .pmain { flex:1; min-width:0; display:flex; flex-direction:column; }
.insp .prt .pnm { font-size:13px; font-weight:500; display:flex; align-items:center; gap:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.insp .prt .pmain small { font-size:12px; color: var(--df-sec); }
.insp .prt .pok { --mdc-icon-size:16px; color: var(--success-color, #43a047); flex:none; }
.insp .prt .pdot { width:9px; height:9px; border-radius:50%; background: var(--warning-color, #ffa000); flex:none; margin:0 3px; }
.insp .prt .link { font-size:12.5px; }
.insp .pmore { font-size:12.5px; margin-top:4px; }
.insp .pfoot { display:flex; flex-direction:column; align-items:stretch; gap:10px; margin-top:10px; }
.insp .pfoot .btn.pwide { justify-content:center; display:inline-flex; align-items:center; gap:6px; --mdc-icon-size:16px; }
.insp .pfoot .psel { display:flex; align-items:center; gap:10px; }
.insp .prt .btn.sm { padding:3px 12px; font-size:12.5px; min-height:0; }
.insp .prt .pck { width:16px; height:16px; margin:0; flex:none; }
.insp .prt .pico.ico { width:32px; height:32px; border-radius:8px; justify-content:center; align-items:center; background: var(--df-hover, rgba(127,127,127,.12)); }
.insp .prt { min-height:44px; } .insp .prt .pnm { min-height:22px; }
/* 0.15.11: one action at the bottom of a card (and in Device parts): icon + red label, a grey line under it */
.iactw { display:flex; flex-direction:column; align-items:flex-start; gap:1px; }
.iact { background:none; border:0; padding:4px 0; margin:0; color: var(--error-color, #b3261e); display:inline-flex; align-items:center; gap:8px; font:inherit; font-size:14px; cursor:pointer; --mdc-icon-size:18px; }
.iact:hover span, .iact:focus-visible span { text-decoration:underline; }
.iactn { color: var(--df-sec); font-size:12px; line-height:1.4; margin-left:26px; }
b.nm { font-weight:500; color: var(--primary-text-color); } /* 0.15.12: a name in a sentence */
.qgft .qgabout { padding:0; min-height:0; font:inherit; color:inherit; text-decoration:underline dotted; }
.rsabout { display:flex; flex-direction:column; gap:4px; border-top:1px solid var(--divider-color); padding-top:12px; margin:8px 0 4px; }
.rsabout small { color: var(--df-sec); }
.insp .ift.ift1 { display:block; }
/* 0.15.4 device identification */
.insp .iddot { display:inline-block; width:7px; height:7px; border-radius:50%; background: var(--df-primary); margin-right:5px; vertical-align:1px; flex:none; }
.insp .idwhy { margin-top:6px; padding:8px 10px; border:1px solid var(--df-div); border-radius:10px; background: var(--df-card); font-size:12.5px; display:flex; flex-direction:column; gap:3px; }
.insp .idwh { display:flex; align-items:center; gap:8px; margin-bottom:2px; }
.idconf { font-size:11px; padding:1px 7px; border-radius:999px; }
.idconf.ok { color: var(--df-ok); background: var(--df-ok-tint); }
.idconf.warn { color: var(--df-warn); background: color-mix(in srgb, var(--df-warn) 12%, var(--df-card)); }
.idconf.off { color: var(--df-sec); background: var(--df-hover); }
.insp .idr { display:flex; align-items:center; gap:6px; --mdc-icon-size:14px; }
.insp .idr ha-icon { color: var(--df-ok); }
.insp .idfx { color: var(--df-sec); margin-top:2px; }
.insp .idft { display:flex; align-items:center; gap:6px; margin-top:4px; color: var(--df-sec); font-size:12px; --mdc-icon-size:14px; }
.ipop.long { width:420px; max-width:90vw; }
/* 0.15.8: Advanced → Identification (the review's row reused) */
.insp .idblock { display:flex; flex-direction:column; gap:6px; padding:8px 0; border-top:1px solid var(--df-div); }
.insp .idbh { font-weight:600; }
.insp .idnow { display:flex; align-items:baseline; gap:8px; font-size:13px; }
.insp .idnow > span, .insp .idsugh { color: var(--df-sec); font-size:12.5px; min-width:64px; }
.insp .idnow small { color: var(--df-sec); }
.insp .idrow2.insp2 { border-bottom:0; padding:2px 0; }
.insp .idres { display:flex; align-items:center; gap:4px; font-size:12.5px; color: var(--df-sec); }
.insp .idres svg { width:14px; height:14px; color: var(--df-ok); }
.insp button.newbar.insb { width:100%; margin:6px 0 2px; }
.insp .idblock.flash { animation: idflash 1.4s ease-out; border-radius:8px; }
@keyframes idflash { 0%, 40% { background: color-mix(in srgb, var(--df-primary) 18%, transparent); } 100% { background: transparent; } }
/* 0.15.9: the review row in the narrow Inspector: change + pill, chips, then the actions on their own line */
.insp .idrow2.insp2 .idn { display:flex; flex-direction:column; gap:4px; }
.insp .idrow2.insp2 .idt { display:contents; }
.insp .idrow2.insp2 .idnm { order:1; }
.insp .idrow2.insp2 > .idn > small { order:0; }
.insp .idrow2.insp2 .idchips { order:2; }
.insp .idrow2.insp2 .idacts { order:3; margin-left:0; }
.insp .idrow2.insp2 .idwhy2 { order:4; }
.idwhy2 .idr.alt ha-icon { color: var(--df-sec); }
.insp .onwall { display:inline-flex; align-items:center; gap:4px; color: var(--df-ok); font-size:12.5px; }
.insp .onwall svg { width:14px; height:14px; }
.idex { display:flex; flex-direction:column; gap:4px; margin-top:10px; padding-top:8px; border-top:1px solid var(--df-div); }
.ipop .idex b { display:inline; margin:0; font-size:inherit; }
.ipop .idex .idexh { font-weight:600; font-size:13px; }
.idex .idrow2 { border-bottom:0; padding:6px 0; }
.idexrow { display:block; opacity:.7; pointer-events:none; } /* the real review row, as an example: greyed, inert */
.idexl { font-size:12.5px; color: var(--df-sec); }
.idlist { display:flex; flex-direction:column; max-height:55vh; overflow:auto; }
/* 0.15.6 review device identification (two sections) */
.idhead { display:flex; align-items:flex-start; gap:10px; --mdc-icon-size:22px; }
.idhead > ha-icon { color: var(--df-primary); margin-top:2px; }
.idhead > span { flex:1; min-width:0; display:flex; flex-direction:column; }
.idhead h2 { margin:0; }
.idhead small { color: var(--df-sec); font-size:12.5px; }
.idtitle { display:flex; align-items:center; gap:6px; }
.idsec2 { border-bottom:0; }
.idsech2 { position:sticky; top:0; background: var(--df-card, var(--card-background-color)); z-index:1; padding:4px 0; }
.idrow2 .idt { justify-content:space-between; }
.idrow2 .idnm { display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0; }
.idrow2 .idacts { display:flex; align-items:center; gap:10px; flex:none; margin-left:auto; }
.idrow2 .idkeepb { padding:3px 10px; font-size:12.5px; min-height:0; height:auto; }
@media (max-width: 520px) { .idrow2 .idt { display:contents; } .idrow2 .idacts { order:99; margin-left:0; } }
.idfils { display:flex; flex-wrap:wrap; gap:6px; margin:10px 0 4px; }
.idfil { border:1px solid var(--df-div); background: var(--df-card); color: var(--primary-text-color); border-radius:999px; padding:3px 10px; font-size:12.5px; cursor:pointer; }
.idfil.on { background: color-mix(in srgb, var(--df-primary) 14%, var(--df-card)); border-color: var(--df-primary); color: var(--df-primary); }
.idsec { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color: var(--df-sec); margin:12px 0 2px; font-weight:600; }
.idsech { margin:0 0 4px; }
.idgh { font-size:12.5px; font-weight:600; margin:8px 0 0; color: var(--primary-text-color); }
.idgh span { color: var(--df-sec); font-weight:400; }
.idrow2 { display:flex; align-items:flex-start; gap:10px; padding:9px 0; border-bottom:1px solid var(--df-div); }
.idrow2 .idck { padding-top:2px; }
.idrow2 .idck input { width:18px; height:18px; accent-color: var(--df-primary); cursor:pointer; }
.idicons { display:flex; align-items:center; gap:3px; color: var(--df-sec); --mdc-icon-size:18px; padding-top:1px; }
.idicons .to { color: var(--df-primary); }
.idrow2 .idn { flex:1; min-width:0; display:flex; flex-direction:column; gap:3px; }
.idrow2 .idt { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.idrow2 small { color: var(--df-sec); font-size:12.5px; }
.idrow2 small b { color: var(--primary-text-color); font-weight:600; }
.idchips, .idmems { display:flex; flex-wrap:wrap; gap:5px; }
.idchip { font-size:11.5px; padding:1px 8px; border-radius:999px; background: var(--df-hover); color: var(--df-sec); }
.idchip.amber { color: var(--df-warn); background: color-mix(in srgb, var(--df-warn) 12%, var(--df-card)); }
.idmem { display:inline-flex; align-items:center; gap:4px; font-size:12.5px; padding:2px 8px; border:1px solid var(--df-div); border-radius:8px; --mdc-icon-size:15px; }
.idmem ha-icon { color: var(--df-sec); }
.idacts { display:flex; gap:12px; }
.idacts .link { padding:0; font-size:12.5px; }
.idwhy2 { display:flex; flex-direction:column; gap:3px; padding:6px 8px; border-radius:8px; background: var(--df-hover); font-size:12.5px; }
.idwhy2 .idr { display:flex; align-items:center; gap:6px; --mdc-icon-size:14px; }
.idwhy2 .idr ha-icon { color: var(--df-ok); flex:none; }
.idwhy2 .link { align-self:flex-start; padding:0; font-size:12px; }
.idconfirm { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; margin-top:10px; padding:10px 12px; border-radius:10px; border:1px solid var(--df-primary); background: color-mix(in srgb, var(--df-primary) 8%, var(--df-card)); font-size:13px; }
.idconfirm > span:not(.idcfa) { color: var(--df-sec); flex:1 1 220px; }
.idcfa { display:flex; gap:8px; margin-left:auto; }
.idfoot { align-items:center; }
.idfoot .idn2 { color: var(--df-sec); font-size:12.5px; }
.idrow { display:flex; align-items:center; gap:10px; padding:8px 0; border-bottom:1px solid var(--df-div); }
.idrow .idn { flex:1; min-width:0; display:flex; flex-direction:column; }
.idrow .idn small { color: var(--df-sec); font-size:12px; }
.idrow .idn small.idfx { color: var(--df-primary); }
.insp .prt .phere { color: var(--df-parts); font-size:11px; font-weight:600; white-space:nowrap; }
.insp .prt .pico.ico { display:inline-flex; --mdc-icon-size:18px; }
.insp .ichip { font-size:11.5px; padding:2px 8px; border-radius:999px; background: color-mix(in srgb, var(--df-sec) 12%, transparent); color: var(--df-sec); white-space:nowrap; }
.insp .ichipw { display:inline-flex; align-items:center; gap:4px; white-space:nowrap; }
.insp .ichip.ok { background: color-mix(in srgb, var(--df-ok, #43a047) 16%, transparent); color: var(--df-ok, #2e7d32); }
.insp .ichip.ap { background: transparent; border:1px dashed var(--st-ap); color: var(--st-ap); }
.insp .ichip.tp { background: color-mix(in srgb, var(--st-todo) 14%, transparent); color: var(--st-todo); }
.insp .ichip.el { background: color-mix(in srgb, var(--st-else) 14%, transparent); color: var(--st-else); }
.insp .iwhat { display:flex; align-items:center; gap:8px; font-size:12.5px; color: var(--df-sec); }
.insp .iwhat > span { white-space:nowrap; display:flex; align-items:center; gap:4px; }
.insp .iwhat select { flex:1; min-width:0; }
.insp .ihint { font-size:12px; color: var(--df-sec); }
.insp .ibody { padding:10px 12px 12px; display:flex; flex-direction:column; gap:8px; }
.insp .isec { border:1px solid var(--df-div); border-radius:12px; background: var(--df-card); }
.insp .ish { width:100%; display:flex; align-items:center; gap:10px; padding:8px 10px; border:0; background:transparent; color: inherit; font: inherit; text-align:left; cursor:pointer; border-radius:11px; }
.insp .ish:hover { background: color-mix(in srgb, var(--df-primary) 6%, transparent); }
.insp .ish:focus-visible { outline:2px solid var(--df-primary); outline-offset:-2px; }
.insp .isi { width:30px; height:30px; border-radius:8px; background: color-mix(in srgb, var(--df-primary) 12%, transparent); color: var(--df-primary); display:flex; align-items:center; justify-content:center; flex:none; --mdc-icon-size:18px; }
.insp .ist { flex:1; min-width:0; display:flex; flex-direction:column; }
.insp .ist b { font-size:14px; font-weight:600; }
.insp .ist small { font-size:12px; color: var(--df-sec); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.insp .ichev { color: var(--df-sec); display:flex; }
.insp .ichev svg { width:16px; height:16px; transition: transform .15s; }
.insp .isec.open { border-color: color-mix(in srgb, var(--df-primary) 50%, var(--df-div)); }
.insp .isec.open .ish { background: color-mix(in srgb, var(--df-primary) 8%, transparent); border-radius:11px 11px 0 0; }
.insp .isec.open .ichev svg { transform: rotate(180deg); }
.insp .isec.amber .isi { background: color-mix(in srgb, #f59e0b 18%, transparent); color:#d48806; }
.insp .isec.amber.open { border-color: color-mix(in srgb, #f59e0b 60%, var(--df-div)); }
.insp .isec.amber.open .ish { background: color-mix(in srgb, #f59e0b 12%, transparent); }
.insp .isb { padding:10px 12px 12px; display:flex; flex-direction:column; gap:10px; }
.insp .isb > .lsec { border:0; background:transparent; padding:0; }
.insp .isb > .lsec > .lh { display:none; }
.insp .isb > .lsec.opn, .insp .isb > .lsec.air { border:0; background:transparent; padding:0; }
.insp .iacts { display:flex; flex-wrap:wrap; gap:6px; }
.insp .iacts select { width:auto; flex:1; min-width:120px; }
/* 0.15 step 2: section contents */
.insp .rowl { font-size:12.5px; font-weight:600; color: var(--primary-text-color); display:inline-flex; align-items:center; gap:4px; }
.insp .irow { display:flex; align-items:center; gap:8px; justify-content:space-between; font-size:12.5px; }
.insp .itiles { display:flex; gap:8px; }
.insp .itile { flex:1; min-width:0; display:flex; flex-direction:column; align-items:center; gap:5px; padding:8px 4px 7px; border:1px solid var(--df-div); border-radius:10px; background: var(--df-card); color: inherit; font: inherit; font-size:12px; cursor:pointer; }
.insp .itile:hover { border-color: color-mix(in srgb, var(--df-primary) 50%, var(--df-div)); }
.insp .itile.on { border:2px solid var(--df-primary); padding:7px 3px 6px; background: color-mix(in srgb, var(--df-primary) 7%, var(--df-card)); font-weight:600; }
.insp .itpv { width:48px; height:48px; border-radius:9px; background: color-mix(in srgb, var(--df-sec) 10%, transparent); display:flex; align-items:center; justify-content:center; overflow:hidden; --mdc-icon-size:26px; position:relative; }
.insp .itpv img { width:86%; height:86%; object-fit:contain; }
.insp .itplus { font-size:20px; color: var(--df-sec); }
.insp .ittouch { width:34px; height:22px; border:2px dashed #f0a020; border-radius:3px; }
.insp .iseg { display:flex; border:1px solid var(--df-div); border-radius:8px; overflow:hidden; }
.insp .iseg button { flex:1; border:0; border-right:1px solid var(--df-div); border-radius:0; background: var(--df-card); color: inherit; font: inherit; font-size:12.5px; padding:6px 4px; cursor:pointer; min-width:0; }
.insp .iseg button:last-child { border-right:0; }
.insp .iseg button.on { background: var(--df-primary); color:#fff; }
.insp .ithree { display:flex; gap:6px; }
.insp .ithree > label { flex:1; min-width:0; }
.insp .iswitch { display:inline-flex; align-items:center; gap:6px; font-size:12.5px; font-weight:600; cursor:pointer; }
.insp .note.amber { background: color-mix(in srgb, #f59e0b 14%, var(--df-card)); }
.insp .lclr span { font-size:12px; color: var(--df-sec); min-width:56px; text-align:right; }
.insp .ift { border-top:1px solid var(--df-div); padding:10px 12px; display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
header h1 { display:flex; align-items:center; gap:8px; }
header h1 .logo { width:32px; height:32px; }
.plancard { flex: 1 1 auto; min-width:0; min-height:0; background: var(--df-card); border:1px solid var(--df-div); border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:8px; }
.canvas { position:relative; flex:1 1 0; min-height:220px; background: var(--primary-background-color); border-radius:8px; overflow:hidden; }
.viewport { position:absolute; left:50%; top:50%; transform: translate(-50%, -50%); overflow:hidden; touch-action:none; user-select:none; -webkit-user-select:none; }
/* test12 (#16): a tall plan zoomed in grows to the canvas width and scrolls up / down. */
.vscroll { position:absolute; inset:0; overflow:hidden; }
.vscroll.grown { overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain; }
.vscroll.grown > .viewport { position:relative; left:auto; top:auto; transform:none; margin:4px auto; }
.viewport.cross { cursor: crosshair; }
.stage { position:absolute; inset:0; transform-origin:0 0; }
.stage img { position:absolute; inset:0; width:100%; height:100%; display:block; pointer-events:none; }
.stage img.wallsov { image-rendering: pixelated; }
.stage svg.ov { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; overflow:visible; }
.layer { position:absolute; inset:0; pointer-events:none; }
.stage .houseov { position:absolute; pointer-events:none; }
.stage .houseov img { opacity:.45; }
.stage .houseov i { position:absolute; width:6px; height:6px; margin:-3px 0 0 -3px; border-radius:50%; background: var(--df-primary); opacity:.6; }
.stage .houseov i.up { background:transparent; border:1.5px solid var(--df-primary); }
.mk { position:absolute; width:40px; height:40px; margin:-20px 0 0 -20px; padding:0; border:0; background:transparent; display:flex; align-items:center; justify-content:center; cursor:grab; pointer-events:auto; touch-action:none; }
.mk .ring { width:28px; height:28px; border-radius:50%; background: var(--df-card); display:flex; align-items:center; justify-content:center; border: 2.5px solid var(--c1); box-shadow: 0 1px 3px rgba(0,0,0,.25); --mdc-icon-size: 16px; color: var(--primary-text-color); }
.mk.two .ring { box-shadow: 0 0 0 2px var(--df-card), 0 0 0 4px var(--c2); }
.mk.approx .ring { border-style: dashed; }
.mk.sel .ring { outline: 3px solid var(--df-primary); outline-offset: 4px; }
.mk .tip.multi { white-space:nowrap; text-align:left; line-height:1.35; }
.mk .tip { position:absolute; bottom:38px; left:50%; transform:translateX(-50%); white-space:nowrap; background: rgba(28,28,28,.92); color:#fff; font-size:12px; padding:4px 8px; border-radius:6px; opacity:0; pointer-events:none; transition: opacity .12s; }
.mk:hover .tip, .mk.sel .tip, .names-always .mk .tip { opacity:1; }
.names-off .mk:not(:hover):not(.sel) .tip { opacity:0; }
.mk:hover, .mk.sel { z-index: 5; }
.mk .count { position:absolute; top:0; right:0; min-width:18px; height:18px; border-radius:9px; background: var(--df-primary); color:#fff; font-size:11px; font-weight:500; display:flex; align-items:center; justify-content:center; border:2px solid var(--df-card); }
.mk.flash::after { content:''; position:absolute; left:50%; top:50%; width:28px; height:28px; margin:-14px 0 0 -14px; border-radius:50%; animation: pulse 1.2s ease-out 4; pointer-events:none; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--df-primary) 60%, transparent); } 100% { box-shadow: 0 0 0 22px transparent; } }
.mk.dragging { cursor: grabbing; z-index: 6; pointer-events:none; }
.mk .count.bondc { background: var(--df-ok); }
.mk .count.stk { background: #6b7280; }
.mk .count.spl { left:0; right:auto; background: var(--df-parts); --mdc-icon-size:11px; } /* 0.15.10: a member of a split device */
.lgbadge.spl { background: var(--df-parts); --mdc-icon-size:11px; }
.mk.approx::before { content:''; position:absolute; left:50%; top:50%; width:44px; height:44px; margin:-22px 0 0 -22px; border-radius:50%; background: radial-gradient(circle, rgba(245,158,11,.6) 45%, rgba(245,158,11,0) 70%); pointer-events:none; }
.mk.droptgt { z-index: 7; }
.mk.droptgt .ring { transform: scale(1.45); transition: transform .15s; box-shadow: 0 0 0 4px var(--df-card), 0 0 0 7px var(--df-primary); }
.mk.droptgt .tip { opacity:1; background: var(--df-primary); }
.mk.ph { width:48px; height:48px; margin:-24px 0 0 -24px; }
.mk.ph .ring { width:36px; height:36px; background: var(--primary-text-color); color: var(--df-card); border:2px dashed var(--df-card); outline: 2px dashed var(--primary-text-color); outline-offset: 1px; --mdc-icon-size: 22px; }
.mk.ph.sel .ring { outline: 3px solid var(--df-primary); outline-offset: 4px; }
.mk.ph.empty .ring { animation: phglow 1.6s ease-in-out infinite; }
@keyframes phglow { 0%,100% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--df-primary) 50%, transparent); } 50% { box-shadow: 0 0 0 10px color-mix(in srgb, var(--df-primary) 15%, transparent); } }
.mk .count.phc { background: var(--primary-text-color); color: var(--df-card); }
.stackpop { position:absolute; transform: translate(-50%, 26px); background: var(--df-card); color: var(--primary-text-color); border:1px solid var(--df-div); border-radius:10px; box-shadow:0 6px 18px rgba(0,0,0,.25); padding:6px; display:flex; flex-direction:column; gap:2px; min-width:200px; pointer-events:auto; z-index:9; font-size:13px; }
.stackpop.up { transform: translate(-50%, calc(-100% - 26px)); }
.stackpop .sh { font-size:11px; color: var(--df-sec); padding:2px 6px 4px; display:flex; align-items:center; position:sticky; top:-6px; background: var(--df-card); z-index:1; }
.stackpop { overflow-y:auto; overscroll-behavior:contain; }
:host(.stackon) .mk .tip { opacity:0 !important; }
.stackpop .sh button { margin-left:auto; }
.stackpop .si { display:flex; align-items:center; gap:8px; border:0; background:transparent; padding:6px; border-radius:8px; cursor:pointer; font: inherit; color: inherit; text-align:left; }
.stackpop .si:hover { background: var(--df-hover); }
.stackpop .si .ico { --mdc-icon-size:16px; display:flex; }
.details .bh { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.details .bcount { background: var(--df-ok); color:#fff; border-radius:9px; font-size:11px; font-weight:600; padding:1px 7px; }
.details .bcount.ph { background: var(--primary-text-color); color: var(--df-card); }
.details .mems { display:flex; flex-direction:column; gap:2px; }
.details .aprow { font-size:13px; padding:2px 0; } /* bond member placed apart (Network, Health) */
.details .mem { display:flex; align-items:center; gap:8px; padding:4px 2px; border-radius:8px; }
.details .mem .cring { width:22px; height:22px; border-radius:50%; border:2px solid var(--c1); display:flex; align-items:center; justify-content:center; --mdc-icon-size:13px; flex:none; background: var(--df-card); }
.details .mem .link { padding:0; text-align:left; flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.details .mem .mst { font-size:12px; color: var(--df-sec); white-space:nowrap; }
.details .mem .mnm { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; } /* 0.15.11: automatic bond rows */
.details .mem .small { width:24px; height:24px; }
.details input.nmin { font: inherit; font-size:15px; font-weight:500; border:1px solid transparent; border-radius:6px; padding:2px 4px; margin-left:-4px; width:100%; background:transparent; color: inherit; box-sizing:border-box; }
.details input.nmin:hover, .details input.nmin:focus { border-color: var(--df-div); background: var(--df-card); outline:none; }
.details .more { display:flex; flex-direction:column; gap:10px; border-top:1px dashed var(--df-div); padding-top:10px; }
.details .back { align-self:flex-start; padding:0; font-size:12px; }
.details label.fl { font-size:12px; color: var(--df-sec); display:flex; flex-direction:column; gap:4px; }
.itipw { position:relative; display:inline-flex; vertical-align:middle; }
.itip { width:18px; height:18px; border-radius:50%; border:1px solid var(--df-sec); background:transparent; color: var(--df-sec); font: italic 600 11px/1 Georgia, serif; cursor:pointer; padding:0; display:inline-flex; align-items:center; justify-content:center; }
.itip.on, .itip:hover { border-color: var(--df-primary); color: var(--df-primary); }
.ipop { position:fixed; top:-999px; left:-999px; width:260px; z-index:var(--z-tip); background: var(--df-card); color: var(--primary-text-color); border:1px solid var(--df-div); border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,.22); padding:10px 12px; font-size:12.5px; line-height:1.45; font-style:normal; font-weight:400; text-align:left; white-space:normal; }
.ipop b { display:block; font-size:13px; margin-bottom:4px; }
.ipop .ipb { white-space: pre-line; }
.ipop a { color: var(--df-primary); }
.ipop .x { position:absolute; top:4px; right:4px; border:0; background:transparent; color: var(--df-sec); cursor:pointer; font-size:13px; }
.ovctl.layerctl { display:flex; gap:6px; align-items:flex-start; }
.pici { position:absolute; pointer-events:none; z-index:2; opacity:.92; }
.spinbox { position:relative; display:block; width:160px; max-width:100%; border-radius:8px; background: repeating-conic-gradient(rgba(127,127,127,.18) 0 25%, transparent 0 50%) 0 0/16px 16px; cursor:crosshair; touch-action:none; overflow:hidden; }
.spinbox img { position:absolute; inset:0; width:100%; height:100%; object-fit:contain; pointer-events:none; }
.spinbox .spinpt { position:absolute; width:18px; height:18px; margin:-9px 0 0 -9px; border-radius:50%; border:2px solid #f59e0b; background: rgba(245,158,11,.25); box-shadow: 0 0 0 1px rgba(0,0,0,.5); pointer-events:none; }
.spinbox .spinpt::before, .spinbox .spinpt::after { content:""; position:absolute; background:#f59e0b; }
.spinbox .spinpt::before { left:7px; top:-6px; width:2px; height:26px; }
.spinbox .spinpt::after { top:7px; left:-6px; height:2px; width:26px; }
.lnight { position:absolute; pointer-events:none; z-index:2; }
.lnight.lnc { mix-blend-mode: multiply; } /* LC-1: the card's night, painted */
/* 0.14.9.8: with the night preview on, what you work with stays above the night (pictures stay under it, as on the card) */
:where(.layer.nightp) > .mk, :where(.layer) > svg.lwork { z-index:3; }
svg.lwork { position:absolute; pointer-events:none; overflow:visible; background:none; border:0; padding:0; stroke:none; fill:none; } .lnight.g1 { mix-blend-mode: soft-light; } .lnight.g2 { mix-blend-mode: screen; }
svg.lfx { position:absolute; pointer-events:none; z-index:2; overflow:visible; background:none; border:0; padding:0; stroke:none; stroke-width:0; fill:none; } /* not the icon style (svg { stroke… }) */
.pici img, .pict img { width:100%; height:100%; display:block; object-fit:contain; }
.pici .ptint, .pict .ptint { position:absolute; inset:0; mix-blend-mode:multiply; -webkit-mask-size:100% 100%; mask-size:100% 100%; -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat; pointer-events:none; }
.pict { position:relative; display:inline-flex; align-items:center; justify-content:center; width:44px; height:44px; border-radius:8px; background:var(--df-bg2, rgba(127,127,127,.08)); overflow:hidden; flex:none; }
.pict .ptint { -webkit-mask-size:contain; mask-size:contain; -webkit-mask-position:center; mask-position:center; }
.picprev { display:flex; align-items:center; gap:8px; }
.pgwrap { display:flex; flex-direction:column; gap:6px; max-height:340px; overflow:auto; padding:6px; border:1px solid var(--df-line, rgba(127,127,127,.25)); border-radius:10px; }
.pgh { font-size:13px; font-weight:700; color:var(--df-text, var(--primary-text-color)); margin-top:8px; } /* 0.13.1: group names stand out from picture names */
.pgrid { display:grid; grid-template-columns:repeat(auto-fill, minmax(72px, 1fr)); gap:6px; }
.ptile { position:relative; display:flex; flex-direction:column; align-items:center; gap:3px; padding:6px 4px; border:1px solid transparent; border-radius:8px; background:none; cursor:pointer; font:inherit; color:inherit; }
.ptile:hover { background: rgba(127,127,127,.08); }
.ptile.on { border-color: var(--df-accent, #03a9f4); }
.ptile .pl { font-size:11px; line-height:1.2; text-align:center; }
.ptile .pdel { position:absolute; top:2px; right:4px; font-size:14px; line-height:1; color:var(--df-sec); }
.pici.sel { outline: 2px dashed #f59e0b; outline-offset:2px; }
.pici.pr { opacity:1; }
.pici.fade, .pici.pr.fade { opacity:.2; } /* As.mk.fade */
.lfx g.xmas.fade { opacity:.2; }
.pici.pr .pic { pointer-events:none; cursor:default; }
.pvsw { display:flex; gap:4px; flex-wrap:wrap; }
.pvsw.iseg { gap:0; flex-wrap:nowrap; }
.pvsw button { flex:1; min-width:60px; border:1px solid var(--df-line, rgba(0,0,0,.2)); background:transparent; color:inherit; border-radius:6px; padding:4px 6px; font:inherit; font-size:12px; cursor:pointer; }
.pvsw button.on { background: var(--primary-color, #03a9f4); color:#fff; border-color: var(--primary-color, #03a9f4); }
.tza { position:absolute; box-sizing:border-box; border:2px dashed #f59e0b; background: rgba(245,158,11,.12); border-radius:6px; pointer-events:none; z-index:5; }
.lhd { position:absolute; width:14px; height:14px; margin:-7px 0 0 -7px; border-radius:50%; background:#f59e0b; border:2px solid #fff; box-shadow:0 1px 4px rgba(0,0,0,.4); cursor:grab; pointer-events:auto; touch-action:none; z-index:6; }
.details .layerpop > * { flex:none; }
.lsec { display:flex; flex-direction:column; gap:6px; border:1px solid color-mix(in srgb, #f59e0b 45%, transparent); background: color-mix(in srgb, #f59e0b 8%, var(--df-card)); border-radius:10px; padding:8px 10px; }
.details .lsec .lh { display:flex; align-items:center; gap:6px; font-size:13px; font-weight:500; }
.details .lsec .lh small { font-weight:400; color: var(--df-sec); margin-left:auto; }
:is(.details, .dwsugb) .lchips { display:flex; flex-wrap:wrap; gap:4px; }
:is(.details, .dwsugb) .lchips button { border:1px solid var(--df-div); background: var(--df-card); color: inherit; border-radius:14px; padding:3px 10px; font: inherit; font-size:12px; cursor:pointer; }
:is(.details, .dwsugb) .lchips button.on { border-color:#f59e0b; background: color-mix(in srgb, #f59e0b 22%, var(--df-card)); font-weight:500; }
/* 0.15.17: the opening's card (openings design v1) */
.dwpv { margin:0 0 8px; padding:10px; border:1px solid var(--df-div); border-radius:12px; } .dwptop { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; } .dwptop > span { font-size:13px; color:var(--df-sec); } .dwpv .dwptabs { margin:0; } .dwprev { width:100%; height:auto; display:block; }
.dwfld { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:8px 0 4px; } .dwfld > span { font-size:12px; color:var(--df-sec); min-width:72px; }
.dwns { margin:14px 0 4px; padding-top:12px; border-top:1px solid var(--df-div); } .dwns h5 { margin:0 0 8px; font-size:13px; font-weight:600; } .dwns .fhelp { margin:6px 0 0; }
.dwnsh { display:flex; align-items:center; justify-content:space-between; } .dwnsh h5 { margin:0; }
.dwlive { display:inline-flex; align-items:center; gap:4px; font-size:12px; color:var(--df-ok); background:color-mix(in srgb, var(--df-ok) 12%, transparent); border-radius:999px; padding:2px 8px; } .dwlive svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; }
.dwnsr { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:8px 0 0; font-size:13px; } .dwnsr > span { color:var(--df-sec); }
.dwns .dwnsr select { width:auto !important; flex:none; font:inherit; font-size:13px; padding:3px 6px; border-radius:6px; border:1px solid var(--df-div); background:var(--df-card); color:inherit; }
.dwfld select { font:inherit; font-size:13px; padding:3px 6px; border-radius:6px; border:1px solid var(--df-div); background:var(--df-card); color:inherit; }
.dwmvs { display:grid; grid-template-columns:repeat(auto-fill, minmax(76px, 1fr)); gap:6px; }
.dwmv { display:flex; flex-direction:column; align-items:center; gap:2px; padding:4px; border:1px solid var(--df-div); border-radius:8px; background:var(--df-card); color:inherit; font:inherit; cursor:pointer; }
.dwmv.on { border-color:#f59e0b; background: color-mix(in srgb, #f59e0b 14%, var(--df-card)); } .dwmv small { font-size:11px; }
.optl { display:block; width:auto; height:auto; }
.dwchk { display:flex; align-items:center; gap:6px; font-size:13px; }
.details .lsz { display:flex; gap:8px; align-items:center; font-size:12px; color: var(--df-sec); flex-wrap:wrap; }
.details .lsz input { width:64px; font: inherit; font-size:13px; border:1px solid var(--df-div); border-radius:6px; padding:4px 6px; background: var(--df-card); color: var(--primary-text-color); }
.ovbtn ha-icon { --mdc-icon-size: 22px; display:flex; }
.ovbtn.on { background: var(--df-tint); color: var(--df-primary); border-color: var(--df-primary); }
.mk.bond .ring { box-shadow: 0 0 0 2px var(--df-card), 0 0 0 4px var(--c1); }
.lvlhint { margin:6px 0 0; padding:6px 8px; border-radius:8px; background: color-mix(in srgb, var(--df-primary) 10%, transparent); font-size:12px; }
.pin.epin { width:32px; height:32px; padding:0; box-sizing:border-box; justify-content:center; border-radius:50%; border:2px solid #488fc2; background:#fff; color:#222; }
.pin.epin.src { border-color:#ff9800; }
.pin.epin.bat { border-color:#4db6ac; }
.pin.epin { border-style:dashed; } /* a point you set, not a device: dashed like phantoms */
.pin.epin ha-icon { --mdc-icon-size:18px; }
.epts { margin: 0 0 8px; }
.epts .ghead.static { padding: 8px 12px; cursor:default; }
.epts .row { flex-wrap:wrap; }
.epts .row:has(.rep)::after { content:""; order:8; flex-basis:100%; } /* Replace / Bond go under the name */
.epts .row .rep { order:9; margin: 0 0 8px 38px; border:1px solid #488fc2; color:#2f6fa8; background:transparent; border-radius:12px; padding:2px 10px; font:inherit; font-size:12px; cursor:pointer; max-width: calc(100% - 50px); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.epts .row .rep.note { border-color: transparent; color: var(--df-sec); cursor:default; padding-left:0; }
.epts .ico.av.eptag { display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; box-sizing:border-box; border-radius:50%; border:2px solid #488fc2; background:#fff; color:#222; }
.epts .ico.av.eptag.src { border-color:#ff9800; }
.epts .ico.av.eptag.bat { border-color:#4db6ac; }
.epts .ico.av.eptag.dummy { border-style:dashed; }
.epts .row.faded .ico.av.eptag { opacity:.45; filter: grayscale(1); }
.epts .ico.av.eptag ha-icon { --mdc-icon-size:16px; }
.pin { position:absolute; transform: translate(-50%, -50%); display:flex; align-items:center; gap:2px; font-size:12px; font-weight:500; color: var(--df-primary); background: var(--df-card); border:1.5px solid var(--df-primary); border-radius:12px; padding:3px 8px 3px 4px; white-space:nowrap; pointer-events:auto; cursor:grab; touch-action:none; box-shadow:0 1px 4px rgba(0,0,0,.2); }
.pin svg { width:14px; height:14px; }
#dragghost { position:fixed; left:-1000px; top:-1000px; pointer-events:none; }
.pin.dragpin { position:static; transform:none; display:inline-flex; border-radius: 12px; }
.dragmk { width:40px; height:40px; display:flex; align-items:center; justify-content:center; }
.dragmk .ring { width:28px; height:28px; border-radius:50%; background: var(--df-card); display:flex; align-items:center; justify-content:center; border: 2.5px dashed var(--c1); --mdc-icon-size:16px; }
.pin.dim { opacity:.75; pointer-events:none; }
.ghost { position:absolute; display:flex; align-items:center; gap:6px; pointer-events:none; transform: translate(-12px,-12px); }
.ghost .c { width:24px; height:24px; border-radius:50%; border:2.5px dashed var(--df-primary); background: color-mix(in srgb, var(--df-card) 80%, transparent); }
.ghost.gpin svg { width:14px; height:14px; } .ghost.gpin { transform: translate(-50%, -50%); gap:2px; font-size:12px; font-weight:500; color: var(--df-primary); background: var(--df-card); border:1.5px solid var(--df-primary); border-radius:12px; padding:3px 8px 3px 4px; white-space:nowrap; opacity:.92; }
.ghost .n { font-size:12px; background: var(--df-primary); color:#fff; padding:2px 7px; border-radius:6px; white-space:nowrap; }
.mh { position:absolute; width:16px; height:16px; margin:-8px 0 0 -8px; border-radius:50%; border:3px solid #c2410c; background:#fff; /* O-17: one handle */ pointer-events:auto; cursor:grab; touch-action:none; }
.mbox { position:absolute; transform: translate(-50%, -135%); display:flex; align-items:center; gap:8px; background:#c2410c; color:#fff; padding:6px 10px; border-radius:8px; white-space:nowrap; pointer-events:auto; box-shadow:0 2px 8px rgba(0,0,0,.25); font-size:13px; }
.mbox input { width:64px; border:0; border-radius:6px; padding:5px 6px; font: inherit; color:#1c1c1c; background:#fff; color-scheme: light; }
.mbox input::placeholder { color:#8a8f94; }
.mbox .mhint { opacity:.85; font-size:12px; }
.mbox.dwbox { pointer-events:none; }
.mbox .x { background:transparent; color:#fff; padding:2px 4px; font-size:15px; line-height:1; }
.mbox button { border:0; background:#fff; color:#9a3412; border-radius:6px; padding:5px 10px; font-size:12px; font-weight:500; cursor:pointer; }
.mbox .lk { background:transparent; color:#fff; text-decoration:underline; padding:0; }
.reflbl { position:absolute; transform: translate(-50%, 4px); font-size:11px; color: var(--df-primary); background: color-mix(in srgb, var(--df-card) 90%, transparent); padding:1px 6px; border-radius:4px; white-space:nowrap; }
.empty { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; text-align:center; padding:24px; color: var(--df-sec); }
.planfoot { flex:none; display:flex; align-items:center; flex-wrap:wrap; gap:6px 16px; font-size:12px; color: var(--df-sec); }
.ovctl { position:absolute; z-index:8; }
.ovctl.layerctl { z-index:9; } /* its Layers panel opens over the zoom control */
.ovctl.zoomctl { right:10px; bottom:10px; }
.ovctl.scalectl { left:12px; bottom:12px; pointer-events:none; font-size:12px; color: var(--primary-text-color); background: color-mix(in srgb, var(--df-card) 85%, transparent); border-radius:6px; padding:4px 8px 6px; }
.ovctl.layerctl { right:10px; top:10px; }
.layerctl .lwrap { position:relative; }
.scalebar { display:flex; flex-direction:column; gap:2px; }
.scalebar span:last-child { height:6px; border:2px solid var(--primary-text-color); border-top:0; }
.ovbtn { width:38px; height:38px; border:1px solid var(--df-div); background: var(--df-card); border-radius:10px; display:flex; align-items:center; justify-content:center; cursor:pointer; box-shadow:0 1px 4px rgba(0,0,0,.15); }
.ovbtn.open { background: var(--df-tint); color: var(--df-primary); border-color: var(--df-primary); }
.layerpop { position:absolute; right:0; top:44px; width:320px; max-height:calc(100vh - 220px); overflow-y:auto; overscroll-behavior:contain; background: var(--df-card); border:1px solid var(--df-div); border-radius:16px; box-shadow:0 8px 24px rgba(0,0,0,.2); padding:0; display:flex; flex-direction:column; z-index:30; }
.layerpop .lpophd { display:flex; align-items:center; gap:10px; padding:12px 12px 10px; border-bottom:1px solid var(--df-div); }
.layerpop .lpophd .ast { flex:1; display:flex; flex-direction:column; text-align:left; }
.layerpop .lpophd .ast b { font-size:14px; }
.layerpop .lpophd .ast small { font-size:12px; color: var(--df-sec); }
.lpsec { display:flex; flex-direction:column; gap:1px; padding:6px; border-bottom:1px solid var(--df-div); }
.lrow { display:flex; align-items:center; gap:10px; border:0; background:transparent; border-radius:10px; padding:6px 8px; cursor:pointer; font: inherit; font-size:14px; text-align:left; color: var(--primary-text-color); }
.lrow:hover { background: var(--df-hover); }
.lrow .lico { width:30px; height:30px; border-radius:8px; display:flex; align-items:center; justify-content:center; flex:none; background: color-mix(in srgb, var(--df-primary) 12%, transparent); color: var(--df-primary); --mdc-icon-size:18px; }
.lrow.sub .lico { width:26px; height:26px; --mdc-icon-size:16px; }
.lrow .lcon { color: var(--df-sec); width:12px; flex:none; font-size:13px; }
.lrow .l { flex:1; min-width:0; display:flex; flex-direction:column; }
.lrow .l small { font-size:11px; color: var(--df-sec); }
.lrow .eye { color: var(--df-primary); display:flex; --mdc-icon-size:20px; }
.lrow.off .eye, .lrow.off .l { color: var(--df-sec); }
.lrow.off .lico { background: var(--primary-background-color); color: var(--df-sec); }
.lrow.locked .eye { opacity:.45; }
.lrow[disabled] { cursor:default; }
.lrow[disabled]:hover { background:transparent; }
.lrow.sub { padding-left:12px; font-size:13px; }
.lpsec.lview { gap:8px; padding:10px 14px; }
.lvh { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color: var(--df-sec); }
.lvsel { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:13px; color: var(--df-sec); }
.lvsel > span { display:flex; align-items:center; gap:6px; --mdc-icon-size:16px; }
.lvsel select { font: inherit; font-size:13px; border:1px solid var(--df-div); border-radius:16px; padding:4px 10px; background: var(--df-card); color: var(--primary-text-color); min-width:130px; }
.layerpop .lft { display:flex; align-items:center; justify-content:space-between; padding:10px 14px; font-size:12px; color: var(--df-sec); }
.layerpop .lft .link { display:flex; align-items:center; gap:4px; --mdc-icon-size:16px; font-size:13px; }
.fade-refs line.ref { opacity:.3; }
.reflbl.fade, .rh.fade { opacity:.3; pointer-events:none !important; }
.pin.fade { opacity:.3; pointer-events:none; }
.pin.lbl { background:transparent; border:0; box-shadow:none; padding:0; font-weight:500; color: var(--primary-text-color); text-shadow: 0 0 3px var(--df-card), 0 0 3px var(--df-card), 0 0 2px var(--df-card); transform: translate(-50%, -50%); }
.mk.fade { opacity:.2; pointer-events:none; }
.mk.fade.dwf, .pici.fade.dwf { opacity:.6; } /* 0.15.15 (D-13): Doors & windows: its devices faded only a bit */
.igone { color: var(--df-warn, #b26a00); }
.mk.missing .ring { border-color: var(--df-sec); border-style: dotted; color: var(--df-sec); font-weight:700; }
.rh { position:absolute; width:16px; height:16px; margin:-8px 0 0 -8px; border-radius:50%; border:2.5px solid var(--df-primary); background: var(--df-card); pointer-events:auto; cursor:grab; touch-action:none; z-index:3; }
.reflbl.edit { pointer-events:auto; cursor:pointer; border:1px solid color-mix(in srgb, var(--df-primary) 50%, transparent); }
.reflbl.edit:hover, .reflbl.on { background: var(--df-primary); color:#fff; }
.refpop { position:absolute; transform: translate(-50%, 18px); display:flex; align-items:center; gap:8px; background: var(--df-card); color: var(--primary-text-color); border:1px solid var(--df-div); padding:8px 10px; border-radius:10px; white-space:nowrap; pointer-events:auto; box-shadow:0 6px 18px rgba(0,0,0,.25); font-size:13px; z-index:9; }
.refpop input { width:64px; border:1px solid var(--df-div); border-radius:6px; padding:5px 6px; font: inherit; background: var(--df-card); color: inherit; }
.refpop button { border:0; border-radius:6px; padding:6px 10px; font-size:12px; cursor:pointer; background: var(--df-primary); color:#fff; display:flex; align-items:center; gap:4px; }
.refpop button.del { background:transparent; color: var(--error-color, #b3261e); padding:6px; }
.legend { display:flex; flex-wrap:wrap; align-items:center; gap:4px 12px; }
.legend i { display:inline-block; width:12px; height:12px; border-radius:50%; border:2px solid; vertical-align:-2px; margin-right:4px; }
.legend select { font: inherit; font-size:12px; border:1px solid var(--df-div); border-radius:6px; padding:2px 4px; background: var(--df-card); color: inherit; }
.zoom { display:flex; align-items:center; gap:2px; border:1px solid var(--df-div); border-radius:10px; padding:2px; background: var(--df-card); box-shadow:0 1px 4px rgba(0,0,0,.15); }
.zoom button { width:32px; height:32px; border:0; background:transparent; font-size:18px; cursor:pointer; border-radius:8px; }
.zoom .fit { width:auto; font-size:12px; padding:0 10px; border-left:1px solid var(--df-div); border-radius:0 8px 8px 0; }
.zoom span { min-width:44px; text-align:center; color: var(--primary-text-color); }
.side { flex: 0 0 360px; min-width: 0; min-height:0; background: var(--df-card); border:1px solid var(--df-div); border-radius:12px; display:flex; flex-direction:column; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain; }
.lmwrap.nomenu { width:34px; flex:none; } /* keeps the row's columns in line without a ⋮ */
.restartbar { margin:0 16px 8px; padding:8px 12px; border:1px solid var(--df-div); border-radius:10px; background: var(--df-card); display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.sidehead { padding:12px 14px 4px; display:flex; flex-direction:column; gap:2px; }
.sidehead h2 { margin:0; font-size:16px; font-weight:500; display:flex; align-items:baseline; gap:8px; }
.sidehead p { margin:0; font-size:12px; color: var(--df-sec); line-height:1.4; }
.pill { font-size:12px; font-weight:500; border-radius:10px; padding:1px 8px; background: var(--df-tint); color: var(--df-primary); white-space: nowrap; }
.pill.ok { background: var(--df-ok-tint); color: var(--df-ok); }
.pill.grey { background: var(--primary-background-color); color: var(--df-sec); font-weight:400; }
.pill.warn { background: color-mix(in srgb, var(--df-warn) 15%, var(--df-card)); color: color-mix(in srgb, var(--df-warn) 80%, var(--primary-text-color)); }
/* 0.15 #15: only skipped / room-hidden rows are faded; placed ones show their status icon instead */
.row.faded .main > .ico { opacity:.45; filter: grayscale(1); }
.row.faded .rname { color: var(--df-sec); }
.controls { padding: 8px 12px 6px; display:flex; flex-direction:column; gap:8px; position:relative; }
.search { width:100%; border:1px solid var(--df-div); border-radius:8px; padding:9px 10px; font: inherit; font-size:14px; background: var(--df-card); color: inherit; }
.frow { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.fbtn { display:flex; align-items:center; gap:6px; border:1px solid var(--df-div); background: var(--df-card); border-radius:16px; padding:6px 10px; font-size:13px; font-weight:600; cursor:pointer; }
.fbtn.act { border-color: var(--df-primary); }
.fbtn.open { background: var(--df-tint); }
.fbtn .cnt { background: var(--df-primary); color:#fff; border-radius:9px; font-size:11px; line-height:16px; padding:0 6px; }
.fbtn svg { width:12px; height:12px; }
.pop { position:absolute; left:12px; right:12px; top:100%; z-index:20; background: var(--df-card); border:1px solid var(--df-div); border-radius:12px; box-shadow:0 8px 24px rgba(0,0,0,.18); padding:12px; display:flex; flex-direction:column; gap:10px; max-height:60vh; overflow-y:auto; overscroll-behavior:contain; }
.pop > .btn.primary { position:sticky; bottom:0; box-shadow:0 -6px 10px var(--df-card); }
.chips { display:flex; flex-wrap:wrap; gap:6px; }
.chip { display:flex; align-items:center; gap:6px; border:1px solid var(--df-div); background: var(--df-card); border-radius:16px; padding:6px 10px; font-size:13px; cursor:pointer; }
.chip.on { border-color: var(--df-primary); background: var(--df-tint); color: var(--df-primary); font-weight:500; }
.chip small { color: var(--df-sec); font-size:12px; font-weight:400; }
.chip.done:not(.on) { opacity:.7; }
.chip small.okc { color: var(--df-ok); font-weight:700; font-size:13px; }
.dot { width:9px; height:9px; border-radius:50%; flex:none; }
.opts { display:flex; flex-wrap:wrap; gap:6px 10px; align-items:center; font-size:12px; color: var(--df-sec); }
.opts select { font: inherit; font-size:12px; border:1px solid var(--df-div); border-radius:6px; padding:3px 4px; background: var(--df-card); color: inherit; }
.newbar { margin: 0 12px; padding: 8px 10px; border-radius:8px; background: var(--df-tint); font-size:13px; display:flex; align-items:center; gap:8px; }
.list { flex:none; border-top:1px solid var(--df-div); }
.ghead { width:100%; display:flex; align-items:center; gap:8px; padding:9px 14px; border:0; border-bottom:1px solid var(--df-div); background: color-mix(in srgb, var(--primary-background-color) 60%, var(--df-card)); cursor:pointer; text-align:left; position: sticky; top: 0; z-index: 1; }
.ghead svg { width:14px; height:14px; color: var(--df-sec); }
.ghead b { font-size:14px; font-weight:500; flex:1; }
.row { display:flex; align-items:center; gap:2px; padding:0 6px 0 14px; border-bottom:1px solid color-mix(in srgb, var(--df-div) 50%, transparent); cursor:grab; }
.row:hover { background: var(--df-hover); }
.row.sel { background: var(--df-tint); box-shadow: inset 3px 0 0 var(--df-primary); }
.row .main { flex:1; min-width:0; display:flex; align-items:center; gap:10px; border:0; background:transparent; padding:5px 0; cursor:pointer; text-align:left; }
.ico { width:28px; height:28px; border-radius:8px; background: var(--primary-background-color); display:flex; align-items:center; justify-content:center; flex:none; --mdc-icon-size: 18px; }
.ico.av { width:34px; height:34px; border-radius:50%; background: var(--df-card); border:1px solid var(--df-div); overflow:hidden; }
.ico.av img { width:22px; height:22px; object-fit:contain; }
.rtxt { display:flex; flex-direction:column; gap:3px; min-width:0; flex:1; }
.rname { font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.row.todo .rname { font-weight:500; }
.row.faded .rname { color: var(--df-sec); }
.rmeta { display:flex; gap:4px; align-items:center; flex-wrap:wrap; font-size:12px; color: var(--df-sec); }
.badge { font-size:11px; line-height:16px; padding:0 6px; border-radius:8px; }
.bat-low { color:#8c1d18; background:#fde7e6; }
.bat { color: var(--df-sec); background: var(--primary-background-color); }
.newtag { color:#fff; background: var(--df-primary); }
.small { width:34px; height:34px; border:0; background:transparent; border-radius:50%; cursor:pointer; display:flex; align-items:center; justify-content:center; color: var(--df-sec); flex:none; }
.small:hover { background: var(--df-hover); }
.small.eyeon { color: var(--df-primary); }
.side > .details { flex: none; }
.details .note.parts .prow { display:flex; align-items:center; gap:6px; margin-top:4px; }
.details .note.parts .prow .pn { flex:1; min-width:0; display:flex; flex-direction:column; }
.details .note.parts .prow .pn b { font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.details .note.parts .prow .pn small { color: var(--df-sec); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.details .note.parts .prow .btn { flex:none; padding:2px 8px; min-height:0; font-size:12px; }
.details { margin: 10px 12px 0; padding: 12px; border-radius:12px; border:1px solid color-mix(in srgb, var(--df-primary) 40%, transparent); background: color-mix(in srgb, var(--df-tint) 50%, var(--df-card)); display:flex; flex-direction:column; gap:10px; }
.details .top { display:flex; gap:10px; align-items:flex-start; }
.details .nm { font-size:15px; font-weight:500; }
.details .sub { font-size:12px; color: var(--df-sec); margin-top:2px; }
.details .acts { display:flex; flex-wrap:wrap; gap:6px; }
.stage svg.ov line.she { pointer-events: stroke; cursor: move; touch-action:none; }
.stage svg.ov line.opl { pointer-events: stroke; cursor: pointer; }
.stage svg.ov rect.opl { pointer-events: all; fill: transparent; stroke: none; cursor: pointer; } /* OB-5: a drawn opening's whole drawing */
.dwprops { display:flex; flex-direction:column; gap:6px; margin:0 12px 8px; padding:6px; border-radius:0 0 8px 8px; background: var(--df-tint); } /* 0.15.15 (D-15, D-19): the notice's groups, under it, in its tint */
.dwprop { display:flex; align-items:center; gap:8px; padding:6px 8px; border:1px solid var(--divider-color); border-radius:10px; background: var(--card-background-color); }
.dwprop .dwpi { display:inline-flex; color: var(--secondary-text-color); --mdc-icon-size:20px; }
.dwprop .dwpt { flex:1; min-width:0; display:flex; flex-direction:column; }
.dwprop .dwpt b { font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dwprop .dwpt small { color: var(--secondary-text-color); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
/* 0.15.14 (D-9): suggestions by opening */
.dwpg { display:flex; flex-direction:column; gap:0; padding:0 0 6px; border-radius:8px; background: var(--df-card); overflow:hidden; }
.dwpgh, .dwpd { display:flex; align-items:center; gap:8px; min-width:0; }
/* 0.15.21 (S-1): an opened suggestion and an opening's devices in groups */
button.dwpgh { width:100%; border:0; font:inherit; color:inherit; text-align:left; cursor:pointer; }
.dwpg.on { box-shadow: 0 0 0 1.5px var(--df-primary); }
.dwsugb { padding:8px 10px 0; display:flex; flex-direction:column; gap:6px; }
.dwgrps { display:flex; flex-direction:column; gap:6px; }
.dwgrp { border-radius:8px; background: color-mix(in srgb, var(--df-sec) 6%, var(--df-card)); padding:6px; border:1.5px solid transparent; }
.dwgrp.over { border-color: var(--df-primary); }
.dwgrp.pool { border-style:dashed; border-color: var(--df-div); background: transparent; }
.dwgh { display:flex; align-items:center; gap:8px; font-size:13px; padding:0 2px 4px; }
.dwgh b { font-weight:500; }
.dwgh .dwpi { display:inline-flex; color: var(--df-primary); --mdc-icon-size:18px; }
.dwgrp > .lchips { margin:0 2px 6px; }
.dwgr { background: var(--df-card); border-radius:6px; padding:2px 4px; margin-top:4px; }
.dwgr .grip { cursor:grab; color: var(--df-sec); display:inline-flex; --mdc-icon-size:18px; }
.dwside { font-weight:500; color: var(--primary-text-color); }
.dwgr .small { width:26px; min-width:26px; height:28px; padding:0; }
.dwgr .dwdm { flex:1; min-width:0; }
.dwgr .grip { width:14px; }
.dwarr { --mdc-icon-size:16px; }
.dwarr[disabled] { opacity:.3; }
.dwgempty { margin:2px 4px; font-size:12px; color: var(--df-sec); }
.dwswap { font-size:12px; }
.dwok1 { display:flex; align-items:center; gap:8px; justify-content:space-between; margin:6px 0; padding:6px 8px; border-radius:8px; background: color-mix(in srgb, #f59e0b 12%, var(--df-card)); }
.dwpgh { padding:6px 10px; background: color-mix(in srgb, var(--df-primary) 8%, var(--df-card)); }
.dwpgh b { flex:1; min-width:0; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dwpn { color: var(--df-sec); font-size:12px; white-space:nowrap; }
.dwpd, .dwpnote, .dwpb { margin-left:10px; margin-right:10px; }
.dwpgh .dwpi { display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; border-radius:8px; background: var(--df-tint); color: var(--df-primary); --mdc-icon-size:18px; }
.dwpd { padding:2px 0; }
.dwpd .ico.av { width:28px; height:28px; }
.dwpg .dwpt { flex:1; min-width:0; display:flex; flex-direction:column; }
.dwpg .dwpt b { font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dwpg .dwpt small { color: var(--secondary-text-color); font-size:12px; }
.dwpnote { margin:4px 0 0; font-size:12px; color: var(--secondary-text-color); }
.dwpb { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:6px; margin-top:4px; }
.nbchev { --mdc-icon-size:20px; color: var(--df-sec); display:inline-flex; }
/* D-2: recommended openings first; "+ Its opening" */
.dwchip.rec { border-color: color-mix(in srgb, var(--df-primary) 55%, var(--divider-color)); font-weight:500; }
.dwchip.add { border-style:dashed; color: var(--df-primary); }
/* D-8: what was just connected flashes green; the drop target and "New opening here" while dragging */
@keyframes dwfl { 0% { background: color-mix(in srgb, var(--df-ok, #2e7d32) 28%, transparent); } 100% { background: transparent; } }
.dwfl { animation: dwfl 1.5s ease-out; }
@keyframes dwfll { 0%, 60% { stroke-opacity:.55; } 100% { stroke-opacity:0; } }
.stage svg.ov line.dwflash { animation: dwfll 1.5s ease-out forwards; }
.dwlab.dwnewat { background: var(--df-card); color: var(--df-primary); border:1.5px dashed var(--df-primary); margin-top:0; }
.ohd.dwdiv { border-color:#2e7d32; border-radius:3px; width:10px; height:18px; margin:-9px 0 0 -5px; cursor:ew-resize; }
.lgln { flex:none; width:auto; height:auto; } /* 0.15.16 (H11b): its own size (the plan's widths), not the 18 px of every svg */
.lgbadge.dwok { background:#fff; color:#2e7d32; box-shadow:0 1px 2px rgba(0,0,0,.3); }
.lgbadge.dwsg { background:#fff; color: var(--df-primary); border:1px solid var(--df-primary); padding:0 6px; }
span.lginfo { cursor:help; }
/* 0.15.15 (H11): the other layers' swatches, as the plan draws them */
.lgmk { width:18px; height:18px; border-radius:50%; border:2px solid var(--df-sec); background: var(--df-card); opacity:.6; flex:none; display:inline-flex; align-items:center; justify-content:center; color: var(--df-sec); --mdc-icon-size:11px; box-sizing:border-box; }
.dft { font-weight:600; color:inherit; } /* 0.15.16 (H14, rule 25): a DF term in a sentence */
.link.dfgo { font:inherit; font-weight:400; padding:0; } /* a step to go to now: blue, underline on hover (.link) */
.lgmk.ap { border:2px dashed var(--st-ap); opacity:1; } /* 0.15.16 (H11b): an approximate place, as on the plan */
.lgwall { width:16px; height:12px; border-radius:2px; background: rgba(3,169,244,.59); flex:none; }
.lgbadge.dwnum, .dwnum { width:16px; height:16px; border-radius:50%; background: var(--df-card); color: var(--df-primary); border:1.5px solid var(--df-primary); font-size:10px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; padding:0; box-sizing:border-box; }
#layer .dwnum { width:22px; height:22px; font-size:12px; border-width:2px; } /* N-1: bigger on the plan */
.dwmk { font-style:normal; display:inline-flex; align-items:center; justify-content:center; width:18px; height:18px; flex:none; border-radius:50%; border:1.5px solid var(--df-primary); color: var(--df-primary); background: var(--df-card); font-size:11px; font-weight:700; margin-right:6px; box-sizing:border-box; vertical-align:middle; }
.dwsub { font-size:12px; color: var(--secondary-text-color); padding:6px 12px 2px; }
.dwopt { font-size:11px; font-weight:500; color: var(--secondary-text-color); border:1px solid var(--divider-color); border-radius:10px; padding:1px 8px; margin-left:6px; }
.row.dwrow { flex-direction:column; align-items:stretch; }
.row.dwrow .dwr1 { display:flex; align-items:center; gap:4px; min-width:0; }
.row.dwrow .dwr1 .main { flex:1; min-width:0; }
.dwok { color: var(--df-ok, #2e7d32); }
.dwsug { color: var(--df-primary); font-weight:500; }
.dwchips { display:flex; flex-wrap:wrap; gap:6px; padding:2px 12px 10px 46px; }
.dwchip { display:inline-flex; align-items:center; gap:4px; font: inherit; font-size:12px; padding:3px 10px 3px 7px; border-radius:14px; border:1px solid var(--divider-color); background: var(--card-background-color); color: var(--primary-text-color); cursor:pointer; --mdc-icon-size:15px; }
.dwchip:hover, .dwchip:focus-visible { border-color: var(--df-primary); color: var(--df-primary); }
.dwchip.sug { border-color: var(--df-primary); background: color-mix(in srgb, var(--df-primary) 10%, transparent); }
.dwadd { display:flex; align-items:center; gap:10px; padding:8px 12px; }
.dwadd small { color: var(--secondary-text-color); }
.dwplus { font-size:18px; font-weight:500; color: var(--df-primary); }
.dwnew { padding: 4px 2px; }
.dwnew p { margin: 6px 0 10px; }
.dwnewb { display:flex; justify-content:flex-end; gap:8px; margin-top:12px; }
.dwlab, .dwbdg { position:absolute; transform: translate(-50%, -50%); pointer-events:none; z-index:7; white-space:nowrap; }
.dwlab { background: var(--df-primary); color:#fff; font-size:12px; font-weight:500; padding:3px 9px; border-radius:12px; margin-top:-22px; box-shadow:0 1px 3px rgba(0,0,0,.3); }
.dwbdg { font-size:11px; font-weight:500; border-radius:10px; padding:1px 7px; background:#fff; box-shadow:0 1px 3px rgba(0,0,0,.3); }
.dwbdg.ok { color:#2e7d32; padding:1px 5px; }
.dwbdg.chk { color:#b45309; border:1px solid #f59e0b; font-size:10px; padding:0 5px; } /* S-1: assigned, not confirmed */
.dwbdg.sug { color: var(--df-primary); border:1px solid var(--df-primary); font-size:10px; padding:0 5px; } /* D-10: small, beside its opening */
#layer .dwnum { position:absolute; transform: translate(-50%, -50%); pointer-events:none; z-index:7; box-shadow:0 1px 2px rgba(0,0,0,.3); }
/* D-16: a device in a step-3 list: its avatar and name open HA's more-info; ↗ its page */
.dwdm { flex:1; min-width:0; display:flex; align-items:center; gap:8px; border:0; background:transparent; padding:2px 0; text-align:left; color:inherit; font:inherit; cursor:pointer; border-radius:6px; }
.dwdm:hover .dwpt b, .dwdm:hover b { text-decoration: underline; }
.dwdm .dwpt { flex:1; min-width:0; display:flex; flex-direction:column; }
.dwdm .dwpt b { font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dwdm .dwpt small { color: var(--secondary-text-color); font-size:12px; }
.dwdm .ico.av { width:28px; height:28px; flex:none; }
.dwprt { display:flex; align-items:center; gap:6px; }
.dwpen { background:none; border:0; padding:0; margin:0; cursor:pointer; display:inline; font:inherit; } /* 0.15.16 (D-27): inline after the name, like .wpen */
.insp .whatchip .wpen, .dwpen .wpen { --mdc-icon-size:14px; color: var(--primary-color); margin-left:4px; vertical-align:-2px; }
.dwren { display:inline-flex; align-items:center; gap:6px; } .dwrenin { font:inherit; font-weight:500; padding:4px 8px; border:1px solid var(--df-primary); border-radius:6px; background: var(--df-card); color: var(--primary-text-color); min-width:180px; }
#layer .dwfind { position:absolute; width:14px; height:14px; border-radius:50%; transform: translate(-50%, -50%); background: var(--df-primary); box-shadow:0 0 0 4px color-mix(in srgb, var(--df-primary) 30%, transparent); animation: dfpulse 0.9s ease-in-out infinite alternate; pointer-events:none; } /* 0.15.16 (D-29) */
@keyframes dfpulse { to { box-shadow:0 0 0 9px color-mix(in srgb, var(--df-primary) 10%, transparent); } }
.dwpos { display:flex; align-items:center; gap:10px; margin:10px 0 2px; } /* 0.15.16 (D-32): same spacing as the chips */
.dwposl { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
.dwposl .dwoff { font-size:12.5px; color: var(--df-sec); }
.dwposl small { font-size:12px; color: var(--df-sec); line-height:1.35; }
.dwpos .btn { flex:none; display:inline-flex; align-items:center; gap:6px; }
.dwpos .btn svg { width:16px; height:16px; }
.dwrooms { display:flex; align-items:center; gap:6px; margin:8px 0 2px; font-size:12.5px; color: var(--df-sec); } /* D-30 */
.dwrooms select { flex:1; min-width:0; font:inherit; color: var(--primary-text-color); background: var(--df-card); border:1px solid var(--df-div); border-radius:6px; padding:3px 4px; }
.dwsbox { margin:2px 0 8px; } /* 0.15.16 (D-26): the Device Explorer's search field, in an opening's card */
.dwbdg.dim { opacity:.35; }
.ohd.dwend { border-color: var(--df-primary); }
.ohd.dwend::before { inset:-3px; } /* 0.15.16 (D-31): a small reach, so the line between the ends can be dragged even on a short opening */
.dwempty { color: var(--secondary-text-color); padding: 12px 16px; font-size: 13px; }
.stage svg.ov line.she:hover { stroke: rgba(179,38,30,.25); }
.shc { position:absolute; width:16px; height:16px; margin:-8px 0 0 -8px; border-radius:50%; background:#fff; border:3px solid #b3261e; cursor:grab; pointer-events:auto; touch-action:none; z-index:6; box-shadow:0 1px 3px rgba(0,0,0,.35); }
.shp { position:absolute; width:16px; height:16px; margin:-8px 0 0 -8px; border-radius:50%; background: rgba(179,38,30,.85); color:#fff; font-size:13px; line-height:16px; text-align:center; cursor:copy; pointer-events:auto; touch-action:none; z-index:5; opacity:.75; }
.shp:hover { opacity:1; }
.shp.bent { background: var(--df-primary); } /* 0.15.2: a bent wall's handle sits on its arc */
.she { position:absolute; width:18px; height:18px; margin:-9px 0 0 -9px; border-radius:5px; background:#b3261e; color:#fff; font-size:10px; line-height:18px; text-align:center; cursor:pointer; pointer-events:auto; z-index:5; opacity:.85; }
.she.open { background:#2e7d32; }
.shbox { position:absolute; z-index:20; width:290px; max-height:calc(100% - 72px); overflow:auto; background: var(--df-card); border:1px solid var(--df-div); border-radius:12px; box-shadow:0 6px 20px rgba(0,0,0,.25); padding:10px 12px; font-size:13px; display:flex; flex-direction:column; gap:8px; }
.shbox .shhd { display:flex; align-items:center; gap:8px; cursor:move; user-select:none; }
.shbox .shgr { color: var(--df-sec); letter-spacing:-2px; }
.shbox .shhd .ast { flex:1; min-width:0; display:flex; flex-direction:column; } .shbox .shhd b { font-size:14px; } .shbox .shhd small { font-size:12px; color: var(--df-sec); }
.shbox .shhd .asi { width:28px; height:28px; border-radius:8px; background: var(--df-tint); color: var(--df-primary); --mdc-icon-size:18px; }
.shgest { display:flex; flex-wrap:wrap; gap:4px; }
.shchip { display:inline-flex; align-items:center; gap:4px; font-size:12px; padding:3px 8px; border-radius:999px; background: color-mix(in srgb, var(--df-sec) 8%, var(--df-card)); color: var(--primary-text-color); --mdc-icon-size:14px; }
.shchip ha-icon { color: var(--df-primary); }
.shbox .aisec { border-top:1px solid var(--df-div); } .shbox .aisech { padding:8px 0; --mdc-icon-size:18px; }
.shbox .shacts { display:flex; flex-wrap:wrap; gap:6px; align-items:center; border-top:1px solid var(--df-div); padding:8px 0 2px; position:sticky; bottom:-10px; background: var(--df-card); margin-bottom:-2px; }
.shbox .shacts .btn { --mdc-icon-size:16px; padding:6px 10px; }
/* 0.14.9.15: the shared Room connections guide */
.cguide { display:flex; flex-direction:column; gap:8px; padding:4px 0 8px; } .cguide p { margin:0; font-size:13px; line-height:1.45; color: var(--primary-text-color); }
.cgnote { display:flex; gap:6px; align-items:flex-start; font-size:12px; color: var(--df-sec); background: color-mix(in srgb, var(--df-primary) 7%, var(--df-card)); border-radius:8px; padding:6px 8px; --mdc-icon-size:14px; }
.cgnote ha-icon { color: var(--df-primary); flex:none; }
.ipop.wide { width:300px; } .ipop .cguide { margin-top:8px; }
.details .usesrow { margin: -2px 0 4px 30px; font-size:12px; }
.details .usesrow .link { padding:0; font-size:12px; }
.details .uses { display:flex; flex-direction:column; gap:2px; margin-top:4px; }
.details .uses small { color: var(--df-sec); }
/* 0.11 (#5): every drag handle sits above markers and labels, with a bigger invisible grip; names never catch the mouse. */
.lhd, .ohd, .ahd, .rh { z-index:20 !important; }
.pch, .prh { position:absolute; width:12px; height:12px; margin:-6px 0 0 -6px; background:#fff; border:2px solid var(--df-primary); box-shadow:0 1px 3px rgba(0,0,0,.35); z-index:21; pointer-events:auto; }
.pch { border-radius:2px; cursor:nwse-resize; }
.prh { border-radius:50%; cursor:grab; width:14px; height:14px; margin:-7px 0 0 -7px; }
.lhd.lc { background:#fff; border:3px solid #f59e0b; cursor:move; }
.lhd::before, .ohd::before, .ahd::before, .rh::before, .mh::before, .shc::before { content:""; position:absolute; inset:-10px; border-radius:50%; }
.pin.lbl, .mk .tip, .bx .tip { pointer-events:none; }
.ahd { position:absolute; width:16px; height:16px; margin:-8px 0 0 -8px; border-radius:50%; background:#fff; border:3px solid #4fa3ff; cursor:grab; pointer-events:auto; touch-action:none; z-index:6; box-shadow:0 1px 3px rgba(0,0,0,.35); }
.ohd { position:absolute; width:16px; height:16px; margin:-8px 0 0 -8px; border-radius:50%; background:#fff; border:3px solid #26c6da; cursor:grab; pointer-events:auto; touch-action:none; z-index:6; box-shadow:0 1px 3px rgba(0,0,0,.35); }
.details .lsec.opn { border-color: color-mix(in srgb, #26c6da 45%, transparent); background: color-mix(in srgb, #26c6da 8%, var(--df-card)); }
.details .lsec.air { border-color: color-mix(in srgb, #4fa3ff 45%, transparent); background: color-mix(in srgb, #4fa3ff 8%, var(--df-card)); }
.details .lclr { display:flex; align-items:center; gap:8px; font-size:12px; color: var(--df-sec); }
.details .lclr button { border:1px solid var(--df-div); background: var(--df-card); color: inherit; border-radius:12px; padding:2px 10px; font: inherit; cursor:pointer; }
.details .lclr button.on { border-color:#f59e0b; color: var(--primary-text-color); }
.details .lclr input[type=range] { flex:1; min-width:80px; height:6px; -webkit-appearance:none; appearance:none; border-radius:3px; background: linear-gradient(90deg, rgb(255,160,70), rgb(255,240,225), rgb(200,220,255)); outline:none; opacity:.55; }
.details .lclr input[type=range].on { opacity:1; }
.details .lclr input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width:16px; height:16px; border-radius:50%; background:#fff; border:2px solid #f59e0b; cursor:pointer; }
.details .lclr input[type=color] { width:28px; height:24px; padding:0; border:1px solid var(--df-div); border-radius:6px; background:none; cursor:pointer; opacity:.6; }
.details .lclr input[type=color].on { opacity:1; border-color:#f59e0b; }
.details .note.split .srow { display:flex; align-items:center; gap:6px; margin-top:6px; }
.details .note.split .snm { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:500; }
.details .note { font-size:12px; line-height:1.4; border-radius:8px; padding:7px 9px; background: var(--primary-background-color); }
.details select { font: inherit; font-size:13px; border:1px solid var(--df-div); border-radius:8px; padding:6px; background: var(--df-card); color: inherit; width:100%; }
.toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); z-index:var(--z-toast); display:flex; align-items:center; gap:12px; background:#1c1c1c; color:#fff; border-radius:10px; padding:10px 10px 10px 16px; font-size:14px; box-shadow:0 6px 20px rgba(0,0,0,.35); max-width: calc(100% - 32px); }
.toast.side { left:auto; right:24px; transform:none; width:max-content; max-width:min(420px, calc(100% - 32px)); }
.toast button { border:0; background:transparent; color:#7cc6ea; font-weight:500; cursor:pointer; padding:6px 8px; font-size:14px; }
/* 0.15.9 rule 5: a window does not move while you work in it. Its top stays where it opened, it grows downward and scrolls inside. */
.modal { --dtop: max(16px, 8vh); position:fixed; inset:0; background: rgba(0,0,0,.45); z-index:var(--z-modal); display:flex; align-items:flex-start; justify-content:center; padding: var(--dtop) 16px 16px; }
.dialog { width:100%; max-width:560px; max-height: calc(100vh - var(--dtop, 16px) - 16px); overflow:auto; background: var(--df-card); border-radius:16px; box-shadow:0 12px 40px rgba(0,0,0,.3); padding:20px; display:flex; flex-direction:column; gap:12px; }
.dialog h2 { margin:0; font-size:20px; font-weight:500; }
.dialog p { margin:0; font-size:14px; line-height:1.45; color: var(--df-sec); }
.dialog label.f { display:flex; flex-direction:column; gap:4px; font-size:12px; color: var(--df-sec); }
.dialog input[type=text], .dialog input[type=number], .dialog select { font: inherit; font-size:14px; border:1px solid var(--df-div); border-radius:8px; padding:9px 10px; background: var(--df-card); color: var(--primary-text-color); box-sizing:border-box; min-height:40px; }
.dialog select { -webkit-appearance:none; appearance:none; padding-right:34px; background-image: linear-gradient(45deg, transparent 50%, var(--df-sec) 50%), linear-gradient(135deg, var(--df-sec) 50%, transparent 50%); background-position: calc(100% - 18px) 52%, calc(100% - 13px) 52%; background-size:5px 5px, 5px 5px; background-repeat:no-repeat; }
.dialog .acts { display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; }
.opt { display:flex; gap:10px; align-items:flex-start; border:1px solid var(--df-div); border-radius:12px; padding:10px 12px; cursor:pointer; background: var(--df-card); }
.opt.on { border-color: var(--df-primary); background: var(--df-tint); }
.opt b { font-size:14px; font-weight:500; display:block; }
.opt span { font-size:12px; color: var(--df-sec); }
.total { font-size:15px; padding:10px 12px; border-radius:10px; background: var(--df-tint); }
.err { color: var(--error-color, #b3261e); font-size:13px; }
.welcome { flex:1; min-height:0; display:flex; align-items:flex-start; justify-content:center; padding:24px; overflow:auto; }
.welcome .dialog { box-shadow:none; border:1px solid var(--df-div); max-height:none; overflow:visible; }
.tabwrap { position:relative; display:flex; align-items:center; border-radius:8px; }
/* The property's tabs as one group (Home | House | other buildings). */
.tabgroup { display:flex; align-items:center; gap:4px; padding:4px; border-radius:12px; background: color-mix(in srgb, var(--primary-text-color) 5%, transparent); flex:none; }
.tabgroup .tgsep { width:1px; height:20px; background: var(--df-div); flex:none; }
.flmenu .okt { color: var(--success-color, #2e7d32); }
.asrow .ast small .sbn { font-weight:600; white-space:nowrap; color: var(--df-text, inherit); } /* True North: one of the most important settings, easy to spot */
.tabwrap.on { background: var(--df-tint); }
/* Icon and text centred on one line (the.tab is an inline flex row). */
.tabwrap .tab ha-icon { --mdc-icon-size:18px; display:flex; flex:none; }
.tabwrap.house .tab svg { width:12px; height:12px; flex:none; }
.tabsep { flex:none; width:1px; height:20px; background: var(--df-div); margin:0 4px; }
.plansmenu .asi.lvl { font-weight:600; font-size:13px; }
.plansmenu .asrow .ase svg { width:16px; height:16px; color: var(--df-primary); fill:none; stroke:currentColor; stroke-width:2.5; }
.tabwrap.on .tab { background: transparent; }
.tabmenu { width:28px; height:30px; border:0; background:transparent; border-radius:6px; cursor:pointer; display:flex; align-items:center; justify-content:center; color: var(--df-sec); margin-left:-6px; margin-right:2px; }
.tabmenu:hover { background: var(--df-hover); color: var(--primary-text-color); }
.tabmenu svg { width:16px; height:16px; }
.tabwrap:not(.on) .tabmenu { opacity:0; }
.tabwrap:not(.on):hover .tabmenu, .tabwrap:not(.on) .tabmenu:focus-visible { opacity:1; }
@media (hover: none) { .tabwrap:not(.on) .tabmenu { display:none; } }
.tabdot { position:absolute; top:5px; right:4px; width:7px; height:7px; border-radius:50%; background: var(--df-primary); }
.menu { position:fixed; z-index:var(--z-menu); min-width:220px; background: var(--df-card); border:1px solid var(--df-div); border-radius:12px; box-shadow:0 10px 30px rgba(0,0,0,.22); padding:6px; display:flex; flex-direction:column; }
.menu button { border:0; background:transparent; text-align:left; padding:9px 12px; border-radius:8px; font-size:14px; cursor:pointer; display:flex; align-items:center; gap:10px; }
.menu button:hover { background: var(--df-hover); }
.menu button[disabled] { opacity:.4; cursor:default; }
.menu button.danger { color: var(--error-color, #b3261e); }
.menu hr { border:0; border-top:1px solid var(--df-div); margin:4px 0; width:100%; }
.ready { white-space:nowrap; } /* 0.14.9.14: a .btn.ok like every other button (one look) */
.shstat { padding:2px 0 0; }
.save svg.okring { width:16px; height:16px; fill:none; stroke: currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; vertical-align:-3px; margin-right:4px; }
.ready.anim { animation: readyin .5s ease-out; }
.ready svg { width:16px; height:16px; }
.ready small { font-weight:400; opacity:.9; font-size:12px; }
@keyframes readyin { from { opacity:0; transform: translateY(-4px); } }
.drop { border:2px dashed var(--df-div); border-radius:12px; padding:22px 16px; display:flex; flex-direction:column; align-items:center; gap:6px; text-align:center; cursor:pointer; color: var(--df-sec); font-size:13px; transition: border-color .15s, background .15s; }
.drop:hover, .drop.over { border-color: var(--df-primary); background: var(--df-tint); }
.drop svg { width:28px; height:28px; color: var(--df-primary); }
.drop b { color: var(--primary-text-color); font-size:15px; font-weight:500; }
.srcrow { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.tpls { display:grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap:8px; }
.tpl { border:1px solid var(--df-div); border-radius:10px; background: var(--df-card); padding:4px; cursor:pointer; display:flex; flex-direction:column; gap:4px; font-size:11px; color: var(--df-sec); text-align:center; }
.tpl:hover { border-color: var(--df-primary); }
.tpl img { width:100%; aspect-ratio: 4 / 3; object-fit:contain; border-radius:6px; background: var(--primary-background-color); }
.chosen { display:flex; gap:12px; align-items:center; border:1px solid var(--df-div); border-radius:12px; padding:8px; }

.fsec.fline .fsh { flex:1; margin:0; }
.fthumb { height:52px; max-width:120px; object-fit:contain; border-radius:6px; background: var(--primary-background-color); }
.fsrow { display:flex; align-items:center; gap:12px; min-height:36px; }
.fsrow .fsh { flex:1; margin:0; }
.fsrow .fsval { display:inline-flex; align-items:center; gap:8px; padding:6px 4px 6px 12px; border:0; border-radius:8px; background:none; color:inherit; font:inherit; cursor:pointer; }
.fsrow .fsval:hover { background: var(--df-hover); }
.fsrow + .pcards { margin-top:8px; }
.chosen img { width:120px; height:90px; object-fit:contain; border-radius:8px; background: var(--primary-background-color); flex:none; }
.chosen .t { flex:1; min-width:0; font-size:13px; }
.chosen .t b { display:block; font-size:14px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.secttl { font-size:12px; color: var(--df-sec); }
.box { border-radius:10px; padding:10px 12px; background: var(--primary-background-color); font-size:13px; line-height:1.45; }
.box b { font-weight:500; }
.yaml { font-family: ui-monospace, Menlo, monospace; font-size:12px; white-space:pre; background: var(--primary-background-color); border-radius:8px; padding:10px; overflow:auto; }
.mrow { display:flex; align-items:center; gap:10px; padding:10px 14px; border-bottom:1px solid color-mix(in srgb, var(--df-div) 50%, transparent); font-size:14px; }
.mrow .k { width:22px; display:flex; justify-content:center; color: var(--df-primary); }
.mrow .v { margin-left:auto; font-weight:500; }
.mrow.unset { color: var(--df-sec); }
.warnbox { margin:10px 12px 0; padding:9px 11px; border-radius:8px; font-size:13px; line-height:1.4; background: color-mix(in srgb, var(--df-warn) 14%, var(--df-card)); color: color-mix(in srgb, var(--df-warn) 70%, var(--primary-text-color)); }
.chip.pick { padding:7px 12px 7px 10px; }
.chip.pick .ck { width:16px; height:16px; border-radius:50%; border:1.5px solid var(--df-div); display:flex; align-items:center; justify-content:center; }
.chip.pick.on { background: var(--df-primary); border-color: var(--df-primary); color:#fff; }
.chip.pick.on .ck { border-color:#fff; background:#fff; color: var(--df-primary); }
.chip.pick .ck svg { width:11px; height:11px; stroke-width:3; }
.chip.pick:not(.on) { color: var(--df-sec); background: transparent; }
.backlink { align-self:flex-start; text-decoration:none; padding:0; margin-bottom:-6px; font-size:14px; }
.okttl { display:flex; align-items:center; gap:10px; }
.okttl > svg { width:28px; height:28px; flex:none; }
/*.14.9.33 #2: the Dashboards dialog */
.rdhd { display:flex; align-items:center; gap:12px; }
.rdhd .ast { display:flex; flex-direction:column; }
.rdhd .ast b { font-size:20px; font-weight:600; }
.rdhd .ast small { font-size:13px; color: var(--df-sec); }
.rdhd .asi.big { --mdc-icon-size:26px; color: var(--df-primary); }
.rdprog { display:flex; flex-direction:column; gap:6px; }
.rdtree .rdh { display:flex; align-items:center; gap:8px; --mdc-icon-size:18px; color: var(--primary-text-color); font-size:14px; }
.rdtree .rdh ~ .rdrow { padding-left:24px; }
.rdtree .rdn small { display:block; font-size:12px; color: var(--df-sec); }
.rdbtns { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.rdbtns .btn, .rddash .btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; --mdc-icon-size:16px; }
.okttl .rdt { display:flex; flex-direction:column; }
.okttl .rdt small { font-size:13px; font-weight:400; color: var(--df-sec); }
.rdfact { margin:0; font-size:13px; color: var(--df-sec); }
.rdtree { display:flex; flex-direction:column; gap:2px; border:1px solid var(--df-div); border-radius:12px; padding:8px; }
.rdtree .rdh { font-weight:600; padding:8px 8px 4px; }
/* Show devices in Mark rooms (the editor's one switch look,.incsw) */
.roomdevsw { margin-top:8px; padding-top:8px !important; border-top:1px solid var(--df-div); --mdc-icon-size:20px; }
.roomdevsw > ha-icon { color: var(--df-sec); }
/* Adjust scale in the Align step */
.alstage .alimgw { position:absolute; cursor:move; touch-action:none; }
.alstage .alimgw .alimg { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
.alimgw .sch { position:absolute; width:12px; height:12px; margin:-6px; background: var(--df-card); border:2px solid var(--df-primary); border-radius:3px; box-sizing:border-box; cursor:nwse-resize; }
.alimgw .sch.tl { left:0; top:0; } .alimgw .sch.tr { left:100%; top:0; cursor:nesw-resize; } .alimgw .sch.bl { left:0; top:100%; cursor:nesw-resize; } .alimgw .sch.br { left:100%; top:100%; }
.alsplit { display:grid; grid-template-columns: minmax(0,1fr) 300px; gap:16px; align-items:start; }
.alsplit .alleft { min-width:0; display:flex; flex-direction:column; gap:8px; }
@media (max-width: 760px) { .alsplit { grid-template-columns: 1fr; } }
#sitestage .dzctl { right:auto; bottom:auto; left:8px; top:8px; } /* the view zoom away from Adjust scale */
.rectag { display:block; font-size:12px; color: var(--df-ok); margin-top:2px; }
.scaleqt { margin:4px 0 0; font-size:14px; font-weight:500; }
.scalehd .small { width:28px; height:28px; }
.scalepanel { display:flex; flex-direction:column; gap:8px; border:1px solid var(--df-div); border-radius:12px; padding:12px; }
.scalehd { display:flex; align-items:center; gap:8px; --mdc-icon-size:18px; color: var(--df-primary); }
.scalehd b { color: var(--primary-text-color); }
.scalesl { display:flex; flex-direction:column; gap:4px; font-size:13px; }
.scalesl input { width:100%; }
.scaleinfo { display:flex; gap:8px; font-size:12px; color: var(--df-sec); --mdc-icon-size:16px; } .scaleinfo ha-icon { color: var(--df-primary); flex:none; margin-top:1px; } .scaleinfo p { margin:0 0 6px; }

.alctl { gap:8px; } .alctl .alrow .ash { width:72px; flex:none; } .alhint { margin-left:auto; font-size:12px; color: var(--df-sec); text-align:right; } .allead { margin:0 0 6px; }
.scaleres { margin:0; font-size:13px; font-weight:500; }
.scaleq { display:flex; flex-direction:column; gap:8px; padding-top:8px; border-top:1px solid var(--df-div); }
/* Buildings & floors (the structure editor) */
.stcard { display:flex; flex-direction:column; gap:4px; border:1px solid var(--df-div); border-radius:12px; padding:12px; margin-top:12px; }
.stcard.st { gap:4px; padding:8px 12px; }
.propbody > .stcard.st, .propbody > .stnewb { margin-top:0; } /* the step's own 12 px gap between cards */
.stro { display:flex; flex-direction:column; gap:12px; }
.stro > .stcard.st { margin-top:0; }
.sthd { display:flex; align-items:center; gap:12px; min-height:40px; }
.sthd .asi, .bldrow .asi { background: var(--df-tint); color: var(--df-primary); }
.sthd .ast { flex:1; min-width:0; display:flex; flex-direction:column; }
.sthd .ast b { font-size:15px; font-weight:600; }
.sthd .ast small { font-size:12px; color: var(--df-sec); }
.strow { display:flex; align-items:center; gap:12px; padding:4px 8px; min-height:40px; box-sizing:border-box; border-radius:8px; }
.strow.main { background: var(--df-tint); }
.strow .rdlv { width:24px; height:24px; flex:none; display:flex; align-items:center; justify-content:center; border:1px solid var(--df-div); border-radius:4px; font-size:12px; font-weight:600; box-sizing:border-box; }
.strow .rdlv.ic { border:0; --mdc-icon-size:20px; color: var(--df-primary); }
.strow .stn { flex:1; min-width:0; display:flex; flex-direction:column; }
.strow .stn b { font-weight:500; }
.strow .stn small { font-size:12px; color: var(--df-sec); }
.stst.main { display:inline-flex; align-items:center; gap:4px; font-size:13px; color: var(--df-primary); --mdc-icon-size:16px; }
.stadd { display:flex; gap:8px; flex-wrap:wrap; padding:4px 0 4px; }
.btn.slim { padding:5px 10px; min-height:32px; box-sizing:border-box; }
.stadd .btn, .stnewb { display:inline-flex; align-items:center; gap:6px; --mdc-icon-size:16px; }
.stnewb { margin-top:12px; align-self:flex-start; }
.stform { display:flex; flex-direction:column; gap:8px; padding:12px; border-radius:12px; background: var(--df-hover); border:1px solid var(--df-div); margin-top:4px; }
.stfacts { display:flex; justify-content:flex-end; gap:8px; }
.asrow.asinfo { cursor:default; }
.asrow.asinfo .asi, .asrow.asinfo b { color: var(--df-primary); }
.asrow.asinfo .ase { color: var(--df-ok); }
/* The Properties window */
.pmcard { display:flex; flex-direction:column; gap:12px; border:1px solid var(--df-div); border-radius:12px; padding:12px; }
.pmhd { display:flex; align-items:center; gap:12px; }
.pmhd .ast { display:flex; flex-direction:column; }
.pmhd .ast b { font-size:18px; font-weight:600; }
.pmhd .ast small { font-size:13px; color: var(--df-sec); }
.pmimg { width:72px; height:56px; border-radius:8px; object-fit:cover; flex:none; background: var(--df-tint); display:flex; align-items:center; justify-content:center; --mdc-icon-size:28px; color: var(--df-primary); }
.pmrows { display:flex; flex-direction:column; border-top:1px solid var(--df-div); padding-top:8px; }
.pmrows .asrow { display:flex; align-items:center; gap:10px; width:100%; padding:8px; border:0; background:transparent; border-radius:8px; font:inherit; font-size:14px; cursor:pointer; text-align:left; color: var(--primary-text-color); }
.pmrows .asrow:hover { background: var(--df-hover); }
.pmrows .asrow.danger { color: var(--error-color, #b3261e); }
/* A section heading (Settings & tools, the Dashboards dialog, the Properties window): one look. */
.ash { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color: var(--df-sec); }
.rdtree .rdrow { display:flex; align-items:center; gap:8px; padding:4px 8px; border-radius:8px; font-size:14px; }
.rdtree .rdrow.on { background: var(--df-tint); }
.rdtree .rdlv { width:22px; height:22px; flex:none; display:flex; align-items:center; justify-content:center; border:1px solid var(--df-div); border-radius:4px; font-size:12px; font-weight:600; box-sizing:border-box; }
.rdtree .rdlv.ic { border:0; --mdc-icon-size:18px; color: var(--df-primary); }
.rdtree .rdn { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.rdtree .rdc { font-size:13px; color: var(--df-sec); }
.rddashes { display:flex; flex-direction:column; gap:8px; }
.rddash { display:flex; align-items:center; gap:12px; border:1px solid var(--df-div); border-radius:12px; padding:8px 12px; }
.rddash .ast { flex:1; display:flex; flex-direction:column; }
.rddash .ast small { font-size:12px; color: var(--df-sec); }
.rddash .asi.big { --mdc-icon-size:22px; color: var(--df-primary); }
.ready ha-icon { --mdc-icon-size:16px; }
.live { display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; letter-spacing:.06em; color:#fff; background:#e53935; border-radius:12px; padding:3px 10px 3px 8px; }
.live i { width:8px; height:8px; border-radius:50%; background:#fff; animation: livepulse 1.4s ease-in-out infinite; }
@keyframes livepulse { 0%,100% { opacity:1; } 50% { opacity:.25; } }
summary { cursor:pointer; user-select:none; }
details.box summary { font-weight:500; }
.cardprev { min-height:300px; border-radius:12px; overflow:hidden; background: var(--primary-background-color); --dfc-chrome: 300px; }
.viewport.zoomed:not(.cross) { cursor: grab; }
.viewport.zoomed.panning { cursor: grabbing !important; }
.bx { position:absolute; width:26px; height:26px; margin:-13px 0 0 -13px; padding:0; border:0; background:transparent; display:flex; align-items:center; justify-content:center; cursor:grab; pointer-events:auto; touch-action:none; }
.bx::before { content:''; width:14px; height:14px; border-radius:3px; background: var(--df-card); border:2.5px solid var(--df-primary); box-shadow:0 1px 3px rgba(0,0,0,.25); }
.bx.sel::before { outline:2px solid var(--df-primary); outline-offset:3px; }
.bx .tip { position:absolute; bottom:24px; left:50%; transform:translateX(-50%); white-space:nowrap; background: rgba(28,28,28,.92); color:#fff; font-size:12px; padding:4px 8px; border-radius:6px; opacity:0; pointer-events:none; }
.bx:hover .tip, .bx.sel .tip { opacity:1; }
.bx.fade { opacity:.25; pointer-events:none; }
.side.dropout { outline: 3px dashed var(--error-color, #b3261e); outline-offset:-3px; position:relative; }
.side.dropout::after { content: attr(data-droptext); position:absolute; left:12px; right:12px; top:45%; text-align:center; padding:14px; border-radius:12px; background: color-mix(in srgb, var(--error-color, #b3261e) 12%, var(--df-card)); color: var(--error-color, #b3261e); font-weight:500; font-size:15px; box-shadow:0 6px 20px rgba(0,0,0,.18); pointer-events:none; z-index:30; }
.fx { border:1px solid var(--df-primary); border-left:1px solid var(--df-div); background: var(--df-card); border-radius:0 16px 16px 0; padding:6px 9px 6px 7px; font-size:13px; line-height:1; cursor:pointer; color: var(--df-sec); align-self:stretch; display:flex; align-items:center; }
.fx:hover { color: var(--error-color, #b3261e); background: var(--df-hover); }
.popall { display:flex; align-items:center; gap:4px; font-size:12px; color: var(--df-sec); }
.popall .link { font-size:12px; }
/* Search & filters toggle — a sliders icon, tinted while they show. */
.small.tgl { border-radius:8px; --mdc-icon-size:20px; }
.small.tgl.on { background: var(--df-tint); color: var(--df-primary); }
.hidchips { padding:4px 0 2px; }
.rmeta .hit { color: var(--df-primary); }
.details .chk { display:flex; align-items:center; gap:8px; font-size:13px; }
.details input.ent { font: inherit; font-size:13px; border:1px solid var(--df-div); border-radius:8px; padding:6px 8px; background: var(--df-card); color: inherit; width:100%; }
.details .parts { display:flex; flex-direction:column; gap:4px; }
.details .parts div { display:flex; align-items:center; gap:6px; }
.details .parts .link { font-size:12px; padding:0 4px; }
.dialog.stickyacts { padding-bottom:0; }
/* Step dialogs (wizards): fixed frame. Same top and height on every step; only the body scrolls. */
.modal.wizm { --dtop: max(16px, 5vh); }
.modal.dwupm { --dtop: max(12px, 3vh); } /* John 12 Dec 01:17: the upgrade dialog a bit higher */
/* The Builder uses the screen's height (its pictures grow with it): --dh is its height, the stages take what the text leaves */
.dialog.wiz { --dh: min(1000px, 94vh); height:var(--dh); max-height:none; overflow:hidden; padding-bottom:0; }
.dialog.wiz > :not(.propbody) { flex:none; }
.dialog.wiz > .propbody { flex:1; min-height:0; overflow:auto; margin:0 -20px; padding:0 20px 12px; }
.dialog.wiz > .acts { margin:0 -20px; padding:12px 20px 16px; border-top:1px solid var(--df-div); }
.dialog.stickyacts > .acts { position: sticky; bottom: 0; margin: 0 -20px; padding: 12px 20px 16px; background: var(--df-card); border-top: 1px solid var(--df-div); z-index: 2; }

/* 0.14.9.6: the right sidebar (sidebar handover, the user's images) */
.sidecol { position:relative; z-index:var(--z-side); }
.sgrip { position:absolute; left:-6px; top:0; bottom:0; width:8px; cursor:col-resize; z-index:6; }
.sgrip:hover { background: color-mix(in srgb, var(--df-primary) 25%, transparent); border-radius:4px; }
.side .stick { position:sticky; top:0; z-index:4; background: var(--df-card); border-radius:12px 12px 0 0; }
.sidehead { padding:12px 12px 8px; gap:8px; }
.sidehead .shrow { display:flex; align-items:center; gap:6px; }
.sidehead .shrow h2 { margin:0; font-size:17px; font-weight:600; }
.shico { color: var(--df-primary); display:flex; --mdc-icon-size:22px; }
.prog { display:flex; justify-content:space-between; font-size:13px; font-weight:500; }
.prog .ok { color: var(--df-ok); }
.prog .rem { color: var(--df-primary); }
.pbar { height:6px; border-radius:3px; background: var(--df-div); overflow:hidden; }
.pbar i { display:block; height:100%; background: var(--df-ok); border-radius:3px; }
button.newbar { width:calc(100% - 24px); border:0; cursor:pointer; text-align:left; color: inherit; font: inherit; --mdc-icon-size:20px; }
button.newbar ha-icon { color: var(--df-primary); }
.newbar .nb { flex:1; display:flex; flex-direction:column; }
.newbar .nb small { color: var(--df-sec); font-size:12px; }
.newbar .nbgo { color: var(--df-primary); font-weight:500; }
.sbox { display:flex; align-items:center; gap:6px; color: var(--df-sec); --mdc-icon-size:20px; }
.sbox .search { border-radius:18px; padding:8px 14px; }
.sscope { font-size:12px; color: var(--df-sec); }
.frow3 { display:grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap:6px; }
.frow3 .fbtn { min-width:0; justify-content:center; border-radius:10px; padding:6px 8px; gap:4px; --mdc-icon-size:16px; }
.frow3 .fbtn .fbl { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.frow3 .fbtn > :not(.fbl) { flex:none; }
.fmenu { gap:8px; }
.fmenu .fmh { display:flex; align-items:center; gap:8px; color: var(--df-primary); --mdc-icon-size:20px; }
.fmenu .fmh b { color: var(--primary-text-color); font-size:15px; }
.fmenu .fsel { display:flex; gap:10px; border-bottom:1px solid var(--df-div); padding-bottom:6px; } .fmenu .fsel .incn { margin-right:auto; }
.fopts { display:flex; flex-direction:column; padding-bottom:52px; }
.fopt { display:flex; align-items:center; gap:10px; border:0; background:transparent; padding:7px 4px; border-radius:8px; cursor:pointer; font: inherit; font-size:14px; color: inherit; text-align:left; --mdc-icon-size:18px; }
.fopt:hover { background: var(--df-hover); }
.fopt ha-icon { color: var(--df-sec); }
.fck { width:20px; height:20px; border-radius:6px; border:1.5px solid var(--df-sec); display:flex; align-items:center; justify-content:center; flex:none; }
.fck.on { background: var(--df-primary); border-color: var(--df-primary); color:#fff; }
.fck svg { width:14px; height:14px; stroke:#fff; }
.fopt .fl2 { flex:1; }
.fopt .fcnt { font-size:13px; color: var(--df-sec); }
.fopt .okc { color: var(--df-ok); font-weight:700; margin-left:4px; }
.fnone { margin:4px; font-size:13px; color: var(--df-sec); }
.achips { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.achip { border:1px solid var(--df-primary); background: var(--df-tint); color: var(--df-primary); border-radius:14px; padding:3px 10px; font-size:12px; cursor:pointer; font: inherit; font-size:12px; }
.fres { font-size:12px; color: var(--df-sec); }
.grow { display:flex; align-items:center; gap:10px; font-size:13px; color: var(--df-sec); }
.grow .gby { display:flex; align-items:center; gap:6px; flex:1; }
.grow select { flex:1; font: inherit; font-size:13px; border:1px solid var(--df-div); border-radius:16px; padding:5px 10px; background: var(--df-card); color: var(--primary-text-color); }
.grow .afl { display:flex; align-items:center; gap:4px; white-space:nowrap; }
.lmwrap { position:relative; }
.lmenu { position:absolute; right:0; top:36px; z-index:30; min-width:240px; background: var(--df-card); border:1px solid var(--df-div); border-radius:12px; box-shadow:0 8px 24px rgba(0,0,0,.2); padding:6px; display:flex; flex-direction:column; }
.lmenu button { display:flex; align-items:center; gap:10px; border:0; background:transparent; padding:9px 10px; border-radius:8px; cursor:pointer; font: inherit; font-size:14px; color: inherit; text-align:left; --mdc-icon-size:18px; }
.lmenu button:hover { background: var(--df-hover); }
.lmenu svg { width:18px; height:18px; }
.list .grp { border-bottom:1px solid var(--df-div); }
.list .ghead { position:static; cursor:default; padding:0 6px 0 0; gap:2px; background: transparent; border-bottom:0; }
.list .ghead.open { background: color-mix(in srgb, var(--primary-background-color) 50%, var(--df-card)); }
.gtog { flex:1; min-width:0; display:flex; align-items:center; gap:10px; border:0; background:transparent; padding:9px 6px 9px 12px; cursor:pointer; font: inherit; color: inherit; text-align:left; }
/* 0.15 #17: the chevron is the last thing on the row; only it turns (not the icons of the row's tools) */
.gchev { flex:none; width:28px; height:34px; border:0; background:transparent; display:flex; align-items:center; justify-content:center; cursor:pointer; padding:0; color: var(--df-sec); }
.gchev svg { width:14px; height:14px; transition: transform .15s; }
.ghead.open .gchev svg, .scut.open .gchev svg { transform: rotate(90deg); }
.gico { width:34px; height:34px; border-radius:10px; display:flex; align-items:center; justify-content:center; flex:none; background: var(--primary-background-color); color: var(--df-sec); --mdc-icon-size:20px; }
.gico.ok { color: var(--df-ok); }
.gname { flex:1; min-width:0; display:flex; flex-direction:column; }
.gname b { font-size:14px; font-weight:500; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.gname small { font-size:12px; color: var(--df-sec); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.gcnt { font-size:13px; color: var(--df-primary); white-space:nowrap; }
.gcnt.ok { color: var(--df-ok); font-weight:700; }
.gacts { display:flex; align-items:center; }
.gauto, .gacts .gauto { color: var(--df-primary); --mdc-icon-size:18px; }
.gauto svg { width:18px; height:18px; }
.grp.sec .gname b { color: var(--df-sec); }
.grp .sub { padding-left:10px; }
.row { padding:0 4px 0 2px; }
.row .grip { width:18px; flex:none; color: var(--df-div); display:flex; justify-content:center; --mdc-icon-size:18px; cursor:grab; }
.row:hover .grip { color: var(--df-sec); }
.row .main { padding:7px 0; }
.rst { font-size:14px; font-weight:700; flex:none; padding:0 4px; }
.rst.ok { color: var(--df-ok); }
.rst.ap { color: var(--df-warn); }
.small.rtxtbtn { width:auto; border-radius:14px; padding:0 10px; font-size:12px; font-weight:500; color: var(--df-primary); }
.small.rgo { width:26px; font-size:20px; color: var(--df-sec); }
.mk.hov .ring, .mk.hov { outline: 3px solid color-mix(in srgb, var(--df-primary) 70%, transparent); outline-offset: 3px; z-index:9; }

/* 0.14.9.8: Measure panel, Rooms list, room inspector */
.mcount { font-size:13px; font-weight:600; color: var(--df-sec); }
.mcount.ok { color: var(--df-ok); }
.mlist { display:flex; flex-direction:column; gap:10px; padding: 4px 12px 14px; }
.mcard { display:flex; align-items:center; gap:12px; border:1px solid var(--df-div); border-radius:12px; padding:10px; }
.mcard .mic { width:58px; height:44px; flex:none; border-radius:10px; background: var(--df-tint); display:flex; align-items:center; justify-content:center; }
.mmini { width:44px; height:32px; }
.mmini rect { fill: color-mix(in srgb, var(--df-primary) 12%, transparent); stroke: color-mix(in srgb, var(--df-primary) 45%, transparent); stroke-width:1.2; }
.mmini path { stroke: var(--df-primary); stroke-width:2; fill:none; }
.mmini circle { fill: var(--df-card); stroke: var(--df-primary); stroke-width:1.6; }
.mcard .mtx { flex:1; min-width:0; display:flex; flex-direction:column; }
.mcard .mtx small { color: var(--df-sec); font-size:12px; }
.mcard .mtx b { font-size:22px; font-weight:600; }
.mcard .mnot { font-size:13px; color: var(--df-sec); }
.mcard.unset { border-style:dashed; }
.mdims { border-top:1px solid var(--df-div); padding-top:10px; display:flex; flex-direction:column; gap:8px; }
.mdims > small { color: var(--df-sec); font-size:12px; }
.roomafl { padding: 8px 14px; }
/* 0.16.1: the home's size as an architect's dimensions: lines with end ticks in a margin above and left of the picture */
.mdwrap { padding: 26px 4px 4px 28px; }
.mdpic { position:relative; width:100%; }
.mdpic > img { position:absolute; inset:0; width:100%; height:100%; object-fit:fill; border-radius:6px; }
.mdline { position:absolute; display:flex; align-items:center; justify-content:center; }
.mdline.h { top:-16px; height:0; border-top:1.5px solid var(--df-primary); }
.mdline.v { left:-16px; width:0; border-left:1.5px solid var(--df-primary); }
.mdline.h::before, .mdline.h::after, .mdline.v::before, .mdline.v::after { content:""; position:absolute; width:9px; height:1.5px; background: var(--df-primary); transform: rotate(-45deg); }
.mdline.h::before { left:-4.5px; top:-1.5px; } .mdline.h::after { right:-4.5px; top:-1.5px; }
.mdline.v::before { top:-0.75px; left:-5.25px; } .mdline.v::after { bottom:-0.75px; left:-5.25px; }
.mdline b { background: var(--df-bg, var(--card-background-color)); color: var(--df-primary); font-size:13px; font-weight:600; padding:0 6px; line-height:1.3; white-space:nowrap; transform: translateY(-1px); }
.mdline.v b { transform: rotate(-90deg); }
.mdx, .mdy { position:absolute; pointer-events:none; }
.mdx { top:-16px; height:16px; border-left:1px dashed var(--df-primary); border-right:1px dashed var(--df-primary); opacity:.55; }
.mdy { left:-16px; width:16px; border-top:1px dashed var(--df-primary); border-bottom:1px dashed var(--df-primary); opacity:.55; }
.mdgrid { display:grid; grid-template-columns: 28px 1fr; grid-template-rows: auto auto; gap:6px; }
.mdh, .mdv { display:flex; align-items:center; gap:6px; color: var(--df-primary); }
.mdh i { flex:1; height:0; border-top:2px solid var(--df-primary); position:relative; }
.mdh i:first-child::before, .mdh i:last-child::after { content:""; position:absolute; top:-6px; width:2px; height:10px; background: var(--df-primary); }
.mdh i:first-child::before { left:0; } .mdh i:last-child::after { right:0; }
.mdv { flex-direction:column; }
.mdv i { flex:1; width:0; border-left:2px solid var(--df-primary); }
.mdv b { writing-mode: vertical-rl; transform: rotate(180deg); }
.mdh b, .mdv b { font-size:15px; font-weight:600; white-space:nowrap; }
.mthumb { display:block; border:2px dashed color-mix(in srgb, var(--df-primary) 55%, transparent); border-radius:8px; overflow:hidden; background: var(--primary-background-color); }
.mthumb img { width:100%; height:100%; object-fit:fill; display:block; opacity:.85; }
.prog .cnt2 { color: var(--df-sec); font-weight:400; }
.rroom .rname.wrap { white-space:normal; overflow:visible; }
.rroom .okt { color: var(--df-ok); }
.rroom .pint { color: var(--st-todo); } .rroom .nonet { color: var(--st-ap); }
.pbar i.ppin { background: color-mix(in srgb, var(--st-ok) 40%, transparent); }
/* 0.15.6: the Quick Guide (a floating window in the look of DF's panels) and What's New */
.shbox.qg { position:fixed; z-index:30; width:520px; max-width:calc(100vw - 8px); max-height:none; gap:6px; } .shbox.qg.min { width:auto; overflow:visible; } .shbox.qg.min .ast b, .shbox.qg.min .ast small { white-space:nowrap; }
.shbox.qg .qgx { margin-left:4px; width:28px; height:28px; color: var(--df-sec); } .shbox.qg .qgx ha-icon { --mdc-icon-size:18px; } .shbox.qg .qgx svg { width:16px; height:16px; fill:none; stroke: currentColor; stroke-width:2; }
.qgintro { margin:2px 0 0; font-size:12.5px; line-height:1.45; color: var(--df-sec); }
.qgst { display:flex; align-items:center; gap:6px; font-size:12.5px; color: var(--primary-text-color); padding:6px 0; border-bottom:1px solid var(--df-div); --mdc-icon-size:16px; } .qgst ha-icon { color: var(--df-primary); }
.qghd { display:grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap:12px; font-size:10.5px; letter-spacing:.06em; text-transform:uppercase; color: var(--df-sec); padding:4px 11px 0; } .qghd > span:last-child { padding-left:11px; }
.qgov { display:flex; flex-direction:column; gap:6px; }
.qgrow { position:relative; display:grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap:12px; align-items:start; text-align:left; width:100%; border:0; background:transparent; padding:10px; margin:0; cursor:pointer; color: var(--primary-text-color); font:inherit; border-radius:0; }
.qgl1 { display:flex; flex-direction:column; gap:4px; min-width:0; } .qgl0 { display:flex; align-items:flex-start; gap:10px; min-width:0; }
.qgup { position:absolute; right:8px; top:8px; display:flex; transform:rotate(180deg); } .qgup svg { width:16px; height:16px; fill:none; stroke: var(--df-sec); stroke-width:2; } .qgrow:has(.qgup) .qgw { padding-right:22px; }
.qgact { position:relative; border:1px solid var(--df-div); border-radius:10px; }
.qgact > .qgrow { border-radius:9px; } .qgact.open > .qgrow { border-radius:9px 9px 0 0; }
.qgnum { position:absolute; left:-9px; top:10px; z-index:1; width:18px; height:18px; box-sizing:border-box; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:10.5px; font-weight:600; background: var(--df-card); border:1.5px solid var(--df-sec); color: var(--df-sec); }
.qgnum.cur { background: var(--df-primary); border-color: var(--df-primary); color:#fff; }
.qgnum.done { background: var(--df-ok); border-color: var(--df-ok); color:#fff; }
div.qgrow { cursor:default; }
.qgact.cur > .qgrow { background: var(--df-tint); }
.qgdet { padding:10px; border-top:1px solid var(--df-div); display:flex; flex-direction:column; gap:8px; }
.qgtip { font-size:10.5px; letter-spacing:.06em; text-transform:uppercase; color: var(--df-sec); }
.qgrow .qgh { display:flex; flex-direction:column; gap:2px; min-width:0; } .qgrow .qgh > b { font-size:13px; font-weight:600; display:flex; align-items:center; gap:4px; --mdc-icon-size:15px; } .qgrow .qgh > b ha-icon { color: var(--df-ok); } /* only the title: a DF term in a sentence stays in the line (rule 25) */
.qgrow small { font-size:12px; line-height:1.4; color: var(--df-sec); }
.qgrow .qgw { font-size:12px; line-height:1.4; color: var(--df-sec); border-left:1px solid var(--df-div); padding-left:10px; }
.qgl { display:flex; flex-wrap:wrap; gap:4px; margin-top:2px; } .qgl i { white-space:nowrap; font-style:normal; font-size:11px; padding:1px 7px; border-radius:999px; background: color-mix(in srgb, var(--df-sec) 10%, var(--df-card)); color: var(--df-sec); } .qgl i.opt { background: var(--df-tint); color: var(--df-primary); }
.qgrow.done { display:flex; align-items:center; gap:8px; padding:9px 10px; --mdc-icon-size:18px; } .qgrow.done > ha-icon { color: var(--df-ok); } .qgrow.done b { flex:1; font-weight:500; } .qgrow.done .qgc { font-size:12px; color: var(--df-sec); }
.qgrow.done svg, .qgrow.qgn > span > svg { width:16px; height:16px; fill:none; stroke: var(--df-sec); stroke-width:2; flex:none; }
.qgp { width:56px; height:34px; flex:none; overflow:visible; } .qgp.qgi { display:flex; align-items:center; justify-content:center; color: var(--df-sec); --mdc-icon-size:26px; }
.qgp .qw { fill: color-mix(in srgb, var(--df-sec) 8%, var(--df-card)); stroke: var(--df-sec); stroke-width:3; }
.qgp .qa { stroke: var(--df-primary); stroke-width:1.8; fill:none; stroke-linecap:round; stroke-linejoin:round; } .qgp .qd { stroke-dasharray:3 3; } .qgp .qaf { fill: var(--df-primary); }
.qgp .qok { stroke: var(--df-ok); stroke-width:1.6; fill:none; stroke-linecap:round; } .qgp .qokc { fill: var(--df-card); stroke: var(--df-ok); stroke-width:1.8; } .qgp .qokf { fill: var(--df-ok); }
.qgp .qno { stroke: var(--df-sec); stroke-width:1.2; stroke-dasharray:3 3; fill:none; opacity:.7; }
.qgp .qam { fill:none; stroke: var(--st-ap, #d9a441); stroke-width:1.8; stroke-dasharray:4 3; }
.qgp .qh { fill: var(--df-card); stroke: var(--df-primary); stroke-width:1.6; }
.qgp .qpill { fill: var(--df-card); stroke: var(--df-primary); stroke-width:1.4; } .qgp .qsel { stroke-width:2.2; }
.qgp .qcard { fill: var(--df-card); stroke: var(--df-sec); stroke-width:1.4; }
.qgp .qt { stroke:none; font-size:11px; fill: var(--df-primary); text-anchor:middle; font-weight:500; }
.qgp .q1 { fill: color-mix(in srgb, #8b6fc9 30%, var(--df-card)); stroke:#8b6fc9; stroke-width:1.2; } .qgp .q2 { fill: color-mix(in srgb, #3f9c8f 30%, var(--df-card)); stroke:#3f9c8f; stroke-width:1.2; }
.qgp .q3 { fill: color-mix(in srgb, #d9a441 30%, var(--df-card)); stroke:#d9a441; stroke-width:1.2; } .qgp .q4 { fill: color-mix(in srgb, #d4537e 30%, var(--df-card)); stroke:#d4537e; stroke-width:1.2; }
.qgrow2 { display:flex; align-items:center; gap:12px; } .qgrow2 > span:last-child { display:flex; flex-direction:column; min-width:0; } .qgrow2 b { font-size:13px; font-weight:600; } .qgrow2 small { font-size:12px; line-height:1.4; color: var(--df-sec); }
.qgrow2 .qgp { width:74px; height:44px; }
.qgconn { display:flex; flex-direction:column; border-top:1px solid var(--df-div); padding-top:8px; } .qgconn b { font-size:13px; font-weight:600; } .qgconn small { font-size:12px; color: var(--df-sec); }
.qgfin { display:flex; align-items:center; gap:8px; font-size:13px; padding:8px 4px 2px; --mdc-icon-size:20px; } .qgfin ha-icon { color: var(--df-ok); }
/* SN-1: "Something not right?": neutral, under the footer; no number, no tick */
.qgsn { margin-top:12px; border-top:1px solid var(--df-div); padding-top:10px; }
.qgsnh, .qgsnq { display:flex; align-items:center; gap:8px; width:100%; border:0; background:transparent; color: var(--primary-text-color); font:inherit; text-align:left; cursor:pointer; padding:8px 6px; border-radius:8px; }
.qgsnh { font-weight:500; --mdc-icon-size:18px; } .qgsnh > ha-icon { color: var(--df-sec); } .qgsnh > span, .qgsnq > span { flex:1; }
.qgsnh svg, .qgsnq svg { flex:none; transition: transform .15s; } .qgsn.open > .qgsnh svg, .qgsni.open > .qgsnq svg { transform: rotate(180deg); }
.qgsnh:hover, .qgsnq:hover { background: var(--df-tint); }
.qgsnb { display:flex; flex-direction:column; gap:6px; padding:4px 0 2px; }
.qgsni { border:1px solid var(--df-div); border-radius:10px; } .qgsnq { font-size:13px; padding:8px 10px; }
.qgsna { padding:0 10px 8px; font-size:12.5px; color: var(--df-sec); } .qgsna p { margin:0 0 6px; } .qgsna p:last-child { margin:0; }
.qgcom { margin-top:6px; padding:10px; border-radius:10px; border:1px solid var(--df-div); font-size:12.5px; } .qgcom b { display:flex; align-items:center; gap:6px; font-weight:500; --mdc-icon-size:16px; }
.qgcom p { margin:6px 0 4px; color: var(--primary-text-color); } .qgcom small { color: var(--df-sec); } .qgcom a { color: var(--df-acc, var(--primary-color)); }
.qgft { font-size:11.5px; color: var(--df-sec); padding-top:4px; }
/* WN-1: What's New. The announcement: the version on top stays, the list scrolls under it, Got it at the bottom */
.modal.wnm { align-items:center; padding:12px; }
.wnbox { position:relative; display:flex; flex-direction:column; width:min(720px, 100%); max-height:calc(100vh - 24px); background: var(--df-card); color: var(--primary-text-color); border:1px solid var(--df-div); border-radius:16px; box-shadow:0 12px 40px rgba(0,0,0,.35); overflow:hidden; }
.wntop { display:flex; align-items:center; justify-content:space-between; padding:8px 10px 0 16px; font-size:12px; color: var(--df-sec); }
.wnhero { text-align:center; }
.wnhero.wnbig { padding:0 16px 12px; border-bottom:1px solid var(--df-div); }
.wnhero.wnbig .wnname { font-size:15px; font-weight:600; }
.wnhero.wnbig .wnver { font-size:60px; line-height:1; font-weight:700; color: var(--df-primary); letter-spacing:-.02em; margin:2px 0 4px; }
.wnhero.wnbig .wntag { font-size:19px; font-weight:600; }
.wnhero .wnsub { font-size:12px; color: var(--df-sec); margin-top:6px; }
.wnscroll { flex:1 1 auto; min-height:0; overflow:auto; padding:4px 16px 24px; }
.wnscroll h3 { font-size:20px; margin:16px 0 4px; }
.wnit { display:grid; grid-template-columns:108px minmax(0,1fr); gap:14px; padding:12px 0; border-bottom:1px solid var(--df-div); }
.wnpic svg { display:block; width:108px; height:72px; border-radius:8px; }
.wnbd { position:relative; padding-bottom:2px; } .wnbd > b { font-size:14px; }
.wnbd p, .wncb p { margin:4px 0 0; font-size:13px; color: var(--df-sec); }
.wnbd p.wnact, .wncb p.wnact { display:flex; gap:6px; align-items:flex-start; color: var(--primary-text-color); padding-right:30px; }
.wnact ha-icon { --mdc-icon-size:16px; flex:none; color: var(--df-sec); margin-top:1px; }
.wnlk { display:inline-block; margin-top:6px; font-size:13px; }
.wngd { position:absolute; right:0; bottom:0; display:flex; align-items:center; justify-content:center; width:28px; height:28px; border-radius:50%; color: var(--df-primary); }
.wngd:hover { background: color-mix(in srgb, var(--df-primary) 12%, transparent); } .wngd ha-icon { --mdc-icon-size:16px; }
.wnimp { position:relative; padding:7px 34px 7px 0; } .wnimp b { display:block; font-size:13px; } .wnimp span { font-size:13px; color: var(--df-sec); }
.wnfix { display:flex; gap:8px; align-items:flex-start; padding:5px 0; font-size:13px; color: var(--df-sec); } .wnfix ha-icon { --mdc-icon-size:15px; flex:none; margin-top:1px; }
.wnfoot { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 16px; border-top:1px solid var(--df-div); }
.wnfl { display:flex; flex-direction:column; gap:2px; min-width:0; } .wnfl small { font-size:12px; color: var(--df-sec); }
.wnfoot.wnfm { padding:8px 2px 2px; border-top:0; }
.wnnotes { font-size:13px; color: var(--df-primary); text-decoration:none; } .wnnotes:hover { text-decoration:underline; }
.wnmore { position:absolute; left:50%; bottom:40px; transform:translateX(-50%); width:32px; height:32px; border-radius:50%; border:1px solid var(--df-div); background: var(--df-card); color: var(--primary-text-color); display:flex; align-items:center; justify-content:center; cursor:pointer; box-shadow:0 2px 8px rgba(0,0,0,.25); }
.wnmore ha-icon { --mdc-icon-size:18px; } .wnbox.end .wnmore { display:none; }
/* WN-1: from Settings & tools, DF's floating window, compact and folding */
.shbox.qgnews { width:440px; }
.wnhero.wnmini { align-self:stretch; margin:4px 0 2px; padding:10px; border-radius:10px; background: color-mix(in srgb, var(--df-primary) 10%, transparent); }
.wnhero.wnmini .wnname { display:none; } .wnhero.wnmini .wnver { font-size:26px; font-weight:700; line-height:1.1; color: var(--df-primary); } .wnhero.wnmini .wntag { font-size:13px; font-weight:600; }
.wnsh { display:flex; align-items:center; gap:8px; width:100%; padding:10px 2px 6px; border:0; border-top:1px solid var(--df-div); background:none; color:inherit; cursor:pointer; text-align:left; font:inherit; }
.wnsh b { font-size:17px; } .wnsh small { flex:1; color: var(--df-sec); font-size:12px; }
.wnsh svg, .wnrow svg { width:16px; height:16px; fill:none; stroke: var(--df-sec); stroke-width:2; }
.wnlist { display:flex; flex-direction:column; gap:6px; padding-bottom:6px; }
.wncard { border:1px solid var(--df-div); border-radius:10px; }
.wnrow { display:flex; align-items:center; gap:10px; width:100%; padding:7px 10px 7px 7px; border:0; background:none; color:inherit; cursor:pointer; text-align:left; font:inherit; }
.wnrow b { flex:1; font-size:13px; }
.wnico { flex:none; width:36px; height:36px; border-radius:8px; display:flex; align-items:center; justify-content:center; background: color-mix(in srgb, var(--df-primary) 10%, transparent); color: var(--df-primary); } .wnico ha-icon { --mdc-icon-size:20px; }
.wnico.wnuk { flex-direction:column; padding:8px 6px; } .wnico.wnuk i { flex:1; align-self:stretch; background:#3b6fd6; } .wnico.wnuk i + i { background:#f6d84a; }
.wncb { position:relative; padding:0 10px 10px 53px; }
.qgrow.qgn { grid-template-columns: 56px minmax(0, 1fr) 16px; gap:10px; align-items:center; }
.qgref { border-top:1px solid var(--df-div); padding:10px 4px 2px; display:flex; flex-direction:column; gap:6px; } .qgref p { margin:0; font-size:12.5px; line-height:1.45; color: var(--df-sec); }
.qgrefh { display:flex; align-items:center; gap:8px; --mdc-icon-size:20px; } .qgrefh > ha-icon { color: var(--df-sec); } .qgrefh .ast { display:flex; flex-direction:column; } .qgrefh b { font-size:13px; font-weight:600; } .qgrefh small { font-size:12px; color: var(--df-sec); } .qgrefa { display:flex; justify-content:flex-end; }
.shbox.qg .shhd .asi { position:relative; } .shbox.qg .shhd .asi .qgdot { top:-3px; right:-3px; }
.newbar .nbmain { flex:1; min-width:0; display:flex; align-items:center; gap:8px; border:0; background:transparent; color:inherit; font:inherit; text-align:left; cursor:pointer; padding:0; --mdc-icon-size:20px; } .newbar .nbmain ha-icon { color: var(--df-primary); } .newbar .nbx { flex:none; }
.stick > .newbar + .newbar { margin-top:6px; }
/* 0.15.9 rule 4: lines only between things. One rule for every list row, section and heading: no line after the last one,
   and none where a footer follows (the footer draws its own). */
:is(.insp .prt, .idrow2, .idrow, .lpsec, .row, .mrow, .fmenu .fsel, .list .grp, .appset .assec, .incsec, .rbpace2 .rbprow, .insp .ihd, .layerpop .lpophd, .ghead, .sthd, .appset .ashd, .inchd):is(:last-child, :has(+ .acts)) { border-bottom:0; }
.rmeta.rmw { column-gap:13px; row-gap:0; overflow:hidden; } .rmeta.rmw > .rdot { position:relative; } .rmeta.rmw > .rdot::before { content:"·"; position:absolute; left:-9px; }
.chkt { color: var(--df-primary); font-weight:500; } .rwhy { display:block; font-size:12px; line-height:1.35; color: var(--df-sec); white-space:normal; }
.asdot { width:8px; height:8px; border-radius:50%; background: var(--df-primary); flex:none; }
.mprop { display:flex; flex-wrap:wrap; gap:8px; justify-content:flex-end; margin-top:-2px; } /* PR-1 */
.mdiff { display:flex; align-items:center; gap:8px; font-size:13px; color: var(--df-sec); padding:0 2px; } .mdiff > span:first-child { flex:1; } .mdiff b { color: var(--primary-text-color); font-weight:500; } .mdiff.over, .mdiff.over b { font-weight:700; color: var(--primary-text-color); }
.toolbar .guidelink { position:relative; } .qgdot { position:absolute; top:4px; right:4px; width:8px; height:8px; border-radius:50%; background: var(--df-primary); box-shadow:0 0 0 2px var(--df-card); }
/* 0.15.6: a selected room name on the plan and its × */
.pin.sel { border-width:2px; box-shadow:0 0 0 3px color-mix(in srgb, var(--df-primary) 28%, transparent), 0 1px 4px rgba(0,0,0,.2); z-index:3; }
.pin .pinx { border:0; background:transparent; color: var(--df-primary); font:inherit; font-size:15px; line-height:1; padding:0 0 1px 6px; margin:0 -2px 0 2px; cursor:pointer; border-left:1px solid color-mix(in srgb, var(--df-primary) 35%, transparent); }
.pin .pinx:hover { color: var(--error-color, #b3261e); } .pin.drag .pinx { display:none; }
.rguide .btn { --mdc-icon-size:16px; }
.shbox.qg .shchip { cursor:help; font-weight:500; }
/* 0.15.5: the guide line next to the steps in Mark rooms (Auto-Shape) */
.rguide { display:flex; align-items:center; gap:10px; min-width:0; padding-left:14px; margin-left:4px; border-left:1px solid var(--df-div); --mdc-icon-size:24px; }
.rguide > ha-icon { color: var(--df-primary); flex:none; }
.rguide .rgt { display:flex; flex-direction:column; line-height:1.3; min-width:0; }
.rguide .rgt b { font-size:14px; font-weight:600; }
.rguide .rgt small { font-size:12px; color: var(--df-sec); }
.rguide .rgc { font-size:13px; color: var(--df-sec); white-space:nowrap; }
.shchip { display:flex; align-items:center; gap:2px; border:1px solid var(--df-div); background: var(--df-card); border-radius:10px; padding:3px 6px; cursor:pointer; color: var(--df-sec); font-size:13px; font-weight:700; --mdc-icon-size:16px; flex:none; }
.shchip.done { background: var(--df-ok-tint); color: var(--df-ok); border-color: transparent; }
.shchip.todo { border-color: var(--df-primary); color: var(--df-primary); font-size:12px; font-weight:500; gap:4px; padding:3px 8px; white-space:nowrap; }
.shchip.act { border-color: var(--df-primary); color: var(--df-primary); }
.ihint.sugg { background: var(--df-tint); border-radius:10px; padding:8px 10px; }
.ihint.sugg .btn { margin-top:6px; }
@media (max-width: 600px) {
  header h1 { display:none; }
  .toolbar { padding:6px 8px; }
  .step { padding:6px 9px; font-size:13px; }
  .ovctl.scalectl { display:none; }
  .ready small { display:none; }
}
@media (max-width: 900px) {
  .body { flex-direction:column; padding: 0 8px 8px; gap:8px; }
  main { flex-direction:column; padding:8px 0 0; gap:8px; }
  .lcol { flex: 1 1 58%; }
  .sidecol { flex: 1 1 42%; margin:0; }
}
/* 0.14.9.9: counts "N left · ✓ N · ⊘ N" */
.cnt3 { display:inline-flex; align-items:center; gap:4px; white-space:nowrap; font-size:13px; }
.cnt3 > i { font-style:normal; color: var(--df-sec); }
/* 0.15 #3 / #5–#8: Device Explorer — views, progress, room rows, sections, shortcut cards */
.vnav { display:flex; gap:4px; padding:3px; border-radius:12px; background: color-mix(in srgb, var(--df-sec) 10%, var(--df-card)); }
.vnav > .vtab, .vnav > .vmwrap { flex:1 1 0; min-width:0; }
.vnav > .vmwrap:has(.vtab.on) { flex:0 0 auto; } /* the open More view keeps its whole label */
.vtab { min-width:0; height:32px; display:flex; align-items:center; justify-content:center; gap:5px; border:0; border-radius:9px; background:transparent; font: inherit; font-size:13px; font-weight:500; color: var(--primary-text-color); cursor:pointer; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; padding:0 6px; }
.vtab:hover { background: var(--df-hover); }
.vtab.on { background: var(--df-card); color: var(--df-primary); box-shadow: 0 1px 3px rgba(0,0,0,.12); }
.vtab svg { width:12px; height:12px; flex:none; }
.vn { font-size:11.5px; color: var(--df-sec); font-weight:500; }
.vtab.on .vn { color: inherit; }
.vmwrap { display:flex; min-width:0; }
.vmwrap > .vtab { flex:1; }
.vmenu { right:0; left:auto; min-width:200px; }
.vmenu .vn { margin-left:auto; padding-left:12px; }
.vsub { display:flex; gap:6px; }
.vchip { display:inline-flex; align-items:center; gap:6px; height:28px; padding:0 10px; border-radius:14px; border:1px solid var(--df-div); background: var(--df-card); font: inherit; font-size:12.5px; cursor:pointer; color: var(--primary-text-color); }
.vchip.on { border-color: var(--st-ok); color: var(--st-ok); }
.vchip.ap.on { border-color: var(--st-ap); color: var(--st-ap); }
.dsh { display:inline-block; width:10px; height:10px; border-radius:50%; border:1.5px dashed var(--st-ap); box-sizing:border-box; flex:none; }
.prog .plk { border:0; background:none; padding:0; font: inherit; cursor:pointer; color: inherit; }
.prog .plk:hover { text-decoration: underline; }
.prog .plk.ok { color: var(--st-ok); } .prog .plk.ap { color: var(--st-ap); } .prog .plk.rem { color: var(--st-todo); }
.pbar { display:flex; background: color-mix(in srgb, var(--st-todo) 20%, var(--df-card)) !important; }
.pbar i { border-radius:0 !important; }
.pbar i.pok { background: var(--st-ok); }
.pbar i.pap { background: var(--st-ap); }
.frow3.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.newdot { display:inline-block; width:8px; height:8px; border-radius:50%; background: var(--df-primary); flex:none; }
.newbar .newdot { width:10px; height:10px; margin:0 5px; }
.newtag { display:inline-flex; align-items:center; gap:4px; }
.newtag .newdot { background:#fff; width:6px; height:6px; }
.cline { display:inline-flex; align-items:center; gap:10px; font-size:12.5px; }
.cline .cp { color: var(--st-ok); font-weight:600; }
.cline .ca { color: var(--st-ap); display:inline-flex; align-items:center; gap:4px; }
.cline .cn { color: var(--df-primary); }
.cline .cs { color: var(--st-skip); display:inline-flex; align-items:center; gap:3px; --mdc-icon-size:14px; }
.cline .ce { color: var(--st-else); display:inline-flex; align-items:center; gap:3px; --mdc-icon-size:14px; }
.cline .lk { cursor:pointer; border-radius:4px; }
.cline .lk:hover { text-decoration: underline; }
.lpill { font-size:12.5px; font-weight:500; color: var(--st-todo); background: color-mix(in srgb, var(--st-todo) 14%, transparent); border-radius:8px; padding:3px 8px; white-space:nowrap; }
.allok { font-size:12.5px; color: var(--st-ok); white-space:nowrap; }
.grp.quiet .ghead { opacity:.6; } /* R-2: a room with nothing to do */
.chkn { color:#b45309; }
.lgbadge.dwbdg.chk, .opbadge.chk { position:static; transform:none; }
.dwchkrow { position:static; transform:none; margin-left:auto; }
.grp.room > .ghead .gname b { font-weight:500; }
.gsec .gsh { display:flex; align-items:center; padding:0 4px 0 14px; }
.gstog { flex:1; display:flex; align-items:center; gap:8px; border:0; background:transparent; padding:8px 4px; font: inherit; font-size:13px; color: inherit; cursor:pointer; --mdc-icon-size:16px; text-align:left; }
.gstog b { font-weight:500; flex:1; }
.gstog > svg { width:12px; height:12px; color: var(--df-sec); transition: transform .15s; }
.gstog[aria-expanded="true"] > svg { transform: rotate(90deg); }
.gsec.todo .gstog { color: var(--st-todo); }
.gsec.done .gstog ha-icon { color: var(--st-ok); }
.gsec + .gsec { border-top:1px solid color-mix(in srgb, var(--df-div) 60%, transparent); }
.rst.sk { color: var(--st-skip); --mdc-icon-size:18px; display:inline-flex; }
.rst.el { color: var(--st-else); --mdc-icon-size:18px; display:inline-flex; }
.rst.tp { color: var(--st-todo); --mdc-icon-size:18px; display:inline-flex; }
.rst.ap { display:inline-flex; align-items:center; }
.rst.ap .dsh { width:14px; height:14px; border-width:2px; }
.row.todo[data-dev] .main > .ico { background: color-mix(in srgb, var(--st-todo) 14%, var(--df-card)); }
.scuts { display:flex; flex-direction:column; gap:8px; padding:16px 12px 12px; }
.scut { display:flex; align-items:center; border-radius:12px; background: color-mix(in srgb, var(--df-sec) 9%, var(--df-card)); }
.scb { flex:1; min-width:0; display:flex; align-items:center; gap:12px; border:0; background:transparent; padding:10px 12px; font: inherit; color: inherit; text-align:left; cursor:pointer; --mdc-icon-size:22px; }
.scb > ha-icon { color: var(--df-sec); flex:none; }
.scut.done .scb > ha-icon { color: var(--st-ok); }
.scut.opts .scb > ha-icon { color: var(--df-warn); }
.scut .gchev { margin-right:6px; }
.scb .gname b { font-weight:500; }
.scb .tp { color: var(--st-todo); }
.scrows { margin-top:-4px; }
.cnt3 .cl { color: var(--df-primary); }
.cnt3 .cp { color: var(--df-ok); font-weight:600; }
.cnt3 .cs { color: var(--df-sec); display:inline-flex; align-items:center; gap:2px; --mdc-icon-size:14px; }
.cnt3.in { font-size:inherit; }
/* 0.14.9.9: group focus on the plan (faded, still visible, clickable, a drop target) */
.mk.gfade { opacity:.3; }
.mk.gfade:hover { opacity:.8; }
/* 0.14.9.9: the selected marker's name stays, in the selection colour */
.mk.sel .tip, .names-off .mk.sel .tip, :host(.stackon) .mk.sel .tip { opacity:1 !important; background: var(--df-primary); color:#fff; font-weight:600; box-shadow:0 2px 8px rgba(0,0,0,.25); }
.mk.tipbelow .tip { bottom:auto; top:38px; }
/* 0.14.9.9: legend card (Place devices only) */
.planfoot { display:block; color: var(--primary-text-color); font-size:13px; }
.lgcard { display:flex; align-items:stretch; gap:14px; background: var(--df-card); border:1px solid var(--df-div); border-radius:12px; padding:10px 14px; }
.lgleft { flex:1; min-width:0; display:flex; flex-direction:column; gap:8px; }
.lghd { display:flex; align-items:center; gap:8px; }
.lghd b { font-size:14px; }
.lghd .asi { width:28px; height:28px; }
.flip > svg { transform: rotate(180deg); }
.lginfo { width:20px; height:20px; border-radius:50%; border:1.5px solid var(--df-sec); background:transparent; color: var(--df-sec); font: italic 600 12px Georgia, serif; display:flex; align-items:center; justify-content:center; cursor:pointer; padding:0; flex:none; }
.lginfo:hover { border-color: var(--df-primary); color: var(--df-primary); }
.lgnone { font-size:12px; color: var(--df-sec); }
.lgcard:not(.open) .lghd .lgchips { flex-wrap:wrap; }
.lgbadge { min-width:16px; height:16px; border-radius:8px; color:#fff; font-size:10px; font-weight:600; display:inline-flex; align-items:center; justify-content:center; padding:0 3px; }
.lgbadge.bondc { background: var(--df-ok); }
.lgbadge.stk { background:#6b7280; }
.lgbadge.phc { background: var(--primary-text-color); color: var(--df-card); }
/* 0.14.9.11: marker guide (two groups, real markers) */
.mkhelp { max-width:720px !important; gap:0 !important; }
/* MG-1: the user's own bars in step 3, and John's dialog (11 Dec 18:24) */
.dwbarh { display:flex; align-items:center; gap:8px; margin:6px 2px 2px; font-size:12px; color: var(--df-sec); }
.dwbarh b { flex:1; font-weight:500; text-transform:uppercase; letter-spacing:.04em; font-size:11px; }
.dwthumb { display:inline-flex; flex:none; border-radius:6px; overflow:hidden; }
.dwpg.bar:not(.on) { flex-direction:row; align-items:center; padding:0; }
.dwpg.bar:not(.on) .dwpgh { flex:1; min-width:0; }
.dwpg .dwupone { margin:0 8px 0 4px; flex:none; width:auto; min-width:0; height:28px; padding:0 12px; font-size:13px; border-radius:14px; }
.dwpgh .dwpn .dwbdg.chk { margin-right:4px; }
.dwupg { max-width:680px !important; gap:10px !important; padding-top:12px !important; }
.dwuph { display:flex; align-items:center; font-size:13px; color: var(--df-sec); margin:0 0 -14px; } /* John 12 Dec 01:13: no empty top */
.dwupg .dwupk { text-align:center; font-size:11px; letter-spacing:.08em; color: var(--df-primary); margin:0; }
.dwupg h2 { text-align:center; font-size:22px; margin:-6px 0 -6px; }
.dwupg .dwups { text-align:center; font-size:15px; margin:0; }
.dwupg .dwupt { text-align:center; color: var(--primary-text-color); }
.dwupic svg { display:block; width:100%; height:auto; border-radius:8px; }
.dwup3 { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:10px; text-align:center; }
.dwup3 ha-icon { color: var(--df-primary); --mdc-icon-size:22px; }
.dwup3 p { margin:2px 0 0; font-weight:500; color: var(--primary-text-color); font-size:13px; }
.dwupsec { border-top:1px solid var(--df-div); padding-top:12px; display:flex; flex-direction:column; gap:6px; }
.dwupsec .dwuph2 { font-size:16px; font-weight:500; color: var(--primary-text-color); }
.dwupp { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:10px; margin:4px 0; }
.dwupp > div > b { display:block; font-size:13px; font-weight:500; margin-top:6px; }
.dwupp span { display:block; font-size:12px; color: var(--df-sec); line-height:1.4; }
.dwupok { display:flex; gap:8px; align-items:flex-start; }
.dwupok ha-icon { color: var(--df-ok, #43a047); --mdc-icon-size:20px; flex:none; }
.dwupok b { font-weight:500; font-size:13px; }
@media (max-width:560px) { .dwupp, .dwup3 { grid-template-columns:1fr; } }

/* 0.15.16 (D-33): both guides read in two columns where the dialog is wide enough (left, then right), one on a phone */
.mkgrp { display:grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); column-gap:22px; align-items:start; padding:8px 0 4px; }
.mkgrp > .ash, .mkgrp > .opnote { grid-column: 1 / -1; }
.mkgrp + .mkgrp { border-top:1px solid var(--df-div); }
.mkgrp .ash { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color: var(--df-sec); padding:4px 0 2px; }
.mkrow { display:flex; align-items:center; gap:14px; padding:6px 0; }
.mkrow .mkt { display:flex; flex-direction:column; gap:1px; min-width:0; }
.mkrow b { font-size:14px; font-weight:600; }
.mkrow small { font-size:13px; color: var(--df-sec); line-height:1.35; }
.mkrow small.mkhow { font-size:12px; font-style:italic; }
.mkrow .lgchips { margin-top:4px; }
.mkdemo { position:relative; height:44px; min-width:44px; flex:none; display:flex; align-items:center; justify-content:center; }
.mkdemo .mk { position:relative; margin:0; pointer-events:none; cursor:default; }
.mkdemo .mk .tip { display:none; }
.mkdemo .mk.sel .tip { display:block; opacity:1; bottom:auto; top:-12px; font-size:10px; padding:1px 6px; }
.mkdemo.few .mk { width:22px; height:22px; margin:0 -1px; }
.mkdemo.few .mk .ring { width:16px; height:16px; border-width:2px; --mdc-icon-size:10px; }
.mkpair { display:flex; align-items:center; gap:2px; flex:none; }
.mkdemo.mkspl2 { gap:2px; } .mkdemo.mkspl2 > .mkdemo { height:auto; min-width:0; } .mkspl { flex:none; } /* 0.15.11: split rows */
.mkarr { color: var(--df-sec); font-size:14px; padding:0 2px; }
.mkgrp.mkapp .mkrow > .mkdemo { width:96px; justify-content:center; }
.mkgrp.mkrel .mkpair { width:220px; justify-content:flex-start; gap:4px; }
.mkgrp.mkrel .mkdemo.few .mk { width:28px; height:28px; }
.mkgrp.mkrel .mkdemo.few .mk .ring { width:22px; height:22px; --mdc-icon-size:13px; }
.mkrow.selrow { padding-top:14px; }
.mkgrp.mkrel .mkrow { flex-direction:column; align-items:flex-start; gap:6px; } /* wide pictures above their words */
.ophelp .optop { margin:4px 0 6px; font-size:13.5px; line-height:1.45; }
.ophelp .opnote { margin:0 0 2px; font-size:12.5px; color: var(--df-sec); }
.mkdemo.optile { width:84px; height:38px; border-radius:6px; background:#e9e3d8; gap:4px; } /* the plan's colour, in light and dark */
.optile .lgmk { background:#fff; }
.optile .opbadge { position:absolute; bottom:-5px; left:50%; transform:translateX(-50%); }
.mkphv { display:flex; flex-direction:column; align-items:center; }
.mkphv small { font-size:11px; font-weight:600; color: var(--primary-text-color); margin-top:-2px; }
.lgchips { display:flex; flex-wrap:wrap; gap:6px; }
.lgchip { display:inline-flex; align-items:center; gap:6px; white-space:nowrap; padding:4px 10px; border-radius:999px; border:1px solid var(--df-div); background: var(--primary-background-color); color: var(--primary-text-color); font: inherit; font-size:13px; cursor:default; }
button.lgchip { cursor:pointer; }
button.lgchip:hover { border-color: var(--df-primary); }
.lgchip.on { border-color: var(--df-primary); background: color-mix(in srgb, var(--df-primary) 12%, transparent); }
.lgchip i { width:12px; height:12px; border-radius:50%; border:2.5px solid; flex:none; }
.lgright { display:flex; flex-direction:column; gap:6px; padding-left:14px; border-left:1px solid var(--df-div); min-width:150px; }
.lgcard:not(.open) { align-items:center; padding:6px 12px; }
.lgcard:not(.open) .lgleft { flex-direction:row; align-items:center; }
.lgcard:not(.open) .lghd { flex:1; min-width:0; }
.lgcard:not(.open) .lgchips { flex:1 1 auto; min-width:0; }
.lgcard:not(.open) .lgchip { padding:3px 10px 3px 4px; }  /* 0.14.9.12: names stay when collapsed */
/* 0.14.9.13: AI assistants */
.aidlg { max-width:720px !important; gap:12px !important; }
.aipic { display:grid; grid-template-columns: 1fr auto 1fr; align-items:center; gap:10px; padding:12px; border-radius:14px; background: color-mix(in srgb, var(--df-sec) 7%, var(--df-card)); }
.aipic .aiplan { width:100%; height:auto; max-height:150px; }
.aipic .air { stroke: color-mix(in srgb, var(--df-sec) 75%, transparent); stroke-width:3; }
.aipic .r1 { fill: color-mix(in srgb, #8b6fc9 18%, var(--df-card)); } .aipic .r2 { fill: color-mix(in srgb, #c8a96a 22%, var(--df-card)); }
.aipic .r3 { fill: color-mix(in srgb, #b49b78 20%, var(--df-card)); } .aipic .r4 { fill: color-mix(in srgb, #6aa6a0 20%, var(--df-card)); }
.aipic .ait { font: 500 9px sans-serif; fill: var(--df-sec); stroke:none; }
.aipic .airoute { fill:none; stroke: var(--df-primary); stroke-width:2.5; stroke-dasharray:5 4; }
.aiplanw { position:relative; }
.aimk { position:absolute; transform:translate(-50%,-50%); width:22px; height:22px; border-radius:50%; background: var(--df-card); border:2.5px solid var(--c); display:flex; align-items:center; justify-content:center; --mdc-icon-size:13px; color: var(--primary-text-color); box-shadow:0 1px 3px rgba(0,0,0,.2); }
.aimk.big { width:28px; height:28px; --mdc-icon-size:16px; }
.aidist { position:absolute; transform:translate(-50%,-50%); font-size:10px; font-weight:600; color: var(--df-primary); background: var(--df-card); border:1px solid color-mix(in srgb, var(--df-primary) 35%, transparent); border-radius:8px; padding:1px 5px; white-space:nowrap; }
.aia { display:flex; gap:6px; align-items:flex-start; text-align:left !important; --mdc-icon-size:16px; } .aia ha-icon { color: var(--df-primary); flex:none; }
.aipic .aiarr { font-size:28px; color: var(--df-primary); }
.aibot { display:flex; flex-direction:column; align-items:center; gap:6px; padding:10px; border-radius:12px; background: color-mix(in srgb, var(--df-primary) 8%, var(--df-card)); border:1px solid color-mix(in srgb, var(--df-primary) 20%, transparent); }
.aiboti { width:40px; height:40px; border-radius:12px; display:flex; align-items:center; justify-content:center; background: var(--df-primary); color:#fff; --mdc-icon-size:26px; }
.aiq, .aia { font-size:12px; line-height:1.35; text-align:center; padding:6px 10px; border-radius:10px; width:100%; box-sizing:border-box; }
.aiq { background: var(--df-card); } .aia { background: color-mix(in srgb, var(--df-primary) 14%, var(--df-card)); }
.aicap { grid-column: 1 / -1; text-align:center; font-size:13px; font-weight:500; }
.aishare { display:flex; align-items:center; gap:12px; padding:12px 14px; border-radius:12px; background: color-mix(in srgb, var(--df-sec) 8%, var(--df-card)); cursor:pointer; }
.aishare.on { background: color-mix(in srgb, var(--df-primary) 10%, var(--df-card)); }
.aishare .ast, .aipriv .ast, .aisech .ast, .airdy .ast { flex:1; min-width:0; display:flex; flex-direction:column; text-align:left; }
.aishare b, .aipriv b, .aisech b, .airdy b { font-size:14px; font-weight:600; }
.aishare small, .aipriv small, .aisech small, .airdy small { font-size:12px; color: var(--df-sec); }
.aishare input { position:absolute; opacity:0; pointer-events:none; }
.aisw { width:40px; height:22px; border-radius:11px; background: var(--df-div); position:relative; flex:none; transition: background .15s; }
.aisw::after { content:""; position:absolute; top:2px; left:2px; width:18px; height:18px; border-radius:50%; background:#fff; box-shadow:0 1px 2px rgba(0,0,0,.3); transition: left .15s; }
.aishare input:checked + .aisw { background: var(--df-primary); } .aishare input:checked + .aisw::after { left:20px; }
.aishare input:focus-visible + .aisw { outline:2px solid var(--df-primary); outline-offset:2px; }
.aih { display:flex; align-items:center; gap:8px; font-size:14px; font-weight:600; --mdc-icon-size:18px; margin-top:4px; }
.aih ha-icon { color: var(--df-primary); }
.aihr { border-top:1px solid var(--df-div); padding-top:12px; }
.aigrid { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.aicard { display:flex; flex-direction:column; gap:2px; padding:10px 12px; border-radius:12px; background: color-mix(in srgb, var(--df-sec) 6%, var(--df-card)); --mdc-icon-size:22px; }
.aicard ha-icon { color: var(--df-primary); margin-bottom:4px; }
.aicard b { font-size:14px; font-weight:600; } .aicard small { font-size:12px; color: var(--df-sec); }
.aiasks { display:flex; flex-direction:column; gap:6px; }
.aiask { display:flex; align-items:center; gap:8px; padding:8px 12px; border-radius:10px; font-size:13px; background: color-mix(in srgb, var(--df-primary) 7%, var(--df-card)); --mdc-icon-size:16px; }
.aiask ha-icon { color: var(--df-primary); }
.aipriv { display:flex; align-items:center; gap:12px; }
.aipi { width:38px; height:38px; border-radius:10px; display:flex; align-items:center; justify-content:center; flex:none; --mdc-icon-size:22px; }
.aipi.loc { background: color-mix(in srgb, var(--df-ok) 14%, var(--df-card)); color: var(--df-ok); }
.aipi.cloud { background: color-mix(in srgb, #d97706 14%, var(--df-card)); color:#d97706; }
.aipriv small.warn { color:#b45309; }
.ainote { display:flex; align-items:center; gap:8px; padding:8px 12px; border-radius:10px; font-size:13px; background: color-mix(in srgb, var(--df-sec) 9%, var(--df-card)); --mdc-icon-size:18px; }
.aisec { border-top:1px solid var(--df-div); }
.aisech { display:flex; align-items:center; gap:12px; width:100%; border:0; background:transparent; padding:12px 0; cursor:pointer; color: var(--primary-text-color); font:inherit; --mdc-icon-size:22px; }
.aisech > ha-icon { color: var(--df-primary); }
.aisech svg { width:18px; height:18px; fill:none; stroke: var(--df-sec); stroke-width:2; }
.aisecb { display:flex; flex-direction:column; gap:4px; padding:10px 12px; margin-bottom:10px; border-radius:12px; background: color-mix(in srgb, var(--df-sec) 6%, var(--df-card)); }
.aisecb p { margin:0 0 6px; font-size:13px; } .aisecb > small { font-size:12px; color: var(--df-sec); margin-top:4px; }
.aisub { font-size:13px; font-weight:600; margin-top:4px; }
.airdy { display:flex; align-items:center; gap:10px; padding:6px 0; --mdc-icon-size:20px; }
.airdy > ha-icon { color: var(--df-primary); }
.aist { font-size:12px; font-weight:600; white-space:nowrap; border:0; background:transparent; font-family:inherit; }
.aist.ok { color: var(--df-ok); } .aist.warn { color:#b45309; cursor:pointer; border-radius:8px; padding:4px 8px; } .aist.warn:hover { background: color-mix(in srgb, #d97706 12%, transparent); }
.aiact { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:13px; --mdc-icon-size:16px; }
.aiact code { font-size:13px; }
/* 0.14.9.9: Settings & tools */
.iconbtn.on { background: var(--df-hover); color: var(--df-primary); }
.menu.appset { width:360px; max-width:calc(100vw - 16px); padding:0; max-height:calc(100vh - 80px); overflow-y:auto; border-radius:16px; }
.appset .ashd { display:flex; align-items:center; gap:12px; padding:14px 14px 12px; border-bottom:1px solid var(--df-div); }
.appset .ast { flex:1; min-width:0; display:flex; flex-direction:column; text-align:left; }
.appset .ast b { font-size:14px; font-weight:600; }
.appset .ast small { font-size:12px; color: var(--df-sec); }
.asi { width:32px; height:32px; border-radius:9px; display:flex; align-items:center; justify-content:center; flex:none; color: var(--df-sec); --mdc-icon-size:20px; }
.asi.big { width:42px; height:42px; border-radius:12px; background: color-mix(in srgb, var(--df-primary) 14%, transparent); color: var(--df-primary); --mdc-icon-size:22px; }
.appset .assec { padding:8px 8px 6px; border-bottom:1px solid var(--df-div); display:flex; flex-direction:column; gap:4px; }
.appset .ash { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color: var(--df-sec); padding:4px 8px 2px; }
.appset .asrow, .appset .ascard { display:flex; align-items:center; gap:10px; padding:8px; border-radius:10px; text-decoration:none; color: var(--primary-text-color); font-size:14px; }
.appset .asrow:hover { background: var(--df-hover); }
.appset .ase { display:flex; align-items:center; gap:6px; color: var(--df-sec); --mdc-icon-size:18px; }
.appset .ascard { background: color-mix(in srgb, var(--df-primary) 8%, transparent); margin:2px 0; padding:8px; }
.appset .ascard:hover { background: color-mix(in srgb, var(--df-primary) 14%, transparent); }
.appset .ase.plus { color: var(--df-primary); font-size:22px; font-weight:300; }
.asst { font-size:13px; color: var(--df-sec); }
.asst.ok { color: var(--df-ok); }
.asplus { font-size:22px; font-weight:300; line-height:1; color: var(--df-primary); }
.appset .asft { display:flex; align-items:center; gap:8px; padding:10px 16px 12px; font-size:12px; color: var(--df-sec); --mdc-icon-size:16px; }
.appset .asft span { flex:1; }
.appset .asft a { color: var(--df-sec); display:flex; }
.appset .asft a:hover { color: var(--primary-text-color); }
/* 0.14.9.9: Device inclusion */
.incdlg { max-width:720px !important; width:100%; }
.inchd { display:flex; align-items:center; gap:14px; padding-bottom:10px; border-bottom:1px solid var(--df-div); }
.inchd .ast { flex:1; display:flex; flex-direction:column; }
.inchd h2 { margin:0; }
.inchd small { color: var(--df-sec); font-size:13px; }
.incsec { padding:10px 0; border-bottom:1px solid var(--df-div); display:flex; flex-direction:column; gap:8px; }
.inch { display:flex; align-items:center; gap:8px; color: var(--df-primary); --mdc-icon-size:20px; }
.inch h3 { margin:0; font-size:15px; font-weight:600; color: var(--primary-text-color); }
.inch.tog { border:0; background:transparent; padding:0; font: inherit; cursor:pointer; text-align:left; width:100%; }
.inch.tog svg { width:16px; height:16px; color: var(--df-sec); }
/* 0.15.7: Integrations header: the title opens / closes; count, Select all, Clear and the chevron sit beside it */
.inch .intog { flex:1; width:auto; }
.inch .inchev { color: var(--df-sec); }
.inch .inchev svg { width:16px; height:16px; }
.fmenu .fsel { gap:12px; align-items:center; }
.fmenu .fsel .incn { font-size:12.5px; }
.ipop .ipb { white-space: pre-line; }
.incn { font-size:13px; color: var(--df-sec); }
.inch .link { font-size:13px; }
.incgrid { display:grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap:6px; }
.inctile, .incchip { position:relative; display:flex; align-items:center; gap:10px; border:1px solid var(--df-div); border-radius:12px; padding:7px 12px; cursor:pointer; background: var(--primary-background-color); color: var(--df-sec); --mdc-icon-size:20px; }
.inctile input, .incchip input { position:absolute; opacity:0; pointer-events:none; }
.inctile.on, .incchip.on { border-color: color-mix(in srgb, var(--df-primary) 45%, transparent); background: color-mix(in srgb, var(--df-primary) 9%, transparent); color: var(--primary-text-color); }
.inctile.on > ha-icon { color: var(--df-primary); }
.inctile:focus-within, .incchip:focus-within, .incsw:focus-within { outline:2px solid var(--df-primary); outline-offset:2px; }
.inctile .itn { flex:1; min-width:0; font-size:14px; }
.inctile .itc { font-size:12px; color: var(--df-sec); }
.itk { width:18px; height:18px; border-radius:5px; border:1.5px solid var(--df-div); display:flex; align-items:center; justify-content:center; color: var(--df-primary); flex:none; }
.on > .itk { border-color: var(--df-primary); }
.itk svg { width:12px; height:12px; stroke-width:3; }
.incchips { display:flex; flex-wrap:wrap; gap:6px; }
.incchip { border-radius:999px; padding:5px 10px; font-size:13px; gap:6px; }
.incchip .itk { border:0; width:auto; height:auto; }
.incsw { display:flex; align-items:center; gap:12px; cursor:pointer; padding:2px 0; position:relative; }
.incsw .ist { flex:1; display:flex; flex-direction:column; }
.incsw .ist b { font-weight:500; font-size:14px; }
.incsw .ist small { font-size:12px; color: var(--df-sec); }
.incsw input { position:absolute; opacity:0; pointer-events:none; }
.incsw .swt { width:40px; height:22px; border-radius:11px; background: var(--df-div); position:relative; flex:none; transition: background .15s; }
.incsw .swt::after { content:""; position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:#fff; transition: left .15s; box-shadow:0 1px 2px rgba(0,0,0,.3); }
.incsw input:checked + .swt { background: var(--df-primary); }
.incsw input:checked + .swt::after { left:21px; }
.incsum { display:grid; grid-template-columns: 1fr 1fr; gap:10px; }
.inct { border-radius:12px; padding:8px 12px; background: var(--primary-background-color); display:grid; grid-template-columns:auto 1fr; align-items:center; column-gap:8px; color: var(--df-sec); --mdc-icon-size:20px; }
.inct small { grid-column: 1 / -1; }
.inct b { font-size:24px; line-height:1.1; color: var(--primary-text-color); }
.inct.ok { background: color-mix(in srgb, var(--df-ok) 12%, transparent); color: var(--df-ok); }
.inct.ok b { color: var(--df-ok); }
.incbar { height:6px; border-radius:3px; background: var(--df-div); overflow:hidden; }
.incbar i { display:block; height:100%; background: var(--df-ok); }
.incwhat { margin:0; font-size:13px; color: var(--df-sec); }
.incacts { display:flex; align-items:center; gap:8px; padding-top:10px; }
.recok { font-size:13px; color: var(--df-ok); }
@media (max-width: 600px) { .incgrid { grid-template-columns: 1fr; } .lgcard { flex-direction:column; } .lgright { border-left:0; padding-left:0; } }
/* 0.14.9.10: floor menu */
.appset .asbtns { display:grid; grid-template-columns:1fr 1fr; gap:8px; padding:4px 8px 6px; }
.appset .asbtns .btn { display:flex; align-items:center; justify-content:center; gap:6px; --mdc-icon-size:18px; padding:7px 8px; border:1px solid var(--df-div); border-radius:10px; background: transparent; color: var(--primary-text-color); font-weight:500; }
.appset .asbtns .btn ha-icon { color: var(--df-sec); }
.btn:disabled { opacity:.45; cursor:default; pointer-events:none; }
.appset .asbtns .btn:hover { background: var(--df-hover); }
.appset .asrow.danger, .appset .asrow.danger .asi { color: var(--error-color, #b3261e); }
/* 0.14.9.10: shared dialog sections (Floor settings, Frame, Robot) */
.fdlg .inchd, .dialog .inchd { margin-bottom:6px; }
.fsec { padding:10px 0; border-top:1px solid var(--df-div); display:flex; flex-direction:column; gap:6px; }
.fdlg .fsec.north { padding-bottom:16px; }
.fgrid { display:grid; grid-template-columns:1fr 1fr; gap:10px; align-items:end; }
.fgrid.three { grid-template-columns:1fr 1fr 90px; }
.fgrid.ceil { grid-template-columns:1fr 1fr 110px; }
.fgrid.three.ceil { grid-template-columns:1fr 1fr 80px 110px; }
.fgrid .f { min-width:0; }
@media (max-width: 640px) { .fgrid, .fgrid.three, .fgrid.ceil, .fgrid.three.ceil { grid-template-columns:1fr; } }
.drop.compact { flex-direction:row; justify-content:center; padding:12px 14px; min-height:56px; text-align:left; }
.drop.compact svg { width:22px; height:22px; flex:none; }
.drop.compact b { font-size:14px; }
.chosen.cur { background: color-mix(in srgb, var(--df-sec) 6%, transparent); }
.inchd + .fsec, .inchd + p + .fsec { border-top:0; padding-top:4px; }
.fsec.fline { flex-direction:row; align-items:center; gap:12px; }
.dialog.fdlg { gap:0; }
.dialog.fdlg > .acts { margin-top:4px; }
.fdlg .chosen { padding:6px; }
.fdlg .chosen img { width:96px; height:72px; }
.fsh { display:flex; align-items:center; gap:8px; color: var(--df-primary); --mdc-icon-size:20px; }
.fsh b { color: var(--primary-text-color); font-size:15px; font-weight:600; }
.fhelp { font-size:12px; color: var(--df-sec); margin:0; }
.fnote { font-size:13px; color: var(--df-sec); background: var(--primary-background-color); border-radius:10px; padding:8px 12px; display:flex; align-items:center; gap:8px; --mdc-icon-size:18px; }
.fnote.safe { background: color-mix(in srgb, var(--df-primary) 8%, transparent); color: var(--primary-text-color); }
.fnote.safe ha-icon { color: var(--df-primary); }
.pcards { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.pcard { position:relative; display:flex; flex-direction:column; gap:4px; border:1px solid var(--df-div); border-radius:12px; padding:8px 10px; cursor:pointer; background: var(--df-card); }
.pcard input { position:absolute; opacity:0; pointer-events:none; }
.pcard.on { border:1.5px solid var(--df-primary); background: color-mix(in srgb, var(--df-primary) 8%, var(--df-card)); }
.pcard:focus-within { outline:2px solid var(--df-primary); outline-offset:2px; }
.pcard svg { width:100%; height:84px; }
.pcard .pradio { position:absolute; top:8px; right:8px; width:18px; height:18px; border-radius:50%; border:1.5px solid var(--df-div); background: var(--df-card); display:flex; align-items:center; justify-content:center; color:#fff; }
.pcard.on .pradio { background: var(--df-primary); border-color: var(--df-primary); }
.pcard .pradio svg { width:12px; height:12px; stroke-width:3; }
.pcard .pct { display:flex; flex-direction:column; }
.pcard .pct b { font-size:14px; font-weight:600; }
.pcard .pct small { font-size:12px; color: var(--df-sec); }
.pcard .pw, .pcard .pf { fill: color-mix(in srgb, #c8b89a 55%, var(--df-card)); stroke: var(--df-sec); stroke-width:3; }
.pcard .pl { stroke: var(--df-sec); stroke-width:3; }
.pcard .pw2 { fill: color-mix(in srgb, var(--df-sec) 45%, var(--df-card)); stroke: var(--df-sec); stroke-width:1.5; }
.pcard .pw3 { fill: color-mix(in srgb, var(--df-sec) 22%, var(--df-card)); stroke: var(--df-sec); stroke-width:1.5; }
.pcard .pa { fill: var(--df-card); stroke: var(--df-sec); stroke-width:1; }
.pcard .pb { fill: color-mix(in srgb, #7fa7c0 50%, var(--df-card)); }
.pcard .pc { fill: color-mix(in srgb, #a08465 70%, var(--df-card)); }
.pcard .pm { stroke: var(--df-primary); stroke-width:2.5; fill:none; }
.fnrow { display:flex; align-items:center; gap:16px; padding:6px 0 4px; }
.fnrow .f { align-self:center; }
.nrow { display:flex; gap:8px; align-items:center; margin-top:4px; }
.nrow select { flex:1; min-width:0; }
.ndeg { display:inline-flex; align-items:center; gap:4px; color: var(--df-sec); }
.ndeg input { width:72px; }
.ncheck { border:1px solid color-mix(in srgb, var(--df-amber, #E69500) 45%, transparent); background: color-mix(in srgb, var(--df-amber, #E69500) 8%, transparent); border-radius:10px; padding:10px 12px; margin:6px 0 10px; display:flex; flex-direction:column; gap:4px; }
.ncheck small { color: var(--df-sec); }
.nbtns { display:flex; flex-wrap:wrap; gap:8px; margin-top:4px; }
.bldlist { display:flex; flex-direction:column; gap:4px; margin:8px 0 12px; }
.bldrow { display:flex; align-items:center; gap:12px; padding:4px 8px; min-height:40px; box-sizing:border-box; border:1px solid var(--df-div); border-radius:10px; background: var(--df-card); text-align:left; font:inherit; color:inherit; }
button.bldrow { cursor:pointer; }
button.bldrow:hover { background: var(--df-hover); }
button.bldrow.on { border-color: var(--df-primary); box-shadow: 0 0 0 1px var(--df-primary) inset; }
button.bldrow[disabled] { opacity:.55; cursor:default; }
.bldrow .ast { flex:1; min-width:0; display:flex; flex-direction:column; }
.bldrow .ast small { color: var(--df-sec); }
.bldrow .bldt { font-variant-numeric: tabular-nums; min-width:48px; text-align:right; }
.bldrow .bldst { min-width:150px; color: var(--df-sec); font-size:13px; }
.bldrow .bldst.ok { color: var(--df-green, #43A047); }
.bldhouse { opacity:.35; pointer-events:none; }
/* Align on map: one full-window tool over everything; the map north-up; floating controls on the HA theme */
.nmeth { display:flex; flex-direction:column; gap:4px; margin:4px 0 8px; }
.nset { font-weight:600; margin:2px 0 8px; }
.nmeth2 { display:grid; grid-template-columns:1fr 1fr; gap:12px; align-items:stretch; }
.nmeth2.one { grid-template-columns:1fr; }
@media (max-width: 640px) { .nmeth2 { grid-template-columns:1fr; } }
.nmc { display:flex; flex-direction:column; gap:8px; border:1px solid var(--df-div); border-radius:12px; background: var(--df-card); overflow:hidden; min-width:0; }
.nmc .nmh { display:flex; flex-direction:column; gap:2px; }
.nmc .nmh b { font-size:15px; }
.nmc .nmh small { color: var(--df-sec); font-size:12px; }
.nmap > .geook, .nmap > .fhelp { padding:0 12px 10px; }
.nmap { height:100%; }
.nmapbtn { display:grid; grid-template-columns:1fr auto; grid-template-rows:1fr auto; align-items:center; gap:0 8px; width:100%; flex:1; padding:0 0 12px; border:0; background:none; color:inherit; font:inherit; text-align:left; cursor:pointer; }
.nmapbtn:hover .nmh b { color: var(--df-primary); }
.nmapbtn .nmpic { grid-column:1 / -1; position:relative; display:block; height:100%; min-height:110px; margin-bottom:12px; overflow:hidden; }
.nmapbtn .nmpic svg { position:absolute; inset:0; width:100%; height:100%; display:block; } /* the picture fills what the compass leaves, never sets the height */
/* The source in use: a blue edge and a green line; the other card stays plain */
.nmc.act { border-color: var(--df-primary); box-shadow: 0 0 0 1px var(--df-primary); }
.nok { display:inline-flex; align-items:center; gap:4px; color: var(--df-green, #43A047); --mdc-icon-size:16px; }
.nmc .nmh small.nok { color: var(--df-green, #43A047); font-size:13px; }
.nswap { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; margin-top:10px; padding:10px 12px; border-radius:10px; background: color-mix(in srgb, #f59e0b 14%, transparent); color: var(--primary-text-color); font-size:13px; --mdc-icon-size:18px; }
.nswap > ha-icon { color:#f59e0b; }
.nswap > span { flex:1; min-width:240px; }
.fsht { display:flex; flex-direction:column; }
.fsht small { color: var(--df-sec); font-size:13px; font-weight:400; }
.fsec.north .fsrow .fsval .nok { margin-right:4px; }
.fsec.north .nopen { margin-top:10px; }
/* Floor settings of a plan in the property: the property's True North, read only, with the way to change it */
.ninh { display:flex; align-items:center; gap:16px; margin-top:8px; padding:14px 16px 10px; border-radius:12px 12px 0 0; background: color-mix(in srgb, var(--df-primary) 7%, var(--df-card)); }
.ninb { flex:1; display:flex; flex-direction:column; gap:4px; }
.ninv { display:flex; flex-direction:column; }
.ninv small { color: var(--df-sec); font-size:13px; }
.ninv b { font-size:30px; font-weight:600; line-height:1.15; }
.ninl { display:inline-flex; align-items:center; gap:6px; font-size:13px; color: var(--df-primary); --mdc-icon-size:16px; }
.nodd { display:inline-flex; align-items:center; gap:6px; color:#f59e0b; --mdc-icon-size:16px; }
.ninbtn { display:flex; align-items:center; width:100%; padding:12px 16px; border:0; border-top:1px solid var(--df-div); border-radius:0 0 12px 12px; background: color-mix(in srgb, var(--df-primary) 7%, var(--df-card)); color: var(--df-primary); font:inherit; font-weight:500; cursor:pointer; text-align:left; }
.ninbtn span { flex:1; }
.ninbtn:hover { background: var(--df-hover); }
.nmini { width:56px; height:56px; flex:none; }
.nmini .cr { fill: color-mix(in srgb, var(--df-primary) 6%, var(--df-card)); stroke: var(--df-div); stroke-width:1.5; }
.nmini .cn { fill: var(--df-primary); }
.nmini .cs { fill: color-mix(in srgb, var(--df-sec) 45%, var(--df-card)); }
.nmini .cc { fill: var(--df-card); stroke: var(--df-sec); stroke-width:1.5; }
.nmini .ct { font: 700 8px system-ui, sans-serif; fill:#E53935; text-anchor:middle; dominant-baseline:central; }
/* Property orientation: one card, Align on map and Use compass under it */
.poh { display:flex; align-items:center; gap:10px; margin:2px 0 12px; color: var(--df-primary); --mdc-icon-size:24px; }
.poh b { display:block; color: var(--primary-text-color); font-size:18px; font-weight:600; }
.poh small { color: var(--df-sec); font-size:13px; }
.pocard { display:grid; grid-template-columns:auto 1fr; align-items:center; gap:4px 16px; padding:14px 16px; border:1px solid var(--df-div); border-radius:12px; background: var(--df-card); }
.pocard .nmini { width:72px; height:72px; }
.pocv { display:flex; flex-direction:column; gap:2px; }
.pocv small { color: var(--df-sec); font-size:13px; }
.pocv small.nok { color: var(--df-green, #43A047); }
.pov { font-size:30px; font-weight:600; line-height:1.15; }
.ponote { margin-top:4px; }
.pocard + .pometh { margin-top:12px; }
.asval { margin-right:6px; font-weight:600; }
/* Floor settings → Lighting boundaries (John 15 Dec) */
.lbsub { margin:0 0 10px; }
.lbopts { display:flex; flex-direction:column; gap:8px; }
.lbopt { display:flex; align-items:flex-start; gap:10px; padding:10px 12px; border:1px solid var(--df-div); border-radius:10px; background: var(--df-card); cursor:pointer; }
.lbopt.on { border-color: var(--df-primary); box-shadow: 0 0 0 1px var(--df-primary); }
.lbopt input { margin-top:3px; accent-color: var(--df-primary); }
.lbopt b { display:block; font-weight:600; }
.lbopt small { display:block; margin-top:2px; color: var(--df-sec); font-size:13px; }
.lbpic { margin-top:12px; padding:10px; border-radius:10px; background: color-mix(in srgb, var(--df-primary) 4%, var(--df-card)); }
.lbpic svg { display:block; width:100%; max-width:520px; height:auto; margin:0 auto; }
.lbcap { margin:8px 0 0; }
.nmapbtn .nmh { padding-left:12px; }
.nmapbtn .nmgo { margin-right:12px; color: var(--df-sec); }
.nrec { position:absolute; left:10px; top:10px; padding:3px 10px; border-radius:12px; background: var(--df-primary); color:#fff; font-size:12px; font-weight:600; }
.ncomp { padding:12px; align-items:stretch; }
.ncomp .compass { align-self:center; }
.ncomp .f { display:flex; flex-direction:column; gap:4px; }
.nnote { display:block; margin-top:8px; }
.nshare summary { cursor:pointer; display:inline-flex; align-items:center; gap:6px; --mdc-icon-size:16px; }
.compass .ctk.fine { opacity:.3; stroke-width:1; }
.nmcard { display:flex; align-items:center; gap:12px; width:100%; padding:8px 12px; min-height:48px; box-sizing:border-box; border:1px solid var(--df-div); border-radius:10px; background: var(--df-card); color:inherit; font:inherit; text-align:left; cursor:pointer; }
.nmcard:hover { background: var(--df-hover); }
.nmcard > ha-icon:first-child { color: var(--df-primary); }
.nmcard .ast { flex:1; display:flex; flex-direction:column; }
.nmcard .ast small { color: var(--df-sec); font-size:12px; }
.geook { display:flex; align-items:center; gap:4px; color: var(--df-green, #43A047); --mdc-icon-size:16px; }
.geoback { display:flex; flex-direction:column; gap:8px; margin-top:12px; padding:12px; border:1px solid var(--df-div); border-radius:10px; }
.geo { position:fixed; inset:0; z-index:60; display:flex; flex-direction:column; background: var(--df-card); color: var(--primary-text-color); }
.geohd { display:flex; align-items:center; gap:12px; padding:8px 12px; border-bottom:1px solid var(--df-div); background: var(--df-card); min-height:56px; box-sizing:border-box; }
.geohd b { font-size:18px; }
.geohd .geosub { color: var(--df-sec); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.geohd .geosp { flex:1; }
.geomap { position:relative; flex:1; min-height:0; overflow:hidden; background:#e8e6e1; touch-action:none; user-select:none; cursor:grab; }
.geomap:active { cursor:grabbing; }
.geotiles { position:absolute; inset:0; pointer-events:none; }
.geotiles img { position:absolute; max-width:none; user-select:none; }
.geoplan { position:absolute; cursor:move; outline:none; }
.geoplan:focus-visible { outline:3px solid var(--df-primary); outline-offset:4px; }
.geoplan > * { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
.geoplan .geoimg { object-fit:fill; }
.geoplan .geowalls { image-rendering:auto; opacity:.95; filter: drop-shadow(0 0 1px rgba(0,0,0,.6)); }
.geoplan .geoedge { border:2px solid #57ebff; box-sizing:border-box; }
.geoknob { position:absolute; width:40px; height:40px; margin:-20px 0 0 -20px; border-radius:50%; border:2px solid #fff; background: var(--df-primary); color:#fff; display:flex; align-items:center; justify-content:center; cursor:grab; box-shadow:0 2px 8px rgba(0,0,0,.35); padding:0; }
.geomarks { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; overflow:visible; }
.geomarks .gc { fill:#fff; stroke: var(--df-primary); stroke-width:1.5; }
.geomarks .gp circle { stroke:#fff; stroke-width:2; }
.geomarks .gp.pl circle { fill: var(--df-primary); }
.geomarks .gp.mp circle { fill:#E69500; }
.geomarks .gp text { fill:#fff; font:600 12px system-ui, sans-serif; text-anchor:middle; }
.geomarks .gl { stroke-width:3; stroke-dasharray:6 4; }
.geomarks .gl.pl { stroke: var(--df-primary); }
.geomarks .gl.mp { stroke:#E69500; }
.geomarks .gb { fill: rgba(255,255,255,.08); stroke:#fff; stroke-width:2.5; filter: drop-shadow(0 0 2px rgba(0,0,0,.6)); }
.geomarks .gb.on { stroke: var(--df-primary); stroke-dasharray:0; }
.geomarks .gbh { fill:#fff; stroke: var(--df-primary); stroke-width:2.5; }
.bmopts { display:flex; flex-direction:column; gap:8px; margin-top:4px; }
.bmdimv { color: var(--df-sec); font-weight:400; margin-left:6px; }
.pachoice.dis { opacity:.6; }
.geofl { position:absolute; display:flex; gap:8px; }
.geotl { top:12px; left:12px; flex-direction:column; align-items:flex-start; }
.geotr { top:12px; right:12px; flex-direction:column; align-items:center; background: var(--df-card); border-radius:12px; padding:4px; box-shadow:0 2px 10px rgba(0,0,0,.25); }
.geon { display:flex; flex-direction:column; align-items:center; line-height:1; padding:4px 0; color:#E53935; }
.geon b { color: var(--primary-text-color); font-size:13px; }
.geolocbtn { display:flex; align-items:center; gap:8px; padding:8px 12px; min-height:40px; border:0; border-radius:20px; background: var(--df-card); color:inherit; font:inherit; box-shadow:0 2px 10px rgba(0,0,0,.25); cursor:pointer; }
.geomenu { display:flex; flex-direction:column; gap:4px; width:min(320px, 80vw); padding:8px; border-radius:12px; background: var(--df-card); box-shadow:0 4px 16px rgba(0,0,0,.3); }
.geomenu > button { display:flex; align-items:center; gap:8px; padding:8px; min-height:36px; border:0; border-radius:8px; background:none; color:inherit; font:inherit; text-align:left; cursor:pointer; }
.geomenu > button:hover { background: var(--df-hover); }
.geocoord { display:flex; align-items:flex-end; gap:8px; }
.geocoord .f { flex:1; }
.geoscale { position:absolute; left:12px; bottom:128px; display:flex; flex-direction:column; gap:2px; font-size:12px; color:#222; text-shadow:0 0 3px #fff; pointer-events:none; }
.geoscale i { display:block; height:6px; border:2px solid #222; border-top:0; box-shadow:0 0 2px #fff; }
.geoattr { position:absolute; right:0; bottom:112px; padding:2px 6px; font-size:11px; background:rgba(255,255,255,.75); color:#333; }
.geomsg { position:absolute; top:64px; z-index:2; left:50%; transform:translateX(-50%); max-width:min(560px, 90%); padding:10px 14px; border-radius:10px; background: var(--df-card); border:1px solid var(--df-amber, #E69500); box-shadow:0 2px 10px rgba(0,0,0,.25); }
.geobar { position:absolute; left:50%; bottom:12px; transform:translateX(-50%); max-width:calc(100% - 24px); box-sizing:border-box; display:flex; align-items:center; gap:8px; padding:6px 10px; border-radius:14px; background: var(--df-card); box-shadow:0 4px 18px rgba(0,0,0,.3); cursor:default; white-space:nowrap; }
.geobar .seg { display:inline-flex; border:1px solid var(--df-div); border-radius:10px; overflow:hidden; }
.geobar .seg button, .geosrc button { border:0; padding:6px 12px; min-height:32px; background:none; color:inherit; font:inherit; cursor:pointer; }
.geobar .seg button.on, .geosrc button.on { background: var(--df-primary); color:#fff; }
.geosrc { display:inline-flex; border-radius:18px; overflow:hidden; background: var(--df-card); box-shadow:0 2px 10px rgba(0,0,0,.25); }
.geosep { width:1px; align-self:stretch; background: var(--df-div); margin:4px 2px; }
.btn.flat { border-color:transparent; background:none; }
.geoop { display:inline-flex; align-items:center; gap:8px; }
.geoop input { width:110px; }
.geolaywrap { position:relative; display:inline-flex; }
.geopop { position:absolute; z-index:3; padding:10px 12px; border-radius:12px; background: var(--df-card); box-shadow:0 6px 22px rgba(0,0,0,.35); white-space:normal; }
/* Layers opens above the True North pill, so the pill stays where it is */
.geolay { bottom:calc(100% + 74px); left:0; display:flex; flex-direction:column; gap:10px; min-width:230px; }
.geotl .geopop { position:static; }
.geonorth { position:absolute; left:50%; transform:translateX(-50%); display:flex; flex-direction:column; align-items:center; gap:8px; }
.geopill { display:inline-flex; align-items:center; gap:8px; padding:8px 14px; border:2px solid transparent; border-radius:20px; background: var(--df-card); color:inherit; font:inherit; box-shadow:0 2px 10px rgba(0,0,0,.3); cursor:pointer; white-space:nowrap; }
.geopill[aria-expanded="true"] { border-color: var(--df-primary); }
.geopilla { color: var(--df-primary); --mdc-icon-size:22px; }
.geonpop { position:static; display:flex; flex-direction:column; gap:8px; align-items:center; }
.geopoph { display:flex; align-items:center; justify-content:space-between; width:100%; gap:12px; }
.geonrow { display:flex; align-items:center; gap:8px; }
.geonin { display:inline-flex; align-items:center; gap:4px; }
.geonin input { width:84px; font-size:18px; font-weight:600; text-align:center; }
.geotoast { position:absolute; top:12px; left:50%; transform:translateX(-50%); max-width:min(640px, 70%); display:flex; align-items:flex-start; gap:8px; padding:10px 16px; border-radius:12px; background:rgba(20,28,40,.9); color:#fff; box-shadow:0 2px 10px rgba(0,0,0,.3); pointer-events:none; --mdc-icon-size:20px; }
.geotoast ha-icon { color:#43A047; }
.geo [hidden] { display:none !important; } /* a message with nothing to say is not drawn (its own display: flex would win) */
.geomarks .gkl { stroke:#fff; stroke-width:2; filter: drop-shadow(0 0 1px rgba(0,0,0,.6)); }
.geomarks .gkd { fill:#fff; stroke: var(--df-primary); stroke-width:2; }
.geoneed { display:flex; align-items:center; justify-content:center; cursor:default; }
.geocard { max-width:420px; padding:20px; border-radius:14px; background: var(--df-card); box-shadow:0 4px 18px rgba(0,0,0,.2); display:flex; flex-direction:column; gap:8px; --mdc-icon-size:28px; }
.geocard .acts { display:flex; justify-content:flex-end; gap:8px; }
.compass { width:150px; height:150px; flex:none; overflow:visible; stroke:none; fill:none; }
.compass .cr { fill: color-mix(in srgb, var(--df-primary) 6%, var(--df-card)); stroke: var(--df-div); stroke-width:1.5; }
.compass .ctk { stroke: var(--df-sec); stroke-width:1.5; opacity:.5; }
.compass .carw { cursor:pointer; }
.compass .carw .cb { fill: transparent; stroke:none; }
.compass .carw:hover .cb { fill: var(--df-hover); }
.compass .carw .ca { stroke: var(--df-sec); stroke-width:1.8; fill:none; stroke-linecap:round; stroke-linejoin:round; }
.compass { touch-action:none; cursor:grab; }
.compass .cpin { cursor:grab; }
.compass .cpin .cb { fill: var(--df-primary); }
.compass .cpin .ca { stroke:#fff; stroke-width:1.8; fill:none; stroke-linecap:round; stroke-linejoin:round; }
.compass .cn { fill: var(--df-primary); }
.compass .cs { fill: color-mix(in srgb, var(--df-sec) 45%, var(--df-card)); }
.compass .cc { fill: var(--df-card); stroke: var(--df-sec); stroke-width:1.5; }
.compass .ct { font: 600 10px system-ui, sans-serif; text-anchor:middle; dominant-baseline:central; fill: var(--df-sec); }
.compass .ct.n { fill:#E53935; font-size:11px; font-weight:700; }
.compass.unset .cn { fill: color-mix(in srgb, var(--df-sec) 45%, var(--df-card)); }
/* 0.14.9.10: frame */
.frlab { position:absolute; transform:translate(-50%,-50%); background: var(--df-primary); color:#fff; font-size:12px; font-weight:600; padding:2px 8px; border-radius:999px; pointer-events:none; z-index:3; white-space:nowrap; }
.frgrid { display:flex; gap:16px; align-items:center; }
.frins { flex:1; display:grid; grid-template-columns:repeat(4, 1fr); gap:8px; }
.frins input { width:100%; box-sizing:border-box; }
.frfoot { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; font-size:13px; }
.frfoot .chk { display:flex; align-items:center; gap:6px; }
/* 0.14.9.10: robot vacuums */
.rbtabs { width:fit-content; } /* 0.14.9.14: the steps' segmented look */
.rbmain { display:flex; gap:8px; }
.rbmain .btn, .rbtools .btn { --mdc-icon-size:18px; }
.rbaddw { position:relative; }
.rbaddl { position:absolute; left:0; top:calc(100% + 4px); z-index:5; min-width:240px; background: var(--df-card); border:1px solid var(--df-div); border-radius:12px; box-shadow:0 8px 24px rgba(0,0,0,.18); padding:4px; display:flex; flex-direction:column; }
.rbaddl .asrow { display:flex; align-items:center; gap:10px; padding:8px; border:0; background:transparent; border-radius:10px; font:inherit; cursor:pointer; text-align:left; color: var(--primary-text-color); }
.rbaddl .asrow:hover { background: var(--df-hover); }
.rbchip ha-icon { --mdc-icon-size:20px; color: var(--df-primary); }
.rbchip > span { display:flex; flex-direction:column; align-items:flex-start; gap:1px; }
.rbchip .stat { font-size:11px; gap:4px; } .rbchip .stat svg { width:13px; height:13px; stroke-width:2.2; }
.rbpic2 { display:flex; align-items:center; gap:12px; font-size:13px; color: var(--df-sec); }
.rbpic2 input { flex:1; }
.rbpace2 { display:flex; flex-direction:column; gap:4px; }
.rbpace2 .rbprow { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:6px 0; border-bottom:1px solid var(--df-div); }
.rbpace2 .rbprow.def { font-weight:600; }
.rbpace2 .rbpn { display:flex; align-items:center; gap:8px; --mdc-icon-size:18px; }
.rbpace2 select { font: inherit; font-size:13px; border:1px solid var(--df-div); border-radius:16px; padding:4px 10px; background: var(--df-card); color: var(--primary-text-color); }
`;

/** 0.8.2: Glue Rooms. Where two Room shapes overlap (open to each other), the facing edges are moved so the shapes
 *  meet on one line. Rules: only parallel edges facing each other and overlapping by at most 4 % of the plan width;
 *  an edge that the overlap covers (almost) completely moves onto the other Room's edge (a corridor meets the big
 *  Room's wall line, which itself stays where it is); when both edges are covered they meet in the middle.
 *  Gaps (walls) are never touched. Works in a square space (y scaled by the plan's height). Returns the new shapes
 *  and the number of edges moved. */
function glueShapes(shapes, ratio, tol = 4) {
  const ids = Object.keys(shapes).filter((k) => Array.isArray(shapes[k]) && shapes[k].length >= 3);
  const S = {};
  for (const k of ids) S[k] = shapes[k].map((p) => [p[0], p[1] / ratio, ...p.slice(2)]); // keeps an open-edge flag
  const area = (P) => P.reduce((a, p, i) => a + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0) / 2;
  const edge = (P, i) => {
    if (Number(P[i][3])) return null; // 0.15.2: a bent wall (usually an outside wall) is never glued or glued to
    const A = P[i];
    const B = P[(i + 1) % P.length];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 0.2) return null;
    const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const sgn = area(P) > 0 ? 1 : -1; // outward normal for this winding (y down)
    return { i, A, B, L, u, n: [u[1] * sgn, -u[0] * sgn] };
  };
  let moved = 0;
  const pairs = new Map(); // "a|b" → what happened
  const strips = []; // overlapping strips before gluing
  const lines = []; // where Rooms meet after gluing
  for (let p = 0; p < ids.length; p++) {
    for (let q = p + 1; q < ids.length; q++) {
      const PA = S[ids[p]];
      const PB = S[ids[q]];
      for (let i = 0; i < PA.length; i++) {
        for (let j = 0; j < PB.length; j++) {
          const a = edge(PA, i);
          const b = edge(PB, j);
          if (!a || !b) continue;
          if (Math.abs(a.u[0] * b.u[1] - a.u[1] * b.u[0]) > 0.03) continue; // not parallel
          if (a.n[0] * b.n[0] + a.n[1] * b.n[1] > -0.9) continue; // not facing each other
          const g = (a.A[0] - b.A[0]) * a.n[0] + (a.A[1] - b.A[1]) * a.n[1]; // > 0: overlap, < 0: gap
          if (g <= 0.01 || g > 25) continue;
          const t = (P) => P[0] * a.u[0] + P[1] * a.u[1];
          const [a0, a1] = [t(a.A), t(a.B)].sort((x, y) => x - y);
          const [b0, b1] = [t(b.A), t(b.B)].sort((x, y) => x - y);
          const ov = Math.min(a1, b1) - Math.max(a0, b0);
          if (ov <= 0.2) continue;
          const key = `${ids[p]}|${ids[q]}`;
          // A real overlap: the middle of the shared stretch of each edge lies inside the other Room.
          // (Edges far apart on opposite sides of two Rooms also face each other, but nothing overlaps there.)
          const mid = (Math.max(a0, b0) + Math.min(a1, b1)) / 2;
          const onA = [a.A[0] + a.u[0] * (mid - t(a.A)), a.A[1] + a.u[1] * (mid - t(a.A))];
          const onB = [b.A[0] + a.u[0] * (mid - t(b.A)), b.A[1] + a.u[1] * (mid - t(b.A))];
          const inside = (P, x, y) => {
            let c = false;
            for (let m = 0, n = P.length - 1; m < P.length; n = m++) {
              if (P[m][1] > y !== P[n][1] > y && x < ((P[n][0] - P[m][0]) * (y - P[m][1])) / (P[n][1] - P[m][1]) + P[m][0]) c = !c;
            }
            return c;
          };
          const eps = 0.05; // test just inside the edge
          if (!inside(PB, onA[0] - a.n[0] * eps, onA[1] - a.n[1] * eps) || !inside(PA, onB[0] - b.n[0] * eps, onB[1] - b.n[1] * eps)) continue;
          if (g > tol) continue; // a large overlap is left as it is
          // The overlapping strip (before gluing), for the highlight on the plan.
          const at = (E, sv) => [E.A[0] + a.u[0] * (sv - t(E.A)), E.A[1] + a.u[1] * (sv - t(E.A))];
          const s0 = Math.max(a0, b0);
          const s1 = Math.min(a1, b1);
          strips.push({ key, pts: [at(a, s0), at(a, s1), at(b, s1), at(b, s0)] });
          const ca = ov / a.L;
          const cb = ov / b.L;
          const shift = (P, e, d) => {
            for (const k of [e.i, (e.i + 1) % P.length]) P[k] = [P[k][0] - e.n[0] * d, P[k][1] - e.n[1] * d, ...P[k].slice(2)];
          };
          if (ca > 0.8 && cb > 0.8) {
            shift(PA, a, g / 2);
            shift(PB, b, g / 2);
            pairs.set(key, { a: ids[p], b: ids[q], how: "meet" });
          } else if (ca >= cb) {
            shift(PA, a, g);
            pairs.set(key, { a: ids[p], b: ids[q], how: "a" });
          } else {
            shift(PB, b, g);
            pairs.set(key, { a: ids[p], b: ids[q], how: "b" });
          }
          moved++;
          // Where the two Rooms meet now (after gluing): the shared stretch of the moved edges.
          const ea = edge(PA, i);
          if (ea) {
            const at2 = (sv) => [ea.A[0] + a.u[0] * (sv - t(ea.A)), ea.A[1] + a.u[1] * (sv - t(ea.A))];
            const pb = edge(PB, j);
            const g2 = pb ? (ea.A[0] - pb.A[0]) * a.n[0] + (ea.A[1] - pb.A[1]) * a.n[1] : 1;
            if (Math.abs(g2) < 0.05) lines.push([at2(s0), at2(s1)]);
          }
        }
      }
    }
  }
  const out = {};
  for (const k of ids) out[k] = S[k].map((p) => [+p[0].toFixed(3), +(p[1] * ratio).toFixed(3), ...p.slice(2)]);
  const back = (P) => P.map(([x, y]) => [+x.toFixed(3), +(y * ratio).toFixed(3)]);
  return { shapes: out, moved, pairs: [...pairs.values()], strips: strips.map((x) => ({ key: x.key, pts: back(x.pts) })), lines: lines.map(back) };
}

/** Is a point inside a polygon ([[x, y], …], % of the plan)? */
function ptInPoly(x, y, poly, ratio = 1) {
  poly = dfFlatShape(poly, ratio) || []; // 0.15.2: curved sides count as their arc
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 0.7.0: door, window or shutter, from the device class and the name. */
function guessOpenAs(eid, hass, name) {
  const st = eid && hass && hass.states[eid];
  const dc = (st && st.attributes.device_class) || "";
  const n = `${eid || ""} ${name || ""} ${eid ? entName({ states: { [eid]: st } }, eid) : ""}`.toLowerCase();
  if (/shutter|roller|blind|rolet|\brola|ρολ|jalous|persian|store|tapparell|persiana/.test(n)) return "shutter";
  if (String(eid || "").startsWith("cover.")) return ["door", "garage", "gate"].includes(dc) ? "door" : dc === "window" ? "window" : "shutter";
  if (["door", "garage_door"].includes(dc)) return "door";
  return "window";
}

/** 0.8.1: an entity's display name. HA 2026.11 plans to drop friendly_name: then device name + entity name from the
 *  registries (hass.devices / hass.entities), else the entity id. One place for every name on the card and in the Editor. */
function entName(hass, e) {
  const st = hass && hass.states && hass.states[e];
  const fn = st && st.attributes && st.attributes.friendly_name;
  if (fn) return fn;
  const re = hass && hass.entities && hass.entities[e];
  if (re) {
    const dv = re.device_id && hass.devices && hass.devices[re.device_id];
    const dn = dv && (dv.name_by_user || dv.name);
    const en = re.name || "";
    if (dn || en) return [dn, en].filter(Boolean).join(" ");
  }
  return e;
}

