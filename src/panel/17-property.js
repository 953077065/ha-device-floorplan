/** The Views card's key in the structure editor (never a building name). */
const DF_VIEWS_KEY = "__views";

Object.assign(DeviceFloorplanPanel.prototype, {

  // -------------------------------------------------------------- 0.15 Property wizard (,
  // ). Option 1: a detailed plan of the whole property; the house is cut out of it as its
  // own floorplan. Option 2: an existing site plan + the main house floorplan, lined up; every HA area on one plan
  // of the property. Option 3: house floorplans only; a site plan is made first. The other floors follow the main.
  _propFlows: {
    1: [["name", "Property"], ["site", "Site plan"], ["house", "House"], ["manage", "Manage"], ["floors", "Floors"], ["north", "Orientation"], ["review", "Review"]],
    2: [["name", "Property"], ["select", "Select"], ["align", "Align"], ["areas", "Areas"], ["floors", "Floors"], ["north", "Orientation"], ["review", "Review"]],
    3: [["name", "Property"], ["create", "Site plan"], ["select", "Main floor"], ["align", "Align"], ["floors", "Floors"], ["north", "Orientation"], ["review", "Review"]],
  },

  _propFlow(d) {
    return this._propFlows[d.opt] || this._propFlows[2];
  },

  /** The key of a step ("start" before the first). */
  _propKey(d, i = d.step) {
    return i < 0 ? "start" : (this._propFlow(d)[i] || [])[0];
  },

  /** Open the wizard (Settings & tools → Property). With a property it opens at Review, every step reachable. */
  _propOpen() {
    const pr = this.property;
    const cfg = (this._hass && this._hass.config) || {};
    const opt = pr ? pr.option || 2 : null; // no option chosen for you
    const last = (this._propFlows[opt || 2] || []).length - 1;
    const d = {
      type: "prop",
      step: pr ? last : -1,
      max: pr ? last : -1,
      opt,
      manage: pr ? pr.manage || null : null,
      hname: "House",
      name: pr ? pr.name : cfg.location_name || "Home",
      location: pr ? pr.location : cfg.latitude != null ? { lat: cfg.latitude, lon: cfg.longitude } : null,
      site: pr ? pr.site_plan : null, // The user picks
      main: pr ? pr.main_plan : null,
      areas: {},
      linked: pr && pr.linked ? pr.linked.map((b) => ({ ...b })) : [],
      views: pr && Array.isArray(pr.views) ? [...pr.views] : [], 
      chk: null,
      saved: !!pr,
      err: null,
    };
    for (const p of this.plans) this._signImage(p);
    if (pr) {
      this._propAlignInit(d);
      const m = this.plans.find((p) => p.id === pr.main_plan);
      const st = this.plans.find((p) => p.id === pr.site_plan);
      if (pr.option === 1 && m && st && d.w) Object.assign(d, { hx: d.x, hy: d.y, hw: d.w, ha: d.a, hh: d.w * (m.height / m.width) * (st.width / st.height), hname: m.name });
      this._propCheck(d);
      // An unfinished property continues at the first step that isn't complete.
      if (!pr.done) {
        let i = 0;
        for (; i < last; i++) if (!this._propCanNext({ ...d, step: i })) break;
        Object.assign(d, { step: i, max: i });
      }
    }
    this.s.menu = null;
    this.s.dialog = d;
  },

  _propAlignInit(d) {
    const main = this.plans.find((p) => p.id === d.main);
    const site = this.plans.find((p) => p.id === d.site);
    if (!main || !site || !main.width || !site.width) return;
    const on = main.on_site && "x" in main.on_site ? main.on_site : null;
    const ms = this._mpp(main);
    const mr = this._mpp(site);
    d.measured = !!(ms && mr);
    d.x = on ? on.x : 50;
    d.y = on ? on.y : 50;
    // The size from the metres (w0); Adjust scale multiplies it by k. "house": the house's
    // measurements are right (the site plan's are corrected), "site": the other way round, "eye": lined up by eye,
    // each keeps its own (stored as on_site.fit = "visual").
    d.w0 = d.measured ? ((main.width * ms) / (site.width * mr)) * 100 : null;
    const eye = d.measured && on && on.fit === "visual" && on.w;
    // Nothing pre-chosen; once the size differs from 100 % the user must answer.
    Object.assign(d, { k: eye ? on.w / d.w0 : 1, fit: eye ? "eye" : null, scaleOpen: !!eye, floorsFix: null, measureOther: false });
    d.scaleSnap = { k: d.k, fit: d.fit, floorsFix: null }; // what ✕ / Esc on the panel goes back to (#5)
    d.w = d.measured ? d.w0 * d.k : on ? on.w : 30;
    d.a = on ? on.a || 0 : 0;
    d.alignFor = `${d.site}|${d.main}`;
  },

  /** Adjust scale is one panel for two dialogs: the property's Align step (the main
   * floor on the site plan) And a floor's Align (the floor on its reference floor). T = the plan being sized, B = the
   * plan under it. The answers keep T's measurements ("house"), B's ("site") or both ("eye", a size by eye). */
  _scaleCtx(d) {
    const al = d.type === "align";
    return { T: this.plans.find((p) => p.id === (al ? d.plan : d.main)), B: this.plans.find((p) => p.id === (al ? d.ref : d.site)) };
  },

  /** The size from k (the floor dialog keeps its centre; the property's x / y are the centre already). */
  _scaleSet(d) {
    if (!d.measured) return;
    if (d.type !== "align") {
      d.w = d.w0 * d.k;
      return;
    }
    const cx = d.x + d.w / 2;
    const cy = d.y + d.h / 2;
    Object.assign(d, { w: d.w0 * d.k, h: d.h0 * d.k });
    Object.assign(d, { x: cx - d.w / 2, y: cy - d.h / 2 });
  },

  /** A new size (slider or corner handle): moves the picture and the numbers at once;
   * render = redraw the panel (the answers that depend on it). */
  _propScaleLive(k, render) {
    const d = this.s.dialog;
    if (!d || !["prop", "align"].includes(d.type) || !d.measured) return;
    d.k = Math.min(1.25, Math.max(0.75, k));
    this._scaleSet(d);
    const root = this.shadowRoot;
    const w = root.querySelector(".alimgw");
    const { T, B } = this._scaleCtx(d);
    if (w && d.type === "align") {
      const W = d.o.x2 - d.o.x1;
      const H = d.o.y2 - d.o.y1;
      Object.assign(w.style, { left: `${((d.x - d.o.x1) / W) * 100}%`, top: `${((d.y - d.o.y1) / H) * 100}%`, width: `${(d.w / W) * 100}%`, height: `${(d.h / H) * 100}%` });
    } else if (w && T && B) {
      w.style.width = `${d.w}%`;
      w.style.height = `${d.w * (T.height / T.width) * (B.width / B.height)}%`;
    }
    const pc = root.getElementById("scalepc");
    if (pc) pc.textContent = `${Math.round(d.k * 1000) / 10} %`;
    const sl = root.getElementById("scalek");
    if (sl && Number(sl.value) !== Math.round(d.k * 200) / 2) sl.value = Math.round(d.k * 200) / 2;
    if (render) this._render();
    else clearTimeout(this._scaleT), (this._scaleT = setTimeout(() => this._render(), 400));
  },

  /** The main floor is lined up by eye today (kept on the in-between saves until Finish decides). */
  _mainOnSiteFit(d) {
    const main = this.plans.find((p) => p.id === d.main);
    return !!(main && main.on_site && main.on_site.fit === "visual");
  },

  /** The house floors lined up to the main floor in metres (they follow a house correction
   * only with the user's approval), and the ones that can't (not measured or not aligned). */
  _propScaleFloors(d) {
    const { T, B } = this._scaleCtx(d);
    const tid = T && T.id;
    const fl = this.plans.filter((p) => p.id !== tid && p.id !== (B && B.id) && (d.type === "align" ? (p.frame_eff || {}).ref === tid : this._inHouse(p)));
    const ok = fl.filter((p) => this._mpp(p) && p.align && "x" in p.align);
    return { ok, other: fl.filter((p) => !ok.includes(p)) };
  },

  /** What Finish (or Save) Changes in the plans' measurements: [{plan, f}] (reference
   * lengths × f) or [{plan, refs}] (a new measurement, C). Nothing for a fit by eye. */
  _propScaleChanges(d) {
    const { T: main, B: site } = this._scaleCtx(d);
    if (!main || !site) return [];
    if (!d.measured) {
      if (!d.measureOther) return [];
      const ms = this._mpp(main);
      const mr = this._mpp(site);
      if (ms && !mr) return [{ plan: site, refs: [{ ax: 0, ay: 50, bx: 100, by: 50, length: +((main.width * ms) / (d.w / 100)).toFixed(2), dir: "h" }] }];
      if (mr && !ms) return [{ plan: main, refs: [{ ax: 0, ay: 50, bx: 100, by: 50, length: +((site.width * mr * d.w) / 100).toFixed(2), dir: "h" }] }];
      return [];
    }
    const k = d.k || 1;
    if (Math.abs(k - 1) < 0.0005 || !d.fit || d.fit === "eye") return [];
    if (d.fit === "house") return [{ plan: site, f: 1 / k }];
    return [{ plan: main, f: k }, ...(d.floorsFix === "fix" ? this._propScaleFloors(d).ok.map((p) => ({ plan: p, f: k })) : [])];
  },

  /** Commit the measurement changes (Finish / Save only): the reference lengths, nothing else. */
  async _propScaleApply(d) {
    for (const c of this._propScaleChanges(d)) {
      const refs = c.refs || (c.plan.refs || []).map((r) => ({ ...r, length: +Math.min(10000, Math.max(0.01, r.length * c.f)).toFixed(3) }));
      const res = await this._ws("plan/update", { plan_id: c.plan.id, refs });
      Object.assign(c.plan, { refs: res.refs || refs });
    }
  },

  /** The widths in metres for the result lines: the house (its own measurements) and the site plan. */
  _propWidths(d) {
    const { T: main, B: site } = this._scaleCtx(d);
    const ms = this._mpp(main);
    const mr = this._mpp(site);
    return { house: ms ? main.width * ms : null, site: mr ? site.width * mr : null };
  },

  /** The Adjust scale panel / the one-measured offer. */
  _propScaleHtml(d, name) {
    const W = this._propWidths(d);
    const { T, B } = this._scaleCtx(d);
    if (!T || !B) return "";
    const tid = T.id;
    const bid = B.id;
    const m = (v) => `${v.toFixed(1)} m`;
    if (!d.measured) {
      if (!W.house === !W.site) return "";
      const known = W.house ? tid : bid;
      const other = W.house ? bid : tid;
      const ch = this._propScaleChanges({ ...d, measureOther: true })[0];
      const wide = ch ? ch.refs[0].length : 0;
      return `<label class="pachoice"><input type="checkbox" data-act="scalemeasure" ${d.measureOther ? "checked" : ""}><span><b>Measure ${esc(name(other))} from ${esc(name(known))}</b><small>With the size you set here, ${esc(name(other))} is ${m(wide)} wide. Its measurement is saved when you finish.</small></span></label>`;
    }
    if (!d.scaleOpen) return "";
    // The question only once the size differs from 100 %; each answer says
    // what it does, with the real widths. Both measurements can be right (a garage needn't fill the roof's outline).
    const k = d.k || 1;
    const changed = Math.abs(k - 1) >= 0.0005;
    // A floor adapts to its reference, never the other way round (the reference's
    // size also places the house on the site and the other floors): two answers in a floor's Align.
    const fl0 = d.type === "align";
    const opt = (v, title, sub) => `<label class="pachoice ${d.fit === v ? "on" : ""}"><input type="radio" name="scalefit" data-act="scalefit" data-v="${v}" ${d.fit === v ? "checked" : ""}><span><b>${title}</b><small>${sub}</small></span></label>`;
    const fl = changed && d.fit === "site" ? this._propScaleFloors(d) : { ok: [], other: [] };
    const names = (arr) => arr.map((p) => esc(p.name)).join(", ");
    const floorsQ = fl.ok.length ? `<div class="scaleq"><b>${names(fl.ok)} ${fl.ok.length === 1 ? "is" : "are"} lined up to ${esc(name(tid))} in metres.</b>
        <label class="pachoice ${d.floorsFix === "fix" ? "on" : ""}"><input type="radio" name="scalefl" data-act="scalefl" data-v="fix" ${d.floorsFix === "fix" ? "checked" : ""}><span><b>Recalibrate ${fl.ok.length === 1 ? "it" : "them"} too (× ${k.toFixed(2)})</b><small>${fl.ok.length === 1 ? "It stays" : "They stay"} lined up.</small></span></label>
        <label class="pachoice ${d.floorsFix === "keep" ? "on" : ""}"><input type="radio" name="scalefl" data-act="scalefl" data-v="keep" ${d.floorsFix === "keep" ? "checked" : ""}><span><b>Keep their measurements</b><small>${fl.ok.length === 1 ? "It no longer lines" : "They no longer line"} up with ${esc(name(tid))}; align ${fl.ok.length === 1 ? "it" : "them"} again in Floors.</small></span></label></div>` : "";
    const warn = fl.other.length ? `<p class="fhelp">${names(fl.other)}: not measured or not aligned, so ${fl.other.length === 1 ? "it isn't" : "they aren't"} changed.</p>` : "";
    const q = changed ? `<p class="scaleqt">Which measurements should we keep?</p>
      ${fl0 ? "" : opt("house", `Keep ${esc(name(tid))}'s measurements`, `${esc(name(bid))} will be recalibrated (${m(W.site)} → ${m(W.site / k)} wide).<span class="rectag">Recommended if your floorplan was measured more accurately.</span>`)}
      ${opt("site", `Keep ${esc(name(bid))}'s measurements`, `${esc(name(tid))} will be recalibrated (${m(W.house)} → ${m(W.house * k)} wide).${fl0 ? `<span class="rectag">Recommended: ${esc(name(bid))} is the reference.</span>` : ""}`)}
      ${opt("eye", "Keep both measurements: visual alignment only", `Each plan keeps its own measurements; ${esc(name(tid))} is drawn at this size on ${esc(name(bid))} (${m(W.house * k)} there, ${m(W.house)} on its own plan).`)}
      ${floorsQ}${warn}<p class="fhelp">Your existing room boundaries and device positions remain unchanged relative to their floorplan images.</p>` : `<p class="fhelp">Drag the slider or a corner if the plans don't match.</p>`;
    return `<div class="scalepanel">
      <div class="scalehd"><ha-icon icon="mdi:ruler"></ha-icon><b>Adjust scale</b><span style="flex:1"></span><button class="link" data-act="scalereset" ${changed ? "" : "disabled"}>Reset scale</button><button class="small" data-act="scaleclose" title="Close: back to the size before" aria-label="Close Adjust scale">✕</button></div>
      <div class="scaleinfo"><ha-icon icon="mdi:information-outline"></ha-icon><div><p>Each floorplan has its own physical dimensions, defined in the <b>Measure</b> step of the Floorplan Editor.</p><p>When overlaying two floorplans, their images are scaled according to these dimensions. Differences in measurement or image accuracy may cause them not to match perfectly.</p><p>If you need to resize the floorplan image to achieve a better alignment, adjust its scale and choose which plan's original measurements you want to preserve.</p></div></div>
      <label class="scalesl"><span>Size: <b id="scalepc">${Math.round(k * 1000) / 10} %</b></span><input type="range" id="scalek" min="75" max="125" step="0.5" value="${Math.round(k * 200) / 2}" aria-label="Size of ${esc(name(tid))} on ${esc(name(bid))}"><small class="fhelp">100% represents the size calculated from your existing measurements.</small></label>
      ${q}</div>`;
  },

  /** The Size row of both Align dialogs: measured plans open Adjust scale; unmeasured ones are sized with − / +. */
  _scaleSizeRow(d) {
    const size = d.measured
      ? `<span class="alhint">Plans scaled to their measured dimensions. Images don't match?</span>${d.scaleOpen ? "" : `<button class="btn" data-act="scaleopen"><ha-icon icon="mdi:ruler"></ha-icon>Adjust scale</button>`}`
      : `<button class="btn" data-act="sitenudge" data-k="w" data-v="0.97" title="Smaller" aria-label="Smaller">−</button><button class="btn" data-act="sitenudge" data-k="w" data-v="1.03" title="Larger" aria-label="Larger">+</button><span class="alhint">Measure both plans and the size is set for you.</span>`;
    return `<div class="alrow"><span class="ash">Size</span>${size}</div>`;
  },

  /** Property step: Home Assistant's own map card at the home zone (falls back to the coordinates). */
  async _propMap() {
    const host = this.shadowRoot.getElementById("propmap");
    if (!host) return;
    if (this._propMapEl) {
      if (this._propMapEl.parentNode !== host) host.appendChild(this._propMapEl);
      this._propMapEl.hass = this._hass;
      return;
    }
    if (this._propMapBusy || this._propMapFail) return;
    this._propMapBusy = true;
    try {
      const helpers = window.loadCardHelpers ? await window.loadCardHelpers() : null;
      if (!helpers) throw new Error("no card helpers");
      const el = helpers.createCardElement({ type: "map", entities: ["zone.home"], default_zoom: 17, aspect_ratio: "16:5" });
      el.hass = this._hass;
      this._propMapEl = el;
      const h2 = this.shadowRoot.getElementById("propmap");
      if (h2) h2.appendChild(el);
    } catch (_e) {
      this._propMapFail = true;
      this._render();
    }
    this._propMapBusy = false;
  },

  async _propCheck(d) {
    try {
      d.chk = await this._ws("property/check", { site_plan: d.site, main_plan: d.main });
      d.err = null;
    } catch (err) {
      d.chk = null;
      d.err = (err && err.message) || "Couldn't read the plans";
    }
    if (this.s.dialog === d) this._render();
  },

  /** Areas on more than one plan of the property that still need a choice. */
  _propOpenAreas(d) {
    return ((d.chk && d.chk.areas) || []).filter((a) => a.plans.length > 1 && !d.areas[a.id]);
  },

  _propCanNext(d) {
    const k = this._propKey(d);
    if (k === "start") return !!d.opt;
    if (k === "name") return !!(d.name || "").trim();
    if (k === "select") return !!(d.site && d.main && d.site !== d.main);
    if (k === "site") return !!d.site;
    if (k === "create") return !!(d.site || d.mk);
    if (k === "house") return !!(d.main || (d.hw > 0.5 && d.hh > 0.5 && !this._propHouseWhy(d)));
    if (k === "manage") return !!d.manage;
    if (k === "areas") return !!d.chk && !this._propOpenAreas(d).length;
    if (k === "align" && this._propScaleWhy(d)) return false;
    return true;
  },

  /**.14.9.31 #4: what the scale still needs from the user ("" = nothing). */
  _propScaleWhy(d) {
    if (!d.measured || Math.abs((d.k || 1) - 1) < 0.0005) return "";
    if (!d.fit) return "Choose which measurements to keep";
    if (d.fit === "site" && this._propScaleFloors(d).ok.length && !d.floorsFix) return "Choose what happens to the other floors";
    return "";
  },

  /** Read what the current step typed (fields are read when leaving the step). */
  _propRead(d) {
    const v = (id) => {
      const el = this.shadowRoot.getElementById(id);
      return el ? el.value : null;
    };
    const k = this._propKey(d);
    if (k === "name" && v("propname") != null) d.name = v("propname").trim();
    if (k === "create" || (d.stForm || {}).k === "site") {
      if (v("propw") != null) d.pw = Number(v("propw"));
      if (v("propd") != null) d.pd = Number(v("propd"));
    }
    if (k === "house") {
      if (v("prophname") != null) d.hname = v("prophname").trim();
    }
  },

  async _propGo(d, step) {
    this._propRead(d);
    const from = this._propKey(d);
    const to = this._propKey(d, step);
    const fwd = step > d.step;
    if (fwd && !this._propCanNext(d)) return;
    d.err = null;
    if (from === "start" && fwd) {
      // The option sets the steps: start the option's flow from the first step.
      if (d.flowFor !== d.opt) {
        d.flowFor = d.opt;
        d.max = 0;
      }
    }
    if (from === "create" && fwd && !d.site && !(await this._propMakeSite(d))) return this._render();
    if (to === "align" && d.alignFor !== `${d.site}|${d.main}`) this._propAlignInit(d);
    if (to === "areas" && (!d.chk || d.chkFor !== `${d.site}|${d.main}`)) {
      d.chkFor = `${d.site}|${d.main}`;
      d.areas = {};
      await this._propCheck(d);
    }
    if (to === "floors" && fwd && from !== "floors") {
      // Option 1: the house floorplan is cut out of the site plan now (once). Every option: the main floor
      // becomes the house reference now, so the other floors can be lined up to it in this step.
      if (from === "manage" && !d.main && !(await this._propExtract(d))) return this._render();
      if (!(await this._propSave(d, false))) return;
      await this._propCheck(d);
    }
    d.step = step;
    d.max = Math.max(d.max, step);
    this._render();
  },

  /** Option 3: make the site plan: a plain background of the plot's size, or the user's own image. */
  /** F-9: a plain background of the plot (width × depth in metres, a line every 5 m), in one of the site colours. */
  async _sitePlain(pw, pd, col) {
    const W = 1600;
    const H = Math.max(100, Math.round((W * pd) / pw));
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    const sw = SITE_COLOURS.find((x) => x[0] === col) || SITE_COLOURS[0];
    g.fillStyle = sw[0];
    g.fillRect(0, 0, W, H);
    g.strokeStyle = sw[2] ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.08)";
    g.lineWidth = 1;
    const step = (W / pw) * 5; // a line every 5 m
    for (let x = step; x < W; x += step) g.strokeRect(Math.round(x) + 0.5, -1, 0, H + 2);
    for (let y = step; y < H; y += step) g.strokeRect(-1, Math.round(y) + 0.5, W + 2, 0);
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    return new File([blob], "site.png", { type: "image/png" });
  },

  /** F-9: the colour of a plain site background (its corner), as one of the site colours. */
  async _siteColour(p) {
    const src = this._imgSrc(p);
    if (!src) return null;
    try {
      const img = await new Promise((res, rej) => {
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = () => res(im);
        im.onerror = rej;
        im.src = src;
      });
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const g = c.getContext("2d");
      g.drawImage(img, 2, 2, 1, 1, 0, 0, 1, 1);
      const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
      const near = (hex) => { const n = parseInt(hex.slice(1), 16); return Math.abs((n >> 16) - r) + Math.abs(((n >> 8) & 255) - gg) + Math.abs((n & 255) - b); };
      return SITE_COLOURS.reduce((best, x) => (near(x[0]) < near(best[0]) ? x : best))[0];
    } catch (_e) {
      return null;
    }
  },

  /** F-9: how a site plan was made: a plain background when its two measurements are the picture's full width and
   *  height (as the Builder and the site edit draw them), then its plot size; else a picture. */
  _siteKind(p) {
    const r = (p && p.refs) || [];
    const h = r.find((x) => x.dir === "h" && x.ax === 0 && x.bx === 100), v = r.find((x) => x.dir === "v" && x.ay === 0 && x.by === 100);
    return r.length === 2 && h && v ? { mk: "plain", pw: h.length, pd: v.length } : { mk: "image" };
  },

  async _propMakeSite(d) {
    let file = null;
    let mpp = null;
    if (d.mk === "plain") {
      if (!(d.pw >= 2 && d.pw <= 2000 && d.pd >= 2 && d.pd <= 2000)) {
        d.err = "Enter the width and the depth of the plot in metres (2 to 2000).";
        return false;
      }
      file = await this._sitePlain(d.pw, d.pd, d.col);
      mpp = d.pw / 1600;
    } else if (d.mk === "image") {
      file = d.file;
      if (!file) {
        d.err = "Choose an image of your plot.";
        return false;
      }
    }
    try {
      const plan = await this._ws("plan/create", { name: "Site plan", kind: "view" });
      this.plans.push(plan);
      await this._uploadFile(plan, file, true);
      if (mpp) {
        const res = await this._ws("plan/update", { plan_id: plan.id, refs: [{ ax: 0, ay: 50, bx: 100, by: 50, length: d.pw, dir: "h" }, { ax: 50, ay: 0, bx: 50, by: 100, length: d.pd, dir: "v" }] });
        Object.assign(plan, res);
      }
      this._signImage(plan);
      d.site = plan.id;
      return true;
    } catch (err) {
      d.err = (err && err.message) || "Couldn't make the site plan";
      return false;
    }
  },

  /** Option 1: cut the house out of the site plan at full resolution (the drawn box, turned), as a new floor
   *  plan lined up exactly where it was cut; its scale comes from the site plan's. */
  async _propExtract(d) {
    const site = this.plans.find((p) => p.id === d.site);
    const src = site && this._imgSrc(site);
    if (!src) {
      d.err = "The site plan's picture isn't loaded yet. Try again in a moment.";
      return false;
    }
    try {
      const img = await new Promise((res, rej) => {
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = () => res(im);
        im.onerror = () => rej(new Error("Couldn't read the site plan's picture"));
        im.src = src;
      });
      const IW = img.naturalWidth;
      const IH = img.naturalHeight;
      const w = Math.max(16, Math.round((d.hw / 100) * IW));
      const h = Math.max(16, Math.round((d.hh / 100) * IH));
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      g.translate(w / 2, h / 2);
      g.rotate((-d.ha * Math.PI) / 180);
      g.drawImage(img, -(d.hx / 100) * IW, -(d.hy / 100) * IH);
      const png = /\.png(\?|$)/i.test(site.image_url || "");
      const type = png ? "image/png" : "image/jpeg";
      const blob = await new Promise((res) => c.toBlob(res, type, 0.92));
      // No choice here; the site plan's HA floor (if any) Moves to the house on save.
      const body = { name: (d.hname || "House").slice(0, 60), kind: "floor" };
      if (!site.floor_id) Object.assign(body, { floor_id: null, level: 0 });
      const plan = await this._ws("plan/create", body);
      this.plans.push(plan);
      await this._uploadFile(plan, new File([blob], png ? "house.png" : "house.jpg", { type }), true);
      const mpp = this._mpp(site);
      if (mpp) {
        const m = mpp * (site.width / IW); // metres per pixel of the full picture
        const res = await this._ws("plan/update", { plan_id: plan.id, refs: [{ ax: 0, ay: 50, bx: 100, by: 50, length: +(w * m).toFixed(3), dir: "h" }, { ax: 50, ay: 0, bx: 50, by: 100, length: +(h * m).toFixed(3), dir: "v" }] });
        Object.assign(plan, res);
      }
      // Remembered as cut out of the site plan: its line-up is exact, nothing to align.
      Object.assign(plan, await this._ws("plan/update", { plan_id: plan.id, cut_from: site.id }));
      this._signImage(plan);
      Object.assign(d, { main: plan.id, x: d.hx, y: d.hy, w: d.hw, a: d.ha, alignFor: `${d.site}|${plan.id}`, cut: true });
      return true;
    } catch (err) {
      d.err = (err && err.message) || "Couldn't make the house floorplan";
      return false;
    }
  },

  /** Option 1: what lies inside the drawn house box on the site plan (rooms by their pin, and devices). */
  _propInside(d) {
    const site = this.plans.find((p) => p.id === d.site);
    if (!site || !(d.hw > 0) || !(d.hh > 0)) return { rooms: [], devices: 0 };
    const a = (d.ha * Math.PI) / 180;
    const inBox = (q) => {
      const dx = ((q.x - d.hx) / 100) * site.width;
      const dy = ((q.y - d.hy) / 100) * site.height;
      const rx = dx * Math.cos(a) + dy * Math.sin(a);
      const ry = -dx * Math.sin(a) + dy * Math.cos(a);
      return Math.abs(rx) <= (d.hw / 200) * site.width && Math.abs(ry) <= (d.hh / 200) * site.height;
    };
    const rooms = Object.entries(site.anchors || {}).filter(([k, q]) => !k.startsWith("__") && inBox(q)).map(([k]) => (this.areaById.get(k) || {}).name || k);
    const devices = Object.values(site.positions || {}).filter(inBox).length;
    return { rooms, devices };
  },

  /** The site plan's rooms against the house box: "in" (goes with the house), "x" (across
   * the edge: you choose) or "out". An outline decides; without one, its pin. Overlaps under 0.5 m (measured)
   * or 2 % of the box (wall thickness) don't count as across. */
  _propHouseRooms(d) {
    const site = this.plans.find((p) => p.id === d.site);
    if (!site || !(d.hw > 0) || !(d.hh > 0)) return [];
    const W = site.width;
    const H = site.height;
    const a = ((d.ha || 0) * Math.PI) / 180;
    const hw = (d.hw / 200) * W;
    const hh = (d.hh / 200) * H;
    const mpp = this._mpp(site);
    const tol = mpp ? 0.5 / mpp : 0.02 * Math.min(hw, hh) * 2;
    const out = (x, y) => { // > 0 outside the box (px), < 0 inside
      const dx = ((x - d.hx) / 100) * W;
      const dy = ((y - d.hy) / 100) * H;
      const rx = dx * Math.cos(a) + dy * Math.sin(a);
      const ry = -dx * Math.sin(a) + dy * Math.cos(a);
      return Math.max(Math.abs(rx) - hw, Math.abs(ry) - hh);
    };
    const inPoly = (P, x, y) => P.reduce((c, p, i) => {
      const q = P[(i + 1) % P.length];
      return (p[1] > y) !== (q[1] > y) && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0] ? !c : c;
    }, false);
    const res = [];
    for (const [aid, pin] of Object.entries(site.anchors || {})) {
      if (aid.startsWith("__")) continue;
      const shape = (site.shapes || {})[aid];
      let cls;
      if (shape && shape.length > 2) {
        const o = shape.map((q) => out(q[0], q[1]));
        const mx = Math.max(...o);
        const mn = Math.min(...o);
        cls = mx <= tol ? "in" : mn < -tol || inPoly(shape, d.hx, d.hy) ? "x" : "out";
      } else cls = out(pin.x, pin.y) <= 0 ? "in" : "out";
      res.push({ aid, name: (this.areaById.get(aid) || {}).name || aid, cls, pin, shape: shape && shape.length > 2 ? shape : null });
    }
    return res;
  },

  /** A room put on the house: the box grows along its own sides (keeping its turn) just
   * enough to take in the room's whole outline, so nothing of it is cut away. Never shrinks. */
  _propHouseGrow(d, aid) {
    const site = this.plans.find((p) => p.id === d.site);
    const shape = site && (site.shapes || {})[aid];
    if (!shape || shape.length < 3) return false;
    const W = site.width;
    const H = site.height;
    const a = ((d.ha || 0) * Math.PI) / 180;
    const cx = (d.hx / 100) * W;
    const cy = (d.hy / 100) * H;
    let x1 = -(d.hw / 200) * W;
    let x2 = -x1;
    let y1 = -(d.hh / 200) * H;
    let y2 = -y1;
    const m = 0.004 * Math.max(W, H); // a hair outside the outline
    let grew = false;
    for (const q of shape) {
      const dx = (q[0] / 100) * W - cx;
      const dy = (q[1] / 100) * H - cy;
      const lx = dx * Math.cos(a) + dy * Math.sin(a);
      const ly = -dx * Math.sin(a) + dy * Math.cos(a);
      if (lx - m < x1) { x1 = lx - m; grew = true; }
      if (lx + m > x2) { x2 = lx + m; grew = true; }
      if (ly - m < y1) { y1 = ly - m; grew = true; }
      if (ly + m > y2) { y2 = ly + m; grew = true; }
    }
    if (!grew) return false;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    Object.assign(d, { hx: ((cx + mx * Math.cos(a) - my * Math.sin(a)) / W) * 100, hy: ((cy + mx * Math.sin(a) + my * Math.cos(a)) / H) * 100, hw: ((x2 - x1) / W) * 100, hh: ((y2 - y1) / H) * 100 });
    return true;
  },

  /** #4: what the House step still needs ("" = nothing). */
  _propHouseWhy(d) {
    if (d.main) return "";
    const hc = d.hcross || {};
    return this._propHouseRooms(d).some((r) => (r.cls === "x" && hc[r.aid] !== "site") || (hc[r.aid] === "house" && r.cls !== "in")) ? "Choose where each room across the edge belongs" : "";
  },

  /** #4: redraw the room colours and the counts while the box moves (no full render mid-drag). */
  _propHouseLive(d) {
    const root = this.shadowRoot;
    const rooms = this._propHouseRooms(d);
    const n = { in: 0, x: 0, out: 0 };
    for (const r of rooms) {
      n[r.cls]++;
      for (const el of root.querySelectorAll(`[data-hroom="${CSS.escape(r.aid)}"]`)) el.setAttribute("class", `${el.dataset.base} ${r.cls}`);
    }
    for (const k of Object.keys(n)) {
      const b = root.querySelector(`[data-hcnt="${k}"]`);
      if (b) {
        b.textContent = String(n[k]);
        b.closest(".fbtn").hidden = k === "x" && !n.x;
      }
    }
  },

  /** Save the property. done = Finish (the areas are applied); otherwise only the plans and the line-up. */
  async _propSave(d, done) {
    const was = this.property && this.property.done ? this.property : null;
    const body = {
      property: {
        name: (d.name || "Home").trim().slice(0, 40),
        location: d.location || null,
        site_plan: d.site,
        main_plan: done ? this._stState(d).main : d.main,
        // A fit by eye is kept as such (only on Finish / Save, like the measurements).
        // A new main floor (Buildings & floors) takes over the house's place: the backend carries it (no on_site).
        ...(done && this._stState(d).main !== d.main ? {} : { on_site: d.x != null ? { x: +d.x.toFixed(3), y: +d.y.toFixed(3), w: +d.w.toFixed(3), a: +(d.a || 0).toFixed(2), ...(done && d.measured && d.fit === "eye" && Math.abs((d.k || 1) - 1) >= 0.0005 ? { fit: "visual" } : !done && this._mainOnSiteFit(d) ? { fit: "visual" } : {}) } : {} }),
        option: d.opt || 2,
        // A finished property stays finished on the in-between save (0.14.9.29): only Finish applies a new
        // choice of where the house is managed, and only Remove property removes it.
        ...(d.opt === 1 && (done || !was ? d.manage : was.manage) ? { manage: done || !was ? d.manage : was.manage } : {}),
        linked: this._propPlaces(d, d.linked || []).map((b) => { const r = done && (d.stRep || []).find((x) => x.old === b.plan_id); return r ? { ...b, plan_id: r.nw } : b; }).filter((b) => b.plan_id !== d.site && b.plan_id !== d.main && !(done && (d.stOut || []).includes(b.plan_id))),
        ...(d.houseName ? { house_name: d.houseName } : {}),
        // The house's floors are exactly the ones Buildings & floors / Review show.
        ...(done ? { house: this._stState(d).house.map((p) => p.id) } : {}),
        views: done ? this._stState(d).views.map((p) => p.id) : d.views || [], 
        // Display choices of the site plan (Site plan display) are kept as they are.
        ...(was ? { site_devices: was.site_devices !== false, house_overlay: was.house_overlay !== false, house_opacity: was.house_opacity ?? 70 } : {}),
        done: done || !!was,
      },
      ...(done ? { areas: { ...(d.opt === 1 && d.manage === "move" ? Object.fromEntries(Object.entries(d.hcross || {}).map(([aid, v]) => [aid, v === "house" ? d.main : d.site])) : {}), ...d.areas, ...this._stMoves(d) } } : {}),
    };
    try {
      if (done) await this._stApply(d, "pre");
      const res = await this._ws("property/save", body);
      this._applyState(res.state);
      if (done && ((d.stOut || []).length || (d.stRep || []).length)) {
        await this._stApply(d, "post");
        const st = await this._ws("state");
        this._applyState(st);
      }
      if (done) await this._propScaleApply(d); // Measurements only on Finish / Save
      if (done && d.stSite) await this._siteApply(d);
      if (done) await this._propNorthApply(d); // one north for the property (Orientation step)
      d.saved = true;
      d.moved = res.moved || [];
      return true;
    } catch (err) {
      this._saveError(err);
      return false;
    }
  },

  /** One wizard step opened alone from the property menu (Save returns to the menu). */
  _propOpenStep(k) {
    this._propOpen();
    const d = this.s.dialog;
    const i = this._propFlow(d).findIndex((f) => f[0] === k);
    if (i < 0) return;
    Object.assign(d, { step: i, max: i, single: k });
    if (k === "align" && d.opt === 1) d.alignFor = null; // Option 1: the cut-out house is lined up like Option 2's
    if (k === "align") this._propAlignInit(d);
  },

  /** Settings & tools → Property for a finished property: the property (picture, counts, tree)
   * and its four screens; each returns here. The Property Builder only for a complete restructure. */
  _propsHtml(wrap) {
    const pr = this.property;
    const site = this.plans.find((x) => x.id === pr.site_plan);
    const sc = { ...this._dashScope(site), focus: null };
    const { nb, nf } = this._propCounts();
    const img = site && this._imgSrc(site);
    const chev = '<ha-icon icon="mdi:chevron-right"></ha-icon>';
    return wrap(`<div class="inchd"><span class="asi big"><ha-icon icon="dfp:property"></ha-icon></span><span class="ast"><h2>Manage property</h2><small>Your property, its buildings and floors</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      <div class="pmcard">
        <div class="pmhd">${img ? `<img class="pmimg" src="${esc(img)}" alt="">` : `<span class="pmimg"><ha-icon icon="dfp:property"></ha-icon></span>`}<span class="ast"><b>${esc(pr.name || "Property")}</b><small>${nb} building${nb === 1 ? "" : "s"} · ${nf} floor${nf === 1 ? "" : "s"}</small></span></div>
        ${this._propTreeHtml(sc, null, true)}
        <div class="appset pmrows">${this._propRowsHtml()}</div>
        <div class="appset pmrows"><button class="asrow" data-act="propbuilder" role="menuitem"><span class="asi"><ha-icon icon="mdi:map-marker-path"></ha-icon></span><span class="ast"><b>Property Builder</b><small>Go through all the steps again</small></span><span class="ase">${chev}</span></button>
        <button class="asrow danger" data-act="propstartover" role="menuitem"><span class="asi"><ha-icon icon="mdi:link-variant-off"></ha-icon></span><span class="ast"><b>Dissolve property…</b><small>Remove the property grouping; every floorplan stays</small></span><span class="ase">${chev}</span></button></div>
      </div>
      <div class="acts"><span style="flex:1"></span><button class="btn" data-act="closedlg">Done</button></div>`, 600);
  },

  _propHtml(d, wrap) {
    if (d.single) {
      const key = d.single;
      const title = { name: "Property settings", floors: "Buildings & floors", align: "Building alignment", north: "Property orientation" }[key];
      const name = (id) => (this.plans.find((p) => p.id === id) || {}).name || "—";
      const R = { name: this._propStepName, floors: this._propStepFloors, align: this._propStepAlign, north: this._propStepNorth };
      const body = (d.err ? `<p class="err">${esc(d.err)}</p>` : "") + R[key].call(this, d, name);
      const head = `<div class="inchd"><span class="asi big"><ha-icon icon="dfp:property"></ha-icon></span><span class="ast"><h2>${title}</h2><small>${esc(d.name || "Property")}</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>`;
      const sw1 = key === "align" ? this._propScaleWhy(d) : "";
      return wrap(`${head}<div class="propbody">${body}</div><div class="acts"><span style="flex:1"></span>${sw1 ? this._stat("warn", sw1) : ""}<button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="propsave1" ${(key === "name" && !(d.name || "").trim()) || sw1 ? "disabled" : ""}>Save</button></div>`, 900, true);
    }
    const flow = this._propFlow(d);
    const steps = flow.map((f) => f[1]);
    const key = this._propKey(d);
    const last = steps.length - 1;
    const name = (id) => (this.plans.find((p) => p.id === id) || {}).name || "—";
    const head = `<div class="inchd"><span class="asi big"><ha-icon icon="dfp:property"></ha-icon></span><span class="ast"><h2>${d.saved && key === "review" ? esc(d.name || "Property") : "Build your property"}</h2><small>${d.step < 0 ? "Choose how to start" : `Step ${d.step + 1} of ${steps.length} · ${steps[d.step]}`}</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>`;
    const bar = d.step < 0 ? "" : `<div class="steps propsteps" role="tablist">${steps.map((t, i) => `<button role="tab" class="step ${i === d.step ? "on" : ""}" data-act="propgo" data-v="${i}" ${i > d.max ? "disabled" : ""}><span class="num ${i < d.step || (d.saved && i !== d.step) ? "done" : ""}">${i < d.step || (d.saved && i !== d.step) ? "✓" : i + 1}</span>${t}</button>`).join("")}</div>`;
    const R = { start: this._propStart, name: this._propStepName, select: this._propStepSelect, site: this._propStepSite, create: this._propStepCreate, house: this._propStepHouse, manage: this._propStepManage, align: this._propStepAlign, areas: this._propStepAreas, floors: this._propStepFloors, north: this._propStepNorth, review: this._propStepReview };
    const body = (d.err && key !== "areas" ? `<p class="err">${esc(d.err)}</p>` : "") + R[key].call(this, d, name);
    const can = this._propCanNext(d);
    const open = key === "areas" ? this._propOpenAreas(d).length : 0;
    const next = d.step === last
      ? `<button class="btn primary" data-act="propfinish">${d.saved && this.property && this.property.done ? "Save" : "Finish"}</button>`
      : `<button class="btn primary" data-act="propnext" ${can ? "" : "disabled"}>Next</button>`;
    const left = d.step === -1 ? `<button class="btn" data-act="closedlg">Not now</button>`
      : d.step === last && this.property ? `<button class="btn" data-act="propstartover">Remove property…</button>`
        : `<button class="btn" data-act="propback">Back</button>`;
    const sw = key === "align" ? this._propScaleWhy(d) : key === "house" ? this._propHouseWhy(d) : "";
    const why = open ? this._stat("warn", `${open} room${open === 1 ? "" : "s"} on two floorplans · choose one for ${open === 1 ? "it" : "each"}`) : sw ? this._stat("warn", sw) : "";
    return wrap(`${head}${bar}<div class="propbody">${body}</div><div class="acts">${left}<span style="flex:1"></span>${why}${d.step === -1 ? "" : `<button class="btn" data-act="closedlg">Cancel</button>`}${next}</div>`, 900, true);
  },

  /** Each option with a small drawing, the situation in your words and
   * what we'll do; a benefits row under it. Drawings are plain shapes in theme colours (light and dark). */
  _propStart(d) {
    const P = "var(--df-primary)";
    const plot = (x, w) => `<rect x="${x}" y="6" width="${w}" height="60" rx="6" fill="color-mix(in srgb, var(--df-ok) 14%, var(--df-card))" stroke="color-mix(in srgb, var(--df-ok) 35%, transparent)"/>`;
    const tree = (x, y) => `<circle cx="${x}" cy="${y}" r="5" fill="color-mix(in srgb, var(--df-ok) 45%, var(--df-card))"/>`;
    const rooms = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="var(--df-card)" stroke="var(--df-sec)" stroke-width="1.2"/><path d="M${x + w * 0.45} ${y}v${h}M${x} ${y + h * 0.55}h${w * 0.45}M${x + w * 0.45} ${y + h * 0.5}h${w * 0.55}" stroke="var(--df-sec)" stroke-width="1"/>`;
    const sheet = (x, y) => `<rect x="${x + 6}" y="${y - 5}" width="44" height="34" rx="3" fill="var(--df-card)" stroke="color-mix(in srgb, ${P} 40%, transparent)"/><rect x="${x}" y="${y}" width="44" height="34" rx="3" fill="var(--df-card)" stroke="${P}" stroke-width="1.2"/><path d="M${x + 20} ${y}v34M${x} ${y + 18}h20" stroke="color-mix(in srgb, ${P} 50%, transparent)"/>`;
    const link = (x1, x2) => `<path d="M${x1} 36H${x2}" stroke="${P}" stroke-width="1.2" stroke-dasharray="3 3"/>`;
    const svg = (inner) => `<svg class="pdraw" viewBox="0 0 160 72" aria-hidden="true">${inner}</svg>`;
    const art = {
      1: svg(`${plot(4, 152)}${tree(16, 18)}${tree(16, 54)}${tree(144, 18)}${tree(144, 54)}${rooms(44, 18, 72, 36)}<rect x="38" y="13" width="84" height="46" rx="3" fill="none" stroke="${P}" stroke-width="1.4" stroke-dasharray="4 3"/>`),
      2: svg(`${plot(4, 80)}${tree(14, 16)}${tree(14, 56)}<path d="M28 22h40v28H28z" fill="var(--df-card)" stroke="var(--df-sec)"/><path d="M28 22l20 14 20-14M48 36v14" stroke="var(--df-sec)" fill="none"/>${link(84, 104)}${sheet(106, 22)}`),
      3: svg(`<rect x="4" y="6" width="80" height="60" rx="6" fill="color-mix(in srgb, var(--df-sec) 12%, var(--df-card))" stroke="var(--df-div)" stroke-dasharray="4 3"/><path d="M4 48L84 26M30 6l14 60" stroke="color-mix(in srgb, var(--df-sec) 30%, transparent)" stroke-width="5"/><path d="M44 24c-6 0-9 4-9 8 0 6 9 14 9 14s9-8 9-14c0-4-3-8-9-8z" fill="${P}"/><circle cx="44" cy="32" r="3" fill="var(--df-card)"/>${link(84, 104)}${sheet(106, 22)}`),
    };
    const mark = (on) => `<span class="pradio ${on ? "on" : ""}" aria-hidden="true">${on ? '<ha-icon icon="mdi:check"></ha-icon>' : ""}</span>`;
    const card = (n, title, sub, said, todo) => `<button class="propopt pstart ${d.opt === n ? "on" : ""}" data-act="propopt" data-v="${n}" aria-pressed="${d.opt === n}">
      <span class="pohd"><span class="pok">Option ${n}</span>${mark(d.opt === n)}</span>${art[n]}<b>${title}</b><small>${sub}</small>
      <q>${said}</q><span class="potodo"><span class="ash">What we'll do</span>${todo}</span></button>`;
    const ben = (draw, title, line) => `<div class="pben"><svg class="pdraw" viewBox="0 0 160 64" aria-hidden="true">${draw}</svg><b>${title}</b><small>${line}</small></div>`;
    const dot = (x, y, c = P) => `<circle cx="${x}" cy="${y}" r="3.5" fill="var(--df-card)" stroke="${c}" stroke-width="1.6"/>`;
    const layer = (y, on) => `<path d="M40 ${y}l40-10 40 10-40 10z" fill="${on ? `color-mix(in srgb, ${P} 18%, var(--df-card))` : "var(--df-card)"}" stroke="${on ? P : "var(--df-sec)"}" stroke-width="1.1"/>`;
    return `<p class="prolead">Bring your site plan, buildings and floors together into one property. Your rooms, devices and floorplans then work together in the Floorplan Editor, the Floorplan Card and the Mobile card.</p>
      <div class="propopts">${card(1, "Detailed property plan", "House interior included", "I already have a floorplan of my entire property, including the interior of my house.", "Simply outline your house and we'll automatically extract it as a separate floorplan, keeping its existing rooms and devices.")}
      ${card(2, "Property overview + house floorplans", "Separate existing plans", "I already have a site plan and separate house floorplans in Floorplan Editor.", "Connect and align your house floorplans to the site plan.")}
      ${card(3, "House floorplans only", "No site plan yet", "I already have one or more house floorplans, but no site plan.", "Make a site plan from an image or a plain background, and connect your floors.")}</div>
      <span class="ash pbenh">Your cards &amp; dashboards</span>
      <div class="pbens">${ben(`<rect x="4" y="4" width="152" height="56" rx="6" fill="color-mix(in srgb, var(--df-ok) 14%, var(--df-card))"/>${tree(14, 14)}${tree(146, 50)}${rooms(40, 14, 80, 36)}${dot(54, 24)}${dot(104, 40)}${dot(132, 22, "var(--df-ok)")}${dot(22, 46, "var(--df-ok)")}`, "Your property at a glance", "Indoor and outdoor devices together on the site plan.")}
      ${ben(`${layer(46)}${layer(34)}${layer(22, true)}<rect x="134" y="8" width="18" height="48" rx="9" fill="var(--df-card)" stroke="var(--df-div)"/><circle cx="143" cy="20" r="5" fill="${P}"/><circle cx="143" cy="32" r="5" fill="none" stroke="var(--df-sec)"/><circle cx="143" cy="44" r="5" fill="none" stroke="var(--df-sec)"/>`, "Seamless navigation", "Switch between the site, the house floors and other buildings from the card.")}
      ${ben(`<rect x="14" y="8" width="92" height="50" rx="4" fill="var(--df-card)" stroke="var(--df-sec)" stroke-width="1.2"/>${rooms(22, 16, 50, 34)}<rect x="78" y="16" width="20" height="14" rx="2" fill="color-mix(in srgb, ${P} 20%, var(--df-card))"/><rect x="78" y="34" width="20" height="16" rx="2" fill="color-mix(in srgb, ${P} 12%, var(--df-card))"/><rect x="118" y="6" width="30" height="54" rx="5" fill="var(--df-card)" stroke="var(--df-sec)" stroke-width="1.2"/>${rooms(122, 14, 22, 18)}<rect x="122" y="36" width="22" height="4" rx="2" fill="color-mix(in srgb, ${P} 25%, var(--df-card))"/><rect x="122" y="44" width="22" height="4" rx="2" fill="color-mix(in srgb, ${P} 15%, var(--df-card))"/>`, "Connected dashboards", "One connected property across desktops, wall panels and mobile devices.")}</div>
      <p class="fhelp">You can change any of this later in Settings &amp; tools → Property.</p>`;
  },

  _propStepName(d) {
    // Always Home Assistant's current home location (it can change in the other tab).
    const cfg = (this._hass && this._hass.config) || {};
    if (cfg.latitude != null) d.location = { lat: cfg.latitude, lon: cfg.longitude };
    const loc = d.location;
    const where = loc ? `${Number(loc.lat).toFixed(5)}, ${Number(loc.lon).toFixed(5)}` : null;
    const link = `<a class="link" href="/config/general" target="_blank" rel="noopener">Change in Home Assistant</a>`; 
    const map = loc && !this._propMapFail ? `<div class="propmap" id="propmap"></div>` : "";
    return `<label class="f">Name of your property<input type="text" id="propname" maxlength="40" value="${esc(d.name || "")}"></label>
      ${map}<div class="proprow fhelp">${loc ? `Your home location in Home Assistant · ${where}` : "No home location set in Home Assistant"}<span style="flex:1"></span>${link}</div>`;
  },

  _propStepSelect(d) {
    const tile = (p, act, on) => `<button class="proptile ${on ? "on" : ""}" data-act="${act}" data-id="${esc(p.id)}">
      <span class="ptimg">${this._imgSrc(p) ? `<img src="${esc(this._imgSrc(p))}" alt="" draggable="false">` : ""}${on ? `<span class="ptok"><ha-icon icon="mdi:check"></ha-icon></span>` : ""}</span>
      <b>${esc(p.name)}</b><small>${p.kind === "floor" ? `Floor · Level ${p.level ?? "–"}` : "View"} · ${Object.keys(p.positions || {}).length} placed</small></button>`;
    const withImg = this.plans.filter((p) => p.image_url && p.width);
    const sites = withImg.map((p) => tile(p, "propsite", p.id === d.site)).join("");
    const mains = withImg.filter((p) => p.kind === "floor" && p.id !== d.site).map((p) => tile(p, "propmain", p.id === d.main)).join("");
    const nm = (id) => esc((this.plans.find((p) => p.id === id) || {}).name || "");
    // One question at a time: once the site plan is chosen it folds into one line (Change opens it again).
    const sp = this.plans.find((p) => p.id === d.site);
    const q1 = `<h3 class="proph">Which floorplan shows your whole property?</h3>`;
    if (d.opt === 3) d.siteOpen = false;
    const siteQ = sp && !d.siteOpen
      ? `${q1}<div class="propchosen"><span class="ptimg">${this._imgSrc(sp) ? `<img src="${esc(this._imgSrc(sp))}" alt="" draggable="false">` : ""}</span><span><b>${esc(sp.name)}</b><small>Your site plan</small></span><span style="flex:1"></span>${d.opt === 3 ? "" : `<button class="btn" data-act="propsitechange">Change</button>`}</div>`
      : `${q1}<p class="fhelp">Usually an aerial view or a plan of the plot. It becomes your site plan: the overview of the house, the garden and anything else on it.</p><div class="proptiles">${sites}</div>`;
    const mainQ = sp && !d.siteOpen ? `<h3 class="proph">Which floorplan is the main floor of your house?</h3><p class="fhelp">Usually the ground floor. You'll line it up on the site plan in the next step, and your other floors stay aligned to it.</p>
      <div class="proptiles">${mains || `<p class="fhelp">No floor with a picture yet.</p>`}</div>` : "";
    return `${siteQ}${mainQ}
      ${d.site && d.main && d.site !== d.main ? `<div class="propinfo">${this._stat("ok", `${nm(d.site)} is your site plan · ${nm(d.main)} is the main floor of your house`)}</div>` : ""}`;
  },

  /** Option 1: the detailed plan of the whole property, house interior included. */
  _propStepSite(d) {
    const tiles = this.plans.filter((p) => p.image_url && p.width).map((p) => `<button class="proptile ${p.id === d.site ? "on" : ""}" data-act="propsite" data-id="${esc(p.id)}" ${d.main ? "disabled" : ""}>
      <span class="ptimg">${this._imgSrc(p) ? `<img src="${esc(this._imgSrc(p))}" alt="" draggable="false">` : ""}${p.id === d.site ? `<span class="ptok"><ha-icon icon="mdi:check"></ha-icon></span>` : ""}</span>
      <b>${esc(p.name)}</b><small>${p.kind === "floor" ? `Floor · Level ${p.level ?? "–"}` : "View"} · ${Object.keys(p.positions || {}).length} placed</small></button>`).join("");
    return `<h3 class="proph">Which floorplan shows your whole property, with the inside of your house?</h3>
      <p class="fhelp">It becomes your site plan. In the next step you mark the house on it, and the house becomes its own floorplan.</p>
      <div class="proptiles">${tiles}</div>`;
  },

  /** Option 3: make the site plan. */
  _propStepCreate(d) {
    const sp = this.plans.find((p) => p.id === d.site);
    if (sp) {
      return `<div class="propchosen"><span class="ptimg">${this._imgSrc(sp) ? `<img src="${esc(this._imgSrc(sp))}" alt="" draggable="false">` : ""}</span><span><b>${esc(sp.name)}</b><small>Your site plan · made in this wizard</small></span></div>
        <p class="fhelp">Next, choose the main floor of your house and line it up on it.</p>`;
    }
    return `<p class="prolead">Your site plan is the overview of the whole plot: the house, the garden and anything else on it. Make it from an image of the plot, or from a plain background of its size.</p>
      ${this._siteCards(d)}
      <p class="fhelp">It's added to your plans as “Site plan” when you press Next. You can rename it later.</p>`;
  },

  /** A plain background's size: the house's, to help choose the plot's (the main floor when chosen, else the largest
   *  measured floorplan). Nothing when no floorplan is measured. */
  _siteSizeHint(d) {
    const sz = (p) => { const z = p && this._geoSize(p); return z && z.w > 0 && z.h > 0 ? z : null; };
    let p = this.plans.find((x) => x.id === d.main && sz(x));
    if (!p) p = this.plans.filter((x) => x.kind === "floor" && x.image_type !== "angled" && sz(x)).sort((a, b) => sz(b).w * sz(b).h - sz(a).w * sz(a).h)[0];
    if (!p) return "";
    const z = sz(p), m = (v) => (Math.round(v * 10) / 10).toFixed(1);
    return `<small class="fhelp sitesz">For reference: ${esc(p.name)} measures ${m(z.w)} × ${m(z.h)} m. Make the plot larger than your house.</small>`;
  },

  /** The Builder's site plan choices, also the site edit of Buildings & floors (F-9): an image, or a plain background
   *  of the plot's size in one of the site colours. */
  _siteCards(d, cur = null) {
    const card = (k, icon, title, body) => `<div class="propopt pmk ${d.mk === k ? "on" : ""}" data-act="propmk" data-v="${k}" role="button" tabindex="0"><span class="pok"><ha-icon icon="${icon}"></ha-icon></span><b>${title}</b>${body}</div>`;
    const sw = SITE_COLOURS.map((c) => `<button class="sitesw ${(d.col || SITE_COLOURS[0][0]) === c[0] ? "on" : ""}" data-act="propcol" data-v="${c[0]}" style="background:${c[0]}" title="${c[1]}" aria-label="${c[1]}" aria-pressed="${(d.col || SITE_COLOURS[0][0]) === c[0]}"></button>`).join("");
    const pick = cur && cur.mk === "image" ? "Choose another image…" : "Choose an image…";
    return `<div class="propopts two">
      ${card("image", "mdi:image-outline", "An image of your plot", `<span>An aerial photo, a screenshot of a map or a drawing of the plot.</span>${d.mk === "image" ? `<label class="btn"><input type="file" id="propfile" accept="image/png,image/jpeg,image/webp" hidden>${d.file ? esc(d.file.name) : pick}</label>` : ""}`)}
      ${card("plain", "mdi:texture-box", "A plain background", `<span>A background of the plot's size, with a line every 5 m. Its size is set, so the house fits in at the right size if it's measured.</span>${d.mk === "plain" ? `<span class="proprow"><label class="f">Width (m)<input type="number" id="propw" min="2" max="2000" step="0.5" value="${d.pw || ""}"></label><label class="f">Depth (m)<input type="number" id="propd" min="2" max="2000" step="0.5" value="${d.pd || ""}"></label></span>${this._siteSizeHint(d)}<span class="sitecols"><small>Background</small>${sw}</span>` : ""}`)}
      </div>`;
  },

  /** Option 1: mark the house on the site plan (drag a box, then turn it); name it and choose its HA floor. */
  _propStepHouse(d, _name) {
    const site = this.plans.find((p) => p.id === d.site);
    if (!site) return "";
    const main = d.main && this.plans.find((p) => p.id === d.main);
    if (main) {
      return `<div class="propchosen"><span class="ptimg">${this._imgSrc(main) ? `<img src="${esc(this._imgSrc(main))}" alt="" draggable="false">` : ""}</span><span><b>${esc(main.name)}</b><small>Your house floorplan · cut out of ${esc(site.name)}</small></span></div>
        <p class="fhelp">To cut it out again, remove the property in the Review step and build it again.</p>`;
    }
    const ar = site.width / site.height;
    // #4: 8 handles (corners and sides) resize the box along its own turn; the rooms show where they go.
    const hdl = ["tl", "t", "tr", "r", "br", "b", "bl", "l"].map((c) => `<i class="hhd ${c}" data-hhd="${c}"></i>`).join("");
    const box = d.hw > 0 ? `<div class="hbox" data-houserect="1" style="left:${d.hx}%;top:${d.hy}%;width:${d.hw}%;height:${d.hh}%;transform:translate(-50%,-50%) rotate(${d.ha}deg)">${hdl}</div>` : "";
    const rooms = this._propHouseRooms(d);
    const sel = d.hsel || "";
    const shapes = rooms.map((r) => (r.shape ? `<polygon data-hroom="${esc(r.aid)}" data-base="hrm${sel && sel !== r.cls ? " fade" : ""}" class="hrm${sel && sel !== r.cls ? " fade" : ""} ${r.cls}" points="${r.shape.map((q) => q.join(",")).join(" ")}"/>` : `<circle data-hroom="${esc(r.aid)}" data-base="hrm pin${sel && sel !== r.cls ? " fade" : ""}" class="hrm pin${sel && sel !== r.cls ? " fade" : ""} ${r.cls}" cx="${r.pin.x}" cy="${r.pin.y}" r="0.8"/>`)).join("");
    const labels = rooms.map((r) => `<span class="hrl${sel && sel !== r.cls ? " fade" : ""}" style="left:${r.pin.x}%;top:${r.pin.y}%">${esc(r.name)}</span>`).join("");
    const n = { in: 0, x: 0, out: 0 };
    for (const r of rooms) n[r.cls]++;
    const cnt = (k, label) => `<button class="fbtn hcnt ${k} ${sel === k ? "act" : ""}" data-act="hsel" data-v="${k}" ${k === "x" && !n.x ? "hidden" : ""}><i class="hdot"></i>${label}<span class="cnt" data-hcnt="${k}">${n[k]}</span></button>`;
    const counts = d.hw > 0 && rooms.length ? `<div class="hcnts">${cnt("in", "Inside")}${cnt("x", "Across the edge")}${cnt("out", "Outside")}</div>` : "";
    const hn = esc(d.hname || "House");
    // One compact panel beside the picture: a House | site switch per room.
    const xs = rooms.filter((r) => r.cls === "x" || (d.hcross || {})[r.aid]);
    const done = (r) => { const v = (d.hcross || {})[r.aid]; return v === "site" || (v === "house" && r.cls === "in"); };
    const nDone = xs.filter(done).length;
    const seg = (r, k, t) => `<button class="${(d.hcross || {})[r.aid] === k ? "on" : ""}" data-act="hcross" data-id="${esc(r.aid)}" data-v="${k}">${t}</button>`;
    const xpanel = xs.length ? `<aside class="hxpanel">
        <div class="hxhd">${this._stat(nDone === xs.length ? "ok" : "warn", "Rooms across the edge")}<span class="hxst ${nDone === xs.length ? "ok" : ""}">${nDone} of ${xs.length} resolved</span></div>
        <p class="fhelp">Choose which floorplan each room belongs to.</p>
        ${xs.map((r) => `<div class="hxrow ${done(r) ? "" : "open"}" data-hxrow="${esc(r.aid)}"><span class="hxn">${esc(r.name)}</span><span class="hxseg">${seg(r, "house", hn)}${seg(r, "site", esc(site.name))}</span><ha-icon icon="${done(r) ? "mdi:check-circle-outline" : "mdi:alert-circle-outline"}"></ha-icon></div>`).join("")}
        ${d.hgrew ? `<p class="fhelp">The box grew to take in ${esc(d.hgrew)}.</p>` : ""}
        ${nDone < xs.length ? `<p class="hxfoot">${xs.length - nDone} room${xs.length - nDone === 1 ? "" : "s"} still need${xs.length - nDone === 1 ? "s" : ""} a decision.</p>` : ""}
      </aside>` : "";
    const turn = (v, label) => `<button class="btn" data-act="hnudge" data-v="${v}" title="Turn ${Math.abs(v)}° ${v < 0 ? "left" : "right"}" ${d.hw > 0 ? "" : "disabled"}>${label}</button>`;
    const sfl = site.floor_id && this.floors.find((x) => x.floor_id === site.floor_id);
    const hn0 = esc(d.hname || "House");
    const floorLine = `${sfl ? `${hn0} takes ${esc(sfl.name)} (Home Assistant) from ${esc(site.name)}, which becomes your site plan without a floor.` : `${hn0} has no Home Assistant floor (level 0).`} You can change it later in the floor's settings.`;
    return `<div class="proprow"><span>Drag a box around the house on <b>${esc(site.name)}</b>, then fit it: drag its sides or corners, turn it until it sits along the outer walls, and drag inside it to move it.</span></div>
      <div class="${xpanel ? "alsplit" : ""}"><div class="alleft">
      <div class="frstage alstage hstage" id="housestage" style="--ar:${ar};--sh:clamp(200px, calc(var(--dh, 90vh) - 560px), 56vh)">
        <img class="alref" src="${esc(this._imgSrc(site) || "")}" alt="" style="left:0;top:0;width:100%;height:100%" draggable="false"><svg class="hrooms" viewBox="0 0 100 100" preserveAspectRatio="none">${shapes}</svg>${labels}${box}
      </div>${counts}
      <div class="hctl"><div class="alrow"><span class="ash">Rotation</span>${turn(-15, "−15°")}${turn(-1, "−1°")}<b class="siteang">${Math.round((d.ha || 0) * 10) / 10}°</b>${turn(1, "+1°")}${turn(15, "+15°")}</div><div class="hfields"><label class="f">Name of the house floorplan<input type="text" id="prophname" maxlength="60" value="${esc(d.hname || "House")}"></label>
      </div></div>
      <p class="fhelp">${floorLine}</p></div>${xpanel}</div>`;
  },

  /** Option 1: where the house's rooms and devices are managed from now on (no default: 19:06). */
  /** Option 1: rooms and devices now on the house floorplan (after "move"). */
  _propOnHouse(d) {
    const m = this.plans.find((p) => p.id === d.main);
    return { rooms: Object.keys((m && m.anchors) || {}).filter((k) => !k.startsWith("__")).map((k) => (this.areaById.get(k) || {}).name || k), devices: Object.keys((m && m.positions) || {}).length };
  },

  _propStepManage(d, name) {
    const now = this.property && this.property.done ? this.property.manage : null; // the saved choice
    const ins = now === "move" ? this._propOnHouse(d) : this._propInside(d);
    const what = `${ins.rooms.length} room${ins.rooms.length === 1 ? "" : "s"} and ${ins.devices} device${ins.devices === 1 ? "" : "s"}`;
    const house = esc(d.hname || "House");
    const site = esc(name(d.site));
    const card = (k, title, a, b) => `<label class="pachoice propman ${d.manage === k ? "on" : ""}"><input type="radio" name="propman" data-act="propman" data-v="${k}" ${d.manage === k ? "checked" : ""}><span><b>${title}</b><small>${a}</small><small>${b}</small></span></label>`;
    const intro = now === "move" ? `On ${house} now: ${what}` : `Inside the house you marked: ${what}`;
    const back = now === "move"; // switching back from "move"
    const stay = now === "site";
    // The house floorplan as it will be cut (the box's centre, size and turn), before it's made.
    let prev = "";
    const sp = this.plans.find((p) => p.id === d.site);
    if (d.opt === 1 && !d.main && d.hw > 0 && d.hh > 0 && sp && sp.width) {
      const ar = (d.hw * sp.width) / (d.hh * sp.height);
      const mpp = this._mpp(sp);
      const size = mpp ? ` · ${((d.hw / 100) * sp.width * mpp).toFixed(1)} × ${((d.hh / 100) * sp.height * mpp).toFixed(1)} m` : " · from your box";
      prev = `<div class="hprevw"><div class="hprev" style="aspect-ratio:${ar};width:min(100%, calc(200px * ${ar.toFixed(4)}))"><img src="${esc(this._imgSrc(sp) || "")}" alt="" draggable="false" style="width:${(10000 / d.hw).toFixed(4)}%;height:${(10000 / d.hh).toFixed(4)}%;transform-origin:${d.hx}% ${d.hy}%;transform:translate(-${d.hx}%,-${d.hy}%) rotate(${-(d.ha || 0)}deg)"></div>
        <small class="fhelp">${house}${size} · <button class="link" data-act="propback">Change the box</button></small>
        <div class="alrow"><span class="ash">Space around the house</span><button class="btn" data-act="hpad" data-v="-1" ${(d.hpad || 0) > 0 ? "" : "disabled"} aria-label="Less">−</button><b class="siteang">${mpp ? `${(d.hpad || 0).toFixed(1)} m` : `${Math.round(d.hpad || 0)} %`}</b><button class="btn" data-act="hpad" data-v="1" ${(d.hpad || 0) < (mpp ? 3 : 10) ? "" : "disabled"} aria-label="More">+</button><small class="fhelp">More of the real picture around the walls, on the floorplan and its cards.</small></div></div>`;
    }
    return `${prev}<p class="prolead">${intro}${ins.rooms.length ? ` (${ins.rooms.map(esc).join(", ")})` : ""}. Choose where you place and edit them from now on.</p>
      ${card("site", back ? `Manage them on ${site} again` : `Keep managing them on ${site}`, back ? `They move back to ${site} when you finish, and you place and edit them there. ${house}'s card shows the ones inside the house as its own, live.` : `Nothing moves. ${house}'s card shows the rooms and devices inside the house as its own, live.`, `Best when the house has no other floors, or you like working on the whole property at once.`)}
      ${card("move", stay || !now ? `Move them to ${house}` : `Keep managing them on ${house}`, stay || !now ? `They move to ${house} when you finish, and you place and edit them there. ${site} still shows them, in their place on the house.` : `Nothing moves. ${site} shows them, in their place on the house.`, `Best when you'll add more floors: they line up to ${house}.`)}
      <p class="fhelp">${d.main ? "You can switch again later in Settings &amp; tools → Property." : `${house} is made when you press Next. You can switch later in Settings &amp; tools → Property.`}</p>`;
  },

  _propStepAlign(d, name) {
    const main = this.plans.find((p) => p.id === d.main);
    const site = this.plans.find((p) => p.id === d.site);
    if (!main || !site) return "";
    if (main.cut_from && main.cut_from === site.id) {
      return `<div class="asrow asinfo"><span class="asi"><ha-icon icon="mdi:check-circle-outline"></ha-icon></span><span class="ast"><b>${esc(main.name)} was cut out of ${esc(site.name)}</b><small>It's lined up automatically, exactly where you cut it, at ${esc(site.name)}'s scale. There's nothing to align. To cut it again, remove the property in the Review step and build it again.</small></span></div>`;
    }
    const ar = site.width / site.height;
    const h = d.w * (main.height / main.width) * ar;
    const pos = `left:${d.x}%;top:${d.y}%;width:${d.w}%;height:${h}%;transform:translate(-50%,-50%) rotate(${d.a}deg)`;
    const turn = (v, label) => `<button class="btn" data-act="sitenudge" data-k="a" data-v="${v}" title="Turn ${Math.abs(v)}° ${v < 0 ? "left" : "right"}">${label}</button>`;
    // Two labelled rows (Rotation, Size) in one card; the user's wording for the size line.
    const handles = d.measured && d.scaleOpen ? ["tl", "tr", "bl", "br"].map((c) => `<i class="sch ${c}" data-sch="1"></i>`).join("") : "";
    // With Adjust scale open, the panel sits beside the stage (under it on a narrow window).
    const split = d.measured && d.scaleOpen;
    const hn = esc(d.houseName || this._houseName());
    // B: what the step is.
    const lead = `<p class="fhelp allead">Building alignment places <b>${hn}</b> on ${nm(name(d.site))}: where it stands and which way it faces. ${nm(name(d.main))}, the main floor, is the reference. Floors lined up to ${esc(name(d.main))} follow it.</p>`;
    return `${lead}<div class="proprow"><span>Drag ${nm(name(d.main))} onto the house on ${nm(name(d.site))}, then turn it until the outer walls match.</span></div>
      <div class="${split ? "alsplit" : ""}"><div class="alleft">
      <div class="frstage alstage" id="sitestage" style="--ar:${ar};--sh:clamp(220px, calc(var(--dh, 90vh) - 470px), 62vh)">
        <img class="alref" src="${esc(this._imgSrc(site) || "")}" alt="" style="left:0;top:0;width:100%;height:100%" draggable="false">
        <div class="alimgw" data-siteimg="1" style="${pos}"><img class="alimg" src="${esc(this._imgSrc(main) || "")}" alt="" draggable="false">${handles}</div>
      </div>
      <div class="stcard alctl">
        <div class="alrow"><span class="ash">Rotation</span>${turn(-15, "−15°")}${turn(-1, "−1°")}<b class="siteang">${Math.round(d.a * 10) / 10}°</b>${turn(1, "+1°")}${turn(15, "+15°")}<span class="alhint">Turns around its centre, so it stays on the house.</span></div>
        ${this._scaleSizeRow(d)}
      </div>
      <p class="fhelp">Easiest order: place it roughly, turn it, set the size, then drag it the last bit.</p></div>
      ${this._propScaleHtml(d, name)}</div>`;
  },

  /** Areas: a card per floorplan with its rooms (✓ only there, ⚠ on two),
   * then one card per room on two floorplans to choose where it belongs. */
  _propStepAreas(d, name) {
    if (d.err) return `<p class="err">${esc(d.err)}</p>`;
    if (!d.chk) return `<p class="fhelp">Reading the rooms…</p>`;
    const areas = d.chk.areas;
    const dup = areas.filter((a) => a.plans.length > 1);
    const order = [d.site, d.main, ...(d.chk.floors || []).map((f) => f.id)];
    const OK = '<ha-icon class="paok" icon="mdi:check"></ha-icon>';
    const WARN = '<ha-icon class="pawarn" icon="mdi:alert-outline"></ha-icon>';
    const cards = order.map((pid, i) => {
      const mine = areas.filter((a) => a.plans.some((pp) => pp.id === pid));
      if (!mine.length && i > 1) return "";
      const kind = i === 0 ? ["mdi:map-outline", "Site plan"] : ["mdi:home-outline", i === 1 ? "House · main floor" : "House"];
      const rows = mine.map((a) => `<li>${a.plans.length > 1 ? WARN : OK}${esc(a.name)}</li>`).join("") || `<li class="fhelp">No rooms marked yet</li>`;
      return `<div class="pacard"><div class="pach"><ha-icon icon="${kind[0]}"></ha-icon><span><b>${kind[1]}</b><small>${esc(name(pid))}</small></span></div><ul>${rows}</ul></div>`;
    }).join("");
    const conflicts = dup.map((a) => {
      const opt = (pp) => {
        const moving = a.plans.filter((x) => x.id !== pp.id).reduce((t, x) => t + x.devices, 0);
        const what = pp.id === d.site ? "Site plan" : "House";
        return `<label class="pachoice"><input type="radio" name="pa_${esc(a.id)}" data-act="proparea" data-a="${esc(a.id)}" data-p="${esc(pp.id)}" ${d.areas[a.id] === pp.id ? "checked" : ""}><span><b>Keep in ${what} — ${esc(name(pp.id))}</b><small>${moving ? `${moving} device${moving === 1 ? "" : "s"} move here with the room` : "No devices move"}</small></span></label>`;
      };
      return `<div class="pacard conflict"><div class="pach">${WARN}<b>${esc(a.name)}</b></div>${a.plans.map(opt).join("")}</div>`;
    }).join("");
    const nOk = areas.length - dup.length;
    return `<p class="prolead">Each room belongs to one floorplan of the property. Where a room is marked on both, choose its floorplan: the room and the devices in it go there when you finish.</p>
      <div class="pasum"><span><b>${areas.length}</b> HA areas</span><span class="ok"><b>${nOk}</b> on one floorplan</span>${dup.length ? `<span class="warn"><b>${dup.length}</b> on two</span>` : ""}</div>
      <div class="pacards">${cards}</div>
      ${dup.length ? `<h3 class="proph">${WARN}Rooms on two floorplans</h3><div class="paconf">${conflicts}</div>` : `<div class="propinfo">${this._stat("ok", "Every room has one floorplan")}</div>`}
      <p class="fhelp">To move a room to another floorplan, delete it from the floorplan it is on and draw it on the other one, later in the Floorplan Editor.</p>`;
  },

  // -------------------------------------------------------------- the structure editor
  // Buildings & floors: the house and the other buildings, their floors, the main floor, levels, replace, remove,
  // assign / create, rename. Everything is a draft on the dialog (st*) and is applied on Save / Finish only.

  /** The draft's floors: { house: [plans], buildings: [{name, plans}], main }. */
  _stState(d) {
    const out = new Set(d.stOut || []);
    const rep = new Map((d.stRep || []).map((r) => [r.old, r]));
    const swap = (p) => (rep.has(p.id) ? this.plans.find((x) => x.id === rep.get(p.id).nw) || p : p);
    const ins = d.stIn || [];
    const linkedIds = new Set((d.linked || []).map((b) => b.plan_id));
    let house = this.plans.filter((p) => p.id !== d.site && !out.has(p.id) && !linkedIds.has(p.id) && (p.id === d.main || this._inHouse(p)));
    for (const x of ins) if (x.b === "" && !house.some((p) => p.id === x.id)) house.push(this.plans.find((p) => p.id === x.id));
    house = house.filter(Boolean).map(swap);
    const blds = [];
    for (const b of d.linked || []) {
      if (out.has(b.plan_id)) continue;
      const p = this.plans.find((x) => x.id === b.plan_id);
      if (!p) continue;
      let g = blds.find((x) => x.name === b.building);
      if (!g) blds.push((g = { name: b.building, plans: [] }));
      g.plans.push(swap(p));
    }
    const lv = (p) => this._stLevel(d, p);
    const by = (x, y) => (lv(y) ?? -99) - (lv(x) ?? -99);
    house.sort(by);
    for (const g of blds) g.plans.sort(by);
    const main = (rep.get(d.stMain || d.main) || {}).nw || d.stMain || d.main;
    // The property's side views (plans without a level).
    const views = (d.views || []).filter((id) => !out.has(id)).map((id) => this.plans.find((p) => p.id === id)).filter(Boolean).map(swap);
    return { house, buildings: blds, main, views };
  },

  /** A floor's level: from its Home Assistant floor, else its own. */
  _stLevel(d, p) {
    return p.level;
  },

  /** Plans that are in no part of the property (they can be assigned). */
  _stFree(d) {
    const st = this._stState(d);
    const used = new Set([d.site, ...st.house.map((p) => p.id), ...st.buildings.flatMap((g) => g.plans.map((p) => p.id)), ...st.views.map((p) => p.id), ...(d.stRep || []).map((r) => r.old)]);
    return this.plans.filter((p) => !used.has(p.id));
  },

  /** Buildings & floors; ro: the same cards read-only, for the Review step. */
  _propStepFloors(d, name, ro = false) {
    const st = this._stState(d);
    const main = this.plans.find((p) => p.id === st.main) || {};
    const hn = d.houseName || this._houseName();
    const chev = '<ha-icon icon="mdi:dots-vertical"></ha-icon>';
    const repOf = (id) => (d.stRep || []).find((r) => r.nw === id);
    const status = (p, inHouse) => {
      if (!inHouse) return "";
      if (p.id === st.main) return `<span class="stst main"><ha-icon icon="mdi:star"></ha-icon>Main floor</span>`;
      if (repOf(p.id) || (d.stIn || []).some((x) => x.id === p.id) || p.align_check || (d.stMain && d.stMain !== d.main)) return this._stat("warn", "Check alignment");
      return p.align && "x" in p.align ? this._stat("ok", `Follows ${esc(main.name || "the main floor")}`) : this._stat("warn", "Not aligned");
    };
    const menu = (p, inHouse, bname) => {
      if (d.stMenu !== p.id) return "";
      const it = (act, label, extra = "") => `<button role="menuitem" data-act="${act}" data-id="${esc(p.id)}" ${extra}>${label}</button>`;
      return `<div class="lmenu" role="menu">
        ${inHouse && p.id !== st.main ? it("stsetmain", '<ha-icon icon="mdi:star-outline"></ha-icon>Set as main floor') : ""}
        ${inHouse && p.id !== st.main && this.property && this._inHouse(p) ? it("propalignfloor", '<ha-icon icon="mdi:link-variant"></ha-icon>Align…') : ""}
        ${it("stform", '<ha-icon icon="mdi:swap-horizontal"></ha-icon>Replace floorplan…', 'data-k="replace"')}
        ${p.id === st.main ? "" : it("stout", `<ha-icon icon="mdi:link-variant-off"></ha-icon>Remove from ${esc(bname || hn)}`)}</div>`;
    };
    const row = (p, inHouse, bname) => {
      const r = repOf(p.id);
      return `<div class="strow ${p.id === st.main ? "main" : ""}"><span class="rdlv">${this._stLevel(d, p) ?? "–"}</span><span class="stn"><b>${esc(p.name)}</b>${r ? `<small>Replaces ${esc(name(r.old))}</small>` : ""}</span>${status(p, inHouse)}${ro ? "" : `<span class="lmwrap"><button class="small" data-act="stmenu" data-id="${esc(p.id)}" aria-label="More for ${esc(p.name)}" aria-expanded="${d.stMenu === p.id}">${chev}</button>${menu(p, inHouse, bname)}</span>`}</div>`;
    };
    const free = this._stFree(d);
    // One card shape (Site plan, House, other buildings, Views): a header row (32 px tile, name, its line, action)
    const hdr = (icon, title, sub, act = "") => `<div class="sthd"><span class="asi"><ha-icon icon="${icon}"></ha-icon></span><span class="ast"><b>${esc(title)}</b>${sub ? `<small>${sub}</small>` : ""}</span>${act}</div>`;
    const adders = (b) => `<div class="stadd">${free.length ? `<button class="btn slim" data-act="stform" data-k="assign" data-b="${esc(b)}"><ha-icon icon="mdi:plus"></ha-icon>Assign existing plan</button>` : ""}<button class="btn slim" data-act="stcreate" data-b="${esc(b)}"><ha-icon icon="mdi:plus"></ha-icon>Create new plan</button></div>`;
    const card = (title, icon, plans, inHouse, b) => `<div class="stcard st">
        ${hdr(icon, title, `${plans.length} floor${plans.length === 1 ? "" : "s"}`, ro ? "" : `<button class="small" data-act="stform" data-k="rename" data-b="${esc(b)}" title="Rename ${esc(title)}" aria-label="Rename ${esc(title)}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>`)}
        ${plans.map((p) => row(p, inHouse, inHouse ? "" : title)).join("")}${ro ? "" : this._stFormHtml(d, b) + adders(b)}</div>`;
    const site = this.plans.find((p) => p.id === d.site);
    const siteRooms = ro && site ? Object.keys(site.anchors || {}).filter((k) => !k.startsWith("__")).map((k) => (this.areaById.get(k) || {}).name || k) : [];
    // F-9: the site row says what the site plan is, and its ✎ opens the Builder's site choices (as the House's rename)
    const sk = d.stSite || this._siteKind(site);
    const what = sk.mk === "plain" ? `Plain background · ${+sk.pw} × ${+sk.pd} m` : "Picture";
    const siteSub = `${what}${d.stSite ? " · changed when you press Save" : ""}${siteRooms.length ? ` · ${siteRooms.length} room${siteRooms.length === 1 ? "" : "s"}: ${siteRooms.map(esc).join(", ")}` : ""}`;
    const siteRow = site ? `<div class="stcard st">${hdr("mdi:map-outline", site.name, siteSub, ro ? "" : `<button class="small" data-act="stform" data-k="site" data-b="__site" title="Edit ${esc(site.name)}" aria-label="Edit ${esc(site.name)}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>`)}${ro ? "" : this._stFormHtml(d, "__site")}</div>` : "";
    // The side views, a card of their own (no level, no alignment, no main floor).
    const VK = DF_VIEWS_KEY;
    const vfree = free.filter((p) => !Number.isFinite(p.level));
    const vrow = (p) => {
      const r = repOf(p.id);
      return `<div class="strow"><span class="rdlv ic"><ha-icon icon="mdi:eye-outline"></ha-icon></span><span class="stn"><b>${esc(p.name)}</b>${r ? `<small>Replaces ${esc(name(r.old))}</small>` : "<small>Side view</small>"}</span>${ro ? "" : `<span class="lmwrap"><button class="small" data-act="stmenu" data-id="${esc(p.id)}" aria-label="More for ${esc(p.name)}" aria-expanded="${d.stMenu === p.id}">${chev}</button>${menu(p, false, "Views")}</span>`}</div>`;
    };
    // No views yet: one line, with Add a view in it
    const vadd = !ro && vfree.length ? `<button class="btn slim" data-act="stform" data-k="assign" data-b="${VK}"><ha-icon icon="mdi:plus"></ha-icon>Add a view</button>` : "";
    const vcard = st.views.length || vadd ? `<div class="stcard st">
        ${hdr("mdi:eye-outline", "Views", st.views.length ? `${st.views.length} side view${st.views.length === 1 ? "" : "s"}` : "Side views of the property", st.views.length ? "" : vadd)}
        ${st.views.map(vrow).join("")}${ro ? "" : this._stFormHtml(d, VK) + (st.views.length && vadd ? `<div class="stadd">${vadd}</div>` : "")}</div>` : "";
    const cards = `${siteRow}${card(hn, "mdi:home-outline", st.house, true, "")}${st.buildings.map((g) => card(g.name, "mdi:office-building-outline", g.plans, false, g.name)).join("")}${vcard}`;
    if (ro) return `<div class="stro">${cards}</div>`;
    return `<p class="prolead">Your property's buildings and their floors. Changes are applied when you press ${d.single ? "Save" : "Finish"}.</p>
      ${cards}
      ${(d.stForm || {}).k === "addb" ? this._stFormHtml(d, "*") : `<button class="btn slim stnewb" data-act="stform" data-k="addb" data-b="*"><ha-icon icon="mdi:plus"></ha-icon>Add another building</button>`}
      <p class="fhelp">Another building belongs to the property and has its own floors; it isn't drawn on the site plan. On the cards it's reached through the floor rail.</p>`;
  },

  /** The inline form of the structure editor (one at a time): level, replace, assign, rename, a new building. */
  _stFormHtml(d, b) {
    const f = d.stForm;
    if (!f || f.b !== b) return "";
    const p = f.id ? this.plans.find((x) => x.id === f.id) : null;
    const acts = (ok, dis = false) => `<div class="stfacts"><button class="btn" data-act="stformx">Cancel</button><button class="btn primary" data-act="stformok" ${dis ? "disabled" : ""}>${ok}</button></div>`;
    const free = this._stFree(d);
    const sel = (id, list) => `<select id="${id}">${list.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select>`;
    if (f.k === "replace" && p) {
      if (!free.length) return `<div class="stform"><b>Replace ${esc(p.name)}</b><p class="fhelp">Every plan is already part of the property. Create the new plan first (Create new plan), then replace.</p>${acts("Replace", true)}</div>`;
      const inHouse = this._inHouse(p) || p.id === d.main;
      const mv = (v, t, sub) => `<label class="pachoice ${f.move === v ? "on" : ""}"><input type="radio" name="strepmv" data-act="strepmove" data-v="${v}" ${f.move === v ? "checked" : ""}><span><b>${t}</b><small>${sub}</small></span></label>`;
      const q = inHouse ? `<p class="scaleqt">Its rooms and devices</p>${mv("move", "Move them to the new plan", `They keep their place in ${esc(d.houseName || this._houseName())} (through the alignment). Light shapes drawn on ${esc(p.name)} start again.`)}${mv("stay", `Leave them on ${esc(p.name)}`, `${esc(p.name)} keeps them as an independent plan.`)}` : "";
      return `<div class="stform"><b>Replace ${esc(p.name)}</b><small class="fhelp">${esc(inHouse ? d.houseName || this._houseName() : this._linkedOf(p) || "")}${p.level != null ? ` · Level ${p.level}` : ""}</small>
        <label class="f">Replacement floorplan${sel("strepnw", free)}</label>
        <p class="fhelp">The new plan takes ${esc(p.name)}'s level and place${p.id === d.main ? " and becomes the main floor" : ""}. ${esc(p.name)} stays as an independent plan.</p>${q}${acts("Replace", inHouse && !f.move)}</div>`;
    }
    if (f.k === "assign") {
      if (b === DF_VIEWS_KEY) return `<div class="stform"><b>Add a view</b><label class="f">Floorplan${sel("stasg", free.filter((x) => !Number.isFinite(x.level)))}</label><p class="fhelp">Only plans without a floor level (side views) can be added here.</p>${acts("Add")}</div>`;
      return `<div class="stform"><b>Assign a plan to ${esc(b ? b : d.houseName || this._houseName())}</b><label class="f">Floorplan${sel("stasg", free)}</label>${acts("Assign")}</div>`;
    }
    if (f.k === "site") {
      const site = this.plans.find((x) => x.id === d.site);
      // 0.16.1 (John 14 Dec 11:19): the main floor's own size helps choosing the plot; from its outer walls when DF
      // has read them, else its picture; not measured: placed by eye
      const main = this.plans.find((x) => x.id === this._stState(d).main), hs = this._houseSize(main);
      const hline = !main ? "" : hs ? `<p class="fhelp">${esc(main.name)}: ${hs.w.toFixed(1)} × ${hs.h.toFixed(1)} m${hs.walls ? ", from its outer walls" : ", the whole picture"}.</p>` : `<p class="fhelp">${esc(main.name)} isn't measured yet, so it's placed on the plot by eye. Measure it in Measure to fit it at its real size.</p>`;
      return `<div class="stform"><b>Edit ${esc((site && site.name) || "Site plan")}</b>${this._siteCards(d, this._siteKind(site))}${d.mk === "plain" ? hline : ""}
        <p class="fhelp">Everything on the site plan keeps its place in metres when the plot size changes. A new image keeps everything where it is on the picture.</p>${d.err ? `<p class="fhelp warn">${esc(d.err)}</p>` : ""}${acts("Apply")}</div>`;
    }
    if (f.k === "rename") {
      const cur = b ? b : d.houseName || this._houseName();
      return `<div class="stform"><b>Rename ${esc(cur)}</b><label class="f">Name<input type="text" id="strn" maxlength="40" value="${esc(cur)}"></label>${acts("Rename")}</div>`;
    }
    if (f.k === "addb") {
      return `<div class="stform"><b>Add another building</b><label class="f">Building name<input type="text" id="stbn" maxlength="40" placeholder="Garage, Warehouse, Guest house…"></label>${free.length ? `<label class="f">Its first floorplan${sel("stbp", free)}</label>` : `<p class="fhelp">Create its floorplan first: every plan is already part of the property.</p>`}${acts("Add", !free.length)}</div>`;
    }
    return "";
  },

  /** Replace with "Move them": every room of the old plan goes to the new one (the Areas rule, through the alignment). */
  _stMoves(d) {
    const out = {};
    for (const r of d.stRep || []) {
      if (r.move !== "move") continue;
      const old = this.plans.find((p) => p.id === r.old);
      for (const aid of Object.keys((old && old.anchors) || {})) if (!aid.startsWith("__")) out[aid] = r.nw;
    }
    return out;
  },

  /** What Save / Finish changes, in words (the toast). */
  _stSummary(d) {
    const nm = (id) => (this.plans.find((p) => p.id === id) || {}).name || id;
    const out = [];
    if (d.stMain && d.stMain !== d.main) out.push(`Main floor: ${nm(d.stMain)}`);
    for (const r of d.stRep || []) out.push(`${nm(r.nw)} replaces ${nm(r.old)}`);
    for (const id of d.stOut || []) out.push(`${nm(id)} removed`);
    for (const x of d.stIn || []) out.push(`${nm(x.id)} added`);
    if (d.houseName && d.houseName !== this._houseName()) out.push(`${this._houseName()} renamed ${d.houseName}`);
    if (d.stSite) out.push(d.stSite.mk === "plain" ? `${nm(d.site)}: ${+d.stSite.pw} × ${+d.stSite.pd} m` : `${nm(d.site)}: new image`); // F-9
    return out;
  },

  /** Apply the structural draft (before the property save: plans that must be in place for it; after: the rest). */
  async _stApply(d, phase) {
    const up = (id, body) => this._ws("plan/update", { plan_id: id, ...body });
    if (phase === "pre") {
      for (const x of d.stIn || []) await up(x.id, x.b === "" ? { kind: "floor", own: false } : {});
      for (const r of d.stRep || []) {
        const old = this.plans.find((p) => p.id === r.old);
        if (!old) continue;
        const inHouse = this._inHouse(old) || old.id === d.main;
        await up(r.nw, { kind: old.kind === "view" ? "view" : "floor", ...(old.floor_id ? { floor_id: old.floor_id } : { level: old.level ?? 0 }), ...(inHouse ? { own: false, align: old.align || {} } : {}) });
      }
      return;
    }
    for (const id of d.stOut || []) if (!(d.linked || []).some((b) => b.plan_id === id) && !(d.views || []).includes(id)) await up(id, { own: true });
    for (const r of d.stRep || []) await up(r.old, { own: true });
  },

  /** F-9: the site edit, on Save: the new picture or plain background; with a new plot size everything on the site
   *  plan (and the house on it) keeps its place in metres (the upload's scale, store.scale_plan). */
  async _siteApply(d) {
    const site = this.plans.find((p) => p.id === d.site), was = this._siteKind(site), nw = d.stSite;
    d.stSite = null;
    if (!site || !nw) return;
    if (this.s.planId === site.id) await this._flushSave();
    const plain = nw.mk === "plain";
    const file = plain ? await this._sitePlain(nw.pw, nw.pd, nw.col) : nw.file;
    if (!file) return;
    const scale = plain && was.mk === "plain" ? `${(was.pw / nw.pw).toFixed(6)},${(was.pd / nw.pd).toFixed(6)}` : "";
    await this._uploadFile(site, file, true, 0, scale);
    // a plain background is measured by its own size; another picture keeps no measurements of the old one
    const refs = plain ? [{ ax: 0, ay: 50, bx: 100, by: 50, length: nw.pw, dir: "h" }, { ax: 50, ay: 0, bx: 50, by: 100, length: nw.pd, dir: "v" }] : was.mk === "plain" ? [] : null;
    if (refs) Object.assign(site, await this._ws("plan/update", { plan_id: site.id, refs }));
    this._signImage(site);
    this._applyState(await this._ws("state"));
    if (this.s.planId === site.id) this._openPlan(site.id);
  },

  /** The house is cut out of the site picture (Option 1). */
  _propCut() {
    const pr = this.property || {};
    const m = this.plans.find((x) => x.id === pr.main_plan);
    return !!(m && m.cut_from && m.cut_from === pr.site_plan);
  },

  /** Site plan display: the house overlay on the site plan's cards and the house devices on the site plan. */
  _siteDispHtml(d, wrap) {
    const pr = this.property || {};
    const main = this.plans.find((x) => x.id === pr.main_plan) || {};
    const site = this._siteName();
    return wrap(`<div class="inchd"><span class="asi big"><ha-icon icon="mdi:layers-outline"></ha-icon></span><span class="ast"><h2>Site plan display</h2><small>${esc(site)}</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      ${this._propCut() ? "" : `<label class="pachoice"><input type="checkbox" id="sdover" ${d.overlay ? "checked" : ""}><span><b>Show ${esc(main.name || "the main floor")} on the house</b><small>Its picture lies over the house on ${esc(site)}'s cards, lined up. A card's own Look setting wins.</small></span></label>
      <label class="f"><span>Opacity of the house picture · <span id="sdopv">${d.opacity}</span> %</span><input type="range" id="sdop" min="10" max="100" step="5" value="${d.opacity}"></label>`}
      <label class="pachoice"><input type="checkbox" id="sddev" ${d.devices ? "checked" : ""}><span><b>Show ${esc(main.name || "the main floor")}'s devices on ${esc(site)}</b><small>Live, in their place on the house. You place and edit them on ${esc(main.name || "the main floor")}.</small></span></label>
      <div class="acts"><span style="flex:1"></span><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="sitedispsave">Save</button></div>`, 560);
  },



  /** Add to property… (a plan outside it): a floor of the house, or another building. */
  _propAddHtml(d, wrap) {
    const p = this.plans.find((x) => x.id === d.plan) || {};
    const pr = this.property || {};
    const names = [...new Set(((pr.linked || []).map((b) => b.building)))];
    const card = (v, title, sub) => `<label class="pachoice propman ${d.as === v ? "on" : ""}"><input type="radio" name="padd" data-act="padd" data-v="${v}" ${d.as === v ? "checked" : ""}><span><b>${title}</b><small>${sub}</small></span></label>`;
    return wrap(`<div class="inchd"><span class="asi big"><ha-icon icon="dfp:property"></ha-icon></span><span class="ast"><h2>Add “${esc(p.name || "")}” to ${esc(pr.name || "the property")}</h2><small>Choose what it is</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      ${card("house", "A floor of the house", `It joins the House tab and lines up with ${esc(((this.plans.find((x) => x.id === pr.main_plan)) || {}).name || "the main floor")}. ${p.kind === "floor" ? "" : "It becomes a floor; set its Home Assistant floor in Floor settings."}`)}
      ${card("bld", "Another building", "It gets its own tab next to House and isn't drawn on the site plan.")}
      ${d.as === "bld" ? `<label class="f">Building<input type="text" id="paddname" maxlength="40" value="${esc(d.newName || p.name || "")}" list="paddnames"><datalist id="paddnames">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist></label>` : ""}
      <div class="acts"><span style="flex:1"></span><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="propaddsave" ${d.as ? "" : "disabled"}>Add</button></div>`, 560);
  },

  /** Duplicate: the entire plan, or a selected region. */
  _dupChoiceHtml(d, wrap) {
    const p = this._plan() || {};
    const what = p.site ? "plan" : p.kind === "floor" ? "floor" : "plan";
    return wrap(`<div class="inchd"><span class="asi big"><ha-icon icon="mdi:content-copy"></ha-icon></span><span class="ast"><h2>Duplicate “${esc(p.name || "")}”</h2><small>A copy as a new plan (a view), independent of this one</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      <button class="opt" data-act="dupplan" data-ok="1" style="text-align:left;background:transparent"><span><b>The entire ${what}</b><span>Same image, frame, measurements, rooms, device positions, bonds and phantoms. Robot alignment and cleaning history are not copied.</span></span></button>
      <button class="opt" data-act="dupreg" style="text-align:left;background:transparent"><span><b>A selected region</b><span>Drag a box around a part of it, e.g. one building. The copy gets that part of the picture, the rooms whose pin is inside and the devices inside, at the same places.</span></span></button>
      <div class="acts"><span style="flex:1"></span><button class="btn" data-act="closedlg">Cancel</button></div>`, 560);
  },

  /** Duplicate a region: the same box as Option 1's house (drag, move, turn). */
  _dupRegHtml(d, wrap) {
    const p = this.plans.find((x) => x.id === d.plan) || {};
    const ar = p.width / p.height;
    const box = d.hw > 0 ? `<div class="hbox" data-houserect="1" style="left:${d.hx}%;top:${d.hy}%;width:${d.hw}%;height:${d.hh}%;transform:translate(-50%,-50%) rotate(${d.ha}deg)"></div>` : "";
    const turn = (v, label) => `<button class="btn" data-act="hnudge" data-v="${v}" ${d.hw > 0 ? "" : "disabled"}>${label}</button>`;
    return wrap(`<div class="inchd"><span class="asi big"><ha-icon icon="mdi:content-copy"></ha-icon></span><span class="ast"><h2>Duplicate a region of “${esc(p.name || "")}”</h2><small>Drag a box around the part to copy, then turn it until it sits along the walls</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      <div class="propbody">${d.err ? `<p class="err">${esc(d.err)}</p>` : ""}
      <div class="frstage alstage hstage" id="housestage" style="--ar:${ar};--sh:34vh"><img class="alref" src="${esc(this._imgSrc(p) || "")}" alt="" style="left:0;top:0;width:100%;height:100%" draggable="false">${box}</div>
      <div class="alrow"><span class="ash">Rotation</span>${turn(-15, "−15°")}${turn(-1, "−1°")}<b class="siteang">${Math.round((d.ha || 0) * 10) / 10}°</b>${turn(1, "+1°")}${turn(15, "+15°")}</div>
      <label class="f">Name of the new plan<input type="text" id="prophname" maxlength="60" value="${esc(d.hname)}"></label>
      <p class="fhelp">“${esc(p.name || "")}” doesn't change. The copy is a view; you can line it up or add it to the property later.</p></div>
      <div class="acts"><span style="flex:1"></span><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="dupregdo" ${d.hw > 0.5 && d.hh > 0.5 ? "" : "disabled"}>Duplicate</button></div>`, 900, true);
  },

  /** Cut a turned box out of a plan's picture at full size: {blob, type, w, h, IW}. */
  async _cropBox(p, d) {
    const src = p && this._imgSrc(p);
    if (!src) throw new Error("The picture isn't loaded yet. Try again in a moment.");
    const img = await new Promise((res, rej) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("Couldn't read the picture"));
      im.src = src;
    });
    const IW = img.naturalWidth;
    const IH = img.naturalHeight;
    const w = Math.max(16, Math.round((d.hw / 100) * IW));
    const h = Math.max(16, Math.round((d.hh / 100) * IH));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.translate(w / 2, h / 2);
    g.rotate((-d.ha * Math.PI) / 180);
    g.drawImage(img, -(d.hx / 100) * IW, -(d.hy / 100) * IH);
    const png = /\.png(\?|$)/i.test(p.image_url || "");
    const type = png ? "image/png" : "image/jpeg";
    const blob = await new Promise((res) => c.toBlob(res, type, 0.92));
    return { blob, type, w, h, IW, png };
  },

  /** A point of the plan (%) in the box's own coordinates (%), or null outside it. */
  _boxPoint(p, d, x, y) {
    const a = (d.ha * Math.PI) / 180;
    const dx = ((x - d.hx) / 100) * p.width;
    const dy = ((y - d.hy) / 100) * p.height;
    const rx = dx * Math.cos(a) + dy * Math.sin(a);
    const ry = -dx * Math.sin(a) + dy * Math.cos(a);
    const bw = (d.hw / 100) * p.width;
    const bh = (d.hh / 100) * p.height;
    const nx = (rx / bw + 0.5) * 100;
    const ny = (ry / bh + 0.5) * 100;
    return nx >= 0 && nx <= 100 && ny >= 0 && ny <= 100 ? [nx, ny] : null;
  },

  /** Duplicate a region: a new view with that part of the picture, its rooms and devices at the same places. */
  async _dupRegion(d) {
    const p = this.plans.find((x) => x.id === d.plan);
    if (!p) return false;
    try {
      await this._flushSave();
      const cut = await this._cropBox(p, d);
      const data = await this._planJsonData();
      const P = data.plan;
      const at = (q) => this._boxPoint(p, d, q.x, q.y);
      P.devices = P.devices.map((dv) => ({ dv, q: at(dv) })).filter((r) => r.q).map(({ dv, q }) => {
        const out = { ...dv, x: +q[0].toFixed(3), y: +q[1].toFixed(3) };
        for (const k of ["box", "light", "air", "opening"]) delete out[k]; // sizes in % of the old picture
        return out;
      });
      P.anchors = P.anchors.map((a) => ({ a, q: at(a) })).filter((r) => r.q).map(({ a, q }) => ({ ...a, x: +q[0].toFixed(3), y: +q[1].toFixed(3) }));
      const keep = new Set(P.anchors.map((a) => a.area_id));
      P.shapes = P.shapes.filter((sh) => keep.has(sh.area_id)).map((sh) => ({ ...sh, points: sh.points.map((pt) => {
        const q = this._boxPointFree(p, d, pt[0], pt[1]);
        return [+Math.min(100, Math.max(0, q[0])).toFixed(3), +Math.min(100, Math.max(0, q[1])).toFixed(3), ...(pt.length > 2 ? [pt[2]] : [])];
      }) }));
      P.bonds = [];
      P.phantoms = [];
      P.frame = null;
      const mpp = this._mpp(p);
      P.refs = mpp ? [{ ax: 0, ay: 50, bx: 100, by: 50, length: +(cut.w * mpp * (p.width / cut.IW)).toFixed(3), dir: "h" }, { ax: 50, ay: 0, bx: 50, by: 100, length: +(cut.h * mpp * (p.width / cut.IW)).toFixed(3), dir: "v" }] : [];
      Object.assign(P, { kind: "view", floor_id: null, name: (d.hname || `${p.name} – region`).slice(0, 60), width: cut.w, height: cut.h });
      data.image = await new Promise((res) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.readAsDataURL(cut.blob);
      });
      const r = await this._importData(data);
      this._toast(`“${r.name}” created from a region of “${p.name}”`, false);
      return true;
    } catch (err) {
      d.err = (err && err.message) || "Couldn't duplicate the region";
      return false;
    }
  },

  /** Like _boxPoint, without the inside check (room corners may stick out a little). */
  _boxPointFree(p, d, x, y) {
    const a = (d.ha * Math.PI) / 180;
    const dx = ((x - d.hx) / 100) * p.width;
    const dy = ((y - d.hy) / 100) * p.height;
    const rx = dx * Math.cos(a) + dy * Math.sin(a);
    const ry = -dx * Math.sin(a) + dy * Math.cos(a);
    return [(rx / ((d.hw / 100) * p.width) + 0.5) * 100, (ry / ((d.hh / 100) * p.height) + 0.5) * 100];
  },

  /** Save the stored property with changes (menus); returns true when saved. */
  async _propPut(changes) {
    const pr = this.property;
    const body = { property: { name: pr.name, location: pr.location || null, site_plan: pr.site_plan, main_plan: pr.main_plan, option: pr.option || 2, ...(pr.manage ? { manage: pr.manage } : {}), linked: pr.linked || [], site_devices: pr.site_devices !== false, house_overlay: pr.house_overlay !== false, house_opacity: pr.house_opacity ?? 70, done: true, ...changes } };
    try {
      const res = await this._ws("property/save", body);
      if (res.state) this._applyState(res.state);
      else this.property = res.property;
      return true;
    } catch (err) {
      this._saveError(err);
      return false;
    }
  },

  /** The measurement lines of Review (what Finish changes, or the fit by eye). */
  _propScaleReview(d, name) {
    const W = this._propWidths(d);
    const m = (v) => `${v.toFixed(1)} m`;
    if (d.measured && d.fit === "eye" && Math.abs((d.k || 1) - 1) >= 0.0005) return `<li>Visual alignment only: on ${esc(name(d.site))} the house is ${m(W.house * (d.k || 1))} wide; its own plans say ${m(W.house)}. Each keeps its measurements.</li>`;
    const ch = this._propScaleChanges(d);
    const lines = ch.filter((c) => c.refs).map((c) => `<li>${esc(c.plan.name)} is measured: ${m(c.refs[0].length)} wide</li>`);
    const fs = ch.filter((c) => c.f);
    if (fs.length) {
      const w0 = (c) => (c.plan.id === d.site ? W.site : c.plan.id === d.main ? W.house : null);
      lines.push(`<li>${fs.map((c) => esc(c.plan.name)).join(", ")}: measurements × ${fs[0].f.toFixed(2)}${fs.length === 1 && w0(fs[0]) ? ` (${m(w0(fs[0]))} → ${m(w0(fs[0]) * fs[0].f)} wide)` : ""}</li>`);
    }
    if (d.measured && d.fit === "site" && d.floorsFix === "keep" && fs.length) lines.push(`<li>${this._propScaleFloors(d).ok.map((p) => esc(p.name)).join(", ")}: measurements kept; align again in Floors</li>`);
    return lines.join("");
  },

  _propStepReview(d, name) {
    const chk = d.chk || { areas: [], floors: [] };
    const moves = chk.areas.filter((a) => a.plans.length > 1 && d.areas[a.id]).map((a) => {
      const n = a.plans.filter((pp) => pp.id !== d.areas[a.id]).reduce((s, pp) => s + pp.devices, 0);
      return `<li>${esc(a.name)}: room${n ? ` and ${n} device${n === 1 ? "" : "s"}` : ""} → ${esc(name(d.areas[a.id]))}</li>`;
    }).join("");
    const now = this.property && this.property.done ? this.property.manage : null;
    const back = d.opt === 1 && now === "move" && d.manage === "site";
    const go = d.opt === 1 && d.manage === "move" && now !== "move";
    const ins = back ? this._propOnHouse(d) : go ? this._propInside(d) : null;
    const n = (k, v) => `${v} ${k}${v === 1 ? "" : "s"}`;
    const take = ins && (ins.rooms.length || ins.devices) ? `<li>${n("room", ins.rooms.length)} and ${n("device", ins.devices)} → ${esc(name(back ? d.site : d.main))}</li>` : "";
    const made = d.opt !== 2 && !now ? `${esc(name(d.opt === 1 ? d.main : d.site))} is made. ` : "";
    const lead = `Check your property, then finish. ${made}${take || d.opt === 2 ? "Rooms and devices move only when you press Finish." : "Nothing else changes."}`;
    const tail = d.opt === 1 && d.manage === "site" ? `${esc(name(d.main))}'s card shows the rooms and devices inside the house from ${esc(name(d.site))}, live. You keep placing and editing them on ${esc(name(d.site))}.`
      : `${esc(name(d.site))}'s card will show ${esc(name(d.main))}'s devices live, in their place on the house.`;
    return `<p class="prolead">${lead}</p>
      ${this._propStepFloors(d, name, true)}
      ${moves || take || this._propScaleReview(d, name) ? `<h3 class="proph">On Finish</h3><ul class="ptl">${moves}${take}${this._propScaleReview(d, name)}</ul>` : ""}
      <p class="fhelp">${tail}</p>`;
  },
});
