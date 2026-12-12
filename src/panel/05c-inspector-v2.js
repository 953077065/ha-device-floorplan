/* 0.15.2: Device Inspector header v2 (SPEC-INSPECTOR-HEADER-V2) and Device parts (SPEC-DEVICE-PARTS).
 * Header: room chip · status · connection, a compact "What is it?", one context line from Home Assistant's own
 * state. Device parts: one device whose controllable functions act in different places (a 2-channel relay, a KNX
 * actuator…): a section with its parts, "Place all in their rooms", and a "Controlled by" card on each part. */
const OWN_HANDLED = ["cameras", "climate", "media", "appliances"]; // "What is it?" types with their own handling
const PART_DOMAINS = ["light", "switch", "cover", "fan", "valve"];

Object.assign(DeviceFloorplanPanel.prototype, {

  // ------------------------------------------------------------------ "What is it?"
  /** The line that counts for a device: the user's choice, else the detected one ("cat:sub"). */
  _whatOf(d) {
    if (!d) return "other:";
    const det = this._whatDetected(d);
    return this._whatCur(this.deviceOpts[d.id], det) || det;
  },

  /** A type with its own handling (camera, robot, climate, media, appliance): no Light section, no Device parts. */
  _ownHandled(d) {
    return !!d && !d.split && !d.loose && OWN_HANDLED.includes(String(this._whatOf(d)).split(":")[0]);
  },

  /** 0.15.10: a device whose parts are placed elsewhere (a split) and whose type was not chosen by hand: in the Editor it
   *  shows as a controller (icon and type chip). Where the card lists it does not change. */
  _isController(d) {
    return !!d && !d.split && !d.loose && !!this.work && this._splitSpots(d.id).length > 0 && !this._whatCur(this.deviceOpts[d.id]);
  },

  /** Compact "What is it?": a chip when it's known; the full row when unknown or a guess ("Other"), or opened with ✎. */
  _whatCompact(d, optKey) {
    const cur = this._whatCur(this.deviceOpts[optKey], this._whatDetected(d));
    const v = cur || this._whatDetected(d);
    const known = !!cur || !/^other:|:$/.test(v);
    if (!known) return { chip: "", row: this._whatHtml(d, optKey) + this._identHtml(d) };
    // 0.15.3: opened with the pen, the drop-down takes the chip's own place under the title (it used to jump below the chips)
    if (this.s.whatOpen === optKey) return { chip: `<div style="margin-top:4px">${this._whatHtml(d, optKey)}</div>`, row: this._identHtml(d) };
    // 0.15.4: a blue dot when a better detection waits; "Why?" for what was detected
    const dot = d && d.ident_improve ? `<span class="iddot" aria-label="A better type was detected"></span>` : "";
    return { chip: `<button class="whatchip" data-act="whatopen" data-id="${esc(optKey)}" title="What is it? Change it">${dot}${esc(this._isController(d) ? "Controller" : this._whatLabel(v))}<ha-icon class="wpen" icon="mdi:pencil-outline" aria-hidden="true"></ha-icon></button>`, row: this._identHtml(d) };
  },

  // ------------------------------------------------------------------ 0.15.4 device identification (SPEC §6)
  /** Under the header: "Detected: Control panel · Why? · Accept" for a device that keeps an older type; for a device
   *  shown as detected only the Why? panel when opened. */
  _identHtml(d) {
    // 0.15.8: at the top only "1 suggestion ›" (to Advanced → Identification); everything else lives there
    if (!d || !d.ident || d.split || d.loose || !d.ident_improve) return "";
    // 0.15.9: the Device Explorer's banner, reused: what is suggested, until it's accepted or kept
    const was = this._whatDetected(d), to = this._identWhat(d);
    const conf = { high: "High", medium: "Medium" }[d.ident.confidence] || "";
    return `<button class="newbar insb" data-act="idgoadv" data-id="${esc(d.id)}"><span class="newdot" aria-hidden="true"></span><span class="nb"><b>Suggested type: ${esc(this._whatLabel(to))}</b><small>${esc(this._whatLabel(was))} → ${esc(this._whatLabel(to))}${conf ? ` · ${conf}` : ""}</small></span><span class="nbgo">Review ›</span></button>`;
  },

  /** 0.15.8: Advanced → Identification: what it is now, the suggestion (the review's own row), Run again + its result. */
  _identBlockHtml(d) {
    if (!d || !d.ident || d.split || d.loose) return "";
    const s = this.s;
    const opts = this.deviceOpts[d.id] || {};
    const src = opts.category ? "your type" : d.pinned ? "kept from before" : "detected";
    const open = s.idWhy === d.id;
    const sug = d.ident_improve ? this._identRowHtml(d, null, open ? "all" : "", true) : "";
    const why = !d.ident_improve ? `<button class="link" data-act="idwhy" data-id="${esc(d.id)}" aria-expanded="${open}">Why ${esc(this._whatLabel(this._identWhat(d)))}? ${open ? "▴" : "▾"}</button>${open ? this._identWhyShort(d.ident.reasons || [], true) : ""}` : "";
    const r = s.idRun && s.idRun.id === d.id ? s.idRun : null;
    const res = r ? `<div class="idres">${r.same ? `${SVG.check}Ran just now: still <b>${esc(r.now)}</b> (${esc(r.conf)})` : `Ran just now: now looks like <b>${esc(r.now)}</b> (was ${esc(r.was)})`}</div>` : "";
    return `<div class="idblock"><div class="idbh">Identification</div>
      <div class="idnow"><span>Now</span><b>${esc(this._whatLabel(this._whatOf(d)))}</b><small>(${src})</small></div>
      ${sug ? `<div class="idsugh">Suggested</div>${sug}` : why}
      <div class="idrun"><button class="btn" data-act="idagain" data-id="${esc(d.id)}" title="Work out again what this device is, from everything Home Assistant knows now. Nothing changes without your OK.">Run identification again</button></div>${res}</div>`;
  },

  _identWhyHtml(d) {
    const id = d.ident;
    const conf = { high: ["High", "ok"], medium: ["Medium", "warn"], ambiguous: ["Ambiguous", "off"] }[id.confidence] || ["", "off"];
    const effects = d.ident_improve ? this._identEffects(d) : [];
    const sf = id.stands_for ? `<div class="idr"><ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>Its name points to the ${esc(id.stands_for.label.toLowerCase())}: it stays a ${esc((id.label || "").toLowerCase())}; the appliance comes with an appliance suggestion</div>` : "";
    const hw = id.hardware ? `<div class="idr"><ha-icon icon="mdi:chip" aria-hidden="true"></ha-icon>Hardware: ${esc(id.hardware)} · on the plan it stands for the ${esc((id.represents || "").toLowerCase())}</div>` : "";
    return `<div class="idwhy"><div class="idwh"><b>${esc(id.label || id.kind)}</b><span class="idconf ${conf[1]}">${conf[0]} confidence</span></div>${hw}${sf}
      ${(id.reasons || []).map((r) => `<div class="idr"><ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>${esc(r)}</div>`).join("")}
      ${effects.length ? `<div class="idfx">What changes: ${effects.map(esc).join(" · ")}</div>` : ""}
      <div class="idft"><ha-icon icon="mdi:shield-check-outline" aria-hidden="true"></ha-icon>${d.ident_improve ? "Position, look and parts are kept." : "Not right? Pick what it is above."}${id.dkb ? `<span style="flex:1"></span><span title="Device Knowledge Base version">DKB ${esc(id.dkb)}</span>` : ""}</div></div>`;
  },

  /** The detected "What is it?" line; a general one ("appliances:") keeps the precise kind DF can tell from the device
   *  itself (a washer by its name or its programmes), so a detection never loses detail the old type had. */
  _identWhat(d) {
    const l = d.ident && d.ident.line;
    if (!l || !l.endsWith(":")) return l;
    return this._whatDetected({ ...d, category_auto: d.ident.category, ident: null, pinned: false });
  },

  /** What accepting changes for the user, beyond the name. 0.15.7: only what the card really does with a category
   *  (checked in the card's code): the phone's section (DFM_CAT), the appliance status on the phone, the doors of
   *  appliances / media / cars / computers; the plan's Lights overlay follows light entities, never the category.
   *  The gain comes first; a section it leaves is "Leaves …" (amber in the review). `icon`: also "new icon". */
  _identEffects(d, icon = true) {
    const was = d.category_auto, to = d.ident.category;
    const out = [];
    // a machine with cycles (the phone's appliance card: running, done, programme)
    const cycles = ["washer", "dryer", "dishwasher", "oven", "coffee", "printer"].includes((this._identWhat(d) || "").split(":")[1]);
    if (to === "appliances" && was !== "appliances" && cycles) out.push("Adds machine status");
    if (to !== was) out.push(`Listed under ${(GROUPS[to] || GROUPS.other)[0]}`);
    // 0.15.8: the Mobile card's group inside the room (its DFM_CAT); fans and air purifiers stay in Comfort (#29),
    // and a camera always shows in Security too (0f), so a move is never a loss: neutral, with the camera noted.
    const ph = { lights: "Lights", climate: "Comfort", contacts: "Security", motion: "Security", cameras: "Security", appliances: "Appliances", media: "Media" };
    const fan = (d.entities || []).some((e) => e.domain === "fan" || e.domain === "humidifier");
    const grp = (c) => (fan && c !== "lights" ? "Comfort" : c === "sensors" ? null : ph[c] || "Other");
    const cam = (d.entities || []).some((e) => e.domain === "camera");
    if (grp(was) && grp(to) && grp(was) !== grp(to)) out.push(`Moves from ${grp(was)} to ${grp(to)} on the Mobile card${cam && grp(was) === "Security" ? " · its camera stays in Security" : ""}`);
    const notHouse = new Set(["appliances", "media", "moving", "computers"]);
    const doors = (d.entities || []).some((e) => e.domain === "binary_sensor" && ["door", "window", "opening", "garage_door"].includes(e.dc));
    if (doors && notHouse.has(to) && !notHouse.has(was)) out.push("Its doors stop counting as house openings");
    const ent = this.mainEntity[d.id] || d.main_entity;
    if (icon && dfWhatIcon(this._identWhat(d), ent) !== dfWhatIcon(this._whatDetected(d), ent)) out.push("New icon");
    return out;
  },

  /** Accept ("accept") or keep the older type for this detection ("keep"), for one or more devices. */
  async _identSet(ids, how) {
    for (const id of ids) {
      const d = this.byId.get(id);
      if (!d || !d.ident) continue;
      await this._ws("devices/options", { device_id: id, ident: how === "accept" ? "accept" : `keep:${d.ident.line}` }).catch((err) => this._saveError(err));
    }
    await this._reloadDevices();
    if (how === "accept") this._toast(ids.length > 1 ? `${ids.length} devices updated` : "Updated: position, look and parts are kept", false);
    this._render();
  },

  /** The devices whose detection is better than the type they keep. */
  _identList() {
    return this.devices.filter((d) => d.ident_improve && !d.loose && !this.skipped.has(d.id));
  },

  /** 0.15.6 (SPEC-APPLIANCE-BONDS): appliance suggestions still open: a bond of devices that are one appliance,
   *  or "Show as a dishwasher?" for a plug alone. Hidden once its devices are bonded, skipped or answered. */
  _applList() {
    const bonded = new Set(Object.values((this.work && this.work.bonds) || {}).flat());
    return (this.applSugg || []).filter((a) => a.members.every((m) => this.byId.get(m) && !this.skipped.has(m)) && !a.members.some((m) => bonded.has(m)) && !(a.type === "kind" && (this.deviceOpts[a.members[0]] || {}).appliance));
  },

  /** Every suggestion of the review: identity rows ("d:<id>") and appliance rows ("a:<key>"). */
  _identAll() {
    return [...this._identList().map((d) => ({ k: `d:${d.id}`, conf: d.ident.confidence, d })), ...this._applList().map((a) => ({ k: `a:${a.key}`, conf: a.confidence, a }))];
  },

  /** Explorer: "N device suggestions" and what's inside, while not dismissed (✕ inside the banner). */
  _identBarHtml() {
    const all = this._identAll();
    if (!all.length) return "";
    const dis = new Set(lsGet("iddis", []));
    if (all.every((x) => dis.has(this._identDisKey(x)))) return "";
    const n = (k, one, many) => (k ? `${k} ${k > 1 ? many : one}` : "");
    const t = all.filter((x) => x.d).length, b = all.filter((x) => x.a && x.a.type === "bond").length, k = all.filter((x) => x.a && x.a.type === "kind").length;
    const sub = [n(t, "type change", "type changes"), n(b, "possible bond", "possible bonds"), n(k, "appliance look", "appliance looks")].filter(Boolean).join(" · ");
    return this._noticeHtml({ act: "idreview", lead: `<ha-icon icon="mdi:line-scan" aria-hidden="true"></ha-icon>`, title: `${all.length} device suggestion${all.length > 1 ? "s" : ""}`, sub: esc(sub), go: "Review ›", xact: "iddismiss", xt: "Close. You find Device suggestions in the ⋯ menu of the Device Explorer." });
  },

  _identDisKey(x) {
    return x.d ? `${x.d.id}:${x.d.ident.line}` : `a:${x.a.key}`;
  },

  /** The review's ticks: nothing is ticked when it opens (John 16:21). */
  _identSel(dlg) {
    if (!dlg.sel) dlg.sel = {};
    return dlg.sel;
  },

  _identIcon(line, cat) {
    return dfWhatIcon(line, null) || (GROUPS[cat] || GROUPS.other)[1];
  },

  _confPill(c) {
    const m = { high: ["High", "ok"], medium: ["Medium", "warn"] }[c];
    return m ? `<span class="idconf ${m[1]}">${m[0]}</span>` : "";
  },

  /** Row actions, on the right of the name: Why ▾ and a quiet outlined button. */
  _identActs(k, open, act, id, label, title) {
    return `<span class="idacts"><button class="link" data-act="idwhy2" data-id="${esc(k)}" aria-expanded="${!!open}">Why ${open ? "▴" : "▾"}</button><button class="btn small2 idkeepb" data-act="${act}" data-id="${esc(id)}" title="${esc(title)}">${label}</button></span>`;
  },

  /** "How to read a suggestion", under the Device suggestions info: the review's own row (same component) with
   *  YI Dome's data, greyed and inert, then three numbered notes. */
  _identExampleHtml() {
    const d = { id: "__example", name: "YI Dome", pinned: true, category_auto: "computers", entities: [], ident: { category: "cameras", line: "cameras:camera", confidence: "high", reasons: [] } };
    const row = this._identRowHtml(d, {}, false)
      .replace(/<span class="idchips">[\s\S]*?<\/span>(?=\s*<\/span><\/div>$)/, "")
      .replace(/data-act=/g, "data-ex=")
      .replace(/<(input|button)\b/g, '<$1 disabled tabindex="-1"');
    return `<span class="idex"><span class="idexh">How to read a suggestion</span>
      <span class="idexrow" aria-hidden="true">${row}</span>
      <span class="idexl"><b>①</b> <b>Before › Now:</b> the old and the new type</span>
      <span class="idexl"><b>②</b> <b>Why ▾:</b> what the suggestion is based on</span>
      <span class="idexl"><b>③</b> <b>Tick it, then Accept</b> · or <b>Keep current</b> to say no</span></span>`;
  },

  /** One identity row: ☐ · old › new icon · name + confidence · actions; Old → New · room; what changes; Why. */
  _identRowHtml(d, sel, open, insp = false) {
    const id = d.ident;
    const was = this._whatDetected(d), to = this._identWhat(d);
    // The same type name on both sides (an older type that kept the precise kind): the category is what changes
    const [l1, l2] = this._whatLabel(was) === this._whatLabel(to) ? [(GROUPS[d.category_auto] || GROUPS.other)[0], (GROUPS[id.category] || GROUPS.other)[0]] : [this._whatLabel(was), this._whatLabel(to)];
    const fx = this._identEffects(d, false);
    const two = id.hardware ? ` (on a ${esc(id.hardware.toLowerCase())})` : "";
    const k = `d:${d.id}`;
    const acts = insp
      ? `<span class="idacts"><button class="link" data-act="idwhy" data-id="${esc(d.id)}" aria-expanded="${!!open}">Why ${open ? "▴" : "▾"}</button><button class="btn small2 idkeepb" data-act="idkeep" data-id="${esc(d.id)}" title="Keep ${esc(this._whatLabel(was))}; this suggestion is not offered again">Keep current</button><button class="btn primary small2 idkeepb" data-act="idaccept" data-id="${esc(d.id)}">Accept</button></span>`
      : this._identActs(k, open, "idkeep", d.id, "Keep current", `Keep ${this._whatLabel(was)}; this suggestion is not offered again`);
    return `<div class="idrow2${insp ? " insp2" : ""}">${insp ? "" : `<label class="idck"><input type="checkbox" data-act="idsel" data-id="${esc(k)}"${sel[k] ? " checked" : ""} aria-label="Select ${esc(d.name)}"></label>`}
      <span class="idicons" aria-hidden="true"><ha-icon icon="${this._identIcon(was, d.category_auto)}"></ha-icon><span>›</span><ha-icon class="to" icon="${this._identIcon(to, id.category)}"></ha-icon></span>
      <span class="idn"><span class="idt">${insp ? "" : `<span class="idnm"><b>${esc(d.name)}</b>${this._confPill(id.confidence)}</span>`}${acts}</span>
        <small>${esc(l1)} → <b>${esc(l2)}</b>${two}${!insp && d.area_name ? ` · ${esc(d.area_name)}` : ""}${insp ? ` ${this._confPill(id.confidence)}` : ""}</small>
        ${fx.length ? `<span class="idchips">${fx.map((f) => `<span class="idchip${/^Leaves/.test(f) ? " amber" : ""}">${esc(f)}</span>`).join("")}</span>` : ""}
        ${open ? this._identWhyShort(id.reasons || [], open === "all") : ""}</span></div>`;
  },

  /** Why ▾: one sentence (the strongest evidence), "details" for the whole list. */
  _identWhyShort(reasons, all) {
    if (!reasons.length) return "";
    const list = all ? reasons : reasons.slice(0, 1);
    return `<span class="idwhy2">${list.map((r) => `<span class="idr${/^Also looks like/.test(r) ? " alt" : ""}"><ha-icon icon="${/^Also looks like/.test(r) ? "mdi:approximately-equal" : "mdi:check"}" aria-hidden="true"></ha-icon>${esc(r)}</span>`).join("")}${!all && reasons.length > 1 ? `<button class="link" data-act="idwhyall">details</button>` : ""}</span>`;
  },

  /** One appliance row: the bond (or the plug's appliance) on top, its devices underneath, one line of why. */
  _applRowHtml(a, sel, open) {
    const k = `a:${a.key}`;
    const ic = this._identIcon(`appliances:${a.appliance}`, "appliances");
    const mem = a.members.map((m) => {
      const d = this.byId.get(m);
      const line = d.ident ? d.ident.line : "";
      return `<span class="idmem"><ha-icon icon="${this._identIcon(line, d.ident ? d.ident.category : d.category)}" aria-hidden="true"></ha-icon>${esc(d.name)} <small>${esc(d.ident ? d.ident.label : "")}</small></span>`;
    }).join("");
    const bond = a.type === "bond";
    const title = bond ? `${esc(a.name)} · ${esc(a.label)}` : `Show ${esc(a.name)} as a ${esc(a.label.toLowerCase())}?`;
    const sub = bond ? `${a.members.length} devices, one marker · the appliance shows its state` : `It stays a plug; on the plan it looks and acts like the ${esc(a.label.toLowerCase())}`;
    return `<div class="idrow2"><label class="idck"><input type="checkbox" data-act="idsel" data-id="${esc(k)}"${sel[k] ? " checked" : ""} aria-label="Select ${esc(a.name)}"></label>
      <span class="idicons" aria-hidden="true"><ha-icon class="to" icon="${bond ? "mdi:link-variant" : ic}"></ha-icon></span>
      <span class="idn"><span class="idt"><span class="idnm"><b>${title}</b>${this._confPill(a.confidence)}</span>${this._identActs(k, open, "idnot", a.key, bond ? "Not together" : "Keep as a plug", bond ? "These devices are not one appliance; not suggested again" : "Keep it a plug; not suggested again")}</span>
        <small>${sub}</small>
        <span class="idmems">${mem}</span>
        ${open ? this._identWhyShort(a.why || [], open === "all") : ""}</span></div>`;
  },

  /** What accepting the selection changes, in one line (the confirmation). */
  _identSummary(chosen) {
    const ds = chosen.filter((x) => x.d), bs = chosen.filter((x) => x.a && x.a.type === "bond"), ks = chosen.filter((x) => x.a && x.a.type === "kind");
    const parts = [];
    if (ds.length) {
      const lists = ds.filter((x) => x.d.category_auto !== x.d.ident.category).length;
      parts.push(`${ds.length} device${ds.length > 1 ? "s" : ""} change type${lists === ds.length ? " and list" : lists ? ` (${lists} change list)` : ""}`);
    }
    const mv = ds.filter((x) => this._identEffects(x.d, false).some((f) => /on the Mobile card/.test(f))).length;
    if (mv) parts.push(`${mv} move${mv > 1 ? "" : "s"} group on the Mobile card`);
    if (bs.length) parts.push(`${bs.length} bond${bs.length > 1 ? "s" : ""} (one marker each)`);
    if (ks.length) parts.push(`${ks.length} plug${ks.length > 1 ? "s" : ""} shown as appliance${ks.length > 1 ? "s" : ""}`);
    return parts.join(" · ");
  },

  /** A section's header: DF's selection pattern (as Device inclusion): N of M selected · Select all · Clear. */
  _identSecHead(icon, title, sec, rows, sel) {
    const on = rows.filter((x) => sel[x.k]).length;
    return `<div class="inch idsech2"><ha-icon icon="${icon}"></ha-icon><h3>${title}</h3><span style="flex:1"></span>${this._selTools(on, rows.length, "idsecall", "idsecnone", `data-id="${sec}"`)}</div>`;
  },

  /** Review device suggestions: two sections, one selection, one confirmation, one Undo. */
  _identReviewHtml(wrap) {
    const dlg = this.s.dialog;
    const all = this._identAll();
    const sel = this._identSel(dlg);
    const ids = all.filter((x) => x.d), appl = all.filter((x) => x.a);
    const why = (k) => (dlg.why === k ? (dlg.whyAll ? "all" : "one") : "");
    const byCat = new Map();
    for (const x of ids) {
      const c = x.d.ident.category;
      if (!byCat.has(c)) byCat.set(c, []);
      byCat.get(c).push(x.d);
    }
    const sec1 = [...byCat.entries()].map(([c, ds]) => `<div class="idgh">${esc((GROUPS[c] || GROUPS.other)[0])} <span>${ds.length}</span></div>${ds.map((d) => this._identRowHtml(d, sel, why(`d:${d.id}`))).join("")}`).join("");
    const sec2 = appl.map((x) => this._applRowHtml(x.a, sel, why(x.k))).join("");
    const chosen = all.filter((x) => sel[x.k]);
    const n = chosen.length;
    const confirm = dlg.confirm && n ? `<div class="idconfirm"><b>Accept ${n} suggestion${n > 1 ? "s" : ""}?</b><span>${esc(this._identSummary(chosen))}</span><span class="idcfa"><button class="btn" data-act="idcancel">Cancel</button><button class="btn primary" data-act="idconfirm">Confirm</button></span></div>` : "";
    return wrap(`<div class="idhead"><ha-icon icon="mdi:line-scan" aria-hidden="true"></ha-icon><span><span class="idtitle"><h2>Review device suggestions</h2>${this._tip("devsugg")}</span><small>${all.length} suggestion${all.length === 1 ? "" : "s"} · Changes apply only after approval · Positions, custom appearance and parts are kept</small></span><button class="small" data-act="closedlg" aria-label="Close">${SVG.close}</button></div>
      <div class="idlist">
        ${sec1 ? `<div class="incsec idsec2">${this._identSecHead("mdi:shape-outline", "What your devices are", "d", ids, sel)}${sec1}</div>` : ""}
        ${sec2 ? `<div class="incsec idsec2">${this._identSecHead("mdi:link-variant", "Devices that work together", "a", appl, sel)}<p class="fhelp idsech">Each device keeps what it is; together they become the appliance you use.</p>${sec2}</div>` : ""}
        ${!sec1 && !sec2 ? `<p>Nothing to review.</p>` : ""}
      </div>
      ${confirm}
      <div class="acts idfoot">${all.length > 1 ? `<span class="idn2">${n} selected</span><span style="flex:1"></span><button class="btn" data-act="idaskall">Accept all ${all.length}</button><button class="btn primary" data-act="idask"${n ? "" : " disabled"}>Accept ${n} selected</button>` : `<span style="flex:1"></span><button class="btn primary" data-act="idaskall">Accept</button>`}</div>`, 620);
  },

  /** Apply the selected suggestions; one Undo brings everything back. */
  async _identApplySel() {
    const dlg = this.s.dialog;
    const sel = this._identSel(dlg);
    const chosen = this._identAll().filter((x) => sel[x.k]);
    const undo = { ids: [], bonds: [], appl: [] };
    for (const x of chosen.filter((y) => y.d)) {
      await this._ws("devices/options", { device_id: x.d.id, ident: "accept" }).catch((err) => this._saveError(err));
      undo.ids.push(x.d.id);
    }
    const bonds = chosen.filter((y) => y.a && y.a.type === "bond");
    if (bonds.length && this.work) {
      this._change(() => {
        const wb = this.work.bonds || (this.work.bonds = {});
        const meta = this.work.bond_meta || (this.work.bond_meta = {});
        for (const x of bonds) {
          const ms = x.a.members;
          const bid = `b${Date.now().toString(36)}${undo.bonds.length}`;
          wb[bid] = [...ms];
          meta[bid] = { name: x.a.name };
          x.bid = bid;
          const lead = ms.find((m) => this.work.positions[m]);
          if (lead) for (const m of ms) if (m !== lead && this.work.positions[m]) this._moveTo(m, this.work.positions[lead].x, this.work.positions[lead].y, !!this.work.positions[lead].approx);
          undo.bonds.push(bid);
        }
      });
    }
    // The appliance: the bond's own type (Appliances / Dryer), or the plug's Appliance kind (it stays a plug).
    for (const x of chosen.filter((y) => y.a && (y.a.type === "kind" || y.bid))) {
      const target = x.bid ? `bond:${x.bid}` : x.a.members[0];
      if (!x.bid && (this.deviceOpts[target] || {}).appliance) continue; // the user's own Appliance kind stays
      await this._ws("devices/options", { device_id: target, ...(x.bid ? { category: "appliances" } : {}), appliance: x.a.appliance }).catch((err) => this._saveError(err));
      undo.appl.push(target);
    }
    this.s.idUndo = undo;
    await this._reloadDevices();
    // The review stays open while suggestions are left (an action's result shows where it was done): the applied ones
    // are gone from it, nothing is ticked, the rest can be done next. It closes only when nothing is left.
    if (this.s.dialog === dlg && this._identAll().length) Object.assign(dlg, { sel: {}, confirm: false });
    else if (this.s.dialog === dlg) this.s.dialog = null;
    const n = undo.ids.length + undo.bonds.length + chosen.filter((y) => y.a && y.a.type === "kind").length;
    this.s.toast = null;
    this._toast(`${n} suggestion${n > 1 ? "s" : ""} applied · positions, look and parts are kept`, { act: "idundo" });
    this._render();
  },

  /** Undo of the last review: the older types back, the new bonds gone, appliance kinds cleared. */
  async _identUndo() {
    const u = this.s.idUndo;
    if (!u) return;
    this.s.idUndo = null;
    for (const id of u.ids) await this._ws("devices/options", { device_id: id, ident: "undo" }).catch((err) => this._saveError(err));
    for (const id of u.appl) await this._ws("devices/options", { device_id: id, appliance: null, ...(id.startsWith("bond:") ? { category: null } : {}) }).catch((err) => this._saveError(err));
    if (u.bonds.length && this.work) {
      this._change(() => {
        for (const b of u.bonds) {
          if (this.work.bonds) delete this.work.bonds[b];
          if (this.work.bond_meta) delete this.work.bond_meta[b];
        }
      });
    }
    await this._reloadDevices();
    this._toast("Undone: everything is as it was", false);
    this._render();
  },

  // ------------------------------------------------------------------ rooms
  /** Which room a placed spot is in: the room shape it sits in, else Home Assistant's area. */
  _spotRoom(id) {
    const pos = this.work && this.work.positions[id];
    if (pos) {
      const sh = this.work.shapes || {};
      const R = this._ratio();
      const hit = Object.keys(sh).find((k) => Array.isArray(sh[k]) && sh[k].length >= 3 && !(this.work.hidden_rooms || []).includes(k) && ptInPoly(pos.x, pos.y, sh[k], R));
      if (hit) return hit;
    }
    const d = this.byId.get(id);
    if (d && d.split) {
      const e = this._hass && this._hass.entities && this._hass.entities[d.entity_id];
      if (e && e.area_id) return e.area_id;
    }
    return d ? d.area_id : null;
  },

  _roomName(aid) {
    const a = this.areaById && this.areaById.get(aid);
    return (a && a.name) || aid || "";
  },

  /** The room chip: its icon, colour and name (as in the Explorer); a tap highlights the room on the plan. */
  _roomChip(aid, id) {
    if (!aid) return "";
    const nm = this._roomName(aid);
    const multi = this.plans.length > 1 && this._plan();
    const on = this.s.inspRoom && this.s.inspRoom.sel === id && this.s.inspRoom.aid === aid;
    const c = this._roomCol(aid);
    return `<button class="roomchip ${on ? "on" : ""}" data-act="inroom" data-id="${esc(aid)}" style="--rc:${c}" title="Show the room on the plan" aria-pressed="${!!on}"><ha-icon icon="${esc(this._roomIco(aid, nm))}"></ha-icon>${multi ? `${esc(this._plan().name)} · ` : ""}${esc(nm)}</button>`;
  },

  // ------------------------------------------------------------------ the context line
  _ago(t) {
    const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000));
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
  },

  /** One line from Home Assistant's own state: "Docked · 87 %", "Cooling · 23 °C", "On · 28 W", "Clear · 4 min ago". */
  _ctxLine(d) {
    const h = this._hass;
    if (!h || !d) return "";
    const e = d.split || d.loose ? d.entity_id : this.mainEntity[d.id] || d.main_entity;
    // GN-1 (John 12 Dec 16:25): a device Home Assistant no longer provides says so, and what to do
    if (this._isGone(d)) return `<span class="igone">No longer in Home Assistant: its integration was removed or isn't loading. If it is gone, remove it from the plan.</span>`;
    const st = e && h.states[e];
    if (!st) return "";
    const fmt = (x) => (h.formatEntityState ? h.formatEntityState(x) : x.state);
    const bits = [fmt(st)];
    if (st.state === "unavailable") return bits[0];
    const dom = e.split(".")[0];
    const ents = d.split || d.loose ? [e] : (d.entities || []).map((x) => x.entity_id);
    const find = (dc) => ents.map((x) => h.states[x]).find((x) => x && x.attributes && x.attributes.device_class === dc && !["unavailable", "unknown"].includes(x.state));
    if (dom === "vacuum" || dom === "lawn_mower") {
      const b = st.attributes.battery_level != null ? st.attributes.battery_level : (find("battery") || {}).state;
      if (b != null && b !== "" && !Number.isNaN(Number(b))) bits.push(`${Math.round(Number(b))} %`);
    } else if (dom === "climate" || dom === "water_heater") {
      const t = st.attributes.current_temperature;
      if (t != null) bits.push(`${t} ${(h.config && h.config.unit_system && h.config.unit_system.temperature) || "°C"}`);
    } else if (["switch", "light", "fan"].includes(dom)) {
      const p = find("power");
      if (p) bits.push(fmt(p));
    } else if (["binary_sensor", "cover", "lock"].includes(dom)) {
      const b = find("battery");
      bits.push(this._ago(st.last_changed));
      if (b && dom !== "binary_sensor") bits.push(fmt(b));
    }
    return bits.filter(Boolean).join(" · ");
  },

  // ------------------------------------------------------------------ Device parts
  /** The parts of a device: its independently controllable entities (light, switch, cover, fan, valve; never
   *  config / diagnostic ones). Null when the section doesn't show: fewer than 2, or a type with its own handling —
   *  unless parts are already placed (an existing split). */
  _partsOf(d) {
    if (!d || d.split || d.loose || !this.work) return null;
    const placed = this._splitSpots(d.id);
    const ents = (d.entities || []).filter((x) => !x.other && PART_DOMAINS.includes(x.domain));
    if (placed.length) {
      const keys = new Set(ents.map((x) => x.entity_id));
      for (const k of placed) if (!keys.has(k.slice(7))) ents.push({ entity_id: k.slice(7), domain: k.slice(7).split(".")[0], name: entName(this._hass, k.slice(7)) });
      return ents;
    }
    if (ents.length < 2 || this._ownHandled(d)) return null;
    return ents;
  },

  /** 0.15.10: a new light part starts with its device's light settings (type, size, colour), at its own place: the
   *  device's light stays stored on the device for when the split is removed. Only for a light entity. */
  _partLight(devId, eid) {
    const L = (this.work.positions[devId] || {}).light;
    if (!L || !L.type || String(eid).split(".")[0] !== "light") return {};
    const keep = { ...L };
    for (const k of ["cx", "cy", "x1", "y1", "x2", "y2", "pts"]) delete keep[k]; // places on the plan stay the device's
    return keep.type === "xmas" && (keep.lay || "line") === "line" ? {} : { light: keep };
  },

  /** 0.15.10: how far a light sits from its marker, in screen pixels (0 when it follows the marker). */
  _lightAway(pos) {
    const l = pos && pos.light;
    if (!l || !Number.isFinite(l.cx) || !Number.isFinite(l.cy)) return 0;
    const pxw = (this._vpW || 800) * (this.s.z || 1);
    return (Math.hypot(l.cx - pos.x, (l.cy - pos.y) / this._ratio()) * pxw) / 100;
  },

  _partName(e) {
    return (e.name && e.name !== e.entity_id ? e.name : null) || entName(this._hass, e.entity_id);
  },

  /** The room a part belongs in: its Home Assistant area, else the room named in its name (longest name first). */
  _partHome(eid, name) {
    const e = this._hass && this._hass.entities && this._hass.entities[eid];
    if (e && e.area_id && this.work.anchors[e.area_id]) return e.area_id;
    const nm = ` ${String(name || "").toLowerCase()} `;
    const rooms = [...(this.areaById ? this.areaById.values() : [])].filter((a) => this.work.anchors[a.area_id || a.id]).sort((x, y) => String(y.name).length - String(x.name).length);
    const idOf = (a) => a.area_id || a.id;
    const aliases = (a) => ((this._hass && this._hass.areas && this._hass.areas[idOf(a)] && this._hass.areas[idOf(a)].aliases) || a.aliases || []).map((x) => String(x).toLowerCase());
    // 1. the whole room name or one of HA's area aliases in the part's name ("Kitchen spots", alias "Living")
    const hit = rooms.find((a) => [String(a.name || "").toLowerCase(), ...aliases(a)].some((n) => n && nm.includes(` ${n} `)));
    if (hit) return idOf(hit);
    // 2. 0.15.3: one significant word of the part's name that is a word of exactly one room on this plan
    //    ("Living shutter" → Living Room); type words don't count; two rooms share it → no guess
    const TYPE = new Set(["light", "lights", "lamp", "lamps", "ceiling", "shutter", "shutters", "spots", "spot", "pendant", "switch", "relay", "blind", "blinds", "cover", "socket", "plug", "outlet", "fan", "valve", "wall", "room", "strip", "led", "main", "door", "window"]);
    const words = nm.split(/[^a-z0-9\u00c0-\u024f\u0370-\u03ff]+/).filter((w) => w.length >= 4 && !TYPE.has(w));
    for (const w of words) {
      const m = rooms.filter((a) => String(a.name || "").toLowerCase().split(/[^a-z0-9\u00c0-\u024f\u0370-\u03ff]+/).includes(w));
      if (m.length === 1) return idOf(m[0]);
    }
    return null;
  },

  /** "Place all in their rooms": each not-yet-placed part near its room's pin, approximate (only this device). */
  _placeAllParts(d) {
    const parts = this._partsOf(d) || [];
    const placed = new Set(this._splitSpots(d.id));
    const todo = parts.filter((e) => !placed.has(`entity:${e.entity_id}`));
    const byRoom = new Map();
    let none = 0;
    for (const e of todo) {
      const aid = this._partHome(e.entity_id, this._partName(e));
      if (!aid) { none++; continue; }
      byRoom.set(aid, [...(byRoom.get(aid) || []), e]);
    }
    let n = 0;
    this._change(() => {
      for (const [aid, list] of byRoom) {
        const spots = this._freeSpots(aid, list.length);
        list.forEach((e, i) => {
          const p = spots[i] || this.work.anchors[aid];
          if (!p) return;
          this.work.positions[`entity:${e.entity_id}`] = { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000, of: d.id, approx: true, ...this._partLight(d.id, e.entity_id) };
          n++;
        });
      }
    });
    this._syncSplit();
    const msg = [`${n} part${n === 1 ? "" : "s"} placed in their rooms (approximate).`];
    if (none) msg.push(`${none} without a room: use Place where it acts.`);
    this._toast(msg.join(" "));
  },

  /** 0.15.3: "NSPanel-Easy by edwardtfn · firmware 2026.10.7" (Home Assistant's own wording). */
  _aboutLine(d) {
    if (!d || (!d.model && !d.manufacturer)) return "";
    const what = d.model && d.manufacturer ? `${d.model} by ${d.manufacturer}` : d.model || d.manufacturer;
    return d.sw_version ? `${what} · firmware ${d.sw_version}` : what;
  },

  /** The Device parts section (a controller). 0.15.3: a list of child devices, not a form (FEEDBACK-0.15.2 #5).
   *  0.15.10: the same section on the controller and on every part (here = the one open): the controller first, then
   *  its parts, the open one marked "This part". Placing and removing parts stay on the controller.
   *  0.15.11 (John 9 Dec): every row the same tile and height; no "Connections" (the lines show while the controller or
   *  a part is selected); "Place" and "Auto-place N parts" as buttons; no ⋯ menu: a one-part split has "Unsplit…", a
   *  controller with several parts "Remove parts from the plan…", which opens a selection (DF's selection pattern). */
  _partsSecHtml(d, here) {
    const parts = this._partsOf(d);
    if (!parts) return "";
    const s = this.s;
    const onPart = !!here && here !== d.id;
    const spots = new Set(this._splitSpots(d.id));
    const nPlaced = parts.filter((e) => spots.has(`entity:${e.entity_id}`)).length;
    const sum = `${nPlaced} of ${parts.length} placed`;
    const one = parts.length <= 1;
    const sel = !onPart && s.partsSel && s.partsSel.ctrl === d.id ? s.partsSel : null;
    const body = () => {
      const all = s.partsAll === d.id || !!sel;
      const shown = all ? parts : parts.slice(0, 8);
      const tile = (icon) => `<span class="pico ico">${icon}</span>`;
      const rows = shown.map((e) => {
        const key = `entity:${e.entity_id}`;
        const placed = spots.has(key);
        const placing = s.placingBox === `${d.id}|${e.entity_id}`;
        const pos = placed && this.work.positions[key];
        const room = placed ? this._spotRoom(key) : null;
        const ico = e.domain === "light" ? "mdi:lightbulb-outline" : e.domain === "cover" ? "mdi:window-shutter" : e.domain === "fan" ? "mdi:fan" : e.domain === "valve" ? "mdi:valve" : "mdi:toggle-switch-outline";
        const where = placed ? esc(this._roomName(room) || "On the plan") : placing ? "Click on the plan…" : "Not placed";
        const st = !placed ? "" : pos && pos.approx ? `<span class="pdot" title="Approximate: drag it to its exact spot"></span>` : `<ha-icon class="pok" icon="mdi:check-circle-outline" title="Placed"></ha-icon>`;
        const ck = sel ? (placed ? `<input type="checkbox" class="pck" data-act="partspick" data-id="${esc(key)}" ${sel.keys.includes(key) ? "checked" : ""} aria-label="Select ${esc(this._partName(e))}">` : `<span class="pck"></span>`) : "";
        const end = sel ? "" : key === here ? `<small class="phere">This part</small>` : placed ? `<button class="small" data-act="locate" data-id="${esc(key)}" title="Show on plan" aria-label="Show on plan">${SVG.locate}</button><button class="small" data-act="selid" data-id="${esc(key)}" title="Open this part" aria-label="Open this part">›</button>`
          : onPart ? "" : placing ? `<button class="link" data-act="boxcancel">Cancel</button>` : `<button class="btn sm" data-act="splitplace" data-id="${esc(e.entity_id)}">Place</button>`;
        return `<div class="prt">${ck}${tile(`<ha-icon icon="${ico}"></ha-icon>`)}<span class="pmain"><span class="pnm" title="${esc(e.entity_id)}">${esc(this._partName(e))}</span><small>${where}</small></span>${st}${end}</div>`;
      }).join("");
      // the controller itself, first
      const croom = this.work.positions[d.id] ? this._spotRoom(d.id) : d.area_id;
      const ctrl = `<div class="prt">${sel ? `<span class="pck"></span>` : ""}${tile(this._iconHtml(d))}<span class="pmain"><span class="pnm">${esc(d.name)}</span><small>${esc(["Controller", this._roomName(croom)].filter(Boolean).join(" · "))}</small></span>${sel ? "" : !onPart ? `<small class="phere">This device</small>` : `${this.work.positions[d.id] ? `<button class="small" data-act="locate" data-id="${esc(d.id)}" title="Show on plan" aria-label="Show on plan">${SVG.locate}</button>` : ""}<button class="small" data-act="selid" data-id="${esc(d.id)}" title="Open the controller" aria-label="Open the controller">›</button>`}</div>`;
      const more = !sel && parts.length > 8 ? `<button class="link pmore" data-act="partsall2" data-id="${esc(d.id)}">${all ? "Show fewer" : `Show all ${parts.length}`}</button>` : "";
      const left = parts.length - nPlaced;
      const foot = [];
      if (sel) {
        const n = sel.keys.length;
        foot.push(`<div class="psel">${this._selTools(n, nPlaced, "partspickall", "partspicknone")}<span style="flex:1"></span><button class="link" data-act="partssel">Cancel</button></div>`);
        foot.push(`<button class="btn danger" data-act="partsoffsel" ${n ? "" : "disabled"}>${n ? `Remove ${n} part${n === 1 ? "" : "s"}…` : "Remove parts…"}</button>`);
      } else if (!onPart) {
        if (left && !one) foot.push(`<button class="btn pwide" data-act="partsall" title="Place the parts that aren't on the plan near the room each one acts in (approximate)"><ha-icon icon="mdi:auto-fix"></ha-icon>Auto-place ${left} part${left === 1 ? "" : "s"}</button>`);
        // 0.15.16 (H19, rule 26): choosing parts lives here, where the selection opens, for every controller with
        // several placed parts; a one-part box has Unsplit in its footer
        if (nPlaced && (this._virtual(d) || !one)) foot.push(this._iact(one ? { act: "partoff", id: `entity:${parts[0].entity_id}`, icon: "mdi:call-merge", label: "Unsplit…", noteHtml: `${nm(this._partName(parts[0]))} merges with ${esc(d.name)}, as one marker.` } : { act: "partssel", id: d.id, icon: "mdi:map-marker-remove-outline", label: "Remove parts from the plan…", note: "Choose which. They go back to its list of parts, ready to place again." }));
      }
      const unlit = !one && left && parts.some((e) => e.domain === "light") ? `<p class="fhelp" style="margin-top:6px">Parts that aren't placed don't light up the plan.</p>` : "";
      return `<p class="fhelp">${onPart ? "One device, placed where each part acts." : "Place each part where it acts."} ${this._tip("split")}</p>${ctrl}${rows}${more}${unlit}${foot.length ? `<div class="pfoot">${foot.join("")}</div>` : ""}`;
    };
    return this._isec("parts", { title: "Device parts", sum, icon: "mdi:source-branch", cls: "prtsec", body });
  },

  /** 0.15.11: a removal or "end the relationship" action (card footers, Device parts): icon and red label, and one grey
   *  line under it that says what happens (visible, no hover text needed). */
  _iact(a) {
    // 0.15.12: noteHtml = a note that names something (built with nm(), already escaped)
    const note = dfTerms(a.noteHtml || (a.note ? esc(a.note) : "")); // 0.15.16 (H14): DF terms marked
    return `<div class="iactw"><button class="iact" data-act="${esc(a.act)}"${a.id ? ` data-id="${esc(a.id)}"` : ""}><ha-icon icon="${esc(a.icon)}"></ha-icon><span>${esc(a.label)}</span></button>${note ? `<small class="iactn">${note}</small>` : ""}</div>`;
  },

  /** 0.15.12 (D3): a virtual controller (no box: Node-RED, template or group devices), chosen in "What is it?". */
  _virtual(d) {
    return !!d && this._whatCur(this.deviceOpts[d.id]) === "buttons:virtual";
  },

  /** 0.15.12 (D3): a real box with parts on the plan can't leave the plan; its parts come off first (Unsplit, or
   *  Remove parts). A virtual controller can (its parts stay where they act). */
  _boxHeld(d) {
    return !!d && !d.split && !d.loose && !!this.work && !this._virtual(d) && this._splitSpots(d.id).length > 0;
  },

  /** 0.15.12 (D3, D4): a held box's footer and Delete key. One part: Unsplit. 0.15.16 (H19): several parts: "Remove from
   *  the plan" as on every device card (05b), the controller and its placed parts together (`_removeWithParts`). */
  _partsOffAct(d) {
    if (this._oneToOne(d.id)) {
      const key = this._splitSpots(d.id)[0];
      const part = this.byId.get(key);
      return { act: "partoff", id: key, icon: "mdi:call-merge", label: "Unsplit…", noteHtml: `${nm(part ? part.name : "The part")} merges with ${esc(d.name)}, as one marker.` };
    }
    const n = this._splitSpots(d.id).length;
    return { act: "remove", icon: "mdi:map-marker-remove-outline", label: "Remove from the plan", note: `Goes back to the Device Explorer with its ${n} part${n === 1 ? "" : "s"}. Undo brings it back.` };
  },

  /** 0.15.16 (H19): a controller leaves the plan with all its placed parts (they wait in its list of parts). Undo. */
  _removeWithParts(id) {
    const keys = this._splitSpots(id);
    this._change(() => {
      for (const k of keys) delete this.work.positions[k];
      this._unbond(id);
      delete this.work.positions[id];
    });
    for (const k of keys) {
      const it = this.byId.get(k);
      if (it && it.split) { this.byId.delete(k); this.devices = this.devices.filter((x) => x !== it); }
    }
  },

  /** 0.15.11: does this controller have one controllable part (a 1:1 split, made in Advanced) or several? */
  _oneToOne(ctrlId) {
    const c = this.byId.get(ctrlId);
    return ((c && this._partsOf(c)) || []).length <= 1;
  },

  /** 0.15.11, one way to take parts off the plan (John 9 Dec): parts of a controller with several become "Not placed"
   *  (the split stays); a 1:1 part is Unsplit: the device takes back the part's light (type, size, colour as tuned at
   *  the part), glued to its own marker. Undo brings everything back. Returns true for an Unsplit. */
  _partsOff(keys) {
    keys = keys.filter((k) => this.work.positions[k]);
    if (!keys.length) return false;
    const of = this.work.positions[keys[0]].of;
    const one = keys.length === 1 && !!of && this._oneToOne(of);
    this._change(() => {
      // 0.15.12: a 1:1 part whose device is not on this plan (a virtual controller that left): the device comes back
      // where its part was, so its light is never lost
      const pp = this.work.positions[keys[0]] || {};
      if (one && of && !this.work.positions[of] && this.byId.has(of)) this.work.positions[of] = { x: pp.x, y: pp.y, ...(pp.approx ? { approx: true } : {}) };
      const cp = of && this.work.positions[of];
      const L = pp.light;
      if (one && cp && L) {
        const light = { ...L };
        for (const k of ["cx", "cy", "x1", "y1", "x2", "y2", "pts"]) delete light[k];
        cp.light = light;
      }
      for (const k of keys) delete this.work.positions[k];
    });
    for (const k of keys) {
      const it = this.byId.get(k);
      if (it && it.split) { this.byId.delete(k); this.devices = this.devices.filter((x) => x !== it); }
      if (this.s.sel === k) this.s.sel = of && this.byId.has(of) ? of : null;
    }
    return one;
  },

  /** "Part 2 of 2" for a placed part. */
  _partIndex(d) {
    const dev = this.byId.get(d.of);
    const parts = (dev && this._partsOf(dev)) || [];
    const i = parts.findIndex((e) => e.entity_id === d.entity_id);
    // 0.15.12 (D1): "7 of 9" after the device's name; nothing for a 1:1 part
    return i >= 0 && parts.length > 1 ? `${i + 1} of ${parts.length}` : "";
  },
});
