Object.assign(DeviceFloorplanPanel.prototype, {

  /** 0.14.9.7: the night preview is on (only while placing devices). */
  _nightOn() {
    return !!(this.s.nightPrev && this.s.tool === "place");
  },

  /** Rooms to emphasise while placing: the room groups open in the list (and the one hovered there). */
  _hlRooms() {
    const s = this.s;
    const out = new Set();
    // 0.14.9.9: in Mark rooms, the room whose row is clicked (stays) or hovered.
    if (s.tool === "rooms") {
      if (s.roomHl) out.add(s.roomHl);
      if (this._hovRoom) out.add(this._hovRoom);
      return out;
    }
    // 0.15.2: the Inspector's room chip, and an open Position & placement, show the device's room.
    if (s.tool === "place" && s.sel && this.work) {
      if (s.inspRoom && s.inspRoom.sel === s.sel) out.add(s.inspRoom.aid);
      if (this.work.positions[s.sel] && this._isOpen("pos")) {
        const r = this._spotRoom(s.sel);
        if (r) out.add(r);
      }
    }
    if (s.tool !== "place" || s.groupBy !== "room") return out;
    for (const [k, v] of Object.entries(s.collapsed || {})) if (k.startsWith("room:") && v === false) out.add(k.slice(5));
    if (s.roomOnly) out.add(s.roomOnly);
    if (this._hovRoom) out.add(this._hovRoom);
    return out;
  },

  /** 0.14.9.9: devices in focus while placing, or null for all. The group hovered in the
   * list (or a legend chip) previews; otherwise the groups open in the list keep the focus. Devices outside fade on
   * the plan but stay visible, clickable and drop targets. Not while searching. */
  _focusIds() {
    const s = this.s;
    if (s.tool !== "place" || !this.work || s.q.trim()) return null;
    let test = null;
    if (this._hovLegend) test = this._hovLegend;
    else if (this._hovGroup) test = (d) => this._gkey(d) === this._hovGroup;
    else {
      const pre = `${s.groupBy}:`;
      const keys = new Set(Object.entries(s.collapsed || {}).filter(([k, v]) => v === false && k.startsWith(pre)).map(([k]) => k.slice(pre.length)));
      if (!keys.size) return null;
      test = (d) => keys.has(this._gkey(d));
    }
    const ids = new Set();
    for (const d of this.devices) if (this.work.positions[d.id] && test(d)) ids.add(d.id);
    if (s.sel) ids.add(s.sel);
    return ids;
  },

  /** Work aids drawn over the plan: light-shape outlines and, while placing, the room shapes (a light fill and a
   *  dashed outline in each room's colour; the rooms open in the list stronger). With the night preview on they
   *  are drawn above the night, like the markers. */
  _workSvg() {
    let out = this._lightSvg();
    if (this.work && (this.s.tool === "place" || this.s.tool === "doors") && !this.s.shapeEdit && this.s.layers.roomshapes !== false && this._layer("rooms") !== "off") {
      const hl = this._hlRooms();
      for (const [aid, sp0] of Object.entries(this.work.shapes || {})) {
        const c = this._roomCol(aid);
        const pts = (dfFlatShape(sp0, this._ratio()) || []).map((p) => `${p[0] * 10},${p[1] * 10}`).join(" ");
        // H23 (John 11 Dec 13:00, rule 27): one look in every step (0.15.13's faint Doors & windows look goes)
        out += hl.has(aid)
          ? `<polygon points="${pts}" fill="${c}" fill-opacity=".25" stroke="${c}" stroke-opacity=".95" stroke-width="3" vector-effect="non-scaling-stroke"/>`
          : `<polygon points="${pts}" fill="${c}" fill-opacity=".08" stroke="${c}" stroke-opacity=".85" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`;
      }
    }
    return out;
  },

  _svgOverlay() {
    const parts = [this._nightOn() ? "" : this._workSvg(), this._dwSvg()];
    const lr = this._layer("refs");
    if (this.work && lr !== "off") {
      this.work.refs.forEach((r, i) => {
        const on = lr === "full" && this.s.refSel === i;
        parts.push(`<line class="ref" x1="${r.ax * 10}" y1="${r.ay * 10}" x2="${r.bx * 10}" y2="${r.by * 10}" stroke="var(--df-primary)" stroke-width="${on ? 3.5 : 2}" ${lr === "full" ? "" : 'stroke-dasharray="6 4"'} vector-effect="non-scaling-stroke"/>`);
      });
    }
    if (this.s.tool === "measure" && this.s.m1) {
      const b = this.s.m2 || this.s.mh || this.s.m1;
      parts.push(`<line id="mline" x1="${this.s.m1.x * 10}" y1="${this.s.m1.y * 10}" x2="${b.x * 10}" y2="${b.y * 10}" stroke="#c2410c" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`);
    }
    // Room shapes (#111): every room in its own see-through colour while marking rooms.
    if (this.work && this.s.tool === "rooms" && (this.s.layers.roomshapes !== false || this.s.shapeEdit)) {
      // 0.14.9.9: a highlighted room (row clicked / hovered) stronger, the others quieter.
      const hl = this.s.shapeEdit ? new Set() : this._hlRooms();
      for (const [aid, sp0] of Object.entries(this.work.shapes || {})) {
        if (aid === this.s.shapeEdit) continue;
        const c = this._roomCol(aid);
        const on = hl.has(aid);
        const fo = !hl.size ? ".38" : on ? ".55" : ".14";
        parts.push(`<polygon points="${(dfFlatShape(sp0, this._ratio()) || []).map((p) => `${p[0] * 10},${p[1] * 10}`).join(" ")}" fill="${c}" fill-opacity="${fo}" stroke="${c}" stroke-width="${on ? 3 : 1.5}" vector-effect="non-scaling-stroke"/>`);
      }
    }
    // 0.8.2: overlaps that gluing will join (orange strips), and where Rooms meet right after gluing (green).
    if (this.work && this.s.tool === "rooms" && !this.s.shapeEdit) {
      if (this.s.glued && this.s.glueLines) {
        for (const [A, B] of this.s.glueLines) parts.push(`<line class="glline" x1="${A[0] * 10}" y1="${A[1] * 10}" x2="${B[0] * 10}" y2="${B[1] * 10}" vector-effect="non-scaling-stroke"/>`);
      } else {
        for (const st of this._glueState().strips || []) parts.push(`<polygon class="glstrip ${this.s.glueFocus === st.key ? "focus" : ""}" points="${st.pts.map((q) => `${q[0] * 10},${q[1] * 10}`).join(" ")}" vector-effect="non-scaling-stroke"/>`);
      }
    }
    if (this.work && this.s.tool === "rooms" && this.s.shapeEdit && (this.work.shapes || {})[this.s.shapeEdit]) {
      const sp = this.work.shapes[this.s.shapeEdit];
      const R = this._ratio();
      const pts = (dfFlatShape(sp, R) || []).map((p) => `${p[0] * 10},${p[1] * 10}`).join(" ");
      parts.push(`<polygon points="${pts}" fill="rgba(255,255,255,.28)" stroke="none"/>`);
      sp.forEach((p, i) => {
        const q = sp[(i + 1) % sp.length];
        // 0.15.2: a bent side is drawn as its arc.
        const side = [[p[0], p[1]], ...(Number(p[3]) ? dfArcPts([p[0], p[1] / R], [q[0], q[1] / R], Number(p[3])).map((v) => [v[0], v[1] * R]) : []), [q[0], q[1]]];
        parts.push(`<polyline points="${side.map((v) => `${v[0] * 10},${v[1] * 10}`).join(" ")}" fill="none" stroke="#b3261e" stroke-width="2" vector-effect="non-scaling-stroke"/>`);
        // 0.9: grab the edge itself and drag it: it moves straight out / in, its neighbours stretch.
        parts.push(`<line class="she" data-she="${i}" style="cursor:${Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? "ns-resize" : "ew-resize"}" x1="${p[0] * 10}" y1="${p[1] * 10}" x2="${q[0] * 10}" y2="${q[1] * 10}" stroke="transparent" stroke-width="14" vector-effect="non-scaling-stroke"><title>Drag to move this wall</title></line>`);
      });
    }
    // Device with a separate box / radio spot: dashed line when either is selected.
    const sel = this.s.sel && this.work && this.work.positions[this.s.sel];
    const phSel = String(this.s.sel || "").startsWith("ph:") && this.work && (this.work.phantoms || {})[this.s.sel.slice(3)];
    if (phSel) for (const m of phSel.members || []) {
      const q = this.work.positions[m];
      if (q) parts.push(`<line x1="${phSel.x * 10}" y1="${phSel.y * 10}" x2="${q.x * 10}" y2="${q.y * 10}" stroke="var(--primary-text-color)" stroke-width="1.4" stroke-dasharray="4 4" opacity=".7" vector-effect="non-scaling-stroke"/>`);
    }
    // Split device (#91): dashed lines from the device to the spots where its entities act.
    // 0.15.2 Device parts: slate dashed links with a light halo (they read on photo plans). The controller selected:
    // all its links strong; a part selected: only its own link strong, the others faint.
    const ctrl0 = sel && this.s.sel ? sel.of || this.s.sel : null;
    const ctrl = ctrl0; // 0.15.11: no "Connections" switch: the lines show while the controller or a part is selected
    if (ctrl && this.work.positions[ctrl]) {
      const dp = this.work.positions[ctrl];
      const one = sel && sel.of ? this.s.sel : null;
      for (const k of this._splitSpots(ctrl)) {
        const q = this.work.positions[k];
        const strong = !one || one === k;
        const xy = `x1="${dp.x * 10}" y1="${dp.y * 10}" x2="${q.x * 10}" y2="${q.y * 10}"`;
        parts.push(`<line ${xy} stroke="#fff" stroke-opacity="${strong ? 0.7 : 0.3}" stroke-width="${strong ? 4.5 : 3.5}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`);
        parts.push(`<line ${xy} stroke="var(--df-parts)" stroke-opacity="${strong ? 1 : 0.4}" stroke-width="${strong ? 2.2 : 1.5}" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`);
      }
    }
    // 0.15.10: a light moved away from its marker: a dotted grey line between them while it is selected.
    { const lp = sel && this.s.sel && this._isLight(this.s.sel) ? this.work.positions[this._lightLead(this.s.sel)] : null, ll = lp && lp.light;
      if (ll && !lp.of && Number.isFinite(ll.cx) && Number.isFinite(ll.cy)) parts.push(`<line x1="${lp.x * 10}" y1="${lp.y * 10}" x2="${ll.cx * 10}" y2="${ll.cy * 10}" stroke="#9e9e9e" stroke-width="2.2" stroke-dasharray="0.1 5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`); }
    // 0.15.2 the same device placed twice: a dotted grey line between them while either is selected.
    const selD = this.s.sel && this.byId.get(this.s.sel);
    if (sel && selD) for (const o of selD.placed_twice_with || []) {
      const q = this.work.positions[o];
      if (q) parts.push(`<line x1="${sel.x * 10}" y1="${sel.y * 10}" x2="${q.x * 10}" y2="${q.y * 10}" stroke="#9e9e9e" stroke-width="2.2" stroke-dasharray="0.1 5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`);
    }
    // Bond members placed apart (SPEC-APPLIANCE-BONDS §4): a dashed line to each, while the bond is selected.
    const selB = this.s.sel && this._bondOf(this.s.sel);
    if (sel && selB) for (const m of selB[1]) { const q = m !== this.s.sel && this.work.positions[m]; if (q && q.box) parts.push(`<line x1="${sel.x * 10}" y1="${sel.y * 10}" x2="${q.box.x * 10}" y2="${q.box.y * 10}" stroke="var(--df-primary)" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`); }
    if (sel && sel.box) parts.push(`<line x1="${sel.x * 10}" y1="${sel.y * 10}" x2="${sel.box.x * 10}" y2="${sel.box.y * 10}" stroke="var(--df-primary)" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`);
    if (this._fanLines) for (const l of this._fanLines) parts.push(`<line x1="${l[0] * 10}" y1="${l[1] * 10}" x2="${l[2] * 10}" y2="${l[3] * 10}" stroke="var(--df-primary)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`);
    return parts.join("");
  },

  _ringVars(d) {
    if (this.s.colorBy === "status") {
      const st = this._status(d);
      const c = st === "approx" ? "var(--st-ap)" : "var(--st-ok)"; // 0.15 #4: the status colours
      return { c1: c, c2: null };
    }
    if (this.s.colorBy === "none") return { c1: "var(--df-sec)", c2: null };
    const c1 = (CONN[d.conns[0]] || CONN.other).color;
    const c2 = d.conns[1] ? (CONN[d.conns[1]] || CONN.other).color : null;
    return { c1, c2 };
  },

  _visibleMarkers() {
    const out = [];
    if (!this.work) return out;
    const dwKeys = this.s.tool === "doors" ? new Set(this._dwDevices().map((x) => x.key)) : null;
    for (const [id, pos] of Object.entries(this.work.positions)) {
      const d = this.byId.get(id);
      if (!d || this.skipped.has(id) || this._bondLeader(id) !== id) continue;
      if (dwKeys && !dwKeys.has(id)) continue; // 0.15.13: Doors & windows shows only its devices
      const st = pos.approx ? "approx" : "placed";
      const b = this._bondOf(id);
      if (this.s.layers.bonds === false && (b || (d.parts && d.parts.length)) && !(b ? b[1].includes(this.s.sel) : this.s.sel === id)) continue;
      const match = b ? b[1].some((m) => this.byId.get(m) && this._markerMatch(this.byId.get(m), st)) : this._markerMatch(d, st);
      if (!match && !(b ? b[1].includes(this.s.sel) : this.s.sel === id)) continue;
      out.push({ d, pos, z: pos.z || 0 });
    }
    out.sort((a, b) => b.z - a.z);
    return out;
  },

  /** Placed devices that don't match the current filter: shown faded. */
  _dimMarkers() {
    if (!this.work || !this._filtering() || this.s.layers.others === false || this.s.tool === "doors") return [];
    const out = [];
    for (const [id, pos] of Object.entries(this.work.positions)) {
      const d = this.byId.get(id);
      if (!d || this.skipped.has(id) || this.s.sel === id || this._bondLeader(id) !== id) continue;
      const b = this._bondOf(id);
      if (b ? b[1].some((m) => this.byId.get(m) && this._markerMatch(this.byId.get(m), pos.approx ? "approx" : "placed")) : this._markerMatch(d, pos.approx ? "approx" : "placed")) continue;
      out.push({ d, pos });
    }
    return out;
  },

  _clusters() {
    const vis = this._visibleMarkers();
    const vpW = this._vpW || 800;
    const vpH = this._vpH || 500;
    const z = this.s.z;
    const clusters = [];
    for (const m of vis) {
      const c = clusters.find((c) => Math.hypot(((c.x - m.pos.x) * z * vpW) / 100, ((c.y - m.pos.y) * z * vpH) / 100) < 20);
      if (c) c.m.push(m);
      else clusters.push({ x: m.pos.x, y: m.pos.y, m: [m] });
    }
    // 0.13.9.8: when every device of a spot has a mounting height, the highest leads (shown in front, first in the list).
    for (const c of clusters) if (c.m.length > 1 && c.m.every((m) => typeof m.pos.h === "number")) c.m.sort((a, b) => b.pos.h - a.pos.h);
    return clusters;
  },

  _overlayHtml() {
    const s = this.s;
    const parts = [];
    this._fanLines = [];
    // Layer rule: the current step's layer is full, the others are faded and
    // ignore clicks (or switched off in the Layers menu).
    const lRooms = this._layer("rooms");
    const lDev = this._layer("devices");
    const lRefs = this._layer("refs");
    // Room shape being drawn (#111): corners, "+" on edges, movable toolbox.
    if (this.work && s.tool === "rooms" && s.shapeEdit && (this.work.shapes || {})[s.shapeEdit]) {
      const pts = this.work.shapes[s.shapeEdit];
      pts.forEach((p, i) => {
        parts.push(`<span class="shc" data-shc="${i}" data-x="${p[0]}" data-y="${p[1]}" title="Drag to move this corner. Alt: any angle. Double-click removes it"></span>`);
        const q = pts[(i + 1) % pts.length];
        const m = dfSideMid(p, q, this._ratio());
        parts.push(`<span class="shp ${Number(p[3]) ? "bent" : ""}" data-shp="${i}" data-x="${m[0]}" data-y="${m[1]}" title="Click: add a corner here · drag sideways: bend this wall (back to the line: straight)">+</span>`);

      });
    }
    // 0.11 Energy points: placed in Step 3 (Devices to place → Energy points); square tags, shown in every step.
    if (this.work) {
      if (this._eSrc === undefined && this._hass) {
        this._eSrc = null;
        this._hass.callWS({ type: "energy/get_prefs" }).then((p) => {
          const has = (t) => (p.energy_sources || []).some((x) => x.type === t);
          this._eSrc = has("solar") || has("battery");
          this._eHas = { __energy_panel: true, __energy_source: has("solar"), __energy_battery: has("battery") };
          // Grid: flow_from (older HA) or stat_energy_from (HA 2026.11+).
          const st = (t, keys) => (p.energy_sources || []).filter((x) => x.type === t).flatMap((x) => keys.flatMap((k) => (k === "flow_from" ? (x.flow_from || []).map((f) => f.stat_energy_from) : [x[k]])));
          this._eStats = { __energy_panel: st("grid", ["stat_energy_from", "flow_from"]).filter(Boolean), __energy_source: st("solar", ["stat_energy_from"]).filter(Boolean), __energy_battery: st("battery", ["stat_energy_from", "stat_energy_to"]).filter(Boolean) };
          this._render();
        }).catch(() => (this._eSrc = false));
      }
      for (const [eid, [lbl, tip]] of s.tool === "doors" ? [] : Object.entries(EPTS)) {
        const pos = this.work.anchors[eid];
        // Same look as on the card: a white circle with a coloured ring and its icon; the name on hover.
        if (pos) parts.push(`<span class="pin epin ${eid === "__energy_panel" ? "" : eid === "__energy_battery" ? "bat" : "src"}" data-pin="${eid}" data-x="${pos.x}" data-y="${pos.y}" title="${esc(`${lbl}: ${tip}`)}"><ha-icon icon="${EPT_ICON[eid]}"></ha-icon></span>`);
      }
    }
    // room pins (under the devices)
    const hlR = this._hlRooms();
    if (this.work && (lRooms !== "off" || s.placingRoom)) {
      for (const [aid, pos] of Object.entries(this.work.anchors)) {
        if (aid.startsWith("__energy_")) continue;
        const a = this.areaById.get(aid);
        if (lRooms === "full" || s.placingRoom) {
          // 0.15.6: a tapped room name is selected (blue ring) and carries its ×, as in Wall Lab
          const selP = s.tool === "rooms" && s.roomHl === aid && !s.placingRoom && !s.shapeEdit;
          const nm = esc(a ? a.name : aid);
          parts.push(`<span class="pin ${selP ? "sel" : ""}" data-pin="${esc(aid)}" data-x="${pos.x}" data-y="${pos.y}" title="Drag into the centre of the room">${SVG.pin}${nm}${selP ? `<button class="pinx" data-act="pinx" data-id="${esc(aid)}" title="Take ${nm} off the plan" aria-label="Take ${nm} off the plan">×</button>` : ""}</span>`);
        } else {
          // 0.14.9.7: a room open in the list but without a shape: its name gets the room's colour ring.
          const ring = hlR.has(aid) && !(this.work.shapes || {})[aid] ? ` style="opacity:1;box-shadow:0 0 0 3px ${this._roomCol(aid)}"` : "";
          parts.push(`<span class="pin lbl fade" data-x="${pos.x}" data-y="${pos.y}"${ring}>${esc(a ? a.name : aid)}</span>`);
        }
      }
    }
    // devices
    this._foc = null;
    this._seen = { stack: false, ph: false };
    if (lDev !== "off") {
      // 0.15.15 (D-13): Doors & windows fades its devices only a bit (dwf); the one selected or hovered in the list at
      // full strength
      const fade = lDev === "full" ? "" : s.tool === "doors" ? "fade dwf" : "fade";
      this._foc = fade ? null : this._focusIds();
      for (const m of this._dimMarkers()) parts.push(this._markerHtml(m.d, m.pos.x, m.pos.y, "fade"));
      for (const c of this._clusters()) {
        if (c.m.length === 1) {
          const full = s.tool === "doors" && [s.dwDev, s.dwHlDev].includes(c.m[0].d.id);
          parts.push(this._markerHtml(c.m[0].d, c.m[0].pos.x, c.m[0].pos.y, full ? "" : fade));
          continue;
        }
        const front = c.m[0];
        if (s.fan === front.d.id && !fade) {
          const r = 34;
          const vpW = this._vpW || 800;
          const vpH = this._vpH || 500;
          c.m.forEach((m, i) => {
            const a = -Math.PI / 2 + (i * 2 * Math.PI) / c.m.length;
            const fx = c.x + (Math.cos(a) * r * 100) / (vpW * s.z);
            const fy = c.y + (Math.sin(a) * r * 100) / (vpH * s.z);
            this._fanLines.push([c.x, c.y, fx, fy]);
            parts.push(this._markerHtml(m.d, fx, fy));
          });
          continue;
        }
        if (!fade) this._seen.stack = true;
        parts.push(this._clusterHtml(c, front, fade));
        if (s.stack === front.d.id && !fade) parts.push(this._stackPopHtml(c));
      }
      // separate box / radio spots (#23): small square, draggable in the Place step
      for (const [id, pos] of Object.entries(this.work.positions)) {
        const d = this.byId.get(id);
        if (!pos.box || !d || this.skipped.has(id)) continue;
        parts.push(`<button class="bx ${fade} ${s.sel === id ? "sel" : ""}" data-box="${esc(id)}" data-x="${pos.box.x}" data-y="${pos.box.y}" aria-label="${esc(this._bondOf(id) ? `${d.name}: placed apart from its bond` : `Split device: box of ${d.name}`)}" ${fade ? 'tabindex="-1"' : ""}><span class="tip">${esc(this._bondOf(id) ? `${d.name} · placed apart (Network, Health)` : `${d.name} · box / radio`)}</span></button>`);
      }
      // Light shape handles (#74) for the selected light.
      if (s.sel && this.work.positions[s.sel] && !fade && this._isLight(s.sel)) parts.push(this._shapeHandles(this._shape(s.sel), s.sel));
      if (s.sel && this.work.positions[s.sel] && !fade && this._climateEnt(s.sel) && this._canCool(this._climateEnt(s.sel))) {
        const c = this._air(s.sel);
        if (c.type === "cone") {
          // 0.7.7: both ends of the unit (drag them onto the real AC on the wall) + the reach.
          const g = airGeom(c, this._ratio());
          parts.push(`<span class="ahd" data-ah="1" data-x="${g.e1[0]}" data-y="${g.e1[1]}" title="Drag: one end of the AC unit"></span><span class="ahd" data-ah="2" data-x="${g.e2[0]}" data-y="${g.e2[1]}" title="Drag: the other end of the AC unit"></span><span class="ahd" data-ah="r" data-x="${g.tip[0]}" data-y="${g.tip[1]}" title="Drag: how far the air flows (and to which side)"></span>`);
        }
      }
      // 0.12.2: device pictures, as on the card. 0.12.6: drawn by the card's own renderer (window.__dfcPic): tint,
      // inset, looks and the animated Highlight exactly as on the card. The selected one follows "Preview".
      const PR = window.__dfcPic;
      let picCss = false;
      const bodies = [...Object.entries(this.work.positions), ...Object.entries(this.work.phantoms || {}).map(([k, v]) => [`ph:${k}`, v])];
      for (const [pid, p] of bodies) {
        if (!p.pic || !Number.isFinite(p.x)) continue;
        const url = this._picUrl(p.pic.src);
        if (!url) continue;
        const isSel = pid === this._bodyId(s.sel);
        let inner = this._picThumb(p.pic.src, p.pic.tint);
        if (PR) {
          const pv = isSel ? s.picPrev || "on" : "on";
          const st = pv === "hl" ? "on" : pv;
          const look = (p.pic.looks || {})[st] || PIC_DEF[st];
          const hl = pv === "hl" && p.pic.hl && p.pic.hl.look ? p.pic.hl : null;
          inner = look === "hidden" ? "" : PR.html({ p: { ...p.pic, w: 100, r: 0 }, url, look, hl, x: 50, y: 50 });
          if (!picCss) parts.push(`<style>${PR.css}</style>`);
          picCss = true;
        }
        // The picture follows the Devices layer like its marker (faded outside Place devices).
        parts.push(`<span class="pici ${PR ? "pr" : ""} ${isSel ? "sel" : ""} ${fade}" data-x="${p.x}" data-y="${p.y}" data-w="${p.pic.w}" style="aspect-ratio:${p.pic.ar};transform:translate(-50%,-50%) rotate(${p.pic.r || 0}deg)">${inner}</span>`);
        // 0.15 step 2: the selected picture is sized and turned on the plan: a corner resizes (proportions kept),
        // the round handle above it turns it.
        if (isSel && fade === "") for (const h of this._picHandles(p)) parts.push(`<span class="${h.k === "rot" ? "prh" : "pch"}" data-pich="${h.k}" data-x="${h.x}" data-y="${h.y}" title="${h.k === "rot" ? "Drag to turn the picture (Shift: 15° steps)" : "Drag to resize the picture"}"></span>`);
      }
      // 0.12.1: the selected device's touch area (a box around the marker) and its corner handle.
      const tb = s.sel && this._bodyId(s.sel);
      const tbr = tb && this._bodyRec(tb);
      if (tbr && !fade && tbr.touch) {
        const p = tbr;
        const { w, h } = p.touch;
        parts.push(`<span class="tza" data-x="${p.x - w / 2}" data-y="${p.y - h / 2}" data-w="${w}" data-h="${h}"></span><span class="lhd" data-th="1" data-x="${p.x + w / 2}" data-y="${p.y + h / 2}" title="Drag to size the touch area to the device drawn in your plan"></span>`);
      }
      // Phantoms (#60): bigger, inverted, dashed; members stay where they are.
      if ((s.layers.phantoms !== false || String(s.sel).startsWith("ph:")) && s.tool !== "doors") {
        for (const [pid, ph] of Object.entries(this.work.phantoms || {})) {
          if (!fade) this._seen.ph = true;
          const n = (ph.members || []).filter((m) => this.work.positions[m]).length;
          parts.push(this._phantomHtml(pid, ph, n, fade));
        }
      }
      // devices that no longer exist in HA
      for (const id of this._missingIds()) {
        const pos = this.work.positions[id];
        parts.push(`<button class="mk missing ${fade} ${s.sel === id ? "sel" : ""}" data-mk="${esc(id)}" data-x="${pos.x}" data-y="${pos.y}" style="--c1:var(--df-sec)" aria-label="Device removed from Home Assistant"><span class="ring">?</span><span class="tip">Device removed from Home Assistant</span></button>`);
      }
    }
    // placing ghost
    if ((s.placing || s.placingRoom || s.placingBox) && s.hover) {
      const pb = s.placingBox ? s.placingBox.split("|") : null;
      const d = (s.placing || pb) && this.byId.get(s.placing || pb[0]);
      const name = d ? (pb ? `${d.name} · ${pb[1] || "box / radio"}` : d.name) : (this.areaById.get(s.placingRoom) || {}).name || (EPTS[s.placingRoom] || [])[0];
      // 0.15.8: a room name being carried looks like the name it becomes (the target mark is the crosshair's)
      if (s.placingRoom && !EPTS[s.placingRoom]) parts.push(`<span class="ghost gpin" id="ghost" data-x="${s.hover.x}" data-y="${s.hover.y}">${SVG.pin}${esc(name)}</span>`);
      else parts.push(`<span class="ghost" id="ghost" data-x="${s.hover.x}" data-y="${s.hover.y}"><span class="c"></span><span class="n">${esc(name)}</span></span>`);
    }
    // saved measurements: editable in the Measure step, a faded "2.40 m" otherwise
    if (this.work && lRefs !== "off") {
      this.work.refs.forEach((r, i) => {
        const mx = (r.ax + r.bx) / 2;
        const my = (r.ay + r.by) / 2;
        if (lRefs === "full") {
          parts.push(`<span class="rh" data-rh="${i}" data-end="a" data-x="${r.ax}" data-y="${r.ay}" title="Drag to adjust"></span><span class="rh" data-rh="${i}" data-end="b" data-x="${r.bx}" data-y="${r.by}" title="Drag to adjust"></span>`);
          parts.push(`<span class="reflbl edit ${s.refSel === i ? "on" : ""}" data-refl="${i}" data-x="${mx}" data-y="${my}" title="Click to change or delete · drag to move">${r.length.toFixed(2)} m · ${r.dir === "h" ? "horizontal" : "vertical"}</span>`);
          if (s.refSel === i) {
            parts.push(`<div class="refpop" id="refpop" data-x="${mx}" data-y="${my}"><span>${r.dir === "h" ? "Horizontal" : "Vertical"}</span>
              <label>Length <input id="reflen" inputmode="decimal" value="${esc(s.refLen)}"> m</label>
              <button data-act="refsave">${SVG.check}Save</button><button class="del" data-act="refdel" title="Delete this measurement" aria-label="Delete this measurement">${SVG.trash}</button></div>`);
          }
        } else {
          parts.push(`<span class="reflbl fade" data-x="${mx}" data-y="${my}">${r.length.toFixed(2)} m</span>`);
        }
      });
    }
    // measuring a new line
    if (s.tool === "measure" && s.m1) {
      const end = s.m2 || s.mh || s.m1;
      parts.push(`<span class="mh" data-mh="a" data-x="${s.m1.x}" data-y="${s.m1.y}" title="Drag to move this end. Alt: any angle"></span>`);
      if (s.m2) parts.push(`<span class="mh" data-mh="b" data-x="${s.m2.x}" data-y="${s.m2.y}" title="Drag to move this end. Alt: any angle"></span>`);
      parts.push(`<div class="mbox" id="mbox" data-x="${(s.m1.x + end.x) / 2}" data-y="${(s.m1.y + end.y) / 2}">${this._mboxInner()}</div>`);
    }
    parts.push(this._dwLayerHtml()); // 0.15.13: Doors & windows: badges, the selected one's name, its ends
    parts.push(this._fxHtml()); // 0.13.3: light above the pictures, whatever layers are shown
    return parts.join("");
  },

  /** Positions whose device is gone from HA (not merged into another device). */
  /** The filter popup stays inside the right column (it scrolls, Done stays visible). */
  _fitPop() {
    // 0.14.9.11: the Layers panel fits in the plan area below its button (the canvas clips it otherwise).
    const lp = this.shadowRoot && this.shadowRoot.querySelector(".layerpop");
    const cv = lp && lp.closest(".canvas");
    if (lp && cv) lp.style.maxHeight = `${Math.max(160, cv.getBoundingClientRect().bottom - lp.getBoundingClientRect().top - 10)}px`;
    // ⓘ explanations: next to their button, inside the window.
    const ip = this.shadowRoot && this.shadowRoot.querySelector(".ipop");
    if (ip) {
      const btn = this.shadowRoot.querySelector(".itip.on");
      if (!btn) return;
      const b = btn.getBoundingClientRect();
      const h = ip.offsetHeight;
      ip.style.left = `${Math.max(8, Math.min(window.innerWidth - ip.offsetWidth - 8, b.right - ip.offsetWidth))}px`;
      ip.style.top = `${b.bottom + 6 + h > window.innerHeight ? Math.max(8, b.top - h - 6) : b.bottom + 6}px`;
    }
    const pop = this.shadowRoot && this.shadowRoot.querySelector(".side .pop");
    const side = pop && pop.closest(".sidecol");
    if (!pop || !side) return;
    const room = side.getBoundingClientRect().bottom - pop.getBoundingClientRect().top - 10;
    pop.style.maxHeight = `${Math.max(160, room)}px`;
  },

  /** Split device (#91): entity spots ("entity:<id>" with `of`) get a list-less item. */
  _syncSplit() {
    if (!this.work || !this.byId) return;
    for (const [key, pos] of Object.entries(this.work.positions)) {
      if (!pos.of || !key.startsWith("entity:")) continue;
      const old = this.byId.get(key);
      if (old && old.split && old.as === (pos.as || "")) continue;
      const eid = key.slice(7);
      const dev = this.byId.get(pos.of);
      const ent = dev && (dev.entities || []).find((e) => e.entity_id === eid);
      const item = {
        id: key, entity_id: eid, loose: true, split: true, of: pos.of, as: pos.as || "",
        name: (ent && ent.name !== eid && ent.name) || entName(this._hass, eid),
        manufacturer: null, model: null, area_id: dev ? dev.area_id : null, area_name: dev ? dev.area_name : null,
        floor_id: dev ? dev.floor_id : null, integration: null, conns: [], virtual: false,
        group: pos.as === "light" || eid.startsWith("light.") ? "lights" : pos.as === "fan" ? "climate" : "plugs_switches",
        physical: false, main_entity: eid, entities: [], merged: [], parts: [], search: eid,
      };
      if (old) this.devices = this.devices.filter((x) => x !== old);
      this.devices.push(item);
      this.byId.set(key, item);
    }
  },

  /** Entities of a device that can act somewhere else (#91). */
  _switchables(d) {
    return (d.entities || []).filter((e) => !e.other && ["light", "switch", "cover", "fan", "climate", "valve"].includes(e.domain));
  },

  /** 0.15.10: a member of a split device on the plan: a part, or a controller with a part placed. */
  _splitMember(d) {
    if (!d || !this.work) return false;
    const pos = this.work.positions[d.id];
    return !!(pos && pos.of && this.work.positions[pos.of]) || this._splitSpots(d.id).length > 0;
  },

  _splitSpots(devId) {
    if (!this.work) return [];
    return Object.entries(this.work.positions).filter(([k, p]) => p.of === devId && k.startsWith("entity:")).map(([k]) => k);
  },

  _missingIds() {
    if (!this.work) return [];
    return Object.keys(this.work.positions).filter((id) => !this.byId.has(id) && !this.mergedInto[id] && !this.partOf[id]);
  },

  _markerHtml(d, x, y, fade = "") {
    const s = this.s;
    const pos = this.work.positions[d.id];
    const v = this._ringVars(d);
    const b = this._bondOf(d.id);
    const members = b ? b[1].filter((m) => this.work.positions[m]) : [d.id];
    const selHere = members.includes(s.sel);
    const auto = !b && d.parts && d.parts.length ? d.parts.length + 1 : 0;
    const gf = this._foc && !fade && !members.some((m) => this._foc.has(m)) ? "gfade" : "";
    const cls = ["mk", fade, gf, v.c2 ? "two" : "", pos && pos.approx ? "approx" : "", selHere ? "sel" : "", members.includes(s.flash) ? "flash" : "", b || auto ? "bond" : "", y < 9 ? "tipbelow" : ""].join(" ");
    const names = members.map((m) => (this.byId.get(m) || {}).name || m);
    const bname = b ? this._bondName(b) : "";
    const tip = b ? `<b>${esc(bname)}</b> · bonded${this._shortNames(names).map((n) => `<br>${esc(n)}`).join("")}` : esc(d.name) + (auto ? ` · bonded ×${auto}` : "");
    return `<button class="${cls}" data-mk="${esc(d.id)}" data-x="${x}" data-y="${y}" style="--c1:${v.c1};--c2:${v.c2 || "transparent"}" aria-label="${esc(b ? `Bonded: ${bname} (${names.join(", ")})` : d.name)}" ${fade ? 'tabindex="-1"' : ""}>
      <span class="ring">${b && this._bondMeta(b[0]).icon ? `<ha-icon icon="${esc(this._bondMeta(b[0]).icon)}"></ha-icon>` : this._iconHtml(d)}</span>${b ? `<span class="count bondc">×${members.length}</span>` : auto ? `<span class="count bondc">×${auto}</span>` : ""}${this._splitMember(d) ? `<span class="count spl" title="Split device: one device, placed where each part acts"><ha-icon icon="mdi:source-branch"></ha-icon></span>` : ""}<span class="tip ${b ? "multi" : ""}">${tip}${pos && pos.approx ? " · approx" : ""}</span></button>`;
  },

  /** Several separate devices on one spot (0.14.9.11: a function, so the marker guide uses the real look). */
  _clusterHtml(c, front, fade = "") {
    const s = this.s;
    const anySel = c.m.some((m) => m.d.id === s.sel);
    const v = this._ringVars(front.d);
    const names = c.m.map((m) => m.d.name).join(" · ");
    const gf = this._foc && !c.m.some((m) => this._foc.has(m.d.id)) ? "gfade" : "";
    const selD = anySel && c.m.find((m) => m.d.id === s.sel);
    return `<button class="mk ${fade} ${gf} ${anySel ? "sel" : ""} ${v.c2 ? "two" : ""} ${front.pos.approx ? "approx" : ""} ${c.y < 9 ? "tipbelow" : ""}" data-cluster="${esc(front.d.id)}" data-x="${c.x}" data-y="${c.y}" style="--c1:${v.c1};--c2:${v.c2 || "transparent"}" aria-label="${esc(c.m.length + " devices: " + names)}" ${fade ? 'tabindex="-1"' : ""}>
          <span class="ring">${this._iconHtml(front.d)}</span><span class="count stk">${c.m.length}</span><span class="tip">${esc(selD ? selD.d.name : names)}</span></button>`;
  },

  /** A phantom marker (0.14.9.11: a function, for the marker guide too). */
  _phantomHtml(pid, ph, n, fade = "") {
    const sel = this.s.sel === `ph:${pid}`;
    return `<button class="mk ph ${n < 2 ? "empty" : ""} ${sel ? "sel" : ""} ${fade && !sel ? "fade" : ""}" data-ph="${esc(pid)}" data-x="${ph.x}" data-y="${ph.y}" aria-label="${esc(`Phantom: ${ph.name || "Phantom"}`)}"><span class="ring"><ha-icon icon="${esc(ph.icon || "dfp:phantom")}"></ha-icon></span>${n ? `<span class="count phc">${n}</span>` : ""}<span class="tip">${esc(`Phantom · ${ph.name || "Phantom"}${n < 2 ? " · drag devices onto it" : ""}`)}</span></button>`;
  },

  _stackPopHtml(c) {
    const rows = c.m.map((m) => `<button class="si" data-act="stackpick" data-id="${esc(m.d.id)}"><span class="ico">${this._iconHtml(m.d)}</span>${esc(this._bondOf(m.d.id) ? this._bondName(this._bondOf(m.d.id)) : m.d.name)}</button>`).join("");
    return `<div class="stackpop" data-x="${c.x}" data-y="${c.y}" role="dialog" aria-label="Devices on this spot"><div class="sh">${c.m.length} on this spot · not bonded<button class="link" data-act="stackfan" data-id="${esc(c.m[0].d.id)}">Spread out to drag</button></div>${rows}</div>`;
  },

  _mboxInner() {
    const s = this.s;
    const end = s.m2 || s.mh;
    if (!end) return "";
    const dir = this._dirOf(s.m1, end);
    const sc = this._scale();
    const missingDir = this.work.refs.length === 1 && this.work.refs[0].dir !== dir;
    const ask = !!s.m2 && (!sc.x || s.ask || (missingDir && !s.skipAuto));
    const straight = this._isStraight(s.m1, end);
    if (ask) {
      return `<span>${dir === "h" ? "Horizontal" : "Vertical"}${straight ? " ✓" : ""}</span>
        <label>Real length <input id="lenin" inputmode="decimal" placeholder="metres" value="${esc(s.lenInput)}" title="${sc.x ? "Estimate from your other measurement: type the real length" : "Type the real length in metres"}"> m</label>
        <button data-act="setscale">Set scale</button>${sc.x ? `<button class="lk" data-act="justmeasure">Just measure</button>` : ""}<button class="x" data-act="cancelline" title="Discard this line (Esc)" aria-label="Discard this line">✕</button>`;
    }
    const x = s.m2 ? `<button class="x" data-act="cancelline" title="Discard this line (Esc)" aria-label="Discard this line">✕</button>` : "";
    if (!s.m2) return this._lineBoxInner(s.m1, end, !!s.mAlt); // O-17: while drawing, the same box as every line
    if (!sc.x) return `<span>${dir === "h" ? "Horizontal" : "Vertical"}${straight ? " ✓" : ""}</span>${x}`;
    const m = this._distM(s.m1, end);
    return `<b>${m.toFixed(2)} m</b>${straight ? `<span>${dir === "h" ? "horizontal ✓" : "vertical ✓"}</span>` : ""}${s.m2 ? `<button class="lk" data-act="usescale">Use as scale</button>` : ""}${x}`;
  },

  _dirOf(a, b) {
    const p = this._plan();
    const dx = Math.abs(((b.x - a.x) * p.width) / 100);
    const dy = Math.abs(((b.y - a.y) * p.height) / 100);
    return dx >= dy ? "h" : "v";
  },

  _isStraight(a, b) {
    return Math.abs(a.x - b.x) < 1e-6 || Math.abs(a.y - b.y) < 1e-6;
  },

  /** O-16 (John 11 Dec 13:16-13:19): one rule in DF: a line within a few degrees of horizontal or vertical (the plan's
   *  real proportions) is made exactly so; walls truly at an angle are far outside that. Alt (⌥): as it is, everywhere
   *  (Measure, room corners, doors and windows). */
  _axisOf(a, b) {
    const p = this._plan() || { width: 1, height: 1 };
    const ang = Math.abs((Math.atan2(((b.y - a.y) * p.height) / 100, ((b.x - a.x) * p.width) / 100) * 180) / Math.PI);
    return ang < OP_STRAIGHT || ang > 180 - OP_STRAIGHT ? "h" : Math.abs(ang - 90) < OP_STRAIGHT ? "v" : null;
  },

  _snapPoint(a, b, alt) {
    if (alt || !a) return b;
    const ax = this._axisOf(a, b);
    return ax === "h" ? { x: b.x, y: a.y } : ax === "v" ? { x: a.x, y: b.y } : b;
  },

  /** The same for a whole line (a door or window DF found, one moved or snapped): turned around its middle. */
  _straightLine(o) {
    const ax = this._axisOf({ x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 }), f = (v) => +v.toFixed(3);
    if (ax === "h") {
      const y = f((o.y1 + o.y2) / 2);
      return { ...o, y1: y, y2: y };
    }
    if (ax === "v") {
      const x = f((o.x1 + o.x2) / 2);
      return { ...o, x1: x, x2: x };
    }
    return o;
  },

  /** O-17: the box beside a line being dragged (Measure's own): its length once the plan is measured, straight or not,
   *  and the key that frees it. */
  _lineBoxInner(a, b, alt) {
    const sc = this._scale(), m = sc.x ? this._distM(a, b) : 0, ax = this._isStraight(a, b) ? this._dirOf(a, b) : null;
    return `${m ? `<b>${m.toFixed(2)} m</b>` : ""}${alt ? "<span>Any angle</span>" : `${ax ? `<span>${ax === "h" ? "Horizontal ✓" : "Vertical ✓"}</span>` : ""}<span class="mhint">Alt: any angle</span>`}`;
  },

  /** 0.14.9.9/10: the legend, only in Place devices and only for what is
   * on the plan; a layer of its own (Layers → Legend). Starts collapsed (swatches only). A colour chip is the list's
   * filter (one state); hover previews. Marker chips (bonded, same spot, phantom) explain; the ⓘ opens the marker guide. */
  _footHtml() {
    const s = this.s;
    if (!this.work || s.layers.legend === false) return "";
    if (s.tool === "doors") return this._dwFootHtml(); // 0.15.14 (H5): one Legend, every step that needs one
    if (s.tool !== "place") return "";
    const cb = s.colorBy;
    const used = new Set();
    let two = false;
    let approx = false;
    let placed = false;
    let bond = false;
    let split = false;
    for (const [id, pos] of Object.entries(this.work.positions)) {
      const d = this.byId.get(id);
      if (!d || this.skipped.has(id) || this._bondLeader(id) !== id) continue;
      if (pos.approx) approx = true;
      else placed = true;
      if (d.conns[1]) two = true;
      if (this._bondOf(id) || (d.parts && d.parts.length)) bond = true;
      if (this._splitMember(d)) split = true;
      for (const c of d.conns.slice(0, 2)) used.add(CONN[c] ? c : "other");
      if (!d.conns.length) used.add("other");
    }
    const seen = this._seen || {};
    // 0.14.9.13: legend chips are labels, not filters (hovering one still shows its markers on the plan).
    const chip = (lg, swatch, label) => `<span class="lgchip" data-lg="${lg}" title="${esc(label)}">${swatch}<span class="lgl">${esc(label)}</span></span>`;
    const ring = (st) => `<i style="${st}"></i>`;
    const badge = (cls, t) => `<b class="lgbadge ${cls}">${t}</b>`;
    const out = [];
    if (cb === "conn") {
      for (const c of CONN_ORDER) if (used.has(c)) out.push(chip(`c:${c}`, ring(`border-color:${CONN[c].color}`), CONN[c].label));
      if (two) out.push(chip("two", ring("border-color:#2563eb;box-shadow:0 0 0 2px var(--df-card),0 0 0 4px #7c3aed"), "Two connections"));
    } else if (cb === "status" && placed) out.push(chip("s:placed", ring("border-color:var(--st-ok)"), "Confirmed"));
    if (approx) out.push(chip("s:approx", ring(`border-style:dashed;border-color:${cb === "status" ? "var(--st-ap)" : "var(--df-sec)"}`), "Approximate"));
    const mk = [];
    if (bond && s.layers.bonds !== false) mk.push(chip("bond", badge("bondc", "×2"), "Bonded"));
    if (seen.stack) mk.push(chip("stack", badge("stk", "2"), "Same spot"));
    if (seen.ph) mk.push(chip("ph", badge("phc", "2"), "Phantom"));
    if (split) mk.push(chip("split", `<b class="lgbadge spl"><ha-icon icon="mdi:source-branch"></ha-icon></b>`, "Split"));
    const all = out.concat(mk, this._lgLayerChips());
    const open = s.legendOpen !== false; // LG-3 (John 02:54): open at first; ^ folds it to its title, and back
    return `<div class="planfoot"><div class="lgcard ${open ? "open" : ""}">
      <div class="lgleft"><div class="lghd"><span class="asi"><ha-icon icon="mdi:map-legend"></ha-icon></span><b>Legend</b><button class="lginfo" data-act="mkhelp" aria-label="Understanding device markers" title="Understanding device markers">i</button>
        <span style="flex:1"></span>${all.length ? `<button class="small" data-act="lgtog" aria-expanded="${open}" aria-label="${open ? "Collapse" : "Expand"} the legend"><span class="${open ? "flip" : ""}" style="display:flex">${SVG.down}</span></button>` : `<span class="lgnone">Nothing to explain on this plan</span>`}</div>
        ${open && all.length ? `<div class="lgchips">${all.join("")}</div>` : ""}</div>
      </div></div>`;
  },

  /** 0.15.15 (H11, rule 24): the Legend explains everything the plan shows: after the step's own codes, one entry per
   *  other layer switched on in Layers whose look needs explaining (the same layer rules as the menu), each swatch as
   *  the plan draws it. */
  _lgLayerChips() {
    const s = this.s, w = this.work || {}, out = [];
    const chip = (k, swatch, label) => `<span class="lgchip" data-lg="ly:${k}" title="${esc(label)}">${swatch}<span class="lgl">${esc(label)}</span></span>`;
    const roomsOn = this._layer("rooms") !== "off";
    // 0.15.16 (H11b): the devices as a small faded marker, approximate ones with the dashed ring, as the plan draws them
    const dws = s.tool === "doors" && this._layer("devices") !== "off" ? this._dwDevices().map((x) => w.positions && w.positions[x.key]).filter(Boolean) : [];
    if (dws.length) out.push(chip("devices", `<span class="lgmk"><ha-icon icon="mdi:door"></ha-icon></span>`, "Door & window devices"));
    if (dws.some((p) => p.approx)) out.push(`<span class="lgchip" data-lg="ly:approx" title="Approximate place: DF put it next to its door or window. Refine it in Place devices."><span class="lgmk ap"></span><span class="lgl">Approximate place</span></span>`);
    // H11b: Room shapes as the plan draws them (_workSvg): light fill, dashed "6 4" edge, square corners; fainter in step 3
    // C-4: Place devices draws the doors and windows set up in step 3: each kind as it is drawn
    if (s.tool === "place" && s.layers.openings !== false) {
      const seen = new Set();
      for (const o of this._dwAll().filter((q) => this._dwDone1(q))) {
        const mo = this._dwMove(o), key = `${o.k}:${mo}:${o.pn || 1}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(chip(`op:${key}`, opTile({ k: o.k, mo, pn: o.pn || 1, mt: o.k === "door" ? o.mt : undefined, sd: o.sd, st: {} }, 44, 20), this._dwSum(o)));
      }
    }
    const dw = s.tool === "doors";
    if ((s.tool === "place" || dw) && roomsOn && s.layers.roomshapes !== false && Object.keys(w.shapes || {}).length) out.push(chip("roomshapes", `<svg class="lgln" width="28" height="18" viewBox="0 0 28 18" aria-hidden="true"><rect x="2" y="2" width="24" height="14" fill="var(--df-sec)" fill-opacity="0.08" stroke="var(--df-sec)" stroke-opacity="0.95" stroke-width="2" stroke-dasharray="6 4"/></svg>`, "Room shapes"));
    if ((s.tool === "rooms" || s.tool === "doors") && roomsOn && s.layers.walls === true && this._rdWallsPic()) out.push(chip("walls", `<span class="lgwall"></span>`, "Walls DF read from your plan"));
    if (this._layer("refs") !== "off" && (w.refs || []).length) out.push(chip("refs", `<svg class="lgln" width="30" height="12" viewBox="0 0 30 12" aria-hidden="true"><path d="M5 3v6M25 3v6M5 6h20" stroke="var(--df-primary)" stroke-width="1.6" fill="none"/></svg>`, "Measurements"));
    return out;
  },

  /** 0.14.9.11: "Understanding device markers", two groups. Every example is
   * drawn by the plan's own marker functions (_markerHtml, _clusterHtml, _phantomHtml) on a borrowed state, so the
   * guide always shows what the plan shows. */
  _mkDemo(build, colorBy = "conn") {
    const s = this.s;
    const keep = { work: this.work, byId: this.byId, sel: s.sel, colorBy: s.colorBy, flash: s.flash, foc: this._foc, skipped: this.skipped };
    const byId = new Map();
    this.work = { positions: {}, bonds: {}, bond_meta: {}, phantoms: {} };
    this.byId = byId;
    this.skipped = new Set();
    this._foc = null;
    Object.assign(s, { sel: null, colorBy, flash: null });
    const dev = (id, conns, extra = {}) => {
      const d = { id, name: extra.name || "Router", conns, icon: "mdi:router-wireless", main_entity: null, parts: [], ...extra };
      byId.set(id, d);
      this.work.positions[id] = { x: 50, y: 50, ...(extra.approx ? { approx: true } : {}) };
      return d;
    };
    try {
      return build(dev);
    } catch (_e) {
      return "";
    } finally {
      Object.assign(s, { sel: keep.sel, colorBy: keep.colorBy, flash: keep.flash });
      this.work = keep.work;
      this.byId = keep.byId;
      this.skipped = keep.skipped;
      this._foc = keep.foc;
    }
  },

  _mkHelpHtml() {
    // 0.14.9.12: real devices in every example (bulbs, hub / router / switch, plugs); a narrow picture column
    // for the appearance rows and a wider one for the relationships.
    const box = (h, cls = "") => `<span class="mkdemo ${cls}">${h.replace(/ data-(mk|cluster|ph)="[^"]*"/g, "").replace(/<button /g, '<span role="img" ').replace(/<\/button>/g, "</span>")}</span>`;
    const one = (conns, icon, extra = {}, sel = false, cb = "conn") => box(this._mkDemo((dev) => {
      const d = dev("demo", conns, { demoIcon: icon, ...extra });
      if (sel) this.s.sel = "demo";
      return this._markerHtml(d, 50, 50);
    }, cb));
    const bond = (n) => box(this._mkDemo((dev) => {
      const ids = Array.from({ length: n }, (_, i) => dev(`b${i}`, ["zigbee"], { name: "Ceiling lamp", demoIcon: "mdi:lightbulb" }).id);
      this.work.bonds = { lamp: ids };
      this.work.bond_meta = { lamp: { name: "Ceiling lamp", icon: "mdi:ceiling-light" } };
      return this._markerHtml(this.byId.get(ids[0]), 50, 50);
    }));
    const stack = (icons) => box(this._mkDemo((dev) => {
      const m = icons.map((ic, i) => ({ d: dev(`s${i}`, ["network"], { demoIcon: ic }), pos: this.work.positions[`s${i}`] }));
      return this._clusterHtml({ m, x: 50, y: 50 }, m[0]);
    }));
    const ph = (n) => box(this._mkDemo(() => this._phantomHtml("demo", { name: "House power", icon: "mdi:flash", x: 50, y: 50 }, n)));
    const small = (icons, conns = ["network"], join = "") => box(this._mkDemo((dev) => icons.map((ic, i) => this._markerHtml(dev(`m${i}`, conns, { demoIcon: ic }), 50, 50)).join(join)), "few");
    const sign = (t) => `<span class="mkarr" aria-hidden="true">${t}</span>`;
    // 0.15.11: a split device, drawn by the plan's own markers: the controller (light-switch icon), its parts, the
    // deep rose badge on each and a dashed deep rose line between them.
    const split = (icons) => box(this._mkDemo((dev) => {
      icons.forEach((ic, i) => {
        const id = `entity:demo.p${i}`;
        this.byId.set(id, { id, name: "Part", conns: ["zigbee"], split: true, entity_id: `light.p${i}`, demoIcon: ic, parts: [] });
        this.work.positions[id] = { x: 50, y: 50, of: "ctl" };
      });
      const c = dev("ctl", ["zigbee"], { name: "Controller", demoIcon: "mdi:light-switch" });
      const line = `<svg class="mkspl" width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="var(--df-parts)" stroke-width="2" stroke-dasharray="4 3"/></svg>`;
      const parts = `<span class="mkdemo ${icons.length > 1 ? "few" : ""}">${icons.map((_, i) => this._markerHtml(this.byId.get(`entity:demo.p${i}`), 50, 50)).join("")}</span>`;
      return this._markerHtml(c, 50, 50) + line + parts;
    }), "mkspl2");
    const chips = CONN_ORDER.filter((c) => CONN[c]).map((c) => `<span class="lgchip"><i style="border-color:${CONN[c].color}"></i><span class="lgl">${esc(CONN[c].label)}</span></span>`).join("");
    const row = (m, t, d, how = "", extra = "", cls = "") => `<div class="mkrow ${cls}">${m}<span class="mkt"><b>${t}</b><small>${d}</small>${how ? `<small class="mkhow">${how}</small>` : ""}${extra}</span></div>`;
    const plugs = ["mdi:power-socket-eu", "mdi:power-socket-eu", "mdi:power-socket-eu"];
    // 0.15 #16: the status colours too (green = confirmed, amber dashed = approximate); the row of the
    // current Colour by comes first.
    const stChips = `<span class="lgchip"><i style="border-color:var(--st-ok)"></i><span class="lgl">Confirmed</span></span><span class="lgchip"><i style="border-color:var(--st-ap);border-style:dashed"></i><span class="lgl">Approximate</span></span>`;
    const isSt = this.s.colorBy === "status";
    const connRow = row(one(["network"], "mdi:router-wireless"), "Connection type", `The ring colour shows how the device connects.${isSt ? " Switch Colour by to Connection to colour the rings this way." : ""}`, "", `<span class="lgchips">${chips}</span>`);
    const statusRow = row(one(["network"], "mdi:router-wireless", {}, false, "status"), "Status", `The ring colour shows if the position is confirmed or still approximate.${isSt ? "" : " Switch Colour by to Status to colour the rings this way."}`, "", `<span class="lgchips">${stChips}</span>`);
    return `<div class="modal" data-act="modalbg"><div class="dialog stickyacts mkhelp" role="dialog" aria-modal="true" aria-label="Understanding device markers">
      <div class="inchd"><span class="asi big"><ha-icon icon="mdi:map-legend"></ha-icon></span><span class="ast"><h2>Understanding device markers</h2><small>A visual guide to your floorplan</small></span><button class="small" data-act="dlgx" aria-label="Close">✕</button></div>
      <div class="mkgrp mkapp"><div class="ash">Marker appearance</div>
      ${this.s.colorBy === "status" ? statusRow + connRow : connRow + statusRow}
      ${row(one(["matter", "network"], "mdi:lightbulb"), "Two connections", "Two rings: the device uses two connections, e.g. a Matter device that also runs on Wi-Fi.")}
      ${row(one(["zigbee"], "mdi:thermometer", { approx: true }, false, "status"), "Approximate position", "Placed automatically in its room (dashed amber ring). Drag it to where it really is, or confirm it.")}
      ${row(one(["network"], "mdi:router-wireless", {}, true), "Selected device", "Its name stays on the plan while its inspector is open.", "", "", "selrow")}</div>
      <div class="mkgrp mkrel"><div class="ash">Device relationships</div>
      ${row(`<span class="mkpair">${small(["mdi:lightbulb", "mdi:lightbulb", "mdi:lightbulb"], ["zigbee"])}${sign("→")}${bond(3)}</span>`, "Bonded devices", "Several devices or sensors representing one device on the plan, shown as one marker. E.g. three bulbs of one ceiling lamp, or a 3D printer with its filament unit.", "To create one, drag a device onto another (2 or more).")}
      ${row(`<span class="mkpair">${stack(["mdi:hub", "mdi:router-wireless", "mdi:switch"])}${sign("⇄")}${small(["mdi:hub", "mdi:router-wireless", "mdi:switch"])}</span>`, "Same spot (stacked devices)", "Separate devices placed on the same spot; they stay separate. E.g. a hub and a router on one shelf. Click to fan them out.", "Happens when you drop a device on another and choose Keep separate.")}
      ${row(`<span class="mkpair">${split(["mdi:lightbulb"])}</span>`, "Split device: one part", "A switch or relay that controls a light or shutter located elsewhere. Place the controller and the part where each one is; the dashed line shows while one of them is selected.", "To create one: in the device's Advanced section, choose Place a part elsewhere.")}
      ${row(`<span class="mkpair">${split(["mdi:lightbulb", "mdi:lightbulb", "mdi:window-shutter"])}</span>`, "Split device: several parts", "A controller with several parts that aren't separate devices in Home Assistant, e.g. a relay box for lights and shutters. Place each part where it acts; parts that aren't placed don't light up the plan.", "To create one: open the device's Device parts section and place each part where it acts.")}
      ${row(`<span class="mkpair">${small(plugs, ["zigbee"], sign("+"))}${sign("=")}<span class="mkphv">${ph(3)}<small>1.2 kW</small></span></span>`, "Phantom", "A marker you add that combines several devices into one value. E.g. “House power”: the sum of all plugs, or the average of three temperature sensors.", "Add one with the ghost button on the plan. The devices stay where they are.")}</div>
      <div class="acts"><button class="btn" data-act="dlgx">Close</button></div>
    </div></div>`;
  },

  /** A rectangle around the room pin (or the plan centre). */
  _shapeRect(aid) {
    const p = (this.work.anchors || {})[aid] || { x: 50, y: 50 };
    const w = 12, h = 14;
    return [[clamp(p.x - w, 0, 100), clamp(p.y - h, 0, 100)], [clamp(p.x + w, 0, 100), clamp(p.y - h, 0, 100)], [clamp(p.x + w, 0, 100), clamp(p.y + h, 0, 100)], [clamp(p.x - w, 0, 100), clamp(p.y + h, 0, 100)]];
  },

  /** Snap a dragged corner so its edges to both neighbours come out straight (unless Alt). */
  _shapeSnap(pts, i, p, alt) {
    if (alt) return p;
    const n = pts.length;
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    // the 0.15.21 leftover (O-16): the one rule of DF: a side within a few degrees of horizontal or vertical (the plan's
    // real proportions) is made exactly so, against each neighbouring corner; Alt: as it is
    let { x, y } = p;
    let snapped = false;
    for (const q of [prev, next]) {
      const ax = this._axisOf({ x: q[0], y: q[1] }, { x, y });
      if (ax === "h") { y = q[1]; snapped = true; }
      if (ax === "v") { x = q[0]; snapped = true; }
    }
    this._shSnapped = snapped;
    return { x, y };
  },

  /** 0.5.1 (#85): the saved room point is the centre of the name. Older anchors were the pin's
   *  tip (pill up-right of it): move them once so names stay where they were seen. */
  _centerAnchors() {
    const plan = this._plan();
    if (!plan || !this.work || plan.anchors_centered || !this._vpW || !this._vpH) return;
    plan.anchors_centered = true;
    const z = this.s.z || 1;
    const names = Object.keys(this.work.anchors);
    if (names.length) {
      for (const aid of names) {
        const a = this.areaById && this.areaById.get(aid);
        const w = String(a ? a.name : aid).length * 6.8 + 30;
        const p = this.work.anchors[aid];
        p.x = clamp(p.x + ((w / 2 - 7) * 100) / (this._vpW * z), 0, 100);
        p.y = clamp(p.y - (11 * 100) / (this._vpH * z), 0, 100);
      }
    }
    this._ws("plan/update", { plan_id: plan.id, anchors: this.work.anchors, anchors_centered: true }).catch(() => {});
    if (names.length) requestAnimationFrame(() => this._render());
  },

  /** Position stage + overlay elements for the current zoom/pan (no re-render). */
  _layout() {
    if (!this._vp) return;
    const r = this._vp.getBoundingClientRect();
    this._vpW = r.width;
    this._vpH = r.height;
    this._centerAnchors();
    const { z, tx, ty } = this.s;
    const stage = this.shadowRoot.getElementById("stage");
    if (stage) stage.style.transform = `translate(${tx}%, ${ty}%) scale(${z})`;
    const layer = this.shadowRoot.getElementById("layer");
    if (layer) {
      for (const el of layer.children) {
        if (el.dataset.x === undefined) continue;
        el.style.left = `${tx + Number(el.dataset.x) * z}%`;
        el.style.top = `${ty + Number(el.dataset.y) * z}%`;
        if (el.dataset.w) {
          el.style.width = `${Number(el.dataset.w) * z}%`;
          if (el.dataset.h) el.style.height = `${Number(el.dataset.h) * z}%`;
        }
      }
    }
    if (window.__dfcPic) window.__dfcPic.sizeFlow(this.shadowRoot);
    this._ncPaint(); // LC-1: the night preview, painted at its new size
    this._rdWarm(); // 0.15.3: the picture is read once, by itself, while Mark rooms is open
    const zl = this.shadowRoot.getElementById("zl");
    if (zl) zl.textContent = `${Math.round((this.s.g || 1) * z * 100)}%`;
    // Keep the length boxes fully inside the plan (they used to be cut off at the edges); test12: inside the part
    // of the plan that is on screen (a tall plan scrolls).
    const cr = this._vp.parentElement.getBoundingClientRect();
    const vr = { left: Math.max(r.left, cr.left), right: Math.min(r.right, cr.right), top: Math.max(r.top, cr.top), bottom: Math.min(r.bottom, cr.bottom) };
    // 0.15.15 (D-23): every label on the plan that says something (data-keep) stays inside it too, one rule
    for (const el of [...["mbox", "refpop"].map((id) => this.shadowRoot.getElementById(id)), ...this.shadowRoot.querySelectorAll("#layer [data-keep]")]) {
      if (!el) continue;
      el.style.marginLeft = "0px";
      el.style.marginTop = "0px";
      const b = el.getBoundingClientRect();
      if (b.left < vr.left + 4) el.style.marginLeft = `${vr.left + 4 - b.left}px`;
      else if (b.right > vr.right - 4) el.style.marginLeft = `${vr.right - 4 - b.right}px`;
      if (b.top < vr.top + 4) el.style.marginTop = `${vr.top + 4 - b.top}px`;
      else if (b.bottom > vr.bottom - 4) el.style.marginTop = `${vr.bottom - 4 - b.bottom}px`;
    }
    // "N on this spot" list (FEEDBACK 0.14.9.1 #6): opens on the side with more room, never taller than the
    // visible plan (it scrolls, its header stays), stays inside left and right; marker names hide meanwhile.
    const pops = this.shadowRoot.querySelectorAll(".stackpop");
    this.classList.toggle("stackon", pops.length > 0);
    for (const el of pops) {
      el.classList.remove("up");
      el.style.marginLeft = "0px";
      el.style.maxHeight = "";
      let b = el.getBoundingClientRect();
      const below = vr.bottom - 4 - b.top;
      const above = b.top - 52 - (vr.top + 4); // the list starts 26 px under the marker point, or ends 26 px above it
      const need = b.height;
      if (need > below && above > below) {
        el.classList.add("up");
        el.style.maxHeight = `${Math.max(120, Math.min(need, above))}px`;
      } else if (need > below) el.style.maxHeight = `${Math.max(120, below)}px`;
      b = el.getBoundingClientRect();
      if (b.left < vr.left + 4) el.style.marginLeft = `${vr.left + 4 - b.left}px`;
      else if (b.right > vr.right - 4) el.style.marginLeft = `${vr.right - 4 - b.right}px`;
    }
  },

  /** 0.8.2: zoom in on a spot of the plan (x / y in % of the plan) and put it in the middle. */
  _centerOn(x, y, nz = 2.5) {
    const s = this.s;
    nz = clamp(nz, 1, 6);
    const lim = (v) => clamp(v, 100 * (1 - nz), 0);
    Object.assign(s, { z: nz, tx: lim(50 - x * nz), ty: lim(50 - y * nz) });
    this._layout();
  },

  /** The zoom shown to the user: the plan's growth (tall plans) × the zoom inside it. */
  _zt() {
    return (this.s.g || 1) * this.s.z;
  },

  /** Zoom to `total` (as shown in the % box) around a point of the plan's box (vx / vy in %; default: the middle
   *  of what is on screen). test12 (#16): a tall plan first grows to the canvas width (it scrolls up / down), only
   *  then zooms inside its box as before. Plans as wide as the canvas: exactly as before. */
  _zoomTo(total, vx, vy) {
    const s = this.s;
    total = clamp(Math.round(total * 1000) / 1000, 0.25, 6);
    const sc = this._vp && this._vp.parentElement;
    if (sc && this._gMax > 1.001) {
      const r = this._vp.getBoundingClientRect();
      const cr = sc.getBoundingClientRect();
      if (vx == null) vx = ((Math.max(r.left, cr.left) + Math.min(r.right, cr.right)) / 2 - r.left) / r.width * 100;
      if (vy == null) vy = ((Math.max(r.top, cr.top) + Math.min(r.bottom, cr.bottom)) / 2 - r.top) / r.height * 100;
      const sx = r.left + (vx / 100) * r.width;
      const sy = r.top + (vy / 100) * r.height;
      const px = (vx - s.tx) / s.z;
      const py = (vy - s.ty) / s.z;
      const ng = total <= 1 ? 1 : Math.min(this._gMax, total);
      if (Math.abs(ng - (s.g || 1)) > 0.001) {
        Object.assign(s, { g: ng, z: 1, tx: 0, ty: 0 });
        this._sizeViewport();
        // Keep the spot that was under the pointer there.
        const r2 = this._vp.getBoundingClientRect();
        sc.scrollTop += r2.top + (py / 100) * r2.height - sy;
      }
      const r3 = this._vp.getBoundingClientRect();
      vx = ((sx - r3.left) / r3.width) * 100;
      vy = ((sy - r3.top) / r3.height) * 100;
      total /= ng;
      if (total > 1) {
        const lim = (v) => clamp(v, 100 * (1 - total), 0);
        Object.assign(s, { z: total, tx: lim(vx - px * total), ty: lim(vy - py * total) });
      } else {
        const c = (100 - 100 * total) / 2;
        Object.assign(s, { z: total, tx: c, ty: c });
      }
      this._layout();
      clearTimeout(this._zoomT);
      this._zoomT = setTimeout(() => this._render(), 160);
      return;
    }
    const nz = total;
    if (vx == null) vx = 50;
    if (vy == null) vy = 50;
    if (nz <= 1) {
      const c = (100 - 100 * nz) / 2;
      Object.assign(s, { z: nz, tx: c, ty: c });
    } else {
      const x = (vx - s.tx) / s.z;
      const y = (vy - s.ty) / s.z;
      const lim = (v) => clamp(v, 100 * (1 - nz), 0);
      Object.assign(s, { z: nz, tx: lim(vx - x * nz), ty: lim(vy - y * nz) });
    }
    this._layout();
    clearTimeout(this._zoomT);
    this._zoomT = setTimeout(() => this._render(), 160);
  },

  _pt(e) {
    const r = this._vp.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * 100;
    const vy = ((e.clientY - r.top) / r.height) * 100;
    return { x: clamp((vx - this.s.tx) / this.s.z, 0.5, 99.5), y: clamp((vy - this.s.ty) / this.s.z, 0.5, 99.5), vx, vy };
  },
});
