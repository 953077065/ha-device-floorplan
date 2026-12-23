/** A small picture of an opening on a plan-coloured tile (pickers, Legend, guide): w × h px. */
function opTile(sp, w = 70, h = 30) {
  // LK-1: a lock sits on the wall past the latch end: room for it on the right
  const lk = sp.lock ? 16 : 0, L = (w - lk) * 0.62, T = Math.max(5, h * 0.22), x0 = (w - lk - L) / 2, y0 = h / 2 + (sp.sh ? T * 0.6 : 0);
  return `<svg class="optl" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><rect width="${w}" height="${h}" rx="4" fill="#e9e3d8"/><rect x="0" y="${(y0 - T / 2).toFixed(1)}" width="${x0.toFixed(1)}" height="${T.toFixed(1)}" fill="#3a4044"/><rect x="${(x0 + L).toFixed(1)}" y="${(y0 - T / 2).toFixed(1)}" width="${(w - x0 - L).toFixed(1)}" height="${T.toFixed(1)}" fill="#3a4044"/><g transform="translate(${x0.toFixed(1)} ${y0.toFixed(1)})">${opDraw({ ...sp, L, T, mask: { fill: "#f3f1ec", cap: "#4c5459" } })}</g></svg>`;
}

// ------------------------------------------------------------------ the opening's model (0.15.17)
// 0.15.19 (W-1, John 09:12-09:20): per kind only the ways it can open: [movement, panels, tile label, summary]
// ({k} / {K}: the kind's word). Windows have no "Tilt" (drawn as hinged); a garage door opens up or slides.
const OP_MOVES = {
  door: [["hinged", 1, "Hinged", "Hinged {k}"], ["hinged", 2, "Double hinged", "Double hinged {k}"], ["sliding", 1, "Sliding", "Sliding {k}"], ["sliding", 2, "Double sliding", "Double sliding {k}"]],
  window: [["hinged", 1, "Hinged", "Hinged {k}"], ["hinged", 2, "Double hinged", "Double hinged {k}"], ["sliding", 1, "Sliding", "Sliding {k}"], ["sliding", 2, "Double sliding", "Double sliding {k}"], ["pivot", 1, "Pivot", "Pivot {k}"]],
  garage: [["up", 1, "Opens up", "{K} that opens up"], ["sliding", 1, "Sliding", "Sliding {k}"]],
  gate: [["swing", 1, "Swing", "Swing {k}"], ["swing", 2, "Double swing", "Double swing {k}"], ["sliding", 1, "Sliding", "Sliding {k}"]],
};
const OP_LR = /(^|[\s_.-])(l|left|αριστερ\S*|1)($|[\s_.-])/i, OP_RR = /(^|[\s_.-])(r|right|δεξ\S*|2)($|[\s_.-])/i;
const OP_SHUT = /rola|roll|shutter|ρολ|παντζ/i;
const OP_STRAIGHT = 4; // O-16: degrees from horizontal or vertical within which a line is made straight

