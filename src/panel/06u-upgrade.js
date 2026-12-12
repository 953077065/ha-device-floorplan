// ------------------------------------------------------------------ upgrading the user's own bars (MG-1)
/* claude/DESIGN-DF-OPENING-STYLES-AND-UPGRADE-V1.md §2 (John 11 Dec 17:10-18:43). Old bars keep working until the user
 * upgrades them in Doors & windows ("From your existing bars": Upgrade opening / Keep as is / Remove the bars). An
 * upgraded opening is drawn on the dashboard (Classic or Realistic, the card's choice); its old bar records move to the
 * plan's op_legacy (support only: nothing reads them) and a controller's split part loses its own marker. John's dialog
 * tells existing users once (step 3, or Place devices), with pictures drawn by DF's own renderers. */
Object.assign(DeviceFloorplanPanel.prototype, {
  /** An opening the user said what it is (drawn on the dashboard): the old bars of its devices are kept aside in
   *  op_legacy, and a split part loses its own marker and placement (the controller stays). Inside _change. */
  _dwRetire(id) {
    const o = this._dwStore()[id];
    if (!o || o.k === "passage" || !(o.kc === 2 || o.src === "hand")) return;
    const P = this.work.positions, leg = (this.work.op_legacy = this.work.op_legacy || {}), at = new Date().toISOString().slice(0, 10);
    for (const c of o.c || []) {
      const key = c[2], pos = P[key];
      if (!pos) continue;
      const d = this.byId.get(key), rec = () => (leg[key] = leg[key] || { op: id, at, v: VERSION });
      if (!c[3] && pos.opening) {
        rec().opening = clone(pos.opening);
        delete pos.opening;
      }
      if (d && d.split) {
        rec().pos = clone(pos);
        delete P[key];
      }
    }
  },

  /** The bar groups waiting in step 3 (one per place), cheap when the plan has no bars. */
  _dwBarGroups() {
    if (!this.work) return [];
    if (!Object.keys(this.work.positions).some((k) => this._dwBar(k))) return [];
    return this._dwSugg().filter((g) => g.why === "bar");
  },

  /** Sure: nothing DF could get wrong, so Upgrade needs no look first (one device; a motor only when its bar said Roller
   *  or Sliding). Otherwise the row says Check and opens first. */
  _dwUpgSure(g) {
    if (g.keys.length !== 1) return false;
    const ent = this._dwEnt(g.keys[0]);
    if (!ent) return false;
    return ent.role !== "shutter" || !!((this.work.positions[g.keys[0]] || {}).opening || {}).roll;
  },

  /** Upgrade at once: what DF would show when opened, assigned as it is. Returns [opening id, keys] or null. */
  _dwUpgrade(opId) {
    this._dwSugOpen(opId, true);
    return this._dwSugAssign();
  },

  /** The row's picture: the bar as it is today (blue for a door or window, white for a shutter). */
  _dwBarThumb(keys) {
    const sh = keys.some((k) => ((this._dwRow(k) || {}).ent || this._dwEnt(k) || {}).role === "shutter");
    return `<span class="dwthumb" aria-hidden="true"><svg viewBox="0 0 34 18" width="34" height="18"><rect width="34" height="18" rx="4" fill="#e9e3d8"/><rect x="0" y="6" width="34" height="6" fill="#3a4044"/><rect x="4" y="5.5" width="26" height="7" rx="3.5" fill="${sh ? "#fff" : OPC.openE}" stroke="${sh ? "rgba(0,0,0,.25)" : "none"}"/></svg></span>`;
  },

  /** The bars removed (the old ✕ Remove the bar, rule 30): at once, with Undo. Inside _change. */
  _dwRmBars(opId) {
    const g = this._dwSugg().filter((q) => q.op.id === opId), P = this.work.positions;
    for (const k of g.flatMap((q) => q.keys)) if (P[k]) delete P[k].opening;
  },

  /** The pictures of the dialog, drawn by DF's renderers (opDraw = Realistic, opDrawClassic = Classic), a lock in the
   *  after pictures: a window with its shutter and a door, on a piece of wall. */
  _dwUpgPic(kind, W, H) {
    const C = { sky: "#e9e3d8", wall: "#3a4044", floor: "#d8c6a5", ring: "#43a047", rose: "#b0306a", dash: "#6b7378" };
    const big = kind === "hero", wy = big ? 50 : 40, T = big ? 22 : 16; // John 19:42: the top picture lower, no empty space
    const win = big ? [110, 190] : [22, 90], door = big ? [420, 80] : [140, 40];
    const wallRects = [[0, win[0]], [win[0] + win[1], door[0]], [door[0] + door[1], W]].map(([a, b]) => `<rect x="${a}" y="${wy - T / 2}" width="${b - a}" height="${T}" fill="${C.wall}"/>`).join("");
    let s = `<rect width="${W}" height="${H}" fill="${C.sky}"/><rect x="0" y="${wy + T / 2}" width="${W}" height="${H - wy - T / 2}" fill="${C.floor}"/>${wallRects}`;
    const real = kind === "hero" || kind === "real", draw = OP_STYLES[real ? "realistic" : "classic"], lock = kind !== "today";
    const at = (x, body) => `<g transform="translate(${x} ${wy})">${body}</g>`;
    const wsp = { L: win[1], T, k: "window", mo: "sliding", pn: 2, sh: { t: "roller", n: 1 }, out: -1, into: 1, st: { open: [false, true], shut: [40, 40] }, sz: { box: T * 0.9, pane: big ? 6 : 3 }, pct: false }; // John 19:42: the panes a bit bigger on the top picture
    const dsp = { L: door[1], T, k: "door", mo: "hinged", pn: 1, into: 1, h: 1, out: -1, lock, st: { open: [true, true], lock: false }, sz: { leaf: big ? 6 : 4 } };
    s += at(win[0], draw(wsp)) + at(door[0], draw(dsp));
    const mk = (cx, cy, glyph, label, split) => `<circle cx="${cx}" cy="${cy}" r="10" fill="#fff" stroke="${C.ring}" stroke-width="2.5"/>${glyph(cx, cy)}${split ? `<circle cx="${cx - 8}" cy="${cy - 8}" r="4.5" fill="${C.rose}" stroke="#fff"/>` : ""}${label ? `<text x="${cx}" y="${cy + 20}" text-anchor="middle" font-size="8.5" fill="#4d555a">${label}</text>` : ""}`;
    const gSensor = (x, y) => `<rect x="${x - 4}" y="${y - 6}" width="5" height="12" rx="1" fill="#333"/><rect x="${x + 2}" y="${y - 3}" width="2" height="6" fill="#333"/>`;
    const gCtrl = (x, y) => `<rect x="${x - 4}" y="${y - 6}" width="8" height="12" rx="1.5" fill="none" stroke="#333" stroke-width="1.6"/><rect x="${x - 1.5}" y="${y - 2}" width="3" height="4" fill="#333"/>`;
    const gShut = (x, y) => `<path d="M${x - 5} ${y - 5}h10M${x - 5} ${y - 2}h10M${x - 5} ${y + 1}h10M${x - 5} ${y + 4}h10" stroke="#333" stroke-width="1.4"/>`;
    const gLock = (x, y) => `<path transform="translate(${x - 6} ${y - 6}) scale(.5)" fill="#333" d="${OP_LOCK}"/>`;
    const dl = (a, b, c, d, col) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${col || C.dash}" stroke-width="1.2" stroke-dasharray="3 3"/>`;
    const pill = (x, y, t) => `<rect x="${x - t.length * 3.1 - 8}" y="${y - 9}" width="${t.length * 6.2 + 16}" height="18" rx="9" fill="#1f2326"/><text x="${x}" y="${y + 3.5}" text-anchor="middle" font-size="10" fill="#fff">${t}</text>`;
    const tag = (x, y) => `<rect x="${x}" y="${y}" width="40" height="14" rx="4" fill="#fff" stroke="#b9b2a6" stroke-width=".8"/><text x="${x + 20}" y="${y + 10}" text-anchor="middle" font-size="8" fill="#3b4a6b">Opening</text>`;
    const ctl = `<text x="160" y="126" text-anchor="middle" font-size="8.5" fill="#4d555a">Controller</text>`;
    if (kind === "hero") s += `${pill(205, 96, "Shutter · 40% open")}${pill(505, 118, "Door open")}`;
    else if (kind === "today") s += dl(46, 80, 184, 104, C.rose) + mk(46, 80, gShut, "Split part", true) + mk(96, 80, gSensor, "Sensor") + mk(160, 72, gLock, "Lock") + mk(184, 106, gCtrl, "", true) + ctl;
    else s += dl(67, wy + T / 2, 96, 72) + dl(67, wy + T / 2, 184, 98) + tag(28, 68) + mk(96, 80, gSensor, "Sensor") + mk(184, 106, gCtrl, "") + ctl;
    return `<svg viewBox="0 0 ${W} ${H}" style="stroke:none" aria-hidden="true">${s}</svg>`;
  },

  /** John's dialog of 11 Dec 18:24, his words as written ("Enhanced movement": 18:33). */
  _dwUpgHtml() {
    const n = Math.max(1, this._dwBarGroups().length), b = (t) => `<b class="dft">${t}</b>`;
    const icon = (i, t) => `<div><ha-icon icon="${i}"></ha-icon><p>${t}</p></div>`;
    const pic = (k, t, d) => `<div><div class="dwupic">${this._dwUpgPic(k, 200, 130)}</div><b>${t}</b><span>${d}</span></div>`;
    return `<div class="modal dwupm" data-act="modalbg"><div class="dialog stickyacts dwupg" role="dialog" aria-modal="true" aria-labelledby="dwupgt">
      <div class="dwuph">${dfName()}<span style="flex:1"></span><button class="iconbtn" data-act="dlgx" aria-label="Close" title="Close">${SVG.close}</button></div>
      <p class="dwupk">INTRODUCING</p><h2 id="dwupgt">Doors &amp; windows</h2><p class="dwups">More than a line on your floorplan.</p>
      <div class="dwupic hero">${this._dwUpgPic("hero", 600, 150)}</div>
      <p class="dwupt">Your doors, windows, shutters, curtains and locks come together in one place. See them move, check their status and control them directly from your floorplan.</p>
      <div class="dwup3">${icon("mdi:door-open", "Enhanced movement")}${icon("mdi:gesture-tap", "One-tap controls")}${icon("mdi:shield-check-outline", "Smarter security")}</div>
      <div class="dwupsec"><p class="dwuph2">Your existing openings. A whole new experience.</p><p>${n} of your existing openings ${n === 1 ? "is" : "are"} ready to upgrade.</p>
      <div class="dwupp">${pic("today", "Your setup today", `Individual bars and ${b("Split parts")}.`)}${pic("classic", "Upgraded · Classic", "One opening. Fewer markers. Same dashboard look.")}${pic("real", "New · Realistic", "Animated doors, windows and shutters.")}</div>
      <div class="dwupok"><ha-icon icon="mdi:check-circle-outline"></ha-icon><div><b>Upgrade with confidence</b><p>Your devices stay where they are, your ${b("bonds")} are preserved, and your dashboard keeps its familiar ${b("Classic")} style. Try ${b("Realistic")} whenever you're ready.</p></div></div></div>
      <div class="acts" style="justify-content:space-between"><button class="btn" data-act="dlgx">Maybe later</button><button class="btn primary" data-act="dwupgo">Explore your openings →</button></div>
    </div></div>`;
  },
});
