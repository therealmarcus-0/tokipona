// Checks data/course.js against data/words.js. Run:  node tools/validate-course.mjs
// Exits with code 1 if there are errors, so it can be used before committing.
//
// Checks:
//   - every lesson word exists in the dictionary
//   - every pu word is taught exactly once (except the `skipped` list)
//   - example sentences only use words already taught (names = Capitalised = OK)
//   - ids are unique, vocab sets only use real words, sitelen groups are real units

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Run the two browser data files in a sandbox that has a fake `window`.
const sandbox = { window: {} };
vm.createContext(sandbox);
for (const f of ["data/words.js", "data/course.js", "data/glosses.js"]) {
  vm.runInContext(readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f });
}
const { WORDS, COURSE, VOCAB_SETS, GLOSSES } = sandbox.window;

const errors = [];
const warn = [];
const taught = new Map(); // word -> lesson id
const ids = new Set();
const known = new Set();
let sentenceCount = 0;

for (const unit of COURSE.units) {
  if (ids.has(unit.id)) errors.push(`duplicate id ${unit.id}`);
  ids.add(unit.id);
  for (const lesson of unit.lessons) {
    if (ids.has(lesson.id)) errors.push(`duplicate id ${lesson.id}`);
    ids.add(lesson.id);
    if (!lesson.words.length) errors.push(`${lesson.id}: no words`);
    for (const w of lesson.words) {
      if (!WORDS[w]) errors.push(`${lesson.id}: "${w}" is not in the dictionary`);
      if (taught.has(w)) errors.push(`${lesson.id}: "${w}" already taught in ${taught.get(w)}`);
      taught.set(w, lesson.id);
      known.add(w);
    }
    if ((lesson.sentences || []).length < 3) warn.push(`${lesson.id}: fewer than 3 sentences`);
    for (const s of lesson.sentences || []) {
      sentenceCount++;
      for (const tp of [s.tp, ...(s.alt || [])]) {
        for (const tok of tp.split(/\s+/)) {
          if (/^[A-Z]/.test(tok)) continue; // a name
          if (!known.has(tok)) errors.push(`${lesson.id}: sentence "${tp}" uses "${tok}" before it's taught`);
        }
      }
      if (!s.en) errors.push(`${lesson.id}: sentence "${s.tp}" has no English`);
    }
  }
}

const pu = Object.values(WORDS).filter((w) => w.book === "pu").map((w) => w.word);
for (const w of pu) {
  if (!taught.has(w) && !COURSE.skipped.includes(w)) errors.push(`pu word "${w}" is never taught`);
}
for (const g of COURSE.sitelen.groups.flat()) {
  if (!COURSE.units.some((u) => u.id === g)) errors.push(`sitelen group refers to unknown unit ${g}`);
}
for (const set of VOCAB_SETS) {
  for (const w of set.words) if (!WORDS[w]) errors.push(`vocab set ${set.id}: "${w}" not in dictionary`);
}
for (const w of taught.keys()) {
  if (!WORDS[w]?.glyph) warn.push(`"${w}" has no sitelen pona glyph`);
}
// Every course word needs a short gloss: 1–3 items, each a few words at most.
for (const w of taught.keys()) {
  const g = GLOSSES[w];
  if (!g) { errors.push(`"${w}" has no short gloss in data/glosses.js`); continue; }
  const items = g.split(",").map((x) => x.trim());
  if (items.length > 3) errors.push(`gloss for "${w}" has more than 3 items: ${g}`);
  if (items.some((x) => x.split(" ").length > 6)) errors.push(`gloss for "${w}" is too long: ${g}`);
}
for (const w of Object.keys(GLOSSES)) if (!taught.has(w)) warn.push(`gloss for "${w}" but it isn't taught`);

const lessons = COURSE.units.reduce((n, u) => n + u.lessons.length, 0);
console.log(`${COURSE.units.length} units, ${lessons} lessons, ${taught.size} words taught, ${sentenceCount} sentences`);
warn.forEach((w) => console.log("warning:", w));
errors.forEach((e) => console.log("ERROR:", e));
console.log(errors.length ? `${errors.length} error(s)` : "0 errors ✔");
process.exit(errors.length ? 1 : 0);
