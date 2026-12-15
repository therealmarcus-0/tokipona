const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../js/answers.js");

test("meaningsFromDef splits and strips notes", () => {
  assert.deepEqual(A.meaningsFromDef("communicate, say, think; conversation, story; language"),
    ["communicate", "say", "think", "conversation", "story", "language"]);
  assert.deepEqual(A.meaningsFromDef("(particle) [marks the start of an indicative verb (statement)]"), []);
  assert.deepEqual(A.meaningsFromDef("to eat, drink; food"), ["eat", "drink", "food"]);
});

test("checkEnglish: case, punctuation, articles, any meaning", () => {
  const m = ["communicate", "say", "think", "language"];
  assert.equal(A.checkEnglish("  SAY! ", m).correct, true);
  assert.equal(A.checkEnglish("to think", m).correct, true);
  assert.equal(A.checkEnglish("the language", m).correct, true);
});

test("checkEnglish: one typo OK on long words only, wrong answers rejected", () => {
  const m = ["language", "say"];
  const r = A.checkEnglish("langauge", m);
  assert.equal(r.correct, true); // 2 typos allowed on 8+ letter words
  const r2 = A.checkEnglish("languge", m);
  assert.equal(r2.correct, true);
  assert.equal(r2.typo, true);
  assert.equal(A.checkEnglish("sat", m).correct, false); // short word, no typo allowance
  assert.equal(A.checkEnglish("water", m).correct, false);
  assert.equal(A.checkEnglish("", m).correct, false);
});

test("checkTokiPona: strict but ignores case/punctuation/spaces", () => {
  assert.equal(A.checkTokiPona("Mi moku.", ["mi moku"]).correct, true);
  assert.equal(A.checkTokiPona("mi   moku", ["mi moku"]).correct, true);
  assert.equal(A.checkTokiPona("sina moku", ["mi moku"]).correct, false);
  assert.equal(A.checkTokiPona("soweli", "soweli").correct, true);
  const t = A.checkTokiPona("sowel", "soweli");
  assert.equal(t.correct && t.typo, true);
  assert.equal(A.checkTokiPona("jo", "jan").correct, false);
});

test("levenshtein basics", () => {
  assert.equal(A.levenshtein("kitten", "sitting"), 3);
  assert.equal(A.levenshtein("", "abc"), 3);
});

// Real dictionary data for the generous tests.
global.window = {};
require("../data/words.js");
require("../data/glosses.js");
const WORDS = window.WORDS, GLOSSES = window.GLOSSES;
const ok = (word, answer) => A.checkEnglish(answer, A.acceptedMeanings(WORDS[word], GLOSSES[word])).correct;

test("generous: synonyms real speakers use are accepted", () => {
  assert.ok(ok("pona", "nice"));
  assert.ok(ok("pona", "OK"));
  assert.ok(ok("soweli", "dog"));
  assert.ok(ok("moku", "food"));
  assert.ok(ok("lipu", "book"));
  assert.ok(ok("toki", "hi"));
});

test("generous: word endings, extra words and typos", () => {
  assert.ok(ok("soweli", "animals"));
  assert.ok(ok("moku", "eating"));
  assert.ok(ok("moku", "eats"));
  assert.ok(ok("pona", "a good thing"));
  assert.ok(ok("toki", "lanugage"));
  assert.ok(ok("kasi", "plnat"));
});

test("generous but not silly: wrong or negated answers are rejected", () => {
  assert.ok(!ok("pona", "water"));
  assert.ok(!ok("pona", "bad"));
  assert.ok(!ok("pona", "not good"));
  assert.ok(!ok("soweli", "fish"));
  assert.ok(!ok("telo", "fire"));
  assert.ok(!ok("jan", "zzz"));
});

test("every course word has a short gloss that is itself accepted", () => {
  for (const [w, g] of Object.entries(GLOSSES)) {
    const first = A.meaningsFromDef(g)[0];
    if (!first) continue; // particles: description, not an answer
    assert.ok(ok(w, first), w + " → " + first);
  }
});

test("toki pona typo allowed, unless the typo is another real word", () => {
  const real = new Set(Object.keys(WORDS));
  assert.equal(A.checkTokiPona("pnoa", "pona", real).correct, true);
  assert.equal(A.checkTokiPona("pana", "pona", real).correct, false); // pana is a different word
  assert.equal(A.checkTokiPona("swoeli", "soweli", real).correct, true); // swapped letters = 1 typo
  assert.equal(A.checkTokiPona("sawalu", "soweli", real).correct, false); // too different
  assert.equal(A.checkTokiPona("sowel", "soweli", real).correct, true);
});
