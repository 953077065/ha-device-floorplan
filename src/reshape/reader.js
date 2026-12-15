// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 John Kotrolos
// Re-Shape, floorplan geometry engine: walls, openings and rooms read from a floor plan picture.
// Licensed under the Apache License, Version 2.0 (see LICENSE and NOTICE in this folder). The rest of Device
// Floorplan is MIT licensed.
/** The engine's name and version, kept in the code so they survive the build (the build drops comments). */
const RESHAPE = { name: "Re-Shape", what: "Floorplan geometry engine", version: "1.3.0", by: "John Kotrolos", license: "Apache License 2.0", year: 2026 };

/* 0.15.3: rooms from the picture. The reader was first developed as a separate test tool and is used here as it was
 * written, apart from wlBlock (one test, shared by the open-floor rule and the help lines). It runs
 * in the Floorplan Editor; 0.16.1: the card also reads a plan's clean walls with it when the Editor has not kept them yet. No width, no metres: every size is in wall thicknesses. */
/** The picture reader, stages 0 and 1 (charter v2, 5 Dec 2026). No width, no metres, no tap needed.
 *  Stage 0: the picture at about 1000 px, a 3×3 median, Lab colours; the background = colour regions touching the border.
 *  Stage 1: the picture's 8 main colours (k-means in Lab). Each is scored as "the wall colour" by its shape alone:
 *  amount on wall-like runs × purity³ × spread × one network (purity = the share of the colour that lies on such
 *  runs: the wall colour is mostly runs, a floor or a garden is not). A run is wall-like when it is at least 6 % of the
 *  picture long and at least 5 times longer than thick (0.11.0: taken from the plan itself; the fixed limit of 3.5 %
 *  of the picture failed on small homes with thick walls). The best colour is the wall colour; its pixels
 *  that touch a long run are the wall mask; the wall thickness t (px) is the ruler for the later stages.
 *  0.11.1: a found wall line continues: every piece of the wall colour in the band of a wall run is wall too.
 *  pix = { W, H, d: RGBA }; picks = optional [[x px, y px]…] taps on a wall: the tapped colours replace the winner.
 *  Returns { W, H, sx, sy, lb, bg, wall, palette, order, chosen, picked, t, share, ms } at the working size. */
