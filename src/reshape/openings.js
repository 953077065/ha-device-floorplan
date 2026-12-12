// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 John Kotrolos
// Re-Shape, floorplan geometry engine: the doors, windows and open floor of a plan (DF 0.15.13; 1.2.0 wlSwing, DF 0.15.17).
// All in the reading's pixels (read.W × read.H). They use the reading of wlReadPicture with wlOpenings done:
// read.wall (wall pixels), read.open (the openings closed while the rooms are found: doorways, windows, any gap on the
// outer line), read.env (the part of them on the house's outer line), read.t (the wall thickness).

/** Along a list of booleans, runs shorter than `n` are given the value of their neighbours (a door leaf or a glass
 *  line across an opening, a speck in a wall). */
function wlSmooth(v, n) {
  const out = v.slice();
  for (let i = 0; i < out.length; ) {
    let e = i;
    while (e < out.length && out[e] === out[i]) e++;
    if (e - i < n && i > 0 && e < out.length && out[i - 1] === out[e]) for (let k = i; k < e; k++) out[k] = out[i - 1];
    i = e;
  }
  return out;
}

/** The windows and outside doors: the openings on the house's outer line. Each piece of read.env is measured across
 *  the wall: only where it goes at least half a wall thickness deep is it an opening (a thin light edge along a wall
 *  joins nothing). A frame or a glass line thinner than half a wall joins the two halves of one window; nothing else
 *  joins. Returns [{ x1, y1, x2, y2 }] along the middle of each opening, longer than 1.2 wall thicknesses. */
function wlGaps(read) {
  const { W, H, env } = read;
  if (!env) return [];
  const t = Math.max(2, read.t), N = W * H, seen = new Uint8Array(N), st = new Int32Array(N), out = [];
  for (let s = 0; s < N; s++) {
    if (!env[s] || seen[s]) continue;
    const comp = [];
    let e = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    st[e++] = s; seen[s] = 1;
    while (e) {
      const i = st[--e], x = i % W, y = (i / W) | 0;
      comp.push(i);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1]) if (j >= 0 && env[j] && !seen[j]) { seen[j] = 1; st[e++] = j; }
    }
    // a piece along the row or the column; a corner piece is measured both ways and gives its longer part
    for (const hz of [true, false]) {
      const L = hz ? x1 - x0 + 1 : y1 - y0 + 1;
      if (L < 1.2 * t) continue;
      const deep = new Int32Array(L), lo = new Int32Array(L).fill(1e9), hi = new Int32Array(L).fill(-1);
      for (const i of comp) {
        const x = i % W, y = (i / W) | 0, k = hz ? x - x0 : y - y0, q = hz ? y : x;
        deep[k]++;
        if (q < lo[k]) lo[k] = q;
        if (q > hi[k]) hi[k] = q;
      }
      const ok = wlSmooth(Array.from(deep, (d) => d >= 0.5 * t), Math.ceil(0.5 * t));
      for (let k = 0; k < L; ) {
        if (!ok[k]) { k++; continue; }
        let e2 = k, sq = 0, n = 0;
        while (e2 < L && ok[e2]) {
          if (hi[e2] >= 0) {
            // 1.1.0 (D-3): the middle of the whole closing across the wall (read.open), not of the outer line's part
            const V = read.open, at = (hz ? x0 : y0) + e2, c0 = Math.round((lo[e2] + hi[e2]) / 2);
            let a0 = c0, a1 = c0;
            // across the wall: the closing and the glass lines / frames drawn in the wall colour inside it
            const on = (q) => { const j = hz ? q * W + at : at * W + q; return (hz ? q >= 0 && q < H : q >= 0 && q < W) && !!V && (V[j] || read.wall[j]); };
            if (on(c0)) { while (on(a0 - 1) && c0 - a0 < 3 * t) a0--; while (on(a1 + 1) && a1 - c0 < 3 * t) a1++; }
            sq += on(c0) ? (a0 + a1) / 2 : (lo[e2] + hi[e2]) / 2;
            n++;
          }
          e2++;
        }
        if (e2 - k >= 1.2 * t && n) {
          const m = sq / n;
          out.push(hz ? { x1: x0 + k, y1: m, x2: x0 + e2, y2: m, hz } : { x1: m, y1: y0 + k, x2: m, y2: y0 + e2, hz });
        }
        k = e2;
      }
    }
  }
  // a piece seen both ways (a corner) gives two lines on top of each other: keep the longer one where they cross
  const len = (o) => Math.hypot(o.x2 - o.x1, o.y2 - o.y1);
  out.sort((a, b) => len(b) - len(a));
  const keep = [];
  for (const o of out) {
    const mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2;
    if (keep.some((k) => k.hz !== o.hz && mx >= Math.min(k.x1, k.x2) - t && mx <= Math.max(k.x1, k.x2) + t && my >= Math.min(k.y1, k.y2) - t && my <= Math.max(k.y1, k.y2) + t)) continue;
    keep.push(o);
  }
  return keep.map(({ x1, y1, x2, y2 }) => ({ x1, y1, x2, y2 }));
}

