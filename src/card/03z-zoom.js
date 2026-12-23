// 0.14.9.41: pinch-to-zoom and pan on the plan.
// Two fingers zoom around the point between them (1× – 4×); while zoomed one finger moves the plan; Ctrl + wheel
// (or a trackpad pinch) zooms towards the mouse; a quick tap still opens a marker. Markers, people and labels keep
// their size on screen (their scale is divided by --dfz). A Fit button shows while zoomed. The card: `zoom: true`
// (off by default); the mobile card turns it on in landscape.
const DFZ_MAX = 4;

Object.assign(DeviceFloorplanCard.prototype, {
  _zoomOn() {
    const c = this._config || {};
    return c.zoom === true || (c.look || {}).zoom === true;
  },

  /** Zoomed in, or a gesture just happened (the mobile card holds its floor swipe then). */
  _zoomBusy() {
    const z = this._zm;
    return !!(z && (z.z > 1.001 || z.n > 1 || Date.now() - (z.at || 0) < 400));
  },

  /** The transform of the plan box (on every redraw) and its Fit button. */
  _zoomStyle() {
    const z = this._zm;
    if (!this._zoomOn() || !z || z.z <= 1.001) return "";
    return `transform:translate(${(z.x * 100).toFixed(3)}%,${(z.y * 100).toFixed(3)}%) scale(${z.z.toFixed(4)});transform-origin:0 0;--dfz:${z.z.toFixed(4)};--dfzg:${this._zoomGrow(z.z).toFixed(4)};`;
  },

  /** ZG-1 (John 12 Dec 15:39): zoomed in, markers grow a little, never shrink: by the square root of the zoom, up to their
   *  full size (a narrow card or the phone draws them smaller at Fit), and at least up to 1.25 × on a full-size card. */
  _zoomGrow(z) {
    const s = (this._scale || 1) * (Number(this.style.getPropertyValue("--dfc-ui")) || 1);
    return Math.max(1, Math.min(Math.sqrt(z), Math.max(1.25, 1 / Math.max(0.3, s))));
  },

  _zoomFitHtml() {
    return this._zoomOn() ? `<button class="zfit" data-zfit="1" aria-label="${dfT("zoom.fit")}" title="${dfT("zoom.fit")}"><ha-icon icon="mdi:fit-to-screen-outline"></ha-icon></button>` : "";
  },

  /** Keep the plan inside its frame: the zoomed box always covers it. */
  _zoomClamp(z) {
    z.z = Math.min(DFZ_MAX, Math.max(1, z.z));
    z.x = Math.min(0, Math.max(1 - z.z, z.x));
    z.y = Math.min(0, Math.max(1 - z.z, z.y));
    if (z.z <= 1.001) Object.assign(z, { z: 1, x: 0, y: 0 });
    return z;
  },

  /** Apply the zoom to the live box without a redraw (gestures), and show / hide the Fit button. */
  _zoomApply(smooth = false) {
    const box = this.shadowRoot && this.shadowRoot.querySelector(".box");
    if (!box) return;
    clearTimeout(this._bmZT);
    this._bmZT = setTimeout(() => this._bmCard(this._bmA), 200); // zoomed in: the map's sharper tiles
    box.style.transition = smooth ? "transform .25s ease" : "";
    const z = this._zm || { z: 1, x: 0, y: 0 };
    if (z.z > 1.001) {
      this._zEver = true;
      box.style.transform = `translate(${z.x * 100}%,${z.y * 100}%) scale(${z.z})`;
      box.style.transformOrigin = "0 0";
      box.style.setProperty("--dfz", String(z.z));
      box.style.setProperty("--dfzg", String(this._zoomGrow(z.z)));
    } else {
      box.style.transform = "";
      box.style.removeProperty("--dfz");
      box.style.removeProperty("--dfzg");
    }
    const fr = box.closest(".fr");
    if (fr) fr.classList.toggle("zd", z.z > 1.001);
    this._zoomEdgesSoon(smooth ? 300 : 0);
    clearTimeout(this._lcZT); // LC-1: the light at the new size, once the zoom settles
    this._lcZT = setTimeout(() => this._lcPaint(), 250);
  },

  /** 35 (John 12 Dec 11:14): a marker near the edge of what you see turns its name and value inward (edgeCls), by the
   *  part of the plan on screen, not the whole plan; again after each zoom, pan and redraw. */
  _zoomEdgesSoon(ms = 0) {
    clearTimeout(this._zeT);
    this._zeT = setTimeout(() => requestAnimationFrame(() => this._zoomEdges()), ms);
  },
  _zoomEdges() {
    if (!this._zoomOn() || !this._zEver) return; // nothing to fix before the first zoom: the drawn classes are right
    const box = this.shadowRoot && this.shadowRoot.querySelector(".box"), fr = box && box.closest(".fr");
    if (!fr) return;
    const b = box.getBoundingClientRect(), f = fr.getBoundingClientRect();
    if (!b.width || !f.width || !f.height) return;
    for (const m of box.querySelectorAll(".m")) {
      const x = parseFloat(m.style.left), y = parseFloat(m.style.top);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const fx = ((b.left + (b.width * x) / 100 - f.left) * 100) / f.width, fy = ((b.top + (b.height * y) / 100 - f.top) * 100) / f.height;
      m.classList.remove("eb", "et", "er", "el");
      for (const c of [fy > 78 ? "eb" : "", fy < 12 ? "et" : "", fx > 84 ? "er" : "", fx < 12 ? "el" : ""]) if (c) m.classList.add(c);
    }
  },

  zoomReset(smooth = true) {
    this._zm = { z: 1, x: 0, y: 0, n: 0, at: Date.now() };
    this._zoomApply(smooth);
  },

  /** The box's place on screen before the zoom (fractions are of this rectangle). */
  _zoomBase() {
    const box = this.shadowRoot.querySelector(".box");
    const fr = box && box.closest(".fr");
    if (!box || !fr) return null;
    const r = fr.getBoundingClientRect();
    return { left: r.left + box.offsetLeft, top: r.top + box.offsetTop, w: box.offsetWidth || 1, h: box.offsetHeight || 1 };
  },

  /** Zoom by k around a screen point. */
  _zoomAt(k, cx, cy, b) {
    const z = this._zm || { z: 1, x: 0, y: 0 };
    const px = ((cx - b.left) / b.w - z.x) / z.z;
    const py = ((cy - b.top) / b.h - z.y) / z.z;
    const nz = Math.min(DFZ_MAX, Math.max(1, z.z * k));
    this._zm = this._zoomClamp({ ...z, z: nz, x: (cx - b.left) / b.w - nz * px, y: (cy - b.top) / b.h - nz * py, at: Date.now() });
  },

  /** Once per card (the shadow root keeps its listeners across redraws). */
  _zoomBind(root) {
    const pts = new Map();
    let g = null; // the gesture: pinch {d0, z0, p} or pan {x0, y0, zx, zy, moved}
    const inPlan = (e) => this._zoomOn() && e.target.closest && e.target.closest(".box") && !e.target.closest(".zfit");
    root.addEventListener("pointerdown", (e) => {
      if (!inPlan(e)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const b = this._zoomBase();
      if (!b) return;
      this._zm = this._zm || { z: 1, x: 0, y: 0 };
      this._zm.n = pts.size;
      if (pts.size === 2) {
        const [a, c] = [...pts.values()];
        const mx = (a.x + c.x) / 2;
        const my = (a.y + c.y) / 2;
        const z = this._zm;
        g = { pinch: true, b, d0: Math.hypot(a.x - c.x, a.y - c.y) || 1, z0: z.z, p: { x: ((mx - b.left) / b.w - z.x) / z.z, y: ((my - b.top) / b.h - z.y) / z.z } };
        clearTimeout(this._armT);
        clearTimeout(this._holdT);
        this._xArm = false;
      } else if (pts.size === 1 && this._zm.z > 1.001 && (e.pointerType !== "mouse" || !e.target.closest("[data-k],[data-person],.chip,.m"))) {
        g = { b, x0: e.clientX, y0: e.clientY, zx: this._zm.x, zy: this._zm.y, moved: false };
      }
    }, true);
    root.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId) || !g) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const z = this._zm;
      if (g.pinch && pts.size >= 2) {
        const [a, c] = [...pts.values()];
        const mx = (a.x + c.x) / 2;
        const my = (a.y + c.y) / 2;
        const nz = Math.min(DFZ_MAX, Math.max(1, g.z0 * (Math.hypot(a.x - c.x, a.y - c.y) / g.d0)));
        this._zm = this._zoomClamp({ ...z, z: nz, x: (mx - g.b.left) / g.b.w - nz * g.p.x, y: (my - g.b.top) / g.b.h - nz * g.p.y, at: Date.now() });
        this._zoomApply();
      } else if (!g.pinch) {
        const dx = e.clientX - g.x0;
        const dy = e.clientY - g.y0;
        if (!g.moved && Math.hypot(dx, dy) < 6) return;
        g.moved = true;
        clearTimeout(this._armT);
        clearTimeout(this._holdT);
        this._xArm = false;
        this._zm = this._zoomClamp({ ...z, x: g.zx + dx / g.b.w, y: g.zy + dy / g.b.h, at: Date.now() });
        this._zoomApply();
      }
    }, true);
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (this._zm) {
        this._zm.n = pts.size;
        this._zm.at = Date.now();
      }
      if (g && (g.pinch || g.moved)) this._zmNoTap = Date.now(); // the click that follows a pinch or a pan is not a tap
      if (!pts.size) g = null;
      else if (g && g.pinch) g = null; // one finger left after a pinch: lift it to pan again
    };
    root.addEventListener("pointerup", end, true);
    root.addEventListener("pointercancel", end, true);
    // Desktop: Ctrl + wheel (a trackpad pinch arrives the same way) zooms towards the mouse; the wheel alone scrolls.
    root.addEventListener("wheel", (e) => {
      if (!e.ctrlKey || !inPlan(e)) return;
      e.preventDefault();
      const b = this._zoomBase();
      if (!b) return;
      this._zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY, b);
      this._zoomApply();
    }, { passive: false });
    root.addEventListener("click", (e) => {
      if (Date.now() - (this._zmNoTap || 0) < 350) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      const f = e.target.closest && e.target.closest("[data-zfit]");
      if (!f) return;
      e.stopPropagation();
      this.zoomReset(true);
    }, true);
  },
});