Object.assign(DeviceFloorplanPanel.prototype, {
  /** Which side of the opening's line (+1 = the line's left normal, as opDraw's +y) a room is on; "out" = the side
   *  without a room. 0 when neither. */
  _dwSideOf(o, room) {
    const [s1, s2] = this._dwSides(o);
    const v = room && room !== "out" ? (s1 === room ? 1 : s2 === room ? -1 : 0) : !s1 && s2 ? 1 : s1 && !s2 ? -1 : 0;
    if (v || (s1 && s2)) return v;
    // OS-1 (John 15 Dec 13:10): no room shape tells (a room without one): the walls do. The side outside the house is out
    const os = this._dwOutSide(o);
    return !os ? 0 : room && room !== "out" ? -os : os;
  },

  /** OS-1: which side of an opening's line is outside the house, from the walls (Re-Shape's inside of the house):
   *  +1 / -1 as _dwSideOf, 0 when both sides are inside (or outside), or the picture isn't read. */
  _dwOutSide(o) {
    const r = this._rdRead();
    if (!r || !r.ins) return 0;
    const R = this._ratio(), mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2, vx = (o.x2 - o.x1) * R, vy = o.y2 - o.y1, L = Math.hypot(vx, vy) || 1;
    const nx = -vy / L, ny = vx / L;
    const inH = (x, y) => r.ins[clamp(Math.floor((y / 100) * r.H), 0, r.H - 1) * r.W + clamp(Math.floor((x / 100) * r.W), 0, r.W - 1)];
    // past the wall's thickness: outside when any point a little further out is not in the house
    const out = (sg) => [1.5, 2.5, 4, 6].some((d) => !inH(mx + (sg * nx * d) / R, my + sg * ny * d));
    const a = out(1), b = out(-1);
    return a && !b ? 1 : b && !a ? -1 : 0;
  },

  /** R9 (DW14): is this door the home's entrance? Its name, a room's name on its sides or a connected device's name
   *  says entrance / front door / main door (English, German, Greek, Ukrainian, Chinese), or a lock is connected. */
  _dwEntrance(o) {
    if ((o.c || []).some((c) => c[1] === "lock")) return true;
    const st = (this._hass && this._hass.states) || {}, names = [this._dwName(o), ...[o.a, o.b].map((k) => (k && k !== "out" ? this._areaName(k) : ""))];
    for (const c of o.c || []) names.push(((st[c[0]] || {}).attributes || {}).friendly_name || "");
    const re = /entrance|entry|front ?door|main ?door|eingang|haust(ü|ue)r|wohnungst(ü|ue)r|είσοδ|εισοδ|εξώπορτ|εξωπορτ|κεντρικ(ή|η) π(ό|ο)ρτ|вхід|вхідн|парадн|入口|大门|正门|前门|入户门/i;
    return names.some((n) => re.test(String(n || "")));
  },

  /** The movement of an opening, by its kind (a stored one, or the kind's first). */
  _dwMove(o) {
    const ms = OP_MOVES[o.k] || [];
    return ms.some((m) => m[0] === o.mo) ? o.mo : ms.length ? ms[0][0] : "hinged";
  },

  /** 0.15.17: a kind just set or changed: a movement and panels that fit it, and, for a door or gate that swings,
   *  which way it opens (read from the picture, D-34), when not set yet. */
  _dwFill(o) {
    const ms = OP_MOVES[o.k];
    if (!ms) return;
    if (!ms.some((m) => m[0] === o.mo)) Object.assign(o, { mo: ms[0][0], pn: ms[0][1] });
    else if (!ms.some((m) => m[0] === o.mo && m[1] === (o.pn || 1))) o.pn = ms.find((m) => m[0] === o.mo)[1];
    // W-1: material only for doors (a window is always glass): a sliding door starts as glass, a hinged one as solid
    if (o.k !== "door") delete o.mt;
    // R9 (DW14, John 20 Dec 16:23): a door to the outside starts as Glass, unless it is the entrance (its name, its
    // room's or its sensor's says so, or a lock is connected); inside doors as Solid. Only a starting value.
    else if (!o.mt) o.mt = o.mo === "sliding" || (this._dwOuter(o) && !this._dwEntrance(o)) ? "glass" : "solid";
    if (o.k !== "door" && o.k !== "window") {
      delete o.sh;
      delete o.cv;
    }
    if (!o.sw && (o.k === "door" || o.k === "gate") && ["hinged", "swing"].includes(o.mo)) o.sw = this._dwSwingRead(o);
    // W-1 (John 09:22): a hinged window opens into its room by default (inwards); "Outside" for one that opens out
    if (!o.sw && o.k === "window" && o.mo === "hinged") o.sw = { into: this._dwInside(o), h: 1, src: "hand" };
  },

  /** The room on the inside of an opening (the side that is not outside); the first room between two rooms. */
  _dwInside(o) {
    return o.a && o.a !== "out" ? o.a : o.b && o.b !== "out" ? o.b : "out";
  },

  /** Which end of the line (1 = its start, 2 = its end) is on the left, seen from a room looking at the opening. */
  _dwLeftEnd(o, room) {
    return (this._dwSideOf(o, room) || 1) > 0 ? 1 : 2;
  },

  /** W-1: what the opening is, in a few words: "Hinged door", "Double sliding window", "Swing gate". */
  _dwSum(o) {
    if (!this._dwKnown(o)) return "Not set";
    const kind = (DW_KINDS.find((x) => x[0] === o.k) || [, "Opening"])[1];
    const m = (OP_MOVES[o.k] || []).find((x) => x[0] === this._dwMove(o) && x[1] === (o.pn || 1));
    return m ? m[3].replace("{K}", kind).replace("{k}", kind.toLowerCase()) : kind;
  },

  /** D-34: which way a door opens: the leaf and arc drawn in the picture (Re-Shape wlSwing); else an inner door opens
   *  into the room that is not a hallway or corridor, an outside door inwards, the hinge at the end nearer a corner of
   *  that room. { into, h, src: "read" }. */
  _dwSwingRead(o) {
    const pix = this._rd && this._rd.pix, r = this._rdRead();
    let h = 1, side = 0;
    if (pix) {
      try {
        const k = pix.W / 100, kh = pix.H / 100, t = r && r.t ? r.t * (pix.W / r.W) : 0;
        const g = wlSwing(pix, { x1: o.x1 * k, y1: o.y1 * kh, x2: o.x2 * k, y2: o.y2 * kh }, t);
        if (g) { h = g.h; side = g.side; }
      } catch (_e) { /* the rooms decide */ }
    }
    const [s1, s2] = this._dwSides(o), hall = (rm) => /hall|corridor|landing|διάδρ|χολ/i.test(this._roomName(rm) || "");
    let into = side ? (side > 0 ? s1 : s2) || "out" : "";
    if (!into) {
      const rooms = [s1, s2].filter(Boolean);
      into = rooms.length === 1 ? rooms[0] : rooms.find((rm) => !hall(rm)) || rooms[0] || o.a || "out";
      // the hinge at the end nearer a corner of that room
      const sh = (this.work.shapes || {})[into], R = this._ratio();
      if (Array.isArray(sh) && sh.length >= 3) {
        const dmin = (x, y) => Math.min(...sh.map((p) => Math.hypot((p[0] - x) * R, p[1] - y)));
        h = dmin(o.x1, o.y1) <= dmin(o.x2, o.y2) ? 1 : 2;
      }
    }
    return { into, h, src: "read" };
  },



  /** The state the drawing shows: "closed", "open", or "live" (the assigned devices now). */
  _dwState(o, mode) {
    // O-15: Open and Closed show every part in that state (the lock too)
    if (mode === "closed") return { open: [false, false], shut: [0, 0], cov: [0, 0], lock: true };
    if (mode === "open") return { open: [true, true], shut: [100, 100], cov: [100, 100], lock: false };
    return opLiveState(o, this._dwSlots(o), (this._hass && this._hass.states) || {}, null);
  },

  /** The colours that hide the plan's own drawing of an opening: always sampled from the picture (the floor of its
   *  first room and the wall past its ends). Realistic covers it; Classic shows it (14 Dec: no setting any more). */
  _dwMaskCols(o) {
    return opMask("auto", o.k, this._dwMaskAuto(o));
  },

  /** The Automatic masking colours of an opening, sampled from the picture: the floor of the room a door opens into
   *  (a window: the wall), the wall past its ends; null while the picture isn't read. */
  _dwMaskAuto(o) {
    const pix = this._rd && this._rd.pix;
    if (!pix) return null;
    const win = o.k === "window";
    const r = this._rdRead(), t = r && r.t ? r.t / r.W * 100 : 1;
    const px = (x, y) => {
      const xx = Math.min(pix.W - 1, Math.max(0, Math.round((x / 100) * pix.W))), yy = Math.min(pix.H - 1, Math.max(0, Math.round((y / 100) * pix.H))), i = (yy * pix.W + xx) * 4;
      return [pix.d[i], pix.d[i + 1], pix.d[i + 2]];
    };
    const med = (ps) => [0, 1, 2].map((j) => ps.map((p) => p[j]).sort((a, b) => a - b)[ps.length >> 1]);
    const spot = (x, y) => {
      const ps = [];
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) ps.push(px(x + (a * 100) / pix.W, y + (b * 100) / pix.H));
      return med(ps);
    };
    const rgb = (m) => `rgb(${m[0]},${m[1]},${m[2]})`;
    const R = this._ratio(), vx = (o.x2 - o.x1) * R, vy = o.y2 - o.y1, L = Math.hypot(vx, vy) || 1, ux = vx / L / R, uy = vy / L;
    const into = o.sw && o.sw.into ? this._dwSideOf(o, o.sw.into) : 0, sa = into || this._dwSideOf(o, o.a) || 1;
    const nx = (-vy / L / R) * sa, ny = (vx / L) * sa, cap = rgb(spot(o.x2 + ux * t * 1.5, o.y2 + uy * t * 1.5));
    if (win) return { fill: cap, cap };
    // O-19 (John 13:39): the floor from several spots along the whole opening on its room's side, their middle value;
    // when they disagree (furniture in the way), the room's own floor, measured over its shape
    const spots = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9].map((f) => spot(o.x1 + (o.x2 - o.x1) * f + nx * t * 1.6, o.y1 + (o.y2 - o.y1) * f + ny * t * 1.6));
    const m = med(spots), spread = Math.max(...spots.map((p) => Math.max(...[0, 1, 2].map((j) => Math.abs(p[j] - m[j])))));
    let fill = m;
    const room = into ? (into > 0 ? this._dwSides(o)[0] : this._dwSides(o)[1]) : o.a;
    const sh = spread > 40 && room && room !== "out" && this.work.shapes && this.work.shapes[room];
    if (sh) {
      const poly = dfFlatShape(sh, R) || [], xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), inside = (x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < ((poly[j][0] - poly[i][0]) * (y - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
        return c;
      };
      const ps = [], x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {
        const x = x0 + ((a + 0.5) / 12) * (x1 - x0), y = y0 + ((b + 0.5) / 12) * (y1 - y0);
        if (inside(x, y)) ps.push(px(x, y));
      }
      if (ps.length >= 8) fill = med(ps);
    }
    return { fill: rgb(fill), cap };
  },

  /** Build B: what the dashboard card can't work out itself, kept with the opening at every save: its sides (into, out,
   *  the left part), the wall's thickness (% of the plan's width), the Automatic masking colours, its name, the part
   *  each device watches, whether it is drawn (the user said what it is), whether it is to the outside. What can't be
   *  worked out now (the picture not read yet) keeps its last value. */
  _dwDerived(o) {
    const prev = o.dr || {}, r = this._rdRead(), m = this._dwMaskAuto(o), sp = this._opSpec(o, 1, 1, "closed");
    const dr = { into: sp.into, out: sp.out, flip: sp.flip ? 1 : 0, mo: sp.mo, dn: this._dwName(o), sla: this._dwSlots(o), dw: this._dwDrawn(o) ? 1 : 0, outer: this._dwOuter(o) ? 1 : 0 };
    if (sp.lkLine) dr.lk = 1; // LK-1
    const lt = this._dwWallT(o), wt = r && (lt || r.t) ? +(((lt || r.t) / r.W) * 100).toFixed(3) : prev.wt; // WT-1: its own wall
    if (wt) dr.wt = wt;
    const mk = m || (prev.fill ? { fill: prev.fill, cap: prev.cap } : null);
    if (mk) Object.assign(dr, { fill: mk.fill, cap: mk.cap });
    return dr;
  },

  /** The drawing spec of an opening, in local px: L long, T thick (the wall), state by mode. */
  _opSpec(o, L, T, mode, extra = {}) {
    const out = this._dwSideOf(o, "out") || -(this._dwSideOf(o, o.a) || 1);
    const into = o.sw ? this._dwSideOf(o, o.sw.into) || 1 : o.k === "window" ? -out : this._dwSideOf(o, o.a) || 1;
    const lock = (o.c || []).some((c) => c[1] === "lock");
    return { L, T, k: o.k, mo: this._dwMove(o), pn: o.pn, mt: o.k === "door" ? o.mt : undefined, sh: o.sh || null, cv: o.cv || null, into, h: o.sw ? o.sw.h : 1, sd: o.sd || 1, out, flip: this._dwSideOf(o, o.a) < 0, lock, lkLine: lock && this._dwLkLine(o), st: this._dwState(o, mode), ...extra };
  },

  /** LK-1: no wall goes on past the latch end (a corner, the next opening): the lock badge sits on the opening's latch
   *  end instead of the wall. Read from the walls DF read (false while the picture isn't read: on the wall). */
  _dwLkLine(o) {
    const r = this._rdRead();
    if (!r || !r.wall || o.pn === 2) return false;
    const h = o.sw ? o.sw.h : 1, ex = (h === 2 ? o.x1 : o.x2) / 100 * r.W, ey = (h === 2 ? o.y1 : o.y2) / 100 * r.H;
    const vx = ((o.x2 - o.x1) / 100) * r.W, vy = ((o.y2 - o.y1) / 100) * r.H, L = Math.hypot(vx, vy) || 1, ux = (vx / L) * (h === 2 ? -1 : 1), uy = (vy / L) * (h === 2 ? -1 : 1);
    const t = Math.max(2, r.t || 4);
    let n = 0, hit = 0;
    for (const a of [0.8, 1.4, 2]) for (const d of [-t / 3, 0, t / 3]) {
      const X = Math.round(ex + ux * a * t - uy * d), Y = Math.round(ey + uy * a * t + ux * d);
      if (X < 0 || Y < 0 || X >= r.W || Y >= r.H) continue;
      n++;
      if (r.wall[Y * r.W + X]) hit++;
    }
    return n > 0 && hit / n < 0.4;
  },

  /** 0.15.18 (O-5, John 02:36-02:54): how many of the plan's own px make a metre: the plan's measurement, else its doors
   *  (a door opening is about 0.85 m; the median of them), else its walls (about 0.3 m). */
  _opPxM(all) {
    const VW = this._vpW || 800, VH = this._vpH || 500, p = this._plan(), sc = this._scale();
    if (p && p.width && sc.x) return VW / (p.width * sc.x);
    const ls = (all || this._dwAll()).filter((o) => o.k === "door").map((o) => Math.hypot(((o.x2 - o.x1) / 100) * VW, ((o.y2 - o.y1) / 100) * VH) / 0.85).sort((a, b) => a - b);
    if (ls.length >= 2) return ls.length % 2 ? ls[ls.length >> 1] : (ls[ls.length / 2 - 1] + ls[ls.length / 2]) / 2;
    return this._dwTpx() / 0.3;
  },

  /** The sizes of an opening's parts: real size × 1.5 on this plan, nothing under 3 px (O-5); a roller box never deeper
   *  than the wall, unless the wall is drawn thinner than the box can be read (then it sits just outside the line). */
  _opSz(o, pxM, T) {
    return opSizes(pxM, T, this._dwOuter(o));
  },
});

