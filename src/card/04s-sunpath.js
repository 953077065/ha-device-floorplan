/* SP-1 (John 17 Dec 16:58-22:43): the sun, worked out by the card from Home Assistant's home location and the time (the
 * live time, or the moment being replayed): HA's history keeps whether the sun is up, not where it is, so Replay could
 * not show it. One sun for everything: the daylight (LC-1) and the Sun path layer (Live and Comfort, off until a viewer
 * turns it on in Layers): the day's path as one golden line (line, gap, dot, gap), the sun now as a gold sun with its
 * time, height and direction, and a small card with the compass, sunrise, sunset and daylight. The sun counts as moved
 * every 2 minutes, so between those moments nothing is drawn again.
 * SM-1 (John 17 Dec 23:17-23:26, "Sun & Moon"): while the sun is down the layer shows the moon instead, worked out the same
 * way: tonight's path in silver-blue dashes, the moon in its real phase (faded where it will rise, before it rises), and the
 * corner card with moonrise, moonset and phase. Its light comes in cool through the windows that face it (LC-1). Zoomed in, the layer hides (CSS, .fr.zd). Needs True North for the path; without the home
 * location the card falls back to sun.sun. */
const SUN_R = Math.PI / 180;
const SUN_STEP = 120000; // the sun moves on in 2-minute steps

/** The sun at a moment (ms) seen from lat / lon (degrees): e = height above the horizon (with the air's bending near the
 *  horizon), az = direction, clockwise from north. Low-precision solar position (about 0.01°), plenty for a plan. */
function sunPos(ms, lat, lon) {
  const d = ms / 86400000 - 10957.5; // days since 1 Jan 2000, 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * SUN_R, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * SUN_R, ob = (23.439 - 0.00000036 * d) * SUN_R;
  const ra = Math.atan2(Math.cos(ob) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(ob) * Math.sin(L));
  const H = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * SUN_R - ra, la = lat * SUN_R;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H)) / SUN_R;
  const az = (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la) - Math.tan(dec) * Math.cos(la)) / SUN_R + 180 + 360) % 360;
  const ref = el > -1 ? 1.02 / Math.tan((el + 10.3 / (el + 5.11)) * SUN_R) / 60 : 0;
  return { e: el + ref, az };
}

/** The moon at a moment, seen from lat / lon: e (with the air's bending), az (clockwise from north), and f = how much of it is
 *  lit (0 new, 1 full), waxing = growing. Low-precision lunar position (about 0.3°), plenty for a plan. */
function moonPos(ms, lat, lon) {
  const d = ms / 86400000 - 10957.5, ob = 23.4397 * SUN_R;
  const L = (218.316 + 13.176396 * d) * SUN_R, M = (134.963 + 13.064993 * d) * SUN_R, F = (93.272 + 13.22935 * d) * SUN_R;
  const l = L + 6.289 * SUN_R * Math.sin(M), b = 5.128 * SUN_R * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
  const ra = Math.atan2(Math.sin(l) * Math.cos(ob) - Math.tan(b) * Math.sin(ob), Math.cos(l));
  const dec = Math.asin(Math.sin(b) * Math.cos(ob) + Math.cos(b) * Math.sin(ob) * Math.sin(l));
  const la = lat * SUN_R, H = (280.16 + 360.9856235 * d + lon) * SUN_R - ra;
  let h = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  if (h > -0.05) h += (0.017 * SUN_R) / Math.tan(h + (10.26 * SUN_R) / (h + 5.1 * SUN_R));
  const az = (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la) - Math.tan(dec) * Math.cos(la)) / SUN_R + 180 + 360) % 360;
  // how much is lit: the angle sun - earth - moon
  const sM = (357.5291 + 0.98560028 * d) * SUN_R, sL = sM + (1.9148 * Math.sin(sM) + 0.02 * Math.sin(2 * sM)) * SUN_R + 102.9372 * SUN_R + Math.PI;
  const sra = Math.atan2(Math.sin(sL) * Math.cos(ob), Math.cos(sL)), sdec = Math.asin(Math.sin(ob) * Math.sin(sL)), sd = 149598000;
  const phi = Math.acos(Math.max(-1, Math.min(1, Math.sin(sdec) * Math.sin(dec) + Math.cos(sdec) * Math.cos(dec) * Math.cos(sra - ra))));
  const inc = Math.atan2(sd * Math.sin(phi), dist - sd * Math.cos(phi));
  const ang = Math.atan2(Math.cos(sdec) * Math.sin(sra - ra), Math.sin(sdec) * Math.cos(dec) - Math.cos(sdec) * Math.sin(dec) * Math.cos(sra - ra));
  return { e: h / SUN_R, az, f: (1 + Math.cos(inc)) / 2, waxing: ang < 0 };
}

