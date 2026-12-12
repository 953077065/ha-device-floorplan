// WN-1 (John 12 Dec 16:52): What's New for 0.16, one content in two looks.
// First open after the update: an announcement in the middle of the screen, the version at the top (it stays while
// the list scrolls under it), every item open, "Got it" at the bottom. From Settings & tools: DF's floating window,
// compact, every section and item folding. Each item can end with a small arrow to its page in the guide (a new tab).

/** The 0.16 content. New: [picture, menu icon, title, text, what to do, link {t, tool} or null, guide page or ""].
 *  Improved: [title, text, guide page or ""]. Fixed: one line each. */
const WN = {
  tag: "Your home. More alive than ever.",
  sub: "Doors & windows · Auto-Shape · Wall-aware lighting · Guided setup",
  news: [
    ["walls", "mdi:floor-plan", "DF understands your floorplan", "DF recognises the walls in your plan, for more realistic lighting and day and night effects on your dashboard.", "Simply open the Floorplan Editor once for the changes to take effect. No room pins or shapes needed: the biggest change is for plans without room shapes.", null, "using/rooms#place-the-rooms"],
    ["shape", "mdi:shape-outline", "Auto-Shape", "Let DF draw the shapes of your rooms for you, without tracing them by hand.", "For new floorplans or new rooms, place each room's pin near its centre (the crosshair helps), then press Auto-Shape. Room shapes you already have stay as they are.", null, "using/rooms#place-the-rooms"],
    ["doors", "mdi:door", "Introducing Doors & windows", "Discover your doors, windows, garage doors and passages, and connect them with their sensors, shutters, curtains, blinds and locks.", "Your existing bars keep working. When you upgrade them, your dashboard keeps their familiar Classic look.", null, "using/openings#your-existing-bars"],
    ["alive", "mdi:window-shutter", "Your openings come to life", "Enhanced movement, one-tap controls and smarter security. Watch doors swing, windows slide, shutters and garage doors roll and curtains move.", "Upgrade your existing bars in the new Doors & windows step, then set Doors & windows show to Realistic in your card's Live settings. New cards start as Realistic.", { t: "Visit Doors & windows", tool: "doors" }, "using/openings#on-the-dashboard"],
    ["editor", "mdi:format-list-checks", "A new guided Editor", "Four intuitive steps, interactive Quick Guides, contextual layers and visual legends make setting up your home easier.", "No action needed. Explore the new Editor and its Quick Guides at your own pace.", null, "using/editor"],
    ["uk", "", "Ukrainian language support", "Device Floorplan is now available in Ukrainian, thanks to a community contribution.", "Available automatically when using Ukrainian in Home Assistant.", null, ""],
  ],
  improved: [
    ["Complete plan backup & restore", "All plan settings and openings are now included, preserving existing dashboard connections.", "using/export"],
    ["Device parts & bonds", "Simpler management of device relationships.", "together/"],
    ["Dashboard zoom & touch", "Consistent marker sizes and more accurate touch areas.", "reference/card#pinch-to-zoom-swipe"],
    ["Security alerts your way", "Choose when an open door or window is an alert: always, at night or at set times, and which overlays show it.", "using/openings#security-alerts"],
    ["Removed devices", "Health shows a device as Offline before its battery, and the Editor points to devices no longer in Home Assistant.", ""],
    ["Live Editor updates", "New devices, areas and floors appear without refreshing.", ""],
    ["Navigation", "Open device pages and dashboards without leaving the Editor in your browser.", ""],
  ],
  fixed: [
    "Editor responsiveness when switching browser tabs.",
    "Ecovacs cleaning route alignment.",
    "Manual robot map alignment status.",
    "Editor step persistence after refreshing.",
    "Reset view affecting other steps.",
    "Steps bar appearance in dark themes.",
    "Introduction window positioning and background.",
    "Marker touch area alignment.",
    "Room motion glow in Live while Motion & presence is off.",
    "People could not be hidden in Live.",
  ],
  notes: "help/changelog",
};

