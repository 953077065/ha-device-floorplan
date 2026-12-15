Object.assign(DeviceFloorplanPanel.prototype, {

  // Lighting boundaries (John 15 Dec): what stops a lamp's light on the dashboard. LB-2 (John 15:49-15:52): two choices,
  // Automatic and Walls and room shapes; every plan without the setting, or set to Detected walls (0.16.1 test builds),
  // is Automatic (on a plan without room shapes that is the detected walls, as before). The Floorplan Editor draws no
  // light, so the choice shows its effect in a small drawing (A, John 02:23).

  /** The floor menu → Lighting boundaries: its own window, in the style of Floor settings (John 15 Dec 02:57). */
  _lightBoundsHtml(d, wrap) {
    const p = this.plans.find((x) => x.id === d.pid) || this._plan();
    if (!p) return "";
    const cur = p.light_bounds === "both" ? "both" : "auto", v = d.v || cur;
    const opt = (k, t, sub) => `<label class="lbopt ${v === k ? "on" : ""}"><input type="radio" name="flb" value="${k}" ${v === k ? "checked" : ""}><span><b>${t}</b><small>${sub}</small></span></label>`;
    const CAP = {
      auto: "The room shape wins. Furniture incorrectly detected as a wall does not block the light.",
      // OF-1 (John 15 Dec 12:09): open floor between rooms lets the light through here too
      both: "Light stops at every detected wall, also inside rooms, and at room edges where a wall or door is. Open floor between rooms lets it through.",
    };
    const tip = this._tip("lightb", ["Lighting boundaries", "What stops a lamp's light on your dashboards: the walls Device Floorplan detected in the picture, with your room shapes. Windows, glass doors, open doors and passages set up in Doors & windows let the light into the next room."]);
    return wrap(`<div class="inchd"><span class="asi big"><ha-icon icon="mdi:lightbulb-outline"></ha-icon></span><span class="ast"><h2>Lighting boundaries ${tip}</h2><small>${esc(p.name)}</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      <p class="fhelp lbsub">Choose what prevents light from spreading.</p>
      <div class="lbopts">
        ${opt("auto", "Automatic (recommended)", "Use room shapes where available and detected walls everywhere else.")}
        ${opt("both", "Walls and room shapes", "Respect both detected walls and room boundaries for stricter light containment.")}
      </div>
      <div class="lbpic">${this._lightBoundsArt(v)}</div>
      <p class="fhelp lbcap">${CAP[v]}</p>
      <div class="acts"><span style="flex:1"></span><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="lbsave" ${v === cur ? "disabled" : ""}>Save</button></div>`, 620);
  },

  /** The small drawing under the choices (original artwork): a lit Living Room with a piece of furniture the reader
   *  took for a wall, and a dark Bedroom. Room shapes win: the furniture casts no shadow; walls: it does. */
  _lightBoundsArt(v) {
    const shade = v !== "auto"; // the furniture stops the light
    const shape = true; // the room's shape counts (drawn dashed)
    const lit = shade ? "20,20 196,20 196,90 90,90 135,150 20,150" : "20,20 196,20 196,150 20,150";
    return `<svg viewBox="0 0 400 170" role="img" aria-label="${shade ? "The furniture blocks part of the light" : "The light fills the room shape"}" style="fill:none;stroke:none">
      <defs><radialGradient id="lbg" cx="60" cy="50" r="190" gradientUnits="userSpaceOnUse"><stop offset="0" style="stop-color:#fff1c4;stop-opacity:1"/><stop offset=".55" style="stop-color:#d9b36c;stop-opacity:.85"/><stop offset="1" style="stop-color:#8a7140;stop-opacity:.6"/></radialGradient>
      <clipPath id="lbc"><polygon points="${lit}"/></clipPath></defs>
      <rect x="6" y="6" width="388" height="158" rx="4" style="fill:#7d8796"/>
      <rect x="20" y="20" width="176" height="130" style="fill:#2b3240"/><rect x="210" y="20" width="170" height="130" style="fill:#2b3240"/>
      <rect x="20" y="20" width="176" height="130" clip-path="url(#lbc)" style="fill:url(#lbg)"/>
      <rect x="90" y="90" width="106" height="10" rx="3" style="fill:#9aa1ad"/>
      ${shape ? `<rect x="22" y="22" width="172" height="126" style="stroke:#5aa6ff;stroke-width:2;stroke-dasharray:7 5"/>` : ""}
      <circle cx="60" cy="50" r="9" style="fill:#fff3d0;stroke:#e0a23a;stroke-width:3"/>
      <text x="108" y="132" text-anchor="middle" style="fill:#f4f1ea;font:600 15px system-ui,sans-serif;opacity:.9">Living Room</text>
      <text x="295" y="90" text-anchor="middle" style="fill:#9aa3b2;font:600 17px system-ui,sans-serif">Bedroom</text></svg>`;
  },

  /** The walls follow the room shapes (John 15 Dec: a moved room shape recalculates them): furniture inside a room is
   *  no wall, with the shapes as they are now. Once per change of the shapes; needs the picture read in this visit. */
  _rdWallsSync() {
    if (!this.work || !this._rdRead() || !this._rdWallsOk()) return false;
    const sig = JSON.stringify(this.work.shapes || {});
    if (this._rd.wallsSig === sig) return false;
    const d0 = this.work.reader.walls.d;
    this._rd.wallsSig = sig;
    this._rdWalls();
    return !!(this.work.reader.walls && this.work.reader.walls.d !== d0);
  },

  /** Do the detected walls and the room shapes disagree? A room shape with wall running through its middle (more
   *  than a little, further than a wall's thickness from its edges), or one whose outline mostly runs where no wall is
   *  (a moved shape). Where two shapes overlap (open plan) nothing counts.
   *  Read from the walls kept with the plan; cached per walls and shapes. */
  _lbDisagree() {
    const wl = this.work && this.work.reader && this.work.reader.walls;
    const sh = (this.work && this.work.shapes) || {};
    const P = Object.values(sh).filter((q) => Array.isArray(q) && q.length >= 3);
    if (!wl || !wl.d || !P.length) return false;
    const key = `${wl.d.length}:${wl.d.slice(0, 32)}:${JSON.stringify(sh)}`;
    if (this._lbd && this._lbd.key === key) return this._lbd.v;
    let v = false;
    try {
      const m = wlUnpack(wl), W = wl.w, H = wl.h;
      const at = (x, y) => { const X = Math.floor(x), Y = Math.floor(y); return X >= 0 && Y >= 0 && X < W && Y < H && m[Y * W + X] === 1; };
      const near = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (at(x + dx, y + dy)) return true; return false; };
      // the walls' usual thickness: a shape drawn into a wall (a doorway, the entrance) by up to that much is fine
      const runs = [];
      for (let y = 0; y < H; y += 2) { let r = 0; for (let x = 0; x < W; x++) { if (m[y * W + x]) r++; else if (r) { runs.push(r); r = 0; } } }
      runs.sort((p, q) => p - q);
      const T = Math.max(3, runs[Math.floor(runs.length * 0.6)] || 3);
      const QQ = P.map((poly) => poly.map((q) => [(q[0] / 100) * W, (q[1] / 100) * H]));
      // where two room shapes overlap they are one space (open plan): no wall is expected there, and one found there is
      // the wall they share, not a disagreement
      const other = (x, y, me) => QQ.some((O, j) => j !== me && inPolyXY(x, y, O));
      for (let qi = 0; qi < QQ.length; qi++) {
        const Q = QQ[qi];
        // its outline: how much of it has a wall close by
        let n = 0, far = 0;
        for (let i = 0; i < Q.length; i++) {
          const [ax, ay] = Q[i], [bx, by] = Q[(i + 1) % Q.length], L = Math.hypot(bx - ax, by - ay);
          for (let t = 0; t < L; t += 1.5) { const x = ax + ((bx - ax) * t) / L, y = ay + ((by - ay) * t) / L; if (other(x, y, qi)) continue; n++; if (!near(x, y, 3)) far++; }
        }
        if (n > 20 && far / n > 0.5) { v = true; break; }
        // its middle: wall more than 3 cells from the outline
        const xs = Q.map((q) => q[0]), ys = Q.map((q) => q[1]);
        let inner = 0, cells = 0;
        for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(H - 1, Math.ceil(Math.max(...ys))); y++) {
          for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(W - 1, Math.ceil(Math.max(...xs))); x++) {
            if (!inPolyXY(x + 0.5, y + 0.5, Q)) continue;
            cells++;
            if (m[y * W + x] && !this._lbNearEdge(x + 0.5, y + 0.5, Q, T) && !other(x + 0.5, y + 0.5, qi)) inner++;
          }
        }
        if (inner >= 12 && inner > cells * 0.01) { v = true; break; }
      }
    } catch (_e) { v = false; }
    this._lbd = { key, v };
    return v;
  },

  _lbNearEdge(x, y, Q, r) {
    for (let i = 0; i < Q.length; i++) {
      const [ax, ay] = Q[i], [bx, by] = Q[(i + 1) % Q.length], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      if (Math.hypot(x - (ax + u * dx), y - (ay + u * dy)) <= r) return true;
    }
    return false;
  },

  /** The Mark rooms Quick Guide's block when they disagree (John's text, 15 Dec). */
  _lbGuideHtml() {
    if (!this._lbDisagree()) return "";
    return `<div class="qgref"><div class="qgrefh"><ha-icon icon="mdi:information-outline"></ha-icon><span class="ast"><b>Room shapes and lighting</b></span></div>
      <p>Some detected walls do not match your room shapes. You can choose which boundaries DF uses for realistic lighting.</p>
      <div class="qgrefa"><button class="link" data-act="lbgo">Adjust lighting boundaries ›</button></div></div>`;
  },
});

/** Inside a polygon, plain x / y (the Editor's own helper works in % only). */
function inPolyXY(x, y, P) {
  let ins = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) ins = !ins;
  }
  return ins;
}
