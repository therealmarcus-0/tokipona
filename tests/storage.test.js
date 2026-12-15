const test = require("node:test");
const assert = require("node:assert/strict");
const St = require("../js/storage.js");

function fakeBackend(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}
const T = (s) => new Date(s + "T15:00:00").getTime();

test("first run loads an empty state", () => {
  const s = St.makeStore(fakeBackend()).load();
  assert.deepEqual(s.profiles, {});
});

test("save → load round trip keeps profiles separate", () => {
  const be = fakeBackend(), store = St.makeStore(be);
  const st = store.load();
  const a = St.createProfile("Marcus", "🐸"), b = St.createProfile("Anthony", "🐻");
  st.profiles[a.id] = a; st.profiles[b.id] = b;
  St.addXP(a, 10, T("2026-12-14"));
  store.save(st);
  const again = store.load();
  assert.equal(again.profiles[a.id].xp, 10);
  assert.equal(again.profiles[b.id].xp, 0);
});

test("corrupt saved data throws instead of being replaced", () => {
  const be = fakeBackend({ [St.KEY]: "{not json" });
  assert.throws(() => St.makeStore(be).load(), St.StoreError);
  assert.equal(be.m.get(St.KEY), "{not json"); // untouched
});

test("data from a newer schema is refused", () => {
  const be = fakeBackend({ [St.KEY]: JSON.stringify({ schema: 99, profiles: {} }) });
  assert.throws(() => St.makeStore(be).load(), /newer version/);
});

test("save surfaces quota errors as StoreError", () => {
  const be = { getItem: () => null, setItem: () => { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; } };
  assert.throws(() => St.makeStore(be).save({}), /storage is full/);
});

test("export → parseImport round trip", () => {
  const p = St.createProfile("Marcus", "🐸");
  p.cards["toki:rec"] = { ...require("../js/srs.js").newCard("toki", "rec"), state: "review", interval: 30 };
  p.friends.x = { name: "someone" };
  const { profile } = St.parseImport(St.exportProfile(p));
  assert.equal(profile.name, "Marcus");
  assert.deepEqual(profile.cards, p.cards);
  assert.deepEqual(profile.friends, {});
});