Object.assign(DeviceFloorplanPanel.prototype, {
  /** The pictures of the New items, one look for all (the colours of the upgrade dialog), 108 × 72. */
  _wnPic(k) {
    const C = { sky: "#e9e3d8", wall: "#3a4044", floor: "#d8c6a5" };
    let s = "";
    if (k === "walls") {
      // a lamp in one room: its light stops at the wall and goes on through the door
      s = `<defs><radialGradient id="wnL"><stop offset="0" stop-color="#ffe08a" stop-opacity=".95"/><stop offset="1" stop-color="#ffe08a" stop-opacity="0"/></radialGradient><linearGradient id="wnD"><stop offset="0" stop-color="#ffe08a" stop-opacity=".75"/><stop offset="1" stop-color="#ffe08a" stop-opacity="0"/></linearGradient><clipPath id="wnC"><path d="M8 8H56V64H8ZM56 30H66V46H56Z"/></clipPath></defs>
        <rect width="108" height="72" fill="${C.floor}"/><circle cx="32" cy="36" r="40" fill="url(#wnL)" clip-path="url(#wnC)"/>
        <path d="M58 30L100 14V58L58 42Z" fill="url(#wnD)"/>
        <path d="M6 6H102V66H6ZM58 6V30M58 46V66" fill="none" stroke="${C.wall}" stroke-width="4"/><circle cx="32" cy="36" r="4" fill="#fff6d6" stroke="#c99a2e"/>`;
    } else if (k === "shape") {
      s = `<rect width="108" height="72" fill="${C.wall}"/><rect x="6" y="6" width="46" height="60" fill="#9cb6cf"/><rect x="56" y="6" width="46" height="28" fill="#b5c9a3"/><rect x="56" y="38" width="46" height="28" fill="#c7b0cf"/>
        <path d="M29 6V66M6 36H52" stroke="#fff" stroke-width="1" stroke-dasharray="3 2" opacity=".9"/>
        ${[[29, 36], [79, 20], [79, 52]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#fff" stroke="#2f6fd0" stroke-width="2"/>`).join("")}`;
    } else if (k === "doors" || k === "alive") {
      const real = OP_STYLES.realistic, T = 12, wy = 28, live = k === "alive";
      const win = [8, 46], door = [68, 30];
      s = `<rect width="108" height="72" fill="${C.sky}"/><rect y="${wy + T / 2}" width="108" height="${72 - wy - T / 2}" fill="${C.floor}"/>`;
      s += [[0, win[0]], [win[0] + win[1], door[0]], [door[0] + door[1], 108]].map(([a, b]) => `<rect x="${a}" y="${wy - T / 2}" width="${b - a}" height="${T}" fill="${C.wall}"/>`).join("");
      const wsp = { L: win[1], T, k: "window", mo: "sliding", pn: 2, sh: { t: "roller", n: 1 }, out: -1, into: 1, st: { open: [false, live], shut: [live ? 45 : 100, 0] }, sz: { box: T * 0.9, pane: 3 }, pct: false };
      const dsp = { L: door[1], T, k: "door", mo: "hinged", pn: 1, into: 1, h: 1, out: -1, st: { open: [live, live] }, sz: { leaf: 3 } };
      s += `<g transform="translate(${win[0]} ${wy})">${real(wsp)}</g><g transform="translate(${door[0]} ${wy})">${real(dsp)}</g>`;
      if (!live) s += [[31, 54], [83, 54]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#fff" stroke="#43a047" stroke-width="2"/><rect x="${x - 2}" y="${y - 3.5}" width="4" height="7" rx="1" fill="#333"/>`).join("");
    } else if (k === "editor") {
      const rows = [["Measure", 2], ["Mark rooms", 2], ["Doors & windows", 1], ["Place devices", 0]];
      s = `<rect width="108" height="72" fill="#1f2326"/>${rows.map(([t, st], i) => {
        const y = 4 + i * 16.5, c = st === 2 ? "#43a047" : st === 1 ? "#2f6fd0" : "#5b6368";
        return `<rect x="5" y="${y}" width="98" height="14" rx="3" fill="${st === 1 ? "#2b3f5e" : "#2a2f33"}"/><circle cx="12" cy="${y + 6.5}" r="4" fill="${c}"/>${st === 2 ? `<path d="M10 ${y + 6.5}l1.5 1.5 3-3" stroke="#fff" stroke-width="1.2" fill="none"/>` : `<text x="12" y="${y + 8.6}" font-size="6" text-anchor="middle" fill="#fff">${i + 1}</text>`}<text x="20" y="${y + 10}" font-size="8.5" font-weight="600" fill="#e8eaec">${t}</text>`;
      }).join("")}`;
    } else if (k === "uk") {
      s = `<rect width="108" height="72" fill="#1f2326"/><rect x="24" y="16" width="60" height="20" fill="#3b6fd6"/><rect x="24" y="36" width="60" height="20" fill="#f6d84a"/>`;
    }
    return `<svg viewBox="0 0 108 72" aria-hidden="true">${s}</svg>`;
  },

  /** A small arrow to the item's page in the guide (a new tab, rule 34); nothing while the page is not there yet. */
  _wnGuide(page) {
    return page ? `<a class="wngd" href="${DOCS}${page}" target="_blank" rel="noopener" title="Read more in the guide" aria-label="Read more in the guide"><ha-icon icon="mdi:arrow-right"></ha-icon></a>` : "";
  },

  /** One New item, open: its text, what to do (with the person icon), its link and the guide arrow. */
  _wnBody(it) {
    const link = it[5] ? `<button class="link wnlk" data-act="wngo" data-tool="${it[5].tool}">${it[5].t} →</button>` : "";
    return `<p>${esc(it[3])}</p><p class="wnact"><ha-icon icon="mdi:account-check-outline"></ha-icon><span>${esc(it[4])}</span></p>${link}${this._wnGuide(it[6])}`;
  },

  _wnHtml() {
    const s = this.s;
    if (!s.wn) return "";
    const hero = (cls) => `<div class="wnhero ${cls}"><div class="wnname">${dfName()}</div><div class="wnver">${QG_NEWS}</div><div class="wntag">${esc(WN.tag)}</div>${cls === "wnbig" ? `<div class="wnsub">${esc(WN.sub)}</div>` : ""}</div>`;
    const notes = `<a class="wnnotes" href="${DOCS}${WN.notes}" target="_blank" rel="noopener">View full release notes</a>`;
    const imp = (it) => `<div class="wnimp"><b>${esc(it[0])}</b><span>${esc(it[1])}</span>${this._wnGuide(it[2])}</div>`;
    const fix = (t) => `<div class="wnfix"><ha-icon icon="mdi:check"></ha-icon><span>${esc(t)}</span></div>`;
    if (s.wn === "first") {
      const item = (it) => `<div class="wnit"><div class="wnpic">${this._wnPic(it[0])}</div><div class="wnbd"><b>${esc(it[2])}</b>${this._wnBody(it)}</div></div>`;
      return `<div class="modal wnm"><div class="wnbox" role="dialog" aria-modal="true" aria-label="What's new">
        <div class="wntop"><span>What's new</span><button class="iconbtn" data-act="wnx" aria-label="Close" title="Close">${SVG.close}</button></div>
        ${hero("wnbig")}
        <div class="wnscroll" id="wnscroll"><h3>New</h3>${WN.news.map(item).join("")}<h3>Improved</h3>${WN.improved.map(imp).join("")}<h3>Fixed</h3>${WN.fixed.map(fix).join("")}</div>
        <button class="wnmore" data-act="wnmore" aria-label="Scroll down" title="More below"><ha-icon icon="mdi:arrow-down"></ha-icon></button>
        <div class="wnfoot"><span class="wnfl">${notes}<small>You can open What's New again any time from the gear menu (Settings &amp; tools) in the Floorplan Editor.</small></span><button class="btn primary" data-act="wnx">Got it</button></div>
      </div></div>`;
    }
    // From Settings & tools: the floating window, compact; New open with its first item, the rest folded
    const sec = s.wnSec || { n: true };
    const head = (k, t, n) => `<button class="wnsh" data-act="wnsec" data-k="${k}" aria-expanded="${!!sec[k]}"><b>${t}</b><small>${n}</small><span class="${sec[k] ? "flip" : ""}" style="display:flex">${SVG.down}</span></button>`;
    const open = s.wnOpen == null ? 0 : s.wnOpen;
    const card = (it, i) => {
      const o = i === open, ic = it[0] === "uk" ? `<span class="wnico wnuk"><i></i><i></i></span>` : `<span class="wnico"><ha-icon icon="${it[1]}"></ha-icon></span>`;
      return `<div class="wncard${o ? " open" : ""}"><button class="wnrow" data-act="wnitem" data-i="${i}" aria-expanded="${o}">${ic}<b>${esc(it[2])}</b><span class="${o ? "flip" : ""}" style="display:flex">${SVG.down}</span></button>${o ? `<div class="wncb">${this._wnBody(it)}</div>` : ""}</div>`;
    };
    return `<div class="shbox qg qgnews" id="qgbox"><div class="shhd" data-shgrip="1" title="Drag to move this window"><span class="shgr" aria-hidden="true">⋮⋮</span><span class="asi"><ha-icon icon="mdi:creation"></ha-icon></span><span class="ast"><b>What's New</b><small>${dfName()} ${QG_NEWS}</small></span><button class="iconbtn qgx" data-act="wnx" aria-label="Close" title="Close">${SVG.close}</button></div>
      ${hero("wnmini")}
      ${head("n", "New", `${WN.news.length} features`)}${sec.n ? `<div class="wnlist">${WN.news.map(card).join("")}</div>` : ""}
      ${head("i", "Improved", `${WN.improved.length} items`)}${sec.i ? `<div class="wnlist">${WN.improved.map(imp).join("")}</div>` : ""}
      ${head("f", "Fixed", `${WN.fixed.length} items`)}${sec.f ? `<div class="wnlist">${WN.fixed.map(fix).join("")}</div>` : ""}
      <div class="wnfoot wnfm">${notes}</div></div>`;
  },

  /** The announcement's arrow shows while there is more below; called after every draw. */
  _wnBind() {
    const sc = this.shadowRoot && this.shadowRoot.getElementById("wnscroll");
    if (!sc) return;
    const box = sc.closest(".wnbox");
    const upd = () => box.classList.toggle("end", sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 8);
    sc.onscroll = upd;
    upd();
  },
});
