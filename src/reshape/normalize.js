// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 John Kotrolos
// Re-Shape, floorplan geometry engine: wall normalization (Re-Shape 1.3.0, DF 0.16.1, John 15 Dec).

/* The walls as clean pieces: straight centre lines, each with its own thickness, joined exactly at junctions, with what
 * is not a wall taken out (furniture, plants, door swings, symbols in the wall colour). Design: DESIGN-DF-WALL-
 * NORMALIZATION (v2). The light stops at these pieces; the night is drawn only where the picture shows wall.
 * Every size is in wall thicknesses, measured from the plan's own long straight walls (the reading's t can be thrown
 * by furniture in the wall colour). read = wlReadPicture's result; polys = room outlines in read pixels (null where a
 * room has none), as wlClean takes them. Returns { t, p: [[ax, ay, bx, by, t, ea, eb]…] } (read pixels; ea, eb = how
 * far each end reaches past its point), walls and unsure pieces only. */
function wlNormalize(read, polys) {
  const { W, H, wall } = read, N = W * H, C2 = Math.SQRT2;
  // ---- geometry: the distance to the nearest non-wall pixel (two chamfer passes)
  const D = new Float32Array(N);
  for (let i = 0; i < N; i++) D[i] = wall[i] ? 1e9 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!D[i]) continue;
    let v = D[i];
    v = x > 0 ? Math.min(v, D[i - 1] + 1) : Math.min(v, 1);
    if (y > 0) { v = Math.min(v, D[i - W] + 1); if (x > 0) v = Math.min(v, D[i - W - 1] + C2); if (x < W - 1) v = Math.min(v, D[i - W + 1] + C2); } else v = Math.min(v, 1);
    D[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!D[i]) continue;
    let v = D[i];
    v = x < W - 1 ? Math.min(v, D[i + 1] + 1) : Math.min(v, 1);
    if (y < H - 1) { v = Math.min(v, D[i + W] + 1); if (x < W - 1) v = Math.min(v, D[i + W + 1] + C2); if (x > 0) v = Math.min(v, D[i + W - 1] + C2); } else v = Math.min(v, 1);
    D[i] = v;
  }
  // centre lines (Zhang-Suen thinning)
  const S = new Uint8Array(N);
  for (let i = 0; i < N; i++) S[i] = wall[i] ? 1 : 0;
  const nb8 = new Uint8Array(8);
  const nb = (i) => {
    const x = i % W, y = (i / W) | 0, g = (dx, dy) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < W && Y < H ? S[Y * W + X] : 0; };
    nb8[0] = g(0, -1); nb8[1] = g(1, -1); nb8[2] = g(1, 0); nb8[3] = g(1, 1); nb8[4] = g(0, 1); nb8[5] = g(-1, 1); nb8[6] = g(-1, 0); nb8[7] = g(-1, -1);
    return nb8;
  };
  for (let changed = true, pass = 0; changed && pass < 200; pass++) {
    changed = false;
    for (const step of [0, 1]) {
      const del = [];
      for (let i = 0; i < N; i++) {
        if (!S[i]) continue;
        const p = nb(i);
        let B = 0, A2 = 0;
        for (let k = 0; k < 8; k++) { B += p[k]; if (!p[k] && p[(k + 1) % 8]) A2++; }
        if (B < 2 || B > 6 || A2 !== 1) continue;
        if (step === 0 ? p[0] * p[2] * p[4] || p[2] * p[4] * p[6] : p[0] * p[2] * p[6] || p[0] * p[4] * p[6]) continue;
        del.push(i);
      }
      if (del.length) { changed = true; for (const i of del) S[i] = 0; }
    }
  }
  // the graph: nodes = centre-line pixels with other than 2 neighbours, grouped into junctions; chains between them
  const deg = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (S[i]) { const p = nb(i); let n = 0; for (let k = 0; k < 8; k++) n += p[k]; deg[i] = n; }
  const OFF = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1], near = (k, i) => k >= 0 && k < N && Math.abs((k % W) - (i % W)) <= 1;
  const cl = new Int32Array(N).fill(-1), cen = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!S[s0] || deg[s0] === 2 || cl[s0] >= 0) continue;
    const id = cen.length, st = [s0], one = deg[s0] === 1;
    cl[s0] = id;
    let sx = 0, sy = 0, n = 0;
    while (st.length) {
      const i = st.pop();
      sx += i % W; sy += (i / W) | 0; n++;
      for (const o of OFF) { const k = i + o; if (!near(k, i) || !S[k] || cl[k] >= 0 || deg[k] === 2) continue; cl[k] = id; st.push(k); }
    }
    cen.push({ x: sx / n, y: sy / n, end: one && n === 1 });
  }
  const used = new Uint8Array(N), chains = [], isNode = (i) => deg[i] !== 2;
  for (let s = 0; s < N; s++) {
    if (!S[s] || !isNode(s)) continue;
    for (const o of OFF) {
      const j = s + o;
      if (!near(j, s) || !S[j] || (used[j] && !isNode(j))) continue;
      const ch = [s];
      let prev = s, cur = j;
      for (;;) {
        ch.push(cur);
        if (isNode(cur)) break;
        used[cur] = 1;
        let next = -1;
        for (const o2 of OFF) {
          const k = cur + o2;
          if (!near(k, cur) || !S[k] || k === prev || (ch.length > 2 && k === ch[ch.length - 3])) continue;
          next = k;
          if (isNode(k) || !used[k]) break;
        }
        if (next < 0 || (used[next] && !isNode(next))) break;
        prev = cur; cur = next;
      }
      if (ch.length >= 2) chains.push(ch);
    }
  }
  for (let s = 0; s < N; s++) { // a closed ring with no node
    if (!S[s] || used[s] || isNode(s)) continue;
    const ch = [s];
    used[s] = 1;
    let prev = -1, cur = s;
    for (;;) {
      let next = -1;
      for (const o of OFF) { const k = cur + o; if (!near(k, cur) || !S[k] || k === prev || used[k]) continue; next = k; break; }
      if (next < 0) break;
      used[next] = 1; ch.push(next); prev = cur; cur = next;
    }
    if (ch.length > 3) chains.push(ch);
  }

  // ---- the pieces
  const thick = (ch) => { const v = ch.map((i) => Math.max(1, 2 * D[i] - 1)).sort((a, b) => a - b); return v[Math.floor(v.length / 2)] || 1; };
  const pts = (ch) => ch.map((i) => [i % W, (i / W) | 0]);
  const dp = (P, eps) => {
    if (P.length < 3) return P;
    const [ax, ay] = P[0], [bx, by] = P[P.length - 1], L = Math.hypot(bx - ax, by - ay) || 1;
    let k = -1, dm = 0;
    for (let i = 1; i < P.length - 1; i++) { const d = Math.abs((bx - ax) * (ay - P[i][1]) - (ax - P[i][0]) * (by - ay)) / L; if (d > dm) { dm = d; k = i; } }
    return dm > eps ? dp(P.slice(0, k + 1), eps).slice(0, -1).concat(dp(P.slice(k), eps)) : [P[0], P[P.length - 1]];
  };
  const ang = (p) => (((Math.atan2(p.b[1] - p.a[1], p.b[0] - p.a[0]) * 180) / Math.PI) + 180) % 180;
  const slanted = (p) => { const a = ang(p) % 90; return a > 20 && a < 70; }; // clearly slanted: a stub the reading bent a little is not
  // the plan's wall thickness: the long straight runs, by length (the median)
  const t = (() => {
    const runs = [];
    for (const ch of chains) {
      if (ch.length < 0.06 * Math.min(W, H)) continue;
      const P = pts(ch), [ax, ay] = P[0], [bx, by] = P[P.length - 1];
      if (Math.hypot(bx - ax, by - ay) >= 0.95 * ch.length) runs.push([thick(ch), ch.length]);
    }
    if (runs.length < 3) return Math.max(2, read.t);
    runs.sort((a, b) => a[0] - b[0]);
    const tot = runs.reduce((s, x) => s + x[1], 0);
    let acc = 0;
    for (const [tk, l] of runs) { acc += l; if (acc >= tot / 2) return Math.max(2, tk); }
    return Math.max(2, read.t);
  })();
  const pieces = [];
  chains.forEach((ch, no) => {
    const T = thick(ch), P = pts(ch), len = ch.length, ca = cl[ch[0]], cb = cl[ch[ch.length - 1]];
    const endA = ca >= 0 && cen[ca].end, endB = cb >= 0 && cen[cb].end;
    if (ca >= 0 && ca === cb && len < 2 * Math.max(T, t)) return; // inside one junction
    // a junction end is the junction's centre, so the pieces meeting there meet exactly
    if (ca >= 0 && !endA) P[0] = [cen[ca].x, cen[ca].y];
    if (cb >= 0 && !endB) P[P.length - 1] = [cen[cb].x, cen[cb].y];
    // a short branch thinner than a wall (a frame, a line) is no wall; a speck neither
    if ((endA || endB) && len < 1.5 * Math.max(T, t) && T < 0.6 * t) return;
    if (endA && endB && len < 0.5 * t) return;
    // a blob: much thicker than the walls and short for its thickness (a thick outer wall is long)
    const blob = T > 2.2 * t && len < 3 * T;
    const Q = dp(P, Math.max(1, 0.25 * T));
    if (!endA && !endB && Q.length === 2 && Math.hypot(Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]) < 0.6 * T) return; // part of a junction
    for (let k = 0; k + 1 < Q.length; k++) {
      let [ax, ay] = Q[k], [bx, by] = Q[k + 1];
      const a = ((((Math.atan2(by - ay, bx - ax) * 180) / Math.PI) % 180) + 180) % 180;
      if (Math.min(a, 180 - a) <= 2) { const m = (ay + by) / 2; ay = by = m; } else if (Math.abs(a - 90) <= 2) { const m = (ax + bx) / 2; ax = bx = m; } // set straight
      const i0 = P.findIndex((q) => q[0] === Q[k][0] && q[1] === Q[k][1]), i1 = P.findIndex((q) => q[0] === Q[k + 1][0] && q[1] === Q[k + 1][1]);
      const sub = ch.slice(Math.min(i0, i1), Math.max(i0, i1) + 1).filter((i) => cl[i] < 0); // not the junction's pixels
      let tmax = 1;
      for (const i of sub) tmax = Math.max(tmax, 2 * D[i] - 1);
      pieces.push({ cls: blob ? "no" : "wall", why: blob ? "blob" : "", a: [ax, ay], b: [bx, by], t: sub.length > 2 ? thick(sub) : T, tmax, len: Math.hypot(bx - ax, by - ay), ch: ch[0],
        ja: k === 0 ? (ca >= 0 && !endA ? `c${ca}` : null) : `b${no}_${k}`, jb: k + 1 === Q.length - 1 ? (cb >= 0 && !endB ? `c${cb}` : null) : `b${no}_${k + 1}` });
    }
  });
  // a pier: a short thick piece in line with another wall across a window or door gap stays a wall
  const axis = (p) => { const a = ang(p); return a < 5 || a > 175 ? 1 : Math.abs(a - 90) < 5 ? 0 : -1; }; // 1: horizontal, 0: vertical
  for (const p of pieces) {
    if (p.why !== "blob") continue;
    const k = axis(p);
    if (k < 0) continue;
    const o = 1 - k, c = (p.a[k] + p.b[k]) / 2, lo = Math.min(p.a[o], p.b[o]), hi = Math.max(p.a[o], p.b[o]);
    if (pieces.some((q) => q !== p && q.cls === "wall" && axis(q) === k && Math.abs((q.a[k] + q.b[k]) / 2 - c) < Math.max(p.t, q.t) / 2 && Math.max(Math.min(q.a[o], q.b[o]) - hi, lo - Math.max(q.a[o], q.b[o])) < 10 * t)) { p.cls = "wall"; p.why = ""; }
  }
  // what stands on its own (the wall colour's connected parts)
  const lab = new Int32Array(N).fill(-1), area = [], box = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!wall[s0] || lab[s0] >= 0) continue;
    const id = area.length, st = [s0];
    lab[s0] = id;
    let n = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
    while (st.length) {
      const i = st.pop(), x = i % W, y = (i / W) | 0;
      n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const o of OFF) { const k = i + o; if (!near(k, i) || !wall[k] || lab[k] >= 0) continue; lab[k] = id; st.push(k); }
    }
    area.push(n); box.push([x1 - x0 + 1, y1 - y0 + 1]);
  }
  const comp = new Map();
  for (const p of pieces) {
    p.comp = lab[p.ch];
    const c = comp.get(p.comp) || { max: 0, tmax: 0 };
    c.max = Math.max(c.max, p.len); c.tmax = Math.max(c.tmax, p.tmax);
    comp.set(p.comp, c);
  }
  let main = -1;
  for (const [k] of comp) if (main < 0 || area[k] > area[main]) main = k;
  for (const p of pieces) {
    if (p.cls !== "wall" || p.comp === main) continue;
    const c = comp.get(p.comp), A = area[p.comp], [bw, bh] = box[p.comp];
    const solid = A / (bw * bh) >= 0.75 && Math.min(bw, bh) >= 0.6 * t; // a solid block as thick as a wall: a pier, a stub
    // on its own, no straight run and thinner than a wall everywhere (a table's edge, a symbol): no wall
    if (c.max < 2 * t && A < 40 * t * t && !solid && c.tmax < 0.7 * t) p.cls = "no";
    else if (c.max < 3 * t) p.cls = "unsure"; // wall-thick, no straight run of three thicknesses: kept, but unsure
  }
  // a tuft at a wall: several short slanted strokes joined together in a small space (a plant, a pot)
  {
    const byJ = new Map();
    pieces.forEach((p, i) => { for (const j of [p.ja, p.jb]) if (j) { if (!byJ.has(j)) byJ.set(j, []); byJ.get(j).push(i); } });
    const short = (p) => p.cls !== "no" && p.len < 1.5 * t && p.tmax < 0.8 * t && (slanted(p) || p.tmax < 0.6 * t), seen = new Uint8Array(pieces.length);
    pieces.forEach((p0, i0) => {
      if (seen[i0] || !short(p0)) return;
      const grp = [], st = [i0];
      seen[i0] = 1;
      while (st.length) {
        const i = st.pop();
        grp.push(i);
        for (const j of [pieces[i].ja, pieces[i].jb]) if (j) for (const k of byJ.get(j)) if (!seen[k] && short(pieces[k])) { seen[k] = 1; st.push(k); }
      }
      if (grp.length < 4 || grp.filter((i) => slanted(pieces[i])).length < grp.length / 2) return;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const i of grp) for (const q of [pieces[i].a, pieces[i].b]) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
      if (Math.max(x1 - x0, y1 - y0) < 4 * t) for (const i of grp) if (slanted(pieces[i]) || pieces[i].tmax < 0.4 * t) pieces[i].cls = "no"; // a straight stub in it stays
    });
  }
  // the rooms: a room's edge runs along its walls' inner face, so a piece clearly inside a room is in the room
  const R = (polys || []).filter((q) => q && q.length >= 3);
  if (R.length) {
    const inP = (x, y, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [xi, yi] = q[i], [xj, yj] = q[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
    const edgeD = (x, y, q) => {
      let m = 1e9;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
        const [ax, ay] = q[j], [bx, by] = q[i], L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
        m = Math.min(m, Math.hypot(x - ax - u * (bx - ax), y - ay - u * (by - ay)));
      }
      return m;
    };
    for (const p of pieces) {
      if (p.cls === "no") continue;
      const mx = (p.a[0] + p.b[0]) / 2, my = (p.a[1] + p.b[1]) / 2, room = R.find((q) => inP(mx, my, q));
      if (!room) continue;
      const ins = (x, y) => inP(x, y, room) && edgeD(x, y, room) > 0.6 * t;
      if (slanted(p) && ins(mx, my)) { p.cls = "no"; continue; } // a door's swing, a shower's edge
      if (!(ins(mx, my) && ins(p.a[0], p.a[1]) && ins(p.b[0], p.b[1]))) continue;
      // a long wall-thick run inside a room may be a partition the shape doesn't show: kept, unsure
      p.cls = p.len >= 4 * t && p.tmax >= 0.6 * t ? "unsure" : "no";
    }
  }
  // corners: each joined end reaches just far enough to meet the other pieces' outer edges (a mitre), at any angle
  const ends = new Map();
  pieces.forEach((p, i) => { if (p.ja) { if (!ends.has(p.ja)) ends.set(p.ja, []); ends.get(p.ja).push([i, 0]); } if (p.jb) { if (!ends.has(p.jb)) ends.set(p.jb, []); ends.get(p.jb).push([i, 1]); } });
  const ray = (p, e) => { const [ax, ay] = e ? p.b : p.a, [bx, by] = e ? p.a : p.b, L = Math.hypot(bx - ax, by - ay) || 1; return [(bx - ax) / L, (by - ay) / L]; };
  for (const [, list] of ends) for (const [i, e] of list) {
    const p = pieces[i], hp = p.t / 2, r1 = ray(p, e);
    let ext = 0;
    for (const [k, f] of list) {
      if (k === i) continue;
      const q = pieces[k], hq = q.t / 2, r2 = ray(q, f), c = r1[0] * r2[0] + r1[1] * r2[1], sn = Math.sqrt(Math.max(0, 1 - c * c));
      if (sn < 0.5) continue; // nearly in line: the other piece covers the joint
      ext = Math.max(ext, Math.min(2 * Math.max(hp, hq), hq / sn - (hp * c) / sn));
    }
    if (e) p.eb = Math.max(0.5, ext || hp); else p.ea = Math.max(0.5, ext || hp);
  }
  // a free end: the centre line stops about half a thickness short of the wall's end, so it reaches that far
  const r1 = (v) => Math.round(v * 10) / 10;
  return { t, p: pieces.filter((p) => p.cls !== "no").map((p) => [r1(p.a[0]), r1(p.a[1]), r1(p.b[0]), r1(p.b[1]), r1(p.t), r1(p.ea ?? p.t / 2), r1(p.eb ?? p.t / 2)]) };
}

