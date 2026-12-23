Object.assign(DeviceFloorplanPanel.prototype, {

  // --------------------------------------------------------------- events
  _bindRoot() {
    const root = this.shadowRoot;
    // 0.15.14 (H1): once per element. A reload (HA's connection back after a hidden tab) runs _init again, and
    // listeners bound twice made every toggle undo itself.
    if (this._bound) return;
    this._bound = true;
    root.addEventListener("click", (e) => this._onClick(e));
    root.addEventListener("change", (e) => this._onChange(e));
    root.addEventListener("dblclick", (e) => {
      const c = e.target.closest && e.target.closest("[data-shc]");
      const pts = c && this.s.shapeEdit && (this.work.shapes || {})[this.s.shapeEdit];
      if (!pts || pts.length <= 3) return;
      e.preventDefault();
      this._change(() => pts.splice(Number(c.dataset.shc), 1));
    });
    root.addEventListener("input", (e) => this._onInput(e));
    root.addEventListener("pointerdown", (e) => this._northDrag(e)); // the compass dial: drag to turn
    // A row of "Rooms across the edge" highlights its room on the picture.
    const hxHi = (aid) => {
      for (const el of root.querySelectorAll("[data-hroom]")) el.classList.toggle("hi", el.dataset.hroom === aid);
      for (const el of root.querySelectorAll(".hrooms")) el.classList.toggle("hion", !!aid);
    };
    root.addEventListener("pointerover", (e) => {
      const r = e.target.closest && e.target.closest("[data-hxrow]");
      if (r) hxHi(r.dataset.hxrow);
    });
    // 0.15.13: Doors & windows: a row or a chip lights its opening up on the plan; a device row its marker too (D-16).
    // 0.15.15 (D-17): only a real pointer movement changes it: content that slides under a still pointer (a group gone
    // after Assign) is not hovered.
    root.addEventListener("pointermove", (e) => {
      if (this.s.tool !== "doors" || !e.target.closest) return;
      if (this._dwLastPt && Math.abs(this._dwLastPt[0] - e.clientX) + Math.abs(this._dwLastPt[1] - e.clientY) < 2) return;
      this._dwLastPt = [e.clientX, e.clientY];
      const h = e.target.closest("[data-dwhl]"), dv = e.target.closest("[data-dwdev]"), pt = e.target.closest("[data-dwpart]");
      const v = h ? h.dataset.dwhl : null, k = dv ? dv.dataset.dwdev : null, pa = pt ? pt.dataset.dwpart : null;
      if (v !== (this.s.dwHl || null) || k !== (this.s.dwHlDev || null) || pa !== (this.s.dwPart || null)) {
        this.s.dwHl = v;
        this.s.dwHlDev = k;
        this.s.dwPart = pa; // the 0.15.21 leftover: a device row lights its part of the opening
        this._renderOverlay();
      }
    });
    root.addEventListener("pointerout", (e) => {
      const r = e.target.closest && e.target.closest("[data-hxrow]");
      if (r && !(e.relatedTarget && r.contains(e.relatedTarget))) hxHi(null);
    });
    // Where a press starts; a dialog closes only on a press AND release on its backdrop.
    root.addEventListener("pointerdown", (e) => { this._downBg = !!(e.target && e.target.dataset && e.target.dataset.act === "modalbg"); }, true);
    root.addEventListener("pointerdown", (e) => this._dzDown(e)); // 0.13.3: two-finger pinch in the plan dialogs
    root.addEventListener("pointerdown", (e) => this._spinDown(e)); // 0.13.8: the Spin centre picker
    root.addEventListener("pointerdown", (e) => this._frDown(e)); // 0.8.2: frame lines (before the plan's own handler)
    root.addEventListener("pointerdown", (e) => this._onDown(e));
    root.addEventListener("pointermove", (e) => this._onMove(e));
    root.addEventListener("pointerup", (e) => this._onUp(e));
    root.addEventListener("pointercancel", (e) => this._onUp(e, true));
    root.addEventListener("dragstart", (e) => this._onDragStart(e));
    root.addEventListener("dragover", (e) => {
      if (!e.target.closest) return;
      // S-1: a device dragged between the groups of an opening (HA's shuffle)
      if (this._dwMvDrag) {
        const g = e.target.closest("[data-dwgrp]");
        for (const q of this.shadowRoot.querySelectorAll(".dwgrp.over")) if (q !== g) q.classList.remove("over");
        if (g && this._dwOpEl(g) === this._dwMvDrag.op) {
          e.preventDefault();
          g.classList.add("over");
        }
        return;
      }
      if (e.target.closest("[data-vp]")) {
        e.preventDefault();
        // Dragging a device from the list and holding it over a marker of the same kind bonds them (#40).
        if (this._listDrag && this._listDrag.dev) {
          if (!this._listHover || this._listHover.id !== this._listDrag.dev) this._listHover = { id: this._listDrag.dev };
          this._bondHover(this._listHover, e.clientX, e.clientY);
        }
        // 0.15.3: a room name from the list shows its target mark and help lines while it is over the plan
        if (this._listDrag && this._listDrag.room && !EPTS[this._listDrag.room]) this._rdShow(this._pt(e), e.altKey, this._listDrag.room);
        // 0.15.14 (D-8): Doors & windows: the opening under the pointer lights up, or "New opening here"
        if (this._listDrag && this._listDrag.dev && this.s.tool === "doors") {
          try { e.dataTransfer.dropEffect = "move"; } catch (_e) { /* fine */ }
          this._dwDragOver(this._pt(e));
        }
      } else {
        if (this._listDrag && this._listDrag.room) this._rdHide();
        if (this.s.dwDropOp || this.s.dwDropAt) this._dwDragOver(null);
      }
      const drop = e.target.closest("[data-drop]");
      if (drop) {
        e.preventDefault();
        drop.classList.add("over");
      }
    });
    root.addEventListener("dragend", () => {
      if (this._dwMvDrag) {
        this._dwMvDrag = null;
        for (const q of this.shadowRoot.querySelectorAll(".dwgrp.over")) q.classList.remove("over");
      }
      this._rdHide(); // 0.15.3: a drag given up leaves no help lines behind
      if (this.s.dwDropOp || this.s.dwDropAt) this._dwDragOver(null);
    });
    root.addEventListener("dragleave", (e) => {
      const drop = e.target.closest && e.target.closest("[data-drop]");
      if (drop) drop.classList.remove("over");
    });
    root.addEventListener("drop", (e) => {
      if (this._dwMvDrag) {
        const g = e.target.closest && e.target.closest("[data-dwgrp]"), m = this._dwMvDrag;
        this._dwMvDrag = null;
        if (g && this._dwOpEl(g) === m.op) {
          e.preventDefault();
          this._dwMv(m.op, m.key, g.dataset.dwgrp);
        }
        return;
      }
      const drop = e.target.closest && e.target.closest("[data-drop]");
      if (drop) {
        e.preventDefault();
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) this._formPickFile(file);
        return;
      }
      this._onDrop(e);
    });
    // 0.7.5: trackpad pinch / Ctrl-⌘ + wheel zooms at the pointer; two-finger swipe / wheel pans a zoomed plan.
    root.addEventListener("wheel", (e) => {
      const fst = e.composedPath().find((n) => n.classList && n.classList.contains("frstage"));
      if (fst) {
        const r = fst.getBoundingClientRect();
        const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1;
        const v = this._dzState();
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault(); // a trackpad pinch: the dialog zooms, not the browser
          this._dzTo(fst, v.z * Math.exp(-e.deltaY * k * 0.01), ((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
        } else if (v && v.z > 1) {
          e.preventDefault();
          const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k;
          const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k;
          this._dzPan(fst, (-dx / r.width) * 100, (-dy / r.height) * 100);
        }
        return;
      }
      // 0.13.9.17 #62: a pinch never zooms the page: it zooms the plan for the whole gesture (even when the
      // pointer moves over a marker box or a popup), and does nothing elsewhere in the editor.
      const pinch = e.ctrlKey || e.metaKey;
      const now = Date.now();
      const onVp = !!(this._vp && this._vp.contains(e.composedPath()[0]));
      if (pinch) {
        e.preventDefault();
        if (!(this._pinchT && now - this._pinchT < 250)) this._pinchVp = onVp; // a new gesture: where it starts
        this._pinchT = now;
        if (!this._vp || !this._pinchVp) return;
      } else {
        this._pinchT = 0;
        if (!onVp) return;
        if (e.target.closest && e.target.closest(".mbox, .refpop, .stackpop, .ipop, .lmenu")) return;
      }
      const s = this.s;
      const r = this._vp.getBoundingClientRect();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1;
      if (pinch) {
        const vx = ((e.clientX - r.left) / r.width) * 100;
        const vy = ((e.clientY - r.top) / r.height) * 100;
        this._zoomTo(this._zt() * Math.exp(-e.deltaY * k * 0.01), vx, vy);
        return;
      }
      if (s.z <= 1) return; // nothing to pan: let the page scroll
      e.preventDefault();
      const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k;
      const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k;
      const lim = (v) => clamp(v, 100 * (1 - s.z), 0);
      s.tx = lim(s.tx - (dx / r.width) * 100);
      s.ty = lim(s.ty - (dy / r.height) * 100);
      this._layout();
      clearTimeout(this._zoomT);
      this._zoomT = setTimeout(() => this._render(), 160);
    }, { passive: false });
    root.addEventListener("keydown", (e) => {
      if (e.target.id === "lenin" && e.key === "Enter") this._applyScale();
      // Esc also works while typing in the length fields: cancel the line / close the popup.
      if (e.key === "Escape" && (e.target.id === "lenin" || e.target.id === "reflen")) {
        e.stopPropagation();
        if (e.target.id === "lenin") Object.assign(this.s, { m1: null, m2: null, mh: null, ask: false, skipAuto: false, lenInput: "" });
        else this.s.refSel = null;
        this._render();
      }
      if (e.target.id === "reflen" && e.key === "Enter") this._saveRefLen();
      if (e.target.id === "rname" && e.key === "Enter") this._renamePlan();
      if (e.target.matches && e.target.matches("[data-drop]") && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        e.target.click();
      }
    });
  },

  _onInput(e) {
    const t = e.target;
    if ((t.id === "fnorthdeg" || t.id === "pnorthdeg") && t.value !== "") return this._northTyped(t, t.id[0]); // live while typing
    if (t.id === "scalek") return this._propScaleLive(Number(t.value) / 100, false);
    if (t.id === "rbpicop") return this._onChange(e);
    if (t.id === "fbmdim") { // Background: how much darker outside the property (no redraw while sliding)
      const f = this.s.form || (this.s.form = {});
      const p = this._plan();
      const cur = f.basemap !== undefined ? f.basemap : (p && p.basemap) || null;
      if (cur) f.basemap = { ...cur, dim: Number(t.value) / 100 };
      const lab = this.shadowRoot.getElementById("fbmdimv");
      if (lab) lab.textContent = `${t.value}% darker`;
      return;
    }
    if (t.id === "geoop" && this.s.geo) { // Align on map: the plan's picture, see-through
      this.s.geo.op = Number(t.value);
      this._geoDraw();
      return;
    }
    if (t.id === "bldop") { // Orientation: the building's picture over the site plan, see-through
      if (this.s.dialog) this.s.dialog.bop = Number(t.value);
      const im = this.shadowRoot.querySelector("[data-bldimg] img");
      if (im) im.style.opacity = String(Number(t.value) / 100);
      return;
    }
    if (t.dataset && t.dataset.hfor && t.type === "number") return this._setHeight(t, false); // live, one delayed save
    if (t.id === "q") {
      this.s.q = t.value;
      this._fresh = null;
      this._render();
    } else if (t.id === "dwq") {
      this.s.dwQ = t.value; // 0.15.15 (D-26): search the devices by name in an opening's card
      this._render();
    } else if (t.id === "ftq") {
      this.s.ftq = t.value;
      this._render();
    } else if (t.id === "lenin") {
      this.s.lenInput = t.value;
    } else if (t.id === "reflen") {
      this.s.refLen = t.value;
    } else if (t.id === "devlabel") {
      const pos = this.work.positions[this.s.sel];
      const d = this.byId.get(this.s.sel);
      if (!pos || !d) return;
      const v = t.value.trim();
      if (v && v !== d.name) pos.label = v.slice(0, 60);
      else delete pos.label;
      this._scheduleSave();
    } else if (t.id === "bondprimary") {
      const b = this._bondOf(this.s.sel);
      if (!b) return;
      this._pushUndo();
      const meta = { ...this._bondMeta(b[0]) };
      if (t.value && t.value !== b[1][0]) meta.primary = t.value;
      else delete meta.primary;
      this.work.bond_meta = { ...(this.work.bond_meta || {}), [b[0]]: meta };
      this._scheduleSave();
      this._render();
    } else if (t.id === "bondname" || t.id === "bondicon") {
      const b = this._bondOf(this.s.sel);
      if (!b) return;
      const meta = { ...this._bondMeta(b[0]) };
      const k = t.id === "bondname" ? "name" : "icon";
      const v = t.value.trim();
      if (v && (k === "name" || v.includes(":"))) meta[k] = v;
      else delete meta[k];
      this.work.bond_meta = { ...(this.work.bond_meta || {}), [b[0]]: meta };
      this._scheduleSave();
    } else if (t.id === "phname") {
      const ph = (this.work.phantoms || {})[t.dataset.ph];
      if (ph) {
        ph.name = t.value.trim() || "Phantom";
        this._scheduleSave();
      }
    } else if (t.id === "rname") {
      this.s.dialog.name = t.value;
    } else if (t.dataset && t.dataset.frin && this.s.dialog && this.s.dialog.type === "frame") {
      // 0.14.9.10: typed frame margins move the frame live (−45 … +33, as the drag).
      const d = this.s.dialog;
      const k = t.dataset.frin;
      const n = Number(t.value);
      if (t.value === "" || !Number.isFinite(n)) return;
      const v = Math.round(Math.max(-45, Math.min(33, n)));
      if (d.linked) d.t = d.r = d.b = d.l = v;
      else d[k] = v;
      this._frShow(d, k);
    } else if (t.id === "fname" || t.id === "flevel" || t.id === "fceiling") {
      this.s.form = { ...(this.s.form || {}), [{ fname: "name", flevel: "level", fceiling: "ceiling" }[t.id]]: t.value };
    }
  },

  /** 0.13.9.8: a spot's mounting height; a bond's height goes on every member. 0.13.9.9: the metres box updates live
   *  (no redraw per arrow press), one undo step per field and one delayed save; the preset list saves and redraws. */
  _setHeight(t, now) {
    const id = this.s.sel;
    const pos = id && this.work.positions[id];
    if (!pos) return;
    // 0.15.8: "auto" = back to the kind's automatic height; "" (Not set) = no height, not even the automatic one
    const auto = t.value === "auto";
    const v = t.value === "" || auto ? null : Math.min(10, Math.max(0, Math.round(Number(t.value) * 100) / 100));
    if (v != null && !Number.isFinite(v)) return;
    const bond = this._bondOf(id);
    const box = t.dataset.hfor === "box";
    const apply = () => {
      const recs = box ? [pos.box].filter(Boolean) : (bond ? bond[1] : [id]).map((m) => this.work.positions[m]).filter(Boolean);
      for (const r of recs) {
        if (v == null) delete r.h;
        else r.h = v;
        if (box) continue;
        if (v == null && !auto && t.type !== "number") r.h_off = true;
        else delete r.h_off;
      }
    };
    if (now) return this._change(apply);
    if (!t._undoDone) {
      this._pushUndo();
      t._undoDone = true;
    }
    apply();
    this._scheduleSave();
  },

  _onChange(e) {
    const t = e.target;
    const act = t.dataset.act;
    if (act === "dashsrc") {
      if (this.s.dialog) this.s.dialog.src = t.value || "";
      return;
    }
    if (act === "lighttypes") {
      // 0.15 step 2: Light type is a dropdown now; the same action as the old chips.
      const fake = { dataset: { act: "lighttype", type: t.value } };
      fake.closest = () => fake;
      this._onClick({ target: fake });
      return;
    }
    if (t.dataset && t.dataset.hfor) {
      // 0.13.9.8: the preset list saves at once; the metres box is handled live in _onInput (0.13.9.9).
      if (t.type !== "number") this._setHeight(t, true);
      return;
    }
    if (t.name === "flb" && this.s.dialog && this.s.dialog.type === "lightb") { // Lighting boundaries: the choice, and its drawing
      this.s.dialog.v = t.value;
      this._render();
      return;
    }
    if (t.id === "fnorth") {
      if (t.value !== "") this._northCompassTouch("f"); // aligned on the map: the compass replaces it
      const fn = this.shadowRoot.getElementById("fname");
      this.s.form = { ...(this.s.form || {}), name: fn ? fn.value : (this.s.form || {}).name, north: t.value === "" ? null : Number(t.value) }; // kept across redraws
      this._render(); // 0.14.9.10: the compass follows
      return;
    }
    if (t.id === "pnorth") {
      if (t.value !== "") this._northCompassTouch("p");
      this._northPut("p", t.value === "" ? null : Number(t.value));
      this._render();
      return;
    }
    if (t.name === "fbm" || t.id === "fbmsrc") { // Plan settings → Background
      const f = this.s.form || (this.s.form = {});
      const p = this._plan();
      const cur = f.basemap !== undefined ? f.basemap : (p && p.basemap) || null;
      const fn = this.shadowRoot.getElementById("fname");
      if (fn) f.name = fn.value;
      if (t.name === "fbm") f.basemap = t.value === "map" ? { source: "street", dim: 0.65, boundary: [], ...(cur || {}) } : null;
      else if (cur) f.basemap = { ...cur, source: t.value };
      this._render();
      return;
    }
    if (t.id === "geonorthin" && this.s.geo) { // Adjust True North: the value typed (decimals too)
      const v = Number(t.value);
      if (Number.isFinite(v)) this.s.geo.r = DF_GEO.turnOf(Math.round(DF_GEO.wrap(v) * 10) / 10);
      this._geoDraw();
      return;
    }
    if ((t.id === "geolayimg" || t.id === "geolayext") && this.s.geo) { // Layers
      const g = this.s.geo;
      g.lay = { ...g.lay, [t.id === "geolayimg" ? "img" : "ext"]: t.checked };
      this._render();
      return;
    }
    if (t.id === "fnorthdeg" || t.id === "pnorthdeg") {
      this._northTyped(t, t.id[0]); // the compass and the list follow in place
      return;
    }
    if (t.id === "fwhere") {
      this.s.form = { ...(this.s.form || {}), where: t.value, name: this.shadowRoot.getElementById("fname").value };
      const fl = t.value.startsWith("floor:") && this.floors.find((x) => `floor:${x.floor_id}` === t.value);
      if (fl && (!this.s.form.name || this.floors.some((x) => x.name === this.s.form.name))) this.s.form.name = fl.name;
      this._render();
      return;
    }
    if (t.id === "rbadd" && t.value && this.s.dialog && this.s.dialog.type === "robot") {
      this.s.dialog = this._robotDialog(this._plan(), t.value);
      return this._render();
    }
    if (t.id === "rbpicop" && this.s.dialog && this.s.dialog.type === "robot") {
      this.s.dialog.op = Number(t.value);
      const draw = this.shadowRoot.getElementById("rbdraw");
      if (draw) draw.innerHTML = this._rbDraw(this.s.dialog, this._rbData(this.s.dialog));
      return;
    }
    if (t.dataset && t.dataset.rbpace && this.s.dialog && this.s.dialog.type === "robot") {
      const d = this.s.dialog;
      const k = t.dataset.rbpace;
      if (k === "*") d.paceDef = Number(t.value);
      else if (t.value === "") delete d.pace[k];
      else d.pace[k] = Number(t.value);
      if (k === "*") this._render(); // 0.14.9.10: "Use floor default (…)" shows the new value
      return;
    }
    if (t.id === "rbsrc" && this.s.dialog && this.s.dialog.type === "robot") {
      const d = this.s.dialog;
      d.source = t.value;
      this._rbPic(d);
      if (!d.m) this._rbAuto(d);
      return this._render();
    }
    if (t.id === "bondname" || t.id === "bondicon" || t.id === "phname" || t.id === "devlabel") return this._render();
    if (act === "phuse") {
      const ph = (this.work.phantoms || {})[t.dataset.ph];
      const m = t.dataset.m;
      const d = this.byId.get(m);
      if (!ph || !d) return;
      const all = (d.entities || []).filter((e) => ["sensor", "binary_sensor", "climate"].includes(e.domain)).map((e) => e.entity_id);
      const box = t.closest(".uses");
      const checked = [...box.querySelectorAll("input[data-act=phuse]")].filter((x) => x.checked).map((x) => x.dataset.e);
      this._change(() => {
        const u = { ...(ph.uses || {}) };
        if (!checked.length || checked.length === all.length) delete u[m];
        else u[m] = checked;
        if (Object.keys(u).length) ph.uses = u;
        else delete ph.uses;
      });
      return;
    }
    if (act === "pichl" || act === "pichlcol") {
      const pos = this._bodyRec(this.s.sel);
      if (!pos || !pos.pic) return;
      if (act === "pichl") this.s.picPrev = t.value ? "hl" : "on"; // 0.12.6: show what was just picked
      return this._change(() => {
        if (act === "pichl") {
          if (t.value) pos.pic.hl = { look: t.value, color: (pos.pic.hl || {}).color || "#2196f3" };
          else delete pos.pic.hl;
        } else if (pos.pic.hl) pos.pic.hl.color = t.value;
      });
    }
    if (act === "piclook" || act === "picnum" || act === "pictint" || act === "pictinton") {
      const pos = this._bodyRec(this.s.sel);
      if (!pos || !pos.pic) return;
      if (act === "piclook") this.s.picPrev = t.dataset.k; // 0.12.6: preview the state whose look changed
      return this._change(() => {
        const p = pos.pic;
        if (act === "piclook") {
          const looks = { ...(p.looks || {}) };
          if (t.value === PIC_DEF[t.dataset.k]) delete looks[t.dataset.k];
          else looks[t.dataset.k] = t.value;
          if (Object.keys(looks).length) p.looks = looks;
          else delete p.looks;
        } else if (act === "picnum") p[t.dataset.k] = Number(t.value);
        else if (act === "pictint") p.tint = t.value;
        else if (t.checked) p.tint = (this.shadowRoot.querySelector('[data-act="pictint"]') || {}).value || "#9aa4ae";
        else delete p.tint;
      });
    }
    if (act === "what") {
      this.s.whatOpen = null; // 0.15.2: back to the compact chip
      // 0.15 #8: one "What is it?" line = a category (+ appliance type or kind). Empty = back to what was detected.
      const key = t.dataset.key;
      if (t.value === "ident:accept") {
        this._identSet([key], "accept");
        return;
      }
      const [cat, sub] = (t.value || ":").split(":");
      const appl = cat === "appliances" && sub && APPL_KINDS[sub] ? sub : null;
      const kind = sub && !appl ? sub : cat && !appl ? "other" : null; // "other" = the heading's "Other …" line
      const d = this.byId.get(key);
      const pos = this.work.positions[key];
      if (d && pos) {
        // As the old Category did: a light, plug or fan is drawn as what it is now.
        const mainD = (this.mainEntity[key] || d.main_entity || "").split(".")[0];
        const as = cat ? CAT_AS[cat] || null : null;
        if (["light", "switch", "fan"].includes(mainD) && (!pos.as || ["light", "switch", "fan"].includes(pos.as)) && (pos.as || null) !== as && !appl) {
          this._change(() => {
            if (as) pos.as = as;
            else delete pos.as;
          });
        }
      }
      if (d) d.category = cat || d.category_auto || d.group;
      this._ws("devices/options", { device_id: key, category: cat || null, appliance: appl, kind })
        .then((r) => {
          this.deviceOpts = r.device_opts || this.deviceOpts;
          this._render();
        })
        .catch((err) => this._saveError(err));
      return;
    }
    if (act === "splitas") {
      const key = this.s.sel;
      if (this.work.positions[key]) this._change(() => {
        if (t.value) this.work.positions[key].as = t.value;
        else delete this.work.positions[key].as;
      });
      return;
    }
    if (t.id === "airr" || t.id === "airs") {
      const pos = this.work.positions[this.s.sel];
      if (!pos) return;
      const cur = this._air(this.s.sel);
      const v = parseFloat(String(t.value).replace(",", "."));
      if (!(v > 0)) return this._render();
      const W = this._realW();
      this._change(() => {
        pos.air = { ...this._airKeep(cur), ...(t.id === "airr" ? { r: W ? (v / W) * 100 : v } : { s: v }) };
      });
      return;
    }
    if (t.id === "xmasgl") {
      const pos = this.work.positions[this._lightLead(this.s.sel)];
      if (!pos || !pos.light) return;
      this._change(() => (pos.light = { ...pos.light, gl: Number(t.value) }));
      return;
    }
    if (t.id === "xmascm") {
      const pos = this.work.positions[this._lightLead(this.s.sel)];
      if (!pos || !pos.light) return;
      this._change(() => {
        pos.light = { ...pos.light, cm: Number(t.value) };
        delete pos.light.size; // 0.13.3: the slider replaces S / M / L
      });
      return;
    }
    if (t.id === "xmask") {
      const pos = this.work.positions[this._lightLead(this.s.sel)];
      if (!pos || !pos.light) return;
      this._change(() => (pos.light = { ...pos.light, k: Number(t.value) }));
      return;
    }
    if (t.id === "lightk" || t.id === "lighthex") {
      const lead = this._lightLead(this.s.sel);
      const pos = this.work.positions[lead];
      if (!pos) return;
      const cur = this._shape(lead);
      this._change(() => {
        pos.light = { ...(pos.light || { type: cur.type }), type: cur.type, color: t.id === "lightk" ? `k:${t.value}` : t.value };
      });
      return;
    }
    if (t.id === "lightr" || t.id === "lightw" || t.id === "lighth") {
      const lead = this._lightLead(this.s.sel);
      const pos = this.work.positions[lead];
      const v = parseFloat(String(t.value).replace(",", "."));
      if (!pos || !(v > 0)) return this._render();
      const W = this._realW();
      const pct = W ? (v / W) * 100 : v;
      const cur = this._shape(lead);
      this._change(() => {
        const l = { ...(pos.light || { type: cur.type }), type: cur.type };
        if (t.id === "lightr") l.r = pct;
        if (t.id === "lightw") { l.w = pct; if (l.h == null) l.h = cur.h; }
        if (t.id === "lighth") { l.h = pct * this._ratio(); if (l.w == null) l.w = cur.w; }
        if (["strip", "screen", "line"].includes(cur.type) && l.x2 == null) Object.assign(l, { x2: cur.x2, y2: cur.y2 });
        if (["screen", "line"].includes(cur.type) && l.x1 == null) Object.assign(l, { x1: cur.x1, y1: cur.y1 });
        pos.light = l;
      });
      return;
    }
    if (t.id === "lighta") {
      const lead = this._lightLead(this.s.sel);
      const pos = this.work.positions[lead];
      const v = parseFloat(String(t.value).replace(",", "."));
      if (!pos || !(v >= 0)) return this._render();
      const cur = this._shape(lead);
      this._change(() => (pos.light = { ...(pos.light || {}), type: cur.type, x1: cur.x1, y1: cur.y1, x2: cur.x2, y2: cur.y2, r: (pos.light && pos.light.r) ?? cur.r, a: Math.min(60, v) }));
      return;
    }
    if (act === "bondtap" || act === "bondshow") {
      const b = this._bondOf(this.s.sel);
      if (!b) return;
      const meta = { ...this._bondMeta(b[0]) };
      const k = act === "bondtap" ? "tap" : "show";
      if (t.value) meta[k] = t.value;
      else delete meta[k];
      this._change(() => (this.work.bond_meta = { ...(this.work.bond_meta || {}), [b[0]]: meta }));
      return;
    }
    if (act === "phvalue" || act === "phone") {
      const ph = (this.work.phantoms || {})[String(this.s.sel).slice(3)];
      if (!ph) return;
      this._change(() => {
        if (act === "phvalue") {
          ph.value = t.value;
          if (t.value === "one" && !ph.one) ph.one = (ph.members || [])[0];
        } else ph.one = t.value;
      });
      return;
    }
    if (t.id === "file") return this._uploadFile(this._plan(), t.files && t.files[0]);
    if (t.id === "propfile" && this.s.dialog && this.s.dialog.type === "prop") {
      this.s.dialog.file = (t.files && t.files[0]) || null;
      return this._render();
    }
    if (t.id === "pickfile") return this._formPickFile(t.files && t.files[0]);
    if (t.id === "importfile") return this._importPlan(t.files && t.files[0]);
    if (act === "dashkey") return this._loadDashCfg(t.value);
    if (act === "dashplan") {
      const d = this.s.dialog;
      const inp = this.shadowRoot.querySelector('[data-act="dashname"]') || this.shadowRoot.getElementById("nd_name");
      if (inp) d.name = inp.value;
      const set = new Set(d.plans);
      if (t.checked) set.add(t.value);
      else set.delete(t.value);
      const autoName = d.name === this._dashName();
      d.plans = [...set];
      if (autoName) d.name = this._dashName(); // the name follows the plans until it is typed
      return this._render();
    }
    if (act === "dashscope") { // #9
      const d = this.s.dialog;
      const inp = this.shadowRoot.querySelector('[data-act="dashname"]') || this.shadowRoot.getElementById("nd_name");
      if (inp) d.name = inp.value;
      const auto = d.type !== "adddash" || d.name === this._dashName();
      d.scope = t.value;
      if (d.type === "adddash" && auto) d.name = this._dashName();
      else if (d.type === "newdash" && !d.mobile && d.name === d.autoName) d.name = d.autoName = d.scope === "prop" && this._dashProp() ? this._dashProp().name : "Floorplan";
      return this._render();
    }
    if (act === "dashside") {
      this.s.dialog.sidebar = t.checked;
      return;
    }
    if (act === "dashwhere") {
      Object.assign(this.s.dialog, { where: t.value, view: this.s.dialog.view ?? this._firstFreeView() });
      return this._render();
    }
    if (act === "dashview") {
      this.s.dialog.view = t.value;
      return;
    }
    if (act === "replacedev" && t.value) {
      const old = this.s.sel;
      const nid = t.value;
      this._change(() => {
        this.work.positions[nid] = { ...this.work.positions[old] };
        delete this.work.positions[nid].approx;
        delete this.work.positions[old];
      });
      this.s.sel = nid;
      this._markSeen([nid]);
      this._render();
      return;
    }
    if (act === "formimg") {
      this.s.form = { ...(this.s.form || {}), img: t.value, name: this.shadowRoot.getElementById("fname").value };
      this._render();
    } else if (act === "colorby") {
      this.s.colorBy = t.value;
      lsSet("colorBy", t.value);
      this._render();
    } else if (act === "names") {
      this.s.names = t.value;
      lsSet("names", t.value);
      this._render();
    } else if (act === "groupby") {
      this.s.groupBy = t.value;
      lsSet("groupBy", t.value);
      this.s.collapsed = {}; // 0.8.2: a new grouping starts with every group collapsed
      this._render();
    } else if (act === "allfloors") {
      this.s.allFloors = t.checked;
      this._render();
    } else if (act === "queue") {
      this.s.queue = t.checked;
    } else if (act === "aishare") {
      if (this.s.dialog) this.s.dialog.on = t.checked;
      this._render();
    } else if (act === "setupchk") {
      const f = this.s.setup;
      const list = f[t.dataset.key];
      const i = list.indexOf(t.dataset.val);
      if (i >= 0) list.splice(i, 1);
      else list.push(t.dataset.val);
      this._render();
    } else if (act === "setupauto") {
      this.s.setup[t.dataset.key] = t.checked;
      this._render();
    } else if (act === "roomdev") {
      // Show devices (Mark rooms) = the Devices layer of this step.
      this.s.layers = { ...this.s.layers, roomdev: t.checked };
      this._render();
    } else if (act === "dwfo") {
      this._dwEdit("fo", t.value, null, null); // FO-1
    } else if (act === "dwns") {
      this._dwEdit("ns", t.value, null, t.closest("[data-dwsug]") ? this._dwOpEl(t) : null); // DW4, DW10
    } else if (act === "dwinto") {
      this._dwEdit("into", t.value, null, t.closest("[data-dwsug]") ? this._dwOpEl(t) : null); // 0.15.17; S-1
    } else if (act === "dwroom") {
      // 0.15.16 (D-30): the rooms an opening joins, chosen in its card
      const id0 = String(this.s.sel || "").slice(3);
      this._change(() => {
        const id = this._dwKeep(id0), o = id && this._dwStore()[id];
        if (!o) return;
        o[t.dataset.side === "b" ? "b" : "a"] = t.value;
        o.jn = 1; // OS-1: chosen here: DF never fills its sides again
        this.s.sel = `op:${id}`;
      });
    }
  },
});