function wlReadPicture(pix, picks) {
  const t0 = Date.now(), k0 = Math.max(1, Math.max(pix.W, pix.H) / 1000);
  const W = Math.max(1, Math.round(pix.W / k0)), H = Math.max(1, Math.round(pix.H / k0)), N = W * H, S = Math.max(W, H), sx = pix.W / W, sy = pix.H / H, d = pix.d;
  // ---- stage 0: resize by area average (transparent = white)
  const acc = new Float32Array(N * 3), cnt = new Uint32Array(N), raw = new Uint8Array(N * 3);
  for (let y = 0; y < pix.H; y++) { const ty = Math.min(H - 1, (y / sy) | 0) * W; for (let x = 0; x < pix.W; x++) { const i = (y * pix.W + x) * 4, j = (ty + Math.min(W - 1, (x / sx) | 0)) * 3, a = d[i + 3] / 255, w = 255 * (1 - a); acc[j] += d[i] * a + w; acc[j + 1] += d[i + 1] * a + w; acc[j + 2] += d[i + 2] * a + w; cnt[j / 3]++; } }
  for (let j = 0; j < N; j++) { const c = cnt[j] || 1; raw[j * 3] = acc[j * 3] / c + 0.5; raw[j * 3 + 1] = acc[j * 3 + 1] / c + 0.5; raw[j * 3 + 2] = acc[j * 3 + 2] / c + 0.5; }
  // 3×3 median: speckle and fine texture go, edges stay
  const rgb = new Uint8Array(N * 3), v = new Uint8Array(9);
  for (let y = 0; y < H; y++) { const r0 = (y > 0 ? y - 1 : 0) * W, r1 = y * W, r2 = (y < H - 1 ? y + 1 : y) * W;
    for (let x = 0; x < W; x++) { const x0 = x > 0 ? x - 1 : 0, x2 = x < W - 1 ? x + 1 : x;
      for (let c = 0; c < 3; c++) {
        v[0] = raw[(r0 + x0) * 3 + c]; v[1] = raw[(r0 + x) * 3 + c]; v[2] = raw[(r0 + x2) * 3 + c]; v[3] = raw[(r1 + x0) * 3 + c]; v[4] = raw[(r1 + x) * 3 + c]; v[5] = raw[(r1 + x2) * 3 + c]; v[6] = raw[(r2 + x0) * 3 + c]; v[7] = raw[(r2 + x) * 3 + c]; v[8] = raw[(r2 + x2) * 3 + c];
        for (let a = 1; a < 9; a++) { const q = v[a]; let b = a - 1; while (b >= 0 && v[b] > q) { v[b + 1] = v[b]; b--; } v[b + 1] = q; }
        rgb[(r1 + x) * 3 + c] = v[4];
      } } }
  // Lab (L × 2.55, a + 128, b + 128): equal distances look equally different
  const LA = new Float32Array(N * 3), lin = new Float32Array(256), fl = (u) => (u > 0.008856 ? Math.cbrt(u) : 7.787 * u + 16 / 116);
  for (let u = 0; u < 256; u++) { const c = u / 255; lin[u] = c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; }
  for (let i = 0; i < N; i++) { const r = lin[rgb[i * 3]], g = lin[rgb[i * 3 + 1]], b = lin[rgb[i * 3 + 2]], X = (0.412453 * r + 0.35758 * g + 0.180423 * b) / 0.950456, Y = 0.212671 * r + 0.71516 * g + 0.072169 * b, Z = (0.019334 * r + 0.119193 * g + 0.950227 * b) / 1.088754, fy = fl(Y);
    LA[i * 3] = (Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y) * 2.55; LA[i * 3 + 1] = 500 * (fl(X) - fy) + 128; LA[i * 3 + 2] = 200 * (fy - fl(Z)) + 128; }
  // ---- stage 1: the 8 main colours (k-means, k-means++ start, fixed seed so the same picture gives the same answer)
  const K = 8, ns = Math.min(N, 60000), smp = new Int32Array(ns); for (let i = 0; i < ns; i++) smp[i] = Math.floor(((i + 0.5) * N) / ns);
  let rs = 7; const rnd = () => { rs = (rs + 0x6d2b79f5) | 0; let z = Math.imul(rs ^ (rs >>> 15), 1 | rs); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
  const d2 = (i, c, o) => { const a = LA[i * 3] - c[o], b = LA[i * 3 + 1] - c[o + 1], e = LA[i * 3 + 2] - c[o + 2]; return a * a + b * b + e * e; };
  let cen = null, bestIn = Infinity;
  for (let att = 0; att < 3; att++) {
    const c = new Float32Array(K * 3), dm = new Float32Array(ns).fill(Infinity); let p = smp[(rnd() * ns) | 0];
    for (let k = 0; k < K; k++) {
      c[k * 3] = LA[p * 3]; c[k * 3 + 1] = LA[p * 3 + 1]; c[k * 3 + 2] = LA[p * 3 + 2]; if (k === K - 1) break;
      let sum = 0; for (let i = 0; i < ns; i++) { const q = d2(smp[i], c, k * 3); if (q < dm[i]) dm[i] = q; sum += dm[i]; }
      let r = rnd() * sum, pi = 0; for (; pi < ns - 1; pi++) { r -= dm[pi]; if (r <= 0) break; } p = smp[pi];
    }
    let inertia = 0;
    for (let it = 0; it < 25; it++) {
      const sm = new Float64Array(K * 3), n = new Int32Array(K); inertia = 0;
      for (let i = 0; i < ns; i++) { let b = 0, bd = Infinity; for (let k = 0; k < K; k++) { const q = d2(smp[i], c, k * 3); if (q < bd) { bd = q; b = k; } } inertia += bd; n[b]++; const s = smp[i] * 3; sm[b * 3] += LA[s]; sm[b * 3 + 1] += LA[s + 1]; sm[b * 3 + 2] += LA[s + 2]; }
      let moved = 0; for (let k = 0; k < K; k++) if (n[k]) for (let j = 0; j < 3; j++) { const nv = sm[k * 3 + j] / n[k]; moved += Math.abs(nv - c[k * 3 + j]); c[k * 3 + j] = nv; }
      if (moved < 0.5) break;
    }
    if (inertia < bestIn) { bestIn = inertia; cen = c; }
  }
  const lb = new Uint8Array(N), csum = new Float64Array(K * 3), cn = new Int32Array(K);
  for (let i = 0; i < N; i++) { let b = 0, bd = Infinity; for (let k = 0; k < K; k++) { const q = d2(i, cen, k * 3); if (q < bd) { bd = q; b = k; } } lb[i] = b; cn[b]++; csum[b * 3] += rgb[i * 3]; csum[b * 3 + 1] += rgb[i * 3 + 1]; csum[b * 3 + 2] += rgb[i * 3 + 2]; }
  // the background: same-colour regions that touch the picture's border (a colour counts when they cover > 2 %)
  const edge = new Uint8Array(N), st = new Int32Array(N), cntL = new Int32Array(K), bg = new Uint8Array(N); let sp = 0;
  const push = (i) => { if (!edge[i]) { edge[i] = 1; st[sp++] = i; } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); } for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (sp) { const i = st[--sp], l = lb[i], x = i % W; cntL[l]++; if (x > 0 && lb[i - 1] === l) push(i - 1); if (x < W - 1 && lb[i + 1] === l) push(i + 1); if (i >= W && lb[i - W] === l) push(i - W); if (i < N - W && lb[i + W] === l) push(i + W); }
  let bx0 = W, bx1 = -1, by0 = H, by1 = -1;
  for (let i = 0; i < N; i++) { if (edge[i] && cntL[lb[i]] > 0.02 * N) bg[i] = 1; else { const x = i % W, y = (i / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; } }
  const box = Math.max(1, (bx1 - bx0 + 1) * (by1 - by0 + 1));
  // wall-like runs: at least 6 % of the picture long and at least 5 times longer than thick
  const Lr = Math.max(8, Math.floor(0.06 * S)), hr = new Uint16Array(N), vr = new Uint16Array(N);
  const runs = (m) => {
    for (let y = 0; y < H; y++) { const b = y * W; let s = -1; for (let x = 0; x <= W; x++) { if (x < W && m[b + x]) { if (s < 0) s = x; } else if (s >= 0) { const len = x - s; for (let q = s; q < x; q++) hr[b + q] = len; s = -1; } } }
    for (let x = 0; x < W; x++) { let s = -1; for (let y = 0; y <= H; y++) { if (y < H && m[y * W + x]) { if (s < 0) s = y; } else if (s >= 0) { const len = y - s; for (let q = s; q < y; q++) vr[q * W + x] = len; s = -1; } } }
  };
  const thinLong = (m, out) => { runs(m); let t = 0; for (let i = 0; i < N; i++) { const a = hr[i], b = vr[i], lo = a > b ? a : b, sh = a > b ? b : a; out[i] = m[i] && lo >= Lr && sh * 5 <= lo ? 1 : 0; t += out[i]; } return t; };
  const dilate = (m, r) => { const a = new Uint8Array(N), o = new Uint8Array(N);
    for (let y = 0; y < H; y++) { const b = y * W; let last = -1e9; for (let x = 0; x < W; x++) { if (m[b + x]) last = x; if (x - last <= r) a[b + x] = 1; } last = 1e9; for (let x = W - 1; x >= 0; x--) { if (m[b + x]) last = x; if (last - x <= r) a[b + x] = 1; } }
    for (let x = 0; x < W; x++) { let last = -1e9; for (let y = 0; y < H; y++) { if (a[y * W + x]) last = y; if (y - last <= r) o[y * W + x] = 1; } last = 1e9; for (let y = H - 1; y >= 0; y--) { if (a[y * W + x]) last = y; if (last - y <= r) o[y * W + x] = 1; } }
    return o; };
  const nb8 = (i, f) => { const x = i % W, l = x > 0, r = x < W - 1, u = i >= W, dn = i < N - W; if (l) f(i - 1); if (r) f(i + 1); if (u) { f(i - W); if (l) f(i - W - 1); if (r) f(i - W + 1); } if (dn) { f(i + W); if (l) f(i + W - 1); if (r) f(i + W + 1); } };
  const tl = new Uint8Array(N), m = new Uint8Array(N), rB = Math.max(2, Math.floor(0.04 * S));
  // one colour's (or a set's) score as the wall colour
  const feat = (inSet) => {
    let n = 0; for (let i = 0; i < N; i++) { m[i] = !bg[i] && inSet(lb[i]) ? 1 : 0; n += m[i]; }
    if (!n) return { n: 0, t: 0, purity: 0, spread: 0, network: 0, score: 0 };
    const t = thinLong(m, tl); if (!t) return { n, t: 0, purity: 0, spread: 0, network: 0, score: 0 };
    let x0 = W, x1 = -1, y0 = H, y1 = -1; for (let i = 0; i < N; i++) if (tl[i]) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const spread = Math.min(1, ((x1 - x0 + 1) * (y1 - y0 + 1)) / box);
    // one network: the runs' share in their biggest piece once door-size gaps (4 % of the picture) are bridged
    const dl = dilate(tl, rB), seen = new Uint8Array(N); let bestA = 0, bestT = 0;
    for (let s0 = 0; s0 < N; s0++) { if (!dl[s0] || seen[s0]) continue; let h = 0, e = 0, tt = 0; st[e++] = s0; seen[s0] = 1; const add = (j) => { if (dl[j] && !seen[j]) { seen[j] = 1; st[e++] = j; } };
      while (h < e) { const i = st[h++]; tt += tl[i]; nb8(i, add); } if (e > bestA) { bestA = e; bestT = tt; } }
    const purity = t / n, network = bestT / t;
    return { n, t, purity, spread, network, score: (t / N) * purity * purity * purity * spread * network };
  };
  const palette = []; for (let k = 0; k < K; k++) { const f = feat((l) => l === k), c = cn[k] || 1; palette.push({ rgb: [Math.round(csum[k * 3] / c), Math.round(csum[k * 3 + 1] / c), Math.round(csum[k * 3 + 2] / c)], share: f.n / N, purity: f.purity, spread: f.spread, network: f.network, score: f.score }); }
  const order = palette.map((_, k) => k).sort((a, b) => palette[b].score - palette[a].score);
  // a tap on a wall replaces the winner by the tapped colour(s)
  let chosen = [order[0]], picked = false;
  const tapped = []; for (const q of picks || []) { const x = Math.floor(q[0] / sx), y = Math.floor(q[1] / sy); if (x >= 0 && y >= 0 && x < W && y < H && !tapped.includes(lb[y * W + x])) tapped.push(lb[y * W + x]); }
  if (tapped.length) { chosen = tapped; picked = true; }
  // the wall mask: the chosen colour's pixels that touch a long thin run (its loose blobs drop out)
  feat((l) => chosen.includes(l)); const wall = new Uint8Array(N); let e = 0, h = 0;
  for (let i = 0; i < N; i++) if (tl[i]) { wall[i] = 1; st[e++] = i; }
  const grow = (j) => { if (m[j] && !wall[j]) { wall[j] = 1; st[e++] = j; } }; while (h < e) nb8(st[h++], grow);
  // a found wall line continues: a piece of the wall colour in the same band as a wall run (the same rows for a run
  // along the row, the same columns for one along the column, within a quarter of the run's thickness) is wall too,
  // however short it is and wherever on that line it sits (the pieces of an outer wall between windows and doors)
  {
    const top = new Int32Array(N), left = new Int32Array(N), add = [];
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (m[i]) { top[i] = y > 0 && m[i - W] ? top[i - W] : y; left[i] = x > 0 && m[i - 1] ? left[i - 1] : x; }
    const fits = (sig, a, th) => { for (let k = 0; k < sig.length; k += 2) { const tol = Math.max(1, sig[k + 1] >> 2); if (Math.abs(a - sig[k]) <= tol && Math.abs(a + th - sig[k] - sig[k + 1]) <= tol) return true; } return false; };
    for (let y = 0; y < H; y++) { const sig = [], b = y * W;
      for (let x = 0; x < W; x++) { const i = b + x; if (tl[i] && hr[i] >= vr[i] && !fits(sig, top[i], vr[i])) sig.push(top[i], vr[i]); }
      if (sig.length) for (let x = 0; x < W; x++) { const i = b + x; if (m[i] && !wall[i] && fits(sig, top[i], vr[i])) add.push(i); } }
    for (let x = 0; x < W; x++) { const sig = [];
      for (let y = 0; y < H; y++) { const i = y * W + x; if (tl[i] && vr[i] > hr[i] && !fits(sig, left[i], hr[i])) sig.push(left[i], hr[i]); }
      if (sig.length) for (let y = 0; y < H; y++) { const i = y * W + x; if (m[i] && !wall[i] && fits(sig, left[i], hr[i])) add.push(i); } }
    for (const i of add) wall[i] = 1;
    // second pass (0.14.0; nearby only since 0.14.1): a piece of the wall colour is taken when a straight (at least
    // twice as long as thick), wall-thick (0.5 to 3 times the median thickness so far) piece already taken lies in the
    // same band and no further along that line than an opening may be wide (6 wall thicknesses). A piece taken
    // carries the line on. Only a block along the line, never a sliver across it. It takes the short wall blocks
    // between windows; without the distance limit a furniture bit far away on the same line became wall.
    const hs = new Int32Array(S + 2), add2 = []; let c0 = 0, t0 = 0; for (let i = 0; i < N; i++) if (wall[i]) { hs[Math.min(hr[i], vr[i])]++; c0++; }
    for (let q = 1, c = 0; q <= S; q++) { c += hs[q]; if (c >= c0 / 2) { t0 = q; break; } }
    const lo = 0.5 * t0, hi = 3 * t0, D = 6 * t0;
    // sig = [band start, thickness, where last seen …]; ≥ 0: in a band seen nearby, < -1: in a band seen too far away
    const hit = (sig, a, th, p) => { for (let k = 0; k < sig.length; k += 3) { const tol = Math.max(1, sig[k + 1] >> 2); if (Math.abs(a - sig[k]) <= tol && Math.abs(a + th - sig[k] - sig[k + 1]) <= tol) return Math.abs(p - sig[k + 2]) <= D ? k : -2 - k; } return -1; };
    for (let y = 0; y < H; y++) for (const d of [1, -1]) { const sig = [];
      for (let x = d > 0 ? 0 : W - 1; x >= 0 && x < W; x += d) { const i = y * W + x;
        if (wall[i]) { if (hr[i] >= 2 * vr[i] && vr[i] >= lo && vr[i] <= hi) { const k = hit(sig, top[i], vr[i], x); if (k === -1) sig.push(top[i], vr[i], x); else sig[(k >= 0 ? k : -2 - k) + 2] = x; } }
        else if (m[i] && hr[i] >= vr[i]) { const k = hit(sig, top[i], vr[i], x); if (k >= 0) { add2.push(i); sig[k + 2] = x; } } } }
    for (let x = 0; x < W; x++) for (const d of [1, -1]) { const sig = [];
      for (let y = d > 0 ? 0 : H - 1; y >= 0 && y < H; y += d) { const i = y * W + x;
        if (wall[i]) { if (vr[i] >= 2 * hr[i] && hr[i] >= lo && hr[i] <= hi) { const k = hit(sig, left[i], hr[i], y); if (k === -1) sig.push(left[i], hr[i], y); else sig[(k >= 0 ? k : -2 - k) + 2] = y; } }
        else if (m[i] && vr[i] >= hr[i]) { const k = hit(sig, left[i], hr[i], y); if (k >= 0) { add2.push(i); sig[k + 2] = y; } } } }
    for (const i of add2) wall[i] = 1;
  }
  // the wall thickness t: the median, over the wall's own pixels, of the shorter run through each (so by area)
  runs(wall); const hist = new Int32Array(S + 2); let wn = 0; for (let i = 0; i < N; i++) if (wall[i]) { hist[Math.min(hr[i], vr[i])]++; wn++; }
  let t = 0; for (let q = 1, c = 0; q <= S; q++) { c += hist[q]; if (c >= wn / 2) { t = q; break; } }
  return { W, H, sx, sy, lb, bg, wall, palette, order, chosen, picked, t, share: wn / N, ms: Date.now() - t0 };
}

/** Rooms from room pins (0.11.1).
 *  1. Every name first climbs uphill, on the distance to the walls, to the deepest point of the space it sits in.
 *     So it hardly matters where in the room the name was dropped (on furniture, near a wall, off centre).
 *  2. The flood starts at those deepest points, deepest places first (marker-controlled watershed): two floods meet
 *     where the way between them is narrowest, the door.
 *  3. Names that reach the same deepest point share one open space: it is split between them by the nearest way and
 *     both are marked "shared" (the border there is a guess).
 *  4. The outside is the picture's background (stage 0), as far as no room claimed it in a first flood without it
 *     (plans whose floors have the background's colour). In a second flood it acts like a wall, so the outside cannot
 *     come in through a window and all of the house's shape goes to rooms. Without a background the picture's border
 *     is the outside.
 *  5. A room that lies mostly where the first flood found the outside (a terrace, a carport, a room that ran out
 *     through an opening) is marked "outside": there is no wall to follow there. Without a background: a name whose
 *     climb ends at the picture's edge.
 *  read = wlReadPicture's result; pins = [[x, y]…] at the working size.
 *  Returns { lab (0 = wall or no room, 1…n = the pins' rooms, n + 1 = outside), area: [px per room], n,
 *    least: px of the smallest room, info: [null | "shared" | "outside" per pin], groups: [[pin…]…] (pins of one
 *    open space), pockets: closed spaces without a name that are larger than the smallest room }. */
function wlRooms(read, pins) {
  const { W, H, wall, bg } = read, N = W * H, S = Math.max(W, H), n = pins.length, OUT = n + 1, r = Math.max(2, Math.floor(0.006 * S));
  const at = (p) => Math.min(H - 1, Math.max(0, Math.round(p[1]))) * W + Math.min(W - 1, Math.max(0, Math.round(p[0])));
  const disc = (a, c, rad, v, ok) => { const cx = c % W, cy = (c / W) | 0;
    for (let y = Math.max(0, cy - rad); y <= Math.min(H - 1, cy + rad); y++) for (let x = Math.max(0, cx - rad); x <= Math.min(W - 1, cx + rad); x++) if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= rad * rad && (!ok || ok(y * W + x))) a[y * W + x] = v; };
  const border = []; for (let x = 0; x < W; x++) border.push(x); for (let y = 1; y < H - 1; y++) border.push(y * W, y * W + W - 1); for (let x = 0; x < W; x++) border.push((H - 1) * W + x);
  // one flood; out = the pixels that are the outside from the start (or null)
  const flood = (out) => {
    const free = new Uint8Array(N); for (let i = 0; i < N; i++) free[i] = !wall[i] && !(out && out[i]) ? 1 : 0;
    // distance to the nearest wall or outside pixel: two chamfer passes (3 per step, 4 per diagonal step)
    const CAP = 3 * S, dt = new Int32Array(N); for (let i = 0; i < N; i++) dt[i] = free[i] ? CAP : 0;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { let v = dt[i]; if (!v) continue;
      if (x > 0 && dt[i - 1] + 3 < v) v = dt[i - 1] + 3;
      if (y > 0) { if (dt[i - W] + 3 < v) v = dt[i - W] + 3; if (x > 0 && dt[i - W - 1] + 4 < v) v = dt[i - W - 1] + 4; if (x < W - 1 && dt[i - W + 1] + 4 < v) v = dt[i - W + 1] + 4; }
      dt[i] = v; }
    let maxD = 0;
    for (let y = H - 1, i = N - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--, i--) { let v = dt[i];
      if (v) { if (x < W - 1 && dt[i + 1] + 3 < v) v = dt[i + 1] + 3;
        if (y < H - 1) { if (dt[i + W] + 3 < v) v = dt[i + W] + 3; if (x < W - 1 && dt[i + W + 1] + 4 < v) v = dt[i + W + 1] + 4; if (x > 0 && dt[i + W - 1] + 4 < v) v = dt[i + W - 1] + 4; }
        dt[i] = v; }
      if (v > maxD) maxD = v; }
    // the same distance, smoothed a little, for the climb (so one odd pixel does not stop it)
    let ds = Float32Array.from(dt), tmp = new Float32Array(N);
    for (let k = 0; k < 3; k++) {
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) tmp[i] = (ds[x > 0 ? i - 1 : i] + 2 * ds[i] + ds[x < W - 1 ? i + 1 : i]) / 4;
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) ds[i] = (tmp[y > 0 ? i - W : i] + 2 * tmp[i] + tmp[y < H - 1 ? i + W : i]) / 4; }
    for (let i = 0; i < N; i++) if (!free[i]) ds[i] = 0;
    const climb = (i) => { let x = i % W, y = (i / W) | 0;
      for (let s = 0; s < 6000; s++) { let bx = x, by = y, bv = ds[y * W + x] + 1e-3;
        for (let yy = Math.max(0, y - 2); yy <= Math.min(H - 1, y + 2); yy++) for (let xx = Math.max(0, x - 2); xx <= Math.min(W - 1, x + 2); xx++) { const v = ds[yy * W + xx]; if (v > bv) { bv = v; bx = xx; by = yy; } }
        if (bx === x && by === y) break; x = bx; y = by; }
      return y * W + x; };
    // two deepest points are one when either lies within half of the other's wall-free circle
    const same = (a, b) => Math.hypot((a % W) - (b % W), ((a / W) | 0) - ((b / W) | 0)) <= (0.5 * Math.max(dt[a], dt[b])) / 3;
    const edge = (i) => { const x = i % W, y = (i / W) | 0; return x < 2 || y < 2 || x > W - 3 || y > H - 3; };
    const sm = pins.map((p) => climb(at(p))), info = new Array(n).fill(null), groups = [];
    for (let i = 0; i < n; i++) {
      const g = groups.find((gg) => same(sm[i], sm[gg[0]])); if (g) g.push(i); else groups.push([i]); }
    // seeds: a small disc per open space at its deepest point; the outside
    const lg = new Int16Array(N), GO = groups.length + 1;
    groups.forEach((g, gi) => g.forEach((i) => disc(lg, sm[i], r, gi + 1)));
    for (const i of border) if (free[i]) lg[i] = GO;
    if (out) for (let i = 0; i < N; i++) if (out[i]) lg[i] = GO;
    // the flood: one queue per depth (deepest first), first in first out within a depth
    const head = new Int32Array(maxD + 1).fill(-1), tail = new Int32Array(maxD + 1).fill(-1), next = new Int32Array(N); let cur = maxD;
    const push = (i) => { const l = maxD - dt[i]; next[i] = -1; if (head[l] < 0) head[l] = i; else next[tail[l]] = i; tail[l] = i; if (l < cur) cur = l; };
    for (let i = 0; i < N; i++) if (lg[i] && !(out && out[i])) push(i);
    while (cur <= maxD) { const i = head[cur]; if (i < 0) { cur++; continue; } head[cur] = next[i]; const l = lg[i], x = i % W;
      if (x > 0 && !lg[i - 1] && free[i - 1]) { lg[i - 1] = l; push(i - 1); }
      if (x < W - 1 && !lg[i + 1] && free[i + 1]) { lg[i + 1] = l; push(i + 1); }
      if (i >= W && !lg[i - W] && free[i - W]) { lg[i - W] = l; push(i - W); }
      if (i < N - W && !lg[i + W] && free[i + W]) { lg[i + W] = l; push(i + W); } }
    // from open spaces to rooms: one name = its space; several names = split by the nearest way
    const lab = new Int16Array(N); for (let i = 0; i < N; i++) if (lg[i] === GO) lab[i] = OUT;
    const single = new Int16Array(GO + 1); groups.forEach((g, gi) => { if (g.length === 1) single[gi + 1] = g[0] + 1; });
    for (let i = 0; i < N; i++) if (single[lg[i]]) lab[i] = single[lg[i]];
    groups.forEach((g, gi) => { if (g.length < 2) return; const que = new Int32Array(N); let h = 0, e = 0;
      for (const i of g) { info[i] = "shared"; const s = at(pins[i]); disc(lab, lg[s] === gi + 1 ? s : sm[i], 2, i + 1, (j) => lg[j] === gi + 1); }
      for (let i = 0; i < N; i++) if (lg[i] === gi + 1 && lab[i]) que[e++] = i;
      const go = (j, l) => { if (lg[j] === gi + 1 && !lab[j]) { lab[j] = l; que[e++] = j; } };
      while (h < e) { const i = que[h++], l = lab[i], x = i % W; if (x > 0) go(i - 1, l); if (x < W - 1) go(i + 1, l); if (i >= W) go(i - W, l); if (i < N - W) go(i + W, l); } });
    return { lab, info, groups, free, atEdge: sm.map(edge) };
  };
  let res = flood(null), out = null, was = null;
  if (bg) { const o = new Uint8Array(N); let any = 0; for (let i = 0; i < N; i++) if (bg[i] && !wall[i] && (res.lab[i] === OUT || !res.lab[i])) { o[i] = 1; any = 1; }
    if (any) { was = res.lab; out = o; res = flood(out); } }
  const { lab, info, groups, free } = res;
  const area = new Array(n).fill(0), far = new Array(n).fill(0); for (let i = 0; i < N; i++) { const a = lab[i]; if (a && a <= n) { area[a - 1]++; if (was && was[i] === OUT) far[a - 1]++; } }
  for (let i = 0; i < n; i++) if (was ? far[i] * 2 > area[i] : res.atEdge[i]) info[i] = "outside";
  // closed spaces that no name reached (a part of the house in no room), counted when larger than the smallest room
  let least = Infinity; for (let i = 0; i < n; i++) if (info[i] !== "outside" && area[i] > (2 * r + 1) * (2 * r + 1)) least = Math.min(least, area[i]);
  let pockets = 0; const seen = new Uint8Array(N), stack = new Int32Array(N);
  if (n) for (let s0 = 0; s0 < N; s0++) { if (!free[s0] || lab[s0] || seen[s0]) continue; let e = 0, c = 0; stack[e++] = s0; seen[s0] = 1;
    const go = (j) => { if (free[j] && !lab[j] && !seen[j]) { seen[j] = 1; stack[e++] = j; } };
    while (e) { const i = stack[--e], x = i % W; c++; if (x > 0) go(i - 1); if (x < W - 1) go(i + 1); if (i >= W) go(i - W); if (i < N - W) go(i + W); }
    if (c > least) pockets++; }
  return { lab, area, n, info, groups, pockets, least };
}