/** What lies between rooms, for any room shapes (from Auto-Shape or drawn by hand): every two shapes that touch,
 *  overlap or face each other across a wall give a shared border (found by stepping along each side of one shape and
 *  looking out, up to 2.5 wall thicknesses, for the other). Along it the picture says what it is: an opening closed
 *  while the rooms were found (read.open) = a door; wall = nothing; neither = open floor. A door leaf, a frame or a
 *  speck shorter than half a wall does not count.
 *  polys = [[[x, y]…] | null] in the reading's pixels. Returns [{ a, b, kind: "door" | "open", x1, y1, x2, y2 }]. */
function wlBorders(read, polys, pix) {
  const { W, H, wall } = read, V = read.open, t = Math.max(2, read.t), reach = 2.5 * t, step = 1, out = [];
  const inP = (x, y, P) => {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
    return c;
  };
  const px = (x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi >= 0 && yi >= 0 && xi < W && yi < H ? yi * W + xi : -1; };
  for (let a = 0; a < polys.length; a++) {
    const A = polys[a];
    if (!A || A.length < 3) continue;
    for (let i = 0; i < A.length; i++) {
      const p = A[i], q = A[(i + 1) % A.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < t) continue;
      const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
      let nx = -uy, ny = ux;
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      if (inP(mx + nx * 2, my + ny * 2, A)) { nx = -nx; ny = -ny; } // the normal points out of A
      // per step along the side: the shape met (b), how far, and what lies between
      const hits = [];
      for (let s = 0.5 * t; s <= L - 0.5 * t; s += step) {
        const sx = p[0] + ux * s, sy = p[1] + uy * s;
        let hit = -1, d = 0;
        for (let b = a + 1; b < polys.length && hit < 0; b++) {
          const B = polys[b];
          if (!B || B.length < 3) continue;
          for (let r = -t; r <= reach; r += 1) if (inP(sx + nx * r, sy + ny * r, B)) { hit = b; d = Math.max(0, r); break; }
        }
        if (hit < 0) { hits.push(null); continue; }
        // what lies across the border here: from A's side to B's side, at least one wall thickness wide
        const c0 = Math.min(0, d / 2 - t / 2) - 1, c1 = Math.max(d, d / 2 + t / 2) + 1;
        let nv = 0, nw = 0;
        for (let r = c0; r <= c1; r += 1) {
          const j = px(sx + nx * r, sy + ny * r);
          if (j < 0) continue;
          if (V && V[j]) nv++;
          else if (wall[j]) nw++;
        }
        // a door's closing spans the wall; a line of it one pixel thin along a wall's edge is no door
        const what = nv >= Math.max(2, 0.4 * t) ? "door" : nw >= Math.max(2, 0.4 * t) ? "wall" : "open";
        // 1.1.0 (D-3): a door's line sits in the middle of the doorway closed in the wall, not where the shapes meet
        let off = d / 2;
        if (what === "door") {
          let sum = 0, cnt = 0;
          for (let r = c0; r <= c1; r += 1) { const j = px(sx + nx * r, sy + ny * r); if (j >= 0 && V && V[j]) { sum += r; cnt++; } }
          if (cnt) off = sum / cnt;
        }
        hits.push({ b: hit, s, sx, sy, mx: sx + nx * off, my: sy + ny * off, what });
      }
      // runs of one neighbour and one kind; short runs (a leaf, a frame) take their neighbours' kind
      const kinds = wlSmooth(hits.map((h) => (h ? `${h.b}:${h.what}` : "-")), Math.ceil(0.5 * t));
      for (let k = 0; k < hits.length; ) {
        let e = k;
        while (e < hits.length && kinds[e] === kinds[k]) e++;
        const [bs, what] = kinds[k].split(":");
        const run = hits.slice(k, e).filter(Boolean);
        if (bs !== "-" && what !== "wall" && run.length && (e - k) * step >= 1.2 * t) {
          const f = run[0], l = run[run.length - 1];
          // open floor as wide as a doorway, with wall on both sides, is a doorway (a thin wall's door, an empty frame)
          const wallAt = (cx, cy) => { let n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = px(cx + dx, cy + dy); if (j >= 0 && wall[j]) n++; } return n >= 5; };
          // 1.1.0 (D-4): and only where the floor changes across the line (one space split into two rooms keeps it)
          const walled = what === "open" && (e - k) * step <= 5 * t && wallAt(f.mx - ux * 0.75 * t, f.my - uy * 0.75 * t) && wallAt(l.mx + ux * 0.75 * t, l.my + uy * 0.75 * t) && wlFloorDiff(pix, W, H, run.map((h) => [h.mx, h.my]), nx, ny, 1.5 * t) >= 20;
          out.push({ a, b: +bs, kind: what === "door" || walled ? "door" : "open", x1: f.mx, y1: f.my, x2: l.mx, y2: l.my });
        }
        k = e;
      }
    }
  }
  return out;
}

