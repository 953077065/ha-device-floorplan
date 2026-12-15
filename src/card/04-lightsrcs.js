Object.assign(DeviceFloorplanCard.prototype, {

  /** The lights on the plan with their shape source: one per item, or one per lamp of a bond set to "per lamp".
   *  { item, src, chosen, lights, on }. Shared by the light pools and the Christmas lights (0.13.2). */
  _lightSrcs(a) {
    const hass = this._hass;
    const res = [];
    for (const item of this._items(a)) {
      if (item.phantom) continue;
      // #84: lamps get a bulb by default; anything else with a light only when a shape was chosen.
      // test9: "Acts as" (Floorplan Editor) decides when set: a plug Home Assistant shows as a light is no lamp.
      const asK = ["light", "switch", "fan"].includes(item.as) ? item.as : null;
      const lamp = asK ? asK === "light" : item.group === "lights" || ((!item.group || item.standalone) && domainOf(item.main_entity || "") === "light");
      // 0.12.6: a bond can glow once for the whole bond (default) or once per lamp, each at its own place.
      const srcs = item.bond && item.lights === "lamp"
        ? (item.mlights || []).filter((m) => m.ent && domainOf(m.ent) === "light").map((m) => ({ light: m.light, lights: [m.ent] }))
        : [{ light: item.light, lights: null }];
      for (const src of srcs) {
        const chosen = src.light && src.light.type;
        // 0.15.11: a controller lights only what is chosen for it by hand, from its own main entity (a panel's screen);
        // its parts light only where they are placed (a part not placed shows no light).
        const ctl = !!item.controller && !item.bond;
        if ((ctl || !lamp) && (!chosen || src.light.type === "none")) continue;
        const pool = item.bond ? item.entities : (item.allEntities || item.entities || []).concat(item.main_entity ? [item.main_entity] : []);
        let lights = ctl ? [item.main_entity].filter((e) => e && ["light", "switch", "input_boolean"].includes(domainOf(e)))
          : src.lights || [...new Set(pool)].filter((e) => e && (domainOf(e) === "light" || (item.as === "light" && e === item.main_entity)));
        // 0.13.2: a light shape on a smart plug (Category: Lights) follows the plug (its main entity).
        if (!lights.length && chosen && chosen !== "none" && item.main_entity && ["switch", "input_boolean"].includes(domainOf(item.main_entity))) lights = [item.main_entity];
        if (!lights.length) continue;
        const on = lights.map((e) => hass.states[e]).filter((s) => s && s.state === "on");
        res.push({ item, src, chosen, lights, on });
      }
    }
    return res;
  },

  /** 0.13.2: Christmas lights (Live, Lights): bulbs lit with their effect while the light or plug is on; when off,
   *  dark bulbs, or nothing when its marker is set to hide when off (Edit markers, "When it is off"). */
  _xmasHtml(a) {
    const ov = this._overlay;
    if (ov !== "live" && ov !== "lights") return "";
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shapes = Object.fromEntries(Object.entries(a.areas || {}).filter(([, v]) => v && v.shape).map(([k, v]) => [k, v.shape]));
    let body = "";
    let xi = 0;
    for (const { item, src, chosen, on } of this._lightSrcs(a)) {
      if (chosen !== "xmas" || this._hidden(item, ov)) continue;
      const lit = on.length > 0;
      // Off: the marker's "When it is off" (else the card's Live setting): hidden = no bulbs, faint / shown = dark bulbs.
      if (!lit && (this._per(item, "live").off || (this._config.live || {}).show_off || "hidden") === "hidden") continue;
      const L = src.light;
      const sh = { ...L, x: Number.isFinite(L.cx) ? L.cx : item.x, y: Number.isFinite(L.cy) ? L.cy : item.y };
      body += xmasSvg(sh, ratio, { on: lit, own: lit ? bulbRgb(on[0].attributes || {}, L.color) : null, still, rooms: xmasRooms(shapes, sh), realW: a.real_width_m, pxw: (this._boxW || 0) / 100, id: `c${xi++}` });
    }
    if (!body) return "";
    return `<svg class="air xmas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><style>${XMAS_CSS}</style>${body}</svg>`;
  },

  /** Lights that are on, as glowing pools from their shape in the Editor (default: a bulb). */
  _pools(a) {
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    const out = [];
    for (const { item, src, chosen, lights, on } of this._lightSrcs(a)) {
      {
      if (!on.length) continue;
      const shape = chosen ? { ...defaultShape(src.light.type, a.real_width_m), ...src.light } : defaultShape("bulb", a.real_width_m);
      if (["none", "screen", "drum", "line"].includes(shape.type)) continue;
      // 0.12.6: a light shape can have its own centre (dragged away from the marker), else the marker's place.
      const cx = Number.isFinite(shape.cx) ? shape.cx : item.x;
      const cy = Number.isFinite(shape.cy) ? shape.cy : item.y;
      const bs = on.map((s) => (s.attributes.brightness != null ? Number(s.attributes.brightness) / 255 : 1));
      const b = Math.max(0.2, Math.min(1, bs.reduce((x, y) => x + y, 0) / bs.length)) * (0.6 + (0.4 * on.length) / lights.length);
      // #111: the light stays inside its room's shape.
      const devs = a.devices || {};
      const aid = item.area_id || (item.of && devs[item.of] && devs[item.of].area_id) || (item.members && (devs[item.members[0]] || {}).area_id) || null;
      const areas = a.areas || {};
      const polyArea = (P) => Math.abs(P.reduce((t, p, i) => t + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0)) / 2;
      const under = Object.keys(areas).filter((k) => areas[k].shape && inPoly(cx, cy, areas[k].shape)).sort((x, y) => polyArea(areas[x].shape) - polyArea(areas[y].shape))[0] || null;
      // 0.7.4: a split spot (a relay's light placed where it acts) glows in the room it sits in,
      // not in its device's area (an NSPanel in the corridor switching the WC light).
      let start = item.of && !item.area_id && under ? under : aid && areas[aid] && areas[aid].shape ? aid : null;
      if (!start) start = under;
      if (!this._groups || this._groups.a !== a) this._groups = { a, by: {} };
      if (start && !(start in this._groups.by)) this._groups.by[start] = shapeGroup(areas, start, roomLinks(a));
      // 0.13.3: Christmas lights glow as one soft halo around the string (their bulbs are drawn on top, crisp).
      if (shape.type === "xmas") continue; // 0.13.6: Christmas lights draw their halo with their bulbs (animated)
      const ell = shapeEllipses(cx, cy, shape, ratio);
      // 0.15.10: one light for every lamp: once the plan has walls (kept by the Editor), the walls stop it, with or
      // without room shapes. A plan without walls yet keeps the light it had (cut to its room's shape, or free).
      const lw = this._lightWalls(a).light;
      const reach = lw ? wallSight(lw, cx, cy, ell, this._lightPass(a)) : null;
      out.push({ rgb: bulbRgb(on[0].attributes || {}, src.light && src.light.color), b, ell, ratio, shapes: !reach && start ? this._groups.by[start] : null, reach });
      }
    }
    return out;
  },

  /** Lighting boundaries (John 15 Dec): the walls the light meets, and the walls the night leaves out.
   *  walls (and every plan without the setting): the detected walls, as before. With room shapes:
   *  auto: inside a room shape its outline is the wall (a detected wall in the middle of the room is furniture), the
   *        detected walls everywhere else; both: the detected walls and the outlines.
   *  Outlines stop where they lie inside another room (overlapping rooms are one space) and at the open joints
   *  between connected rooms; doors, windows and passages let the light through as before (_lightPass).
   *  No room shapes: the detected walls. One mask per walls, shapes and choice, kept. */
  _lightWalls(a) {
    // 0.16.1: the clean walls (Re-Shape 1.3) when the plan has them; look = where the night shows the walls
    // LB-2 (John 15 Dec 15:52): Automatic or Walls and room shapes; no setting, or "walls" (0.16.1 test builds): Automatic
    const lb = a.light_bounds === "both" ? "both" : "auto", cw = this._cleanWalls(a), wl = cw.wl, look = cw.look;
    const areas = a.areas || {}, ids = Object.keys(areas).filter((k) => Array.isArray(areas[k].shape) && areas[k].shape.length >= 3);
    if (!ids.length) return { light: wl, night: wl, look }; // no room shapes: the detected walls
    const key = `${lb}|${wl ? wl.d.length + wl.d.slice(0, 32) : "-"}|${ids.map((k) => `${k}:${areas[k].shape.join(";")}`).join("|")}|${JSON.stringify(a.links || [])}`;
    if (this._lwC && this._lwC.key === key) return this._lwC.v;
    const base = wl ? wallMask(wl) : null;
    const w = base ? base.w : 400, h = base ? base.h : Math.max(40, Math.round((400 * (a.image_height || 250)) / (a.image_width || 400)));
    const P = ids.map((k) => areas[k].shape.map((q) => [(q[0] / 100) * w, (q[1] / 100) * h]));
    const inside = (x, y, skip) => P.some((Q, i) => i !== skip && inPoly((x / w) * 100, (y / h) * 100, ids[i] && areas[ids[i]].shape));
    const edgeNear = (Q, x, y, r) => Q.some(([ax, ay], e) => { const [bx, by] = Q[(e + 1) % Q.length], dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - u * dx, y - ay - u * dy) <= r; });
    const fill = (Q, m, v) => { // a polygon's cells to v (scanlines, by cell centres)
      const ys = Q.map((q) => q[1]);
      for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(h - 1, Math.ceil(Math.max(...ys))); y++) {
        const cy = y + 0.5, xs = [];
        for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const [xi, yi] = Q[i], [xj, yj] = Q[j]; if ((yi > cy) !== (yj > cy)) xs.push(xi + ((cy - yi) * (xj - xi)) / (yj - yi)); }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(w - 1, Math.floor(xs[k + 1] - 0.5)); x++) m[y * w + x] = v;
      }
    };
    // a shared edge (glued rooms meet on one line): open floor unless the picture has a wall along it there (two rooms
    // both drawn into the middle of the wall between them stay apart)
    const wallNear = (x, y, r) => { if (!base) return false; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = Math.floor(x + dx), Y = Math.floor(y + dy); if (X >= 0 && Y >= 0 && X < w && Y < h && base.m[Y * w + X]) return true; } return false; };
    const shared = (x, y, me) => P.some((Q, j) => j !== me && edgeNear(Q, x, y, 1)) && !wallNear(x, y, 2);
    const night = base ? base.m.slice() : new Uint8Array(w * h);
    // inside a room shape no detected wall: furniture stays dark at night too, right up to the shape's edge (John 15 Dec)
    if (lb === "auto") for (const Q of P) fill(Q, night, 0);
    const light = night.slice();
    const lightNear = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = Math.floor(x + dx), Y = Math.floor(y + dy); if (X >= 0 && Y >= 0 && X < w && Y < h && night[Y * w + X]) return true; } return false; };
    // OF-4 (John 15 Dec 14:53-14:57): a room's edge stops the light where a wall runs along it, as the detected walls
    // do. Doorways and open floor let it through (a closed door with a sensor stops it: _lightPass). One addition: a
    // stretch with no wall read, longer than a doorway, with another room's shape just across it (the wall between two
    // rooms the reading missed) stops it too.
    const mpc = Number(a.metres_per_px_x) > 0 ? (Number(a.metres_per_px_x) * (a.image_width || w)) / w : 0; // metres per cell
    const gap = mpc ? 1.3 / mpc : Math.max(4, 6 * (cw.t || 2)); // the widest doorway, in cells
    const reach = Math.max(3, Math.round(2.5 * (cw.t || 2)));
    // nx, ny: the edge's normal; the side away from the room is probed for another room's shape
    const facing = (i, x, y, nx, ny) => {
      const out = inPoly(((x + nx) / w) * 100, ((y + ny) / h) * 100, ids[i] && areas[ids[i]].shape) ? -1 : 1;
      for (let k = 1; k <= reach; k++) if (inside(x + out * nx * k, y + out * ny * k, i)) return true;
      return false;
    };
    // the outlines, two cells wide so no ray slips through a corner
    P.forEach((Q, i) => {
      for (let e = 0; e < Q.length; e++) {
        const [ax, ay] = Q[e], [bx, by] = Q[(e + 1) % Q.length], L = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / L, ny = -(bx - ax) / L, S = [];
        for (let t = 0; t <= L; t += 0.5) {
          const x = ax + ((bx - ax) * t) / L, y = ay + ((by - ay) * t) / L;
          S.push(inside(x, y, i) || shared(x, y, i) ? null : [x, y, wallNear(x, y, 2)]);
        }
        // a stretch with no wall along it: a doorway or open floor (open); longer than a doorway and facing another
        // room's shape: a wall the reading missed (closed where it faces it)
        for (let k = 0; k < S.length; ) {
          if (!S[k] || S[k][2]) { k++; continue; }
          let j = k;
          while (j < S.length && S[j] && !S[j][2]) j++;
          const long = (j - k) * 0.5 > gap;
          for (let q = k; q < j; q++) S[q][3] = long && facing(i, S[q][0], S[q][1], nx, ny);
          k = j;
        }
        // OF-5 (John 15 Dec 14:53): where a wall runs along the edge, the wall itself stops the light: the edge is drawn
        // only where that wall was left out (it lies inside a room shape: Automatic), so doorways keep their full width
        // and no line runs inside the rooms along their walls
        for (const v of S) if (v && v[2]) v[3] = !lightNear(v[0], v[1], 2);
        for (const v of S) {
          if (!v || !v[3]) continue;
          const [x, y] = v;
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const X = Math.floor(x - 0.5) + dx, Y = Math.floor(y - 0.5) + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) light[Y * w + X] = 1; }
        }
      }
    });
    // the open joints between connected rooms (the read links: an opening through the wall)
    const RL = roomLinks(a);
    for (const [i, j, js] of RL.all()) if (RL.w(i, j) === 1) for (const B of js) fill(B.map((q) => [(q[0] / 100) * w, (q[1] / 100) * h]), light, 0);
    const v = { light: { w, h, d: `lb:${key.length}:${this._lwN = (this._lwN || 0) + 1}`, M: { w, h, m: light } }, night: wl ? { w, h, d: `lbn:${key.length}:${this._lwN}`, M: { w, h, m: night } } : null, look };
    this._lwC = { key, v };
    return v;
  },

  /** LI-1 (John 12 Dec 03:41-03:44): the openings light passes through: windows and glass doors, and any door, gate or
   *  garage door while open (its sensors, as the card draws it); with the rooms' shapes, so it only goes into a room
   *  defined on the other side. A closed solid door, gate or garage door stops it, also where the picture draws its
   *  doorway open. Null when there is none (the light stops at the picture's walls, as before). */
  _lightPass(a) {
    const pass = [], block = [], lb = a.light_bounds === "both" ? "both" : "auto";
    for (const o of this._opList(a)) {
      // a passage is open floor in the picture; with room shapes as boundaries it is the way into the next room
      if (o.k === "passage") { pass.push(o); continue; }
      const st = this._opState(o, null), open = (st.open || []).some(Boolean);
      if (o.k === "window" || (o.k === "door" && o.mt === "glass") || open) pass.push(o);
      else if (!st.unk) block.push(o); // a closed solid door, gate or garage door: its doorway stops the light
    }
    // the windows and glass doors set up without a device (not drawn) let light through too
    const extra = Array.isArray(a.light_ops) ? a.light_ops : [];
    if (!pass.length && !block.length && !extra.length) return null;
    const rooms = Object.values(a.areas || {}).map((x) => x.shape).filter((P) => Array.isArray(P) && P.length >= 3);
    const seg = (o) => ({ x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, t: Number((o.dr || {}).wt) || 1.2 });
    const key = `${lb}|${pass.map((o) => o.id).join(",")}|${block.map((o) => o.id).join(",")}|${extra.length}`;
    const ops = rooms.length ? [...pass.map(seg), ...extra.map((o) => ({ x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, t: Number(o.t) || 1.2 }))] : [];
    if (!this._lpC || this._lpC.key !== key || this._lpC.a !== a) this._lpC = { key, a, v: { key, rooms, ops, block: block.map(seg) } };
    return this._lpC.v;
  },

  /** 0.7.4: an appliance with a drum or line drawn in the Editor: its type and readings (null = not one). */
  _applOf(item) {
    if (!item || item.phantom || !item.light || !["drum", "line"].includes(item.light.type)) return null;
    return this._applModel(item);
  },

  /** 0.13.9.18: the appliance type set in the Floorplan Editor (the device's or a bond member's), else null. */
  _applKind(item) {
    if (!item) return null;
    const devs = (this._a && this._a.devices) || {};
    if (APPL_KINDS.includes(item.appliance)) return item.appliance;
    const m = (item.members || []).map((x) => (devs[x] || {}).appliance).find((v) => APPL_KINDS.includes(v));
    if (m) return m;
    return APPL_TYPES.includes(item.as) ? item.as : (item.members || []).map((x) => (devs[x] || {}).as).find((v) => APPL_TYPES.includes(v)) || null;
  },

  /** 0.15 #19: is this open door / window / shutter an alert right now? Card editor → Security → "Open doors and
   *  windows are an alert": Always (default) / At night / Between two times. Outside that time a door or window
   *  is still an alert when nobody is home, and anything is when the alarm is armed; a shutter only then. */
  _openAlert(eid, item) {
    const sec = this._config.security || {};
    const mode = sec.open_alert || "always";
    if (mode === "always") return true;
    const hass = this._hass;
    if (!this._oaC || this._oaC.h !== hass.states) {
      const keys = Object.keys(hass.states);
      const persons = keys.filter((e) => e.startsWith("person."));
      this._oaC = {
        h: hass.states,
        armed: keys.some((e) => e.startsWith("alarm_control_panel.") && /^(armed|triggered|arming|pending)/.test(hass.states[e].state)),
        away: persons.length > 0 && persons.every((e) => hass.states[e].state !== "home"),
      };
    }
    if (this._oaC.armed) return true;
    let inTime;
    if (mode === "night") inTime = (hass.states["sun.sun"] || {}).state === "below_horizon";
    else {
      const mins = (t) => (/^\d{1,2}:\d{2}/.test(String(t || "")) ? Number(String(t).slice(0, 2).replace(":", "")) * 60 + Number(String(t).split(":")[1]) : null);
      const a = mins(sec.open_from);
      const b = mins(sec.open_to);
      const d = new Date(this._now());
      const n = d.getHours() * 60 + d.getMinutes();
      inTime = a == null || b == null ? true : a <= b ? n >= a && n < b : n >= a || n < b;
    }
    if (inTime) return true;
    if (guessOpenAs(eid, hass, item && item.name, item && item.as) === "shutter") return false;
    return this._oaC.away;
  },

  /** 0.15 #4: a robot vacuum or lawn mower (its vacuum / lawn_mower entity) is an appliance without any setup. */
  _robotKind(item) {
    const ents = [item && item.main_entity, ...((item && (item.allEntities || item.entities)) || [])];
    return ents.some((e) => e && domainOf(e) === "vacuum") ? "vacuum" : ents.some((e) => e && domainOf(e) === "lawn_mower") ? "mower" : null;
  },

  /** 0.13.9.18: any appliance (type set, category Appliances or a drum / line): its type and readings. */
  _applModel(item) {
    if (!item || item.phantom) return null;
    const hass = this._hass;
    const ents = [...new Set([...(item.bond ? item.entities || [] : [...(item.allEntities || item.entities || []), item.main_entity]), ...(item.allEntities || [])])].filter((e) => e && hass.states[e]);
    const drum = item.light && ["drum", "line"].includes(item.light.type);
    const type = this._applKind(item) || this._robotKind(item) || applGuess(`${item.name} ${ents.join(" ")}`) || (drum ? (item.light.type === "line" ? "dishwasher" : "washer") : "other");
    const dc = (e) => (hass.states[e].attributes || {}).device_class;
    const status = ents.find((e) => domainOf(e) === "sensor" && !num(hass.states[e].state) && dc(e) !== "timestamp" && /(run_state|operation_state|current_status|program_phase|program_progress_status|machine_state|status|_state)$/.test(e))
      || ents.find((e) => domainOf(e) === "sensor" && /run_state|operation_state|current_status/.test(e))
      || ents.find((e) => ["vacuum", "lawn_mower"].includes(domainOf(e))); // 0.15 #4: a robot's own state (cleaning, returning, docked…)
    const remaining = ents.find((e) => domainOf(e) === "sensor" && /remain|time_left|finish_time|end_time/.test(e));
    const running = ents.find((e) => domainOf(e) === "binary_sensor" && (dc(e) === "running" || /running/.test(e)));
    const power = ents.find((e) => domainOf(e) === "sensor" && dc(e) === "power");
    const door = ents.find((e) => domainOf(e) === "binary_sensor" && ["door", "opening"].includes(dc(e)));
    const plug = ents.find((e) => domainOf(e) === "switch");
    // 0.8.2: a progress sensor in % (Midea, SmartThings washers and dryers since HA 2026.11).
    const progress = ents.find((e) => domainOf(e) === "sensor" && /progress/.test(e) && (hass.states[e].attributes || {}).unit_of_measurement === "%");
    // 0.13.9.18: the program / cycle (a select or a text sensor named so) and an energy meter, for the details.
    const program = ents.find((e) => ["select", "sensor"].includes(domainOf(e)) && !num(hass.states[e].state) && /program|cycle|mode_select|selected_program|course/.test(e));
    const energy = ents.find((e) => domainOf(e) === "sensor" && dc(e) === "energy");
    return { item, type, status, remaining, running, power, door, plug, progress, program, energy, ents };
  },

  /** Current state of an appliance: phase, colour, label and the rows for its panel. */
  _applState(ap) {
    const hass = this._hass;
    const S = (e) => (e ? hass.states[e] : null);
    const deadStatus = ap.status && !live(S(ap.status));
    const deadPlug = (ap.plug && !live(S(ap.plug))) || (ap.power && !live(S(ap.power)));
    let phase = null;
    if (ap.status && !deadStatus) phase = applPhase(S(ap.status).state);
    if (!phase || phase === "run") {
      if (ap.running && live(S(ap.running)) && !deadPlug) phase = S(ap.running).state === "on" ? (phase || (ap.type === "dryer" ? "heat" : "run")) : phase === "run" ? "run" : "idle";
      else if (!ap.running && ap.power && live(S(ap.power))) phase = Number(S(ap.power).state) > 3 ? phase || (ap.type === "dryer" ? "heat" : "run") : phase || "idle";
    }
    const unav = (ap.status ? deadStatus : true) && (deadPlug || (!ap.running && !ap.power));
    if (unav && !(ap.status && !deadStatus)) phase = "unavailable";
    // 0.13.9.18: an appliance with no status / running / power reading (a coffee machine on a switch, a purifier):
    // its own on / off says it.
    if (!ap.status && !ap.running && !ap.power) {
      const own = S(ap.plug) || S(ap.item.main_entity);
      phase = !own || !live(own) ? "unavailable" : ["on", "running", "printing", "heating", "cleaning", "brewing"].includes(own.state) ? "run" : "idle";
    }
    phase = phase || "idle";
    const key = ap.item.id;
    // Finished: a cycle that was running and stopped keeps a check until the door opens or you tap "Unloaded".
    if (!this._applDone) this._applLoad();
    this._applDone = this._applDone || {};
    this._applPrev = this._applPrev || {};
    const active = ["water", "spin", "heat", "run", "attention"].includes(phase);
    const prev = this._applPrev[key];
    // 0.8.1: when it finished (older saves: true = now), so "Done" clears by itself after 30 min (setting).
    // 0.15: a robot back at its dock has nothing to unload: no "Finished" check for vacuums and mowers.
    if (!["vacuum", "mower"].includes(ap.type) && (phase === "done" || (prev && prev !== "idle" && prev !== "done" && prev !== "unavailable" && phase === "idle"))) {
      if (typeof this._applDone[key] !== "number") {
        // 0.14.9.42: a time inside a restart is the restart's, not the finish: it finished by the time HA was back.
        const w = phase === "done" && S(ap.status) ? dfInRestart(this._hass, S(ap.status).last_changed) : null;
        this._applDone[key] = w ? Math.min(this._now(), w.started || w.start) : phase === "done" && S(ap.status) ? Math.min(this._now(), new Date(S(ap.status).last_changed).getTime() || this._now()) : this._now();
      }
    }
    if (active) delete this._applDone[key];
    if (ap.door && S(ap.door) && S(ap.door).state === "on" && !active) delete this._applDone[key];
    // 0.7.5: when the phase last changed (the status pill shows for a few minutes after that).
    this._applChg = this._applChg || {};
    if (prev === undefined) {
      const since = [S(ap.running), S(ap.status)].find((x) => x && live(x));
      this._applChg[key] = since && !dfInRestart(this._hass, since.last_changed) ? new Date(since.last_changed).getTime() : 0;
    } else if (prev !== phase) this._applChg[key] = this._now();
    this._applPrev[key] = phase;
    this._applSave();
    const doneFor = this._per(ap.item, "live").done_for || "30";
    let doneLeft = 0;
    if (this._applDone[key] && doneFor !== "unloaded") {
      doneLeft = Number(this._applDone[key]) + Number(doneFor) * 60000 - this._now();
      if (doneLeft <= 0 && (phase === "done" || phase === "idle")) {
        phase = "idle"; // cleared by time; the record stays until the next cycle so it doesn't come back
        doneLeft = 0;
      }
    }
    if (phase === "idle" && this._applDone[key] && (doneFor === "unloaded" || doneLeft > 0)) phase = "done";
    // Time: a finish timestamp becomes a countdown, minutes stay minutes; else time since it started.
    let time = "";
    let tshort = "";
    const rem = S(ap.remaining);
    if (active && rem && live(rem)) {
      const v = rem.state;
      let min = null;
      if ((rem.attributes || {}).device_class === "timestamp" || /^\d{4}-\d{2}-\d{2}T/.test(v)) min = Math.round((new Date(v).getTime() - this._now()) / 60000);
      else if (/^\d+:\d{2}(:\d{2})?$/.test(v)) {
        const [h, m] = v.split(":").map(Number);
        min = h * 60 + m;
      } else if (num(v)) min = Math.round(Number(v) * ((rem.attributes || {}).unit_of_measurement === "h" ? 60 : (rem.attributes || {}).unit_of_measurement === "s" ? 1 / 60 : 1));
      if (min != null && min >= 0) [time, tshort] = dfApplDur(min, "left");
    }
    const pr = S(ap.progress);
    if (active && !time && pr && live(pr) && num(pr.state)) time = tshort = dfT("appl.pct_done", { n: Math.round(Number(pr.state)) });
    if (active && !time) {
      const since = [S(ap.running), S(ap.status)].find((x) => x && live(x));
      // 0.15.2: when it really started, from the history (a restart or a reconnect is not a start); until
      // the history has answered, a start inside a restart says "since HA restarted" as before.
      const t0 = since ? dfRunStart(this._hass, since, since === S(ap.running) ? (v) => v === "on" : (v) => ["water", "spin", "heat", "run", "attention"].includes(applPhase(v))) : null;
      const w = since && !t0 ? dfInRestart(this._hass, since.last_changed) : null;
      if (since && w) time = tshort = dfT("appl.since_restart");
      else if (since) {
        const n = Math.max(0, Math.round((this._now() - (t0 || new Date(since.last_changed).getTime())) / 60000));
        [time, tshort] = dfApplDur(n, "elapsed");
      }
    }
    const pretty = (t) => String(t).replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
    const said = (s) => (this._hass.formatEntityState ? this._hass.formatEntityState(s) : pretty(s.state)); // 0.14 L1: HA's own translated state
    const word = phase === "unavailable" ? dfT("appl.unavailable") : phase === "done" ? dfT("appl.finished") : phase === "attention" ? (ap.door && S(ap.door) && S(ap.door).state === "on" ? dfT("appl.door_open") : dfT("appl.paused")) : phase === "error" ? dfT("appl.error") : phase === "idle" ? dfT("appl.idle")
      : ap.status && !deadStatus ? said(S(ap.status)) : ap.type === "dryer" ? dfT("appl.drying") : ["coffee", "printer", "oven"].includes(ap.type) ? dfT(`appl.run_${ap.type}`) : dfT("appl.running");
    const w = ap.power && live(S(ap.power)) ? `${Math.round(Number(S(ap.power).state))} W` : "";
    const col = APPL_COL[phase] || (phase === "run" ? (ap.type === "dryer" ? APPL_COL.heat : APPL_COL.water) : null);
    return { phase, col, word, time, tshort, w, active, chg: this._applChg[key] || 0, doneLeft: phase === "done" ? doneLeft : 0 };
  },

  /** Live: appliances glow on their drum (front view) or along their line (seen from above) while they work;
   *  close ones share one label; tap opens a small panel (information, never the plug). */
  _applHtml(a) {
    this._appls = [];
    if (this._overlay !== "live") return "";
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let html = "";
    const shown = [];
    for (const item of this._items(a)) {
      if (this._hidden(item, "live")) continue;
      const ap = this._applOf(item);
      if (!ap) continue;
      const st = this._applState(ap);
      this._appls.push({ ap, st });
      const tipA = cesc(this._applTip({ ap, st }));
      if (st.phase === "idle" && !(this._pick && this._selId === item.id)) continue;
      const L = item.light;
      const c = st.col || "150,150,150";
      const cls = `appl ${st.phase} ${still ? "still" : ""}`;
      if (L.type === "drum") {
        const r = Number(L.r) || 1.5;
        html += `<div class="${cls} drum" style="left:${item.x}%;top:${item.y}%;width:${(r * 2).toFixed(2)}%;--ac:${c}" data-appl="${cesc(item.id)}" aria-label="${tipA}"><i></i></div>`;
        shown.push({ id: item.id, x: item.x, y: item.y - r * ratio - 1, st, ap });
      } else {
        const x1 = L.x1 ?? item.x - 3;
        const y1 = L.y1 ?? item.y;
        const x2 = L.x2 ?? item.x + 3;
        const y2 = L.y2 ?? item.y;
        const len = Math.hypot(x2 - x1, (y2 - y1) / ratio);
        const ang = (Math.atan2((y2 - y1) / ratio, x2 - x1) * 180) / Math.PI;
        html += `<div class="${cls} aline" style="left:${x1}%;top:${y1}%;width:${len.toFixed(3)}%;transform:translateY(-50%) rotate(${ang.toFixed(2)}deg);--ac:${c}" data-appl="${cesc(item.id)}" aria-label="${tipA}"></div>`;
        shown.push({ id: item.id, x: (x1 + x2) / 2, y: Math.min(y1, y2) - 2.5, st, ap });
      }
    }
    // 0.7.5: a status pill shows for ~3 min after a change; one that needs you (finished, paused, error) stays
    // until it's resolved. Per marker in Live: automatic / always / never.
    const PILL_MS = 180000;
    let next = 0;
    const pillOf = (o) => {
      const mode = this._per(o.ap.item, "live").pill || "";
      if (this._pick && this._selId === o.ap.item.id) return true; // Edit markers: always while selected
      if (mode === "never") return false;
      if (o.st.doneLeft > 0) next = next ? Math.min(next, o.st.doneLeft) : o.st.doneLeft; // redraw when "Done" clears
      if (["done", "attention", "error"].includes(o.st.phase) || mode === "always") return true;
      const left = o.st.chg + PILL_MS - this._now();
      if (left > 0) next = next ? Math.min(next, left) : left;
      return left > 0;
    };
    const labelled = shown.filter(pillOf);
    clearTimeout(this._applT);
    if (next) this._applT = setTimeout(() => this._update(true), next + 500);
    // One label per group of appliances that sit close together.
    const used = new Set();
    for (const s0 of labelled) {
      if (used.has(s0.id)) continue;
      const grp = labelled.filter((o) => !used.has(o.id) && Math.hypot(o.x - s0.x, (o.y - s0.y) / ratio) < 9);
      grp.forEach((o) => used.add(o.id));
      const x = grp.reduce((t, o) => t + o.x, 0) / grp.length;
      const y = Math.min(...grp.map((o) => o.y));
      const att = grp.some((o) => ["done", "attention", "error"].includes(o.st.phase));
      const rows = grp.map((o) => `<span class="ar"><i style="background:rgb(${o.st.col || "150,150,150"})"></i>${o.st.phase === "done" ? dfT("appl.done_unload") : `${cesc(this._applWord(o))}${o.st.tshort ? ` · ${cesc(o.st.tshort)}` : ""}`}</span>`).join("");
      const anc = grp.map((o) => `${o.x},${o.y},${o.st.col || "150,150,150"}`).join(";");
      html += `<button class="applbl ${att ? "att" : ""}" style="left:${x}%;top:${y}%" data-ymin="${y}" data-ymax="${Math.max(...grp.map((o) => o.y))}" data-anc="${anc}" data-appl="${cesc(grp.map((o) => o.id).join(","))}" aria-label="${cesc(grp.map((o) => this._applTip(o)).join(", "))}">${rows}</button>`;
    }
    return html;
  },

  /** 0.8.1: "name · state · time" for the hover label, like the info card's headline. */
  _applTip(o) {
    const t = o.st.tshort || "";
    return [this._dev(o.ap.item.id).name || o.ap.item.name, o.st.phase === "done" ? dfT("appl.finished") : this._applWord(o), t].filter(Boolean).join(" · ");
  },

  /** The appliance's word on its label: the leading entity chosen in Edit markers, else its status. */
  _applWord(o) {
    const l = this._per(o.ap.item, "live").lead;
    return l && this._hass.states[l] ? this._fmt(l) : o.st.word;
  },

  /** 0.7.4: a TV that is on lights the room from its screen: a soft, slowly changing glow (Live, Lights). */
  _tvHtml(a) {
    const ov = this._overlay;
    if (ov !== "live" && ov !== "lights") return "";
    const hass = this._hass;
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    const areas = a.areas || {};
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const night = (this._ns && this._ns.f) || 0;
    let defs = "";
    let body = "";
    let n = 0;
    for (const item of this._items(a)) {
      if (item.phantom || item.bond || this._hidden(item, ov)) continue;
      const mp = [item.main_entity, ...(item.entities || [])].find((e) => e && domainOf(e) === "media_player" && hass.states[e]);
      const st = mp && hass.states[mp];
      // A TV glows by default; anything else only when set to Screen in the Editor.
      if (item.light ? item.light.type !== "screen" : !(st && st.attributes.device_class === "tv")) continue;
      if (!st || !live(st)) continue;
      const level = ["on", "playing"].includes(st.state) ? 1 : st.state === "paused" ? 0.45 : ["idle", "standby", "buffering"].includes(st.state) ? 0.25 : 0;
      if (!level) continue;
      const L = { ...defaultShape("screen", a.real_width_m), ...(item.light || {}) };
      // The screen is its own line (both ends set in the Editor); older settings start at the marker.
      const x1 = L.x1 ?? (L.x2 != null ? item.x : item.x - 3);
      const y1 = L.y1 ?? item.y;
      const x2 = L.x2 ?? item.x + 3;
      const y2 = L.y2 ?? item.y;
      const anc = item.area_id && areas[item.area_id];
      const g = screenPoly(x1, y1, x2, y2, Number(L.r) || 10, L.a, ratio, anc ? anc.x : 50, anc ? anc.y : 50);
      const under = Object.keys(areas).find((k) => areas[k].shape && inPoly((x1 + x2) / 2, (y1 + y2) / 2, areas[k].shape)) || null;
      const start = item.area_id && areas[item.area_id] && areas[item.area_id].shape ? item.area_id : under;
      const group = start ? shapeGroup(areas, start) : null;
      const i = n++;
      if (group) defs += `<clipPath id="tvc${i}">${group.map((sh) => `<polygon points="${sh.map((q) => `${q[0]},${q[1]}`).join(" ")}"/>`).join("")}</clipPath>`;
      const op = (0.5 + 0.35 * night) * level;
      const anim = !still && level === 1;
      const col = anim ? `<animate attributeName="stop-color" values="#a9c8ff;#eef4ff;#b7a8ff;#8fd8ff;#ffe0b8;#a9c8ff" dur="11s" repeatCount="indefinite"/>` : "";
      defs += `<linearGradient id="tvg${i}" gradientUnits="userSpaceOnUse" x1="${g.from[0]}" y1="${g.from[1]}" x2="${g.to[0]}" y2="${g.to[1]}"><stop offset="0" stop-color="#cfe0ff" stop-opacity="${op.toFixed(2)}">${col}</stop><stop offset=".55" stop-color="#cfe0ff" stop-opacity="${(op * 0.35).toFixed(2)}">${col}</stop><stop offset="1" stop-color="#cfe0ff" stop-opacity="0"/></linearGradient><filter id="tvf${i}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${(0.9).toFixed(2)} ${(0.9 * ratio).toFixed(2)}"/></filter>`;
      const flick = anim ? `<animate attributeName="opacity" values="1;.82;.95;.75;1;.88;1" dur="4.3s" repeatCount="indefinite"/>` : "";
      body += `<g${group ? ` clip-path="url(#tvc${i})"` : ""}><polygon points="${g.pts.map((q) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`).join(" ")}" fill="url(#tvg${i})" filter="url(#tvf${i})">${flick}</polygon></g><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#eaf2ff" stroke-opacity="${(0.35 + 0.35 * level).toFixed(2)}" stroke-width="1.5" stroke-linecap="round" vector-effect="non-scaling-stroke" style="filter:drop-shadow(0 0 2px rgba(200,220,255,.8))"/>`;
    }
    if (!n) return "";
    return `<svg class="air" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
  },

  /** #115: air flowing from ACs while they cool / heat (Live, Comfort), kept inside the room shapes. */
  /** 0.13.4: what you tap follows the old order even though light is drawn over pictures: room-wide tap areas
   *  (a room's motion / presence, an AC's air flow) sit in one transparent layer UNDER the pictures, touch areas
   *  and markers, so tapping a picture or a marker never opens the room. Same shapes as the drawings. */
  _tapLayer(pulseH, airH) {
    const pulse = (pulseH.match(/<polygon points="[^"]*" fill="transparent" class="ptap"[^>]*\/>/g) || []).join("");
    const air = (airH.match(/<g clip-path="url\(#[^)]*\)"><polygon class="atap"[^>]*\/>|<g><polygon class="atap"[^>]*\/>/g) || [])
      .map((g) => `${g.replace(/fill="url\(#[^)]*\)"/, 'fill="transparent"')}</g>`).join("");
    return pulse || air ? `<svg class="taps" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${pulse}${air}</svg>` : "";
  },

  _airHtml(a) {
    const ov = this._overlay;
    if (ov !== "live" && ov !== "comfort") return "";
    if (ov === "comfort" && !this._layerOn("comfort", "air", this._layerDefault("comfort", "air"))) return "";
    const hass = this._hass;
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    const areas = a.areas || {};
    const W = a.real_width_m;
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const COL = { cool: "79,163,255", heat: "255,138,61", dry: "60,193,176", fan: "60,193,176", auto: "126,87,194" };
    let defs = "";
    let body = "";
    let n = 0;
    for (const item of this._items(a)) {
      if (item.phantom || this._hidden(item, ov)) continue;
      // 0.14.9.8: a bond led by a climate (an IR air conditioner bonded with its remote and plug) has air flow too.
      if (item.bond && !(item.main_entity && domainOf(item.main_entity) === "climate")) continue;
      const clim = [item.main_entity, ...(item.entities || [])].find((e) => e && domainOf(e) === "climate" && hass.states[e]);
      if (!clim) continue;
      const st = hass.states[clim];
      const at = st.attributes || {};
      const act = at.hvac_action;
      let mode = act ? { cooling: "cool", heating: "heat", drying: "dry", fan: "fan" }[act] : { cool: "cool", heat: "heat", dry: "dry", fan_only: "fan", heat_cool: "auto", auto: "auto" }[st.state];
      if (!mode || !live(st)) continue;
      const modes = at.hvac_modes || [];
      const canCool = modes.includes("cool") || modes.includes("heat_cool") || modes.includes("dry") || modes.includes("fan_only");
      if (item.air && item.air.type === "none") continue;
      const devs = a.devices || {};
      const aid = item.area_id || (item.of && devs[item.of] && devs[item.of].area_id) || (item.bond && (devs[(item.members || [])[0]] || {}).area_id) || null;
      let start = aid && areas[aid] && areas[aid].shape ? aid : null;
      if (!start) start = Object.keys(areas).find((k) => areas[k].shape && inPoly(item.x, item.y, areas[k].shape)) || null;
      const group = start ? shapeGroup(areas, start) : null;
      const i = n++;
      if (group) defs += `<clipPath id="ac${i}">${group.map((sh) => `<polygon points="${sh.map((q) => `${q[0]},${q[1]}`).join(" ")}"/>`).join("")}</clipPath>`;
      const c = COL[mode];
      const clip = group ? ` clip-path="url(#ac${i})"` : "";
      if (!canCool) {
        // Radiator / underfloor: a soft warm glow while heating.
        const r = W ? (1.5 / W) * 100 : 7;
        defs += `<radialGradient id="ag${i}"><stop offset="0" stop-color="rgb(${c})" stop-opacity=".62"/><stop offset="1" stop-color="rgb(${c})" stop-opacity="0"/></radialGradient>`;
        body += `<g${clip}><ellipse cx="${item.x}" cy="${item.y}" rx="${r}" ry="${r * ratio}" fill="url(#ag${i})">${still ? "" : `<animate attributeName="opacity" values=".7;1;.7" dur="4s" repeatCount="indefinite"/>`}</ellipse></g>`;
        continue;
      }
      let ang = 90;
      const anc = aid && areas[aid];
      if (anc && (Math.abs(anc.x - item.x) > 0.5 || Math.abs(anc.y - item.y) > 0.5)) ang = (Math.atan2((anc.y - item.y) / ratio, anc.x - item.x) * 180) / Math.PI;
      // 0.7.7: a trapezoid from the unit's line (drawn in the Editor; else a short line at the marker).
      const g = airGeom({ a: ang, r: W ? (2 / W) * 100 : 10, s: 60, L: W ? (0.8 / W) * 100 : 4, ...(item.air || {}), x: item.x, y: item.y }, ratio);
      const f = (q) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`;
      defs += `<linearGradient id="ag${i}" gradientUnits="userSpaceOnUse" x1="${g.mid[0].toFixed(2)}" y1="${g.mid[1].toFixed(2)}" x2="${g.tip[0].toFixed(2)}" y2="${g.tip[1].toFixed(2)}"><stop offset="0" stop-color="rgb(${c})" stop-opacity=".62"/><stop offset="1" stop-color="rgb(${c})" stop-opacity="0"/></linearGradient>`;
      // The arcs, as before: centred where the two sides meet, from the unit's line out to the reach.
      const arc = (k) => {
        const rr = g.R * k;
        const a1 = ((g.th - g.h * 0.92) * Math.PI) / 180, a2 = ((g.th + g.h * 0.92) * Math.PI) / 180;
        return `M${(Math.cos(a1) * rr).toFixed(2)},${(Math.sin(a1) * rr).toFixed(2)} A${rr.toFixed(2)},${rr.toFixed(2)} 0 0 1 ${(Math.cos(a2) * rr).toFixed(2)},${(Math.sin(a2) * rr).toFixed(2)}`;
      };
      const k0 = Math.min(0.9, g.d0 / g.R);
      const waves = still ? `<path d="${arc((1 + k0) / 2)}" fill="none" stroke="rgba(${c},.55)" stroke-width="2" vector-effect="non-scaling-stroke"/>` : [0, 1, 2].map((k) => `<g><path d="${arc(1)}" fill="none" stroke="rgba(${c},.95)" stroke-width="2.8" stroke-linecap="round" vector-effect="non-scaling-stroke" opacity="0"><animateTransform attributeName="transform" type="scale" from="${k0.toFixed(3)}" to="1" dur="3s" begin="${k}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;.9;0" dur="3s" begin="${k}s" repeatCount="indefinite"/></path></g>`).join("");
      // 0.8.1: the air flow is the AC on the plan: tap and hold open it, hover names it.
      const tipA = `${item.name} · ${hass.formatEntityState ? hass.formatEntityState(st) : st.state}`;
      body += `<g${clip}><polygon class="atap" data-airent="${cesc(clim)}" data-airid="${cesc(item.id)}" aria-label="${cesc(tipA)}" points="${f(g.e1)} ${f(g.f1)} ${f(g.f2)} ${f(g.e2)}" fill="url(#ag${i})"/><g transform="translate(${g.apex[0].toFixed(2)} ${g.apex[1].toFixed(2)}) scale(1 ${ratio})">${waves}</g></g>`;
    }
    if (!n) return "";
    return `<svg class="air" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
  },

  /** 0.7.0: every door / window / shutter spot on the plan (devices and entity spots, bonded too). */
  _openSpots(a) {
    const hass = this._hass;
    if (this._osA === a && this._osH === hass) return this._os;
    const out = [];
    const add = (id, d, eid) => {
      const st = hass.states[eid];
      if (!st || !openKind(eid, st)) return;
      out.push({ id, eid, st, kind: openKind(eid, st), as: guessOpenAs(eid, hass, d.name, d.as), x: d.x, y: d.y, area_id: d.area_id, opening: d.opening });
    };
    for (const [id, d] of Object.entries(a.devices || {})) {
      if (d.category === "moving") continue; // 0.12.3: a car's doors are no openings of the house
      if (d.bond && ((a.bonds || {})[d.bond] || {}).category === "appliances") continue; // 0.15.6: an appliance's door (dryer bond) is part of it
      const ents = d.entities || [];
      const eid = ents.find((e) => domainOf(e) === "cover" && hass.states[e]) || ents.find((e) => openKind(e, hass.states[e]) === "contact");
      if (eid) add(id, d, eid);
    }
    for (const [eid, d] of Object.entries(a.entities || {})) add(`entity:${eid}`, d, eid);
    // 0.7.2: one bar per opening. A sensor without its own bar shares the bar of another one on the
    // same spot (a twin, a few pixels beside it), or of the one it was set "Next to".
    const own = (o) => o.opening && o.opening.x1 != null;
    const sides = {};
    for (const o of out) if (own(o)) o.geo = o.opening;
    for (const o of out) {
      if (o.geo) continue;
      let base = null;
      if (o.opening && o.opening.link) base = out.find((q) => q.id === o.opening.link && own(q));
      if (!base && !o.opening) base = out.find((q) => q !== o && own(q) && Math.hypot(q.x - o.x, q.y - o.y) < 1.5);
      if (!base) continue;
      const n = (sides[base.id] = (sides[base.id] || 0) + 1);
      let side = o.opening && o.opening.side ? o.opening.side : n % 2 ? 1 : -1;
      if (base.opening.swap) side = -side;
      o.geo = base.opening;
      o.side = side * Math.ceil(n / 2);
    }
    // 0.7.3: "Combine into one bar": a shutter and a contact of the same opening share one bar,
    // driven by the shutter; the contact only raises an alert (closed shutter, open contact).
    for (const o of out) {
      if (!(o.opening && o.opening.merge && o.geo)) continue;
      const base = out.find((q) => q.id === o.opening.link);
      if (!base) continue;
      const cover = [o, base].find((q) => q.kind === "cover");
      const contact = cover === o ? base : o;
      if (!cover || contact.kind !== "contact") continue;
      cover.geo = base.opening;
      cover.side = 0;
      cover.as = "shutter";
      cover.mate = contact;
      contact.hidden = true;
    }
    this._osA = a;
    this._osH = hass;
    this._os = out;
    return out;
  },

  /** Entities that have a bar drawn: their markers step aside in Live. */
  _barEnts() {
    const a = this._a;
    if (!a || !this._hass) return new Set();
    // 0.15.20: and the devices of a drawn door or window (the opening shows them)
    return new Set([...this._openSpots(a).filter((o) => o.geo).map((o) => o.eid), ...this._opEnts()]);
  },

  /** How far open, 0…1 (null = unknown). */
  _openFrac(o) {
    const st = o.st;
    if (!live(st)) return null;
    if (o.kind === "contact") return st.state === "on" ? 1 : 0;
    const p = st.attributes.current_position;
    if (num(p)) return Math.max(0, Math.min(1, Number(p) / 100));
    return st.state === "closed" ? 0 : 1;
  },

  /** 0.7.0: doors and windows as a light blue bar while open.
   *  0.7.4: shutters as a white bar for the part that is closed: open = nothing, closed = full bar.
   *  A sliding shutter grows from the bar's first end, a roller shutter from the centre to both ends.
   *  Unknown / unavailable: a faint dashed bar, so it never looks open by mistake.
   *  In Security every shutter shows (an open one as a faint outline), so each can be tapped. */
  _barsHtml(a) {
    const ov = this._overlay;
    if (!["live", "security"].includes(ov)) return "";
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    let html = "";
    const opE = this._opEnts(); // 0.15.20: a device of a drawn door or window has no bar of its own
    for (const o of this._openSpots(a)) {
      if (!o.geo || o.hidden || opE.has(o.eid)) continue;
      const f = this._openFrac(o);
      const { x1, y1, x2, y2 } = o.geo;
      const len = Math.hypot(x2 - x1, (y2 - y1) / ratio);
      const ang = (Math.atan2((y2 - y1) / ratio, x2 - x1) * 180) / Math.PI;
      // Twins sit beside the bar: 7 px bar + 4 px gap per step.
      const geo = `left:${x1}%;top:${y1}%;width:${len.toFixed(3)}%;transform:translateY(-50%) rotate(${ang.toFixed(2)}deg)${o.side ? ` translateY(${o.side * 11}px)` : ""}`;
      const label = `${entName(this._hass, o.eid)}: ${this._hass.formatEntityState ? this._hass.formatEntityState(o.st) : o.st.state}`;
      const bar = (cls, inner = "", title = label) => `<button class="obar ${cls}" data-bar="${cesc(o.eid)}" aria-label="${cesc(title)}" title="${cesc(title)}" style="${geo}">${inner}</button>`;
      if (o.as !== "shutter") {
        if (f == null || f === 0) continue;
        html += bar("door");
        continue;
      }
      if (f == null) {
        html += bar("shut unk");
        continue;
      }
      const shut = 1 - f; // how much of the opening the shutter covers
      if (o.mate && shut > 0.99 && o.mate.st && o.mate.st.state === "on") {
        // Shutter says closed, the contact says open: pulsing orange-red.
        const ml = `${label} · ${entName(this._hass, o.mate.eid)}: open`;
        html += bar("shut alert", `<i style="width:100%"></i>`, ml);
        continue;
      }
      // Security shows every shutter (open ones as a faint outline you can tap); Live only what is closed.
      const track = ov === "security" ? " track" : "";
      if (shut < 0.01) {
        if (track) html += bar("shut track");
        continue;
      }
      const w = (shut * 100).toFixed(1);
      const roll = (o.geo.roll || (o.kind === "cover" && num(o.st.attributes.current_position) ? "roller" : "sliding")) === "roller";
      html += bar(`shut${track}`, `<i style="width:${w}%${roll ? `;margin-left:${((100 - shut * 100) / 2).toFixed(1)}%` : ""}"></i>`);
    }
    return html;
  },

  /** 0.7.3: the shaped room a device sits in (its area, else the shape under it). */
  _roomOf(item, a = this._a) {
    const areas = (a && a.areas) || {};
    if (item.area_id && areas[item.area_id] && Array.isArray(areas[item.area_id].shape) && areas[item.area_id].shape.length >= 3) return item.area_id;
    // 0.13.9.19 #87: an opening drawn as a bar counts by its middle; a device on a wall (outside every room shape)
    // belongs to the nearest room within a few % of the plan (the integration's own `locate` rule).
    const op = item.opening;
    const x = op && Number.isFinite(op.x1) ? (op.x1 + op.x2) / 2 : item.x;
    const y = op && Number.isFinite(op.y1) ? (op.y1 + op.y2) / 2 : item.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const shaped = Object.keys(areas).filter((k) => Array.isArray(areas[k].shape) && areas[k].shape.length >= 3);
    const hit = shaped.find((k) => inPoly(x, y, areas[k].shape));
    if (hit) return hit;
    const segD = (px, py, [ax, ay], [bx, by]) => {
      const dx = bx - ax;
      const dy = by - ay;
      const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
      return Math.hypot(px - ax - t * dx, py - ay - t * dy);
    };
    let best = null;
    for (const k of shaped) {
      const sh = areas[k].shape;
      const d = Math.min(...sh.map((p, i) => segD(x, y, p, sh[(i + 1) % sh.length])));
      if (d <= 4 && (!best || d < best[1])) best = [k, d];
    }
    return best ? best[0] : null;
  },

  /** Motion and presence sensors on the plan, with their room. */
  _motionSpots(a) {
    const hass = this._hass;
    const out = [];
    const seen = new Set();
    for (const item of this._items(a)) {
      if (item.phantom) continue;
      const room = this._roomOf(item);
      if (!room) continue;
      for (const e of [item.main_entity, ...(item.entities || [])]) {
        if (!e || seen.has(e)) continue;
        const st = hass.states[e];
        if (!st || kindOf(e, st) !== "motion") continue;
        seen.add(e);
        const dc = st.attributes.device_class;
        out.push({ eid: e, st, room, presence: dc === "occupancy" || dc === "presence" });
      }
    }
    return out;
  },

  /** 0.7.3: Room pulse. Motion: the room's edges glow and breathe; presence: a steady faint outline;
   *  cleared: fades out over 2 s. Only along real walls: where a room overlaps another (open plan),
   *  nothing is drawn, so no line runs through the open space. */
  _pulseHtml(a) {
    if (this._overlay !== "live") return "";
    const opts = (this._config.live || {});
    if ((opts.motion_as || "pulse") === "icons") return "";
    // MP-1 (John 12 Dec 18:35): no room glow when Live doesn't show Motion & presence
    if (!(opts.show || LIVE_DEFAULT).includes("motion")) return "";
    const areas = a.areas || {};
    const now = this._now();
    this._pulseT = this._pulseT || {};
    this._pulseOn = this._pulseOn || {};
    const rooms = {};
    for (const m of this._motionSpots(a)) {
      const r = (rooms[m.room] = rooms[m.room] || { motion: false, presence: false, ents: [] });
      if (m.st.state === "on") {
        if (m.presence) r.presence = true;
        else r.motion = true;
        r.ents.push(m.eid);
      }
    }
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    const pts = (sh) => sh.map((q) => `${q[0]},${q[1]}`).join(" ");
    const shaped = Object.keys(areas).filter((k) => Array.isArray(areas[k].shape) && areas[k].shape.length >= 3);
    let defs = `<filter id="pgf" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="${(0.9).toFixed(2)} ${(0.9 * ratio).toFixed(2)}"/></filter>`;
    let body = "";
    let i = 0;
    for (const aid of shaped) {
      const r = rooms[aid] || { motion: false, presence: false, ents: [] };
      const active = r.motion || r.presence;
      const was = this._pulseOn[aid];
      if (was && !active) this._pulseT[aid] = now;
      this._pulseOn[aid] = active;
      const fading = !active && this._pulseT[aid] && now - this._pulseT[aid] < 2100;
      if (!active && !fading) continue;
      const me = pts(areas[aid].shape);
      const open = shaped.filter((k) => k !== aid && polysOverlap(areas[aid].shape, areas[k].shape));
      defs += `<clipPath id="pc${i}"><polygon points="${me}"/></clipPath>`;
      let mask = "";
      if (open.length) {
        defs += `<mask id="pm${i}" maskUnits="userSpaceOnUse" x="-5" y="-5" width="110" height="110"><rect x="-5" y="-5" width="110" height="110" fill="#fff"/>${open.map((k) => `<polygon points="${pts(areas[k].shape)}" fill="#000"/>`).join("")}</mask>`;
        mask = ` mask="url(#pm${i})"`;
      }
      const cls = fading ? "fade" : r.motion ? "breathe" : "steady";
      const delay = fading ? `animation-delay:-${now - this._pulseT[aid]}ms` : r.motion ? `animation-delay:-${now % 3600}ms` : "";
      body += `<g class="pg ${cls}" style="${delay}"><g clip-path="url(#pc${i})"${mask}><polygon points="${me}" fill="none" stroke="#3fb8a5" stroke-width="14" vector-effect="non-scaling-stroke" filter="url(#pgf)" opacity=".55"/><polygon points="${me}" fill="none" stroke="#5fd3c0" stroke-width="2" vector-effect="non-scaling-stroke" opacity=".85"/></g>${r.ents.length ? `<polygon points="${me}" fill="transparent" class="ptap" data-pulse="${cesc(r.ents[0])}"/>` : ""}</g>`;
      i++;
    }
    return body ? `<svg class="pulse" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>${defs}</defs>${body}</svg>` : "";
  },

  /** 0.7.2: daylight per room, spreading through the home.
   *  Sources: a window lets light in whatever its state; a shutter by how far it's open; doors don't count.
   *  A room with sources is mostly its own light; an inner room (no sources) takes the average of the
   *  rooms its shape touches or overlaps (gap = wall: no light). Overlap (open plan) links stronger. */
  _daylight(a) {
    const areas = a.areas || {};
    const ids = Object.keys(areas).filter((k) => Array.isArray(areas[k].shape) && areas[k].shape.length >= 3);
    if (!ids.length) return null;
    const src = {};
    let anyShutter = false;
    for (const o of this._openSpots(a)) {
      if (o.as === "door" || o.hidden) continue;
      let aid = o.area_id && ids.includes(o.area_id) ? o.area_id : null;
      if (!aid) aid = ids.find((k) => inPoly(o.x, o.y, areas[k].shape)) || null;
      if (!aid && o.geo) aid = ids.find((k) => inPoly((o.geo.x1 + o.geo.x2) / 2, (o.geo.y1 + o.geo.y2) / 2, areas[k].shape)) || null;
      if (!aid) continue;
      let v;
      if (o.as === "window") v = 1;
      else {
        v = this._openFrac(o);
        if (v == null) continue;
        anyShutter = true;
      }
      (src[aid] = src[aid] || []).push(v);
    }
    if (!anyShutter) return null;
    // Links: open floor 1, a door 0.5 (0.15.9: roomLinks, from the shapes as before or from the picture's reading).
    const links = {};
    const RL = roomLinks(a);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const w = RL.w(ids[i], ids[j]);
      if (!w) continue;
      (links[ids[i]] = links[ids[i]] || []).push([ids[j], w]);
      (links[ids[j]] = links[ids[j]] || []).push([ids[i], w]);
    }
    const own = {};
    for (const k of ids) if (src[k]) own[k] = 1 - src[k].reduce((t, v) => t + v, 0) / src[k].length;
    let d = {};
    for (const k of ids) d[k] = own[k] ?? 0;
    for (let it = 0; it < 16; it++) {
      const nd = {};
      for (const k of ids) {
        const nb = links[k] || [];
        const sw = nb.reduce((t, [, w]) => t + w, 0);
        const sv = nb.reduce((t, [j, w]) => t + w * d[j], 0);
        if (src[k]) {
          const S = src[k].length; // its own windows count most
          nd[k] = (S * own[k] + 0.6 * sv) / (S + 0.6 * sw);
        } else nd[k] = sw ? sv / sw : 0;
      }
      d = nd;
    }
    return { ids, d };
  },

  /** #117 / 0.7.2: one shading layer by day; each spot gets one value (no doubling where shapes overlap),
   *  soft between rooms that touch, crisp at walls and outside. */
  _shadeHtml(a, n, ns) {
    if (n.shutters === false || !(n.overlays || []).includes(this._overlay)) return "";
    const day = 1 - (ns.f || 0);
    if (day <= 0.05) return "";
    const res = this._daylight(a);
    if (!res) return "";
    const areas = a.areas || {};
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    const pts = (sh) => sh.map((q) => `${q[0]},${q[1]}`).join(" ");
    const MAX = 0.55; // fully dark room ≈ half dark, never black
    const order = [...res.ids].sort((x, y) => res.d[x] - res.d[y]); // darker last: overlaps take the darker
    let paint = "";
    let any = false;
    for (const k of order) {
      const alpha = Math.max(0, Math.min(1, res.d[k])) * MAX * day;
      if (alpha >= 0.03) any = true;
      const L = Math.round(255 * alpha);
      // 0.9.1: a thin stroke in the same colour closes the hairline where two glued rooms meet.
      paint += `<polygon points="${pts(areas[k].shape)}" fill="rgb(${L},${L},${L})" stroke="rgb(${L},${L},${L})" stroke-width=".3" stroke-linejoin="round"/>`;
    }
    if (!any) return "";
    let clip = res.ids.map((k) => `<polygon points="${pts(areas[k].shape)}"/>`).join("");
    // 0.15.9: the joint between two connected rooms is shaded with them (the darker of the two, as where shapes overlap)
    for (const [i, j, js] of roomLinks(a).all()) {
      if (!(i in res.d) || !(j in res.d)) continue;
      const Lj = Math.round(255 * Math.max(0, Math.min(1, Math.max(res.d[i], res.d[j]))) * MAX * day);
      for (const P of js) { paint += `<polygon points="${pts(P)}" fill="rgb(${Lj},${Lj},${Lj})"/>`; clip += `<polygon points="${pts(P)}"/>`; }
    }
    const r = 1.4;
    const b = 1.6;
    return `<svg class="shade" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>
