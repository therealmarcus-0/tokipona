const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../js/srs.js");

const NOW = new Date("2026-12-14T15:00:00").getTime();
const MIN = 60 * 1000;
const day = (n) => S.addDays(S.startOfDay(NOW), n);

test("new card: Good → 10 min step, Good again → graduates to tomorrow", () => {
  let c = S.newCard("toki", "rec");
  c = S.grade(c, S.GOOD, NOW);
  assert.equal(c.state, "learning");
  assert.equal(c.due, NOW + 10 * MIN);
  c = S.grade(c, S.GOOD, NOW);
  assert.equal(c.state, "review");
  assert.equal(c.interval, 1);
  assert.equal(c.due, day(1));
});

test("new card: Again → 1 min, Easy → 4 days", () => {
  const c0 = S.newCard("toki", "rec");
  assert.equal(S.grade(c0, S.AGAIN, NOW).due, NOW + MIN);
  const e = S.grade(c0, S.EASY, NOW);
  assert.equal(e.state, "review");
  assert.equal(e.interval, 4);
});

test("review intervals grow with ease; Hard/Good/Easy ordered", () => {
  const c = { ...S.newCard("a", "rec"), state: "review", interval: 10, ease: 2.5 };
  const h = S.grade(c, S.HARD, NOW), g = S.grade(c, S.GOOD, NOW), e = S.grade(c, S.EASY, NOW);
  assert.equal(h.interval, 12);
  assert.equal(g.interval, 25);
  assert.equal(e.interval, 33);
  assert.ok(h.ease < 2.5 && e.ease > 2.5 && g.ease === 2.5);
});

test("interval always moves forward at least one day", () => {
  const c = { ...S.newCard("a", "rec"), state: "review", interval: 1, ease: 1.3 };
  assert.equal(S.grade(c, S.HARD, NOW).interval, 2);
});

test("lapse: Again on review → relearning, ease drops, interval halves, then back to review", () => {
  const c = { ...S.newCard("a", "rec"), state: "review", interval: 20, ease: 2.5 };
  const l = S.grade(c, S.AGAIN, NOW);
  assert.equal(l.state, "relearning");
  assert.equal(l.lapses, 1);
  assert.equal(l.ease, 2.3);
  assert.equal(l.due, NOW + 10 * MIN);
  const back = S.grade(l, S.GOOD, NOW);
  assert.equal(back.state, "review");
  assert.equal(back.interval, 10);
});

test("ease never goes below 1.3 and leech flag after 8 lapses", () => {
  let c = { ...S.newCard("a", "rec"), state: "review", interval: 5, ease: 1.35, lapses: 7 };
  c = S.grade(c, S.AGAIN, NOW);
  assert.equal(c.ease, 1.3);
  assert.equal(c.leech, true);
});

test("grade does not mutate the input card and rejects bad ratings", () => {
  const c = S.newCard("a", "rec");
  const snap = JSON.stringify(c);
  S.grade(c, S.GOOD, NOW);
  assert.equal(JSON.stringify(c), snap);
  assert.throws(() => S.grade(c, 0, NOW));
  assert.throws(() => S.grade(c, 5, NOW));
});

test("isDue: new cards are never 'due'; learning card due after its time", () => {
  const c = S.newCard("a", "rec");
  assert.equal(S.isDue(c, NOW), false);
  const l = S.grade(c, S.AGAIN, NOW);
  assert.equal(S.isDue(l, NOW), false);
  assert.equal(S.isDue(l, NOW + MIN), true);
});

test("previewLabel gives readable times", () => {
  const c = S.newCard("a", "rec");
  assert.equal(S.previewLabel(c, S.AGAIN, NOW), "1 min");
  assert.equal(S.previewLabel(c, S.GOOD, NOW), "10 min");
  assert.match(S.previewLabel(c, S.EASY, NOW), /days/);
});

test("previewLabel for review cards shows the interval in days", () => {
  assert.equal(S.previewLabel(S.newCard("a", "rec"), S.EASY, NOW), "4 days");
});