/** The moon drawn in its phase (an SVG at cx, cy, radius r): the lit part on its side (mirrored south of the equator). */
function moonSvg(f, waxing, r, south) {
  const w = Math.abs(1 - 2 * f) * r, flip = waxing !== south ? "" : ` transform="scale(-1,1) translate(${-2 * r - 4},0)"`, c = r + 2;
  const lit = f > 0.99 ? `<circle cx="${c}" cy="${c}" r="${r}" class="ml"/>` : f < 0.01 ? "" : `<path class="ml"${flip} d="M${c},${c - r} A${r},${r} 0 0 1 ${c},${c + r} A${w.toFixed(2)},${r} 0 0 ${f < 0.5 ? 0 : 1} ${c},${c - r}Z"/>`;
  return `<svg viewBox="0 0 ${2 * c} ${2 * c}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" class="md"/>${lit}<circle cx="${c}" cy="${c}" r="${r}" class="mo"/></svg>`;
}

/** Minutes the time zone is ahead of UTC at a moment (0 when the zone is unknown). */
function sunTzOff(ms, tz) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60000) * 60000) / 60000);
  } catch (_) {
    return 0;
  }
}

/** The moment (ms) the home's day starts, for the day that holds ms. */
function sunDayStart(ms, tz) {
  const off = sunTzOff(ms, tz) * 60000, loc = ms + off;
  const start = loc - (((loc % 86400000) + 86400000) % 86400000) - off;
  return start + (off - sunTzOff(start, tz) * 60000); // the zone may change its offset that day (summer time)
}