/** The self-check: what the rooms' own structure says. A check never changes walls or rooms; it only marks a room
 *  "unsure" with the reason. None of the three needs a threshold. Returns [{ i, kind, text }] (i = the pin). */
function wlChecks(read, rooms, pins, names) {
  const out = [], r = Math.max(2, Math.floor(0.006 * Math.max(read.W, read.H)));
  pins.forEach((p, i) => {
    if (rooms.info[i] === "outside") out.push({ i, kind: "outside", text: "it lies mostly outside the walls: there is no wall to follow there, so its border is a guess." });
    else if (rooms.info[i] === "shared") { const g = (rooms.groups.find((gg) => gg.includes(i)) || []).filter((j) => j !== i).map((j) => names[j]); out.push({ i, kind: "shared", text: `one open space with ${g.join(", ")}: the border between them is a guess.` }); }
    else if (rooms.area[i] <= (2 * r + 1) * (2 * r + 1)) out.push({ i, kind: "none", text: "no space was found around it. Move the name, or check the walls." });
  });
  return out;
}
/** What is closed while the rooms are found (walls stay as read). Returns a mask; read.env = the outer boundary's part.
 *  - Openings on an inner wall line (0.13.0): a gap between two wall pieces that lie in the same band (the same rows
 *    for a wall along the row, the same columns for one along the column, within a quarter of the thickness) is a door
 *    or a window in that wall. The pieces are 0.5 to 3 wall thicknesses thick, the gap at most 6 wall thicknesses wide
 *    (wider gaps made plans lose rooms in the test).
 *  - A wall continues across an opening (0.18.0, John 7 Dec: "rooms should follow the wall shape that precedes or is
 *    after the window or door opening"). The band of a wall end is measured where the wall has its full thickness: any
 *    column up to one wall thickness inside the end (at a window the end is stepped or slanted). Two ends meet when
 *    one such column on each side has the same band. A piece is a wall end only when it is at least as long along the
 *    line as it is thick. Wall-coloured drawings thinner than half a wall (glass lines, frames, door leaves) are no
 *    wall ends and stop nothing; anything else (a wall across, a stub, a closet drawn in the wall colour) blocks the
 *    line. Both ends are needed: one end facing a crossing wall lost rooms in the test.
 *  - The outer boundary (0.14.0, John's split): the house is the shape of its walls (pieces at least half a wall
 *    thick), filled along rows and columns until nothing changes. Its border is closed wherever it is not wall: a
 *    window, a door, a gap of any width; and an opening on it, or within a quarter of a wall thickness of it (0.18.0),
 *    is closed over the whole wall thickness (0.14.1).
 *    Doors and windows as objects are a later stage. */
function wlOpenings(read) {
  const { W, H, wall } = read, N = W * H, t = Math.max(2, read.t), V = new Uint8Array(N), lim = 3 * t, low = 0.5 * read.t, gap = 6 * t;
  const top = new Int32Array(N), len = new Int32Array(N), left = new Int32Array(N), wid = new Int32Array(N);
  for (let x = 0; x < W; x++) for (let y = 0; y < H; ) { if (!wall[y * W + x]) { y++; continue; } let e = y; while (e < H && wall[e * W + x]) e++; for (let k = y; k < e; k++) { top[k * W + x] = y; len[k * W + x] = e - y; } y = e; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; ) { if (!wall[y * W + x]) { x++; continue; } let e = x; while (e < W && wall[y * W + e]) e++; for (let k = x; k < e; k++) { left[y * W + k] = x; wid[y * W + k] = e - x; } x = e; }
  const same = (a0, al, b0, bl) => { if (al > lim || bl > lim || al < low || bl < low) return false; const tol = Math.max(1, Math.min(al, bl) >> 2); return Math.abs(a0 - b0) <= tol && Math.abs(a0 + al - b0 - bl) <= tol; };
  const tt = Math.max(2, Math.round(t));
  // an end of a wall along the row (rows = true) or along the column: the wall-thick columns up to one wall thickness inside it
  const inside = (i, d, rows) => { const out = [], th = rows ? len : wid, al = rows ? wid : len, st = rows ? top : left, step = rows ? d : d * W; let x = i % W, y = (i / W) | 0;
    for (let s = 0, j = i; s <= tt; s++, j += step) { if (rows ? x + d * s < 0 || x + d * s >= W : y + d * s < 0 || y + d * s >= H) break; if (!wall[j] || th[j] > lim) break; if (th[j] >= low && al[j] >= th[j] && (!out.length || out[out.length - 2] !== st[j] || out[out.length - 1] !== th[j])) out.push(st[j], th[j]); }
    return out; };
  const kindOf = (i, rows) => { const th = rows ? len : wid, al = rows ? wid : len; if (al[i] < low) return 0; if (th[i] > lim) return 2; return inside(i, -1, rows).length || inside(i, 1, rows).length ? 1 : th[i] < low ? 0 : 2; };
  const meet = (p, i, rows) => { const A = inside(p, -1, rows), B = inside(i, 1, rows); for (let u = 0; u < A.length; u += 2) for (let v = 0; v < B.length; v += 2) if (same(A[u], A[u + 1], B[v], B[v + 1])) return true; return false; };
  // the gaps between two wall ends in one band, along the rows and along the columns, up to a width
  const bands = (max) => { const R = new Uint8Array(N), C = new Uint8Array(N);
    for (let y = 0; y < H; y++) { let p = -1, pk = 0; for (let x = 0; x < W; x++) { const i = y * W + x; if (!wall[i]) continue;
      const k = kindOf(i, true); if (!k) continue;
      if (p >= 0 && x - p > 1 && x - p - 1 <= max && pk === 1 && k === 1 && meet(y * W + p, i, true)) for (let j = p + 1; j < x; j++) if (!wall[y * W + j]) R[y * W + j] = 1; p = x; pk = k; } }
    for (let x = 0; x < W; x++) { let p = -1, pk = 0; for (let y = 0; y < H; y++) { const i = y * W + x; if (!wall[i]) continue;
      const k = kindOf(i, false); if (!k) continue;
      if (p >= 0 && y - p > 1 && y - p - 1 <= max && pk === 1 && k === 1 && meet(p * W + x, i, false)) for (let j = p + 1; j < y; j++) if (!wall[j * W + x]) C[j * W + x] = 1; p = y; pk = k; } }
    return [R, C]; };
  { const [R, C] = bands(gap); for (let i = 0; i < N; i++) V[i] = R[i] | C[i]; }
  // 1.3.0 (DF 0.16.1, John 15 Dec 13:10): ins, the inside of the house from its outer walls, is kept (read.ins): which
  // side of an opening is outside, when no room shape tells
  const ins = (read.ins = new Uint8Array(N)), env = (read.env = new Uint8Array(N)), half = Math.max(2, 0.5 * read.t);
  for (let i = 0; i < N; i++) ins[i] = wall[i] && Math.min(wid[i], len[i]) >= half ? 1 : 0;
  for (let it = 0, ch = true; ch && it < 50; it++) { ch = false;
    for (let y = 0; y < H; y++) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (ins[y * W + x]) { if (a < 0) a = x; b = x; } for (let x = a + 1; a >= 0 && x < b; x++) if (!ins[y * W + x]) { ins[y * W + x] = 1; ch = true; } }
    for (let x = 0; x < W; x++) { let a = -1, b = -1; for (let y = 0; y < H; y++) if (ins[y * W + x]) { if (a < 0) a = y; b = y; } for (let y = a + 1; a >= 0 && y < b; y++) if (!ins[y * W + x]) { ins[y * W + x] = 1; ch = true; } } }
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { if (!ins[i] || wall[i]) continue; let edge = !x || !y || x === W - 1 || y === H - 1;
    for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) if (!ins[i + dy * W + dx]) { edge = true; break; }
    if (edge) env[i] = V[i] = 1; }
  // on the outer boundary an opening of any width is closed over the whole wall thickness (0.14.1): the room ends at
  // the wall's inner face
  const line = wlBox(env, W, H, Math.max(1, Math.round(0.25 * t)), 1), seen = new Uint8Array(N), st = new Int32Array(N);   // the boundary line and what lies within a quarter of a wall thickness of it
  for (const M of bands(Infinity)) { seen.fill(0);
    for (let s = 0; s < N; s++) { if (!M[s] || seen[s]) continue; const comp = []; let e = 0, on = 0; st[e++] = s; seen[s] = 1;
      while (e) { const i = st[--e], x = i % W; comp.push(i); if (line[i]) on = 1; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1]) if (j >= 0 && M[j] && !seen[j]) { seen[j] = 1; st[e++] = j; } }
      if (on) for (const i of comp) env[i] = V[i] = 1; } }
  return V;
}
/** Rooms that stop at the wall line (0.13.0): the openings are closed while the rooms are found, then given back.
 *  - A closed space without a name joins the room with which it shares the widest opening (a living room cut in two
 *    by an archway, a closet behind a door), never across the outer boundary, and not when it touches the outside
 *    with no wall between (such a space is not counted as a part of the house in no room either).
 *  - An opening with the same room's floor on both sides (left and right, or above and below) belongs to that room:
 *    an archway inside a room. Every other closing is part of no room (0.18.0; before, the inner half of a window cut
 *    off by a glass line went to the room). One between two rooms stays closed.
 *  - Names that are the middle of their rooms (0.15.0): see wlCentre. mid = [true per name placed with the target mark].
 *  Returns { rooms, issues }; read.open = the openings' mask. */
