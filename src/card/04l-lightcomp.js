/* LC-1 (John 16 Dec 23:38-23:53; claude/DESIGN-DF-LIGHT-COMPOSITOR-V1.md, claude/DF-LIGHT-PURPOSE-AND-BUDGET.md): one
 * light model, drawn on canvases that are kept across the card's redraws and painted again only when their light
 * changes (or after a zoom settles). Sources: the night (what is left when the sky light is gone) with every lamp
 * adding its light, the lamps' glow by day, rooms darkened by closed shutters and by a grey sky, and natural daylight
 * through the outside windows and glass doors (the sky's light, and sun patches from where the sun really is: True
 * North, the sun (SP-1: worked out from the home's location and the time, Replay too), the weather). Every lamp's light is worked out once (its falloff cut by what it sees through walls
 * and openings, with soft edges) and kept as its own small picture; a repaint only mixes those pictures. Sharp things
 * (walls, room shapes, door boxes, the picture's own transparency) stay CSS masks, as before. The old SVG engine was
 * removed after John compared the two (17 Dec). */
const LC_MAX = 2560; // the widest a light canvas gets, in px
const _lcLamps = new Map(); // a lamp's light picture, by everything it depends on
let _lcFilt = null;
function lcFilterOk() {
  if (_lcFilt == null) {
    try {
      const g = document.createElement("canvas").getContext("2d");
      g.filter = "blur(2px)";
      _lcFilt = g.filter === "blur(2px)";
    } catch (_e) {
      _lcFilt = false;
    }
  }
  return _lcFilt;
}
function lcCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
/** A soft copy, blurred by r px: the canvas filter, or (a browser without it) drawn small and scaled back up. */
function lcBlur(src, r) {
  const out = lcCanvas(src.width, src.height), g = out.getContext("2d");
  if (r < 0.5) {
    g.drawImage(src, 0, 0);
    return out;
  }
  if (lcFilterOk()) {
    g.filter = `blur(${r.toFixed(2)}px)`;
    g.drawImage(src, 0, 0);
    return out;
  }
  const k = Math.max(1, Math.min(8, r)), sm = lcCanvas(src.width / k, src.height / k);
  sm.getContext("2d").drawImage(src, 0, 0, sm.width, sm.height);
  g.imageSmoothingEnabled = true;
  g.drawImage(sm, 0, 0, out.width, out.height);
  return out;
}
/** The old glow's saturate(1.6), worked into the colour (no filter drawn at every paint). */
function lcSat(rgb, s = 1.6) {
  const [r, g, b] = String(rgb).split(",").map(Number), L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, L + (v - L) * s)))).join(",");
}
const lcPolyPath = (P, kx, ky, ox = 0, oy = 0) => {
  const p = new Path2D();
  P.forEach((q, i) => (i ? p.lineTo(q[0] * kx - ox, q[1] * ky - oy) : p.moveTo(q[0] * kx - ox, q[1] * ky - oy)));
  p.closePath();
  return p;
};
/** The sunlit pieces of an opening, along its line from A (picture px): its glass parts (the frame's edges and posts
 *  cut out), minus what its shutters and curtains cover (John 17 Dec). One that comes down (a roller shutter or blind)
 *  keeps its piece's width and lowers its top: f = how much of the height is open (the beam gets shorter). One that
 *  moves sideways (a sliding shutter, a curtain) covers its piece from the side it parks on (the beam gets narrower).
 *  Two of one kind cover half each, the first from A. Returns [{ a, b, f }] with 0 < f <= 1. */
function lcPieces(o, st, L, pn, frM, muM) {
  const fr = Math.min(frM, L * 0.1), mu = Math.min(muM, L * 0.1), seg = (L - 2 * fr - (pn - 1) * mu) / pn;
  if (seg <= 0) return [];
  const covers = [];
  const add = (vals, n, side, single) => {
    const k = n === 2 ? 2 : 1;
    for (let i = 0; i < k; i++) {
      const p = Math.max(0, Math.min(100, Number((vals || [])[i] ?? 100))) / 100;
      covers.push({ a: (L * i) / k, b: (L * (i + 1)) / k, p, side: side ? (k === 2 ? (i ? "b" : "a") : single) : null });
    }
  };
  if (o.sh) add(st.shut, o.sh.n, o.sh.t === "sliding", o.sd === 2 ? "b" : "a");
  if (o.cv) add(st.cov, o.cv.n, o.cv.t === "curtain", "a");
  const cut = new Set([0, L]);
  const glass = [];
  for (let i = 0; i < pn; i++) { const a = fr + i * (seg + mu); glass.push([a, a + seg]); cut.add(a); cut.add(a + seg); }
  // where a sideways one ends: its covered stretch starts at the side it parks on
  const hz = covers.filter((c) => c.side).map((c) => {
    const w = (c.b - c.a) * (1 - c.p);
    return c.side === "a" ? [c.a, c.a + w] : [c.b - w, c.b];
  });
  for (const c of covers) { cut.add(c.a); cut.add(c.b); }
  for (const h of hz) { cut.add(h[0]); cut.add(h[1]); }
  const xs = [...cut].filter((x) => x >= 0 && x <= L).sort((x, y) => x - y), out = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1], m = (a + b) / 2;
    if (b - a < 0.5 || !glass.some((g) => m > g[0] && m < g[1]) || hz.some((h) => m > h[0] && m < h[1])) continue;
    const f = Math.min(1, ...covers.filter((c) => !c.side && m > c.a && m < c.b).map((c) => c.p));
    if (f <= 0.01) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.b - a) < 0.01 && Math.abs(last.f - f) < 0.001) last.b = b;
    else out.push({ a, b, f });
  }
  return out;
}
const lcKey = (s) => (typeof cwHash === "function" ? cwHash(String(s)) : String(s).length + String(s).slice(0, 40));

/** A lamp's light picture at W x H (the canvas it is mixed into): mode "night" (adds to the night, the old light map's
 *  falloff and reach) or "glow" (the lamps' tint by day). Kept until anything it depends on changes. */
function lcLamp(p, mode, W, H) {
  const key = `${mode}|${W}x${H}|${p.rgb}|${p.b.toFixed(3)}|${p.ell.map((e) => `${e.x.toFixed(2)},${e.y.toFixed(2)},${e.rx.toFixed(2)},${e.ry.toFixed(2)}`).join(";")}|${p.reach ? lcKey(p.reach) : "-"}|${p.shapes ? lcKey(JSON.stringify(p.shapes)) : "-"}`;
  const have = _lcLamps.get(key);
  if (have) return have;
  const kx = W / 100, ky = H / 100, grow = mode === "night" ? 1.6 : 1, soft = 0.0035 * W;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of p.ell) {
    x0 = Math.min(x0, (e.x - e.rx * grow) * kx); x1 = Math.max(x1, (e.x + e.rx * grow) * kx);
    y0 = Math.min(y0, (e.y - e.ry * grow) * ky); y1 = Math.max(y1, (e.y + e.ry * grow) * ky);
  }
  x0 = Math.max(0, Math.floor(x0 - 2 * soft)); y0 = Math.max(0, Math.floor(y0 - 2 * soft));
  x1 = Math.min(W, Math.ceil(x1 + 2 * soft)); y1 = Math.min(H, Math.ceil(y1 + 2 * soft));
  const out = { cv: null, x: x0, y: y0 };
  if (x1 - x0 < 1 || y1 - y0 < 1) return out;
  const cv = lcCanvas(x1 - x0, y1 - y0), g = cv.getContext("2d");
  const col = mode === "night" ? String(p.rgb).split(",").map((v) => Math.round(255 - (255 - Number(v)) * 0.45)).join(",") : lcSat(p.rgb);
  for (const e of p.ell) {
    g.save();
    g.translate(e.x * kx - x0, e.y * ky - y0);
    g.scale(e.rx * grow * kx, e.ry * grow * ky);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    if (mode === "night") for (const t of LM_T) gr.addColorStop(t, `rgba(${col},${Math.min(1, 1.6 * p.b * lmFall(t)).toFixed(3)})`);
    else {
      gr.addColorStop(0, `rgba(${col},${(0.9 * p.b).toFixed(3)})`);
      gr.addColorStop(1, `rgba(${col},0)`);
    }
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 1, 0, 2 * Math.PI);
    g.fill();
    g.restore();
  }
  // cut by what the lamp sees (soft edges), or by its room's shapes where the plan has no walls yet
  if (p.reach) {
    const m = lcCanvas(cv.width, cv.height), mg = m.getContext("2d");
    mg.translate(-x0, -y0);
    mg.scale(kx, ky);
    mg.fillStyle = "#fff";
    mg.fill(new Path2D(p.reach));
    g.globalCompositeOperation = "destination-in";
    g.drawImage(lcBlur(m, soft), 0, 0);
  } else if (p.shapes && p.shapes.length) {
    const m = lcCanvas(cv.width, cv.height), mg = m.getContext("2d");
    mg.fillStyle = "#fff";
    for (const P of p.shapes) mg.fill(lcPolyPath(P, kx, ky, x0, y0));
    g.globalCompositeOperation = "destination-in";
    g.drawImage(m, 0, 0);
  }
  out.cv = cv;
  if (_lcLamps.size > 120) _lcLamps.clear();
  _lcLamps.set(key, out);
  return out;
}

