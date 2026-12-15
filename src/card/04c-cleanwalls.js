/* 0.16.1 (John 15 Dec): the clean walls (Re-Shape 1.3 wall normalization). The light stops at the clean pieces; the
 * night and the walls' half-night are drawn only where the picture shows wall. A plan the Editor has kept them for
 * carries them with its walls (walls.n); for any other plan with walls the card reads them from the picture once, in
 * the background, and keeps them in the browser; until then the walls are as before. v 2 (John 15 Dec 14:57): kept at
 * full precision, trimmed against the picture's own walls, so they sit on the painted walls. */
const _cwKept = new Map(); // key → n, for this page
const _cwBusy = new Set();

/** A short fingerprint of a text (to name what the browser keeps). */
function cwHash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

Object.assign(DeviceFloorplanCard.prototype, {
  /** The plan's room shapes as the clean walls are read with them: [[% points]…] and their fingerprint. */
  _cwShapes(a) {
    const areas = a.areas || {}, S = Object.keys(areas).sort().map((k) => areas[k].shape).filter((q) => Array.isArray(q) && q.length >= 3);
    return { S, sig: JSON.stringify(S) };
  },

  /** What the browser keeps for a plan without clean walls kept by the Editor: named by the plan, its walls and its
   *  room shapes (a change to any of them reads them again). */
  _cwKey(a) {
    const wl = a.walls;
    return `dfcw2:${a.plan_id || ""}:${cwHash(`${wl.d}|${this._cwShapes(a).sig}|${RESHAPE.version}`)}`;
  },

  /** The clean pieces of the plan's walls: kept with the walls by the Editor, else read here once (null meanwhile). */
  _cwPieces(a) {
    const wl = a.walls;
    if (wl.n && wl.n.v === 2) return wl.n; // v 1 (test builds of 15 Dec): read again
    const key = this._cwKey(a);
    if (_cwKept.has(key)) return _cwKept.get(key);
    try {
      const s = localStorage.getItem(key);
      if (s) { const n = JSON.parse(s); _cwKept.set(key, n); return n; }
    } catch (_e) { /* no browser storage: read again */ }
    this._cwRead(a, key);
    return null;
  },

  /** Read the clean walls from the plan's picture, in the background (about a second and a half, once). */
  _cwRead(a, key) {
    if (_cwBusy.has(key) || !this._img) return;
    _cwBusy.add(key);
    const shapes = this._cwShapes(a).S, img = new Image();
    const done = (n) => {
      _cwKept.set(key, n);
      if (n) try { localStorage.setItem(key, JSON.stringify(n)); } catch (_e) { /* full or not allowed: this page keeps it */ }
      if (n && this.isConnected) this._update(true);
    };
    img.onload = () => {
      const later = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 1500);
      later(() => {
        try {
          const W = img.naturalWidth, H = img.naturalHeight, cv = document.createElement("canvas");
          cv.width = W;
          cv.height = H;
          const cx = cv.getContext("2d", { willReadFrequently: true });
          cx.drawImage(img, 0, 0, W, H);
          const r = wlReadPicture({ W, H, d: cx.getImageData(0, 0, W, H).data });
          r.open = wlOpenings(r);
          done(wlCleanWalls(r, shapes.map((q) => q.map((p) => [(p[0] / 100) * r.W, (p[1] / 100) * r.H]))));
        } catch (_e) { done(null); }
      });
    };
    img.onerror = () => done(null);
    img.src = this._img;
  },

  /** The walls the light uses: the clean walls (Re-Shape 1.3, kept at full precision: b), and look, where the night
   *  shows the walls (l: exactly where the picture has wall); t: the plan's wall thickness in cells. Without clean
   *  walls (yet): the kept walls as they are, no look. */
  _cleanWalls(a) {
    const wl = a.walls;
    if (!wl || !wl.d) return { wl: null, look: null };
    const n = this._cwPieces(a);
    if (!n || n.v !== 2 || !n.b || !n.l || !n.b.d || !n.l.d) return { wl, look: null };
    const key = `${n.b.d.length}:${cwHash(n.b.d)}:${n.l.d.length}:${cwHash(n.l.d)}`;
    if (this._cwC && this._cwC.key === key) return this._cwC.v;
    let B, L;
    try { B = wlUnpack(n.b); L = wlUnpack(n.l); } catch (_e) { return { wl, look: null }; }
    const id = cwHash(key), v = { wl: { w: n.b.w, h: n.b.h, d: `cw:${id}`, M: { w: n.b.w, h: n.b.h, m: B } }, look: { w: n.l.w, h: n.l.h, d: `cwl:${id}`, M: { w: n.l.w, h: n.l.h, m: L } }, t: ((n.t || 0) * n.b.w) / n.w };
    this._cwC = { key, v };
    return v;
  },
});
