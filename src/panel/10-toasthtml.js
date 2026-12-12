Object.assign(DeviceFloorplanPanel.prototype, {

  _toastHtml() {
    const t = this.s.toast;
    if (!t) return "";
    // 0.15.14 (D-8): in Doors & windows the toast sits by the right panel, where the user is connecting
    return `<div class="toast ${this.s.tool === "doors" && !this.s.sideHidden ? "side" : ""}" id="toast" role="status"><span>${dfTerms(esc(t.text))}</span>${(t.acts || []).map(([a, l, d]) => `<button data-act="${esc(a)}"${Object.entries(d || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("")}>${esc(l)}</button>`).join("")}${t.undo && t.undo.act ? `<button data-act="${esc(t.undo.act)}" data-id="${esc(t.undo.id || "")}" data-q="${t.undo.q || ""}" data-ok="1">Undo</button>` : t.undo ? `<button data-act="toastundo">Undo</button>` : ""}<button data-act="toastclose" aria-label="Dismiss" style="color:#c4c8cd">✕</button></div>`;
  },

  // -------------------------------------------------------------- dialogs
  _modalHtml() {
    const dlg = this.s.dialog;
    if (!dlg) return "";
    if (dlg.type === "dwupg") return this._dwUpgHtml();
    // 0.14.9.14 (#9): one dialog shell: the footer (.acts) stays visible at the bottom, only the middle scrolls.
    // A step dialog (wiz) has a fixed frame: same height and top on every step; header, stepper and footer stay, only the body scrolls.
    // 0.15.11: three dialog sizes, one rule (John 9 Dec): small 440 for a question or a confirmation, standard 560 for
    // what you fill in or follow, wide 720 for what you read or compare in columns (and the forms); Live view keeps 1000.
    const dlgW = (w) => (w >= 900 ? w : w > 600 ? 720 : w > 480 ? 560 : 440);
    const wrap = (inner, width = 560, wiz = false) => `<div class="modal${wiz ? " wizm" : ""}" data-act="modalbg"><div class="dialog ${wiz ? "wiz" : "stickyacts"}" role="dialog" aria-modal="true" style="max-width:${dlgW(width)}px">${dfTermsP(inner)}</div></div>`; // TX-1: DF terms in its sentences
    if (dlg.type === "create" || dlg.type === "settings") return `<div class="modal" data-act="modalbg">${this._planFormHtml(dlg.type, false)}</div>`;
    if (dlg.type === "whatplan") return this._setupHtml(true);
    if (dlg.type === "sextant") return this._sextantHtml(dlg, wrap);
    if (dlg.type === "mkhelp") return this._mkHelpHtml();
    if (dlg.type === "ophelp") return this._opHelpHtml(); // 0.15.16 (D-33)
    const p = this._plan();
    // 0.14.9.6 (handover pp. 19, 29): a consequential bond action asks first, naming the target and the outcome.
    if ((dlg.type === "prop" || dlg.type === "sitedisp") && dlg._snap == null) dlg._snap = this._dlgSig(dlg); // #3
    if (dlg.type === "confirm") {
      return wrap(`<h2>${esc(dlg.title)}</h2><p>${dlg.html || esc(dlg.text)}</p>${dlg.check ? `<label class="pachoice"><input type="checkbox" id="dlgck"><span><b>${esc(dlg.check.label)}</b></span></label>` : ""}
        <div class="acts" style="justify-content:flex-end"><button class="btn" data-act="dlgx">${esc(dlg.no || "Cancel")}</button><button class="btn ${dlg.safe ? "primary" : "danger"}" data-act="${esc(dlg.act)}" data-id="${esc(dlg.id || "")}"${dlg.q ? ` data-q="${dlg.q}"` : ""} data-ok="1">${esc(dlg.ok)}</button></div>`, 440);
    }
    if (dlg.type === "ai") return this._aiHtml(dlg);
    // 0.15.13: leaving a step (or the plan) while the glue waits for the user's OK: nothing is kept by itself
    if (dlg.type === "glueleave") {
      return wrap(`<h2>The glued edges aren't confirmed yet</h2><p>Glue Rooms moved the edges of your overlapping rooms. Keep them, or put the shapes back as they were.</p>
        <div class="acts" style="justify-content:flex-end"><button class="btn" data-act="dlgx">Stay</button><button class="btn" data-act="glueleave" data-v="undo">Undo the glue</button><button class="btn primary" data-act="glueleave" data-v="ok">Looks good</button></div>`, 440);
    }
    // 0.15.12 (D7): the engine behind Auto-Shape, its credit and licence
    if (dlg.type === "reshape") {
      const R = RESHAPE;
      return wrap(`<h2><ha-icon icon="mdi:creation" style="color:var(--primary-color)"></ha-icon> Auto-Shape</h2><p class="fhelp">Powered by ${esc(R.name)} · by ${esc(R.by)}</p>
        <div class="rsabout"><b>${esc(R.name)} ${esc(R.version)}</b><span>${esc(R.what)}: walls, openings and rooms read from your floorplan picture.</span><small>Developed by ${esc(R.by)} · © ${R.year} ${esc(R.by)} · ${esc(R.license)}</small></div>
        <div class="acts" style="justify-content:flex-end"><button class="btn primary" data-act="dlgx">Close</button></div>`, 440);
    }
    if (dlg.type === "ident") return this._identReviewHtml(wrap);
    if (dlg.type === "delete") {
      const n = p ? Object.keys(p.positions || {}).length : 0;
      const what = p && p.kind === "floor" ? "floor" : "plan";
      // What goes: the plan, its picture and the sensor Device Floorplan made for it; never a device of the user's.
      const sen = Object.values((this._hass && this._hass.states) || {}).find((x) => x.entity_id.startsWith("sensor.") && (x.attributes || {}).plan_id === p.id);
      return wrap(`<h2>Delete “${esc(p.name)}”?</h2><p><b>${esc(p.name)}</b> and its picture are removed from Device Floorplan, with the sensor it made for this ${what}${sen ? ` (<code>${esc(sen.entity_id)}</code>)` : ""}.</p>
        ${n ? `<p>The positions of <b>${n} placed device${n > 1 ? "s" : ""}</b> on this ${what} are lost; the devices stay in Home Assistant and can be placed again.</p>` : ""}<p>Your Home Assistant devices and entities are not touched.</p>
        <div class="acts"><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" style="background:var(--error-color,#b3261e)" data-act="dodelete">Delete ${what}</button></div>`);
    }
    if (dlg.type === "frame") return this._frameHtml(dlg, wrap);
    if (dlg.type === "align") return this._alignHtml(dlg, wrap);
    if (dlg.type === "prop") return this._propHtml(dlg, wrap);
    if (dlg.type === "sitedisp") return this._siteDispHtml(dlg, wrap);
    if (dlg.type === "props") return this.property && this.property.done ? this._propsHtml(wrap) : "";
    if (dlg.type === "propadd") return this._propAddHtml(dlg, wrap);
    if (dlg.type === "dupchoice") return this._dupChoiceHtml(dlg, wrap);
    if (dlg.type === "dupreg") return this._dupRegHtml(dlg, wrap);
    if (dlg.type === "robot") return this._robotHtml(dlg, wrap);
    if (dlg.type === "rename") {
      return wrap(`<h2>Rename</h2><label class="f">Name<input type="text" id="rname" value="${esc(dlg.name ?? p.name)}" maxlength="60"></label><div class="err" id="formerr"></div>
        <div class="acts"><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="dorename">Save</button></div>`, 420);
    }
    if (dlg.type === "hideroom") {
      const a = this.areaById.get(dlg.area);
      const n = dlg.ids.length;
      return wrap(`<h2>Hide ${esc(a ? a.name : "this room")}?</h2><p>${n} device${n > 1 ? "s" : ""} from ${esc(a ? a.name : "this room")} ${n > 1 ? "are" : "is"} already on the plan. Keep ${n > 1 ? "them" : "it"} there, or take ${n > 1 ? "them" : "it"} off the plan too?</p>
        <div class="acts"><button class="btn" data-act="closedlg">Cancel</button><button class="btn" data-act="hideroom" data-keep="1">Keep ${n > 1 ? "them" : "it"}</button><button class="btn primary" data-act="hideroom" data-keep="0">Remove ${n > 1 ? "them" : "it"}</button></div>`, 480);
    }
    if (dlg.type === "bondask") {
      const A = this.byId.get(dlg.a) || { name: "This device" };
      const B = this.byId.get(dlg.b) || { name: "the other device" };
      return `<div class="modal" data-act="modalbg"><div class="dialog bondask" role="dialog" aria-modal="true" style="max-width:440px"><h2>${esc(A.name)} is now on the same spot as ${esc(B.name)}</h2>
        <p>Is it the same device listed twice, several devices that are one thing (like bulbs in one lamp), or just placed close together?</p>
        <div class="acts" style="flex-wrap:wrap;flex-direction:column;align-items:stretch"><button class="btn" data-act="bondsame">Same device – one marker</button><button class="btn primary" data-act="bondyes">Bond them – several devices, one thing</button><button class="btn" data-act="bondno">Keep separate – just the same spot</button></div>
        <p style="font-size:12px;color:var(--df-sec);margin:4px 0 0">ⓘ The same device or a bond shows as one marker. You can undo it any time.</p></div></div>`;
    }
    if (dlg.type === "ready") return wrap(this._readyHtml(), 580);
    if (dlg.type === "added") return wrap(this._addedHtml(), 520);
    if (dlg.type === "adddash") return wrap(this._addDashHtml(), 560);
    if (dlg.type === "newdash") return wrap(this._newDashHtml(), 520);
    if (dlg.type === "newdone") {
      return wrap(`<h2 class="okttl">${SVG.okcircle}“${esc(dlg.title)}” is ready</h2>
        <p>${dlg.mobile ? "Your mobile dashboard is in the sidebar. It shows your floorplans, rooms and devices, made for the phone." : "Your new dashboard is in the sidebar, with all your floorplans."} It updates by itself when you change things here.</p>
        ${dlg.mobile ? `<p style="font-size:13px;opacity:.8">Tip: in the Home Assistant app on your phone, open Settings → Companion app and choose this dashboard as the one the app opens with.</p>` : ""}
        <div class="acts"><button class="btn" data-act="closedlg">Close</button><button class="btn primary" data-act="opendash" data-path="${esc(dlg.path)}">Open dashboard</button></div>`, 520);
    }
    if (dlg.type === "preview") {
      return `<div class="modal" data-act="modalbg"><div class="dialog" role="dialog" aria-modal="true" style="max-width:1000px;width:100%"><h2 class="okttl">Live view · ${esc(p.name)} <span class="live"><i></i>LIVE</span></h2>
        <p>This is your plan, live. Try it: tap a sensor or a light to open its details and controls. This is the default style; you can adjust what the card shows and how it looks in the card's settings.</p>
        <div class="cardprev" id="cardprev"></div>
        <div class="acts">${dlg.from ? `<button class="btn" data-act="dlgback" style="margin-right:auto">← Back</button>` : ""}<button class="btn" data-act="closedlg">Close</button><button class="btn primary" data-act="toadddash">${dlg.dash ? "+ Add to another dashboard" : "Add to dashboard"}</button></div></div></div>`;
    }
    if (dlg.type === "export") {
      const n = p ? Object.keys((this.work || {}).positions || {}).length : 0;
      return wrap(`<h2>Export “${esc(p.name)}”</h2><p>${n} placed device${n === 1 ? "" : "s"}. Choose a format:</p>
        <button class="opt" data-act="doexport" data-fmt="csv" style="text-align:left;background:transparent"><span><b>CSV spreadsheet</b><span>One row per device: name, area, connection, position (% of the image, and metres if measured), status. For Excel, inventory or network planning.</span></span></button>
        <button class="opt" data-act="doexport" data-fmt="json" style="text-align:left;background:transparent"><span><b>Plan backup (JSON)</b><span>The whole plan: picture, measurements, rooms, devices, doors and windows, and its settings. Restore it with ⋮ → Restore from a backup, or with “Import a plan” when creating a new plan, also on another Home Assistant.</span></span></button>
        <button class="opt" data-act="doexport" data-fmt="png" style="text-align:left;background:transparent"><span><b>Picture (PNG)</b><span>The plan with the devices drawn on it and a legend. For printing or handing over to an installer.</span></span></button>
        ${p && p.site && this.property ? `<button class="opt" data-act="doexport" data-fmt="propjson" style="text-align:left;background:transparent"><span><b>The complete property (JSON)</b><span>Every plan of ${esc(this.property.name || "the property")} as plan backups in one file, with the property's settings. Restore a plan with “Import a plan”.</span></span></button>` : ""}
        <button class="opt" data-act="doexport" data-fmt="md" style="text-align:left;background:transparent"><span><b>AI description (Markdown)</b><span>This floor in plain words: rooms, how they connect (open space, passage, door, wall), left and right at each opening, directions, and where each device is. Paste it into ChatGPT, Claude or another AI agent's instructions.</span></span></button>
        <p style="margin:2px 0 0;opacity:.75;font-size:13px">For Home Assistant's own voice assistants, turn on ⋮ → AI assistants instead: they ask the plan live.</p>
        <div class="box">⚠ These files show your home's layout and where your devices, sensors and cameras are. Share them carefully.</div>
        <div class="err" id="formerr">${esc(dlg.err || "")}</div>
        <div class="acts"><button class="btn" data-act="closedlg">Close</button></div>`, 560);
    }
    return "";
  },

  /** The property as a tree (site plan, House by level, buildings), one function for the
   * dashboards dialog and the Properties window. per: plan id → a count shown at the right (optional);
   * mains: name the main floor. */
  _propTreeHtml(sc, per = null, mains = false) {
    const pr = this.property || {};
    const row = (x, ico, sub) => `<div class="rdrow ${x.id === sc.focus ? "on" : ""}">${ico}<span class="rdn">${esc(x.name)}${sub ? `<small>${sub}</small>` : ""}</span>${per ? `<span class="rdc">${per.get(x.id) || 0} placed</span>` : ""}</div>`;
    return `<div class="rdtree">${sc.groups.filter((g) => g.plans.length).map((g) => {
      if (!g.label) return g.plans.map((x) => row(x, `<span class="rdlv ic"><ha-icon icon="mdi:map-outline"></ha-icon></span>`)).join("");
      const ico = g.house ? "mdi:home-outline" : "mdi:office-building-outline";
      return `<div class="rdh"><ha-icon icon="${ico}"></ha-icon>${esc(g.label)}</div>${g.plans.map((x) => row(x, `<span class="rdlv">${x.level ?? "–"}</span>`, mains && x.id === pr.main_plan ? "Main floor" : "")).join("")}`;
    }).join("")}</div>`;
  },

  /**.14.9.30 #2: "I'm ready" / "Dashboards": the scope (a plan, or the property with its
   * plans), its devices (unique), the Floorplan Dashboard and the Mobile dashboard (Open / Create), facts only. */
  _readyHtml() {
    const p = this._plan();
    const dlg = this.s.dialog;
    const sc = this._dashScope();
    const ico = `<span class="asi big"><ha-icon icon="${sc.icon}"></ha-icon></span>`;
    const title = dlg.fresh && sc.prop ? "Your property is ready" : esc(sc.name);
    let sub;
    if (sc.prop) {
      const { nb, nf } = this._propCounts();
      sub = `${sc.sub ? `${esc(sc.sub)} · ` : ""}Property · ${nb} building${nb === 1 ? "" : "s"} · ${nf} floor${nf === 1 ? "" : "s"}`;
    } else sub = p.site || p.kind === "view" ? "Site plan" : "Floorplan";
    // Unique devices: a device placed on two plans of the scope counts once.
    const seen = new Set();
    let approx = 0;
    const per = new Map();
    for (const pl of sc.plans) {
      const pos = this._planPos(pl);
      per.set(pl.id, Object.keys(pos).length);
      for (const [id, x] of Object.entries(pos)) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (x.approx) approx++;
      }
    }
    const placed = seen.size;
    // To place: devices of the scope's floors and rooms, placed on none of its plans; skipped ones never count.
    let left;
    if (sc.prop) {
      const fl = new Set(sc.plans.map((x) => x.floor_id).filter(Boolean));
      const ar = new Set(sc.plans.flatMap((x) => Object.keys((x.id === this.s.planId ? this.work && this.work.shapes : x.shapes) || {})));
      left = this.devices.filter((d) => !this.skipped.has(d.id) && !d.all_hidden && !seen.has(d.id) && (!d.loose || d.physical) && ((d.floor_id && fl.has(d.floor_id)) || (d.area_id && ar.has(d.area_id)))).length;
    } else left = this.devices.filter((d) => this._inScope(d) && this._status(d) === "unplaced" && (!d.loose || d.physical)).length;
    const total = placed + left;
    const pc = (n) => (total ? (n / total) * 100 : 0);
    const prog = `<div class="rdprog"><div class="prog"><span><span class="plk ok">${placed - approx} device${placed - approx === 1 ? "" : "s"} placed</span>${approx ? ` · <span class="plk ap">${approx} approximate</span>` : ""}</span><span class="plk rem">${left ? `${left} to place` : "all placed"}</span></div><div class="pbar"><i class="pok" style="width:${pc(placed - approx)}%"></i>${approx ? `<i class="pap" style="width:${pc(approx)}%"></i>` : ""}</div></div>`;
    const df = dlg.diff;
    let fact = "";
    if (df) {
      const parts = [df.added ? `${df.added} device${df.added === 1 ? "" : "s"} placed` : "", df.moved ? `${df.moved} moved` : "", df.removed ? `${df.removed} removed` : ""].filter(Boolean);
      fact = parts.length ? `${parts.join(" · ")} since last time` : "No changes since last time";
    }
    // A plan whose sensor is missing can't be shown by any card: say so, never "all is well".
    const st = (this._hass && this._hass.states) || {};
    const missing = sc.plans.filter((x) => x.sensor_entity && !st[x.sensor_entity]);
    const err = missing.length ? `<div class="err"><ha-icon icon="mdi:alert-outline"></ha-icon> ${missing.length === 1 ? `The sensor of ${esc(missing[0].name)} is missing in Home Assistant, so cards can't show it.` : `The sensors of ${missing.map((x) => esc(x.name)).join(", ")} are missing in Home Assistant, so cards can't show them.`} Restart Home Assistant; if it stays missing, check the log for Device Floorplan.</div>` : "";
    const tree = sc.prop ? this._propTreeHtml(sc, per) : "";
    const idx = dlg.idx;
    const dash = (mobile) => {
      const hit = idx ? idx.find((e) => e.mobile === mobile && this._dashCovers(e, sc)) : null;
      const kind = mobile ? "Portrait &amp; landscape" : "Desktop &amp; wall panels";
      const end = idx === undefined ? `<span class="asst">Checking…</span>` : hit ? `<button class="btn primary" data-act="opendash" data-path="${esc(hit.path)}">Open<ha-icon icon="mdi:open-in-new"></ha-icon></button>` : `<button class="btn" data-act="dbcreate" data-m="${mobile ? 1 : 0}">Create</button>`;
      return `<div class="rddash"><span class="asi big"><ha-icon icon="${mobile ? "mdi:cellphone" : "mdi:view-dashboard-outline"}"></ha-icon></span><span class="ast"><b>${mobile ? "Mobile dashboard" : "Floorplan Dashboard"}</b><small>${hit ? `${esc(hit.title)} · ` : ""}${kind}</small></span>${end}</div>`;
    };
    const haBox = `📍 <b>${esc(/plan$/i.test(p.name) ? p.name : `${p.name} plan`)}</b>: a device under Settings → Devices${[p.sensor_entity, p.image_entity].filter(Boolean).length ? `, with ${[p.sensor_entity, p.image_entity].filter(Boolean).map((e) => `<code>${esc(e)}</code>`).join(", ")}` : ""}. It holds your plan and the positions of your devices; deleting the plan removes it.
        ${p.device_id ? `<br><button class="link" style="padding:4px 0" data-act="opendevice">Open device</button> · ` : "<br>"}<button class="link" style="padding:4px 0" data-act="export">Export…</button>`;
    return `<div class="ashd rdhd">${ico}<span class="ast"><b>${title}</b><small>${sub}</small></span></div>
      ${prog}${tree}${fact ? `<p class="rdfact">${fact}</p>` : ""}${err}
      <div class="ash">Your dashboards</div>
      <div class="rddashes">${dash(false)}${dash(true)}</div>
      <div class="rdbtns"><button class="btn" data-act="preview"><ha-icon icon="mdi:eye-outline"></ha-icon>Preview live view</button><button class="btn" data-act="toadddash"><ha-icon icon="mdi:plus"></ha-icon>Add to dashboard</button></div>
      <details class="box"><summary style="cursor:pointer">What's in Home Assistant</summary>${haBox}</details>
      <p class="rdfact">Changes in the Editor are saved automatically and your dashboards show them.</p>
      <div class="acts"><button class="btn" data-act="closedlg">Done</button></div>`;
  },

  _addedHtml() {
    const d = this.s.dialog;
    return `<h2 class="okttl">${SVG.okcircle}Added to ${esc(d.title)}</h2>
      <p>The ${esc(this._plan().name)} plan is now on your dashboard, in ${d.viewNew ? "a new view" : "the view"} <b>“${esc(d.view)}”</b>.${d.newDash ? ` A new dashboard <b>“${esc(d.title)}”</b> was added to your sidebar.` : ""}</p>
      <p>It updates by itself: when you add, move or remove devices here, the dashboard follows.</p>
      <div class="acts"><button class="btn" data-act="closedlg">Close</button><button class="btn primary" data-act="opendash" data-path="${esc(d.path)}">Open dashboard</button></div>`;
  },

  /** #98: the window behind ⋮ → Create a new (mobile) dashboard: everything pre-filled. */
  _newDashHtml() {
    const d = this.s.dialog;
    const row = (lab, inner) => `<label style="display:flex;flex-direction:column;gap:4px;margin:10px 0;font-size:13px"><span style="opacity:.8">${lab}</span>${inner}</label>`;
    const inp = (id, v) => `<input id="${id}" value="${esc(v)}" style="padding:8px 10px;border-radius:8px;border:1px solid var(--df-line, #ccc);font:inherit;background:transparent;color:inherit">`;
    const src = d.cards == null
      ? `<span style="opacity:.7">Looking for your Floorplan cards…</span>`
      : `<select id="nd_src" style="padding:8px 10px;border-radius:8px;font:inherit"><option value="">${d.cards.length ? "The first Floorplan card found" : "The plan's own settings"}</option>${d.cards.map((c) => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join("")}</select>`;
    return `<h2>${d.mobile ? "Create a new mobile dashboard" : "Create a new dashboard"}</h2>
      <p style="margin-top:0">${d.mobile ? "A dashboard made for the phone, built from your floorplans. It takes its look, overlays and people from the Floorplan card you pick below." : "A new dashboard with one Floorplan card showing all your floorplans."}</p>
      ${row("Name", inp("nd_name", d.name))}
      ${row(`Icon <ha-icon icon="${esc(d.icon)}" style="--mdc-icon-size:18px;vertical-align:middle"></ha-icon>`, inp("nd_icon", d.icon))}
      ${d.mobile ? row(`Settings from ${this._tip("setfrom", ["Settings from", "The mobile dashboard has no Layer settings of its own. It uses one of your Floorplan cards: its overlays and what each one shows, device names, icons and what a tap does, people, light scenes and look (never its layout).\nTo change them, edit that Floorplan card; the phone picks them up the next time it opens.\nThe first Floorplan card found: whichever card comes first on your dashboards. With no Floorplan card yet, each plan's own defaults are used. Create a Floorplan dashboard first if you want to choose.\nYou can pick another card later in the mobile dashboard's settings."])}`, src) : ""}
      ${this._dashScopeHtml(d)}
      <label style="display:flex;gap:8px;align-items:center;font-size:14px;margin:12px 0"><input type="checkbox" id="nd_side" checked> Show in sidebar</label>
      ${d.err ? `<p style="color:var(--df-err, #c62828)">${esc(d.err)}</p>` : ""}
      <div class="acts"><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="donewdash" ${d.busy || (d.mobile && d.cards == null) ? "disabled" : ""}>${d.busy ? "Creating…" : "Create"}</button></div>`;
  },

  _addDashHtml() {
    const d = this.s.dialog;
    const p = this._plan();
    const yaml = `type: custom:device-floorplan-card\nplan: ${p.id}\nlive:\n  openings_as: realistic`; // ST-1: new cards Realistic
    if (!d.dashboards) return `<h2>Add to dashboard</h2><p>Loading your dashboards…</p>`;
    const opts = d.dashboards.map((x) => `<option value="${esc(x.key)}" ${x.key === d.key ? "selected" : ""} ${x.mode === "yaml" ? "disabled" : ""}>${esc(x.title)}${x.mode === "yaml" ? " (YAML mode)" : ""}</option>`).join("");
    let body = "";
    if (d.cfgError) {
      body = `<div class="box">${esc(d.cfgError)} Add the card by hand instead: edit the dashboard, add a <b>Manual</b> card and paste:</div><div class="yaml">${esc(yaml)}</div><button class="btn" data-act="copyyaml">Copy</button>`;
    } else if (!d.config) body = `<p>Loading…</p>`;
    else {
      const views = d.config.views || [];
      const vopts = views.map((v, i) => `<option value="${i}" ${String(i) === String(d.view) ? "selected" : ""} ${v.type === "panel" ? "disabled" : ""}>${esc(v.title || v.path || `View ${i + 1}`)}${v.type === "panel" ? " (full width, has a card)" : ""}</option>`).join("");
      const isNew = (d.dashboards.find((x) => x.key === d.key) || {}).mode === "new";
      body = `${d.note ? `<div class="box">${esc(d.note)}</div>` : ""}<label class="opt ${d.where !== "view" ? "on" : ""}"><input type="radio" name="dw" value="new" data-act="dashwhere" ${d.where !== "view" ? "checked" : ""}><span><b>New full-width view “${esc(d.plans.length === 1 ? (this.plans.find((x) => x.id === d.plans[0]) || p).name : d.name || p.name)}” (recommended)</b><span>The plan gets the whole screen, best on wall tablets.</span></span></label>
        <label class="opt ${d.where === "view" ? "on" : ""}"><input type="radio" name="dw" value="view" data-act="dashwhere" ${d.where === "view" ? "checked" : ""} ${views.length && !isNew ? "" : "disabled"}><span><b>Add to an existing view</b><span>The card is added at the end of the view.</span></span></label>
        ${d.where === "view" ? `<label class="f">View<select id="dview" data-act="dashview">${vopts}</select></label>` : ""}`;
    }
    // 0.15 #8: the plans on the card, and a new dashboard's name / icon / sidebar.
    const plansBox = this._dashScopeHtml(d); 
    const isNewDash = (d.dashboards.find((x) => x.key === d.key) || {}).mode === "new";
    const newBox = isNewDash ? `<label class="f">Name<input data-act="dashname" value="${esc(d.name || "")}"></label>
      <div class="f"><span>Icon</span>${customElements.get("ha-icon-picker") ? `<ha-icon-picker data-dlgicon="1" style="display:block;margin-top:4px"></ha-icon-picker>` : `<input data-act="dashicon" value="${esc(d.icon)}">`}</div>
      <label style="display:flex;gap:8px;align-items:center;font-size:14px;margin:6px 0"><input type="checkbox" data-act="dashside" ${d.sidebar !== false ? "checked" : ""}> Show in sidebar</label>` : "";
    const srcBox = `<label class="f"><span>Look and settings from ${this._tip("dashsrc")}</span><select data-act="dashsrc"><option value="">${d.srcCards ? "Default settings" : "Loading your Floorplan cards…"}</option>${(d.srcCards || []).map((c) => `<option value="${esc(c.key)}" ${d.src === c.key ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select><span style="font-size:12px;color:var(--df-sec)">Copies its overlays, look, rooms and people. The plans come from above.</span></label>`;
    return `<h2>${d.from ? "Add to dashboard" : "Create a dashboard"}</h2><label class="f">Dashboard<select id="dkey" data-act="dashkey">${opts}</select></label>${newBox}${plansBox}${srcBox}${body}
      <div class="err" id="formerr">${esc(d.err || "")}</div>
      <div class="acts">${d.from ? `<button class="btn" data-act="dlgback" style="margin-right:auto">← Back</button>` : ""}<button class="btn" data-act="closedlg">Cancel</button>${d.cfgError ? "" : `<button class="btn primary" data-act="doadddash" ${d.config && !d.busy ? "" : "disabled"}>${d.busy ? "Adding…" : isNewDash ? "Create" : "Add card"}</button>`}</div>`;
  },

  _planFormHtml(mode, inline) {
    const p = mode === "settings" ? this._plan() : null;
    const f = this.s.form || (this.s.form = {});
    const name = f.name ?? (p ? p.name : this.floors[0] && !this.plans.length ? this.floors[0].name : "Ground floor");
    const freeFloor = this.floors.find((fl) => !this.plans.some((pl) => pl.floor_id === fl.floor_id));
    const where = f.where ?? (p ? (p.kind === "view" ? "view" : p.floor_id ? `floor:${p.floor_id}` : "level") : freeFloor ? `floor:${freeFloor.floor_id}` : "level");
    const level = f.level ?? (p && p.level != null ? p.level : 0);
    const img = f.img ?? (p ? p.image_type || "top" : "top");
    const used = (fid) => this.plans.some((pl) => pl.floor_id === fid && (!p || pl.id !== p.id));
    const floorOpts = this.floors.slice().sort((x, y) => (y.level ?? 0) - (x.level ?? 0)).map((fl) => `<option value="floor:${esc(fl.floor_id)}" ${where === `floor:${fl.floor_id}` ? "selected" : ""} >${esc(fl.name)}${fl.level != null ? ` · Level ${fl.level}` : ""}${used(fl.floor_id) ? " · has a plan" : ""}</option>`).join("");
    // 0.14.9.10: picture cards for the perspective, a compass for north, the image advice in an ⓘ.
    const TOPSVG = '<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="22" y="8" width="76" height="56" rx="3" class="pw"/><line x1="60" y1="8" x2="60" y2="36" class="pl"/><line x1="22" y1="36" x2="98" y2="36" class="pl"/><rect x="28" y="13" width="12" height="16" rx="2" class="pa"/><rect x="66" y="14" width="24" height="16" rx="2" class="pb"/><circle cx="46" cy="50" r="8" class="pc"/><path d="M22 72h76M22 69v6M98 69v6" class="pm"/></svg>';
    const ANGSVG = '<svg viewBox="0 0 120 80" aria-hidden="true"><path d="M14 46 L60 24 L106 46 L60 70 Z" class="pf"/><path d="M14 46 L14 30 L60 8 L60 24 Z" class="pw2"/><path d="M60 8 L60 24 L106 46 L106 30 Z" class="pw3"/><path d="M42 38 L60 30 L74 38 L56 46 Z" class="pa"/><ellipse cx="78" cy="52" rx="10" ry="5" class="pc"/></svg>';
    const opt = (val, title, desc, pic) => `<label class="pcard ${img === val ? "on" : ""}"><input type="radio" name="img" value="${val}" data-act="formimg" ${img === val ? "checked" : ""}><span class="pradio" aria-hidden="true">${img === val ? SVG.check : ""}</span>${pic}<span class="pct"><b>${title}</b><small>${desc}</small></span></label>`;
    const hasImage = !!f.image || !!(p && p.image_url);
    const title = p ? (p.kind === "view" ? "Plan settings" : "Floor settings") : inline ? "Create your first plan" : "New plan";
    const intro = !p ? `<p>A plan is one floor of your home, or any other view (garden, a single room…). A floor can have several plans (the house and its garden, or the two halves of a big floor): on the card ◀ ▶ go between them. ${inline ? "Start with one floor: you can add more floors later." : ""}</p>` : "";
    let imageBlock;
    if (p && p.image_url && !f.changeImage && !f.image) {
      const src = this._imgSrc(p);
      imageBlock = `<div class="chosen">${src ? `<img src="${esc(src)}" alt="">` : ""}<div class="t"><b>Floorplan preview</b>${p.image_source === "ha" ? `Linked to ${esc(p.image_url)} (a backup copy is kept)` : "Stored by Device Floorplan"}</div><button class="btn" data-act="changeimg">Replace</button></div>`;
    } else imageBlock = this._imageChooserHtml("form", p && p.image_url ? p : null);
    const refsN = p && this.work && p.id === this.s.planId ? (this.work.refs || []).length : 0;
    const typeBlock = hasImage
      ? `<div class="fsec"><div class="fsh"><ha-icon icon="mdi:axis-arrow"></ha-icon><b>Plan perspective</b>${this._tip("persp", ["Plan perspective", "Top-down: a plan seen from above; you can measure it, and distances work (AI assistants, the card). Angled: a 3D-style or perspective picture; place devices where they appear; measuring is off."])}</div><div class="pcards">
        ${opt("top", "Top-down plan", "Measurements & distances", TOPSVG)}
        ${opt("angled", "Angled view", "Perspective · No measurements", ANGSVG)}</div>
        ${p && p.image_type !== "angled" && img === "angled" && refsN ? `<div class="fnote">Your measurements are kept, but not used while the view is angled.</div>` : ""}</div>`
      : "";
    // 0.13.9.5: where north is on the picture, for compass words (AI assistants, actions). Optional.
    const nv = p ? (f.north !== undefined ? f.north : p.north) : null;
    const dirs = [["0", "↑ Up"], ["45", "↗ Up right"], ["90", "→ Right"], ["135", "↘ Down right"], ["180", "↓ Down"], ["225", "↙ Down left"], ["270", "← Left"], ["315", "↖ Up left"]];
    const nset = nv != null && nv !== "";
    const ang = nset ? Math.round(Number(nv)) % 360 : 0;
    // 0.14.9.11: a light dial with ticks, 8 clickable arrows outside it (the chosen one a blue badge),
    // a simple two-colour needle, and an upright "N" at the needle's tip.
    const pt = (deg, r) => { const a = (deg * Math.PI) / 180; return [(Math.sin(a) * r).toFixed(1), (-Math.cos(a) * r).toFixed(1)]; };
    const ticks = dirs.map(([v]) => { const [x1, y1] = pt(Number(v), Number(v) % 90 ? 36 : 34); const [x2, y2] = pt(Number(v), 39); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="ctk"/>`; }).join("");
    const arrows = dirs.map(([v, t]) => { const [x, y] = pt(Number(v), 55); const on = nset && ang === Number(v); return `<g class="carw ${on ? "on" : ""}" data-act="compass" data-v="${v}" transform="translate(${x} ${y})"><title>North ${t.slice(2)}</title><circle r="10" class="cb"/><g transform="rotate(${v})"><path d="M0 5V-5M-3.5 -1.5L0 -5L3.5 -1.5" class="ca"/></g></g>`; }).join("");
    const [nx, ny] = pt(ang, 28);
    const compass = `<svg class="compass ${nset ? "" : "unset"}" viewBox="-70 -70 140 140" role="group" aria-label="North on the plan: click a direction">
      <circle r="39" class="cr"/>${ticks}
      <g transform="rotate(${ang})"><path d="M0 -21L5 0L-5 0Z" class="cn"/><path d="M0 21L5 0L-5 0Z" class="cs"/></g><circle r="3" class="cc"/>
      ${nset ? `<text x="${nx}" y="${ny}" class="ct">N</text>` : ""}${arrows}</svg>`;
    const northBlock = p ? `<div class="fsec north"><div class="fsh"><ha-icon icon="mdi:compass-outline"></ha-icon><b>Plan orientation</b>${this._tip("north", ["North on the plan", "Optional. Where north is on this picture: AI assistants can then say “the north side of the kitchen” or which way a window faces. Click a direction on the compass, or choose it in the list."])}</div>
      <div class="fnrow">${compass}<label class="f" style="flex:1">North on the plan<select id="fnorth"><option value="" ${!nset ? "selected" : ""}>Not set</option>${dirs.map(([v, t]) => `<option value="${v}" ${nset && ang === Number(v) ? "selected" : ""}>${t}</option>`).join("")}</select><small class="fhelp">Optional: compass words for AI assistants.</small></label></div></div>` : "";
    // 0.15.17 (openings design v1, decision 8): DF draws the doors and windows you set over the plan's own drawing of them
    const om = (p && p.op_mask) || "auto";
    const opBlock = p ? `<div class="fsec"><div class="fsh"><ha-icon icon="mdi:door"></ha-icon><b>Doors and windows</b></div><label class="f">Cover the plan's own drawing<select id="fopmask">${[["auto", "Automatic (colours from your picture)"], ["light", "Light"], ["dark", "Dark"], ["off", "Off"]].map(([v, t]) => `<option value="${v}" ${om === v ? "selected" : ""}>${t}</option>`).join("")}</select><small class="fhelp">DF draws each door and window you set. This hides the picture's own lines under it.</small></label></div>` : "";
    const importLink = !p ? `<div style="font-size:13px;color:var(--df-sec)">Have a backup? <button class="link" data-act="importplan">Import a plan from a file (.json)</button><input type="file" id="importfile" accept="application/json,.json" hidden></div>` : "";
    const fl = p && p.floor_id && this.floors.find((x) => x.floor_id === p.floor_id);
    const sub = p ? `${esc(p.name)}${fl && fl.level != null ? ` · Level ${fl.level}` : p.site ? " · the site plan" : p.kind === "view" ? " · a view" : ""}` : "";
    const imgTip = "A plan with a transparent background (PNG or WebP, nothing around the house) looks much better on the dashboard: the card's background shows around the house instead of a box.";
    return `<div class="dialog stickyacts fdlg" role="dialog" aria-modal="${inline ? "false" : "true"}" data-form="${mode}" style="max-width:720px">${f.fromIntro ? `<button class="link backlink" data-act="backintro">← Back to the intro</button>` : ""}
      <div class="inchd"><span class="asi big"><ha-icon icon="${p && p.kind === "view" ? "mdi:map-outline" : "mdi:layers-outline"}"></ha-icon></span><span class="ast"><h2>${title}</h2>${sub ? `<small>${sub}</small>` : ""}</span>${inline ? "" : `<button class="small" data-act="closedlg" aria-label="Close">✕</button>`}</div>${intro}
      <div class="fsec"><div class="fsh"><ha-icon icon="mdi:cog-outline"></ha-icon><b>General</b></div>
      <div class="fgrid ${where === "level" ? "three" : ""} ${p ? "ceil" : ""}"><label class="f">Floorplan name<input type="text" id="fname" value="${esc(name)}" maxlength="60"></label>
      <label class="f">Associated HA floor<select id="fwhere">${floorOpts}<option value="level" ${where === "level" ? "selected" : ""}>A floor, by level number</option><option value="view" ${where === "view" ? "selected" : ""}>Not a floor (a view: garden, one room, network overview…)</option></select></label>
      ${where === "level" ? `<label class="f" title="0 = ground floor, 1 = first floor, −1 = basement">Level<input type="number" id="flevel" value="${esc(level)}" step="1"></label>` : ""}
      ${p ? `<label class="f" title="Devices set to “Ceiling” follow it; AI assistants say “on the ceiling” near it">Ceiling height (m)<input type="number" id="fceiling" value="${esc(f.ceiling ?? (p.ceiling || 2.6))}" min="1.8" max="8" step="0.05"></label>` : ""}</div>
      ${where === "level" ? `<small class="fhelp">Level: 0 = ground floor, 1 = first floor, −1 = basement.</small>` : ""}</div>
      <div class="fsec"><div class="fsh"><ha-icon icon="mdi:image-outline"></ha-icon><b>Floorplan image</b>${this._tip("imgbg", ["Floorplan image", imgTip])}</div>${imageBlock}
      ${f.opaque ? `<div class="imgtip warn"><b>This image has a solid background.</b> ${imgTip}</div>` : ""}</div>
      ${typeBlock}${northBlock}${opBlock}${importLink}<div class="err" id="formerr">${esc(f.err || "")}</div>
      <div class="acts">${inline ? "" : `<button class="btn" data-act="closedlg">Cancel</button>`}<button class="btn primary" data-act="saveform" ${f.busy ? "disabled" : ""}>${f.busy ? "Saving…" : p ? (f.image ? "Save with new image" : "Save") : "Create plan"}</button></div></div>`;
  },

  /**
   * Choose an image: drop zone / browse, an image already in HA, or a sample plan.
   * where = "form" (inside the plan dialog) or "canvas" (plan without image).
   */
  _imageChooserHtml(where, cur = null) {
    const f = this.s.form || (this.s.form = {});
    // 0.14.9.12: replacing a plan's image (cur): the current one stays in view with a way back, a compact drop zone,
    // the sample plans folded away; a chosen image shows as "New image" with Undo.
    const curSrc = cur && this._imgSrc(cur);
    const curRow = cur ? `<div class="chosen cur">${curSrc ? `<img src="${esc(curSrc)}" alt="">` : ""}<div class="t"><b>Current image</b>${f.image ? "Replaced when you save" : "Kept unless you choose a new one"}</div><button class="link" data-act="keepimg">${f.image ? "Undo" : "← Keep the current image"}</button></div>` : "";
    if (f.image) {
      const im = f.image;
      const label = im.kind === "file" ? im.file.name : im.kind === "template" ? `Sample plan: ${(this.templates.find((t) => t.id === im.id) || {}).name || im.id}` : im.url;
      const sub = im.kind === "file" ? `${Math.round(im.file.size / 1024)} KB · will be stored by Device Floorplan` : im.kind === "template" ? "A sample to try things out. You can replace it with your own plan any time." : "Stays linked to this file in Home Assistant; a backup copy is kept.";
      const go = where === "canvas" ? `<button class="btn primary" data-act="applyimg" ${f.busy ? "disabled" : ""}>${f.busy ? "Saving…" : "Use this image"}</button>` : "";
      if (cur) return `<div class="chosen"><img src="${esc(im.preview)}" alt=""><div class="t"><b>New image</b>${esc(label)}</div><button class="link" data-act="keepimg">Undo</button></div>`;
      return `<div class="chosen"><img src="${esc(im.preview)}" alt=""><div class="t"><b>${esc(label)}</b>${esc(sub)}</div><button class="link" data-act="clearimg">Change</button></div>${go}
        ${where === "canvas" ? `<div class="err">${esc(f.err || "")}</div>` : ""}`;
    }
    const tpls = this.templates.length
      ? `<div class="secttl" style="margin-top:4px">Or try one of our sample plans</div><div class="tpls">${this.templates.map((t) => `<button class="tpl" data-act="picktpl" data-id="${esc(t.id)}" title="${esc(t.name)}"><img src="${STATIC}/${esc(t.thumbnail)}" alt="" loading="lazy">${esc(t.name)}</button>`).join("")}</div>`
      : "";
    let ha = `<button class="btn" data-act="halist">${SVG.ha}Use an image from Home Assistant</button>`;
    if (f.haOpen) {
      const list = f.haList;
      ha = !list
        ? `<div class="box">Looking for images in your <code>www</code> folder…</div>`
        : !list.length
          ? `<div class="box">No images found in your <code>config/www</code> folder. <button class="link" data-act="halistclose">Close</button></div>`
          : `<div class="secttl">Images in Home Assistant (<code>/local/…</code>) <button class="link" data-act="halistclose">Close</button></div><div class="tpls" style="max-height:260px;overflow:auto">${list.map((i) => `<button class="tpl" data-act="pickha" data-url="${esc(i.url)}" title="${esc(i.name)}"><img src="${esc(i.url)}" alt="" loading="lazy">${esc(i.name.split("/").pop())}</button>`).join("")}</div>`;
    }
    const drop = cur
      ? `<div class="drop compact" data-drop tabindex="0" role="button" data-act="browse" aria-label="Choose a new floorplan image">${SVG.upload}<span><b>Drop a new image here</b>, or click to browse · PNG, JPG or WebP, up to 15 MB</span></div>
      <input type="file" id="pickfile" accept="image/png,image/jpeg,image/webp" hidden>
      <div class="srcrow">${ha}${tpls ? `<button class="link" data-act="samplestog">Sample plans ${f.samplesOpen ? "⌄" : "›"}</button>` : ""}</div>`
      : `<div class="drop" data-drop tabindex="0" role="button" data-act="browse" aria-label="Choose a floorplan image">${SVG.upload}<b>Drop your floorplan image here</b><span>or click to browse · PNG, JPG or WebP, up to 15 MB</span></div>
      <input type="file" id="pickfile" accept="image/png,image/jpeg,image/webp" hidden>
      <div class="srcrow">${ha}</div>`;
    if (cur) return `${curRow}${drop}${f.samplesOpen ? tpls.replace("Or try one of our sample plans", "Sample plans") : ""}`;
    const err = where === "canvas" ? `<div class="err">${esc(f.err || "")}</div>` : "";
    if (f.samplesFirst && this.templates.length) {
      const first = tpls.replace("Or try one of our sample plans", "Pick a sample plan to try things out");
      return `${first}<div class="secttl" style="margin-top:6px">Or use your own image</div>${drop}${err}`;
    }
    return `${drop}${tpls}${err}`;
  },

  /** Device inclusion's totals, as its "Your device selection": devices (not loose entities) and how many are included. */
  _inclCounts() {
    const devs = this.devices.filter((d) => !d.loose || d.physical);
    return { all: devs.length, inc: devs.filter((d) => !this.skipped.has(d.id)).length };
  },

  /** First run (and 0.14.9.6: again later from the list's ⋯ menu): what goes on the plan. */
  /** 0.14.9.9: Device inclusion. One screen for the first run (Continue) and
   * later (Settings → Device inclusion: Apply selection). Categories are the "What is it?" headings with live
   * counts; connections; automatic exclusions; integrations (collapsed); a live summary. Later, devices on a plan are
   * never skipped, and skipped devices that match again come back only when asked ("restore"). */
  _setupHtml(again = false) {
    const s = this.s;
    const f = s.setup || (s.setup = this._setupDefaults());
    const devs = this.devices.filter((d) => !d.loose || d.physical);
    const physical = devs.filter((d) => !d.virtual);
    const conns = CONN_ORDER.filter((c) => physical.some((d) => (d.conns.length ? d.conns : ["other"]).includes(c)));
    this._headCache = null;
    const nHead = new Map();
    for (const d of physical) nHead.set(this._whatHead(d), (nHead.get(this._whatHead(d)) || 0) + 1);
    const groups = WHAT.map(([h]) => h).filter((h) => nHead.has(h));
    const ints = [...new Set(physical.map((d) => d.integration).filter(Boolean))].map((i) => [i, physical.filter((d) => d.integration === i).length]).sort((x, y) => y[1] - x[1] || this._intName(x[0]).localeCompare(this._intName(y[0])));
    if (!f.ints) f.ints = ints.map(([i]) => i).filter((i) => !(f.intsOff || []).includes(i));
    this._setupOpts = { groups: WHAT.map(([h]) => h), conns, ints: ints.map(([i]) => i) }; // 0.15.7: Select all / Clear per list
    const keepSet = new Set(devs.filter((d) => this._setupKeep(d, f)).map((d) => d.id));
    // What Apply does (later): skip more; with "restore", skipped devices that match again come back.
    const placed = again ? this._placedAnywhere() : null;
    const willSkip = again ? devs.filter((d) => !keepSet.has(d.id) && !placed.has(d.id) && !this.skipped.has(d.id)).length : 0;
    const back = again ? devs.filter((d) => keepSet.has(d.id) && this.skipped.has(d.id)).length : 0;
    const restore = !!f.restore && back > 0;
    const changed = again && JSON.stringify(this._ruleOf(f)) !== JSON.stringify(this.inclusion); // 0.15.9: the choices themselves are saved
    const skippedAfter = again ? devs.filter((d) => (this.skipped.has(d.id) && !(restore && keepSet.has(d.id))) || (!keepSet.has(d.id) && !placed.has(d.id))).length : devs.length - keepSet.size;
    const included = devs.length - skippedAfter;
    const CICON = { zigbee: "mdi:zigbee", network: "mdi:wifi", bluetooth: "mdi:bluetooth", matter: "mdi:sitemap-outline", zwave: "mdi:z-wave", other: "mdi:cloud-outline" };
    const tile = (h) => {
      const on = f.groups.includes(h);
      return `<label class="inctile ${on ? "on" : ""}"><input type="checkbox" data-act="setupchk" data-key="groups" data-val="${esc(h)}" ${on ? "checked" : ""}><ha-icon icon="${WHAT_HEAD_ICON[h] || "mdi:shape-outline"}"></ha-icon><span class="itn">${esc(h)}</span><span class="itc">${nHead.get(h)}</span><span class="itk">${on ? SVG.check : ""}</span></label>`;
    };
    const cchip = (c) => {
      const on = f.conns.includes(c);
      return `<label class="incchip ${on ? "on" : ""}"><input type="checkbox" data-act="setupchk" data-key="conns" data-val="${c}" ${on ? "checked" : ""}><ha-icon icon="${CICON[c]}" style="color:${CONN[c].color}"></ha-icon>${esc(CONN[c].label)}${on ? `<span class="itk">${SVG.check}</span>` : ""}</label>`;
    };
    const ichip = ([i, n]) => {
      const on = f.ints.includes(i);
      return `<label class="incchip ${on ? "on" : ""}"><input type="checkbox" data-act="setupchk" data-key="ints" data-val="${esc(i)}" ${on ? "checked" : ""}>${esc(this._intName(i))} · ${n}${on ? `<span class="itk">${SVG.check}</span>` : ""}</label>`;
    };
    const sw = (key, title, sub) => `<label class="incsw"><span class="ist"><b>${title}</b><small>${sub}</small></span><input type="checkbox" role="switch" data-act="setupauto" data-key="${key}" ${f[key] ? "checked" : ""}><span class="swt" aria-hidden="true"></span></label>`;
    const secHead = (icon, name, right, tip) => `<div class="inch"><ha-icon icon="${icon}"></ha-icon><h3>${name}</h3>${tip || ""}<span style="flex:1"></span>${right}</div>`;
    const intsOpen = !!s.setupInts;
    const pct = devs.length ? Math.round((included / devs.length) * 100) : 0;
    const what = again
      ? `${restore ? `<b>+${back}</b> come back · ` : ""}<b>${willSkip}</b> more will be skipped · placed devices are kept`
      : "Skipped devices can be included later. Your Home Assistant configuration remains unchanged.";
    const inner = `<div class="inchd"><span class="asi big"><ha-icon icon="mdi:filter-outline"></ha-icon></span><span class="ast"><h2>Device inclusion</h2><small>Choose which devices are included in your floorplan workspace.</small></span>${this._tip("inclusion")}</div>
      <div class="incsec">${secHead("mdi:shape-outline", "Device categories", this._selTools(f.groups.filter((g) => groups.includes(g)).length, groups.length, "setupall", "setupnone", `data-key="groups"`))}
        <div class="incgrid">${groups.map(tile).join("")}</div></div>
      <div class="incsec">${secHead("mdi:access-point-network", "Connection types", this._selTools(f.conns.filter((c) => conns.includes(c)).length, conns.length, "setupall", "setupnone", `data-key="conns"`))}<div class="incchips">${conns.map(cchip).join("")}</div></div>
      <div class="incsec">${secHead("mdi:filter-remove-outline", "Skipped automatically", "", this._tip("autoskip", ["Skipped automatically", "Devices that rarely belong on a plan start as skipped. Nothing changes in Home Assistant, and any of them can be restored later."]))}
        ${sw("skipVirtual", "Virtual & software devices", "Browser sessions, cloud services and helpers")}
        ${sw("skipClients", "Phones, laptops & network clients", "Seen by your router, not installed in a room")}
        ${sw("skipNoArea", "Devices without an area", "No Home Assistant area assigned")}
        ${sw("skipUnavailable", "Unavailable devices", "Devices that are currently unavailable")}
        ${sw("skipHidden", "Hidden devices", "All associated entities are hidden in HA")}</div>
      ${ints.length ? `<div class="incsec"><div class="inch"><button class="inch tog intog" data-act="setupints" aria-expanded="${intsOpen}"><ha-icon icon="mdi:puzzle-outline"></ha-icon><h3>Integrations</h3></button>${this._selTools(f.ints.filter((i) => ints.some(([x]) => x === i)).length, ints.length, "setupall", "setupnone", `data-key="ints"`)}<button class="small inchev" data-act="setupints" aria-expanded="${intsOpen}" aria-label="${intsOpen ? "Hide" : "Show"} integrations">${SVG.down}</button></div>
        ${intsOpen ? `<div class="incchips">${ints.map(ichip).join("")}</div>` : ""}</div>` : ""}
      <div class="incsec">${secHead("mdi:counter", "Your device selection", `<span class="incn">${devs.length} devices</span>`)}
        <div class="incsum" aria-live="polite"><div class="inct ok"><ha-icon icon="mdi:check-circle-outline"></ha-icon><b>${included}</b><small>Included devices</small></div><div class="inct"><ha-icon icon="mdi:eye-off-outline"></ha-icon><b>${skippedAfter}</b><small>Skipped devices</small></div></div>
        <div class="incbar"><i style="width:${pct}%"></i></div>
        ${again && back ? sw("restore", `Also bring back skipped devices that now match (${back})`, "Off: only more devices are skipped. Devices you skipped one by one stay skipped.") : ""}
        <p class="incwhat">${what}</p></div>
      <div class="acts incacts">${this._isRecommended(f) ? `<span class="recok" title="${esc(REC_TIP)}">✓ Recommended settings</span>` : `<button class="link" data-act="setupdef" title="${esc(REC_TIP)}">Use recommended settings</button>`}<span style="flex:1"></span>${again ? `<button class="btn" data-act="dlgx">Cancel</button><button class="btn primary" data-act="setupapply" ${willSkip || restore || changed ? "" : "disabled"}>Apply selection</button>` : `<button class="btn primary" data-act="setupdone">Continue</button>`}</div>`;
    return again
      ? `<div class="modal" data-act="modalbg"><div class="dialog stickyacts incdlg" role="dialog" aria-modal="true" aria-label="Device inclusion">${inner}</div></div>`
      : `<div class="welcome"><div class="dialog stickyacts incdlg">${inner}</div></div>`;
  },

  /** Ids placed on any plan (this one as edited, the others as saved). */
  _placedAnywhere() {
    const ids = new Set(Object.keys((this.work && this.work.positions) || {}));
    for (const p of this.plans) for (const k of Object.keys(p.positions || {})) ids.add(k);
    return ids;
  },

  /** 0.14.9.10: does the screen show the recommended choice? (then "✓ Recommended settings", no button) */
  _isRecommended(f) {
    const d = this._setupDefaults();
    const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
    const allInts = [...new Set(this.devices.map((x) => x.integration).filter(Boolean))];
    return same(f.groups, d.groups) && CONN_ORDER.every((c) => f.conns.includes(c)) && (!f.ints || allInts.every((i) => f.ints.includes(i)))
      && ["skipVirtual", "skipClients", "skipNoArea", "skipUnavailable", "skipHidden"].every((k) => !!f[k]) && !f.restore;
  },

  /** 0.15.9: Device inclusion is a rule that lasts (rule 13). What is saved is what is unticked, so a category, a
   *  connection type or an integration that appears later counts as ticked. "cats" says the same categories in the
   *  backend's names, for the notification about new devices. */
  _ruleOf(f) {
    const heads = WHAT.map(([h]) => h);
    const catHead = (c) => (WHAT.find(([, o]) => o.some(([k]) => k === `${c}:`)) || WHAT.find(([, o]) => o.some(([k]) => k.startsWith(`${c}:`))) || WHAT[WHAT.length - 1])[0];
    const groups = heads.filter((h) => !f.groups.includes(h));
    const auto = {};
    for (const k of ["skipVirtual", "skipClients", "skipNoArea", "skipUnavailable", "skipHidden"]) auto[k] = !!f[k];
    return {
      groups,
      conns: CONN_ORDER.filter((c) => !f.conns.includes(c)),
      ints: f.ints ? ((this._setupOpts || {}).ints || []).filter((i) => !f.ints.includes(i)) : f.intsOff || [],
      cats: [...new Set(WHAT.flatMap(([, o]) => o.map(([k]) => k.split(":")[0])))].filter((c) => groups.includes(catHead(c))),
      auto,
    };
  },

  /** The dialog's choices from the saved rule: as they were left. */
  _setupFromRule(r) {
    return { conns: CONN_ORDER.filter((c) => !(r.conns || []).includes(c)), groups: WHAT.map(([h]) => h).filter((h) => !(r.groups || []).includes(h)), ints: null, intsOff: r.ints || [], ...this._setupAuto(), ...(r.auto || {}) };
  },

  _setupAuto() {
    return { skipVirtual: true, skipClients: true, skipNoArea: true, skipUnavailable: true, skipHidden: true };
  },

  async _saveRule(rule) {
    try {
      this.inclusion = (await this._ws("setup/rule", { rule })).inclusion || rule;
    } catch (err) {
      this._saveError(err);
    }
  },

  /** A device of a kind that is unticked in Device inclusion (category, connection type or integration). */
  _ruleOff(d) {
    const r = this.inclusion;
    if (!r || d.virtual || (d.loose && !d.physical)) return false;
    if (!d.loose && (d.conns.length ? d.conns : ["other"]).every((c) => (r.conns || []).includes(c))) return true;
    return (!!d.integration && (r.ints || []).includes(d.integration)) || (r.groups || []).includes(this._whatHead(d));
  },

  /** Devices added to Home Assistant later: one of an unticked kind is skipped by itself, without a "New" mark.
   *  Never a device on a plan, and never one the Editor has listed before (so Restore lasts). */
  _ruleSkipNew() {
    if (!this.setupDone || !this.inclusion) return;
    this._headCache = null;
    const placed = this._placedAnywhere();
    const ids = this.devices.filter((d) => !this.seen.has(d.id) && !this.skipped.has(d.id) && !placed.has(d.id) && !d.split && this._ruleOff(d)).map((d) => d.id);
    if (!ids.length) return;
    for (const id of ids) { this.skipped.add(id); this.seen.add(id); }
    this._ws("devices/skip", { device_ids: ids, skipped: true }).catch((e) => this._saveError(e));
  },

  _setupDefaults() {
    const conns = CONN_ORDER.slice();
    const groups = WHAT.map(([h]) => h).filter((h) => !["Media", "Other"].includes(h));
    return { conns, groups, ints: null, ...this._setupAuto() };
  },

  _setupKeep(d, f) {
    if (d.loose && !d.physical) return false;
    if (d.virtual && f.skipVirtual) return false;
    if (d.net_client && f.skipClients) return false;
    if (f.ints && d.integration && !d.virtual && !f.ints.includes(d.integration)) return false;
    if (!d.area_id && f.skipNoArea) return false;
    if (d.unavailable && f.skipUnavailable) return false;
    if (d.all_hidden && f.skipHidden) return false;
    if (!d.virtual && !d.loose && !(d.conns.length ? d.conns : ["other"]).some((c) => f.conns.includes(c))) return false;
    if (!f.groups.includes(this._whatHead(d))) return false;
    return true;
  },
});
