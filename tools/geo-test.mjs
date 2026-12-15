// Align on map: tests of the maths (DF_GEO in src/shared/20-basemap.js). Run: node tools/geo-test.mjs
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/shared/20-basemap.js", import.meta.url), "utf8");
const DF_GEO = new Function(`${src.slice(0, src.indexOf("/** Map sources."))}; return DF_GEO;`)();
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log("FAIL", msg); } };
const near = (a, b, e, msg) => ok(Math.abs(a - b) <= e, `${msg}: ${a} vs ${b}`);
const angNear = (a, b, e, msg) => ok(Math.min(Math.abs(a - b) % 360, 360 - (Math.abs(a - b) % 360)) <= e, `${msg}: ${a} vs ${b}`);

// 1. Projection round trips and metres per pixel at several latitudes and zooms
for (const lat of [-60, -33.9, 0, 37.98, 51.5, 69.6]) {
  for (const lon of [-122.4, 0, 23.7, 179.9]) {
    const [la, lo] = DF_GEO.fromU(DF_GEO.toU(lat, lon));
    near(la, lat, 1e-9, `lat round trip ${lat}`);
    near(lo, lon, 1e-9, `lon round trip ${lon}`);
  }
  for (const z of [3, 12.5, 17, 20.3]) {
    // a metre on the ground, measured through the projection, against the metres-per-pixel formula
    const u0 = DF_GEO.toU(lat, 10), k = DF_GEO.mPerU(lat), px = 256 * 2 ** z;
    near((1 / k) * px * DF_GEO.mpp(lat, z), 1, 1e-9, `mpp at ${lat}° z${z}`);
    ok(u0[0] >= 0 && u0[0] <= 1 && u0[1] >= 0 && u0[1] <= 1, `units in 0..1 at ${lat}`);
  }
}
near(DF_GEO.mpp(0, 0), 156543.03392804097, 1e-6, "mpp at the equator, zoom 0");

// 2. Plan points to the map and back, turned and placed
for (const [lat, lon, r] of [[37.98, 23.72, 18], [51.5, -0.12, 271.5], [-33.9, 151.2, 0], [64.1, -21.9, 359.9]]) {
  for (const p of [[0, 0], [9, -5.6], [-12.3, 7.7]]) {
    const q = DF_GEO.uToPlan(DF_GEO.planToU(p, lat, lon, r), lat, lon, r);
    near(q[0], p[0], 1e-6, `plan x round trip at ${lat}/${r}`);
    near(q[1], p[1], 1e-6, `plan y round trip at ${lat}/${r}`);
  }
  // distances are kept (the measured size never changes)
  const a = DF_GEO.planToU([-9, -5.6], lat, lon, r), b = DF_GEO.planToU([9, -5.6], lat, lon, r), k = DF_GEO.mPerU(lat);
  near(Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * k), 18, 1e-4, `18 m wall stays 18 m at ${lat}`);
}

// 3. North: a plan turned 18° clockwise on a north-up map has north at 342°; wraparound
near(DF_GEO.north(18), 342, 1e-9, "turn 18° → north 342°");
near(DF_GEO.north(0), 0, 1e-9, "turn 0° → north 0°");
near(DF_GEO.north(-90), 90, 1e-9, "turn −90° → north 90°");
near(DF_GEO.north(720), 0, 1e-9, "turn 720° wraps");
near(DF_GEO.wrap(-15), 345, 1e-9, "wrap −15");
near(DF_GEO.wrap(360), 0, 1e-9, "wrap 360");
near(DF_GEO.turnOf(DF_GEO.north(123.4)), 123.4, 1e-9, "turn ↔ north");
// In a property: plan north = site north − its turn on the site; the site north from a house plan = plan north + turn
near(DF_GEO.wrap(300 - 35), 265, 1e-9, "site 300°, building +35° → 265°");
near(DF_GEO.wrap(300 + 15), 315, 1e-9, "site 300°, building −15° → 315°");
const mainNorth = DF_GEO.north(18), houseTurn = 12; // the house turned 12° on the site
near(DF_GEO.wrap(mainNorth + houseTurn), 354, 1e-9, "main 342° + house turn 12° → site 354°");
near(DF_GEO.wrap(DF_GEO.wrap(mainNorth + houseTurn) - houseTurn), mainNorth, 1e-9, "applied once, not twice");

