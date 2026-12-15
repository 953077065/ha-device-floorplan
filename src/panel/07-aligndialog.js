Object.assign(DeviceFloorplanPanel.prototype, {

  /** "Align with …": the reference floor faintly underneath, this floor's picture on top, drag it into place. */
  _alignDialog(plan) {
    const fe = plan.frame_eff || {};
    const b = fe.box;
    if (!b) return null;
    const x1 = b.x - (fe.l * b.w) / 100;
    const x2 = b.x + b.w + (fe.r * b.w) / 100;
    const y1 = b.y - (fe.t * b.h) / 100;
    const y2 = b.y + b.h + (fe.b * b.h) / 100;
    // The stage leaves room to move the picture around.
    const padX = (x2 - x1) * 0.15;
    const padY = (y2 - y1) * 0.15;
    const d = { type: "align", plan: plan.id, ref: fe.ref, x: b.x, y: b.y, w: b.w, h: b.h, vis: !!(plan.align && plan.align.fit === "visual"), o: { x1: x1 - padX, x2: x2 + padX, y1: y1 - padY, y2: y2 + padY }, aspect: fe.aspect * ((x2 - x1 + 2 * padX) / (x2 - x1)) / ((y2 - y1 + 2 * padY) / (y2 - y1)) };
    // Measured floors get the property's Adjust scale (same panel, same answers).
    const ref = this.plans.find((x) => x.id === fe.ref);
    if (ref && plan.width && ref.width && this._mpp(plan) && this._mpp(ref)) {
      const nat = this._alNat(plan, ref);
      const eye = d.vis && Math.abs(b.w / nat.w - 1) >= 0.0005;
      Object.assign(d, { measured: true, w0: nat.w, h0: nat.h, k: eye ? b.w / nat.w : 1, fit: eye ? "eye" : null, scaleOpen: !!eye, floorsFix: null, measureOther: false });
      d.scaleSnap = { k: d.k, fit: d.fit, floorsFix: null };
    }
    return d;
  },

  _alignHtml(d, wrap) {
    const p = this.plans.find((x) => x.id === d.plan);
    const ref = this.plans.find((x) => x.id === d.ref);
    if (!p || !ref) return "";
    const W = d.o.x2 - d.o.x1;
    const H = d.o.y2 - d.o.y1;
    const rect = (x, y, w, h) => `left:${((x - d.o.x1) / W) * 100}%;top:${((y - d.o.y1) / H) * 100}%;width:${(w / W) * 100}%;height:${(h / H) * 100}%`;
    // 0.14.9.15: the one dialog shell: header, status, limited preview, real buttons, Cancel / Save.
    const tipTxt = `${ref.name} is shown faintly underneath. Drag ${p.name} until the stairs or the outer walls sit on top of each other. ${this._measuredPlan(p) && this._measuredPlan(ref) ? "Both floors are measured, so one metre is equally long on both." : "Measure both floors to match their scale exactly."}`;
    const aligned = !!(p.align && "x" in p.align);
    const split = d.measured && d.scaleOpen;
    const handles = split ? ["tl", "tr", "bl", "br"].map((c) => `<i class="sch ${c}" data-sch="1"></i>`).join("") : "";
    const nm = (id) => (this.plans.find((x) => x.id === id) || {}).name || "";
    const why = this._propScaleWhy(d);
    const tb = (q, icon, label, title) => `<button class="btn" data-act="alturn" data-q="${q}" ${this.s.turning ? "disabled" : ""} title="${title}"><ha-icon icon="${icon}"></ha-icon>${label}</button>`;
    return wrap(`<div class="inchd"><span class="asi big"><ha-icon icon="mdi:layers-triple-outline"></ha-icon></span><span class="ast"><h2>Align ${esc(p.name)}</h2><small>Line up with ${esc(ref.name)} · drag until the stairs or outer walls match</small></span>${this._tip("align", ["Align floors", tipTxt])}<button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      <div class="shstat">${aligned ? this._stat("ok", `Aligned with ${ref.name}`) : this._stat("warn", "Not aligned yet (centred)")}</div>
      ${split ? '<div class="alsplit"><div class="alleft">' : ""}
      <div class="frstage alstage" id="alstage" style="--ar:${d.aspect}">
        <img class="alref" src="${esc(this._imgSrc(ref) || "")}" alt="" style="${rect(0, 0, 100, 100)}" draggable="false">
        <div class="alimgw" data-alimg="1" style="${rect(d.x, d.y, d.w, d.h)}"><img class="alimg" src="${esc(this._imgSrc(p) || "")}" alt="" draggable="false">${handles}</div>
      </div>
      <div class="stcard alctl">${this._scaleSizeRow(d)}
      <div class="alrow"><small class="fhelp">Drag the picture · arrow keys move it a little</small><span style="flex:1"></span>${tb(3, "mdi:rotate-left-variant", "90°", "Turn this floor a quarter to the left, with everything placed on it")}${tb(1, "mdi:rotate-right-variant", "90°", "Turn this floor a quarter to the right, with everything placed on it")}<button class="btn" data-act="alcentre" title="Back to the middle of ${esc(ref.name)}"><ha-icon icon="mdi:restore"></ha-icon>Reset to centre</button></div></div>
      ${split ? `</div>${this._propScaleHtml(d, nm)}</div>` : ""}
      <div class="acts">${why ? `<span class="alhint">${esc(why)}</span>` : ""}<button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="alsave" ${why ? `disabled title="${esc(why)}"` : ""}>Save</button></div>`, split ? 1040 : 820);
  },

  /** A floor's natural size on the reference (% of it), as the backend's floor_box
   * without a size set by eye: from the metres when both are measured, else fitted, keeping the picture's shape. */
  _alNat(p, ref) {
    const mp = this._mpp(p);
    const mr = this._mpp(ref);
    const ar = (p.height / p.width) * (ref.width / ref.height);
    if (mp && mr) {
      const w = (p.width * mp) / (ref.width * mr) * 100;
      return { w, h: w * ar };
    }
    const af = p.width / p.height;
    const an = ref.width / ref.height;
    return af > an ? { w: 100, h: (100 * an) / af } : { w: (100 * af) / an, h: 100 };
  },

  // -------------------------------------------------------------- 0.15 Property: metres per pixel (wizard line-up)
  /** Metres per image pixel (horizontal measurement first), or null when the plan isn't measured. */
  _mpp(p) {
    if (!p || !p.width || !p.height) return null;
    const refs = p.refs || [];
    const r = refs.find((x) => x.dir !== "v") || refs[0];
    if (!r) return null;
    const px = Math.hypot(((r.bx - r.ax) * p.width) / 100, ((r.by - r.ay) * p.height) / 100);
    return px > 0 && r.length > 0 ? r.length / px : null;
  },

  // -------------------------------------------------------------- 0.10: robot vacuums
  _rbVacuums() {
    // A robot is a vacuum or a lawn mower.
    return Object.keys((this._hass && this._hass.states) || {}).filter((e) => e.startsWith("vacuum.") || e.startsWith("lawn_mower.")).sort();
  },

  /** The frequency tab's name follows the plan's robots. */
  _rbPaceName(p) {
    const rb = Object.keys((p && p.robots) || {});
    const m = rb.filter((e) => e.startsWith("lawn_mower.")).length;
    if (!m) return "Cleaning frequency";
    return m === rb.length ? "Mowing frequency" : "Cleaning &amp; mowing frequency";
  },

  /** A robot's icon: the Editor's own for each kind. */
  _rbIcon(eid) {
    return String(eid).startsWith("lawn_mower.") ? "mdi:robot-mower" : "mdi:robot-vacuum";
  },

  /** Map entities: anything reporting a robot position or map calibration; the robot's own first. */
  _rbSources(eid) {
    const obj = String(eid || "").split(".")[1] || "";
    // The robot's own device first (Valetudo's map sensor sits there), then by name.
    const ents = this._hass.entities || {};
    const dev = (e) => (ents[e] || {}).device_id;
    // #20: also the robot's own map picture (Ecovacs: an SVG with the robot, charger and trace in it).
    const ownPic = (st) => /^image\./.test(st.entity_id) && !!dev(eid) && dev(st.entity_id) === dev(eid);
    const list = Object.values(this._hass.states).filter((st) => (/^(camera|image|sensor|vacuum|lawn_mower)\./.test(st.entity_id) && st.attributes && (st.attributes.vacuum_position || st.attributes.robot_position || st.attributes.calibration_points)) || ownPic(st)).map((st) => st.entity_id);
    const mine = (e) => Number(!!dev(eid) && dev(e) === dev(eid));
    return list.sort((a, b) => mine(b) - mine(a) || Number(b.includes(obj)) - Number(a.includes(obj)) || a.localeCompare(b));
  },

  /** Opacity of the robot's map picture in the dialog (%), saved with the robot: map pictures can be full colour. */
  _rbPicOp(d) {
    return Math.max(0, Math.min(100, Number((d || this.s.dialog || {}).op ?? 40)));
  },

  /** How often rooms should be cleaned (plan-wide, per room): rooms turn amber in Cleaning when due, and the plan sensor lists them. */
  _rbPaceHtml(d) {
    // 0.14.9.10: its own tab; plan-wide (all robots); rooms with their icon; "Use floor default (…)".
    const w = this.work || {};
    const hidden = new Set(w.hidden_rooms || []);
    const rooms = Object.keys(w.shapes || {}).filter((a) => !hidden.has(a) && (w.shapes[a] || []).length >= 3);
    const opts = [1, 2, 3, 4, 5, 7, 10, 14, 21, 30];
    const every = (n) => (Number(n) === 0 ? "never due" : `every ${Number(n) === 1 ? "day" : `${n} days`}`);
    const sel = (id, v, withDef) => `<select data-rbpace="${esc(id)}">${withDef ? `<option value="" ${v == null ? "selected" : ""}>Use floor default (${d.paceDef != null ? every(d.paceDef) : "not set"})</option>` : ""}${opts.map((n) => `<option value="${n}" ${Number(v) === n ? "selected" : ""}>Every ${n === 1 ? "day" : `${n} days`}</option>`).join("")}<option value="0" ${v != null && Number(v) === 0 ? "selected" : ""}>Never due</option></select>`;
    const icon = (a) => (this.areaById.get(a) || {}).icon || "mdi:texture-box";
    return `<div class="rbpace2"><p class="fhelp">For every robot on this ${(this._plan() || {}).kind === "view" ? "plan" : "floor"}: a room turns amber in the card's Cleaning view when it is due.</p>
      <div class="rbprow def"><span class="rbpn"><ha-icon icon="mdi:home-outline"></ha-icon>Floor default</span>${sel("*", d.paceDef, false)}</div>
      ${rooms.map((a) => `<div class="rbprow"><span class="rbpn"><ha-icon icon="${esc(icon(a))}" style="color:${this._roomCol(a)}"></ha-icon>${esc(this._areaName(a))}</span>${sel(a, d.pace[a], true)}</div>`).join("")}
      ${rooms.length ? "" : `<p class="fhelp">Draw the room shapes in Mark rooms to set a frequency per room.</p>`}</div>`;
  },

  _rbRatio() {
    const p = this._plan();
    return p && p.width && p.height ? p.width / p.height : 1.6;
  },

  _rbData(d) {
    // #20: a map read in the background (SVG picture): picture and drawing again once it is in.
    this._rbRe = this._rbRe || (() => {
      const dd = this.s.dialog;
      if (!dd || dd.type !== "robot") return;
      if (!dd.picW) this._rbPic(dd);
      if (!dd.m) {
        this._rbAuto(dd);
        this._render();
        return;
      }
      const draw = this.shadowRoot && this.shadowRoot.getElementById("rbdraw");
      if (draw) draw.innerHTML = this._rbDraw(dd, this._rbData(dd));
    });
    return window.__dfcRobot.read(this._hass, d.eid, { source: d.source }, this._rbRe);
  },

  _rbName(e) {
    return ((this._hass.states[e] || {}).attributes || {}).friendly_name || e;
  },

  /** The dialog for one robot on this plan (eid), or for choosing one (no eid: nothing is picked for the user). */
  _robotDialog(plan, eid) {
    eid = eid || Object.keys(plan.robots || {})[0] || null;
    const cfg = (eid && (plan.robots || {})[eid]) || {};
    const d = { type: "robot", plan: plan.id, eid, source: cfg.source || (eid ? this._rbSources(eid)[0] : "") || "", m: cfg.m ? [...cfg.m] : null, seg: null, msg: cfg.m ? "" : eid ? "Reading the robot…" : "", op: Number.isFinite(cfg.op) ? cfg.op : 40, pace: { ...(plan.pace || {}) }, paceDef: plan.pace_default ?? 7 };
    if (!eid) return d;
    this._rbPic(d);
    const done = () => {
      if (this.s.dialog !== d) return;
      if (!d.m) this._rbAuto(d);
      this._render();
    };
    // HA 2026.3+: the robot's rooms mapped to areas ("Map vacuum segments to areas") make auto-align exact.
    this._hass.callWS({ type: "config/entity_registry/get", entity_id: eid }).then((e) => {
      const map = (((e && e.options) || {}).vacuum || {}).area_mapping || {};
      const seg = {};
      for (const [area, segs] of Object.entries(map)) for (const sg of segs || []) seg[String(sg)] = area;
      d.seg = Object.keys(seg).length ? seg : null;
      done();
    }).catch(done);
    return d;
  },

  /** The map picture under the rooms, when the map entity has one with calibration points. */
  _rbPic(d) {
    d.picW = 0;
    const data = this._rbData(d);
    if (!data.pic || data.calib.length < 3) return;
    const im = new Image();
    im.onload = () => {
      // #20: an SVG map's size is its frame (viewBox): its calibration points are in those units.
      [d.picW, d.picH] = data.svg ? [data.svg[2], data.svg[3]] : [im.naturalWidth, im.naturalHeight];
      // A first guess without rooms: fit the whole map (picture included) into the plan.
      if (d.guess && !this._rbData(d).rooms.length) this._rbFit(d);
      d.guess = false;
      const draw = this.s.dialog === d && this.shadowRoot.getElementById("rbdraw");
      if (draw) draw.innerHTML = this._rbDraw(d, this._rbData(d));
    };
    im.src = data.pic;
  },

  /** Where a room is on this plan: the middle of the box around its shape (robots report rooms as boxes too), else its name. */
  _rbPlanPt(area) {
    const sh = ((this.work || {}).shapes || {})[area];
    if (sh && sh.length >= 3) {
      const xs = sh.map((q) => q[0]);
      const ys = sh.map((q) => q[1]);
      return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    }
    const an = ((this.work || {}).anchors || {})[area];
    return an ? { x: an.x, y: an.y } : null;
  },

  /** Auto-align: the robot's rooms matched to this plan's rooms (HA's room mapping, else names), best fit.
   *  With 4+ rooms a plan drawn a bit squeezed is detected and allowed for. */
  _rbAuto(d) {
    const R = window.__dfcRobot;
    const data = this._rbData(d);
    const ratio = this._rbRatio();
    const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9α-ω]/g, "");
    const nameOf = (a) => (this.areaById.get(a) || {}).name || a;
    const areas = [...new Set([...Object.keys((this.work || {}).anchors || {}), ...Object.keys((this.work || {}).shapes || {})])];
    const pairs = [];
    const used = new Set();
    for (const r of data.rooms) {
      let area = d.seg && d.seg[r.id];
      const n = norm(r.name);
      if (!area && n) area = areas.find((a) => norm(nameOf(a)) === n) || (n.length >= 4 ? areas.find((a) => { const m = norm(nameOf(a)); return m.length >= 4 && (m.includes(n) || n.includes(m)); }) : null);
      if (!area || used.has(area) || !areas.includes(area)) continue;
      const pp = this._rbPlanPt(area);
      if (!pp) continue;
      used.add(area);
      pairs.push({ r: { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }, p: pp, name: nameOf(area) });
    }
    const fit = R.fit2(pairs, ratio);
    if (fit) {
      d.m = fit.m;
      const k = fit.sx / fit.sy;
      const sq = Math.abs(k - 1) > 0.015 ? ` Your plan is drawn ${Math.round(Math.abs(1 - k) * 100)}% ${k < 1 ? "narrower" : "wider"} than the robot measures it: allowed for.` : "";
      d.msg = `Matched ${pairs.length} rooms (${pairs.map((q) => q.name).join(", ")}).${sq} Check it, then fine-tune by hand if needed.`;
      return;
    }
    if (!d.m) {
      d.m = this._rbBox(data, ratio);
      d.guess = !d.picW;
      if (d.m && d.picW && !data.rooms.length) this._rbFit(d);
    }
    if (!d.m) d.msg = "No position or rooms from this map entity yet. Choose another map, or wait until the robot reports one.";
    else if (!data.rooms.length) d.msg = "This map has no rooms: drag it into place, then stretch and turn it.";
    else d.msg = `Couldn't match enough rooms (${pairs.length} found, 2 needed). ${d.seg ? "" : "Map the robot's rooms to areas in its settings (Map vacuum segments to areas), or "}line it up by hand.`;
  },

  /** First guess without matches: everything the robot knows, fitted into the plan. */
  /** Everything of the robot's map, in robot units: rooms, path, dock, robot and the map picture's corners. */
  _rbPts(d, data) {
    return [...data.rooms.flatMap((r) => [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }]), data.dock, data.pos, ...data.lines.flat(), ...this._rbPicPts(d, data)].filter(Boolean);
  },

  /** The map picture's corners in robot units (calibration points: robot units → picture px, inverted). */
  _rbPicPts(d, data) {
    if (!d || !d.picW || data.calib.length < 3) return [];
    const [q1, q2, q3] = data.calib;
    const det = (q2.r.x - q1.r.x) * (q3.r.y - q1.r.y) - (q3.r.x - q1.r.x) * (q2.r.y - q1.r.y);
    if (Math.abs(det) < 1e-9) return [];
    const solve = (k) => {
      const b2 = q2.p[k] - q1.p[k];
      const b3 = q3.p[k] - q1.p[k];
      const a = (b2 * (q3.r.y - q1.r.y) - b3 * (q2.r.y - q1.r.y)) / det;
      const b = ((q2.r.x - q1.r.x) * b3 - (q3.r.x - q1.r.x) * b2) / det;
      return [a, b, q1.p[k] - a * q1.r.x - b * q1.r.y];
    };
    const [a, b, c] = solve("x");
    const [e, f, g] = solve("y");
    const id = a * f - b * e;
    if (Math.abs(id) < 1e-12) return [];
    const inv = (u, v) => ({ x: (f * (u - c) - b * (v - g)) / id, y: (a * (v - g) - e * (u - c)) / id });
    return [inv(0, 0), inv(d.picW, 0), inv(d.picW, d.picH), inv(0, d.picH)];
  },

  /** Fit the robot's map into the plan as it is turned now (uniform size, centred): when it is far too big or small. */
  _rbFit(d) {
    const f = this._rbFrame(d, this._rbData(d));
    if (!f || !d.m) return;
    const w = f.x1 - f.x0;
    const h = f.y1 - f.y0;
    if (!(w > 0 || h > 0)) return;
    const k = Math.min(w > 0 ? 90 / w : Infinity, h > 0 ? 90 / h : Infinity);
    const cx = (f.x0 + f.x1) / 2;
    const cy = (f.y0 + f.y1) / 2;
    const m = d.m;
    d.m = [m[0] * k, m[1] * k, (m[2] - cx) * k + 50, m[3] * k, m[4] * k, (m[5] - cy) * k + 50];
  },

  _rbBox(data, ratio) {
    const pts = [...data.rooms.flatMap((r) => [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }]), data.dock, data.pos, ...data.lines.flat()].filter(Boolean);
    if (!pts.length) return null;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Not turned; y counts upwards on most robot maps, unless its picture says otherwise (Valetudo: downwards).
    const c = data.calib;
    const fy = c.length >= 2 && Math.abs(c[1].r.y - c[0].r.y) + Math.abs(c[2] ? c[2].r.y - c[0].r.y : 0) > 0 ? (Math.sign(((c[2] || c[1]).p.y - c[0].p.y) * ((c[2] || c[1]).r.y - c[0].r.y)) || -1) : -1;
    const k = x1 - x0 < 1e-6 && y1 - y0 < 1e-6 ? 0.01 : Math.min(x1 - x0 > 1e-6 ? 80 / (x1 - x0) : Infinity, y1 - y0 > 1e-6 ? 80 / ((y1 - y0) * ratio) : Infinity);
    const ky = fy * k * ratio;
    return [k, 0, 50 - (k * (x0 + x1)) / 2, 0, ky, 50 - (ky * (y0 + y1)) / 2];
  },

  /** The robot's map as drawn now: the box around it on the plan (in %), for the handles. */
  _rbFrame(d, data) {
    const all = this._rbPts(d, data);
    if (!all.length || !d.m) return null;
    const q = all.map((p) => window.__dfcRobot.apply(d.m, p));
    const xs = q.map((p) => p.x);
    const ys = q.map((p) => p.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  },

  /** Turn or mirror the robot's map around its middle (in real proportions, not % of the image). */
  _rbOp(d, op, val) {
    if (!d.m) return;
    if (op === "fit") return this._rbFit(d);
    const ratio = this._rbRatio();
    const f = this._rbFrame(d, this._rbData(d)) || { x0: 50, y0: 50, x1: 50, y1: 50 };
    const c = [((f.x0 + f.x1) / 2) * ratio, (f.y0 + f.y1) / 2];
    const M = [d.m[0] * ratio, d.m[1] * ratio, d.m[2] * ratio, d.m[3], d.m[4], d.m[5]];
    const t = (val * Math.PI) / 180;
    const L = op === "rot" ? [Math.cos(t), -Math.sin(t), Math.sin(t), Math.cos(t)] : [-1, 0, 0, 1];
    const ap = (u, v) => [L[0] * u + L[1] * v, L[2] * u + L[3] * v];
    const [a0, a3] = ap(M[0], M[3]);
    const [a1, a4] = ap(M[1], M[4]);
    const [tx, ty] = ap(M[2] - c[0], M[5] - c[1]);
    d.m = [a0 / ratio, a1 / ratio, (tx + c[0]) / ratio, a3, a4, ty + c[1]];
  },

  /** Rooms, path, dock and robot of the map, drawn over the plan with the current fit, plus the frame's handles. */
  _rbDraw(d, data) {
    if (!d.m) return "";
    const A = (p) => window.__dfcRobot.apply(d.m, p);
    const f = (v) => v.toFixed(2);
    let img = "";
    if (d.picW && data.calib.length >= 3) {
      // Picture px → robot units (inverse of the calibration), then robot → plan %.
      const [q1, q2, q3] = data.calib;
      const det = (q2.r.x - q1.r.x) * (q3.r.y - q1.r.y) - (q3.r.x - q1.r.x) * (q2.r.y - q1.r.y);
      const solve = (k) => {
        const b2 = q2.p[k] - q1.p[k];
        const b3 = q3.p[k] - q1.p[k];
        const a = (b2 * (q3.r.y - q1.r.y) - b3 * (q2.r.y - q1.r.y)) / det;
        const b = ((q2.r.x - q1.r.x) * b3 - (q3.r.x - q1.r.x) * b2) / det;
        return [a, b, q1.p[k] - a * q1.r.x - b * q1.r.y];
      };
      if (Math.abs(det) > 1e-9) {
        const [c0, c1, c2] = solve("x");
        const [c3, c4, c5] = solve("y");
        const id = c0 * c4 - c1 * c3;
        if (Math.abs(id) > 1e-12) {
          const i0 = c4 / id;
          const i1 = -c1 / id;
          const i3 = -c3 / id;
          const i4 = c0 / id;
          const i2 = -(i0 * c2 + i1 * c5);
          const i5 = -(i3 * c2 + i4 * c5);
          const m = d.m;
          const T = [m[0] * i0 + m[1] * i3, m[0] * i1 + m[1] * i4, m[0] * i2 + m[1] * i5 + m[2], m[3] * i0 + m[4] * i3, m[3] * i1 + m[4] * i4, m[3] * i2 + m[4] * i5 + m[5]];
          img = `<image href="${esc(data.pic)}" width="${d.picW}" height="${d.picH}" preserveAspectRatio="none" opacity="${this._rbPicOp(d) / 100}" transform="matrix(${T[0]} ${T[3]} ${T[1]} ${T[4]} ${T[2]} ${T[5]})"></image>`;
        }
      }
    }
    let svg = "";
    let html = "";
    for (const r of data.rooms) {
      const c = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].map(([x, y]) => A({ x, y }));
      svg += `<polygon points="${c.map((q) => `${f(q.x)},${f(q.y)}`).join(" ")}"></polygon>`;
      const m = A({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
      // The robot's room number too: it is what "Map vacuum segments to areas" lists.
      const nm = r.name && r.name !== r.id ? `${r.name} · ${r.id}` : `Room ${r.id}`;
      html += `<span class="rbname" style="left:${f(m.x)}%;top:${f(m.y)}%">${esc(nm)}</span>`;
    }
    for (const line of data.lines) {
      const step = Math.max(1, Math.ceil(line.length / 800));
      svg += `<polyline points="${line.filter((_p, i) => i % step === 0).map(A).map((q) => `${f(q.x)},${f(q.y)}`).join(" ")}"></polyline>`;
    }
    if (data.dock) {
      const q = A(data.dock);
      html += `<span class="rbdot dock" style="left:${f(q.x)}%;top:${f(q.y)}%" title="Dock">⚡</span>`;
    }
    if (data.pos) {
      const q = A(data.pos);
      html += `<span class="rbdot bot" style="left:${f(q.x)}%;top:${f(q.y)}%" title="Robot"></span>`;
    }
    const fr = this._rbFrame(d, data);
    if (fr) {
      const mx = (fr.x0 + fr.x1) / 2;
      const my = (fr.y0 + fr.y1) / 2;
      html += `<div class="rbframe" style="left:${f(fr.x0)}%;top:${f(fr.y0)}%;width:${f(fr.x1 - fr.x0)}%;height:${f(fr.y1 - fr.y0)}%"></div>`;
      const hs = { nw: [fr.x0, fr.y0], n: [mx, fr.y0], ne: [fr.x1, fr.y0], e: [fr.x1, my], se: [fr.x1, fr.y1], s: [mx, fr.y1], sw: [fr.x0, fr.y1], w: [fr.x0, my] };
      for (const [h, [x, y]] of Object.entries(hs)) html += `<i class="rbh ${h.length === 2 ? "c" : "e"}" data-h="${h}" style="left:${f(x)}%;top:${f(y)}%;cursor:${h}-resize" title="${h.length === 2 ? "Drag to resize" : "Drag to stretch or squeeze"}"></i>`;
    }
    return `<svg class="rbsvg" viewBox="0 0 100 100" preserveAspectRatio="none">${img}${svg}</svg>${html}`;
  },

  _robotHtml(d, wrap) {
    const p = this._plan();
    if (!p) return "";
    const robots = p.robots || {};
    const onPlan = Object.keys(robots);
    if (d.eid && !onPlan.includes(d.eid)) onPlan.push(d.eid);
    const others = this._rbVacuums().filter((e) => !onPlan.includes(e));
    // 0.14.9.14: the editor's one look: robot chips with the status style, Add as a button.
    const chips = onPlan.map((e) => `<button class="rbchip ${e === d.eid ? "on" : ""}" data-act="rbpick" data-eid="${esc(e)}"><ha-icon icon="${this._rbIcon(e)}"></ha-icon><span>${esc(this._rbName(e))}${robots[e] && robots[e].m ? this._stat("ok", "Aligned") : this._stat("warn", "Not aligned")}</span></button>`).join("");
    const add = others.length ? `<span class="rbaddw"><button class="btn" data-act="rbaddtog" aria-expanded="${!!d.addOpen}"><ha-icon icon="mdi:plus"></ha-icon>Add robot</button>${d.addOpen ? `<span class="rbaddl" role="menu">${others.map((e) => `<button class="asrow" role="menuitem" data-act="rbaddpick" data-eid="${esc(e)}"><span class="asi"><ha-icon icon="${this._rbIcon(e)}"></ha-icon></span><span class="ast"><b>${esc(this._rbName(e))}</b></span></button>`).join("")}</span>` : ""}</span>` : "";
    const tipTxt = "Robot vacuums and robot lawn mowers. The card shows each robot where it really is while it cleans or mows, with its path. This needs an integration that reports the robot's position on its own map: for vacuums Xiaomi Cloud Map Extractor, Dreame Vacuum, Roborock Custom Map, Valetudo (MQTT), AnyVac, Ecovacs (Home Assistant's own integration: its map picture)…; for a mower, any integration that does the same. A mower that only reports GPS (latitude and longitude) can't be lined up here yet: that comes with a map as the site plan's background. Auto-align lines the robot's map up when its rooms or areas match yours. By hand: drag the map into place, drag the sides of its frame to stretch or squeeze it, drag a corner to resize it, and use the buttons to turn or mirror it.";
    const tab = this.s.rbTab === "pace" && d.eid ? "pace" : "align";
    const head = `<div class="inchd"><span class="asi big"><ha-icon icon="mdi:robot-outline"></ha-icon></span><span class="ast"><h2>Robots</h2><small>${esc(p.name)} · Cleaning overlay</small></span>${this._tip("robot", ["Robots", tipTxt])}<button class="small" data-act="closedlg" aria-label="Close">✕</button></div>`;
    const bar = `<div class="rbbar">${chips}${add}</div>`;
    if (!d.eid) {
      const none = this._rbVacuums().length ? "No robot on this plan yet. Add one to line its map up with your plan." : "There is no robot vacuum or lawn mower in Home Assistant.";
      return wrap(`${head}${bar}<p class="rbempty">${onPlan.length ? "Choose a robot above." : none}</p><div class="acts"><button class="btn" data-act="closedlg">Close</button></div>`, 880);
    }
    const tabs = `<div class="steps rbtabs" role="tablist"><button role="tab" class="step ${tab === "align" ? "on" : ""}" aria-selected="${tab === "align"}" data-act="rbtab" data-v="align">Map alignment</button><button role="tab" class="step ${tab === "pace" ? "on" : ""}" aria-selected="${tab === "pace"}" data-act="rbtab" data-v="pace">${this._rbPaceName(p)}</button></div>`;
    const foot = `<div class="acts">${robots[d.eid] ? `<button class="btn danger" data-act="rbdel" style="margin-right:auto">Remove from the plan</button>` : ""}<button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="rbsave">Save</button></div>`;
    if (tab === "pace") return wrap(`${head}${tabs}${this._rbPaceHtml(d)}${foot}`, 880);
    const data = this._rbData(d);
    const srcs = this._rbSources(d.eid);
    if (d.source && !srcs.includes(d.source)) srcs.unshift(d.source);
    const btn = (op, v, label, title) => `<button class="btn" data-act="rbop" data-op="${op}" data-v="${v}" title="${title}" ${d.m ? "" : "disabled"}>${label}</button>`;
    const aligned = !!(robots[d.eid] && robots[d.eid].m);
    // RB-2 (River84): moved by hand and not saved yet: say so, instead of "Not aligned" while the user lines it up
    const unsaved = !!d.hand && !!d.m && JSON.stringify(d.m) !== JSON.stringify((robots[d.eid] || {}).m || null);
    return wrap(`${head}${tabs}${bar}
      <div class="rbrow"><label class="f">Robot map entity<select id="rbsrc">${srcs.length ? srcs.map((e) => `<option value="${esc(e)}" ${e === d.source ? "selected" : ""}>${esc(this._rbName(e))}</option>`).join("") : `<option value="">No map entity found</option>`}</select></label></div>
      <div class="shstat">${unsaved ? this._stat("tp", "Lined up: Save to keep it") : aligned ? this._stat("ok", "Map aligned with the floorplan") : this._stat("warn", "Not aligned yet: Auto-align, or line it up by hand")}</div>
      <div class="frstage rbstage" id="rbstage" style="--ar:${this._rbRatio()}"><img src="${esc(this._imgSrc(p) || "")}" alt="" style="left:0;top:0;width:100%;height:100%" draggable="false"><div id="rbdraw">${this._rbDraw(d, data)}</div></div>
      ${d.msg ? `<div class="frvals"><span>${esc(d.msg)}</span></div>` : ""}
      ${!d.source ? `<p class="rbp">No map: the robot can still be saved. Place it on the plan in the Editor; the card shows it there, and its rooms count as cleaned when you start them from the card (vacuum.clean_area).</p>` : !data.dock ? `<p class="rbp">The map shows no dock: place the robot on the plan in the Editor, and that spot is its dock.</p>` : ""}
      <div class="rbmain"><button class="btn primary" data-act="rbauto" ${data.rooms.length ? "" : 'disabled title="The robot reports no rooms"'}><ha-icon icon="mdi:auto-fix"></ha-icon>Auto-align from rooms</button>${btn("fit", 0, '<ha-icon icon="mdi:fit-to-screen-outline"></ha-icon>Fit to plan', "Make the whole map fit inside your plan")}</div>
      <div class="aisec"><button class="aisech" data-act="aisec" data-k="manual" aria-expanded="${!!d.manual}"><ha-icon icon="mdi:tune-variant"></ha-icon><span class="ast"><b>Manual alignment</b><small>Turn, nudge or mirror the robot's map · drag it on the plan</small></span><span class="${d.manual ? "flip" : ""}" style="display:flex">${SVG.down}</span></button>
        ${d.manual ? `<div class="aisecb"><div class="rbtools">${btn("rot", -90, '<ha-icon icon="mdi:rotate-left-variant"></ha-icon>90°', "Turn left")}${btn("rot", -1, '<ha-icon icon="mdi:rotate-left-variant"></ha-icon>1°', "Turn a little left")}${btn("rot", 1, '<ha-icon icon="mdi:rotate-right-variant"></ha-icon>1°', "Turn a little right")}${btn("rot", 90, '<ha-icon icon="mdi:rotate-right-variant"></ha-icon>90°', "Turn right")}${btn("flip", 0, '<ha-icon icon="mdi:flip-horizontal"></ha-icon>Mirror', "Mirror")}</div>
        ${data.pic && data.calib.length >= 3 ? `<label class="rbpic2"><span>Map overlay opacity</span><input type="range" id="rbpicop" min="0" max="100" step="5" value="${this._rbPicOp(d)}"></label>` : ""}</div>` : ""}</div>
      <div class="fnote safe"><ha-icon icon="mdi:shield-check-outline"></ha-icon>The robot's original map is never modified.</div>
      ${foot}`, 880);
  },

  /** 0.8.2: "Frame the plan" (after a new image, or from the plan's ⋮ menu). Values are % of the image per side:
   *  + space around the plan, − trimmed margin. The image sits in the middle 60 % of the stage. */
  _frameDialog(plan) {
    const f = plan.frame || {};
    const v = (k) => Number(f[k]) || 0;
    return { type: "frame", t: v("t"), r: v("r"), b: v("b"), l: v("l"), linked: v("t") === v("r") && v("r") === v("b") && v("b") === v("l") };
  },

  _frameGeom(d) {
    const k = 0.6;
    return { x1: 20 - d.l * k, x2: 80 + d.r * k, y1: 20 - d.t * k, y2: 80 + d.b * k };
  },

  _frameHtml(d, wrap) {
    // 0.14.9.10: values on the frame, number fields + a small diagram, the reassurance visible.
    const p = this._plan();
    const ratio = p && p.width && p.height ? p.width / p.height : 1.6;
    const g = this._frameGeom(d);
    const v = (k) => `${d[k] > 0 ? "+" : ""}${Math.round(d[k])} %`;
    const lab = (k, st) => `<span class="frlab" data-frlab="${k}" style="${st}">${v(k)}</span>`;
    const inp = (k, name) => `<label class="f">${name} (%)<input type="number" data-frin="${k}" value="${Math.round(d[k])}" min="-45" max="33" step="1"></label>`;
    return wrap(`<div class="inchd"><span class="asi big"><ha-icon icon="mdi:crop-free"></ha-icon></span><span class="ast"><h2>${p && p.kind === "floor" ? "Frame the house" : "Frame the plan"}</h2><small>Space around the plan on the dashboard cards</small></span>${this._tip("frame", ["Frame the plan", "Drag the dashed lines: outwards adds space around the plan (room for labels and buttons), inwards trims empty margin. Every dashboard card uses this frame unless it sets its own."])}<button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      <div class="frstage" id="frstage" style="--ar:${ratio}">
        <img src="${esc(this._imgSrc(p) || "")}" alt="" style="left:20%;top:20%;width:60%;height:60%" draggable="false">
        <div class="frbox" style="left:${g.x1}%;top:${g.y1}%;width:${g.x2 - g.x1}%;height:${g.y2 - g.y1}%"></div>
        <div class="frl v" data-frl="l" style="left:${g.x1}%" title="Left"></div><div class="frl v" data-frl="r" style="left:${g.x2}%" title="Right"></div>
        <div class="frl h" data-frl="t" style="top:${g.y1}%" title="Top"></div><div class="frl h" data-frl="b" style="top:${g.y2}%" title="Bottom"></div>
        ${lab("t", `left:50%;top:${g.y1}%`)}${lab("b", `left:50%;top:${g.y2}%`)}${lab("l", `left:${g.x1}%;top:50%`)}${lab("r", `left:${g.x2}%;top:50%`)}
      </div>
      <div class="fsec"><div class="fsh"><ha-icon icon="mdi:crop-free"></ha-icon><b>Canvas margins</b><span style="flex:1"></span><button class="link" data-act="frreset">Reset</button></div>
        <div class="frgrid"><div class="frins">${inp("t", "Top")}${inp("r", "Right")}${inp("b", "Bottom")}${inp("l", "Left")}</div></div>
        <div class="frfoot"><label class="chk"><input type="checkbox" data-act="frlink" ${d.linked ? "checked" : ""}> Same on all four sides</label><small class="fhelp">+ adds space · − trims empty margin</small></div>
        <div class="fnote safe"><ha-icon icon="mdi:shield-check-outline"></ha-icon>Device and room positions remain unchanged.</div></div>
      <div class="acts"><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="frsave">Save frame</button></div>`, 760);
  },

  /** 0.14.9.10: show the frame values (lines, box, labels, fields) without a full redraw: while dragging and typing. */
  _frShow(d, skip = "") {
    const stage = this.shadowRoot.getElementById("frstage");
    if (!stage) return;
    const g = this._frameGeom(d);
    const q = (sel) => stage.querySelector(sel);
    q('[data-frl="l"]').style.left = `${g.x1}%`;
    q('[data-frl="r"]').style.left = `${g.x2}%`;
    q('[data-frl="t"]').style.top = `${g.y1}%`;
    q('[data-frl="b"]').style.top = `${g.y2}%`;
    Object.assign(q(".frbox").style, { left: `${g.x1}%`, top: `${g.y1}%`, width: `${g.x2 - g.x1}%`, height: `${g.y2 - g.y1}%` });
    const pos = { t: [50, g.y1], b: [50, g.y2], l: [g.x1, 50], r: [g.x2, 50] };
    for (const k of ["t", "r", "b", "l"]) {
      const lb = q(`[data-frlab="${k}"]`);
      if (lb) {
        Object.assign(lb.style, { left: `${pos[k][0]}%`, top: `${pos[k][1]}%` });
        lb.textContent = `${d[k] > 0 ? "+" : ""}${Math.round(d[k])} %`;
      }
      const inp = this.shadowRoot.querySelector(`[data-frin="${k}"]`);
      if (inp && k !== skip) inp.value = Math.round(d[k]);
    }
  },

  _frDown(e) {
    if (e.target.closest && e.target.closest(".dzctl")) return; // the zoom buttons are no drag
    const rs = e.target.closest && e.target.closest("#rbstage");
    if (rs && this.s.dialog && this.s.dialog.type === "robot" && this.s.dialog.m) {
      // 0.10: drag the robot's map over the plan; its frame's sides stretch / squeeze, its corners resize.
      e.preventDefault();
      e.stopImmediatePropagation();
      const d = this.s.dialog;
      const r = this._dzRect(rs);
      const draw = rs.querySelector("#rbdraw");
      const data = this._rbData(d);
      const h = (e.target.dataset && e.target.dataset.h) || "";
      const fr = this._rbFrame(d, data);
      const m0 = [...d.m];
      const [sx0, sy0] = [e.clientX, e.clientY];
      const move = (ev) => {
        if (this._dzPinch) return;
        const dx = ((ev.clientX - sx0) / r.width) * 100;
        const dy = ((ev.clientY - sy0) / r.height) * 100;
        if (!h || !fr) {
          d.m = [m0[0], m0[1], m0[2] + dx, m0[3], m0[4], m0[5] + dy];
          d.hand = true; // RB-2
        } else {
          let [ax, ay, fx, fy] = [0, 0, 1, 1];
          const w = fr.x1 - fr.x0 || 1;
          const hh = fr.y1 - fr.y0 || 1;
          if (h.includes("e")) [ax, fx] = [fr.x0, (w + dx) / w];
          if (h.includes("w")) [ax, fx] = [fr.x1, (w - dx) / w];
          if (h.includes("s")) [ay, fy] = [fr.y0, (hh + dy) / hh];
          if (h.includes("n")) [ay, fy] = [fr.y1, (hh - dy) / hh];
          if (h.length === 2) fx = fy = Math.abs(fx - 1) > Math.abs(fy - 1) ? fx : fy;
          fx = Math.max(0.05, fx);
          fy = Math.max(0.05, fy);
          d.m = [m0[0] * fx, m0[1] * fx, ax + (m0[2] - ax) * fx, m0[3] * fy, m0[4] * fy, ay + (m0[5] - ay) * fy];
          d.hand = true; // RB-2
        }
        draw.innerHTML = this._rbDraw(d, data);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const hs = e.target.closest && e.target.closest("#housestage");
    if (hs && this.s.dialog && (this.s.dialog.type === "prop" || this.s.dialog.type === "dupreg")) {
      // 0.15 Option 1: drag on the picture draws the house box; drag the box to move it (its turn stays).
      e.preventDefault();
      e.stopImmediatePropagation();
      const d = this.s.dialog;
      if (d.type === "prop") this._propRead(d);
      else if (this.shadowRoot.getElementById("prophname")) d.hname = this.shadowRoot.getElementById("prophname").value;
      const r = hs.getBoundingClientRect();
      const px = (ev) => [((ev.clientX - r.left) / r.width) * 100, ((ev.clientY - r.top) / r.height) * 100];
      const [x0, y0] = px(e);
      const onBox = e.target.closest("[data-houserect]");
      const hhd = e.target.closest("[data-hhd]"); // A side or corner handle
      if (d.type === "prop") Object.assign(d, { hpad: 0, hw0: null, hh0: null }); // the box drawn is the new base
      const hx0 = d.hx;
      const hy0 = d.hy;
      const st0 = d.type === "prop" && this.plans.find((p) => p.id === d.site);
      const W = (st0 && st0.width) || r.width;
      const H = (st0 && st0.height) || r.height;
      const g0 = { x: (d.hx / 100) * W, y: (d.hy / 100) * H, hw: (d.hw / 200) * W, hh: (d.hh / 200) * H, a: ((d.ha || 0) * Math.PI) / 180 };
      const move = (ev) => {
        const [x, y] = px(ev);
        if (hhd) {
          // In the box's own (turned) frame: the dragged side moves, the opposite side stays.
          const c = hhd.dataset.hhd;
          const sx = c.includes("l") ? -1 : c.includes("r") ? 1 : 0;
          const sy = c.includes("t") ? -1 : c.includes("b") ? 1 : 0;
          const dx = (x / 100) * W - g0.x;
          const dy = (y / 100) * H - g0.y;
          const lx = dx * Math.cos(g0.a) + dy * Math.sin(g0.a);
          const ly = -dx * Math.sin(g0.a) + dy * Math.cos(g0.a);
          const minW = 0.01 * W;
          const minH = 0.01 * H;
          let cx = 0;
          let cy = 0;
          let hw = g0.hw;
          let hh = g0.hh;
          if (sx) {
            const fix = -sx * g0.hw;
            const edge = sx > 0 ? Math.max(fix + 2 * minW, lx) : Math.min(fix - 2 * minW, lx);
            hw = Math.abs(edge - fix) / 2;
            cx = (edge + fix) / 2;
          }
          if (sy) {
            const fix = -sy * g0.hh;
            const edge = sy > 0 ? Math.max(fix + 2 * minH, ly) : Math.min(fix - 2 * minH, ly);
            hh = Math.abs(edge - fix) / 2;
            cy = (edge + fix) / 2;
          }
          const gx = g0.x + cx * Math.cos(g0.a) - cy * Math.sin(g0.a);
          const gy = g0.y + cx * Math.sin(g0.a) + cy * Math.cos(g0.a);
          Object.assign(d, { hx: (gx / W) * 100, hy: (gy / H) * 100, hw: ((2 * hw) / W) * 100, hh: ((2 * hh) / H) * 100 });
        } else if (onBox) {
          d.hx = Math.min(100, Math.max(0, hx0 + x - x0));
          d.hy = Math.min(100, Math.max(0, hy0 + y - y0));
        } else {
          d.hx = (x0 + x) / 2;
          d.hy = (y0 + y) / 2;
          d.hw = Math.abs(x - x0);
          d.hh = Math.abs(y - y0);
          d.ha = 0;
        }
        const b = hs.querySelector("[data-houserect]");
        if (b) Object.assign(b.style, { left: `${d.hx}%`, top: `${d.hy}%`, width: `${d.hw}%`, height: `${d.hh}%`, transform: `translate(-50%,-50%) rotate(${d.ha}deg)` });
        else this._render();
        if (b && d.type === "prop") this._propHouseLive(d);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        this._render();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const sch = e.target.closest && e.target.closest("[data-sch]");
    if (sch && this.s.dialog && ["prop", "align"].includes(this.s.dialog.type)) {
      // A corner handle resizes in proportion (distance from the centre), never stretches.
      // 0.14.9.42: the centre of the picture itself (both Align dialogs).
      e.preventDefault();
      e.stopImmediatePropagation();
      const d = this.s.dialog;
      const r = sch.parentElement.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const d0 = Math.hypot(e.clientX - cx, e.clientY - cy) || 1;
      const k0 = d.k || 1;
      const move = (ev) => this._propScaleLive((k0 * Math.hypot(ev.clientX - cx, ev.clientY - cy)) / d0, false);
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        this._render();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const bi = e.target.closest && e.target.closest("[data-bldimg]");
    if (bi && this.s.dialog && this.s.dialog.type === "prop") {
      // Orientation: drag a building on the site plan (its centre; the turn stays around the centre)
      e.preventDefault();
      e.stopImmediatePropagation();
      const d = this.s.dialog;
      const g = this._propBlds(d).find((x) => x.name === d.bsel);
      if (!g) return;
      const r = this.shadowRoot.getElementById("bldstage").getBoundingClientRect();
      const pl = { ...this._bldPlace(d, g) };
      const x0 = pl.x != null ? pl.x : 50;
      const y0 = pl.y != null ? pl.y : 50;
      const sx = e.clientX;
      const sy = e.clientY;
      const move = (ev) => {
        pl.x = x0 + ((ev.clientX - sx) / r.width) * 100;
        pl.y = y0 + ((ev.clientY - sy) / r.height) * 100;
        bi.style.left = `${pl.x}%`;
        bi.style.top = `${pl.y}%`;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        if (pl.x !== x0 || pl.y !== y0 || !pl.stored) d.bplace[g.name] = { ...pl, set: true };
        this._render(); // the list shows it lined up
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const si = e.target.closest && e.target.closest("[data-siteimg]");
    if (si && this.s.dialog && this.s.dialog.type === "prop") {
      // 0.15: drag the plan on the site plan (its centre moves; the turn stays around the centre).
      e.preventDefault();
      e.stopImmediatePropagation();
      const d = this.s.dialog;
      const r = this.shadowRoot.getElementById("sitestage").getBoundingClientRect();
      const sx = e.clientX;
      const sy = e.clientY;
      const x0 = d.x;
      const y0 = d.y;
      const move = (ev) => {
        d.x = x0 + ((ev.clientX - sx) / r.width) * 100;
        d.y = y0 + ((ev.clientY - sy) / r.height) * 100;
        si.style.left = `${d.x}%`;
        si.style.top = `${d.y}%`;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const al = e.target.closest && e.target.closest("[data-alimg]");
    if (al && this.s.dialog && this.s.dialog.type === "align") {
      e.preventDefault();
      e.stopImmediatePropagation();
      const d = this.s.dialog;
      const stage = this.shadowRoot.getElementById("alstage");
      const r = this._dzRect(stage);
      const sx = e.clientX;
      const sy = e.clientY;
      const x0 = d.x;
      const y0 = d.y;
      const W = d.o.x2 - d.o.x1;
      const H = d.o.y2 - d.o.y1;
      const move = (ev) => {
        if (this._dzPinch) return;
        d.x = x0 + ((ev.clientX - sx) / r.width) * W;
        d.y = y0 + ((ev.clientY - sy) / r.height) * H;
        al.style.left = `${((d.x - d.o.x1) / W) * 100}%`;
        al.style.top = `${((d.y - d.o.y1) / H) * 100}%`;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const line = e.target.closest && e.target.closest("[data-frl]");
    const stage = line && this.shadowRoot.getElementById("frstage");
    const d = this.s.dialog;
    if (!line || !stage || !d || d.type !== "frame") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const side = line.dataset.frl;
    const move = (ev) => {
      if (this._dzPinch) return;
      const r = this._dzRect(stage);
      const xs = ((ev.clientX - r.left) / r.width) * 100;
      const ys = ((ev.clientY - r.top) / r.height) * 100;
      const raw = side === "l" ? (20 - xs) / 0.6 : side === "r" ? (xs - 80) / 0.6 : side === "t" ? (20 - ys) / 0.6 : (ys - 80) / 0.6;
      const v = Math.round(Math.max(-45, Math.min(33, raw)));
      if (d.linked) d.t = d.r = d.b = d.l = v;
      else d[side] = v;
      // Only the lines move while dragging; no full redraw.
      this._frShow(d);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  },
});
