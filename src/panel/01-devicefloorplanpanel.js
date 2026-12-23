/** 0.15.13: what belongs to one step and ends when the user leaves it (the selection, a shape being edited, menus,
 *  pop-ups, highlights, a measure line or a placement under way). */
const STEP_STATE = { sel: null, shapeEdit: null, roomHl: null, rmenu: null, m1: null, m2: null, mh: null, ask: false, placing: null, placingRoom: null, placingBox: null, pop: null, refSel: null, fan: null, partsSel: null, kidsOpen: null, memberView: null, whatOpen: null, idWhy: null, menu: null, listMenu: null, vmore: null, itip: null, hover: null, dwDev: null, dwNew: null, dwAdd: false, dwHl: null, dwOther: false, dwRev: false, dwDropOp: null, dwDropAt: null, dwUntick: null, dwFlash: null, dwHlDev: null, dwRename: null, dwQ: "", dwFinding: null, dwDraft: null, dwFocRoom: null };

class DeviceFloorplanPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.plans = [];
    this.devices = [];
    this.byId = new Map();
    this.areas = [];
    this.areaById = new Map();
    this.floors = [];
    this.skipped = new Set();
    this.seen = new Set();
    this.mainEntity = {};
    this.deviceOpts = {};
    this.partOf = {};
    this.setupDone = true;
    this.work = null;
    this._undo = [];
    this._redo = [];
    this._seenQueue = new Set();
    this.s = {
      planId: lsGet("plan", null),
      tool: "place",
      qgOpen: false, // 0.15.6: the Quick Guide (opens by itself on the first visit to a step)
      qgMin: false, // 0.15.7: minimised to its header; stays so until the user expands it
      nbOff: {}, // 0.15.8: Device Explorer notices closed for this visit
      more: lsGet("more", false),
      colorBy: lsGet("colorBy", "conn"),
      names: lsGet("names", "hover"),
      groupBy: lsGet("groupBy", "room"),
      allFloors: false,
      conn: [],
      type: [],
      status: [], // 0.15 #3: the Explorer's view (navigation, one at a time), not a filter
      newOnly: false,
      goneOnly: false, // GN-1: the list shows only devices on the plan that Home Assistant no longer provides
      viewBy: {},
      q: "",
      pop: null,
      collapsed: {},
      sel: null,
      placing: null,
      placingRoom: null,
      queue: true,
      z: 1,
      tx: 0,
      ty: 0,
      fan: null,
      m1: null,
      m2: null,
      mh: null,
      ask: false,
      skipAuto: false,
      lenInput: "",
      flash: null,
      toast: null,
      dialog: null,
      save: "ok",
      loading: true,
      error: null,
      layersOpen: false,
      toolsOpen: lsGet("tools", true),
      sideHidden: lsGet("sideHidden", false),
      optsHidden: lsGet("optsHidden", false),
      sideW: lsGet("sideW", 360),
      placingBox: null,
      // 0.15.16 (H16): each step keeps its own layer choices. s.layers is the open step's set: reading and
      // writing it reads and writes that step's set only, and a write is remembered (per browser).
      layersBy: layersByStep(),
      get layers() {
        const by = this.layersBy;
        return by[this.tool] || (by[this.tool] = { ...LAYERS_DEFAULT });
      },
      set layers(v) {
        this.layersBy = { ...this.layersBy, [this.tool]: v };
        lsSet("layersBy", this.layersBy);
      },
      refSel: null,
      refLen: "",
      menu: null,
      img: {},
    };
    this.mergedInto = {};
    this.templates = [];
    this._onKey = this._onKey.bind(this);
  }

  // ------------------------------------------------------------------ HA glue
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this._watchConn(hass);
    this._sxWatch(hass && hass.connection); // 0.15.11: changes made in Sextant to DF's items
    if (first) {
      this._init();
    } else this._hydrateSoon();
  }
  get hass() {
    return this._hass;
  }
  set narrow(v) {
    this._narrow = v;
  }
  set panel(_p) {}
  set route(_r) {}

  connectedCallback() {
    window.addEventListener("keydown", this._onKey);
    // 0.15.14 (H1): coming back leaves the Editor as clean as a fresh load (a press lost while away)
    if (!this._onVis) this._onVis = () => document.visibilityState === "visible" && this._freshInput();
    document.addEventListener("visibilitychange", this._onVis);
    this._freshInput();
    // 0.12.6: the card's picture renderer, so the Editor previews pictures exactly as the card draws them.
    if (!window.__dfcPic) import(`${STATIC}/device-floorplan-card.js?v=${VERSION}`).then(() => this._render && this.work && this._render()).catch(() => {});
    if (this._vp && this._ro) this._ro.observe(this._vp.parentElement);
  }
  /** 0.11: when HA's connection comes back, a failed load reloads and a failed save is sent again.
   *  The listener is removed when the panel goes away. */
  _watchConn(hass) {
    const conn = hass && hass.connection;
    if (!conn || typeof conn.addEventListener !== "function" || this._conn === conn) return;
    this._unwatchConn();
    this._conn = conn;
    this._onReady = () => {
      if (this.s.error) return this._reload();
      if (this.s.save === "err") {
        this.s.save = "busy";
        this._flushSave();
      }
    };
    conn.addEventListener("ready", this._onReady);
    // 0.15.16 (H15): a device, entity, area or floor (LN-1: made in the tab DF opened) added or changed in Home Assistant shows up without a page refresh: one
    // reload of the device list a few seconds after a burst of registry changes, keeping selection and open sections
    if (typeof conn.subscribeEvents === "function") {
      const on = () => {
        clearTimeout(this._regT);
        this._regT = setTimeout(() => this._reloadDevices(), 3000);
      };
      this._regUnsub = [];
      for (const ev of ["device_registry_updated", "entity_registry_updated", "area_registry_updated", "floor_registry_updated"]) conn.subscribeEvents(on, ev).then((u) => this._regUnsub && this._regUnsub.push(u)).catch(() => {});
    }
  }

  /** H15: the device list again (Device inclusion applies to new devices as before), nothing else changes. */
  async _reloadDevices() {
    if (!this.work || this.s.loading) return;
    try {
      const dv = await this._ws("devices");
      this._applyDevices(dv);
      this._ruleSkipNew();
      this._render();
    } catch (_e) { /* the next change tries again */ }
  }

  _unwatchConn() {
    if (this._sxUnwatch) this._sxUnwatch();
    clearTimeout(this._regT);
    for (const u of this._regUnsub || []) { try { u(); } catch (_e) { /* the connection is gone */ } }
    this._regUnsub = null;
    if (this._conn && this._onReady && typeof this._conn.removeEventListener === "function") this._conn.removeEventListener("ready", this._onReady);
    this._conn = null;
    this._onReady = null;
  }

  /** H1: no press, pinch or drag left over from before (a pointerup lost while the tab was hidden made the next
   *  press a pinch), then a fresh draw. */
  _freshInput() {
    this._gesture = null;
    if (this._pointers) this._pointers.clear();
    this._pinch = null;
    this._listDrag = null;
    this._listHover = null;
    const gh = this.shadowRoot && this.shadowRoot.getElementById("dragghost");
    if (gh) gh.innerHTML = "";
    if (this._app && this.work) this._render();
  }

  disconnectedCallback() {
    this._unwatchConn();
    window.removeEventListener("keydown", this._onKey);
    if (this._onVis) document.removeEventListener("visibilitychange", this._onVis);
    if (this._ro) this._ro.disconnect();
    this._flushSave();
  }

  _reload() {
    this.s.error = null;
    this.s.loading = true;
    this._render();
    this._init();
  }

  _ws(type, extra = {}) {
    return this._hass.callWS({ type: `${WS}/${type}`, ...extra });
  }

  async _init() {
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="app" id="app"></div>`;
    this._app = this.shadowRoot.getElementById("app");
    this._bindRoot();
    if (!customElements.get("ha-state-icon")) customElements.whenDefined("ha-state-icon").then(() => this._render());
    fetch(`${STATIC}/templates/templates.json?v=${VERSION}`)
      .then((r) => r.json())
      .then((j) => {
        this.templates = j.templates || [];
        this._render();
      })
      .catch(() => {});
    try {
      await this._load();
      const params = new URLSearchParams(window.location.search);
      if (params.get("new")) this._exShowOnly([], { newOnly: true }); // the card's "new devices": exactly those
      // DN-1: from the card editor's "Set True North in Floorplan Editor": the plan, then where its True North is set
      if (params.has("north")) {
        const pid = params.get("north");
        if (pid && this.plans.some((p) => p.id === pid) && pid !== this.s.planId) this._openPlan(pid);
        this._northGo = true;
      }
    } catch (err) {
      this.s.error = errText(err);
    }
    this.s.loading = false;
    this._render();
    let seen = false;
    try {
      seen = window.localStorage.getItem("device_floorplan_intro_seen_v1") === "1";
    } catch (_e) {
      seen = false;
    }
    // 0.15.6: What's New is for a user who was here before; a first-time user never sees this version's
    this._wasHere = seen;
    if (!seen) lsSet("qgNews", QG_NEWS);
    if (!seen && !this.s.error) this._showIntro();
    else if (this._northGo && !this.s.error) {
      this._northGo = false;
      if (this.property && this.property.done) {
        this._propOpen();
        const d = this.s.dialog, i = d && d.type === "prop" ? this._propFlow(d).findIndex((x) => x[0] === "north") : -1;
        if (i >= 0) {
          d.max = Math.max(d.max, i);
          d.step = i;
        }
      } else {
        this.s.form = { northOpen: true };
        this.s.dialog = { type: "settings" };
      }
      this._render();
    }
  }

  /** The welcome dialog (first visit, or "⋮ → Show intro"). */
  async _showIntro() {
    try {
      await import(`${STATIC}/intro/device-floorplan-intro.js?v=${VERSION}`);
    } catch (_e) {
      return;
    }
    let el = this.shadowRoot.querySelector("device-floorplan-intro");
    if (el) el.remove();
    el = document.createElement("device-floorplan-intro");
    el.setAttribute("image-base", `${STATIC}/intro/`);
    if (this.plans && this.plans.length) el.setAttribute("returning", ""); // H18: only Close for someone with plans
    // 0.14.9.11: above the side panel and dialogs. 0.15.16 (H17): only the layer; the intro keeps its own full-screen,
    // fixed placement (an inline position made it a 0-high box at the end of the page: no backdrop, window low)
    el.style.setProperty("z-index", "var(--z-intro, 80)");
    el.setAttribute("guide-url", `${STATIC}/guide/sketch.html`);
    el.addEventListener("intro-action", (e) => {
      el.remove();
      const action = e.detail && e.detail.action;
      if (action === "later") return;
      // "Try a sample plan" shows the samples first; nothing is chosen for the user.
      this.s.form = { fromIntro: true, samplesFirst: action === "sample" };
      if (this.plans.length) this.s.dialog = { type: "create" };
      this._render();
    });
    this.shadowRoot.appendChild(el);
  }

  async _load() {
    const [st, dv] = await Promise.all([this._ws("state"), this._ws("devices")]);
    this._applyState(st);
    this._applyDevices(dv);
    this._ruleSkipNew();
    if (!this.plans.find((p) => p.id === this.s.planId)) this.s.planId = this.plans[0] ? this.plans[0].id : null;
    this._openPlan(this.s.planId, true);
  }

  _applyState(st) {
    this.plans = st.plans.slice().sort((a, b) => this._planOrder(a) - this._planOrder(b));
    this.skipped = new Set(st.skipped);
    this.seen = new Set(st.seen);
    this.mainEntity = st.main_entity || {};
    this.deviceOpts = st.device_opts || {};
    this.setupDone = !!st.setup_done;
    this.inclusion = st.inclusion || null; // 0.15.9: Device inclusion as a rule that lasts
    this.aiShare = !!st.ai_share; // 0.13.9.5
    this.property = st.property || null; // 0.15
    this.northCheck = st.north_check || null; // existing plans of the property with different norths
    this.backendVersion = st.version || null; // 0.15: running integration's version (restart banner)
  }

  _planOrder(p) {
    // 0.11: like a building, the highest floor first; views after all floors.
    if (p.kind === "floor") return -(p.level ?? 0) * 10;
    return 100000 + (p.sort || 0);
  }

  _applyDevices(dv) {
    this.applSugg = dv.appliance_suggestions || []; // 0.15.6 SPEC-APPLIANCE-BONDS
    this.areas = dv.areas;
    this.areaById = new Map(this.areas.map((a) => [a.area_id, a]));
    // Entities without a device (helpers, YAML templates): listed only when placed or
    // found by the search; placed on their own as "entity:<entity_id>".
    const loose = (dv.loose || []).map((e) => {
      const area = e.area_id ? this.areaById.get(e.area_id) : null;
      return {
        id: `entity:${e.entity_id}`,
        entity_id: e.entity_id,
        loose: true,
        name: e.name,
        manufacturer: null,
        model: null,
        area_id: e.area_id,
        area_name: area ? area.name : null,
        floor_id: area ? area.floor_id : null,
        integration: null,
        platform: e.platform,
        conns: [],
        virtual: false,
        group: e.group || "helpers",
        category: e.category || e.group || "helpers",
        physical: !!e.physical,
        main_entity: e.entity_id,
        entities: [],
        merged: [],
        parts: [],
        search: `${e.entity_id} ${e.name}`.toLowerCase(),
      };
    });
    this.devices = dv.devices.concat(loose);
    this.byId = new Map(this.devices.map((d) => [d.id, d]));
    this.floors = (dv.floors || []).slice().sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
    this.mergedInto = dv.merged_into || {};
    this.partOf = dv.part_of || {};
  }

  _plan() {
    return this.plans.find((p) => p.id === this.s.planId) || null;
  }

  _openPlan(planId, initial = false) {
    if (!initial) this._flushSave();
    this.s.planId = planId;
    lsSet("plan", planId);
    const plan = this._plan();
    this.work = plan ? Object.fromEntries(Object.entries(PLAN_WORK).map(([k, d]) => [k, clone(plan[k] ?? d)])) : null;
    this._undo = [];
    this._redo = [];
    if (this._adoptSamePos) this._adoptSamePos(); // 0.15.3
    Object.assign(this.s, { sel: null, memberView: null, stack: null, itip: null, placing: null, placingRoom: null, fan: null, m1: null, m2: null, mh: null, ask: false, z: 1, g: 1, tx: 0, ty: 0, refSel: null, menu: null, layersOpen: false, imgFailed: null });
    if (!this.s.dialog) this.s.form = null;
    if (plan) {
      let dirty = false;
      // 0.3 kept "rooms not on this plan" in the browser: move them to HA once.
      const legacy = lsGet(`ignored_${plan.id}`, null);
      if (legacy && legacy.length && !this.work.hidden_rooms.length) {
        this.work.hidden_rooms = legacy.slice();
        dirty = true;
      }
      if (legacy) lsSet(`ignored_${plan.id}`, null);
      // Positions of devices that are now merged into a parent (or are parts of it) move to the parent.
      for (const [child, parent] of Object.entries({ ...(this.mergedInto || {}), ...(this.partOf || {}) })) {
        if (this.work.positions[child]) {
          if (!this.work.positions[parent]) this.work.positions[parent] = this.work.positions[child];
          delete this.work.positions[child];
          dirty = true;
        }
      }
      if (dirty) setTimeout(() => this._scheduleSave(), 0);
      this._signImage(plan);
    }
    if (plan) this.s.tool = this._keptStep(plan.id) || this._firstOpenStep();
  }

  /** RS-1 (John 12 Dec 21:16): a refresh keeps the step the user was on (this browser tab only; opening the Editor
   *  anew starts where DF suggests). A step that can't open now (Measure on an angled picture, rooms to glue) is
   *  not kept. */
  _keptStep(planId) {
    let t = null;
    try {
      t = sessionStorage.getItem(`df_step_${planId}`);
    } catch (e) {
      return null;
    }
    if (!["measure", "rooms", "doors", "place"].includes(t)) return null;
    if (t === "measure" && this._imageType() === "angled") return null;
    if ((t === "doors" || t === "place") && this._gluePending()) return null;
    return t;
  }

  // ------------------------------------------------------------ derived data
  _imageType() {
    const p = this._plan();
    return p ? p.image_type : "top";
  }

  _scopeFloor() {
    const p = this._plan();
    if (!p || p.kind !== "floor" || !p.floor_id || this.s.allFloors) return null;
    return p.floor_id;
  }

  _inScope(d) {
    // changes 1–7 (John 14 Dec 11:48): the site plan of a property takes the devices of its own rooms (and devices
    // with no room); the house's are on its floors. All floors shows every device again.
    const p = this._plan();
    if (p && p.site && this.property && !this.s.allFloors && d.area_id) {
      const a = this.areaById.get(d.area_id);
      return !a || this._placedHere(d.area_id) || this._siteRoom(a);
    }
    const f = this._scopeFloor();
    if (!f) return true;
    return !d.area_id || !d.floor_id || d.floor_id === f;
  }

  _otherFloorPlan(d) {
    const p = this._plan();
    // 0.15: on the site plan, a device placed on a floor of the house is in the house (shown there by the card).
    if (p && p.site && this.property) return this.plans.find((o) => o.id !== p.id && this._inHouse(o) && o.positions && o.positions[d.id]) || null;
    // 0.15 Option 1 container: the house floorplan's rooms and devices are managed on the site plan.
    const src = this._containerSrc(p);
    if (src) return src.positions && src.positions[d.id] ? src : null;
    if (!p || p.kind !== "floor") return null;
    return this.plans.find((o) => o.id !== p.id && o.kind === "floor" && o.positions && o.positions[d.id]) || null;
  }

  /** 0.15: a floor of the property's house. The property's own list (in_house), the same
   * one the cards use; nothing joins by itself. */
  _inHouse(o) {
    const pr = this.property;
    if (!pr || !o || o.site || this._linkedOf(o)) return false;
    return o.id === pr.main_plan || !!o.in_house;
  }

  /** The house's name (a building of the property, renameable); "House" by default. */
  _houseName() {
    return (this.property && this.property.house_name) || "House";
  }

  /** 0.14.9.29: the building name of a plan linked to the property (another building), else null. */
  _linkedOf(o) {
    const b = ((this.property && this.property.linked) || []).find((x) => o && x.plan_id === o.id);
    return b ? b.building : null;
  }

  /** 0.14.9.29: the other buildings: [{name, plans (top level first)}], in the order they were linked. */
  _buildings() {
    const out = [];
    for (const b of (this.property && this.property.linked) || []) {
      const p = this.plans.find((x) => x.id === b.plan_id);
      if (!p) continue;
      let g = out.find((x) => x.name === b.building);
      if (!g) out.push((g = { name: b.building, plans: [] }));
      g.plans.push(p);
    }
    for (const g of out) g.plans.sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
    return out;
  }

  /** 0.15 Option 1, "keep managing on the site plan": the site plan when this plan is the house shown from it. */
  _containerSrc(p) {
    const pr = this.property;
    if (!pr || pr.manage !== "site" || !p || p.id !== pr.main_plan) return null;
    return this.plans.find((o) => o.id === pr.site_plan) || null;
  }

  /** "In House" on the site plan, else "On another floor". */
  _elseName() {
    const p = this._plan();
    if (this._containerSrc(p)) return `On ${this._containerSrc(p).name}`;
    return p && p.site && this.property ? `In ${this._houseName()}` : "On another floor";
  }

  _status(d) {
    if (this.skipped.has(d.id)) return "skipped";
    const pos = this.work && this.work.positions[d.id];
    if (pos) return pos.approx ? "approx" : "placed";
    // 0.15 #1: a device whose entities are all hidden in Home Assistant is not "to place" (as at setup): it sits
    // with the skipped ones, where it can still be found and placed by hand.
    if (d.all_hidden) return "skipped";
    if (this._otherFloorPlan(d)) return "elsewhere";
    if (this._inHiddenRoom(d)) return "hiddenroom";
    return "unplaced";
  }

  /** GN-1 (John 12 Dec 14:38): a device Home Assistant no longer provides: every entity of it is gone, or only kept
   *  from before (HA marks it restored: its integration was removed or isn't loading). */
  /** A notice's Review shows exactly the devices it counts (John 21 Dec 12:12): every other filter and search is
   *  cleared and the list goes to the view that holds them, so the count and the list always agree. */
  _exShowOnly(status, only) {
    const s = this.s;
    Object.assign(s, { conn: [], type: [], q: "", newOnly: false, goneOnly: false, pop: null, roomOnly: null, allFloors: false }, only);
    s.status = status;
    s.viewBy[s.planId] = s.status;
    this._render();
  }

  _isGone(d) {
    const hs = (this._hass && this._hass.states) || {};
    const es = [d.entity_id, d.main_entity, ...(d.entities || []).map((x) => (x && x.entity_id) || x)].filter((e) => typeof e === "string");
    return es.length > 0 && es.every((e) => !hs[e] || (hs[e].attributes || {}).restored === true);
  }

  _isNew(d) {
    return this.setupDone && !d.loose && !this.seen.has(d.id) && !d.virtual && !d.net_client;
  }

  /** Entities without a device only show up when placed on this plan or found by the search. */
  _listable(d) {
    // 0.15.2: a placed part of a device also lists in the room it acts in (never counted: the device counts once).
    if (d.split) return !!(this.work && this.work.positions[d.id]);
    if (!d.loose || d.physical) return true;
    return !!(this.work && this.work.positions[d.id]) || !!this.s.q.trim();
  }

  /** Devices that count (steps, rooms, guide): real devices, plus entities placed here. */
  _counted(d) {
    if (d.split) return false;
    return !d.loose || d.physical || !!(this.work && this.work.positions[d.id]);
  }

  _hay(d) {
    return `${d.name} ${d.area_name || ""} ${d.model || ""} ${d.manufacturer || ""} ${d.integration || ""} ${d.search || ""}`.toLowerCase();
  }

  /** The entity a search matched, when it wasn't the device itself (shown under the name). */
  _matchedEntity(d) {
    const q = this.s.q.trim().toLowerCase();
    if (!q || d.loose) return null;
    const own = `${d.name} ${d.area_name || ""} ${d.model || ""} ${d.manufacturer || ""} ${d.integration || ""}`.toLowerCase();
    if (own.includes(q)) return null;
    const e = (d.entities || []).find((x) => `${x.entity_id} ${x.name}`.toLowerCase().includes(q));
    if (e) return e.name || e.entity_id;
    const word = (d.search || "").split(" ").find((w) => w.includes(q));
    return word || null;
  }

  /** changes 1–7: a view shows the home again; nothing on it has to be placed (no "to place", no "Not placed"). */
  _isView(p = this._plan()) {
    return !!p && p.kind === "view" && !p.site;
  }

  /** changes 1–7: a room whose place is the property's site plan: no Home Assistant floor, a floor no plan in DF
   *  has, or the house's floor when the house is managed on the site plan (Option 1). */
  _siteRoom(a) {
    if (!a.floor_id) return true;
    return !this.plans.some((o) => o.kind === "floor" && o.floor_id === a.floor_id && !this._containerSrc(o));
  }

  /** changes 1–7: another plan this room is placed on (its pin or shape), or null. */
  _placedOn(aid) {
    return this.plans.find((o) => o.id !== this.s.planId && ((o.anchors || {})[aid] || (o.shapes || {})[aid])) || null;
  }

  _roomsForPlan(withEmpty = false) {
    const f = this._scopeFloor();
    // changes 1–7 (John 14 Dec 11:48): each room has one place: on a floor plan its HA floor's rooms (and rooms with
    // no floor, as before); on the property's site plan the rooms of _siteRoom; on a view every room. A room placed
    // on another plan is not listed here (on a view: listed, "On …"); All floors lists every room again.
    const p = this._plan(), site = !!(p && p.site && this.property), view = this._isView(p), all = this.s.allFloors;
    const mine = (a) => (site && !all ? this._siteRoom(a) : !f || a.floor_id === f || !a.floor_id);
    const counts = {};
    for (const d of this.devices) {
      if ((d.loose && !d.physical) || !d.area_id || this.skipped.has(d.id) || !this._inScope(d)) continue;
      counts[d.area_id] = (counts[d.area_id] || 0) + 1;
    }
    return this.areas
      // 0.12.1: a room placed on this plan is always listed (also when HA puts it on another floor), so it can be
      // changed or removed; it is marked with its own floor.
      .filter((a) => this._placedHere(a.area_id) || ((withEmpty || counts[a.area_id]) && (view || all || (mine(a) && !this._placedOn(a.area_id)))))
      .map((a) => {
        const mate = this._placedHere(a.area_id) ? null : this._placedOn(a.area_id);
        const away = f && a.floor_id && a.floor_id !== f ? (this.floors.find((x) => x.floor_id === a.floor_id) || {}).name || "another floor" : null;
        return { ...a, count: counts[a.area_id] || 0, pos: this.work ? this.work.anchors[a.area_id] : null, ignored: this._ignoredRooms().includes(a.area_id), mate: mate ? mate.name : null, away };
      });
  }

  _placedHere(aid) {
    return !!(this.work && ((this.work.anchors || {})[aid] || (this.work.shapes || {})[aid]));
  }

  _ignoredRooms() {
    return (this.work && this.work.hidden_rooms) || [];
  }

  /** Unplaced device whose room is marked "not on this plan". */
  _inHiddenRoom(d) {
    return !!(d.area_id && this.work && this.work.hidden_rooms.includes(d.area_id) && !this.work.positions[d.id]);
  }

  /** Resolve the plan image to a signed URL (images need a login). */
  _signImage(plan) {
    if (!plan || !this._hass) return;
    // One fetch per picture, however often it is asked for while it loads.
    this._signing = this._signing || new Set();
    for (const key of ["image_url", "image_fallback_url"]) {
      const url = plan[key];
      if (!url || this.s.img[url] || this._signing.has(url)) continue;
      this._signing.add(url);
      signUrl(this._hass, url)
        .then((signed) => {
          this.s.img[url] = signed;
        })
        .catch(() => {
          this.s.img[url] = url;
        })
        .finally(() => {
          this._signing.delete(url);
          this._render();
        });
    }
  }

  _imgSrc(plan) {
    if (!plan || !plan.image_url) return null;
    if (this.s.imgFailed === plan.image_url && plan.image_fallback_url) return this.s.img[plan.image_fallback_url] || null;
    return this.s.img[plan.image_url] || null;
  }

  /** of = another plan (0.16.1): its stored measurements; else the open plan's, as they are now. */
  _scale(of = null) {
    const p = of || this._plan();
    const refs = of && of.id !== this.s.planId ? of.refs || [] : this.work ? this.work.refs : [];
    if (!p || !p.width || !p.height || (!of && !this.work)) return { x: null, y: null, refs: [] };
    const per = {};
    for (const r of refs) {
      const px = Math.hypot(((r.bx - r.ax) * p.width) / 100, ((r.by - r.ay) * p.height) / 100);
      if (px > 0) per[r.dir] = r.length / px;
    }
    const one = per.h || per.v || null;
    return { x: per.h || one, y: per.v || one, h: per.h, v: per.v, refs };
  }

  /** 0.16.1: a plan's home size in metres {w, h, walls}: from its outer walls when DF has read them (walls: true), else
   *  the whole picture; null when the plan isn't measured. One place for Measure and the site plan edit. */
  _houseSize(p) {
    const sc = this._scale(p);
    if (!p || !sc.x || !p.width) return null;
    const hb = this._houseBox(p);
    return { w: ((hb ? hb.x1 - hb.x0 : 100) / 100) * p.width * sc.x, h: ((hb ? hb.y1 - hb.y0 : 100) / 100) * p.height * sc.y, walls: !!hb };
  }

  /** 0.15.2: a room's floor area from its shape ("18.4 m²"), on a measured plan only; "" otherwise. */
  _roomM2(aid) {
    const p = this._plan();
    const sc = this._scale();
    const sh = this.work && (this.work.shapes || {})[aid];
    if (!p || !sc.x || !sc.y || !Array.isArray(sh) || sh.length < 3) return "";
    const a = dfShapeArea(sh, this._ratio()) * (p.width / 100) * (p.height / 100) * sc.x * sc.y;
    if (!(a > 0)) return "";
    const us = this._hass && this._hass.config && this._hass.config.unit_system && this._hass.config.unit_system.length === "mi";
    const v = us ? a * 10.7639 : a;
    return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${us ? "ft²" : "m²"}`;
  }

  _distM(a, b) {
    const p = this._plan();
    const sc = this._scale();
    if (!sc.x || !p) return null;
    return Math.hypot((((b.x - a.x) * p.width) / 100) * sc.x, (((b.y - a.y) * p.height) / 100) * sc.y);
  }

  _matches(d, st) {
    const s = this.s;
    // Searching covers all floors, skipped devices, hidden rooms and entities without a device; 0.15.8: the view
    // tab and the Type / Connection filters still apply (they stay visible, with the matches per tab).
    if (s.q.trim()) {
      if (!this._hay(d).includes(s.q.trim().toLowerCase())) return false;
      if (s.conn.length && !d.conns.some((c) => s.conn.includes(c))) return false;
      if (s.type.length && !s.type.some((t) => this._inType(d, t))) return false;
      return !s.status.length || s.status.includes(st) || (s.status.includes("skipped") && st === "hiddenroom");
    }
    if (!this._listable(d)) return false;
    if (!this._inScope(d)) return false;
    if (s.conn.length && !d.conns.some((c) => s.conn.includes(c))) return false;
    if (s.type.length && !s.type.some((t) => this._inType(d, t))) return false;
    if (st === "hiddenroom" && !s.withHidden && !s.status.includes("hiddenroom")) return false;
    if (s.newOnly && !(this._isNew(d) && st !== "skipped")) return false;
    if (s.goneOnly && !(this._isGone(d) && this.work && this.work.positions[d.id])) return false; // GN-1
    // 0.12.1: phones / watches feed a person (inputs, not markers): not offered for placing; one already placed stays.
    if (d.integration === "mobile_app" && !(d.category && (this.deviceOpts[d.id] || {}).category) && (st === "unplaced" || st === "new")) return false;
    if (s.status.length && !s.withHidden) {
      const ok = s.status.includes(st);
      if (!ok) return false;
    } else if (st === "skipped") return false;
    return true;
  }

  _markerMatch(d, st) {
    const s = this.s;
    // Just placed: never faded until filters or search change (#42).
    if (this._fresh && this._fresh.has(d.id)) return true;
    // While searching the plan follows the list: filters are ignored (#42).
    if (s.q.trim()) return this._hay(d).includes(s.q.trim().toLowerCase());
    if (s.conn.length && !d.conns.some((c) => s.conn.includes(c))) return false;
    if (s.type.length && !s.type.some((t) => this._inType(d, t))) return false;
    const onPlan = s.status.filter((x) => x === "approx" || x === "placed");
    if (onPlan.length && !onPlan.includes(st)) return false;
    return true;
  }

  _filtering() {
    const s = this.s;
    return !!(s.conn.length || s.type.length || s.newOnly || s.goneOnly || s.q);
  }

  // ------------------------------------------------------------ undo + save
  _snap() {
    // 0.15.22 (MG-1): every key the plan stores (PLAN_WORK), so a new one can't be left out of Undo
    return { ...Object.fromEntries(Object.keys(PLAN_WORK).map((k) => [k, clone(this.work[k] ?? PLAN_WORK[k])])), skipped: [...this.skipped] };
  }

  _pushUndo(snap) {
    this._undo.push(snap || this._snap());
    if (this._undo.length > 50) this._undo.shift();
    this._redo = [];
  }

  _restore(snap) {
    const before = new Set(this.skipped);
    for (const k of Object.keys(PLAN_WORK)) this.work[k] = snap[k] ?? clone(PLAN_WORK[k]);
    const after = new Set(snap.skipped);
    const nowSkipped = [...after].filter((x) => !before.has(x));
    const nowUnskipped = [...before].filter((x) => !after.has(x));
    this.skipped = after;
    if (nowSkipped.length) this._ws("devices/skip", { device_ids: nowSkipped, skipped: true }).catch((e) => this._saveError(e));
    if (nowUnskipped.length) this._ws("devices/skip", { device_ids: nowUnskipped, skipped: false }).catch((e) => this._saveError(e));
    this._scheduleSave();
  }

  _undoAct() {
    if (!this._undo.length || !this.work) return;
    const snap = this._undo.pop();
    this._redo.push(this._snap());
    this._restore(snap);
    this.s.toast = null;
    this._render();
  }

  _redoAct() {
    if (!this._redo.length || !this.work) return;
    const snap = this._redo.pop();
    this._undo.push(this._snap());
    this._restore(snap);
    this._render();
  }

  _change(fn, snap) {
    if (!this.work) return;
    this._pushUndo(snap);
    fn();
    this._scheduleSave();
    this._render();
  }

  _scheduleSave() {
    this.s.save = "busy";
    clearTimeout(this._saveT);
    this._saveT = setTimeout(() => this._flushSave(), 600);
    this._renderSave();
  }

  async _flushSave() {
    clearTimeout(this._saveT);
    this._saveT = null;
    const plan = this._plan();
    if (!plan || !this.work || this.s.save !== "busy") return;
    this._rdWallsSync(); // a room shape changed: the walls are cleaned with the shapes as they are now (John 15 Dec)
    // Bonds only keep members that are still on the plan.
    const bonds = {};
    for (const [k, v] of Object.entries(this.work.bonds || {})) {
      const m = v.filter((id) => this.work.positions[id]);
      if (m.length >= 2) bonds[k] = m;
    }
    this.work.bonds = bonds;
    const bondMeta = {};
    for (const [k, v] of Object.entries(this.work.bond_meta || {})) if (bonds[k]) bondMeta[k] = v;
    this.work.bond_meta = bondMeta;
    // Phantom members must be on the plan; empty phantoms are kept while you fill them.
    const phantoms = {};
    for (const [k, v] of Object.entries(this.work.phantoms || {})) phantoms[k] = { ...v, members: (v.members || []).filter((id) => this.work.positions[id]) };
    this.work.phantoms = phantoms;
    const body = { plan_id: plan.id, ...Object.fromEntries(Object.keys(PLAN_WORK).map((k) => [k, this.work[k] ?? PLAN_WORK[k]])), bonds, bond_meta: bondMeta, phantoms, reader: this._rdTidy() };
    // build B: what the dashboard card needs to draw each opening as the Editor does (worked out here, where the picture
    // and the rooms are known)
    body.openings = Object.fromEntries(Object.entries(body.openings || {}).map(([id, o]) => [id, { ...o, dr: this._dwDerived({ ...o, id }) }]));
    try {
      const res = await this._ws("plan/update", body);
      Object.assign(plan, Object.fromEntries(Object.keys(PLAN_WORK).map((k) => [k, res[k] ?? PLAN_WORK[k]])), { frame_eff: res.frame_eff || {} });
      if (this._saveT === null && this.s.save === "busy") this.s.save = "ok";
    } catch (err) {
      this._saveError(err);
    }
    this._renderSave();
  }

  _saveError(err) {
    this.s.save = "err";
    this.s.saveErr = errText(err);
    this._renderSave();
  }

  _markSeen(ids) {
    for (const id of ids) if (!this.seen.has(id)) this._seenQueue.add(id);
    if (!this._seenQueue.size) return;
    clearTimeout(this._seenT);
    this._seenT = setTimeout(() => {
      const list = [...this._seenQueue];
      this._seenQueue.clear();
      list.forEach((id) => this.seen.add(id));
      this._ws("devices/seen", { device_ids: list }).catch(() => {});
    }, 800);
  }

  async _setSkipped(ids, skipped) {
    ids.forEach((id) => (skipped ? this.skipped.add(id) : this.skipped.delete(id)));
    this._markSeen(ids);
    try {
      await this._ws("devices/skip", { device_ids: ids, skipped });
    } catch (err) {
      this._saveError(err);
    }
  }

  /** acts (0.15.15, D-18): one question in the message, [[action, label, { data }]] buttons next to Undo. */
  _toast(text, withUndo = true, acts = null) {
    this.s.toast = { text, undo: withUndo, acts };
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => {
      this.s.toast = null;
      this._renderToast();
    }, 9000);
    this._renderToast();
  }

  // ------------------------------------------------------------------ steps
  _stepsDone() {
    const plan = this._plan();
    if (!plan || !this.work) return [false, false, false];
    const angled = plan.image_type === "angled";
    const done1 = angled || this.work.refs.length > 0 || lsGet(`skip1_${plan.id}`, false);
    const rooms = this._roomsForPlan();
    const done2 = rooms.length > 0 && rooms.every((r) => r.pos || r.ignored);
    let left = 0;
    let inScope = 0;
    for (const d of this.devices) {
      if (!this._inScope(d) || !this._counted(d)) continue;
      const st = this._status(d);
      if (st !== "skipped" && st !== "hiddenroom") inScope++;
      if (st === "unplaced" || st === "approx") left++;
    }
    return [done1, done2, inScope > 0 && left === 0];
  }

  _firstOpenStep() {
    const plan = this._plan();
    if (!plan) return "place";
    const [d1, d2] = this._stepsDone();
    if (!d1) return "measure";
    if (!d2) return "rooms";
    // 0.15.14 (H6): four steps. Doors & windows is finished when its tick is on, when it was skipped on this plan, or
    // when the plan has no door or window devices
    // MG-1: a plan whose devices are already placed (an existing user) opens in Place devices, as it did
    const placed = Object.values((this.work && this.work.positions) || {}).some((q) => q && !q.approx);
    if (!placed && !lsGet(`skip3_${plan.id}`, false) && !this._gluePending() && !this._dwDone() && this._dwDevices().some((x) => !x.skip)) return "doors";
    return "place";
  }

  /** 0.8.2: what gluing would do now (overlaps to glue, overlaps too big); cached per shapes object. */
  _glueState() {
    const sh = (this.work && this.work.shapes) || {};
    const key = JSON.stringify(sh);
    if (!this._glueC || this._glueC.key !== key) this._glueC = { key, res: glueShapes(sh, this._ratio()) };
    return this._glueC.res;
  }

  /** Step 3 waits until overlapping Room shapes are glued (2+ shapes). */
  _gluePending() {
    return !!(this.work && this._glueState().moved);
  }

  _areaName(id) {
    return (this.areaById.get(id) || {}).name || id;
  }

  _setTool(tool) {
    if (tool === "measure" && this._imageType() === "angled") return;
    if ((tool === "place" || tool === "doors") && this._gluePending()) {
      this._toast("Glue the rooms first in Mark rooms", false);
      return;
    }
    // 0.15.13 (John 10 Dec): a change DF made that waits for the user's OK (the glue) is never kept by itself:
    // leaving asks (Looks good / Undo the glue / Stay)
    if (this.s.glued && tool !== this.s.tool) {
      this.s.dialog = { type: "glueleave", go: { tool } };
      this._render();
      return;
    }
    // leaving a step ends everything that belongs to it (one list; shape edits are already saved)
    Object.assign(this.s, { tool, ...STEP_STATE, z: 1, g: 1, tx: 0, ty: 0 });
    try {
      if (this.s.planId) sessionStorage.setItem(`df_step_${this.s.planId}`, tool); // RS-1
    } catch (e) {
      /* private mode: a refresh starts where DF suggests */
    }
    this._render();
  }
}
