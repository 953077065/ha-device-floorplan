/* Doors & windows, step 3 of the Floorplan Editor. 0.15.13: devices first (design claude/DESIGN-DF-DOORS-STEP3-V1.md).
 * The user starts from the devices they own (door / window sensors, shutters, locks), connects each to its opening
 * and corrects an opening only when it becomes useful. The step is optional.
 * Openings, by where they come from (words: John, 10 Dec):
 *  - "found": the user's own, the bars drawn in "Opening on the plan" (id "u:<position key>" until connected);
 *  - "auto-created": DF's, from the picture and the room shapes (Re-Shape: wlBorders between rooms, wlGaps on the
 *    outer line), found again whenever the plan is opened (id "f<signature>"), stored once the user acts on one;
 *  - stored (work.openings): { k: door | window | passage, x1, y1, x2, y2 (%), a, b (rooms; "out"), src: read | bar |
 *    hand, c: [[entity, role, position key, made]] }; made = 1 when connecting gave the device its bar.
 * work.op_skip = { bars: bars kept as they are, found: auto-created openings removed, devs: devices "not on an
 * opening", sug: suggestions declined ("<key>><opening>") }.
 * Nothing DF proposes changes the plan before the user confirms (Assign, Create & assign). 0.15.15: "assign" in every
 * text (D-14; "connection" means how a device talks to HA elsewhere in DF); code names keep "connect".
 * The dashboard card is unchanged: a connected sensor or shutter still draws its bar (made when connecting). */

const DW_KINDS = [["door", "Door", "mdi:door"], ["window", "Window", "mdi:window-closed-variant"], ["garage", "Garage door", "mdi:garage"], ["gate", "Gate", "mdi:gate"], ["passage", "Passage", "mdi:arrow-left-right"]];
const DW_WORD = { door: "door", window: "window", garage: "garage door", gate: "gate", passage: "passage" }; // 0.15.17
const DW_ICON = Object.fromEntries(DW_KINDS.map(([k, , i]) => [k, i]));
// 0.15.16 (H11b): how each kind of opening looks, one table for the plan (_dwSvg), the Legend and the guide (D-33), so
// they can never differ: colour, width (screen px), dashes; every line has a white edge 4 px wider under it.
const DW_LOOK = {
  df: { col: "#4f7fe0", w: 4, dash: "10 4" },
  yours: { col: "#1565c0", w: 5 },
  pass: { col: "#4f7fe0", w: 4, dash: "1 7" },
  conn: { col: "#2e7d32", w: 6 },
  sel: { col: "var(--df-primary)", w: 7 },
  new: { col: "var(--df-primary)", w: 6, dash: "6 5" },
};
/** A Legend / guide swatch of one look, long enough to show two dashes or three dots (plan widths at 100 %). */
function dwSwatch(k, len = 44) {
  const L = DW_LOOK[k], y = 8, h = 16;
  const ln = (col, w, extra = "") => `<line x1="6" y1="${y}" x2="${len - 6}" y2="${y}" stroke-linecap="round" stroke="${col}" stroke-width="${w}" ${extra}/>`;
  return `<svg class="lgln" width="${len}" height="${h}" viewBox="0 0 ${len} ${h}" aria-hidden="true">${ln("#fff", L.w + 4, 'stroke-opacity=".95"')}${ln(L.col, L.w, L.dash ? `stroke-dasharray="${L.dash}"` : "")}</svg>`;
}
const DW_ROLE = { state: "Open or closed", shutter: "Shutter", lock: "Lock" };
// door sensors of appliances are not house openings (with "What is it?" set to an appliance, or named so)
const DW_APPL = /dryer|washer|washing|dishwasher|oven|fridge|freezer|refrigerator|microwave|πλυντ|στεγν|ψυγ|φούρν/i;