function wlRoomsShut(read, pins, names, mid) {
  const { W, H, wall } = read, N = W * H, n = pins.length, OUT = n + 1, V = read.open || (read.open = wlOpenings(read)), env = read.env, w2 = new Uint8Array(N);
  for (let i = 0; i < N; i++) w2[i] = wall[i] | V[i];
  const shut = { ...read, wall: w2 }, rooms = wlRooms(shut, pins), lab = rooms.lab;
  const g = new Int32Array(N), que = new Int32Array(N), nb4 = (i) => { const x = i % W; return [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1]; };
  // the spaces without a name, numbered after the rooms and the outside
  let np = 0; const size = [0]; for (let i = 0; i < N; i++) g[i] = lab[i];
  for (let s = 0; s < N; s++) { if (g[s] || w2[s]) continue; const id = OUT + 1 + np++; let e = 0, c = 0; que[e++] = s; g[s] = id; while (e) { c++; for (const j of nb4(que[--e])) if (j >= 0 && !g[j] && !w2[j]) { g[j] = id; que[e++] = j; } } size.push(c); }
  // every opening pixel to the nearest space
  { let h = 0, e = 0; for (let i = 0; i < N; i++) { if (V[i] && !wall[i]) g[i] = 0; else if (g[i]) que[e++] = i; } while (h < e) { const i = que[h++]; for (const j of nb4(i)) if (j >= 0 && V[j] && !wall[j] && !g[j]) { g[j] = g[i]; que[e++] = j; } } }
  // how wide two spaces meet across openings; which spaces without a name touch the outside
  const cnt = new Map(), add = (a, b) => { if (!cnt.has(a)) cnt.set(a, new Map()); cnt.get(a).set(b, (cnt.get(a).get(b) || 0) + 1); }, open = new Uint8Array(OUT + np + 2);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const a = g[i]; if (!a) continue;
    if (a > OUT && (!x || !y || x === W - 1 || y === H - 1 || lab[i - 1] === OUT || lab[i + 1] === OUT || lab[i - W] === OUT || lab[i + W] === OUT)) open[a] = 1;
    for (const j of [x < W - 1 ? i + 1 : -1, y < H - 1 ? i + W : -1]) { if (j < 0) continue; const b = g[j]; if (b && b !== a && ((V[i] && !wall[i]) || (V[j] && !wall[j])) && !env[i] && !env[j]) { add(a, b); add(b, a); } } }
  const to = new Int32Array(OUT + np + 2); for (let k = 0; k < to.length; k++) to[k] = k;
  for (let k = 1; k <= np; k++) if (open[OUT + k] && size[k] > rooms.least) rooms.pockets--;   // open to the outside: not a part of the house
  for (;;) { let best = 0, bp = 0, bt = 0; for (let k = OUT + 1; k <= OUT + np; k++) { if (to[k] !== k || open[k]) continue; for (const [b, c] of cnt.get(k) || []) { const r = to[b]; if (r >= 1 && r <= n && c > best) { best = c; bp = k; bt = r; } } }
    if (!bp) break; if (size[bp - OUT] > rooms.least) rooms.pockets--;   // it is in a room now
    for (let k = OUT + 1; k <= OUT + np; k++) if (to[k] === bp) to[k] = bt; }
  // openings inside one room, and the spaces that joined a room
  const seen = new Uint8Array(N);
  for (let s = 0; s < N; s++) { if (!V[s] || wall[s] || seen[s]) continue; const comp = []; let e = 0, room = -1; que[e++] = s; seen[s] = 1;
    let sd = 0; while (e) { const i = que[--e], r = to[g[i]] || 0, nb = nb4(i); comp.push(i); room = room === -1 || room === r ? r : 0; for (let k = 0; k < 4; k++) { const j = nb[k]; if (j < 0) continue; if (V[j] && !wall[j]) { if (!seen[j]) { seen[j] = 1; que[e++] = j; } } else if (!w2[j] && g[j] && to[g[j]] >= 1 && to[g[j]] <= n) sd |= 1 << k; } }
    if (room >= 1 && room <= n && ((sd & 3) === 3 || (sd & 12) === 12)) for (const i of comp) lab[i] = room; }
  for (let i = 0; i < N; i++) if (!w2[i] && !lab[i] && g[i] > OUT) { const r = to[g[i]]; if (r >= 1 && r <= n) lab[i] = r; }
  rooms.area.fill(0); for (let i = 0; i < N; i++) if (lab[i] && lab[i] <= n) rooms.area[lab[i] - 1]++;
  if (wlCentre(read, rooms, pins, mid)) { rooms.area.fill(0); for (let i = 0; i < N; i++) if (lab[i] && lab[i] <= n) rooms.area[lab[i] - 1]++; }
  return { rooms, issues: wlChecks(shut, rooms, pins, names) };
}
/** The name is the middle of its room (0.15.0, John's rule). It holds only for names placed with the target mark
 *  (mid[i]); every other name is treated as before.
 *  - Rooms that touch over open floor are one space: two names of one open space ("shared"), or two rooms that touch
 *    more widely than an opening may be (6 wall thicknesses) and by at least half the smaller room's size (half the
 *    square root of its area). rooms.floor = [{ pins, centred }] lists these spaces.
 *  - A space is divided again only when all its names carry the mark (0.19.0, John's process of 7 Dec: "the side that
 *    touched its wall is a fixed limit; you don't change it afterwards"):
 *    1. From each name a rectangle grows evenly on all four sides, all names at the same pace. When a side touches
 *       something the opposite side stops too, so the name stays in the middle. A side that touched a wall or a closed
 *       opening is a fixed border and never moves again; a side stopped by the mirror or by another room is not fixed.
 *    2. The sides that are not fixed go on, all rooms at the same pace, each until it touches a wall or a room. A side
 *       moves and stops as a whole.
 *    3. Floor left between two rooms that face each other (straight up/down or left/right): the room whose facing side
 *       is not fixed takes it; both alike: the nearer room.
 *    4. Floor that faces no second room goes to the room with the longest side on it; pieces at least half a wall
 *       thick are settled first, so that a sliver along a wall decides nothing.
 *    Furniture read as wall (a free-standing piece smaller than 6 wall thicknesses in both directions) stops no side.
 *    These names are no longer "shared": their border is no nearest-way guess.
 *    (0.15.0 to 0.18.1 used rectangles with step levels and a half-way line between names instead.)
 *  - A room is one piece: a part that the division cut off from the part holding its name goes to the room of the
 *    same space with which it shares the longest side.
 *  Returns true when a room changed. */
