Object.assign(DeviceFloorplanPanel.prototype, {

  // Property orientation v1 (design 14 Dec): the property owns north. A plan's north = the site plan's north −
  // its building's turn on the site (clockwise): the house floors have the main floor's turn (Line up), each
  // other building its own (Orientation step). Side views and plans outside a property keep their own.
  // The server spreads it (store.sync_north).

  /** The site plan and the house floors, each with its turn on the site (as store.north_group). */
  _northGroup() {
    const pr = this.property;
    if (!pr || !pr.done) return {};
    const site = this.plans.find((p) => p.site), main = this.plans.find((p) => p.id === pr.main_plan);
    if (!site || !main || site === main) return {};
    const lids = new Set((pr.linked || []).map((b) => b.plan_id));
    const g = {};
    for (const id of pr.house || []) {
      const q = this.plans.find((p) => p.id === id);
      if (q && q.kind === "floor" && !q.site && !lids.has(q.id)) g[q.id] = 0;
    }
    const a = (Number((main.on_site || {}).a) || 0) % 360;
    for (const id of Object.keys(g)) g[id] = a;
    g[main.id] = a;
    g[site.id] = 0;
    return g;
  },

  /** A building of the property (not the house): its entry, with place {x, y, w, a} once it has one. */
  _northBld(p) {
    const pr = this.property;
    return (p && pr && pr.done && (pr.linked || []).find((b) => b.plan_id === p.id)) || null;
  },

  /** A turn as "+35°" / "−15°" / "0°". */
  _turnTxt(a) {
    const v = Math.round((((Number(a) || 0) + 540) % 360) - 180);
    return v > 0 ? `+${v}°` : v < 0 ? `−${-v}°` : "0°";
  },

  /** "↗ Up right", or "↗ 57°" between the eight directions; "Not set". */
  _northTxt(v) {
    if (v == null || v === "") return "Not set";
    const d = ((Math.round(Number(v)) % 360) + 360) % 360;
    const names = ["↑ Up", "↗ Upper right", "→ Right", "↘ Lower right", "↓ Down", "↙ Lower left", "← Left", "↖ Upper left"];
    const n = names[Math.round(d / 45) % 8];
    return d % 45 ? `${n.slice(0, 1)} ${d}°` : n;
  },

  /** The compass, the list of eight directions and a degrees box. k: "f" Plan settings, "p" Property Builder. */
  _northPick(nv, k) {
    const dirs = [["0", "↑ Up"], ["45", "↗ Upper right"], ["90", "→ Right"], ["135", "↘ Lower right"], ["180", "↓ Down"], ["225", "↙ Lower left"], ["270", "← Left"], ["315", "↖ Upper left"]];
    const nset = nv != null && nv !== "";
    const ang = nset ? Math.round((((Number(nv) % 360) + 360) % 360) * 10) / 10 % 360 : 0;
    const act = k === "f" ? "compass" : "propcompass";
    // 0.14.9.11: a light dial with ticks, 8 clickable arrows outside it (the chosen one a blue badge),
    // a simple two-colour needle, and an upright "N" at the needle's tip.
    const pt = (deg, r) => { const a = (deg * Math.PI) / 180; return [(Math.sin(a) * r).toFixed(1), (-Math.cos(a) * r).toFixed(1)]; };
    const ticks = dirs.map(([v]) => { const [x1, y1] = pt(Number(v), Number(v) % 90 ? 36 : 34); const [x2, y2] = pt(Number(v), 39); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="ctk"/>`; }).join("");
    const arrows = dirs.map(([v, t]) => { const [x, y] = pt(Number(v), 55); return `<g class="carw" data-act="${act}" data-v="${v}" transform="translate(${x} ${y})"><title>North ${t.slice(2)}</title><circle r="10" class="cb"/><g transform="rotate(${v})"><path d="M0 5V-5M-3.5 -1.5L0 -5L3.5 -1.5" class="ca"/></g></g>`; }).join("");
    // The blue badge sits at the exact angle (on its arrow for the eight directions); drag it, or the needle, to turn
    const [px, py] = pt(ang, 55);
    const pin = nset ? `<g class="cpin" transform="translate(${px} ${py})"><title>Drag to turn</title><circle r="10" class="cb"/><g transform="rotate(${ang})"><path d="M0 5V-5M-3.5 -1.5L0 -5L3.5 -1.5" class="ca"/></g></g>` : "";
    const fine = Array.from({ length: 24 }, (_, i) => i * 15).filter((d) => d % 45).map((d) => { const [x1, y1] = pt(d, 37); const [x2, y2] = pt(d, 39); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="ctk fine"/>`; }).join("");
    const letters = nset ? [["N", 0], ["E", 90], ["S", 180], ["W", 270]].map(([l, d]) => { const [x, y] = pt(ang + d, 29); return `<text x="${x}" y="${y}" class="ct ${l === "N" ? "n" : ""}">${l}</text>`; }).join("") : "";
    const compass = `<svg class="compass ${nset ? "" : "unset"}" data-k="${k}" viewBox="-70 -70 140 140" role="group" aria-label="Where true north is on the plan: click a direction or drag around the dial">
      <circle r="39" class="cr"/>${ticks}${fine}${letters}
      <g transform="rotate(${ang})"><path d="M0 -21L5 0L-5 0Z" class="cn"/><path d="M0 21L5 0L-5 0Z" class="cs"/></g><circle r="3" class="cc"/>${arrows}${pin}</svg>`;
    const custom = nset && ang % 45 ? `<option value="${ang}" selected>Custom · ${ang}°</option>` : "";
    const list = `<select id="${k}north"><option value="" ${!nset ? "selected" : ""}>Not set</option>${dirs.map(([v, t]) => `<option value="${v}" ${nset && ang === Number(v) ? "selected" : ""}>${t}</option>`).join("")}${custom}</select>`;
    const deg = `<span class="ndeg"><input type="number" id="${k}northdeg" min="0" max="359.9" step="0.1" value="${nset ? ang : ""}" placeholder="—" aria-label="North in degrees, clockwise from up">°</span>`;
    return { compass, row: `<span class="nrow">${list}${deg}</span>` };
  },

  /** The plans of the property whose norths differ (an older setup), with a button for each. */
  _northConflictHtml() {
    const c = this.northCheck;
    if (!c || !(c.plans || []).length) return "";
    const btns = c.plans.map((q, i) => `<button class="btn ${i === 0 ? "primary" : ""}" data-act="northpick" data-id="${esc(q.id)}">Use ${esc(q.name)}'s${q.id === c.main ? " (recommended)" : ""}</button>`).join("");
    return `<div class="ncheck"><b>Your plans have different norths</b><small>${c.plans.map((q) => `${esc(q.name)}: ${esc(this._northTxt(q.north))}`).join(" · ")}. The site plan and the house now share one north. Which one is right?</small><div class="nbtns">${btns}</div></div>`;
  },

  /** One true north, from one source: a plan aligned on the map has it from the map (the compass then shows nothing,
   *  so the two never look like two settings). Touching the compass then replaces the map alignment: this keeps what
   *  was there, so "Keep the map alignment" can put it back. True when the map alignment was just replaced.
   *  k: "f" Plan settings, "p" Property Builder. */
  _northCompassTouch(k) {
    if (k === "f") {
      const f = this.s.form || (this.s.form = {}), p = this._plan();
      const geo = f.geo !== undefined ? f.geo : p && p.geo;
      if (!geo) return false;
      Object.assign(f, { geoWas: f.geo, northWas: f.north, geo: null, northSrc: "compass" });
      return true;
    }
    const d = this.s.dialog, gref = d && this.plans.find((x) => x.id === d._gref);
    const geo = d && (d.geo ? (d.geo.clear ? null : d.geo) : gref && gref.geo);
    if (!geo) return false;
    Object.assign(d, { geoWas: d.geo, northWas: d.north, geo: { plan_id: gref.id, clear: true }, northSrc: "compass" });
    return true;
  },

  /** "Keep the map alignment": back to how it was before the compass (or "Remove the map alignment") replaced it. */
  _northKeepMap(k) {
    const o = k === "f" ? this.s.form : this.s.dialog;
    if (!o) return;
    for (const [a, b] of [["geo", "geoWas"], ["north", "northWas"]]) { if (o[b] === undefined) delete o[a]; else o[a] = o[b]; delete o[b]; }
    delete o.northSrc;
    this._render();
  },

  /** The line under the cards while the map alignment is replaced: what Save will do, and the way back. */
  _northSwapHtml(k, p, byCompass) {
    const bm = p && (k === "f" ? (this.s.form || {}).basemap !== undefined ? (this.s.form || {}).basemap : p.basemap : p.basemap);
    const bg = bm ? ", with the map background of this plan" : "";
    const what = byCompass ? `You changed true north with the compass, so the map alignment no longer matches. When you press Save, true north comes from the compass and the map alignment is removed${bg}.`
      : `When you press Save, the map alignment is removed${bg} and true north comes from the compass.`;
    return `<div class="nswap" role="status"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${what}</span><button class="link" data-act="northkeepmap" data-k="${k}">Keep the map alignment</button></div>`;
  },

  /** Plan settings → Plan orientation. */
  _northBlock(p, f, compact) {
    const grp = this._northGroup();
    const shared = p.id in grp;
    const bld = !shared && this._northBld(p);
    // One property, one True North (John 15 Dec): a plan of the property shows it and links to Property orientation,
    // the only place to change it. Side views are not on the site plan: they keep their own (below).
    if ((shared || bld) && this.property && this.property.done) return this._northInheritedHtml();
    const site = this.plans.find((q) => q.site);
    const nv = f.north !== undefined ? f.north : p.north;
    const tip = this._tip("north", ["North on the plan", "Optional. Where north is on this picture: AI assistants can then say “the north side of the kitchen” or which way a window faces. Click a direction on the compass, choose it in the list, or type the degrees (clockwise from up)."]);
    const head = `<div class="fsh"><ha-icon icon="mdi:compass-outline"></ha-icon><b>Plan orientation</b>${tip}</div>`;
    let note = "Optional: AI assistants use it to say which side of your home a room or window is on.";
    if (shared) note = this._northSharedHtml(Object.keys(grp).filter((id) => id !== p.id));
    else if (bld && site && site.north != null) {
      note = `From the site plan's north and ${esc(bld.building || p.name)}'s turn on the site (${this._turnTxt((bld.place || {}).a)}). Changing it here changes that turn.`;
    }
    const geo = f.geo !== undefined ? f.geo : p.geo;
    const swapped = !!p.geo && f.geo === null || (f.geo === null && f.geoWas);
    const gnote = geo && !f.geo ? `<small class="fhelp"><button class="link" data-act="geoclear">Remove the map alignment</button></small>` : "";
    const st = { on: geo ? "map" : nv != null && nv !== "" ? "compass" : "", pending: !!f.geo };
    const methods = this._northMethods(p, nv, "f", "form", geo, gnote, "Where is true north on this plan?", st) + (swapped ? this._northSwapHtml("f", p, f.northSrc === "compass") : "");
    // Set: one row as the other settings (True North · 59.7°, and where it comes from), opened to change it
    const conflict = shared && this.northCheck && (this.northCheck.plans || []).length;
    const row = compact && st.on && !conflict;
    if (row) {
      const open = !!f.northOpen || swapped;
      const deg = Math.round((((Number(nv) % 360) + 360) % 360) * 10) / 10 % 360;
      const src = st.on === "map" ? "Map aligned" : "Set with compass";
      return `<div class="fsec north"><div class="fsrow"><div class="fsh"><ha-icon icon="mdi:compass-outline"></ha-icon><span class="fsht"><b>Plan orientation</b><small>True North · ${deg}°</small></span></div><button class="fsval" data-act="northopen" aria-expanded="${open}"><span class="nok"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${src}</span><ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon></button></div>
        ${open ? `<div class="nopen">${methods}<small class="fhelp nnote">${note}</small></div>` : ""}</div>`;
    }
    return `<div class="fsec north">${head}<div class="nset">Set true north</div>${shared ? this._northConflictHtml() : ""}
      ${methods}<small class="fhelp nnote">${note}</small></div>`;
  },

  /** Floor settings of a plan in the property: the property's True North, read only, and the way to change it. */
  _northInheritedHtml() {
    const v = this._propNorthVal();
    const set = v != null;
    const tip = this._tip("north", ["True North", "The property has one True North, shared by all its plans. Change it in Property orientation."]);
    const odd = this.northCheck && (this.northCheck.plans || []).length ? `<small class="nodd"><ha-icon icon="mdi:alert-outline"></ha-icon>Your plans have different norths. Choose the right one in Property orientation.</small>` : "";
    return `<div class="fsec north"><div class="fsh"><ha-icon icon="mdi:compass-outline"></ha-icon><b>Plan orientation</b>${tip}</div>
      <div class="ninh"><div class="ninb"><span class="ninv"><small>True North</small><b>${set ? `${v}°` : "Not set"}</b></span>
        <span class="ninl"><ha-icon icon="mdi:link-variant"></ha-icon>${set ? "Inherited from Property" : "Set it for the whole property"}</span>
        <small class="fhelp">True North is shared across all plans in this property.</small>${odd}</div>${this._northMini(v)}</div>
      <button class="ninbtn" data-act="propnorthgo"><span>${set ? "Change property orientation" : "Set property orientation"}</span><ha-icon icon="mdi:chevron-right"></ha-icon></button></div>`;
  },

  /** The property's True North: the main floorplan's (the reference); null when not set. */
  _propNorthVal() {
    const pr = this.property;
    const main = pr && this.plans.find((x) => x.id === pr.main_plan);
    const n = main && main.north != null ? Number(main.north) : null;
    return n == null ? null : Math.round((((n % 360) + 360) % 360) * 10) / 10 % 360;
  },

  /** A small still compass, its needle at v (none when not set). */
  _northMini(v) {
    const set = v != null;
    const a = ((Number(v) || 0) * Math.PI) / 180, nx = (Math.sin(a) * 23).toFixed(1), ny = (-Math.cos(a) * 23).toFixed(1); // the N upright, at the tip
    return `<svg class="nmini" viewBox="-30 -30 60 60" aria-hidden="true" style="fill:none;stroke:none"><circle r="27" class="cr"/>${set ? `<g transform="rotate(${v})"><path d="M0 -17L4.5 0L-4.5 0Z" class="cn"/><path d="M0 17L4.5 0L-4.5 0Z" class="cs"/></g><text x="${nx}" y="${ny}" class="ct n">N</text>` : ""}<circle r="2.5" class="cc"/></svg>`;
  },

  /** The compass card (the right one of the two). */
  _northCompassCard(nv, k, q, st = {}) {
    const ok = (t) => `<small class="nok"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${t}</small>`;
    const { compass, row } = this._northPick(st.on === "map" ? null : nv, k);
    return `<div class="nmc ncomp ${st.on === "compass" ? "act" : ""}"><div class="nmh"><b>Use compass</b>${st.on === "compass" ? ok("Set with compass") : `<small>${st.compSub || "Choose a direction or enter the angle in degrees."}</small>`}</div>
      ${compass}<label class="f">${esc(q)}${row}</label></div>`;
  },

  /** The compass's value into the draft. k "f": Plan settings (its own picture). k "p": Property orientation, where
   *  the compass shows the property's True North (the main floorplan's) and the site plan's is worked out from the
   *  house's turn on it (Building alignment), so no second number is ever shown. */
  _northPut(k, v) {
    if (k === "f") { this.s.form = { ...(this.s.form || {}), north: v }; return; }
    const d = this.s.dialog;
    if (!d) return;
    d.north = v == null ? null : Math.round((((v + this._propTurn(d)) % 360 + 360) % 360) * 10) / 10 % 360;
  },

  /** The house's turn on the site plan in the draft (0 when it isn't turned or is cut from it). */
  _propTurn(d) {
    const main = this.plans.find((p) => p.id === d.main);
    return Number(d.a != null ? d.a : (main && main.on_site && main.on_site.a) || 0);
  },

  /** The two ways to set north, side by side: Align on map (a card that opens the map) and Use compass (the dial,
   *  the eight directions and the degrees). k: "f" Plan settings, "p" Property Builder. */
  _northMethods(p, nv, k, src, geo, gnote, q, st = {}) {
    // The source in use is marked (blue edge, a green line); aligned on the map, the compass shows nothing
    const ok = (t) => `<small class="nok"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${t}</small>`;
    const comp = this._northCompassCard(nv, k, q, st);
    if (!this._geoCan(p)) return `<div class="nmeth2 one">${comp}</div>`; // a side view: the compass only
    const measured = !!this._geoSize(p);
    const sub = !measured ? `Needs ${esc(p.name)}'s measurements first.` : geo ? "Aligned. Open the map to adjust it." : st.mapSub || "Match your floorplan to the building on a map.";
    const on = st.on === "map" && geo;
    const map = `<div class="nmc nmap ${on ? "act" : ""}"><button class="nmapbtn" data-act="geoopen" data-src="${src}" aria-label="Align on map: ${sub}">
        <span class="nmpic">${this._geoArt()}${measured && !geo && !p.geo ? `<span class="nrec">Recommended</span>` : ""}</span>
        <span class="nmh"><b>Align on map</b>${on ? ok(st.pending ? "Aligned: saved when you press Save" : "Alignment saved") : `<small>${sub}</small>`}</span><ha-icon class="nmgo" icon="mdi:chevron-right"></ha-icon></button>${gnote || ""}</div>`;
    return `<div class="nmeth2">${map}${comp}</div>`;
  },

  /** "This property shares a common north…"; with many plans, a list that opens. */
  _northSharedHtml(ids) {
    const names = ids.map((id) => (this.plans.find((q) => q.id === id) || {}).name).filter(Boolean).map(esc);
    if (!names.length) return "";
    if (names.length <= 3) return `This property shares a common north. Changes also apply to ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`}.`;
    return `<details class="nshare"><summary><ha-icon icon="mdi:link-variant"></ha-icon>Orientation shared with ${names.length} other plans</summary>Changes also apply to: ${names.join(", ")}.</details>`;
  },

  /** A small drawing of a plan over a map from above (original artwork, the same in light and dark themes). */
  _geoArt() {
    return `<svg viewBox="0 -45 320 220" preserveAspectRatio="xMidYMin slice" aria-hidden="true" style="fill:none;stroke:none;stroke-width:1">
      <rect y="-45" width="320" height="220" style="fill:#3d5a3f"/>
      <path d="M-10 102 C 70 92, 110 60, 170 62 S 270 34, 330 20" style="fill:none;stroke:#8c8f88;stroke-width:16"/>
      <path d="M-10 102 C 70 92, 110 60, 170 62 S 270 34, 330 20" style="fill:none;stroke:#a9aba3;stroke-width:1.5;stroke-dasharray:6 6"/>
      <path d="M50 -60 L 92 190" style="stroke:#8c8f88;stroke-width:12"/>
      <g style="fill:#59605f"><path d="M14 18h34v26H14z"/><path d="M228 74h40v30h-40z"/><path d="M270 92h34v28h-34z"/><path d="M14 112h30v24H14z"/><path d="M180 -40h40v30h-40z"/><path d="M270 134h36v30h-36z"/><path d="M110 140h30v26h-30z"/></g>
      <g style="fill:#6d7473"><path d="M14 18l17 13 17-13z"/><path d="M228 74l20 15 20-15z"/></g>
      <g style="fill:#2f6b3a">${[[108, 20, 11], [96, 108, 10], [205, 24, 12], [300, 60, 10], [190, 104, 9], [130, 112, 8], [40, 70, 9], [150, -28, 12], [250, -20, 10], [20, -26, 9], [240, 150, 12], [150, 158, 10], [30, 156, 9]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("")}</g>
      <g style="fill:#4f8a52">${[[106, 17, 6], [94, 105, 5], [203, 21, 7], [298, 57, 5], [188, 101, 5]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("")}</g>
      <g transform="translate(160 66) rotate(-18)"><path d="M-44 -30h56v24h32v36h-88z" style="fill:rgba(88,159,242,.28);stroke:#8cc4ff;stroke-width:2.5"/>
        <path d="M-12 -30v26M-44 0h32M12 -6v36M-12 -4v34" style="fill:none;stroke:#8cc4ff;stroke-width:1.2;opacity:.85"/></g>
      <g transform="translate(296 -24)"><circle r="13" style="fill:rgba(0,0,0,.35);stroke:#fff;stroke-width:1.5"/><path d="M0 -8L5 6L0 3L-5 6Z" style="fill:#fff"/></g>
    </svg>`;
  },

  /** After a north was saved: the server may have changed the other plans of the property. */
  async _northRefresh() {
    try {
      const st = await this._ws("state");
      for (const sp of st.plans || []) {
        const q = this.plans.find((x) => x.id === sp.id);
        if (q) q.north = sp.north;
      }
      this.northCheck = st.north_check || null;
      if (st.property) this.property = st.property; // the buildings' turns
    } catch (_e) {
      /* the next load has them */
    }
  },

  /** "Use X's north" for an older setup whose plans disagree. */
  async _northUse(id) {
    const q = this.plans.find((x) => x.id === id);
    if (!q) return;
    try {
      await this._ws("plan/update", { plan_id: id, north: q.north ?? null });
    } catch (err) {
      this._saveError(err);
      return;
    }
    await this._northRefresh();
    if (this.s.form) delete this.s.form.north;
    const d = this.s.dialog;
    if (d && d.type === "prop") delete d.north; // the conflict answered: nothing more to change here
    this._render();
  },

  /** A typed degree: kept, the compass and the list follow in place (no redraw: Save stays where it is). */
  _northTyped(el, k) {
    const v = el.value === "" ? null : Math.round((((Number(el.value) % 360) + 360) % 360) * 10) / 10 % 360;
    const swap = v != null && this._northCompassTouch(k);
    this._northPut(k, v);
    if (swap) { // the map alignment was replaced: redraw once (the line about it), keep typing in the box
      const pos = el.selectionStart;
      this._render();
      const box = this.shadowRoot.getElementById(el.id);
      if (box) { box.focus(); try { box.setSelectionRange(pos, pos); } catch (_e) { /* number boxes have no caret */ } }
      return;
    }
    this._northShow(el.closest(".ncomp"), v, k, el);
  },

  /** The compass card follows a value in place (no redraw: typing and dragging carry on): the dial keeps its element
   *  (a drag holds it), the list and the degrees box (unless that is where the value is being typed). */
  _northShow(box, v, k, typing) {
    if (!box) return;
    const { compass, row } = this._northPick(v, k);
    const svg = box.querySelector("svg.compass");
    if (svg) {
      const t = document.createElement("template");
      t.innerHTML = compass;
      const nw = t.content.firstElementChild;
      svg.innerHTML = nw.innerHTML;
      svg.setAttribute("class", nw.getAttribute("class"));
    }
    const sel = box.querySelector(`#${k}north`);
    if (sel) sel.outerHTML = row.replace(/^<span class="nrow">/, "").replace(/<span class="ndeg">[\s\S]*$/, "");
    const deg = box.querySelector(`#${k}northdeg`);
    if (deg && deg !== typing) deg.value = v == null ? "" : String(v);
  },

  /** Dragging around the dial: whole degrees, pulled onto the eight directions within 3°. A press without moving
   *  is left to the arrows (a click). Aligned on the map, the first move replaces that (with its line, after). */
  _northDrag(e) {
    const svg = e.target.closest && e.target.closest("svg.compass");
    if (!svg || e.button > 0) return;
    const k = svg.dataset.k, x0 = e.clientX, y0 = e.clientY;
    let moved = false, swap = false;
    const at = (ev) => {
      const r = svg.getBoundingClientRect(), a = (Math.atan2(ev.clientX - (r.left + r.width / 2), -(ev.clientY - (r.top + r.height / 2))) * 180) / Math.PI;
      let d = Math.round(((a % 360) + 360) % 360) % 360;
      const near = Math.round(d / 45) * 45;
      if (Math.abs(d - near) <= 3) d = near % 360;
      return d;
    };
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      if (!moved) { moved = true; swap = this._northCompassTouch(k); }
      ev.preventDefault();
      const v = at(ev);
      this._northPut(k, v);
      this._northShow(svg.closest(".ncomp"), v, k);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (!moved) return;
      this._northDragT = Date.now(); // the click that follows a drag is not a click on an arrow
      if (swap) this._render(); // the line about the map alignment
    };
    // On the window, not the dial: the dial's insides are redrawn while it turns
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  },
});
