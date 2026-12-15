Object.assign(DeviceFloorplanPanel.prototype, {

  // ---------------------------------------------------------------- render
  _render() {
    // 0.15.8: another device selected: what was open in place for the last one closes
    if (this._openFor !== this.s.sel) {
      this._openFor = this.s.sel;
      this.s.whatOpen = null;
      this.s.idWhy = null;
      this.s.idRun = null;
    }
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(() => this._renderNow());
  },

  /** 0.13.3: zoom for the plan dialogs (Align floors, Frame the plan, the robot map): the stage's content goes into
   *  a zoomable layer with − / % / + / Fit. Wheel with Ctrl / ⌘ or a trackpad pinch zooms at the pointer, the wheel
   *  pans when zoomed, two fingers pinch on touch screens. The dialog's own drags read the zoomed layer's size. */
  _dzApply() {
    const d = this.s.dialog;
    for (const st of this.shadowRoot.querySelectorAll(".frstage")) {
      if (!d) continue;
      let dz = st.querySelector(":scope > .dz");
      if (!dz) {
        dz = document.createElement("div");
        dz.className = "dz";
        while (st.firstChild) dz.appendChild(st.firstChild);
        st.appendChild(dz);
        const ctl = document.createElement("div");
        ctl.className = "dzctl";
        // It zooms the view only; the titles say so.
        ctl.innerHTML = `<button data-act="dzz" data-v="out" aria-label="Zoom the view out" title="Zoom the view out (nothing changes size)">−</button><span></span><button data-act="dzz" data-v="in" aria-label="Zoom the view in" title="Zoom the view in (nothing changes size)">+</button><button data-act="dzz" data-v="fit" aria-label="Fit the view" title="Fit the view">Fit</button>`;
        st.appendChild(ctl);
      }
      this._dzShow(st);
    }
  },

  _dzState() {
    const d = this.s.dialog;
    if (!d) return null;
    d._vz = d._vz || { z: 1, tx: 0, ty: 0 };
    return d._vz;
  },

  _dzShow(st) {
    const v = this._dzState();
    const dz = st && st.querySelector(":scope > .dz");
    if (!v || !dz) return;
    dz.style.transform = `translate(${v.tx}%, ${v.ty}%) scale(${v.z})`;
    const lab = st.querySelector(".dzctl span");
    if (lab) lab.textContent = `${Math.round(v.z * 100)}%`;
    // At 100 % the whole picture shows: it can't zoom out further (and Fit has nothing to do)
    for (const b of st.querySelectorAll('.dzctl [data-v="out"], .dzctl [data-v="fit"]')) b.disabled = v.z <= 1.001 && !v.tx && !v.ty;
  },

  /** Zoom to z keeping the stage point (vx, vy) (% of the stage) where it is. */
  _dzTo(st, z, vx = 50, vy = 50) {
    const v = this._dzState();
    if (!v) return;
    z = clamp(z, 1, 8);
    const px = (vx - v.tx) / v.z;
    const py = (vy - v.ty) / v.z;
    const lim = (t) => clamp(t, 100 * (1 - z), 0);
    Object.assign(v, { z, tx: lim(vx - px * z), ty: lim(vy - py * z) });
    this._dzShow(st);
  },

  _dzPan(st, dxPct, dyPct) {
    const v = this._dzState();
    if (!v || v.z <= 1) return;
    const lim = (t) => clamp(t, 100 * (1 - v.z), 0);
    v.tx = lim(v.tx + dxPct);
    v.ty = lim(v.ty + dyPct);
    this._dzShow(st);
  },

  /** 0.13.8: the Spin centre picker: tap or drag the crosshair; saved when let go. */
  _spinDown(e) {
    const box = e.target.closest && e.target.closest("[data-spinbox]");
    if (!box) return false;
    const body = this._bodyRec(this.s.sel);
    if (!body || !body.pic || !body.pic.hl) return false;
    e.preventDefault();
    const pt = box.querySelector(".spinpt");
    let ox = body.pic.hl.ox ?? 50;
    let oy = body.pic.hl.oy ?? 50;
    const at = (ev) => {
      const r = box.getBoundingClientRect();
      ox = Math.round(clamp(((ev.clientX - r.left) / r.width) * 100, 0, 100) * 10) / 10;
      oy = Math.round(clamp(((ev.clientY - r.top) / r.height) * 100, 0, 100) * 10) / 10;
      pt.style.left = `${ox}%`;
      pt.style.top = `${oy}%`;
    };
    at(e);
    const up = () => {
      window.removeEventListener("pointermove", at);
      window.removeEventListener("pointerup", up);
      this._change(() => (body.pic.hl = { ...body.pic.hl, ox, oy }));
    };
    window.addEventListener("pointermove", at);
    window.addEventListener("pointerup", up);
    return true;
  },

  _dzDown(e) {
    const st = e.target.closest && e.target.closest(".frstage");
    if (!st || e.pointerType !== "touch") return;
    this._dzPts = this._dzPts || new Map();
    this._dzPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this._dzPts.size !== 2) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this._dzPinch = true;
    const mid = (P) => ({ x: (P[0].x + P[1].x) / 2, y: (P[0].y + P[1].y) / 2, d: Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y) || 1 });
    let last = mid([...this._dzPts.values()]);
    const move = (ev) => {
      if (!this._dzPts.has(ev.pointerId)) return;
      this._dzPts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const now = mid([...this._dzPts.values()]);
      const r = st.getBoundingClientRect();
      const v = this._dzState();
      this._dzTo(st, v.z * (now.d / last.d), ((now.x - r.left) / r.width) * 100, ((now.y - r.top) / r.height) * 100);
      this._dzPan(st, ((now.x - last.x) / r.width) * 100, ((now.y - last.y) / r.height) * 100);
      last = now;
    };
    const up = (ev) => {
      this._dzPts.delete(ev.pointerId);
      if (this._dzPts.size < 2) {
        this._dzPinch = false;
        this._dzPts.clear();
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  },

  /** The rectangle the dialog's drags measure against: the zoomed layer (equals the stage when not zoomed). */
  _dzRect(st) {
    const dz = st && st.querySelector(":scope > .dz");
    return (dz || st).getBoundingClientRect();
  },

  /** 0.15.14 (H1): a draw that fails says so (console, a notice with Reload) instead of leaving a stale screen. */
  _renderNow() {
    if (!this._app) return;
    try {
      this._renderNow0();
    } catch (err) {
      console.error("Device Floorplan:", err);
      if (!this.shadowRoot.getElementById("dferr")) this._app.insertAdjacentHTML("beforeend", `<div class="toast" id="dferr" role="alert"><span>Something went wrong while drawing the Editor.</span><button data-act="pagereload">Reload</button></div>`);
    }
  },

  _renderNow0() {
    this._syncSplit();
    requestAnimationFrame(() => this._fitPop());
    const sideEl = this.shadowRoot.querySelector(".sidecol");
    // Keep the right column's scroll; a newly selected device starts at the top.
    // 0.15 step 1: the inspector covers the list; back to the list keeps where it was.
    if (sideEl && !this._lastSel && this.s.sel) this._listScroll = sideEl.scrollTop;
    const scroll = sideEl && this._lastSel === this.s.sel ? sideEl.scrollTop : !this.s.sel ? this._listScroll || 0 : 0;
    this._lastSel = this.s.sel;
    const focused = this.shadowRoot.activeElement;
    const focusId = focused && focused.id;
    const caret = focused && focused.selectionStart;
    const vsTop = (this.shadowRoot.getElementById("vscroll") || {}).scrollTop || 0; // test12: keep a tall plan's scroll
    const tabsL = (this.shadowRoot.querySelector(".tabs") || {}).scrollLeft || 0; // 0.15: the plan tabs scroll sideways
    // 0.14.9.10: dialogs, full pages and pop-overs keep their scroll across a redraw (a tick no longer jumps up).
    const KEEP = ".modal, .modal .dialog, .welcome, .welcome .dialog, .menu.appset, .menu.flmenu, .layerpop, .mkhelp, .shbox.qg";
    // 0.15.7: every scrolled element inside them too (a list that scrolls on its own, like the review's), found
    // again by its place in the page, so a new scroll area never needs adding here.
    const path = (e) => { const p = []; for (let x = e; x && x !== this._app; x = x.parentElement) p.unshift([...x.parentElement.children].indexOf(x)); return p.join("/"); };
    const keep = new Map();
    for (const r of this.shadowRoot.querySelectorAll(KEEP)) for (const e of [r, ...r.querySelectorAll("*")]) if (e.scrollTop) keep.set(path(e), [e.className, e.scrollTop]);
    this._app.innerHTML = this._html();
    this._qgPlace();
    this._wnBind();
    if (keep.size) for (const r of this.shadowRoot.querySelectorAll(KEEP)) for (const e of [r, ...r.querySelectorAll("*")]) { const k = keep.get(path(e)); if (k && k[0] === e.className) e.scrollTop = k[1]; }
    this._fitHeader();
    const tabsEl = this.shadowRoot.querySelector(".tabs");
    if (tabsEl) {
      tabsEl.scrollLeft = tabsL;
      // Only when the chosen tab is cut off: scroll just enough to show it (measured against the tabs row).
      const on = tabsEl.querySelector(".tabwrap.on, .tab.on");
      if (on) {
        const r = tabsEl.getBoundingClientRect();
        const t = on.getBoundingClientRect();
        if (t.left < r.left) tabsEl.scrollLeft -= r.left - t.left + 8;
        else if (t.right > r.right - 24) tabsEl.scrollLeft += t.right - (r.right - 24) + 8;
      }
    }
    this._vp = this.shadowRoot.querySelector(".viewport");
    if (this._vp) {
      if (!this._ro) this._ro = new ResizeObserver(() => this._sizeViewport());
      this._ro.disconnect();
      this._ro.observe(this._vp.parentElement);
      this._sizeViewport();
      if (vsTop) this._vp.parentElement.scrollTop = vsTop;
      const img = this.shadowRoot.getElementById("planimg");
      const plan = this._plan();
      if (img && plan && plan.image_fallback_url && this.s.imgFailed !== plan.image_url) {
        img.addEventListener("error", () => {
          this.s.imgFailed = plan.image_url;
          this._render();
        }, { once: true });
      }
    }
    this._bindBrandIcons();
    this._dzApply(); // 0.13.3: zoom in the plan dialogs
    if (this.s.geo) this._geoDraw(); // Align on map: tiles, plan and handle drawn in place
    this._bmRender(); // a live map under the plan (nothing is loaded again unless its size, place or north changed)
    if (window.__dfcAlignAnims) window.__dfcAlignAnims(this.shadowRoot); // 0.13.9.1: previews don't restart on redraw
    this._hydrateCardPreview();
    const side2 = this.shadowRoot.querySelector(".sidecol");
    if (side2) side2.scrollTop = scroll;
    if (side2) this._bindSide(side2);
    const foot = this.shadowRoot.querySelector(".lgcard");
    if (foot) this._bindLegend(foot);
    if (focusId) {
      const el = this.shadowRoot.getElementById(focusId);
      if (el) {
        el.focus({ preventScroll: true });
        if (caret != null && el.setSelectionRange) try { el.setSelectionRange(caret, caret); } catch (_e) { /* */ }
      }
    }
    // 0.14.9.6: a section opened by a direct edit on the plan gets the focus (once the drag is over).
    if (this._focusSec && !this._gesture) {
      const h = this.shadowRoot.querySelector(`.ish[data-key="${this._focusSec}"]`);
      this._focusSec = null;
      if (h) {
        h.focus({ preventScroll: true });
        h.scrollIntoView({ block: "nearest" });
      }
    }
    if (this._scrollOpts) {
      // 0.15.8: the section is a shortcut card (.scut) since 0.15; the old selector found nothing, so the list
      // never moved. The side column is what scrolls, under its sticky top. "top" = the section was closed from
      // the notice: back to the top of the list.
      const top = this._scrollOpts === "top", g = this.shadowRoot.querySelector(".scut.opts"), side = this.shadowRoot.querySelector(".sidecol") || this.shadowRoot.querySelector(".side");
      this._scrollOpts = false;
      if (top) for (const el of this.shadowRoot.querySelectorAll(".sidecol, .side")) el.scrollTop = 0; // whichever scrolls
      else if (g && side) {
        const st = side.querySelector(".stick");
        side.scrollTop += g.getBoundingClientRect().top - side.getBoundingClientRect().top - (st ? st.offsetHeight : 0) - 6;
      }
    }
    // Back to the list: the row you came from gets the focus (and stays in view).
    if (this._fromRow && !this.s.sel) {
      const r = this.shadowRoot.querySelector(`.row[data-dev="${CSS.escape(this._fromRow)}"] .main`);
      this._fromRow = null;
      if (r) {
        r.focus({ preventScroll: true });
        r.scrollIntoView({ block: "nearest" });
      }
    }
    this._hydrate();
  },

  /** 0.14.9.9: hovering a legend chip previews those markers on the plan (the others fade). */
  _bindLegend(card) {
    const testOf = (k) => {
      if (!k) return null;
      if (k === "two") return (d) => d.conns.length > 1;
      if (k === "bond") return (d) => !!this._bondOf(d.id) || !!(d.parts && d.parts.length);
      if (k === "stack" || k === "ph" || k.startsWith("dw:") || k.startsWith("ly:")) return null; // Doors & windows: _dwFocus; layers: labels only
      if (k.startsWith("c:")) return (d) => (d.conns.length ? d.conns : ["other"]).slice(0, 2).includes(k.slice(2));
      const want = k.slice(2);
      return (d) => {
        const p = this.work && this.work.positions[d.id];
        return !!p && (want === "approx" ? !!p.approx : !p.approx);
      };
    };
    card.addEventListener("mouseover", (e) => {
      const c = e.target.closest("[data-lg]");
      const k = c ? c.dataset.lg : null;
      if (k === (this._hovLg || null)) return;
      this._hovLg = k;
      this._hovLegend = testOf(k);
      this._renderOverlay();
    });
    card.addEventListener("mouseleave", () => {
      if (!this._hovLg) return;
      this._hovLg = null;
      this._hovLegend = null;
      this._renderOverlay();
    });
  },

  /** 0.14.9.6: drag the side panel's left edge to resize it (kept in this browser); hovering a device row
   *  highlights its marker on the plan. */
  _bindSide(side) {
    const grip = side.querySelector(".sgrip");
    if (grip) grip.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const x0 = e.clientX;
      const w0 = side.getBoundingClientRect().width;
      const move = (ev) => {
        const w = clamp(w0 + (x0 - ev.clientX), 320, 560);
        side.style.flexBasis = `${w}px`;
        side.style.width = `${w}px`;
        this.s.sideW = Math.round(w);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        lsSet("sideW", this.s.sideW);
        this._sizeViewport();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
    const mark = (id, on) => {
      const lead = id && this.work && this.work.positions[id] ? this._bondLeader(id) || id : id;
      const layer = this.shadowRoot.getElementById("layer");
      if (!layer || !lead) return;
      for (const m of layer.querySelectorAll(`[data-mk="${CSS.escape(lead)}"],[data-cluster="${CSS.escape(lead)}"]`)) m.classList.toggle("hov", on);
    };
    side.addEventListener("mouseover", (e) => {
      // 0.14.9.7: hovering a room's header highlights the room's shape on the plan.
      // 0.14.9.9: hovering any group header (or a Mark rooms row) previews it on the plan.
      const gh = e.target.closest(".ghead[data-room], .row.rroom[data-room]");
      const room = gh ? gh.dataset.room : null;
      const gk0 = e.target.closest(".ghead[data-gk]");
      const gk = gk0 ? gk0.dataset.gk : null;
      if (room !== (this._hovRoom || null) || gk !== (this._hovGroup || null)) {
        this._hovRoom = room;
        this._hovGroup = gk;
        this._renderOverlay();
      }
      const r = e.target.closest(".row[data-dev]");
      const id = r ? r.dataset.dev : null;
      if (id === this._hovRow) return;
      mark(this._hovRow, false);
      this._hovRow = id;
      mark(id, true);
    });
    side.addEventListener("mouseleave", () => {
      mark(this._hovRow, false);
      this._hovRow = null;
      if (this._hovRoom || this._hovGroup) {
        this._hovRoom = null;
        this._hovGroup = null;
        this._renderOverlay();
      }
    });
  },

  /** Fit the plan into the space left in the canvas (the legend below always stays visible). */
  /** 0.14.9.13: one header row while the tabs fit; two rows (tabs below) as soon as they'd be cut; the ⌄ list of
   * all plans when even the full-width row is too short. Measured, so it works for any number of floors. */
  _fitHeader() {
    const h = this.shadowRoot && this.shadowRoot.querySelector("header");
    const t = h && h.querySelector(".tabs");
    if (!t) return;
    const cut = () => t.scrollWidth > t.clientWidth + 1;
    h.classList.remove("two", "cut");
    if (cut()) h.classList.add("two");
    if (cut()) h.classList.add("cut");
  },

  _sizeViewport() {
    clearTimeout(this._bmT);
    this._bmT = setTimeout(() => this._bmRender(), 150); // zoomed: the map's tiles for the new size
    this._fitHeader();
    this._qgPlace();
    this._wnBind();
    const plan = this._plan();
    if (!this._vp || !plan) return;
    const canvas = this._vp.parentElement;
    const ratio = plan.width && plan.height ? plan.width / plan.height : 1.6;
    const availW = Math.max(120, canvas.clientWidth - 8);
    const availH = Math.max(120, canvas.clientHeight - 8);
    const w0 = Math.min(availW, availH * ratio);
    // test12 (#16): a plan narrower than the canvas (a tall plan) may grow up to the canvas width when zoomed in
    // (s.g); it then scrolls up / down. Room for the scrollbar is kept. Wide plans: gMax = 1, as before.
    this._gMax = Math.max(1, (availW - 16) / w0);
    const g = Math.min(this.s.g || 1, this._gMax);
    this.s.g = g;
    canvas.classList.toggle("grown", g > 1.001);
    const w = w0 * g;
    this._vp.style.width = `${Math.round(w)}px`;
    this._vp.style.height = `${Math.round(w / ratio)}px`;
    const prevW = this._vpW;
    this._layout();
    if (prevW && Math.abs(prevW - this._vpW) > 2) {
      clearTimeout(this._resizeT);
      this._resizeT = setTimeout(() => this._renderOverlay(true), 120);
    }
  },

  _renderSave() {
    const el = this.shadowRoot.getElementById("save");
    if (el) el.outerHTML = this._saveHtml();
    const u = this.shadowRoot.querySelector('[data-act="undo"]');
    const r = this.shadowRoot.querySelector('[data-act="redo"]');
    if (u) u.disabled = !this._undo.length;
    if (r) r.disabled = !this._redo.length;
  },

  _renderToast() {
    const old = this.shadowRoot.getElementById("toast");
    if (old) old.remove();
    if (!this.s.toast) return;
    this._app.insertAdjacentHTML("beforeend", this._toastHtml());
  },

  _hydrateSoon() {
    if (this._hydT) return;
    this._hydT = setTimeout(() => {
      this._hydT = null;
      this._hydrate();
    }, 1500);
  },

  _hydrate() {
    if (!this._hass) return;
    if (this.s.dialog && this.s.dialog.type === "prop") this._propMap();
    // 0.15 #8: Home Assistant's own icon picker in the dashboard dialog.
    const ip = this.shadowRoot.querySelector("ha-icon-picker[data-dlgicon]");
    if (ip && this.s.dialog) {
      ip.hass = this._hass;
      ip.value = this.s.dialog.icon;
      if (!ip._dfb) {
        ip._dfb = true;
        ip.addEventListener("value-changed", (e) => {
          if (this.s.dialog) this.s.dialog.icon = e.detail.value || "mdi:floor-plan";
        });
      }
    }
    const prev = this.shadowRoot.querySelector("#cardprev > device-floorplan-card");
    if (prev) prev.hass = this._hass;
    const states = this._hass.states || {};
    for (const el of this.shadowRoot.querySelectorAll("[data-ent]")) {
      const ent = el.dataset.ent;
      const so = states[ent];
      el.hass = this._hass;
      if (so) {
        el.stateObj = so;
        if (el.tagName === "HA-STATE-ICON") el.icon = undefined;
      } else {
        el.stateObj = undefined;
        el.icon = el.dataset.fallback;
      }
    }
  },

  /** Integration logo in a round avatar; falls back to the device-type icon. */
  _avatarHtml(d) {
    if (!d.integration) return `<span class="ico av">${this._iconHtml(d)}</span>`;
    const dark = this._hass && this._hass.themes && this._hass.themes.darkMode;
    const fb = (GROUPS[d.category || d.group] || GROUPS.other)[1];
    return `<span class="ico av" title="${esc(d.integration)}"><img class="brand" alt="" loading="lazy" referrerpolicy="no-referrer" data-fallback="${fb}" src="${BRANDS}/${encodeURIComponent(d.integration)}/${dark ? "dark_icon" : "icon"}.png"></span>`;
  },

  _bindBrandIcons() {
    for (const img of this.shadowRoot.querySelectorAll("img.brand:not([data-b])")) {
      img.dataset.b = "1";
      const swap = () => {
        const span = img.parentElement;
        if (span) span.innerHTML = `<ha-icon icon="${img.dataset.fallback}"></ha-icon>`;
      };
      if (img.complete && img.naturalWidth === 0) swap();
      else img.addEventListener("error", swap, { once: true });
    }
  },

  async _hydrateCardPreview() {
    const box = this.shadowRoot.getElementById("cardprev");
    if (!box || box.firstChild) return;
    if (!customElements.get("device-floorplan-card")) {
      try {
        await import(`${STATIC}/device-floorplan-card.js?v=${VERSION}`);
      } catch (_e) {
        box.textContent = "Could not load the card.";
        return;
      }
    }
    if (box.firstChild) return;
    await this._flushSave();
    const card = document.createElement("device-floorplan-card");
    card.setConfig({ type: "custom:device-floorplan-card", plan: this.s.planId, live: { openings_as: "realistic" } });
    card.hass = this._hass;
    box.appendChild(card);
  },

  /** 0.14.9.14: the one status look (ok = done, warn = needs attention, off = not yet). */
  _stat(kind, text, tip = "") {
    const ic = kind === "ok" ? SVG.okring : `<span class="stati">${kind === "warn" ? "!" : ""}</span>`;
    return `<span class="stat ${kind}"${tip ? ` title="${esc(tip)}"` : ""}>${ic}<span>${dfTerms(esc(text))}</span></span>`; // TX-1: a shared piece
  },

  /** The scale's status, in one wording (Measurements panel; the toolbar only while the panel is hidden). */
  _scaleStat() {
    const sc = this._scale();
    if (!sc.x) return this._stat("off", "Not measured");
    // 0.15.7: what has been achieved, and nothing else. A second measurement is optional and two scales that differ
    // are information (the Scale difference row), so neither is a warning.
    return sc.h && sc.v ? this._stat("ok", "Both directions measured") : "";
  },

  _iconHtml(d) {
    if (d.demoIcon) return `<ha-icon icon="${d.demoIcon}"></ha-icon>`;  // the marker guide's examples
    if (d.split && d.as && d.as !== "other") return `<ha-icon icon="${{ light: "mdi:lightbulb", switch: "mdi:toggle-switch-variant", fan: "mdi:fan" }[d.as]}"></ha-icon>`;
    // 0.15.10: a controller with parts on the plan shows as a controller, unless its type was chosen by hand
    if (this._isController && this._isController(d)) return `<ha-icon icon="mdi:light-switch"></ha-icon>`;
    const fb = (GROUPS[d.category || d.group] || GROUPS.other)[1];
    const ent = this.mainEntity[d.id] || d.main_entity;
    // 0.15: "What is it?" sets the icon when the leading entity isn't that kind of thing (a printer led by a sensor).
    if (!d.split && !d.loose && this._whatDetected) {
      const det = this._whatDetected(d);
      const v = this._whatCur(this.deviceOpts[d.id], det) || det;
      const wi = dfWhatIcon(v, ent);
      if (wi) return `<ha-icon icon="${wi}"></ha-icon>`;
    }
    if (ent && customElements.get("ha-state-icon")) return `<ha-state-icon data-ent="${esc(ent)}" data-fallback="${fb}"></ha-state-icon>`;
    return `<ha-icon icon="${fb}"></ha-icon>`;
  },

  /** 0.14.9.8: the open ⓘ box is drawn here, at the top level, so no scrolling panel can cut it off. */
  _html() {
    this._ipop = "";
    const h = this._html0() + this._geoHtml(); // Align on map: a full-window layer over everything
    return this._ipop ? h + this._ipop : h;
  },

  _html0() {
    const s = this.s;
    if (s.loading) return `<div class="welcome"><p>Loading…</p></div>`;
    if (s.error) return `${this._headerHtml(true)}<div class="welcome"><div class="dialog"><h2>Could not load</h2><p class="err">${esc(s.error)}</p><div class="acts"><button class="btn primary" data-act="reload">Try again</button></div></div></div>`;
    // First run: create the plan first, then choose which kinds of devices go on it.
    if (!this.plans.length) return `${this._headerHtml(true)}<div class="welcome">${this._planFormHtml("create", true)}</div>${this._modalHtml()}${this._menuHtml()}`;
    if (!this.setupDone) return `${this._headerHtml(true)}${this._setupHtml()}`;
    const p = this._plan();
    const noImage = p && !p.image_url;
    // 0.8.2: the header runs the full width; steps, guide and plan on the left; the right column starts under the header.
    // 0.15.2: which side is newer says what to do. Home Assistant already runs the newer version (the browser still has
    // the old page): reload the page. The page is newer (new files, Home Assistant not restarted yet): restart.
    const vcmp = (x, y) => {
      const A = String(x).split(/[^0-9]+/).filter(Boolean).map(Number), B = String(y).split(/[^0-9]+/).filter(Boolean).map(Number);
      for (let i = 0; i < Math.max(A.length, B.length); i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) - (B[i] || 0);
      return 0;
    };
    const restart = !this.backendVersion || this.backendVersion === VERSION ? ""
      : vcmp(this.backendVersion, VERSION) > 0
        ? `<div class="restartbar">${this._stat("warn", RELOAD_MSG)} <button class="btn" data-act="pagereload">Reload page</button></div>`
        : `<div class="restartbar">${this._stat("warn", RESTART_MSG)}</div>`;
    return `${this._headerHtml(false)}${restart}<div class="body"><div class="lcol">${noImage ? "" : this._toolbarHtml()}
      <main>${this._planHtml()}</main></div>${noImage ? "" : this._sideHtml()}</div>${this.s.wn === "first" ? this._wnHtml() : ""}${noImage ? "" : this._qgHtml()}${this._toastHtml()}${this._modalHtml()}${this._menuHtml()}`;
  },
});
