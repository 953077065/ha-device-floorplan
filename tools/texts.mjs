// Every text the Editor and the cards show to users, with where it lives (UI rule 26, PLAN H20).
// `node tools/texts.mjs` writes tools/texts.txt (not shipped), sorted by text, so "what does DF already say about
// this?" is one search before any new text or action is proposed. tools/build.mjs runs it on every build.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rows = [];
for (const dir of ["panel", "card"]) {
  for (const f of readdirSync(join(root, "src", dir)).filter((x) => x.endsWith(".js")).sort()) {
    readFileSync(join(root, "src", dir, f), "utf8").split("\n").forEach((line, i) => {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return;
      // string literals ("…" and the text parts of `…`), then the text between tags inside them
      for (const m of line.matchAll(/"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
        const lit = (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, "…");
        for (const piece of lit.split(/<[^>]*>/)) {
          const s = piece.replace(/\s+/g, " ").trim();
          // user text: starts with a capital or a quote mark, has a space and a letter, isn't code or CSS
          if (s.length < 4 || !/^[A-Z"“(…]/.test(s) || !/\s/.test(s) || /[{};=]|^[A-Z_]+$|mdi:|var\(|\bpx\b/.test(s)) continue;
          rows.push(`${s}\t${dir}/${f}:${i + 1}`);
        }
      }
    });
  }
}
const uniq = [...new Set(rows)].sort((a, b) => a.localeCompare(b));
writeFileSync(join(root, "tools", "texts.txt"), `${uniq.join("\n")}\n`);
console.log(`tools/texts.txt: ${uniq.length} texts`);