test("parseImport rejects bad files with friendly messages", () => {
  assert.throws(() => St.parseImport(""), /empty/);
  assert.throws(() => St.parseImport("hello"), /not valid JSON/);
  assert.throws(() => St.parseImport("{}"), /isn't a sona/);
  assert.throws(() => St.parseImport(JSON.stringify({ format: "sona-progress", schema: 2, profile: { id: "x", name: "a" } })), /newer/);
  assert.throws(() => St.parseImport(JSON.stringify({ format: "sona-progress", schema: 1, profile: { id: "x", name: " " } })), /name/);
});

test("importRestore backs up the old profile and doesn't mutate state", () => {
  const be = fakeBackend(), store = St.makeStore(be);
  const st = store.load();
  const p = St.createProfile("Marcus", "🐸"); p.xp = 500;
  st.profiles[p.id] = p;
  const imported = { ...JSON.parse(JSON.stringify(p)), xp: 5 };
  const next = St.importRestore(store, st, imported);
  assert.equal(next.profiles[p.id].xp, 5);
  assert.equal(st.profiles[p.id].xp, 500);
  assert.equal(store.backups()[0].profile.xp, 500);
});

test("importFriend stores a summary, refuses own file", () => {
  const st = { schema: 1, activeId: null, profiles: {} };
  const me = St.createProfile("Marcus", "🐸"), friend = St.createProfile("Anthony", "🐻");
  st.profiles[me.id] = me;
  friend.cards = { "a:rec": { word: "a", state: "review", interval: 30 }, "a:prod": { word: "a", state: "learning", interval: 0 } };
  const next = St.importFriend(st, me.id, friend, Date.now());
  const f = next.profiles[me.id].friends[friend.id];
  assert.equal(f.name, "Anthony");
  assert.equal(f.wordsLearned, 1);
  assert.equal(f.wordsMature, 1);
  assert.throws(() => St.importFriend(st, me.id, me), /own progress/);
});

test("streak: consecutive days, freeze covers one missed day, bigger gap resets", () => {
  const p = St.createProfile("M", "x");
  St.addXP(p, 1, T("2026-12-14")); // Monday
  St.addXP(p, 1, T("2026-12-14"));
  assert.equal(p.streak.current, 1);
  St.addXP(p, 1, T("2026-12-15"));
  assert.equal(p.streak.current, 2);
  St.addXP(p, 1, T("2026-12-17")); // missed the 16th → freeze used
  assert.equal(p.streak.current, 3);
  assert.equal(p.streak.freezes, 0);
  St.addXP(p, 1, T("2026-12-19")); // missed 18th, no freeze left this week
  assert.equal(p.streak.current, 1);
  assert.equal(p.streak.longest, 3);
  assert.equal(St.displayStreak(p, T("2026-12-19")), 1);
  assert.equal(St.displayStreak(p, T("2026-12-25")), 0);
});

test("freeze refills in a new week", () => {
  const p = St.createProfile("M", "x");
  St.addXP(p, 1, T("2026-12-19")); // Saturday
  St.addXP(p, 1, T("2026-12-21")); // Monday, missed Sunday; new week → freeze available
  assert.equal(p.streak.current, 2);
});

test("dayKey uses local date", () => {
  assert.equal(St.dayKey(new Date(2026, 0, 5, 23, 59).getTime()), "2026-01-05");
});

test("summary: glyph cards don't count as extra learned words", () => {
  const p = St.createProfile("M", "x");
  p.cards = { "a:rec": { word: "a", dir: "rec", state: "learning" }, "b:glyph": { word: "b", dir: "glyph", state: "learning" } };
  assert.equal(St.summary(p).wordsLearned, 1);
});

function fileWith(patch) {
  const p = St.createProfile("Mal", "x");
  const data = JSON.parse(St.exportProfile(p));
  patch(data.profile);
  return JSON.stringify(data);
}

test("parseImport rejects wrong types (no '5'+3='53', no HTML in stats)", () => {
  assert.throws(() => St.parseImport(fileWith((p) => (p.xp = "5"))), /damaged/);
  assert.throws(() => St.parseImport(fileWith((p) => (p.xp = "<img src=x onerror=alert(1)>"))), /damaged/);
  assert.throws(() => St.parseImport(fileWith((p) => (p.streak.longest = "<svg>"))), /damaged/);
  assert.throws(() => St.parseImport(fileWith((p) => (p.id = 'p_x" onclick="evil'))), /damaged/);
  assert.throws(() => St.parseImport(fileWith((p) => (p.cards = { "a:rec": { word: "a", dir: "rec", state: "review" } }))), /damaged/);
  assert.throws(() => St.parseImport(fileWith((p) => (p.cards = { "a:rec": { ...require("../js/srs.js").newCard("a", "sideways") } }))), /damaged/);
});

test("parseImport accepts a real profile with cards", () => {
  const p = St.createProfile("Marcus", "🐸");
  p.cards["toki:rec"] = require("../js/srs.js").newCard("toki", "rec");
  St.addXP(p, 7, T("2026-12-14"));
  assert.equal(St.parseImport(St.exportProfile(p)).profile.xp, 7);
});

test("displayStreak: freeze refilled in a new week even before studying", () => {
  const p = St.createProfile("M", "x");
  St.addXP(p, 1, T("2026-12-14"));
  St.addXP(p, 1, T("2026-12-16")); // uses this week's freeze
  assert.equal(p.streak.freezes, 0);
  St.addXP(p, 1, T("2026-12-20")); // Sunday, gap of 4 → reset to 1
  St.addXP(p, 1, T("2026-12-21")); // Monday → 2, new week refills
  assert.equal(St.displayStreak(p, T("2026-12-23")), 2); // missed the 22nd, freeze covers it
});

test("parseImport checks each lesson and test result", () => {
  assert.throws(() => St.parseImport(fileWith((p) => (p.tests = { u1: { passed: true, best: "<img src=x onerror=alert(1)>" } }))), /damaged/);
  assert.throws(() => St.parseImport(fileWith((p) => (p.lessons = { u1l1: null }))), /damaged/);
  assert.throws(() => St.parseImport(fileWith((p) => (p.lessons = { u1l1: { done: "yes", best: 1, times: 1 } }))), /damaged/);
  const ok = St.parseImport(fileWith((p) => {
    p.lessons = { u1l1: { done: true, best: 90, times: 2 } };
    p.tests = { u1: { passed: true, best: 100 } };
  }));
  assert.equal(ok.profile.tests.u1.best, 100);
});
