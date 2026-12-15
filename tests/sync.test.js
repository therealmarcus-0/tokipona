// Cloud sync tests using the in-memory FakeCloud: two simulated devices.
const test = require("node:test");
const assert = require("node:assert/strict");
global.Store = require("../js/storage.js");
const St = global.Store;
const S = require("../js/srs.js");
const { makeSync, FakeCloud } = require("../js/sync.js");

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

// A simulated device: its own "localStorage" state + a sync engine.
function device(cloud) {
  const adapter = cloud.device();
  const dev = { state: { schema: 1, activeId: null, profiles: {} }, statuses: [], friends: {}, changes: 0 };
  dev.sync = makeSync(
    adapter,
    {
      getState: () => dev.state,
      saveLocal: (s) => (dev.state = JSON.parse(JSON.stringify(s))),
      onChange: () => dev.changes++,
      onStatus: (s) => dev.statuses.push(s),
      onFriends: (f) => (dev.friends = f),
    },
    { debounceMs: 1, retryMs: 50 }
  );
  dev.adapter = adapter;
  dev.me = () => dev.state.profiles[dev.state.activeId];
  dev.addProfile = (name) => {
    const p = St.createProfile(name, "🐸");
    dev.state.profiles[p.id] = p;
    dev.state.activeId = p.id;
    return p;
  };
  dev.study = (word) => {
    const p = dev.me();
    const c = p.cards[word + ":rec"] || S.newCard(word, "rec");
    p.cards[c.id] = S.grade(c, S.GOOD, Date.now());
    St.addXP(p, 3);
    dev.sync.schedulePush();
  };
  return dev;
}

test("first sign-in on a device with no link asks to link", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud);
  pc.addProfile("Marcus");
  await pc.adapter.signIn();
  assert.equal(pc.sync.status(), "needs-link");
});

test("link uploads progress; second device downloads it", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud), phone = device(cloud);
  const p = pc.addProfile("Marcus");
  pc.study("toki");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  assert.equal(pc.sync.status(), "synced");
  assert.ok(cloud.users.uidMarcus1234.includes("toki:rec"));
  assert.equal(cloud.sums.uidMarcus1234.name, "Marcus");

  await phone.adapter.signIn();
  assert.equal(phone.sync.status(), "needs-link");
  await phone.sync.link(null); // "download my cloud profile"
  assert.ok(phone.me().cards["toki:rec"]);
  assert.equal(phone.me().id, pc.me().id, "both devices agree on the profile id");
});

test("a lesson on one device shows up on the other (live)", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud), phone = device(cloud);
  const p = pc.addProfile("Marcus");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  await phone.adapter.signIn();
  await phone.sync.link(null);

  pc.study("moku");
  await tick(30);
  assert.ok(phone.me().cards["moku:rec"], "phone received pc's new card");
  assert.ok(phone.changes > 0, "phone redrew");
});

test("offline on BOTH devices, then reconnect → nothing is lost", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud), phone = device(cloud);
  const p = pc.addProfile("Marcus");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  await phone.adapter.signIn();
  await phone.sync.link(null);

  pc.adapter.offline = phone.adapter.offline = true;
  pc.study("telo");
  phone.study("kili");
  phone.study("kili");
  await tick(20);
  assert.equal(pc.sync.status(), "offline");

  pc.adapter.offline = phone.adapter.offline = false;
  await pc.sync.pushNow();
  await phone.sync.pushNow();
  await tick(30);
  for (const d of [pc, phone]) {
    assert.ok(d.me().cards["telo:rec"], "has pc's offline work");
    assert.equal(d.me().cards["kili:rec"].reps, 2, "has phone's offline work");
  }
  assert.ok(cloud.users.uidMarcus1234.includes("telo:rec") && cloud.users.uidMarcus1234.includes("kili:rec"));
});

test("a damaged cloud copy is never merged into local progress", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud);
  const p = pc.addProfile("Marcus");
  pc.study("toki");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  const before = JSON.stringify(pc.me());
  cloud.users.uidMarcus1234 = JSON.stringify({ id: p.id, name: "x", xp: "<img>" });
  pc.study("pona");
  await pc.sync.pushNow();
  assert.equal(pc.sync.status(), "error");
  assert.ok(pc.me().cards["pona:rec"], "local progress kept");
  assert.ok(pc.me().cards["toki:rec"]);
  assert.ok(JSON.stringify(pc.me()) !== before);
  assert.ok(cloud.users.uidMarcus1234.includes("<img>"), "nothing written over it automatically");
  await pc.sync.overwriteCloud(); // explicit recovery button
  assert.ok(St.parseCloudProfile(cloud.users.uidMarcus1234).cards["pona:rec"]);
});

