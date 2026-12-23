/* 0.15.20 (build B): the one drawing of an opening, shared by the Floorplan Editor and the dashboard card (joined into
 * both bundles by tools/build.mjs). Design: claude/DESIGN-DF-OPENINGS-LOOK-V1.md; decisions: NOTE-DF-DOORS-DECISIONS. */
/* 0.15.17 (openings design v1, claude/DESIGN-DF-OPENINGS-LOOK-V1.md): the one drawing of an opening, used by the plan
 * in the Editor, the opening's card (its preview and the pickers), the Legend and the guide; the dashboard card follows
 * in the next build. Everything in local px: x runs 0 → L along the opening, y = 0 is the middle of the wall, the wall
 * is -T/2 … T/2; +y is the side of the opening's first room (a). Decisions: John 11 Dec (NOTE-DF-DOORS-DECISIONS 5-12).
 * spec = { L, T, k: door | window | garage | gate | passage, mo: hinged | sliding | tilt | up | swing, pn: 1 | 2,
 *   mt: solid | glass, sh: { t: roller | sliding | hinged, n: 1 | 2 } | null, into: 1 | -1 (the side a door opens
 *   into), h: 1 | 2 (hinge end), out: 1 | -1 (the outside, for a shutter), flip (true: the left part is at x = L, seen
 *   from the room), cv: { t: curtain | roller, n: 1 | 2, lt: dark | light } | null (inside, O-21),
 *   st: { open: [p0, p1], shut: [% open of shutter 1, 2], cov: [% open of the inside parts], lock, unk, quiet },
 *   mask: { fill, cap } | null, arc, pct, nums, arrows (false: no sliding arrows, the dashboard) } */
/** SH-1 (John 12 Dec 03:50): the open part of a roller shutter, Home Assistant's cover blue as a soft diagonal (lighter top
 *  left, darker bottom right, from HA's control), defined with each drawing that uses it (same id, same look). */
// AG-1 (John 12 Dec 14:04): a soft red glow around a door, window or shutter that is an alert
const OP_AGLOW = '<defs><filter id="dfAGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter></defs>';
const OP_BOXO = '<defs><linearGradient id="dfBoxO" x1="0" y1="0" x2="1" y2="1"><stop class="dfbo0" offset="0" stop-color="#dcefff"/><stop class="dfbo1" offset="1" stop-color="#a9d3f5"/></linearGradient></defs>';
const OPC = {
  wood: "#a6825b", woodE: "#7d5f40", glass: "#e3ecf0", glassE: "#6c7d87", open: "#8ccbe8", openE: "#4fc3f7", // C-5: "open" is the old bars' blue, one colour on the card
  // SH-1: boxO = a roller shutter's open part, a soft diagonal (OP_BOXO): light blue by day, HA's dark blue in the card's evening look (John 12 Dec 11:39)
  hinge: "#5b6368", slat: "#7c858b", boxF: "#e6e8e8", boxO: "url(#dfBoxO)", boxE: "#aab2b6", head: "#5d666b", quiet: "#bdb5a8", quietE: "#a39b8e",
  unk: "#7d858a", gate: "#5b6368", track: "#c9c2b6", pass: "#4f7fe0", num: "#3b4a6b", alert: "#e0453a",
};