/** The opening at a spot (a device dropped on the plan, or "+ Opening"): the gap in a wall within reach of the spot
 *  (read.open, the openings closed while the rooms were found), as a line along its wall. null when there is none. */
function wlGapAt(read, x, y, gaps) {
  const { W, H } = read, V = read.open, t = Math.max(2, read.t), N = W * H;
  if (!V) return null;
  // on the outer line: the windows wlGaps measured (the outer line's closing runs along whole walls)
  let near = null, nd = 2 * t;
  for (const g of gaps || wlGaps(read)) {
    const dx = g.x2 - g.x1, dy = g.y2 - g.y1, L2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - g.x1) * dx + (y - g.y1) * dy) / L2));
    const d = Math.hypot(x - (g.x1 + u * dx), y - (g.y1 + u * dy));
    if (d < nd) { nd = d; near = g; }
  }
  if (near) return { ...near };
  const R = Math.round(2 * t), x0 = Math.round(x), y0 = Math.round(y);
  let best = -1, bd = Infinity;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const xx = x0 + dx, yy = y0 + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H || !V[yy * W + xx] || (read.env && read.env[yy * W + xx])) continue;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = yy * W + xx; }
  }
  if (best < 0) return null;
  // the piece of the opening around it, limited to 12 wall thicknesses each way (an outer line can be long)
  const lim = 12 * t, seen = new Uint8Array(N), st = new Int32Array(N);
  let e = 0, a0 = W, b0 = H, a1 = 0, b1 = 0;
  const bx = best % W, by = (best / W) | 0;
  st[e++] = best; seen[best] = 1;
  while (e) {
    const i = st[--e], xx = i % W, yy = (i / W) | 0;
    if (xx < a0) a0 = xx; if (xx > a1) a1 = xx; if (yy < b0) b0 = yy; if (yy > b1) b1 = yy;
    for (const j of [xx > 0 ? i - 1 : -1, xx < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1]) {
      if (j < 0 || !V[j] || seen[j] || (read.env && read.env[j])) continue;
      const jx = j % W, jy = (j / W) | 0;
      if (Math.abs(jx - bx) > lim || Math.abs(jy - by) > lim) continue;
      seen[j] = 1; st[e++] = j;
    }
  }
  const w = a1 - a0 + 1, h = b1 - b0 + 1;
  // a doorway's closing spans the wall's thickness; a one-pixel line along a wall's edge is none
  if (Math.max(w, h) < 1.2 * t || Math.min(w, h) < 0.4 * t) return null;
  return w >= h ? { x1: a0, y1: (b0 + b1 + 1) / 2, x2: a1 + 1, y2: (b0 + b1 + 1) / 2 } : { x1: (a0 + a1 + 1) / 2, y1: b0, x2: (a0 + a1 + 1) / 2, y2: b1 + 1 };
}

/** 1.1.0 (D-4): how different the floor is on the two sides of a line: the median colour of a small patch 1.5 wall
 *  thicknesses to each side, at three points along it; the median of the three distances (furniture near one point
 *  does not decide). pix = the picture ({ W, H, d: RGBA }), pts in the reading's pixels. Without a picture: 99. */
