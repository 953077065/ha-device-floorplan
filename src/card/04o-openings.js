// ------------------------------------------------------------------ doors and windows drawn (0.15.20, build B)
/* The dashboard draws each door and window the user set up in the Editor (devices assigned, its kind chosen; decision
 * 12), with the Editor's own drawing (opDraw, src/shared), in Live and Security (decision 6): its parts as they are now,
 * the free part of the opening blue when open, red when it is an alert (O-14), the shutter with its %, the lock. What
 * only the Editor can work out (sides, wall thickness, masking colours, the part each device watches) comes with the
 * plan (openings[id].dr). Their devices' markers and old bars step aside; a tap opens the opening's popup. */
Object.assign(DeviceFloorplanCard.prototype, {
  /** The drawn openings of this plan, as a list. */
  _opList(a) {
    // NS-1: every door and window the user set up, with or without a device
    return Object.entries((a && a.openings) || {}).map(([id, o]) => ({ ...o, c: o.c || [], id })).filter((o) => o.dr);
  },

  /** NS-1 / FO-1: the live state of an opening: its own devices'; with none, the open / closed state of the one it
   *  follows (John 10:59: "follow the status of their adjacent smart openings"), else as plans draw it (st.plain). */
  /** CM-1 (John 12 Dec 17:27-17:46): a motor that says "opening" or "closing" but gives its position only at the end
   *  (a blind, many curtains) moves on the plan and in the popup at its own speed: learnt from its last move (the time
   *  from the start to the end, per 1 %), else a full run in about 20 s. A motor that reports its position while moving
   *  keeps its real values; the real position always wins at the end. Returns the states to draw (Home Assistant's own
   *  when nothing is estimated). */
  _covEst() {
    const hs = this._hass.states, ops = (this._a && this._a.openings) || {};
    const mv = (this._covMv = this._covMv || {}), spd = (this._covSpd = this._covSpd || {}), now = Date.now();
    const ids = new Set();
    for (const op of Object.values(ops)) for (const c of op.c || []) if (String(c[0]).startsWith("cover.")) ids.add(c[0]);
    let est = null;
    for (const eid of ids) {
      const s = hs[eid];
      if (!s) continue;
      const p = Number(s.attributes.current_position), hasP = s.attributes.current_position != null && Number.isFinite(p);
      let m = mv[eid];
      if (s.state === "opening" || s.state === "closing") {
        if (!m || m.st !== s.state || m.since !== s.last_changed) {
          const t = Date.parse(s.last_changed);
          m = mv[eid] = { st: s.state, since: s.last_changed, t0: t && t <= now && now - t < 600000 ? t : now, p0: hasP ? p : s.state === "opening" ? 0 : 100, pRep: String(s.attributes.current_position), rep: false };
        }
        if (String(s.attributes.current_position) !== m.pRep) m.rep = true; // it reports while moving: its own values
        if (m.rep) continue;
        const v = Math.max(0, Math.min(100, m.p0 + ((s.state === "opening" ? 1 : -1) * (now - m.t0)) / (spd[eid] || 200)));
        if (!est) est = Object.create(hs);
        est[eid] = { ...s, attributes: { ...s.attributes, current_position: Math.round(v * 10) / 10 } };
      } else if (m) {
        // the move is over: its speed, for the next one (a real move of at least 10 %)
        const end = hasP ? p : s.state === "open" ? 100 : s.state === "closed" ? 0 : null, dur = (Date.parse(s.last_changed) || now) - m.t0;
        if (!m.rep && end != null && Math.abs(end - m.p0) >= 10 && dur > 500 && dur < 600000) spd[eid] = dur / Math.abs(end - m.p0);
        delete mv[eid];
      }
    }
    this._covEsting = !!est;
    return est || hs;
  },

  /** A part of the popup's frame that moves sideways (.hz: a curtain, or a sliding shutter) at v % open: the width of
   *  what covers the window, from its own side (l / r), and its handle. A curtain stays gathered at 14 %; a sliding
   *  shutter slides all the way, its handle kept in view as the up-and-down shutter's is. */
  _hzAt(curtain, right, v) {
    const w = curtain ? Math.max(14, 100 - v) : 100 - v;
    return { side: right ? "right" : "left", w, hd: curtain ? w : Math.min(w, 88) };
  },
  _hzSet(hf, v) {
    const z = this._hzAt(hf.classList.contains("cvc"), hf.classList.contains("r"), v), sl = hf.querySelector(".opsl"), hd = hf.querySelector(".ophd"), ed = hf.querySelector(".opedge");
    if (sl) sl.style.width = `${z.w}%`;
    if (hd) hd.style[z.side] = `${z.hd}%`;
    if (ed) ed.style[z.side] = `${z.w}%`;
  },

  /** CM-1: while a motor moves by estimate, the open popup's frame follows it in place (8 times a second). */
  _covPop(hs) {
    const pop = this.shadowRoot && this.shadowRoot.querySelector(".oppop");
    if (!pop) return;
    for (const hf of pop.querySelectorAll("[data-shv]")) {
      const s = hs[hf.dataset.shv];
      if (!s || !(this._covMv || {})[hf.dataset.shv] || this._covMv[hf.dataset.shv].rep) continue;
      const v = Number(s.attributes.current_position);
      if (!Number.isFinite(v)) continue;
      const sl = hf.querySelector(".opsl"), hd = hf.querySelector(".ophd"), ed = hf.querySelector(".opedge"), rg = hf.querySelector(".shrng");
      if (rg && this.shadowRoot.activeElement !== rg) rg.value = String(Math.round(v));
      if (hf.classList.contains("hz")) {
        this._hzSet(hf, v);
        continue;
      }
      if (sl) sl.style.height = `${100 - v}%`;
      if (hd) hd.style.top = `${Math.min(100 - v, 88)}%`;
      if (ed) ed.style.top = `${100 - v}%`;
    }
  },

  _opState(o, alert) {
    const st = this._opState0(o, alert);
    // L18 (John 22 Dec 15:26): Preview Day in the card editor shows the day as it can be: shutters and curtains open
    if (this._dnPv === "day" && st) return { ...st, shut: (st.shut || []).map(() => 100), cov: (st.cov || []).map(() => 100) };
    return st;
  },

  _opState0(o, alert) {
    const hs = this._covHs || this._hass.states;
    if (!o.c.length && o.fo) {
      const L = ((this._a && this._a.openings) || {})[o.fo];
      if (L && (L.c || []).length) {
        const ls = opLiveState({ ...L, id: o.fo }, (L.dr && L.dr.sla) || {}, hs, alert), any = (ls.open || []).some(Boolean);
        const st = opLiveState({ ...o, c: [] }, {}, hs, null);
        return { ...st, plain: false, open: [any, any], unk: ls.unk, alert: ls.alert };
      }
    }
    return opLiveState(o, (o.dr && o.dr.sla) || {}, hs, alert);
  },

  /** OM-1 (John 12 Dec 02:11): how an opening shows in an overlay, from its own marker settings (devices["op:<id>"],
   *  like a device's): "drawn" (the default), "icon" (its devices as their own markers, as before 0.15.20) or
   *  "hidden" (Show on the plan … off). Drawn only in Live and Security. */
  _opShow(o, ov = this._overlay) {
    if (!["live", "security"].includes(ov)) return "icon";
    const d = this._dev(`op:${o.id}`);
    if (Array.isArray(d.hide_in) && d.hide_in.includes(ov)) return "hidden";
    return ((d.per || {})[ov] || {}).as === "icon" ? "icon" : "drawn";
  },

  /** OM-1: an opening as an item of the marker settings: its name, its devices, the one that leads (a shutter, then a
   *  door or window sensor, then a lock, then the rest). */
  _opItem(o) {
    const rank = (e) => (e.startsWith("cover.") ? 0 : e.startsWith("binary_sensor.") ? 1 : e.startsWith("lock.") ? 2 : 3);
    const ents = o.c.map((c) => c[0]).sort((p, q) => rank(p) - rank(q));
    return { id: `op:${o.id}`, op: o, opening: o, name: (o.dr && o.dr.dn) || o.id, main_entity: ents[0], entities: ents, area_id: o.a };
  },

  /** OM-1: the opening a device is drawn with in an overlay (drawn or hidden there; an "icon" one gives it back). */
  _opOfItem(item, ov = this._overlay, a = this._a) {
    if (item.op) return null;
    const es = new Set([item.main_entity, ...(item.entities || []), ...(item.allEntities || [])].filter(Boolean));
    return this._opList(a).find((o) => this._opShow(o, ov) !== "icon" && o.c.some((c) => es.has(c[0]))) || null;
  },

  /** OM-1: the tap or long press of an opening in this overlay: its own setting, else the one its devices' markers had
   *  (only what the user set: per overlay, then the device's), the shutter's first, then the sensor's, then the lock's;
   *  else none ("" = the default: the popup on a tap, Home Assistant's details on a long press). */
  _opAct(o, hold, ov = this._overlay, a = this._a) {
    const it = this._opItem(o), key = hold ? "hold" : "tap", own = this._per(it, ov)[key] || this._dev(it.id)[key];
    if (own) return { act: own, src: it };
    const items = this._items(a || {});
    for (const e of it.entities) {
      const di = items.find((x) => [x.main_entity, ...(x.entities || []), ...(x.allEntities || [])].includes(e));
      const act = di && (this._per(di, ov)[key] || this._dev(di.id)[key]);
      if (act) return { act, src: di, from: this._dev(di.id).name || di.name };
    }
    return { act: "", src: it };
  },

  /** OM-1: run an opening's tap or long press. */
  _opRun(id, hold) {
    const o = ((this._a && this._a.openings) || {})[id];
    if (!o) return;
    // NS-1 / FO-1: no device: the one it follows answers; else nothing to do
    if (!(o.c || []).length) return o.fo && o.fo !== id ? this._opRun(o.fo, hold) : undefined;
    this._pickNote(`op:${id}`);
    const { act, src } = this._opAct({ ...o, id }, hold), it = this._opItem({ ...o, id });
    const s = { type: "dev", item: src, ents: it.entities, eid: it.main_entity, key: null, kind: kindOf(it.main_entity, this._hass.states[it.main_entity]) };
    if (!act || act === "default") {
      if (hold) return this._moreInfo(it.main_entity);
      this._popup = { type: "opening", op: id, ents: it.entities.filter((e) => e.startsWith("cover.")) };
      return this._update(true);
    }
    if (act === "toggle") return this._toggle(s);
    if (act === "info" || act === "readings") return this._moreInfo(it.main_entity);
    return this._runAction(s, act, hold ? "hold_" : "");
  },

  /** LK-2 (John 12 Dec 03:00): the lock badge is the lock's own: a tap does what the lock's marker does (its details,
   *  to lock or unlock), not the opening's popup; a long press too. A touch area over the badge, on top of the line's. */
  _opLockHit(o, sp, L, T) {
    const at = opLockAt(sp, L, T), lk = o.c.find((c) => c[1] === "lock" && this._hass.states[c[0]]);
    if (!at || !lk) return "";
    const tip = `${entName(this._hass, lk[0])} · ${this._fmt(lk[0])}`;
    // 35: a 44 px touch area on screen, centred on the badge, at any zoom (.opfx)
    return `<g transform="translate(${at.cx.toFixed(1)} 0)"><g class="opfx"><circle class="ophit" data-oplk="${cesc(lk[0])}" cx="0" cy="0" r="${Math.max(22, at.R + 4).toFixed(1)}" fill="transparent" aria-label="${cesc(tip)}"/></g></g>`;
  },

  /** LK-2: run the lock's own tap or long press, as its marker would (its settings, else the card's for locks). */
  _opLockRun(eid, hold) {
    const it = this._items(this._a || {}).find((x) => [x.main_entity, ...(x.entities || []), ...(x.allEntities || [])].includes(eid)) || { id: `entity:${eid}`, name: entName(this._hass, eid), main_entity: eid, entities: [eid] };
    this._pickNote(it.id);
    const s = { type: "dev", item: it, ents: [eid], eid, key: null, kind: "lock" };
    return hold ? this._runHold(s) : this._runAction(s);
  },

  /** The entities of the drawn openings in this overlay: their markers and old bars step aside (the opening shows
   *  them; also when it is hidden there). OM-1: not when it shows as an icon. */
  _opEnts() {
    const a = this._a;
    if (!a) return new Set();
    if (this._opEA !== a || this._opEO !== this._overlay || this._opEC !== this._config) {
      this._opEA = a;
      this._opEO = this._overlay;
      this._opEC = this._config;
      this._opE = new Set(this._opList(a).filter((o) => this._opShow(o) !== "icon").flatMap((o) => o.c.map((c) => c[0])));
    }
    return this._opE;
  },

  /** Screen px per metre (O-5): the plan's measurement, else its doors (about 0.85 m each, the median), else its walls. */
  _opPxM(a, list, VW, VH, Tpx) {
    if (Number(a.real_width_m) > 0) return VW / Number(a.real_width_m);
    const ls = list.filter((o) => o.k === "door").map((o) => Math.hypot(((o.x2 - o.x1) / 100) * VW, ((o.y2 - o.y1) / 100) * VH) / 0.85).sort((p, q) => p - q);
    if (ls.length >= 2) return ls.length % 2 ? ls[ls.length >> 1] : (ls[ls.length / 2 - 1] + ls[ls.length / 2]) / 2;
    return Tpx / 0.3;
  },

  /** ST-1: the style this card draws doors and windows in (Card editor → Live, "Doors & windows show as"); a card without
   *  the setting shows Classic, so dashboards made before it look as they did. */
  _opStyle() {
    // ST-2 (John 12 Dec 03:47): set in Live; every other overlay follows Live unless it chooses its own (Security)
    const c = this._config || {}, own = (c[this._overlay] || {}).openings_as;
    return (own === "realistic" || own === "classic" ? own : (c.live || {}).openings_as) === "realistic" ? "realistic" : "classic";
  },

  _opsHtml(a) {
    if (!["live", "security"].includes(this._overlay) || !this._opList(a).some((o) => this._opShow(o) === "drawn")) return "";
    return `<svg class="ops" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${this._opsBody(a, performance.now())}</svg>`;
  },

  /** NL-1 (John 12 Dec 03:54): the boxes that cover the plan's own drawing of each door and window belong to the picture:
   *  drawn with it, under the evening darkening and the lamps' light, so they always match the floor and walls around. */
  _opsMaskHtml(a) {
    if (!["live", "security"].includes(this._overlay) || this._opStyle() === "classic" || !this._opList(a).some((o) => this._opShow(o) === "drawn")) return "";
    return `<svg class="opsm" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${this._opsBody(a, performance.now(), true)}</svg>`;
  },

  /** NL-1: the door boxes (floor-coloured) as plan polygons, so the evening darkening covers them as it covers the floor. */
  _opsNightShapes(a) {
    if (!["live", "security"].includes(this._overlay) || this._opStyle() === "classic") return [];
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    return this._opList(a).filter((o) => this._opShow(o) === "drawn" && o.k !== "window").map((o) => {
      const t = (Number(o.dr.wt) || 1.2) / 2, dx = o.x2 - o.x1, dy = (o.y2 - o.y1) / ratio, L = Math.hypot(dx, dy) || 1;
      const nx = (-dy / L) * t, ny = (dx / L) * t * ratio;
      return [[o.x1 + nx, o.y1 + ny], [o.x2 + nx, o.y2 + ny], [o.x2 - nx, o.y2 - ny], [o.x1 - nx, o.y1 - ny]];
    });
  },

  /** The drawn openings at time now. MV-1: a part that changed moves to its new state (opTween); while one moves, only
   *  this layer is drawn again on each frame, the rest of the card stays as it is. */
  _opsBody(a, now, maskOnly = false) {
    // OM-1; NS-1: Classic draws bars, and a bar without a sensor has nothing to show
    const list = this._opList(a).filter((o) => this._opShow(o) === "drawn" && (this._opStyle() !== "classic" || o.c.length || o.fo));
    if (!list.length) return "";
    const ratio = a.image_width && a.image_height ? a.image_width / a.image_height : 1.6;
    const VW = this._boxW || 900, VH = VW / ratio, mode = "auto", style = this._opStyle(), draw = OP_STYLES[style] || opDraw;
    const T0 = (o) => Math.max(4, ((Number(o.dr.wt) || 1.2) / 100) * VW);
    const pxM = this._opPxM(a, list, VW, VH, T0(list[0]));
    // red is for Security, as the card's own alert rule says (Card editor → Security); Live shows open in blue
    // AI-1: alerts in Security, and in the overlays the card adds under Security → Also show alerts in
    const sec = this._overlay === "security", alertHere = sec || ((this._config.security || {}).alert_in || []).includes(this._overlay);
    const alert = alertHere ? (eid) => this._openAlert(eid, null) : null;
    const tw = (this._opTw = this._opTw || {});
    this._covHs = this._covEst(); // CM-1
    let body = "", moving = false;
    for (const o of list) {
      const dr = o.dr, T = T0(o), dxp = ((o.x2 - o.x1) / 100) * VW, dyp = ((o.y2 - o.y1) / 100) * VH, L = Math.hypot(dxp, dyp) || 1, ang = (Math.atan2(dyp, dxp) * 180) / Math.PI;
      const tws = opTween(tw, o.id, this._opState(o, alert), now);
      moving = moving || tws.moving;
      const sp = {
        L, T, k: o.k, mo: dr.mo || o.mo, pn: o.pn, mt: o.k === "door" ? o.mt : undefined,
        // MS-1 (John 12 Dec 11:11): an opening without a device shows only what is in the wall; its shutter or covering is
        // kept (the Editor draws it) but not drawn on the dashboard
        sh: o.c.length ? o.sh || null : null, cv: o.c.length ? o.cv || null : null, into: dr.into || 1, h: o.h === 2 ? 2 : 1, sd: o.sd || 1, out: dr.out || -1, flip: !!dr.flip, lkLine: !!dr.lk,
        lock: o.c.some((c) => c[1] === "lock"), st: tws.st, pct: true, arrows: false, rot: ang, track: sec, mask: style === "classic" || !maskOnly ? null : opMask(mode, o.k, dr.fill ? { fill: dr.fill, cap: dr.cap } : null), sz: opSizes(pxM, T, !!dr.outer),
      };
      if (maskOnly) {
        body += `<g transform="translate(${(o.x1 * 10).toFixed(2)} ${(o.y1 * 10).toFixed(2)}) scale(${(1000 / VW).toFixed(5)} ${(1000 / VH).toFixed(5)}) rotate(${ang.toFixed(2)})">${opDraw({ ...sp, maskOnly: true })}</g>`;
        continue;
      }
      const label = this._opTip(o); // OB-7
      body += `<g class="opg" transform="translate(${(o.x1 * 10).toFixed(2)} ${(o.y1 * 10).toFixed(2)}) scale(${(1000 / VW).toFixed(5)} ${(1000 / VH).toFixed(5)}) rotate(${ang.toFixed(2)})">${draw(sp)}<line class="ophit" data-op="${cesc(o.id)}" x1="0" y1="0" x2="${L.toFixed(1)}" y2="0" stroke="transparent" stroke-width="${Math.max(18, T * 2).toFixed(1)}" style="stroke-width:max(calc(44px / var(--dfz, 1)), ${Math.max(18, T * 2).toFixed(1)}px)" stroke-linecap="round" aria-label="${cesc(label)}"/>${this._opLockHit(o, sp, L, T)}</g>`;
    }
    const covHs = this._covHs;
    this._covHs = null;
    // CM-1: an estimated move redraws this layer 8 times a second (not on every frame), and the open popup's frame with it
    if (this._covEsting && !maskOnly && !this._covT) {
      this._covT = setTimeout(() => {
        this._covT = 0;
        const svg = this.shadowRoot && this.shadowRoot.querySelector("svg.ops");
        if (svg && this._a && this._hass) svg.innerHTML = this._opsBody(this._a, performance.now());
      }, 125);
    }
    if (!maskOnly) this._covPop(covHs);
    if (moving && !maskOnly && !this._opRaf) {
      this._opRaf = requestAnimationFrame(() => {
        this._opRaf = 0;
        const svg = this.shadowRoot && this.shadowRoot.querySelector("svg.ops");
        if (svg && this._a && this._hass) svg.innerHTML = this._opsBody(this._a, performance.now());
      });
    }
    return body;
  },

  /** OB-7 (John 20:15-20:16): the hover text of an opening: its name and one short summary, as a marker shows name and
   *  state; every device is in the popup. "Nadias Room window · Closed · Shutters 0%, 0% · Locked". States in HA's own
   *  words (_fmt). */
  _opTip(o) {
    const sla = (o.dr && o.dr.sla) || {}, hs = this._hass.states, live = (e) => hs[e] && !["unavailable", "unknown"].includes(hs[e].state);
    const slot = (c) => sla[c[0]] || (c[1] === "lock" ? "l" : c[1] === "shutter" ? "s0" : "pw");
    const pos = (e) => { const p = hs[e].attributes.current_position; return Number.isFinite(Number(p)) ? `${Number(p)}%` : this._fmt(e); };
    const parts = [];
    const pc = o.c.filter((c) => slot(c)[0] === "p" && live(c[0]));
    if (pc.length) {
      const isOpen = (c) => (c[1] === "shutter" ? Number(hs[c[0]].attributes.current_position ?? (hs[c[0]].state === "closed" ? 0 : 100)) > 0 : ["on", "open"].includes(hs[c[0]].state));
      const open = pc.filter(isOpen), side = (c) => ({ p0: dfT("op.left"), p1: dfT("op.right") }[slot(c)]);
      if (!open.length) parts.push(this._fmt(pc[0][0]));
      else if (o.pn === 2 && open.length < pc.length && side(open[0])) parts.push(`${side(open[0])}: ${this._fmt(open[0][0])}`);
      else parts.push(this._fmt(open[0][0]));
    }
    const sh = o.c.filter((c) => c[1] === "shutter" && slot(c)[0] === "s" && live(c[0])), cv = o.c.filter((c) => c[1] === "shutter" && slot(c)[0] === "c" && live(c[0]));
    if (sh.length) parts.push(`${dfT(sh.length > 1 ? "mob.shutters" : "op.shutter")} ${sh.map((c) => pos(c[0])).join(", ")}`);
    if (cv.length) parts.push(`${dfT(`op.cv_${o.cv && o.cv.t === "curtain" ? "curtain" : "roller"}${cv.length > 1 ? "s" : ""}`)} ${cv.map((c) => pos(c[0])).join(", ")}`); // OH-1
    const lk = o.c.find((c) => c[1] === "lock" && live(c[0]));
    if (lk) parts.push(this._fmt(lk[0]));
    return [(o.dr && o.dr.dn) || "", ...parts].filter(Boolean).join(" · ");
  },

  /** C-6: what the drawn doors and windows mean, under the plan as the other legends. LG-1 (John 12 Dec 02:49): in
   *  Security only, and only when the viewer turns it on in Layers (off by default). */
  _opLegendHtml() {
    const ov = this._overlay;
    if (ov !== "security" || !this._layerOn(ov, "opleg", false) || !this._opList(this._a).some((o) => this._opShow(o) === "drawn")) return "";
    const sw = (c, t, extra = "") => `<span class="cl"><i style="background:${c}${extra}"></i>${t}</span>`;
    const hasSh = this._opList(this._a).some((o) => o.sh), hasLock = this._opList(this._a).some((o) => o.c.some((c) => c[1] === "lock"));
    return `<div class="heatleg opleg"><span class="ht">${dfT("op.leg")}</span>${sw(OPC.openE, dfT("op.leg_open"))}${ov === "security" ? sw(OPC.alert, dfT("op.leg_alert")) : ""}${ov === "security" && hasSh ? `<span class="cl"><i style="background:transparent;border:2px solid ${OPC.alert}"></i>${dfT("op.leg_mis")}</span>` : ""}${hasLock ? `<span class="cl"><ha-icon icon="mdi:lock-outline"></ha-icon>${dfT("op.leg_lock")}</span>` : ""}</div>`;
  },

  /** A cover's row in a popup: name, state and %, a slider when it has one, ↑ ■ ↓ (the covers popup's own row). */
  _covRow(e) {
    const st = this._hass.states[e];
    if (!st) return "";
    const f = Number(st.attributes.supported_features || 0);
    const pos = st.attributes.current_position;
    const slider = f & 4 && pos != null ? `<input type="range" min="0" max="100" step="5" value="${Number(pos)}" data-covpos="${cesc(e)}" aria-label="${dfT("cover.position")}">` : "";
    return `<div class="cov"><span class="nm">${cesc(entName(this._hass, e))}<small>${cesc(this._fmt(e))}${pos != null && Number.isFinite(Number(pos)) ? ` · ${Number(pos)}%` : ""}</small></span>${slider}<button data-cov="${cesc(e)}" data-cmd="open" aria-label="${dfT("cover.open")}"><ha-icon icon="mdi:arrow-up"></ha-icon></button><button data-cov="${cesc(e)}" data-cmd="stop" aria-label="${dfT("cover.stop")}"><ha-icon icon="mdi:stop"></ha-icon></button><button data-cov="${cesc(e)}" data-cmd="close" aria-label="${dfT("cover.close")}"><ha-icon icon="mdi:arrow-down"></ha-icon></button></div>`;
  },

  /** "All" for two or more covers (the covers popup's own row). */
  _covAll() {
    return `<div class="covall">${dfT("cover.all")}<button data-cov="__all" data-cmd="open" aria-label="${dfT("cover.open_all")}"><ha-icon icon="mdi:arrow-up"></ha-icon></button><button data-cov="__all" data-cmd="stop" aria-label="${dfT("cover.stop_all")}"><ha-icon icon="mdi:stop"></ha-icon></button><button data-cov="__all" data-cmd="close" aria-label="${dfT("cover.close_all")}"><ha-icon icon="mdi:arrow-down"></ha-icon></button></div>`;
  },

  /** PP-1 (John 12 Dec 03:04-03:13, mockup opening-popup-v2 agreed): the popup of a door or window. A headline of how it
   *  is now; its outside shutters side by side in one frame, each dragged on the shutter itself (moves with the real
   *  one), with its name, state, › to Home Assistant's own details and ↑ ■ ↓; "Control both" for two or more; a lock
   *  row; its sensors folded into one line (opening by itself when one is open). One shutter: full width; none: the
   *  headline and the sensors. Left / Right come from where the shutters were placed in the Editor. */
  _opPopHtml(p, close) {
    const a = this._a || {}, o = (a.openings || {})[p.op];
    if (!o) return "";
    const hs = this._covEst(), sla = (o.dr && o.dr.sla) || {}, name = (o.dr && o.dr.dn) || "", live = (e) => hs[e] && !["unavailable", "unknown"].includes(hs[e].state);
    const slot = (c) => sla[c[0]] || (c[1] === "lock" ? "l" : c[1] === "shutter" ? "s0" : "pw");
    const pos = (e) => { if (!e.startsWith("cover.")) return ["on", "open", "opening"].includes(hs[e].state) ? 100 : 0; const v = Number(hs[e].attributes.current_position); return Number.isFinite(v) ? v : ["closed", "closing"].includes(hs[e].state) ? 0 : 100; };
    // PP-2 (John 12 Dec 11:48): every device shows in the part it sits in, as the drawing does (S-1): a shutter's own
    // sensor is that shutter (open / closed, no buttons), not the door's; a motor of the door or window itself (a garage
    // door, a gate, an electric window) is in the frame as the opening, with its buttons
    const isCov = (e) => e.startsWith("cover."), there = o.c.filter((c) => hs[c[0]]);
    const isOpen = (e) => live(e) && ["on", "open", "opening"].includes(hs[e].state);
    const shCov = there.filter((c) => isCov(c[0]) && slot(c)[0] === "s");
    const shSen = there.filter((c) => !isCov(c[0]) && !c[0].startsWith("lock.") && slot(c)[0] === "s" && !shCov.some((x) => slot(x) === slot(c)));
    const own = there.filter((c) => isCov(c[0]) && slot(c)[0] === "p").map((c) => c[0]);
    const shs = [...shCov, ...shSen.filter((c, i, l) => l.findIndex((x) => slot(x) === slot(c)) === i)].sort((x, y) => slot(x).localeCompare(slot(y))).map((c) => c[0]);
    const locks = there.filter((c) => c[0].startsWith("lock.")).map((c) => c[0]);
    const sens = there.filter((c) => !isCov(c[0]) && !c[0].startsWith("lock.") && slot(c)[0] !== "s").map((c) => c[0]);
    // SM-1 (John 15 Dec 11:09-11:14): a shutter with a motor and its own sensor: both are reported. When the sensor
    // says open while the motor says closed (the plan draws it red), the popup says so: under the headline, on the
    // shutter's row, and in the sensors' list, which counts the shutter's sensor too
    const shSenM = there.filter((c) => !isCov(c[0]) && !c[0].startsWith("lock.") && slot(c)[0] === "s" && shCov.some((x) => slot(x) === slot(c)));
    const misOf = (e) => { const m = shCov.find((c) => c[0] === e); return !!m && live(e) && pos(e) < 1 && shSenM.some((c) => slot(c) === slot(m) && isOpen(c[0])); };
    const misAny = shCov.some((c) => misOf(c[0]));
    const nOpen = sens.filter(isOpen).length;
    // OH-1 (John 15 Dec 16:33-16:37): next to the title the door or window itself: its own sensors (one open is open),
    // its lock, or a gate's or garage's own motor. The line under it: the shutter, then the curtain or roller inside, each
    // by its name (as the Editor names it), no "Inside"
    // the sensors in a few words, for the folded list: one is "Window closed" / "Door open"; several "All closed" / "1 of 3 open"
    const dk = o.k === "door" || o.k === "gate" || o.k === "garage";
    const sumS = () => (sens.length === 1 ? dfT(dk ? (nOpen ? "op.d_open" : "op.d_closed") : nOpen ? "op.w_open" : "op.w_closed") : nOpen ? dfT("op.s_n_open", { n: nOpen, m: sens.length }) : dfT("op.s_all_closed"));
    const closedW = nOpen ? dfT("op.h_open") : dfT("op.h_closed");
    let tst = "", tOn = nOpen > 0, shL = "";
    if (own.length) {
      tst = this._fmt(own[0]) + (live(own[0]) && pos(own[0]) > 0 && pos(own[0]) < 100 ? ` · ${pos(own[0])}%` : "");
      tOn = live(own[0]) && pos(own[0]) > 0;
    } else if (locks.length) {
      const lk = hs[locks[0]].state;
      // F-3: while locking, unlocking, jammed…: Home Assistant's own word for it, not yet "locked" / "unlocked"
      if (lk !== "locked" && lk !== "unlocked") tst = sens.length ? `${closedW} · ${this._fmt(locks[0])}` : this._fmt(locks[0]);
      else tst = sens.length ? dfT(lk === "locked" ? "op.h_x_locked" : "op.h_x_unlocked", { s: closedW }) : dfT(lk === "locked" ? "op.h_locked" : "op.h_unlocked");
    } else if (sens.length) tst = closedW;
    // open / closed / partly open of a set of covers, as one key family (the shutters "op.h_sh", a curtain "op.h_cv"…)
    const coverW = (list, k1, kn) => {
      const ps = list.filter(live).map(pos), k = list.length === 1 ? k1 : kn;
      return dfT(`${k}_${ps.length && ps.every((v) => v <= 0) ? "closed" : ps.length && ps.every((v) => v >= 100) ? "open" : "part"}`);
    };
    if (shs.length) shL = coverW(shs, "op.h_sh", "op.h_shs");
    const room = ((a.areas || {})[o.a] || {}).name || "";
    // the shutters in one frame
    // FM-1 (John 12 Dec 16:16): a frame only for what can be moved (a motor); a shutter with only its contact keeps its state
    // in the headline and in the sensors line
    const shM = shs.filter(isCov), shC = shs.filter((e) => !isCov(e));
    const fr = shM.length ? shM : own;
    const side = (i) => (!shM.length ? entName(this._hass, own[i]) : shM.length === 2 ? dfT(i ? "op.sh_right" : "op.sh_left") : dfT("op.sh_one"));
    // SL-1 (John 14 Dec 23:24): a sliding shutter moves sideways in the frame, as the curtains do, to the side it slides
    // to on the plan: one to the Editor's slide side, two each to its own side. Hinged ones stay as they are.
    // SD-1 (John 15 Dec 17:19): a sliding door or gate with its own motor (no shutter) slides in the frame too
    const slide = shM.length ? !!(o.sh && o.sh.t === "sliding") : own.length > 0 && ((o.dr && o.dr.mo) || o.mo) === "sliding";
    // TW-1 (John 15 Dec 17:12-17:19): two in one frame (shutters, or curtains / rollers inside): each one that can go to
    // a position is moved by dragging it, and only "Control both" has buttons (without its label when it is the only
    // row). One that knows only open / close / stop keeps its own buttons.
    const canPos = (e) => isCov(e) && live(e) && !!(Number(hs[e].attributes.supported_features || 0) & 4);
    const ownB = (list, e) => isCov(e) && !(list.filter(isCov).length > 1 && canPos(e));
    const park = (i) => (fr.length === 2 ? (i ? "r" : "l") : o.sd === 2 ? "r" : "l");
    const shB = (i) => (slide ? (park(i) === "l" ? ["mdi:arrow-left", "mdi:stop", "mdi:arrow-right"] : ["mdi:arrow-right", "mdi:stop", "mdi:arrow-left"]) : ["mdi:arrow-up", "mdi:stop", "mdi:arrow-down"]);
    const hzPart = (e, v, sd, rng, cls) => {
      const z = this._hzAt(cls === "cvc", sd === "r", v), pl = z.side;
      return `<div class="ophalf hz ${cls} ${sd}" data-shv="${cesc(e)}">${cls === "cvc" ? `<div class="oprod"></div>` : ""}<div class="opsl" style="width:${z.w}%"></div>${cls !== "cvc" && v > 0 && v < 100 ? `<div class="opedge" style="${pl}:${z.w}%"></div>` : ""}${rng ? `<div class="ophd" style="${pl}:${z.hd}%"><ha-icon icon="mdi:unfold-more-vertical"></ha-icon></div>${rng.replace('class="shrng"', `class="shrng h" style="direction:${sd === "l" ? "rtl" : "ltr"}"`)}` : ""}</div>`;
    };
    const frame = fr.length ? `<div class="opfr">${fr.map((e, i) => {
      const v = live(e) ? pos(e) : 100, f = Number(hs[e].attributes.supported_features || 0);
      const rng = f & 4 && live(e) ? `<input type="range" class="shrng" min="0" max="100" step="1" value="${v}" data-covpos="${cesc(e)}" aria-label="${cesc(entName(this._hass, e))}">` : "";
      if (slide) return hzPart(e, v, park(i), rng, "sls");
      return `<div class="ophalf" data-shv="${cesc(e)}"><div class="opsl" style="height:${100 - v}%"></div>${v > 0 && v < 100 ? `<div class="opedge" style="top:${100 - v}%"></div>` : ""}${rng ? `<div class="ophd" style="top:${Math.min(100 - v, 88)}%"><ha-icon icon="mdi:unfold-more-horizontal"></ha-icon></div>${rng}` : ""}</div>`;
    }).join("")}</div><div class="opshs">${fr.map((e, i) => `<div class="opsh"><button class="opshn" data-mi="${cesc(e)}"><span>${cesc(side(i))}<small class="${live(e) && pos(e) > 0 ? "on" : ""}">${cesc(this._fmt(e))}${live(e) && isCov(e) && hs[e].attributes.current_position != null ? ` · ${pos(e)}%` : ""}${misOf(e) ? ` · <span class="mis">${dfT("op.sens_open")}</span>` : ""}</small></span><ha-icon icon="mdi:chevron-right"></ha-icon></button>${!ownB(fr, e) ? "" : `<div class="opsb">${shB(i).map((ic, k) => `<button data-cov="${cesc(e)}" data-cmd="${["open", "stop", "close"][k]}" aria-label="${dfT(["cover.open", "cover.stop", "cover.close"][k])}"><ha-icon icon="${ic}"></ha-icon></button>`).join("")}</div>`}</div>`).join("")}</div>` : "";
    p.ents = fr.filter(isCov); // "Control both" moves the frame's own (not a curtain inside)
    // "Control both": one row for two or more of the same frame (the shutters, or the curtains / blinds inside: CB-1)
    const bothH = (key, ic, list) => `${list.some((e) => ownB(list, e)) ? `<div class="oplbl">${dfT("op.both")}</div>` : ""}<div class="opboth">${["open", "stop", "close"].map((c, k) => `<button data-cov="${key}" data-cmd="${c}"><ha-icon icon="${ic[k]}"></ha-icon>${dfT(`cover.${c}`)}</button>`).join("")}</div>`;
    const both = fr.filter(isCov).length > 1 ? bothH("__all", slide ? ["mdi:arrow-expand-horizontal", "mdi:stop", "mdi:arrow-collapse-horizontal"] : ["mdi:arrow-up", "mdi:stop", "mdi:arrow-down"], fr) : "";
    const lockH = locks.map((e) => { const L = hs[e].state === "locked"; return `<div class="oplk2"><ha-icon class="${L ? "lkon" : "lkoff"}" icon="${L ? "mdi:lock" : "mdi:lock-open-variant"}"></ha-icon><button class="opln" data-mi="${cesc(e)}">${cesc(entName(this._hass, e))}<small>${cesc(this._fmt(e))}</small></button><button class="oplb" data-lockcmd="${L ? "unlock" : "lock"}" data-e="${cesc(e)}">${dfT(L ? "op.unlock" : "op.lock")}</button></div>`; }).join("");
    // IC-1 (John 12 Dec 16:00): a curtain or roller blind inside gets a frame as the shutters do. A roller blind comes
    // down from the top (light filtering: the window shows through; blackout: solid); a curtain gathers to its side (two:
    // each to its own side), its folds moving with it. Drag on it, or › / buttons as the shutters
    const cvt = (o.cv && o.cv.t) || "roller", dark = !!(o.cv && o.cv.lt === "dark");
    const insS = there.filter((c) => isCov(c[0]) && slot(c)[0] === "c").sort((x, y) => slot(x).localeCompare(slot(y))).map((c) => c[0]);
    const curt = cvt === "curtain";
    const cvN = dfT(`op.cv_${curt ? "curtain" : "roller"}${insS.length > 1 ? "s" : ""}`); // OH-1: "Curtains", "Roller"…
    const inPart = (e, i) => {
      const v = live(e) ? pos(e) : 100, f = Number(hs[e].attributes.supported_features || 0), can = f & 4 && live(e);
      const rng = can ? `<input type="range" class="shrng" min="0" max="100" step="1" value="${v}" data-covpos="${cesc(e)}" aria-label="${cesc(entName(this._hass, e))}">` : "";
      if (curt) return hzPart(e, v, insS.length === 2 && i === 1 ? "r" : "l", rng, "cvc");
      return `<div class="ophalf cvr" data-shv="${cesc(e)}"><div class="opsl" style="height:${100 - v}%"></div><div class="opedge" style="top:${100 - v}%"></div>${rng ? `<div class="ophd" style="top:${Math.min(100 - v, 88)}%"><ha-icon icon="mdi:unfold-more-horizontal"></ha-icon></div>${rng}` : ""}</div>`;
    };
    // CB-1 (John 12 Dec 17:21): two curtains or blinds inside get "Control both" too, as two shutters do
    p.entsIn = insS;
    const bothIn = insS.length > 1 ? bothH("__in", curt ? ["mdi:curtains", "mdi:stop", "mdi:curtains-closed"] : ["mdi:arrow-up", "mdi:stop", "mdi:arrow-down"], insS) : "";
    const ib = (e) => (curt ? ["mdi:curtains", "mdi:stop", "mdi:curtains-closed"] : ["mdi:arrow-up", "mdi:stop", "mdi:arrow-down"]).map((ic, k) => `<button data-cov="${cesc(e)}" data-cmd="${["open", "stop", "close"][k]}" aria-label="${dfT(["cover.open", "cover.stop", "cover.close"][k])}"><ha-icon icon="${ic}"></ha-icon></button>`).join("");
    const inside = insS.length ? `${fr.length ? "" : `<div class="oplbl">${cesc(cvN)}</div>`}<div class="opfr opin${dark ? " dark" : ""}">${insS.map(inPart).join("")}</div><div class="opshs">${insS.map((e) => `<div class="opsh"><button class="opshn" data-mi="${cesc(e)}"><span>${cesc(entName(this._hass, e))}<small class="${live(e) && pos(e) > 0 ? "on" : ""}">${cesc(this._fmt(e))}${live(e) && hs[e].attributes.current_position != null ? ` · ${pos(e)}%` : ""}</small></span><ha-icon icon="mdi:chevron-right"></ha-icon></button>${ownB(insS, e) ? `<div class="opsb">${ib(e)}</div>` : ""}</div>`).join("")}</div>${bothIn}` : "";
    // the sensors, folded into one line; open by itself when one is open (or with no shutter and no lock)
    const sensAll = [...sens, ...shC, ...shSenM.map((c) => c[0])]; // FM-1: a shutter's own contact is listed with the sensors (SM-1: also next to its motor)
    const fOpen = sensAll.filter(isOpen).length, misE = new Set(shSenM.filter((c) => shCov.some((m) => slot(m) === slot(c) && misOf(m[0]))).map((c) => c[0]));
    const fold = (this._opFold = this._opFold || {}), opened = (!fr.length && !locks.length && !insS.length) || fold[p.op] === true; // OH-1: folded, the state is by the title
    const rows = sensAll.map((e) => `<button class="opsr" data-mi="${cesc(e)}"><ha-icon class="${misE.has(e) ? "mis" : isOpen(e) ? "on" : "ok"}" icon="${isOpen(e) ? "mdi:circle-medium" : "mdi:check"}"></ha-icon><span>${cesc(entName(this._hass, e))}</span><small class="${isOpen(e) ? "on" : ""}">${cesc(this._fmt(e))}</small></button>`).join("");
    const sensH = sensAll.length ? (fr.length || locks.length || insS.length ? `<details class="opsens" data-opfold="${cesc(p.op)}"${opened ? " open" : ""}><summary><span class="opsi"><ha-icon icon="${dk ? "mdi:door" : "mdi:window-closed-variant"}"></ha-icon></span><span>${dfT(dk ? "op.sens_d" : "op.sens")}<small>${sensAll.length === sens.length ? (!sens.length ? "" : sens.length === 1 ? sumS() : dfT("op.sens_n", { n: sens.length, s: sumS() })) : dfT("op.sens_n", { n: sensAll.length, s: fOpen ? dfT("op.s_n_open", { n: fOpen, m: sensAll.length }) : dfT("op.s_all_closed") })}</small></span><ha-icon class="ch" icon="mdi:chevron-down"></ha-icon></summary>${rows}</details>` : `<div class="opsens">${rows}</div>`) : "";
    // FM-1: a shutter (or the door's own motor) and a curtain or roller inside: one frame at a time, switched above it;
    // the choice is kept per door or window, the shutter first; the line under the headline names the inside's state
    const outH = `${frame}${both}`, two = !!(fr.length && insS.length);
    const tab = two ? ((this._opTab = this._opTab || {})[p.op] || "out") : fr.length ? "out" : "in";
    const cvL = insS.length ? coverW(insS, curt ? "op.h_cv" : "op.h_rl", curt ? "op.h_cvs" : "op.h_rls") : "";
    const tabs = two ? `<div class="optabs" role="tablist"><button role="tab" class="${tab === "out" ? "on" : ""}" data-optab="out" data-op="${cesc(p.op)}">${shM.length ? dfT("op.shutter") : cesc(entName(this._hass, own[0]))}</button><button role="tab" class="${tab === "in" ? "on" : ""}" data-optab="in" data-op="${cesc(p.op)}">${cesc(cvN)}</button></div>` : "";
    // OH-1: the second line: the shutter in bold, then its sensor's warning (SM-1) and the curtain or roller inside
    const r2 = [shL, cvL].filter(Boolean), rest = r2.slice(1).map(cesc).join(" · ");
    const misH = misAny ? `<span class="mis"><ha-icon icon="mdi:circle-medium"></ha-icon>${dfT("op.sh_sens_open")}</span>` : "";
    const head2 = r2.length ? `<div class="opheadl"><b>${cesc(r2[0])}</b>${misH || rest ? `<small>${misH}${misH && rest ? " · " : ""}${rest}</small>` : ""}</div>` : "";
    const mid = two ? `${tabs}${tab === "out" ? outH : inside}` : `${outH}${inside}`;
    return `<div class="pop"><div class="popin oppop${this._ns && this._ns.f >= 0.5 && (this._night().overlays || []).includes(this._overlay) ? " nt" : ""}" role="dialog" aria-label="${cesc(name)}"><div class="ophead"><span>${room ? `<small>${cesc(room)}</small>` : ""}<span class="opttl"><b>${cesc(name)}</b>${tst ? `<em class="opst${tOn ? " on" : ""}">${cesc(tst)}</em>` : ""}</span></span>${close}</div>${head2}${mid}${lockH}${sensH}</div></div>`;
  },

});
