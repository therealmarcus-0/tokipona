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
  assert.equal(r.correct, false); // transposition = 2 edits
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