function wlCentre(read, rooms, pins, mid) {
  const { W, H } = read, N = W * H, n = pins.length, lab = rooms.lab, info = rooms.info, t = Math.max(2, read.t), M = n + 2;
  const par = Array.from({ length: n }, (_, i) => i), find = (u) => { while (par[u] !== u) { par[u] = par[par[u]]; u = par[u]; } return u; }, touch = new Map();
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const a = lab[i]; if (!a || a > n || info[a - 1] === "outside") continue;
    for (const j of [x < W - 1 ? i + 1 : -1, y < H - 1 ? i + W : -1]) { if (j < 0) continue; const b = lab[j]; if (b && b <= n && b !== a && info[b - 1] !== "outside") { const k = a < b ? a * M + b : b * M + a; touch.set(k, (touch.get(k) || 0) + 1); } } }
  for (const [k, c] of touch) { const a = (k / M) | 0, b = k % M; if ((info[a - 1] === "shared" && info[b - 1] === "shared") || (c >= 6 * t && c >= 0.5 * Math.sqrt(Math.min(rooms.area[a - 1], rooms.area[b - 1])))) par[find(a - 1)] = find(b - 1); }
  const sets = new Map(), grp = new Int32Array(n).fill(-1), todo = []; rooms.floor = [];
  for (let i = 0; i < n; i++) { const r = find(i); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(i); }
  for (const ids of sets.values()) { if (ids.length < 2) continue; const centred = !!mid && ids.every((i) => mid[i]); rooms.floor.push({ pins: ids, centred }); if (centred) { for (const i of ids) grp[i] = todo.length; todo.push(ids); } }
  if (!todo.length) return false;
  // what stops a side: walls and closed openings, without the furniture (wlBlock)
  const B = wlBlock(read), st = new Int32Array(N);
  // the four steps of the description above, one open space at a time
  let changed = false; const own = new Int32Array(N);
  for (let gi = 0; gi < todo.length; gi++) { const ids = todo[gi], Q = [], byR = new Map(), inG = (i) => { const a = lab[i]; return a === 0 || (a <= n && grp[a - 1] === gi); };
    for (const r of ids) { let sx = Math.max(0, Math.min(W - 1, Math.round(pins[r][0]))), sy = Math.max(0, Math.min(H - 1, Math.round(pins[r][1])));
      if (B[sy * W + sx] || own[sy * W + sx]) { let best = -1, bd = Infinity; for (let d = 1; d < 60 && best < 0; d++) for (let y = Math.max(0, sy - d); y <= Math.min(H - 1, sy + d); y++) for (let x = Math.max(0, sx - d); x <= Math.min(W - 1, sx + d); x++) { const i = y * W + x; if (!B[i] && !own[i] && inG(i)) { const dd = (x - sx) ** 2 + (y - sy) ** 2; if (dd < bd) { bd = dd; best = i; } } } if (best < 0) continue; sx = best % W; sy = (best / W) | 0; }
      own[sy * W + sx] = r + 1; const o = { r, q: [sx, sy, sx, sy], stop: [0, 0, 0, 0], firm: [0, 0, 0, 0] }; Q.push(o); byR.set(r + 1, o); }
    const hard = (i) => B[i] || !inG(i);
    // the strip next to side s (0 top, 1 right, 2 bottom, 3 left): 0 = free, 1 = a room in the way, 2 = a wall in the way
    const look = (o, s) => { const [x0, y0, x1, y1] = o.q, r = o.r; let v = 0; const at = (i) => { if (hard(i)) v = 2; else if (own[i] && own[i] !== r + 1 && !v) v = 1; };
      if (s === 0) { if (y0 === 0) return 2; for (let x = x0; x <= x1; x++) at((y0 - 1) * W + x); } else if (s === 2) { if (y1 === H - 1) return 2; for (let x = x0; x <= x1; x++) at((y1 + 1) * W + x); }
      else if (s === 3) { if (x0 === 0) return 2; for (let y = y0; y <= y1; y++) at(y * W + x0 - 1); } else { if (x1 === W - 1) return 2; for (let y = y0; y <= y1; y++) at(y * W + x1 + 1); } return v; };
    const step = (o, s) => { const q = o.q, v = o.r + 1; if (s === 0) { q[1]--; for (let x = q[0]; x <= q[2]; x++) own[q[1] * W + x] = v; } else if (s === 2) { q[3]++; for (let x = q[0]; x <= q[2]; x++) own[q[3] * W + x] = v; } else if (s === 3) { q[0]--; for (let y = q[1]; y <= q[3]; y++) own[y * W + q[0]] = v; } else { q[2]++; for (let y = q[1]; y <= q[3]; y++) own[y * W + q[2]] = v; } };
    // 1. the sure rectangles, all at the same pace
    for (let moved = true; moved; ) { moved = false; for (const o of Q) for (let s = 0; s < 4; s++) { if (o.stop[s]) continue; const v = look(o, s); if (v) { o.stop[s] = 1; o.firm[s] = v === 2 ? 1 : 0; if (!o.stop[(s + 2) % 4]) o.stop[(s + 2) % 4] = 2; continue; } step(o, s); moved = true; } }
    // 2. the sides that are not fixed go on
    for (let moved = true; moved; ) { moved = false; for (const o of Q) for (let s = 0; s < 4; s++) if (!o.firm[s] && !look(o, s)) { step(o, s); moved = true; } }
    // 3. floor between two rooms that face each other
    { const left = (i) => { const a = lab[i]; return a && a <= n && grp[a - 1] === gi && !own[i]; }, U = new Int32Array(N), D = new Int32Array(N), L = new Int32Array(N), R = new Int32Array(N), du = new Int32Array(N), dd = new Int32Array(N), dl = new Int32Array(N), dr = new Int32Array(N);
      for (let x = 0; x < W; x++) { let last = 0, p = 0; for (let y = 0; y < H; y++) { const i = y * W + x; if (own[i]) { last = own[i]; p = y; } else if (hard(i)) last = 0; else if (last) { U[i] = last; du[i] = y - p; } }
        last = 0; for (let y = H - 1; y >= 0; y--) { const i = y * W + x; if (own[i]) { last = own[i]; p = y; } else if (hard(i)) last = 0; else if (last) { D[i] = last; dd[i] = p - y; } } }
      for (let y = 0; y < H; y++) { let last = 0, p = 0; for (let x = 0; x < W; x++) { const i = y * W + x; if (own[i]) { last = own[i]; p = x; } else if (hard(i)) last = 0; else if (last) { L[i] = last; dl[i] = x - p; } }
        last = 0; for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (own[i]) { last = own[i]; p = x; } else if (hard(i)) last = 0; else if (last) { R[i] = last; dr[i] = p - x; } } }
      const pick = (a, sa, da, b, sb, db) => { if (a === b) return a; const fa = byR.get(a).firm[sa], fb = byR.get(b).firm[sb]; return fa && !fb ? b : fb && !fa ? a : da <= db ? a : b; }, nx = new Int32Array(N);
      for (let i = 0; i < N; i++) { if (!left(i)) continue; const v = U[i] && D[i] && byR.has(U[i]) && byR.has(D[i]), h = L[i] && R[i] && byR.has(L[i]) && byR.has(R[i]);
        if (v && (!h || du[i] + dd[i] <= dl[i] + dr[i])) nx[i] = pick(U[i], 2, du[i], D[i], 0, dd[i]); else if (h) nx[i] = pick(L[i], 1, dl[i], R[i], 3, dr[i]); }
      for (let i = 0; i < N; i++) if (nx[i]) own[i] = nx[i]; }
    // 4. floor that faces no second room: to the room with the longest side on it
    // (first the pieces at least half a wall thick: a sliver one pixel wide along a wall must not decide)
    const lf = new Uint8Array(N); for (let i = 0; i < N; i++) { const a = lab[i]; lf[i] = a && a <= n && grp[a - 1] === gi && !own[i] ? 1 : 0; }
    const rr = Math.max(1, Math.round(0.25 * t)), thick = wlBox(wlBox(lf, W, H, rr, 0), W, H, rr, 1);
    for (let pass = 0; pass < 7; pass++) { const cp = new Int32Array(N), cnt = new Map(), ok = (i) => { const a = lab[i]; return a && a <= n && grp[a - 1] === gi && !own[i] && (pass > 0 || thick[i]); }; let nc = 0, any = false;
      for (let s0 = 0; s0 < N; s0++) { if (!ok(s0) || cp[s0]) continue; let e2 = 0; st[e2++] = s0; cp[s0] = ++nc;
        while (e2) { const i = st[--e2], x = i % W; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1]) { if (j < 0) continue; const b = lab[j]; if (own[j]) { if (b && b <= n && grp[b - 1] === gi) cnt.set(nc * M + own[j], (cnt.get(nc * M + own[j]) || 0) + 1); } else if (ok(j) && !cp[j]) { cp[j] = nc; st[e2++] = j; } } } }
      if (!nc) { if (pass) break; continue; } const to = new Int32Array(nc + 1), ln = new Int32Array(nc + 1); for (const [k, v] of cnt) { const c = (k / M) | 0; if (v > ln[c]) { ln[c] = v; to[c] = k % M; } }
      for (let i = 0; i < N; i++) if (cp[i] && to[cp[i]]) { own[i] = to[cp[i]]; any = true; } if (!any && pass) break; }
    for (let i = 0; i < N; i++) { const a = lab[i]; if (a && a <= n && grp[a - 1] === gi && own[i] && own[i] !== a) { lab[i] = own[i]; changed = true; } } }
  // a room is one piece: a part cut off from the part that holds its name goes to the room of its space with which it
  // shares the longest side
  const comp = new Int32Array(N), at = (p) => Math.min(H - 1, Math.max(0, Math.round(p[1]))) * W + Math.min(W - 1, Math.max(0, Math.round(p[0])));
  for (let pass = 0; changed && pass < 4; pass++) { comp.fill(0); const room = [0], size = [0], main = new Int32Array(n + 1), cnt = new Map(); let nc = 0;
    for (let s0 = 0; s0 < N; s0++) { const a = lab[s0]; if (!a || a > n || grp[a - 1] < 0 || comp[s0]) continue; let e = 0, c = 0; st[e++] = s0; comp[s0] = ++nc; room.push(a);
      while (e) { const i = st[--e], x = i % W; c++; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1]) if (j >= 0 && lab[j] === a && !comp[j]) { comp[j] = nc; st[e++] = j; } }
      size.push(c); }
    for (let c = 1; c <= nc; c++) if (!main[room[c]] || size[c] > size[main[room[c]]]) main[room[c]] = c;
    for (const ids of todo) for (const r of ids) { const q = at(pins[r]); if (lab[q] === r + 1) main[r + 1] = comp[q]; }
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const c = comp[i]; if (!c) continue;
      for (const j of [x < W - 1 ? i + 1 : -1, y < H - 1 ? i + W : -1]) { if (j < 0) continue; const d = comp[j]; if (!d || d === c || room[d] === room[c] || grp[room[d] - 1] !== grp[room[c] - 1]) continue;
        if (main[room[c]] !== c) cnt.set(c * M + room[d], (cnt.get(c * M + room[d]) || 0) + 1); if (main[room[d]] !== d) cnt.set(d * M + room[c], (cnt.get(d * M + room[c]) || 0) + 1); } }
    const to = new Int32Array(nc + 1), len = new Int32Array(nc + 1); for (const [k, v] of cnt) { const c = (k / M) | 0; if (v > len[c]) { len[c] = v; to[c] = k % M; } }
    let moved = false; for (let i = 0; i < N; i++) if (to[comp[i]]) { lab[i] = to[comp[i]]; moved = true; }
    if (!moved) break; }
  for (const ids of todo) for (const i of ids) if (info[i] === "shared") info[i] = null;
  return changed;
}
/** Room shapes (0.12.0; joining rules 0.13.0): every room's area becomes an outline with corners.
 *  A. Outline: the area's biggest piece with its holes filled (furniture read as wall; not a hole in which another
 *     room lies, 0.15.0), opened with a square of one
 *     wall thickness (a room is nowhere thinner than a wall), again its biggest piece; a bump on a wall shallower than
 *     one wall thickness is taken in (0.20.0: the side runs behind an air conditioner); then closed and opened (bumps
 *     from furniture and thin tongues go); its border simplified (tolerance half a wall thickness); edges within about
 *     14° of horizontal or vertical made exactly so, and the corners recomputed.
 *  B. Names that share one open space (rooms.info "shared"): their areas are joined, and the joined outline is cut along
 *     its own edges, continued past every inner corner (where a wall stops) until the line leaves the space. An edge
 *     shorter than one wall thickness is a notch, not a wall end, and is not continued. A piece goes to the name that
 *     sits in it; a piece without a name goes to the name that is nearest to most of it (the rooms' own split of the
 *     space by the nearest way), and if no name is near, to the neighbour with the longest shared side; names in one
 *     piece share it by the nearest way.
 *  Returns { polys: [[[x, y]…] | null per pin] } at the working size. */