function wlFloorDiff(pix, W, H, pts, nx, ny, dist) {
  if (!pix || !pix.d || !pts.length) return 99;
  const sx = pix.W / W, sy = pix.H / H, r = Math.max(2, Math.round(2 * sx));
  const med = (x, y) => {
    const X = Math.round(x * sx), Y = Math.round(y * sy), ch = [[], [], []];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = X + dx, yy = Y + dy;
      if (xx < 0 || yy < 0 || xx >= pix.W || yy >= pix.H) continue;
      const i = (yy * pix.W + xx) * 4;
      for (let c = 0; c < 3; c++) ch[c].push(pix.d[i + c]);
    }
    return ch.map((v) => (v.sort((a, b) => a - b), v[v.length >> 1] || 0));
  };
  const ds = [pts[0], pts[pts.length >> 1], pts[pts.length - 1]].map(([x, y]) => {
    const a = med(x + nx * dist, y + ny * dist), b = med(x - nx * dist, y - ny * dist);
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  });
  return ds.sort((a, b) => a - b)[1];
}

/** 1.1.0 (D-1): every doorway closed in the walls (read.open, not the outer line's part) as a line along its middle,
 *  also with a room on one side only (a front door to a stairwell, a door to an unnamed space). Not the one-pixel lines
 *  along a wall's edge (at least 0.4 wall thicknesses across) nor anything shorter than 1.2 wall thicknesses. */
function wlDoorways(read) {
  const { W, H } = read, V = read.open, env = read.env, t = Math.max(2, read.t), N = W * H;
  if (!V) return [];
  const seen = new Uint8Array(N), st = new Int32Array(N), out = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!V[s0] || (env && env[s0]) || seen[s0]) continue;
    let e = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    st[e++] = s0; seen[s0] = 1;
    while (e) {
      const i = st[--e], x = i % W, y = (i / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1]) if (j >= 0 && V[j] && !(env && env[j]) && !seen[j]) { seen[j] = 1; st[e++] = j; }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (Math.max(w, h) < 1.2 * t || Math.min(w, h) < 0.4 * t) continue;
    out.push(w >= h ? { x1: x0, y1: (y0 + y1 + 1) / 2, x2: x1 + 1, y2: (y0 + y1 + 1) / 2 } : { x1: (x0 + x1 + 1) / 2, y1: y0, x2: (x0 + x1 + 1) / 2, y2: y1 + 1 });
  }
  return out;
}

/** 1.1.0 (D-5): the outside sides of the rooms. Along each side of a room shape that faces no other room within 2.5
 *  wall thicknesses, the stretch where the wall is missing (1.5 to 40 wall thicknesses) is an opening to the outside
 *  (where a wall jogs at a window, or a corner is drawn in another shade, the house's outline is not closed there and
 *  the outline's gaps miss it). The line sits in the middle of the wall band beside it. A room whose outside-facing
 *  sides are a quarter or more of its outline and almost without wall (under a fifth) is an outdoor space (terrace, balcony, garden): it gives none and is
 *  returned in `outdoor`. Returns { lines: [{ a, x1, y1, x2, y2 }], outdoor: [room index] }. */
function wlOutside(read, polys) {
  const { W, H, wall } = read, t = Math.max(2, read.t), reach = 2.5 * t, lines = [], outdoor = [];
  const inP = (x, y, P) => {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
    return c;
  };
  const isW = (x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi >= 0 && yi >= 0 && xi < W && yi < H && wall[yi * W + xi]; };
  polys.forEach((P, a) => {
    if (!P || P.length < 3) return;
    const found = [];
    let nOut = 0, nW = 0, nAll = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], q = P[(i + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < t) continue;
      const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
      let nx = -uy, ny = ux;
      if (inP((p[0] + q[0]) / 2 + nx * 2, (p[1] + q[1]) / 2 + ny * 2, P)) { nx = -nx; ny = -ny; }
      const v = [], band = [];
      for (let s = 0; s <= L; s += 1) {
        const sx = p[0] + ux * s, sy = p[1] + uy * s;
        let other = false, nw = 0, r0 = -1, r1 = -1;
        for (let r = 1; r <= reach; r++) {
          if (polys.some((B, b) => b !== a && B && B.length >= 3 && inP(sx + nx * r, sy + ny * r, B))) { other = true; break; }
          if (isW(sx + nx * r, sy + ny * r)) { nw++; if (r0 < 0) r0 = r; r1 = r; }
        }
        const c = other ? "o" : nw >= Math.max(2, 0.4 * t) ? "w" : "g";
        nAll++;
        if (c !== "o") { nOut++; if (c === "w") nW++; }
        v.push(c);
        band.push(c === "w" ? (r0 + r1) / 2 : -1);
      }
      const k = wlSmooth(v, Math.ceil(0.5 * t));
      for (let s = 0; s < k.length; ) {
        let e = s;
        while (e < k.length && k[e] === k[s]) e++;
        if (k[s] === "g" && e - s >= 1.5 * t && e - s <= 40 * t) {
          // the middle of the wall beside it (the nearest wall samples before and after the stretch)
          const near = [];
          for (let j = s - 1; j >= Math.max(0, s - 2 * t); j--) if (band[j] >= 0) { near.push(band[j]); break; }
          for (let j = e; j < Math.min(band.length, e + 2 * t); j++) if (band[j] >= 0) { near.push(band[j]); break; }
          const off = near.length ? near.reduce((x, y) => x + y, 0) / near.length : t / 2;
          found.push({ a, x1: p[0] + ux * s + nx * off, y1: p[1] + uy * s + ny * off, x2: p[0] + ux * (e - 1) + nx * off, y2: p[1] + uy * (e - 1) + ny * off });
        }
        s = e;
      }
    }
    if (nOut >= 0.25 * nAll && nW < 0.2 * nOut) outdoor.push(a);
    else lines.push(...found);
  });
  return { lines, outdoor };
}

