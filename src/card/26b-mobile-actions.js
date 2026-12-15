// Mobile card: navigation, gestures (swipe, plan taps) and the actions of its buttons (#86).
Object.assign(DeviceFloorplanMobile.prototype, {
  /** Taps on an embedded plan (#21): a whole floor is tapped only to open a room; devices only in a room. The
   *  card's own buttons (Layers, Replay) keep working. */
  _planTap(e, el) {
    if (this._swAt && Date.now() - this._swAt < 500) return this._stop(e);
    const mode = el._dfmMode;
    const path = e.composedPath();
    const inBox = path.some((n) => n && n.classList && n.classList.contains("box"));
    if (!inBox) return; // the card's own buttons and menus
    if (path.some((n) => n && n.classList && n.classList.contains("pop"))) return; // #63: the card's own popup (Press? · Cancel)
    // #83: landscape is the detailed view: a device acts by its own tap settings (the card does it); #107: an
    // empty spot chooses its room (outlined, a chip), again or outside any room clears it.
    if (mode === "land") {
      if (!lsGet("dfm_hint_l")) lsSet("dfm_hint_l", 1); // #92-6: the landscape hint has done its job
      // MT-1 (John 15 Dec 16:07): everything the card itself acts on (doors and windows too), not only the markers
      if (path.find((n) => n && n.matches && n.matches(DF_TAPS))) return;
      this._stop(e);
    } else if (mode === "room") {
      const k = path.find((n) => n && n.dataset && n.dataset.k);
      this._stop(e);
      const sp = k && el._specs && el._specs.get(k.dataset.k);
      const eid = sp && (sp.eid || (sp.ents || [])[0] || (sp.item && sp.item.main_entity));
      // #63: a marker set to "Press a button" presses it here too (asking first, in the card's own popup).
      if (sp && sp.item && el._tapAction(sp) === "press") return el._runAction(sp, "press");
      if (eid) this._more(eid);
      return;
    }
    this._stop(e);
    const box = path.find((n) => n && n.classList && n.classList.contains("box"));
    const r = box.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    const f = this._m.floors.find((q) => q.id === el._dfmFloor);
    if (this._m.rooms.filter((q) => q.floor === (f && f.id)).length < 2) return; // #75: one room: no room level
    const areas = (f && f.a.areas) || {};
    let hit = Object.keys(areas).find((id) => Array.isArray(areas[id].shape) && areas[id].shape.length >= 3 && inPoly(x, y, areas[id].shape));
    if (!hit) {
      const near = Object.entries(areas).map(([id, ar]) => [id, Math.hypot(ar.x - x, ar.y - y)]).sort((p, q) => p[1] - q[1])[0];
      if (near && near[1] < 10) hit = near[0];
    }
    const ok = hit && this._m.rooms.some((q) => q.id === hit && q.floor === f.id);
    if (mode === "land") {
      const s = this._s;
      if (ok && !(s.page === "room" && s.room === hit)) Object.assign(s, { page: "room", floor: f.id, room: hit });
      else Object.assign(s, { page: "home", room: null });
      return this._kick(true);
    }
    if (ok) this._go({ page: "room", floor: f.id, room: hit });
  },

  _stop(e) {
    e.stopPropagation();
    e.preventDefault();
  },

  /** One-finger swipe anywhere on a swipe area (#28): next / previous room or floor. */
  _pdown(e) {
    this._ptr = true;
    this._ptrAt = Date.now();
    this._tapAt = performance.now(); // #110: timing from the finger
    this._touched();
    const path = e.composedPath();
    // #79 / #83: the card's overlay rail, Home Replay's bar and its popups never swipe floors or rooms.
    // #112: nor any control: a slider, a legend, the side tools and their popover, the navigation.
    const ctl = path.some((n) => n && ((n.classList && ["dockrow", "dock", "rprail", "rpbar", "rptrack", "layers", "pop", "lmenu", "ovbar", "heatleg", "bar", "tside", "tinfo", "lnav", "lrail"].some((c) => n.classList.contains(c))) || ["INPUT", "SELECT", "TEXTAREA"].includes(n.tagName)));
    // 0.14.9.41: a zoomed plan (or a pinch) moves the plan, it doesn't swipe floors.
    const zc = path.find((n) => n && n.localName === "device-floorplan-card");
    const z = ctl || (zc && zc._zoomBusy && zc._zoomBusy()) ? null : path.find((n) => n && n.dataset && n.dataset.swipe);
    this._sw = z ? { x: e.clientX, y: e.clientY, t: Date.now(), zone: z.dataset.swipe } : null;
  },

  _pup(e) {
    this._ptr = null;
    const sw = this._sw;
    this._sw = null;
    if (!sw) return;
    const zc = e.composedPath().find((n) => n && n.localName === "device-floorplan-card");
    if (zc && zc._zoomBusy && zc._zoomBusy()) return; // a pinch with two fingers
    const dx = e.clientX - sw.x;
    const dy = e.clientY - sw.y;
    if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * 0.7 || Date.now() - sw.t > 900) return;
    this._swAt = Date.now();
    this._step(dx < 0 ? 1 : -1, sw.zone);
  },

  _step(dir, zone) {
    const s = this._s;
    const m = this._m;
    if (zone === "room" || (!zone && s.page === "room")) {
      const list = this._sortRooms(m.rooms.filter((r) => r.floor === s.floor));
      const i = list.findIndex((r) => r.id === s.room);
      const n = list[(i + dir + list.length) % list.length];
      if (n) {
        s.room = n.id;
        this._kick(true);
      }
      return;
    }
    // One order for the swipe, ‹ › and the Navigator: the building's
    // (highest floor first, the site plan under the house, then the other plans).
    const fl = this._navGroups(m).flatMap((g) => g.levels.flat());
    const i = fl.findIndex((f) => f.id === s.floor);
    const n = fl[(i - dir + fl.length) % fl.length];
    if (n && n.id !== s.floor) {
      s.floor = n.id;
      if (s.page === "house") s.page = "home"; // #89: a floor picked = that floor (landscape: its plan)
      this._kick(true);
    }
  },

  /** #22: the floor the Home page starts on. "Opens on" (open_floor): main = the property's
   * main floor; card = the Floorplan card's "Floor when the card opens"; devices = the floor (a plan with a level)
   * with the most devices, ties: the ground floor. Unset: main with a property, else devices. A choice that
   * doesn't apply (no property, no fixed floor, a floor not shown here) Falls to the next: main → card → devices. */
  _mainFloor(m) {
    const how = this._config.open_floor || (m.prop ? "main" : "devices");
    const main = m.prop ? (m.prop.rows.find((r) => r.main) || {}).id : null;
    const card = (this._base || {}).default_floor || null;
    for (const id of how === "main" ? [main, card] : how === "card" ? [card, main] : []) if (id && m.floors.some((f) => f.id === id)) return id;
    const cand = m.floors.filter((f) => Number.isFinite(f.level));
    return (cand.length ? cand : m.floors).map((f) => [f, m.items.filter((x) => x.floor === f.id).length]).sort((p, q) => q[1] - p[1] || (q[0].level === 0) - (p[0].level === 0))[0][0].id;
  },

  // ------------------------------------------------------------- navigation
  _go(next) {
    if (next.page === "room" && !lsGet("dfm_hint_p")) lsSet("dfm_hint_p", 1); // #92-6: the portrait hint has done its job
    const s = this._s;
    s.back.push({ page: s.page, floor: s.floor, room: s.room, ov: s.ov });
    if (s.back.length > 30) s.back.shift();
    Object.assign(s, next);
    this._sheet = null;
    this._frozen = null;
    this._kick(true);
    const pg = this.shadowRoot && this.shadowRoot.querySelector("[data-scroll=pg]");
    if (pg) pg.scrollTop = 0;
  },

  _back() {
    const s = this._s;
    if (this._sheet) {
      // 0.15 #20: Back first closes an open panel (the rooms panel, a sheet).
      this._sheet = null;
      this._freeze = false;
      this._kick(true);
      return;
    }
    if (this._land()) {
      // Landscape: the chosen room off, then the 3D Home (#107).
      if (s.page === "room") Object.assign(s, { page: "home", room: null });
      else if (this._m.levels.length > 1) Object.assign(s, { page: "house", room: null });
      this._kick(true);
      return;
    }
    const p = s.back.pop();
    if (p) Object.assign(s, p);
    else Object.assign(s, { page: "home", room: null });
    this._kick(true);
  },

  _more(eid) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: eid }, bubbles: true, composed: true }));
  },

  _touched() {
    for (const el of (this._plans || new Map()).values()) if (el.isConnected) this._feed(el, true); // #103: a tap: all up to date
    if (!this._land()) return;
    const was = this._hdrHidden;
    this._hdrShow = Date.now();
    if (was) {
      this._hdrHidden = false;
      const h = this.shadowRoot.querySelectorAll(".float");
      for (const x of h) x.classList.remove("gone");
    }
    this._hdrTimer();
  },

  _hdrTimer() {
    clearTimeout(this._hdrT);
    this._hdrT = setTimeout(() => {
      this._hdrHidden = true;
      for (const x of this.shadowRoot.querySelectorAll(".float")) x.classList.add("gone");
    }, 5000);
  },

  _click(e) {
    const t = e.target.closest("[data-a]");
    if (!t) return;
    const a = t.dataset.a;
    const v = t.dataset.v;
    const s = this._s;
    if (a === "back") return this._back();
    if (a === "menu") return this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
    const open = (sh) => {
      this._sheet = sh;
      this._freeze = true;
      this._frozen = null;
      return this._kick(true);
    };
    if (a === "tab") {
      this._sheet = null;
      this._freeze = false;
      return this._go({ page: v, room: null });
    }
    if (a === "house") return this._go({ page: "house", room: null });
    // #85: the place pill and "See all" of Rooms open the Navigator (Home, floors, their rooms).
    if (a === "home" || a === "nav") {
      // 0.15 #20: Home again closes the rooms panel.
      if (a === "home" && this._sheet && this._sheet.step === "nav") {
        this._sheet = null;
        this._freeze = false;
        return this._kick(true);
      }
      return open({ step: "nav" });
    }
    if (a === "appl") return open({ step: "appl", key: v });
    // 0.14.9.41: Activity and the personal settings (the two header buttons).
    if (a === "activity") {
      this._actLoad(this._m, true);
      return open({ step: "act", tab: "just", filter: "all", n: 30 });
    }
    if (a === "psettings") return open({ step: "ps" });
    if (this._psAct(a, v)) return;
    if (a === "acttab" && this._sheet) return open({ ...this._sheet, step: "act", tab: v });
    if (a === "actmore" && this._sheet) return open({ ...this._sheet, n: (this._sheet.n || 30) + 30 });
    if (a === "notifs" || a === "actback") return open({ ...(this._sheet || {}), step: a === "notifs" ? "notifs" : "act" });
    if (a === "ndismiss") return this._hass.callService("persistent_notification", "dismiss", { notification_id: v });
    if (a === "ndismissall") return this._hass.callService("persistent_notification", "dismiss_all", {});
    if (a === "actexp") { // A group row opens in place
      const ex = new Set((this._sheet && this._sheet.exp) || []);
      if (ex.has(v)) ex.delete(v);
      else ex.add(v);
      if (this._sheet) this._sheet.exp = [...ex];
      return this._kick(true);
    }
    if (a === "actfilter") return;
    if (a === "appldone") {
      const x = this._m.items.find((q) => q.ap && q.item.id === v);
      if (x && x.h._applDone) {
        delete x.h._applDone[v];
        if (x.h._applSave) x.h._applSave();
      }
      return this._kick(true);
    }
    // A floor whose rooms are hidden: shown in place, the list stays open.
    if (a === "sheet-expand" && this._sheet) {
      this._sheet = { ...this._sheet, open: v };
      this._frozen = null;
      this._kick(true);
      setTimeout(() => {
        const h = this.shadowRoot.querySelector(`.sheet .nfloor[data-v="${CSS.escape(v)}"]`);
        if (h && h.scrollIntoView) h.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }, 60);
      return;
    }
    // #71: a floor picked in the Navigator: Home shows that floor (its plan, rooms and values).
    if (a === "sheet-floor") {
      this._sheet = null;
      this._freeze = false;
      return this._go({ page: "home", floor: v, room: null });
    }
    if (a === "items") {
      const n = this._m ? this._floorItems(this._m, s.floor, v).length : 0;
      this._sheet = { step: "items", floor: s.floor, kind: v, title: { open: dfT("mob.openings"), cover: dfT("mob.shutters"), alarm: dfT("mob.alert"), offline: dfT("mob.n_offline", { n }), low: dfT("mob.n_low", { n }), warn: dfT("mob.n_warn", { n }) }[v] || "" };
      this._freeze = true;
      this._frozen = null;
      return this._kick(true);
    }
    if (a === "close") {
      this._sheet = null;
      this._freeze = false;
      return this._kick(true);
    }
    if (a === "floor") return this._go({ page: "home", floor: v, room: null }); // #107: landscape: that floor's plan
    if (a === "room") {
      const [f, r] = v.split("|");
      this._sheet = null;
      this._freeze = false;
      return this._go({ page: "room", floor: f, room: r });
    }
    // #89: Home = the whole home: portrait shows the main floor's Home page, landscape the 3D home.
    if (a === "gohome") {
      this._sheet = null;
      this._freeze = false;
      return this._go({ page: "house", room: null, floor: this._mainFloor(this._m) });
    }
    if (a === "ovs") {
      this._sheet = { step: "ov", ov: v };
      return this._kick(true);
    }
    if (a === "issues") {
      this._sheet = { step: "issues" };
      return this._kick(true);
    }
    if (a === "grid") {
      const g = lsGet("dfm_grid") || {};
      g[v] = !g[v];
      lsSet("dfm_grid", g);
      return this._kick(true);
    }
    if (a === "scene") return this._scene(v);
    if (a === "oact") {
      const x = ((this._base || {}).overlay_actions || [])[Number(v)];
      const h = this._helper(this._m.floors.find((q) => q.id === s.floor) || this._m.floors[0]);
      const ent = x && h ? h._ovActEnt(x) : null;
      if (x && x.tap_action && h) h._barRun.call(Object.assign(Object.create(h), { dispatchEvent: (ev) => this.dispatchEvent(ev) }), x.tap_action, ent);
      else if (ent) this._more(ent);
      return;
    }
    if (a === "rmaster") {
      const ents = v.split(",");
      const on = t.dataset.on === "1";
      this._hass.callService("homeassistant", on ? "turn_off" : "turn_on", { entity_id: ents });
      return;
    }
    if (a === "lov") {
      // #104: the tapped overlay is shown as chosen at once; the plan's own redraw (the heavy part) comes right
      // after that is on the screen.
      this._lov = v;
      for (const b of this.shadowRoot.querySelectorAll(".lrail .lr")) b.classList.toggle("on", b.dataset.v === v);
      requestAnimationFrame(() => setTimeout(() => {
        const t0 = performance.now();
        for (const el of (this._plans || new Map()).values()) if (el.isConnected && el._dfmMode === "land" && el.dfSetOverlay) el.dfSetOverlay(v);
        this._dbg(`plan → ${v}: ${(performance.now() - t0).toFixed(0)} ms`);
        this._kick(true);
      }, 0));
      return;
    }
    if (a === "step") return this._step(Number(v), t.dataset.z);
    if (a === "fstep") return this._step(Number(v), "floor");
    if (a === "more") return this._more(v);
    if (a === "tog") {
      e.stopPropagation();
      const st = this._hass.states[v];
      if (!st) return;
      const d = domainOf(v);
      const svc = d === "cover" ? "toggle" : d === "media_player" ? (st.state === "off" ? "turn_on" : "turn_off") : "toggle";
      this._hass.callService(d, svc, { entity_id: v });
      t.classList.toggle("on");
      this._flash(v);
      return;
    }
    if (a === "gfold") {
      const gf = lsGet("dfm_gfold") || {};
      gf[v] = !gf[v];
      lsSet("dfm_gfold", gf);
      return this._kick(true);
    }
    if (a === "fold") {
      lsSet("dfm_fold", !lsGet("dfm_fold"));
      return this._kick(true);
    }
    if (a === "search") return;
  },

  /** #49: the main card's light scenes (All on / All off for the lights shown here). */
  _scene(id) {
    const ents = this._members("lights", this._m.items).map((x) => x.lead).filter((e) => e && TOGGLE_DOMAINS.has(domainOf(e)) && domainOf(e) !== "cover");
    if (id === "all_off") return ents.length && this._hass.callService("homeassistant", "turn_off", { entity_id: ents });
    if (id === "all_on") return ents.length && this._hass.callService("homeassistant", "turn_on", { entity_id: ents });
    const h = this._helper(this._m.floors[0]);
    if (h) DeviceFloorplanCard.prototype._runScene.call(h, id);
  },

  /** #41: a quick action shows on the plan above: the device's marker lights up for a few seconds. */
  _flash(eid) {
    const x = (this._m.items || []).find((i) => i.lead === eid || i.ents.includes(eid));
    if (!x) return;
    setTimeout(() => {
      const el = [...(this._plans || new Map()).values()].find((p) => p.isConnected && p._dfmFloor === x.floor);
      if (!el || !el._specs || !el._highlight) return;
      const sp = [...el._specs.values()].find((q) => q.item && q.item.id === x.item.id);
      if (sp) el._highlight(sp.key);
    }, 700);
  },

  _input(e) {
    const t = e.target;
    if (t.dataset.a === "q") {
      this._q = t.value;
      clearTimeout(this._qT);
      this._qT = setTimeout(() => {
        this._render();
        const q = this.shadowRoot.querySelector("[data-a=q]");
        if (q) {
          q.focus();
          q.setSelectionRange(q.value.length, q.value.length);
        }
      }, 250);
    }
    if (t.dataset.a === "bri") this._busy = true; // no redraws while the slider moves
  },

  _change(e) {
    const t = e.target;
    if (t.dataset.a === "actfilter" && this._sheet) {
      this._sheet = { ...this._sheet, filter: t.value };
      this._frozen = null;
      return this._kick(true);
    }
    if (t.dataset.a === "bri") {
      this._busy = false;
      // Saved once, when the finger lets go (never per step).
      this._hass.callService("light", "turn_on", { entity_id: t.dataset.v, brightness_pct: Number(t.value) });
    }
  },
});