/** The drawing of one opening as SVG elements (no <svg>), in local px. */
function opDraw(sp) {
  const SZ = sp.sz || {}, L = sp.L, T = sp.T, st = sp.st || {}, out = [], into = sp.into || 1, h = sp.h === 2 ? 2 : 1;
  const open = st.open || [], unk = !!st.unk, quiet = !!st.quiet && !unk;
  // MV-1: how far each part is open, 0…1 (st.of while it moves; else from open / closed)
  const fo = (j) => (st.of ? Math.max(0, Math.min(1, +st.of[j] || 0)) : open[j] ? 1 : 0);
  // 0.15.20 (O-14, decision 10 as of 11 Dec 12:11): every part keeps its own colours, open or closed; "open" is shown by
  // its place and by the clear part of the opening, coloured (below)
  const glass = sp.mt === "glass";
  const fill = () => (unk ? "none" : quiet ? OPC.quiet : glass || sp.k === "window" ? OPC.glass : OPC.wood);
  const edge = () => (unk ? OPC.unk : quiet ? OPC.quietE : glass || sp.k === "window" ? OPC.glassE : OPC.woodE);
  // O-8: text and icons stay upright whatever way the drawing turns
  const up = (x, y) => (sp.rot ? ` transform="rotate(${r1(-sp.rot)} ${r1(x)} ${r1(y)})"` : "");
  // O-7: an arrow for the way a sliding pane moves, beside it on the room's side
  const arrow = (x0, x1, y) => {
    const d = x1 > x0 ? 1 : -1, hd = Math.max(2.5, Math.abs(x1 - x0) * 0.18);
    return `<path d="M${r1(x0)} ${r1(y)}H${r1(x1)}M${r1(x1 - d * hd)} ${r1(y - hd * 0.7)}L${r1(x1)} ${r1(y)}L${r1(x1 - d * hd)} ${r1(y + hd * 0.7)}" fill="none" stroke="${OPC.hinge}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`;
  };
  const dash = unk ? ' stroke-dasharray="3 2"' : "";
  const r1 = (v) => +v.toFixed(2);
  // a leaf / sash / pane: from (x, y), turned by ang (deg, clockwise), len long
  const leaf = (x, y, len, ang, o, th = SZ.leaf ?? Math.max(3, T * 0.28)) => `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(ang)})"><rect x="0" y="${r1(-th / 2)}" width="${r1(len)}" height="${r1(th)}" rx="1.2" fill="${fill(o)}" stroke="${edge(o)}" stroke-width="1"${dash}/></g>`;
  const dot = (x, y, r = SZ.dot ?? Math.max(2, T * 0.18), c = OPC.hinge) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${c}"/>`;
  const arcPts = (hx, len, sgn, toX) => {
    // a quarter circle around the hinge, from the open leaf's tip back to the line (dashed, Editor only)
    const p = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * (Math.PI / 2);
      p.push(`${r1(hx + (toX - hx) * Math.sin(a))},${r1(sgn * len * Math.cos(a))}`);
    }
    return `<polyline points="${p.join(" ")}" fill="none" stroke="#8d8577" stroke-width="1" stroke-dasharray="3 3"/>`;
  };
  // 1. the mask: the plan's own drawing of the opening covered, the two wall ends capped (decision 8)
  if (sp.mask && sp.k !== "passage") {
    const cap = Math.max(3, T * 0.3);
    // WT-1 (John 12 Dec 01:36): exactly the wall's thickness, never more (it read as a box taller than the wall)
    out.push(`<rect x="${r1(-cap / 2)}" y="${r1(-T / 2)}" width="${r1(L + cap)}" height="${r1(T)}" fill="${sp.mask.fill}"/>`);
    out.push(`<rect x="${r1(-cap)}" y="${r1(-T / 2)}" width="${r1(cap)}" height="${r1(T)}" fill="${sp.mask.cap}"/><rect x="${r1(L)}" y="${r1(-T / 2)}" width="${r1(cap)}" height="${r1(T)}" fill="${sp.mask.cap}"/>`);
  }
  // NL-1: the mask alone (the card draws it with the picture, under the evening darkening)
  if (sp.maskOnly) return `<g style="stroke:none">${out.join("")}</g>`;
  const k = sp.k, mo = sp.mo || (k === "garage" ? "up" : k === "gate" ? "swing" : "hinged"), pn = sp.pn === 2 ? 2 : 1;
  const left = (i) => (sp.flip ? 1 - i : i); // slot 0 is the left part as seen from the room
  // O-14 (John 12:10): the clear part of the opening says it: blue when open, red when it is an alert; at least 6 px
  // across so it reads from a distance (growing past the wall only when the wall is drawn thinner)
  const fAll = Math.max(fo(0), fo(1)), f0 = pn === 2 ? fo(left(0)) : fAll, f1 = pn === 2 ? fo(left(1)) : fAll;
  const mis = !unk && (st.shMis || []).some(Boolean), anyAlert = !unk && !st.plain && (st.alert || (st.shAlert || []).some(Boolean) || mis);
  // NS-1: no sensor (st.plain): drawn as the plan draws it, no state colour
  if (k !== "passage" && !unk && !st.plain && !(k === "garage" && st.gp != null)) {
    let clear = [];
    if (mo === "sliding" && pn === 2) {
      const w = L / 2 + L * 0.04, x0 = f0 * (L - w - L * 0.08), x1 = L - w - f1 * (L - w - L * 0.08);
      if (f0 || f1) {
        const a = Math.min(x0, x1), b = Math.max(x0 + w, x1 + w);
        clear = [[0, a, Math.max(f0, f1)], [b, L, Math.max(f0, f1)]].filter(([p, q]) => q - p > 0.5);
      }
    } else if ((mo === "hinged" || mo === "swing") && pn === 2) clear = [f0 ? [0, L / 2, f0] : null, f1 ? [L / 2, L, f1] : null].filter(Boolean);
    else if (fAll) clear = [[0, L, fAll]];
    const th = Math.max(T, 6), col = st.alert ? OPC.alert : OPC.openE;
    if (!anyAlert) for (const [p, q, f] of clear) out.push(`<rect class="opclear" x="${r1(p)}" y="${r1(-th / 2)}" width="${r1(q - p)}" height="${r1(th)}" fill="${col}" opacity="${r1(0.85 * f)}"/>`);
  }
  // OA-1 (John 12 Dec 15:32): one alert for an opening, whatever made it one (the door or window, a shutter, a shutter's
  // contact, a garage door): its whole area in the wall in red with the breathing glow; a closed shutter whose contact
  // is open pulses faster. What is open still shows in the drawing; the popup says which part
  if (anyAlert && k !== "passage") {
    const th = Math.max(T, 6);
    // AB-1 (John 12 Dec 17:07-17:09): the red area rounded, a faint rounded border around it that stays, and the soft
    // glow around both that breathes (AG-1)
    // GE-1: a garage door drawn as a shutter keeps its own look (the movement shows); the alert goes around its whole box
    let ay = -th / 2, ah = th;
    if (k === "garage" && st.gp != null) {
      const so = sp.out || -1, a1 = -so * (T * 0.35), a2 = so * (T / 2 + Math.max(2, T * 0.35));
      ay = Math.min(a1, a2); ah = Math.abs(a2 - a1);
    }
    const g = Math.max(3, Math.min(5, th * 0.45)), rr = Math.min(ah / 2, 3);
    if (!out.includes(OP_AGLOW)) out.unshift(OP_AGLOW);
    out.push(`<rect x="${r1(-g)}" y="${r1(ay - g)}" width="${r1(L + 2 * g)}" height="${r1(ah + 2 * g)}" rx="${r1(rr + g)}" class="opag" fill="${OPC.alert}" opacity=".6" filter="url(#dfAGlow)"/>`);
    out.push(`<rect x="${r1(-g)}" y="${r1(ay - g)}" width="${r1(L + 2 * g)}" height="${r1(ah + 2 * g)}" rx="${r1(rr + g)}" fill="${OPC.alert}" opacity=".35"/>`);
    out.push(`<rect class="opclear${mis ? " opmis" : ""}" x="0" y="${r1(ay)}" width="${r1(L)}" height="${r1(ah)}" rx="${r1(rr)}" fill="${OPC.alert}" opacity=".9"/>`);
  }
  // 2. the components
  if (k === "passage") {
    out.push(`<line x1="0" y1="0" x2="${r1(L)}" y2="0" stroke="${OPC.pass}" stroke-width="${r1(Math.max(2, T * 0.25))}" stroke-dasharray="0.5 6" stroke-linecap="round"/>`);
  } else if (mo === "sliding" && pn === 1) {
    // O-7 (John 10:09): a single sliding door, window or gate is one leaf that slides into the wall at one end (sd: 1 =
    // the start of the line, 2 = its end); open, it is inside the wall, drawn faintly, and the opening is clear
    const th = k === "gate" ? SZ.leaf ?? Math.max(2.5, T * 0.22) : k === "door" ? SZ.leaf ?? Math.max(3, T * 0.28) : SZ.pane ?? Math.max(3, T * 0.22);
    // SL-1 (John 12 Dec 13:52): open, the leaf is inside the wall, drawn faintly, as O-7; no arrows on the dashboard
    const o = fAll > 0.5, toEnd = sp.sd === 2, x = fAll * (toEnd ? L * 0.92 : -L * 0.92), opa = r1(1 - 0.55 * fAll);
    if (k === "gate") out.push(`<line x1="${r1(x)}" y1="0" x2="${r1(x + L)}" y2="0" stroke="${OPC.gate}" stroke-width="${r1(th)}" stroke-linecap="round" opacity="${opa}"${dash}/>`);
    else out.push(`<g opacity="${opa}">${leaf(x, 0, L, 0, o, th)}</g>`);
    const ay = (into >= 0 ? 1 : -1) * (T / 2 + Math.max(4, T * 0.35));
    if (sp.arrows !== false) out.push(toEnd ? arrow(L * 0.3, L * 0.75, ay) : arrow(L * 0.7, L * 0.25, ay));
  } else if (mo === "sliding") {
    // double sliding: two panes on two tracks overlapping; open, each slides over the other (O-7: their arrows)
    const w = L / 2 + L * 0.04, th = SZ.pane ?? Math.max(3, T * 0.22), y0 = -T * 0.18, y1 = T * 0.18;
    out.push(`<line x1="0" y1="${r1(y0)}" x2="${r1(L)}" y2="${r1(y0)}" stroke="${OPC.track}"/><line x1="0" y1="${r1(y1)}" x2="${r1(L)}" y2="${r1(y1)}" stroke="${OPC.track}"/>`);
    const o0 = f0 > 0.5, o1 = f1 > 0.5;
    const x0 = f0 * (L - w - L * 0.08), x1 = L - w - f1 * (L - w - L * 0.08);
    if (k === "gate") {
      out.push(`<line x1="${r1(x0)}" y1="0" x2="${r1(x0 + w)}" y2="0" stroke="${OPC.gate}" stroke-width="${r1(th)}" stroke-linecap="round"${dash}/>`, `<line x1="${r1(x1)}" y1="0" x2="${r1(x1 + w)}" y2="0" stroke="${OPC.gate}" stroke-width="${r1(th)}" stroke-linecap="round"${dash}/>`);
    } else {
      out.push(leaf(x0, y0, w, 0, o0, th), leaf(x1, y1, w, 0, o1, th));
    }
    const ay = (into >= 0 ? 1 : -1) * (T / 2 + Math.max(4, T * 0.35));
    if (sp.arrows !== false) out.push(arrow(L * 0.08, L * 0.4, ay), arrow(L * 0.92, L * 0.6, ay)); // SL-1: none on the dashboard
  } else if (mo === "pivot") {
    // PV-1 (John 12 Dec 10:50-10:59): a pivot window turns on an axis across its middle, top half out, bottom half in;
    // from above, open, its pane crosses the wall half out and half in (deeper the further it turns)
    const th = SZ.pane ?? Math.max(3, T * 0.28);
    if (fAll < 0.05) out.push(leaf(0, 0, L, 0, false, th));
    else {
      const d = fAll * Math.max(T * 1.4, Math.min(L * 0.35, T * 5)), x0 = L * 0.02, w = L * 0.96;
      out.push(`<rect x="${r1(x0)}" y="${r1(-d / 2)}" width="${r1(w)}" height="${r1(d)}" rx="1.2" fill="${fill(true)}" fill-opacity=".72" stroke="${edge(true)}" stroke-width="1"${dash}/>`);
      out.push(`<line x1="${r1(x0)}" y1="0" x2="${r1(x0 + w)}" y2="0" stroke="${edge(true)}" stroke-width="1" stroke-dasharray="3 2.5"/>`);
    }
    out.push(dot(0, 0), dot(L, 0));
  } else if (k === "garage" && st.gp != null && !unk) {
    // GD-1 (John 12 Dec 12:11): with a live state, a garage door is drawn as a roller shutter in the wall, moving as one:
    // the open part blue (OP_BOXO, light by day, dark at night), the slats coming in from the outside as it closes, its %
    if (!out.includes(OP_BOXO)) out.unshift(OP_BOXO);
    // GE-2 (John 12 Dec 18:02): the door comes down from its roll inside the garage: the slats grow from the inside edge
    // GE-1 (John 12 Dec 16:31): its box stands a few pixels out of the wall on the outside (less than a window's shutter
    // box), so the move has room to show; alerted, the red border and glow go around the box (the box keeps its look)
    const so = sp.out || -1, ex = Math.max(2, T * 0.35), yIn = -so * (T * 0.35), yOut = so * (T / 2 + ex), D = Math.abs(yOut - yIn);
    const y0 = Math.min(yIn, yOut), p = Math.max(0, Math.min(100, st.gp)), cov = D * (1 - p / 100);
    out.push(`<rect x="0" y="${r1(y0)}" width="${r1(L)}" height="${r1(D)}" fill="${OPC.boxO}" stroke="${OPC.boxE}" stroke-width="1"/>`);
    if (cov > 0.05) out.push(`<rect x="0.5" y="${r1(so > 0 ? yIn : yIn - cov)}" width="${r1(L - 1)}" height="${r1(cov)}" fill="${OPC.boxF}"/>`);
    for (let s2 = cov - 1; s2 >= 0.6; s2 -= 2.4) {
      const y = so > 0 ? yIn + s2 : yIn - s2;
      out.push(`<line x1="1" y1="${r1(y)}" x2="${r1(L - 1)}" y2="${r1(y)}" stroke="${OPC.slat}" stroke-width="1.2"/>`);
    }
    if (cov > 1 && cov < D - 0.5) out.push(`<line x1="1" y1="${r1(so > 0 ? yIn + cov : yIn - cov)}" x2="${r1(L - 1)}" y2="${r1(so > 0 ? yIn + cov : yIn - cov)}" stroke="${OPC.head}" stroke-width="1.6"/>`);
    if (sp.pct && st.gpPct) out.push(opFix(L / 2, yOut, `<text x="0" y="${so > 0 ? 11 : -5}" font-size="9" text-anchor="middle" fill="#4d555a"${up(0, so > 0 ? 8 : -8)}>${Math.round(p)}%</text>`));
  } else if (k === "garage") {
    if (fAll > 0.5) out.push(`<rect x="0" y="${r1(sp.into > 0 ? T / 2 + 3 : -T / 2 - 3 - T * 0.5)}" width="${r1(L)}" height="${r1(T * 0.5)}" fill="none" stroke="#7a8388" stroke-dasharray="3 2"/>`);
    else {
      out.push(`<rect x="0" y="${r1(-T * 0.35)}" width="${r1(L)}" height="${r1(T * 0.7)}" fill="${unk ? "none" : OPC.boxF}" stroke="${unk ? OPC.unk : "#7a8388"}"${dash}/>`);
      for (let x = 4; x < L - 2; x += 4) out.push(`<line x1="${x}" y1="${r1(-T * 0.3)}" x2="${x}" y2="${r1(T * 0.3)}" stroke="${OPC.slat}" stroke-width="1.2"/>`);
    }
  } else {
    // hinged doors, gates and windows (a tilt window draws as hinged): one leaf from the hinge, or two from both ends
    const win = k === "window", ang = win ? 45 : 90, sgn = into >= 0 ? 1 : -1;
    const leaves = pn === 2 ? [[0, L / 2, 0], [L, L / 2, 1]] : [[h === 1 ? 0 : L, L, 0]];
    leaves.forEach(([hx, len, i]) => {
      const f = pn === 2 ? (i ? f1 : f0) : fAll, o = f > 0.5, base = hx === 0 ? 0 : 180, a = base + f * ((hx === 0 ? sgn * ang : 180 - sgn * ang) - base);
      if (k === "gate") {
        const ex = hx + len * Math.cos((a * Math.PI) / 180), ey = len * Math.sin((a * Math.PI) / 180);
        out.push(`<line x1="${r1(hx)}" y1="0" x2="${r1(ex)}" y2="${r1(ey)}" stroke="${OPC.gate}" stroke-width="${r1(SZ.leaf ?? Math.max(2.5, T * 0.22))}" stroke-linecap="round"${dash}/>`);
      } else out.push(leaf(hx, 0, len, a, o, win ? SZ.pane ?? Math.max(3, T * 0.28) : undefined));
      if (sp.arc && !win) out.push(arcPts(hx, len, sgn, hx === 0 ? len : L - len));
      out.push(dot(hx, 0));
    });
    if (!sp.lock && !win && k !== "gate" && fAll < 0.05 && pn === 1) out.push(dot(h === 1 ? L - Math.max(4, T * 0.4) : Math.max(4, T * 0.4), 0, Math.max(1, T * 0.08), "#333"));
  }
  // 3. the shutter(s) outside: John's compact box, never deeper than the wall (decision 9)
  if (sp.sh && k !== "passage") {
    const so = sp.out || -1, n = sp.sh.n === 2 ? 2 : 1, D = SZ.box ?? T, gap = n === 2 ? 2 : 0;
    for (let i = 0; i < n; i++) {
      const bx = n === 2 ? (left(i) === 0 ? 0 : L / 2 + gap / 2) : 0, bw = n === 2 ? L / 2 - gap / 2 : L;
      const pOpen = Math.max(0, Math.min(100, (st.shut || [])[i] ?? 100)), yIn = so * (T / 2), yOut = so * (T / 2 + D);
      const y0 = Math.min(yIn, yOut), shUnk = unk || (st.shutUnk || [])[i];
      if (sp.sh.t === "roller") {
        if (!shUnk && !out.includes(OP_BOXO)) out.unshift(OP_BOXO);
        // OA-1: an alert is the opening's area (above), never an outline on the shutter
        out.push(`<rect x="${r1(bx)}" y="${r1(y0)}" width="${r1(bw)}" height="${r1(D)}" fill="${shUnk ? OPC.boxF : OPC.boxO}" stroke="${shUnk ? OPC.unk : OPC.boxE}" stroke-width="1"${shUnk ? ' stroke-dasharray="3 2"' : ""}/>`);
        out.push(`<rect x="${r1(bx)}" y="${r1(so > 0 ? yOut : yOut - 2)}" width="${r1(bw)}" height="2" rx="1" fill="${OPC.head}"/>`);
        if (shUnk) out.push(`<text x="${r1(bx + bw / 2)}" y="${r1((yIn + yOut) / 2 + 3.5)}" font-size="${r1(Math.max(8, D * 0.7))}" text-anchor="middle" fill="${OPC.unk}"${up(bx + bw / 2, (yIn + yOut) / 2)}>?</text>`);
        else {
          // the slats come down from the far edge as it closes. OB-8 (John 20:19): they hang from its moving edge, so while
          // it moves every slat slides with it (a few lines no longer jump one at a time), and the edge itself is marked
          const cov = D * (1 - pOpen / 100);
          // SH-1 (John 12 Dec 03:48): the open part is Home Assistant's blue (its cover control), the closed part the slats
          if (cov > 0.05) out.push(`<rect x="${r1(bx + 0.5)}" y="${r1(so > 0 ? yOut - cov : yOut)}" width="${r1(bw - 1)}" height="${r1(cov)}" fill="${OPC.boxF}"/>`);
          for (let s = cov - 1; s >= 0.6; s -= 2.4) {
            const y = so > 0 ? yOut - s : yOut + s;
            out.push(`<line x1="${r1(bx + 1)}" y1="${r1(y)}" x2="${r1(bx + bw - 1)}" y2="${r1(y)}" stroke="${OPC.slat}" stroke-width="1.2"/>`);
          }
          if (cov > 1 && cov < D - 0.5) out.push(`<line x1="${r1(bx + 1)}" y1="${r1(so > 0 ? yOut - cov : yOut + cov)}" x2="${r1(bx + bw - 1)}" y2="${r1(so > 0 ? yOut - cov : yOut + cov)}" stroke="${OPC.head}" stroke-width="1.6"/>`);
        }
      } else {
        // a sliding or hinged shutter: a slate bar on the outside face; open = folded to the side
        const closed = pOpen < 50, th = SZ.bar ?? Math.max(2.5, T * 0.2), yb = so * (T / 2 + th);
        if (sp.sh.t === "sliding" && !shUnk) {
          // SS-1 (John 12 Dec 13:54): a sliding shutter is one whole panel on the outside face; opening, it slides along
          // the wall past the opening's end (two: each to its own side), as far as it is open
          const dir = n === 2 ? (left(i) === 0 ? -1 : 1) : sp.sd === 2 ? 1 : -1;
          out.push(`<rect x="${r1(bx + dir * bw * 0.92 * (pOpen / 100))}" y="${r1(yb - th / 2)}" width="${r1(bw)}" height="${r1(th)}" fill="${OPC.slat}"/>`);
        } else out.push(closed ? `<rect x="${r1(bx)}" y="${r1(yb - th / 2)}" width="${r1(bw)}" height="${r1(th)}" fill="${OPC.slat}"${shUnk ? ' stroke-dasharray="3 2"' : ""}/>` : `<rect x="${r1(bx)}" y="${r1(yb - th / 2)}" width="${r1(bw * 0.2)}" height="${r1(th)}" fill="${OPC.slat}"/>`);
      }
      if (sp.pct && !shUnk && !sp.sh.man && sp.sh.t === "roller" && (st.shPct || [true, true])[i]) out.push(opFix(bx + bw / 2, yOut, `<text x="0" y="${so > 0 ? 11 : -5}" font-size="9" text-anchor="middle" fill="#4d555a"${up(0, so > 0 ? 8 : -8)}>${Math.round(pOpen)}%</text>`));
      if (sp.nums && n === 2) out.push(opFix(bx + bw / 2, (yIn + yOut) / 2, `<circle cx="0" cy="0" r="6.5" fill="${OPC.num}"/><text x="0" y="3" font-size="8.5" text-anchor="middle" fill="#fff"${up(0, 0)}>${i + 1}</text>`));
    }
  }
  // 3b. O-21 (John 13:47-13:50): a curtain or roller on the inside (the room's side, opposite the outside), each part
  // at its own %: a curtain's panels meet in the middle when closed and gather at the ends when open; a roller is a band
  // across what it covers, from the middle. Blackout solid and darker; "lets light in" pale and see-through.
  if (sp.cv && k !== "passage") {
    const si = -(sp.out || -1), n = sp.cv.n === 2 ? 2 : 1, dark = sp.cv.lt === "dark", th = Math.max(3, (SZ.bar ?? T * 0.2) * 1.1), y = si * (T / 2 + th * 0.9 + 1);
    const fillC = dark ? "#59616a" : "#f2eee6", edgeC = dark ? "#3d444b" : "#b6ad9f", op = dark ? 0.95 : 0.8;
    for (let i = 0; i < n; i++) {
      const pOpen = Math.max(0, Math.min(100, (st.cov || [])[i] ?? 100)), shut = 1 - pOpen / 100, cUnk = unk || (st.covUnk || [])[i];
      const half = n === 2 ? L / 2 : L, x0 = n === 2 && left(i) === 1 ? L / 2 : 0, from0 = n === 1 || left(i) === 0;
      if (sp.cv.t === "curtain") {
        // gathered at its end when open (never less than a sliver), reaching the middle (two-way) or the far end when closed
        const w = Math.max(half * 0.12, half * shut), xa = from0 ? x0 : x0 + half - w, pts = [];
        for (let k2 = 0; k2 <= 8; k2++) pts.push(`${r1(xa + (w * k2) / 8)},${r1(y + (k2 % 2 ? th * 0.45 : -th * 0.45))}`);
        out.push(`<polyline points="${pts.join(" ")}" fill="none" stroke="${dark ? fillC : edgeC}" stroke-width="${r1(Math.max(1.6, th * 0.55))}" stroke-linejoin="round" opacity="${op}"${cUnk ? ' stroke-dasharray="3 2"' : ""}/>`);
      } else {
        const w = half * shut;
        if (w > 0.5) out.push(`<rect x="${r1(x0 + (half - w) / 2)}" y="${r1(y - th / 2)}" width="${r1(w)}" height="${r1(th)}" rx="1" fill="${fillC}" stroke="${edgeC}" stroke-width="1" opacity="${op}"${cUnk ? ' stroke-dasharray="3 2"' : ""}/>`);
        else out.push(`<line x1="${r1(x0 + 1)}" y1="${r1(y)}" x2="${r1(x0 + half - 1)}" y2="${r1(y)}" stroke="${edgeC}" stroke-width="1" stroke-dasharray="2 3"/>`);
      }
    }
  }
  // 4. live information: the lock, an unknown state, the part numbers of a two-panel opening
  out.push(opLockBadge(sp, L, T));
  if (unk && !sp.sh) out.push(`<text x="${r1(L / 2)}" y="${r1(into * (T / 2 + 10) + 3)}" font-size="${r1(Math.max(9, T * 0.6))}" text-anchor="middle" fill="${OPC.unk}"${up(L / 2, into * (T / 2 + 10))}>?</text>`);
  if (sp.nums && pn === 2 && k !== "passage" && k !== "garage") {
    for (const i of [0, 1]) {
      const x = left(i) === 0 ? L / 4 : (3 * L) / 4;
      out.push(opFix(x, 0, `<circle cx="0" cy="0" r="6.5" fill="${OPC.num}"/><text x="0" y="3" font-size="8.5" text-anchor="middle" fill="#fff"${up(0, 0)}>${i + 1}</text>`));
    }
  }
  // O-1: nothing in a drawing takes the edge DF's general svg style gives (white frames in a dark theme)
  return `<g style="stroke:none">${out.join("")}</g>`;
}
const OP_LOCK = "M12,17A2,2 0 0,0 14,15C14,13.89 13.1,13 12,13A2,2 0 0,0 10,15A2,2 0 0,0 12,17M18,8A2,2 0 0,1 20,10V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V10C4,8.89 4.9,8 6,8H7V6A5,5 0 0,1 12,1A5,5 0 0,1 17,6V8H18M12,3A3,3 0 0,0 9,6V8H15V6A3,3 0 0,0 12,3Z";
// LK-2 (John 12 Dec 18:00, option C; replaces LK-1 of 18:33, the outline with its shackle up, too alike at small sizes)
const OP_LOCK_OPEN = "M18,1C15.24,1 13,3.24 13,6V8H4A2,2 0 0,0 2,10V20A2,2 0 0,0 4,22H16A2,2 0 0,0 18,20V10A2,2 0 0,0 16,8H15V6A3,3 0 0,1 18,3A3,3 0 0,1 21,6V8H23V6C23,3.24 20.76,1 18,1M10,13A2,2 0 0,1 12,15A2,2 0 0,1 10,17A2,2 0 0,1 8,15A2,2 0 0,1 10,13Z";