function wlShapes(read, rooms, pins) {
  const { W, H, wall } = read, n = pins.length, lab = rooms.lab, t = Math.max(2, read.t), K = Math.max(3, Math.round(t) | 1), EPS = Math.max(2, 0.5 * t), PAD = K + 3;
  // ---- small binary pictures cut out of the plan: { x0, y0, w, h, d }
  const grid = (x0, y0, w, h) => ({ x0, y0, w, h, d: new Uint8Array(w * h) });
  const like = (g) => Object.assign(grid(g.x0, g.y0, g.w, g.h), { own: g.own });
  const any = (g) => { for (let i = 0; i < g.d.length; i++) if (g.d[i]) return true; return false; };
  // the biggest piece (8 neighbours), its holes filled; a hole in which another room or the outside lies is none (0.15.0:
  // furniture read as wall is a hole, a house inside a terrace's rim is not)
  const biggest = (g) => { const { w, h, d } = g, id = new Int32Array(w * h), st = new Int32Array(w * h); let best = 0, bestN = 0, c = 0;
    for (let s = 0; s < w * h; s++) { if (!d[s] || id[s]) continue; c++; let e = 0, m = 0; st[e++] = s; id[s] = c;
      while (e) { const i = st[--e], x = i % w, y = (i / w) | 0; m++;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) { const j = yy * w + xx; if (d[j] && !id[j]) { id[j] = c; st[e++] = j; } } }
      if (m > bestN) { bestN = m; best = c; } }
    const o = like(g); if (!best) return o; for (let i = 0; i < w * h; i++) o.d[i] = id[i] === best ? 1 : 0;
    // holes: what the outside cannot reach (4 neighbours, from the picture's rim)
    const out = new Uint8Array(w * h); let e = 0; const push = (j) => { if (!o.d[j] && !out[j]) { out[j] = 1; st[e++] = j; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    if (g.own) for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j++) { const X = x + g.x0, Y = y + g.y0; if (o.d[j] || X < 0 || Y < 0 || X >= W || Y >= H) continue; const L = lab[Y * W + X]; if (L && !g.own[L]) push(j); }
    while (e) { const i = st[--e], x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * h - w) push(i + w); }
    for (let i = 0; i < w * h; i++) if (!out[i]) o.d[i] = 1; return o; };
  // grow (or shrink) by a k × k square
  const box = (g, k, shrink) => { const { w, h, d } = g, r = k >> 1, a = new Uint8Array(w * h), o = like(g);
    for (let y = 0; y < h; y++) { let c = 0; const b = y * w; for (let x = -r; x < w + r; x++) { const xi = x + r; if (xi < w) c += shrink ? 1 - d[b + xi] : d[b + xi]; const xo = x - r - 1; if (xo >= 0 && xo < w) c -= shrink ? 1 - d[b + xo] : d[b + xo]; if (x >= 0 && x < w) a[b + x] = c ? 1 : 0; } }
    for (let x = 0; x < w; x++) { let c = 0; for (let y = -r; y < h + r; y++) { const yi = y + r; if (yi < h) c += a[yi * w + x]; const yo = y - r - 1; if (yo >= 0 && yo < h) c -= a[yo * w + x]; if (y >= 0 && y < h) o.d[y * w + x] = shrink ? (c ? 0 : 1) : c ? 1 : 0; } }
    return o; };
  // the border of the one piece in g, as a closed chain of pixel positions (Moore tracing)
  const trace = (g) => { const { w, h, d } = g, at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[y * w + x]; let s = -1; for (let i = 0; i < w * h; i++) if (d[i]) { s = i; break; } if (s < 0) return [];
    const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1], sx = s % w, sy = (s / w) | 0, pts = [[sx, sy]]; let x = sx, y = sy, dir = 4, guard = 4 * w * h + 8;
    while (guard-- > 0) { let f = -1; for (let q = 1; q <= 8; q++) { const k = (dir + q) % 8; if (at(x + DX[k], y + DY[k])) { f = k; break; } } if (f < 0) break;
      x += DX[f]; y += DY[f]; dir = (f + 4) % 8; if (x === sx && y === sy) break; pts.push([x, y]); }
    return pts; };
  // fewer points: Douglas-Peucker on the closed chain, split at two far-apart points
  const simplify = (pts, eps) => { const m = pts.length; if (m < 4) return pts; let far = 0, fd = -1; for (let i = 1; i < m; i++) { const dd = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (dd > fd) { fd = dd; far = i; } }
    const keep = new Uint8Array(m + 1), P = (i) => pts[i % m]; keep[0] = keep[far] = keep[m] = 1; const st = [[0, far], [far, m]];
    while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const A = P(a), B = P(b), dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1; let bi = -1, bd = eps;
      for (let i = a + 1; i < b; i++) { const p = P(i), dd = L > 1e-9 && (dx || dy) ? Math.abs((p[0] - A[0]) * dy - (p[1] - A[1]) * dx) / L : Math.hypot(p[0] - A[0], p[1] - A[1]); if (dd > bd) { bd = dd; bi = i; } }
      if (bi >= 0) { keep[bi] = 1; st.push([a, bi], [bi, b]); } }
    const o = []; for (let i = 0; i < m; i++) if (keep[i]) o.push(pts[i]); return o; };
  // nearly horizontal and nearly vertical edges become exactly so; corners where the edges' lines meet
  // 0.15.10: a side that stands for two levels closer than the tolerance (a window recess and the wall face, a notch
  // beside a radiator) goes onto the outer one, toward the wall, not halfway between them. pts = the traced border,
  // g = the area (to tell outside from inside).
  const outerLevel = (h, a, b, c, tol, pts, g) => { if (!pts || !g) return c; const i = h ? 1 : 0, j = 1 - i, lo = Math.min(a[j], b[j]), hi = Math.max(a[j], b[j]), mid = Math.round((lo + hi) / 2);
    const inG = (u, v) => { const x = h ? u : v, y = h ? v : u; return x >= 0 && y >= 0 && x < g.w && y < g.h && g.d[y * g.w + x]; };
    const r = Math.max(2, Math.round(tol)), up = inG(mid, Math.round(c) - r), dn = inG(mid, Math.round(c) + r); if (up === dn) return c;
    const dir = up ? 1 : -1; let best = c;
    for (const p of pts) if (p[j] > lo && p[j] < hi && Math.abs(p[i] - c) <= tol && (p[i] - best) * dir > 0) best = p[i];
    return best; };
  const rectify = (P, tol, pts, g) => { const m = P.length; if (m < 4) return P; const kind = [], c = [];
    for (let k = 0; k < m; k++) { const a = P[k], b = P[(k + 1) % m], dx = b[0] - a[0], dy = b[1] - a[1]; if (Math.abs(dy) <= 0.25 * Math.abs(dx)) { kind.push("H"); c.push(outerLevel(true, a, b, (a[1] + b[1]) / 2, tol, pts, g)); } else if (Math.abs(dx) <= 0.25 * Math.abs(dy)) { kind.push("V"); c.push(outerLevel(false, a, b, (a[0] + b[0]) / 2, tol, pts, g)); } else { kind.push("D"); c.push(0); } }
    const o = [];
    for (let k = 0; k < m; k++) { const k0 = (k + m - 1) % m, A = kind[k0], B = kind[k], v = P[k];
      if (A === "H" && B === "V") o.push([c[k], c[k0]]); else if (A === "V" && B === "H") o.push([c[k0], c[k]]);
      else if (A === "H" && B === "H") { if (Math.abs(c[k0] - c[k]) > tol) o.push([v[0], c[k0]], [v[0], c[k]]); }
      else if (A === "V" && B === "V") { if (Math.abs(c[k0] - c[k]) > tol) o.push([c[k0], v[1]], [c[k], v[1]]); }
      else if (A === "H") o.push([v[0], c[k0]]); else if (B === "H") o.push([v[0], c[k]]); else if (A === "V") o.push([c[k0], v[1]]); else if (B === "V") o.push([c[k], v[1]]); else o.push([v[0], v[1]]); }
    return o.length >= 3 ? o : P; };
  // a bump on a wall that is shallower than one wall thickness is not a wall: the room's side runs behind it (0.20.0;
  // an air conditioner, a radiator, a shelf read in the wall colour). Taken in: wall that lies in a gap between two
  // parts of the room on one line, runs less than one wall thickness across that line, and has the room at one end.
  // 0.15.10: also the room's own floor in that gap (raw = its area before the first smoothing took a strip away).
  const bumps = (g, raw) => { const { w, h, d } = g, o = like(g), isW = (x, y) => { const X = x + g.x0, Y = y + g.y0; return (X >= 0 && Y >= 0 && X < W && Y < H && wall[Y * W + X]) || !!(raw && raw.d[y * w + x]); }; o.d.set(d);
    for (let pass = 0; pass < 2; pass++) { const n1 = pass ? w : h, n2 = pass ? h : w, at = (a, b) => (pass ? b * w + a : a * w + b), c = new Uint8Array(w * h);
      for (let a = 0; a < n1; a++) { let lo = -1, hi = -1; for (let b = 0; b < n2; b++) if (d[at(a, b)]) { if (lo < 0) lo = b; hi = b; } for (let b = lo + 1; b < hi; b++) if (!d[at(a, b)]) c[at(a, b)] = 1; }
      for (let b = 0; b < n2; b++) for (let a = 0; a < n1; ) { if (!c[at(a, b)]) { a++; continue; } let e = a; while (e < n1 && c[at(e, b)]) e++;
        if (e - a < t && ((a > 0 && d[at(a - 1, b)]) || (e < n1 && d[at(e, b)]))) for (let k = a; k < e; k++) if (pass ? isW(k, b) : isW(b, k)) o.d[at(k, b)] = 1; a = e; } }
    return o; };
  // the outline of an area, in g's own coordinates
  const outline = (g) => { let f = biggest(box(box(biggest(g), K, 1), K, 0)); if (!any(f)) f = biggest(g); if (!any(f)) return null; f = bumps(f, g); let s = box(box(box(box(f, K, 0), K, 1), K, 1), K, 0); if (!any(s)) s = f;
    const B = biggest(s), pts = trace(B); if (pts.length < 3) return null; return rectify(simplify(pts, EPS), EPS, pts, B); };
  // a polygon painted into a picture of g's size
  const paint = (P, g) => { const o = like(g), Q = P.map((p) => [Math.round(p[0]), Math.round(p[1])]), m = Q.length;
    for (let y = 0; y < g.h; y++) { const xs = []; for (let k = 0; k < m; k++) { const a = Q[k], b = Q[(k + 1) % m]; if (a[1] === b[1]) continue; if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])); }
      xs.sort((u, v) => u - v); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(g.w - 1, Math.floor(xs[k + 1])); x++) o.d[y * g.w + x] = 1; }
    for (let k = 0; k < m; k++) { const a = Q[k], b = Q[(k + 1) % m], st = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) || 1; for (let s = 0; s <= st; s++) { const x = Math.round(a[0] + ((b[0] - a[0]) * s) / st), y = Math.round(a[1] + ((b[1] - a[1]) * s) / st); if (x >= 0 && y >= 0 && x < g.w && y < g.h) o.d[y * g.w + x] = 1; } }
    return o; };
  // ---- the rooms' areas, cut out
  const bb = Array.from({ length: n }, () => [W, H, -1, -1]);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const a = lab[i]; if (a && a <= n) { const b = bb[a - 1]; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } }
  const cutOut = (ids) => { let x0 = W, y0 = H, x1 = -1, y1 = -1; for (const i of ids) { const b = bb[i]; if (b[2] < 0) continue; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); } if (x1 < 0) return null;
    const g = grid(x0 - PAD, y0 - PAD, x1 - x0 + 1 + 2 * PAD, y1 - y0 + 1 + 2 * PAD), own = new Uint8Array(n + 2); for (const i of ids) own[i + 1] = 1; g.own = own;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (own[lab[y * W + x]]) g.d[(y - g.y0) * g.w + x - g.x0] = 1; return g; };
  const polys = new Array(n).fill(null), place = (P, g) => (P ? P.map((p) => [p[0] + g.x0, p[1] + g.y0]) : null);
  // ---- B: the open spaces shared by several names
  const par = Array.from({ length: n }, (_, i) => i), find = (u) => { while (par[u] !== u) { par[u] = par[par[u]]; u = par[u]; } return u; };
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const a = lab[i]; if (!a || a > n || rooms.info[a - 1] !== "shared") continue;
    for (const j of [x < W - 1 ? i + 1 : -1, y < H - 1 ? i + W : -1]) { if (j < 0) continue; const b = lab[j]; if (b && b <= n && b !== a && rooms.info[b - 1] === "shared") par[find(a - 1)] = find(b - 1); } }
  const groups = new Map(); for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
  const done = new Uint8Array(n);
  for (const ids of groups.values()) { if (ids.length < 2) continue; let g = cutOut(ids); if (!g) continue; g = box(box(g, 3, 0), 3, 1);
    const Q = outline(g); if (!Q) continue; const { w, h } = g, qm = paint(Q, g), ins = box(qm, 3, 1), cuts = new Uint8Array(w * h), m = Q.length;
    let ar = 0; for (let k = 0; k < m; k++) ar += Q[k][0] * Q[(k + 1) % m][1] - Q[(k + 1) % m][0] * Q[k][1]; const sgn = ar > 0 ? 1 : -1;
    for (let k = 0; k < m; k++) { const a = Q[(k + m - 1) % m], v = Q[k], b = Q[(k + 1) % m]; if (((v[0] - a[0]) * (b[1] - v[1]) - (v[1] - a[1]) * (b[0] - v[0])) * sgn >= 0) continue;   // not an inner corner
      for (const from of [a, b]) { let dx = v[0] - from[0], dy = v[1] - from[1]; const L = Math.hypot(dx, dy); if (L < t) continue;   // a notch, not a wall end
         dx /= L; dy /= L; if (Math.min(Math.abs(dx), Math.abs(dy)) > 0.26) continue;
        if (Math.abs(dx) > Math.abs(dy)) { dx = Math.sign(dx); dy = 0; } else { dy = Math.sign(dy); dx = 0; }
        const line = []; let px = Math.round(v[0]) + dx, py = Math.round(v[1]) + dy, len = 0;
        while (px >= 0 && py >= 0 && px < w && py < h && (len < 2 || ins.d[py * w + px])) { line.push(py * w + px); len++; px += dx; py += dy; }
        if (line.length - 2 >= Math.max(4, t)) { cuts[Math.round(v[1]) * w + Math.round(v[0])] = 1;   // the corner too: two pieces must not stay joined through it
          for (const i of line) cuts[i] = 1; for (let e = 0; e < 2 && px >= 0 && py >= 0 && px < w && py < h; e++, px += dx, py += dy) cuts[py * w + px] = 1; } } }
    // the pieces (4 neighbours), the cut lines given to the nearest piece
    const lb = new Int32Array(w * h), que = new Int32Array(w * h); let cn = 0;
    for (let s = 0; s < w * h; s++) { if (!qm.d[s] || cuts[s] || lb[s]) continue; cn++; let e = 0; que[e++] = s; lb[s] = cn;
      while (e) { const i = que[--e], x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * h - w ? i + w : -1]) if (j >= 0 && qm.d[j] && !cuts[j] && !lb[j]) { lb[j] = cn; que[e++] = j; } } }
    { let hh = 0, e = 0; for (let i = 0; i < w * h; i++) if (lb[i]) que[e++] = i; while (hh < e) { const i = que[hh++], x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * h - w ? i + w : -1]) if (j >= 0 && qm.d[j] && !lb[j]) { lb[j] = lb[i]; que[e++] = j; } } }
    const cnt = new Map(), add = (u, v) => { if (!cnt.has(u)) cnt.set(u, new Map()); cnt.get(u).set(v, (cnt.get(u).get(v) || 0) + 1); };
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const a = lb[i]; if (!a) continue;
      if (x < w - 1 && lb[i + 1] && lb[i + 1] !== a) { add(a, lb[i + 1]); add(lb[i + 1], a); } if (y < h - 1 && lb[i + w] && lb[i + w] !== a) { add(a, lb[i + w]); add(lb[i + w], a); } }
    // names to pieces
    const names = new Map(), local = (i) => [Math.round(pins[i][0]) - g.x0, Math.round(pins[i][1]) - g.y0];
    for (const i of ids) { const [x, y] = local(i); let c = x >= 0 && y >= 0 && x < w && y < h ? lb[y * w + x] : 0;
      if (!c) { let bd = Infinity; for (let j = 0; j < w * h; j++) if (lb[j]) { const dd = ((j % w) - x) ** 2 + (((j / w) | 0) - y) ** 2; if (dd < bd) { bd = dd; c = lb[j]; } } }
      if (c) { if (!names.has(c)) names.set(c, []); names.get(c).push(i); } }
    // a piece without a name goes to the name that is nearest to most of it (the rooms' own split by the nearest way)
    const of = new Int32Array(cn + 1), pieceOf = new Map(), votes = new Array(cn + 1).fill(null); for (const [c, list] of names) { of[c] = c; for (const i of list) pieceOf.set(i + 1, c); }
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const c = lb[i], X = x + g.x0, Y = y + g.y0; if (!c || of[c] || X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const a = lab[Y * W + X]; if (pieceOf.has(a)) { const v = votes[c] || (votes[c] = new Map()); v.set(a, (v.get(a) || 0) + 1); } }
    for (let c = 1; c <= cn; c++) { if (of[c] || !votes[c]) continue; let ba = 0, bn = 0; for (const [a, k] of votes[c]) if (k > bn) { bn = k; ba = a; } of[c] = pieceOf.get(ba); }
    // no name near: the neighbour with the longest shared side
    for (;;) { let bu = 0, bt = 0, bs = 0; for (let c = 1; c <= cn; c++) { if (of[c]) continue; for (const [v, k] of cnt.get(c) || []) if (of[v] && k > bs) { bs = k; bu = c; bt = of[v]; } } if (!bu) break; of[bu] = bt; }
    for (const [c, list] of names) { const part = new Int32Array(w * h);
      if (list.length === 1) { for (let i = 0; i < w * h; i++) if (lb[i] && of[lb[i]] === c) part[i] = list[0] + 1; }
      else { let hh = 0, e = 0; for (const i of list) { const [x, y] = local(i); for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) { const j = yy * w + xx; if (xx >= 0 && yy >= 0 && xx < w && yy < h && lb[j] && of[lb[j]] === c && !part[j]) { part[j] = i + 1; que[e++] = j; } } }
        while (hh < e) { const i = que[hh++], x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * h - w ? i + w : -1]) if (j >= 0 && lb[j] && of[lb[j]] === c && !part[j]) { part[j] = part[i]; que[e++] = j; } } }
      for (const i of list) { const gi = like(g); for (let j = 0; j < w * h; j++) gi.d[j] = part[j] === i + 1 ? 1 : 0; polys[i] = place(outline(gi), g); done[i] = 1; } }
    for (const i of ids) done[i] = 1; }
  // ---- A: every other room's own outline
  for (let i = 0; i < n; i++) { if (done[i]) continue; const g = cutOut([i]); polys[i] = g ? place(outline(g), g) : null; }
  return { polys };
}

