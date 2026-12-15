Object.assign(DeviceFloorplanPanel.prototype, {

  /** "synology_dsm" → "Synology DSM" (HA's own title when it is loaded). */
  _intName(domain) {
    const t = this._hass && this._hass.localize ? this._hass.localize(`component.${domain}.title`) : "";
    if (t) return t;
    return String(domain).split("_").map((w) => (w.length <= 3 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(" ");
  },

  // ---------------------------------------------------------------- bonds (#40)
  /** [bondId, members] of a device, or null. */
  _bondOf(id) {
    for (const [k, v] of Object.entries((this.work && this.work.bonds) || {})) if (v.includes(id)) return [k, v];
    return null;
  },

  /** The member that carries the bond's marker (first one on the plan). */
  /** 0.12.6: a bond set to "One light per lamp" (else one light for the whole bond). */
  _lampMode(id) {
    const b = this._bondOf(id);
    return !!b && this._bondMeta(b[0]).lights === "lamp";
  },

  /** 0.12.6: whose light shape is edited: the lamp picked in the bond panel (per lamp), else the bond's leader. */
  _lightLead(id) {
    const b = this._bondOf(id);
    if (!b || !this._lampMode(id)) return this._bondLeader(id);
    const ok = (m) => m && b[1].includes(m) && this.work.positions[m];
    return ok(this.s.lampOf) ? this.s.lampOf : b[1].find((m) => this.work.positions[m]) || id;
  },

  _bondLeader(id) {
    const b = this._bondOf(id);
    if (!b) return id;
    return b[1].find((m) => this.work.positions[m]) || id;
  },


  _canBond(a, b) {
    if (!a || !b || a === b) return false;
    if (!this.byId.get(a) || !this.byId.get(b)) return false;
    return !(this._bondOf(a) && this._bondOf(a) === this._bondOf(b));
  },

  /** Put `id` into the bond of `target` (creating it) at the target's spot. */
  _bond(id, target) {
    const bonds = this.work.bonds || (this.work.bonds = {});
    const old = this._bondOf(id);
    if (old) {
      bonds[old[0]] = old[1].filter((m) => m !== id);
      if (bonds[old[0]].length < 2) delete bonds[old[0]];
    }
    const tb = this._bondOf(target);
    if (tb) bonds[tb[0]].push(id);
    else bonds[`b${Date.now().toString(36)}`] = [target, id];
    const tp = this.work.positions[target];
    this._moveTo(id, tp.x, tp.y, !!tp.approx);
  },

  _unbond(id) {
    const b = this._bondOf(id);
    if (!b) return;
    const bonds = this.work.bonds;
    bonds[b[0]] = b[1].filter((m) => m !== id);
    if (bonds[b[0]].length < 2) {
      delete bonds[b[0]];
      if (this.work.bond_meta) delete this.work.bond_meta[b[0]];
    }
  },

  /** All members follow the leader's position. */
  _syncBond(id) {
    const b = this._bondOf(id);
    if (!b) return;
    const p = this.work.positions[id];
    for (const m of b[1]) {
      const q = this.work.positions[m];
      if (m === id || !q) continue;
      q.x = p.x;
      q.y = p.y;
      if (p.approx) q.approx = true;
      else delete q.approx;
    }
  },

  _focusPoint() {
    const s = this.s;
    if (s.tool === "measure" && s.m1) return s.m2 ? { x: (s.m1.x + s.m2.x) / 2, y: (s.m1.y + s.m2.y) / 2 } : s.m1;
    const pos = s.sel && this.work && this.work.positions[s.sel];
    return pos ? { x: pos.x, y: pos.y } : null;
  },

  /** 0.15.3: the real device takes over the marker its other entry (router / Bluetooth) had on the plan. */
  _adoptSamePos() {
    if (!this.work) return;
    for (const d of this.devices || []) {
      const from = d.adopt_pos;
      if (from && this.work.positions[from] && !this.work.positions[d.id]) {
        this.work.positions[d.id] = this.work.positions[from];
        delete this.work.positions[from];
        this._scheduleSave();
      }
    }
  },

  async _reloadDevices() {
    try {
      const [st, dv] = await Promise.all([this._ws("state"), this._ws("devices")]);
      this._applyState(st);
      this._applyDevices(dv);
      this._ruleSkipNew();
      const plan = this._plan();
      if (plan && this.work) {
        // Keep unsaved work; only move positions of new parts to their parent.
        for (const [child, parent] of Object.entries(this.partOf)) {
          if (this.work.positions[child]) {
            if (!this.work.positions[parent]) this.work.positions[parent] = this.work.positions[child];
            delete this.work.positions[child];
            this._scheduleSave();
          }
        }
        this._adoptSamePos();
      }
    } catch (err) {
      this._saveError(err);
    }
    this._render();
  },

  /** A dialog with a draft (the property wizard and its single steps, Site plan display)
   * remembers how it opened; leaving it changed asks first. Its fields (text, choices) And its draft count. */
  _dlgSig(d) {
    const skip = new Set(["step", "max", "stMenu", "stForm", "scaleOpen", "scaleSnap", "chk", "chkFor", "err", "ret", "back", "_snap", "_leave", "saved", "moved", "busy", "w0", "measured", "hl", "hsel"]);
    // Keys starting with "_" are the window's own working state (its zoom and pan, the snapshot): never a change
    return JSON.stringify(Object.keys(d).filter((k) => !skip.has(k) && k[0] !== "_" && typeof d[k] !== "function").sort().map((k) => [k, d[k]]));
  },

  _dlgDirty(d) {
    if (d._snap != null && this._dlgSig(d) !== d._snap) return true;
    const box = this.shadowRoot && this.shadowRoot.querySelector(".dialog");
    for (const f of box ? box.querySelectorAll("input, select, textarea") : []) {
      if (f.type === "checkbox" || f.type === "radio" ? f.checked !== f.defaultChecked : f.type !== "file" && f.type !== "range" && f.value !== (f.tagName === "SELECT" ? ([...f.options].find((o) => o.defaultSelected) || f.options[0] || {}).value : f.defaultValue)) return true;
    }
    return false;
  },

  _closeDialog() {
    const dlg = this.s.dialog;
    if (dlg && !dlg._leave && (dlg.type === "prop" || dlg.type === "sitedisp") && this._dlgDirty(dlg)) {
      const wiz = dlg.type === "prop" && !dlg.single && !(this.property && this.property.done);
      const title = { name: "Property settings", floors: "Buildings & floors", align: "Building alignment", north: "Property orientation" }[dlg.single] || (dlg.type === "sitedisp" ? "Site plan display" : "Build your property");
      this.s.dialog = wiz
        ? { type: "confirm", act: "dlgleave", ok: "Leave", no: "Keep editing", title: "Leave without finishing?", text: `Your property isn't set up until you press Finish.${dlg.cut ? ` ${dlg.hname || "House"} stays as its own floorplan.` : ""}`, ret: dlg }
        : { type: "confirm", act: "dlgleave", ok: "Discard", no: "Keep editing", title: "Discard changes?", text: `Your changes in ${title} aren't saved.`, ret: dlg };
      return this._render();
    }
    // 0.14.9.12: back to the menu the dialog came from (Save and done close everything: they set dialog = null).
    // New plan opened from Buildings & floors: Cancel goes back there.
    if (this.s.dialog && this.s.dialog.type === "create" && this._structRet) {
      this.s.dialog = this._structRet.d;
      this._structRet = null;
      this.s.form = null;
      return this._render();
    }
    const back = this.s.dialog && this.s.dialog.back;
    const ret = this.s.dialog && this.s.dialog.ret; // 0.15: a step opened from the Property wizard goes back to it
    const rf = this.s.dialog && this.s.dialog._retForm; // …or Floor settings, with what was typed there
    this.s.dialog = ret || null;
    if (back) this.s.menu = back;
    this.s.form = rf || null;
    this._render();
  },

  _pickDevice(id) {
    const s = this.s;
    const d = this.byId.get(id);
    if (!d) return;
    const st = this._status(d);
    s.placingRoom = null;
    s.placingBox = null;
    if (st === "unplaced" || st === "hiddenroom") {
      // Picking a device to place doesn't open its details (they'd take the list's space);
      // picking it again while placing opens them.
      if (s.placing === id) {
        s.sel = id;
      } else {
        s.placing = id;
        s.sel = null;
      }
    } else {
      s.sel = id;
      s.placing = null;
      if (st === "placed" || st === "approx") this._flash(id);
    }
    this._render();
  },

  _flash(id) {
    this.s.flash = id;
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => {
      this.s.flash = null;
      const el = this.shadowRoot.querySelector(`[data-mk="${CSS.escape(id)}"]`);
      if (el) el.classList.remove("flash");
    }, 4800);
  },

  _locate(id) {
    const pos = this.work.positions[id];
    if (!pos) return;
    const nz = Math.max(this.s.z, 2.5);
    const lim = (v) => clamp(v, 100 * (1 - nz), 0);
    Object.assign(this.s, { sel: id, z: nz, tx: lim(50 - pos.x * nz), ty: lim(50 - pos.y * nz), fan: null });
    this._flash(id);
    this._render();
  },

  _moreInfo(id) {
    const d = this.byId.get(id);
    const ent = d && (this.mainEntity[id] || d.main_entity);
    if (!ent) return this._openTab(`/config/devices/device/${id}`);
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: ent }, bubbles: true, composed: true }));
  },

  /** LN-1 (rule 34, John 12 Dec 10:31): everything that leaves DF (a dashboard, a device page, HA's settings, the docs)
   *  opens in a new browser tab, so the Editor stays as it is. Exceptions, checked here once: the Home Assistant app
   *  (no tabs: a new window would open outside it, not signed in) and blocked pop-ups go there in place. */
  _openTab(path) {
    if (dfInApp() && String(path).startsWith("/")) return this._navigate(path);
    const w = window.open(path, "_blank");
    if (w) w.opener = null;
    else this._navigate(path); // pop-ups blocked: in place
  },

  _navigate(path) {
    window.history.pushState(null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  },

  _zOrder(id, front) {
    const zs = Object.values(this.work.positions).map((p) => p.z || 0);
    this._change(() => {
      this.work.positions[id].z = front ? Math.max(0, ...zs) + 1 : Math.min(0, ...zs) - 1;
    });
  },

  /** Move a spot, keeping what it is (split spot of a device, acts as, light shape, air flow, layer). */
  _moveTo(id, x, y, approx = false) {
    const old = this.work.positions[id] || {};
    const keep = {};
    for (const k of ["of", "as", "light", "air", "z", "label"]) if (old[k] != null) keep[k] = old[k];
    this.work.positions[id] = { ...keep, x, y, ...(approx ? { approx: true } : {}) };
  },

  _placeAt(id, p, approx = false) {
    const d = this.byId.get(id);
    const fresh = !this.work.positions[id];
    if (!approx) {
      (this._fresh || (this._fresh = new Set())).add(id);
      (this._placedNow || (this._placedNow = new Set())).add(id); // its inspector opens Position & placement
    }
    this._moveTo(id, Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000, approx);
    // 0.15.8: a wall-mounted kind (control panel, wall switch, thermostat…) lands on its room's nearest wall when
    // first placed; it can be dragged away freely afterwards
    if (fresh && d && d.mount === "wall") {
      const w = this._wallSpot(id);
      if (w) this._moveTo(id, w.x, w.y, approx);
    }
    if (d) this._markSeen([id]);
  },

  _nextUnplaced(afterId) {
    const order = this._shownOrder || [];
    const idx = order.indexOf(afterId);
    const rest = order.slice(idx + 1).concat(order.slice(0, Math.max(0, idx)));
    return rest.find((id) => id !== afterId && this.byId.get(id) && this._status(this.byId.get(id)) === "unplaced") || null;
  },

  /** 0.15 step 2: a picture's four corners and its turn handle, in plan %. Size is % of the plan's width, the
   *  height follows the picture's aspect; worked out in width units (y ÷ ratio) so turning stays square. */
  _picHandles(p) {
    const R = this._ratio();
    const w = p.pic.w;
    const hu = w / (p.pic.ar || 1);
    const a = ((p.pic.r || 0) * Math.PI) / 180;
    const cx = p.x;
    const cy = p.y / R;
    const at = (u, v) => ({ x: Math.round((cx + u * Math.cos(a) - v * Math.sin(a)) * 1000) / 1000, y: Math.round((cy + u * Math.sin(a) + v * Math.cos(a)) * R * 1000) / 1000 });
    const off = (24 / ((this._vpW || 900) * (this.s.z || 1))) * 100; // 24 px above the top edge on screen, at any zoom
    return [
      { k: "nw", ...at(-w / 2, -hu / 2) }, { k: "ne", ...at(w / 2, -hu / 2) },
      { k: "se", ...at(w / 2, hu / 2) }, { k: "sw", ...at(-w / 2, hu / 2) },
      { k: "rot", ...at(0, -hu / 2 - off) },
    ];
  },

  /** What Auto-place would place now: unplaced devices shown in the list whose room has a pin. */
  _autoTargets() {
    if (!this.work) return [];
    return this.devices.filter((d) => this._inScope(d) && (!d.loose || d.physical) && this._status(d) === "unplaced" && this._matches(d, "unplaced") && d.area_id && this.work.anchors[d.area_id]);
  },

  _autoPlace(aid = null) {
    const targets = this._autoTargets().filter((d) => !aid || d.area_id === aid);
    if (!targets.length) return;
    let left = 0;
    const noShape = new Set();
    this._change(() => {
      const byArea = new Map();
      for (const d of targets) byArea.set(d.area_id, [...(byArea.get(d.area_id) || []), d]);
      for (const [aid, list] of byArea) {
        const spots = this._freeSpots(aid, list.length);
        if (!this._roomPoly(aid)) noShape.add(aid);
        list.forEach((d, i) => (spots[i] ? this._placeAt(d.id, spots[i], true) : left++));
      }
    });
    const placed = targets.length - left;
    const msgs = [`${placed} devices placed in their rooms (approximate).`];
    if (left) msgs.push(`${left} couldn't be placed: their room pin is inside another room. Move the pin or place them by hand.`);
    if (noShape.size) msgs.push(`${noShape.size === 1 ? "1 room has" : `${noShape.size} rooms have`} no shape: placed near the pin. Draw a shape for an exact fit.`);
    this._toast(msgs.join(" "));
  },

  /** A room's drawn shape (corners in plan %), or null. */
  _roomPoly(aid) {
    const poly = (this.work.shapes || {})[aid];
    return Array.isArray(poly) && poly.length >= 3 ? dfFlatShape(poly, this._ratio()) : null; // 0.15.2: curved sides
  },

  /** FEEDBACK 0.14.9.1 #4/#5: free spots for `want` NEW markers of one room, nearest to its pin first.
   *  - Inside the room's shape, off its walls; a room without a shape stays out of every other room's shape
   *    and closer to its own pin than to any other pin.
   *  - Markers already on the plan never move (rule No 1); they are obstacles, and the gaps between them are used.
   *  - Starts one marker apart and packs tighter until every device fits (independent of the zoom); the plan
   *    then shows them as one numbered cluster until zoomed in. Empty only when the room has no free floor. */
  _freeSpots(aid, want) {
    const anchor = this.work.anchors[aid];
    if (!anchor || want < 1) return [];
    const plan = this._plan();
    const ratio = plan.width && plan.height ? plan.width / plan.height : 1.6;
    // Work in "u" units: % of the plan's width on both axes (y % of height ÷ ratio).
    const U = (p) => ({ u: p.x, v: p.y / ratio });
    const inPoly = (poly, x, y) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    const own = this._roomPoly(aid);
    const others = Object.entries(this.work.shapes || {}).filter(([k, p]) => k !== aid && Array.isArray(p) && p.length >= 3).map(([, p]) => dfFlatShape(p, ratio));
    const pins = Object.entries(this.work.anchors || {}).filter(([k, p]) => k !== aid && p && Number.isFinite(p.x)).map(([, p]) => U(p));
    const a = U(anchor);
    const okAt = (u, v, m) => {
      const pts = [[u, v], [u + m, v], [u - m, v], [u, v + m], [u, v - m]];
      if (pts.some(([pu, pv]) => pu < 1 || pu > 99 || pv * ratio < 1 || pv * ratio > 99)) return false;
      if (own) return pts.every(([pu, pv]) => inPoly(own, pu, pv * ratio));
      const dA = Math.hypot(u - a.u, v - a.v);
      if (!pins.every((p) => Math.hypot(u - p.u, v - p.v) > dA)) return false;
      return !pts.some(([pu, pv]) => others.some((p) => inPoly(p, pu, pv * ratio)));
    };
    let box;
    if (own) {
      const us = own.map((q) => q[0]);
      const vs = own.map((q) => q[1] / ratio);
      box = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    } else {
      box = [a.u - 12, a.u + 12, a.v - 12, a.v + 12];
    }
    const taken = Object.values(this.work.positions).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(U);
    const step0 = (36 / (this._vpW || 900)) * 100; // one marker at the editor's fit width (not the zoom)
    let best = [];
    for (let s = step0; s >= step0 * 0.15; s *= 0.8) {
      const res = Math.max(s / 3, own ? 0.12 : 0.25);
      const m = s * 0.5;
      const cand = [];
      for (let u = box[0]; u <= box[1]; u += res) {
        for (let v = box[2]; v <= box[3]; v += res) if (okAt(u, v, m)) cand.push({ u, v, d: Math.hypot(u - a.u, v - a.v) });
      }
      cand.sort((p, q) => p.d - q.d);
      const lim = s * 0.9;
      const picks = [];
      for (const c of cand) {
        if (taken.every((p) => Math.hypot(p.u - c.u, p.v - c.v) >= lim) && picks.every((p) => Math.hypot(p.u - c.u, p.v - c.v) >= lim)) picks.push(c);
        if (picks.length >= want) break;
      }
      if (picks.length > best.length) best = picks;
      if (best.length >= want) break;
      if (!cand.length && s === step0) break; // no free floor at all
      if (s * 0.8 < step0 * 0.15 && cand.length) {
        // Very crowded: the rest share the spots nearest the pin (one cluster), still inside the room.
        for (let i = 0; best.length < want; i++) best.push(cand[i % Math.min(cand.length, 6)]);
      }
    }
    return best.slice(0, want).map((p) => ({ x: Math.round(p.u * 100) / 100, y: Math.round(p.v * ratio * 100) / 100 }));
  },

  async _skipShown() {
    const all = this.devices.filter((d) => this._inScope(d));
    const ids = all.filter((d) => (!d.loose || d.physical) && this._status(d) === "unplaced" && this._matches(d, "unplaced")).map((d) => d.id);
    if (!ids.length) return;
    this._pushUndo();
    await this._setSkipped(ids, true);
    this.s.sel = null;
    this._render();
    this._toast(`${ids.length} devices skipped. Devices already on the plan were kept.`);
  },

  async _unskip(id) {
    const d = this.byId.get(id);
    this._pushUndo();
    await this._setSkipped([id], false);
    if (!this.work.positions[id]) {
      const spot = d.area_id ? this._freeSpots(d.area_id, 1)[0] : null;
      this._placeAt(id, spot || { x: 50, y: 50 }, true);
      this._scheduleSave();
    }
    if (this.s.status.includes("skipped")) this.s.status = [];
    this.s.sel = id;
    this._flash(id);
    this._render();
  },

  async _moveHere(id) {
    const other = this._otherFloorPlan(this.byId.get(id));
    if (other) {
      const positions = { ...other.positions };
      delete positions[id];
      try {
        const res = await this._ws("plan/update", { plan_id: other.id, positions });
        other.positions = res.positions;
      } catch (err) {
        return this._saveError(err);
      }
    }
    this.s.placing = id;
    this._render();
  },

  _applyScale() {
    const s = this.s;
    const L = parseFloat(String(s.lenInput).replace(",", "."));
    if (!(L > 0) || !s.m1 || !s.m2) return;
    const dir = this._dirOf(s.m1, s.m2);
    const replaced = this.work.refs.some((r) => r.dir === dir);
    this._change(() => {
      this.work.refs = this.work.refs.filter((r) => r.dir !== dir).concat([{ ax: s.m1.x, ay: s.m1.y, bx: s.m2.x, by: s.m2.y, length: L, dir }]);
    });
    Object.assign(s, { ask: false, skipAuto: false, m1: null, m2: null, mh: null, lenInput: "", refSel: null });
    this._render();
    if (replaced) this._toast(`${dir === "h" ? "Horizontal" : "Vertical"} reference replaced`);
    // 0.8.2: a later floor just got its scale: offer to align it with the house floor (once per visit).
    const p = this._plan();
    const ref = this._laterFloor(p);
    if (p && ref && this._measuredPlan(ref) && !(p.align && "x" in p.align) && !(s.alignAsked || {})[p.id]) {
      s.alignAsked = { ...(s.alignAsked || {}), [p.id]: true };
      this._flushSave().then(() => {
        const d = this._alignDialog(p);
        if (d && !this.s.dialog) {
          this.s.dialog = d;
          this._signImage(this.plans.find((x) => x.id === d.ref));
          this._render();
        }
      });
    }
  },
});