/** How strong the sun is through the clouds, 0…1, from a weather entity (the one chosen, else the first): its cloud
 *  coverage where it gives one, else its condition. No weather entity: a clear day. */
const LC_WX = { sunny: 1, "clear-night": 1, windy: 1, exceptional: 1, "windy-variant": 0.6, partlycloudy: 0.55, cloudy: 0.2, fog: 0.1 };
const LC_WET = ["rainy", "pouring", "snowy", "snowy-rainy", "hail", "lightning", "lightning-rainy"];

/** The sun's light colour by its height: deep warm at the horizon, near white high up. */
function lcSunRgb(e) {
  const t = Math.max(0, Math.min(1, (e - 2) / 28));
  return [255, Math.round(160 + 85 * t), Math.round(80 + 140 * t)].join(",");
}

Object.assign(DeviceFloorplanCard.prototype, {

  _lcWeather() {
    const n = this._night(), hs = (this._hass && this._hass.states) || {};
    let eid = n.weather && hs[n.weather] ? n.weather : null;
    if (!eid) eid = Object.keys(hs).find((k) => k.startsWith("weather.")) || null;
    if (!eid) return { f: 1, eid: null };
    const s = hs[eid], cc = Number(s.attributes && s.attributes.cloud_coverage);
    const f = Number.isFinite(cc) && s.attributes.cloud_coverage != null ? 1 - (0.9 * Math.max(0, Math.min(100, cc))) / 100 : LC_WX[s.state] ?? (LC_WET.includes(s.state) ? 0.08 : 1);
    return { f, eid };
  },

  /** What the night and the daylight are cut to: only inside the home where every room has a shape (with the joints
   *  and door boxes), the walls (the night gives them half its darkness, the daylight leaves them out), and never where
   *  the picture itself is see-through. As the old night's masks, but drawn into the canvas when it is painted, so the
   *  browser has no mask to work out again at every redraw. */
  _lcHome(a) {
    // L2 (John 8 Dec): a room with a shape is its shape; a room with only its pin is the floor its walls close in
    // (found from the pin, L14). Everything else is outside the home: never darkened or lit (19 Dec: see-through parts
    // inside the home belong to it). A pin whose floor can't be closed by the walls: the whole picture, as before.
    const rooms = Object.values(a.areas || {}).filter((x) => x.x != null || x.shape);
    const has = (x) => Array.isArray(x.shape) && x.shape.length >= 3;
    const pinned = rooms.some((x) => !has(x)), F = pinned ? this._lcDayField(a) : null;
    const fl = F && F.pins ? { gw: F.gw, gh: F.gh, floor: F.room.map((r) => (r > F.nShaped ? 1 : 0)) } : null, full = pinned && (!fl || F.pinFail);
    const shapes = rooms.length && (!pinned || fl) ? rooms.filter(has).map((x) => x.shape).concat(rooms.some(has) ? roomLinks(a).all().flatMap((x) => x[2]) : [], rooms.some(has) ? this._opsNightShapes(a) : []) : [];
    const LWs = this._lightWalls(a), nw = LWs.look || LWs.night;
    return { shapes, fl, full, M: nw ? wallMask(nw) : null, key: `${lcKey(JSON.stringify(shapes))}|${fl ? F.key : "-"}|${full ? 1 : 0}|${nw ? lcKey(nw.d) : "-"}|${this._img || ""}` };
  },

  /** DS-1 (John 18 Dec, design claude/DESIGN-DF-DAYLIGHT-SHADING-V1.md): daylight in the rooms. The rooms are dark
   *  unless daylight reaches them: it starts at every outside window and glass door (and an outside door while open),
   *  as much as its shutters and curtains let in, spreads over the floor on the plan's wall map, walls stop it, it fades
   *  with distance (about 2.6 m to a third) and a doorway lets only a little through. Doors inside the house count as
   *  open. One calculation gives each room's level and the fading inside it; worked out again only when an opening,
   *  its shutters, the walls or the rooms change. Returns the grid: L (1 = fully lit), floor, gap (doorways between
   *  rooms), room (index + 1 per cell), ids. */
  _lcDayField(a) {
    const areas = a.areas || {}, shaped = Object.keys(areas).filter((k) => Array.isArray(areas[k].shape) && areas[k].shape.length >= 3);
    const pw = Number(a.image_width) || 1000, ph = Number(a.image_height) || 625;
    const mpp = Number(a.metres_per_px_x) > 0 ? Number(a.metres_per_px_x) : 12 / pw; // 12 m wide without a scale, as the sun
    const lw = this._lightWalls(a).light, M = lw ? wallMask(lw) : null;
    // L14 (John 20 Dec 22:00): no room shapes: the home is the floor reached from the room pins without crossing a
    // wall; no walls kept, or no pins: no daylight in rooms
    // L2: every room without a shape is found from its pin, also next to rooms with shapes
    const pk = M ? Object.keys(areas).filter((k) => !shaped.includes(k) && Number.isFinite(Number(areas[k].x)) && Number.isFinite(Number(areas[k].y))) : [];
    const pins = pk.map((k) => areas[k]);
    if (!shaped.length && !pins.length) return null;
    const ids = shaped.concat(pk);
    // L12: every opening DF knows (set up, set up without a device, found in the picture); the ones to the outside let
    // daylight in, as much as glass or an open door and their shutters and curtains let in; the ones not set up always
    // (no door confirmed: L13; doors to the outside are glass by default: DW13)
    const all = this._lightOps(a), src = [];
    for (const q of all) {
      if (!q.out || q.k === "passage" || !q.pass || q.T < 0.02) continue;
      src.push({ x1: q.x1, y1: q.y1, x2: q.x2, y2: q.y2, out: q.out, T: q.T });
    }
    // K1 / R10-R12: between rooms daylight goes where the lamps' light goes: through every opening that lets light
    // through, and a closed solid door stops it
    const inner = all.filter((q) => !q.out);
    const sig = `${pw}x${ph}|${mpp}|${src.map((q) => `${q.x1},${q.y1},${q.x2},${q.y2},${q.T.toFixed(3)}`).join(";")}|${inner.map((q) => `${q.x1},${q.y1},${q.pass ? 1 : 0}`).join(";")}|${pins.map((x) => `${x.x},${x.y}`).join(";")}`;
    const memo = this._lcDfMemo;
    if (memo && memo.areas === a.areas && memo.lw === lw && memo.sig === sig) return memo.res;
    // the grid: about 9 cm a cell, 60 to 200 cells wide
    const realW = pw * mpp, gw = Math.round(Math.min(200, Math.max(60, realW / 0.09))), gh = Math.max(16, Math.round((gw * ph) / pw)), cell = realW / gw;
    const N = gw * gh, room = new Int16Array(N), wall = new Uint8Array(N);
    shaped.forEach((k, i) => {
      const P = areas[k].shape;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      for (let gy = Math.max(0, Math.floor((y0 / 100) * gh)); gy <= Math.min(gh - 1, Math.ceil((y1 / 100) * gh)); gy++)
        for (let gx = Math.max(0, Math.floor((x0 / 100) * gw)); gx <= Math.min(gw - 1, Math.ceil((x1 / 100) * gw)); gx++)
          if (!room[gy * gw + gx] && inPoly(((gx + 0.5) / gw) * 100, ((gy + 0.5) / gh) * 100, P)) room[gy * gw + gx] = i + 1;
    });
    if (M) {
      // a cell is wall if any of the wall map's pixels under it is (a thin wall never lets light through)
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        const X0 = Math.floor((gx / gw) * M.w), X1 = Math.max(X0 + 1, Math.ceil(((gx + 1) / gw) * M.w)), Y0 = Math.floor((gy / gh) * M.h), Y1 = Math.max(Y0 + 1, Math.ceil(((gy + 1) / gh) * M.h));
        let w = 0;
        for (let Y = Y0; Y < Y1 && !w; Y++) for (let X = X0; X < X1; X++) if (M.m[Y * M.w + X] === 1) { w = 1; break; }
        wall[gy * gw + gx] = w;
      }
    }
    // the cells along an opening's line, across its whole wall: its line can sit on one face of the wall and the room
    // shapes stop short of it (John 21 Dec 09:29: WC and Bathroom into the Corridor), so 1.25 × the wall's thickness
    // each side, plus a cell and a half
    const along = (q, fn) => {
      const ax = (q.x1 / 100) * gw, ay = (q.y1 / 100) * gh, bx = (q.x2 / 100) * gw, by = (q.y2 / 100) * gh;
      const L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L, hw = ((q.t || 1.2) / 100) * gw * 1.25 + 1.5;
      for (let gy = Math.max(0, Math.floor(Math.min(ay, by) - hw - 1)); gy <= Math.min(gh - 1, Math.ceil(Math.max(ay, by) + hw + 1)); gy++)
        for (let gx = Math.max(0, Math.floor(Math.min(ax, bx) - hw - 1)); gx <= Math.min(gw - 1, Math.ceil(Math.max(ax, bx) + hw + 1)); gx++) {
          const px = gx + 0.5 - ax, py = gy + 0.5 - ay, t = px * ux + py * uy, d = Math.abs(px * -uy + py * ux);
          if (t >= 0 && t <= L && d <= hw) fn(gy * gw + gx);
        }
    };
    const open = new Uint8Array(N), shut = new Uint8Array(N);
    for (const q of inner) along(q, (i) => { if (q.pass) open[i] = 1; else shut[i] = 1; });
    for (let i = 0; i < N; i++) if (open[i] && !shut[i]) wall[i] = 0;
    let pinFail = false;
    if (pins.length) {
      // the walls, the openings to the outside (its windows are gaps in the walls read) and closed doors close the
      // home in; grown by 2 cells (18 cm) for this, so a small hole in the walls read never lets the floor out (a
      // doorway is far wider), then the floor grows back to the walls
      const blk = new Uint8Array(N);
      for (let i = 0; i < N; i++) blk[i] = wall[i] || shut[i] ? 1 : 0;
      for (const q of all) if (q.out) along(q, (i) => { blk[i] = 1; });
      const dil = Uint8Array.from(blk);
      for (let it = 0; it < 2; it++) {
        const nd = Uint8Array.from(dil);
        for (let i = 0; i < N; i++) if (dil[i]) { const x = i % gw; if (x > 0) nd[i - 1] = 1; if (x < gw - 1) nd[i + 1] = 1; if (i >= gw) nd[i - gw] = 1; if (i + gw < N) nd[i + gw] = 1; }
        dil.set(nd);
      }
      // the floor reached from each pin (4 neighbours); a pin whose floor reaches the picture's edge is not closed in
      // (a stairwell open to the outside): its floor is left out, better no daylight there than light leaking
      // outside. None left: no daylight in rooms
      const q = new Int32Array(N), home = new Int16Array(N);
      let total = 0;
      for (let pi = 0; pi < pins.length; pi++) {
        const x = pins[pi], gx = Math.min(gw - 1, Math.max(0, Math.floor((Number(x.x) / 100) * gw))), gy = Math.min(gh - 1, Math.max(0, Math.floor((Number(x.y) / 100) * gh)));
        // a pin close to a wall starts from the nearest free cell (within 4 cells)
        let i0 = -1;
        for (let r = 0; r <= 4 && i0 < 0; r++)
          for (let dy = -r; dy <= r && i0 < 0; dy++) for (let dx = -r; dx <= r; dx++) {
            const X = gx + dx, Y = gy + dy, j = Y * gw + X;
            if (X >= 0 && Y >= 0 && X < gw && Y < gh && !dil[j] && !room[j]) { i0 = j; break; }
          }
        if (i0 < 0 || home[i0]) { if (i0 < 0) pinFail = true; continue; }
        const seen = new Uint8Array(N);
        let h = 0, e = 0, edge = false;
        seen[i0] = 1; q[e++] = i0;
        while (h < e) {
          const i = q[h++], cx = i % gw, cy = (i / gw) | 0;
          if (cx === 0 || cy === 0 || cx === gw - 1 || cy === gh - 1) { edge = true; break; }
          for (const j of [i - 1, i + 1, i - gw, i + gw]) if (!dil[j] && !seen[j] && !home[j] && !room[j]) { seen[j] = 1; q[e++] = j; }
        }
        if (!edge) { for (let k = 0; k < e; k++) home[q[k]] = shaped.length + pi + 1; total += e; }
        else pinFail = true;
      }
      for (let it = 0; it < 3; it++) {
        const nh = Uint8Array.from(home);
        for (let i = 0; i < N; i++) if (home[i]) { const x = i % gw; for (const j of [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, i - gw, i + gw]) if (j >= 0 && j < N && !blk[j] && !room[j] && !nh[j]) nh[j] = home[i]; }
        home.set(nh);
      }
      if (total > 0.9 * N) { pinFail = true; home.fill(0); }
      for (let i = 0; i < N; i++) if (home[i] && !room[i]) room[i] = home[i];
      if (!shaped.length && !total) { this._lcDfMemo = { areas: a.areas, lw, sig, res: null }; return null; }
    }
    // a doorway between two rooms: no wall and no room there, two different rooms within 3 cells
    const gap = new Uint8Array(N), floor = new Uint8Array(N), R = 3;
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const i = gy * gw + gx;
      if (room[i]) { floor[i] = 1; continue; }
      if (!M || wall[i]) continue;
      let r1 = 0, two = false;
      for (let dy = -R; dy <= R && !two; dy++) for (let dx = -R; dx <= R; dx++) {
        const X = gx + dx, Y = gy + dy;
        if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue;
        const r = room[Y * gw + X];
        if (r && !r1) r1 = r;
        else if (r && r !== r1) { two = true; break; }
      }
      if (two) { gap[i] = 1; floor[i] = 1; }
    }
    // an opening that lets light through is floor between its rooms; a closed solid door is not
    for (let i = 0; i < N; i++) {
      if (shut[i]) { floor[i] = 0; gap[i] = 0; }
      else if (open[i] && !room[i]) { floor[i] = 1; gap[i] = 1; }
    }
    // where the light comes in: the room cells within 4 cells of the opening's line, on its inside
    const S = new Float32Array(N), B = 4;
    for (const q of src) {
      const ax = (q.x1 / 100) * gw, ay = (q.y1 / 100) * gh, bx = (q.x2 / 100) * gw, by = (q.y2 / 100) * gh;
      const L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L;
      // its inside: the side the opening says, else the side with a room
      let nx = q.out * uy, ny = -q.out * ux;
      if (!q.out) {
        const side = (sd) => { const X = Math.floor((ax + bx) / 2 + sd * -uy * 3), Y = Math.floor((ay + by) / 2 + sd * ux * 3); return X >= 0 && Y >= 0 && X < gw && Y < gh && room[Y * gw + X] ? 1 : 0; };
        const p = side(1), m = side(-1);
        if (p === m) continue; // a room on both sides (inside the house) or none: no daylight from outside
        nx = p ? -uy : uy; ny = p ? ux : -ux;
      }
      const cells = [];
      for (let gy = Math.max(0, Math.floor(Math.min(ay, by) - B)); gy <= Math.min(gh - 1, Math.ceil(Math.max(ay, by) + B)); gy++)
        for (let gx = Math.max(0, Math.floor(Math.min(ax, bx) - B)); gx <= Math.min(gw - 1, Math.ceil(Math.max(ax, bx) + B)); gx++) {
          const i = gy * gw + gx;
          if (!room[i]) continue;
          const px = gx + 0.5 - ax, py = gy + 0.5 - ay, t = px * ux + py * uy, d = px * nx + py * ny;
          if (t >= -1 && t <= L + 1 && d >= -1 && d <= B) cells.push(i);
        }
      if (!cells.length) continue;
      const each = (q.T * L) / cells.length;
      for (const i of cells) S[i] += each;
    }
    // the light spreading: each cell is the mean of its floor neighbours plus what comes in, less a little; walls
    // reflect. Solved by over-relaxation, a few hundred sweeps at most
    const lam = 2.6 / cell, mu4 = 4 / (lam * lam), Lv = new Float32Array(N), den = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (!floor[i]) continue;
      const x = i % gw, y = (i / gw) | 0;
      den[i] = (x > 0 && floor[i - 1]) + (x < gw - 1 && floor[i + 1]) + (y > 0 && floor[i - gw]) + (y < gh - 1 && floor[i + gw]) + mu4;
    }
    const W = 1.85;
    for (let it = 0; it < 600; it++) {
      let ch = 0;
      for (let c = 0; c < 2; c++) for (let y = 0; y < gh; y++) for (let x = (y + c) & 1; x < gw; x += 2) {
        const i = y * gw + x;
        if (!floor[i]) continue;
        const sum = (x > 0 && floor[i - 1] ? Lv[i - 1] : 0) + (x < gw - 1 && floor[i + 1] ? Lv[i + 1] : 0) + (y > 0 && floor[i - gw] ? Lv[i - gw] : 0) + (y < gh - 1 && floor[i + gw] ? Lv[i + gw] : 0);
        const v = Lv[i] + W * ((sum + S[i]) / den[i] - Lv[i]);
        ch = Math.max(ch, Math.abs(v - Lv[i]));
        Lv[i] = v > 0 ? v : 0;
      }
      if (ch < 1e-4) break;
    }
    // fully lit: what a room gets about 2 m in from a good window (tuned on John's floor, 18 Dec)
    const ref = 1.25 * (lam / 28.9);
    for (let i = 0; i < N; i++) Lv[i] = Math.min(1, Lv[i] / ref);
    const res = { gw, gh, L: Lv, floor, gap, room, ids, nShaped: shaped.length, pins: pins.length > 0 && Array.from(room).some((r) => r > shaped.length), pinFail, key: lcKey(sig + `|${ids.join(",")}|${lw ? lw.d && lw.d.length : 0}`) };
    this._lcDfMemo = { areas: a.areas, lw, sig, res };
    return res;
  },

  _lcShade(a, n, ns, sun = null) {
    const day = 1 - (ns.f || 0);
    if (day <= 0.05) return null;
    // L17 (John 20 Dec 23:47): no room is darkened by day until DF has read the plan's openings (the Floorplan Editor
    // opened on it once): with only some of them known, rooms would be shaded that do get daylight
    const F = n.shutters === false || !Array.isArray(a.found_ops) ? null : this._lcDayField(a);
    const wx = this._lcDayOn(a, n) ? this._lcWeather() : { f: 1 };
    const grey = 0.15 * (1 - wx.f) * day;
    // a room the sun shines into gets a slight shade (up to 8 %), so its sun patches stand out as in a real room
    // (John 17 Dec); a cloudy day, or a room without sun, stays as it was
    const sr = (sun && sun.rooms) || {};
    if (!F && grey < 0.02 && !Object.keys(sr).length) return null;
    const areas = a.areas || {}, ids = Object.keys(areas).filter((k) => Array.isArray(areas[k].shape) && areas[k].shape.length >= 3);
    if (!ids.length && !(F && F.pins)) return null;
    const pw0 = Number(a.image_width) || 1000, ph0 = Number(a.image_height) || 625;
    // darkness of a cell: none where fully lit, up to 57 % at noon where no daylight gets (John 18 Dec: 1-2 % stronger
    // than the prototype's 55 %), less as the day ends (the night look takes over), plus clouds and the sun-room shade
    const MAX = 0.57;
    const sh = (L, k) => 1 - (1 - Math.pow(1 - L, 1.8) * MAX * day) * (1 - grey) * (1 - 0.08 * Math.min(1, (sr[k] || 0) / 0.4));
    if (F) {
      const { gw, gh, L, floor, gap, room } = F, A = new Uint8ClampedArray(gw * gh);
      for (let i = 0; i < A.length; i++) if (floor[i]) A[i] = Math.round(255 * sh(L[i], room[i] ? F.ids[room[i] - 1] : null));
      const key = `${F.key}|${day.toFixed(3)}|${grey.toFixed(3)}|${Object.entries(sr).map(([k, v]) => `${k}:${v.toFixed(2)}`).join(",")}`;
      // the cut: the rooms' shapes, and every doorway set up in Doors & windows as a box the wall's thickness deep (the
      // cells between two rooms alone leave a light rim along the door's frame: John 19 Dec 09:00)
      const clip = ids.filter((k) => Array.isArray(areas[k].shape) && areas[k].shape.length >= 3).map((k) => areas[k].shape), ratio = pw0 / ph0;
      for (const o of this._opList(a)) {
        if (o.k === "window") continue;
        const t = (Number((o.dr || {}).wt) || 1.2) / 2, dx = o.x2 - o.x1, dy = (o.y2 - o.y1) / ratio, L = Math.hypot(dx, dy) || 1;
        const nx = (-dy / L) * t, ny = (dx / L) * t * ratio;
        clip.push([[o.x1 + nx, o.y1 + ny], [o.x2 + nx, o.y2 + ny], [o.x2 - nx, o.y2 - ny], [o.x1 - nx, o.y1 - ny]]);
      }
      // L14: rooms from the pins (no shapes): cut to the floor found and the walls
      return { field: { gw, gh, A, floor, gap, pins: !!F.pins }, clip, home: this._lcHome(a), key: lcKey(key) };
    }
    // no daylight in rooms (switched off): the clouds' grey and the sun-room shade, each room even
    const items = ids.filter((k) => Array.isArray(areas[k].shape) && areas[k].shape.length >= 3).map((k) => ({ P: areas[k].shape, al: sh(1, k) }));
    if (!items.some((x) => x.al >= 0.03)) return null;
    return { items, clip: items.map((x) => x.P), key: lcKey(items.map((x) => `${x.al.toFixed(3)}:${x.P.join(";")}`).join("|")) };
  },

  /** Natural daylight is on: the setting (on by default), the sun known, not a floor below ground. */
  _lcDayOn(a, n) {
    return n.daylight !== false && n.mode !== "off" && !!this._sun() && !(Number(a.level) < 0);
  },

  /** Natural daylight through the outside windows and glass doors (and any outside door while open): the sky's soft
   *  light inside each, and where the sun is on its side (True North and the sun's direction), a patch of sunlight on the
   *  floor, long when the sun is low, short at noon, cut by the walls like a lamp's light. Shutters and curtains let in
   *  their share; the weather sets how strong the sun is. */
  _lcSunScene(a, n, ns) {
    if (!this._lcDayOn(a, n)) return null;
    const day = 1 - (ns.f || 0);
    if (day <= 0.02) return null;
    const sun = this._sun(), e = sun.e, az = sun.az;
    const wx = this._lcWeather().f;
    const pw = Number(a.image_width) || 1000, ph = Number(a.image_height) || 625;
    const scaled = Number(a.metres_per_px_x) > 0, mpp = scaled ? Number(a.metres_per_px_x) : 12 / pw; // metres per picture px (12 m without a scale)
    const north = Number.isFinite(Number(a.north)) && a.north !== null ? Number(a.north) : null;
    // worked out once per change: the same plan, sun, weather and doors / windows give the same scene (a sensor update
    // elsewhere costs nothing, as the budget asks)
    const ops = this._lightOps(a).filter((q) => q.out && q.k !== "passage" && !(/^f/.test(q.o.id) && q.k !== "window")).map((q) => [q.o, q.st]); // L12: every window DF knows
    const sig = `${e}|${az}|${wx}|${day.toFixed(3)}|${north}|${ops.map(([o, st]) => `${o.id}@${o.x1},${o.y1}:${JSON.stringify([st.open, st.shut, st.cov])}`).join("|")}`;
    const memo = this._lcSunMemo;
    if (memo && memo.a === a.openings && memo.w === a.walls && memo.sig === sig) return memo.res;
    const res = this._lcSunBuild(a, ops, { day, e, az, wx, pw, ph, scaled, mpp, north });
    this._lcSunMemo = { a: a.openings, w: a.walls, sig, res };
    return res;
  },

  /** SM-1 (John 17 Dec 23:23-23:26): moonlight at night, through the windows that face the moon while it is up: cool
   *  white-blue (never a lamp's warm colour), stronger the fuller the moon, less with clouds; a clear full moon also lifts
   *  the night at most 10 % (the viewer's darkness stays the darkest it gets). The sun's patches, worked out the same way. */
  _lcMoonScene(a, n) {
    if (n.daylight === false || n.mode === "off" || Number(a.level) < 0 || a.north == null || !Number.isFinite(Number(a.north)) || !this._sunLoc()) return null;
    const m = this._moon();
    if (!m || m.e <= 0.5) return null;
    const wx = this._lcWeather().f;
    const pw = Number(a.image_width) || 1000, ph = Number(a.image_height) || 625;
    const scaled = Number(a.metres_per_px_x) > 0, mpp = scaled ? Number(a.metres_per_px_x) : 12 / pw, north = Number(a.north);
    const ops = this._lightOps(a).filter((q) => q.out && q.k !== "passage" && !(/^f/.test(q.o.id) && q.k !== "window")).map((q) => [q.o, q.st]); // L12: every window DF knows
    const sig = `${m.e}|${m.az}|${m.f.toFixed(2)}|${wx}|${north}|${ops.map(([o, st]) => `${o.id}@${o.x1},${o.y1}:${JSON.stringify([st.open, st.shut, st.cov])}`).join("|")}`;
    const memo = this._lcMoonMemo;
    if (memo && memo.a === a.openings && memo.w === a.walls && memo.sig === sig) return memo.res;
    const I = 0.42 * (0.55 + 0.45 * m.f) * wx; // about the mock-up John approved, less 5-10 %
    const b = this._lcSunBuild(a, ops, { day: 1, e: m.e, az: m.az, wx: 1, pw, ph, scaled, mpp, north });
    const items = b.items.filter((x) => x.t === "sun").map((x) => ({ ...x, rgb: "205,222,255", I: I * Math.min(1, x.I / 0.5), edge: (x.edge || []).map((ed) => ({ ...ed, a: (ed.a * I * Math.min(1, x.I / 0.5)) / (x.I || 1) })) }));
    const res = items.length || m.f > 0.05 ? { items, pw, ph, lift: 0.1 * m.f * wx, key: `moon|${sig}` } : null;
    this._lcMoonMemo = { a: a.openings, w: a.walls, sig, res };
    return res;
  },

  _lcSunBuild(a, ops, { day, e, az, wx, pw, ph, scaled, mpp, north }) {
    const lw = this._lightWalls(a).light, pass = this._lightPass(a);
    const items = [], rooms = {};
    for (const [o, st] of ops) {
      const dr = o.dr || {}, out = Number(dr.out) || 0;
      const open = (st.open || []).some(Boolean), glass = o.k === "window" || (o.k === "door" && o.mt === "glass");
      if (!glass && !open) continue;
      const avg = (v, n2) => (n2 > 1 ? (v[0] + v[1]) / 2 : v[0]) / 100;
      const T = (o.sh ? avg(st.shut, o.sh.n === 2 ? 2 : 1) : 1) * (o.cv ? 0.25 + 0.75 * avg(st.cov, o.cv.n === 2 ? 2 : 1) : 1);
      if (T < 0.02) continue;
      const A = [(o.x1 / 100) * pw, (o.y1 / 100) * ph], B = [(o.x2 / 100) * pw, (o.y2 / 100) * ph];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
      const nIn = [out * uy, -out * ux]; // the outside is out × (-uy, ux) in the opening's own frame: inside is the other way
      const C = [(A[0] + B[0]) / 2 + nIn[0] * 0.012 * pw, (A[1] + B[1]) / 2 + nIn[1] * 0.012 * pw];
      const reachR = Math.min(0.45 * pw, Math.max(L, 6 / mpp));
      const vis = lw ? wallSight(lw, (C[0] / pw) * 100, (C[1] / ph) * 100, [{ x: (C[0] / pw) * 100, y: (C[1] / ph) * 100, rx: (reachR / pw) * 100, ry: (reachR / ph) * 100 }], pass) : null;
      const sky = 0.12 * day * T * (0.45 + 0.55 * wx);
      if (sky >= 0.01) items.push({ t: "sky", A, B, nIn, L, I: sky, R: Math.min(0.3 * pw, Math.max(0.6 * L, 2.4 / mpp)), vis });
      if (north == null || !(e > 0.5) || !Number.isFinite(az) || wx < 0.05) continue;
      const th = ((north + az) * Math.PI) / 180, s = [Math.sin(th), -Math.cos(th)]; // towards the sun, on the picture
      const facing = -(s[0] * nIn[0] + s[1] * nIn[1]);
      if (facing <= 0.05) continue;
      // the wall under a window shades the floor next to it (the sill's shadow, wider as the sun gets lower), then the
      // patch starts with a sharp edge; a door has no sill. The strip stays within a third of how deep the room is
      // along the beam, so some sun always shows (John 17 Dec, from his photo)
      const tanE = Math.tan((e * Math.PI) / 180), sill = o.k === "door" ? 0 : 0.9, top = 2.1;
      // a very low sun (under 12°) throws shorter beams that fade out at their end: on a plan the true long streaks read as glare
      // a plan without a scale only guesses its size: its beams stay within 2.5 m, so a wrong guess can't make them long
      const low = Math.max(0, Math.min(1, e / 12)), d2 = Math.min(scaled ? 3.5 + 2.5 * low : 2.5, top / tanE) / mpp, dir = [-s[0], -s[1]];
      const depth = this._lcDepth(lw, C, dir, d2, pw, ph) + (0.012 * pw) / facing;
      const d1 = Math.min(d2 * 0.95, sill / tanE / mpp, depth / 3);
      const I = Math.min(0.65, 0.9 * day * wx * Math.min(1, facing * 1.4) * Math.max(0.45, Math.min(1, 0.45 + e / 60)));
      // a frame of two or more parts: its posts split the beam (8 cm), the frame edges trim it (4 cm)
      const pn = Math.max(1, Math.min(6, Math.round(Number(o.pn) || 1)));
      const pcs = lcPieces(o, st, L, pn, 0.04 / mpp, 0.08 / mpp);
      if (I < 0.01 || !pcs.length) continue;
      const it = { t: "sun", A, B, nIn, d: dir, d1, d2, I, fe: 0.8 * low, rgb: lcSunRgb(e), vis, pcs, mu: 0.08 / mpp };
      it.edge = this._lcEdge(lw, it, ux, uy, L, facing, pw, ph);
      items.push(it);
      const room = this._lcRoomAt(a, (C[0] / pw) * 100, (C[1] / ph) * 100);
      if (room) rooms[room] = Math.max(rooms[room] || 0, I);
    }
    if (!items.length) return null;
    const key = lcKey(items.map((x) => `${x.t}:${x.A.map((v) => v.toFixed(1))}:${x.I.toFixed(3)}:${x.t === "sun" ? `${x.d.map((v) => v.toFixed(3))}:${x.d1.toFixed(1)}:${x.d2.toFixed(1)}:${x.rgb}:${x.pcs.map((q) => `${q.a.toFixed(1)}-${q.b.toFixed(1)}-${q.f.toFixed(3)}`).join(",")}:${x.fe.toFixed(2)}:${x.edge.map((q) => q.p.length).join(",")}` : ""}:${x.vis ? x.vis.length : 0}`).join("|"));
    return { items, key, pw, ph, rooms };
  },

  /** Where a sun beam meets a wall before its end, the light climbs the wall (John 17 Dec): a warm line along the foot of
   *  that wall. Rays from points across each part of the opening; neighbours that meet the wall close together make one
   *  line. Returns [{ p: [[x, y], ...] (picture px), a: strength }]. */
  _lcEdge(lw, it, ux, uy, L, facing, pw, ph) {
    if (!lw) return [];
    const off = 0.012 * pw, out = [], gap = 0.6 / Math.max(0.3, facing) * (L / 6);
    for (const pc of it.pcs) {
      const seg = pc.b - pc.a, e2 = it.d1 + (it.d2 - it.d1) * pc.f;
      let run = null;
      for (let j = 0; j <= 6; j++) {
        const sp = pc.a + (seg * j) / 6;
        const P = [it.A[0] + ux * sp + it.nIn[0] * off, it.A[1] + uy * sp + it.nIn[1] * off];
        const t = this._lcDepth(lw, P, it.d, e2 * 1.02, pw, ph), dl = t + off / facing;
        const hit = t < e2 * 1.02 && dl > it.d1 && dl < e2;
        const tb = Math.max(0, t - it.mu * 0.75); // just in front of the wall (6 cm), so the wall's own edge never hides it
        const H = hit ? [P[0] + it.d[0] * tb, P[1] + it.d[1] * tb] : null;
        if (H && run && Math.hypot(H[0] - run.last[0], H[1] - run.last[1]) <= gap + (seg / 6) * 1.5) { run.p.push(H); run.last = H; run.f.push(dl); continue; }
        if (run && run.p.length >= 2) out.push(run);
        run = H ? { p: [H], last: H, f: [dl] } : null;
      }
      if (run && run.p.length >= 2) out.push(run);
    }
    return out.map((r) => {
      const dl = r.f.reduce((x, y) => x + y, 0) / r.f.length, k = (dl - it.d1) / Math.max(1, it.d2 - it.d1);
      return { p: r.p, a: it.I * (1 - (1 - it.fe) * k) };
    });
  },

  /** The room (shaped) that holds the point (x, y in %), or null. */
  _lcRoomAt(a, x, y) {
    const areas = a.areas || {};
    for (const [k, ar] of Object.entries(areas)) {
      const P = ar.shape;
      if (!Array.isArray(P) || P.length < 3) continue;
      let inside = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
      }
      if (inside) return k;
    }
    return null;
  },

  /** How far the sun's beam runs from point C (picture px) along dir before it meets a wall, up to max: wall pixels at
   *  the start (the window's own wall) are skipped. Without walls: max. */
  _lcDepth(lw, C, dir, max, pw, ph) {
    const M = lw ? wallMask(lw) : null;
    if (!M) return max;
    const st = Math.max(pw / M.w, ph / M.h);
    let free = false;
    for (let t = 0; t <= max; t += st) {
      const X = Math.floor(((C[0] + dir[0] * t) / pw) * M.w), Y = Math.floor(((C[1] + dir[1] * t) / ph) * M.h);
      const wall = X < 0 || Y < 0 || X >= M.w || Y >= M.h || M.m[Y * M.w + X] === 1;
      if (!wall) free = true;
      else if (free) return t;
    }
    return max;
  },

  /** The light layers' markup: canvases (kept across redraws, see setShadow) with their masks; painted after the render. */
  _lightHtml(a) {
    const n = this._night(), ns = this._ns || { f: 0 }, ov = this._overlay;
    const inOv = (n.overlays || []).includes(ov), on = ns.f > 0 && inOv;
    const pools = ov === "lights" || on || this._glowOnly(ov) ? this._pools(a) : [];
    const sc = (this._lcScene = {});
    let html = "";
    const sun = inOv ? this._lcSunScene(a, n, ns) : null;
    const sh = inOv ? this._lcShade(a, n, ns, sun) : null;
    if (sh) {
      // L15 (John 20 Dec 22:11): a lamp lights the darkness that is there, also a room shaded by day (shutters down, deep
      // inside the home): it takes the shade away under its light, as it lights the night
      if (pools.length) sh.pools = pools;
      sc.shade = sh;
      html += `<canvas class="lcv lcd" data-lc="shade" data-keep="lc-shade" aria-hidden="true"></canvas>`;
    }
    const home = inOv ? this._lcHome(a) : null;
    if (on) {
      // the night: as dark as "How dark the night gets" (or the viewer's Night slider), each lamp lighting what is under it
      const moon = inOv ? this._lcMoonScene(a, n) : null;
      const k = ((ns.f * this._nightPct()) / 100) * (1 - (moon ? moon.lift : 0));
      const [nc, na] = n.style === "dim" ? [[40, 40, 40], 0.97] : [[22, 28, 52], 0.85];
      let amb = nc.map((c) => 1 - Math.min(0.97, na * k) * (1 - c / 255));
      if (ns.tint) { const t = 0.2 * Math.sin(Math.PI * ns.f), tc = ns.tint === "dusk" ? [255, 140, 60] : [120, 160, 255]; amb = amb.map((v, j) => v * (1 - t * (1 - tc[j] / 255))); }
      amb = amb.map((v) => Math.round(255 * Math.max(0, Math.min(1, v))));
      sc.night = { pools, amb, home, moon, key: `${amb.join(",")}|${pools.length}|${home.key}|${moon ? moon.key : "-"}` };
      html += `<canvas class="lcv lmap" data-lc="night" data-keep="lc-night" aria-hidden="true"></canvas>`;
    } else if (pools.length) {
      sc.glow = { pools, home, key: `${pools.length}|${home ? home.key : "-"}` };
      html += `<canvas class="lcv lcg" data-lc="glow" data-keep="lc-glow" aria-hidden="true"></canvas>`;
    }
    // what brightens (screen): the daylight, and by day the lamps' second, lighter glow; one canvas for both
    const gl = !on && pools.length ? pools : [];
    if (sun || gl.length) {
      sc.scr = { sun: sun ? { ...sun, home } : null, home, pools: gl, key: `${sun ? `${sun.key}|${home.key}` : "-"}|${gl.length}|${home ? home.key : "-"}` };
      html += `<canvas class="lcv lcs" data-lc="scr" data-keep="lc-scr" aria-hidden="true"></canvas>`;
    }
    return html;
  },

  /** Paints every light canvas whose light (or size) changed since its last paint; the others keep their picture. */
  _lcPaint() {
    const root = this.shadowRoot, sc = this._lcScene;
    if (!root || !sc) return;
    const box = root.querySelector(".box");
    if (!box || !box.offsetWidth || !box.offsetHeight) return;
    const z = (this._zm && this._zm.z) || 1, dpr = window.devicePixelRatio || 1;
    const W = Math.max(64, Math.min(LC_MAX, Math.round(box.offsetWidth * dpr * z))), H = Math.max(32, Math.round((W * box.offsetHeight) / box.offsetWidth));
    const lampKey = (pools) => pools.map((p) => `${p.rgb}|${p.b.toFixed(3)}|${p.ell.map((e) => `${e.x.toFixed(2)},${e.y.toFixed(2)},${e.rx.toFixed(2)}`).join(";")}|${p.reach ? p.reach.length : 0}`).join("/");
    for (const cv of root.querySelectorAll("canvas[data-lc]")) {
      const kind = cv.dataset.lc, spec = sc[kind];
      if (!spec) continue;
      const key = `${W}x${H}|${spec.key}|${spec.pools ? lampKey(spec.pools) : ""}`;
      if (cv._lcK === key) continue;
      cv._lcK = key;
      cv.width = W;
      cv.height = H;
      const g = cv.getContext("2d");
      g.clearRect(0, 0, W, H);
      if (kind === "night") {
        g.fillStyle = `rgb(${spec.amb.join(",")})`;
        g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = "screen";
        for (const p of spec.pools) { const L = lcLamp(p, "night", W, H); if (L.cv) g.drawImage(L.cv, L.x, L.y); }
        if (spec.moon && spec.moon.items.length) this._lcPaintSun(g, spec.moon, W, H); // SM-1: moonlight, added like a lamp's
        g.globalCompositeOperation = "source-over";
        // the walls get half the night (John 15 Dec), lamps don't light them
        const wc = spec.home.M ? this._lcWalls(spec.home.M) : null;
        if (wc) {
          const t = lcCanvas(W, H), tg = t.getContext("2d");
          tg.fillStyle = `rgb(${spec.amb.map((v) => Math.round(255 - (255 - v) / 2)).join(",")})`;
          tg.fillRect(0, 0, W, H);
          tg.globalCompositeOperation = "destination-in";
          tg.drawImage(wc, 0, 0, W, H);
          g.drawImage(t, 0, 0);
        }
        this._lcCut(g, this._lcHomeMask(spec.home, W, H, true, false));
      } else if (kind === "glow") {
        g.globalAlpha = 0.85; // the old glow's opacity, in the picture (no opacity for the browser to work out)
        for (const p of spec.pools) { const L = lcLamp(p, "glow", W, H); if (L.cv) g.drawImage(L.cv, L.x, L.y); }
        g.globalAlpha = 1;
        if (spec.home) this._lcCut(g, this._lcHomeMask(spec.home, W, H, false)); // only inside the home, as at night
      } else if (kind === "shade") {
        const kx = W / 100, ky = H / 100;
        if (spec.field) {
          // DS-1: the daylight grid, its darkness per cell; cells under a wall take their nearest floor's value first, so
          // the smoothing never fades the shade toward a wall
          const { gw, gh, A, floor, gap } = spec.field, v = Float32Array.from(A), has = Uint8Array.from(floor);
          for (let pass = 0, more = true; pass < 80 && more; pass++) {
            more = false;
            const nv = v.slice(), nh = has.slice();
            for (let i = 0; i < v.length; i++) {
              if (has[i]) continue;
              const x = i % gw;
              let s = 0, c = 0;
              for (const j of [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, i - gw, i + gw]) if (j >= 0 && j < v.length && has[j]) { s += v[j]; c++; }
              if (c) { nv[i] = s / c; nh[i] = 1; more = true; }
            }
            v.set(nv); has.set(nh);
          }
          const sm = lcCanvas(gw, gh), sx = sm.getContext("2d"), id = sx.createImageData(gw, gh);
          for (let i = 0; i < v.length; i++) { id.data[i * 4] = 12; id.data[i * 4 + 1] = 18; id.data[i * 4 + 2] = 34; id.data[i * 4 + 3] = v[i]; }
          sx.putImageData(id, 0, 0);
          const m = lcCanvas(W, H), mg = m.getContext("2d");
          mg.imageSmoothingEnabled = true;
          mg.imageSmoothingQuality = "high";
          mg.drawImage(sm, 0, 0, W, H);
          g.drawImage(lcBlur(m, 0.006 * W), 0, 0);
          // cut to the home as the night is, walls included (a door's frame or threshold drawn light in the picture
          // never stays bright: John 19 Dec 09:06), with the rooms' shapes and the doorways between them
          const c = lcCanvas(W, H), cg = c.getContext("2d");
          cg.drawImage(this._lcHomeMask(spec.home, W, H, true), 0, 0);
          // each shape drawn a hair wider, so two rooms that nearly touch leave no light line between them
          cg.fillStyle = cg.strokeStyle = "#fff";
          cg.lineJoin = "round";
          cg.lineWidth = 0.004 * W;
          for (const P of spec.clip) { const pp = lcPolyPath(P, kx, ky); cg.fill(pp); cg.stroke(pp); }
          const cw = W / gw, ch = H / gh;
          for (let i = 0; i < gap.length; i++) if (gap[i]) cg.fillRect((i % gw) * cw - cw * 0.5, ((i / gw) | 0) * ch - ch * 0.5, cw * 2, ch * 2);
          this._lcOpaque(c); // L20: never where the picture is see-through, also inside a room
          this._lcCut(g, c);
          this._lcLampsOut(g, spec.pools, W, H);
        } else {
          // each room one even darkness, grown a little and blurred: every piece replaces what is under it, never adds
          // (a fill and an edge drawn over each other doubled the darkness along the walls: John 18 Dec 17:46)
          const m = lcCanvas(W, H), mg = m.getContext("2d");
          const s = lcCanvas(W, H), sg = s.getContext("2d");
          sg.lineJoin = "round";
          sg.lineWidth = 0.028 * W;
          for (const it of spec.items) {
            const P = lcPolyPath(it.P, kx, ky);
            sg.clearRect(0, 0, W, H);
            sg.fillStyle = sg.strokeStyle = "rgb(12,18,34)";
            sg.fill(P);
            sg.stroke(P);
            mg.globalAlpha = 1;
            mg.globalCompositeOperation = "destination-out";
            mg.drawImage(s, 0, 0);
            mg.globalCompositeOperation = "source-over";
            mg.globalAlpha = it.al;
            mg.drawImage(s, 0, 0);
          }
          mg.globalAlpha = 1;
          g.drawImage(lcBlur(m, 0.016 * W), 0, 0);
          const c = lcCanvas(W, H), cg = c.getContext("2d");
          cg.fillStyle = "#fff";
          for (const P of spec.clip) { const pp = lcPolyPath(P, kx, ky); cg.fill(pp); cg.lineWidth = 0.003 * W; cg.strokeStyle = "#fff"; cg.stroke(pp); }
          this._lcOpaque(c); // L20: never where the picture is see-through, also inside a room
          this._lcCut(g, c);
          this._lcLampsOut(g, spec.pools, W, H);
        }
      } else if (kind === "scr") {
        if (spec.sun) {
          // the daylight's own picture, kept while the sun, the shutters and the walls stay (a lamp switching doesn't redraw it)
          const sk = `${W}x${H}|${spec.sun.key}|${spec.sun.home.key}`;
          if (!this._lcSunPic || this._lcSunPic.key !== sk) {
            const sp = lcCanvas(W, H), sg = sp.getContext("2d");
            this._lcPaintSun(sg, spec.sun, W, H);
            this._lcCut(sg, this._lcHomeMask(spec.sun.home, W, H, false));
            this._lcSunPic = { key: sk, cv: sp };
          }
          g.drawImage(this._lcSunPic.cv, 0, 0);
        }
        // the lamps' lighter glow by day (the old second glow layer), only inside the home
        const lt = lcCanvas(W, H), lg = lt.getContext("2d");
        lg.globalAlpha = 0.35;
        for (const p of spec.pools) { const L = lcLamp(p, "glow", W, H); if (L.cv) lg.drawImage(L.cv, L.x, L.y); }
        lg.globalAlpha = 1;
        if (spec.home) this._lcCut(lg, this._lcHomeMask(spec.home, W, H, false));
        g.drawImage(lt, 0, 0);
      }
    }
  },

  /** L20 (John 22 Dec 15:35): keeps a mask only where the plan's picture is not see-through. */
  _lcOpaque(cv) {
    const img = this.shadowRoot && this.shadowRoot.querySelector("img.plan");
    if (!img || !img.complete || !img.naturalWidth) return;
    const g = cv.getContext("2d");
    g.globalCompositeOperation = "destination-in";
    g.drawImage(img, 0, 0, cv.width, cv.height);
    g.globalCompositeOperation = "source-over";
  },

  /** Keeps only what the mask covers. */
  _lcCut(g, mask) {
    if (!mask) return;
    g.globalCompositeOperation = "destination-in";
    g.drawImage(mask, 0, 0);
    g.globalCompositeOperation = "source-over";
  },

  /** The walls as a picture (white where a wall is), once per wall map. */
  /** L15: the lamps that are on take the day's shade away under their light, as much as they light the night (their
   *  night glow, the same reach): in a bright room nothing to take, with the shutters down almost as at night. */
  _lcLampsOut(g, pools, W, H) {
    if (!pools || !pools.length) return;
    g.globalCompositeOperation = "destination-out";
    for (const p of pools) { const L = lcLamp(p, "night", W, H); if (L.cv) g.drawImage(L.cv, L.x, L.y); }
    g.globalCompositeOperation = "source-over";
  },

  _lcWalls(M) {
    const c = (this._lcWC = this._lcWC || new WeakMap());
    let cv = c.get(M);
    if (cv) return cv;
    cv = lcCanvas(M.w, M.h);
    const g = cv.getContext("2d"), img = g.createImageData(M.w, M.h);
    for (let i = 0; i < M.m.length; i++) if (M.m[i]) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    c.set(M, cv);
    return cv;
  },

  /** The home's mask at W x H: the room shapes (or everything), with the walls added (the night) or left out (the
   *  daylight), cut by the picture's own transparency. Kept per size and content. */
  _lcHomeMask(home, W, H, walls, strict = true) {
    // strict: only the home found (day shade, sun, lamps by day); not strict (the night): where a room's pin could not be
    // closed in by the walls, the whole picture, as before L14
    const all = home.full && !strict;
    const key = `${W}x${H}|${home.key}|${walls ? 1 : 0}|${all ? 1 : 0}`;
    if (this._lcHM && this._lcHM.key === key) return this._lcHM.cv;
    const cv = lcCanvas(W, H), g = cv.getContext("2d"), kx = W / 100, ky = H / 100;
    g.fillStyle = "#fff";
    // the floor found from the pins (no room shapes): its cells, a hair wider
    const floorFill = () => { const { gw, gh, floor } = home.fl, cw = W / gw, ch = H / gh; for (let i = 0; i < floor.length; i++) if (floor[i]) g.fillRect((i % gw) * cw - cw * 0.5, ((i / gw) | 0) * ch - ch * 0.5, cw * 2, ch * 2); };
    if (!all && (home.shapes.length || home.fl)) {
      for (const P of home.shapes) { const pp = lcPolyPath(P, kx, ky); g.fill(pp); g.lineWidth = 0.003 * W; g.strokeStyle = "#fff"; g.stroke(pp); }
      if (home.fl) floorFill();
    } else g.fillRect(0, 0, W, H);
    const wc = home.M ? this._lcWalls(home.M) : null;
    if (wc) {
      g.globalCompositeOperation = walls ? "source-over" : "destination-out";
      g.imageSmoothingEnabled = false; // the walls' own edges, not a blur of them
      g.drawImage(wc, 0, 0, W, H);
      g.imageSmoothingEnabled = true;
    }
    const img = this.shadowRoot && this.shadowRoot.querySelector("img.plan");
    if (img && img.complete && img.naturalWidth) {
      g.globalCompositeOperation = "destination-in";
      g.drawImage(img, 0, 0, W, H);
      // L20 (John 22 Dec 15:35): the picture's transparency always wins, also inside a room: nothing is applied there
    } else if (img && !img._lcWait) {
      img._lcWait = true; // painted again with the picture's own transparency once it has loaded
      img.addEventListener("load", () => { for (const c of this.shadowRoot.querySelectorAll("canvas[data-lc]")) c._lcK = null; this._lcPaint(); }, { once: true });
    }
    g.globalCompositeOperation = "source-over";
    this._lcHM = { key, cv };
    return cv;
  },

  /** Daylight: the sky's soft light inside each window, and the sun's patches; screen-blended over the plan. */
  _lcPaintSun(g, spec, W, H) {
    const k = W / spec.pw, kv = H / spec.ph, l = lcCanvas(W, H), lg = l.getContext("2d");
    for (const it of spec.items) {
      lg.save();
      // only inside: the window's own line cuts the outside off, what it sees through the walls cuts the rest
      const big = 4 * Math.max(W, H), [ax, ay] = [it.A[0] * k, it.A[1] * kv], [bx, by] = [it.B[0] * k, it.B[1] * kv];
      const half = new Path2D();
      half.moveTo(ax - (bx - ax) * 50, ay - (by - ay) * 50);
      half.lineTo(bx + (bx - ax) * 50, by + (by - ay) * 50);
      half.lineTo(bx + (bx - ax) * 50 + it.nIn[0] * big, by + (by - ay) * 50 + it.nIn[1] * big);
      half.lineTo(ax - (bx - ax) * 50 + it.nIn[0] * big, ay - (by - ay) * 50 + it.nIn[1] * big);
      half.closePath();
      lg.clip(half);
      if (it.vis) {
        const vp = new Path2D();
        vp.addPath(new Path2D(it.vis), new DOMMatrix([W / 100, 0, 0, H / 100, 0, 0]));
        lg.clip(vp);
      }
      if (it.t === "sky") {
        const cx = (ax + bx) / 2, cy = (ay + by) / 2, R = it.R * k;
        const gr = lg.createRadialGradient(cx, cy, 0, cx, cy, R);
        gr.addColorStop(0, `rgba(255,248,235,${it.I.toFixed(3)})`);
        gr.addColorStop(1, "rgba(255,248,235,0)");
        lg.fillStyle = gr;
        lg.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      } else {
        const d = [it.d[0] * k, it.d[1] * kv], n = Math.hypot(d[0], d[1]) || 1, dx = d[0] / n, dy = d[1] / n, d1 = it.d1 * k, d2 = it.d2 * k;
        const cx = (ax + bx) / 2, cy = (ay + by) / 2;
        // sharp-edged patches of even brightness (a slight fade), one per part of the frame
        const gr = lg.createLinearGradient(cx + dx * d1, cy + dy * d1, cx + dx * d2, cy + dy * d2);
        gr.addColorStop(0, `rgba(${it.rgb},${it.I.toFixed(3)})`);
        gr.addColorStop(1, `rgba(${it.rgb},${(it.I * it.fe).toFixed(3)})`);
        lg.fillStyle = gr;
        const len = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / len, uy = (by - ay) / len;
        for (const pc of it.pcs) {
          // a shutter or blind that comes down lowers the window's top: the far end of its piece comes closer
          const s0 = pc.a * k, s1 = pc.b * k, e2 = d1 + (d2 - d1) * pc.f, p0 = [ax + ux * s0, ay + uy * s0], p1 = [ax + ux * s1, ay + uy * s1];
          if (e2 - d1 < 0.5) continue;
          lg.fill(lcPolyPath([[p0[0] + dx * d1, p0[1] + dy * d1], [p1[0] + dx * d1, p1[1] + dy * d1], [p1[0] + dx * e2, p1[1] + dy * e2], [p0[0] + dx * e2, p0[1] + dy * e2]], 1, 1));
        }
        // the foot of the wall the beam climbs: a warm line on the floor along it
        lg.lineCap = lg.lineJoin = "round";
        lg.lineWidth = Math.max(2, 0.14 * it.mu * k / 0.08);
        for (const ed of it.edge || []) {
          const pp = new Path2D();
          ed.p.forEach((q, i) => (i ? pp.lineTo(q[0] * k, q[1] * kv) : pp.moveTo(q[0] * k, q[1] * kv)));
          lg.strokeStyle = `rgba(${it.rgb},${Math.min(0.95, ed.a * 2.4).toFixed(3)})`;
          lg.stroke(pp);
        }
      }
      lg.restore();
    }
    g.drawImage(lcBlur(l, 0.004 * W), 0, 0);
  },
});