/** 1.2.0 (DF D-34, from Wall Lab 0.8 step 8b): which way a door opens, read from the leaf and the arc drawn in the
 *  picture. line = the door in the picture's pixels ({ x1, y1, x2, y2 }, pix.W × pix.H); t = the wall thickness in the
 *  same pixels. Four candidates (hinge at either end × opening to either side): the drawn leaf runs from the hinge
 *  across the line, the arc from the leaf's end back to the other end. A sample counts when a dark pixel (darker than
 *  half-way between the floor and the wall) is within a quarter of a wall thickness. The best is taken when it scores at least 0.45 and 0.15
 *  more than the next; otherwise null (the caller decides by the rooms and the corners).
 *  Returns { h: 1 | 2 (hinge end), side: 1 | -1 (to the line's left normal (-dy, dx) or the other way), score }. */
function wlSwing(pix, line, t) {
  if (!pix || !pix.d) return null;
  const { W, H, d } = pix;
  const lum = (x, y) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return 255;
    const i = (y * W + x) * 4;
    return d[i + 3] < 128 ? 255 : 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  };
  const dx = line.x2 - line.x1, dy = line.y2 - line.y1, L = Math.hypot(dx, dy);
  if (L < 6) return null;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, T = Math.max(2, t || 4);
  const med = (a) => { const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
  // the floor on both sides, away from any leaf (beyond the door's length), and the wall past its ends
  const fl = [], wl = [];
  for (const sg of [1, -1]) for (const f of [0.2, 0.5, 0.8]) for (const k of [1.25, 1.5]) fl.push(lum(line.x1 + dx * f + sg * nx * L * k, line.y1 + dy * f + sg * ny * L * k));
  for (const [ex, ey, s] of [[line.x1, line.y1, -1], [line.x2, line.y2, 1]]) for (const k of [1, 1.5, 2]) wl.push(lum(ex + s * ux * T * k, ey + s * uy * T * k));
  const flm = med(fl), wlm = med(wl);
  if (flm - wlm < 40) return null; // the picture can't tell lines from floor
  // a drawn leaf sits a little inside the gap (its frame): look within a quarter of a wall thickness
  const r = Math.max(1.5, 0.25 * T), st = r / 2, thr = (flm + wlm) / 2, dark = (x, y) => {
    for (let a = -r; a <= r; a += st) for (let b = -r; b <= r; b += st) if (lum(x + a, y + b) < thr) return true;
    return false;
  };
  const sc = [];
  for (const h of [1, 2]) for (const side of [1, -1]) {
    const hx = h === 1 ? line.x1 : line.x2, hy = h === 1 ? line.y1 : line.y2, ox = h === 1 ? line.x2 : line.x1, oy = h === 1 ? line.y2 : line.y1;
    const vx = side * nx, vy = side * ny; // the leaf, open: from the hinge into that side
    let hit = 0, n = 0;
    for (let f = 0.2; f <= 0.95; f += 0.05) { n++; if (dark(hx + vx * L * f, hy + vy * L * f)) hit++; }
    // the arc from the leaf's end (hinge + v·L) to the other end (o), around the hinge
    const ax = ox - hx, ay = oy - hy;
    for (let k = 1; k < 9; k++) {
      const a = (k / 9) * (Math.PI / 2), c = Math.cos(a), s = Math.sin(a);
      n++;
      if (dark(hx + vx * L * c + ax * s, hy + vy * L * c + ay * s)) hit++;
    }
    sc.push({ h, side, score: hit / n });
  }
  sc.sort((p, q) => q.score - p.score);
  return sc[0].score >= 0.45 && sc[0].score - sc[1].score >= 0.15 ? sc[0] : null;
}
