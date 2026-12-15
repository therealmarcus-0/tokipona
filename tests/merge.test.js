// Tests for mergeProfiles: combining two devices' copies of the same profile.
const test = require("node:test");
const assert = require("node:assert/strict");
const St = require("../js/storage.js");
const S = require("../js/srs.js");

const T = (s) => new Date(s + "T15:00:00").getTime();

// Two copies of one profile that diverged (like a phone and a PC).
function pair() {
  const base = St.createProfile("Marcus", "🐸", T("2026-12-01"));
  const a = JSON.parse(JSON.stringify(base));
  const b = JSON.parse(JSON.stringify(base));
  return [a, b];
}

test("cards: keeps the copy with more reviews, and cards from both sides", () => {
  const [a, b] = pair();
  const c = S.newCard("toki", "rec");
  a.cards[c.id] = S.grade(c, S.GOOD, T("2026-12-14"));
  b.cards[c.id] = S.grade(S.grade(c, S.GOOD, T("2026-12-14")), S.GOOD, T("2026-12-14"));
  b.cards["moku:rec"] = S.newCard("moku", "rec");
  const m = St.mergeProfiles(a, b);
  assert.equal(m.cards["toki:rec"].reps, 2);
  assert.ok(m.cards["moku:rec"]);
});

test("lessons/tests: done/passed if done on either device, best = higher", () => {
  const [a, b] = pair();
  a.lessons.u1l1 = { done: true, best: 70, times: 1 };
  b.lessons.u1l1 = { done: true, best: 95, times: 1 };
  b.lessons.u1l2 = { done: true, best: 80, times: 1 };
  a.tests.u1 = { passed: false, best: 60 };
  b.tests.u1 = { passed: true, best: 85 };
  const m = St.mergeProfiles(a, b);
  assert.equal(m.lessons.u1l1.best, 95);
  assert.ok(m.lessons.u1l2.done);
  assert.deepEqual(m.tests.u1, { passed: true, best: 85 });
});

test("xp, daily xp, stats never go down; starred is a union", () => {
  const [a, b] = pair();
  St.addXP(a, 30, T("2026-12-14"));
  St.addXP(b, 50, T("2026-12-15"));
  a.stats = { answered: 10, correct: 8 };
  b.stats = { answered: 4, correct: 4 };
  a.starred = ["telo"];
  b.starred = ["telo", "kili"];
  const m = St.mergeProfiles(a, b);
  assert.equal(m.xp, 50);
  assert.deepEqual(m.xpByDay, { "2026-12-14": 30, "2026-12-15": 50 });
  assert.deepEqual(m.stats, { answered: 10, correct: 8 });
  assert.deepEqual(m.starred.sort(), ["kili", "telo"]);
});

test("streak comes from the copy that studied most recently; longest = max", () => {
  const [a, b] = pair();
  a.streak = { current: 9, longest: 9, lastDay: "2026-12-10", freezes: 0, freezeWeek: "2026-12-07" };
  b.streak = { current: 2, longest: 4, lastDay: "2026-12-14", freezes: 1, freezeWeek: "2026-12-14" };
  const m = St.mergeProfiles(a, b);
  assert.equal(m.streak.current, 2);
  assert.equal(m.streak.lastDay, "2026-12-14");
  assert.equal(m.streak.longest, 9);
});

test("settings/name come from the most recently edited copy", () => {
  const [a, b] = pair();
  a.settings.dailyGoal = 50;
  a.updatedAt = T("2026-12-10");
  b.name = "jan Mako";
  b.settings.dailyGoal = 20;
  b.updatedAt = T("2026-12-12");
  const m = St.mergeProfiles(a, b);
  assert.equal(m.name, "jan Mako");
  assert.equal(m.settings.dailyGoal, 20);
});

test("merge does not modify its inputs and is stable when repeated", () => {
  const [a, b] = pair();
  St.addXP(a, 5, T("2026-12-14"));
  b.lessons.u1l1 = { done: true, best: 90, times: 1 };
  const snapA = JSON.stringify(a), snapB = JSON.stringify(b);
  const m1 = St.mergeProfiles(a, b);
  assert.equal(JSON.stringify(a), snapA);
  assert.equal(JSON.stringify(b), snapB);
  const m2 = St.mergeProfiles(m1, b);
  assert.deepEqual(m2, m1);
});

test("progress never goes down: random divergent histories", () => {
  for (let trial = 0; trial < 200; trial++) {
    const [a, b] = pair();
    const words = ["toki", "pona", "jan", "moku", "telo"];
    for (const p of [a, b]) {
      for (let i = 0; i < 15; i++) {
        const w = words[Math.floor(Math.random() * words.length)] + ":rec";
        const c = p.cards[w] || S.newCard(w.split(":")[0], "rec");
        p.cards[w] = S.grade(c, 1 + Math.floor(Math.random() * 4), T("2026-12-14"));
        St.addXP(p, 1 + Math.floor(Math.random() * 5), T("2026-12-1" + Math.floor(Math.random() * 6)));
      }
    }
    const m = St.mergeProfiles(a, b);
    for (const p of [a, b]) {
      assert.ok(m.xp >= p.xp);
      for (const [id, c] of Object.entries(p.cards)) assert.ok(m.cards[id].reps >= c.reps);
      for (const [d, v] of Object.entries(p.xpByDay)) assert.ok(m.xpByDay[d] >= v);
    }
    St.validateProfile(m); // the merged profile is still valid
  }
});

test("parseCloudProfile rejects damaged cloud copies", () => {
  assert.throws(() => St.parseCloudProfile("{nope"), /damaged/);
  assert.throws(() => St.parseCloudProfile(JSON.stringify({ id: "p_a", name: "x", xp: "lots" })), /damaged/);
  const good = St.createProfile("Marcus", "🐸");
  assert.equal(St.parseCloudProfile(JSON.stringify(good)).name, "Marcus");
});

test("merge is symmetric: both devices end up with identical data", () => {
  for (let trial = 0; trial < 300; trial++) {
    const [a, b] = pair();
    const words = ["toki", "pona", "jan"];
    for (const p of [a, b]) {
      for (let i = 0; i < 8; i++) {
        const w = words[Math.floor(Math.random() * 3)];
        const c = p.cards[w + ":rec"] || S.newCard(w, "rec");
        p.cards[c.id] = S.grade(c, 1 + Math.floor(Math.random() * 4), T("2026-12-14"));
        St.addXP(p, 1, T("2026-12-1" + (4 + Math.floor(Math.random() * 2)))); // often the same lastDay → streak ties
      }
      if (Math.random() < 0.5) p.starred.push(words[Math.floor(Math.random() * 3)]);
      if (Math.random() < 0.3) p.settings.dailyGoal = 10 + Math.floor(Math.random() * 50); // same updatedAt → tie
    }
    const ab = St.mergeProfiles(a, b), ba = St.mergeProfiles(b, a);
    assert.equal(St.stableStringify(ab), St.stableStringify(ba), "trial " + trial);
  }
});

test("stableStringify ignores key order", () => {
  assert.equal(St.stableStringify({ b: 1, a: { d: [2, { y: 1, x: 2 }], c: 3 } }), St.stableStringify({ a: { c: 3, d: [2, { x: 2, y: 1 }] }, b: 1 }));
});