// 4. Match a wall, both directions, with the scale kept
const lat0 = 37.9838, lon0 = 23.7275, W = 18, H = 11.2;
for (const r of [18, 200, 342.5]) {
  const A = [-W / 2, -H / 2], B = [W / 2, -H / 2]; // the top wall of the plan
  const ua = DF_GEO.planToU(A, lat0, lon0, r), ub = DF_GEO.planToU(B, lat0, lon0, r);
  const m = DF_GEO.matchWall(A, B, ua, ub);
  angNear(m.r, r, 1e-6, `match a wall: turn ${r}`);
  near(m.lat, lat0, 1e-9, `match a wall: lat (${r})`);
  near(m.lon, lon0, 1e-9, `match a wall: lon (${r})`);
  near(m.lp, W, 1e-9, "plan length");
  // the map points the other way round: the plan turns 180°, A still on the map's first point
  const back = DF_GEO.matchWall(A, B, ub, ua);
  angNear(back.r, DF_GEO.wrap(r + 180), 1e-6, `reversed: 180° (${r})`);
  const a2 = DF_GEO.planToU(A, back.lat, back.lon, back.r);
  near(a2[0], ub[0], 1e-12, "reversed: A anchored x");
  near(a2[1], ub[1], 1e-12, "reversed: A anchored y");
}
// a map wall longer than on the plan: the measured size is kept, A anchored, the lengths reported
{
  const A = [2, -3], B = [8, -3], r = 30;
  const ua = DF_GEO.planToU(A, lat0, lon0, r);
  const k = DF_GEO.mPerU(lat0), dir = DF_GEO.rot([7.5, 0], r);
  const ub = [ua[0] + dir[0] / k, ua[1] + dir[1] / k];
  const m = DF_GEO.matchWall(A, B, ua, ub);
  angNear(m.r, r, 1e-6, "mismatch: turn still right");
  near(m.lp, 6, 1e-9, "mismatch: plan length 6 m");
  near(m.lm, 7.5, 1e-3, "mismatch: map length 7.5 m");
  const a2 = DF_GEO.planToU(A, m.lat, m.lon, m.r), b2 = DF_GEO.planToU(B, m.lat, m.lon, m.r);
  near(Math.hypot((b2[0] - a2[0]) * k, (b2[1] - a2[1]) * k), 6, 1e-3, "mismatch: the plan keeps 6 m");
  near(a2[0], ua[0], 1e-12, "mismatch: A on the map x");
}
// a plan covering only part of a building: a wall off the picture's centre still places it right
{
  const A = [-4, 3], B = [-4, -5], r = 95, la = -33.86, lo = 151.21;
  const m = DF_GEO.matchWall(A, B, DF_GEO.planToU(A, la, lo, r), DF_GEO.planToU(B, la, lo, r));
  angNear(m.r, r, 1e-6, "part of a building: turn");
  near(m.lat, la, 1e-9, "part of a building: lat");
}
// invalid: the same point twice, or a very short wall
ok(DF_GEO.matchWall([0, 0], [0.2, 0], DF_GEO.toU(lat0, lon0), DF_GEO.planToU([5, 0], lat0, lon0, 0)).err === "short", "short plan wall refused");
ok(DF_GEO.matchWall([0, 0], [5, 0], DF_GEO.toU(lat0, lon0), DF_GEO.toU(lat0, lon0)).err === "short", "same map point refused");

console.log(`${n - fails}/${n} geo checks passed`);
if (fails) process.exit(1);
