Object.assign(DeviceFloorplanPanel.prototype, {

  _headerHtml(bare) {
    const menu = this._narrow ? `<button class="menu-btn" data-act="menu" aria-label="Menu"><ha-icon icon="mdi:menu"></ha-icon></button>` : `<span style="width:8px"></span>`;
    // 0.14.9.9: app-wide settings & tools behind a gear (the floors keep their own ⋮).
    const more = `<button class="iconbtn ${this.s.menu && this.s.menu.type === "app" ? "on" : ""}" data-act="appmenu" aria-label="Settings & tools" title="Settings & tools">${SVG.gear}</button>`;
    const title = `<h1><img class="logo" src="${STATIC}/logo.png" alt="" onerror="this.remove()"><span class="dfnv">${dfName()}<small class="ver" title="Device Floorplan version">v${VERSION}</small></span></h1>`;
    if (bare) return `<header>${menu}${title}<div class="hdr-right">${more}</div></header>`;
    // 0.15: with a property, one row: [Property (the site plan)] [House · <floor> ▾] | views.
    // The house's floors sit in the House menu, by level; without a property the tabs are as before.
    const house = this._houseFloors();
    const tabOf = (p, label) => {
      const on = p.id === this.s.planId;
      return `<span class="tabwrap ${on ? "on" : ""}"><button class="tab ${on ? "on" : ""}" data-act="plan" data-id="${esc(p.id)}">${label}</button>
          <button class="tabmenu" data-act="tabmenu" data-id="${esc(p.id)}" aria-label="Options – ${esc(p.name)}" title="Options – ${esc(p.name)}">${SVG.dots}</button>${this._planHasNew(p) ? `<span class="tabdot" title="New devices to place"></span>` : ""}</span>`;
    };
    let lead = "";
    if (house) {
      const site = this.plans.find((p) => p.id === this.property.site_plan);
      const cur = house.find((p) => p.id === this.s.planId);
      const shown = cur || house.find((p) => p.id === this.property.main_plan) || house[0];
      const open = this.s.menu && this.s.menu.type === "house";
      const dot = house.some((p) => this._planHasNew(p)) ? `<span class="tabdot" title="New devices to place"></span>` : "";
      // The property is one group: Home, House, then the other buildings.
      const bchip = (g) => {
        const bcur = g.plans.find((p) => p.id === this.s.planId);
        const bshown = bcur || g.plans[g.plans.length - 1];
        const many = g.plans.length > 1;
        const bdot = g.plans.some((p) => this._planHasNew(p)) ? `<span class="tabdot" title="New devices to place"></span>` : "";
        return `<span class="tgsep" aria-hidden="true"></span><span class="tabwrap ${bcur ? "on" : ""}"><button class="tab ${bcur ? "on" : ""}" ${many ? `data-act="bldmenu" data-b="${esc(g.name)}" aria-haspopup="true"` : `data-act="plan" data-id="${esc(bshown.id)}"`} title="${esc(g.name)}"><ha-icon icon="mdi:office-building-outline"></ha-icon>${esc(g.name)}${many ? ` · ${esc(bshown.name)}${SVG.down}` : ""}</button>${bcur ? `<button class="tabmenu" data-act="tabmenu" data-id="${esc(bcur.id)}" aria-label="Options – ${esc(bcur.name)}" title="Options – ${esc(bcur.name)}">${SVG.dots}</button>` : ""}${bdot}</span>`;
      };
      lead = `<span class="tabgroup" role="group" aria-label="${esc(this.property.name || "Property")}">${site ? tabOf(site, `<ha-icon icon="dfp:property"></ha-icon>${esc(this.property.name || site.name)}`) : ""}<span class="tgsep" aria-hidden="true"></span>
        <span class="tabwrap house ${cur ? "on" : ""}"><button class="tab ${cur ? "on" : ""}" data-act="housemenu" aria-haspopup="true" aria-expanded="${open}" title="The floors of your house"><ha-icon icon="mdi:home-outline"></ha-icon>${esc(this._houseName())} · ${esc(shown.name)}${SVG.down}</button>${cur ? `<button class="tabmenu" data-act="tabmenu" data-id="${esc(cur.id)}" aria-label="Floor options – ${esc(cur.name)}" title="Floor options – ${esc(cur.name)}">${SVG.dots}</button>` : ""}${dot}</span>${this._buildings().map(bchip).join("")}</span><span class="tabsep" aria-hidden="true"></span>`;
    }
    const tabs = lead + this.plans
      .filter((p) => !house || (p.id !== this.property.site_plan && !house.includes(p) && !this._linkedOf(p)))
      .map((p) => {
        const on = p.id === this.s.planId;
        const lvl = p.kind === "floor" && p.level != null ? `<small title="Level ${p.level}">${p.level}</small>` : p.kind === "view" ? `<small>${p.site ? "Site" : "View"}</small>` : "";
        const dot = this._planHasNew(p) ? `<span class="tabdot" title="New devices to place"></span>` : "";
        return `<span class="tabwrap ${on ? "on" : ""}"><button class="tab ${on ? "on" : ""}" data-act="plan" data-id="${esc(p.id)}">${esc(p.name)}${lvl}</button>
          <button class="tabmenu" data-act="tabmenu" data-id="${esc(p.id)}" aria-label="Floor options – ${esc(p.name)}" title="Floor options – ${esc(p.name)}">${SVG.dots}</button>${dot}</span>`;
      })
      .join("");
    const placed = this.work ? Object.keys(this.work.positions).length : 0;
    const firstReady = placed && !this._readySeen;
    if (placed) this._readySeen = true;
    // "I'm ready" until the plan (or its property) is on a dashboard, then "Dashboards".
    const onDash = this._dashHas();
    const ready = onDash ? `<button class="btn ok ready" data-act="ready" title="Your dashboards with this ${this._dashScope().prop ? "property" : "plan"}"><ha-icon icon="mdi:view-dashboard-outline"></ha-icon>Dashboards</button>`
      : placed ? `<button class="btn ok ready ${firstReady ? "anim" : ""}" data-act="ready" title="See what you get and add it to a dashboard">${SVG.check}I'm ready</button>` : "";
    return `<header>${menu}${title}
      <nav class="tabs" aria-label="Plans">${tabs}<button class="tab new" data-act="newplan">+ New plan</button></nav>
      <button class="iconbtn tabsall ${this.s.menu && this.s.menu.type === "plans" ? "on" : ""}" data-act="planlist" aria-label="All plans" title="All plans">${SVG.down}</button>
      <div class="hdr-right">
        ${this._saveHtml()}${ready}
        <button class="iconbtn" data-act="undo" aria-label="Undo" title="Undo (Ctrl/Cmd+Z)" ${this._undo.length ? "" : "disabled"}>${SVG.undo2}</button>
        <button class="iconbtn" data-act="redo" aria-label="Redo" title="Redo (Ctrl/Cmd+Shift+Z)" ${this._redo.length ? "" : "disabled"}>${SVG.redo2}</button>${more}
      </div></header>`;
  },

  /** 0.15: the floors of the property's house, top level first (null without a property or a house floor). */
  _houseFloors() {
    if (!this.property || !this.property.done) return null;
    const f = this.plans.filter((p) => this._inHouse(p));
    return f.length ? f.sort((a, b) => (b.level ?? 0) - (a.level ?? 0)) : null;
  },

  /** 0.15: the House menu (and a building's): its floors by level (the open one ✓, the main floor named). */
  _houseMenuHtml(style, b) {
    const g = b ? this._buildings().find((x) => x.name === b) : null;
    const fl = g ? g.plans : this._houseFloors() || [];
    const title = g ? g.name : this._houseName();
    const rows = fl.map((p) => `<button class="asrow ${p.id === this.s.planId ? "on" : ""}" data-act="plan" data-id="${esc(p.id)}" role="menuitem"><span class="asi lvl">${p.level ?? "–"}</span><span class="ast"><b>${esc(p.name)}</b>${p.id === this.property.main_plan ? "<small>Main floor</small>" : ""}</span><span class="ase">${p.id === this.s.planId ? SVG.check : ""}</span></button>`).join("");
    return `<div class="menu appset plansmenu" style="${style}" role="menu" aria-label="${esc(title)}"><div class="assec"><div class="ash">${esc(title)} · ${fl.length} floor${fl.length === 1 ? "" : "s"}</div>${rows}</div></div>`;
  },

  /** 0.14.9.9: Settings & tools. Editor settings, the two dashboards as cards, help, version. */
  _appMenuHtml(style) {
    const has = this.plans.length > 0;
    const chev = '<ha-icon icon="mdi:chevron-right"></ha-icon>';
    const item = (act, icon, title, sub, end = chev) => `<button class="asrow" data-act="${act}" role="menuitem"><span class="asi"><ha-icon icon="${icon}"></ha-icon></span><span class="ast"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span><span class="ase">${end}</span></button>`;
    // A status at the end of a row is plain coloured text (green on, grey off), no pill.
    const chip = (on, a, b) => `<span class="asst ${on ? "ok" : ""}">${on ? a : b}</span>`;
    const card = (act, icon, title, sub) => `<button class="ascard" data-act="${act}" role="menuitem"><span class="asi big"><ha-icon icon="${icon}"></ha-icon></span><span class="ast"><b>${title}</b><small>${sub}</small></span><span class="ase plus">+</span></button>`;
    const sec = (name, body) => (body ? `<div class="assec"><div class="ash">${name}</div>${body}</div>` : "");
    const prop = this.property;
    let propRow = "";
    if (has && !prop) propRow = item("property", "dfp:property", "Build your property", "Connect your buildings and floorplans", '<span class="asplus">+</span>');
    else if (has && !prop.done) propRow = item("property", "dfp:property", "Property", `${esc(prop.name || "Your property")} · setup not finished`);
    else if (has) {
      const { nb, nf } = this._propCounts();
      propRow = item("property", "dfp:property", "Property", `${esc(prop.name || "Your property")} · ${nb} building${nb === 1 ? "" : "s"} · ${nf} floor${nf === 1 ? "" : "s"}`);
    }
    const editor = propRow
      + (has && this.setupDone ? item("whatplan", "mdi:filter-outline", "Device inclusion", (({ all, inc }) => `${inc} of ${all} devices included · ${all - inc} skipped`)(this._inclCounts())) : "")
      + (has ? item("aidlg", "mdi:robot-outline", "AI assistants", "Spatial information and AI access", `${chip(this.aiShare, "Enabled", "Off")}${chev}`) : "")
      // 0.15.11: this floor's rooms, anchors and Bluetooth proxies into Sextant (its import, 2026.12.8.1+)
      + (has && this._sxAvailable() && (this._plan() || {}).kind === "floor" && !(this._plan() || {}).site ? item("sxopen", "mdi:map-marker-radius-outline", "Send to Sextant", `${esc((this._plan() || {}).name || "")} · rooms, anchors and Bluetooth proxies`) : "");
    const dash = has ? card("newdash", "mdi:view-dashboard-outline", "Floorplan Dashboard", "For desktops and wall panels") + card("newmob", "mdi:cellphone", "Mobile dashboard", "Portrait & landscape experience") : "";
    // 0.15.7: Discover & Learn. What's New first (a dot until this release's news has been seen), then the
    // introduction, the Quick Guide, the markers and the documentation.
    const newsDot = lsGet("qgNews", "") !== QG_NEWS ? '<i class="asdot" aria-label="New"></i>' : "";
    const help = (has ? item("whatsnew", "mdi:creation", "What's New", "Discover the latest improvements", `${newsDot}${chev}`) : "")
      + item("showintro", "mdi:play-circle-outline", "Show introduction", "")
      + (has ? item("guide", "mdi:help-circle-outline", "Quick Guide", "", `${chip(this.s.qgOpen, this.s.qgMin ? "Minimised" : "Open", "Closed")}`) : "")
      + (has ? item("mkhelp", "mdi:map-legend", "Understanding device markers", "") : "")
      + (has ? item("ophelp", "mdi:door", "Understanding openings", "") : "") // 0.15.16 (D-33)
      + `<a class="asrow" href="${DOCS}" target="_blank" rel="noopener" role="menuitem"><span class="asi"><ha-icon icon="mdi:book-open-variant"></ha-icon></span><span class="ast"><b>Documentation</b></span><span class="ase"><ha-icon icon="mdi:open-in-new"></ha-icon></span></a>`;
    return `<div class="menu appset" style="${style}" role="menu" aria-label="Settings & tools">
      <div class="ashd"><span class="asi big"><ha-icon icon="mdi:cog-outline"></ha-icon></span><span class="ast"><b>${dfName()}</b><small>Settings & tools</small></span><button class="small" data-act="menux" aria-label="Close">✕</button></div>
      ${sec("Editor settings", editor)}${sec("Create a dashboard", dash)}${sec("Discover & Learn", help)}
      <div class="asft"><ha-icon icon="mdi:information-outline"></ha-icon><span>Device Floorplan v${VERSION}</span><a href="https://github.com/JohnKotrolos/ha-device-floorplan" target="_blank" rel="noopener" title="GitHub" aria-label="Device Floorplan on GitHub"><ha-icon icon="mdi:github"></ha-icon></a></div></div>`;
  },

  _planHasNew(p) {
    if (!p.floor_id || !this.setupDone) return false;
    return this.devices.some((d) => d.floor_id === p.floor_id && this._isNew(d) && !this.skipped.has(d.id) && !(p.positions && p.positions[d.id]));
  },

  _menuHtml() {
    const m = this.s.menu;
    if (!m) return "";
    const style = `left:${Math.round(m.x)}px;top:${Math.round(m.y)}px`;
    if (m.type === "app") return this._appMenuHtml(style);
    if (m.type === "house") return this._houseMenuHtml(style);
    if (m.type === "bld") return this._houseMenuHtml(style, m.b);
    if (m.type === "plans") {
      // 0.14.9.13: every plan in one list (the tabs scroll when they don't fit).
      const rows = this.plans.map((p) => `<button class="asrow ${p.id === this.s.planId ? "on" : ""}" data-act="plan" data-id="${esc(p.id)}" role="menuitem"><span class="asi"><ha-icon icon="${p.kind === "view" ? "mdi:map-outline" : "mdi:layers-outline"}"></ha-icon></span><span class="ast"><b>${esc(p.name)}</b><small>${p.kind === "floor" && p.level != null ? `Level ${p.level}` : p.kind === "view" ? "View" : "Floor"}</small></span></button>`).join("");
      return `<div class="menu appset plansmenu" style="${style}" role="menu" aria-label="All plans"><div class="assec"><div class="ash">All plans</div>${rows}</div></div>`;
    }
    const p = this.plans.find((x) => x.id === m.id);
    if (!p) return "";
    const pr = this.property && this.property.done ? this.property : null;
    if (pr && p.id === pr.site_plan) return this._propMenuHtml(p, style); 
    const inProp = !!(pr && (this._inHouse(p) || this._linkedOf(p)));
    const isView = p.kind !== "floor";
    const idx = this.plans.indexOf(p);
    const canL = isView && idx > 0 && this.plans[idx - 1].kind !== "floor";
    const canR = isView && idx < this.plans.length - 1;
    // 0.14.9.10: grouped General / Floorplan image / Floor tools / Floor management, the same panel
    // style as Settings & tools. Rename lives in Floor settings (name field); floors are ordered by level (no moving).
    const fl = p.floor_id && this.floors.find((x) => x.floor_id === p.floor_id);
    const lvl = fl && fl.level != null ? ` · Level ${fl.level}` : "";
    const chev = '<ha-icon icon="mdi:chevron-right"></ha-icon>';
    const item = (act, icon, title, sub = "", extra = "") => `<button class="asrow" data-act="${act}" ${extra} role="menuitem"><span class="asi"><ha-icon icon="${icon}"></ha-icon></span><span class="ast"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span><span class="ase">${chev}</span></button>`;
    const sec = (name, body) => (body ? `<div class="assec"><div class="ash">${name}</div>${body}</div>` : "");
    const what = isView ? "plan" : "floor";
    // 0.14.9.12: the image itself is changed in Floor settings only; here only its tools.
    const isMainP = !!(this.property && this.property.done && p.id === this.property.main_plan);
    const img = p.image_url
      ? (this._laterFloor(p) && !isMainP ? item("alignplan", "mdi:layers-triple-outline", `Align with ${esc(this._laterFloor(p).name)}`, `Line it up with ${esc(this._laterFloor(p).name)}`) : item("frameplan", "mdi:crop-free", isView ? "Frame the plan" : "Frame the house", "Space around the plan on the cards"))
        + `<div class="asbtns"><button class="btn" data-act="pturn" data-id="${esc(p.id)}" data-q="3" ${this.s.turning ? "disabled" : ""}><ha-icon icon="mdi:rotate-left-variant"></ha-icon>90° left</button><button class="btn" data-act="pturn" data-id="${esc(p.id)}" data-q="1" ${this.s.turning ? "disabled" : ""}><ha-icon icon="mdi:rotate-right-variant"></ha-icon>90° right</button></div>`
      : "";
    const tools = this._planToolsHtml(p, what);
    const mgmt = isView && !inProp ? `<div class="asbtns"><button class="btn" data-act="moveplan" data-dir="-1" ${canL ? "" : "disabled"}>← Move left</button><button class="btn" data-act="moveplan" data-dir="1" ${canR ? "" : "disabled"}>Move right →</button></div>` : "";
    // A floor of the property gets a Property section; #5: another plan can join it.
    let propSec = "";
    let crumb = `${isView ? "Plan" : "Floor"} settings & tools${lvl}`;
    if (inProp) {
      const isMain = p.id === pr.main_plan;
      const bname = this._linkedOf(p);
      const main = this.plans.find((x) => x.id === pr.main_plan) || {};
      const aligned = isMain ? !!(p.on_site_eff || p.on_site) : null;
      const follows = !isMain && !bname && p.frame_eff && p.frame_eff.ref;
      crumb = `${esc(pr.name || "Property")} / ${esc(bname || this._houseName())}${p.level != null ? ` · Level ${p.level}` : ""}`;
      // Shortcuts into Buildings & floors (the same draft and Save), not a second editor.
      propSec = (bname ? "" : isMain
        ? `<div class="asrow asinfo" role="menuitem" aria-disabled="true"><span class="asi"><ha-icon icon="mdi:star"></ha-icon></span><span class="ast"><b>Main floor</b><small>Spatial reference for ${esc(this._houseName())}</small></span><span class="ase"><ha-icon icon="mdi:check-circle-outline"></ha-icon></span></div>`
        : item("stmainfloor", "mdi:star-outline", "Set as main floor", `Use as ${esc(this._houseName())}'s alignment reference`, `data-id="${esc(p.id)}"`))
        + (bname ? "" : isMain
          ? p.cut_from && p.cut_from === pr.site_plan // Cut out of the site plan: nothing to align
            ? `<div class="asrow asinfo" role="menuitem" aria-disabled="true"><span class="asi"><ha-icon icon="mdi:crop-free"></ha-icon></span><span class="ast"><b>Spatial alignment</b><small>Cut from ${esc(this._siteName())} · lined up automatically</small></span><span class="ase"><ha-icon icon="mdi:check-circle-outline"></ha-icon></span></div>`
            : item("propstep", "mdi:crop-free", "Spatial alignment", aligned ? `<span class="okt">Aligned to ${esc(this._siteName())}</span>` : "Not aligned yet · line it up on the site plan", 'data-k="align"')
          : item("alignplan", "mdi:link-variant", "Spatial alignment", p.align_check ? "Check alignment · the main floor changed" : follows ? `<span class="okt">Follows ${esc(main.name || "the main floor")}</span>` : `Not aligned yet · line it up with ${esc(main.name || "the main floor")}`))
        + item("propstep", "mdi:office-building-outline", "Buildings &amp; floors", "Manage the property's buildings and floors", 'data-k="floors"')
        + (isMain ? "" : item("propremove", "mdi:link-variant-off", "Remove from property", `Keep it as its own ${what}`));
    } else if (pr) {
      propSec = item("propadd", "dfp:property", "Add to property…", `A floor of the house, or another building of ${esc(pr.name || "the property")}`);
    }
    const head = `<span class="ast"><b>${esc(p.name)}</b><small>${crumb}</small></span>`; // the main floor says so in its Property row
    // In the property a floor's own Frame is the house's: shown on the main floor only.
    const img2 = inProp && p.id !== pr.main_plan && !this._linkedOf(p) ? img.replace(/<button class="asrow" data-act="(alignplan|frameplan)"[\s\S]*?<\/button>/, "") : img;
    return `<div class="menu appset flmenu" style="${style}" role="menu" aria-label="${isView ? "Plan" : "Floor"} options">
      <div class="ashd"><span class="asi big"><ha-icon icon="${isView ? "mdi:map-outline" : "mdi:layers-outline"}"></ha-icon></span>${head}<button class="small" data-act="menux" aria-label="Close">✕</button></div>
      ${inProp ? sec("Property", propSec) : ""}
      ${sec("House", this._mainRefRow(p))}
      ${sec("General", item("settings", "mdi:cog-outline", `${isView ? "Plan" : "Floor"} settings`, isView ? `Name, kind, image, perspective and <span class="sbn">True North</span>` : `Name, HA floor, image, perspective and <span class="sbn">True North</span>`)
        + (p.image_url ? item("lightb", "mdi:lightbulb-outline", "Lighting boundaries", `What stops the light · ${p.light_bounds === "both" ? "Walls and room shapes" : "Automatic"}`) : ""))}
      ${sec("Image tools", img2)}${sec(isView ? "Plan tools" : "Floor tools", tools)}${sec("Order", mgmt)}
      ${!inProp && pr ? sec("Property", propSec) : ""}
      <div class="assec"><button class="asrow danger" data-act="askdelete" role="menuitem"><span class="asi"><ha-icon icon="mdi:trash-can-outline"></ha-icon></span><span class="ast"><b>Delete ${what}…</b><small>The ${what}, its image and device positions</small></span><span class="ase">${chev}</span></button></div></div>`;
  },

  /** Robots, Duplicate and Export: the same rows and words in every plan menu. */
  _planToolsHtml(p, what) {
    const chev = '<ha-icon icon="mdi:chevron-right"></ha-icon>';
    const item = (act, icon, title, sub) => `<button class="asrow" data-act="${act}" role="menuitem"><span class="asi"><ha-icon icon="${icon}"></ha-icon></span><span class="ast"><b>${title}</b><small>${sub}</small></span><span class="ase">${chev}</span></button>`;
    return (p.image_url && this._rbVacuums().length ? `<button class="ascard" data-act="robotdlg" role="menuitem"><span class="asi"><ha-icon icon="mdi:robot-outline"></ha-icon></span><span class="ast"><b>Robots</b><small>Map alignment, operating areas &amp; activity</small></span><span class="ase">${chev}</span></button>` : "")
      + (p.image_url ? item("dupchoice", "mdi:content-copy", `Duplicate ${what}`, `Copy the entire ${what} or a selected region`) : "")
      + (p.image_url ? item("restore", "mdi:backup-restore", `Restore ${what} from a backup`, `Replace this ${what} with a plan backup (.json)`) : "")
      + item("export", "mdi:download-outline", `Export ${what}`, p.site ? "Site plan or the complete property · image, JSON, CSV or AI description" : "Image, JSON, CSV or AI description");
  },

  /** Buildings (House + linked buildings) And floors (house floors + buildings' plans). */
  _propCounts() {
    const nb = 1 + this._buildings().length;
    const nf = (this._houseFloors() || []).length + this._buildings().reduce((t, g) => t + g.plans.length, 0);
    return { nb, nf };
  },

  /** The site plan's name (for status texts). */
  _siteName() {
    return ((this.property && this.plans.find((x) => x.id === this.property.site_plan)) || {}).name || "the site plan";
  },

  /** The property's four screens, one component for the Home ⋮ and the Properties window. */
  _propRowsHtml() {
    const chev = '<ha-icon icon="mdi:chevron-right"></ha-icon>';
    const item = (act, icon, title, sub, extra = "", val = "") => `<button class="asrow" data-act="${act}" ${extra} role="menuitem"><span class="asi"><ha-icon icon="${icon}"></ha-icon></span><span class="ast"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span><span class="ase">${val}${chev}</span></button>`;
    return item("propstep", "mdi:cog-outline", "Property settings", "Name and location", 'data-k="name"')
      + item("propstep", "mdi:office-building-outline", "Buildings &amp; floors", "Manage buildings and their floorplans", 'data-k="floors"')
      + item("propstep", "mdi:compass-outline", "Property orientation", "True North · Shared across all plans", 'data-k="north"', (() => { const v = this._propNorthVal(); return v != null ? `<span class="asval">${v}°</span>` : ""; })())
      + item("propstep", "mdi:crop-free", "Building alignment", (() => { const m = this.plans.find((x) => x.id === (this.property || {}).main_plan); return m && m.cut_from && m.cut_from === (this.property || {}).site_plan ? `<span class="okt">Cut from ${esc(this._siteName())} · lined up automatically</span>` : "Position and align the house on the site plan"; })(), 'data-k="align"')
      // An Option 1 house (cut from the site picture) Has no picture to lay over;
      // managed on the site plan there is nothing to set at all.
      + (this._propCut() ? (this.property.manage === "move" ? item("sitedisp", "mdi:layers-outline", "Site plan display", "The house devices on the site plan") : "") : item("sitedisp", "mdi:layers-outline", "Site plan display", "House overlay and the house devices on the site plan"));
  },

  /** The property's menu (⋮ next to Home): the property first, then the site plan's tools. */
  _propMenuHtml(p, style) {
    const pr = this.property;
    const chev = '<ha-icon icon="mdi:chevron-right"></ha-icon>';
    const item = (act, icon, title, sub, extra = "") => `<button class="asrow" data-act="${act}" ${extra} role="menuitem"><span class="asi"><ha-icon icon="${icon}"></ha-icon></span><span class="ast"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span><span class="ase">${chev}</span></button>`;
    const sec = (name, body) => (body ? `<div class="assec"><div class="ash">${name}</div>${body}</div>` : "");
    const { nb, nf } = this._propCounts();
    const turn = p.image_url ? `<div class="asbtns"><button class="btn" data-act="pturn" data-id="${esc(p.id)}" data-q="3" ${this.s.turning ? "disabled" : ""}><ha-icon icon="mdi:rotate-left-variant"></ha-icon>90° left</button><button class="btn" data-act="pturn" data-id="${esc(p.id)}" data-q="1" ${this.s.turning ? "disabled" : ""}><ha-icon icon="mdi:rotate-right-variant"></ha-icon>90° right</button></div>` : "";
    return `<div class="menu appset flmenu" style="${style}" role="menu" aria-label="Property options">
      <div class="ashd"><span class="asi big"><ha-icon icon="dfp:property"></ha-icon></span><span class="ast"><b>${esc(pr.name || "Property")}</b><small>Property · ${nb} building${nb === 1 ? "" : "s"} · ${nf} floor${nf === 1 ? "" : "s"}</small></span><button class="small" data-act="menux" aria-label="Close">✕</button></div>
      ${sec("Property", this._propRowsHtml())}
      ${sec("Site plan tools", item("settings", "mdi:map-outline", "Site plan settings", "Name, image, perspective and orientation")
        + (p.image_url ? item("frameplan", "mdi:crop-free", "Frame the plan", "Space around the site plan on the cards") : "") + turn
        + this._planToolsHtml(p, "plan"))}
      <div class="assec"><button class="asrow danger" data-act="propstartover" role="menuitem"><span class="asi"><ha-icon icon="mdi:link-variant-off"></ha-icon></span><span class="ast"><b>Dissolve property…</b><small>Remove the property grouping; every floorplan stays</small></span><span class="ase">${chev}</span></button></div></div>`;
  },

  _saveHtml() {
    const s = this.s;
    // 0.13.1: "Saving…" and "✓ All changes saved" take the same room (the longer text, invisible, holds it), so the
    // header never wraps differently while saving and the plan below doesn't jump. An error may be longer: it should stand out.
    // 0.14.9.13: "✓ Saved" (the full words in its tooltip); "Saving…" takes the same room, so nothing jumps.
    const keep = `<span class="svk" aria-hidden="true">${SVG.okring}Saved</span>`;
    if (s.save === "busy") return `<span class="save busy" id="save" role="status"><span>Saving…</span>${keep}</span>`;
    if (s.save === "err") return `<button class="save err" id="save" data-act="saveretry" title="${esc(s.saveErr)} · click to try again">Not saved: ${esc(s.saveErr || "error")} · Retry</button>`;
    return `<span class="save" id="save" role="status" title="All changes saved"><span>${SVG.okring}Saved</span>${keep}</span>`;
  },

  /** Without a property, the house's reference floor is chosen here (as the property's
   * main floor): the reference says so, the other floors of the house offer Set as main floor. */
  _mainRefRow(p) {
    if (this.property || !p || p.kind !== "floor" || !p.frame_eff || !p.frame_eff.ref) return "";
    if (p.frame_eff.ref === p.id) return `<div class="asrow asinfo" role="menuitem" aria-disabled="true"><span class="asi"><ha-icon icon="mdi:star"></ha-icon></span><span class="ast"><b>Main floor</b><small>Spatial reference for the house</small></span><span class="ase"><ha-icon icon="mdi:check-circle-outline"></ha-icon></span></div>`;
    return `<button class="asrow" data-act="setmainref" data-id="${esc(p.id)}" role="menuitem"><span class="asi"><ha-icon icon="mdi:star-outline"></ha-icon></span><span class="ast"><b>Set as main floor</b><small>Use as the house's alignment reference</small></span><span class="ase"><ha-icon icon="mdi:chevron-right"></ha-icon></span></button>`;
  },

  _toolbarHtml() {
    const plan = this._plan();
    if (!plan) return "";
    this._qgAuto(); // 0.15.6: the Quick Guide opens by itself on the first visit to a step
    const [d1, d2, d3] = this._stepsDone();
    const angled = plan.image_type === "angled";
    const gluePend = this._gluePending();
    // 0.15.15 (H9, John 10 Dec 16:32-16:42): blue = where I am, green = what I have completed. A finished step that
    // is not the current one: its Quick Guide icon (one source, QG) in grey with a small green ✓ badge, name in the
    // tooltip and for screen readers. The current step: its number in the blue circle and its name (finished: the
    // badge stays on the number). A step not finished: its number and name.
    const badge = `<span class="stok" aria-hidden="true">${SVG.check}</span>`;
    const step = (id, n, label, done0, off) => {
      const done = done0 && !(id === "rooms" && gluePend), on = this.s.tool === id;
      const offT = off ? `disabled title="${off === "glue" ? "Glue the rooms first in Mark rooms" : "Not available for angled images"}"` : "";
      if (done && !on) return `<button class="step mini" data-act="tool" data-tool="${id}" ${offT || `title="${label}, done"`} aria-label="${label}, done"><span class="stico"><ha-icon icon="${(QG[id] || {}).icon || "mdi:check"}"></ha-icon>${badge}</span></button>`;
      return `<button class="step ${on ? "on" : ""}" data-act="tool" data-tool="${id}" ${offT}${done ? ` aria-label="${label}, done"` : ""}><span class="num">${n}${done ? badge : ""}</span>${label}</button>`;
    };
    const d3w = d2 && (this._dwDone() || lsGet(`skip3_${plan.id}`, false));
    let calib = "";
    if (this.s.tool === "measure" && !angled) {
      const sc = this._scale();
      const stretched = sc.h && sc.v && Math.abs(sc.h - sc.v) / ((sc.h + sc.v) / 2) > 0.05;
      // 0.14.9.14: the status lives in the Measurements panel; here only while the panel is hidden, plus the actions.
      if (this.s.sideHidden) calib = this._scaleStat();
      // PR-1 (John 15 Dec 17:47): Adjust / Reset proportions live in the Measurements panel, under Scale difference;
      // here only while the side panel is hidden, with the status
      if (this.s.sideHidden) calib += this._propBtns(plan, stretched);
      const ref = this._laterFloor(plan);
      if (sc.x && ref) calib += `<button class="btn ${plan.align && "x" in plan.align ? "" : "primary"}" data-act="alignplan">${SVG.glue}Align with ${esc(ref.name)}</button>`;
    }
    // 0.8.2: gluing ends step 2: its status and actions sit next to the steps, like Measure's.
    if (this.s.tool === "rooms") {
      const gs = this._glueState();
      if (this.s.glued) calib = `<span class="gluebar"><b>${this.s.glued} edge${this.s.glued > 1 ? "s" : ""} glued</b> · check the plan<button class="btn" data-act="glueundo">Undo</button><button class="btn primary" data-act="glueok">Looks good</button></span>`;
      else if (gs.moved) calib = `<button class="btn primary" data-act="glue" title="Overlapping Rooms meet on one line; gaps stay walls">${SVG.glue}Glue Rooms · ${gs.pairs.length} overlap${gs.pairs.length > 1 ? "s" : ""}</button>`;
      else if (this.s.sideHidden && this._ownShapes() && Object.values(this.work.shapes || {}).filter((sh) => Array.isArray(sh) && sh.length >= 3).length > 1) calib = this._stat("ok", "All overlapping rooms are glued");
    }
    // 0.15.6: "?" opens the Quick Guide at the current activity; a dot says there is something new in it
    const qgOn = !!this.s.qgOpen && !this.s.qgMin;
    const guideLink = QG[this.s.tool] ? `<button class="iconbtn guidelink ${qgOn ? "on" : ""}" data-act="guide" aria-pressed="${qgOn}" aria-label="${qgOn ? "Close" : "Open"} the Quick Guide" title="${qgOn ? "Close" : "Open"} the Quick Guide"><ha-icon icon="mdi:help-circle-outline"></ha-icon>${this.s.qgDot && !qgOn ? `<i class="qgdot" aria-hidden="true"></i>` : ""}</button>` : "";
    // 0.8.2: Auto-place belongs to step 3, right next to it (only when there is something to place).
    let auto = "";
    if (this.s.tool === "place") {
      const n = this._autoTargets().length;
      if (n) auto = `<button class="btn primary autobtn" data-act="autoplace" title="Places the ${n} device${n > 1 ? "s" : ""}${this._filtering() ? " shown in the list" : ""} not yet on the plan whose room is marked (approximate: drag them to where they really are)"><ha-icon icon="mdi:auto-fix"></ha-icon>Auto-place ${n}${this._filtering() ? " shown" : ""}</button>`;
    }
    return `<div class="toolbar"><div class="steps" role="group" aria-label="Steps">
      ${step("measure", 1, "Measure", d1, angled)}<span class="stepsep" aria-hidden="true">›</span>${step("rooms", 2, "Mark rooms", d2)}<span class="stepsep" aria-hidden="true">›</span>${step("doors", 3, "Doors & windows", d3w, gluePend ? "glue" : false)}<span class="stepsep" aria-hidden="true">›</span>${step("place", 4, "Place devices", d3, gluePend ? "glue" : false)}</div>
      ${this.s.glued ? "" : this._guideLineHtml()}${auto}${calib}${guideLink}${this.s.sideHidden ? `<button class="iconbtn sidebtn" data-act="sidehide" aria-pressed="false" title="Show the side panel" aria-label="Show the side panel">${SVG.panel}</button>` : ""}</div>`;
  },

  // ---------------------------------------------------------------- plan
  _planHtml() {
    const plan = this._plan();
    if (!plan) return "";
    const names = this.s.names === "always" ? "names-always" : this.s.names === "off" ? "names-off" : "";
    const cross = this.s.placing || this.s.placingRoom || this.s.placingBox || this.s.tool === "measure";
    const grab = this.s.z > 1 || (this.s.g || 1) > 1 ? "zoomed" : "";
    if (!plan.image_url) {
      // No image yet: offer the same choices as when creating a plan (no viewport,
      // so nothing can swallow the clicks; this was the 0.3 "Upload does nothing" bug).
      return `<section class="plancard" style="overflow:auto"><div style="max-width:640px;margin:0 auto;width:100%;display:flex;flex-direction:column;gap:12px;padding:8px 0">
        <h2 style="margin:0;font-size:18px;font-weight:500">Add the floorplan image for “${esc(plan.name)}”</h2>
        ${this._imageChooserHtml("canvas")}</div></section>`;
    }
    const src = this._imgSrc(plan);
    const fadeRefs = this._layer("refs") === "faded" ? "fade-refs" : "";
    return `<section class="plancard" aria-label="Floorplan">
      <div class="canvas" id="canvas">
        <div class="vscroll" id="vscroll"><div class="viewport ${cross ? "cross" : ""} ${grab} ${names}" data-vp>
          <div class="stage" id="stage">${src ? `<img src="${esc(src)}" alt="" draggable="false" id="planimg">` : ""}${src && (this.s.tool === "rooms" || this.s.tool === "doors") && this.s.layers.walls === true && this._layer("rooms") !== "off" && this._rdWallsPic() ? `<img class="wallsov" src="${this._rdWallsPic()}" alt="" draggable="false">` : ""}${this._houseOvHtml(plan)}
            <svg class="ov ${fadeRefs}" viewBox="0 0 1000 1000" preserveAspectRatio="none" id="ovsvg">${this._svgOverlay()}</svg></div>
          <div class="layer ${this.s.nightPrev && this.s.tool === "place" ? "nightp" : ""}" id="layer">${this._overlayHtml()}</div>
        </div></div>
        ${this._canvasCtlHtml()}
      </div>
      ${this._containerSrc(plan) ? `<div class="contbar"><ha-icon icon="mdi:information-outline"></ha-icon><span>The rooms and devices of ${esc(plan.name)} are placed and edited on ${esc(this._containerSrc(plan).name)}. Its card shows them here, as its own.</span><button class="btn" data-act="plan" data-id="${esc(this._containerSrc(plan).id)}">Open ${esc(this._containerSrc(plan).name)}</button></div>` : ""}
      ${this.s.imgFailed === plan.image_url && plan.image_fallback_url ? `<div class="warnbox" style="margin:0">The original image (${esc(plan.image_url)}) was not found, so the saved copy is shown. <button class="link" data-act="replaceimg">Choose the image again</button></div>` : ""}
      ${this._footHtml()}
    </section>`;
  },

  /** 0.15: on the site plan, the main floor faintly where it is lined up, with its devices as dots and a
   *  button to open it: those devices are placed and edited there. */
  _houseOvHtml(plan) {
    const pr = this.property;
    if (!plan.site || !pr || !pr.main_plan) return "";
    const m = this.plans.find((o) => o.id === pr.main_plan);
    const b = m && m.on_site_eff;
    const src = m && this._imgSrc(m);
    // A picture drawn on this plan is fetched when needed (it redraws when it arrives).
    if (m && !src) this._signImage(m);
    if (!b || !src) return "";
    // Every floor of the house: its points through its place on the main floor (ref_box, % of the main floor).
    const dots = this.plans.filter((o) => o === m || (this._inHouse(o) && o.ref_box)).map((o) => {
      const r = o === m ? { x: 0, y: 0, w: 100, h: 100 } : o.ref_box;
      return Object.values(o.positions || {}).filter((q) => q && q.x != null).map((q) => `<i class="${o === m ? "" : "up"}" style="left:${r.x + (q.x * r.w) / 100}%;top:${r.y + (q.y * r.h) / 100}%"></i>`).join("");
    }).join("");
    if (pr.manage === "site") return ""; // Option 1 container: the house is the site plan itself here
    return `<div class="houseov" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%;transform:translate(-50%,-50%) rotate(${b.a}deg)"><img src="${esc(src)}" alt="" draggable="false">${dots}</div>`; // No button (House ▾ goes there)
  },

  /** "full" | "faded" | "off" for a layer in the current step. */
  /** 0.15.14 (H4): each step's own layer (always shown, locked in Layers): one map for the plan and the menu. */
  _ownLayer() {
    return { measure: "refs", rooms: "rooms", place: "devices", doors: "openings" }[this.s.tool] || "devices";
  },

  _layer(name) {
    const own = this._ownLayer();
    if (name === own) return "full";
    if (name === "refs" && this._imageType() === "angled") return "off";
    // In Mark rooms the Devices layer is its own setting ("Show devices"), off by default.
    if (name === "devices" && this.s.tool === "rooms") return this.s.layers.roomdev === true ? "faded" : "off";
    return this.s.layers[name] === false ? "off" : "faded";
  },

  _canvasCtlHtml() {
    const s = this.s;
    const plan = this._plan();
    const sc = this._scale();
    let scale = "";
    if (sc.x && plan.image_type !== "angled" && this._layer("refs") !== "off") {
      const pxPerM = 1 / sc.x;
      const vpW = this._vpW || 800;
      const metres = [0.5, 1, 2, 5, 10, 20].find((m) => ((m * pxPerM) / plan.width) * vpW * s.z > 60) || 20;
      const px = ((metres * pxPerM) / plan.width) * vpW * s.z;
      scale = `<div class="ovctl scalectl" id="scalectl"><div class="scalebar" id="scalebar" style="width:${Math.round(px)}px" data-m="${metres}"><span>${metres} m</span><span></span></div></div>`;
    }
    const own = this._ownLayer();
    // 0.14.9.6: each step shows only the layers that change something in it; sub-layers sit under their parent.
    // 0.14.9.10: layer icon left, eye right, children with ↳, a count and Reset view; View settings.
    const ICON = { devices: "mdi:map-marker-outline", roomdev: "mdi:map-marker-outline", bonds: "mdi:link-variant", phantoms: "dfp:phantom", lightshapes: "mdi:lightbulb-outline", others: "mdi:filter-outline", rooms: "mdi:view-grid-outline", roomshapes: "mdi:pentagon-outline", walls: "mdi:wall", refs: "mdi:ruler", legend: "mdi:map-legend", openings: "mdi:door", passages: "mdi:dots-horizontal" };
    const OPT_IN = LAYERS_OPT_IN; // off unless switched on
    const isOn = (key) => key === own || (OPT_IN.includes(key) ? s.layers[key] === true : s.layers[key] !== false);
    let nShown = 0;
    let nOn = 0;
    let dflt = true;
    const row = (key, label, sub = false, parentOff = false, note = "") => {
      const locked = key === own;
      const on = isOn(key);
      nShown++;
      if (on && !parentOff) nOn++;
      if (!locked && on !== !OPT_IN.includes(key)) dflt = false;
      const dis = locked || parentOff;
      return `<button class="lrow ${sub ? "sub" : ""} ${on && !parentOff ? "" : "off"} ${locked ? "locked" : ""}" data-act="layer" data-key="${key}" ${dis ? "disabled" : ""} aria-pressed="${on}">${sub ? '<span class="lcon" aria-hidden="true">↳</span>' : ""}<span class="lico"><ha-icon icon="${ICON[key]}"></ha-icon></span><span class="l">${label}${locked ? "<small>Current editing step · always shown</small>" : note ? `<small>${note}</small>` : ""}</span><span class="eye"><ha-icon icon="${on && !parentOff ? "mdi:eye-outline" : "mdi:eye-off-outline"}"></ha-icon></span></button>`;
    };
    const w = this.work || {};
    const hasShapes = Object.keys(w.shapes || {}).length > 0;
    const hasRefs = plan.image_type !== "angled";
    const roomsOff = s.tool !== "rooms" && s.layers.rooms === false;
    const devOff = s.tool === "rooms" ? s.layers.roomdev !== true : s.tool !== "place" && s.layers.devices === false;
    const L = [];
    const sec = (rows) => rows.length && L.push(`<div class="lpsec">${rows.join("")}</div>`);
    const refs = () => hasRefs && sec([row("refs", "Measurements")]);
    // 0.15.9: the walls read from the picture (what stops the light of a lamp in a room without a shape), in Mark rooms
    const hasWalls = (s.tool === "rooms" || s.tool === "doors") && !!((w.reader || {}).walls || {}).d; // 0.15.14 (H4): also in Doors & windows
    const rooms = (shapes) => sec([row("rooms", "Rooms"), ...(shapes && hasShapes ? [row("roomshapes", "Room shapes", true, roomsOff)] : []), ...(shapes && hasWalls ? [row("walls", "Walls", true, roomsOff)] : [])]);
    // 0.15.15 (D-13): in Doors & windows the layer holds only the step's devices, and says so
    const devices = (kids) => {
      const r = [s.tool === "doors" ? row("devices", "Door &amp; window devices", false, false, "Sensors, shutters and locks") : row(s.tool === "rooms" ? "roomdev" : "devices", "Devices")];
      if (kids) {
        const anyBond = Object.keys(w.bonds || {}).length || this.devices.some((d) => d.parts && d.parts.length && (w.positions || {})[d.id]);
        if (anyBond) r.push(row("bonds", "Bonds", true, devOff));
        if (Object.keys(w.phantoms || {}).length) r.push(row("phantoms", "Phantoms", true, devOff));
        if (Object.keys(w.positions || {}).some((id) => this.byId.get(id) && this._isLight(id))) r.push(row("lightshapes", "Light shapes", true, devOff));
        if (this._filtering && this._filtering()) r.push(row("others", "Devices outside the filter", true, devOff));
      }
      sec(r);
    };
    if (s.tool === "measure") {
      refs();
      rooms(false);
      devices(false);
    } else if (s.tool === "rooms") {
      rooms(true);
      refs();
      devices(false);
    } else if (s.tool === "doors") {
      // PS-1 (John 12 Dec 03:25): open floor between rooms is not a door or window; shown only when switched on
      sec([row("openings", "Doors & windows"), ...(this._dwAll().some((o) => o.k === "passage" && !(o.c || []).length) ? [row("passages", "Passages (open floor)", true)] : [])]);
      devices(false);
      rooms(true);
      refs();
      sec([row("legend", "Legend")]);
    } else {
      devices(true);
      // C-4: the doors and windows set up in step 3, drawn as on the dashboard (closed, faded); per step (H16)
      if (Object.values(w.openings || {}).some((o) => (o.c || []).length && (o.kc === 2 || o.src === "hand"))) sec([row("openings", "Doors & windows")]);
      rooms(true);
      refs();
      sec([row("legend", "Legend")]);
    }
    const vsel = (act, icon, label, opts, v) => `<label class="lvsel"><span><ha-icon icon="${icon}"></ha-icon>${label}</span><select data-act="${act}">${opts.map(([k, t]) => `<option value="${k}" ${v === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>`;
    const view = s.tool === "place" ? `<div class="lpsec lview"><div class="lvh">View</div>${vsel("colorby", "mdi:palette-outline", "Colour by", [["conn", "Connection"], ["status", "Status"], ["none", "None"]], s.colorBy)}${vsel("names", "mdi:tag-outline", "Names", [["hover", "On hover"], ["always", "Always"], ["off", "Off"]], s.names)}</div>` : "";
    const pop = `<div class="layerpop" role="dialog" aria-label="Layers"><div class="lpophd"><span class="asi big"><ha-icon icon="mdi:layers-outline"></ha-icon></span><span class="ast"><b>Layers</b><small>Choose what appears on the plan</small></span>${this._tip("layers", ["Layers", "The layer of the step you are in is always shown in full. Other layers show faded; hide them with the eye. Your choice is remembered."])}</div>
      ${L.join("")}${view}<div class="lft"><span>${nOn} of ${nShown} layers visible</span>${dflt ? "" : `<button class="link" data-act="layerreset"><ha-icon icon="mdi:restore"></ha-icon>Reset view</button>`}</div></div>`;
    const phBtn = s.tool === "place" ? `<button class="ovbtn ${String(s.sel || "").startsWith("ph:") ? "on" : ""}" data-act="phnew" aria-label="Add phantom" title="Add phantom: one combined value from several devices"><ha-icon icon="dfp:phantom-plus"></ha-icon></button>` : "";
    const layers = `<div class="ovctl layerctl">${this._extraCtlHtml ? this._extraCtlHtml() : ""}${phBtn}<div class="lwrap"><button class="ovbtn ${s.layersOpen ? "open" : ""}" data-act="layers" aria-label="Layers" title="Layers: what the plan shows" aria-expanded="${s.layersOpen}">${SVG.layers}</button>
      ${s.layersOpen ? pop : ""}</div></div>`;
    const zoom = `<div class="ovctl zoomctl"><div class="zoom"><button data-act="zoomout" aria-label="Zoom out">−</button><span id="zl">${Math.round((s.g || 1) * s.z * 100)}%</span><button data-act="zoomin" aria-label="Zoom in">+</button><button class="fit" data-act="zoomfit">Fit</button></div></div>`;
    return scale + layers + zoom;
  },
});