test("friends: add by code, see their live stats; bad codes refused", async () => {
  const cloud = FakeCloud();
  const m = device(cloud), a = device(cloud);
  const pm = m.addProfile("Marcus"), pa = a.addProfile("Anthony");
  await m.adapter.signIn("uidMarcus1234", "Marcus");
  await m.sync.link(pm.id);
  await a.adapter.signIn("uidAnthony999", "Anthony");
  await a.sync.link(pa.id);

  await m.sync.addFriend("uidAnthony999");
  assert.equal(m.friends.uidAnthony999.name, "Anthony");
  a.study("toki");
  await tick(30);
  assert.equal(m.friends.uidAnthony999.wordsLearned, 1, "friend's stats updated live");
  await assert.rejects(m.sync.addFriend("uidMarcus1234"), /own code/);
  await assert.rejects(m.sync.addFriend("<script>"), /6 digits/);
  // the summary only has numbers + name + avatar (no email, no cards)
  assert.deepEqual(Object.keys(cloud.sums.uidAnthony999).sort(),
    ["accuracy", "avatar", "lessonsDone", "longest", "name", "streak", "testsPassed", "updatedAt", "wordsLearned", "wordsMature", "xp"]);
});

test("answer given while a push is in flight is not lost", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud);
  const p = pc.addProfile("Marcus");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  // slow down the cloud so we can act mid-push
  const orig = pc.adapter.transactUser;
  pc.adapter.transactUser = async (uid, fn) => {
    const r = await orig(uid, fn);
    pc.study("lili"); // user answers a card right now
    return r;
  };
  pc.study("suli");
  await pc.sync.pushNow();
  pc.adapter.transactUser = orig;
  assert.ok(pc.me().cards["lili:rec"], "mid-push answer survived");
  assert.ok(pc.me().cards["suli:rec"]);
});

test("signing out stops syncing; signing back in re-links automatically", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud);
  const p = pc.addProfile("Marcus");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  await pc.adapter.signOut();
  assert.equal(pc.sync.status(), "signed-out");
  await pc.adapter.signIn();
  assert.equal(pc.sync.status(), "synced");
});

test("no endless write loop after both devices diverge offline", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud), phone = device(cloud);
  const p = pc.addProfile("Marcus");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  await phone.adapter.signIn();
  await phone.sync.link(null);

  let writes = 0;
  for (const d of [pc, phone]) {
    const orig = d.adapter.transactUser;
    d.adapter.transactUser = async (uid, fn) => {
      const r = await orig(uid, fn);
      if (r !== null) writes++;
      return r;
    };
  }
  pc.adapter.offline = phone.adapter.offline = true;
  pc.me().starred.push("toki");
  phone.me().starred.push("pona");
  St.addXP(pc.me(), 5, new Date("2026-12-10T12:00").getTime());
  St.addXP(phone.me(), 7, new Date("2026-12-11T12:00").getTime());
  pc.adapter.offline = phone.adapter.offline = false;
  await pc.sync.pushNow();
  await phone.sync.pushNow();
  await tick(200);
  const settled = writes;
  await tick(300);
  assert.equal(writes, settled, "writes stopped");
  assert.ok(settled <= 4, "only a handful of writes, got " + settled);
  assert.equal(St.stableStringify(pc.me()), St.stableStringify(phone.me()), "devices identical");
});

test("switching Google account mid-push never mixes two people's progress", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud);
  const m = pc.addProfile("Marcus");
  const a = pc.addProfile("Anthony");
  a.xp = 999;
  pc.state.activeId = m.id;
  await pc.adapter.signIn("uidMarcus1234", "Marcus");
  await pc.sync.link(m.id);
  await pc.adapter.signOut();
  await pc.adapter.signIn("uidAnthony999", "Anthony");
  await pc.sync.link(a.id);
  await pc.adapter.signOut();
  await pc.adapter.signIn("uidMarcus1234", "Marcus");

  // Marcus pushes; while the cloud is answering, Marcus signs out and Anthony signs in.
  const orig = pc.adapter.transactUser;
  pc.adapter.transactUser = async (uid, fn) => {
    await pc.adapter.signOut();
    pc.adapter.transactUser = orig;
    const r = pc.adapter.signIn("uidAnthony999", "Anthony");
    await r;
    return orig(uid, fn);
  };
  pc.state.activeId = m.id; // linking Anthony made his profile active; switch back
  pc.study("toki"); // on Marcus's profile
  await pc.sync.pushNow().catch(() => {});
  await tick(50);
  const marcusCloud = St.parseCloudProfile(cloud.users.uidMarcus1234);
  const anthonyCloud = St.parseCloudProfile(cloud.users.uidAnthony999);
  assert.equal(marcusCloud.name, "Marcus");
  assert.notEqual(marcusCloud.xp, 999, "Anthony's xp did not leak into Marcus's cloud copy");
  assert.equal(anthonyCloud.name, "Anthony");
  assert.equal(anthonyCloud.xp, 999);
});

