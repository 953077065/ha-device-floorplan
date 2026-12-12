Object.assign(DeviceFloorplanPanel.prototype, {

  // ------------------------------------------------------------------ Send to Sextant (SPEC-SEXTANT-SYNC, 0.15.11)
  // Sextant's own import (sextant.import_layout, Sextant 2026.12.8.1+), one floor at a time: the plan's picture (copied
  // under /local/ by DF), its scale (px per metre), the rooms (HA areas, small gaps < 0.30 m closed), anchor pins shared
  // by all floors of the house, and the placed Bluetooth proxies. Coordinates are the plan picture's pixels.
  // Everything DF creates in Sextant carries source device_floorplan; a sent list replaces DF's items of that kind, a
  // list left out isn't touched (B: a kind whose items didn't change since the last send is left out).
  // Always a dry run first: the user sees what Sextant would create, update, remove or skip, then sends. A floor drawn
  // in Sextant is only changed with "Take over" (adopt). Sextant's whole layout is kept before every send (Undo).
  // Changes made in Sextant to DF's items come back: proxies moved there move here (Undo), room shapes ask first.

  _sxAvailable() {
    const sv = this._hass && this._hass.services && this._hass.services.sextant;
    return !!(sv && sv.import_layout);
  },

  /** Spec A: close gaps < tol between rooms. rooms = {id: [[x, y], …]} (one unit, e.g. picture px); changed in place.
   *  Two sides of different rooms that face each other (near-parallel, within 5°, each outside the other room) and
   *  overlap along their length are both moved to their midline over the overlapping stretch only: a side longer
   *  than the stretch keeps the rest where it was (a small step). Returns the number of gaps closed. */
  _sxCloseGaps(rooms, tol) {
    const ids = Object.keys(rooms);
    const minLen = tol / 3, endTol = tol / 6, cos5 = Math.cos((5 * Math.PI) / 180);
    const area = (P) => P.reduce((t, a, i) => { const b = P[(i + 1) % P.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
    let closed = 0;
    for (let guard = 0; guard < 200; guard++) {
      let best = null;
      for (let ia = 0; ia < ids.length && !best; ia++) {
        const A = rooms[ids[ia]], sa = Math.sign(area(A));
        for (let ib = ia + 1; ib < ids.length && !best; ib++) {
          const B = rooms[ids[ib]], sb = Math.sign(area(B));
          for (let i = 0; i < A.length && !best; i++) {
            const P = A[i], Q = A[(i + 1) % A.length];
            const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
            if (L < minLen) continue;
            const u = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L];
            const nA = [u[1] * sa, -u[0] * sa]; // A's outward normal
            for (let j = 0; j < B.length; j++) {
              const R = B[j], S = B[(j + 1) % B.length];
              const M = Math.hypot(S[0] - R[0], S[1] - R[1]);
              if (M < minLen) continue;
              const v = [(S[0] - R[0]) / M, (S[1] - R[1]) / M];
              if (Math.abs(u[0] * v[0] + u[1] * v[1]) < cos5) continue;
              const nB = [v[1] * sb, -v[0] * sb];
              if (nA[0] * nB[0] + nA[1] * nB[1] > -cos5) continue; // they must face each other
              const t = (X) => (X[0] - P[0]) * u[0] + (X[1] - P[1]) * u[1];
              const d = (X) => (X[0] - P[0]) * nA[0] + (X[1] - P[1]) * nA[1];
              const g = (d(R) + d(S)) / 2; // gap (B's side outside A)
              if (!(g > 0.002 * tol && g < tol)) continue;
              if (Math.abs(d(R) - d(S)) > tol / 3) continue;
              const lo = Math.max(0, Math.min(t(R), t(S))), hi = Math.min(L, Math.max(t(R), t(S)));
              if (hi - lo < minLen) continue;
              best = { A, i, P, u, nA, L, B, j, R, v, nB, M, g, lo, hi };
            }
          }
        }
      }
      if (!best) break;
      const { A, i, P, u, nA, L, B, j, R, v, nB, M, g, lo, hi } = best;
      // Each side moves g/2 towards the other over [lo, hi] (A's length); the same stretch on B's side.
      const shift = (Pl, k, O, dir, n, len, a, b) => {
        const at = (s, m) => [O[0] + dir[0] * s + n[0] * m, O[1] + dir[1] * s + n[1] * m];
        const pts = [];
        if (a > endTol) pts.push(at(a, 0));
        pts.push(at(a <= endTol ? 0 : a, g / 2), at(b >= len - endTol ? len : b, g / 2));
        if (b < len - endTol) pts.push(at(b, 0));
        // The side's own corners: moved when the stretch reaches them, else kept; new points go between them.
        const Q = Pl[(k + 1) % Pl.length];
        if (a <= endTol) { Pl[k][0] = pts[0][0]; Pl[k][1] = pts[0][1]; pts.shift(); }
        if (b >= len - endTol) { const last = pts.pop(); Q[0] = last[0]; Q[1] = last[1]; }
        Pl.splice(k + 1, 0, ...pts);
      };
      const tB = (X) => (X[0] - R[0]) * v[0] + (X[1] - R[1]) * v[1];
      const atA = (s) => [P[0] + u[0] * s, P[1] + u[1] * s];
      const b0 = Math.max(0, Math.min(tB(atA(lo)), tB(atA(hi)))), b1 = Math.min(M, Math.max(tB(atA(lo)), tB(atA(hi))));
      const Pb = [B[j][0], B[j][1]];
      shift(A, i, P.slice(), u, nA, L, lo, hi); // A's side outwards, towards B
      shift(B, j, Pb, v, nB, M, b0, b1); // B's side outwards, towards A
      closed++;
    }
    return closed;
  },

  /** Points of a sent outline / proxy differ by more than tol (same unit)? */
  _sxMoved(a, b, tol) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return true;
    return a.some((p, i) => !b[i] || Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) > tol);
  },

  _sxHex(m) {
    return String(m || "").toLowerCase().replace(/[^0-9a-f]/g, "");
  },

  /** The DF device that is a Sextant scanner (Bermuda's Bluetooth proxies): by MAC (its Bluetooth or Wi-Fi one), else name. */
  _sxScannerDevice(addr, scn) {
    const ah = this._sxHex(addr), wh = this._sxHex(scn && scn.wifi_mac);
    const macOf = (x) => (x.macs || [x.mac]).map((m) => this._sxHex(m)).filter(Boolean);
    return this.devices.find((x) => macOf(x).some((m) => m === ah || (wh && m === wh)))
      || this.devices.find((x) => scn && scn.name && x.name === scn.name) || null;
  },

  /** Anchor pins: the same named points on every floor of the house, so Sextant lines the floors up. Three corners of
   *  the part all floors share (in the house frame, 5 % inside), in this floor's picture pixels. Only floors lined up
   *  with the house; a house of one floor needs none. */
  _sxAnchors(p, W, H) {
    const fe = p.frame_eff || {};
    if (!fe.house || !fe.box) return { pins: [], note: "" };
    const lined = (q) => q.id === fe.ref || !!(q.align && "x" in q.align);
    if (!lined(p)) return { pins: [], note: "This floor isn't lined up with the other floors yet, so no anchors are sent (Align it in the Measure step)." };
    const boxes = this.plans.filter((q) => (q.frame_eff || {}).house && q.frame_eff.ref === fe.ref && q.frame_eff.box && lined(q)).map((q) => q.frame_eff.box);
    if (boxes.length < 2) return { pins: [], note: "" };
    let x1 = Math.max(...boxes.map((b) => b.x)), y1 = Math.max(...boxes.map((b) => b.y));
    let x2 = Math.min(...boxes.map((b) => b.x + b.w)), y2 = Math.min(...boxes.map((b) => b.y + b.h));
    if (x2 - x1 <= 0 || y2 - y1 <= 0) return { pins: [], note: "The floors don't overlap in the house frame, so no anchors are sent." };
    const ix = (x2 - x1) * 0.05, iy = (y2 - y1) * 0.05;
    [x1, x2, y1, y2] = [x1 + ix, x2 - ix, y1 + iy, y2 - iy];
    const b = fe.box, r1 = (v) => Math.round(v * 10) / 10;
    const at = (rx, ry) => [r1(((rx - b.x) / b.w) * W), r1(((ry - b.y) / b.h) * H)];
    const pins = [[x1, y1], [x2, y1], [x1, y2]].map(([rx, ry], i) => { const [x, y] = at(rx, ry); return { id: `df_anchor_${i + 1}`, name: `DF anchor ${i + 1}`, x, y }; });
    return { pins, note: "" };
  },

  /** What a send would do: {problem} or {floor (the import's floor entry), counts, sent, gaps, notes}.
   *  res = sextant/layout/get (for the scanners), last = what was sent last time for this plan (v 2). */
  _sxPayload(res, last) {
    const p = this._plan();
    if (!p || !this.work) return { problem: "No floor open." };
    if (p.kind !== "floor" || p.site) return { problem: "Only floors go to Sextant; this is a view or a site plan." };
    const W = p.width || 0, H = p.height || 0;
    const sc = this._scale();
    if (!W || !H || !sc.x || !sc.y) return { problem: "Measure this floor first: Sextant works in metres (Measure)." };
    const mpp = (sc.x + sc.y) / 2, r1 = (v) => Math.round(v * 10) / 10;
    const problems = [], notes = [];
    if (/\//.test(p.name) || /\.[A-Za-z0-9]{1,5}$/.test(p.name)) problems.push(`Sextant refuses a floor name with a slash or ending like a file name (“${p.name}”). Rename the floor first.`);
    // Rooms (spec A: gaps under 30 cm closed in what is sent; the DF plan stays as drawn).
    const hidden = new Set(this.work.hidden_rooms || []);
    const outl = {};
    for (const [aid, sp0] of Object.entries(this.work.shapes || {})) {
      if (hidden.has(aid)) continue;
      const sp = dfFlatShape(sp0, this._ratio());
      if (Array.isArray(sp) && sp.length >= 3) outl[aid] = sp.map((q) => [(q[0] * W) / 100, (q[1] * H) / 100]);
    }
    const gaps = this._sxCloseGaps(outl, 0.3 / mpp);
    const curRooms = {}, rooms = [], byName = {};
    for (const [aid, pts0] of Object.entries(outl)) {
      const name = (this.areaById.get(aid) || {}).name || aid;
      const pts = pts0.map(([x, y]) => [r1(x), r1(y)]);
      curRooms[aid] = pts;
      (byName[name.toLowerCase()] = byName[name.toLowerCase()] || []).push(name);
      rooms.push({ id: aid, name, area_id: aid, cords: pts.map(([x, y]) => ({ x, y })) });
    }
    for (const list of Object.values(byName)) if (list.length > 1) problems.push(`Two rooms on this floor are called “${list[0]}”. Sextant needs different names: rename one in Home Assistant.`);
    // Anchors.
    const an = this._sxAnchors(p, W, H);
    if (an.note) notes.push(an.note);
    const curPins = {};
    for (const q of an.pins) curPins[q.name] = [q.x, q.y];
    // Bluetooth proxies Sextant knows, placed on this floor (an approximate place isn't sent).
    const curProx = {}, proxies = [], approx = [];
    for (const [addr, scn] of Object.entries((res && res.scanners) || {})) {
      const d = this._sxScannerDevice(addr, scn);
      const pos = d && this.work.positions[d.id];
      if (!pos) continue;
      if (pos.approx) { approx.push(d.name); continue; }
      const h = this._heightOf(d, pos);
      const now = { x: r1((pos.x * W) / 100), y: r1((pos.y * H) / 100), ...(h != null ? { h } : {}) };
      curProx[this._sxHex(addr)] = now;
      proxies.push({ address: String(addr).toLowerCase(), x: now.x, y: now.y, ...(h != null ? { height: h } : {}) });
    }
    if (approx.length) notes.push(`Not sent, their place is approximate: ${approx.join(", ")}. Confirm their place first.`);
    // B: per kind, a list whose items didn't change since the last send is left out (Sextant doesn't touch it).
    const L = last && last.v === 2 ? last : null;
    const tol = 0.05 / mpp;
    const sameKeys = (a, b) => { const ka = Object.keys(a).sort(), kb = Object.keys(b || {}).sort(); return ka.length === kb.length && ka.every((k, i) => k === kb[i]); };
    const roomsSame = !!L && sameKeys(curRooms, L.rooms) && Object.keys(curRooms).every((k) => !this._sxMoved(curRooms[k], L.rooms[k], tol));
    const pinsSame = !!L && sameKeys(curPins, L.pins) && Object.keys(curPins).every((k) => !this._sxMoved([curPins[k]], [L.pins[k]], tol));
    const proxSame = !!L && sameKeys(curProx, L.proxies) && Object.keys(curProx).every((k) => {
      const a = curProx[k], b = L.proxies[k];
      return !this._sxMoved([[a.x, a.y]], [[b.x, b.y]], tol) && ((a.h == null && b.h == null) || (a.h != null && b.h != null && Math.abs(a.h - b.h) <= 0.05));
    });
    const floor = { id: p.id, name: p.name, ...(p.floor_id ? { floor_id: p.floor_id } : {}), level: Number.isFinite(p.level) ? p.level : 0, scale: Math.round((1 / mpp) * 1000) / 1000 };
    // A list goes when it changed, or on the first send when it has items (an empty list would only remove).
    if (L ? !roomsSame : rooms.length) floor.rooms = rooms;
    if (L ? !pinsSame : an.pins.length) floor.pins = an.pins;
    if (L ? !proxSame : proxies.length) floor.proxies = proxies;
    const kinds = ["rooms", "pins", "proxies"].filter((k) => k in floor);
    // Taken over (adopt), everything goes: Sextant's own items must all be replaced, whatever was sent before.
    const full = { ...floor, rooms, pins: an.pins, proxies, adopt: true };
    return {
      floor, full, kinds, problems, notes, gaps,
      counts: { rooms: rooms.length, pins: an.pins.length, proxies: proxies.length },
      same: { rooms: roomsSame, pins: pinsSame, proxies: proxSame },
      sent: { v: 2, rooms: curRooms, pins: curPins, proxies: curProx },
    };
  },

  async _sxOpen() {
    const p = this._plan();
    this.s.menu = null;
    this.s.dialog = { type: "sextant", busy: true, adopt: false };
    this._render();
    const d = this.s.dialog;
    try {
      await this._flushSave();
      const [res, sy] = await Promise.all([this._hass.callWS({ type: "sextant/layout/get" }), this._ws("sextant_sync").catch(() => ({}))]);
      d.before = res && res.layout ? res.layout : null;
      d.prevSent = ((sy && sy.sent) || {})[p.id] || null;
      d.plan = this._sxPayload(res, d.prevSent);
      d.backup = sy && sy.backup && sy.backup.plan === p.id ? sy.backup : null;
      if (!d.plan.problem && !d.plan.problems.length) await this._sxDry(d);
    } catch (e) {
      d.plan = { problem: `Sextant didn't answer: ${(e && e.message) || e}` };
    }
    d.busy = false;
    if (this.s.dialog === d) this._render();
  },

  /** The dry run: what Sextant would do with this floor (with "Take over" when chosen). */
  async _sxDry(d) {
    try {
      d.report = await this._ws("sextant_import", { plan_id: this._plan().id, floor: this._sxFloorOut(d), dry_run: true });
      d.err = "";
    } catch (e) {
      d.report = null;
      d.err = `Sextant would refuse this floor: ${(e && e.message) || e}`;
    }
  },

  async _sxAdopt() {
    const d = this.s.dialog;
    if (!d || d.busy) return;
    d.adopt = !d.adopt;
    d.busy = true; this._render();
    await this._sxDry(d);
    d.busy = false;
    if (this.s.dialog === d) this._render();
  },

  async _sxSend() {
    const d = this.s.dialog;
    if (!d || !d.plan || !d.report || d.busy) return;
    d.busy = true; this._render();
    const p = this._plan();
    try {
      if (d.before) await this._ws("sextant_sync", { backup: { plan: p.id, floor: p.name, at: Date.now(), layout: d.before, sent: d.prevSent } });
      const rep = await this._ws("sextant_import", { plan_id: p.id, floor: this._sxFloorOut(d), dry_run: false });
      // What was sent is kept only when Sextant applied it (a floor drawn in Sextant, not taken over, is skipped whole).
      if (!this._sxFloorRep(rep).skipped) await this._ws("sextant_sync", { sent: { [p.id]: d.plan.sent } }).catch(() => null);
      this.s.dialog = null;
      const n = this._sxCount(rep);
      this._toast(`Sent to Sextant: ${p.name}${n ? ` · ${n} change${n === 1 ? "" : "s"}` : ""}`, false);
    } catch (e) {
      d.err = `Sextant refused: ${(e && e.message) || e}. Nothing was changed.`;
      d.busy = false;
    }
    this._render();
  },

  async _sxUndo() {
    const d = this.s.dialog;
    if (!d || !d.backup || d.busy) return;
    d.busy = true; this._render();
    try {
      await this._hass.callWS({ type: "sextant/layout/save", layout: d.backup.layout });
      // The "last sent" state goes back with the layout.
      await this._ws("sextant_sync", { backup: null, sent: { [d.backup.plan]: d.backup.sent || null } });
      this.s.dialog = null;
      this._toast("Sextant's layout is back as it was before the last send", false);
    } catch (e) {
      d.err = `Sextant refused the undo: ${(e && e.message) || e}`;
      d.busy = false;
    }
    this._render();
  },

  /** The floor as sent: changed lists only, or everything when taking over. */
  _sxFloorOut(d) {
    return d.adopt ? d.plan.full : d.plan.floor;
  },

  /** The floor entry of Sextant's report and how many items it creates, updates or removes. */
  _sxFloorRep(rep) {
    return ((rep && rep.floors) || [])[0] || {};
  },

  _sxCount(rep) {
    const f = this._sxFloorRep(rep);
    return ["rooms", "pins", "proxies"].reduce((t, k) => t + ["created", "updated", "removed"].reduce((u, w) => u + (((f[k] || {})[w]) || []).length, 0), 0);
  },

  _sxItem(x) {
    if (x == null) return "";
    if (typeof x !== "object") return String(x);
    const nm = x.name || x.item || x.id || x.address || "";
    const why = x.reason || x.why || "";
    return why ? `${nm} (${why})` : String(nm);
  },

  _sextantHtml(dlg, wrap) {
    const p = this._plan();
    const head = `<h2>Send to Sextant</h2><p>The rooms, the anchors that line up your floors, and the placed Bluetooth proxies of ${nm(p ? p.name : "")} go into Sextant, with this floor's picture and scale. Sextant marks them as Device Floorplan's: what was drawn in Sextant is not changed unless you take it over.</p>`;
    if (dlg.busy && !dlg.plan) return wrap(`${head}<p>Asking Sextant…</p>`, 720);
    const P = dlg.plan || {};
    const KIND = { rooms: "rooms", pins: "anchors", proxies: "proxies" };
    const li = (t, xs) => (xs && xs.length ? `<li><b>${xs.length}</b> ${t}<small> · ${xs.map((x) => esc(this._sxItem(x))).join(", ")}</small></li>` : "");
    let body = "";
    if (P.problem) body = `<div class="box">${esc(P.problem)}</div>`;
    else if (P.problems && P.problems.length) body = `<div class="box">${P.problems.map((x) => `<p style="margin:0 0 6px">${esc(x)}</p>`).join("")}</div>`;
    else if (!P.kinds.length && !dlg.adopt && !(typeof this._sxFloorRep(dlg.report).skipped === "string")) body = `<p>Nothing to send: everything is as it was at the last send.</p>`;
    else {
      const f = this._sxFloorRep(dlg.report);
      const floorSkipped = typeof f.skipped === "string" ? f.skipped : "";
      const skipped = !!floorSkipped || ["rooms", "pins", "proxies"].some((k) => ((f[k] || {}).skipped || []).length);
      const lines = ["rooms", "pins", "proxies"].map((k) => {
        if (!(k in this._sxFloorOut(dlg))) return `<li><small>${KIND[k][0].toUpperCase()}${KIND[k].slice(1)}: unchanged since the last send, left as they are</small></li>`;
        const r = f[k] || {};
        return li(`${KIND[k]} new`, r.created) + li(`${KIND[k]} updated`, r.updated) + li(`${KIND[k]} removed (no longer on this floor)`, r.removed) + li(`${KIND[k]} skipped`, r.skipped);
      }).join("");
      const R = dlg.report || {};
      const spots = li("spots would be clipped to their room", R.confined) + li("spots would lose their room", R.orphaned_spots) + li("items would be lost", R.lost);
      body = floorSkipped ? `<div class="box">Sextant already has <b>${esc(f.floor || p.name)}</b>, drawn in Sextant, so it leaves this floor as it is. To send it, take it over below: Sextant then uses this floor's picture, scale, rooms and proxies.</div>
        <label class="pachoice"><input type="checkbox" data-act="sxadopt" ${dlg.adopt ? "checked" : ""} ${dlg.busy ? "disabled" : ""}><span><b>Take over what is already in Sextant</b><small>Its rooms keep their settings (sensors, keep). What only Sextant has (spots, no-go areas, proxies not placed here) stays where it was on Sextant's old picture: check it in Sextant.</small></span></label>`
        : `${dlg.report ? `<p>Into Sextant's floor <b>${esc(f.floor || p.name)}</b>${f.created ? " (a new floor)" : ""}${f.name_kept ? ` (its name stays “${esc(f.name_kept)}”)` : ""}:</p>
        <ul style="margin:4px 0 8px;padding-left:20px;line-height:1.5">${lines}${spots}
        ${P.gaps ? `<li>Closed <b>${P.gaps}</b> small gap${P.gaps === 1 ? "" : "s"} between rooms (under 30 cm; your plan stays as drawn)</li>` : ""}</ul>` : ""}
        ${P.notes.map((x) => `<p style="font-size:13px;margin:0 0 6px">${esc(x)}</p>`).join("")}
        ${skipped || dlg.adopt ? `<label class="pachoice"><input type="checkbox" data-act="sxadopt" ${dlg.adopt ? "checked" : ""} ${dlg.busy ? "disabled" : ""}><span><b>Take over what is already in Sextant</b><small>Skipped items were drawn in Sextant (same room, anchor or proxy). Taken over, DF updates them, with this floor's picture and scale, and from then on they are DF's. Check the result in Sextant.</small></span></label>` : ""}`;
    }
    const bk = dlg.backup ? `<p style="font-size:13px;margin:10px 0 0">Last send: ${esc(new Date(dlg.backup.at).toLocaleString())}. <b>Undo last send</b> puts Sextant's layout back as it was before it.</p>` : "";
    const fr = this._sxFloorRep(dlg.report);
    const canSend = !!(dlg.report && !(P.problems || []).length && !(typeof fr.skipped === "string") && (dlg.adopt || (P.kinds && P.kinds.length)));
    return wrap(`${head}${body}${bk}<div class="err" id="formerr">${esc(dlg.err || "")}</div>
      <div class="acts">${dlg.backup ? `<button class="btn" data-act="sxundo" ${dlg.busy ? "disabled" : ""}>Undo last send</button>` : ""}<button class="btn" data-act="closedlg">Close</button>${canSend ? `<button class="btn primary" data-act="sxsend" ${dlg.busy ? "disabled" : ""}>Send</button>` : ""}</div>`, 720);
  },

  // ------------------------------------------------------------------ Changes made in Sextant (sextant_layout_changed)
  /** Listen while the Editor is open (to-do 7). Our own imports (source device_floorplan) are skipped. */
  _sxWatch(conn) {
    if (!conn || typeof conn.subscribeEvents !== "function" || !this._sxAvailable() || this._sxUnsub) return;
    conn.subscribeEvents((ev) => this._sxOnChanged(ev), "sextant_layout_changed").then((u) => { this._sxUnsub = u; }).catch(() => {});
  },

  _sxUnwatch() {
    if (this._sxUnsub) { try { this._sxUnsub(); } catch (e) { /* the connection is gone */ } }
    this._sxUnsub = null;
  },

  _sxOnChanged(ev) {
    const src = ev && ev.data && ev.data.source;
    if (src === "device_floorplan" || (src && src.integration === "device_floorplan")) return;
    clearTimeout(this._sxT);
    this._sxT = setTimeout(() => this._sxPull().catch(() => {}), 1500);
  },

  /** DF's own items changed in Sextant: proxies moved there move here (Undo); new room shapes ask first. */
  async _sxPull() {
    const p = this._plan();
    if (!p || !this.work || !p.width || !p.height) return;
    const sy = await this._ws("sextant_sync");
    const last = ((sy && sy.sent) || {})[p.id];
    if (!last || last.v !== 2) return;
    const res = await this._hass.callWS({ type: "sextant/layout/get" });
    const own = (it) => !!(it && it.source && it.source.integration === "device_floorplan");
    const floor = ((res && res.layout && res.layout.floor) || []).find((f) => f && ((f.source && f.source.id === p.id) || (p.floor_id && f.floor_id === p.floor_id)));
    if (!floor || !(floor.scale > 0)) return;
    const W = p.width, H = p.height, tol = 0.05 * floor.scale;
    const sent = { ...last, rooms: { ...last.rooms }, proxies: { ...last.proxies } };
    const moves = [];
    for (const r of floor.receivers || []) {
      if (!own(r) || !r.cords) continue;
      const k = this._sxHex(r.address), prev = last.proxies[k];
      if (!prev || !this._sxMoved([[r.cords.x, r.cords.y]], [[prev.x, prev.y]], tol)) continue;
      const d = this._sxScannerDevice(r.address, ((res && res.scanners) || {})[String(r.address).toLowerCase()]);
      if (!d || !this.work.positions[d.id]) continue;
      moves.push([d, r]);
      sent.proxies[k] = { ...prev, x: r.cords.x, y: r.cords.y };
    }
    const shapes = {};
    for (const z of floor.zones || []) {
      const aid = (own(z) && z.source.id) || null;
      if (!aid || !last.rooms[aid] || !Array.isArray(z.cords)) continue;
      const pts = z.cords.map((c) => [c.x, c.y]);
      if (!this._sxMoved(pts, last.rooms[aid], tol)) continue;
      shapes[aid] = pts;
    }
    if (moves.length) {
      const pc = (v, n) => Math.round(Math.min(100, Math.max(0, (v * 100) / n)) * 1000) / 1000;
      this._change(() => { for (const [d, r] of moves) Object.assign(this.work.positions[d.id], { x: pc(r.cords.x, W), y: pc(r.cords.y, H) }); });
      await this._ws("sextant_sync", { sent: { [p.id]: sent } }).catch(() => null);
      this._toast(`Moved in Sextant, moved here too: ${moves.map(([d]) => d.name).join(", ")}`);
      this._render();
    }
    if (Object.keys(shapes).length && !this.s.dialog) {
      const names = Object.keys(shapes).map((a) => (this.areaById.get(a) || {}).name || a);
      this.s.sxPending = { plan: p.id, shapes, sent };
      this.s.dialog = { type: "confirm", safe: true, act: "sxroomstake", ok: "Take Sextant's shapes", no: "Keep the floorplan's", title: "Room shapes changed in Sextant", text: `${names.join(", ")} ${names.length === 1 ? "was" : "were"} changed in Sextant. Take ${names.length === 1 ? "that shape" : "those shapes"} here? Kept, the floorplan's shape goes to Sextant again at the next send.` };
      this._render();
    }
  },

  /** "Take Sextant's shapes": the rooms in % of the picture, the sent state follows. */
  async _sxRoomsTake() {
    const pend = this.s.sxPending;
    this.s.sxPending = null;
    const p = this._plan();
    if (!pend || !p || p.id !== pend.plan || !this.work) return;
    const pc = (v, n) => Math.round(Math.min(100, Math.max(0, (v * 100) / n)) * 1000) / 1000;
    this._change(() => {
      for (const [aid, pts] of Object.entries(pend.shapes)) this.work.shapes[aid] = pts.map(([x, y]) => [pc(x, p.width), pc(y, p.height)]);
    });
    for (const [aid, pts] of Object.entries(pend.shapes)) pend.sent.rooms[aid] = pts;
    await this._ws("sextant_sync", { sent: { [p.id]: pend.sent } }).catch(() => null);
    this._toast("Room shapes taken from Sextant");
  },
});