/** The pieces drawn as a mask of w × h cells over a picture read at W × H (each a rectangle of its thickness, its
 *  ends reaching ea, eb past its points). grow = how far past each rectangle a cell's centre may lie and still be
 *  wall, in cells (0.5: every cell the piece touches). */
function wlPiecesMask(P, W, H, w, h, grow = 0) {
  const m = new Uint8Array(w * h), sx = w / W, sy = h / H;
  for (const [ax0, ay0, bx0, by0, t0, ea0, eb0] of P) {
    const ax = ax0 * sx, ay = ay0 * sy, bx = bx0 * sx, by = by0 * sy, L = Math.hypot(bx - ax, by - ay) || 1e-6, ux = (bx - ax) / L, uy = (by - ay) / L;
    const s = (Math.abs(ux) * sx + Math.abs(uy) * sy) || sx, n = (Math.abs(uy) * sx + Math.abs(ux) * sy) || sx; // the scale along and across
    const hh = (t0 / 2) * n + grow, ea = ea0 * s + grow, eb = eb0 * s + grow, r = Math.max(hh, ea, eb) + 1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + r)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - ax, dy = y + 0.5 - ay, u = dx * ux + dy * uy, v = -dx * uy + dy * ux;
      if (u >= -ea && u <= L + eb && Math.abs(v) <= hh) m[y * w + x] = 1;
    }
  }
  return m;
}