/** 35 (John 12 Dec 11:37): a thing you read or tap on a drawn opening (the lock badge, a shutter's %, a part number)
 *  keeps its size on screen when the card zooms, as markers do: drawn around 0,0 at (x, y) inside .opfx, which the card
 *  scales by its icon size / its zoom. The Editor has no .opfx rule: it draws them as before. */
function opFix(x, y, inner) {
  return `<g transform="translate(${+x.toFixed(2)} ${+y.toFixed(2)})"><g class="opfx">${inner}</g></g>`;
}

/** LK-1 (John 18:33-18:36): the lock as a lock on the frame: a dark round badge with a white ring, the icon fitting inside
 *  it (about 1.3 R), on the wall just past the latch end (opposite the hinge); a double door where its leaves meet; where
 *  no wall goes on past the latch (a corner, the next opening: sp.lkLine), on the latch end of the opening. Mostly inside
 *  the wall (R from the wall, never under 7 = 14 px). Locked / unlocked as the lock says; upright (rot). Every style. */
function opLockAt(sp, L, T) {
  const k = sp.k;
  if (!sp.lock || (k !== "door" && k !== "gate")) return null;
  const R = Math.max(7, Math.min(10, T * 0.55)), h = sp.h === 2 ? 2 : 1, pn = sp.pn === 2 ? 2 : 1;
  return { cx: pn === 2 ? L / 2 : sp.lkLine ? (h === 1 ? L - R - 1 : R + 1) : h === 1 ? L + R + 1 : -R - 1, R };
}