test("'Download my cloud progress' merges with a same-id profile already on the device", async () => {
  const cloud = FakeCloud();
  const pc = device(cloud), laptop = device(cloud);
  const p = pc.addProfile("Marcus");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  // laptop has the same profile (restored from an export) with extra local XP
  const copy = JSON.parse(JSON.stringify(pc.me()));
  copy.cloudUid = null;
  copy.xp = 500;
  laptop.state.profiles[copy.id] = copy;
  laptop.state.activeId = copy.id;
  await laptop.adapter.signIn();
  await laptop.sync.link(null);
  assert.equal(laptop.me().xp, 500, "local XP kept");
  await tick(20);
  assert.equal(St.parseCloudProfile(cloud.users.uidMarcus1234).xp, 500, "and uploaded");
});

test("friend codes: each account gets its own 6-digit code; friends add each other with it", async () => {
  const cloud = FakeCloud();
  const m = device(cloud), a = device(cloud);
  const pm = m.addProfile("Marcus"), pa = a.addProfile("Anthony");
  await m.adapter.signIn("uidMarcus1234", "Marcus");
  await m.sync.link(pm.id);
  await a.adapter.signIn("uidAnthony999", "Anthony");
  await a.sync.link(pa.id);
  await tick(20);
  const mc = m.me().friendCode, ac = a.me().friendCode;
  assert.match(mc, /^[0-9]{6}$/);
  assert.match(ac, /^[0-9]{6}$/);
  assert.notEqual(mc, ac);
  assert.equal(cloud.codes[mc], "uidMarcus1234");
  // the code is synced in the cloud profile too
  assert.equal(St.parseCloudProfile(cloud.users.uidMarcus1234).friendCode, mc);

  await m.sync.addFriend(ac.slice(0, 3) + " " + ac.slice(3)); // typed with a space
  assert.deepEqual(m.me().friendCodes, ["uidAnthony999"]);
  assert.equal(m.friends.uidAnthony999.name, "Anthony");
  await assert.rejects(m.sync.addFriend(mc), /own code/);
  const unused = ["000000", "111111", "222222"].find((c) => !cloud.codes[c]);
  await assert.rejects(m.sync.addFriend(unused), /No one has that code/);
  await assert.rejects(m.sync.addFriend("12345"), /6 digits/);
});

test("friend codes: a taken code is skipped; second device keeps the same code", async () => {
  const cloud = FakeCloud();
  // fill the cloud with someone else's codes so collisions are likely
  const realRandom = Math.random;
  let n = 0;
  Math.random = () => [0.1234561, 0.1234561, 0.7654321][Math.min(n++, 2)];
  cloud.codes["123456"] = "uidSomeoneElse";
  const pc = device(cloud), phone = device(cloud);
  const p = pc.addProfile("Marcus");
  await pc.adapter.signIn();
  await pc.sync.link(p.id);
  await tick(20);
  Math.random = realRandom;
  assert.equal(cloud.codes["123456"], "uidSomeoneElse", "someone else's code untouched");
  assert.equal(pc.me().friendCode, "765432");
  await phone.adapter.signIn();
  await phone.sync.link(null);
  await tick(20);
  assert.equal(phone.me().friendCode, "765432", "phone uses the same code, doesn't make a new one");
});

test("merge keeps one friend code deterministically", () => {
  const a = St.createProfile("M", "x"), b = JSON.parse(JSON.stringify(a));
  a.friendCode = "555555";
  b.friendCode = "222222";
  assert.equal(St.mergeProfiles(a, b).friendCode, "222222");
  assert.equal(St.mergeProfiles(b, a).friendCode, "222222");
  b.friendCode = null;
  assert.equal(St.mergeProfiles(a, b).friendCode, "555555");
  assert.throws(() => St.validateProfile({ ...St.createProfile("M", "x"), friendCode: "<b>1" }), /friend code/);
});