/** Walls, rooms, checks and shapes in one go. With names on the plan, the names can overrule the first wall colour
 *  (0.12.0): when at least half of the names find no room ("none" or "outside") with it, the next two colours are
 *  tried and the one with the fewest failed names is kept. A single stray flag never triggers it, and a colour tapped
 *  by the user is never overruled. The rooms stop at the wall line (wlRoomsShut, 0.13.0). pinsPct = [[x %, y %]…];
 *  names = their texts; mid = [true per name placed with the target mark] (0.15.0).
 *  Returns { read, rooms, issues, shapes, pts }; read.auto = { took (1…3), failed: [per colour tried], n }. */
function wlFind(pix, picks, pinsPct, names, mid) {
  const n = pinsPct.length, bad = (c) => c.issues.filter((q) => q.kind !== "shared").length;
  const run = (pk) => { const read = wlReadPicture(pix, pk), pts = pinsPct.map((p) => [(p[0] / 100) * read.W, (p[1] / 100) * read.H]), f = n ? wlRoomsShut(read, pts, names, mid) : { rooms: null, issues: [] }; if (!n) read.open = wlOpenings(read); return { read, pts, rooms: f.rooms, issues: f.issues }; };
  let best = run(picks);
  if (n && !best.read.picked && bad(best) * 2 >= n) { const r0 = best.read, failed = [bad(best)]; let took = 1;
    for (let j = 1; j < 3 && j < r0.order.length; j++) { const k = r0.order[j]; let i = 0; while (i < r0.lb.length && r0.lb[i] !== k) i++; if (i >= r0.lb.length) { failed.push(null); continue; }
      const c = run([[((i % r0.W) + 0.5) * (pix.W / r0.W), (((i / r0.W) | 0) + 0.5) * (pix.H / r0.H)]]); failed.push(bad(c)); if (bad(c) < bad(best)) { best = c; took = j + 1; } }
    best.read.picked = false; best.read.auto = { took, failed, n }; }
  best.shapes = best.rooms ? wlShapes(best.read, best.rooms, best.pts) : null;
  return best;
}
/** What stops a room's side over open floor, and a help line of the target mark: the walls and the closed openings,
 *  without furniture read as wall (a free-standing piece smaller than 6 wall thicknesses in both directions).
 *  Made once per reading. */
function wlBlock(read) {
  if (read.block) return read.block;
  const { W, H, wall } = read, N = W * H, V = read.open || (read.open = wlOpenings(read)), F = 6 * Math.max(2, read.t);
  const B = new Uint8Array(N), seen = new Uint8Array(N), st = new Int32Array(N);
  for (let i = 0; i < N; i++) B[i] = wall[i] | V[i];
  for (let s0 = 0; s0 < N; s0++) { if (!B[s0] || seen[s0]) continue; const comp = []; let e = 0, x0 = W, y0 = H, x1 = 0, y1 = 0; st[e++] = s0; seen[s0] = 1;
    while (e) { const i = st[--e], x = i % W, y = (i / W) | 0; comp.push(i); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) { const j = yy * W + xx; if (B[j] && !seen[j]) { seen[j] = 1; st[e++] = j; } } }
    if (x1 - x0 + 1 < F && y1 - y0 + 1 < F) for (const i of comp) B[i] = 0; }
  return (read.block = B);
}
/** Grows (dil) or shrinks a mask (a Uint8Array of W × H) by a square of 2 r + 1; outside the picture nothing is assumed. */
function wlBox(m, W, H, r, dil) {
  const N = W * H, a = new Uint8Array(N), o = new Uint8Array(N), run = new Int32Array(Math.max(W, H) + 1);
  for (let y = 0; y < H; y++) { run[0] = 0; for (let x = 0; x < W; x++) run[x + 1] = run[x] + m[y * W + x];
    for (let x = 0; x < W; x++) { const l = Math.max(0, x - r), h = Math.min(W - 1, x + r), c = run[h + 1] - run[l]; a[y * W + x] = dil ? (c > 0 ? 1 : 0) : c === h - l + 1 ? 1 : 0; } }
  for (let x = 0; x < W; x++) { run[0] = 0; for (let y = 0; y < H; y++) run[y + 1] = run[y] + a[y * W + x];
    for (let y = 0; y < H; y++) { const l = Math.max(0, y - r), h = Math.min(H - 1, y + r), c = run[h + 1] - run[l]; o[y * W + x] = dil ? (c > 0 ? 1 : 0) : c === h - l + 1 ? 1 : 0; } }
  return o;
}
/* WL-PURE-END */

/** ---- 0.15.9: what the light needs from the reading. wlFill, wlDist, wlClean and wlLinks come from the engine's
 *  test tool, unchanged but for wlLinks, which also returns every place of a connection (at) and a closed gap's
 *  thickness (th). A mask is a Uint8Array of W × H.
 *  wlFill: the pixels whose centre lies inside a polygon (even-odd), set to 1; returns the box [x0, y0, x1, y1].
 *  wlDist: for every pixel of a mask, the distance to the nearest pixel that is not in it.
 *  wlClean: the walls cleaned by the rooms. Everything in the wall colour that lies inside a room, more than a quarter
 *    of a wall thickness from the room's edge, is taken out (a table, a bench, a rug), and brought back when it is wall
 *    after all: it stands between two spaces, or meets the wall that is left at two places, or lies along the wall.
 *    polys = one outline per room in pixels of the reading (or null). Returns { wall, out, pieces, back }.
 *  wlLinks: doors and open floor between rooms. Two rooms are joined by a closed gap of the walls that has the two
 *    rooms beside it, or where their areas touch along at least one wall thickness (a touch of up to 6 wall thicknesses
 *    must end at a wall or a closed gap on both sides). More than 6 wall thicknesses of touch in all = open floor,
 *    otherwise a door. Returns [{ a, b (room numbers from 0), kind: "door" | "open" | "outside", x, y, len, hz, ev,
 *    at: [{ ev: "touch" | "gap", x, y, len, hz, th }…] }]. */
