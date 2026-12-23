/* 0.15.3: the Floorplan Editor's side of the room reading (Mark rooms, Auto-Shape). The engine itself (the wl…
 * functions) is Re-Shape, in src/reshape/ (Apache-2.0); tools/build.mjs joins it into the Editor's bundle. */
Object.assign(DeviceFloorplanPanel.prototype, {
  // ------------------------------------------------------------------ 0.15.3: rooms from the picture (Mark rooms); 0.15.5: Auto-Shape
  /** The plan's picture as pixels: null until it is loaded, and null for good when the browser may not read it. */
  _rdPix() {
    const img = this.shadowRoot && this.shadowRoot.getElementById("planimg");
    if (!img || !img.complete || !img.naturalWidth) return null;
    const src = img.getAttribute("src");
    if (this._rd && this._rd.src === src) return this._rd.pix;
    const W = img.naturalWidth, H = img.naturalHeight, cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    let pix = null;
    try {
      const cx = cv.getContext("2d", { willReadFrequently: true });
      cx.drawImage(img, 0, 0, W, H);
      pix = { W, H, d: cx.getImageData(0, 0, W, H).data };
    } catch (_e) { pix = null; }
    this._rd = { src, pix, read: null };
    return pix;
  },

  /** The picture is read once per picture, by itself, shortly after Mark rooms shows it (about a second of work). */
  _rdWarm() {
    if (!this.work || this._rdT) return;
    // 0.15.9: a plan with room pins keeps its walls for the light, also when Shape was never pressed; so the
    // picture is read outside Mark rooms too while such a plan has no walls yet (once per picture).
    // L12: also once while the plan has no found openings kept yet (plans from before 0.16.9)
    const wneed = () => !!this.work && this._rdIds().length > 0 && !this._rdWallsOk();
    const need = () => wneed() || (!!this.work && this._rdIds().length > 0 && !Array.isArray((this.work.reader || {}).ops));
    const walls = () => {
      if (this._dwOuterFix()) this._scheduleSave(); // OS-1: old bars on an outer wall get "Outside", once
      if (wneed() && this._rd && this._rd.read && !this._rd.wallsTried) { this._rd.wallsTried = true; if (this._rdWalls()) this._scheduleSave(); }
      else if (this._rdWallsSync()) this._scheduleSave(); // kept walls made with older room shapes: cleaned with today's
      // L12: the openings found in the picture are kept with the plan for the light (saved when they changed)
      const fo = this._dwFoundOps(), R = this.work && this.work.reader;
      if (fo && R && (!Array.isArray(R.ops) || JSON.stringify(fo) !== JSON.stringify(R.ops))) this._scheduleSave();
    };
    // 0.15.16 (D-29): also in Doors & windows, where a new opening looks for its gap in the walls
    // 0.16.1: also in Measure, where the home's outside size is shown from its walls (_houseBox)
    if (!["rooms", "doors", "measure"].includes(this.s.tool) && !need()) return;
    const img = this.shadowRoot && this.shadowRoot.getElementById("planimg");
    if (!img) return;
    if (!img.complete) { img.addEventListener("load", () => this._rdWarm(), { once: true }); return; }
    if (this._rd && this._rd.src === img.getAttribute("src") && (this._rd.read || !this._rd.pix)) { walls(); return; }
    this._rdT = setTimeout(() => {
      this._rdT = null;
      if (this._rdNow()) walls();
      if (this.s.tool === "measure") this._render(); // the home's size, now that the walls are known
    }, 400);
  },

  /** The reading of the plan's picture, made now when it is not there yet; null when the picture can't be read. */
  _rdNow() {
    const pix = this._rdPix();
    if (!pix) return null;
    if (!this._rd.read) {
      try {
        const r = wlReadPicture(pix);
        r.open = wlOpenings(r);
        this._rd.read = r;
      } catch (_e) { this._rd.pix = null; }
    }
    return this._rd.read;
  },

  _rdRead() {
    const img = this.shadowRoot && this.shadowRoot.getElementById("planimg");
    return img && this._rd && this._rd.read && this._rd.src === img.getAttribute("src") ? this._rd.read : null;
  },

  /** The target of a room name at p (% of the plan), with the help lines.
   *  Four lines run from the spot to the nearest wall left, right, up and down; a closed door or window counts as
   *  wall, furniture does not (wlBlock: the same test as for open floor). A pair is "equal" when its two sides are;
   *  the spot snaps onto the middle of an axis within half a wall thickness. The ruler: a middle the spot has sat on
   *  is kept for the rest of the drag, and the spot is held on it within one wall thickness, unless the true middle
   *  here is at least as near. Alt = free. Returns { x, y, ln: [[x1, y1, x2, y2, equal, held]…] } or null.
   *  0.15.8: the spot is held the same way on the line of a room name already placed, when only open floor lies
   *  between the two (id = the name being carried, which is not its own neighbour). */
  _rdAim(p, alt, id) {
    const r = this._rdRead();
    if (!r || this.s.tool !== "rooms") return null;
    const W = r.W, H = r.H, t = Math.max(2, r.t), snap = Math.max(3, 0.5 * t), B = wlBlock(r);
    let x = clamp(Math.floor((p.x / 100) * W), 0, W - 1), y = clamp(Math.floor((p.y / 100) * H), 0, H - 1);
    if (B[y * W + x]) return null;
    // the free way from (x, y) in one direction; -1 = no wall before the picture's edge
    const ray = (dx, dy) => { for (let k = 1, u = x + dx, v = y + dy; ; k++, u += dx, v += dy) { if (u < 0 || v < 0 || u >= W || v >= H) return -1; if (B[v * W + u]) return k - 1; } };
    let sx = false, sy = false, hx = false, hy = false;
    const R = this._ruler || (this._ruler = {});
    const hold = (keep, at, free, a, b) => keep != null && Math.abs(at - keep) <= t && free && !(a >= 0 && b >= 0 && Math.abs(b - a) / 2 <= snap && Math.abs(b - a) / 2 <= Math.abs(at - keep));
    if (!alt) {
      if (hold(R.x, x, !B[y * W + R.x], ray(-1, 0), ray(1, 0))) { x = R.x; sx = hx = true; }
      if (hold(R.y, y, !B[R.y * W + x], ray(0, -1), ray(0, 1))) { y = R.y; sy = hy = true; }
      // level with a placed name: the way along the line from the spot to that name is free floor
      const A = (this.work && this.work.anchors) || {};
      const clear = (x0, y0, x1, y1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let k = 0; k <= n; k++) if (B[Math.round(y0 + ((y1 - y0) * k) / (n || 1)) * W + Math.round(x0 + ((x1 - x0) * k) / (n || 1))]) return false; return true; };
      for (const k of this._rdIds()) {
        if (k === id || (hx && hy)) continue;
        const ax = clamp(Math.floor((A[k].x / 100) * W), 0, W - 1), ay = clamp(Math.floor((A[k].y / 100) * H), 0, H - 1);
        if (!hy && hold(ay, y, !B[ay * W + x] && clear(x, ay, ax, ay), ray(0, -1), ray(0, 1))) { y = ay; sy = hy = true; }
        if (!hx && hold(ax, x, !B[y * W + ax] && clear(ax, y, ax, ay), ray(-1, 0), ray(1, 0))) { x = ax; sx = hx = true; }
      }
      for (let pass = 0; pass < 2; pass++) {
        const l = ray(-1, 0), rt = ray(1, 0);
        if (!hx && l >= 0 && rt >= 0 && l !== rt && Math.abs(rt - l) / 2 <= snap) { x += Math.trunc((rt - l) / 2); sx = true; }
        const u = ray(0, -1), d = ray(0, 1);
        if (!hy && u >= 0 && d >= 0 && u !== d && Math.abs(d - u) / 2 <= snap) { y += Math.trunc((d - u) / 2); sy = true; }
      }
    }
    const l = ray(-1, 0), rt = ray(1, 0), u = ray(0, -1), d = ray(0, 1);
    const px = sx ? ((x + 0.5) / W) * 100 : p.x, py = sy ? ((y + 0.5) / H) * 100 : p.y;
    const eqx = l >= 0 && rt >= 0 && Math.abs(l - rt) <= 1, eqy = u >= 0 && d >= 0 && Math.abs(u - d) <= 1, ln = [];
    if (!alt) { if (eqx) R.x = x; if (eqy) R.y = y; }
    if (l >= 0) ln.push([px - ((l + 0.5) / W) * 100, py, px, py, eqx, hy]);
    if (rt >= 0) ln.push([px, py, px + ((rt + 0.5) / W) * 100, py, eqx, hy]);
    if (u >= 0) ln.push([px, py - ((u + 0.5) / H) * 100, px, py, eqy, hx]);
    if (d >= 0) ln.push([px, py, px, py + ((d + 0.5) / H) * 100, eqy, hx]);
    return { x: px, y: py, ln };
  },

  /** Draws the target mark and the help lines for p and returns the spot to use (p itself when there is no reading). */
  _rdShow(p, alt, id) {
    const a = this._rdAim(p, alt, id), stage = this.shadowRoot.getElementById("stage");
    let sv = stage && stage.querySelector("svg.rdaim");
    if (!a || !stage) { if (sv) sv.remove(); return p; }
    if (!sv) {
      stage.insertAdjacentHTML("beforeend", `<svg class="rdaim" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible"></svg>`);
      sv = stage.querySelector("svg.rdaim");
    }
    const z = this.s.z || 1, rx = (9 / ((this._vpW || 800) * z)) * 100, ry = (9 / ((this._vpH || 600) * z)) * 100, f = (v) => v.toFixed(3);
    const line = (q, look) => `<line x1="${f(q[0])}" y1="${f(q[1])}" x2="${f(q[2])}" y2="${f(q[3])}" ${look} vector-effect="non-scaling-stroke"/>`;
    // green = equal on both sides here; blue = the line the mark is held on (the ruler); dashed = not in the middle
    const looks = (q) => (q[4] ? `stroke="#2e7d32" stroke-width="2.5"` : q[5] ? `stroke="#1565c0" stroke-width="2.5"` : `stroke="#d81b60" stroke-width="1.5" stroke-dasharray="5 3" opacity=".85"`);
    // 0.15.6: the mark in DF blue, like the guide line's icon and the room pin; the dashed guiding lines stay red
    const red = `style="stroke:var(--df-primary, #1565c0)" stroke-width="2"`;
    sv.innerHTML = a.ln.map((q) => line(q, looks(q))).join("")
      + `<ellipse cx="${f(a.x)}" cy="${f(a.y)}" rx="${f(rx)}" ry="${f(ry)}" fill="rgba(255,255,255,.85)" ${red} vector-effect="non-scaling-stroke"/>`
      + line([a.x - rx * 0.6, a.y, a.x + rx * 0.6, a.y], red) + line([a.x, a.y - ry * 0.6, a.x, a.y + ry * 0.6], red);
    return { ...p, x: a.x, y: a.y };
  },

  _rdHide() {
    this._ruler = null;
    const sv = this.shadowRoot && this.shadowRoot.querySelector("svg.rdaim");
    if (sv) sv.remove();
  },

  /** What the reader keeps with the plan: mid = the rooms whose name was placed with the mark (it is the middle of
   *  the room); read = the outlines it gave, as given. A shape that still equals its entry is "as read" and may be
   *  read again; any other shape was drawn or changed by the user and is never touched. */
  _rdState() {
    const R = this.work.reader || (this.work.reader = {});
    if (!Array.isArray(R.mid)) R.mid = [];
    if (!R.read || typeof R.read !== "object") R.read = {};
    // 0.15.9: the rooms whose shape came from the reading (also when changed since); a plan from before starts with
    // the shapes that are still as read
    if (!Array.isArray(R.from)) R.from = Object.keys(R.read);
    return R;
  },

  _rdAsRead(aid) {
    const R = this.work && this.work.reader, a = R && R.read && R.read[aid], b = this.work && (this.work.shapes || {})[aid];
    return !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
  },

  /** 0.15.9: is there a shape on this plan that was drawn or changed by hand (not as Auto-Shape gave it)? */
  _ownShapes() {
    return Object.keys((this.work && this.work.shapes) || {}).some((k) => !this._rdAsRead(k));
  },

  /** A room name was placed with the crosshair: it counts as the middle of its room. Nothing is drawn then: the
   *  shapes come with the Shape button (0.15.5, Auto-Shape). */
  _rdPinned(aid) {
    if (!this.work || EPTS[aid] || !this._rdRead()) return;
    const R = this._rdState();
    if (!R.mid.includes(aid)) R.mid.push(aid);
  },

  /** The room names that take part in a reading: on this plan, a room of Home Assistant, not hidden here. */
  _rdIds() {
    const A = (this.work && this.work.anchors) || {}, hid = (this.work && this.work.hidden_rooms) || [];
    return Object.keys(A).filter((k) => !EPTS[k] && this.areaById.get(k) && !hid.includes(k));
  },

  /** The names and their places as one string: Auto-Shape keeps it (in this session), so a name added, moved or
   *  taken off afterwards is seen and Re-shape is offered. */
  _rdSig() {
    const A = this.work.anchors || {};
    return JSON.stringify(this._rdIds().sort().map((k) => [k, A[k].x, A[k].y]));
  },

  /** Where Mark rooms stands with Auto-Shape: pins = names on the plan, pend = of them without a shape and not
   *  yet tried, read = shapes still as Auto-Shape gave them, stale = names changed since the last Auto-Shape. */
  _rdStand() {
    const ids = this.work ? this._rdIds() : [], sh = (this.work && this.work.shapes) || {}, R = (this.work && this.work.reader) || {};
    const none = R.none || [], read = ids.filter((k) => this._rdAsRead(k)).length;
    // a plan opened with Auto-Shape results: the names as they are now are the ones the shapes were made from
    if (!R.sig && this.work && this.work.reader && (read || none.length)) R.sig = this._rdSig();
    return { pins: ids.length, pend: ids.filter((k) => !sh[k] && !none.includes(k)).length, read, none: ids.filter((k) => !sh[k] && none.includes(k)).length, stale: !!R.sig && R.sig !== this._rdSig() };
  },

  /** Auto-Shape: the shapes from the picture, for every room name on the plan that has no shape of the user's (or
   *  for the one room asked for). Every name on the plan takes part in the reading. A shape drawn or changed by
   *  hand is never touched. Returns how many shapes were set; with no room asked for, the names that found no
   *  shape are kept in reader.none ("No shape found"). */
  _rdPropose(only) {
    let r = this._rdRead();
    if (!r || !this.work) return 0;
    const R = this._rdState(), A = this.work.anchors || {};
    const ids = this._rdIds();
    if (!ids.length) return 0;
    // MP-1 (John 15 Dec 14:53): every room name counts as the middle of its room (John's rule, 0.15.0), not only the
    // ones placed with the target mark: a plan whose names were placed before the mark existed shaped differently
    const names = ids.map((k) => this.areaById.get(k).name || k), mid = ids.map(() => true);
    let polys = null, found = null;
    try {
      const pts = ids.map((k) => [(A[k].x / 100) * r.W, (A[k].y / 100) * r.H]), f = wlRoomsShut(r, pts, names, mid);
      found = f;
      // the names can overrule the wall colour once (wlFind): when half of them find no room with it
      if (!r.auto && f.issues.filter((q) => q.kind !== "shared").length * 2 >= ids.length) {
        const b = wlFind(this._rd.pix, [], ids.map((k) => [A[k].x, A[k].y]), names, mid);
        if (!b.read.auto) b.read.auto = { took: 1 };
        this._rd.read = r = b.read;
        polys = b.shapes.polys;
        found = b;
      } else polys = wlShapes(r, f.rooms, pts).polys;
    } catch (_e) { return 0; }
    const shapes = (this.work.shapes = this.work.shapes || {});
    // 0.15.9: what lies between the rooms (a door, open floor), and one border line for two rooms of one open space
    const fresh = (i) => { const P = polys[i]; return !!P && P.length >= 3 && P.length <= 40 && !(shapes[ids[i]] && !this._rdAsRead(ids[i])); };
    let links = [];
    if (!only) {
      try {
        links = wlLinks(r, found.rooms).filter((l) => l.kind !== "outside" && l.a < ids.length && l.b < ids.length);
        wlMeet(polys, links.filter((l) => l.kind === "open" && fresh(l.a) && fresh(l.b)).map((l) => [l.a, l.b]), Math.max(3, r.t));
      } catch (_e) { links = []; }
    }
    let n = 0;
    ids.forEach((k, i) => {
      const P = polys[i];
      if (!fresh(i) || (only && k !== only)) return;
      const S = P.map((q) => [+((q[0] / r.W) * 100).toFixed(3), +((q[1] / r.H) * 100).toFixed(3)]);
      shapes[k] = S;
      R.read[k] = clone(S);
      if (!R.from.includes(k)) R.from.push(k);
      n++;
    });
    R.none = only ? (R.none || []).filter((k) => k !== only || !shapes[k]) : ids.filter((k) => !shapes[k]);
    if (!only) {
      R.sig = this._rdSig();
      // 0.15.8: what the reader itself is unsure of (its own check, wlChecks): a room mostly outside the walls, or
      // one open space shared between names. Kept per room as [kind, the other names of the space…], for a shape
      // that is still as read.
      R.unsure = {};
      for (const q of (found && found.issues) || []) {
        const k = ids[q.i];
        if (q.kind === "none" || !this._rdAsRead(k)) continue;
        const grp = q.kind === "shared" ? ((found.rooms.groups || []).find((g) => g.includes(q.i)) || []).filter((j) => j !== q.i).map((j) => ids[j]) : [];
        R.unsure[k] = [q.kind, ...grp];
      }
      // the connections with the place of every opening (a box in % of the plan): the opening through the wall at
      // a door, the border line over open floor. Never between two rooms that were both drawn by hand: those keep
      // connecting by their shapes alone, so their light stays as it was.
      const pc = (v, of) => +(Math.min(100, Math.max(0, (v / of) * 100))).toFixed(2), pad = Math.max(2, 0.5 * r.t);
      R.links = links.filter((l) => shapes[ids[l.a]] && shapes[ids[l.b]] && (R.from.includes(ids[l.a]) || R.from.includes(ids[l.b]))).map((l) => [ids[l.a], ids[l.b], l.kind, l.at.slice(0, 8).map((q) => {
        const al = q.len / 2, ac = q.th / 2 + pad, hx = q.hz ? al : ac, hy = q.hz ? ac : al;
        return [pc(q.x - hx, r.W), pc(q.y - hy, r.H), pc(q.x + hx, r.W), pc(q.y + hy, r.H)];
      })]);
      this._rdWalls(polys);
    }
    return n;
  },

  /** Before a save: only what still holds is kept (names still on the plan, shapes still as read, names still
   *  without a shape). The session's own note (sig) stays here and is not sent. */
  _rdTidy() {
    const R = this.work && this.work.reader;
    if (!R) return { mid: [], read: {}, none: [], unsure: {}, from: [], links: [] };
    const A = this.work.anchors || {}, sh = this.work.shapes || {};
    const mid = (R.mid || []).filter((k) => A[k]), none = (R.none || []).filter((k) => A[k] && !sh[k]), read = {}, unsure = {};
    for (const k of Object.keys(R.read || {})) if (this._rdAsRead(k)) read[k] = R.read[k];
    for (const k of Object.keys(R.unsure || {})) if (A[k] && read[k]) unsure[k] = R.unsure[k];
    // 0.15.9: a connection holds while both rooms are on the plan with a shape, and one of them has its shape from
    // the reading (also when changed by hand since)
    const from = (R.from || []).filter((k) => A[k] && sh[k]);
    const links = (R.links || []).filter((l) => A[l[0]] && A[l[1]] && sh[l[0]] && sh[l[1]] && (from.includes(l[0]) || from.includes(l[1]))), walls = R.walls ? { walls: R.walls } : {};
    // L12 (John 19 Dec 23:48): the openings found in the picture that the user did not set up, kept for the light on
    // the cards; found again while the picture is read, else the last ones kept
    const fo = this._dwFoundOps(), ops = fo ? { ops: fo } : Array.isArray(R.ops) ? { ops: R.ops } : {};
    this.work.reader = { mid, read, none, unsure, from, links, ...walls, ...ops, ...(R.sig ? { sig: R.sig } : {}) };
    return { mid, read, none, unsure, from, links, ...walls, ...ops };
  },

  /** 0.15.9: the walls as the light uses them, kept with the plan as a short text: the picture's walls, cleaned by the
   *  rooms (furniture in the wall colour inside a room is taken out), plus the closed outer line; inner doors stay
   *  open. polys = the reader's outlines per name of _rdIds() (in pixels), used where a room has no shape. A lamp
   *  in a room without a shape has its light stopped by them (the card). "of" says which picture they were read from. */
  _rdWalls(polys) {
    const r = this._rdRead();
    if (!r || !this.work) return false;
    try {
      const sh = this.work.shapes || {}, ids = this._rdIds();
      const P = ids.map((k, i) => (sh[k] && sh[k].length >= 3 ? sh[k].map((q) => [(q[0] / 100) * r.W, (q[1] / 100) * r.H]) : (polys && polys[i]) || null));
      // 0.16.1 (John 15 Dec): with the clean pieces (Re-Shape 1.3 wall normalization), which the light stops at
      this._rdState().walls = { ...wlKeepWalls(r, P), of: this._rdPicId() };
      this._wallsPic = null;
      return true;
    } catch (_e) { return false; }
  },

  /** 0.16.1: the home's outside box on a plan, from its walls: the largest connected part of the walls (stray dark
   *  marks around the house, a legend or a title are left out), in % of the picture {x0, y0, x1, y1}. From the walls
   *  kept with the plan, else (the open plan) from the picture read now. null when no walls are known, or the part
   *  found is too small to be the house (under a fifth of the picture across). */
  _houseBox(p) {
    if (!p) return null;
    const open = !!this.work && p.id === this.s.planId;
    const wl = open ? (this.work.reader || {}).walls : (p.reader || {}).walls;
    let W = 0, H = 0, m = null, key = "";
    if (wl && wl.d && wl.w && wl.h) {
      key = wl.d;
      if (this._hbox && this._hbox.key === key) return this._hbox.box;
      try { m = wlUnpack(wl); W = wl.w; H = wl.h; } catch (_e) { m = null; }
    }
    if (!m && open) {
      const r = this._rdRead();
      if (r && r.wall) { key = `${this._rd.src}#read`; if (this._hbox && this._hbox.key === key) return this._hbox.box; m = r.wall; W = r.W; H = r.H; }
    }
    if (!m || !W || !H) return null;
    const seen = new Uint8Array(W * H), st = new Int32Array(W * H);
    let best = null, bestN = 0;
    for (let i0 = 0; i0 < W * H; i0++) {
      if (!m[i0] || seen[i0]) continue;
      let n = 0, sp = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
      st[sp++] = i0;
      seen[i0] = 1;
      while (sp) {
        const i = st[--sp], x = i % W, y = (i / W) | 0;
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && m[j] && !seen[j]) { seen[j] = 1; st[sp++] = j; }
      }
      if (n > bestN) { bestN = n; best = [x0, y0, x1 + 1, y1 + 1]; }
    }
    const box = best && (best[2] - best[0]) / W >= 0.2 && (best[3] - best[1]) / H >= 0.2 ? { x0: (best[0] / W) * 100, y0: (best[1] / H) * 100, x1: (best[2] / W) * 100, y1: (best[3] / H) * 100 } : null;
    this._hbox = { key, box };
    return box;
  },

  /** The picture the reading was made from, as a short name (its file and version). */
  _rdPicId() {
    return String((this._rd && this._rd.src) || "").split("/").pop().slice(-80);
  },

  /** Are walls kept for the picture this plan shows now? */
  _rdWallsOk() {
    const w = this.work && this.work.reader && this.work.reader.walls, img = this.shadowRoot && this.shadowRoot.getElementById("planimg");
    // 0.16.1: walls kept before the clean walls (v 2) are made again (once, when the plan is opened in the Editor)
    return !!w && !!img && !!w.n && w.n.v === 2 && w.of === String(img.getAttribute("src") || "").split("/").pop().slice(-80);
  },

  /** The kept walls as a picture over the plan (the layer "Walls" in Mark rooms), made once per reading. */
  _rdWallsPic() {
    const W0 = this.work && this.work.reader && this.work.reader.walls;
    // 0.16.1 (John 15 Dec 14:57): the clean walls when kept, so the layer shows what the light stops at
    const w = W0 && W0.n && W0.n.v === 2 && W0.n.b && W0.n.b.d ? W0.n.b : W0;
    if (!w || !w.d) return "";
    if (this._wallsPic && this._wallsPic.d === w.d) return this._wallsPic.url;
    let url = "";
    try {
      const m = wlUnpack(w), cv = document.createElement("canvas");
      cv.width = w.w;
      cv.height = w.h;
      const cx = cv.getContext("2d"), im = cx.createImageData(w.w, w.h);
      for (let i = 0; i < m.length; i++) if (m[i]) { im.data[i * 4] = 3; im.data[i * 4 + 1] = 169; im.data[i * 4 + 2] = 244; im.data[i * 4 + 3] = 150; }
      cx.putImageData(im, 0, 0);
      url = cv.toDataURL("image/png");
    } catch (_e) { url = ""; }
    this._wallsPic = { d: w.d, url };
    return url;
  },

  /** 0.15.8: the rooms whose shape the reader marked as a guess and the user has not changed or looked at. */
  _rdUnsure() {
    const U = (this.work && this.work.reader && this.work.reader.unsure) || {};
    return Object.keys(U).filter((k) => this._rdAsRead(k));
  },

  /** 0.15.8: a room leaves the plan: its name and its shape together, one step to undo. The same for the × on the
   *  name, the list's menu and a name dragged onto the list. */
  _roomOff(id) {
    const s = this.s, pt = EPTS[id];
    Object.assign(s, { rmenu: null, dialog: null });
    if (s.roomHl === id) s.roomHl = null;
    if (s.shapeEdit === id) s.shapeEdit = null;
    this._change(() => {
      delete this.work.anchors[id];
      if (this.work.shapes) delete this.work.shapes[id];
    });
    this._toast(`${pt ? pt[0] : this._areaName(id)} removed from the plan`);
  },

  /** Done with the shape being adjusted (the Done button, or a tap on the plan outside every room). A shape the
   *  reader had marked as a guess counts as looked at. */
  /** 0.15.9: a room's shape is removed the same way from everywhere: at once, with Undo in the notice. */
  _shapeOff(id) {
    if (!id || !(this.work.shapes || {})[id]) return;
    if (this.s.shapeEdit === id) this.s.shapeEdit = null;
    this._change(() => delete this.work.shapes[id]);
    this._toast(`${this._areaName(id)}'s shape removed`);
  },

  _shapeDone() {
    const s = this.s, k = s.shapeEdit, U = this.work && this.work.reader && this.work.reader.unsure;
    Object.assign(s, { shapeEdit: null, roomHl: null });
    if (k && U && U[k]) this._change(() => delete this.work.reader.unsure[k]);
    else this._render();
  },
});