/** LC-1 (John 17 Dec 23:42): the Floorplan Editor's night preview, painted the way the card paints its night: the
 *  night's colour, every lamp's own picture added (screen), the rest cut to the rooms' shapes (when every room has
 *  one). cv: the canvas, sized by the caller. */
function lcNightPreview(cv, { pools, strength, style, shapes }) {
  const W = cv.width, H = cv.height, g = cv.getContext("2d");
  const k = Math.max(0, Math.min(100, Number(strength ?? 70))) / 100;
  const [nc, na] = style === "dim" ? [[40, 40, 40], 0.97] : [[22, 28, 52], 0.85];
  const amb = nc.map((c) => Math.round(255 * Math.max(0, Math.min(1, 1 - Math.min(0.97, na * k) * (1 - c / 255)))));
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, W, H);
  g.fillStyle = `rgb(${amb.join(",")})`;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "screen";
  for (const p of pools || []) { const L = lcLamp(p, "night", W, H); if (L.cv) g.drawImage(L.cv, L.x, L.y); }
  if (shapes && shapes.length) {
    const m = lcCanvas(W, H), mg = m.getContext("2d");
    mg.fillStyle = "#000";
    for (const P of shapes) mg.fill(lcPolyPath(P, W / 100, H / 100));
    g.globalCompositeOperation = "destination-in";
    g.drawImage(m, 0, 0);
  }
  g.globalCompositeOperation = "source-over";
}
if (window.__dfcNight && !window.__dfcNight.paint) window.__dfcNight.paint = lcNightPreview;