function opLockBadge(sp, L, T) {
  const at = opLockAt(sp, L, T);
  if (!at) return "";
  const r1 = (v) => +v.toFixed(2), R = at.R, cx = at.cx, cy = 0, s1 = (1.3 * R) / 24;
  // LK-2 (John 12 Dec 17:58-18:00): the shape says it (a filled lock; open: the shackle swung wide), the colour helps:
  // green locked, amber unlocked (red stays for an alert); dark while the lock's state is not known
  const lk = (sp.st || {}).lock, d = lk === false ? OP_LOCK_OPEN : OP_LOCK, bg = lk === true ? "#43a047" : lk === false ? "#e69500" : "#2b3238";
  // 35: the badge is drawn around its own centre inside .opfx, which keeps its size on screen in the card while zooming
  return `<g class="oplk" transform="translate(${r1(cx)} ${r1(cy)})"><g class="opfx"><circle cx="0" cy="0" r="${r1(R)}" fill="${bg}" stroke="#fff" stroke-width="${r1(Math.max(1.2, R * 0.18))}"/><path transform="rotate(${r1(-(sp.rot || 0))}) translate(${r1(-12 * s1)} ${r1(-11.5 * s1)}) scale(${r1(s1 * 1000) / 1000})" fill="#fff" d="${d}"/></g></g>`;
}