<filter id="shf" x="-10%" y="-10%" width="120%" height="120%"><feMorphology operator="dilate" radius="${r} ${(r * ratio).toFixed(2)}"/><feGaussianBlur stdDeviation="${b} ${(b * ratio).toFixed(2)}"/></filter>
<clipPath id="shc">${clip}</clipPath>
<mask id="shm" maskUnits="userSpaceOnUse" x="-5" y="-5" width="110" height="110"><rect x="-5" y="-5" width="110" height="110" fill="#000"/><g filter="url(#shf)">${paint}</g></mask></defs>
<rect x="0" y="0" width="100" height="100" fill="rgb(12,18,34)" mask="url(#shm)" clip-path="url(#shc)"/></svg>`;
  },

  /** F-7: how dark the night gets, in %: this browser's Night slider (Layers), else the card's setting. */
  _nightPct() {
    const v = Number(((this._lay || {})._all || {}).night);
    const d = Number(this._night().strength ?? 70);
    return Math.max(0, Math.min(100, Number.isFinite(v) && v > 0 ? v : Number.isFinite(d) ? d : 70));
  },

  _nightHtml(a) {
    const n = this._night();
    const ns = this._ns || { f: 0 };
    const ov = this._overlay;
    const on = ns.f > 0 && (n.overlays || []).includes(ov);
    const pools = ov === "lights" || on || this._glowOnly(ov) ? this._pools(a) : [];
    const shade = this._shadeHtml(a, n, ns);
    if (!on && !pools.length) return shade;
    let html = shade;
    if (on) {
      // F-7 (John 13 Dec 19:40): the night is one light map multiplied over the plan (no film, no haze): the room as dark
      // as "How dark the night gets" (or the viewer's Night slider), each lamp lighting what is under it.
      const k = (ns.f * this._nightPct()) / 100;
      // Moonlight: a deep blue night; Dim: darker, neutral. John 15 Dec: as soft as 0.16.0's night (it was much darker),
      // at 70 % a white floor keeps about two fifths of its light.
      const [nc, na] = n.style === "dim" ? [[40, 40, 40], 0.97] : [[22, 28, 52], 0.85];
      let amb = nc.map((c) => 1 - Math.min(0.97, na * k) * (1 - c / 255));
      if (ns.tint) { const t = 0.2 * Math.sin(Math.PI * ns.f), tc = ns.tint === "dusk" ? [255, 140, 60] : [120, 160, 255]; amb = amb.map((v, j) => v * (1 - t * (1 - tc[j] / 255))); }
      amb = amb.map((v) => Math.round(255 * Math.max(0, Math.min(1, v))));
      // #119: with room shapes, only the inside of the home darkens; walls and outside keep their colour.
      // Only when every room on the plan has a shape (else the unshaped rooms would stay bright).
      const rooms = Object.values(a.areas || {}).filter((x) => x.x != null || x.shape);
      // 0.15.9: with the joints between connected rooms (the opening through the wall at a door)
      const shapes = rooms.every((x) => Array.isArray(x.shape) && x.shape.length >= 3) ? rooms.map((x) => x.shape).concat(roomLinks(a).all().flatMap((x) => x[2]), this._opsNightShapes(a)) : []; // NL-1: the door boxes too
      const sm = shapes.length ? shapesSvg(shapes) : "";
      // F-5: never the walls
      // 0.16.1: the night shows the walls where the picture has them (look), the light stops at the clean walls
      const LWs = this._lightWalls(a), nw = LWs.look || LWs.night;
      const wh = nw ? wallHoleUrl(nw) : "";
      // John 15 Dec: what the picture leaves see-through (outside the house, a courtyard) stays as it is: the night
      // only falls where the picture has something (its own transparency is the mask; an opaque picture changes nothing)
      const pic = typeof this._img === "string" && this._img ? `url('${cesc(this._img)}')` : "";
      const layers = [sm, wh, pic].filter(Boolean);
      const both = layers.length > 1 ? "-webkit-mask-composite:source-in;mask-composite:intersect;" : ""; // one value: it repeats for every layer
      const mask = layers.length ? `-webkit-mask-image:${layers.join(",")};mask-image:${layers.join(",")};${both}` : "";
      html += `<div class="lmap" style="background-image:${lightMapSvg(pools, amb)};${mask}"></div>`;
      // John 15 Dec: the walls get half the night, so they sit in it instead of glowing (lamps don't light them)
      const wo = nw ? wallHoleUrl(nw, true) : "";
      if (wo) {
        const wl = [wo, pic].filter(Boolean), half = amb.map((v) => Math.round(255 - (255 - v) / 2));
        const wm = `-webkit-mask-image:${wl.join(",")};mask-image:${wl.join(",")};${wl.length > 1 ? "-webkit-mask-composite:source-in;mask-composite:intersect;" : ""}`;
        html += `<div class="lmapw" style="background-color:rgb(${half.join(",")});${wm}"></div>`;
      }
      return html;
    }
    if (pools.length) {
      // By day, light pools tint the floor (multiply) so they stay visible on a bright plan.
      const g = poolSvg(pools, "glow");
      html += `<div class="nglow day" style="background-image:${g};background-size:100% 100%"></div><div class="nglow2" style="background-image:${g};background-size:100% 100%;opacity:.35"></div>`;
    }
    return html;
  },
});