Object.assign(DeviceFloorplanCard.prototype, {
  /** The time the sun is worked out for: the moment being replayed, or now; in the card editor's preview (DN-1),
   *  Day = today at 14:00 and Night = tonight at 22:00, the home's time. */
  _sunT() {
    if (this._dnPv) {
      const loc = this._sunLoc() || {};
      return sunDayStart(Date.now(), loc.tz) + (this._dnPv === "night" ? 22 : 14) * 3600000;
    }
    return this._now();
  },

  /** DN-1: the card editor's Preview (Day / Live / Night), only on a card shown in the editor's preview. */
  _dnPreviewSet(mode) {
    const m = mode === "day" || mode === "night" ? mode : null;
    if (this._dnPv === m) return;
    this._dnPv = m;
    this._sunMemo = this._sunDayMemo = this._moonMemo = this._moonPassMemo = null;
    if (this._a) this._update(true);
  },

  /** The home's location from Home Assistant, or null. */
  _sunLoc() {
    const c = (this._hass && this._hass.config) || {}, lat = Number(c.latitude), lon = Number(c.longitude);
    return Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? { lat, lon, tz: c.time_zone || undefined } : null;
  },

  /** The sun now: { e, az, t } (or from sun.sun when the home has no location; null when neither is known). */
  _sun() {
    const loc = this._sunLoc();
    if (!loc) {
      const s = this._hass && this._hass.states["sun.sun"], at = (s && s.attributes) || {};
      return at.elevation != null && at.azimuth != null ? { e: Number(at.elevation), az: Number(at.azimuth), t: this._sunT(), rising: !!at.rising } : null;
    }
    const t = Math.floor(this._sunT() / SUN_STEP) * SUN_STEP, key = `${t}|${loc.lat}|${loc.lon}`;
    if (this._sunMemo && this._sunMemo.key === key) return this._sunMemo.v;
    const p = sunPos(t, loc.lat, loc.lon), v = { e: Math.round(p.e * 10) / 10, az: Math.round(p.az * 10) / 10, t, rising: sunPos(t + 600000, loc.lat, loc.lon).e > p.e };
    this._sunMemo = { key, v };
    return v;
  },

  /** The sun's day (the home's day of _sunT): { rise, set (ms or null), path: [[t, e, az]] above the horizon }. */
  _sunDay() {
    const loc = this._sunLoc();
    if (!loc) return null;
    const d0 = sunDayStart(this._sunT(), loc.tz), key = `${d0}|${loc.lat}|${loc.lon}`;
    if (this._sunDayMemo && this._sunDayMemo.key === key) return this._sunDayMemo.v;
    const H = -0.833, at = (t) => sunPos(t, loc.lat, loc.lon), step = 600000, path = [];
    let rise = null, set = null, prev = null;
    const edge = (a, b) => { // the moment between a and b the sun crosses the horizon
      for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if ((at(m).e > H) === (at(a).e > H)) a = m; else b = m; }
      return (a + b) / 2;
    };
    for (let t = d0; t <= d0 + 86400000; t += step) {
      const p = at(t);
      if (prev) {
        if (prev.e <= H && p.e > H && rise == null) { rise = edge(t - step, t); const q = at(rise); path.push([rise, Math.max(0, q.e), q.az]); }
        if (prev.e > H && p.e <= H && set == null) { set = edge(t - step, t); const q = at(set); path.push([set, Math.max(0, q.e), q.az]); }
      }
      if (p.e > H) path.push([t, Math.max(0, p.e), p.az]);
      prev = p;
    }
    path.sort((x, y) => x[0] - y[0]);
    const v = { rise, set, path, d0 };
    this._sunDayMemo = { key, v };
    return v;
  },

  /** The moon now: { e, az, f, waxing, t } (null without the home's location). */
  _moon() {
    const loc = this._sunLoc();
    if (!loc) return null;
    const t = Math.floor(this._sunT() / SUN_STEP) * SUN_STEP, key = `${t}|${loc.lat}|${loc.lon}`;
    if (this._moonMemo && this._moonMemo.key === key) return this._moonMemo.v;
    const p = moonPos(t, loc.lat, loc.lon), v = { e: Math.round(p.e * 10) / 10, az: Math.round(p.az * 10) / 10, f: p.f, waxing: p.waxing, t };
    this._moonMemo = { key, v };
    return v;
  },

  /** The moon's pass this night: while it is up the one it is on, else the next one. { rise, set, up, path: [[t, e, az]] }. */
  _moonPass() {
    const loc = this._sunLoc();
    if (!loc) return null;
    const T = this._sunT(), b = Math.floor(T / 600000) * 600000, key = `${b}|${loc.lat}|${loc.lon}`;
    if (this._moonPassMemo && this._moonPassMemo.key === key) return this._moonPassMemo.v;
    const at = (t) => moonPos(t, loc.lat, loc.lon).e > 0, step = 600000, lim = 30 * 3600000;
    const edge = (a, c) => { for (let i = 0; i < 18; i++) { const m = (a + c) / 2; if (at(m) === at(a)) a = m; else c = m; } return (a + c) / 2; };
    const up = at(T);
    let rise = null, set = null;
    if (up) {
      for (let t = T; t > T - lim; t -= step) if (!at(t - step)) { rise = edge(t - step, t); break; }
    } else {
      for (let t = T; t < T + lim; t += step) if (at(t + step)) { rise = edge(t, t + step); break; }
    }
    if (rise != null) for (let t = Math.max(T, rise); t < rise + lim; t += step) if (!at(t + step)) { set = edge(t, t + step); break; }
    const path = [];
    if (rise != null && set != null) {
      for (let t = rise; t < set; t += step) { const p = moonPos(t, loc.lat, loc.lon); path.push([t, Math.max(0, p.e), p.az]); }
      const p = moonPos(set, loc.lat, loc.lon);
      path.push([set, 0, p.az]);
    }
    const v = { rise, set, up, path };
    this._moonPassMemo = { key, v };
    return v;
  },

  /** Day on the layer: the sun is above the horizon (or, without a location, sun.sun says so). */
  _sunUp() {
    const s = this._sun();
    return !!s && s.e > -0.833;
  },

  /** The Sun path layer is shown: Live or Comfort, turned on in Layers, True North set, the home's location known. */
  _sunPathOn(a) {
    const ov = this._overlay;
    return (ov === "live" || ov === "comfort") && this._layerOn(ov, "sunpath", false) && a && a.north != null && Number.isFinite(Number(a.north)) && !!this._sunLoc();
  },

  /** A clock time in the home's time zone, 12 or 24 hours as the user's HA profile says. */
  _sunClock(ms) {
    const loc = this._sunLoc() || {}, tf = ((this._hass && this._hass.locale) || {}).time_format;
    const o = { hour: "2-digit", minute: "2-digit", ...(tf === "24" ? { hourCycle: "h23" } : tf === "12" ? { hour12: true } : {}) };
    try {
      return new Date(ms).toLocaleTimeString(dfLocale(), { ...o, timeZone: loc.tz });
    } catch (_) {
      return new Date(ms).toLocaleTimeString(dfLocale(), o);
    }
  },

  /** Where the sun stands on the plan, in % of the plan: around the plan's middle, the horizon at its edges, a high sun
   *  a little further in (so the path stays near the edges and keeps clear of the rooms). */
  _sunXY(e, az, north) {
    const th = (north + az) * SUN_R, r = 1 - (0.38 * Math.max(0, e)) / 90;
    return [50 + Math.sin(th) * 46 * r, 50 - Math.cos(th) * 45 * r];
  },

  /** The layer on the plan (it zooms with the plan): the day's path, its hours, the sun now. */
  _sunPathHtml(a) {
    if (!this._sunPathOn(a)) return "";
    if (!this._sunUp()) return this._moonPathHtml(a);
    const day = this._sunDay(), sun = this._sun(), north = Number(a.north);
    if (!day || day.path.length < 2) return "";
    const pts = day.path.map(([, e, az]) => this._sunXY(e, az, north).map((v) => v.toFixed(2)).join(","));
    let html = `<svg class="sunp" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.join(" ")}"/></svg>`;
    const near = sun && sun.e > 0 ? sun.t : null;
    for (let h = 0; h < 24; h += 3) {
      const t = day.d0 + h * 3600000, p = day.path.find((x) => Math.abs(x[0] - t) < 1);
      if (!p || p[1] <= 0.5 || (near != null && Math.abs(near - t) < 2700000)) continue;
      const [x, y] = this._sunXY(p[1], p[2], north);
      html += `<div class="sunh" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%"><i></i><span>${cesc(this._sunClock(t))}</span></div>`;
    }
    if (sun && sun.e > 0) {
      const [x, y] = this._sunXY(sun.e, sun.az, north), flip = x > 62 ? " l" : "";
      const rays = Array.from({ length: 12 }, (_, i) => { const t = i * 30 * SUN_R, r1 = i % 2 ? 15 : 17; return `<line x1="${(20 + Math.cos(t) * 12).toFixed(1)}" y1="${(20 + Math.sin(t) * 12).toFixed(1)}" x2="${(20 + Math.cos(t) * r1).toFixed(1)}" y2="${(20 + Math.sin(t) * r1).toFixed(1)}"/>`; }).join("");
      html += `<div class="sunnow${flip}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%"><svg viewBox="0 0 40 40" aria-hidden="true"><g>${rays}</g><circle cx="20" cy="20" r="9"/></svg>
        <div class="sunchip"><b>${cesc(this._sunClock(sun.t))}</b><span>${dfT("sun.elev")} ${Math.round(sun.e)}°</span><span>${dfT("sun.az")} ${Math.round(sun.az)}°</span></div></div>`;
    }
    return html;
  },

  /** The layer at night: the moon's pass (its path, its hours) and the moon, in its phase; faded where it will rise. */
  _moonPathHtml(a) {
    const pass = this._moonPass(), moon = this._moon(), north = Number(a.north), loc = this._sunLoc();
    if (!pass || !moon || pass.path.length < 2) return "";
    const pts = pass.path.map(([, e, az]) => this._sunXY(e, az, north).map((v) => v.toFixed(2)).join(","));
    let html = `<svg class="sunp moonp" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.join(" ")}"/></svg>`;
    const near = pass.up ? moon.t : pass.rise;
    // its hours: every full 3 hours of the home's clock while it is up
    const d0 = sunDayStart(pass.rise, (loc || {}).tz);
    for (let t = d0; t < pass.set; t += 3 * 3600000) {
      if (t <= pass.rise || Math.abs(near - t) < 2700000) continue;
      const p = moonPos(t, loc.lat, loc.lon);
      if (p.e <= 0.5) continue;
      const [x, y] = this._sunXY(p.e, p.az, north);
      html += `<div class="sunh moon" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%"><i></i><span>${cesc(this._sunClock(t))}</span></div>`;
    }
    const south = loc && loc.lat < 0, svg = moonSvg(moon.f, moon.waxing, 9, south);
    if (pass.up && moon.e > 0) {
      const [x, y] = this._sunXY(moon.e, moon.az, north), flip = x > 62 ? " l" : "";
      html += `<div class="sunnow moonnow${flip}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%">${svg}
        <div class="sunchip"><b>${cesc(this._sunClock(moon.t))}</b><span>${dfT("sun.elev")} ${Math.round(moon.e)}°</span><span>${dfT("sun.az")} ${Math.round(moon.az)}°</span></div></div>`;
    } else {
      const [, e, az] = pass.path[0], [x, y] = this._sunXY(e, az, north);
      html += `<div class="sunnow moonnow wait" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%" title="${cesc(`${dfT("moon.rise")} ${this._sunClock(pass.rise)}`)}">${svg}</div>`;
    }
    return html;
  },

  /** The moon's phase by name (eight, each an eighth of the cycle). */
  _moonName(m) {
    const p = m.waxing ? Math.acos(1 - 2 * m.f) / (2 * Math.PI) : 1 - Math.acos(1 - 2 * m.f) / (2 * Math.PI);
    return dfT(`moon.p${Math.round(p * 8) % 8}`);
  },

  /** The two pieces on the plan's frame (they stay put when zoomed), as in John's approved mock-up: the card with sunrise,
   *  sunset and daylight bottom left, the compass bottom right. When something already sits in that corner (the Layers
   *  group, the floor picker, a floating Overlay Bar), they stay in their corner and sit just above it, or beside a bar
   *  on that side (John 17 Dec 23:12, option B): the caller puts them into that corner's group. { box, cmp } or null. */
  _sunCorner(a) {
    if (!this._sunPathOn(a)) return null;
    const day = this._sunDay();
    if (!day) return null;
    const north = Number(a.north), len = day.rise != null && day.set != null ? day.set - day.rise : day.path.length ? 86400000 : 0;
    const hm = `${Math.floor(len / 3600000)}h ${String(Math.round((len % 3600000) / 60000)).padStart(2, "0")}m`;
    const item = (icon, k, v) => `<div class="sunit"><ha-icon icon="${icon}"></ha-icon><div><span>${dfT(k)}</span><b>${cesc(v)}</b></div></div>`;
    let moonBox = "";
    if (!this._sunUp()) {
      // at night, the same card for the moon: moonrise, moonset, its phase
      const pass = this._moonPass(), moon = this._moon(), loc = this._sunLoc() || {};
      if (pass && moon) {
        const clk = (t) => (t != null ? this._sunClock(t) : "–");
        moonBox = `<div class="sunbox moonbox">${item("mdi:weather-moonset-up", "moon.rise", clk(pass.rise))}${item("mdi:weather-moonset-down", "moon.set", clk(pass.set))}<div class="sunit"><span class="mph">${moonSvg(moon.f, moon.waxing, 9, loc.lat < 0)}</span><div><span>${dfT("moon.phase")}</span><b>${cesc(`${this._moonName(moon)} · ${Math.round(moon.f * 100)}%`)}</b></div></div></div>`;
      }
    }
    return {
      box: moonBox || `<div class="sunbox">${item("mdi:weather-sunset-up", "sun.rise", day.rise != null ? this._sunClock(day.rise) : "–")}${item("mdi:weather-sunset-down", "sun.set", day.set != null ? this._sunClock(day.set) : "–")}${item("mdi:white-balance-sunny", "sun.day", hm)}</div>`,
      cmp: `<div class="suncmp" title="${dfT("sun.north")}"><svg viewBox="0 0 40 40" aria-hidden="true" style="transform:rotate(${north}deg)"><polygon points="20,9 27,31 20,26"/><polygon points="20,9 13,31 20,26"/></svg><span style="transform:translate(-50%,-50%) rotate(${north}deg) translateY(-30px) rotate(${-north}deg)">N</span></div>`,
    };
  },
});
