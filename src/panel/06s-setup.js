// ------------------------------------------------------------------ setting up an opening (0.15.21, S-1)
/* claude/DESIGN-DF-OPENING-SETUP-V2.md (John 11 Dec 15:45-15:56). An opening is set up in one place: "What it is" and
 * its devices sorted into groups, the door or window itself (p), a shutter outside (s), a curtain or roller inside (c,
 * O-21), the lock (l). The same component in an opened suggestion (before Assign: a draft in s.dwDraft) and in the
 * opening's card (its assigned devices). Devices are sorted by dragging, or ↑ / ↓; DF sorts first what it can. In a
 * group with two parts the top row is Left, the bottom one Right (seen from the room); Swap turns them. The shape
 * follows the devices: two in the door or window make it double, a shutter or inside group with devices exists. */
const OP_INSIDE = /curtain|κουρτ|fyrtur|kadrilj|praktlysing|tredansen|roller ?shade|blind ?tilt|blackout|curtainmo/i;
const OP_GROUPS = ["p", "s", "c", "l"];

Object.assign(DeviceFloorplanPanel.prototype, {
  _dwClassOf(eid) {
    const st = this._hass && this._hass.states[eid];
    return (st && st.attributes.device_class) || "";
  },

  /** The group a device most likely belongs to (O-21 recognition: HA's device class, then DF's device words and model,
   *  then the name). Names only order the proposal: the user sees it and drags what is wrong. */
  _dwGroupOf(o, eid, role, key) {
    if (role === "lock") return "l";
    const dc = this._dwClassOf(eid), row = this._dwRow(key), d = row && (row.d || row.of);
    const words = `${row ? row.name : ""} ${eid} ${d ? `${d.model || ""} ${d.manufacturer || ""}` : ""}`;
    if (role === "shutter") {
      if (["curtain", "blind", "shade"].includes(dc)) return "c";
      if (["shutter", "awning"].includes(dc)) return "s";
      if (["garage", "door", "gate", "window"].includes(dc) || o.k === "garage" || o.k === "gate") return "p";
      return OP_INSIDE.test(words) ? "c" : "s";
    }
    return OP_SHUT.test(words) ? "s" : "p";
  },

  /** What a device is, in the rows: its own word (a motor by what it moves). */
  _dwRoleW(eid, role, g) {
    if (role === "lock") return DW_ROLE.lock;
    if (role !== "shutter") return DW_ROLE.state;
    const dc = this._dwClassOf(eid);
    return g === "c" || ["curtain", "blind", "shade"].includes(dc) ? (dc === "curtain" ? "Curtain motor" : "Motor") : g === "p" ? "Motor" : DW_ROLE.shutter;
  },

  /** The places of each group: one, or Left and Right. */
  _dwPlaces(o) {
    return { p: o.pn === 2 ? ["p0", "p1"] : ["pw"], s: o.sh && o.sh.n === 2 ? ["s0", "s1"] : ["s0"], c: o.cv && o.cv.n === 2 ? ["c0", "c1"] : ["c0"], l: ["l"] };
  },

  /** Where a device goes in a group: Left / Right from its name, then from where the user placed it, then the first
   *  place without a device of its kind (a motor and a contact can share a shutter). */
  _dwPlaceIn(o, g, x, taken) {
    const pl = this._dwPlaces(o)[g];
    if (pl.length === 1) return pl[0];
    const nm = `${(this._dwRow(x.key) || {}).name || ""} ${x.eid}`, same0 = (r) => (r === "shutter") === (x.role === "shutter");
    const pick = (p) => (taken.some((t) => t.slot === p && same0(t.role)) ? pl.find((q) => q !== p && !taken.some((t) => t.slot === q && same0(t.role))) || p : p);
    if (OP_RR.test(nm) && !OP_LR.test(nm)) return pick(pl[1]);
    if (OP_LR.test(nm) && !OP_RR.test(nm)) return pick(pl[0]);
    const pos = this.work.positions[x.key];
    if (g === "p" && pos && !pos.approx) {
      const R = this._ratio(), vx = (o.x2 - o.x1) * R, vy = o.y2 - o.y1, L2 = vx * vx + vy * vy || 1;
      const t = ((pos.x - o.x1) * R * vx + (pos.y - o.y1) * vy) / L2;
      return pick((t < 0.5) !== this._dwSideOf(o, o.a) < 0 ? pl[0] : pl[1]);
    }
    const same = (r) => (r === "shutter") === (x.role === "shutter"), free = (p) => !taken.some((t) => t.slot === p && same(t.role));
    return pl.find(free) || pl[0];
  },

  /** The place of every assigned device (o.sl when it fits, else DF's proposal). */
  _dwSlots(o) {
    const out = {}, sl = o.sl || {}, pl = this._dwPlaces(o), taken = [];
    const fits = (v, role) => (role === "lock" ? v === "l" : v !== "l" && OP_GROUPS.some((g) => pl[g].includes(v)) && (v[0] !== "c" || !!o.cv) && (v[0] !== "s" || !!o.sh || role === "shutter"));
    for (const [eid, role] of o.c || []) {
      out[eid] = sl[eid] && fits(sl[eid], role) ? sl[eid] : null;
      if (out[eid]) taken.push({ slot: out[eid], role });
    }
    for (const [eid, role, key] of o.c || []) {
      if (out[eid]) continue;
      let g = this._dwGroupOf(o, eid, role, key);
      if (g === "c" && !o.cv) g = o.sh || role === "shutter" ? "s" : "p";
      if (g === "s" && !o.sh && role !== "shutter") g = "p";
      out[eid] = this._dwPlaceIn(o, g, { eid, role, key }, taken);
      taken.push({ slot: out[eid], role });
    }
    return out;
  },

  /** The shape follows the devices (inside _change): two or more in the door or window make it double (when its
   *  movement has a double); a shutter or an inside covering exists while its group has devices, one per motor (else
   *  per contact), at most two. Devices whose place no longer exists move into the group's places. items:
   *  [{ eid, role, key, slot }] (slot null = not sorted); their slots are updated. */
  _dwFollow(o, items) {
    const inG = (g) => items.filter((x) => x.slot && x.slot[0] === g);
    const P = inG("p");
    if (P.length >= 2 && o.pn !== 2 && (OP_MOVES[o.k] || []).some((m) => m[0] === this._dwMove(o) && m[1] === 2)) Object.assign(o, { mo: this._dwMove(o), pn: 2 });
    const cnt = (xs) => Math.min(2, Math.max(1, xs.filter((x) => x.role === "shutter").length || xs.length));
    const S = inG("s");
    if (S.length) o.sh = { t: (o.sh && o.sh.t) || "roller", n: cnt(S) };
    else if (!(o.sh && o.sh.man)) delete o.sh; // MS-1: a shutter without a device stays (a device takes it over)
    const C = inG("c");
    if (C.length) {
      const curt = C.some((x) => this._dwClassOf(x.eid) === "curtain" || /curtain|κουρτ/i.test(`${(this._dwRow(x.key) || {}).name || ""} ${x.eid}`));
      o.cv = { t: (o.cv && o.cv.t) || (curt ? "curtain" : "roller"), n: cnt(C), lt: (o.cv && o.cv.lt) || "light" };
    } else if (!(o.cv && o.cv.man)) delete o.cv;
    // keep a device's place while it exists; a second one of the same kind on a place of a two-part group moves over
    const pl = this._dwPlaces(o), taken = [];
    for (const x of items) {
      if (!x.slot) continue;
      const ps = pl[x.slot[0]], dup = ps && ps.length === 2 && taken.some((t) => t.slot === x.slot && (t.role === "shutter") === (x.role === "shutter"));
      if (!(ps && ps.includes(x.slot)) || dup) x.slot = this._dwPlaceIn(o, x.slot[0], x, taken);
      taken.push({ slot: x.slot, role: x.role });
    }
    return items;
  },

  /** The devices of an opening in the editor: assigned ones (its card), or the draft of an opened suggestion. */
  _dwItems(o) {
    const dr = this.s.dwDraft;
    if (dr && dr.op === o.id) return Object.entries(dr.at).map(([key, slot]) => ({ key, slot, ...(this._dwRow(key) || { ent: {} }).ent }));
    const sl = this._dwSlots(o);
    return (o.c || []).map(([eid, role, key]) => ({ eid, role, key, slot: sl[eid] }));
  },

  /** Writes items back: to the draft, or to the opening's places. Inside _change. */
  _dwPut(o, items, id) {
    const dr = this.s.dwDraft;
    if (dr && dr.op === id) {
      dr.at = Object.fromEntries(items.map((x) => [x.key, x.slot || null]));
      return;
    }
    o.sl = Object.fromEntries(items.map((x) => [x.eid, x.slot]));
    this._dwSync(id);
  },

  /** Opens a suggestion (one at a time): a draft of the opening (its "What it is" and shape) and of its devices
   *  sorted by DF; nothing is stored before Assign. The plan goes to its room (D-35) and draws the draft. A second
   *  click closes it. */
  _dwSugOpen(opId, quiet) {
    const s = this.s;
    if (!quiet && s.dwDraft && s.dwDraft.op0 === opId) {
      s.dwDraft = null;
      this._render();
      return;
    }
    s.dwDraft = null;
    const op = this._dwGet(opId);
    if (!op) return;
    const keys = [...new Set(this._dwSugg().filter((g) => g.op.id === opId).flatMap((g) => g.keys))];
    const o = JSON.parse(JSON.stringify(op)), items = [];
    if (o.k === "passage") o.k = "door"; // D-20
    this._dwFill(o);
    for (const key of keys) {
      const ent = (this._dwRow(key) || {}).ent || this._dwEnt(key);
      if (ent) items.push({ key, eid: ent.eid, role: ent.role, slot: { p: "pw", s: "s0", c: "c0", l: "l" }[this._dwGroupOf(o, ent.eid, ent.role, key)] });
    }
    // MG-1 (rule 30, NOTE-DF-OLD-BARS-MAPPING): from the user's own bars, what they said there is kept: a contact
    // combined with a shutter's bar, or set "as" a shutter, sits in the Shutter group; Roller / Sliding sets its type
    const P = this.work.positions, bar = op.id.startsWith("u:");
    if (bar) for (const x of items) if (x.role === "state" && ((P[x.key] || {}).opening || {}).merge || (x.role === "state" && (P[x.key] || {}).as === "shutter")) x.slot = "s0";
    // DF's proposal: each into its likely group; the shape follows, then the places within the groups
    this._dwFollow(o, items);
    const roll = bar && keys.map((k) => ((P[k] || {}).opening || {}).roll).find(Boolean);
    if (roll && o.sh) o.sh.t = roll === "roller" ? "roller" : "sliding";
    s.dwDraft = { op: opId, op0: opId, o, at: Object.fromEntries(items.map((x) => [x.key, x.slot])) };
    if (quiet) return;
    this._dwZoomRoom(op);
    this._render();
  },

  /** D-35: the plan centres on the room of a suggestion and fits it (its opening too). */
  _dwZoomRoom(o) {
    const room = [o.a, o.b].find((r) => r && r !== "out"), sh = room && this.work.shapes && this.work.shapes[room];
    const pts = (sh && (dfFlatShape(sh, this._ratio()) || [])) || [];
    const xs = [o.x1, o.x2, ...pts.map((p) => p[0])], ys = [o.y1, o.y2, ...pts.map((p) => p[1])];
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const nz = clamp(Math.min(100 / Math.max(w * 1.25, 1), 100 / Math.max(h * 1.25, 1)), 1, 4);
    this._centerOn((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, nz);
  },

  /** Moves a device to a group ("p", "s", "c", "l", "" = not sorted) or one group up / down: in the draft of an
   *  opened suggestion, or on an opening's assigned devices (undoable). */
  _dwMv(opId, key, to) {
    const dr = this.s.dwDraft, draft = dr && dr.op === opId;
    const run = (o) => {
      const items = this._dwItems({ ...o, id: opId }), x = items.find((q) => q.key === key);
      if (!x) return;
      const seq = this._dwSeq({ ...o, id: opId }, items, x);
      if (to === "up" || to === "down") to = seq[clamp(seq.indexOf(x.slot ? x.slot[0] : "") + (to === "up" ? -1 : 1), 0, seq.length - 1)];
      if (!seq.includes(to)) return;
      x.slot = to ? this._dwPlaceIn(o, to, x, items.filter((q) => q !== x && q.slot).map((q) => ({ slot: q.slot, role: q.role }))) : null;
      this._dwFollow(o, items);
      this._dwPut(o, items, opId);
    };
    if (draft) {
      run(dr.o);
      this._render();
    } else this._change(() => this._dwStore()[opId] && run(this._dwStore()[opId]));
  },

  /** The groups a device can go to, in order (a lock only its own; "" = not sorted, in an opened suggestion). */
  _dwSeq(o, items, x) {
    if (x.role === "lock") return ["l"];
    const draft = this.s.dwDraft && this.s.dwDraft.op === o.id;
    return ["p", "s", ...(this._dwShowC(o, items) ? ["c"] : []), ...(draft ? [""] : [])];
  },

  _dwShowC(o, items) {
    return !!o.cv || items.some((x) => x.role === "shutter");
  },

  /** Swap: Left and Right of a group trade places. */
  _dwSwapG(opId, g) {
    const dr = this.s.dwDraft, run = (o) => {
      const items = this._dwItems({ ...o, id: opId }), a = `${g}0`, b = `${g}1`;
      for (const x of items) if (x.slot === a) x.slot = b; else if (x.slot === b) x.slot = a;
      this._dwPut(o, items, opId);
    };
    if (dr && dr.op === opId) {
      run(dr.o);
      this._render();
    } else this._change(() => this._dwStore()[opId] && run(this._dwStore()[opId]));
  },

  /** Assign in an opened suggestion: the sorted devices are assigned to their places and "What it is" as shown is
   *  confirmed (the opening is drawn, ✓). Devices left unsorted are not assigned. */
  _dwSugAssign() {
    const s = this.s, dr = s.dwDraft;
    if (!dr) return null;
    const keys = Object.keys(dr.at).filter((k) => dr.at[k]);
    if (!keys.length) return null;
    let id = null;
    this._change(() => {
      id = this._dwKeep(dr.op);
      const o = id && this._dwStore()[id];
      if (!o) return;
      for (const f of ["k", "mo", "pn", "mt", "sw", "sd", "sh", "cv"]) {
        if (dr.o[f] !== undefined) o[f] = JSON.parse(JSON.stringify(dr.o[f]));
        else delete o[f];
      }
      o.kc = 2; // what it is, as shown, is confirmed (before assigning: a kind read from the devices doesn't replace it)
      // MG-1: an old bar's opening moved before Upgrade keeps where the user put it; its rooms are worked out again
      if (dr.mv) Object.assign(o, { x1: dr.o.x1, y1: dr.o.y1, x2: dr.o.x2, y2: dr.o.y2, mv: 1 }, this._dwRooms(dr.o, this._dwDevRoom(dr.o)));
      this._dwConnect(id, keys);
      const eids = Object.fromEntries(keys.map((k) => [((this._dwRow(k) || {}).ent || this._dwEnt(k) || {}).eid, dr.at[k]]));
      o.sl = { ...(o.sl || {}), ...eids };
      this._dwFill(o);
      this._dwSync(id);
    });
    s.dwDraft = null;
    return id ? [id, keys] : null;
  },

  /** The groups of an opening (S-1): its devices in their places, each row draggable, ↑ / ↓ to the next group. */
  _dwGroupsHtml(o, items, mode) {
    const pl = this._dwPlaces(o), kindT = ((this._dwKnown(o) || mode === "sug") && (DW_KINDS.find((x) => x[0] === o.k) || [])[1]) || "Door or window";
    const chip = (f, v, on, l) => `<button class="${on ? "on" : ""}" data-act="dwset" data-f="${f}" data-v="${v}">${l}</button>`;
    const gs = [["p", kindT, this._dwIcon(o)], ["s", "Shutter", "mdi:window-shutter"]];
    if (this._dwShowC(o, items)) gs.push(["c", "Inside", "mdi:curtains"]);
    if (items.some((x) => x.role === "lock")) gs.push(["l", "Lock", "mdi:lock-outline"]);
    const row = (x, two) => {
      const r = this._dwRow(x.key), nm0 = r ? r.name : x.eid, seq = this._dwSeq(o, items, x), i = seq.indexOf(x.slot ? x.slot[0] : "");
      const fl = this.s.dwFlash && this.s.dwFlash.op === o.id && this.s.dwFlash.keys.includes(x.key) ? "dwfl" : "";
      const pos = this.work.positions[x.key], where = mode === "card" ? (pos ? (pos.approx ? " · approximate place" : "") : " · not placed") : "";
      // RW-1 (John 12 Dec 03:14-03:16, his mockup): the second line says only its part, in plain words ("Left panel",
      // "Left shutter"); the group's own name above already says what it is
      const g = x.slot ? x.slot[0] : "", L = x.slot && x.slot[1] === "1" ? "Right" : "Left", rw = this._dwRoleW(x.eid, x.role, g);
      const part = g === "p" ? (x.role === "shutter" ? `${rw}${two ? `, ${L.toLowerCase()} panel` : ""}` : two ? `${L} panel` : rw) : g === "s" ? (x.role === "shutter" ? (two ? `${L} shutter` : "Shutter") : `Contact, ${two ? `${L.toLowerCase()} shutter` : "shutter"}`) : g === "c" ? (two ? `${rw}, ${L.toLowerCase()}` : rw) : rw;
      // only the moves it can make, each saying where it goes
      const gName = (k) => (gs.find((q) => q[0] === k) || [])[1];
      const mvB = (to, v, ic) => `<button class="small dwarr" data-act="dwmv" data-id="${esc(x.key)}" data-v="${v}" title="${gName(to) ? `Move to ${esc(gName(to))}` : v === "up" ? "Move up" : "Move down"}" aria-label="Move ${esc(nm0)}${gName(to) ? ` to ${esc(gName(to))}` : ""}"><ha-icon icon="${ic}"></ha-icon></button>`;
      const mv = seq.length > 1 ? `${i > 0 ? mvB(seq[i - 1], "up", "mdi:arrow-up") : ""}${i < seq.length - 1 ? mvB(seq[i + 1], "down", "mdi:arrow-down") : ""}` : "";
      const x2 = mode === "card" ? `<button class="small" data-act="dwdetach" data-e="${esc(x.eid)}" title="Unassign: the device stays where it is" aria-label="Unassign ${esc(nm0)}">✕</button>` : "";
      return `<div class="prt dwprt dwgr ${fl}" draggable="true" data-dwmv="${esc(x.key)}"${x.slot ? ` data-dwpart="${esc(o.id)}|${x.slot}"` : ""}><span class="grip" aria-hidden="true"><ha-icon icon="mdi:drag-vertical"></ha-icon></span>${this._dwDevMain(r, nm0, `${esc(part)}${where}`)}${mv}${x2}</div>`;
    };
    const html = gs.map(([g, title, icon]) => {
      const xs = items.filter((x) => x.slot && x.slot[0] === g).sort((p, q) => p.slot.localeCompare(q.slot)), two = pl[g].length === 2;
      let extra = "";
      if (g === "s" && o.sh) extra = `<div class="lchips">${[["roller", "Roller"], ["sliding", "Sliding"], ["hinged", "Hinged"]].map(([v, l]) => chip("sht", v, o.sh.t === v, l)).join("")}</div>`;
      if (g === "c" && o.cv) extra = `<div class="lchips">${chip("cvt", "curtain", o.cv.t === "curtain", "Curtain")}${chip("cvt", "roller", o.cv.t === "roller", "Roller")}</div><div class="lchips">${chip("cvl", "dark", o.cv.lt === "dark", "Blackout")}${chip("cvl", "light", o.cv.lt !== "dark", "Lets light in")}</div>`;
      const swap = two && xs.length ? `<button class="link dwswap" data-act="dwswapg" data-v="${g}" title="Left and Right trade places">⇅ Swap</button>` : "";
      return `<div class="dwgrp" data-dwgrp="${g}"><div class="dwgh"><span class="dwpi"><ha-icon icon="${icon}"></ha-icon></span><b>${esc(title)}</b><span style="flex:1"></span>${swap}</div>${extra}${xs.map((x) => row(x, two)).join("") || `<p class="dwgempty">${g === "s" ? "No shutter. Drag its device here." : g === "c" ? "No curtain or roller. Drag its motor here." : "Drag its device here."}</p>`}</div>`;
    }).join("");
    const pool = items.filter((x) => !x.slot);
    const left = mode === "sug" ? `<div class="dwgrp pool" data-dwgrp=""><div class="dwgh"><b>Suggested devices</b></div>${pool.length ? pool.map((x) => row(x, false)).join("") : `<p class="dwgempty">All sorted.</p>`}</div>` : "";
    const lr = gs.some(([g]) => pl[g].length === 2 && items.some((x) => x.slot && x.slot[0] === g)) ? `<p class="fhelp">Top is Left, bottom is Right, seen from inside the room. Swap them if they are the other way round.</p>` : "";
    return `<div class="dwgrps">${html}${left}</div><p class="fhelp">Drag each device to the part it belongs to.</p>${lr}`;
  },
});