function wlFill(poly, W, H, out) {
  let ya = Infinity, yb = -Infinity, xa = Infinity, xb = -Infinity; for (const p of poly) { ya = Math.min(ya, p[1]); yb = Math.max(yb, p[1]); xa = Math.min(xa, p[0]); xb = Math.max(xb, p[0]); }
  const n = poly.length, y0 = Math.max(0, Math.floor(ya)), y1 = Math.min(H - 1, Math.ceil(yb)), xs = [];
  for (let y = y0; y <= y1; y++) { const yc = y + 0.5; xs.length = 0;
    for (let k = 0; k < n; k++) { const a = poly[k], b = poly[(k + 1) % n]; if ((a[1] <= yc) !== (b[1] <= yc)) xs.push(a[0] + ((yc - a[1]) * (b[0] - a[0])) / (b[1] - a[1])); }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(W - 1, Math.floor(xs[k + 1] - 0.5)); x++) out[y * W + x] = 1; }
  return [Math.max(0, Math.floor(xa)), y0, Math.min(W - 1, Math.ceil(xb)), y1];
}
function wlDist(m, W, H) {
  const N = W * H, d = new Float32Array(N), D = Math.SQRT2;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { if (!m[i]) continue; let v = x > 0 ? d[i - 1] + 1 : 1;
    if (y > 0) { v = Math.min(v, d[i - W] + 1); if (x > 0) v = Math.min(v, d[i - W - 1] + D); if (x < W - 1) v = Math.min(v, d[i - W + 1] + D); } else v = 1;
    d[i] = v; }
  for (let y = H - 1, i = N - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--, i--) { if (!m[i]) continue; let v = Math.min(d[i], x < W - 1 ? d[i + 1] + 1 : 1);
    if (y < H - 1) { v = Math.min(v, d[i + W] + 1); if (x < W - 1) v = Math.min(v, d[i + W + 1] + D); if (x > 0) v = Math.min(v, d[i + W - 1] + D); } else v = Math.min(v, 1);
    d[i] = v; }
  return d;
}
function wlClean(read, polys) {
  const { W, H, wall } = read, N = W * H, t = Math.max(2, read.t), V = read.open || (read.open = wlOpenings(read)), env = read.env, deep = Math.max(1, Math.round(0.25 * t));
  const D = new Float32Array(N), out = new Uint8Array(N), res = wall.slice(), pieces = []; let any = false;
  for (const P of polys || []) { if (!P || P.length < 3) continue; any = true;
    const m = new Uint8Array(N), bb = wlFill(P, W, H, m), w = bb[2] - bb[0] + 1, h = bb[3] - bb[1] + 1; if (w < 1 || h < 1) continue;
    const loc = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) loc[y * w + x] = m[(y + bb[1]) * W + x + bb[0]];
    const d = wlDist(loc, w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y + bb[1]) * W + x + bb[0]; if (d[y * w + x] > D[i]) D[i] = d[y * w + x]; } }
  if (!any) return { wall: res, out, pieces, back: 0 };
  const base = wall.slice(); for (let i = 0; i < N; i++) if (wall[i] && D[i] > deep) { out[i] = 1; base[i] = 0; res[i] = 0; }
  const seen = new Uint8Array(N), stack = new Int32Array(N), pad = Math.floor(3 * t) + 3, lim = Math.max(3, 0.5 * t), least = Math.max(9, 0.09 * t * t); let back = 0;
  for (let s = 0; s < N; s++) { if (!out[s] || seen[s]) continue;
    const comp = []; let e = 0, bx0 = W, by0 = H, bx1 = 0, by1 = 0; stack[e++] = s; seen[s] = 1;
    while (e) { const i = stack[--e], x = i % W, y = (i / W) | 0; comp.push(i); if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (out[j] && !seen[j]) { seen[j] = 1; stack[e++] = j; } } }
    if (comp.length < least) continue;
    const x0 = Math.max(0, bx0 - pad), y0 = Math.max(0, by0 - pad), x1 = Math.min(W - 1, bx1 + pad), y1 = Math.min(H - 1, by1 + pad), w = x1 - x0 + 3, h = y1 - y0 + 3, n = w * h;   // one free pixel all around
    const g = (j) => { const x = (j % w) - 1 + x0, y = ((j / w) | 0) - 1 + y0; return x < x0 || y < y0 || x > x1 || y > y1 ? -1 : y * W + x; };
    const P = new Uint8Array(n); let depth = 0; for (const i of comp) { P[((i / W | 0) - y0 + 1) * w + (i % W) - x0 + 1] = 1; if (D[i] > depth) depth = D[i]; }
    // the piece with its holes filled: what cannot be reached from the edge of the window without crossing it
    const F = new Uint8Array(n).fill(1), q = new Int32Array(n); let qe = 0; F[0] = 0; q[qe++] = 0;
    while (qe) { const j = q[--qe], x = j % w, y = (j / w) | 0; for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1]) if (k >= 0 && F[k] && !P[k]) { F[k] = 0; q[qe++] = k; } }
    const ring = new Uint8Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; if (F[j]) continue; let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && F[yy * w + xx]) { near = true; break; } } ring[j] = near ? 1 : 0; }
    // it stands between two spaces
    const fl = new Int32Array(n), size = [0], touch = [0]; let nf = 0;
    const free = (j) => { if (F[j]) return false; const i = g(j); return i >= 0 && !wall[i] && !V[i] && !(env && env[i]); };
    for (let a = 0; a < n; a++) { if (fl[a] || !free(a)) continue; nf++; size.push(0); touch.push(0); qe = 0; q[qe++] = a; fl[a] = nf;
      while (qe) { const j = q[--qe], x = j % w, y = (j / w) | 0; size[nf]++; if (ring[j]) touch[nf]++; for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1]) if (k >= 0 && !fl[k] && free(k)) { fl[k] = nf; q[qe++] = k; } } }
    let spaces = 0; for (let k = 1; k <= nf; k++) if (touch[k] >= lim && size[k] >= t * t) spaces++;
    // it meets the wall that is left at two separate places
    const cl = new Uint8Array(n); let places = 0; const con = (j) => { if (!ring[j]) return false; const i = g(j); return i >= 0 && base[i] === 1; };
    for (let a = 0; a < n; a++) { if (cl[a] || !con(a)) continue; let c = 0; qe = 0; q[qe++] = a; cl[a] = 1;
      while (qe) { const j = q[--qe], x = j % w, y = (j / w) | 0; c++; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const k = yy * w + xx; if (!cl[k] && con(k)) { cl[k] = 1; q[qe++] = k; } } }
      if (c >= lim) places++; }
    // it lies along the wall
    let onwall = 0; for (const i of comp) { const x = i % W, y = (i / W) | 0; let hit = false;
      for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && base[yy * W + xx]) { hit = true; break; } } if (hit) onwall++; }
    const dp = wlDist(P, w, h); let thick = 0; for (let j = 0; j < n; j++) if (dp[j] > thick) thick = dp[j]; thick *= 2;
    const slim = thick <= 2.5 * t, why = !slim ? null : spaces >= 2 ? "between" : places >= 2 ? "joins" : onwall > 0 && depth <= onwall ? "along" : null;
    pieces.push({ x: bx0, y: by0, w: bx1 - bx0 + 1, h: by1 - by0 + 1, area: comp.length, thick: Math.round(thick), back: !!why, why });
    if (why) { back++; for (const i of comp) { res[i] = 1; out[i] = 0; } } }
  return { wall: res, out, pieces, back };
}
function wlLinks(read, rooms) {
  const { W, H, wall } = read, N = W * H, t = Math.max(2, read.t), n = rooms.n, lab = rooms.lab, info = rooms.info, V = read.open || (read.open = wlOpenings(read)), found = new Map(), env = read.env;
  const add = (a, b, ev, x, y, len, hz, th) => { const k = a < b ? a * 1000 + b : b * 1000 + a; if (!found.has(k)) found.set(k, []); found.get(k).push({ ev, x, y, len, hz, th: th || 0 }); };
  const stack = new Int32Array(N);
  // where two rooms touch
  const wv = new Uint8Array(N); for (let i = 0; i < N; i++) wv[i] = wall[i] | V[i];
  const blocked = wlBox(wv, W, H, Math.max(2, Math.round(0.5 * t)), true), code = new Map();
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const a = lab[i]; if (!a || a > n) continue;
    for (const j of [y < H - 1 ? i + W : -1, x < W - 1 ? i + 1 : -1]) { if (j < 0) continue; const c = lab[j]; if (!c || c > n || c === a) continue; const k = a < c ? a * 1000 + c : c * 1000 + a; if (!code.has(k)) code.set(k, []); const L = code.get(k); if (L[L.length - 1] !== i) L.push(i); } }
  for (const [k, list] of code) {
    let x0 = W, y0 = H, x1 = 0, y1 = 0; for (const i of list) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1); const w = x1 - x0 + 1, h = y1 - y0 + 1, m = new Uint8Array(w * h), seen = new Uint8Array(w * h);
    for (const i of list) { const x = (i % W) - x0, y = ((i / W) | 0) - y0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) m[yy * w + xx] = 1; } }
    for (let s = 0; s < w * h; s++) { if (!m[s] || seen[s]) continue; const comp = []; let e = 0, ax = w, ay = h, bx = 0, by = 0, sx = 0, sy = 0; stack[e++] = s; seen[s] = 1;
      while (e) { const j = stack[--e], x = j % w, y = (j / w) | 0; comp.push(j); sx += x; sy += y; if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (m[q] && !seen[q]) { seen[q] = 1; stack[e++] = q; } } }
      const cw = bx - ax + 1, ch = by - ay + 1, len = Math.max(cw, ch) - 2, hz = cw >= ch; if (len < t) continue;
      if (len <= 6 * t) { let lo = -1, hi = -1, lv = Infinity, hv = -Infinity; comp.sort((p, q) => p - q);
        for (const j of comp) { const v = hz ? j % w : (j / w) | 0; if (v < lv) { lv = v; lo = j; } if (v > hv) { hv = v; hi = j; } }
        const G = (j) => ((j / w | 0) + y0) * W + (j % w) + x0; if (!blocked[G(lo)] || !blocked[G(hi)]) continue; }
      add((k / 1000 | 0) - 1, (k % 1000) - 1, "touch", sx / comp.length + x0, sy / comp.length + y0, len, hz); } }
  // closed gaps with a room on each side
  let gap = new Uint8Array(N); for (let i = 0; i < N; i++) gap[i] = V[i] && !wall[i] ? 1 : 0;
  gap = wlBox(wlBox(gap, W, H, 1, false), W, H, 1, true); const kr = (Math.max(3, Math.round(0.5 * t)) | 1) >> 1; gap = wlBox(wlBox(gap, W, H, kr, true), W, H, kr, false);
  const gl = new Int32Array(N), cnt = new Map(); let id = 0;
  for (let s = 0; s < N; s++) { if (!gap[s] || gl[s]) continue; id++; const comp = []; let e = 0, ax = W, ay = H, bx = 0, by = 0, sx = 0, sy = 0; stack[e++] = s; gl[s] = id;
    while (e) { const i = stack[--e], x = i % W, y = (i / W) | 0; comp.push(i); sx += x; sy += y; if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (gap[j] && !gl[j]) { gl[j] = id; stack[e++] = j; } } }
    const cw = bx - ax + 1, ch = by - ay + 1, len = Math.max(cw, ch), thick = Math.min(cw, ch); if (thick < Math.max(3, 0.25 * t) || len < t) continue;
    cnt.clear(); for (let y = Math.max(0, ay - 3); y <= Math.min(H - 1, by + 3); y++) for (let x = Math.max(0, ax - 3); x <= Math.min(W - 1, bx + 3); x++) { const i = y * W + x; if (gl[i] === id || wall[i] || V[i]) continue; const v = lab[i]; if (!v || v > n) continue; let near = false;
      for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && gl[yy * W + xx] === id) { near = true; break; } } if (near) cnt.set(v, (cnt.get(v) || 0) + 1); }
    // 0.15.10: a side counts only with real floor beside the gap (thick floor within half a wall thickness and a little
    // more of it): a room's area that runs along a thin line (a sill drawn inside the outer wall) is no side of a door.
    { const R = Math.max(4, Math.round(0.5 * t) + 3), bx0 = Math.max(0, ax - R), by0 = Math.max(0, ay - R), bx1 = Math.min(W - 1, bx + R), by1 = Math.min(H - 1, by + R), bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
      const dd = new Int16Array(bw * bh).fill(-1), q = []; for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) if (gl[y * W + x] === id) { dd[(y - by0) * bw + x - bx0] = 0; q.push((y - by0) * bw + x - bx0); }
      for (let h = 0; h < q.length; h++) { const j = q[h], x = j % bw, y = (j / bw) | 0, dv = dd[j]; if (dv >= R) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue; const k = yy * bw + xx; if (dd[k] >= 0) continue; const gi = (yy + by0) * W + xx + bx0; if (wall[gi] || V[gi]) continue; dd[k] = dv + 1; q.push(k); } }
      // thick floor: a square of half a wall thickness around the pixel is all that room's floor
      const k = Math.max(2, Math.round(0.25 * t)), thick = (v, x, y) => { for (let yy = y - k; yy <= y + k; yy++) for (let xx = x - k; xx <= x + k; xx++) { if (xx < 0 || yy < 0 || xx >= W || yy >= H || lab[yy * W + xx] !== v) return false; } return true; };
      const deep = new Map(); for (let j = 0; j < dd.length; j++) if (dd[j] > 0) { const x = (j % bw) + bx0, y = ((j / bw) | 0) + by0, v = lab[y * W + x]; if (v && v <= n && cnt.has(v) && thick(v, x, y)) deep.set(v, (deep.get(v) || 0) + 1); }
      for (const v of [...cnt.keys()]) if ((deep.get(v) || 0) < Math.max(2, 0.25 * t)) cnt.delete(v); }
    const two = [...cnt].filter((q) => q[1] >= Math.max(2, 0.25 * t)).sort((p, q) => q[1] - p[1] || p[0] - q[0]).slice(0, 2);
    // 0.15.10 (rule A): a gap in the outer wall (a window, an outside door) never joins two rooms inside the house: a
    // room's floor can run along a thin line inside the outer wall and show up beside a window that is not its own.
    // It may still join a room outside (a terrace, a balcony) to one inside.
    let outer = false; if (env) for (const i of comp) { const x = i % W, y = (i / W) | 0; for (let dy = -2; dy <= 2 && !outer; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && env[yy * W + xx]) { outer = true; break; } } if (outer) break; }
    if (two.length === 2 && !(outer && info[two[0][0] - 1] !== "outside" && info[two[1][0] - 1] !== "outside")) add(two[0][0] - 1, two[1][0] - 1, "gap", sx / comp.length, sy / comp.length, len, cw >= ch, thick); }
  const out = [];
  for (const [k, pl] of found) { const a = (k / 1000 | 0), b = k % 1000; let tot = 0; for (const p of pl) if (p.ev === "touch") tot += p.len; const big = pl.reduce((p, q) => (q.len > p.len ? q : p));
    out.push({ a, b, kind: info[a] === "outside" || info[b] === "outside" ? "outside" : tot / t > 6 ? "open" : "door", x: big.x, y: big.y, len: big.len, hz: big.hz, ev: big.ev, at: pl }); }
  return out.sort((p, q) => p.a - q.a || p.b - q.b);
}
/** The same border line for two rooms of one open space (0.15.9). Every room's outline is traced and straightened on
 *  its own, so where two rooms share open floor their facing sides end a hair apart. For every pair in pairs ([i, j]:
 *  rooms with open floor between them) two sides that face each other (parallel within about 3°, no more than tol
 *  apart, beside each other for at least tol) are put on one line: a side that lies wholly beside the other moves onto
 *  the other's line, otherwise both move onto the line between them. Only the outlines change; how rooms are found is
 *  untouched. polys in pixels of the reading, changed in place. Returns how many pairs of sides met. */
function wlMeet(polys, pairs, tol) {
  let met = 0;
  for (const [i, j] of pairs) { const A = polys[i], B = polys[j]; if (!A || !B) continue;
    for (let p = 0; p < A.length; p++) for (let q = 0; q < B.length; q++) { const a0 = A[p], a1 = A[(p + 1) % A.length], b0 = B[q], b1 = B[(q + 1) % B.length];
      const ux = a1[0] - a0[0], uy = a1[1] - a0[1], la = Math.hypot(ux, uy), vx = b1[0] - b0[0], vy = b1[1] - b0[1], lb = Math.hypot(vx, vy); if (la < tol || lb < tol) continue;
      const dx = ux / la, dy = uy / la, nx = -dy, ny = dx; if (Math.abs(dx * vy - dy * vx) / lb > 0.05) continue;
      const d0 = (b0[0] - a0[0]) * nx + (b0[1] - a0[1]) * ny, d1 = (b1[0] - a0[0]) * nx + (b1[1] - a0[1]) * ny; if (Math.abs(d0) > tol || Math.abs(d1) > tol) continue;
      const s0 = (b0[0] - a0[0]) * dx + (b0[1] - a0[1]) * dy, s1 = (b1[0] - a0[0]) * dx + (b1[1] - a0[1]) * dy, lo = Math.min(s0, s1), hi = Math.max(s0, s1); if (Math.min(hi, la) - Math.max(lo, 0) < tol) continue;
      const d = (d0 + d1) / 2, slack = 0.5 * tol, bInA = lo >= -slack && hi <= la + slack, aInB = lo <= slack && hi >= la - slack, m = bInA && !aInB ? 0 : aInB && !bInA ? d : d / 2;
      a0[0] += nx * m; a0[1] += ny * m; a1[0] += nx * m; a1[1] += ny * m;
      b0[0] += nx * (m - d0); b0[1] += ny * (m - d0); b1[0] += nx * (m - d1); b1[1] += ny * (m - d1); met++; } }
  return met;
}
/** A mask as a short text, to keep the walls with a plan (0.15.9): made smaller to at most maxW across (a block is
 *  wall when any of its pixels is, so walls stay closed), then the lengths of its runs, the first one of 0s, one byte
 *  each (255 = the run goes on in the next byte), in base64. wlUnpack gives the smaller mask back. */
function wlPack(m, W, H, maxW) {
  const f = Math.max(1, Math.ceil(W / maxW)), w = Math.ceil(W / f), h = Math.ceil(H / f), o = new Uint8Array(w * h), bytes = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) o[((y / f) | 0) * w + ((x / f) | 0)] = 1;
  const put = (n) => { while (n >= 255) { bytes.push(255); n -= 255; } bytes.push(n); };
  let cur = 0, run = 0; for (let i = 0; i < o.length; i++) { if (o[i] === cur) run++; else { put(run); cur = o[i]; run = 1; } } put(run);
  let s = ""; for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode.apply(null, bytes.slice(i, i + 4096));
  return { w, h, d: btoa(s) };
}
function wlUnpack(p) {
  const o = new Uint8Array(p.w * p.h), s = atob(p.d); let i = 0, cur = 0, n = 0;
  for (let k = 0; k < s.length; k++) { const b = s.charCodeAt(k); n += b; if (b === 255) continue; if (cur) o.fill(1, i, i + n); i += n; n = 0; cur ^= 1; }
  return o;
}

