// Align on map and the live map background: the maths and the map renderer, shared by the Floorplan Editor and
// the card (design: claude/DESIGN-DF-PROPERTY-ORIENTATION-V1.md, parts C and E).

/** The maths, pure (tools/geo-test.mjs). Web Mercator: map units 0..1 on both axes, 256 px tiles. */
const DF_GEO = (() => {
  const MPP0 = 156543.03392804097; // metres per pixel at zoom 0 on the equator
  const EARTH = 40075016.68557849; // metres around the equator
  const LAT = 85.0511287798; // Web Mercator's latitude limit
  const wrap = (a) => ((a % 360) + 360) % 360;
  const rad = (d) => (d * Math.PI) / 180;
  const rot = ([x, y], d) => {
    const r = rad(d), c = Math.cos(r), s = Math.sin(r);
    return [x * c - y * s, x * s + y * c];
  };
  const ang = (v) => (Math.atan2(v[1], v[0]) * 180) / Math.PI;
  const toU = (lat, lon) => {
    const s = Math.sin(rad(Math.max(-LAT, Math.min(LAT, lat))));
    return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
  };
  const fromU = ([x, y]) => [(Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI, x * 360 - 180];
  /** Metres per screen pixel at a zoom (fractional), at a latitude. */
  const mpp = (lat, z) => (MPP0 * Math.cos(rad(lat))) / 2 ** z;
  /** Metres per map unit near a latitude (the projection keeps angles, so both axes). */
  const mPerU = (lat) => EARTH * Math.cos(rad(lat));
  /** A plan point (metres from the picture's centre, the picture upright) → map units, the centre at lat / lon and
   *  the picture turned r° clockwise. */
  const planToU = (p, lat, lon, r) => {
    const c = toU(lat, lon), q = rot(p, r), k = mPerU(lat);
    return [c[0] + q[0] / k, c[1] + q[1] / k];
  };
  const uToPlan = (u, lat, lon, r) => {
    const c = toU(lat, lon), k = mPerU(lat);
    return rot([(u[0] - c[0]) * k, (u[1] - c[1]) * k], -r);
  };
  /** Match a wall: plan points a → b (metres from the centre) onto map points ua → ub (units). The measured size stays:
   *  A is the anchor and the turn comes from the two directed segments (b, a the other way round turns it 180°). */
  const matchWall = (a, b, ua, ub) => {
    const lat0 = fromU(ua)[0], k = mPerU(lat0);
    const vp = [b[0] - a[0], b[1] - a[1]], vm = [(ub[0] - ua[0]) * k, (ub[1] - ua[1]) * k];
    const lp = Math.hypot(vp[0], vp[1]), lm = Math.hypot(vm[0], vm[1]);
    if (lp < 0.5 || lm < 0.5) return { err: "short", lp, lm };
    const r = wrap(ang(vm) - ang(vp));
    // The centre: from A on the map, back by A's offset turned (iterated once for the latitude of the centre).
    let c = ua;
    for (let i = 0; i < 2; i++) {
      const kk = mPerU(fromU(c)[0]), q = rot(a, r);
      c = [ua[0] - q[0] / kk, ua[1] - q[1] / kk];
    }
    const [lat, lon] = fromU(c);
    return { r, lat, lon, lp, lm };
  };
  return { MPP0, LAT, wrap, rot, toU, fromU, mpp, mPerU, planToU, uToPlan, matchWall, north: (r) => wrap(-r), turnOf: (n) => wrap(-n) };
})();


/** Map sources. Street: Home Assistant's own map tiles (2026.9+, OpenStreetMap through HA's proxy and cache).
 *  Aerial: a place kept for a provider whose terms allow it (Esri asked, 14 Dec); off until then, no address. */
const DF_TILE_SOURCES = {
  street: { name: "Street", attr: "© OpenStreetMap contributors", maxZ: 19, minZ: 1, ha: true },
  aerial: { name: "Aerial", attr: "", maxZ: 23, minZ: 1, off: true, why: "Aerial imagery isn't available yet." },
};

/** One tile address per source, with Home Assistant's token, shared by every map of the page. */
const dfTiles = {
  _c: {},
  /** {url(z, x, y), attr, maxZ, minZ} or {none: true, why}. Tests: window.__dfTileFixture. */
  async get(hass, id = "street", fresh = false) {
    if (typeof window !== "undefined" && window.__dfTileFixture) return { minZ: 1, ...window.__dfTileFixture };
    const src = DF_TILE_SOURCES[id];
    if (!src || src.off) return { none: true, why: src ? src.why : "Unknown map." };
    const c = this._c[id];
    if (c && !fresh && (c.none || Date.now() - c.at < 30 * 60000)) return c.p ? c.p : c;
    if (c && fresh && Date.now() - c.at < 60000) return c.p ? c.p : c; // a new token at most once a minute
    const p = (async () => {
      try {
        const t = await hass.callWS({ type: "map_tiles/access_token" });
        const tok = typeof t === "string" ? t : t && (t.access_token || t.token);
        const tpl = t && typeof t === "object" ? Object.values(t).find((v) => typeof v === "string" && v.includes("{z}")) : null;
        if (!tok && !tpl) throw new Error("no token");
        const url = tpl ? (z, x, y) => tpl.replace("{z}", z).replace("{x}", x).replace("{y}", y)
          : (z, x, y) => `/api/map_tiles/raster/${z}/${x}/${y}.png?token=${encodeURIComponent(tok)}`;
        return { url, attr: src.attr, maxZ: src.maxZ, minZ: src.minZ, at: Date.now() };
      } catch (_e) {
        return { none: true, why: "The map needs Home Assistant 2026.9 or newer, with its Map tiles.", at: Date.now() };
      }
    })();
    this._c[id] = { p, at: Date.now() };
    const r = await p;
    this._c[id] = { ...r, at: Date.now() };
    return r;
  },
};

/** A plan's live map background (shared by the Floorplan Editor and the card). It draws only the tiles under the
 *  plan's picture, turned so the map's north is where the plan's north is, with the area outside the property's
 *  boundary dimmed and the boundary drawn on top. render() is cheap to call on every redraw: nothing changes and
 *  nothing is asked from the map service unless the picture's size, the place, north, the map or the boundary did.
 *  The plan's own picture (the plain background) stays the fallback: onState tells when the map is showing. */
class DfBasemap {
  constructor(onState) {
    this.onState = onState || (() => {});
    this.root = document.createElement("div");
    this.root.className = "dfbm";
    this.root.innerHTML = `<div class="dfbm-rot"></div><svg class="dfbm-mask" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg><span class="dfbm-attr"></span>`;
    this.rot = this.root.firstChild;
    this.mask = this.root.querySelector(".dfbm-mask");
    this.attr = this.root.querySelector(".dfbm-attr");
    this.key = "";
    this.maskKey = "";
    this.tiles = new Map(); // url → slot
    this.ok = 0;
    this.bad = 0;
    this.state = "";
  }

  /** Put the map into a container (moved, never rebuilt: loaded tiles stay). */
  mount(box) {
    if (!box) return;
    const doc = box.getRootNode();
    if (doc && doc.querySelector && !doc.querySelector("style[data-dfbm]")) { // its CSS, once per page or shadow root
      const st = document.createElement("style");
      st.dataset.dfbm = "1";
      st.textContent = DfBasemap.css();
      (doc.head || doc).appendChild(st);
    }
    if (this.root.parentNode !== box) box.insertBefore(this.root, box.firstChild);
  }

  _set(st) {
    if (st !== this.state) {
      this.state = st;
      this.onState(st);
    }
  }

  /** o: {hass, plan, sx, sy (metres per picture pixel), geo {lat, lon}, north, w, h (CSS px), dpr, source, dim (0..0.9), boundary [[x%, y%]…]} */
  async render(o) {
    const { plan, geo } = o;
    const ok = plan && geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lon) && o.sx > 0 && o.sy > 0 && o.w > 4 && o.h > 4;
    this._mask(o);
    if (!ok) return this._set("off");
    const src = await dfTiles.get(o.hass, o.source || "street");
    if (src.none) {
      this.attr.textContent = "";
      this.rot.innerHTML = "";
      this.tiles.clear();
      this.why = src.why;
      return this._set("none");
    }
    const Wm = plan.width * o.sx, Hm = plan.height * o.sy;
    const s = (o.w / Wm + o.h / Hm) / 2; // CSS px per metre
    const lat = geo.lat, k = DF_GEO.mPerU(lat);
    const dpr = Math.min(3, o.dpr || 1);
    // The zoom whose tiles are as sharp as the screen needs; above the source's last zoom its tiles are enlarged
    const zNeed = Math.ceil(Math.log2(DF_GEO.MPP0 * Math.cos((lat * Math.PI) / 180) * s * dpr) - 1e-9);
    const z = Math.max(src.minZ || 1, Math.min(src.maxZ || 19, zNeed));
    const north = Number(o.north) || 0;
    const key = [o.source, z, lat.toFixed(7), geo.lon.toFixed(7), north, Math.round(o.w), Math.round(o.h), src.at || 0].join("|");
    if (key === this.key) return this._set(this.ok ? "ok" : this.bad ? "failed" : "loading");
    this.key = key;
    this.attr.textContent = src.attr || "";
    const n = 2 ** z, c = DF_GEO.toU(lat, geo.lon);
    const R = Math.hypot(o.w, o.h) / 2 / s / k + 1 / n; // map units around the centre that the turned picture can show
    const tpx = (DF_GEO.MPP0 * Math.cos((lat * Math.PI) / 180) / 2 ** z) * 256 * s; // a tile's size on screen
    this.rot.style.cssText = `left:${o.w / 2}px;top:${o.h / 2}px;transform:rotate(${north}deg)`;
    const want = new Set();
    for (let y = Math.floor((c[1] - R) * n); y <= Math.floor((c[1] + R) * n); y++) {
      if (y < 0 || y >= n) continue;
      for (let x = Math.floor((c[0] - R) * n); x <= Math.floor((c[0] + R) * n); x++) {
        const xx = ((x % n) + n) % n, url = src.url(z, xx, y);
        want.add(url);
        let slot = this.tiles.get(url);
        if (!slot) {
          slot = document.createElement("div");
          slot.className = "dfbm-t";
          const im = document.createElement("img");
          im.alt = "";
          im.draggable = false;
          im.decoding = "async";
          let up = 0; // a missing tile: its parent, enlarged (up to 3 zooms out)
          im.addEventListener("error", () => {
            if (up < 3 && z - up - 1 >= (src.minZ || 1)) {
              up++;
              const f = 2 ** up;
              im.style.cssText = `width:${f * 100}%;height:${f * 100}%;left:${-((xx % f) * 100)}%;top:${-((y % f) * 100)}%`;
              im.src = src.url(z - up, Math.floor(xx / f), Math.floor(y / f));
              return;
            }
            this.bad++;
            if (!this.ok) this._set("failed");
            if (src.ha && this.bad > 4) dfTiles.get(o.hass, o.source || "street", true); // a token may have run out
          });
          im.addEventListener("load", () => { this.ok++; this._set("ok"); });
          im.src = url;
          slot.appendChild(im);
          this.tiles.set(url, slot);
          this.rot.appendChild(slot);
        }
        slot.style.cssText = `left:${(x / n - c[0]) * k * s}px;top:${(y / n - c[1]) * k * s}px;width:${tpx + 0.6}px;height:${tpx + 0.6}px`;
      }
    }
    for (const [url, slot] of this.tiles) if (!want.has(url)) { slot.remove(); this.tiles.delete(url); }
    this._set(this.ok ? "ok" : "loading");
  }

  /** Outside the boundary dimmed; the boundary drawn crisp (in % of the picture, at any background resolution). */
  _mask(o) {
    const b = Array.isArray(o.boundary) && o.boundary.length >= 3 ? o.boundary : null;
    const dim = Math.max(0, Math.min(0.9, Number(o.dim ?? 0.65)));
    const key = `${b ? b.map((q) => q.join(",")).join(" ") : ""}|${dim}`;
    if (key === this.maskKey) return;
    this.maskKey = key;
    if (!b) { this.mask.innerHTML = ""; return; }
    const pts = b.map((q) => `${q[0]},${q[1]}`).join(" ");
    this.mask.innerHTML = `<path d="M-50 -50H150V150H-50Z M${b.map((q) => `${q[0]} ${q[1]}`).join(" L")}Z" fill-rule="evenodd" fill="rgba(10,14,20,${dim})"/>
      <polygon points="${pts}" class="dfbm-edge"/>`;
  }

  /** The background's CSS (both bundles). */
  static css() {
    return `.dfbm { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
.dfbm-rot { position:absolute; width:0; height:0; transform-origin:0 0; }
.dfbm-t { position:absolute; overflow:hidden; }
.dfbm-t img { position:absolute; left:0; top:0; width:100%; height:100%; max-width:none; user-select:none; }
.dfbm-mask { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
.dfbm-mask .dfbm-edge { fill:none; stroke:#fff; stroke-width:2.5; vector-effect:non-scaling-stroke; filter: drop-shadow(0 0 2px rgba(0,0,0,.6)); }
.dfbm-attr { position:absolute; right:0; bottom:0; padding:1px 5px; font-size:10px; line-height:14px; background:rgba(255,255,255,.75); color:#333; }
.dfbm-attr:empty { display:none; }`;
  }
}
