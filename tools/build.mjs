// Joins the frontend source parts (src/card, src/panel) into the two files Home Assistant loads.
// `node tools/build.mjs` writes them; `node tools/build.mjs --check` fails if a joined file is out of date.
// 0.14 (L1): a bundle that uses dfT() also gets the translations (src/i18n: i18n.js and <lang>.json), after its first part.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as espree from "espree";

const root = new URL("..", import.meta.url).pathname;
const out = join(root, "custom_components/device_floorplan/frontend");
const targets = { card: "device-floorplan-card.js", panel: "device-floorplan-panel.js" };
const check = process.argv.includes("--check");

const i18nDir = join(root, "src", "i18n");
const langs = readdirSync(i18nDir).filter((f) => f.endsWith(".json")).sort();
const table = Object.fromEntries(langs.map((f) => [f.replace(/\.json$/, ""), JSON.parse(readFileSync(join(i18nDir, f), "utf8"))]));
const i18n = `\n// ---- translations (joined from src/i18n by tools/build.mjs: edit those files) ----\nconst DF_I18N = ${JSON.stringify(table)};\n${readFileSync(join(i18nDir, "i18n.js"), "utf8")}// ---- end of translations ----\n`;

// 0.15: src/shared parts go into both bundles, after their first part.
const sharedDir = join(root, "src", "shared");
const shared = readdirSync(sharedDir).filter((f) => f.endsWith(".js")).sort().map((f) => readFileSync(join(sharedDir, f), "utf8")).join("");

// 0.15.12: Re-Shape, the floorplan geometry engine (src/reshape, Apache-2.0), goes into the Editor's bundle (0.16.1: and the card's), with
// its licence line kept as code (RESHAPE) since comments are dropped.
const reshapeDir = join(root, "src", "reshape");
const reshape = readdirSync(reshapeDir).filter((f) => f.endsWith(".js")).sort().map((f) => readFileSync(join(reshapeDir, f), "utf8")).join("");

// The shipped files carry no comments: the sources keep every note for development; what users download is
// only code (smaller, nothing internal). Strings (CSS and HTML in templates) are left exactly as they are.
function stripComments(code) {
  const { comments } = espree.tokenize(code, { comment: true, range: true, ecmaVersion: "latest", sourceType: "script" });
  let out = "";
  let at = 0;
  for (const c of comments) {
    let [a, b] = c.range;
    // A comment alone on its line takes the whole line with it.
    const ls = code.lastIndexOf("\n", a - 1) + 1;
    const le = code.indexOf("\n", b);
    if (/^[ \t]*$/.test(code.slice(ls, a)) && /^[ \t]*$/.test(code.slice(b, le < 0 ? code.length : le))) {
      a = ls;
      b = le < 0 ? code.length : le + 1;
    } else if (/^[ \t]*$/.test(code.slice(b, le < 0 ? code.length : le))) {
      while (a > at && /[ \t]/.test(code[a - 1])) a--; // a comment at the end of a line: drop it and its spaces
    }
    out += code.slice(at, a);
    at = Math.max(at, b);
  }
  return (out + code.slice(at)).replace(/\n{3,}/g, "\n\n");
}

const version = (readFileSync(join(root, "custom_components/device_floorplan/manifest.json"), "utf8").match(/"version":\s*"([^"]+)"/) || [])[1];
const header = (name) => `// Device Floorplan ${version}: ${name}. Built from src/ by tools/build.mjs (comments are in the sources).\n`;

let stale = 0;
for (const [dir, file] of Object.entries(targets)) {
  const parts = readdirSync(join(root, "src", dir)).filter((f) => f.endsWith(".js")).sort();
  const texts = parts.map((f) => readFileSync(join(root, "src", dir, f), "utf8"));
  if (texts.some((t) => t.includes("dfT("))) texts.splice(1, 0, i18n);
  texts.splice(1, 0, `\n// ---- shared (joined from src/shared by tools/build.mjs) ----\n${shared}// ---- end of shared ----\n`);
  // 0.16.1: the card too (John 15 Dec): it reads the clean walls of a plan nobody has opened in the Editor since
  texts.splice(2, 0, `\n// ---- Re-Shape (joined from src/reshape; Apache-2.0, see LICENSE-ReShape and NOTICE) ----\n${reshape}// ---- end of Re-Shape ----\n`);
  // the Re-Shape notice stays in the shipped file (comments are stripped below): Apache License 2.0, section 4
  const reNotice = dir ? "// Includes Re-Shape (src/reshape), the floorplan geometry engine, Copyright 2026 John Kotrolos, licensed under the Apache License 2.0: see LICENSE-ReShape and NOTICE in custom_components/device_floorplan.\n" : "";
  const joined = header(dir === "card" ? "the Floorplan card and the Mobile card" : "the Floorplan Editor") + reNotice + stripComments(texts.join(""));
  const dest = join(out, file);
  if (check) {
    if (readFileSync(dest, "utf8") !== joined) {
      console.error(`${file} is out of date: run node tools/build.mjs`);
      stale++;
    }
  } else writeFileSync(dest, joined);
}
// UI rule 26 (H20): the list of every text users see, made at every build and every check
await import("./texts.mjs");
process.exit(stale ? 1 : 0);
