// Align on map (design: claude/DESIGN-DF-PROPERTY-ORIENTATION-V1.md, part C; handoff CLAUDE-DF-ALIGN.md).
// One full-window tool, opened from Plan settings and from the Property Builder's Orientation step. The plan is shown
// at its measured size over a north-up street map; the user moves and turns it (or matches one wall), and Apply hands
// the result back to the window it came from: north on the plan and where the picture's centre is (lat / lon). That
// window's Save stores it. Angles are clockwise with screen y down, in [0, 360).
//   plan north = wrap(−turn on the map);  in a property: plan north = wrap(site north − its turn on the site).

// The maths (DF_GEO) and the map renderer (DfBasemap) are shared with the card: src/shared/20-basemap.js.

const DF_BASEMAP_HIDDEN = true; // see _basemapBlock

Object.assign(DeviceFloorplanPanel.prototype, {

  /** A plan can be aligned on the map: a top-down picture (side / angled views keep their own north). */
  _geoCan(p) {
    return !!(p && p.width && p.height && this._imgSrc(p) && p.image_type !== "angled");
  },

  /** The plan's size in metres {w, h}, or null when it isn't measured. */
  _geoSize(p) {
    const sc = this._scale(p.id === this.s.planId ? null : p);
    if (!sc || !sc.x || !sc.y) return null;
    return { w: p.width * sc.x, h: p.height * sc.y };
  },

  /** The card "Align on map" in Plan settings and the Builder (the compass stays next to it). */
  _geoCardHtml(p, src, geo) {
    if (!this._geoCan(p)) return "";
    const measured = !!this._geoSize(p);
    const sub = !measured ? `Needs ${esc(p.name)}'s measurements first` : geo ? "Aligned · adjust it on the map" : "Match your floorplan to its building on a map";
    return `<button class="nmcard" data-act="geoopen" data-src="${src}"><ha-icon icon="mdi:map-marker-radius-outline"></ha-icon><span class="ast"><b>Align on map</b><small>${sub}</small></span><ha-icon icon="mdi:chevron-right"></ha-icon></button>`;
  },

  /** Open the tool. src "form": the plan of Plan settings; "prop": the Builder's main floor (else its site plan). */
  _geoOpen(src, mode = "") {
    const s = this.s;
    let p, north, geo;
    if (src === "prop") {
      const d = s.dialog;
      const main = this.plans.find((x) => x.id === d.main);
      const site = this.plans.find((x) => x.id === d.site);
      p = [main, site].find((x) => x && this._geoCan(x) && this._geoSize(x)) || [main, site].find((x) => x && this._geoCan(x));
      if (!p) return;
      const S = d.north !== undefined && d.north !== null ? Number(d.north) : this._propNorthNow(d);
      const a = d.a != null ? d.a : Number((main && main.on_site && main.on_site.a) || 0);
      north = S == null ? null : p === site ? S : DF_GEO.wrap(S - a);
      geo = d.geo && d.geo.plan_id === p.id ? d.geo : p.geo;
    } else {
      p = this._plan();
      const f = s.form || {};
      north = f.north !== undefined ? f.north : p.north;
      geo = f.geo !== undefined ? f.geo : p.geo;
    }
    const pr = this.property;
    const cfg = (this.hass && this.hass.config) || {};
    const here = geo && Number.isFinite(geo.lat) ? geo
      : pr && pr.location && Number.isFinite(pr.location.lat) ? pr.location
        : { lat: Number(cfg.latitude) || 0, lon: Number(cfg.longitude) || 0 };
    const r = north == null ? 0 : DF_GEO.turnOf(Number(north));
    // A site plan's property boundary (% of its picture), drawn on the map in the "bnd" mode
    const bm = src === "form" ? ((s.form || {}).basemap !== undefined ? s.form.basemap : p.basemap) : null;
    const bnd = p.site && bm ? (bm.boundary || []).map((q) => [...q]) : null;
    // Where the map opens: the plan's saved place, else the property's location, else Home Assistant's home
    const loc = geo && Number.isFinite(geo.lat) ? "saved" : pr && pr.location && Number.isFinite(pr.location.lat) ? "prop" : "ha";
    s.geo = { src, pid: p.id, lat: here.lat, lon: here.lon, r, start: { lat: here.lat, lon: here.lon, r, bnd: bnd && bnd.map((q) => [...q]) }, mode: mode === "bnd" && bnd ? "bnd" : "move", pts: [], bnd,
      lay: { img: true, ext: true }, op: 75, pop: null, loc, view: null, tiles: null, msg: null };
    this._geoToast(mode === "bnd" ? "" : "Drag the plan to move it and the round handle to turn it. Drag the map to pan.");
    this._render();
    this._geoTilesInit();
  },

  /** The street map from Home Assistant's own map tiles (2026.9+), else none: the compass still works. */
  async _geoTilesInit(again = false) {
    const g = this.s.geo;
    if (!g) return;
    g.tiles = await dfTiles.get(this.hass, g.source || "street", again); // one source of tiles for the page (src/shared/20-basemap.js)
    if (again) g.tileErr = 0;
    if (this.s.geo === g) {
      const box = this.shadowRoot.querySelector(".geotiles");
      if (box) box.innerHTML = "";
      this._geoDraw();
    }
  },

  _geoPlan() {
    const g = this.s.geo;
    return g && this.plans.find((p) => p.id === g.pid);
  },

  /** A short message at the top of the map; it hides by itself after a few seconds unless it's a step to follow. */
  _geoToast(text, sticky = false, ms = 5000) {
    const g = this.s.geo;
    if (!g) return;
    g.msg = text || null;
    g.msgSticky = sticky;
    clearTimeout(this._geoToastT);
    if (text && !sticky) this._geoToastT = setTimeout(() => { if (this.s.geo === g && g.msg === text) { g.msg = null; this._geoDraw(); } }, ms);
  },

  /** The building's outer walls (real geometry, from the read walls): the wall pixels within one wall's thickness of
   *  the outside. "" without read walls: the picture's edge is then drawn instead (a box, only as a fallback). */
  _geoExterior(p) {
    const open = !!this.work && p.id === this.s.planId;
    const wl = open ? (this.work.reader || {}).walls : (p.reader || {}).walls;
    if (!(wl && wl.d && wl.w && wl.h)) return "";
    this._geoExt = this._geoExt || {};
    if (wl.d in this._geoExt) return this._geoExt[wl.d];
    let url = "";
    try {
      const m = wlUnpack(wl), W = wl.w, H = wl.h, n = W * H;
      // a wall's thickness: a little over the usual length of a run of wall pixels
      const runs = [];
      for (let y = 0; y < H; y += Math.max(1, Math.floor(H / 80))) {
        let r = 0;
        for (let x = 0; x < W; x++) { if (m[y * W + x]) r++; else if (r) { runs.push(r); r = 0; } }
      }
      runs.sort((a, b) => a - b);
      const k = Math.max(2, Math.ceil((runs[Math.floor(runs.length * 0.6)] || 4) * 1.25));
      // the outside: everything reached from the picture's edge without crossing a wall
      const out = new Uint8Array(n), q = new Int32Array(n);
      let h = 0, t = 0;
      const push = (i) => { if (!out[i] && !m[i]) { out[i] = 1; q[t++] = i; } };
      for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
      for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
      while (h < t) { const i = q[h++], x = i % W, y = (i / W) | 0; if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (y > 0) push(i - W); if (y < H - 1) push(i + W); }
      // the outer walls: wall pixels touching the outside, and inwards up to one wall's thickness
      const d = new Uint16Array(n);
      h = t = 0;
      for (let i = 0; i < n; i++) {
        if (!m[i]) continue;
        const x = i % W, y = (i / W) | 0;
        if ((x > 0 && out[i - 1]) || (x < W - 1 && out[i + 1]) || (y > 0 && out[i - W]) || (y < H - 1 && out[i + W])) { d[i] = 1; q[t++] = i; }
      }
      while (h < t) {
        const i = q[h++];
        if (d[i] >= k) continue;
        const x = i % W, y = (i / W) | 0;
        for (const jj of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (jj >= 0 && m[jj] && !d[jj]) { d[jj] = d[i] + 1; q[t++] = jj; }
      }
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      const cx = cv.getContext("2d");
      const im = cx.createImageData(W, H);
      for (let i = 0; i < n; i++) if (d[i]) { im.data[i * 4] = 87; im.data[i * 4 + 1] = 235; im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = 255; }
      cx.putImageData(im, 0, 0);
      url = cv.toDataURL("image/png");
    } catch (_e) {
      url = "";
    }
    this._geoExt[wl.d] = url;
    return url;
  },

  /** Corners to snap to when matching a wall (metres from the picture's centre): the outer walls' box, the rooms'
   *  corners and the picture's own corners. */
  _geoCorners(p, sz) {
    const pts = [[0, 0], [100, 0], [100, 100], [0, 100]];
    const hb = this._houseBox(p);
    if (hb) pts.push([hb.x0, hb.y0], [hb.x1, hb.y0], [hb.x1, hb.y1], [hb.x0, hb.y1]);
    const open = !!this.work && p.id === this.s.planId;
    for (const sp of Object.values((open ? this.work.shapes : p.shapes) || {})) for (const q of dfFlatShape(sp, p.width / p.height) || []) pts.push(q);
    return pts.map(([x, y]) => [(x / 100 - 0.5) * sz.w, (y / 100 - 0.5) * sz.h]);
  },

  _geoHtml() {
    const g = this.s.geo;
    if (!g) return "";
    const p = this._geoPlan();
    if (!p) return "";
    const sz = this._geoSize(p);
    const pr = this.property;
    const where = pr && pr.done ? `${esc(pr.name || "Property")} · ${esc(p.name)}` : esc(p.name);
    const head = `<div class="geohd"><button class="iconbtn" data-act="geocancel" aria-label="Back" title="Back"><ha-icon icon="mdi:arrow-left"></ha-icon></button><b>Align on map</b><span class="geosub">${where}</span><span class="geosp"></span>
      <button class="btn" data-act="geocancel">Cancel</button><button class="btn primary" data-act="geoapply" ${sz ? "" : "disabled"}><ha-icon icon="mdi:check"></ha-icon>Apply</button></div>`;
    if (!sz) {
      return `<div class="geo" role="dialog" aria-modal="true" aria-label="Align on map">${head}<div class="geomap geoneed"><div class="geocard">
        <ha-icon icon="mdi:ruler"></ha-icon><b>Align on map needs ${esc(p.name)}'s real size</b>
        <p>Measure one wall or length you know in Measure. DF then shows the plan at its size on the map, and brings you back here.</p>
        <div class="acts"><button class="btn" data-act="geocancel">Use the compass</button><button class="btn primary" data-act="geomeasure">Measure ${esc(p.name)}</button></div></div></div></div>`;
    }
    const ext = this._geoExterior(p);
    const aspect = p.height / p.width;
    const north = Math.round(DF_GEO.north(g.r) * 10) / 10 % 360;
    const srcs = Object.entries(DF_TILE_SOURCES).filter(([, v]) => !v.off);
    const locName = { saved: pr && pr.done ? pr.name || "Property" : "Saved place", prop: (pr && pr.name) || "Property", ha: "Home Assistant", custom: "Custom location" }[g.loc] || "Location";
    const canHere = typeof navigator !== "undefined" && navigator.geolocation && window.isSecureContext;
    const locPop = g.pop === "loc" ? `<div class="geomenu geopop" role="menu">
        <button role="menuitem" data-act="geoloc" data-v="ha"><ha-icon icon="mdi:home-assistant"></ha-icon>Home Assistant location</button>
        ${pr && pr.location ? `<button role="menuitem" data-act="geoloc" data-v="prop"><ha-icon icon="dfp:property"></ha-icon>${esc(pr.name || "Property")} location</button>` : ""}
        ${canHere ? `<button role="menuitem" data-act="geoloc" data-v="here"><ha-icon icon="mdi:crosshairs-gps"></ha-icon>Use my current location</button>` : ""}
        <button role="menuitem" data-act="geoloc" data-v="centre"><ha-icon icon="mdi:arrow-collapse-all"></ha-icon>Move the plan here (the map's centre)</button>
        <div class="geocoord"><label class="f">Enter coordinates<input id="geocoord" placeholder="37.9838, 23.7275" aria-label="Latitude, longitude"></label><button class="btn slim" data-act="geoloc" data-v="coord">Go</button></div>
        <small class="fhelp">Home Assistant's own home location doesn't change.</small></div>` : "";
    const layPop = g.pop === "lay" ? `<div class="geopop geolay" role="dialog" aria-label="Layers">
        <label class="incsw"><span class="ist"><b>Floorplan image</b></span><input type="checkbox" role="switch" id="geolayimg" ${g.lay.img ? "checked" : ""}><span class="swt" aria-hidden="true"></span></label>
        <label class="incsw"><span class="ist"><b>Exterior outline</b></span><input type="checkbox" role="switch" id="geolayext" ${g.lay.ext ? "checked" : ""}><span class="swt" aria-hidden="true"></span></label></div>` : "";
    const nb = (v) => `<button class="btn slim" data-act="geonorth" data-v="${v}">${v > 0 ? "+" : "−"}${Math.abs(v)}°</button>`;
    const northPop = g.pop === "north" ? `<div class="geopop geonpop" role="dialog" aria-label="Adjust True North">
        <div class="geopoph"><b>Adjust True North</b><button class="iconbtn" data-act="geopop" data-v="north" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button></div>
        <div class="geonrow">${nb(-15)}${nb(-1)}<label class="geonin"><input type="number" id="geonorthin" min="0" max="359.9" step="0.1" value="${north}" aria-label="True North in degrees, clockwise from the top of the plan">°</label>${nb(1)}${nb(15)}</div>
        <small class="fhelp">Clockwise from the top of the plan</small></div>` : "";
    return `<div class="geo" role="dialog" aria-modal="true" aria-label="Align on map">${head}
      <div class="geomap" id="geomap">
        <div class="geotiles" aria-hidden="true"></div>
        <div class="geoplan" id="geoplan" tabindex="0" role="img" aria-label="${esc(p.name)} on the map. Drag to move it; arrow keys move it, [ and ] turn it." style="--ar:${aspect}">
          ${g.lay.img ? `<img class="geoimg" src="${esc(this._imgSrc(p) || "")}" alt="" draggable="false">` : ""}
          ${g.lay.ext ? (ext ? `<img class="geowalls" src="${ext}" alt="" draggable="false">` : `<div class="geoedge"></div>`) : ""}
        </div>
        <svg class="geomarks" id="geomarks" aria-hidden="true"></svg>
        <button class="geoknob" id="geoknob" aria-label="Turn the plan" title="Drag to turn the plan"><ha-icon icon="mdi:rotate-right"></ha-icon></button>
        <div class="geofl geotl"><button class="geolocbtn" data-act="geopop" data-v="loc" aria-haspopup="true" aria-expanded="${g.pop === "loc"}"><ha-icon icon="mdi:map-marker-outline"></ha-icon>${esc(locName)}<ha-icon icon="mdi:chevron-down"></ha-icon></button>${locPop}
          ${srcs.length > 1 ? `<span class="seg geosrc" role="group" aria-label="Map">${srcs.map(([k, v]) => `<button class="${(g.source || "street") === k ? "on" : ""}" data-act="geosrc" data-v="${k}">${esc(v.name)}</button>`).join("")}</span>` : ""}</div>
        <div class="geofl geotr"><span class="geon" title="North is up"><b>N</b><span>▲</span></span><button class="iconbtn" data-act="geozoom" data-v="in" aria-label="Zoom in">+</button><button class="iconbtn" data-act="geozoom" data-v="out" aria-label="Zoom out">−</button><button class="iconbtn" data-act="geofit" aria-label="Centre on floorplan" title="Centre on floorplan"><ha-icon icon="mdi:image-filter-center-focus"></ha-icon></button></div>
        <div class="geoscale" id="geoscale"><span></span><i></i></div>
        <div class="geoattr" id="geoattr" title="The street map comes from OpenStreetMap through Home Assistant: the map area you look at is asked from its servers."></div>
        <div class="geomsg" id="geomsg" role="alert" hidden></div>
        <div class="geotoast" id="geotoast" role="status" hidden></div>
        <div class="geonorth" id="geonorthwrap">${northPop}<button class="geopill" data-act="geopop" data-v="north" aria-expanded="${g.pop === "north"}" title="${g.pop === "north" ? "Hide the precision controls" : "Show the precision controls"}"><ha-icon class="geopilla" id="geopilla" icon="mdi:arrow-up-thin"></ha-icon>True North <b id="geopillv">${north}°</b><ha-icon icon="mdi:chevron-${g.pop === "north" ? "up" : "down"}"></ha-icon></button></div>
        <div class="geobar">
          <span class="seg" role="group" aria-label="How to align"><button class="${g.mode === "move" ? "on" : ""}" data-act="geomode" data-v="move" aria-pressed="${g.mode === "move"}">Move &amp; rotate</button><button class="${g.mode === "wall" ? "on" : ""}" data-act="geomode" data-v="wall" aria-pressed="${g.mode === "wall"}">Match a wall</button>${g.bnd ? `<button class="${g.mode === "bnd" ? "on" : ""}" data-act="geomode" data-v="bnd" aria-pressed="${g.mode === "bnd"}">Property boundary</button>` : ""}</span>
          ${g.mode === "bnd" ? `<span class="geosep"></span><button class="btn slim" data-act="geobnd" data-v="undo" ${g.bnd.length ? "" : "disabled"}>Undo corner</button><button class="btn slim" data-act="geobnd" data-v="clear" ${g.bnd.length ? "" : "disabled"}>Clear</button>` : ""}
          <span class="geosep"></span>
          <span class="geolaywrap">${layPop}<button class="btn slim flat" data-act="geopop" data-v="lay" aria-expanded="${g.pop === "lay"}"><ha-icon icon="mdi:layers-outline"></ha-icon>Layers<ha-icon icon="mdi:chevron-${g.pop === "lay" ? "up" : "down"}"></ha-icon></button></span>
          <span class="geosep"></span>
          <label class="geoop">Opacity <input type="range" id="geoop" min="10" max="100" step="5" value="${g.op}" aria-label="Opacity of the floorplan and its outline"></label>
          <span class="geosep"></span>
          <button class="btn slim flat" id="geopeek" aria-label="Hold to compare: hides the plan while pressed"><ha-icon icon="mdi:eye-outline"></ha-icon>Hold to compare</button>
          <span class="geosep"></span>
          <button class="iconbtn" data-act="georeset" aria-label="Reset" title="Reset: back to where it was when you opened the map"><ha-icon icon="mdi:undo-variant"></ha-icon></button>
        </div>
      </div></div>`;
  },

  /** Screen ↔ map units for the current view. */
  _geoView() {
    const g = this.s.geo;
    const el = this.shadowRoot.getElementById("geomap");
    if (!g || !el) return null;
    const W = el.clientWidth, H = el.clientHeight;
    const p = this._geoPlan();
    const sz = p && this._geoSize(p);
    if (!g.view && sz) {
      const c = DF_GEO.toU(g.lat, g.lon);
      // The plan fills about three quarters of the free map area (clear of the toolbar and the True North pill)
      const want = Math.max(sz.w / Math.max(120, W - 120), sz.h / Math.max(120, H - 230)) / 0.78;
      const z = Math.log2((DF_GEO.MPP0 * Math.cos((g.lat * Math.PI) / 180)) / want);
      g.view = { x: c[0], y: c[1] + (55 / (256 * 2 ** z)), z: clamp(z, 3, (g.tiles && g.tiles.maxZ ? g.tiles.maxZ : 19) + 2.5) }; // as close as the zoom buttons go
    }
    if (!g.view) return null;
    const v = g.view, S = 256 * 2 ** v.z;
    return { W, H, S, v, el, scr: (u) => [(u[0] - v.x) * S + W / 2, (u[1] - v.y) * S + H / 2], uOf: (s) => [(s[0] - W / 2) / S + v.x, (s[1] - H / 2) / S + v.y] };
  },

  _geoZoom(f, at) {
    const vw = this._geoView();
    if (!vw) return;
    const g = this.s.geo;
    const s0 = at || [vw.W / 2, vw.H / 2];
    const u0 = vw.uOf(s0);
    const maxZ = (g.tiles && g.tiles.maxZ ? g.tiles.maxZ : 19) + 2.5;
    const z = clamp(g.view.z + Math.log2(f), 2, maxZ);
    const S = 256 * 2 ** z;
    g.view = { x: u0[0] - (s0[0] - vw.W / 2) / S, y: u0[1] - (s0[1] - vw.H / 2) / S, z };
    this._geoDraw();
  },

  /** Draws what moves: tiles, the plan, the handle, the wall points, the readout. No full redraw while dragging. */
  _geoDraw() {
    const g = this.s.geo;
    if (!g) return;
    const root = this.shadowRoot;
    const p = this._geoPlan();
    const sz = p && this._geoSize(p);
    const vw = sz && this._geoView();
    if (!vw) return;
    this._geoBind(vw.el);
    const msgs = [];
    // Tiles
    const tl = root.querySelector(".geotiles");
    const T = g.tiles;
    if (T && !T.none && tl) {
      const tz = clamp(Math.round(g.view.z), 0, T.maxZ || 19);
      const n = 2 ** tz, ts = 256 * 2 ** (g.view.z - tz);
      const x0 = Math.floor((vw.uOf([0, 0])[0] * n)), y0 = Math.floor(vw.uOf([0, 0])[1] * n);
      const x1 = Math.floor(vw.uOf([vw.W, 0])[0] * n), y1 = Math.floor(vw.uOf([0, vw.H])[1] * n);
      const want = new Map();
      for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) for (let x = x0; x <= x1; x++) want.set(`${tz}/${x}/${y}`, [x, y]);
      for (const im of [...tl.children]) if (!want.has(im.dataset.k)) im.remove();
      const have = new Set([...tl.children].map((im) => im.dataset.k));
      for (const [k, [x, y]] of want) {
        let im = have.has(k) ? tl.querySelector(`[data-k="${k}"]`) : null;
        if (!im) {
          im = document.createElement("img");
          im.dataset.k = k;
          im.alt = "";
          im.draggable = false;
          im.addEventListener("error", () => this._geoTileErr());
          im.addEventListener("load", () => { g.tileOk = (g.tileOk || 0) + 1; });
          im.src = T.url(tz, ((x % n) + n) % n, y);
          tl.appendChild(im);
        }
        const [sx, sy] = vw.scr([x / n, y / n]);
        im.style.cssText = `left:${sx}px;top:${sy}px;width:${ts + 0.5}px;height:${ts + 0.5}px`;
      }
    }
    if (T && T.none) msgs.push(`${T.why} You can still set north with the compass: press Cancel.`);
    else if (T && (g.tileErr || 0) > 6 && !(g.tileOk > 0)) msgs.push("The map couldn't load. Check Home Assistant's internet connection, or press Cancel and use the compass. Your alignment so far is kept.");
    const attr = root.getElementById("geoattr");
    if (attr) attr.textContent = T && T.attr ? T.attr : "";
    // The plan
    const mpp = DF_GEO.mpp(g.lat, g.view.z);
    const c = vw.scr(DF_GEO.toU(g.lat, g.lon));
    const pw = sz.w / mpp, ph = sz.h / mpp;
    const pl = root.getElementById("geoplan");
    if (pl) {
      // Opacity works on both layers (the picture and its outline); Hold to compare hides them all
      pl.style.cssText = `--ar:${p.height / p.width};left:${c[0]}px;top:${c[1]}px;width:${pw}px;height:${ph}px;transform:translate(-50%,-50%) rotate(${g.r}deg);opacity:${g.peek ? 0 : g.mode === "wall" && g.pts.length >= 2 ? 0.25 : g.op / 100}`;
    }
    // The turn handle: above the plan's top edge, turned with it, joined to it by a line
    const kn = root.getElementById("geoknob");
    const showKnob = g.mode === "move" && !g.peek;
    const up = DF_GEO.rot([0, -(ph / 2 + 44)], g.r), edge = DF_GEO.rot([0, -ph / 2], g.r);
    if (kn) kn.style.cssText = `left:${c[0] + up[0]}px;top:${c[1] + up[1]}px;display:${showKnob ? "" : "none"}`;
    // Wall points, or the property boundary
    const mk = root.getElementById("geomarks");
    if (mk) {
      let out = showKnob ? `<line x1="${c[0] + edge[0]}" y1="${c[1] + edge[1]}" x2="${c[0] + up[0]}" y2="${c[1] + up[1]}" class="gkl"/><circle cx="${c[0] + edge[0]}" cy="${c[1] + edge[1]}" r="4" class="gkd"/>` : "";
      if (g.bnd && g.bnd.length && !g.peek && (g.mode === "bnd" || g.bnd.length >= 3)) {
        const sp = g.bnd.map((q) => this._geoScr(vw, q));
        out += `<polygon points="${sp.map((q) => q.join(",")).join(" ")}" class="gb ${g.mode === "bnd" ? "on" : ""}"/>`;
        if (g.mode === "bnd") sp.forEach((q, i) => { out += `<circle cx="${q[0]}" cy="${q[1]}" r="${i === sp.length - 1 ? 8 : 6.5}" class="gbh"/>`; });
      }
      if (g.mode === "wall" && !g.peek) {
        const onPlan = g.pts.length < 2;
        if (onPlan) for (const q of this._geoCorners(p, sz)) { const s = vw.scr(DF_GEO.planToU(q, g.lat, g.lon, g.r)); out += `<circle cx="${s[0]}" cy="${s[1]}" r="3.5" class="gc"/>`; }
        g.pts.forEach((q, i) => {
          const s = i < 2 ? vw.scr(DF_GEO.planToU(q, g.lat, g.lon, g.r)) : vw.scr(q);
          out += `<g class="gp ${i < 2 ? "pl" : "mp"}" transform="translate(${s[0]} ${s[1]})"><circle r="11"/><text y="4">${i % 2 ? "B" : "A"}</text></g>`;
        });
        if (g.pts.length >= 2) {
          const a = vw.scr(DF_GEO.planToU(g.pts[0], g.lat, g.lon, g.r)), b = vw.scr(DF_GEO.planToU(g.pts[1], g.lat, g.lon, g.r));
          out = `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="gl pl"/>` + out;
        }
        if (g.pts.length === 4) {
          const a = vw.scr(g.pts[2]), b = vw.scr(g.pts[3]);
          out = `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="gl mp"/>` + out;
        }
      }
      mk.innerHTML = out;
    }
    // One live True North value: the pill, its arrow and the box in the popover
    const nv = Math.round(DF_GEO.north(g.r) * 10) / 10 % 360;
    const pv = root.getElementById("geopillv");
    if (pv) pv.textContent = `${nv}°`;
    const pa = root.getElementById("geopilla");
    if (pa) pa.style.transform = `rotate(${nv}deg)`;
    const ni = root.getElementById("geonorthin");
    if (ni && root.activeElement !== ni) ni.value = String(nv);
    const sb = root.getElementById("geoscale");
    if (sb) {
      const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find((m) => m / mpp >= 60) || 5000;
      sb.querySelector("span").textContent = nice >= 1000 ? `${nice / 1000} km` : `${nice} m`;
      sb.querySelector("i").style.width = `${nice / mpp}px`;
    }
    // The steps of Match a wall and of the boundary stay while picking; other messages hide by themselves
    const steps = ["Tap one end of a wall on the plan (A).", "Tap the other end of the same wall on the plan (B).", "Tap where A is on the map.", "Tap where B is on the map."];
    const step = g.mode === "wall" ? steps[Math.min(3, g.pts.length)] : g.mode === "bnd" ? (g.bnd.length < 3 ? "Tap the corners of your property on the map, one after the other. Drag the map to pan." : "Drag a corner to move it, or tap to add the next one.") : "";
    const toast = root.getElementById("geotoast");
    if (toast) {
      const t = g.msg || step;
      toast.hidden = !t || !!g.peek;
      toast.innerHTML = t ? `${g.msg && g.msgOk ? `<ha-icon icon="mdi:check"></ha-icon>` : ""}<span>${esc(t).replace(/\n/g, "<br>")}</span>` : "";
    }
    // What floats over the map sits just above the bottom toolbar
    const bar = root.querySelector(".geobar");
    if (bar) {
      const above = vw.H - (bar.getBoundingClientRect().top - vw.el.getBoundingClientRect().top);
      for (const [id, gap] of [["geoscale", 12], ["geoattr", 2], ["geonorthwrap", 12]]) { const el = root.getElementById(id); if (el) el.style.bottom = `${above + gap}px`; }
    }
    const box = root.getElementById("geomsg");
    if (box) {
      box.hidden = !msgs.length;
      box.textContent = msgs.join(" ");
    }
  },

  /** Tiles that fail: Home Assistant's token may have run out; ask for a new one once a minute. */
  _geoTileErr() {
    const g = this.s.geo;
    if (!g) return;
    g.tileErr = (g.tileErr || 0) + 1;
    if (g.tiles && !g.tiles.none && (g.tileErr % 5) === 0) { // Home Assistant's token may have run out: a new one (at most once a minute)
      this._geoTilesInit(true);
      return;
    }
    clearTimeout(this._geoErrT);
    this._geoErrT = setTimeout(() => this._geoDraw(), 300);
  },

  /** Pointer, wheel and keys on the map (bound once per map element). */
  _geoBind(el) {
    if (el._geoBound) return;
    el._geoBound = true;
    const act = new Map();
    let drag = null, pinch = null;
    const pt = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.addEventListener("pointerdown", (e) => {
      const g = this.s.geo;
      if (!g || e.target.closest(".geofl, .geobar, .geomsg, .geoattr, .geonorth, .geotoast")) return;
      if (g.pop) { g.pop = null; this._render(); return; } // a press outside closes the open popover
      const vw = this._geoView();
      if (!vw) return;
      try { el.setPointerCapture(e.pointerId); } catch (_e) { /* fine */ }
      const s = pt(e);
      act.set(e.pointerId, s);
      if (act.size >= 2) {
        const [a, b] = [...act.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
        drag = null;
        return;
      }
      const p = this._geoPlan(), sz = this._geoSize(p);
      const q = DF_GEO.uToPlan(vw.uOf(s), g.lat, g.lon, g.r);
      const onPlan = Math.abs(q[0]) <= sz.w / 2 && Math.abs(q[1]) <= sz.h / 2;
      let corner = -1;
      if (g.mode === "bnd") corner = this._geoBndHit(vw, s);
      const kind = g.mode === "bnd" ? (corner >= 0 ? "corner" : "add") : g.mode === "wall" ? "pick" : e.target.closest("#geoknob") ? "rot" : onPlan ? "move" : "pan";
      if (kind === "corner") drag = { kind, s, i: corner };
      if (kind === "corner") return e.preventDefault();
      drag = { kind, s, u: vw.uOf(s), c: vw.scr(DF_GEO.toU(g.lat, g.lon)), lat: g.lat, lon: g.lon, r: g.r, view: { ...g.view } };
      e.preventDefault();
    });
    el.addEventListener("pointermove", (e) => {
      const g = this.s.geo;
      if (!g || !act.has(e.pointerId)) return;
      const s = pt(e);
      act.set(e.pointerId, s);
      if (act.size >= 2 && pinch) {
        const [a, b] = [...act.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const vw = this._geoView();
        if (vw) { // pan with the midpoint, then zoom around it
          g.view.x -= (c[0] - pinch.c[0]) / vw.S;
          g.view.y -= (c[1] - pinch.c[1]) / vw.S;
        }
        this._geoZoom(d / Math.max(1, pinch.d), c);
        pinch = { d, c };
        return;
      }
      if (!drag) return;
      const vw = this._geoView();
      if (!vw) return;
      if (drag.kind === "corner") {
        g.bnd[drag.i] = this._geoPct(vw, s);
      } else if (drag.kind === "add") {
        if (Math.hypot(s[0] - drag.s[0], s[1] - drag.s[1]) > 10) drag = { ...drag, kind: "pan", view: { ...g.view } }; // a drag on the map pans
        else return;
      } else if (drag.kind === "pan") {
        g.view = { ...drag.view, x: drag.view.x - (s[0] - drag.s[0]) / vw.S, y: drag.view.y - (s[1] - drag.s[1]) / vw.S };
      } else if (drag.kind === "move") {
        const u = vw.uOf(s), c0 = DF_GEO.toU(drag.lat, drag.lon);
        [g.lat, g.lon] = DF_GEO.fromU([c0[0] + u[0] - drag.u[0], c0[1] + u[1] - drag.u[1]]);
      } else if (drag.kind === "rot") {
        const a0 = Math.atan2(drag.s[1] - drag.c[1], drag.s[0] - drag.c[0]), a1 = Math.atan2(s[1] - drag.c[1], s[0] - drag.c[0]);
        if (Math.hypot(s[0] - drag.c[0], s[1] - drag.c[1]) < 8) return;
        g.r = DF_GEO.wrap(drag.r + ((a1 - a0) * 180) / Math.PI);
      } else return;
      this._geoDraw();
    });
    const end = (e) => {
      const g = this.s.geo;
      const s = act.get(e.pointerId);
      act.delete(e.pointerId);
      if (act.size < 2) pinch = null;
      if (g && drag && drag.kind === "pick" && e.type === "pointerup" && s && Math.hypot(s[0] - drag.s[0], s[1] - drag.s[1]) < 10) this._geoPick(drag.s);
      if (g && drag && drag.kind === "add" && e.type === "pointerup") { const vw = this._geoView(); if (vw) { g.bnd.push(this._geoPct(vw, drag.s)); this._render(); } }
      drag = null;
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("wheel", (e) => {
      if (!this.s.geo || e.target.closest(".geobar, .geofl, .geonorth")) return;
      e.preventDefault();
      this._geoZoom(Math.exp(-e.deltaY * 0.0015), pt(e));
    }, { passive: false });
    // Hold to compare: the plan hides while pressed and always comes back (also when the pointer is lost)
    const peek = this.shadowRoot.getElementById("geopeek");
    if (peek) {
      const on = (v) => { const g = this.s.geo; if (g && g.peek !== v) { g.peek = v; this._geoDraw(); } };
      peek.addEventListener("pointerdown", (e) => { try { peek.setPointerCapture(e.pointerId); } catch (_e) { /* fine */ } on(true); });
      for (const ev of ["pointerup", "pointercancel", "lostpointercapture", "blur", "pointerleave"]) peek.addEventListener(ev, () => on(false));
      peek.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); on(true); } });
      peek.addEventListener("keyup", () => on(false));
    }
    // Keys on the plan: arrows move it (0.5 m, Shift 5 m), [ ] turn it (1°, Shift 15°)
    const pl = this.shadowRoot.getElementById("geoplan");
    if (pl) pl.addEventListener("keydown", (e) => {
      const g = this.s.geo;
      if (!g) return;
      const big = e.shiftKey;
      const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (mv) {
        const k = DF_GEO.mPerU(g.lat), step = big ? 5 : 0.5, c = DF_GEO.toU(g.lat, g.lon);
        [g.lat, g.lon] = DF_GEO.fromU([c[0] + (mv[0] * step) / k, c[1] + (mv[1] * step) / k]);
      } else if (e.key === "[" || e.key === "]") {
        g.r = DF_GEO.wrap(g.r + (e.key === "]" ? 1 : -1) * (big ? 15 : 1));
      } else return;
      e.preventDefault();
      this._geoDraw();
    });
  },

  /** A screen point → % of the plan's picture (the boundary is kept in the picture, like everything placed on it). */
  _geoPct(vw, sc) {
    const g = this.s.geo, sz = this._geoSize(this._geoPlan());
    const q = DF_GEO.uToPlan(vw.uOf(sc), g.lat, g.lon, g.r);
    return [(q[0] / sz.w + 0.5) * 100, (q[1] / sz.h + 0.5) * 100];
  },

  _geoScr(vw, pc) {
    const g = this.s.geo, sz = this._geoSize(this._geoPlan());
    return vw.scr(DF_GEO.planToU([(pc[0] / 100 - 0.5) * sz.w, (pc[1] / 100 - 0.5) * sz.h], g.lat, g.lon, g.r));
  },

  /** The boundary corner under a screen point (within 14 px), or −1. */
  _geoBndHit(vw, sc) {
    const g = this.s.geo;
    let best = -1, bd = 14;
    (g.bnd || []).forEach((q, i) => { const p = this._geoScr(vw, q); const d = Math.hypot(p[0] - sc[0], p[1] - sc[1]); if (d < bd) { bd = d; best = i; } });
    return best;
  },

  /** Match a wall: A and B on the plan (snapped to its corners when close), then A and B on the map. */
  _geoPick(s) {
    const g = this.s.geo;
    const vw = this._geoView();
    const p = this._geoPlan(), sz = this._geoSize(p);
    if (!vw || !sz) return;
    g.msg = null;
    g.msgOk = false;
    if (g.pts.length < 2) {
      let q = DF_GEO.uToPlan(vw.uOf(s), g.lat, g.lon, g.r);
      if (Math.abs(q[0]) > sz.w / 2 + 1 || Math.abs(q[1]) > sz.h / 2 + 1) { g.msg = "Tap on the plan: the ends of a wall you can also see on the map."; this._geoDraw(); return; }
      let best = null, bd = 16;
      for (const c of this._geoCorners(p, sz)) {
        const cs = vw.scr(DF_GEO.planToU(c, g.lat, g.lon, g.r));
        const d = Math.hypot(cs[0] - s[0], cs[1] - s[1]);
        if (d < bd) { bd = d; best = c; }
      }
      if (best) q = best;
      if (g.pts.length === 1 && Math.hypot(q[0] - g.pts[0][0], q[1] - g.pts[0][1]) < 0.5) { g.msg = "That is the same point: tap the wall's other end."; this._geoDraw(); return; }
      g.pts.push(q);
    } else {
      const u = vw.uOf(s);
      if (g.pts.length === 3) {
        const k = DF_GEO.mPerU(g.lat);
        if (Math.hypot((u[0] - g.pts[2][0]) * k, (u[1] - g.pts[2][1]) * k) < 0.5) { g.msg = "That is the same point: tap where B is on the map."; this._geoDraw(); return; }
      }
      g.pts.push(u);
      if (g.pts.length === 4) {
        const [a, b, ua, ub] = g.pts;
        const m = DF_GEO.matchWall(a, b, ua, ub);
        if (m.err) {
          g.pts = g.pts.slice(0, 2);
          g.msg = "Those points are too close together. Pick the two ends of a longer wall, A then B.";
        } else {
          Object.assign(g, { lat: m.lat, lon: m.lon, r: m.r, mode: "move", pts: [] });
          const diff = Math.abs(m.lp - m.lm) > Math.max(0.3, 0.05 * m.lp);
          g.msgOk = true;
          this._geoToast(`Wall matched successfully. Check the remaining corners and adjust if needed.${diff ? `\nThe wall is ${m.lm.toFixed(1)} m on the map and ${m.lp.toFixed(1)} m on your plan: your plan kept its measured size.` : ""}`, false, diff ? 9000 : 5000);
        }
        this._render();
        return;
      }
    }
    this._geoDraw();
  },

  /** The buttons of the tool (from the panel's click handler). Returns true when it handled the click. */
  _geoAct(act, el) {
    const s = this.s, g = s.geo;
    if (!g) return false;
    switch (act) {
      case "geopop": { // one popover at a time: Location, Layers, True North
        const v = el.dataset.v;
        g.pop = g.pop === v ? null : v;
        this._render();
        return true;
      }
      case "geonorth": { // −15 / −1 / +1 / +15 on the True North value; the plan turns with it
        const n = DF_GEO.wrap(DF_GEO.north(g.r) + Number(el.dataset.v));
        g.r = DF_GEO.turnOf(Math.round(n * 10) / 10);
        this._geoDraw();
        return true;
      }
      case "geosrc":
        g.source = el.dataset.v;
        this._render();
        this._geoTilesInit(true);
        return true;
      case "geocancel":
        s.geo = null;
        this._render();
        return true;
      case "geoapply":
        this._geoApply();
        return true;
      case "geozoom":
        this._geoZoom(el.dataset.v === "in" ? 1.6 : 1 / 1.6);
        return true;
      case "geofit":
        g.view = null;
        this._geoDraw();
        return true;
      case "georeset":
        Object.assign(g, { ...g.start, bnd: g.start.bnd && g.start.bnd.map((q) => [...q]), mode: g.bnd ? g.mode : "move", pts: [], msg: null, view: null, pop: null });
        this._render();
        return true;
      case "geomode":
        g.mode = el.dataset.v;
        g.pts = [];
        g.msg = null;
        g.pop = null;
        this._render();
        return true;
      case "geobnd":
        if (el.dataset.v === "undo") g.bnd.pop();
        else g.bnd = [];
        this._render();
        return true;
      case "geoloc": {
        const v = el.dataset.v;
        const cfg = (this.hass && this.hass.config) || {};
        let to = null;
        if (v === "here") { // the browser's location (only offered on a secure address)
          navigator.geolocation.getCurrentPosition((pos) => {
            if (this.s.geo !== g) return;
            Object.assign(g, { lat: pos.coords.latitude, lon: pos.coords.longitude, loc: "custom", view: null, pop: null });
            this._render();
          }, () => { this._geoToast("Your browser didn't share its location."); this._geoDraw(); }, { enableHighAccuracy: true, timeout: 10000 });
          return true;
        }
        if (v === "ha") to = { lat: Number(cfg.latitude), lon: Number(cfg.longitude) };
        else if (v === "prop" && this.property && this.property.location) to = this.property.location;
        else if (v === "centre" && g.view) { const [lat, lon] = DF_GEO.fromU([g.view.x, g.view.y]); to = { lat, lon }; }
        else if (v === "coord") {
          const m = String((this.shadowRoot.getElementById("geocoord") || {}).value || "").match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
          if (m && Math.abs(+m[1]) <= DF_GEO.LAT && Math.abs(+m[2]) <= 180) to = { lat: +m[1], lon: +m[2] };
          else { this._geoToast("Coordinates as latitude, longitude, e.g. 37.9838, 23.7275."); this._geoDraw(); return true; }
        }
        if (to && Number.isFinite(to.lat) && Number.isFinite(to.lon)) {
          g.lat = to.lat;
          g.lon = to.lon;
          g.loc = v === "ha" ? "ha" : v === "prop" ? "prop" : "custom";
          if (v !== "centre") g.view = null;
        }
        g.pop = null;
        this._render();
        return true;
      }
      case "geomeasure": {
        // Measure first, then back here: the window it came from waits (its draft kept)
        s.geoReturn = { pid: g.pid, src: g.src, dialog: s.dialog, form: s.form };
        s.geo = null;
        s.dialog = null;
        s.form = null;
        if (g.pid !== s.planId) this._openPlan(g.pid);
        this._setTool("measure");
        this._render();
        return true;
      }
      default:
        return false;
    }
  },

  /** Back from Measure to the tool, with the window it came from as it was. */
  _geoBack() {
    const r = this.s.geoReturn;
    if (!r) return;
    this.s.geoReturn = null;
    this.s.dialog = r.dialog;
    this.s.form = r.form;
    if (r.src === "form" && r.pid !== this.s.planId) this._openPlan(r.pid);
    this._geoOpen(r.src);
  },

  /** Apply: the result goes back to the window it came from; its Save stores it. */
  _geoApply() {
    const s = this.s, g = s.geo;
    if (!g) return;
    const north = Math.round(DF_GEO.north(g.r) * 10) / 10 % 360;
    const geo = { lat: Math.round(g.lat * 1e7) / 1e7, lon: Math.round(g.lon * 1e7) / 1e7 };
    if (g.src === "prop" && s.dialog && s.dialog.type === "prop") {
      const d = s.dialog;
      const main = this.plans.find((x) => x.id === d.main);
      const a = d.a != null ? d.a : Number((main && main.on_site && main.on_site.a) || 0);
      // The site plan's north: the aligned plan's own, or the main floor's plus the house's turn on the site
      d.north = Math.round((g.pid === d.site ? north : DF_GEO.wrap(north + a)) * 10) / 10 % 360;
      d.geo = { plan_id: g.pid, ...geo };
      delete d.northSrc; delete d.geoWas; delete d.northWas;
    } else {
      s.form = { ...(s.form || {}), north, geo }; // the property's own location is never changed by aligning a plan
      for (const k of ["northSrc", "geoWas", "northWas"]) delete s.form[k]; // the map is the source again
      if (g.bnd) { // the site plan's property boundary, with the rest of its background setting
        const p = this._geoPlan();
        const cur = s.form.basemap !== undefined ? s.form.basemap : p.basemap;
        if (cur || g.bnd.length >= 3) s.form.basemap = { source: "street", dim: 0.65, ...(cur || {}), boundary: g.bnd.length >= 3 ? g.bnd.map((q) => q.map((v) => Math.round(v * 1000) / 1000)) : [] };
      }
    }
    s.geo = null;
    this._render();
  },
});

