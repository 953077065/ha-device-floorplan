Object.assign(DeviceFloorplanCard.prototype, {

  /** A live map under the plan's picture (a site plan with one: design part E). The renderer is shared with the
   *  Floorplan Editor (src/shared/20-basemap.js). Called on every redraw and after a zoom: it only asks for tiles when
   *  the picture's size, the place, north or the map changed, so Home Assistant's state changes never load the map
   *  again. The picture (the plain background) shows until the map has loaded, and whenever it can't. */
  _bmCard(a) {
    this._bmA = a;
    const box = this.shadowRoot && this.shadowRoot.querySelector(".box");
    const bm = a && a.basemap;
    if (!box || !bm || !a.metres_per_px_x || !a.image_width) {
      if (this._bm) {
        this._bm.root.remove();
        this._bm = null; // the plan's picture shows again
        const im = box && box.querySelector("img.plan");
        if (im) im.style.opacity = "";
      }
      return;
    }
    if (!this._bm) this._bm = new DfBasemap((st) => { const im = this.shadowRoot.querySelector(".box img.plan"); if (im) im.style.opacity = st === "ok" ? "0" : ""; });
    this._bm.mount(box);
    const img = box.querySelector("img.plan");
    if (img && this._bm.state === "ok") img.style.opacity = "0"; // a redraw made a new picture element
    const w = box.offsetWidth, h = box.offsetHeight;
    const zoom = w ? box.getBoundingClientRect().width / w : 1; // zoomed in: sharper tiles, same layout
    this._bm.render({ hass: this._hass, plan: { width: a.image_width, height: a.image_height }, sx: a.metres_per_px_x, sy: a.metres_per_px_y || a.metres_per_px_x,
      geo: { lat: bm.lat, lon: bm.lon }, north: bm.north, w, h, dpr: (window.devicePixelRatio || 1) * Math.max(1, zoom), source: bm.source, dim: bm.dim, boundary: bm.boundary });
  },
});
