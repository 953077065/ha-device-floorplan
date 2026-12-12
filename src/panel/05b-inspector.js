/* 0.15 step 1: the Device Inspector shell. One layout for every kind of item: a header (name, chips,
 * "What is it?", quick actions), collapsible sections with a live summary, and a footer for destructive actions.
 * The sections hold today's controls (moved 1:1); open / closed is UI state of this session only (never saved). */
Object.assign(DeviceFloorplanPanel.prototype, {

  /** 0.14.9.6 (handover p. 33): open / closed is kept PER ITEM (a bond as one item), this session only. */
  _isecItem() {
    const s = this.s;
    const sel = String(s.sel || "");
    if (sel.startsWith("ph:")) return sel;
    const b = sel && this.work && this.work.positions[sel] && this._bondOf(sel);
    return b && s.memberView !== sel ? `bond:${b[0]}` : sel;
  },

  /** An item starts collapsed on its first visit; a device placed in this session opens Position & placement. */
  _isOpen(key, def = false) {
    const it = this._isecItem();
    const o = (this.s.isecs || {})[it];
    if (o && key in o) return o[key];
    if (key === "pos" && this._placedNow && this._placedNow.has(it)) return true;
    return def;
  },

  _setOpen(keys, on) {
    const it = this._isecItem();
    const cur = (this.s.isecs || {})[it] || {};
    this.s.isecs = { ...(this.s.isecs || {}), [it]: { ...cur, ...Object.fromEntries(keys.map((k) => [k, on])) } };
  },

  /** A direct edit on the plan (a light handle, the picture) opens its section and moves the focus to it. */
  _openSec(key) {
    if (!this._isOpen(key)) this._setOpen([key], true);
    this._focusSec = key;
  },

  /** One collapsible section. `body` is only built when the section is open. */
  _isec(key, { title, sum, icon, body, cls = "", def = false }) {
    // H21: every section a card draws is noted, so Collapse all / Expand all act on exactly these (any card)
    const it = this._isecItem(), seen = this._isecSeen || (this._isecSeen = new Map());
    if (!seen.has(it)) seen.set(it, new Map());
    seen.get(it).set(key, def);
    const open = this._isOpen(key, def);
    const inner = open ? dfTermsP(typeof body === "function" ? body() : body) : ""; // TX-1: DF terms in its sentences
    return `<section class="isec ${cls} ${open ? "open" : ""}"><button class="ish" data-act="isec" data-key="${key}" aria-expanded="${open}"><span class="isi"><ha-icon icon="${icon}"></ha-icon></span><span class="ist"><b>${esc(title)}</b>${sum ? `<small>${esc(sum)}</small>` : ""}</span><span class="ichev">${SVG.down}</span></button>${open ? `<div class="isb">${inner}</div>` : ""}</section>`;
  },

  /** The header: back link, icon + name + sub, chips, "What is it?", quick and primary actions, active hints. */
  _ihead({ back = "", icon, name, sub, chips = "", what = "", quick = [], primary = [], hint = "" }) {
    const keys = [...((this._isecSeen && this._isecSeen.get(this._isecItem())) || new Map())];
    const anyOpen = keys.some(([k, d]) => this._isOpen(k, d));
    // 0.14.9.7 (handover pp. 4–7): only the × closes (back to the list); "‹ Back to bond" stays for bond members.
    return `<div class="ihd">${back}
      <div class="top"><span class="ico iico">${icon}</span><div style="flex:1;min-width:0">${name}<div class="sub">${sub}</div></div>
      <button class="small" data-act="iall" data-v="${anyOpen ? "0" : "1"}" title="${anyOpen ? "Collapse all" : "Expand all"}" aria-label="${anyOpen ? "Collapse all" : "Expand all"}">${anyOpen ? "⊟" : "⊞"}</button>
      <button class="small" data-act="desel" title="Back to the list" aria-label="Back to the list">${SVG.close}</button></div>
      ${chips ? `<div class="ichips">${chips}</div>` : ""}${what}
      ${primary.length || quick.length ? `<div class="acts">${primary.join("")}${quick.join("")}</div>` : ""}${hint}</div>`;
  },

  /** 0.15.11 (John 9 Dec): the bottom of a card holds one action, left aligned (no buttons on the right): icon, red
   *  label, a grey line saying what happens. */
  _ifoot(a) {
    return a ? `<div class="ift ift1">${this._iact(a)}</div>` : "";
  },

  _ichip(text, cls = "", tip = "") {
    return tip ? `<span class="ichipw"><span class="ichip ${cls}">${esc(text)}</span>${this._tip(tip)}</span>` : `<span class="ichip ${cls}">${esc(text)}</span>`;
  },

  // ------------------------------------------------------------------ "What is it?" (0.15 #8)
  /** What Home Assistant tells us it is: a menu line "category:sub". */
  _whatDetected(d) {
    if (!d) return "other:";
    const appl = this._applType(d.id);
    if (appl) return `appliances:${appl}`;
    // 0.15.4: what device identification found, unless the device keeps the category an older version gave it
    if (d.ident && !d.pinned && !d.loose && !d.split && d.ident.line) return this._identWhat(d);
    if (PRINTER_INTS.includes(d.integration)) return "appliances:printer";
    const cat = d.category_auto || d.group || "other";
    const ents = d.loose || d.split ? [d.entity_id] : (d.entities || []).map((e) => e.entity_id);
    const doms = new Set(ents.map((e) => String(e || "").split(".")[0]));
    const dcs = new Set(ents.map((e) => { const st = this._hass && this._hass.states[e]; return st && st.attributes ? st.attributes.device_class : null; }).filter(Boolean));
    const pick = (sub) => `${cat}:${sub}`;
    switch (cat) {
      case "lights": return pick("light");
      case "plugs_switches": return pick("plug");
      case "climate": return doms.has("fan") && !doms.has("climate") ? pick("fan") : doms.has("humidifier") ? "appliances:dehumidifier" : doms.has("climate") || doms.has("water_heater") ? pick("ac") : pick("");
      case "covers": return dcs.has("garage") || dcs.has("gate") ? "contacts:garage" : pick("shutter");
      case "contacts": return dcs.has("garage_door") ? pick("garage") : dcs.has("window") ? pick("window") : dcs.has("door") || dcs.has("opening") ? pick("door") : pick("");
      case "security": return doms.has("lock") ? pick("lock") : doms.has("alarm_control_panel") ? pick("alarm") : pick("");
      case "safety": return pick("smoke");
      case "cameras": return pick("camera");
      case "media": return dcs.has("tv") ? pick("tv") : dcs.has("speaker") ? pick("speaker") : pick("");
      case "motion": return pick("motion");
      case "sensors": return dcs.has("temperature") || dcs.has("humidity") ? pick("temp") : pick("");
      case "moving": return d.integration === "mobile_app" ? pick("phone") : doms.has("lock") && doms.has("device_tracker") ? pick("car") : pick("");
      case "network": return pick("router");
      case "buttons": return pick("remote");
      case "garden": return doms.has("valve") ? pick("valve") : d.integration === "plant" ? pick("plant") : pick("");
      default: return pick("");
    }
  },

  /** The menu line that stands for a stored choice (category + appliance / kind); "" = the detected one. */
  _whatCur(o, det = "") {
    if (!o || (!o.category && !o.appliance && !o.kind)) return "";
    const cat = o.category || (o.appliance ? "appliances" : "");
    if (o.kind === "other") return `${cat}:`;
    const exact = `${cat}:${o.appliance || o.kind || ""}`;
    if ((o.appliance || o.kind) && WHAT_LABEL[exact]) return exact;
    // Chosen before 0.15 (a category only): the detected line when it is of that category, else its first line.
    if (String(det).startsWith(`${cat}:`) && WHAT_LABEL[det]) return det;
    return Object.keys(WHAT_LABEL).find((k) => k.startsWith(`${cat}:`)) || exact;
  },

  _whatLabel(v) {
    if (WHAT_LABEL[v]) return WHAT_LABEL[v];
    const cat = String(v).split(":")[0];
    return WHAT_LABEL[`${cat}:`] || (GROUPS[cat] || GROUPS.other)[0];
  },

  /** The "What is it?" select of a device, or of a bond (key "bond:<id>"). */
  _whatHtml(d, optKey) {
    const det = this._whatDetected(d);
    let cur = this._whatCur(this.deviceOpts[optKey], det);
    const pos = this.work && this.work.positions[optKey];
    if (!cur && pos && AS_CAT[pos.as] && !this._applType(optKey)) cur = this._whatCur({ category: AS_CAT[pos.as] }, det); // set by the older "Acts as"
    const groups = WHAT.map(([h, opts]) => `<optgroup label="${esc(h)}">${opts.map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</optgroup>`).join("");
    // 0.15.4: a device set up before keeps its type ("current"); a better detection is one more line to pick
    const first = d && d.ident_improve
      ? `<option value="" ${cur ? "" : "selected"}>${esc(this._whatLabel(det))} (current)</option><option value="ident:accept">Detected: ${esc(this._whatLabel(this._identWhat(d)))}</option>`
      : `<option value="" ${cur ? "" : "selected"}>Detected: ${esc(this._whatLabel(det))}</option>`;
    return `<label class="iwhat"><span>What is it? ${this._tip("what")}</span><select data-act="what" data-key="${esc(optKey)}">${first}${groups}</select></label>`;
  },

  // ------------------------------------------------------------------ section summaries
  _sumPos(st, pos) {
    const s = { placed: "Confirmed", approx: "Approximate", unplaced: "Not on the plan", hiddenroom: "Room hidden", skipped: "Skipped", elsewhere: this._elseName() }[st] || "";
    if (!pos) return s;
    const pre = { 0: "Floor", 0.8: "Desk", 1.5: "Wall", 2.2: "High on the wall", 2.6: "Ceiling" };
    const d = this.byId.get(this.s.sel);
    const am = { floor: 0, desk: 0.8, wall: 1.5, high: 2.2, ceiling: Number((this._plan() || {}).ceiling || 2.6) }[d && !pos.h_off && !this._bondOf(d.id) ? d.mount : ""];
    const h = typeof pos.h === "number" ? `${pre[pos.h] ? `${pre[pos.h]} ` : ""}${pos.h} m` : am != null ? `${pre[am] || "Ceiling"} ${am} m · automatic` : "height not set";
    return [s, h].filter(Boolean).join(" · ");
  },

  _sumShow(rec) {
    if (!rec) return "";
    if (rec.pic) {
      const nm = rec.pic.src.startsWith("lib:") ? picName(rec.pic.src.slice(4)) : "Your own picture";
      return `Picture · ${nm} · ${rec.pic.w}% · ${rec.pic.r || 0}°`;
    }
    return rec.touch ? "Touch area" : "Icon";
  },

  _sumLight(id) {
    const s = this._shape(id);
    if (!s) return "";
    const L = { bulb: "Bulb", spot: "Spot", strip: "Strip", panel: "Panel", wall: "Wall lamp", xmas: "Christmas lights", screen: "Screen glow", drum: "Drum", line: "Line", none: "None" };
    const xm = s.type === "xmas" ? [{ line: "Line", scatter: "Scattered", spiral: "Spiral", rings: "Rings" }[s.lay || "line"], { steady: "Steady", twinkle: "Twinkle", chase: "Chase", flash: "Flash" }[s.fx || "steady"]].filter(Boolean) : [];
    // 0.15.0.1: a machine says its kind too ("Washer · Drum"); Something else = Off.
    const g = !this._isTv(id) && this._glowKind(id);
    if (g === "none_appl") return "Off";
    const kind = g ? [{ washer: "Washer", dryer: "Dryer", dishwasher: "Dishwasher" }[g]] : [];
    return [...kind, L[s.type] || s.type, ...xm].join(" · ") + (s.auto ? " · automatic" : "");
  },

  _sumAir(id) {
    const eid = this._climateEnt(id);
    if (!eid) return "";
    if (!this._canCool(eid)) return "Warm glow while heating";
    const c = this._air(id);
    return c.type === "none" ? "None" : `Air flow · ${c.s <= 40 ? "Narrow" : c.s >= 80 ? "Wide" : "Normal"}`;
  },

  _sumOpen(id) {
    const eid = this._openingEnt(id), op = eid && this._dwOf(eid), o = op && this._dwGet(op);
    return o ? this._dwName(o) : "Not assigned";
  },

  _sumLooks(rec) {
    const p = rec && rec.pic;
    if (!p) return "";
    const lk = p.looks || {};
    const nm = (k) => (PIC_LOOKS.find(([v]) => v === (lk[k] || PIC_DEF[k])) || [, ""])[1].replace(" picture", "").replace(" outline", "");
    const hl = p.hl ? ` · ${{ glow: "Glow", breathing: "Breathing", pulse: "Breathing", flow: "Flow", tint: "Tint", sparkle: "Sparkle", spin: "Spin" }[p.hl.look] || "Highlight"}` : "";
    return `${nm("on")} / ${nm("off")} / ${nm("un")}${hl}`;
  },

  _sumMobile(rec) {
    if (!rec) return "";
    const v = rec.mobile_pic || (rec.photo ? "photo" : rec.pic ? "plan" : "icon");
    return { photo: "Own picture", plan: "Plan picture", icon: "Icon" }[v];
  },

  // ------------------------------------------------------------------ the sections of a placed spot
  /** Position & placement: height, Snap to wall, a shared spot (front / back, or the height order), bond with it. */
  _secPos(d, st, pos, extra = "") {
    const id = d.id;
    let stack = "";
    const cl = pos && this._clusters().find((c) => c.m.some((m) => m.d.id === id));
    if (cl && cl.m.length > 1) {
      const others = cl.m.filter((m) => m.d.id !== id).map((m) => m.d.name).join(", ");
      const same = cl.m.filter((m) => m.d.id !== id && this._canBond(id, m.d.id));
      const byH = cl.m.every((m) => typeof m.pos.h === "number");
      stack = `<div class="note">Same spot as ${esc(others)} · not bonded ${this._tip("stack")}<br>${byH ? `<span style="color:var(--df-sec)">Order follows the mounting height (highest on top).</span>` : `<button class="link" data-act="front">Bring to front</button><button class="link" data-act="back">Send to back</button>${this._tip("front")}`}${same.length ? `<br><button class="link" data-act="bondask" data-id="${esc(same[0].d.id)}">Bond with ${esc(same[0].d.name)}…</button>` : ""}</div>`;
    }
    // 0.15.8: always there once the plan has rooms; on the wall already: shown done, so it can still be found
    const rooms = Object.values((this.work && this.work.shapes) || {}).some((sh) => Array.isArray(sh) && sh.length >= 3);
    const snap = pos && rooms ? (() => {
      if (!this._wallSpot(this.s.sel)) return `<span class="acts"><button class="btn" disabled title="Already on the edge of its Room">${SVG.magnet}Snap to wall</button><span class="onwall">${SVG.check}On the wall</span>${this._tip("snap")}</span>`;
      const n = this._stackOf(this.s.sel).length;
      return `<span class="acts"><button class="btn" data-act="snapwall" title="${n > 1 ? `Move all ${n} devices at this spot onto the nearest edge of their Room` : "Move it onto the nearest edge of its Room"}">${SVG.magnet}Snap to wall</button>${this._tip("snap")}</span>`;
    })() : "";
    return this._isec("pos", { title: "Position & placement", sum: this._sumPos(st, pos), icon: "mdi:map-marker-outline", body: () => `${this._heightHtml(d, pos)}${snap}${stack}${extra}` });
  },

  /** On the plan it shows (icon / picture / touch area), State & visibility, Picture on the Mobile card. */
  _secBody(d, rec, bond = false, effects = "") {
    if (!rec) return "";
    const out = [];
    out.push(this._isec("show", {
      title: "On the plan it shows", sum: this._sumShow(rec), icon: "mdi:image-outline",
      body: () => this._showHtml(d, rec, bond),
    }));
    // 0.14.9.6: State & visibility belongs to the picture, so it sits right under it; effects follow.
    if (rec.pic) out.push(this._isec("looks", { title: "State & visibility", sum: this._sumLooks(rec), icon: "mdi:eye-outline", body: () => this._picMainHtml(d, rec, bond, "looks") }));
    if (effects) out.push(effects);
    out.push(this._isec("mobile", { title: "Picture on the Mobile card", sum: this._sumMobile(rec), icon: "dfp:mobile", body: () => this._photoHtml(rec, d, bond) }));
    return out.join("");
  },

  /** Light (or TV glow / appliance shape), air flow and opening: only where they apply. */
  _secEffects(d, lightOnly = false) {
    const out = [];
    let L = this._lightSectionHtml(d);
    // 0.15.11: a controller lights only what is chosen here (e.g. Screen glow), from its own main entity
    if (L && this._isController(d)) L = `<p class="fhelp">A controller lights only what you choose here, from its own main entity. Its parts light where they're placed.</p>${L}`;
    if (L) {
      const tv = this._isTv(d.id);
      const appl = !tv && this._glowKind(d.id);
      out.push(this._isec("light", { title: tv ? "TV glow on the plan" : appl ? "Machine glow on the plan" : "Light on the plan", sum: this._sumLight(d.id), icon: tv ? "mdi:television" : appl ? "mdi:washing-machine" : "mdi:lightbulb-on-outline", cls: "amber", body: L }));
    }
    const A = this._airSectionHtml(d);
    if (A) out.push(this._isec("air", { title: "Air flow on the plan", sum: this._sumAir(d.id), icon: "mdi:air-conditioner", body: A }));
    if (lightOnly) return out.join(""); // a bond: light, and air flow when it is led by an AC (0.14.9.8)
    const O = this._openSectionHtml(d);
    if (O) out.push(this._isec("open", { title: "Opening on the plan", sum: this._sumOpen(d.id), icon: "mdi:window-open-variant", body: O }));
    return out.join("");
  },

  // ------------------------------------------------------------------ the inspector
  _detailsHtml() {
    const s = this.s;
    if (String(s.sel || "").startsWith("ph:")) return this._phantomCardHtml(s.sel.slice(3));
    const sb = s.sel && this.work && this.work.positions[s.sel] && this._bondOf(s.sel);
    if (sb && s.memberView !== s.sel) return this._bondCardHtml(sb);
    if (s.sel && !this.byId.has(s.sel) && this.work && this.work.positions[s.sel]) return this._removedHtml();
    const d = s.sel && this.byId.get(s.sel);
    if (!d) return "";
    const st = this._status(d);
    const onPlan = st === "placed" || st === "approx";
    const pos = onPlan ? this.work.positions[d.id] : null;
    const kind = d.split ? "split" : d.loose ? "loose" : "device";
    // Header
    // 0.15.3: an entry that is only a router's view of the device says so on the network chip, not in its own line
    const seenBy = (d.merged_info || []).filter((m) => m.router && m.integration).map((m) => this._intName(m.integration));
    const conns = (d.conns || []).map((c) => `<span class="ichip" ${c === "network" && seenBy.length ? `title="Seen by ${esc([...new Set(seenBy)].join(", "))}"` : ""} style="color:${(CONN[c] || CONN.other).color};background:color-mix(in srgb, ${(CONN[c] || CONN.other).color} 14%, transparent)">${(CONN[c] || CONN.other).label}</span>`).join("");
    const stChip = { placed: ["✓ Confirmed", "ok"], approx: ["◌ Approximate", "ap"], unplaced: ["Not on the plan yet", "tp"], hiddenroom: ["Its room is hidden on this plan", ""], skipped: ["Skipped · nothing changes in HA", ""], elsewhere: [`${this._plan() && this._plan().site ? "In House ·" : "On"} ${(this._otherFloorPlan(d) || {}).name || "another floor"}`, "el"] }[st] || ["", ""];
    const bnd0 = this._bondOf(d.id);
    const phIn = Object.values((this.work && this.work.phantoms) || {}).filter((ph) => (ph.members || []).includes(d.id));
    // 0.14.9.14: the status in the one status look; the other chips stay tags.
    // 0.15.2 header v2: room chip · status · connection (one row, wraps); "not placed" is said only by the status.
    const roomId = onPlan ? (kind === "device" || d.physical ? d.area_id || this._spotRoom(d.id) : this._spotRoom(d.id)) : null;
    let chips = (roomId ? this._roomChip(roomId, d.id) : "") + (st === "placed" ? this._stat("ok", "Confirmed") : st === "approx" ? `<span class="ichipw">${this._stat("warn", "Approximate")}${this._tip("approx")}</span>` : this._ichip(stChip[0], stChip[1])) + conns;
    // 0.15.3: model / maker / firmware on hover (HA's wording "model by maker"), and in Advanced; no header line
    const about = this._aboutLine(kind === "split" ? this.byId.get(d.of) || d : d);
    if (phIn.length && onPlan) chips += `<span class="ichipw"><span class="ichip">Part of phantom ${phIn.map((ph) => esc(ph.name || "Phantom")).join(", ")}</span>${this._tip("phantom")}</span>`;

    const zmem = kind === "device" ? this._zhaGroupsOf(d) : null;
    const zAll = zmem && zmem.every((m) => bnd0 && bnd0[1].includes(m));
    if (zmem) chips += `<span class="ichipw"><span class="ichip" title="${esc(zmem.map((m) => (this.byId.get(m) || {}).name || m).join(", "))}">ZHA group of ${zmem.length}${zAll ? " · bonded" : ""}</span>${this._tip("zha")}</span>`;

    const primary = [];
    if (st === "approx") primary.push(`<button class="btn primary" data-act="confirm">Confirm position</button>`);
    // 0.15 #1: grabbed = already being placed: say so (no button that does nothing); else the button grabs it.
    const grabbed = this.s.placing === d.id && (st === "unplaced" || st === "hiddenroom");
    if (grabbed) primary.push(`<span class="grabbed">${this._stat("tp", "Ready to place · click on the plan to place it")}<button class="link" data-act="stopplace">Stop</button></span>`);
    else if (st === "unplaced" || st === "hiddenroom") primary.push(`<button class="btn primary" data-act="placeit">${d.loose ? "Add to plan" : "Place on plan"}</button>`);
    if (st === "elsewhere") primary.push(`<button class="btn primary" data-act="movehere">Move to this floor</button>`);
    if (st === "skipped") primary.push(`<button class="btn outline" data-act="unskip">Add to plan</button>`);
    const mainEnt = this.mainEntity[d.id] || d.main_entity || d.entity_id;
    const mainName = (mainEnt && this._hass && this._hass.states[mainEnt] && this._hass.states[mainEnt].attributes.friendly_name) || d.name;
    const quick = [`<button class="btn" data-act="info" data-id="${esc(d.id)}" title="Home Assistant's More info for ${esc(mainName)}: controls and history">${SVG.info}More info</button>`];
    if (kind === "device") quick.push(`<button class="btn" data-act="devpage" title="Open this device in Home Assistant's settings">Device page${SVG.ext}</button>`);
    // 0.15: a split part whose device is on another plan of the property (switch in the house, light outside).
    const ofPlan = kind === "split" && !(this.work && this.work.positions[d.of]) ? this.plans.find((p) => p.id !== this.s.planId && p.positions && p.positions[d.of]) : null;
    if (kind === "split") quick.push(ofPlan ? `<button class="btn" data-act="plan" data-id="${esc(ofPlan.id)}">Open ${esc(ofPlan.name)}</button>` : `<button class="btn" data-act="selid" data-id="${esc(d.of)}">Go to ${esc((this.byId.get(d.of) || {}).name || "device")}</button>`);
    if (onPlan) quick.push(`<button class="btn" data-act="locate" data-id="${esc(d.id)}" title="Show it on the plan">${SVG.locate}Locate</button>`);
    if (zmem && !zAll && onPlan) quick.push(`<button class="btn" data-act="zhabond">Bond them as one marker</button>`);
    const bnd = this._bondOf(d.id);
    const back = bnd && onPlan ? `<button class="link back" data-act="bondback">‹ Back to bond “${esc(this._bondName(bnd))}”</button>` : "";
    const dev = kind === "split" ? this.byId.get(d.of) : null;
    // 0.15.12 (D1): one pattern for a part: "Part of <device>", details after ("· 7 of 9", "· on <plan>")
    const partOf = kind === "split" ? `Part of ${esc(dev ? dev.name : "a device")}${ofPlan ? ` · on ${esc(ofPlan.name)}` : this._partIndex(d) ? ` · ${this._partIndex(d)}` : ""}` : "";
    const sub = kind === "split" ? partOf + (ofPlan || !(this.work && this.work.positions[d.of]) ? ` ${this._tip("splitpart")}` : "") : kind === "loose" ? `${esc(d.entity_id)} · entity without a device ${this._tip("loose")}` : onPlan ? "" : esc([d.area_name || "No area", d.manufacturer, d.model].filter(Boolean).join(" · "));
    const name = d.parts && d.parts.length && onPlan ? `<input class="nmin" id="devlabel" value="${esc(this._pl(d))}" placeholder="${esc(d.name)}" aria-label="Name on the plan" maxlength="60" ${about ? `title="${esc(about)}"` : ""}>` : `<div class="nm" ${about ? `title="${esc(about)}"` : ""}>${esc(d.name)}</div>`;
    let conn = "";
    if (kind === "device") {
      const kids = this.devices.filter((x) => !x.loose && x.via === d.id);
      const hub = d.via && this.byId.get(d.via);
      const bits = [];
      if (hub) bits.push(`Connected through <button class="link" style="padding:0" data-act="selid" data-id="${esc(hub.id)}">${esc(hub.name)}</button>`);
      // 0.15.2: a count; the names on demand (Home Assistant's "connected via").
      if (kids.length) bits.push(s.kidsOpen === d.id ? `${kids.length} device${kids.length > 1 ? "s connect" : " connects"} through it: ${kids.map((k) => esc(k.name)).join(", ")} <button class="link" style="padding:0" data-act="kidsopen">less</button>` : `<button class="link" style="padding:0" data-act="kidsopen" title="Show their names">${kids.length} device${kids.length > 1 ? "s connect" : " connects"} through it ⓘ</button>`);
      if (bits.length) conn = `<div class="ihint">${bits.join(" · ")}</div>`;
    }
    const hint = (st === "unplaced" || st === "hiddenroom" ? `<div class="ihint">${grabbed ? "Or drag it from the list. Skip it (Advanced) if you don't want it on the plan." : "Place it, or drag it from the list. Skip it (Advanced) if you don't want it on the plan."}</div>` : "") + conn;
    // 0.14.9.8: an entity without a device (a YAML AC, a template…) and devices named after it ("Maximos Bedroom AC" →
    // "… AC Power", "… AC Remote") look like one thing: suggest bonding them (never automatic).
    let sugg = "";
    if (kind === "loose" && onPlan && !this._isGone(d)) { // GN-1: nothing to bond with a device that is gone
      const nm = String(d.name || "").trim().toLowerCase();
      const bondNow = this._bondOf(d.id);
      const like = nm.length >= 3 ? this.devices.filter((x) => !x.loose && x.id !== d.id && !this.skipped.has(x.id) && String(x.name || "").toLowerCase().startsWith(`${nm} `) && !(bondNow && bondNow[1].includes(x.id))).slice(0, 4) : [];
      if (like.length) sugg = `<div class="ihint sugg">Looks like one thing: <b>${like.map((x) => esc(x.name)).join(", ")}</b>${this._tip("bond")}<br><button class="btn" data-act="bondsugg" data-ids="${esc(like.map((x) => x.id).join(","))}">Bond them as one marker</button></div>`;
    }
    const wc = kind === "device" || (kind === "loose" && d.physical) ? this._whatCompact(d, d.id) : { chip: "", row: "" };
    // 0.15.2: one context line from Home Assistant's own state, plus relationships (one line each).
    const ctx = [this._ctxLine(d)];
    if (d.parts && d.parts.length) ctx.push(`<button class="link" style="padding:0" data-act="isec" data-key="bond">${d.parts.length + 1} linked devices · 1 marker on the plan</button>`);
    // 0.15.11: a device taken out of DF's automatic bond, while it isn't in a bond made by hand: the way back.
    const viaD = d.part_override === "own" && !bnd0 && d.via && this.byId.get(d.via);
    if (kind === "device" && d.part_override === "own" && !bnd0) ctx.push(`<span>Not bonded automatically${viaD ? ` with ${esc(viaD.name)}` : ""} ${this._tip("autobond")}</span> <button class="link" style="padding:0" data-act="partauto" data-id="${esc(d.id)}">Bond again</button>`);
    // 0.15.5: the same device listed twice is merged silently (Advanced says so); only "placed twice" needs a fix here.
    for (const o of d.placed_twice_with || []) {
      const od = this.byId.get(o);
      if (od) ctx.push(`<span>Placed twice: ${esc(od.name)} is the same device ${this._tip("samedevice")}</span> <button class="link" style="padding:0" data-act="keepone" data-id="${esc(o)}">Keep one marker</button>`);
    }
    const ctxHtml = ctx.filter(Boolean).length ? `<div class="ictx">${ctx.filter(Boolean).join(" · ")}</div>` : "";
    const head = this._ihead({ back, icon: this._iconHtml(d), name: name + wc.chip, sub, chips: chips + ctxHtml, what: wc.row, quick, primary, hint: hint + sugg });
    // Sections
    const secs = [];
    // 0.15.11: a bond DF made automatically (a part HA connects through this device: an AMS, NAS drives, an outlet)
    // shows like any bond: the members, × takes one out (it becomes its own device on the same spot).
    if (kind === "device" && d.parts && d.parts.length) {
      const v = this._ringVars(d);
      const row = (nm, sub, x) => `<div class="mem"><span class="cring" style="--c1:${v.c1}">${this._iconHtml(d)}</span><span class="mnm" title="${esc(nm)}">${esc(nm)}</span><span class="mst">${esc(sub || "")}</span>${x}</div>`;
      secs.push(this._isec("bond", {
        title: "Bonded devices", sum: `${d.parts.length + 1} devices · bonded automatically`, icon: "mdi:link-variant",
        body: () => `<p class="fhelp">Bonded automatically by Device Floorplan: Home Assistant connects ${d.parts.length === 1 ? "it" : "them"} through ${esc(d.name)}, so they're one device on the plan. ${this._tip("autobond")}</p>
          <div class="mems">${row(d.name, "This device", "")}${d.parts.map((p) => row(p.name, p.model, `<button class="small" data-act="partown" data-id="${esc(p.id)}" aria-label="Take ${esc(p.name)} out of the bond" title="Take it out of the bond: it becomes its own device on the same spot">✕</button>`)).join("")}</div>
          <div style="font-size:12px;color:var(--df-sec)">✕ takes one out of the bond; it becomes its own device, on the same spot.</div>`,
      }));
    }
    const partsSec = kind === "device" && onPlan ? this._partsSecHtml(d) : "";
    if (partsSec) secs.push(partsSec, `<div class="ilabel">Controller settings</div>`);
    if (kind === "split" && !ofPlan && this.byId.get(d.of)) secs.push(this._partsSecHtml(this.byId.get(d.of), d.id), `<div class="ilabel">Part settings</div>`);
    if (onPlan) {
      secs.push(this._secPos(d, st, pos));
      if (!bnd) secs.push(this._secBody(d, pos, false, this._secEffects(d)));
      else secs.push(this._secEffects(d));
    }
    // Advanced (handover p. 22): only real settings; explanations live in the ⓘ.
    const adv = [];
    const advSum = [];
    if (kind === "split") {
      if (!d.entity_id.startsWith("light.")) {
        adv.push(`<label class="fl">Acts as<select data-act="splitas"><option value="">${esc(d.entity_id.split(".")[0])} (as in Home Assistant)</option>${[["light", "Light"], ["switch", "Switch"], ["fan", "Fan"], ["other", "Other"]].map(([k, l]) => `<option value="${k}" ${d.as === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>`);
        advSum.push(d.as ? `Acts as ${d.as}` : "Acts as in Home Assistant");
      }
    }
    if (kind === "device") {
      // 0.15.11 (John 9 Dec): bonds are one thing for the user; a bond DF made automatically shows in its own Bonded
      // devices section (above), Advanced holds nothing about bonds.
      if (onPlan && !partsSec) {
        const sw = this._switchables(d);
        const spots = this._splitSpots(d.id);
        if (sw.length) {
          const open = spots.length || s.splitOpen === d.id;
          if (!open) adv.push(`<span class="acts"><button class="btn" data-act="splitopen">Place a part elsewhere</button>${this._tip("split")}</span>`);
          else {
            const rows = sw.map((e) => {
              const key = `entity:${e.entity_id}`;
              const placed = spots.includes(key);
              const placing = s.placingBox === `${d.id}|${e.entity_id}`;
              const nm = (e.name && e.name !== e.entity_id ? e.name : null) || entName(this._hass, e.entity_id);
              const btn = placed
                ? `${this._stat("ok", "placed")}<button class="small" data-act="locate" data-id="${esc(key)}" title="Show on plan" aria-label="Show on plan">${SVG.locate}</button><button class="small" data-act="splitdel" data-id="${esc(key)}" title="Show with the device (no own marker; Undo brings it back)" aria-label="Show with the device"><ha-icon icon="mdi:call-merge"></ha-icon></button>`
                : placing ? `<span style="font-size:12px">Click on the plan…</span><button class="link" data-act="boxcancel">Cancel</button>`
                  : `<button class="link" data-act="splitplace" data-id="${esc(e.entity_id)}">Place where it acts</button>`;
              return `<div class="srow"><span class="snm" title="${esc(e.entity_id)}">${esc(nm)}</span>${btn}</div>`;
            }).join("");
            adv.push(`<div class="note split"><div><b>Device parts (split)</b> ${this._tip("split")}</div>${rows}</div>`);
          }
          advSum.push(spots.length ? `Split: ${spots.length} part${spots.length === 1 ? "" : "s"} placed` : "Can be split");
        }
      }
      // 0.15.5: the same device through another integration (same MAC): one line, and Separate if it's wrong.
      const infoOf = (id) => (d.merged_info || []).find((m) => m.id === id);
      for (const t of d.also_as || []) {
        const m = infoOf(t);
        const where = m ? `${esc(m.name)}${m.integration ? ` (${esc(this._intName(m.integration))})` : ""}` : esc(t);
        adv.push(`<div class="irow"><span class="rowl">Also in Home Assistant as: ${where} ${this._tip("samedevice")}</span><button class="btn" data-act="mergeoff" data-id="${esc(t)}">Separate</button></div>`);
        advSum.push("Same device");
      }
      for (const o of d.kept_apart_from || []) {
        const od = this.byId.get(o);
        adv.push(`<div class="irow"><span class="rowl">Kept apart from ${nm(od ? od.name : o)} (same MAC) ${this._tip("samedevice")}</span><button class="btn" data-act="mergeon" data-id="${esc(o)}">Treat as the same device</button></div>`);
        advSum.push("Kept apart");
      }
      if (about) adv.push(`<div class="irow"><span class="rowl">Device</span><span class="ivr">${esc(about)}</span></div>`);
      // 0.15.5: run device identification again for this device (after a change in Home Assistant, or to see it fresh)
      if (d.ident && !d.split && !d.loose) adv.push(this._identBlockHtml(d)); // 0.15.8: Advanced → Identification
      if (st !== "skipped") {
        adv.push(`<span class="acts"><button class="btn" data-act="skipone">Skip this device</button>${this._tip("skip")}</span>`);
        if (d.integration) {
          const same = this.devices.filter((x) => !x.loose && x.integration === d.integration && !this.skipped.has(x.id) && !(this.work && this.work.positions[x.id]));
          if (same.length > 1) adv.push(`<button class="link" style="align-self:flex-start;padding:0" data-act="skipint" data-int="${esc(d.integration)}">Skip all ${same.length} not on the plan from ${esc(this._intName(d.integration))}</button>`);
        }
        advSum.push("Skip");
      }
    }
    if (adv.length) secs.push(this._isec("adv", { title: "Advanced", sum: advSum.join(" · "), icon: "mdi:tune-variant", body: adv.join("") }));
    // Footer (0.15.11): one action. A part: Unsplit (a 1:1 split) or Remove from the plan (it stays a part); a bond
    // member seen on its own: Take out of the bond. 0.15.12 (D3): a real box with parts on the plan can't leave the
    // plan: its footer takes its parts off (Unsplit, or Remove parts); a virtual controller leaves alone, parts stay.
    let foot = null;
    const nSp = this._splitSpots(d.id).length;
    if (kind === "split") {
      const ctl = this.byId.get(d.of);
      foot = this._oneToOne(d.of)
        ? { act: "partoff", id: d.id, icon: "mdi:call-merge", label: "Unsplit…", noteHtml: `${esc(d.name)} merges with ${nm(ctl ? ctl.name : "its device")}, as one marker.` }
        : { act: "partoff", id: d.id, icon: "mdi:map-marker-remove-outline", label: "Remove from the plan…", noteHtml: `Goes back to ${nm(ctl ? ctl.name : "its device")}'s list of parts, ready to place again.` };
    } else if (onPlan && bnd && s.memberView === d.id) {
      foot = { act: "bout", id: d.id, icon: "mdi:link-variant-minus", label: "Take out of the bond…", note: "It keeps its own marker at the same spot. The others stay bonded." };
    } else if (onPlan && this._boxHeld(d)) {
      foot = this._partsOffAct(d);
    } else if (onPlan) {
      foot = { act: "remove", icon: "mdi:map-marker-remove-outline", label: "Remove from the plan", note: nSp ? `Its ${nSp} placed part${nSp === 1 ? "" : "s"} stay${nSp === 1 ? "s" : ""} on the plan. Undo brings it back.` : "Goes back to the Device Explorer. Undo brings it back." };
    }
    return `<div class="details insp">${head}<div class="ibody">${secs.join("")}</div>${this._ifoot(foot)}</div>`;
  },

  /** A spot whose device no longer exists in Home Assistant. */
  _removedHtml() {
    const cand = this.devices.filter((x) => this._inScope(x) && ["unplaced", "hiddenroom"].includes(this._status(x)));
    const head = this._ihead({ icon: `<span style="font-weight:700">?</span>`, name: `<div class="nm">Device removed from Home Assistant</div>`, sub: "This spot belonged to a device that no longer exists, for example after re-pairing it." });
    const body = `<label class="fl">Replace with (keeps this spot)<select data-act="replacedev"><option value="">Choose a device…</option>${cand.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}${x.area_name ? ` · ${esc(x.area_name)}` : ""}</option>`).join("")}</select></label>`;
    return `<div class="details insp">${head}<div class="ibody">${body}</div>${this._ifoot({ act: "remove", icon: "mdi:map-marker-remove-outline", label: "Remove from the plan", note: "Only this spot goes; Undo brings it back." })}</div>`;
  },
});
