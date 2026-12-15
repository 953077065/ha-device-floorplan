Object.assign(DeviceFloorplanPanel.prototype, {
  /** PR-1: Adjust proportions (the two scales differ: an optional refinement, DF already allows for it) and Reset
   *  proportions (the picture was adjusted), as quiet buttons. */
  _propBtns(plan, stretched) {
    return (stretched ? `<button class="btn" data-act="fixprop" title="Reshape the picture using both measurements. Everything placed stays in its place.">Adjust proportions</button>` : "")
      + (plan.orig_size ? `<button class="btn" data-act="resetprop" title="Back to the picture's own shape">Reset proportions</button>` : "");
  },


  // ---------------------------------------------------------------- side
  /** 0.8.2: the right column: the selected device in its own card on top, the step's card below. */
  _sideHtml() {
    let inner;
    let det = "";
    if (this.s.tool === "rooms") inner = this._roomsSideHtml();
    else if (this.s.tool === "measure" && this._imageType() !== "angled") inner = this._measureSideHtml();
    else if (this.s.tool === "doors") {
      // 0.15.12: step 3. A door or window opens its card; a device its usual card
      inner = this._dwSideHtml();
      det = this.s.dwNew ? this._dwNewCardHtml() : String(this.s.sel || "").startsWith("op:") ? this._dwCardHtml(this.s.sel.slice(3)) : "";
    }
    else {
      inner = this._devicesSideHtml();
      det = this._detailsHtml();
    }
    // 0.14.9.6: the side panel can be hidden (the plan gets the full width) and made wider by dragging its edge.
    // 0.14.9.14: hidden = gone (the plan gets the full width); "show" is a toolbar button next to "?".
    if (this.s.sideHidden) return "";
    const w = clamp(Number(this.s.sideW) || 360, 320, 560);
    // 0.15 step 1: the inspector takes the whole column; "Back to list" returns.
    return `<div class="sidecol" style="flex-basis:${w}px;width:${w}px"><div class="sgrip" data-grip="1" title="Drag to make the side panel wider or narrower" aria-hidden="true"></div>${det ? `<section class="selcard" aria-label="Selected device">${det}</section>` : inner}</div>`;
  },

  /** 0.14.9.8 (sidebar handover p. 11, the user's image 5): Measurements with small drawings, and the image's
   * calculated size drawn on the real plan picture. Calibration itself is unchanged. */
  _measureSideHtml() {
    const sc = this._scale();
    const refs = this.work ? this.work.refs : [];
    const mini = (dir) => dir === "h"
      ? '<svg viewBox="0 0 44 32" class="mmini"><rect x="8" y="5" width="28" height="22" rx="3"/><path d="M3 16h38"/><circle cx="3" cy="16" r="2.4"/><circle cx="41" cy="16" r="2.4"/></svg>'
      : '<svg viewBox="0 0 44 32" class="mmini"><rect x="8" y="5" width="28" height="22" rx="3"/><path d="M22 1v30"/><circle cx="22" cy="2.6" r="2.4"/><circle cx="22" cy="29.4" r="2.4"/></svg>';
    const row = (dir, label) => {
      const i = refs.findIndex((r) => r.dir === dir);
      if (i < 0) return `<div class="mcard unset"><span class="mic">${mini(dir)}</span><span class="mtx"><small>${label}</small><span class="mnot">Not set</span></span></div>`;
      return `<div class="mcard" data-refrow="${i}"><span class="mic">${mini(dir)}</span><span class="mtx"><small>${label}</small><b>${refs[i].length.toFixed(2)} m</b></span>
        <button class="small" data-act="refedit" data-i="${i}" title="Change length" aria-label="Change ${label.toLowerCase()} length">${SVG.edit}</button>
        <button class="small" data-act="refdel" data-i="${i}" title="Delete" aria-label="Delete ${label.toLowerCase()} measurement">${SVG.trash}</button></div>`;
    };
    // 0.15.7: how far the two scales are apart is data, shown whenever both directions are measured
    let diffRow = "";
    if (sc.h && sc.v) {
      const pc = Math.round((Math.abs(sc.h - sc.v) / ((sc.h + sc.v) / 2)) * 100);
      diffRow = `<div class="mdiff ${pc > 5 ? "over" : ""}"><span>Scale difference</span><b>${pc}%</b>${this._tip("scalediff", ["Scale difference", pc ? `Your horizontal and vertical scales differ by ${pc}%. DF already accounts for this in its calculations.` : "Your horizontal and vertical scales agree."])}</div>`;
    }
    const plan = this._plan();
    // PR-1 (John 15 Dec 17:47): the picture's proportions, next to the row they are about
    const pb = plan && plan.image_type !== "angled" ? this._propBtns(plan, !!(sc.h && sc.v && Math.abs(sc.h - sc.v) / ((sc.h + sc.v) / 2) > 0.05)) : "";
    if (pb) diffRow += `<div class="mprop">${pb}</div>`;
    const src = this._imgSrc(plan);
    // 0.16.1 (John 14 Dec 11:23): the home's own size, from its outer walls, drawn as an architect's dimensions over
    // the picture; measured, in metres, else what measuring will give. No walls found: the picture's size, as before.
    const hb = plan.width ? this._houseBox(plan) : null;
    let dims = "";
    if (hb && src) {
      const hs = this._houseSize(plan), mw = hs ? hs.w : null, mh = hs ? hs.h : null;
      // the dimension lines sit in a margin left of and above the picture, like an architect's drawing
      const L = `left:${hb.x0}%;width:${hb.x1 - hb.x0}%`, T = `top:${hb.y0}%;height:${hb.y1 - hb.y0}%`;
      dims = `<div class="mdims"><small>${sc.x ? "Your home's size, from its outer walls" : "Measure something you know to see your home's size"}</small>
        <div class="mdwrap"><div class="mdpic" style="aspect-ratio:${plan.width} / ${plan.height}"><img src="${esc(src)}" alt="">
          <span class="mdx" style="${L}"></span><span class="mdy" style="${T}"></span>
          <span class="mdline h" style="${L}"><b>${mw != null ? `${mw.toFixed(1)} m` : "? m"}</b></span>
          <span class="mdline v" style="${T}"><b>${mh != null ? `${mh.toFixed(1)} m` : "? m"}</b></span></div></div></div>`;
    } else if (sc.x && plan.width) {
      dims = `<div class="mdims"><small>Calculated image dimensions</small>
      <div class="mdgrid"><span></span><span class="mdh"><i></i><b>${(plan.width * sc.x).toFixed(1)} m</b><i></i></span>
      <span class="mdv"><i></i><b>${(plan.height * sc.y).toFixed(1)} m</b><i></i></span><span class="mthumb" style="aspect-ratio:${plan.width} / ${plan.height}">${src ? `<img src="${esc(src)}" alt="">` : ""}</span></div></div>`;
    }
    const done = refs.length === 2;
    // Align on map sent the user here to measure first: the way back, once the plan has its size
    const gr = this.s.geoReturn;
    if (gr && gr.pid === this.s.planId) dims += `<div class="geoback"><small>${sc.x ? "Measured: the plan can now be shown at its real size on the map." : "Measure one length you know, then go back to the map."}</small><button class="btn primary" data-act="geoback" ${sc.x ? "" : "disabled"}><ha-icon icon="mdi:map-marker-radius-outline"></ha-icon>Back to Align on map</button></div>`;
    return `<aside class="side" aria-label="Measurements"><div class="sidehead">
        <div class="shrow"><span class="shico"><ha-icon icon="mdi:ruler"></ha-icon></span><h2>Measurements</h2>${this._tip("measure")}<span style="flex:1"></span><span class="mcount ${done ? "ok" : ""}">${refs.length}/2</span></div>
        ${this._scaleStat() ? `<div class="shstat">${this._scaleStat()}</div>` : ""}</div>
      <div class="mlist">${row("h", "Horizontal")}${row("v", "Vertical")}${diffRow}${dims}</div></aside>`;
  },

  /** 0.14.9.8 (sidebar handover p. 10, the user's image 4): rooms on this floor as two-line rows in the room's own
   * colour; shape, eye and ⋮ on each row; hidden and empty rooms collapsed at the end. 0.14.9.9: no room inspector; a
   * pinned room's row highlights its shape on the plan (click again / Esc to clear); an unpinned one is placed by
   * clicking it, then the plan. */
  _roomsSideHtml() {
    const s = this.s;
    const allRooms = this._roomsForPlan(true);
    const rooms = allRooms.filter((r) => r.count && !(r.ignored && !r.pos));
    const hidden = allRooms.filter((r) => r.ignored && !r.pos);
    const empty = allRooms.filter((r) => !r.count && !(r.ignored && !r.pos));
    const view = this._isView(); // changes 1–7: nothing on a view has to be placed
    const left = view ? 0 : rooms.filter((r) => !r.pos && !r.mate).length;
    const shapes = this.work.shapes || {};
    const tile = (r) => {
      const c = this._roomCol(r.area_id);
      const ai = this._roomIco(r.area_id, r.name);
      return `<span class="gico" style="color:${c};background:color-mix(in srgb, ${c} 16%, transparent)"><ha-icon icon="${esc(ai)}"></ha-icon></span>`;
    };
    // 0.14.9.9: per room "N left · ✓ N · ⊘ N", the same counts as the device list's room groups.
    const rc = new Map();
    for (const d of this.devices) {
      if (!d.area_id || !this._inScope(d) || !this._counted(d) || (d.loose && !d.physical)) continue;
      const c = rc.get(d.area_id) || { left: 0, placed: 0, skipped: 0 };
      const st = this._status(d);
      if (st === "skipped") c.skipped++;
      else if (st === "unplaced") c.left++;
      else if (st !== "hiddenroom") c.placed++;
      rc.set(d.area_id, c);
    }
    const devOn = s.layers.roomdev === true;
    // 0.15.8: drawing by hand starts after Auto-Shape. A room has "Draw shape" only once Shape found nothing for
    // it; a room with a shape has the button that opens it; a name just placed has neither.
    const unsure = (this.work.reader || {}).unsure || {};
    const isNone = (r) => !!r.pos && !shapes[r.area_id] && ((this.work.reader || {}).none || []).includes(r.area_id);
    const isUnsure = (r) => !!r.pos && !!shapes[r.area_id] && !!unsure[r.area_id] && this._rdAsRead(r.area_id);
    const roomRow = (r) => {
      const on = !!r.pos;
      const active = s.placingRoom === r.area_id;
      const shp = !!shapes[r.area_id];
      const m2 = shp ? this._roomM2(r.area_id) : ""; // 0.15.2: its size, once the plan is measured
      // 0.15.5: Not placed → Pin placed → On plan (· Auto-Shape while the shape is still as Auto-Shape gave it);
      // No shape found = Auto-Shape tried and the picture gave none for this name.
      const none = isNone(r);
      // 0.15.8: a shape the reader itself marked as a guess: "Check the shape", with the reason under it
      const uns = isUnsure(r) ? unsure[r.area_id] : null;
      const why = !uns ? "" : uns[0] === "outside" ? "Mostly outside the walls, so its border is a guess." : `One open space with ${esc(uns.slice(1).map((k) => this._areaName(k)).join(", "))}: the border between them is a guess.`;
      const state = on ? (shp ? `${uns ? "Check the shape" : "On plan"}${m2 ? ` · ${m2}` : ""}${!uns && this._rdAsRead(r.area_id) ? " · Auto-Shape" : ""}` : none ? "No shape found" : "✓ Pin placed") : active ? "Click on the plan" : r.mate ? `On ${esc(r.mate)}` : view ? "" : "Not placed";
      const c = rc.get(r.area_id);
      // The device counts only with "Show devices" on. Each part after the first carries its own dot, which is cut
      // off when the part wraps to a new line (no dot left hanging at a line's end).
      const cnt = !devOn ? "" : c && (c.left || c.placed || c.skipped) ? `<span class="rdot">${this._cntHtml(c.left, c.placed, c.skipped, true)}</span>` : r.count ? "" : `<span class="rdot">no devices yet</span>`;
      const hl = s.roomHl === r.area_id;
      const menu = s.rmenu === r.area_id ? `<div class="lmenu" role="menu">
          ${on ? `<button role="menuitem" data-act="unpin" data-id="${esc(r.area_id)}"><ha-icon icon="mdi:map-marker-remove-outline"></ha-icon>Remove ${esc(r.name)} from the plan</button>` : ""}
          ${shp ? `<button role="menuitem" data-act="rshapedel" data-id="${esc(r.area_id)}"><ha-icon icon="mdi:vector-polygon"></ha-icon>Remove the shape</button>` : ""}</div>` : "";
      return `<div class="row rroom ${on ? "done" : "todo"} ${active || hl ? "sel" : ""}" draggable="true" data-room="${esc(r.area_id)}">
        <span class="grip" aria-hidden="true"><ha-icon icon="mdi:drag-vertical"></ha-icon></span>
        <button class="main" data-act="${on ? "roomhl" : "pickroom"}" data-id="${esc(r.area_id)}" title="${esc(on ? `${r.name}: show it on the plan` : r.name)}" ${on ? `aria-pressed="${hl}"` : ""}>${tile(r)}
          <span class="rtxt"><span class="rname wrap">${esc(r.name)}</span><span class="rmeta rmw">${r.away ? `<span>On ${esc(r.away)} in Home Assistant</span>` : ""}<span class="${r.away ? "rdot " : ""}${on ? (shp ? (uns ? "chkt" : "okt") : none ? "nonet" : "okt") : ""}">${state}</span>${cnt}</span>${why ? `<span class="rwhy">${why}</span>` : ""}</span></button>
        ${on && (shp || none) ? `<button class="shchip ${shp ? "done" : "todo"} ${s.shapeEdit === r.area_id ? "act" : ""}" data-act="shapeedit" data-id="${esc(r.area_id)}" title="${shp ? "Edit the room's shape" : "Draw the room's shape: its lights stay inside"}" aria-label="${shp ? "Edit" : "Draw"} the shape of ${esc(r.name)}"><ha-icon icon="mdi:vector-polygon"></ha-icon>${shp ? "✓" : "Draw shape"}</button>` : ""}
        <button class="small eyeon" data-act="ignore" data-id="${esc(r.area_id)}" title="Hide: not on this plan" aria-label="Hide ${esc(r.name)}: not on this plan">${SVG.eye}</button>
        ${on || shp ? `<span class="lmwrap"><button class="small" data-act="rmenu" data-id="${esc(r.area_id)}" aria-label="More for ${esc(r.name)}" aria-expanded="${s.rmenu === r.area_id}">⋮</button>${menu}</span>` : `<span class="lmwrap nomenu" aria-hidden="true"></span>`}</div>`;
    };
    const hiddenRow = (r) => `<div class="row rroom done faded"><span class="grip"></span><span class="main" style="cursor:default">${tile(r)}<span class="rtxt"><span class="rname wrap">${esc(r.name)}</span><span class="rmeta">hidden · its ${r.count} device${r.count === 1 ? "" : "s"} are out of the list</span></span></span>
        <button class="small rtxtbtn" data-act="unignore" data-id="${esc(r.area_id)}" title="Show it on this plan again">Show</button></div>`;
    // still to place first; then, after Auto-Shape, what needs a look (no shape, then a guessed shape); then the rest
    // 0.15.10 (agreed 9 Dec): what to check first: Check the shape, No shape found, Not placed, then the rest
    const rank = (r) => (!(r.pos || r.mate) ? 2 : isNone(r) ? 1 : isUnsure(r) ? 0 : 3);
    const sorted = rooms.slice().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    const grp = (key, icon, name, sub, rowsHtml) => {
      const open = s.collapsed[key] === false;
      return `<div class="grp sec">${this._gheadHtml(key, open, { icon: `<span class="gico"><ha-icon icon="${icon}"></ha-icon></span>`, name, sub })}${open ? rowsHtml() : ""}</div>`;
    };
    const scope = this._plan().floor_id && this._plan().kind === "floor" ? "on this floor" : "with devices";
    // Glue status: a warning while Rooms overlap and aren't glued; a quiet ✓ when they are.
    const gs = this._glueState();
    const nShapes = Object.values(shapes).filter((sh) => Array.isArray(sh) && sh.length >= 3).length;
    const pairTxt = (x) => `${esc(this._areaName(x.a))} / ${esc(this._areaName(x.b))}`;
    const howTxt = (x) => (x.how === "meet" ? `${pairTxt(x)}: meet in the middle` : `${esc(this._areaName(x.how === "a" ? x.a : x.b))} moves onto ${esc(this._areaName(x.how === "a" ? x.b : x.a))}'s edge`);
    let glue = "";
    if (s.glued && s.glueLog) glue = `<div class="gluebox"><b>Glued</b>${s.glueLog.map((x) => `<span>· ${howTxt(x)}</span>`).join("")}<span>Gaps (walls) stayed as they were. Check the plan, then Looks good or Undo (top).</span></div>`;
    else if (gs.moved) glue = `<div class="gluebox"><b>Glue Rooms ${this._tip("glue")}</b>${gs.pairs.map((x) => `<button class="link gluepair" data-act="gluefocus" data-k="${esc(`${x.a}|${x.b}`)}">· ${howTxt(x)}</button>`).join("")}</div>`;
    else if (nShapes > 1 && this._ownShapes()) glue = `<div class="shstat">${this._stat("ok", "All overlapping rooms are glued")}</div>`;
    const mates = this._levelMates(this._plan());
    const lvl = scope === "with devices" && (this.floors || []).length && this._plan().kind === "floor" ? `<p class="lvlhint">Showing all rooms. Link this plan to a Home Assistant floor (⋮ → Floor) to see only its rooms.</p>` : "";
    // 0.15.5: one bar like the Device Explorer's: shaped rooms solid, rooms with only their pin lighter
    const placedN = allRooms.filter((r) => r.pos).length, shapedN = allRooms.filter((r) => r.pos && shapes[r.area_id]).length;
    const pcR = (v) => (placedN + left ? (v / (placedN + left)) * 100 : 0);
    const head = `<div class="sidehead">
        <div class="shrow"><span class="shico"><ha-icon icon="mdi:view-grid-outline"></ha-icon></span><h2>Rooms ${scope}</h2>${this._tip("rooms", mates.length ? ["Rooms", `${TIP_TEXT.rooms[1]} Rooms already on ${mates.map((p) => p.name).join(", ")} are marked; drag one here too if it is on both.`] : null)}</div>
        <div class="prog" title="Rooms on the plan, and how many of them have a shape"><span><span class="ok">${placedN} placed</span><span class="cnt2"> · ${shapedN} shaped</span></span>${view ? "" : `<span class="${left ? "rem" : "ok"}">${left ? `${left} to place` : "✓ All placed"}</span>`}</div>
        <div class="pbar" role="progressbar" aria-valuenow="${Math.round(pcR(placedN))}" aria-valuemin="0" aria-valuemax="100"><i class="pok" style="width:${pcR(shapedN)}%"></i><i class="ppin" style="width:${pcR(placedN - shapedN)}%"></i></div>${glue}${lvl}
        <label class="incsw roomdevsw" title="Devices show faded here, so the rooms stay in front and markers can't be moved by mistake. Place them in Place devices."><ha-icon icon="mdi:map-marker-outline"></ha-icon><span class="ist"><b>Show devices</b><small>Markers and placement counts</small></span><input type="checkbox" role="switch" data-act="roomdev" ${devOn ? "checked" : ""}><span class="swt" aria-hidden="true"></span></label></div>`;
    // changes 1–7: the Device Explorer's own All floors switch, here too (rule 27): every room of the home again
    const pl = this._plan(), afl = (pl.kind === "floor" && pl.floor_id) || (pl.site && this.property) ? `<div class="roomafl"><label class="afl"><input type="checkbox" data-act="allfloors" ${s.allFloors ? "checked" : ""}> All floors</label></div>` : "";
    const list = sorted.map(roomRow).join("") + afl
      + (hidden.length ? grp("rooms:hidden", "mdi:eye-off-outline", "Hidden rooms", `${hidden.length} · not on this plan`, () => hidden.map(hiddenRow).join("")) : "")
      + (empty.length ? grp("rooms:empty", "mdi:view-grid-outline", "Empty rooms", `${empty.length} · no devices assigned yet`, () => empty.slice().sort((a, b) => a.name.localeCompare(b.name)).map(roomRow).join("")) : "");
    return `<aside class="side" aria-label="Rooms" data-droptext="Drop to remove from the plan"><div class="stick">${head}</div>
      <div class="list">${list || `<p style="padding:14px;margin:0;font-size:13px;color:var(--df-sec)">No rooms yet${this._scopeFloor() ? " on this floor" : ""}. Rooms come from HA areas. <a href="/config/areas/dashboard" target="_blank" rel="noopener" data-ha>Create areas ↗</a> · <a href="https://www.home-assistant.io/docs/organizing/areas/" target="_blank" rel="noopener">How areas work ↗</a></p>`}</div></aside>`;
  },

  /** 0.14.9.6 (sidebar handover, the user's images): Devices to place. A sticky top (title, progress, new devices,
   * search, Type / Connection / Status menus, active filters, grouping), then the groups with work to do first and
   * the finished / hidden / skipped / no-area / entity groups collapsed at the end. */
  _devicesSideHtml() {
    const s = this.s;
    this._headCache = null;
    const searching = !!s.q.trim();
    const scoped = this.devices.filter((d) => this._inScope(d) && this._counted(d));
    // 0.15 #3: the view is remembered per plan; the first time: To place while there is something to place.
    if (s.viewPlan !== s.planId) {
      s.viewPlan = s.planId;
      const left0 = scoped.some((d) => this._status(d) === "unplaced" && (!d.loose || d.physical));
      s.status = s.viewBy[s.planId] || (s.tool === "place" && left0 ? ["unplaced"] : []);
    }
    // While searching, everything is a candidate (all floors, skipped, hidden rooms, helpers).
    const all = searching ? this.devices : scoped;
    const statuses = new Map(all.map((d) => [d.id, this._status(d)]));
    for (const d of scoped) if (!statuses.has(d.id)) statuses.set(d.id, this._status(d));
    // One scope for the numbers: this floor (all floors when ticked), skipped and hidden rooms left out.
    const active = scoped.filter((d) => !["skipped", "hiddenroom", "elsewhere"].includes(statuses.get(d.id)) && (!d.loose || d.physical));
    const left = active.filter((d) => statuses.get(d.id) === "unplaced").length;
    const done = active.length - left;
    const apx = active.filter((d) => statuses.get(d.id) === "approx").length;
    let shown = all.filter((d) => this._matches(d, statuses.get(d.id)));
    // 0.15.8: while searching, the tabs count the matches (text + Type / Connection), whatever tab is chosen
    const q0 = s.q.trim().toLowerCase();
    const sCands = searching ? all.filter((d) => this._hay(d).includes(q0) && (!s.conn.length || d.conns.some((c) => s.conn.includes(c))) && (!s.type.length || s.type.some((t) => this._inType(d, t)))) : [];
    const sOk = sCands.filter((d) => !["skipped", "hiddenroom", "elsewhere"].includes(statuses.get(d.id)));
    const sCount = { left: sOk.filter((d) => statuses.get(d.id) === "unplaced").length, done: sOk.filter((d) => statuses.get(d.id) !== "unplaced").length, apx: sOk.filter((d) => statuses.get(d.id) === "approx").length };
    this._sAll = sCands.length;
    if (s.roomOnly && !searching) shown = shown.filter((d) => d.area_id === s.roomOnly);
    this._shownOrder = [];
    const newCount = scoped.filter((d) => this._isNew(d) && statuses.get(d.id) !== "skipped").length;
    const plan = this._plan();

    const fbtn = (key, label, icon) => {
      const n = s[key].filter((x) => x !== "__none__").length;
      const on = s[key].length > 0;
      return `<button class="fbtn ${on ? "act" : ""} ${s.pop === key ? "open" : ""}" data-act="pop" data-key="${key}" aria-expanded="${s.pop === key}" aria-haspopup="true" title="${label}"><ha-icon icon="${icon}"></ha-icon><span class="fbl">${label}</span>${n ? `<span class="cnt">${n}</span>` : ""}${SVG.down}</button>`;
    };
    const pop = s.pop ? this._fmenuHtml(s.pop, scoped, statuses) : "";
    // Active filters as removable chips (more than three of one kind: one chip for the kind).
    const chips = [];
    // 0.15 #11: a chip only for a filter no button shows (Type / Connection have their badge).
    if (s.newOnly) chips.push(`<button class="achip" data-act="newx">New only ×</button>`);
    if (s.goneOnly) chips.push(`<button class="achip" data-act="gonex">No longer in Home Assistant ×</button>`);
    if (s.roomOnly) chips.push(`<button class="achip" data-act="gonlyx">Only ${esc((this.areaById.get(s.roomOnly) || {}).name || "this room")} ×</button>`);
    const filtering = chips.length > 0 || s.type.length > 0 || s.conn.length > 0;
    const achips = filtering && !searching ? `<div class="achips">${chips.join("")}<span class="fres">${shown.length} device${shown.length === 1 ? "" : "s"}</span><button class="link" data-act="clearf">Clear all</button></div>` : "";

    const unplacedShown = shown.filter((d) => (!d.loose || d.physical) && statuses.get(d.id) === "unplaced");
    const menu = s.listMenu ? `<div class="lmenu" role="menu">
        ${filtering && unplacedShown.length ? `<button role="menuitem" data-act="skipall">${SVG.skip}Skip the ${unplacedShown.length} shown not on the plan</button>` : ""}
        <button role="menuitem" data-act="whatplan"><ha-icon icon="mdi:filter-outline"></ha-icon>Device inclusion…<span class="vn">${this._inclCounts().inc} of ${this._inclCounts().all}</span></button>
        ${this._identAll().length ? `<button role="menuitem" data-act="idreview"><ha-icon icon="mdi:line-scan"></ha-icon>Device suggestions<span class="vn">${this._identAll().length}</span></button>` : ""}
        ${s.optsHidden ? `<button role="menuitem" data-act="optsshow"><ha-icon icon="mdi:flash"></ha-icon>Show overlay points</button>` : ""}</div>` : "";
    // 0.15.8: a notice can be closed for this visit (×); it is back the next time the Editor opens while it
    // still applies. A device is new until it is placed, opened or skipped.
    const newBar = newCount && !s.newOnly && !s.nbOff.new ? this._noticeHtml({ act: "shownew", lead: `<span class="newdot" aria-hidden="true"></span>`, title: `${newCount} new device${newCount > 1 ? "s" : ""}`, sub: "Not placed or opened yet", go: "Review ›", xv: "new", xt: "Close for now. It is back the next time you open the Editor." }) : "";
    // GN-1 (John 12 Dec 14:38): devices on the plan that Home Assistant no longer provides (an integration removed)
    const goneN = s.goneOnly || s.nbOff.gone ? 0 : this.devices.filter((d) => this.work.positions[d.id] && this._inScope(d) && this._isGone(d)).length;
    const goneBar = goneN ? this._noticeHtml({ act: "showgone", lead: `<span class="nbi"><ha-icon icon="mdi:alert-circle-outline"></ha-icon></span>`, title: `${goneN} device${goneN > 1 ? "s" : ""} no longer in Home Assistant`, sub: "Their integration was removed or isn't loading. If they are gone, remove them from the plan.", go: "Review ›", xv: "gone", xt: "Close for now. It is back the next time you open the Editor." }) : "";
    // UI-1 (John 12 Dec 17:04): What's New comes first; after it, a user with bars to upgrade is invited here (Explore
    // opens the upgrade dialog). It never opens by itself; × closes it for this visit, like the other notices
    const upgBar = !s.wn && !s.nbOff.upg && this._dwBarGroups().length ? this._noticeHtml({ act: "dwupghelp", lead: `<span class="nbi"><ha-icon icon="mdi:door"></ha-icon></span>`, title: "Your doors and windows are ready for an upgrade", sub: "Discover the new opening experience while keeping your existing dashboard style.", go: "Explore ›", xv: "upg", xt: "Close for now. It is back the next time you open the Editor." }) : "";
    const grp = `<label class="gby">Group by <select data-act="groupby"><option value="room" ${s.groupBy === "room" ? "selected" : ""}>Room</option><option value="type" ${s.groupBy === "type" ? "selected" : ""}>Type</option><option value="conn" ${s.groupBy === "conn" ? "selected" : ""}>Connection</option></select></label>${(plan.kind === "floor" && plan.floor_id) || (plan.site && this.property) ? `<label class="afl"><input type="checkbox" data-act="allfloors" ${s.allFloors ? "checked" : ""}> All floors</label>` : ""}`;
    // With search & filters hidden, what is still active shows as removable chips.
    const hidChips = s.toolsOpen ? "" : this._hiddenChipsHtml(plan);
    const controls = s.toolsOpen ? `<div class="controls">
        <label class="sbox"><ha-icon icon="mdi:magnify"></ha-icon><input class="search" id="q" type="search" placeholder="Name, room, model or entity…" value="${esc(s.q)}" aria-label="Search devices and entities"></label>
        ${searching ? `<div class="sscope">Searching all floors</div>` : ""}${`<div class="frow3 two">${fbtn("type", "Type", "mdi:shape-outline")}${fbtn("conn", "Connection", "mdi:wifi")}</div>${pop}${achips}<div class="grow">${grp}</div>`}</div>` : "";
    const total = done + left;
    // 0.15 #8: confirmed · approximate · to place, in the status colours; the amber part only when there is one.
    const pc = (n) => (total ? (n / total) * 100 : 0);
    const lk = (v, cls, txt) => `<button class="plk ${cls}" data-act="view" data-v="${v}">${txt}</button>`;
    const progTxt = apx
      ? `<span>${lk("placed", "ok", `${done - apx} confirmed`)} · ${lk("approx", "ap", `${apx} approximate`)}</span>`
      : `<span>${lk("placed", "ok", `${done} placed`)}</span>`;
    const head = `<div class="sidehead">
        <div class="shrow"><span class="shico"><ha-icon icon="mdi:map-marker-outline"></ha-icon></span><h2>Device Explorer</h2>${this._tip("place")}<span style="flex:1"></span>
          <span class="lmwrap"><button class="small" data-act="listmenu" aria-label="Device Explorer menu" aria-expanded="${!!s.listMenu}" title="Device Explorer menu">⋯</button>${menu}</span>
          <button class="small" data-act="sidehide" title="Hide the side panel" aria-label="Hide the side panel">${SVG.panel}</button>
          <button class="small tgl ${s.toolsOpen ? "on" : ""}" data-act="tools" title="${s.toolsOpen ? "Hide search and filters" : "Show search and filters"}" aria-label="${s.toolsOpen ? "Hide search and filters" : "Show search and filters"}" aria-pressed="${s.toolsOpen}"><ha-icon icon="mdi:tune-variant"></ha-icon></button></div>
        ${total ? `<div class="prog" title="${total} included devices${s.allFloors ? "" : " on this floor"} · skipped devices and other floors are not counted">${progTxt}${this._isView() ? "" : `<span class="rem">${left ? lk("unplaced", "rem", `${left} to place`) : "all placed"}</span>`}</div><div class="pbar" role="progressbar" aria-valuenow="${Math.round(pc(done))}" aria-valuemin="0" aria-valuemax="100"><i class="pok" style="width:${pc(done - apx)}%"></i>${apx ? `<i class="pap" style="width:${pc(apx)}%"></i>` : ""}</div>` : ""}
        ${searching ? this._viewNavHtml(sCands, statuses, sCount) : this._viewNavHtml(scoped, statuses, { left, done, apx })}</div>`;
    const ov = this._overlayPts(searching);
    // 0.15 #7: Skipped (with the devices of hidden rooms) is a shortcut to its view, shown in the All view.
    const skippedDevs = searching || s.status.length || s.roomOnly ? [] : scoped.filter((d) => ["skipped", "hiddenroom"].includes(statuses.get(d.id)) && (!d.loose || d.physical));
    return `<aside class="side" aria-label="Device Explorer" data-droptext="Drop to remove from the plan">
      <div class="stick">${head}${hidChips}${upgBar}${goneBar}${newBar}${this._identBarHtml()}${ov.need}${controls}</div>
      <div class="list">${this._listHtml(shown, statuses)}${this._doneCard || skippedDevs.length || ov.group ? `<div class="scuts">${this._doneCard || ""}${this._skippedGroupHtml(skippedDevs)}${ov.group}</div>` : ""}</div></aside>`;
  },

  /** 0.15 #3: the Explorer's views — All · To place · Placed · More (On another floor, Skipped) — one at a
   * time; Type and Connection filter inside the chosen view. Children: Approximate inside Placed, devices of hidden
   * rooms inside Skipped. */
  /** 0.15 #5: a room's icon: Home Assistant's, else one from its name (the rule the cards use), else the generic. */
  /** 0.15.9: the notice card of a list, one piece for every notice (rule 7): what it is, a second line, what a tap
   *  does, and an × whose text says where the thing is found later. o: { act, lead, title, sub, go, xact, xv, xt, exp }. */
  /** A notice. One that opens in place (exp given): closed "<action> ›", open a chevron that minimises it here; the ×
   *  puts it away (its tooltip says where it is found again). John 10 Dec: a chevron minimises, Hide / × put away. */
  _noticeHtml(o) {
    const go = o.exp ? `<ha-icon class="nbchev" icon="mdi:chevron-up" title="Minimise" aria-label="Minimise"></ha-icon>` : o.go;
    return `<div class="newbar"><button class="nbmain" data-act="${o.act}"${o.exp == null ? "" : ` aria-expanded="${o.exp}"`}>${o.lead}<span class="nb"><b>${o.title}</b><small>${dfTerms(o.sub)}</small></span><span class="nbgo">${go}</span></button><button class="small nbx" data-act="${o.xact || "nboff"}"${o.xv ? ` data-v="${o.xv}"` : ""} title="${o.xt}" aria-label="${o.xt}">✕</button></div>`;
  },

  /** 0.15.9: the count and the bulk links of a list (rule 3). Only above one row: a single row is ticked on the row. */
  _selTools(on, total, all, none, attrs = "") {
    return total > 1 ? `<span class="incn">${on} of ${total} selected</span><button class="link" data-act="${all}" ${attrs}>Select all</button><button class="link" data-act="${none}" ${attrs}>Clear</button>` : "";
  },

  _roomIco(areaId, name) {
    const a = this._hass && this._hass.areas && this._hass.areas[areaId];
    return (a && a.icon) || dfRoomIcon(name || (this.areaById.get(areaId) || {}).name);
  },

  _view() {
    const st = this.s.status;
    if (!st.length) return "all";
    if (st.includes("skipped")) return "skipped";
    if (st.includes("placed")) return "placed";
    return st[0] === "unplaced" ? "unplaced" : st[0];
  },

  _viewNavHtml(scoped, statuses, { left, done, apx }) {
    const s = this.s;
    const v = this._view();
    const n = (test) => scoped.filter((d) => (!d.loose || d.physical) && test(statuses.get(d.id))).length;
    const nElse = n((x) => x === "elsewhere");
    const nSkip = n((x) => x === "skipped" || x === "hiddenroom");
    const more = [["elsewhere", this._elseName(), nElse, "mdi:layers-outline"], ["skipped", "Skipped", nSkip, "mdi:eye-off-outline"]].filter((m) => m[2] || v === m[0]);
    const inMore = more.find((m) => m[0] === v);
    const tab = (key, label, cnt, on) => `<button class="vtab ${on ? "on" : ""}" role="tab" aria-selected="${on}" data-act="view" data-v="${key}">${label}${cnt != null ? `<span class="vn">${cnt}</span>` : ""}</button>`;
    const menu = s.vmore ? `<div class="lmenu vmenu" role="menu">${more.map(([k, l, c, ic]) => `<button role="menuitem" data-act="view" data-v="${k}"><ha-icon icon="${ic}"></ha-icon>${l}<span class="vn">${c}</span></button>`).join("")}</div>` : "";
    const moreBtn = more.length ? `<span class="lmwrap vmwrap"><button class="vtab ${inMore ? "on" : ""}" data-act="vmore" aria-haspopup="true" aria-expanded="${!!s.vmore}">${inMore ? `${inMore[1]}<span class="vn">${inMore[2]}</span>` : "More"}${SVG.down}</button>${menu}</span>` : "";
    const sub = (v === "placed" || v === "approx") && apx ? `<div class="vsub"><button class="vchip ${v === "placed" ? "on" : ""}" data-act="view" data-v="placed">All placed · ${done}</button><button class="vchip ap ${v === "approx" ? "on" : ""}" data-act="view" data-v="approx"><span class="dsh" aria-hidden="true"></span>Approximate · ${apx}</button></div>` : "";
    return `<div class="vnav" role="tablist" aria-label="Device Explorer views">${tab("all", "All", null, v === "all")}${tab("unplaced", "To place", left, v === "unplaced")}${tab("placed", "Placed", done, v === "placed" || v === "approx")}${moreBtn}</div>${sub}`;
  },

  /** 0.14.9.6: the "What is it?" heading of a device (Type filter, Group by Type): one classification everywhere. */
  _whatHead(d) {
    const c = this._headCache || (this._headCache = new Map());
    if (c.has(d.id)) return c.get(d.id);
    const det = this._whatDetected(d);
    const v = this._whatCur(this.deviceOpts[d.id], det) || det;
    const cat = String(v).split(":")[0];
    const h = WHAT.find(([, o]) => o.some(([k]) => k === v)) || WHAT.find(([, o]) => o.some(([k]) => k === `${cat}:`)) || WHAT.find(([, o]) => o.some(([k]) => k.startsWith(`${cat}:`))) || WHAT[WHAT.length - 1];
    c.set(d.id, h[0]);
    return h[0];
  },

  /** A filter menu (handover p. 8, the user's image 1): a checkbox per option, its icon or colour, what's left to place
   * (a green ✓ when all are placed, never a checkbox), Select all / Clear, Done. Empty list = everything. */
  /** One chip per active condition while search & filters are hidden (Group by is not a
   * filter). × clears that condition; "Clear all" from two. */
  _hiddenChipsHtml(plan) {
    const s = this.s;
    const few = (arr, lab) => {
      const v = arr.filter((x) => x !== "__none__").map(lab);
      return v.length > 2 ? `${v.slice(0, 2).join(", ")} +${v.length - 2}` : v.join(", ");
    };
    const c = [];
    const chip = (act, txt) => c.push(`<button class="achip" data-act="${act}" title="Remove this condition">${esc(txt)} ×</button>`);
    if ((s.q || "").trim()) chip("qx", `\u201c${s.q.trim()}\u201d`);
    if (s.type.length) chip("typex", `Type: ${few(s.type, (x) => x) || "none"}`);
    if (s.conn.length) chip("connx", `Connection: ${few(s.conn, (x) => (CONN[x] || {}).label || x) || "none"}`);
    if (s.allFloors && plan && ((plan.kind === "floor" && plan.floor_id) || (plan.site && this.property))) chip("allflx", "All floors");
    if (s.newOnly) chip("newx", "New only");
    if (s.goneOnly) chip("gonex", "No longer in Home Assistant");
    if (s.roomOnly) chip("gonlyx", `Only ${(this.areaById.get(s.roomOnly) || {}).name || "this room"}`);
    if (!c.length) return "";
    return `<div class="achips hidchips">${c.join("")}${c.length > 1 ? `<button class="link" data-act="clearall">Clear all</button>` : ""}</div>`;
  },

  _fmenuHtml(key, scoped, statuses) {
    const s = this.s;
    const counted = scoped.filter((d) => !["skipped", "hiddenroom"].includes(statuses.get(d.id)));
    // 0.14.9.7 (handover image): devices per option, so the ticked ones add up to "Filtered results"; ✓ = all placed.
    const prog = (test) => {
      const items = counted.filter((d) => (!d.loose || d.physical) && test(d));
      const left = items.filter((d) => statuses.get(d.id) === "unplaced").length;
      return { n: items.length, left };
    };
    let opts = [];
    let title = "";
    let icon = "";
    if (key === "type") {
      title = "Device type";
      icon = "mdi:shape-outline";
      opts = WHAT.map(([h]) => [h, h, `<ha-icon icon="${WHAT_HEAD_ICON[h] || "mdi:shape-outline"}"></ha-icon>`, prog((d) => this._whatHead(d) === h)]).filter((o) => o[3].n || s.type.includes(o[0]));
      const q = (s.ftq || "").trim().toLowerCase();
      if (q) opts = opts.filter((o) => o[1].toLowerCase().includes(q));
    } else if (key === "conn") {
      title = "Connection";
      icon = "mdi:wifi";
      opts = CONN_ORDER.map((c) => [c, CONN[c].label, `<span class="dot" style="background:${CONN[c].color}"></span>`, prog((d) => d.conns.includes(c))]).filter((o) => o[3].n || s.conn.includes(o[0]));
    } else {
      title = "Status";
      icon = "mdi:filter-outline";
      opts = STATUSES.map(([k, l]) => [k, l, "", { n: scoped.filter((d) => (k === "new" ? this._isNew(d) && statuses.get(d.id) !== "skipped" : statuses.get(d.id) === k)).length, left: -1 }]).filter((o) => o[3].n || s.status.includes(o[0]));
    }
    const list = s[key];
    const isOn = (v) => !list.length || list.includes(v);
    const rows = opts.map(([v, label, ico, p]) => {
      const on = isOn(v);
      const cnt = p.left === -1 || p.left ? `${p.n}` : `${p.n}<span class="okc" title="All placed">✓</span>`;
      return `<button class="fopt" role="menuitemcheckbox" aria-checked="${on}" data-act="fchk" data-key="${key}" data-val="${esc(v)}"><span class="fck ${on ? "on" : ""}">${on ? SVG.check : ""}</span>${ico}<span class="fl2">${esc(label)}</span><span class="fcnt">${cnt}</span></button>`;
    }).join("");
    const all = opts.map((o) => o[0]).join("|");
    return `<div class="pop fmenu" role="menu" data-all="${esc(all)}"><div class="fmh"><ha-icon icon="${icon}"></ha-icon><b>${title}</b></div>
      ${key === "type" ? `<input class="search" id="ftq" type="search" placeholder="Find type…" value="${esc(s.ftq || "")}" aria-label="Find type">` : ""}
      ${opts.length > 1 ? `<div class="fsel">${this._selTools(opts.filter((o) => isOn(o[0])).length, opts.length, "popall", "popnone")}</div>` : ""}
      <div class="fopts">${rows || `<p class="fnone">Nothing to choose.</p>`}</div>
      <button class="btn primary fdone" data-act="closepop">Done</button></div>`;
  },

  /** 0.11: "Energy points" at the top of Devices to place: the electrical panel (always) and the solar / battery
   *  box (when Home Assistant's Energy has one). Click, then click on the plan; drop one back here to remove it. */
  /** The real thing behind an Energy point: the device of the grid meter / solar / battery sensor, or the
   *  sensor itself when it has no device (helpers); null when HA's Energy names none. */
  _eReal(role) {
    return this._eReals(role)[0] || null;
  },

  /** All real devices behind a point (several grid meters in one board: all of them), in Energy's order. */
  _eReals(role) {
    const out = [];
    for (const stat of (this._eStats || {})[role] || []) {
      const en = this._hass && this._hass.entities && this._hass.entities[stat];
      const d = (en && en.device_id && this.byId.get(en.device_id)) || this.byId.get(`entity:${stat}`);
      if (d && !out.includes(d)) out.push(d);
    }
    return out;
  },

  /** 0.11: Energy points. To place: at the top of the list. Placed: at the bottom, with ✓ on plan, like any
   *  placed device. A real device looks like itself (its icon and name, as on the plan); a point you set uses the
   *  point's icon, dashed. The house grid comes from Home Assistant's Energy (Grid), never from a bond: a bond only
   *  seats more grid meters at the panel. */
  _energyPtsHtml(placed) {
    if (!this.work) return [];
    const need = [];
    const tag = (k) => `<span class="ico av eptag ${k === "__energy_panel" ? "" : k === "__energy_battery" ? "bat" : "src"} dummy"><ha-icon icon="${EPT_ICON[k]}"></ha-icon></span>`;
    const ok = this._stat("ok", "on plan");
    const rows = [];
    for (const k of Object.keys(EPTS)) {
      const reals = this._eReals(k);
      const dummyOn = !!this.work.anchors[k];
      if (!(this._eHas || {})[k] && !dummyOn && !reals.length) continue; // only what HA's Energy has (the panel always)
      const role = EPTS[k][0];
      const lead = reals[0];
      if (lead && !dummyOn) {
        const st = this._status(lead);
        const on = st !== "unplaced";
        if (!on) need.push(role);
        if (on === placed) rows.push(this._rowHtml(lead, st, { role, title: EPTS[k][1] }));
      } else {
        // A point you set: when there's no real one in HA, or it was set before the real one came.
        const rname = lead ? lead.name : "";
        const rep = lead && dummyOn ? `<button class="rep" data-act="ereplace" data-id="${k}" title="Put ${esc(rname)} where this point is, and remove the point">Replace with ${esc(rname)}</button>` : "";
        if (!dummyOn) need.push(role);
        if (dummyOn === placed) rows.push(`<div class="row ${dummyOn ? "done" : "todo"} ${this.s.placingRoom === k ? "sel" : ""}"><button class="main" data-act="pickroom" data-id="${k}" title="${esc(EPTS[k][1])}">${tag(k)}<span class="rtxt"><span class="rname">${esc(role)}</span><span class="rmeta"><span>${dummyOn ? "a point you set · drag to move" : "click, then click its spot"}</span></span></span>${dummyOn ? ok : ""}</button>${rep}</div>`);
      }
      // More grid meters in the same board: bonded onto the panel (they stay full devices).
      const panelAt = lead && this.work.positions[lead.id] ? lead : null;
      for (const m of k === "__energy_panel" ? reals.slice(1) : []) {
        const st = this._status(m);
        const bonded = !!(panelAt && this._bondOf(m.id) && this._bondOf(m.id) === this._bondOf(panelAt.id));
        if (bonded !== placed) continue;
        const btn = bonded ? "" : panelAt ? `<button class="rep" data-act="ebond" data-id="${esc(m.id)}" title="Seat it at the panel: one marker, it stays a full device">Bond to the panel</button>` : `<span class="rep note">Bond to the panel once the panel is placed</span>`;
        rows.push(this._rowHtml(m, bonded ? "placed" : st === "placed" ? "unplaced" : st, { role: `${role} · grid meter`, title: EPTS[k][1], after: btn }));
      }
    }
    this._eNeed = need;
    return rows;
  },

  /** 0.14.9.7: anchors the card's overlays need (Energy: electrical panel, solar, battery) in ONE collapsed
   *  group at the end of the list; points still to place are announced in one line at the top. With all of them
   *  placed the group can be put away (×), until one is missing again; ⋯ → Show overlay points, or search. */
  _overlayPts(searching) {
    if (!this.work) return { need: "", group: "" };
    const todo = this._energyPtsHtml(false);
    const need = (this._eNeed || []).slice();
    const done = this._energyPtsHtml(true);
    const all = todo.concat(done);
    if (!all.length) return { need: "", group: "" };
    const s = this.s;
    const q = s.q.trim().toLowerCase();
    const hidden = s.optsHidden && !todo.length && !(searching && /energy|panel|solar|battery|meter|overlay/.test(q));
    // 0.15.8: a switch: the first tap opens Overlay points and brings it into view, the second closes it
    const shownO = !this.s.optsHidden && this.s.collapsed["opts:all"] === false;
    const needHtml = need.length && !searching && !this.s.nbOff.need ? this._noticeHtml({ act: "optsopen", exp: shownO, lead: `<ha-icon icon="mdi:flash"></ha-icon>`, title: `Energy overlay needs: ${esc(need.join(" · "))}`, sub: "Where its flow lines start", go: "Place ›", xv: "need", xt: "Close for now. You find Overlay points at the bottom of the Device Explorer." }) : "";
    if (hidden) return { need: needHtml, group: "" };
    const key = "opts:all";
    const open = searching || s.collapsed[key] === false;
    const x = !todo.length ? `<button class="small" data-act="optshide" title="Hide from the list (⋯ → Show overlay points brings them back)" aria-label="Hide overlay points from the list">✕</button>` : "";
    // 0.15 #7: a shortcut card like the others; it opens its points in place.
    const group = this._scutHtml("group", key, "mdi:flash", "Overlay points", `Energy · ${done.length} on the plan${todo.length ? ` · <span class="tp">${todo.length} to place</span>` : ""}`, { cls: `opts ${open ? "open" : ""}`, extra: x, expanded: open }) + (open ? `<div class="scrows">${all.join("")}</div>` : "");
    return { need: needHtml, group };
  },

  /** 0.14.9.9: the group a device is listed under (Group by Room / Type / Connection); also the plan's focus. */
  _gkey(d) {
    const g = this.s.groupBy;
    if (d.split) return g === "room" ? this._spotRoom(d.id) || "__none" : g === "conn" ? ((this.byId.get(d.of) || {}).conns || [])[0] || "other" : this._whatHead(this.byId.get(d.of) || d);
    return d.loose && !d.physical ? "__loose" : g === "conn" ? d.conns[0] || "other" : g === "type" ? this._whatHead(d) : d.area_id || "__none";
  },

  /** 0.14.9.9: one way to show counts everywhere: "10 left · ✓ 20 · ⊘ 3", only the parts above 0, the
   * words in the tooltip. `inline` for row meta lines (no pill). */
  _cntHtml(left, placed, skipped, inline = false) {
    const parts = [];
    const tip = [];
    const add = (n, html, word) => {
      if (!n) return;
      parts.push(html);
      tip.push(`${n} ${word}`);
    };
    add(left, `<span class="cl">${left} to place</span>`, "to place");
    add(placed, `<span class="cp">✓ ${placed}</span>`, "placed");
    add(skipped, `<span class="cs"><ha-icon icon="mdi:eye-off-outline"></ha-icon>${skipped}</span>`, "skipped");
    if (!parts.length) return "";
    return `<span class="${inline ? "cnt3 in" : "gcnt cnt3"}" title="${tip.join(" · ")}">${parts.join('<i aria-hidden="true">·</i>')}</span>`;
  },

  /** A collapsible group header: icon tile, name, a count ("N left" / ✓), chevron; extra buttons when open. */
  /** 0.15.19 (rule 27, R-1): a room's tile in a list: its icon in its own colour. One component for every room list. */
  _roomTile(k, name) {
    const c = this._roomCol(k);
    return `<span class="gico" style="color:${c};background:color-mix(in srgb, ${c} 16%, transparent)"><ha-icon icon="${esc(this._roomIco(k, name))}"></ha-icon></span>`;
  },

  _gheadHtml(key, open, { icon = "", name, count = "", sub = "", extra = "", cls = "", room = "", gk = "" }) {
    return `<div class="ghead ${open ? "open" : ""} ${cls}"${room ? ` data-room="${esc(room)}"` : ""}${gk ? ` data-gk="${esc(gk)}"` : ""}><button class="gtog" data-act="group" data-key="${esc(key)}" data-open="${open ? 1 : 0}" aria-expanded="${open}">${icon}<span class="gname"><b>${esc(name)}</b>${sub ? `<small>${sub}</small>` : ""}</span>${count}</button>${extra}<button class="gchev" data-act="group" data-key="${esc(key)}" data-open="${open ? 1 : 0}" aria-expanded="${open}" aria-label="${open ? "Close" : "Open"} ${esc(name)}">${SVG.chev}</button></div>`;
  },

  /** 0.15 #7: a shortcut card under the rooms (soft grey, plain icon, title + a line, ›). */
  _scutHtml(act, v, icon, name, line, { cls = "", extra = "", expanded = null } = {}) {
    return `<div class="scut ${cls}"><button class="scb" data-act="${act}" data-v="${esc(v)}" data-key="${esc(v)}" data-open="${expanded ? 1 : 0}"${expanded != null ? ` aria-expanded="${expanded}"` : ""}><ha-icon icon="${icon}"></ha-icon><span class="gname"><b>${esc(name)}</b><small>${line}</small></span></button>${extra}<button class="gchev" data-act="${act}" data-v="${esc(v)}" data-key="${esc(v)}" data-open="${expanded ? 1 : 0}" tabindex="-1" aria-hidden="true">${SVG.chev}</button></div>`;
  },

  /** 0.15 #7: all skipped devices (and those of hidden rooms) in one place: a shortcut to the Skipped view. */
  _skippedGroupHtml(devs) {
    if (!devs.length) return "";
    return this._scutHtml("view", "skipped", "mdi:eye-off-outline", "Skipped devices", `${devs.length} skipped · nothing changes in Home Assistant`);
  },

  _listHtml(shown, statuses) {
    const s = this.s;
    // 0.15.8: a search with matches in another tab says where they are
    if (!shown.length && s.q.trim() && s.status.length && this._sAll) return `<p style="padding:20px 14px;margin:0;font-size:14px;color:var(--df-sec)">Nothing in this view · <button class="link" data-act="view" data-v="all">${this._sAll} in All</button></p>`;
    if (!shown.length) return `<p style="padding:20px 14px;margin:0;font-size:14px;color:var(--df-sec)">${s.q.trim() ? `Nothing found for “${esc(s.q.trim())}”. Try part of the name or the entity id (e.g. <i>dryer</i> or <i>binary_sensor.</i>).` : "No devices match."} ${this._filtering() || s.roomOnly ? '<button class="link" data-act="clearall">Clear search and filters</button>' : ""}</p>`;
    const groups = new Map();
    const keyOf = (d) => this._gkey(d);
    const nameOf = (k) => (k === "__loose" ? "Entities without a device" : s.groupBy === "conn" ? (CONN[k] || CONN.other).label : s.groupBy === "type" ? k : k === "__none" ? "No area assigned" : (this.areaById.get(k) || {}).name || k);
    for (const d of shown) {
      const k = keyOf(d);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(d);
    }
    const rank = { unplaced: 0, approx: 1, elsewhere: 2, placed: 3, hiddenroom: 4, skipped: 5 };
    // 0.14.9.9: skipped devices per group, for "N left · ✓ N · ⊘ N" (they are listed in the Skipped group).
    const skipN = new Map();
    if (!s.status.length) for (const d of this.devices) if (this.skipped.has(d.id) && this._inScope(d) && this._counted(d) && (!d.loose || d.physical)) skipN.set(keyOf(d), (skipN.get(keyOf(d)) || 0) + 1);
    const arr = [...groups.entries()].map(([k, items]) => {
      items.sort((a, b) => rank[statuses.get(a.id)] - rank[statuses.get(b.id)] || a.name.localeCompare(b.name));
      const todo = items.filter((d) => statuses.get(d.id) === "unplaced").length;
      return { k, name: nameOf(k), items, todo };
    });
    arr.sort((a, b) => (a.k === "__loose") - (b.k === "__loose") || (a.k === "__none") - (b.k === "__none") || b.todo - a.todo || a.name.localeCompare(b.name));
    const searching = !!s.q.trim();
    const one = arr.length === 1;
    const sections = !searching && !s.status.length;
    const newOf = (d) => this._isNew(d) && statuses.get(d.id) !== "skipped";
    const groupHtml = (g) => {
      const key = `${s.groupBy}:${g.k}`;
      // Groups start collapsed; open while searching, when there is only one group, or when opened by you.
      const open = searching || one ? true : s.collapsed[key] === false;
      const room = s.groupBy === "room" && !g.k.startsWith("__");
      const stOf = (d) => statuses.get(d.id);
      // 0.15 #5: line 2 = ✓ placed (green) · ◌ approximate (amber) · N new (blue) · skipped (grey, opens the
      // Skipped view for this group); right: "N left" (blue pill) or "All placed" (green).
      // A group row counts every status it holds, in every view (Skipped view too).
      const cnt = (st) => g.items.filter((d) => !d.split && stOf(d) === st).length; // 0.15.2: parts listed, not counted
      const nOk = cnt("placed");
      const nAp = cnt("approx");
      const nEl = cnt("elsewhere");
      const nHid = cnt("hiddenroom");
      const nNew = g.items.filter(newOf).length;
      const nSk = Math.max(skipN.get(g.k) || 0, cnt("skipped"));
      const elsN = this._plan() && this._plan().site ? "in the house" : "on another floor";
      const line = [
        nOk ? `<span class="cp">✓ ${nOk}</span>` : "",
        nAp ? `<span class="ca" title="${nAp} approximate"><i class="dsh" aria-hidden="true"></i>${nAp}</span>` : "",
        nNew ? `<span class="cn">${nNew} new</span>` : "",
        nEl ? `<span class="ce" title="${nEl} ${elsN}"><ha-icon icon="mdi:layers-outline"></ha-icon>${nEl}</span>` : "",
        nSk ? `<span class="cs lk" role="link" tabindex="0" data-act="skipview" data-id="${esc(g.k)}" title="${nSk} skipped · show them"><ha-icon icon="mdi:eye-off-outline"></ha-icon>${nSk}</span>` : "",
        nHid ? `<span class="cs" title="${nHid} in a hidden room">${nHid} in a hidden room</span>` : "",
      ].filter(Boolean).join("");
      const right = g.todo ? `<span class="lpill">${g.todo} to place</span>` : g.items.some((d) => ["placed", "approx"].includes(stOf(d))) ? `<span class="allok">All placed</span>` : "";
      let icon = "";
      if (room) icon = this._roomTile(g.k, g.name); else if (s.groupBy === "type" && !g.k.startsWith("__")) icon = `<span class="gico"><ha-icon icon="${WHAT_HEAD_ICON[g.k] || "mdi:shape-outline"}"></ha-icon></span>`;
      else if (s.groupBy === "conn" && !g.k.startsWith("__")) icon = `<span class="gico"><span class="dot" style="background:${(CONN[g.k] || CONN.other).color}"></span></span>`;
      else icon = `<span class="gico"><ha-icon icon="${g.k === "__loose" ? "mdi:code-braces" : "mdi:help-circle-outline"}"></ha-icon></span>`;
      let extra = "";
      if (open && room) {
        const m = s.gmenu === g.k ? `<div class="lmenu" role="menu">
            <button role="menuitem" data-act="gonly" data-id="${esc(g.k)}"><ha-icon icon="mdi:filter-outline"></ha-icon>Show only this room</button>
            <button role="menuitem" data-act="gshape" data-id="${esc(g.k)}"><ha-icon icon="mdi:vector-polygon"></ha-icon>${(this.work && (this.work.shapes || {})[g.k]) ? "Edit the room shape" : "Draw the room shape"}</button></div>` : "";
        // 0.15 #10: the room's Auto-place and skip-the-rest on its header, in every view.
        const pinned = this.work && this.work.anchors[g.k];
        const tools = g.todo ? `${pinned ? `<button class="small gauto" data-act="gauto" data-id="${esc(g.k)}" title="Auto-place the ${g.todo} not on the plan inside ${esc(g.name)}" aria-label="Auto-place in ${esc(g.name)}"><ha-icon icon="mdi:auto-fix"></ha-icon></button>` : ""}<button class="small" data-act="gskip" data-id="${esc(g.k)}" title="Skip the ${g.todo} not on the plan in ${esc(g.name)} (nothing changes in Home Assistant)" aria-label="Skip the ${g.todo} not on the plan in ${esc(g.name)}">${SVG.skip}</button>` : "";
        extra = `<span class="gacts">${tools}<span class="lmwrap"><button class="small" data-act="gmenu" data-id="${esc(g.k)}" aria-label="More for ${esc(g.name)}" aria-expanded="${s.gmenu === g.k}">⋯</button>${m}</span></span>`;
      }
      let rows = "";
      if (open) {
        const rowsOf = (list) => {
          list.forEach((d) => this._shownOrder.push(d.id));
          return list.map((d) => this._rowHtml(d, stOf(d))).join("");
        };
        if (sections) {
          // 0.15 #6: To place, then Placed; skipped devices are not here (the Skipped view has them).
          const todoL = g.items.filter((d) => stOf(d) === "unplaced");
          const doneL = g.items.filter((d) => stOf(d) !== "unplaced");
          const sec = (k, ic, label, list) => {
            if (!list.length) return "";
            const sk = `${key}:${k}`;
            const so = s.collapsed[sk] !== true;
            return `<div class="gsec ${k}"><div class="gsh"><button class="gstog" data-act="group" data-key="${esc(sk)}" data-open="${so ? 0 : 1}" aria-expanded="${so}"><ha-icon icon="${ic}"></ha-icon><b>${label}</b><span class="vn">${list.length}</span>${SVG.chev}</button></div>${so ? rowsOf(list) : ""}</div>`;
          };
          rows = sec("todo", "mdi:map-marker-outline", "To place", todoL) + sec("done", "mdi:check-circle-outline", "Placed", doneL);
        } else rows = rowsOf(g.items);
      }
      return `<div class="grp ${room ? "room" : ""}">${this._gheadHtml(key, open, { icon, name: g.name, sub: line ? `<span class="cline">${line}</span>` : "", count: right, extra, room: room ? g.k : "", gk: g.k })}${rows}</div>`;
    };
    // Groups with work to do first; finished groups wait in "Completed groups" (All view only, not while searching or
    // filtering: GN-1, a filter's results are never folded away)
    const fold = !searching && !this._filtering() && !s.status.length && !one;
    const doneG = fold ? arr.filter((g) => !g.todo && !g.k.startsWith("__")) : [];
    const todoG = arr.filter((g) => !doneG.includes(g));
    const out = todoG.map(groupHtml).join("");
    this._doneCard = "";
    if (doneG.length) {
      // 0.15 #7: a shortcut card; it opens the finished groups under it.
      const key = "done:groups";
      const open = s.collapsed[key] === false;
      this._doneCard = this._scutHtml("group", key, "mdi:check-circle-outline", "Completed groups", `${doneG.length} group${doneG.length > 1 ? "s" : ""} · all placed`, { cls: `done ${open ? "open" : ""}`, expanded: open }) + (open ? `<div class="scrows">${doneG.map(groupHtml).join("")}</div>` : "");
    }
    return out;
  },

  /** A device row: drag handle, icon tile, name over "connection · type", one action, and ›. */
  _rowHtml(d, st, ep) {
    const s = this.s;
    let bat = "";
    if (d.battery_entity && this._hass && this._hass.states[d.battery_entity]) {
      const v = Number(this._hass.states[d.battery_entity].state);
      if (!Number.isNaN(v)) bat = `<span class="badge ${v <= 15 ? "bat-low" : "bat"}">${Math.round(v)}%</span>`;
    }
    const other = st === "elsewhere" ? this._otherFloorPlan(d) : null;
    // 0.15 #4 / #6: the status on the right, in its colour (to place: blue pin; placed: green ✓; approximate: amber dashed).
    const stat = {
      unplaced: this.s.placing === d.id ? "" : `<span class="rst tp" title="To place: click it, then click on the plan"><ha-icon icon="mdi:map-marker-outline"></ha-icon></span>`,
      placed: `<span class="rst ok" title="On the plan · confirmed">✓</span>`,
      approx: `<span class="rst ap" title="Approximate: drag it to the exact spot"><i class="dsh"></i></span>`,
      skipped: `<span class="rst sk" title="Skipped · nothing changes in Home Assistant"><ha-icon icon="mdi:eye-off-outline"></ha-icon></span>`,
      hiddenroom: `<span class="rst sk" title="Its room is hidden on this plan"><ha-icon icon="mdi:eye-off-outline"></ha-icon></span>`,
      elsewhere: `<span class="rst el" title="${esc(this._plan() && this._plan().site ? `In ${this._houseName()} · ${(other || {}).name || ""}` : `On ${(other || {}).name || "another floor"}`)}"><ha-icon icon="mdi:layers-outline"></ha-icon></span>`,
    }[st] || "";
    const isNew = this._isNew(d) && st !== "skipped" ? `<span class="badge newtag"><i class="newdot"></i>New</span>` : "";
    const done = ["placed", "approx", "elsewhere", "skipped", "hiddenroom"].includes(st);
    const area = (s.groupBy !== "room" || s.q.trim()) && d.area_name ? `<span>${esc(d.area_name)}</span>` : "";
    const hitName = this._matchedEntity(d);
    // #91: an entity of a device matched: say it's part of the device (and where it acts).
    const hitEnt = hitName && (d.entities || []).find((x) => x.name === hitName || x.entity_id === hitName);
    const hitSpot = hitEnt && this.work && this.work.positions[`entity:${hitEnt.entity_id}`];
    const hit = hitName ? `<span class="hit">${esc(hitName)} · ${hitSpot ? "placed where it acts" : hitEnt && this._switchables(d).includes(hitEnt) && this.work && this.work.positions[d.id] ? "part of this device · can sit where it acts" : "part of this device"}</span>` : "";
    const ent = d.loose ? `<span>${esc(d.entity_id)}</span>` : "";
    const rb = this.work && this.work.positions[d.id] && this._bondOf(d.id);
    const parts = d.parts && d.parts.length ? `<span style="color:var(--df-ok)">🔗 Bonded ×${d.parts.length + 1}</span>` : rb ? `<span style="color:var(--df-ok)" title="${esc(this._bondName(rb))}">🔗 Bonded</span>` : "";
    const kind = d.loose ? "" : [(CONN[(d.conns || [])[0]] || {}).label, this._whatHead(d)].filter(Boolean).join(" · ");
    // 0.15.2 Device parts: "⑂ 2 controllable parts" / "⑂ 8 parts · 5 placed" under a controller (placed only).
    const prt = !d.loose && this.work && this.work.positions[d.id] ? this._partsOf(d) : null;
    const nP = prt ? this._splitSpots(d.id).length : 0;
    const ofDev = d.split ? this.byId.get(d.of) : null;
    const partsLn = prt ? `<span style="color:var(--df-parts)">⑂ ${nP ? `${prt.length} parts · ${nP} placed` : `${prt.length} controllable parts`}</span>`
      : ofDev ? `<span style="color:var(--df-parts)">⑂ part of ${esc(ofDev.name)}</span>` : "";
    const meta = (ep ? `<span>${esc(ep.role)}</span>` : kind ? `<span>${esc(kind)}</span>` : "") + isNew + bat + area + parts + partsLn + ent + hit;
    const drag = st !== "skipped";
    let act = "";
    if (!ep) {
      if (st === "skipped") act = `<button class="small rtxtbtn" data-act="rowunskip" data-id="${esc(d.id)}" title="Put it back on the list">Restore</button>`;
      else if (st === "hiddenroom" && d.area_id) act = `<button class="small rtxtbtn" data-act="unignore" data-id="${esc(d.area_id)}" title="Show its room on this plan again">Show room</button>`;
      else if (st === "elsewhere" && other) act = `<button class="small rtxtbtn" data-act="plan" data-id="${esc(other.id)}" title="Open ${esc(other.name)}">Open ${esc(other.name)}</button>`;
    }
    const faded = st === "skipped" || st === "hiddenroom";
    return `<div class="row ${done ? "done" : "todo"} ${faded ? "faded" : ""} ${s.sel === d.id || s.placing === d.id ? "sel" : ""}" draggable="${drag ? "true" : "false"}" data-dev="${esc(d.id)}">
      ${drag ? `<span class="grip" aria-hidden="true"><ha-icon icon="mdi:drag-vertical"></ha-icon></span>` : `<span class="grip"></span>`}
      <button class="main" data-act="pick" data-id="${esc(d.id)}" title="${esc(ep ? ep.title : this._pl(d))}">${ep ? `<span class="ico av">${this._iconHtml(d)}</span>` : this._avatarHtml(d)}
        <span class="rtxt"><span class="rname">${esc(this._pl(d))}</span>${meta ? `<span class="rmeta">${meta}</span>` : ""}</span>${stat}</button>
      ${act}<button class="small rgo" data-act="selid" data-id="${esc(d.id)}" title="Open its settings" aria-label="Open ${esc(d.name)}">›</button>${(ep && ep.after) || ""}</div>`;
  },

  // ------------------------------------------------------- light shapes (#74)
  _realW() {
    const p = this._plan();
    const sc = this._scale();
    return sc.x && p && p.width ? sc.x * p.width : null;
  },

  _defaultShape(type, lamp = true) {
    const W = this._realW();
    const m = (v, pct) => (W ? (v / W) * 100 : pct);
    if (type === "spot") return lamp ? { type, r: m(0.8, 3.5) } : { type, r: m(0.5, 2.2) };
    if (type === "strip") return { type, r: m(0.5, 2.5) };
    if (type === "screen") return { type, r: m(2.5, 10), a: 20 };
    if (type === "drum") return { type, r: m(0.25, 1.4) };
    if (type === "line") return { type, r: 0 };
    if (type === "panel") return { type, w: m(1.2, 6) };
    if (type === "wall") return { type, r: m(1.2, 5), a: 90 };
    if (type === "none") return { type };
    return { type: "bulb", r: m(1.5, 6) };
  },

  /** Type filter: its own group, and "Lights" also for anything with a light (wall switches with light channels). */
  _inType(d, t) {
    if (WHAT_HEAD_ICON[t]) return this._whatHead(d) === t; // 0.14.9.6: the "What is it?" headings
    if ((d.category || d.group) === t) return true;
    return t === "lights" && !d.category && !d.split && (d.entities || []).some((x) => x.domain === "light");
  },

  /** Light entities of a device that are NOT placed elsewhere (#106). */
  _ownLights(d) {
    const spots = new Set(this._splitSpots(d.id).map((k) => k.slice(7)));
    return (d.entities || []).filter((x) => x.domain === "light" && !spots.has(x.entity_id));
  },

  /** #115: an AC / thermostat on the plan (its own climate entity, or a split climate spot). */
  _climateEnt(id) {
    const d = this.byId.get(id);
    if (!d) return null;
    if (d.split || d.loose) return String(d.entity_id || "").startsWith("climate.") ? d.entity_id : null;
    const spots = new Set(this._splitSpots(d.id).map((k) => k.slice(7)));
    const e = (d.entities || []).find((x) => x.domain === "climate" && !spots.has(x.entity_id));
    return e ? e.entity_id : null;
  },

  /** Can it cool (an AC)? Heat-only climates (radiators) get a warm glow on the card instead of a cone. */
  _canCool(eid) {
    const st = eid && this._hass && this._hass.states[eid];
    const modes = (st && st.attributes.hvac_modes) || [];
    return modes.includes("cool") || modes.includes("heat_cool") || modes.includes("dry") || modes.includes("fan_only");
  },

  /** The AC's air-flow cone: stored, or a default pointing into the room. */
  _air(id) {
    const pos = this.work.positions[id];
    if (!pos) return null;
    const W = this._realW();
    const R = this._ratio();
    const d = this.byId.get(id);
    let a = 90;
    const anc = d && d.area_id && this.work.anchors[d.area_id];
    if (anc && (Math.abs(anc.x - pos.x) > 0.5 || Math.abs(anc.y - pos.y) > 0.5)) a = Math.round((Math.atan2((anc.y - pos.y) / R, anc.x - pos.x) * 180) / Math.PI);
    const def = { a, r: W ? (2 / W) * 100 : 10, s: 60, L: W ? (0.8 / W) * 100 : 4 };
    if (pos.air && pos.air.type === "none") return { type: "none", ...def, x: pos.x, y: pos.y };
    return { type: "cone", ...def, ...(pos.air || {}), x: pos.x, y: pos.y, auto: !pos.air };
  },

  /** The stored part of an air flow (direction, reach, spread and, when drawn, the unit's line). */
  _airKeep(c) {
    const o = { a: c.a, r: c.r, s: c.s };
    if (c.x1 != null) Object.assign(o, { x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2 });
    return o;
  },

  _airSvg(c, sel) {
    if (!c || c.type === "none") return "";
    // 0.7.7: a trapezoid from the unit's line on the wall (the line itself drawn solid).
    const g = airGeom(c, this._ratio());
    const f = (q) => `${(q[0] * 10).toFixed(1)},${(q[1] * 10).toFixed(1)}`;
    return `<polygon points="${f(g.e1)} ${f(g.f1)} ${f(g.f2)} ${f(g.e2)}" fill="rgba(79,163,255,${sel ? ".16" : ".07"})" stroke="#4fa3ff" stroke-width="${sel ? 2 : 1.2}" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/><line x1="${(g.e1[0] * 10).toFixed(1)}" y1="${(g.e1[1] * 10).toFixed(1)}" x2="${(g.e2[0] * 10).toFixed(1)}" y2="${(g.e2[1] * 10).toFixed(1)}" stroke="#4fa3ff" stroke-width="${sel ? 4 : 2.5}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  },
});