Object.assign(DeviceFloorplanPanel.prototype, {

  // ---- The live map background (part E): a site plan's map, from its place (geo) and north; plain picture as fallback

  /** Plan settings → Background, on a site plan. */
  _basemapBlock(p, f) {
    // Hidden for 0.16.1 (John 15 Dec 22:47): in a property the place on the map is stored on the main floor, so the
    // site plan never has one and Live map could not be switched on. Next release: the site plan takes its place
    // from the main floor (where the house sits on the site, its turn), then a test on a real HA's map tiles.
    if (DF_BASEMAP_HIDDEN) return "";
    if (!p || !p.site) return "";
    const bm = f.basemap !== undefined ? f.basemap : p.basemap || null;
    const geo = f.geo !== undefined ? f.geo : p.geo;
    const north = f.north !== undefined ? f.north : p.north;
    const ready = !!(geo && north != null && this._geoSize(p));
    const tip = this._tip("basemap", ["Background", "Live map: the street map under your site plan, turned like your property lies, loaded only while the plan is shown. Your plan's own picture stays as the fallback when the map can't load. The map comes from OpenStreetMap through Home Assistant."]);
    const head = `<div class="fsh"><ha-icon icon="mdi:map-outline"></ha-icon><b>Background</b>${tip}</div>`;
    const choice = (v, label, sub, dis = false) => `<label class="pachoice ${dis ? "dis" : ""}"><input type="radio" name="fbm" value="${v}" ${(v === "map") === !!bm ? "checked" : ""} ${dis ? "disabled" : ""}><span><b>${label}</b><small>${sub}</small></span></label>`;
    let more = "";
    if (bm) {
      const n = (bm.boundary || []).length;
      const srcs = Object.entries(DF_TILE_SOURCES).map(([k, s]) => `<option value="${k}" ${bm.source === k ? "selected" : ""} ${s.off ? "disabled" : ""}>${esc(s.name)}${s.off ? " · not available yet" : ""}</option>`).join("");
      more = `<div class="bmopts">
        <label class="f">Map<select id="fbmsrc">${srcs}</select></label>
        <label class="f">Outside your property <span class="bmdimv" id="fbmdimv">${Math.round((bm.dim ?? 0.65) * 100)}% darker</span><input type="range" id="fbmdim" min="0" max="90" step="5" value="${Math.round((bm.dim ?? 0.65) * 100)}" aria-label="How much darker the map is outside your property"></label>
        <button class="nmcard" data-act="geoopen" data-src="form" data-mode="bnd"><ha-icon icon="mdi:vector-polygon"></ha-icon><span class="ast"><b>Property boundary</b><small>${n >= 3 ? `${n} corners · change it on the map` : "Not drawn yet: draw it on the map to focus on your property"}</small></span><ha-icon icon="mdi:chevron-right"></ha-icon></button></div>`;
    }
    return `<div class="fsec bmsec">${head}
      ${choice("plain", "Site plan picture", "Your site plan's own picture")}
      ${choice("map", "Live map", ready ? "The street map under your site plan, turned like your property lies" : "Align the site plan on the map first (Plan orientation)", !ready)}
      ${more}</div>`;
  },

  /** The map under the open plan in the Floorplan Editor (when it has one). Cheap: called on every redraw. */
  _bmRender() {
    const p = this._plan();
    const stage = this.shadowRoot.getElementById("stage");
    const img = this.shadowRoot.getElementById("planimg");
    const bm = p && p.basemap;
    if (!p || !bm || !p.geo || p.north == null || !stage || !img) {
      if (this._bm) this._bm.root.remove();
      if (img) img.style.opacity = "";
      return;
    }
    if (!this._bm || this._bmPid !== p.id) {
      if (this._bm) this._bm.root.remove();
      this._bm = new DfBasemap((st) => { const im = this.shadowRoot.getElementById("planimg"); if (im) im.style.opacity = st === "ok" ? "0" : ""; });
      this._bmPid = p.id;
    }
    this._bm.mount(stage);
    if (this._bm.state === "ok") img.style.opacity = "0"; // a redraw made a new picture element
    const sc = this._scale();
    const r = stage.getBoundingClientRect();
    this._bm.render({ hass: this.hass, plan: p, sx: sc.x, sy: sc.y, geo: p.geo, north: p.north, w: r.width, h: r.height, dpr: window.devicePixelRatio, source: bm.source, dim: bm.dim, boundary: bm.boundary });
  },
});