/** ST-1 (John 17:34-17:39): Classic, the old bars drawn from an opening. The same spec and state as opDraw. A door or
 *  window: a 7 px blue bar with its glow on its line while open (each half of a double one on its own), nothing while
 *  closed, red when it is an alert. A shutter: the white bar for its closed part beside the opening on the outside (the old
 *  twin's place), a roller from the middle, a sliding or hinged one from its first end; Security shows an open one as a
 *  faint outline (sp.track); closed with its contact open, it pulses orange-red. Inside: the same bar, white, grey for a
 *  blackout. Unknown: dashed. The lock: the same badge. Nothing covers the plan's own drawing. */
function opDrawClassic(sp) {
  const L = sp.L, T = sp.T, st = sp.st || {}, out = [], r1 = (v) => +v.toFixed(2), k = sp.k;
  if (k === "passage") return "";
  const open = st.open || [], fo = (j) => (st.of ? Math.max(0, Math.min(1, +st.of[j] || 0)) : open[j] ? 1 : 0), pn = sp.pn === 2 ? 2 : 1;
  const left = (i) => (sp.flip ? 1 - i : i), fAll = Math.max(fo(0), fo(1));
  const bar = (x, y, w, fill, extra = "") => `<rect x="${r1(x)}" y="${r1(y - 3.5)}" width="${r1(Math.max(0, w))}" height="7" rx="3.5" fill="${fill}"${extra}/>`;
  const glow = (x, w, col, f) => `<rect x="${r1(x - 3)}" y="-6.5" width="${r1(w + 6)}" height="13" rx="6.5" fill="${col}" opacity="${r1(0.35 * f)}"/>${bar(x, 0, w, col, ` opacity="${r1(f)}"`)}`;
  if (st.unk) out.push(bar(0, 0, L, "none", ' stroke="rgba(255,255,255,.75)" stroke-width="2" stroke-dasharray="4 3" opacity=".6"'));
  else {
    const col = st.alert ? OPC.alert : OPC.openE;
    if (pn === 2) {
      const a = fo(left(0)), b = fo(left(1));
      if (a) out.push(glow(0, L / 2 - 1, col, a));
      if (b) out.push(glow(L / 2 + 1, L / 2 - 1, col, b));
    } else if (fAll) out.push(glow(0, L, col, fAll));
  }
  const off = Math.max(11, T / 2 + 6), so = sp.out || -1;
  const part = (n, i) => ({ bx: n === 2 ? (left(i) === 0 ? 0 : L / 2 + 1) : 0, bw: n === 2 ? L / 2 - 1 : L });
  if (sp.sh) {
    const n = sp.sh.n === 2 ? 2 : 1, y = so * off, roll = sp.sh.t === "roller";
    for (let i = 0; i < n; i++) {
      const { bx, bw } = part(n, i), pOpen = Math.max(0, Math.min(100, (st.shut || [])[i] ?? 100)), shut = 1 - pOpen / 100;
      if (st.unk || (st.shutUnk || [])[i]) { out.push(bar(bx, y, bw, "none", ' stroke="rgba(255,255,255,.75)" stroke-width="2" stroke-dasharray="4 3" opacity=".6"')); continue; }
      if ((st.shMis || [])[i]) { out.push(bar(bx, y, bw, "#ff5722", ' class="opmis" stroke="#ff7043" stroke-width="1.5"')); continue; }
      const red = (st.shAlert || [])[i] ? ` stroke="${OPC.alert}" stroke-width="2"` : ' stroke="rgba(0,0,0,.18)" stroke-width="1"';
      if (sp.track && shut < 0.99) out.push(bar(bx, y, bw, "none", ' stroke="rgba(255,255,255,.7)" stroke-width="1.5"'));
      if (shut > 0.01) out.push(bar(roll ? bx + (bw * (1 - shut)) / 2 : bx, y, bw * shut, "#fff", red));
    }
  }
  if (sp.cv) {
    const n = sp.cv.n === 2 ? 2 : 1, y = -so * off, fill = sp.cv.lt === "dark" ? "#59616a" : "#fff";
    for (let i = 0; i < n; i++) {
      const { bx, bw } = part(n, i), pOpen = Math.max(0, Math.min(100, (st.cov || [])[i] ?? 100)), shut = 1 - pOpen / 100;
      if ((st.covUnk || [])[i]) { out.push(bar(bx, y, bw, "none", ' stroke="rgba(255,255,255,.75)" stroke-width="2" stroke-dasharray="4 3" opacity=".6"')); continue; }
      const from0 = n === 1 || left(i) === 0, cur = sp.cv.t === "curtain";
      if (shut > 0.01) out.push(bar(cur ? (from0 ? bx : bx + bw * (1 - shut)) : bx + (bw * (1 - shut)) / 2, y, bw * shut, fill, ' stroke="rgba(0,0,0,.18)" stroke-width="1"'));
    }
  }
  out.push(opLockBadge(sp, L, T));
  return `<g style="stroke:none">${out.join("")}</g>`;
}