// ------------------------------------------------------------------ the opening's card (0.15.17, mockup v1)
Object.assign(DeviceFloorplanPanel.prototype, {
  /** The preview: the opening as on the plan, its first room below (so left is left, seen from that room); Open /
   *  Closed above it (they change only the preview, rule 26). */
  _dwPrevHtml(o) {
    // the opening 180 px long; its wall and parts in the same proportion as on the plan
    const VW = this._vpW || 800, VH = this._vpH || 500, Lp = Math.hypot(((o.x2 - o.x1) / 100) * VW, ((o.y2 - o.y1) / 100) * VH) || 1, k = 180 / Lp;
    // O-15 (John 11:55): Open and Closed only, each showing every part in that state; it starts on what the devices say
    // now (Closed when it has none)
    const live = (o.c || []).length ? this._dwState(o, "live") : null, liveOpen = !!(live && (live.open[0] || live.open[1]));
    const pv = this.s.dwPrev && this.s.dwPrev.id === o.id ? this.s.dwPrev.v : null, mode = pv || (live ? (liveOpen ? "open" : "closed") : (o.ns || "open") === "closed" ? "closed" : "open"); // DW3: no sensor = its set state
    const W = 300, L = 180, T = Math.max(6, Math.min(36, this._dwTpx() * k)), x0 = (W - L) / 2;
    const sa = this._dwSideOf(o, o.a), rot = sa < 0 ? ` rotate(180 ${L / 2} 0)` : "";
    const [s1, s2] = this._dwSides(o), lab = (r) => (r === "out" || !r ? "Outside" : this._roomName(r));
    const below = sa < 0 ? s2 || o.a : s1 || o.a, above = sa < 0 ? s1 || o.b : s2 || o.b;
    const sp = this._opSpec(o, L, T, mode, { arc: true, nums: true, rot: sa < 0 ? 180 : 0, sz: this._opSz(o, this._opPxM() * k, T) });
    // the picture grows to fit a leaf swinging open (its reach on the side it opens into)
    const mo = sp.mo || "hinged", reach = mode === "open" && ["hinged", "swing"].includes(mo) && o.k !== "garage" ? (sp.pn === 2 ? L / 2 : L) + 6 : 0;
    const down = (sp.into || 1) * (sa < 0 ? -1 : 1) > 0, pad = o.sh ? 66 : 56, top = !down && reach ? Math.max(pad, reach + T / 2 + 18) : pad, bot = down && reach ? Math.max(pad, reach + T / 2 + 18) : pad;
    const H = top + bot, y0 = top;
    const tabs = [["open", "Open"], ["closed", "Closed"]].map(([v, l]) => `<button class="${mode === v ? "on" : ""}" data-act="dwprev" data-v="${v}">${l}</button>`).join("");
    return `<div class="dwptop"><span>Preview</span><div class="lchips dwptabs">${tabs}</div></div><svg class="dwprev" style="stroke:none" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(this._dwName(o))}"><rect width="${W}" height="${H}" rx="8" fill="#efe9df"/>
      <rect x="0" y="${y0 - T / 2}" width="${x0}" height="${T}" fill="#3a4044"/><rect x="${x0 + L}" y="${y0 - T / 2}" width="${W - x0 - L}" height="${T}" fill="#3a4044"/>
      <g class="dwpvg" transform="translate(${x0} ${y0})${rot}">${this._dwPrevDraw(o.id, sp)}</g>
      <text x="8" y="${H - 8}" font-size="11" fill="#6b6459">${esc(lab(below))}</text><text x="8" y="15" font-size="11" fill="#6b6459">${esc(lab(above))}</text></svg>`;
  },

  /** MV-1: the preview moves between Open and Closed as the dashboard does (opTween, 350 ms; reduced motion: at once);
   *  while it moves only the drawing is drawn again on each frame. */
  _dwPrevDraw(id, sp) {
    const tw = (this._opTw = this._opTw || {}), r = opTween(tw, `prev:${id}`, sp.st, performance.now());
    if (r.moving && !this._opRaf) {
      this._opRaf = requestAnimationFrame(() => {
        this._opRaf = 0;
        const g = this.shadowRoot && this.shadowRoot.querySelector("svg.dwprev g.dwpvg");
        if (g) g.innerHTML = this._dwPrevDraw(id, sp);
      });
    }
    return opDraw({ ...sp, st: r.st });
  },

  /** "What it is": presets, the kinds, how it moves and how many panels (drawn), the material, which way a door opens. */
  _dwWhatHtml(o, known) {
    const k = known ? o.k : "", mo = this._dwMove(o), pn = o.pn || 1, chip = (act, v, on, label, extra = "") => `<button class="${on ? "on" : ""}" data-act="${act}" data-v="${esc(v)}" ${extra}>${label}</button>`;
    const kinds = `<div class="lchips">${DW_KINDS.map(([kk, l]) => chip("dwkind", kk, k === kk, l, `data-k="${kk}"`)).join("")}</div>`;
    if (!known || o.k === "passage") return `${kinds}${known ? "" : `<p class="fhelp">A door or a window? Choose it here.</p>`}`;
    // W-1: only the ways this kind can open, drawn in its own colours (hinged ones shown swinging, the rest closed)
    const tiles = (OP_MOVES[o.k] || []).map(([m, n, l]) => `<button class="dwmv ${mo === m && pn === n ? "on" : ""}" data-act="dwset" data-f="mo" data-v="${m}:${n}" title="${l}">${opTile({ k: o.k, mo: m, pn: n, mt: o.k === "door" ? o.mt || "solid" : undefined, sd: 2, plain: true, st: { open: [m === "hinged" || m === "swing" || m === "pivot", m === "hinged" || m === "swing"] } }, 64, 30)}<small>${l}</small></button>`).join("");
    const mat = o.k === "door" ? `<div class="dwfld"><span>Material</span><div class="lchips">${chip("dwset", "solid", (o.mt || "solid") === "solid", "Solid", 'data-f="mt"')}${chip("dwset", "glass", o.mt === "glass", "Glass", 'data-f="mt"')}</div></div>` : "";
    let rows = "";
    if (["hinged", "swing"].includes(mo) && o.k !== "garage") {
      // which room it opens into (D-34); for one leaf, its hinge side seen from that room (replaces "Flip hinge")
      const sw = o.sw || (o.k === "window" ? { into: this._dwInside(o), h: 1, src: "hand" } : this._dwSwingRead(o)), rs = [...new Set([o.a || "out", o.b || "out", sw.into])];
      const opt = rs.map((r) => `<option value="${esc(r)}" ${r === sw.into ? "selected" : ""}>${esc(r === "out" ? "Outside" : this._roomName(r))}</option>`).join("");
      rows = `<div class="dwfld"><span>Opens into</span><select data-act="dwinto" aria-label="Opens into">${opt}</select></div>`;
      if (pn === 1) {
        const le = this._dwLeftEnd(o, sw.into);
        rows += `<div class="dwfld"><span>Hinge side</span><div class="lchips">${chip("dwset", "L", sw.h === le, "Left", 'data-f="hinge"')}${chip("dwset", "R", sw.h !== le, "Right", 'data-f="hinge"')}</div></div>`;
      }
      if (sw.src === "read") rows += `<p class="fhelp">Read from your floorplan. Change it if it's wrong.</p>`;
    } else if (mo === "sliding" && pn === 1) {
      // O-7: a single sliding one goes into the wall at one end, seen from its first room
      const le = this._dwLeftEnd(o, this._dwInside(o)), sd = o.sd || 1;
      rows = `<div class="dwfld"><span>Slides into</span><div class="lchips">${chip("dwset", "L", sd === le, "Left", 'data-f="sd"')}${chip("dwset", "R", sd !== le, "Right", 'data-f="sd"')}</div></div>`;
    }
    return `${kinds}<div class="dwfld"><span>How it opens</span></div><div class="dwmvs">${tiles}</div>${mat}${rows}${this._dwNsHtml(o)}`;
  },

  /** DW3-DW11 (John 20 Dec 16:09-16:13): the opening's state on the cards and for the light when no sensor tells it:
   *  "When no sensor is connected" (Open · Closed · Unknown, default Open); with a sensor, its live state first and the
   *  same choice as "When sensor is unavailable". One stored value, `ns`. Passages are always open (not shown). */
  _dwNsHtml(o) {
    if (o.k === "passage") return "";
    const ns = ["open", "closed", "unknown"].includes(o.ns) ? o.ns : "open";
    const noun = { door: "door", window: "window", garage: "garage door", gate: "gate" }[o.k] || "door";
    const glass = o.k === "window" || (o.k === "door" && o.mt === "glass");
    const help = {
      open: `DF treats this ${noun} as open, allowing light to pass between rooms.`,
      closed: glass ? `DF treats this ${noun} as closed. Light still passes through its glass.` : `DF treats this ${noun} as closed, blocking light between rooms.`,
      unknown: `DF draws this ${noun} without a state and lets light pass between rooms.`,
    }[ns];
    const L = [["open", "Open"], ["closed", "Closed"], ["unknown", "Unknown"]];
    const sens = (o.c || []).map((c) => c[0]).find((e) => String(e).startsWith("binary_sensor."));
    if (!sens) {
      const chips = L.map(([v, l]) => `<button class="${ns === v ? "on" : ""}" data-act="dwset" data-f="ns" data-v="${v}">${l}</button>`).join("");
      return `<div class="dwns"><h5>When no sensor is connected</h5><div class="lchips">${chips}</div><p class="fhelp">${help}</p></div>`;
    }
    const st = this._hass && this._hass.states[sens], nm = (st && st.attributes.friendly_name) || sens;
    const now = !st || ["unavailable", "unknown"].includes(st.state) ? "Unavailable" : st.state === "on" ? "Open" : "Closed";
    const opt = L.map(([v, l]) => `<option value="${v}" ${ns === v ? "selected" : ""}>${l}</option>`).join("");
    return `<div class="dwns"><div class="dwnsh"><h5>Opening state</h5><span class="dwlive">${SVG.link}Live sensor</span></div>
      <div class="dwnsr"><span>${esc(nm)}</span><b>${now}</b></div>
      <div class="dwnsr"><span>When sensor is unavailable</span><select data-act="dwns" aria-label="When sensor is unavailable">${opt}</select></div></div>`;
  },

  /** One change made in the card (presets, movement, material, hinge, shutter, slots). Inside nothing: it opens _change. */
  _dwEdit(f, v, eid, op0) {
    const s = this.s, dr = s.dwDraft;
    // S-1: in an opened suggestion the draft changes (nothing is stored before Assign)
    if (op0 && dr && dr.op === op0) {
      this._dwApply(dr.o, f, v);
      this._dwFill(dr.o);
      this._render();
      return;
    }
    const id0 = String(s.sel || "").slice(3);
    this._change(() => {
      const id = this._dwKeep(id0), o = id && this._dwStore()[id];
      if (!o) return;
      s.sel = `op:${id}`;
      // M-3: any choice in "What it is" is the user saying what it is ("Looks right" too)
      if (!["sht", "cvt", "cvl"].includes(f)) o.kc = 2;
      this._dwApply(o, f, v);
      this._dwFill(o);
      this._dwSync(id, true);
    });
    // O-11: a section you work in stays open (its first look follows what is left to do)
    this._setOpen([["sht", "cvt", "cvl", "shman", "cvman", "fo"].includes(f) ? "dwdev" : "dwkind"], true);
    this._render();
  },

  /** One change of "What it is" or a group's header, on an opening or a draft. */
  _dwApply(o, f, v) {
    if (f === "mo") {
      // W-1: a door whose material was still its movement's default follows the new movement's default
      const [m, n] = String(v).split(":"), def = (x) => (x === "sliding" ? "glass" : "solid");
      if (o.k === "door" && (!o.mt || o.mt === def(o.mo))) o.mt = def(m);
      Object.assign(o, { mo: m, pn: Number(n) });
    }
    else if (f === "mt") o.mt = v;
    else if (f === "ns") o.ns = ["open", "closed", "unknown"].includes(v) ? v : "open";
    else if (f === "into") o.sw = { into: v, h: (o.sw || { h: 1 }).h || 1, src: "hand" };
    else if (f === "hinge") {
      const sw = o.sw || (o.k === "window" ? { into: this._dwInside(o) } : this._dwSwingRead(o)), le = this._dwLeftEnd(o, sw.into);
      o.sw = { into: sw.into, h: v === "L" ? le : 3 - le, src: "hand" };
    } else if (f === "sd") {
      const le = this._dwLeftEnd(o, this._dwInside(o));
      o.sd = v === "L" ? le : 3 - le;
    }
    else if (f === "sht" && o.sh) o.sh = { ...o.sh, t: v };
    // MS-1 (John 12 Dec 11:03-11:04): a shutter or an inside covering without a device: added, taken away
    else if (f === "shman") {
      if (v === "add") o.sh = { t: "roller", n: o.pn === 2 ? 2 : 1, man: 1 };
      else delete o.sh;
    } else if (f === "cvman") {
      if (v === "add") o.cv = { t: "curtain", n: o.pn === 2 ? 2 : 1, lt: "light", man: 1 };
      else delete o.cv;
    } else if (f === "fo") {
      // FO-1: shows the open / closed state of another door or window (one with a device)
      if (v) o.fo = v;
      else delete o.fo;
    }
    else if (f === "cvt" && o.cv) o.cv = { ...o.cv, t: v === "curtain" ? "curtain" : "roller" };
    else if (f === "cvl" && o.cv) o.cv = { ...o.cv, lt: v === "dark" ? "dark" : "light" };
  },
});