/** The walls a plan keeps for the light, from a reading and its rooms: { w, h, d } as before (the walls cleaned by
 *  the rooms plus the closed outer line, packed at 400 px: kept for everything that reads them), and n: the clean
 *  walls (wlCleanWalls). */
function wlKeepWalls(read, polys) {
  const c = wlClean(read, polys), N = read.W * read.H, m = new Uint8Array(N), env = read.env;
  for (let i = 0; i < N; i++) m[i] = c.wall[i] | (env ? env[i] : 0);
  return { ...wlPack(m, read.W, read.H, 400), n: wlCleanWalls(read, polys) };
}

/** The clean walls as kept (v 2, John 15 Dec 14:57): { v: 2, w, h, t, b, l } at the reading's size w × h.
 *  b: what the light stops at: the clean pieces, never more than a quarter of a wall thickness past the wall the
 *  picture shows (so they can't close a doorway), plus the closed outer line; packed at 500 px.
 *  l: where the night shows the walls: the clean pieces where the picture shows wall; packed at 1000 px.
 *  read needs its env (wlOpenings). */
function wlCleanWalls(read, polys) {
  const { W, H, wall } = read, N = W * H, env = read.env, nz = wlNormalize(read, polys), M = wlPiecesMask(nz.p, W, H, W, H, 0);
  // how far each pixel is from the picture's wall (two chamfer passes, in pixels)
  const D = new Float32Array(N), C2 = Math.SQRT2;
  for (let i = 0; i < N; i++) D[i] = wall[i] ? 0 : 1e9;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!D[i]) continue;
    let v = D[i];
    if (x > 0) v = Math.min(v, D[i - 1] + 1);
    if (y > 0) { v = Math.min(v, D[i - W] + 1); if (x > 0) v = Math.min(v, D[i - W - 1] + C2); if (x < W - 1) v = Math.min(v, D[i - W + 1] + C2); }
    D[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!D[i]) continue;
    let v = D[i];
    if (x < W - 1) v = Math.min(v, D[i + 1] + 1);
    if (y < H - 1) { v = Math.min(v, D[i + W] + 1); if (x < W - 1) v = Math.min(v, D[i + W + 1] + C2); if (x > 0) v = Math.min(v, D[i + W - 1] + C2); }
    D[i] = v;
  }
  const k = Math.max(1, 0.25 * nz.t), B = new Uint8Array(N), L = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    B[i] = (M[i] && D[i] <= k) || (env && env[i] && !wall[i]) ? 1 : 0;
    L[i] = M[i] && wall[i] ? 1 : 0;
  }
  return { v: 2, w: W, h: H, t: Math.round(nz.t * 10) / 10, b: wlPack(B, W, H, 500), l: wlPack(L, W, H, 1000) };
}

/** The clean pieces of kept walls: [[ax, ay, bx, by, t, ea, eb]…] (read pixels), or null. */
function wlPiecesOf(n) {
  if (!n || n.v !== 1 || typeof n.p !== "string" || !(n.w > 0) || !(n.h > 0)) return null;
  return n.p ? n.p.split(",").map((s) => s.split(" ").map(Number)).filter((q) => q.length === 7 && q.every(Number.isFinite)) : [];
}