/** ST-1: the styles a card can show doors and windows in: one function each, the same spec. A new style is one function
 *  and one entry here. The Floorplan Editor always draws Realistic (setting up shows the parts). */
const OP_STYLES = { realistic: opDraw, classic: opDrawClassic };

/** MV-1 (John 18:24-18:27): a door, window, shutter or curtain moves to what it shows now, in 350 ms, instead of the whole
 *  opening fading (the shutter flicker). Only the parts that change move; reduced motion: at once. store keeps, per
 *  opening, where each part was going and since when; opTween returns the state to draw now and whether it still moves. */
const OP_MOVE_MS = 350;
function opReduced() {
  try {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (_e) {
    return false;
  }
}
function opTween(store, id, st, now) {
  const v = [st.open && st.open[0] ? 1 : 0, st.open && st.open[1] ? 1 : 0, ...[0, 1].map((i) => +((st.shut || [])[i] ?? 100)), ...[0, 1].map((i) => +((st.cov || [])[i] ?? 100)), +(st.gp ?? -1)];
  const at = (e) => {
    const t = Math.min(1, Math.max(0, (now - e.t0) / OP_MOVE_MS)), q = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    return e.from.map((f, i) => f + (e.to[i] - f) * q);
  };
  let e = store[id];
  if (!e) e = store[id] = { from: v, to: v, t0: -1e9 };
  else if (e.to.some((x, i) => x !== v[i])) {
    // CM-1: the small steps of an estimated move (under 3 %) go straight there, so it needs no frame-by-frame drawing
    const small = now - e.t0 >= OP_MOVE_MS && e.to.every((x, i) => (i < 2 ? x === v[i] : Math.abs(x - v[i]) <= 3));
    e = store[id] = small ? { from: v, to: v, t0: -1e9 } : { from: opReduced() ? v : at(e), to: v, t0: now };
  }
  const c = at(e);
  return { st: { ...st, of: [c[0], c[1]], shut: [c[2], c[3]], cov: [c[4], c[5]], ...(st.gp != null && e.from[6] >= 0 ? { gp: c[6] } : {}) }, moving: now - e.t0 < OP_MOVE_MS };
}



/** O-5: the sizes of an opening's parts, real size × 1.5 at pxM px per metre, nothing under 3 px; a roller box never
 *  deeper than the wall T unless the wall is drawn thinner than 6 px. */
function opSizes(pxM, T, outer) {
  const m = (v) => v * pxM * 1.5;
  return { leaf: Math.max(3, m(outer ? 0.07 : 0.04)), pane: Math.max(3, m(0.07)), dot: Math.max(2, m(0.03)), box: Math.max(6, Math.min(T, m(0.22))), bar: Math.max(3, m(0.05)), badge: 7 };
}

/** O-3: the colours that cover the plan's own drawing: Light / Dark presets, Automatic = the sampled ones, Off = none. */
function opMask(mode, kind, sampled) {
  const win = kind === "window";
  if (mode === "off") return null;
  if (mode === "light") return { fill: win ? "#c9c9c6" : "#f3f1ec", cap: "#c9c9c6" };
  if (mode === "dark") return { fill: win ? "#1f2326" : "#2b2f33", cap: "#1f2326" };
  return sampled && sampled.fill ? sampled : { fill: win ? "#4c5459" : "#f3f1ec", cap: "#4c5459" };
}

/** What an opening shows now, from its devices (c: [eid, role, …]) and the part each watches (slots: eid → p0 / p1 / pw
 *  / s0 / s1 / l). alert(eid) says whether an open part is an alert now (the card's Security rule); none = never. */
/** DW3 / DW13: an opening's state when no live state is known: the one set in the Editor, else as plans draw it. */
function opNs(o) {
  if (["open", "closed", "unknown"].includes(o && o.ns)) return o.ns;
  return o && (o.k === "door" || o.k === "gate") && !(o.dr || {}).outer ? "open" : "closed";
}

function opLiveState(o, slots, states, alert) {
  const nSh = o.sh ? (o.sh.n === 2 ? 2 : 1) : 0, nCv = o.cv ? (o.cv.n === 2 ? 2 : 1) : 0;
  const st = { open: [false, false], shut: [100, 100], shutUnk: [false, false], shAlert: [false, false], shMis: [false, false], cov: [100, 100], covUnk: [false, false] };
  // NS-1 (John 12 Dec 10:37-10:38): no device: as plans draw it, inside doors open, windows and outside doors closed,
  // no state colour (its manual shutter / covering fully open)
  // DW3 / DW13 (John 20 Dec): the state set in the Editor ("When no sensor is connected"; with a sensor, "When sensor is
  // unavailable"): Open, Closed or Unknown (drawn quietly, without a state). Not set: inside doors open, windows and
  // doors to the outside closed.
  st.ns = opNs(o);
  if (!(o.c || []).length) {
    st.plain = true;
    if (st.ns === "open") st.open = [true, true];
    if (st.ns === "unknown") st.quiet = true;
    return st;
  }
  const shContact = [false, false], shHasC = [false, false];
  st.shPct = [false, false]; // SP-1: a % only for a shutter moved by a motor; one with only a contact is open or closed
  const pos = (s) => (Number.isFinite(Number(s.attributes.current_position)) ? Number(s.attributes.current_position) : ["closed", "closing"].includes(s.state) ? 0 : 100);
  for (const [eid, role] of o.c || []) {
    const s = states[eid], dead = !s || ["unavailable", "unknown"].includes(s.state);
    // S-1: what a device shows follows the part it sits in: the door or window (p…), a shutter (s…), inside (c…), lock
    const sl = slots[eid] || (role === "lock" ? "l" : role === "shutter" ? "s0" : "pw"), g = sl[0], i = sl[1] === "1" ? 1 : 0;
    if (role === "lock") {
      if (!dead) st.lock = s.state === "locked";
      continue;
    }
    if (g === "c") {
      if (role !== "shutter") continue;
      if (dead) st.covUnk[i] = true;
      else st.cov[i] = pos(s);
      continue;
    }
    if (g === "s") {
      if (role === "shutter") {
        if (dead) st.shutUnk[i] = true;
        else {
          st.shut[i] = pos(s);
          st.shPct[i] = true;
          if (st.shut[i] > 0 && alert && alert(eid)) st.shAlert[i] = true;
        }
      } else if (!dead) {
        shHasC[i] = true; // the shutter's own contact
        if (s.state === "on" || s.state === "open") {
          shContact[i] = true;
          if (alert && alert(eid)) st.shAlertC = [...(st.shAlertC || [false, false])].map((v, j) => v || j === i); // SA-1
        }
      }
      continue;
    }
    // the door or window itself: a contact, or a motor that moves it (a garage door, a gate)
    if (dead) {
      st.unk = true;
      continue;
    }
    const on = role === "shutter" ? pos(s) > 0 || s.state === "opening" : s.state === "on" || s.state === "open";
    if (on && alert && alert(eid)) st.alert = true;
    // GD-1: how far a garage door (or any motor of the opening itself) is open, 0-100, for its shutter-like drawing
    if (sl === "pw") st.gp = Math.max(st.gp ?? 0, eid.startsWith("cover.") ? pos(s) : on ? 100 : 0);
    if (sl === "pw" && eid.startsWith("cover.") && s.attributes.current_position != null) st.gpPct = true;
    if (sl === "pw") st.open = [on || st.open[0], on || st.open[1]];
    else st.open[i] = st.open[i] || on;
  }
  // SP-1: a shutter with only its contact: open or closed as the contact says
  for (const i of [0, 1]) if (shHasC[i] && !st.shPct[i] && !st.shutUnk[i]) st.shut[i] = shContact[i] ? 100 : 0;
  // SA-1: a shutter with only its contact is an alert when that contact is (the card's Security rule)
  for (const i of [0, 1]) if (!st.shPct[i] && (st.shAlertC || [])[i]) st.shAlert[i] = true;
  for (const i of [0, 1]) if (shContact[i] && st.shut[i] < 1) st.shMis[i] = true;
  if (nSh < 2) {
    st.shut[1] = st.shut[0];
    st.shPct[1] = st.shPct[0];
    st.shAlert[1] = st.shAlert[0];
    st.shMis[1] = st.shMis[0];
  }
  if (nCv < 2) st.cov[1] = st.cov[0];
  return st;
}
