Object.assign(DeviceFloorplanPanel.prototype, {

  /** 0.14.9.13: AI assistants as a feature to explore. A picture of what it
   * does, the share switch, what the AI understands, example questions, privacy, a live readiness check of this floor
   * (by the same rules the AI uses: plan/readiness) And the technical details. */
  _aiHtml(d) {
    const on = d.on ?? this.aiShare;
    const p = this._plan();
    const r = d.ready;
    const card = (icon, t, s) => `<div class="aicard"><ha-icon icon="${icon}"></ha-icon><b>${t}</b><small>${s}</small></div>`;
    const names = (r && r.names) || [];
    const asks = [
      names.length ? `Which rooms are connected to the ${names[0].toLowerCase()}?` : "Which rooms are connected to the kitchen?",
      "Which temperature sensor is nearest to the window?",
      names.length > 1 ? `How do I get from the ${names[1].toLowerCase()} to the ${names[0].toLowerCase()}?` : "How do I get from the entrance to the master bedroom?",
    ];
    // Readiness rows: [icon, check, tip, ok, status when not ok, where to fix it]
    const angled = p && p.image_type === "angled";
    const approx = this.work ? Object.values(this.work.positions || {}).filter((x) => x && x.approx).length : 0;
    const rows = !p ? [] : [
      ["mdi:ruler", "Floorplan scale", angled ? "Not used on an angled view" : "Measure one wall in Measure", angled || (r ? r.measured : !!this._scale().x), angled ? "–" : "Not measured", angled ? "" : "measure"],
      ["mdi:vector-square", "Room shapes", "Draw accurate room shapes", r ? !r.unshaped.length : true, r ? `${r.unshaped.length} without a shape` : "", "rooms"],
      ["mdi:link-variant", "Room connections", "Rooms connect through their openings and the border line", r ? !r.unconnected.length && !this._gluePending() : true, this._gluePending() ? "Glue pending" : r ? `${r.unconnected.length} not connected` : "", "rooms"],
      ["mdi:compass-outline", "Compass orientation", "Set north in Floor settings", p.north != null, "Not set", "settings"],
      ["mdi:map-marker-check-outline", "Device positions", "Confirm physical device positions", !approx, `Review needed · ${approx} approximate`, "approx"],
    ];
    const okLabel = { "Floorplan scale": angled ? "Not used" : "Configured", "Room connections": "Connected" };
    const bad = rows.some((x) => !x[3]);
    const prepOpen = d.prep ?? bad;
    const connOpen = d.conn ?? !(rows.find((x) => x[1] === "Room connections") || [0, 0, 0, true])[3];
    const rowHtml = (x) => `<div class="airdy ${x[3] ? "ok" : "warn"}"><ha-icon icon="${x[0]}"></ha-icon><span class="ast"><b>${x[1]}</b><small>${x[2]}${x[1] === "Room connections" ? ` · <button class="link" data-act="aisec" data-k="conn" aria-expanded="${connOpen}">How?</button>` : ""}</small></span>${x[3] ? this._stat("ok", okLabel[x[1]] || "Configured") : `<button class="aist warn" data-act="aigo" data-go="${x[5]}" title="Fix it">! ${esc(x[4])} ›</button>`}</div>${x[1] === "Room connections" && connOpen ? this._connGuideHtml() : ""}`;
    const acts = ["get_layout", "locate", "nearest", "between"];
    const sec = (k, icon, t, sub, open, body) => `<div class="aisec"><button class="aisech" data-act="aisec" data-k="${k}" aria-expanded="${open}"><ha-icon icon="${icon}"></ha-icon><span class="ast"><b>${t}</b><small>${sub}</small></span><span class="${open ? "flip" : ""}" style="display:flex">${SVG.down}</span></button>${open ? `<div class="aisecb">${body}</div>` : ""}</div>`;
    return `<div class="modal" data-act="modalbg"><div class="dialog stickyacts aidlg" role="dialog" aria-modal="true" aria-label="AI assistants">
      <div class="inchd"><span class="asi big"><ha-icon icon="mdi:robot-outline"></ha-icon></span><span class="ast"><h2>AI assistants</h2><small>Give your AI a spatial understanding of your home</small></span><button class="small" data-act="closedlg" aria-label="Close">✕</button></div>
      ${this._aiPicture()}
      <label class="aishare ${on ? "on" : ""}"><span class="ast"><b>Share floorplan with AI assistants</b><small>Spatial information sharing is ${on ? "enabled" : "off"}</small></span><input type="checkbox" id="aishare" data-act="aishare" ${on ? "checked" : ""}><span class="aisw" aria-hidden="true"></span></label>
      <div class="aih">What your AI can understand</div>
      <div class="aigrid">${card("mdi:map-marker-outline", "Device locations", "Where devices are physically located")}${card("mdi:floor-plan", "Room relationships", "Connected rooms, doors and passages")}${card("mdi:ruler", "Spatial proximity", "Which devices are near each other")}${card("mdi:map-marker-path", "Navigation", "How to move between rooms")}</div>
      <div class="aih"><ha-icon icon="mdi:chat-outline"></ha-icon>Try asking your assistant</div>
      <div class="aiasks">${asks.map((a) => `<div class="aiask"><ha-icon icon="mdi:chat-outline"></ha-icon>${esc(a)}</div>`).join("")}</div>
      <div class="aih aihr"><ha-icon icon="mdi:shield-check-outline"></ha-icon>Privacy & data sharing</div>
      <div class="aipriv"><span class="aipi loc"><ha-icon icon="mdi:server-outline"></ha-icon></span><span class="ast"><b>Local AI</b><small>With a locally hosted assistant such as Ollama, your layout can remain within your home network.</small></span></div>
      <div class="aipriv"><span class="aipi cloud"><ha-icon icon="mdi:cloud-outline"></ha-icon></span><span class="ast"><b>Cloud AI</b><small class="warn">Your home's layout information may be sent to the connected AI provider when requested.</small></span></div>
      <div class="ainote"><ha-icon icon="mdi:lock-outline"></ha-icon>Only devices exposed to Assist are visible to AI assistants.</div>
      ${p ? sec("prep", "mdi:format-list-checks", "Prepare your floorplan for AI", `Spatial readiness of ${esc(p.name)} · improves the accuracy of spatial answers`, prepOpen, r || !p ? rows.map(rowHtml).join("") : `<div class="airdy">Checking…</div>`) : ""}
      ${sec("tech", "mdi:code-tags", "Technical information", "Assist, MCP and automation actions", !!d.tech, `<b class="aisub">Supported access</b><p>Home Assistant conversation agents and AI applications connected through the Home Assistant MCP Server.</p><b class="aisub">Automation actions</b>${acts.map((a) => `<div class="aiact"><code>device_floorplan.${a}</code><button class="small" data-act="aicopy" data-v="device_floorplan.${a}" title="Copy" aria-label="Copy device_floorplan.${a}"><ha-icon icon="mdi:content-copy"></ha-icon></button></div>`).join("")}<small>Automation actions remain available independently of AI sharing.</small>`)}
      <div class="acts"><button class="btn" data-act="closedlg">Cancel</button><button class="btn primary" data-act="aisave">Save</button></div></div></div>`;
  },

  /** 0.14.9.15: one "Room connections" guide, used by the shape panel, the Mark rooms ⓘ
   * and the AI readiness check. Stacked = the narrow version (ⓘ box). */
  _connGuideHtml(stacked = false) {
    // 0.15.9: read rooms are connected by what the picture shows; only a shape made by hand connects by its shape
    const own = this._ownShapes(), read = Object.keys((this.work && this.work.shapes) || {}).some((k) => this._rdAsRead(k));
    return `<div class="cguide ${stacked ? "stk" : ""}">${read || !own ? `<p>Instead of overlapping rooms, DF keeps them connected through their openings and the border line.</p>` : ""}${own ? `<p>A room drawn by hand connects by its shape: let it touch the next room at a door, overlap it where the floor is open, and leave a gap where a wall is.</p>` : ""}
      <div class="cgnote"><ha-icon icon="mdi:information-outline"></ha-icon>Correct connections make light stop at walls and give AI assistants the right rooms and routes.</div></div>`;
  },

  /** The picture: a small plan with a Zigbee coordinator and the distances to
   * the nearest Zigbee devices, and the assistant answering that question. Lines drawn to scale (1.8 : 2.4). */
  _aiPicture() {
    const zc = (CONN.zigbee || {}).color || "#e07a1f";
    const P = (x, y) => `left:${(x / 200) * 100}%;top:${(y / 130) * 100}%`;
    const mk = (x, y, icon, big) => `<span class="aimk ${big ? "big" : ""}" style="${P(x, y)};--c:${zc}"><ha-icon icon="${icon}"></ha-icon></span>`;
    const lab = (x, y, t) => `<span class="aidist" style="${P(x, y)}">${t}</span>`;
    return `<div class="aipic" aria-label="Device Floorplan tells your AI assistant where devices are and how far apart"><div class="aiplanw"><svg viewBox="0 0 200 130" class="aiplan" aria-hidden="true">
        <rect x="8" y="8" width="104" height="70" class="air r1"/><rect x="116" y="8" width="76" height="52" class="air r2"/>
        <rect x="8" y="82" width="104" height="40" class="air r3"/><rect x="116" y="64" width="76" height="58" class="air r4"/>
        <text x="16" y="22" class="ait">Living Room</text><text x="124" y="22" class="ait">Bathroom</text><text x="16" y="98" class="ait">Entrance</text><text x="124" y="116" class="ait">Kitchen</text>
        <path d="M88 56 L36 40" class="airoute"/><path d="M88 56 L150 96" class="airoute"/>
      </svg>${lab(60, 47, "1.8 m")}${lab(124, 80, "2.4 m")}${mk(36, 40, "mdi:thermometer")}${mk(150, 96, "mdi:power-socket-eu")}${mk(88, 56, "mdi:router-wireless", true)}</div>
      <span class="aiarr" aria-hidden="true">→</span>
      <div class="aibot"><span class="aiboti"><ha-icon icon="mdi:robot-outline"></ha-icon></span><div class="aiq">Which Zigbee devices are closest to my coordinator?</div><div class="aia"><ha-icon icon="mdi:creation"></ha-icon><span>The living room temperature sensor (1.8 m) and the kitchen smart plug (2.4 m).</span></div></div>
      <div class="aicap">From device information to spatial intelligence</div></div>`;
  },
});