Object.assign(DeviceFloorplanPanel.prototype, {
  _dwStore() {
    if (!this.work) return {};
    return (this.work.openings = this.work.openings || {});
  },

  _dwSkip() {
    const k = (this.work.op_skip = this.work.op_skip || {});
    for (const n of ["bars", "found", "devs", "sug"]) k[n] = k[n] || [];
    return k;
  },

  // ------------------------------------------------------------------ geometry (% of the plan)
  _dwLen(o) {
    return Math.hypot((o.x2 - o.x1) * this._ratio(), o.y2 - o.y1);
  },

  _dwDist(o, p) {
    const R = this._ratio(), ax = o.x1 * R, ay = o.y1, bx = o.x2 * R, by = o.y2, px = p.x * R, py = p.y;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  },

  _dwHz(o) {
    return Math.abs((o.x2 - o.x1) * this._ratio()) >= Math.abs(o.y2 - o.y1);
  },

  /** Do two lines lie on one line and cover the same stretch (at least half of the shorter one)? One line = within
   *  one and a half wall thicknesses of each other (a bar drawn on the wall's inner face, DF's in its middle). */
  _dwSame(a, b, frac = 0.5) {
    if (this._dwHz(a) !== this._dwHz(b)) return false;
    const R = this._ratio(), hz = this._dwHz(a), rd = this._rdRead();
    const off = hz ? Math.abs((a.y1 + a.y2) / 2 - (b.y1 + b.y2) / 2) : Math.abs(((a.x1 + a.x2) / 2 - (b.x1 + b.x2) / 2) * R);
    if (off > Math.max(1.6, rd && rd.H ? (150 * rd.t) / rd.H : 0)) return false;
    const span = (o) => (hz ? [Math.min(o.x1, o.x2) * R, Math.max(o.x1, o.x2) * R] : [Math.min(o.y1, o.y2), Math.max(o.y1, o.y2)]);
    const [a0, a1] = span(a), [b0, b1] = span(b);
    const ov = Math.min(a1, b1) - Math.max(a0, b0);
    return ov > 0 && ov >= frac * Math.min(a1 - a0, b1 - b0);
  },

  _dwSig(o) {
    return `${Math.round(((o.x1 + o.x2) / 2) * 5)}_${Math.round(((o.y1 + o.y2) / 2) * 5)}_${this._dwHz(o) ? 1 : 0}`;
  },

  _dwRoomAt(x, y) {
    const sh = (this.work && this.work.shapes) || {}, R = this._ratio(), hid = (this.work && this.work.hidden_rooms) || [];
    return Object.keys(sh).find((k) => Array.isArray(sh[k]) && sh[k].length >= 3 && !hid.includes(k) && ptInPoly(x, y, sh[k], R)) || "";
  },

  /** The rooms a little in front of and behind an opening's middle. */
  _dwSides(o) {
    const R = this._ratio(), mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2;
    const vx = (o.x2 - o.x1) * R, vy = o.y2 - o.y1, L = Math.hypot(vx, vy) || 1;
    const nx = -vy / L, ny = vx / L;
    // a little further each time: an outer wall is thick, and a room's shape starts at its inner face
    const side = (sg) => {
      for (const d of [1.5, 2.5, 4, 6]) {
        const r = this._dwRoomAt(mx + (sg * nx * d) / R, my + sg * ny * d);
        if (r) return r;
      }
      return "";
    };
    return [side(1), side(-1)];
  },

  /** 0.15.16 (D-30): the rooms of an opening: its two sides, and when it is for a device, that device's room first
   *  (a new opening from a suggestion, a moved opening with devices). { a, b } as stored ("out" for outside). */
  _dwRooms(geo, room) {
    let [a, b] = this._dwSides(geo);
    if (room && a !== room && b !== room) [a, b] = [room, a || b];
    else if (room && b === room) [a, b] = [b, a];
    return { a: a || b || "", b: a && b && a !== b ? b : a || b ? "out" : "" };
  },

  /** 0.15.16 (D-30, D-32): the room an opening belongs to by its devices (the first assigned one's), else "". */
  _dwDevRoom(o) {
    const c = ((o && o.c) || [])[0], row = c && this._dwRow(c[2]);
    return (row && row.room) || "";
  },

  /** 0.15.16 (D-32): the offset (in % of the plan) that puts an opening's middle into the middle of the wall it is on
   *  or next to, across the line; null when no wall DF read is within reach (or the picture isn't read yet).
   *  far: how far to look, in wall thicknesses (a drag: 4; the button: 12). */
  _dwWallOff(o, far = 4) {
    const r = this._rdRead();
    if (!r || !r.wall) return null;
    const mx = ((o.x1 + o.x2) / 2 / 100) * r.W, my = ((o.y1 + o.y2) / 2 / 100) * r.H;
    const vx = ((o.x2 - o.x1) / 100) * r.W, vy = ((o.y2 - o.y1) / 100) * r.H, L = Math.hypot(vx, vy) || 1, nx = -vy / L, ny = vx / L;
    const t = Math.max(2, r.t || 4), lim = Math.round(far * t);
    // O-13 (John 10:15): on a gap DF closed while reading the picture (a doorway, a window), its middle across the wall,
    // as found openings sit (D-3): the mean place of the gap's pixels across the line at three points along it
    // OB-3 (John 19:56, his bathroom window went back over the bath): at each point the run of gap pixels nearest to
    // the line, never the mean of every gap pixel in reach (that mixed in other gaps far away)
    if (r.open) {
      const ux0 = vx / L, uy0 = vy / L, mids = [];
      for (const a of [-L / 4, 0, L / 4]) {
        const px = mx + ux0 * a, py = my + uy0 * a, isO = (d) => { const X = Math.round(px + nx * d), Y = Math.round(py + ny * d); return X >= 0 && Y >= 0 && X < r.W && Y < r.H && !!r.open[Y * r.W + X]; };
        let run = null, best = null;
        for (let d = -lim; d <= lim + 1; d++) {
          const o2 = d <= lim && isO(d);
          if (o2 && run == null) run = d;
          if (!o2 && run != null) {
            const mid = (run + d - 1) / 2;
            if (d - run >= 2 && (best == null || Math.abs(mid) < Math.abs(best))) best = mid;
            run = null;
          }
        }
        if (best != null) mids.push(best);
      }
      if (mids.length >= 2) {
        mids.sort((p, q) => p - q);
        const best = mids[Math.floor(mids.length / 2)];
        return { dx: ((nx * best) / r.W) * 100, dy: ((ny * best) / r.H) * 100, d: Math.abs(best), t };
      }
    }
    // probes across the line: at its middle and just beyond its ends (an opening is a gap in its wall, the wall goes
    // on past its ends); at each, the wall pixels across the line as runs; the run whose middle is nearest wins
    const ux = vx / L, uy = vy / L, half = L / 2, probes = [0, half + 1.5 * t, half + 3 * t, -half - 1.5 * t, -half - 3 * t];
    let best = null;
    for (const a of probes) {
      const px = mx + ux * a, py = my + uy * a;
      const wall = (d) => { const X = Math.round(px + nx * d), Y = Math.round(py + ny * d); return X >= 0 && Y >= 0 && X < r.W && Y < r.H && !!r.wall[Y * r.W + X]; };
      let run = null;
      for (let d = -lim; d <= lim + 1; d++) {
        const w = d <= lim && wall(d);
        if (w && run == null) run = d;
        if (!w && run != null) {
          const mid = (run + d - 1) / 2;
          if (d - run >= 2 && (best == null || Math.abs(mid) < Math.abs(best))) best = mid;
          run = null;
        }
      }
    }
    if (best == null) return null;
    return { dx: ((nx * best) / r.W) * 100, dy: ((ny * best) / r.H) * 100, d: Math.abs(best), t };
  },

  /** D-32: the opening is on a wall when its middle is within a quarter of a wall thickness of the wall's middle. */
  _dwOnWall(o) {
    const r = this._rdRead();
    if (!r || !r.wall) return null; // the picture isn't read yet: say nothing
    const w = this._dwWallOff(o, 6);
    return !!w && w.d <= w.t / 4;
  },

  /** D-32: moves an opening into the middle of the nearest wall; true when it moved. */
  _dwSnap(o, far = 4) {
    Object.assign(o, this._straightLine(o)); // O-16: straight when nearly straight, then into the wall
    const w = this._dwWallOff(o, far);
    if (!w || w.d < 0.5) return false;
    const c = (v) => Math.round(clamp(v, 0, 100) * 1000) / 1000;
    Object.assign(o, { x1: c(o.x1 + w.dx), y1: c(o.y1 + w.dy), x2: c(o.x2 + w.dx), y2: c(o.y2 + w.dy) });
    return true;
  },

  _dwShaped() {
    const sh = (this.work && this.work.shapes) || {}, hid = (this.work && this.work.hidden_rooms) || [];
    return Object.keys(sh).filter((k) => Array.isArray(sh[k]) && sh[k].length >= 3 && !hid.includes(k));
  },

  // ------------------------------------------------------------------ the openings
  /** Auto-created openings (Re-Shape 1.1): between every two room shapes that meet (door / open floor), in the outer
   *  wall (windows; a room shape beyond, a balcony, is its other side), every doorway closed in the walls (a front door
   *  to a stairwell: a room on one side only) and the outer sides of a room where the wall is missing (the house's
   *  outline is not closed there). Each line once: the first rule that finds it decides. Found again from the picture
   *  and the shapes (the same result each time), cached per reading; the outdoor rooms (terraces) with them. */
  _dwFound() {
    if (!this.work) return [];
    const plan = this._plan(), r = this.s.tool === "doors" ? this._rdNow() : this._rdRead();
    if (!r) return [];
    const ids = this._dwShaped();
    const key = `${plan && plan.id}|${r.W}x${r.H}|${JSON.stringify(ids.map((k) => this.work.shapes[k]))}`;
    if (this._dwCache && this._dwCache.key === key && this._dwCache.r === r) return this._dwCache.list;
    const R = this._ratio(), toPx = (p) => [(p[0] / 100) * r.W, (p[1] / 100) * r.H];
    const pct = (o) => ({ x1: +((o.x1 / r.W) * 100).toFixed(2), y1: +((o.y1 / r.H) * 100).toFixed(2), x2: +((o.x2 / r.W) * 100).toFixed(2), y2: +((o.y2 / r.H) * 100).toFixed(2) });
    const polys = ids.map((k) => (dfFlatShape(this.work.shapes[k], R) || []).map(toPx));
    const out = [], pix = (this._rd && this._rd.pix) || null;
    let bord = [], gaps = [], dws = [], outs = { lines: [], outdoor: [] };
    try {
      bord = polys.length ? wlBorders(r, polys, pix) : [];
      gaps = wlGaps(r);
      dws = wlDoorways(r);
      outs = polys.length ? wlOutside(r, polys) : outs;
    } catch (_e) { /* a picture that can't be read gives none */ }
    const outdoor = new Set(outs.outdoor.map((i) => ids[i]));
    const sides = (g) => {
      const [s1, s2] = this._dwSides(g);
      return { a: s1 || s2 || "", b: s1 && s2 && s1 !== s2 ? s2 : "out" };
    };
    for (const b of bord) {
      const o = { ...pct(b), k: b.kind === "door" ? "door" : "passage", a: ids[b.a], b: ids[b.b], src: "read" };
      if (this._dwLen(o) < 0.6) continue;
      if (out.some((q) => ((q.a === o.a && q.b === o.b) || (q.a === o.b && q.b === o.a)) && this._dwSame(q, o))) continue;
      out.push(o);
    }
    for (const g0 of gaps) {
      const g = pct(g0);
      if (this._dwLen(g) < 0.6) continue;
      // a border to a room beyond (a balcony) on the same line: the window is that border's opening
      const on = out.find((q) => this._dwSame(q, g));
      if (on) {
        if (on.k === "door") on.k = "window";
        continue;
      }
      out.push({ ...g, k: "window", ...sides(g), src: "read" });
    }
    // doorways (a door with a room on one side only), then the outer sides' windows
    for (const [list, k] of [[dws, "door"], [outs.lines, "window"]]) {
      for (const g0 of list) {
        const g = pct(g0);
        if (this._dwLen(g) < 0.6 || out.some((q) => this._dwSame(q, g))) continue;
        const sd = k === "window" && g0.a != null ? { a: ids[g0.a], b: "out" } : sides(g);
        if (k === "door" && !sd.a) sd.b = "";
        out.push({ ...g, k, ...sd, src: "read" });
      }
    }
    // O-16: a found line within a few degrees of horizontal or vertical is made exactly so (its middle, so its id, kept)
    const list = out.map((o) => ({ ...this._straightLine(o), id: `f${this._dwSig(o)}` }));
    this._dwCache = { key, r, list, outdoor };
    return list;
  },

  /** OS-1 (John 15 Dec 13:11): an opening from the old door and window bars with one room and its other side empty,
   *  on the house's outer wall (the walls say one side is outside): its other side is Outside. Rooms chosen in its card
   *  are not touched. True when one changed (the caller saves). */
  _dwOuterFix() {
    const r = this._rdRead();
    if (!this.work || !r || !r.ins) return false;
    let n = 0;
    for (const o of Object.values(this._dwStore())) {
      // jn: the rooms were chosen in its card (its "—" stays)
      if (o.src !== "bar" || o.jn || o.k === "passage" || !o.a || o.a === "out" || o.b) continue;
      if (this._dwOutSide(o)) { o.b = "out"; n++; }
    }
    return n > 0;
  },

  /** The outdoor rooms (terraces, balconies: almost no wall on their outer sides). */
  _dwOutdoor() {
    this._dwFound();
    return (this._dwCache && this._dwCache.outdoor) || new Set();
  },

  /** An opening to the outside: its other side is outside, no room, or an outdoor room. A passage never is. */
  _dwOuter(o) {
    if (!o || o.k === "passage") return false;
    const od = this._dwOutdoor(), ext = (r) => !r || r === "out" || od.has(r);
    return ext(o.a) || ext(o.b);
  },

  /** Does DF recommend this opening for the device (inside / outside, not door / window)? Shutters and window
   *  contacts: openings to the outside; door contacts: doors and openings to the outside; other contacts: any; locks:
   *  doors. A recommendation guides, never restricts: drag and "+" allow any opening. */
  _dwRec(ent, o) {
    if (!o || o.k === "passage") return false;
    if (ent.role === "lock") return o.k === "door";
    const st = this._hass && this._hass.states[ent.eid], dc = st && st.attributes.device_class;
    if (ent.role === "shutter" || dc === "window") return this._dwOuter(o);
    if (dc === "door" || dc === "garage_door") return o.k === "door" || this._dwOuter(o);
    return true;
  },

  /** The user's own bars ("found" openings) whose device is not connected yet and not kept as it is. */
  _dwBars() {
    if (!this.work) return [];
    const P = this.work.positions, skip = this._dwSkip(), one = [];
    // 0.15.18 (M-2, M-5): an appliance's door is never an opening, also when it has a bar (the appliance's look) or is a
    // bond's member: each device is judged by itself, by the same rule as the device list (_dwDevices)
    const appl = (key) => { const d = this.byId.get(key); return !!d && (!!this._applType(d.id) || DW_APPL.test(d.name || "")); };
    for (const key of Object.keys(P)) {
      const bar = this._dwBar(key);
      if (!bar || skip.bars.includes(key) || appl(key)) continue;
      const ent = this._dwEnt(key);
      if (!ent || this._dwOf(ent.eid)) continue;
      one.push({ ...bar, key, door: this._openAs(key) === "door" });
    }
    // M-1: one opening per place (decisions 3-4): the gap DF found there is the unit; every old bar on it, or on the
    // same line as another bar of the place, joins it. Two windows side by side stay two (wall between them).
    const found = this._dwFound(), groups = [];
    for (const b of one) {
      const hit = groups.filter((q) => q.bars.some((x) => this._dwSame(x, b)) || (q.gap && this._dwSame(q.gap, b)));
      const g = hit[0] || { bars: [], gap: found.find((f) => this._dwSame(f, b)) || null };
      if (!hit.length) groups.push(g);
      for (const h of hit.slice(1)) { g.bars.push(...h.bars); g.gap = g.gap || h.gap; groups.splice(groups.indexOf(h), 1); }
      g.bars.push(b);
    }
    return groups.map(({ bars, gap }) => {
      bars.sort((p, q) => String(p.key).localeCompare(String(q.key)));
      let geo = gap && { x1: gap.x1, y1: gap.y1, x2: gap.x2, y2: gap.y2 };
      if (!geo) {
        // no gap under them: their span along the line, in the middle across it
        const hz = this._dwHz(bars[0]), lo = (o) => (hz ? Math.min(o.x1, o.x2) : Math.min(o.y1, o.y2)), hi = (o) => (hz ? Math.max(o.x1, o.x2) : Math.max(o.y1, o.y2));
        const a0 = Math.min(...bars.map(lo)), a1 = Math.max(...bars.map(hi)), m = bars.reduce((t, o) => t + (hz ? o.y1 + o.y2 : o.x1 + o.x2) / 2, 0) / bars.length;
        geo = hz ? { x1: a0, y1: m, x2: a1, y2: m } : { x1: m, y1: a0, x2: m, y2: a1 };
      }
      const [a, b] = this._dwSides(geo);
      return { ...geo, id: `u:${bars[0].key}`, key: bars[0].key, keys: bars.map((x) => x.key), k: bars.some((x) => x.door) ? "door" : "window", a: a || b || "", b: a && b && a !== b ? b : "", src: "bar", c: [], found: true };
    });
  },

  /** Every opening of this step: stored, the user's bars, then the auto-created ones not on the same line as either. */
  _dwAll() {
    if (!this.work) return [];
    const store = this._dwStore(), skip = this._dwSkip();
    const stored = Object.entries(store).map(([id, o]) => ({ ...o, id, found: o.src !== "read" }));
    const bars = this._dwBars().filter((u) => !stored.some((o) => this._dwSame(o, u)));
    const mine = [...stored, ...bars];
    // FD-1 (John 12 Dec 03:19-03:32): a doorway DF found is not suggested once one of yours took it (fs, kept wherever you
    // move it) or while one of yours overlaps it on its wall at all; deleting yours gives the suggestion back
    const taken = new Set(stored.map((o) => o.fs).filter(Boolean));
    const auto = this._dwFound().filter((f) => !skip.found.includes(this._dwSig(f)) && !store[`o${this._dwSig(f)}`] && !taken.has(this._dwSig(f)) && !mine.some((o) => this._dwSame(o, f, 0.1)));
    const all = [...mine, ...auto], dr = this.s.dwDraft;
    // S-1: an opened suggestion's opening is drawn and described as its draft says, until Assign
    return dr ? all.map((o) => (o.id === dr.op ? { ...o, ...dr.o, id: o.id, found: o.found } : o)) : all;
  },

  /** L12 (John 19 Dec 23:48): the openings DF found in the picture that are not set up (the suggestions of this
   *  step, less the ones the user turned down), for the light on the cards: [kind, x1, y1, x2, y2, outside side,
   *  wall thickness % of the width]. The outside side as the openings set up have it (dr.out); 0 inside the house.
   *  null while the picture isn't read (the last ones kept stay). */
  _dwFoundOps() {
    if (!this.work || !this._rdRead()) return null;
    const r = this._rdRead(), shaped = this._dwShaped().length > 0, t = r.t ? +((r.t / r.W) * 100).toFixed(3) : 0;
    try {
      return this._dwAll().filter((o) => /^f/.test(String(o.id)) && !(o.id in this._dwStore()) && o.src === "read" && ["door", "window", "passage"].includes(o.k)).slice(0, 300).map((o) => {
        // to the outside: a window on the outer line, or a door whose other side is outside the house's walls or an
        // outdoor room (a balcony); a doorway onto a stairwell inside the building is not (no daylight comes from it)
        const od = this._dwOutdoor(), sky = o.k === "window" || this._dwOutSide(o) !== 0 || [o.a, o.b].some((k) => k && od.has(k));
        const outer = o.k !== "passage" && sky && (shaped ? this._dwOuter(o) : this._dwOutSide(o) !== 0);
        const out = outer ? this._dwSideOf(o, "out") || -(this._dwSideOf(o, o.a) || 1) : 0;
        return [o.k, ...["x1", "y1", "x2", "y2"].map((c) => +Number(o[c]).toFixed(2)), out, t];
      });
    } catch (_e) {
      return null;
    }
  },

  _dwGet(id) {
    if (!id) return null;
    return this._dwAll().find((o) => o.id === id) || null;
  },

  /** An opening becomes a stored one when the user acts on it. Returns its stored id. Inside _change. */
  _dwKeep(id) {
    const store = this._dwStore();
    if (store[id]) return id;
    const f = this._dwAll().find((o) => o.id === id);
    if (!f) return null;
    const nid = id.startsWith("u:") ? `b${this._dwSig(f)}` : `o${this._dwSig(f)}`;
    if (!store[nid]) store[nid] = { k: f.k, x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, a: f.a || "", b: f.b || "", src: f.src === "bar" ? "bar" : f.src === "hand" ? "hand" : "read", c: [] };
    if (this.s.sel === `op:${id}`) this.s.sel = `op:${nid}`;
    return nid;
  },

  /** D-18: an opening's kind is known when the user chose it (kc 2), a device assigned to it set it (kc 1), or it is
   *  the user's own (a bar, + Opening). Otherwise DF's guess from the picture only draws it, and its name says
   *  "opening": nothing to review. */
  _dwKnown(o) {
    return !!(o && (o.kc || o.found || o.src === "hand" || o.src === "bar"));
  },

  /** 0.15.18 (M-3): drawn as a door or window only when the user said what it is (chose its kind, a preset or anything
   *  in "What it is": kc 2) or added it (+ Opening). A kind read from the picture, an old bar or a device is a guess,
   *  so those keep their setup line. */
  _dwDrawn(o) {
    return !!(o && o.k !== "passage" && (o.kc === 2 || o.src === "hand" || (this.s.dwDraft && this.s.dwDraft.op === o.id)));
  },

  /** S-1: the opening an action in the side panel is for: an opened suggestion's, else the selected one. */
  _dwOpEl(el) {
    const w = el && el.closest && el.closest("[data-dwop]");
    return w ? w.dataset.dwop : String(this.s.sel || "").slice(3);
  },

  /** S-1 (P1): done = drawn (its kind confirmed) with its devices; assigned but not confirmed yet = "Check". */
  _dwDone1(o) {
    return !!(o && (o.c || []).length && (o.kc === 2 || o.src === "hand") && o.k !== "passage");
  },

  /** Where the setup line of an opening runs: on it, or just inside its first room when it is drawn (0.15.17), so the
   *  drawing stays readable. Labels and badges follow it (O-2). */
  _dwLineGeo(o, _Tpx) {
    // OB-2 (John 11 Dec 19:56-19:59): no offset any more: the line, its round ends, the grab area, the label and the ✓
    // sit on the opening itself (a moved line left the window behind it, and the line could not be grabbed)
    return o;
  },

  /** The wall thickness on screen, in the plan's own px. */
  _dwTpx(o) {
    const VW = this._vpW || 800, rd = this._rdRead(), t = o ? this._dwWallT(o) : null;
    if (t) return Math.max(4, (t / rd.W) * VW);
    return rd && rd.t ? Math.max(4, (rd.t / rd.W) * VW) : Math.max(4, VW * 0.012);
  },

  /** WT-1 (John 12 Dec 01:27, his bathroom window's box was taller than its wall): the thickness of an opening's own
   *  wall, in picture px, measured across the line just past its two ends (where the wall goes on), the middle of what
   *  is found; null when fewer than two places can be measured (then the plan's thickness, as before). A run that
   *  reaches the end of the look (a wall running along the line, a corner) is not counted. Measured on the wall's solid
   *  part (John 01:36): its thin edge lines (a light outer line, a dark inner line) are left showing, as they run on. */
  /** WT-1: the solid part of a wall run found in the read picture, in read px: in the picture itself, across the run,
   *  the longest stretch of pixels close to the run's own middle colour; null without the picture's pixels. */
  _dwWallCore(px, py, nx, ny, run) {
    const r = this._rdRead(), pix = this._rd && this._rd.pix;
    if (!pix || !r) return null;
    const k = pix.W / r.W, n = Math.max(2, Math.round((run.len + 2) * k)), c0 = run.mid - (run.len + 2) / 2, cols = [];
    for (let i = 0; i < n; i++) {
      const d = c0 + (i + 0.5) / k, X = Math.round((px + nx * d) * k), Y = Math.round((py + ny * d) * k);
      if (X < 0 || Y < 0 || X >= pix.W || Y >= pix.H) return null;
      const j = (Y * pix.W + X) * 4;
      cols.push([pix.d[j], pix.d[j + 1], pix.d[j + 2]]);
    }
    const mid = [0, 1, 2].map((j) => cols.map((q) => q[j]).sort((a, b) => a - b)[cols.length >> 1]);
    let bestL = 0, cur = 0;
    for (const q of cols) {
      cur = Math.max(...[0, 1, 2].map((j) => Math.abs(q[j] - mid[j]))) <= 24 ? cur + 1 : 0;
      bestL = Math.max(bestL, cur);
    }
    // only the edge lines are taken off: a wall drawn with a pattern (hatching, texture) keeps its whole run
    const core = bestL / k;
    return core >= run.len * 0.8 ? Math.min(run.len, core) : run.len;
  },

  _dwWallT(o) {
    const r = this._rdRead();
    if (!r || !r.wall || !o) return null;
    const key = `${o.x1},${o.y1},${o.x2},${o.y2}`, c = (this._dwWtC = this._dwWtC && this._dwWtC.r === r ? this._dwWtC : { r, m: new Map() });
    if (c.m.has(key)) return c.m.get(key);
    const mx = ((o.x1 + o.x2) / 2 / 100) * r.W, my = ((o.y1 + o.y2) / 2 / 100) * r.H;
    const vx = ((o.x2 - o.x1) / 100) * r.W, vy = ((o.y2 - o.y1) / 100) * r.H, L = Math.hypot(vx, vy) || 1, ux = vx / L, uy = vy / L, nx = -uy, ny = ux;
    const t = Math.max(2, r.t || 4), lim = Math.round(2 * t), half = L / 2, got = [];
    for (const a of [half + 1.5 * t, half + 3 * t, -half - 1.5 * t, -half - 3 * t]) {
      const px = mx + ux * a, py = my + uy * a;
      const wall = (d) => { const X = Math.round(px + nx * d), Y = Math.round(py + ny * d); return X >= 0 && Y >= 0 && X < r.W && Y < r.H && !!r.wall[Y * r.W + X]; };
      let run = null, best = null;
      for (let d = -lim; d <= lim + 1; d++) {
        const w = d <= lim && wall(d);
        if (w && run == null) run = d;
        if (!w && run != null) {
          const mid = (run + d - 1) / 2, len = d - run;
          if (len >= 2 && run > -lim && d <= lim && (best == null || Math.abs(mid) < Math.abs(best.mid))) best = { mid, len };
          run = null;
        }
      }
      if (best) got.push(this._dwWallCore(px, py, nx, ny, best) || best.len);
    }
    let v = null;
    if (got.length >= 2) {
      got.sort((p, q) => p - q);
      v = got.length % 2 ? got[(got.length - 1) / 2] : (got[got.length / 2 - 1] + got[got.length / 2]) / 2;
    }
    c.m.set(key, v);
    return v;
  },

  /** The name: the user's own (D-12), else the room(s), the kind when known (D-18) and a number when a room has several
   *  of the same name (D-21). */
  _dwName(o) {
    if (!o) return "";
    if (o.nm) return o.nm;
    const kind = (this._dwKnown(o) && DW_WORD[o.k]) || "opening";
    const cap = (t) => t.replace(/^./, (c) => c.toUpperCase());
    const nm2 = (r) => (r === "out" ? "" : r ? this._roomName(r) : "");
    // N-1: the number is given when its devices are assigned (no), never shown before; a name the user gave wins
    const a = nm2(o.a), b = nm2(o.b), n = o.no ? ` ${o.no}` : "";
    if (!a && !b) return `${cap(kind)}${n}`;
    if (a && b) return `${a} ↔ ${b} ${kind}${n}`;
    return `${a || b} ${kind}${n}`;
  },

  /** D-18: the kind its devices give an opening: a door contact or a lock → door, a window contact → window (both:
   *  door, a balcony door), a garage door → garage (0.15.17); shutters say nothing (null). DF's own reading of a device (_openAs), nothing new. */
  _dwKindOf(o) {
    let door = false, win = false;
    for (const c of (o && o.c) || []) {
      const st = this._hass && this._hass.states[c[0]];
      if (st && st.attributes.device_class === "garage_door") return "garage"; // 0.15.17
      if (c[1] === "lock") door = true;
      else if (c[1] === "state") {
        const as = this._openAs(c[2]);
        if (as === "door") door = true;
        else if (as === "window") win = true;
      }
    }
    return door ? "door" : win ? "window" : null;
  },

  /** The entity a device or part gives an opening, and what it does there. */
  _dwEnt(key) {
    if (String(key).startsWith("entity:") && !this.byId.get(key)) {
      const eid = key.slice(7), st = this._hass && this._hass.states[eid];
      if (eid.startsWith("cover.")) return { eid, role: "shutter" };
      if (eid.startsWith("lock.")) return { eid, role: "lock" };
      if (eid.startsWith("binary_sensor.") && st && ["door", "window", "opening", "garage_door"].includes(st.attributes.device_class)) return { eid, role: "state" };
      return null;
    }
    const eid = this._openingEnt(key);
    if (eid) return { eid, role: eid.startsWith("cover.") ? "shutter" : "state" };
    const d = this.byId.get(key);
    const lock = d && !d.split && !d.loose ? (d.entities || []).map((x) => x.entity_id).find((e) => e.startsWith("lock.")) : d && d.entity_id && d.entity_id.startsWith("lock.") ? d.entity_id : null;
    return lock ? { eid: lock, role: "lock" } : null;
  },

  /** Which stored opening an entity is connected to. */
  _dwOf(eid) {
    for (const [id, o] of Object.entries(this._dwStore())) if ((o.c || []).some((c) => c[0] === eid)) return id;
    return null;
  },

  _dwBar(key) {
    const op = (this.work.positions[key] || {}).opening;
    return op && op.x1 != null && this._openingEnt(key) ? { x1: op.x1, y1: op.y1, x2: op.x2, y2: op.y2 } : null;
  },

  // ------------------------------------------------------------------ the devices
  /** The devices of this plan a door or window can use, one row each: door / window contacts, shutters and locks.
   *  Not an appliance's door; for a controller with several parts (Node-RED, a relay box), its shutter parts. */
  _dwDevices() {
    if (!this.work) return [];
    const out = [], seen = new Set(), skip = this._dwSkip(), conn = new Map();
    for (const [id, o] of Object.entries(this._dwStore())) for (const c of o.c || []) conn.set(c[0], id);
    const appliance = (d) => !!this._applType(d.id) || DW_APPL.test(d.name || "");
    for (const d of this.devices) {
      if (!this._inScope(d) || this.skipped.has(d.id) || appliance(d)) continue;
      const room = this.work.positions[d.id] ? this._spotRoom(d.id) || d.area_id : d.area_id;
      // a controller: its shutter parts, each its own row (placed as the controller's part when connected)
      const covers = !d.split && !d.loose ? (d.entities || []).filter((x) => !x.other && x.domain === "cover") : [];
      const ctl = covers.length && (d.entities || []).filter((x) => !x.other && PART_DOMAINS.includes(x.domain)).length > 1;
      if (ctl) {
        for (const x of covers) {
          const key = `entity:${x.entity_id}`;
          if (seen.has(x.entity_id) || this.byId.get(key)) continue;
          seen.add(x.entity_id);
          out.push({ key, d: null, of: d, name: `${d.name} · ${entName(this._hass, x.entity_id)}`, ent: { eid: x.entity_id, role: "shutter" }, room, on: conn.get(x.entity_id) || null, skip: skip.devs.includes(key) });
        }
        continue;
      }
      const ent = this._dwEnt(d.id);
      if (!ent || seen.has(ent.eid)) continue;
      seen.add(ent.eid);
      out.push({ key: d.id, d, name: d.name, ent, room, on: conn.get(ent.eid) || null, skip: skip.devs.includes(d.id) });
    }
    return out;
  },

  /** A device row by its key: the step's list, else the last search results (D-26). */
  _dwRow(key) {
    return this._dwDevices().find((x) => x.key === key) || (this._dwSR || []).find((x) => x.key === key) || null;
  },

  /** 0.15.16 (D-26, rewritten): the opening card's search looks through every device and entity DF knows from Home
   *  Assistant (devices left out by Device inclusion too), by name, entity id, room or model, as the Device Explorer's
   *  search. A device whose door or window entity this is: the device itself; any other entity: a part of its device
   *  (like a controller's shutter); an entity without a device: itself. Role: cover = shutter, lock = lock, else open or
   *  closed. Doors, windows, shutters and locks first; at most 30. */
  _dwSearch(q, opId) {
    const rows = this._dwDevices(), byEid = new Map(rows.map((x) => [x.ent.eid, x])), out = [], seen = new Set();
    const role = (eid) => (eid.startsWith("cover.") ? "shutter" : eid.startsWith("lock.") ? "lock" : "state");
    const openish = (eid) => { const st = this._hass && this._hass.states[eid]; return /^(cover|lock)\./.test(eid) || (st && ["door", "window", "opening", "garage_door"].includes(st.attributes.device_class)); };
    for (const d of this.devices) {
      if (d.split) continue;
      const ents = d.loose ? [d.entity_id] : (d.entities || []).filter((x) => !x.other).map((x) => x.entity_id);
      for (const eid of ents) {
        if (!eid || seen.has(eid)) continue;
        const nmE = entName(this._hass, eid);
        if (![d.name, nmE, eid, d.area_name, d.model].some((v) => String(v || "").toLowerCase().includes(q))) continue;
        seen.add(eid);
        const r = byEid.get(eid);
        if (r) { if (r.on !== opId) out.push(r); continue; }
        const main = !d.loose && this._dwEnt(d.id), own = d.loose || (main && main.eid === eid);
        out.push({ key: own ? d.id : `entity:${eid}`, d: own ? d : null, of: own ? null : d, name: own ? d.name : `${d.name} · ${nmE}`, ent: { eid, role: role(eid) }, room: d.area_id, on: this._dwOf(eid), skip: false });
      }
    }
    out.sort((a, b) => !openish(a.ent.eid) - !openish(b.ent.eid) || a.name.localeCompare(b.name));
    return (this._dwSR = out.slice(0, 30));
  },

  /** What DF is sure of: a device and the user's own bar; or a room's only opening to the outside, for every device of
   *  that room DF recommends for it (several per opening is normal: two leaves' contacts and a shutter). Inner doors
   *  are never suggested (D-2). */
  _dwSugg() {
    if (!this.work) return [];
    const all = this._dwAll(), skip = this._dwSkip(), out = [], taken = new Set();
    for (const u of all.filter((o) => o.id.startsWith("u:"))) {
      const own = u.keys || [u.key], keys = [...own, ...Object.keys(this.work.positions).filter((k) => !own.includes(k) && own.includes((this.work.positions[k].opening || {}).link) && this._dwEnt(k) && !this._dwOf(this._dwEnt(k).eid))];
      for (const k of keys) taken.add(k);
      out.push({ key: u.key, keys, op: u, why: "bar" });
    }
    if (!this._dwShaped().length) return out;
    for (const x of this._dwDevices().filter((q) => !q.on && !q.skip)) {
      if (taken.has(x.key) || !x.room) continue;
      const cand = all.filter((o) => (o.a === x.room || o.b === x.room) && this._dwOuter(o) && this._dwRec(x.ent, o));
      if (cand.length !== 1 || skip.sug.includes(`${x.key}>${cand[0].id}`)) continue;
      out.push({ key: x.key, keys: [x.key], op: cand[0], why: "one" });
    }
    return out;
  },

  /** Connects one device to a stored opening (decision 2): the opening takes what the device does; the device keeps
   *  its place, or gets an approximate one next to the opening. Inside _change. */
  _dwAttach(id, key, row) {
    const store = this._dwStore(), o = store[id], ent = row ? row.ent : this._dwEnt(key);
    if (!o || !ent) return false;
    const was = this._dwOf(ent.eid);
    if (was && was !== id) this._dwDetach(was, ent.eid);
    o.c = (o.c || []).filter((c) => c[0] !== ent.eid);
    const P = this.work.positions;
    if (!P[key]) {
      // next to the opening, on its first room's side, a little in from the wall (approximate: to check in step 4)
      const L = this._dwLen(o), along = o.c.length && L ? (o.c.length % 2 ? -1 : 1) * Math.min(0.3, 2.5 / L) : 0;
      P[key] = { ...this._dwBeside(o, 0.5 + along), approx: true };
      if (row && row.of) P[key].of = row.of.id;
    }
    // the card draws a connected sensor or shutter as its bar, as it always has: made here, kept by _dwSync
    const made = ent.role !== "lock" && !P[key].opening && this._openingEnt(key) ? 1 : 0;
    o.c.push([ent.eid, ent.role, key, made]);
    // D-18: assigning sets the kind (the user's assign is the confirmation); a kind the user chose stays
    if (o.kc !== 2 && o.src === "read") {
      const k = this._dwKindOf(o);
      if (k) Object.assign(o, { k, kc: 1 });
    }
    this._dwFill(o); // 0.15.17
    // N-1: assigned, it gets its name's number: the next free one for its kind in its room (rooms), none when it is the
    // only one of its kind there; kept from then on (a name the user gave wins)
    if (!o.nm && !o.no) {
      const rk = (q) => [q.a, q.b].filter((r) => r && r !== "out").sort().join("|");
      if (this._dwAll().filter((q) => rk(q) === rk(o) && q.k === o.k).length > 1) o.no = 1 + Math.max(0, ...Object.values(this._dwStore()).filter((q) => q !== o && rk(q) === rk(o) && q.k === o.k).map((q) => q.no || 0));
    }
    this._dwSync(id);
    return true;
  },

  /** N-1c: the centre of a marker of w × h screen px beside the middle of an opening, on a room's side, its near edge
   *  4 px past the opening's drawing (the wall and the setup line) plus `after` px (a marker already there). d: the
   *  distance used, in screen px, to stack the next one. */
  _dwBesidePx(o, room, after, [w, h]) {
    const VW = this._vpW || 800, VH = this._vpH || 500, zt = this._zt() || 1, dxp = ((o.x2 - o.x1) / 100) * VW, dyp = ((o.y2 - o.y1) / 100) * VH, L = Math.hypot(dxp, dyp) || 1;
    const sg = this._dwSideOf(o, room) || 1, nx = (-dyp / L) * sg, ny = (dxp / L) * sg;
    const near = after || (this._dwTpx() * zt) / 2 + 14, d = near + (Math.abs(nx) * w) / 2 + (Math.abs(ny) * h) / 2;
    const mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2;
    return { x: +clamp(mx + (nx * d * 100) / (VW * zt), 0.5, 99.5).toFixed(3), y: +clamp(my + (ny * d * 100) / (VH * zt), 0.5, 99.5).toFixed(3), d: d + (Math.abs(nx) * w) / 2 + (Math.abs(ny) * h) / 2 };
  },

  /** A point next to an opening, a fraction f along it, on its first room's side, a little in from the wall. */
  _dwBeside(o, f, d = 2.5) {
    const R = this._ratio(), mx = o.x1 + (o.x2 - o.x1) * f, my = o.y1 + (o.y2 - o.y1) * f, vx = (o.x2 - o.x1) * R, vy = o.y2 - o.y1, L = Math.hypot(vx, vy) || 1;
    let nx = -vy / L, ny = vx / L;
    const inA = (sg) => o.a && o.a !== "out" && this._dwRoomAt(mx + (sg * nx * 2.5) / R, my + sg * ny * 2.5) === o.a;
    if (!inA(1) && inA(-1)) { nx = -nx; ny = -ny; }
    return { x: +clamp(mx + (nx * d) / R, 0.5, 99.5).toFixed(3), y: +clamp(my + ny * d, 0.5, 99.5).toFixed(3) };
  },

  /** The motorised shutters of a stored opening that share it in sections (D-7), in the order connected. */
  _dwSecs(o) {
    const sh = ((o && o.c) || []).filter((c) => c[1] === "shutter");
    if (sh.length < 2) return [];
    // 0.15.17: in the order of their slots (shutter 1 = the left part as seen from the room), so Swap moves the sections
    const sl = this._dwSlots(o);
    return sh.sort((p, q) => (sl[p[0]] === "s1") - (sl[q[0]] === "s1"));
  },

  /** 0.15.14 (D-7): the bars connecting made follow their opening, as one rule. Two or more motorised shutters split
   *  it into sections, evenly in the order connected unless the user moved a divider (keep); each shutter's bar is its
   *  section, and a marker DF placed sits next to it. The other made bars: the first (or the user's own bar) the whole
   *  opening, the rest linked to it. Inside _change or a gesture. */
  _dwSync(id, keep) {
    const o = this._dwStore()[id];
    if (!o) return;
    // FD-1: the doorway DF found where this opening is takes its mark, once (the mark stays when the opening moves)
    if (!o.fs) {
      const f = this._dwFound().find((q) => this._dwSame(o, q));
      if (f) o.fs = this._dwSig(f);
    }
    const P = this.work.positions, c = o.c || [], sh = this._dwSecs(o);
    for (const x of c) if (!sh.includes(x) || !keep) x.length = Math.min(x.length, 4);
    if (sh.length && (!keep || sh.some((x) => x.length < 6))) sh.forEach((x, i) => { x.length = 4; x.push(+(i / sh.length).toFixed(4), +((i + 1) / sh.length).toFixed(4)); });
    const f = (v) => +v.toFixed(3), seg = (a, b) => ({ x1: f(o.x1 + (o.x2 - o.x1) * a), y1: f(o.y1 + (o.y2 - o.y1) * a), x2: f(o.x1 + (o.x2 - o.x1) * b), y2: f(o.y1 + (o.y2 - o.y1) * b) });
    let base = (c.find((x) => !x[3] && x.length < 6 && P[x[2]] && P[x[2]].opening && P[x[2]].opening.x1 != null) || [])[2] || null, n = 0;
    for (const x of c) {
      const pos = P[x[2]];
      if (!x[3] || !pos) continue;
      if (x.length >= 6) {
        pos.opening = seg(x[4], x[5]);
        if (pos.approx) Object.assign(pos, this._dwBeside(o, (x[4] + x[5]) / 2));
      } else if (!base) {
        pos.opening = seg(0, 1);
        base = x[2];
      } else pos.opening = { link: base, side: n++ % 2 ? -1 : 1 };
    }
    this._dwRetire(id);
  },

  /** Connects devices to an opening (any kind of id). Inside _change; returns the stored id. */
  _dwConnect(opId, keys) {
    const id = this._dwKeep(opId);
    if (!id) return null;
    const rows = this._dwDevices();
    for (const k of keys) this._dwAttach(id, k, rows.find((x) => x.key === k) || this._dwRow(k));
    const o = this._dwStore()[id];
    // F-1 (John 13 Dec 12:00): the shape follows the devices here too, as when sorting them: each new device goes to its
    // likely group (a shutter motor to Shutter, a curtain robot to Inside), the others keep theirs; then the shutter or
    // covering it needs is added
    const items = this._dwItems({ ...o, id });
    for (const x of items) if (keys.includes(x.key)) x.slot = { p: "pw", s: "s0", c: "c0", l: "l" }[this._dwGroupOf(o, x.eid, x.role, x.key)] || x.slot;
    this._dwFollow(o, items);
    this._dwPut(o, items, id);
    this.s.dwLast = { ...(this.s.dwLast || {}), [o.a || "-"]: id, [o.b || "-"]: id };
    // D-8: the result shows where the user looks: the opening and the new rows flash green
    this.s.dwFlash = { op: id, keys };
    clearTimeout(this._dwFlT);
    this._dwFlT = setTimeout(() => {
      this.s.dwFlash = null;
      this._render();
    }, 1600);
    return id;
  },

  /** The message after assigning (D-14): what was assigned, or moved from another opening (D-26); when its devices
   *  don't tell door or window (shutters alone), it asks once (D-18). */
  _dwToastAssigned(id, keys, from) {
    const o = this._dwGet(id);
    if (!o) return;
    const row = this._dwRow(keys[0]), nmO = this._dwName(o);
    let text = from ? `${row ? row.name : "Device"} moved from ${from} to ${nmO}` : keys.length > 1 ? `${keys.length} devices assigned to ${nmO}` : `${row ? row.name : "Device"} assigned to ${nmO}`;
    let acts = null;
    if (!this._dwKnown(o) && o.k !== "passage") {
      text += `. ${nmO.replace(/^./, (c) => c.toUpperCase())}: a door or a window?`;
      acts = [["dwkindq", "Door", { op: id, k: "door" }], ["dwkindq", "Window", { op: id, k: "window" }]];
    }
    this._toast(text, true, acts);
  },

  _dwDetach(id, eid) {
    const o = this._dwStore()[id];
    if (!o) return;
    const c = (o.c || []).find((x) => x[0] === eid);
    o.c = (o.c || []).filter((x) => x[0] !== eid);
    if (c && c[3] && this.work.positions[c[2]]) delete this.work.positions[c[2]].opening;
    // UA-1 (John 12 Dec 13:24): the shape follows what is left, as it does when a device is moved between parts:
    // one shutter left of two → one shutter; the last one gone → no shutter (one without a device stays, MS-1)
    const items = this._dwItems({ ...o, id });
    this._dwFollow(o, items);
    o.sl = Object.fromEntries(items.filter((x) => x.slot).map((x) => [x.eid, x.slot]));
    this._dwSync(id);
  },

  /** Removes an opening: an auto-created one is not offered again, the bars it gave go, its devices stay. */
  _dwRemove(id) {
    const store = this._dwStore(), skip = this._dwSkip(), o = this._dwGet(id);
    if (!o) return;
    if (id.startsWith("u:")) {
      for (const k of o.keys || [o.key]) if (!skip.bars.includes(k)) skip.bars.push(k);
      return;
    }
    if (o.src === "read" && !skip.found.includes(this._dwSig(o))) skip.found.push(this._dwSig(o));
    if (store[id]) {
      for (const c of o.c || []) {
        if (c[3] && this.work.positions[c[2]]) delete this.work.positions[c[2]].opening;
        else if (o.src === "bar" && !skip.bars.includes(c[2])) skip.bars.push(c[2]);
      }
      delete store[id];
    }
  },

  /** The step's tick: every door / window device connected, or marked "not on an opening". */
  _dwDone() {
    if (!this.work) return false;
    try {
      const rows = this._dwDevices();
      // MG-1: a device whose own bar was kept as it is counts as done (existing users are not sent back to step 3)
      const kept = this._dwSkip().bars;
      return rows.length > 0 && rows.every((x) => x.on || x.skip || kept.includes(x.key));
    } catch (_e) {
      return false;
    }
  },

  // ------------------------------------------------------------------ a new opening (drop or "+ Opening")
  /** DF proposes an opening at p: the gap in the wall there (Re-Shape wlGapAt), else one of a set size along the
   *  nearest wall (John 12:13). Nothing is created before Create (& connect). */
  _dwPropose(p, key) {
    // 0.15.16 (D-29): a mark at the click at once ("Finding the opening…"); the search runs on the next frame, so the
    // user sees that something happens even when the picture still has to be read
    if (!this._rdRead()) {
      this.s.dwFinding = { x: p.x, y: p.y };
      this._render();
      setTimeout(() => {
        this.s.dwFinding = null;
        this._dwPropose2(p, key);
      }, 40);
      return;
    }
    this._dwPropose2(p, key);
  },

  _dwPropose2(p, key) {
    const r = this._rdNow();
    let geo = null;
    if (r) {
      try {
        const g = wlGapAt(r, (p.x / 100) * r.W, (p.y / 100) * r.H);
        if (g) geo = { x1: (g.x1 / r.W) * 100, y1: (g.y1 / r.H) * 100, x2: (g.x2 / r.W) * 100, y2: (g.y2 / r.H) * 100 };
      } catch (_e) { /* none */ }
    }
    if (!geo) {
      // a set size: 0.9 m on a measured plan (else 5 % of the plan's width), along the nearest wall
      let hz = true, cx = p.x, cy = p.y;
      if (r && r.wall) {
        const t = Math.max(2, r.t), X = Math.round((p.x / 100) * r.W), Y = Math.round((p.y / 100) * r.H), lim = Math.round(4 * t);
        let best = null;
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          for (let st = 0; st <= lim; st++) {
            const xx = X + dx * st, yy = Y + dy * st;
            if (xx < 0 || yy < 0 || xx >= r.W || yy >= r.H) break;
            if (!r.wall[yy * r.W + xx]) continue;
            if (!best || st < best.st) {
              let e = st;
              while (e < st + 3 * t) {
                const x2 = X + dx * e, y2 = Y + dy * e;
                if (x2 < 0 || y2 < 0 || x2 >= r.W || y2 >= r.H || !r.wall[y2 * r.W + x2]) break;
                e++;
              }
              best = { st, dx, dy, mid: (st + e - 1) / 2 };
            }
            break;
          }
        }
        if (best) {
          hz = best.dx === 0;
          if (hz) cy = ((Y + best.dy * best.mid) / r.H) * 100;
          else cx = ((X + best.dx * best.mid) / r.W) * 100;
        }
      }
      const plan = this._plan(), sc = this._scale();
      const half = sc.x && plan && plan.width ? (hz ? 0.45 / ((sc.x * plan.width) / 100) : 0.45 / ((sc.y * plan.height) / 100)) : hz ? 2.5 : 2.5 * this._ratio();
      geo = hz ? { x1: cx - half, y1: cy, x2: cx + half, y2: cy } : { x1: cx, y1: cy - half, x2: cx, y2: cy + half };
    }
    for (const k of ["x1", "y1", "x2", "y2"]) geo[k] = +clamp(geo[k], 0, 100).toFixed(3);
    const row = key ? this._dwRow(key) : null;
    // D-30: the device's room first (a suggestion's opening is in that room), else the two sides
    const [a, b] = this._dwSides(geo), rm = this._dwRooms(geo, row ? row.room : "");
    const dc = row && row.ent.role === "state" ? ((this._hass.states[row.ent.eid] || {}).attributes || {}).device_class : null;
    const kind = row ? (row.ent.role === "lock" || dc === "door" || dc === "garage_door" ? "door" : "window") : a && b ? "door" : "window";
    this.s.dwNew = { ...this._straightLine(geo), k: kind, key: key || null, a: rm.a, b: rm.b }; // O-16
    this.s.dwAdd = false;
    this.s.sel = null;
    this._render();
  },

  _dwCreate() {
    const nw = this.s.dwNew;
    if (!nw) return;
    let id = null;
    this._change(() => {
      id = `h${Date.now().toString(36)}`;
      // D-30: the rooms where it is now, its device's room first
      const row = nw.key && this._dwRow(nw.key), rm = this._dwRooms(nw, row ? row.room : "");
      this._dwStore()[id] = { k: nw.k, kc: 2, x1: nw.x1, y1: nw.y1, x2: nw.x2, y2: nw.y2, a: rm.a, b: rm.b, src: "hand", c: [] };
      if (nw.key) this._dwConnect(id, [nw.key]);
      this.s.dwNew = null;
      this.s.sel = `op:${id}`;
    });
    const o = this._dwGet(id);
    if (nw.key) this._dwToastAssigned(id, [nw.key]);
    else this._toast(`${this._dwName(o)} added`);
  },

  /** The opening within reach of p (% of the plan), the nearest. */
  _dwNear(p) {
    let best = null, bd = 3;
    for (const o of this._dwAll()) {
      const dist = this._dwDist(o, p);
      if (dist < bd) { bd = dist; best = o; }
    }
    return best;
  },

  /** D-8: while a device is dragged over the plan: the opening under the pointer lights up; over none, a dashed "New
   *  opening here". Redraws the overlay only when that changes. */
  _dwDragOver(p) {
    const s = this.s, o = p ? this._dwNear(p) : null;
    const at = p && !o ? { x: Math.round(p.x * 4) / 4, y: Math.round(p.y * 4) / 4 } : null;
    const was = `${s.dwDropOp || ""}|${s.dwDropAt ? `${s.dwDropAt.x},${s.dwDropAt.y}` : ""}`;
    s.dwDropOp = o ? o.id : null;
    s.dwDropAt = at;
    if (was !== `${s.dwDropOp || ""}|${at ? `${at.x},${at.y}` : ""}`) this._renderOverlay();
  },

  /** A device dropped on the plan: onto the opening there; with none there, DF proposes one. */
  _dwDrop(key, p) {
    const row = this._dwDevices().find((x) => x.key === key);
    if (!row) {
      const d = this.byId.get(key);
      this._toast(`${d ? d.name : "This device"} has no door or window sensor, shutter or lock`, false);
      return;
    }
    const best = this._dwNear(p);
    if (!best) {
      this._dwPropose(p, key);
      return;
    }
    let id = null;
    const from = row.on && row.on !== best.id ? this._dwName(this._dwGet(row.on)) : "";
    this._change(() => {
      id = this._dwConnect(best.id, [key]);
      // D-20: a device dropped on a passage says DF's guess was wrong: something there opens and closes
      const st = id && this._dwStore()[id];
      if (st && st.k === "passage") Object.assign(st, { k: "door", kc: 1 });
    });
    this._dwToastAssigned(id, [key], from);
  },

  // ------------------------------------------------------------------ the plan
  /** What the plan draws for an opening, as the Legend names it (H5): selected, connected, passage, yours, DF's. */
  _dwCls(o) {
    const sel = String(this.s.sel || "").startsWith("op:") ? this.s.sel.slice(3) : null;
    return o.id === sel ? "sel" : (o.c || []).length ? "conn" : o.k === "passage" ? "pass" : o.found ? "yours" : "df";
  },

  /** 0.15.14 (H5), 0.15.15 (H11): the Legend of Doors & windows: exactly what the plan draws now, each drawn as the
   *  plan draws it and only when present, then the other layers switched on in Layers (_lgLayerChips). Starts
   *  collapsed; hovering an entry lights those up on the plan; Layers → Legend hides it. */
  _dwFootHtml() {
    const s = this.s, all = this._dwAll(), has = new Set(all.map((o) => this._dwCls(o)));
    const sug = this._dwSugg().length > 0;
    // H11b: each swatch from DW_LOOK, the plan's own table; an entry only for what the plan draws now (_dwCls)
    const sw = dwSwatch;
    const chip = (k, swatch, label) => `<span class="lgchip" data-lg="dw:${k}" title="${esc(label)}">${swatch}<span class="lgl">${esc(label)}</span></span>`;
    // LG-2 (John 12 Dec 02:52): only what you meet when you first open this step, the codes DF chose (as it was at
    // first, 3-5 entries); the rest is in the guide (i), "Understanding openings"
    const out = [];
    if (has.has("df")) out.push(chip("df", sw("df"), "Found by DF"));
    if (has.has("pass") && s.layers.passages === true) out.push(chip("pass", sw("pass"), "Passage, open floor")); // PS-1
    if (sug) out.push(chip("sug", `<b class="lgbadge dwsg">Suggested</b>`, "Suggested by DF"));
    if (all.some((o) => (o.c || []).length && !this._dwDone1(o))) out.push(chip("chk", `<b class="lgbadge dwbdg chk">Check</b>`, "To check"));
    if (has.has("conn")) out.push(chip("conn", `${sw("conn")}<b class="lgbadge dwok">✓</b>`, "Assigned"));
    out.push(...this._lgLayerChips().filter((c) => c.includes('data-lg="ly:approx"')));
    const open = s.legendOpen !== false; // LG-3 (John 02:54): open at first; ^ folds it to its title, and back
    return `<div class="planfoot"><div class="lgcard ${open ? "open" : ""}">
      <div class="lgleft"><div class="lghd"><span class="asi"><ha-icon icon="mdi:map-legend"></ha-icon></span><b>Legend</b><button class="lginfo" data-act="ophelp" aria-label="Understanding openings" title="Understanding openings">i</button>
        <span style="flex:1"></span>${out.length ? `<button class="small" data-act="lgtog" aria-expanded="${open}" aria-label="${open ? "Collapse" : "Expand"} the legend"><span class="${open ? "flip" : ""}" style="display:flex">${SVG.down}</span></button>` : `<span class="lgnone">Nothing to explain on this plan</span>`}</div>
        ${open && out.length ? `<div class="lgchips">${out.join("")}</div>` : ""}</div>
      </div></div>`;
  },

  /** 0.15.16 (D-33): "Understanding openings", the guide of step 3: the same dialog as "Understanding device markers"
   *  (mkhelp), its titles the Legend's words, every picture drawn from DW_LOOK on a tile of the plan's colour. Texts: John
   *  10-11 Dec; 0.15.20: the open look (O-14), the lock and single sliding rows, "Its number" and "Assigned" updated. */
  _opHelpHtml() {
    const tile = (h) => `<span class="mkdemo optile">${h}</span>`;
    const row = (pic, t, d) => `<div class="mkrow">${tile(pic)}<span class="mkt"><b>${t}</b><small>${dfTerms(d)}</small></span></div>`;
    const sw = (k) => dwSwatch(k, 64);
    const grp = (title, rows, note = "") => `<div class="mkgrp"><div class="ash">${title}</div>${note ? `<p class="opnote">${dfTerms(note)}</p>` : ""}${rows.join("")}</div>`;
    const svg = (w, h, inner) => `<svg class="lgln" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${inner}</svg>`;
    return `<div class="modal" data-act="modalbg"><div class="dialog stickyacts mkhelp ophelp" role="dialog" aria-modal="true" aria-label="Understanding openings">
      <div class="inchd"><span class="asi big"><ha-icon icon="mdi:door"></ha-icon></span><span class="ast"><h2>Understanding openings</h2><small>A visual guide to your doors and windows</small></span><button class="small" data-act="dlgx" aria-label="Close">✕</button></div>
      <p class="optop">${dfTerms("DF automatically finds openings on your floorplan. Assign devices to the doors and windows you want to monitor or control. Openings without devices do not affect your dashboard.")}</p>
      ${grp("Opening appearance", [
        row(sw("df"), "Found by DF", "A door or window DF found on your floorplan. Check its ends and its type."),
        row(sw("yours"), "Your opening", "A door or window you added yourself."),
        row(sw("pass"), "Passage, open floor", "Open floor between rooms. Nothing opens or closes, so it takes no devices. Drop one on it and it becomes a door."),
        row(`${sw("df")}<b class="lgbadge dwsg opbadge">Suggested</b>`, "Suggested by DF", "DF thinks some of your devices belong here. Open it to Assign them or Dismiss."),
        row(`<b class="lgbadge dwbdg chk opbadge">Check</b>`, "To check", "Devices are assigned, but nobody has confirmed what it is yet. Open it and press Looks right, or change what is wrong."),
        row(`${sw("conn")}<b class="lgbadge dwok opbadge">✓</b>`, "Assigned", "One or more devices are assigned to this opening. Once DF draws it, a green tick takes the place of the line. The tick indicates successful setup, not whether it is closed or locked."),
        row(`<b class="lgbadge dwnum">2</b>`, "Its number in the list", "The same number as in the suggestions, or in the room you're working in."),
      ])}
      ${grp("How DF draws them", [
        row(opTile({ k: "door", st: {} }, 64, 30), "Door", "Drawn closed while you edit. The dashboard shows it open or closed."),
        row(opTile({ k: "door", pn: 2, st: {} }, 64, 30), "Double door", "Two panels, each can have its own sensor."),
        row(opTile({ k: "door", mo: "sliding", pn: 1, sd: 2, mt: "glass", st: {} }, 64, 30), "Sliding door", "One panel that slides into the wall. Glass is pale with a grey edge."),
        row(opTile({ k: "door", mo: "sliding", pn: 2, mt: "glass", st: {} }, 64, 30), "Double sliding", "Two panels that slide towards the middle."),
        row(opTile({ k: "door", lock: true, st: { lock: true } }, 64, 30), "Lock", "A door with a lock assigned shows a padlock, open or closed as the lock is."),
        row(opTile({ k: "door", st: { open: [true, true] } }, 64, 30), "Open", "On the dashboard the door keeps its colours. The free part of the opening turns blue, red when it is an alert."),
        row(opTile({ k: "window", pn: 2, st: {} }, 64, 30), "Window", "Windows are drawn inside the wall."),
        row(opTile({ k: "window", sh: { t: "roller", n: 1 }, st: {} }, 64, 34), "Shutter", "A box outside the window, never deeper than the wall."),
        row(opTile({ k: "window", cv: { t: "curtain", n: 2, lt: "light" }, out: -1, st: {} }, 64, 34), "Curtain", "On the inside. Closed, its two halves meet in the middle."),
        row(opTile({ k: "window", cv: { t: "roller", n: 1, lt: "dark" }, out: -1, st: { cov: [0, 0] } }, 64, 34), "Roller, blackout", "On the inside. A blackout one is darker; one that lets light in is pale."),
        row(opTile({ k: "garage", st: {} }, 64, 30), "Garage door", ""),
        row(opTile({ k: "gate", st: {} }, 64, 30), "Gate", ""),
      ], "A door or window is drawn as what it is once you choose its kind. Floor settings choose how the plan's own drawing of it is hidden.")}
      ${grp("While you edit", [
        row(svg(64, 16, `<line x1="8" y1="8" x2="56" y2="8" stroke="#fff" stroke-width="11" stroke-linecap="round"/><line x1="8" y1="8" x2="56" y2="8" stroke="var(--df-primary)" stroke-width="7" stroke-linecap="round"/><circle cx="8" cy="8" r="4.5" fill="#fff" stroke="var(--df-primary)" stroke-width="2"/><circle cx="56" cy="8" r="4.5" fill="#fff" stroke="var(--df-primary)" stroke-width="2"/>`), "Selected opening", "Drag the line to move it, or a round end to resize it. It snaps to the nearest wall; hold Alt to place it freely."),
        row(sw("new"), "New opening", "Not created yet. Check its ends, then Create & assign."),
      ])}
      ${grp("Device relationships", [
        row(`<span class="lgmk"><ha-icon icon="mdi:door"></ha-icon></span><span class="lgmk"><ha-icon icon="mdi:window-shutter"></ha-icon></span>`, "Door & window devices", "Sensors, shutters and locks. One opening can have several; each keeps its own place."),
        row(svg(64, 22, `<line x1="8" y1="5" x2="56" y2="5" stroke="#2e7d32" stroke-width="4" stroke-linecap="round"/><line x1="24" y1="6" x2="16" y2="19" stroke="#333" stroke-width="1.4" stroke-dasharray="3 4"/><line x1="40" y1="6" x2="48" y2="19" stroke="#333" stroke-width="1.4" stroke-dasharray="3 4"/>`), "To its devices", "Lines from an opening to the devices assigned to it."),
        row(`<span class="lgmk ap"></span>`, "Approximate place", "DF put it next to its door or window. Refine it in Place devices."),
      ])}
      ${grp("Additional layers", [
        row(svg(64, 26, `<rect x="6" y="3" width="52" height="20" fill="#7f77dd" fill-opacity=".08" stroke="#7f77dd" stroke-width="2" stroke-dasharray="6 4"/>`), "Room shapes", "Your rooms from Mark rooms. They tell DF which rooms an opening joins."),
        row(`<span class="lgwall"></span>`, "Walls", "The walls DF read from your floorplan. A gap in them is where DF looks for a door or window."),
        row(svg(64, 16, `<path d="M8 4v8M8 8h48M56 4v8" stroke="var(--df-primary)" stroke-width="2" fill="none"/>`), "Measurements", "The lengths you measured in Measure."),
      ], "Switch them on or off in Layers.")}
      <div class="acts"><button class="btn" data-act="dlgx">Close</button></div>
    </div></div>`;
  },

  /** Which openings stand out now: the drag target; the hovered one; a Legend entry's; the openings of the selected
   *  device's room; null = all alike. */
  _dwFocus() {
    const s = this.s, lg = String(this._hovLg || "");
    // D-17: while the opening just assigned flashes, nothing is dimmed
    if (s.dwFlash) return null;
    if (lg.startsWith("dw:") && !s.dwDropOp) {
      const k = lg.slice(3), sug = k === "sug" ? new Set(this._dwSugg().map((g) => g.op.id)) : null, sel = String(s.sel || "").slice(3);
      return new Set(this._dwAll().filter((o) => (sug ? sug.has(o.id) : k === "lines" ? o.id === sel : this._dwCls(o) === k)).map((o) => o.id));
    }
    if (s.dwDropOp) return new Set([s.dwDropOp]);
    // D-17: an opening hovered that no longer exists (stored under a new id) is no focus
    if (s.dwHl && this._dwGet(s.dwHl)) return new Set([s.dwHl]);
    const room = s.dwDev && (this._dwDevices().find((x) => x.key === s.dwDev) || {}).room;
    if (!room) return null;
    return new Set(this._dwAll().filter((o) => o.a === room || o.b === room).map((o) => o.id));
  },

  /** Each opening once (the user's bars are not drawn again under it): the user's own strong, DF's dashed and
   *  lighter, connected ones green; a passage dotted; the selected one in the primary colour with dotted lines to its
   *  devices; the openings in focus stand out, the rest fade. A wide clear line on top takes the click. */
  _dwSvg() {
    if (this.s.tool !== "doors" || !this.work) return "";
    const s = this.s, out = [], sel = String(s.sel || "").startsWith("op:") ? s.sel.slice(3) : null, P = this.work.positions;
    const foc = this._dwFocus();
    const line = (o, extra) => `<line x1="${o.x1 * 10}" y1="${o.y1 * 10}" x2="${o.x2 * 10}" y2="${o.y2 * 10}" ${extra} stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    const fl = s.dwFlash && s.dwFlash.op;
    const VW = this._vpW || 800, VH = this._vpH || 500, all = this._dwAll(), pxM = this._opPxM(all);
    for (const o of all) {
      if (!this._dwSeen(o)) continue; // PS-1
      const Tpx = this._dwTpx(o); // WT-1: its own wall's thickness
      const on = o.id === sel || o.id === s.dwDropOp, n = (o.c || []).length, dim = foc && !foc.has(o.id) && !on;
      // H11b: the look of its kind from DW_LOOK (a drop target looks selected; a passage keeps its dots unless assigned)
      const L = DW_LOOK[o.id === s.dwDropOp ? "sel" : this._dwCls(o)]; // the same kinds the Legend lists
      // 0.15.17: a door or window whose kind is known is drawn as what it is (opDraw, closed, the plan's drawing of it
      // covered); its setup colour runs just inside its first room, so the drawing stays readable
      const drawn = this._dwDrawn(o), g = this._dwLineGeo(o, Tpx), w = drawn ? 2.5 : L.w; // OB-2: thin on a drawn one, so the drawing shows
      if (drawn) {
        const dxp = ((o.x2 - o.x1) / 100) * VW, dyp = ((o.y2 - o.y1) / 100) * VH, Lp = Math.hypot(dxp, dyp) || 1, ang = (Math.atan2(dyp, dxp) * 180) / Math.PI;
        const sp = this._opSpec(o, Lp, Tpx, "closed", { mask: this._dwMaskCols(o), arc: on && o.id === sel, rot: ang, sz: this._opSz(o, pxM, Tpx) });
        // OB-5 (John 20:11): the whole drawing takes the click (the wall, a shutter box outside, a covering inside), not only
        // a thin band on its line, so a press on the window selects it instead of moving the plan
        const E = Math.max(8, Tpx), hit = `<rect class="opl" data-op="${esc(o.id)}" x="-4" y="${(-Tpx / 2 - E).toFixed(1)}" width="${(Lp + 8).toFixed(1)}" height="${(Tpx + 2 * E).toFixed(1)}"/>`;
        out.push(`<g opacity="${dim ? 0.35 : 1}" transform="translate(${o.x1 * 10} ${o.y1 * 10}) scale(${1000 / VW} ${1000 / VH}) rotate(${ang.toFixed(2)})">${opDraw(sp)}${hit}</g>`);
      }
      // O-6 (John 02:55): once devices are assigned, a drawn opening needs no line: its ✓ says it (the selected one
      // keeps its line, to drag it)
      if (!(drawn && n && !on)) {
        out.push(line(g, `stroke="#fff" stroke-width="${w + 4}" stroke-opacity="${dim ? 0.3 : 0.95}"`));
        out.push(line(g, `stroke="${L.col}" stroke-width="${w}" stroke-opacity="${dim ? 0.25 : 1}" ${L.dash ? `stroke-dasharray="${L.dash}"` : ""}`));
      }
      // O-18 (John 13:42): a selected sliding one shows on its line which end it slides into (Left / Right in its card turn
      // the arrow at once); two panels: both arrows
      if (on && drawn && this._dwMove(o) === "sliding") {
        const dxp = ((g.x2 - g.x1) / 100) * VW, dyp = ((g.y2 - g.y1) / 100) * VH, Lp = Math.hypot(dxp, dyp) || 1, ang = (Math.atan2(dyp, dxp) * 180) / Math.PI;
        const ar = (a, b) => { const d = b > a ? 1 : -1, hd = 6; return `M${a.toFixed(1)} 0H${b.toFixed(1)}M${(b - d * hd).toFixed(1)} -4.5L${b.toFixed(1)} 0L${(b - d * hd).toFixed(1)} 4.5`; };
        const dd = (o.pn || 1) === 2 ? `${ar(Lp * 0.06, Lp * 0.42)}${ar(Lp * 0.94, Lp * 0.58)}` : o.sd === 2 ? ar(Lp * 0.25, Lp * 0.8) : ar(Lp * 0.75, Lp * 0.2);
        out.push(`<g transform="translate(${g.x1 * 10} ${g.y1 * 10}) scale(${1000 / VW} ${1000 / VH}) rotate(${ang.toFixed(2)})" style="pointer-events:none"><path d="${dd}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="${dd}" fill="none" stroke="#1d2b3a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g>`);
      }
      if (on) {
        const mx = ((o.x1 + o.x2) / 2) * 10, my = ((o.y1 + o.y2) / 2) * 10;
        for (const c of o.c || []) {
          const q = P[c[2]];
          if (q) out.push(`<line x1="${mx}" y1="${my}" x2="${q.x * 10}" y2="${q.y * 10}" stroke="var(--primary-text-color)" stroke-width="1.4" stroke-dasharray="3 4" opacity=".75" vector-effect="non-scaling-stroke"/>`);
        }
      }
      if (o.id === fl) out.push(line(o, `class="dwflash" stroke="#2e7d32" stroke-width="${w + 8}"`));
      out.push(`<line class="opl" data-op="${esc(o.id)}" x1="${o.x1 * 10}" y1="${o.y1 * 10}" x2="${o.x2 * 10}" y2="${o.y2 * 10}" stroke="transparent" stroke-width="18" vector-effect="non-scaling-stroke"><title>${esc(this._dwName(o))}${n ? ` · ${n} device${n === 1 ? "" : "s"}` : ""}</title></line>`);
    }
    // the 0.15.21 leftover: a hovered device row lights its part of the opening (a panel, the shutter, the inside, the lock)
    const [pid, slot] = String(s.dwPart || "").split("|"), po = slot && this._dwGet(pid);
    if (po) {
      const Tpx = this._dwTpx(po);
      const dxp = ((po.x2 - po.x1) / 100) * VW, dyp = ((po.y2 - po.y1) / 100) * VH, Lp = Math.hypot(dxp, dyp) || 1, ang = (Math.atan2(dyp, dxp) * 180) / Math.PI;
      const sp = this._opSpec(po, Lp, Tpx, "closed"), half = (i) => ((sp.flip ? 1 - i : i) === 0 ? [0, Lp / 2] : [Lp / 2, Lp]);
      const g0 = slot[0], i = slot[1] === "1" ? 1 : 0, two = g0 === "p" ? po.pn === 2 : g0 === "s" ? po.sh && po.sh.n === 2 : g0 === "c" ? po.cv && po.cv.n === 2 : false;
      const [a, b] = slot === "pw" || slot === "l" || !two ? [0, Lp] : half(i), d = Math.max(8, Tpx * 0.9), so = sp.out || -1;
      const y0 = g0 === "s" ? (so > 0 ? Tpx / 2 : -Tpx / 2 - d) : g0 === "c" ? (so > 0 ? -Tpx / 2 - d : Tpx / 2) : -Math.max(Tpx, 8) / 2, hh = g0 === "p" ? Math.max(Tpx, 8) : d;
      const shape = slot === "l" ? `<circle cx="${(sp.h === 2 ? 0 : Lp).toFixed(1)}" cy="0" r="${Math.max(10, Tpx * 0.7).toFixed(1)}"/>` : `<rect x="${a.toFixed(1)}" y="${y0.toFixed(1)}" width="${(b - a).toFixed(1)}" height="${hh.toFixed(1)}" rx="3"/>`;
      out.push(`<g class="dwpart" transform="translate(${po.x1 * 10} ${po.y1 * 10}) scale(${1000 / VW} ${1000 / VH}) rotate(${ang.toFixed(2)})" fill="var(--df-primary)" fill-opacity=".35" stroke="var(--df-primary)" stroke-width="2" style="pointer-events:none">${shape}</g>`);
    }
    const nw = s.dwNew;
    if (nw) {
      const L = DW_LOOK.new;
      out.push(line(nw, `stroke="#fff" stroke-width="${L.w + 4}"`));
      out.push(line(nw, `stroke="${L.col}" stroke-width="${L.w}" stroke-dasharray="${L.dash}"`));
      out.push(`<line class="opl" data-op="__new" x1="${nw.x1 * 10}" y1="${nw.y1 * 10}" x2="${nw.x2 * 10}" y2="${nw.y2 * 10}" stroke="transparent" stroke-width="18" vector-effect="non-scaling-stroke"><title>Drag to move it</title></line>`);
    }
    return out.join("");
  },

  /** Over the plan in this step: a ✓ on connected openings, "Suggested" on suggested ones, the selected one's name,
   *  and the ends of the selected or new opening as handles. */
  _dwLayerHtml() {
    if (this.s.tool !== "doors" || !this.work) return "";
    const s = this.s, out = [], sel = String(s.sel || "").startsWith("op:") ? s.sel.slice(3) : null;
    const sug = new Set(this._dwSugg().map((g) => g.op.id));
    const foc = this._dwFocus(), marks = this._dwMarks();
    const Tpx = this._dwTpx(), numRoom = [...this._dwNumRooms()][0];
    for (const o of this._dwAll()) {
      if (!this._dwSeen(o)) continue; // PS-1
      const gl = this._dwLineGeo(o, Tpx), mx = (gl.x1 + gl.x2) / 2, my = (gl.y1 + gl.y2) / 2, n = (o.c || []).length, dim = foc && !foc.has(o.id) ? "dim" : "";
      // N-1c (John 13:31): what sits beside an opening (its number, "Suggested", its name) is on the side of the room
      // it belongs to (the room in focus; else its inside), clear of the opening and of each other (N-1b: one number look)
      const room = numRoom && (o.a === numRoom || o.b === numRoom) ? numRoom : this._dwInside(o), on = o.id === sel || o.id === s.dwDropOp;
      const mk = marks.get(o.id), sg = !n && sug.has(o.id) && !on;
      let d = 0;
      if (mk) {
        const b = this._dwBesidePx(o, room, 0, [22, 22]);
        out.push(`<span class="dwnum ${dim}" data-x="${b.x}" data-y="${b.y}" aria-hidden="true">${mk}</span>`);
        d = b.d + 4;
      }
      if (on) {
        const nm = this._dwName(o), b = this._dwBesidePx(o, room, d, [nm.length * 7 + 18, 22]);
        out.push(`<span class="dwlab" data-keep="1" data-x="${b.x}" data-y="${b.y}">${esc(nm)}</span>`);
      }
      // O-6, S-1 (P1): ✓ only when it is set up (drawn with its devices); assigned but not confirmed: "Check"; where its
      // line would run, just inside its first room, never on the drawing
      else if (n) out.push(this._dwDone1(o) ? `<span class="dwbdg ok ${dim}" data-x="${mx}" data-y="${my}" title="${n} device${n === 1 ? "" : "s"} assigned">✓</span>` : `<span class="dwbdg chk ${dim}" data-x="${mx}" data-y="${my}" title="${esc(this._dwName(o))}: assigned. Check what it is in its card">Check</span>`);
      else if (sg) {
        const b = this._dwBesidePx(o, room, d, [74, 16]);
        out.push(`<span class="dwbdg sug ${dim}" data-keep="1" data-x="${b.x}" data-y="${b.y}" title="${this._dwMkTxt(marks, o.id)}${esc(this._dwName(o))}: suggested by DF">Suggested</span>`);
      }
    }
    if (s.dwDropAt) out.push(`<span class="dwlab dwnewat" data-keep="1" data-x="${s.dwDropAt.x}" data-y="${s.dwDropAt.y}">+ New opening here</span>`);
    // D-29: the click of "+ Opening" marked at once while DF looks for the gap in the wall
    if (s.dwFinding) out.push(`<span class="dwfind" data-x="${s.dwFinding.x}" data-y="${s.dwFinding.y}"></span><span class="dwlab dwnewat" data-keep="1" data-x="${s.dwFinding.x}" data-y="${s.dwFinding.y}">Finding the opening…</span>`);
    // D-7: the dividers between the sections of the selected opening's shutters
    const so = sel && this._dwStore()[sel], secs = this._dwSecs(so);
    for (let i = 1; i < secs.length; i++) {
      const f = secs[i][4] != null ? secs[i][4] : i / secs.length;
      out.push(`<span class="ohd dwdiv" data-dwdiv="${i}" data-x="${so.x1 + (so.x2 - so.x1) * f}" data-y="${so.y1 + (so.y2 - so.y1) * f}" title="Drag: where one shutter's part of the opening ends and the next begins"></span>`);
    }
    // MG-1: an opened suggestion's line (an old bar's opening too) can be fitted before Assign / Upgrade: its draft
    const eo = s.dwNew || (s.dwDraft && this._dwGet(s.dwDraft.op)) || (sel && !sel.startsWith("u:") && this._dwGet(sel));
    // O-20 (John 13:39): the round ends sit on the line that is shown (for a drawn one, just inside its room)
    const ends = eo && (s.dwNew ? eo : this._dwLineGeo(eo, Tpx));
    if (ends) out.push(`<span class="ohd dwend" data-dwend="1" data-x="${ends.x1}" data-y="${ends.y1}" title="Drag to resize it. Alt: any angle"></span><span class="ohd dwend" data-dwend="2" data-x="${ends.x2}" data-y="${ends.y2}" title="Drag to resize it. Alt: any angle"></span>`);
    // O-17: while an end or the line is dragged, Measure's box beside it: its length, straight or not, what Alt does
    const g = this._gesture;
    if (eo && g && (g.kind === "dwend" || g.kind === "dwmove") && g.moved) out.push(`<div class="mbox dwbox" data-keep="1" data-x="${(ends.x1 + ends.x2) / 2}" data-y="${(ends.y1 + ends.y2) / 2}">${this._lineBoxInner({ x: eo.x1, y: eo.y1 }, { x: eo.x2, y: eo.y2 }, !!g.alt)}</div>`);
    return out.join("");
  },

  /** 0.15.16 (D-27): its kind's icon once the kind is known (or a passage); before that a neutral one. */
  _dwIcon(o) {
    return this._dwKnown(o) || o.k === "passage" ? DW_ICON[o.k] || "mdi:door" : "mdi:rectangle-outline";
  },

  /** D-12: saves the name typed in the card (empty, or the automatic name again = no name of its own). */
  _dwRenameSave(v) {
    const oid = this.s.dwRename;
    this.s.dwRename = null;
    if (!oid) return this._render();
    const t = String(v || "").trim().slice(0, 64);
    this._change(() => {
      const nid = this._dwKeep(oid);
      const o = nid && this._dwStore()[nid];
      if (!o) return;
      if (t && t !== this._dwName({ ...o, nm: "", num: 0 })) o.nm = t;
      else delete o.nm;
      if (this.s.sel === `op:${oid}`) this.s.sel = `op:${nid}`;
    });
    return null;
  },

  /** N-1 (John 09:24-09:41): numbers are markers for where you are, never part of a name: while the suggestions are
   *  open, each suggested opening's number (kept while they stay open, an assigned one leaves its number free); else
   *  the openings of the room in focus, 1, 2, 3… in reading order. The same number on the plan, in the rows and chips. */
  _dwMarks() {
    const s = this.s, out = new Map();
    if (s.dwRev) {
      const keep = s.dwSugNo || (s.dwSugNo = {});
      let next = Math.max(0, ...Object.values(keep)) + 1;
      for (const g of this._dwSugg()) {
        if (!keep[g.op.id]) keep[g.op.id] = next++;
        out.set(g.op.id, keep[g.op.id]);
      }
      return out;
    }
    s.dwSugNo = null;
    const rooms = this._dwNumRooms();
    if (!rooms.size) return out;
    const ord = (p, q) => Math.round((p.y1 + p.y2) / 4) - Math.round((q.y1 + q.y2) / 4) || p.x1 + p.x2 - (q.x1 + q.x2);
    const all = this._dwAll();
    for (const r of rooms) all.filter((o) => (o.a === r || o.b === r) && this._dwSeen(o)).sort(ord).forEach((o, i) => out.has(o.id) || out.set(o.id, i + 1));
    return out;
  },

  /** PS-1 (John 03:25: "we care only about what might be a door or window"): a passage (open floor between rooms) with
   *  no device is drawn, numbered and listed only when Layers → Passages is on, or while it is selected. */
  _dwSeen(o) {
    return o.k !== "passage" || (o.c || []).length > 0 || this.s.layers.passages === true || this.s.sel === `op:${o.id}`;
  },

  /** The marker of an opening, for a row, a chip or a group's title (N-1). */
  _dwMk(marks, id) {
    const n = marks.get(id);
    return n ? `<i class="dwmk" aria-hidden="true">${n}</i>` : "";
  },

  /** 0.15.20: the marker in words, for tooltips ("③ "), so the tip names the same opening the marker shows. */
  _dwMkTxt(marks, id) {
    const n = marks.get(id);
    return !n ? "" : n <= 20 ? `${String.fromCodePoint(0x245f + n)} ` : `(${n}) `;
  },

  /** D-21: the rooms whose numbers show on the plan: a device of the room selected or hovered, an opening hovered,
   *  the room opened in the list. Numbers restart per room, so never all at once. */
  _dwNumRooms() {
    // R-3: one room at a time, never two (their numbers would collide): the device hovered or selected, an opening
    // hovered (its first room), else the room last opened in the list while it is open
    const s = this.s, rows = this._dwDevices(), one = (r) => new Set(r ? [r] : []);
    for (const k of [s.dwHlDev, s.dwDev]) {
      const x = k && rows.find((q) => q.key === k);
      if (x && x.room) return one(x.room);
    }
    const h = s.dwHl && this._dwGet(s.dwHl);
    if (h) return one([h.a, h.b].find((r) => r && r !== "out"));
    const f = s.dwFocRoom, c = s.collapsed || {};
    return one(f && (c[`dwr:${f}`] === false || c[`dwo:${f}`] === false) ? f : null);
  },

  /** Dragging an end of the selected or new opening (an auto-created one is kept first). */
  _dwEndStart(which, start) {
    const s = this.s, snap = this._snap();
    let id = null;
    if (!s.dwNew && s.dwDraft) {
      // MG-1: the draft of an opened suggestion: nothing is stored before Assign / Upgrade
      const o = s.dwDraft.o, lg = this._dwLineGeo(this._dwGet(s.dwDraft.op) || o, this._dwTpx());
      this._gesture = { kind: "dwend", which, id: "__draft", start, moved: false, snap, off: { x: lg.x1 - o.x1, y: lg.y1 - o.y1 }, geo: { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2 } };
      return;
    }
    if (!s.dwNew) {
      id = String(s.sel || "").slice(3);
      if (!this._dwStore()[id]) {
        id = this._dwKeep(id);
        if (!id) return;
        s.sel = `op:${id}`;
      }
    }
    const o = s.dwNew || (id && this._dwStore()[id]);
    // O-20: the handle sits on the shown line (just inside the room for a drawn one): the end moves by as much as it
    const lg = o && !s.dwNew ? this._dwLineGeo(o, this._dwTpx()) : o, off = o ? { x: lg.x1 - o.x1, y: lg.y1 - o.y1 } : { x: 0, y: 0 };
    this._gesture = { kind: "dwend", which, id, start, moved: false, snap, kept: !!id, off, geo: o ? { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2 } : null };
  },

  _dwEndMove(g, p, alt) {
    const o = this.s.dwNew || (g.id === "__draft" ? this.s.dwDraft && this.s.dwDraft.o : this._dwStore()[g.id]);
    if (!o) return;
    const c = (v) => Math.round(clamp(v, 0, 100) * 1000) / 1000, g0 = g.geo || o;
    if (g.off) p = { x: p.x - g.off.x, y: p.y - g.off.y };
    // O-12 (John 10:13): a round end only makes the opening longer or shorter: it slides along the line as it was when
    // the drag started, from the other end, which never moves (no wall snap here: the line is on its wall already).
    // Alt: anywhere, at any angle.
    const other = g.which === "1" ? [g0.x2, g0.y2] : [g0.x1, g0.y1], end = g.which === "1" ? [g0.x1, g0.y1] : [g0.x2, g0.y2];
    if (!alt) {
      // O-16: along its direction made straight when nearly straight (the other end stays where it is)
      const ax = this._axisOf({ x: other[0], y: other[1] }, { x: end[0], y: end[1] });
      const W = this._vpW || 800, H = this._vpH || 500, sx = Math.sign(end[0] - other[0]) || 1, sy = Math.sign(end[1] - other[1]) || 1;
      const ux = ax === "v" ? 0 : ax === "h" ? sx : ((end[0] - other[0]) * W) / 100, uy = ax === "h" ? 0 : ax === "v" ? sy : ((end[1] - other[1]) * H) / 100, L = Math.hypot(ux, uy);
      if (L > 0) {
        const t = Math.max(6, (((p.x - other[0]) * W) / 100) * (ux / L) + (((p.y - other[1]) * H) / 100) * (uy / L));
        p = { x: other[0] + ((ux / L) * t * 100) / W, y: other[1] + ((uy / L) * t * 100) / H };
      }
    }
    Object.assign(o, g.which === "1" ? { x1: c(p.x), y1: c(p.y), x2: c(other[0]), y2: c(other[1]) } : { x1: c(other[0]), y1: c(other[1]), x2: c(p.x), y2: c(p.y) });
    g.moved = true;
  },

  /** 0.15.16 (D-31): dragging an opening by its line moves it whole; near a wall it settles into the wall's middle
   *  (D-32; Alt: free). A found opening is stored on the first move (as for its ends). */
  _dwLineMove(g, p, alt) {
    const s = this.s;
    if (g.id === "__draft") {
      const o = s.dwDraft && s.dwDraft.o;
      if (!o) return;
      const c = (v) => Math.round(clamp(v, 0, 100) * 1000) / 1000;
      const dx = clamp(p.x - g.p0.x, -Math.min(g.geo.x1, g.geo.x2), 100 - Math.max(g.geo.x1, g.geo.x2)), dy = clamp(p.y - g.p0.y, -Math.min(g.geo.y1, g.geo.y2), 100 - Math.max(g.geo.y1, g.geo.y2));
      Object.assign(o, { x1: c(g.geo.x1 + dx), y1: c(g.geo.y1 + dy), x2: c(g.geo.x2 + dx), y2: c(g.geo.y2 + dy) });
      if (!alt) this._dwSnap(o);
      g.moved = s.dwDraft.mv = true;
      return;
    }
    if (g.id && !this._dwStore()[g.id]) {
      const nid = this._dwKeep(g.id);
      if (!nid) return;
      g.id = nid;
      s.sel = `op:${nid}`;
    }
    const o = g.id ? this._dwStore()[g.id] : s.dwNew;
    if (!o) return;
    const c = (v) => Math.round(clamp(v, 0, 100) * 1000) / 1000;
    const dx = clamp(p.x - g.p0.x, -Math.min(g.geo.x1, g.geo.x2), 100 - Math.max(g.geo.x1, g.geo.x2)), dy = clamp(p.y - g.p0.y, -Math.min(g.geo.y1, g.geo.y2), 100 - Math.max(g.geo.y1, g.geo.y2));
    Object.assign(o, { x1: c(g.geo.x1 + dx), y1: c(g.geo.y1 + dy), x2: c(g.geo.x2 + dx), y2: c(g.geo.y2 + dy) });
    if (!alt) this._dwSnap(o);
    g.moved = true;
  },

  /** D-7: dragging a divider between two shutters' sections (each keeps at least a twentieth of the opening). */
  _dwDivMove(g, p) {
    const o = this._dwStore()[g.id], sh = this._dwSecs(o);
    if (!o || !sh[g.i] || sh[g.i].length < 6) return;
    const R = this._ratio(), vx = (o.x2 - o.x1) * R, vy = o.y2 - o.y1, L = vx * vx + vy * vy || 1;
    const f = ((p.x - o.x1) * R * vx + (p.y - o.y1) * vy) / L;
    const v = +clamp(f, sh[g.i - 1][4] + 0.05, sh[g.i][5] - 0.05).toFixed(4);
    sh[g.i - 1][5] = v;
    sh[g.i][4] = v;
    this._dwSync(g.id, true);
  },

  // ------------------------------------------------------------------ the right column
  _dwRoomLabel(r) {
    return r ? this._roomName(r) : "No area assigned"; // R-1: the Device Explorer's name
  },

  _dwSideHtml() {
    const s = this.s, rows = this._dwDevices(), all = this._dwAll(), sugg = this._dwSugg();
    const live = rows.filter((x) => !x.skip), nOn = live.filter((x) => x.on).length, nLeft = live.length - nOn;
    const nChk = all.filter((o) => (o.c || []).length && !this._dwDone1(o)).length; // S-1 (P1)
    const pc = live.length ? (nOn / live.length) * 100 : 0;
    const view = (s.dwViewBy || {})[s.planId] || "devices";
    const head = `<div class="sidehead"><div class="shrow"><span class="shico"><ha-icon icon="mdi:door"></ha-icon></span><h2>Doors &amp; windows</h2><span class="dwopt">Optional</span><span style="flex:1"></span>
        <button class="small" data-act="sidehide" title="Hide the side panel" aria-label="Hide the side panel">${SVG.panel}</button></div>
      ${live.length ? `<div class="prog"><span><span class="ok">${nOn} of ${live.length} devices assigned</span>${nChk ? ` · <span class="chkn">${nChk} to check</span>` : ""}</span><span class="rem">${nLeft ? `${nLeft} to assign` : "all assigned"}</span></div><div class="pbar" role="progressbar" aria-valuenow="${Math.round(pc)}" aria-valuemin="0" aria-valuemax="100"><i class="pok" style="width:${pc}%"></i></div>` : `<div class="prog"><span class="cnt2">${all.length} door${all.length === 1 ? "" : "s"} &amp; windows on the plan</span></div>`}
      <div class="vnav" role="tablist" aria-label="Doors and windows views"><button class="vtab ${view === "devices" ? "on" : ""}" role="tab" aria-selected="${view === "devices"}" data-act="dwview" data-v="devices">Devices<span class="vn">${nLeft}</span></button><button class="vtab ${view === "openings" ? "on" : ""}" role="tab" aria-selected="${view === "openings"}" data-act="dwview" data-v="openings">Openings<span class="vn">${all.length}</span></button></div></div>`;
    // notices: rooms without shapes (manual), what DF is sure of
    let notice = "";
    if (!this._dwShaped().length && !(s.nbOff || {}).dwshapes) {
      notice += this._noticeHtml({ act: "dwgorooms", lead: `<span class="nbi"><ha-icon icon="mdi:vector-polygon"></ha-icon></span>`, title: "Your rooms have no shapes yet", sub: "Shape them in Mark rooms and DF finds your doors and windows. Or add them here by hand.", go: "Mark rooms ›", xact: "nboff", xv: "dwshapes", xt: "Close: add openings by hand here" });
    }
    // D-19: closed, the suggestions notice sits under the tabs; open, its groups are the top of the scrolling list
    const sg = sugg.length && !(s.nbOff || {}).dwsug ? this._dwSuggHtml(sugg, rows) : null;
    if (sg) notice += sg.head;
    const body = (sg ? sg.body : "") + (view === "openings" ? this._dwOpeningsHtml(all) : this._dwDevicesHtml(rows, all, sugg));
    return `<aside class="side" aria-label="Doors and windows"><div class="stick">${head}${notice}</div><div class="list">${body}</div></aside>`;
  },

  /** S-1: the suggestions, openings first; one opened at a time: "What it is" (open), its devices sorted into groups
   *  (DF's proposal, dragged to change), Dismiss / Assign. { head: the notice, body: at the top of the scrolling list
   *  (D-19), looking part of the notice (D-15) }. */
  _dwSuggHtml(sugg) {
    const s = this.s, open = !!s.dwRev, groups = new Map(), dr = s.dwDraft;
    for (const g of sugg) {
      if (!groups.has(g.op.id)) groups.set(g.op.id, { op: g.op, keys: [] });
      for (const k of g.keys) if (!groups.get(g.op.id).keys.includes(k)) groups.get(g.op.id).keys.push(k);
    }
    // the opened one stays listed while it is set up (opening it stores the opening: its id can change)
    if (dr && !groups.has(dr.op) && !groups.has(dr.op0) && this._dwGet(dr.op)) groups.set(dr.op, { op: this._dwGet(dr.op), keys: Object.keys(dr.at) });
    const nDev = [...groups.values()].reduce((n, gr) => n + gr.keys.length, 0), pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    // MG-1: the user's own bars are a group of their own, first ("N from your own bars", rule 30)
    const isBar = (gid) => String(gid).startsWith("u:"), nBar = [...groups.keys()].filter(isBar).length;
    const ordered = [...groups.entries()].sort((p, q) => isBar(q[0]) - isBar(p[0]));
    const head = this._noticeHtml({ act: "dwrev", exp: open, lead: `<span class="nbi"><ha-icon icon="mdi:link-variant"></ha-icon></span>`, title: `${pl(groups.size, "suggested opening")} · ${pl(nDev, "device")}${nBar ? ` · ${nBar} from your own bars` : ""}`, sub: "DF proposes the door or window your sensors and shutters might belong to. Assign them to show on your dashboard at that door or window.", go: "Review ›", xact: "nboff", xv: "dwsug", xt: "Close for this visit. The suggestions stay marked on their devices and openings." });
    if (!open) return { head, body: "" };
    const marks = this._dwMarks();
    let barHead = nBar ? `<div class="dwbarh"><b>From your existing bars</b><button class="link" data-act="dwupghelp">What's new</button></div>` : "";
    const body = ordered.map(([gid, { op, keys }]) => {
      const on = !!dr && (dr.op0 === gid || dr.op === gid || dr.op === op.id), bar = isBar(gid), sure = bar && this._dwUpgSure({ keys });
      // MG-1: a bar's row shows the bar as it is today; a sure one upgrades at once, the others say Check and open first
      const pic = bar ? this._dwBarThumb(keys) : `<span class="dwpi"><ha-icon icon="${this._dwIcon(op)}"></ha-icon></span>`;
      const title = `<button class="dwpgh" data-act="dwsugopen" data-op="${esc(on ? dr.op0 : gid)}" aria-expanded="${on}">${pic}${this._dwMk(marks, op.id)}<b>${esc(this._dwName(op))}</b><span class="dwpn">${bar && !sure && !on ? `<b class="lgbadge dwbdg chk">Check</b> ` : ""}${pl(keys.length, "device")}</span><span class="${on ? "flip" : ""}" style="display:flex">${SVG.down}</span></button>`;
      const lead = bar && barHead ? ((barHead = ""), `<div class="dwbarh"><b>From your existing bars</b><button class="link" data-act="dwupghelp">What's new</button></div>`) : "";
      const after = !bar && nBar && !ordered.slice(0, ordered.findIndex((x) => x[0] === gid)).some((x) => !isBar(x[0])) ? `<div class="dwbarh"><b>Suggested by DF</b></div>` : "";
      if (!on) return `${lead}${after}<div class="dwpg ${bar ? "bar" : ""}" data-dwhl="${esc(op.id)}">${title}${sure ? `<button class="btn primary dwupone" data-act="dwupone" data-op="${esc(gid)}">Upgrade</button>` : ""}</div>`;
      const o = this._dwGet(dr.op) || op, items = this._dwItems(o), nOn = items.filter((x) => x.slot).length;
      const nMot = items.filter((x) => x.role === "shutter").length;
      const acts = bar
        ? `<button class="btn" data-act="dwkeepop" data-op="${esc(gid)}" title="Your bars stay as they are and show on your dashboard as before.">Keep as is</button><button class="btn" data-act="dwrmbars" data-op="${esc(gid)}" title="The bars go from your plan. Undo brings them back.">Remove the bars</button><button class="btn primary" data-act="dwassign" ${nOn ? "" : "disabled"}>Upgrade opening</button>`
        : `<button class="btn" data-act="dwkeepop" data-op="${esc(gid)}" title="DF won't suggest these again. You can still assign them by hand.">Dismiss</button><button class="btn primary" data-act="dwassign" ${nOn ? "" : "disabled"}>Assign</button>`;
      const help = bar ? `<p class="fhelp">Drag its round ends or its line on the plan to fit it to your door or window.</p>` : "";
      return `${lead}${after}<div class="dwpg on ${bar ? "bar" : ""}" data-dwhl="${esc(o.id)}" data-dwop="${esc(o.id)}" data-dwsug="1">${title}<div class="dwsugb">${this._dwWhatHtml(o, true)}${this._dwGroupsHtml(o, items, "sug")}${help}</div>
        <div class="dwpb">${nMot > 1 && this._dwOuter(o) ? `<button class="btn" data-act="dwadd">Add the second opening</button>` : ""}${acts}</div></div>`;
    }).join("");
    return { head, body: `<div class="dwprops">${body}</div>` };
  },

  /** D-16: a device in a step-3 list: its avatar and name open Home Assistant's more-info window (what it is, its state);
   *  ↗ its device page in a new tab; hovering lights its marker and its door or window. One look (D-23). */
  _dwDevMain(x, name, sub) {
    const icon = x && x.d ? this._avatarHtml(x.d) : `<span class="ico av"><ha-icon icon="${x && x.ent.role === "lock" ? "mdi:lock" : x && x.ent.role === "state" ? "mdi:door" : "mdi:window-shutter"}"></ha-icon></span>`;
    return `<button class="dwdm" data-act="dwinfo" data-id="${esc(x ? x.key : "")}" ${x ? `data-dwdev="${esc(x.key)}"` : ""} title="More info about ${esc(name)}">${icon}<span class="dwpt"><b>${esc(name)}</b><small>${sub}</small></span></button>`;
  },

  /** Devices view: rooms (closed until opened), those with devices to connect first, "Other" last; a device row
   *  carries its room's openings as chips (the last one used first). */
  _dwDevicesHtml(rows, all, sugg) {
    const s = this.s, groups = new Map(), marks = this._dwMarks();
    if (!rows.length) return `<p class="dwempty">No door or window sensors, shutters or locks on this plan. This step is optional: go on to ${dfGo("place", "Place devices")}.</p>`;
    for (const x of rows.filter((q) => !q.skip)) {
      const k = x.room || "";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    }
    const sugOf = new Map(sugg.map((g) => [g.key, g])), shaped = this._dwShaped().length > 0;
    const keys = [...groups.keys()].sort((a, b) => !a - !b || groups.get(b).filter((x) => !x.on).length - groups.get(a).filter((x) => !x.on).length || this._dwRoomLabel(a).localeCompare(this._dwRoomLabel(b)));
    // the chip's words: the name without this room (the icon says door / window / passage; D-21: no second arrow)
    const short = (q, room) => {
      const rn = this._roomName(room);
      const t = this._dwName(q).replace(`${rn} ↔ `, "").replace(` ↔ ${rn}`, "").replace(`${rn} `, "");
      return t.replace(/^[a-z]/, (c) => c.toUpperCase());
    };
    const row = (x) => {
      const o = x.on && this._dwGet(x.on), act = s.dwDev === x.key, g = sugOf.get(x.key);
      const icon = x.d ? this._avatarHtml(x.d) : `<span class="ico av"><ha-icon icon="mdi:window-shutter"></ha-icon></span>`;
      const status = o ? `<span class="dwok">✓ ${esc(this._dwName(o))}</span>` : g ? `<span class="dwsug">Suggested: ${esc(this._dwName(g.op))}</span>` : "Not assigned";
      let chips = "";
      if (!o) {
        // D-2: the room's openings, the recommended ones first (marked), then the others; "+ Its opening" when none is
        // D-20: a passage is open floor: never offered for a device
        const last = (s.dwLast || {})[x.room], mine = x.room && shaped ? all.filter((q) => (q.a === x.room || q.b === x.room) && q.k !== "passage") : [];
        const rec = new Set(mine.filter((q) => this._dwRec(x.ent, q)).map((q) => q.id));
        const ops = mine.sort((p, q) => rec.has(q.id) - rec.has(p.id) || (g ? (q.id === g.op.id) - (p.id === g.op.id) : 0) || (q.id === last) - (p.id === last));
        const chip = (q) => `<button class="dwchip ${g && g.op.id === q.id ? "sug" : rec.has(q.id) ? "rec" : ""}" data-act="dwchip" data-id="${esc(x.key)}" data-op="${esc(q.id)}" data-dwhl="${esc(q.id)}" title="Assign ${esc(x.name)} to ${this._dwMkTxt(marks, q.id)}${esc(this._dwName(q))}${rec.has(q.id) ? " (recommended)" : ""}"><ha-icon icon="${this._dwIcon(q)}"></ha-icon>${this._dwMk(marks, q.id)}${esc(short(q, x.room))}</button>`;
        const add = rec.size ? "" : `<button class="dwchip add" data-act="dwaddfor" data-id="${esc(x.key)}" title="Add the door or window ${esc(x.name)} is on"><ha-icon icon="mdi:plus"></ha-icon>Its opening</button>`;
        if (ops.length || add) chips = `<div class="dwchips">${ops.map(chip).join("")}${add}</div>`;
      }
      const fl = s.dwFlash && s.dwFlash.keys.includes(x.key) ? "dwfl" : "";
      return `<div class="row dwrow ${o ? "done" : "todo"} ${act ? "sel" : ""} ${fl}" draggable="true" data-dev="${esc(x.key)}" data-dwdev="${esc(x.key)}"${o ? ` data-dwhl="${esc(o.id)}"` : ""}><div class="dwr1"><span class="grip" aria-hidden="true"><ha-icon icon="mdi:drag-vertical"></ha-icon></span>
        <button class="main" data-act="dwdev" data-id="${esc(x.key)}" title="${o ? "Show its door or window" : "Drag it onto its door or window on the plan, or choose one below"}">${icon}<span class="rtxt"><span class="rname">${esc(x.name)}</span><span class="rmeta"><span>${DW_ROLE[x.ent.role]} · ${status}</span></span></span></button>
        ${o ? "" : `<button class="small" data-act="dwskip" data-id="${esc(x.key)}" title="Not on an opening: leaves this list (a gate, a mailbox…)" aria-label="${esc(x.name)} is not on an opening"><ha-icon icon="mdi:eye-off-outline"></ha-icon></button>`}</div>${chips}</div>`;
    };
    const html = keys.map((k) => {
      // 0.15.16 (D-28): with the suggestions open, their devices are listed there only; the room line counts them
      const all0 = groups.get(k), inSug = s.dwRev ? all0.filter((x) => !x.on && sugOf.has(x.key)) : [];
      const list = all0.filter((x) => !inSug.includes(x)), gk = `dwr:${k || "-"}`, left = list.filter((x) => !x.on).length;
      const open = s.collapsed[gk] === false;
      // R-1 (rule 27): the Device Explorer's room row: the room's tile, "N to assign" on the right, done in green below
      const sub = [!left && !inSug.length ? `<span class="allok">all assigned ✓</span>` : "", inSug.length ? `${inSug.length} in the suggestions above` : ""].filter(Boolean).join(" · ");
      if (!list.length && !inSug.length) return "";
      return `<div class="grp sec">${this._gheadHtml(gk, open, { icon: k ? this._roomTile(k) : `<span class="gico"><ha-icon icon="mdi:help-circle-outline"></ha-icon></span>`, name: this._dwRoomLabel(k), sub, count: left ? `<span class="lpill">${left} to assign</span>` : "", room: k })}${open ? list.sort((p, q) => !!p.on - !!q.on).map(row).join("") : ""}</div>`;
    }).join("");
    // "not on an opening": the devices the user took out of the list, to bring back
    const sk = rows.filter((x) => x.skip), skOpen = s.collapsed["dwr:skip"] === false;
    const skHtml = sk.length ? `<div class="grp sec">${this._gheadHtml("dwr:skip", skOpen, { icon: `<span class="gico"><ha-icon icon="mdi:eye-off-outline"></ha-icon></span>`, name: "Not on an opening", sub: `${sk.length} device${sk.length === 1 ? "" : "s"}` })}${skOpen ? sk.map((x) => `<div class="row todo faded"><span class="grip"></span><span class="main" style="cursor:default"><span class="rtxt"><span class="rname">${esc(x.name)}</span><span class="rmeta"><span>${DW_ROLE[x.ent.role]}</span></span></span></span><button class="small rtxtbtn" data-act="dwunskip" data-id="${esc(x.key)}">Bring back</button></div>`).join("") : ""}</div>` : "";
    return html + skHtml;
  },

  /** Openings view: by room (closed until opened), a passage under both of its rooms, the ones without a device last. */
  _dwOpeningsHtml(all) {
    const s = this.s, groups = new Map();
    const add = (k, o) => {
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(o);
    };
    for (const o of all) {
      const a = o.a && o.a !== "out" ? o.a : "", b = o.b && o.b !== "out" ? o.b : "";
      add(a || b || "", o);
      if (a && b && a !== b) add(b, o);
    }
    const addBtn = `<div class="dwadd"><button class="btn" data-act="dwadd"><ha-icon icon="mdi:plus"></ha-icon>Opening</button><small>Add a door or window DF didn't find</small></div>`;
    if (!all.length) return `${addBtn}<p class="dwempty">No doors or windows yet. ${this._dwShaped().length ? "Add them with + Opening." : `Shape your rooms in ${dfGo("rooms", "Mark rooms")} and DF finds them, or add them with + Opening.`}</p>`;
    const sel = String(s.sel || "").slice(3), marks = this._dwMarks();
    // R-2 (John 15:56, rule 27): a room says whether there is anything to do, as in the Devices view: "N to assign" on
    // the right, "all assigned ✓" in green; a room without any door or window device is quiet and last
    const devs = this._dwDevices().filter((x) => !x.skip), work = (k) => devs.filter((x) => (x.room || "") === k);
    const toDo = (k) => work(k).filter((x) => !x.on).length;
    const keys = [...groups.keys()].sort((a, b) => !work(a).length - !work(b).length || toDo(b) - toDo(a) || !a - !b || this._dwRoomLabel(a).localeCompare(this._dwRoomLabel(b)));
    const row = (o) => {
      const n = (o.c || []).length, done = this._dwDone1(o);
      const st = done ? `<span class="rst ok" title="Assigned">✓</span>` : n ? `<span class="dwbdg chk dwchkrow" title="Assigned. Check what it is in its card">Check</span>` : "";
      return `<div class="row ${n ? "done" : "todo"} ${sel === o.id ? "sel" : ""}" data-dwhl="${esc(o.id)}"><span class="grip"></span><button class="main" data-act="dwsel" data-id="${esc(o.id)}"><span class="ico av"><ha-icon icon="${this._dwIcon(o)}"></ha-icon></span><span class="rtxt"><span class="rname">${this._dwMk(marks, o.id)}${esc(this._dwName(o))}</span><span class="rmeta"><span>${n ? `${n} device${n === 1 ? "" : "s"}` : "No device"} · ${o.found ? "yours" : "found by DF"}</span></span></span>${st}</button><button class="small rgo" data-act="dwsel" data-id="${esc(o.id)}" aria-label="Open ${esc(this._dwName(o))}">›</button></div>`;
    };
    return addBtn + keys.map((k) => {
      const list = groups.get(k).sort((p, q) => (q.c || []).length - (p.c || []).length || !!q.found - !!p.found), gk = `dwo:${k || "-"}`;
      const open = s.collapsed[gk] === false, nW = work(k).length, left = toDo(k);
      const cnt = list.length === 1 ? "1 door or window" : `${list.length} doors &amp; windows`;
      const sub = !nW ? `${cnt} · no devices` : left ? cnt : `${cnt} · <span class="allok">all assigned ✓</span>`;
      return `<div class="grp sec ${nW ? "" : "quiet"}">${this._gheadHtml(gk, open, { icon: k ? this._roomTile(k) : `<span class="gico"><ha-icon icon="mdi:help-circle-outline"></ha-icon></span>`, name: this._dwRoomLabel(k), sub, count: left ? `<span class="lpill">${left} to assign</span>` : "", room: k })}${open ? list.map(row).join("") : ""}</div>`;
    }).join("");
  },

  /** The opening's card: its name (DF's pen, D-12), what it is (D-18), its devices (✕), devices to assign (+, a search:
   *  D-26), Remove. */
  _dwCardHtml(id) {
    const s = this.s, o = this._dwGet(id);
    if (!o) return "";
    const width = this._distM({ x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 });
    const rooms = [o.a, o.b].filter(Boolean).map((r) => (r === "out" ? "Outside" : this._roomName(r)));
    const sub = [rooms.join(" ↔ "), width ? `${width.toFixed(2)} m` : "", o.found ? "yours" : "found by DF"].filter(Boolean).join(" · ");
    const known = this._dwKnown(o), kindW = (known && DW_WORD[o.k]) || "opening";
    // D-12: the name with DF's pen; edited in place (Enter / ✓ saves, Esc cancels, empty = the automatic name)
    const name = s.dwRename === id
      ? `<span class="dwren"><input id="dwrenin" class="dwrenin" value="${esc(o.nm || this._dwName(o))}" maxlength="64" aria-label="Name"><button class="small" data-act="dwrenok" title="Save" aria-label="Save the name">${SVG.check}</button></span>`
      : `<b class="iname">${esc(this._dwName(o))}<button class="dwpen" data-act="dwren" title="Rename" aria-label="Rename ${esc(this._dwName(o))}"><ha-icon class="wpen" icon="mdi:pencil-outline"></ha-icon></button></b>`; // D-27: the pen of "What is it?" right after the name
    const head = this._ihead({ icon: `<ha-icon icon="${this._dwIcon(o)}"></ha-icon>`, name, sub: esc(sub), quick: [] });
    // 0.15.16 (D-32): on the wall or not, in "What it is" (choices first, then the action on its own row, 0.14.9.4 #5);
    // nothing when the picture isn't read yet. The words of the device inspector's Snap to wall (05b).
    const onW = this._dwOnWall(o);
    const posRow = onW == null ? "" : `<div class="dwpos"><span class="dwposl">${onW ? `<span class="onwall">${SVG.check}On the wall</span>` : `<span class="dwoff">Not on a wall</span><small>Snap this ${kindW} to the wall for proper visualisations in your cards and dashboards.</small>`}</span>${onW ? "" : `<button class="btn" data-act="dwsnap" title="Move it into the middle of the nearest wall">${SVG.magnet}Snap to wall</button>`}</div>`;
    // D-30: the rooms it joins, changeable (a select per side, Outside included)
    // JN-1 (John 15 Dec 13:04): a room kept here that has no shape (now) stays in the list, so it never shows as "—"
    const shp = this._dwShaped(), kept = [o.a, o.b].filter((r, i, l) => r && r !== "out" && !shp.includes(r) && l.indexOf(r) === i);
    const opts = (v) => [["", "—"], ...shp.map((r) => [r, this._roomName(r)]), ...kept.map((r) => [r, `${this._roomName(r)} (no shape)`]), ["out", "Outside"]].map(([k, l]) => `<option value="${esc(k)}" ${k === (v || "") ? "selected" : ""}>${esc(l)}</option>`).join("");
    const roomRow = o.id.startsWith("u:") ? "" : `<div class="dwrooms"><span>Joins</span><select data-act="dwroom" data-side="a" aria-label="First room">${opts(o.a)}</select><span aria-hidden="true">↔</span><select data-act="dwroom" data-side="b" aria-label="Second room">${opts(o.b)}</select></div>`;
    // S-1 (P3): assigned one at a time, DF's guess of what it is waits for the user: "Looks right" confirms it
    const okRow = (o.c || []).length && !this._dwDone1(o) && known && o.k !== "passage" ? `<div class="dwok1"><span>Is this right?</span><button class="btn primary" data-act="dwset" data-f="ok">Looks right</button></div>` : "";
    const kinds = `${this._dwWhatHtml(o, known)}${okRow}${posRow}<p class="fhelp">You can adjust the size and position of this ${kindW} directly on the plan: drag it to move it, and its round ends to fit it.</p>${roomRow}`;
    const rows = this._dwDevices(), drawn = this._dwDrawn(o);
    // S-1: its devices in their groups (the same component as an opened suggestion)
    const devs = (o.c || []).length && o.k !== "passage" ? this._dwGroupsHtml(o, this._dwItems(o), "card") : "";
    const noDev = !(o.c || []).length && o.k !== "passage" && this._dwDrawn(o) ? this._dwNoDevHtml(o) : "";
    const inRoom = (x) => x.room && (x.room === o.a || x.room === o.b);
    // 0.15.16 (D-26, rewritten): the search always at the top, as the Device Explorer's (same field, same words); it
    // finds any device or entity in Home Assistant (_dwSearch). Empty: this room's devices, or all with "See all".
    const q = o.k === "passage" ? "" : String(s.dwQ || "").trim().toLowerCase();
    const found = q ? this._dwSearch(q, id) : null;
    const avail = o.k === "passage" ? [] : found || rows.filter((x) => !x.skip && !x.on && (s.dwOther || inRoom(x)));
    const plus = avail.map((x) => `<div class="prt dwprt">${this._dwDevMain(x, x.name, found ? `${esc(x.ent.eid)}${x.on ? ` · on ${esc(this._dwName(this._dwGet(x.on)))}` : ""}` : `${DW_ROLE[x.ent.role]}${s.dwOther && !inRoom(x) ? ` · ${esc(this._dwRoomLabel(x.room))}` : ""}`)}<button class="small dwplus" data-act="dwplus" data-id="${esc(x.key)}" title="${x.on ? "Move it here" : "Assign"} ${esc(x.name)}" aria-label="Assign ${esc(x.name)}">+</button></div>`).join("");
    const others = rows.some((x) => !x.on && !x.skip && !inRoom(x));
    const search = o.k === "passage" ? "" : `<label class="sbox dwsbox"><ha-icon icon="mdi:magnify"></ha-icon><input class="search" id="dwq" type="search" placeholder="Name, room, model or entity…" value="${esc(s.dwQ || "")}" aria-label="Search devices and entities"></label>`;
    const none = o.k === "passage" ? "A passage is open floor: nothing to assign. A door there? Choose Door above." : q ? "No device with this name." : s.dwOther ? "Every door or window device is assigned." : "No device of this room left to assign.";
    const nC = (o.c || []).length;
    const secs = [
      this._isec("dwkind", { title: "What it is", sum: this._dwSum(o), icon: this._dwIcon(o), body: kinds, def: !this._dwDone1(o) }), // O-11, S-1: open until confirmed
      this._isec("dwdev", { title: "Assigned devices", sum: nC ? `${nC} device${nC === 1 ? "" : "s"}` : "None yet", icon: "mdi:link-variant", def: nC > 0, body: devs ? `${devs}<p class="fhelp" style="margin-top:6px">${dfTerms("Each device keeps its own place on the plan. Refine it in Place devices.")}</p>` : `<p class="fhelp">Assign a device below, or drag one onto this ${kindW} on the plan.</p>${noDev}` }),
      this._isec("dwav", { title: "Available to assign", sum: q ? `${avail.length} found` : s.dwOther ? `${avail.length} available` : `${avail.length} in this room`, icon: "mdi:plus-circle-outline", def: avail.length > 0 || !!q, body: `${search}${plus || `<p class="fhelp">${none}</p>`}${o.k !== "passage" && !q && (others || s.dwOther) ? `<button class="link" data-act="dwother">${s.dwOther ? "Only this room's devices" : "See all available devices"}</button>` : ""}` }),
    ];
    const foot = this._ifoot({ act: "dwremove", icon: "mdi:trash-can-outline", label: "Remove it", note: "It is no longer a door or window on the plan. Its devices stay where they are. Undo brings it back." });
    return `<div class="details insp" data-dwop="${esc(id)}">${head}<div class="ibody">${drawn ? `<div class="dwpv">${this._dwPrevHtml(o)}</div>` : ""}${secs.join("")}</div>${foot}</div>`;
  },

  /** A door or window with no device of its own (John 12 Dec 10:59-11:04): FO-1 "Shows the state of" another one
   *  with a sensor (same room and wall first, nearest at the top), and MS-1 a shutter / inside covering without a
   *  device (drawn fully open; a device added later takes it over). */
  _dwNoDevHtml(o) {
    const mid = (q) => [(q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2], [mx, my] = mid(o);
    const same = (q) => [q.a, q.b].some((r) => r && (r === o.a || r === o.b));
    const cands = this._dwAll().filter((q) => q.id !== o.id && (q.c || []).length && q.k !== "passage" && this._dwStore()[q.id])
      .map((q) => { const [x, y] = mid(q); return { q, d: Math.hypot(x - mx, y - my) - (same(q) ? 1000 : 0) }; })
      .sort((p, q) => p.d - q.d).map((x) => x.q);
    const fo = `<div class="dwfld"><span>Shows the state of</span><select data-act="dwfo" aria-label="Shows the state of"><option value=""${o.fo ? "" : " selected"}>None</option>${cands.map((q) => `<option value="${esc(q.id)}"${o.fo === q.id ? " selected" : ""}>${esc(this._dwName(q))}</option>`).join("")}</select></div><p class="fhelp">${o.fo ? "It opens and closes on your dashboard with the one you chose." : "None: drawn as plans draw it (inside doors open, windows and outside doors closed)."}</p>`;
    const chip = (f, v, on, l) => `<button class="${on ? "on" : ""}" data-act="dwset" data-f="${f}" data-v="${v}">${l}</button>`;
    const sh = o.k === "passage" || o.k === "gate" ? "" : o.sh ? `<div class="dwfld"><span>Shutter, no device</span><button class="small" data-act="dwset" data-f="shman" data-v="del" title="No shutter" aria-label="Remove the shutter">✕</button></div><div class="lchips">${[["roller", "Roller"], ["sliding", "Sliding"], ["hinged", "Hinged"]].map(([v, l]) => chip("sht", v, o.sh.t === v, l)).join("")}</div>` : `<button class="link" data-act="dwset" data-f="shman" data-v="add">+ Add a shutter without a device</button>`;
    const cv = o.k !== "window" && o.k !== "door" ? "" : o.cv ? `<div class="dwfld"><span>Inside, no device</span><button class="small" data-act="dwset" data-f="cvman" data-v="del" title="Nothing inside" aria-label="Remove the inside covering">✕</button></div><div class="lchips">${chip("cvt", "curtain", o.cv.t === "curtain", "Curtain")}${chip("cvt", "roller", o.cv.t === "roller", "Roller")}</div>` : `<button class="link" data-act="dwset" data-f="cvman" data-v="add">+ Add a curtain or roller without a device</button>`;
    return `<div class="dwnodev">${cands.length ? fo : ""}${sh ? `<div>${sh}</div>` : ""}${cv ? `<div>${cv}</div>` : ""}${o.sh || o.cv ? `<p class="fhelp">Without a device it is drawn fully open.</p>` : ""}</div>`;
  },

  /** A new opening proposed by DF (a device dropped where there was none, or + Opening): nothing is created before
   *  Create. */
  _dwNewCardHtml() {
    const nw = this.s.dwNew;
    if (!nw) return "";
    const row = nw.key && this._dwDevices().find((x) => x.key === nw.key);
    const room = nw.a && nw.a !== "out" ? this._roomName(nw.a) : "";
    const head = this._ihead({ icon: `<ha-icon icon="mdi:plus"></ha-icon>`, name: `<b class="iname">New opening</b>`, sub: esc(room), quick: [] });
    const kinds = `<div class="lchips">${DW_KINDS.map(([k, l]) => `<button class="${nw.k === k ? "on" : ""}" data-act="dwnewkind" data-k="${k}">${l}</button>`).join("")}</div>`;
    const txt = row ? `DF didn't find an opening here. Add one for ${nm(row.name)}?` : "Add a door or window here?";
    return `<div class="details insp">${head}<div class="ibody"><div class="dwnew"><p>${txt}</p>${kinds}<p class="fhelp">Drag the round ends on the plan to match the opening.</p>
      <div class="dwnewb"><button class="btn" data-act="dwnewcancel">Cancel</button><button class="btn primary" data-act="dwnewok">${row ? "Create &amp; assign" : "Create"}</button></div></div></div></div>`;
  },
});
