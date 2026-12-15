// Saving and loading progress (profiles, cards, XP, streaks) in localStorage,
// plus export/import of progress files.
//
// SAFETY RULES (this file is review-critical — a bug here can wipe progress):
//   * Never overwrite saved data with something that failed validation.
//   * Before an import replaces a profile, a backup copy is stored.
//   * Data written by a NEWER version of the app is refused, not "fixed".
//
// Everything is kept under one key, "sona.v1":
//   { schema: 1, activeId: "p_…", profiles: { "p_…": profile } }
(function (root) {
  const KEY = "sona.v1";
  const BACKUP_KEY = "sona.backups";
  const SCHEMA = 1;
  const MAX_BACKUPS = 3;

  // `backend` is localStorage in the browser; tests pass a fake with the same
  // getItem/setItem methods.
  function makeStore(backend) {
    function emptyState() {
      return { schema: SCHEMA, activeId: null, profiles: {} };
    }

    function load() {
      const raw = backend.getItem(KEY);
      if (raw == null) return emptyState(); // first run
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        // Corrupt data: don't silently replace it — the app shows this error and
        // the raw text stays in localStorage so it can be recovered.
        throw new StoreError("Saved progress is damaged and could not be read.");
      }
      if (!data || typeof data !== "object" || typeof data.profiles !== "object") {
        throw new StoreError("Saved progress has an unexpected format.");
      }
      if (data.schema > SCHEMA) {
        throw new StoreError("Saved progress was made by a newer version of this app. Update the app files.");
      }
      for (const p of Object.values(data.profiles)) fillDefaults(p);
      return data;
    }

    function save(state) {
      try {
        backend.setItem(KEY, JSON.stringify(state));
      } catch (e) {
        // Usually QuotaExceededError (browser storage full).
        throw new StoreError("Could not save progress — browser storage is full or blocked. (" + e.name + ")");
      }
    }

    function backup(profile) {
      let list = [];
      try {
        list = JSON.parse(backend.getItem(BACKUP_KEY) || "[]");
        if (!Array.isArray(list)) list = [];
      } catch {
        list = [];
      }
      list.unshift({ at: Date.now(), profile: clone(profile) });
      backend.setItem(BACKUP_KEY, JSON.stringify(list.slice(0, MAX_BACKUPS)));
    }

    function backups() {
      try {
        const list = JSON.parse(backend.getItem(BACKUP_KEY) || "[]");
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    }

    return { load, save, backup, backups };
  }

  class StoreError extends Error {}

  function clone(x) {
    return JSON.parse(JSON.stringify(x));
  }

  // Older saves (or imported files) may be missing newer fields — add them.
  function fillDefaults(p) {
    p.xp ??= 0;
    p.xpByDay ??= {};
    p.streak ??= { current: 0, longest: 0, lastDay: null, freezes: 1, freezeWeek: null };
    p.settings ??= {};
    p.settings.newPerDay ??= 15;
    p.settings.dailyGoal ??= 30;
    p.settings.showGlyphs ??= false;
    p.lessons ??= {};
    p.tests ??= {};
    p.cards ??= {};
    p.newToday ??= { day: null, count: 0 };
    p.stats ??= { answered: 0, correct: 0 };
    p.starred ??= [];
    p.friends ??= {};
    p.updatedAt ??= p.created || 0; // last time settings/name were changed (for sync)
    p.cloudUid ??= null; // Google account this profile is linked to (cloud sync)
    p.friendCodes ??= []; // friends followed live through the cloud (their account ids)
    p.friendCode ??= null; // MY short 6-digit code others type to add me
    return p;
  }

  function createProfile(name, avatar, now = Date.now()) {
    const id = "p_" + now.toString(36) + Math.random().toString(36).slice(2, 7);
    return fillDefaults({ id, name: String(name).trim().slice(0, 30), avatar, created: now });
  }

  // "2026-12-14" in LOCAL time (so the day rolls over at your midnight, not UTC's).
  function dayKey(now = Date.now()) {
    const d = new Date(now);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function daysBetween(dayA, dayB) {
    // both "YYYY-MM-DD"; parse as local noon to dodge DST edge cases
    const a = new Date(dayA + "T12:00:00");
    const b = new Date(dayB + "T12:00:00");
    return Math.round((b - a) / 86400000);
  }

  // Monday-based week id, used so streak freezes refill once a week.
  function weekKey(now) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // back to Monday
    return dayKey(d.getTime());
  }

  // Call whenever the learner earns XP. Updates XP totals and the streak.
  function addXP(p, amount, now = Date.now()) {
    const today = dayKey(now);
    p.xp += amount;
    p.xpByDay[today] = (p.xpByDay[today] || 0) + amount;
    touchStreak(p, now);
  }

  function touchStreak(p, now = Date.now()) {
    const s = p.streak;
    const today = dayKey(now);
    const wk = weekKey(now);
    if (s.freezeWeek !== wk) {
      s.freezes = 1; // one free freeze per week
      s.freezeWeek = wk;
    }
    if (s.lastDay === today) return;
    const gap = s.lastDay ? daysBetween(s.lastDay, today) : null;
    if (gap === 1) {
      s.current += 1;
    } else if (gap === 2 && s.freezes > 0) {
      s.freezes -= 1; // missed exactly one day: the freeze saves the streak
      s.current += 1;
    } else {
      s.current = 1;
    }
    s.lastDay = today;
    s.longest = Math.max(s.longest, s.current);
  }

  // The streak shown on screen: if you missed more days than a freeze covers,
  // it displays 0 even before you study again.
  function displayStreak(p, now = Date.now()) {
    const s = p.streak;
    if (!s.lastDay) return 0;
    const gap = daysBetween(s.lastDay, dayKey(now));
    if (gap <= 1) return s.current;
    // a new week refills the freeze even if touchStreak hasn't run yet this week
    const freezes = s.freezeWeek !== weekKey(now) ? 1 : s.freezes;
    if (gap === 2 && freezes > 0) return s.current;
    return 0;
  }

  // ---- export / import ----------------------------------------------------

  const FORMAT = "sona-progress";

  function exportProfile(p, now = Date.now()) {
    const copy = clone(p);
    delete copy.friends; // don't pass a friend's data along
    return JSON.stringify({ format: FORMAT, schema: SCHEMA, exported: now, profile: copy }, null, 1);
  }

  // Validates an exported file. Throws StoreError with a friendly message if
  // anything is wrong; returns a cleaned profile object otherwise. Pure: never
  // touches saved data.
  function parseImport(text) {
    if (!text || !String(text).trim()) throw new StoreError("That file is empty.");
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new StoreError("That isn't a progress file (it's not valid JSON).");
    }
    if (!data || data.format !== FORMAT || !data.profile) {
      throw new StoreError("That isn't a sona progress file.");
    }
    if (typeof data.schema !== "number" || data.schema > SCHEMA) {
      throw new StoreError("That file was made by a newer version of this app.");
    }
    const p = data.profile;
    if (typeof p.id !== "string" || typeof p.name !== "string" || !p.name.trim()) {
      throw new StoreError("The progress file is missing the profile name.");
    }
    if (p.cards != null && (typeof p.cards !== "object" || Array.isArray(p.cards))) {
      throw new StoreError("The progress file's flashcards are damaged.");
    }
    fillDefaults(p);
    p.friends = {};
    validateProfile(p); // throws if any field has the wrong type
    return { profile: p, exported: data.exported };
  }

  // Replace (or add) a profile with an imported one. Backs up the old one first.
  // Returns a NEW state; the caller saves it.
  function importRestore(store, state, imported) {
    const next = clone(state);
    const existing = next.profiles[imported.id];
    if (existing) store.backup(existing);
    next.profiles[imported.id] = clone(imported);
    next.activeId = imported.id;
    return next;
  }

  // Strict type checks for an imported profile. A file with e.g. "xp": "5" would
  // otherwise corrupt progress ("5" + 3 = "53") or sneak HTML onto the page.
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const isObj = (x) => x != null && typeof x === "object" && !Array.isArray(x);
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const DIRS = ["rec", "prod", "glyph"];
  const STATES = ["new", "learning", "review", "relearning"];

  function validateProfile(p) {
    const bad = (what) => {
      throw new StoreError("The progress file is damaged (" + what + ").");
    };
    if (!/^p_[a-z0-9]+$/.test(p.id)) bad("profile id");
    if (typeof p.avatar !== "string") bad("avatar");
    if (!isNum(p.xp)) bad("xp");
    if (!isObj(p.xpByDay)) bad("daily xp");
    for (const [k, v] of Object.entries(p.xpByDay)) if (!DAY_RE.test(k) || !isNum(v)) bad("daily xp");
    const s = p.streak;
    if (!isObj(s) || !isNum(s.current) || !isNum(s.longest) || !isNum(s.freezes)) bad("streak");
    if (s.lastDay !== null && !DAY_RE.test(s.lastDay)) bad("streak day");
    if (!isNum(p.stats.answered) || !isNum(p.stats.correct)) bad("stats");
    if (!isNum(p.settings.newPerDay) || !isNum(p.settings.dailyGoal) || typeof p.settings.showGlyphs !== "boolean") bad("settings");
    if (!isObj(p.lessons) || !isObj(p.tests)) bad("lessons");
    // check every saved lesson/test result too, not just the containers
    for (const l of Object.values(p.lessons))
      if (!isObj(l) || typeof l.done !== "boolean" || !isNum(l.best) || !isNum(l.times)) bad("lessons");
    for (const t of Object.values(p.tests))
      if (!isObj(t) || typeof t.passed !== "boolean" || !isNum(t.best)) bad("tests");
    if (!Array.isArray(p.starred) || !p.starred.every((w) => typeof w === "string")) bad("starred words");
    if (!isObj(p.newToday) || !isNum(p.newToday.count)) bad("new card count");
    if (!isNum(p.updatedAt)) bad("updatedAt");
    if (p.cloudUid !== null && typeof p.cloudUid !== "string") bad("account link");
    if (!Array.isArray(p.friendCodes) || !p.friendCodes.every((c) => typeof c === "string")) bad("friend codes");
    if (p.friendCode !== null && !/^[0-9]{6}$/.test(p.friendCode)) bad("friend code");
    for (const c of Object.values(p.cards)) {
      if (!isObj(c) || typeof c.word !== "string" || !DIRS.includes(c.dir) || !STATES.includes(c.state)) bad("flashcards");
      for (const k of ["step", "ease", "interval", "due", "reps", "lapses"]) if (!isNum(c[k])) bad("flashcards");
    }
  }

  // ---- cloud sync merging ---------------------------------------------------
  //
  // Combines two copies of the SAME profile (e.g. phone + PC) so that progress
  // only ever goes up: nothing learned on either device is lost. Both inputs must
  // already have passed validateProfile(). Returns a new object; inputs untouched.
  // JSON with object keys sorted, so two devices holding the SAME data always
  // produce the SAME text. (Plain JSON.stringify depends on key order, which made
  // two devices think they disagreed and keep re-sending to each other forever.)
  function stableStringify(x) {
    if (Array.isArray(x)) return "[" + x.map(stableStringify).join(",") + "]";
    if (x && typeof x === "object") {
      return "{" + Object.keys(x).sort().filter((k) => x[k] !== undefined)
        .map((k) => JSON.stringify(k) + ":" + stableStringify(x[k])).join(",") + "}";
    }
    return JSON.stringify(x);
  }
  // When two versions are "equally new", pick one the same way on every device.
  const bigger = (x, y) => (stableStringify(y) > stableStringify(x) ? y : x);

  // mergeProfiles is symmetric: merge(a, b) and merge(b, a) give the same data
  // (except `id`, which link() makes identical on every device anyway).
  function mergeProfiles(local, remote) {
    const a = clone(local), b = clone(remote);
    const out = clone(a);
    const max = (x, y) => Math.max(x || 0, y || 0);

    // flashcards: the copy that has been reviewed more is the more up-to-date one
    out.cards = { ...b.cards, ...a.cards };
    for (const id of Object.keys(b.cards)) {
      const ca = a.cards[id], cb = b.cards[id];
      if (!ca) continue;
      if (cb.reps !== ca.reps) out.cards[id] = cb.reps > ca.reps ? cb : ca;
      else if (cb.due !== ca.due) out.cards[id] = cb.due > ca.due ? cb : ca;
      else out.cards[id] = bigger(ca, cb);
    }

    out.lessons = {};
    for (const id of new Set([...Object.keys(a.lessons), ...Object.keys(b.lessons)])) {
      const x = a.lessons[id], y = b.lessons[id];
      out.lessons[id] = !x ? y : !y ? x : { done: x.done || y.done, best: max(x.best, y.best), times: max(x.times, y.times) };
    }
    out.tests = {};
    for (const id of new Set([...Object.keys(a.tests), ...Object.keys(b.tests)])) {
      const x = a.tests[id], y = b.tests[id];
      out.tests[id] = !x ? y : !y ? x : { passed: x.passed || y.passed, best: max(x.best, y.best) };
    }

    out.xp = max(a.xp, b.xp);
    out.xpByDay = { ...a.xpByDay };
    for (const [day, v] of Object.entries(b.xpByDay)) out.xpByDay[day] = max(out.xpByDay[day], v);
    out.stats = { answered: max(a.stats.answered, b.stats.answered), correct: max(a.stats.correct, b.stats.correct) };

    // streak: trust whichever copy studied most recently ("YYYY-MM-DD" compares as text)
    const la = a.streak.lastDay || "", lb = b.streak.lastDay || "";
    const newer = la === lb ? bigger(a.streak, b.streak) : lb > la ? b.streak : a.streak;
    out.streak = { ...newer, longest: max(a.streak.longest, b.streak.longest) };

    if (a.newToday.day === b.newToday.day) out.newToday = { day: a.newToday.day, count: max(a.newToday.count, b.newToday.count) };
    else out.newToday = (b.newToday.day || "") > (a.newToday.day || "") ? b.newToday : a.newToday;

    out.starred = [...new Set([...a.starred, ...b.starred])];
    out.friendCodes = [...new Set([...a.friendCodes, ...b.friendCodes])];
    out.friends = { ...a.friends };
    for (const [k, f] of Object.entries(b.friends)) {
      const g = out.friends[k];
      if (!g) out.friends[k] = f;
      else if ((f.exported || 0) !== (g.exported || 0)) out.friends[k] = (f.exported || 0) > (g.exported || 0) ? f : g;
      else out.friends[k] = bigger(g, f);
    }
    out.sitelenPeek = !!(a.sitelenPeek || b.sitelenPeek);

    // personal choices: the most recently edited copy wins
    const pick = (q) => ({ name: q.name, avatar: q.avatar, settings: q.settings });
    const pa = pick(a), pb = pick(b);
    const recent = b.updatedAt !== a.updatedAt ? (b.updatedAt > a.updatedAt ? b : a) : bigger(pa, pb) === pa ? a : b;
    out.name = recent.name;
    out.avatar = recent.avatar;
    out.settings = { ...recent.settings };
    out.updatedAt = max(a.updatedAt, b.updatedAt);
    out.created = Math.min(a.created || Infinity, b.created || Infinity);
    if (!Number.isFinite(out.created)) delete out.created;
    out.cloudUid = a.cloudUid || b.cloudUid;
    // if two devices each claimed a code at the same moment, both work — keep the smaller
    const codes = [a.friendCode, b.friendCode].filter(Boolean).sort();
    out.friendCode = codes[0] || null;
    out.starred.sort();
    out.friendCodes.sort();
    return out;
  }

  // Validate a profile that came from the cloud (stored as a JSON string).
  // Throws StoreError if it's damaged, so it can never be merged into local data.
  function parseCloudProfile(json) {
    let p;
    try {
      p = JSON.parse(json);
    } catch {
      throw new StoreError("Cloud copy is damaged (not JSON).");
    }
    if (!isObj(p) || typeof p.id !== "string" || typeof p.name !== "string") throw new StoreError("Cloud copy is damaged.");
    fillDefaults(p);
    validateProfile(p);
    return p;
  }

  // Short summary of a profile, used for the friend comparison card.
  function summary(p, now = Date.now()) {
    // glyph cards are about the writing system, not knowing the word, so skip them
    const cards = Object.values(p.cards).filter((c) => c.dir !== "glyph");
    const learned = new Set(cards.filter((c) => c.state !== "new").map((c) => c.word));
    const mature = new Set(
      cards.filter((c) => c.state === "review" && c.interval >= 21).map((c) => c.word)
    );
    return {
      name: p.name,
      avatar: p.avatar,
      xp: p.xp,
      streak: displayStreak(p, now),
      longest: p.streak.longest,
      wordsLearned: learned.size,
      wordsMature: mature.size,
      lessonsDone: Object.values(p.lessons).filter((l) => l.done).length,
      testsPassed: Object.values(p.tests).filter((t) => t.passed).length,
      accuracy: p.stats.answered ? Math.round((100 * p.stats.correct) / p.stats.answered) : 0,
    };
  }

  // Store a friend's summary inside MY profile (their file isn't kept).
  function importFriend(state, myId, friendProfile, exported) {
    if (!state.profiles[myId]) throw new StoreError("Pick your own profile first.");
    if (friendProfile.id === myId) throw new StoreError("That's your own progress file.");
    const next = clone(state);
    next.profiles[myId].friends[friendProfile.id] = {
      ...summary(friendProfile, exported || Date.now()),
      exported: exported || null,
    };
    return next;
  }

  const Store = {
    makeStore, createProfile, fillDefaults, dayKey, daysBetween, weekKey,
    addXP, touchStreak, displayStreak, exportProfile, parseImport,
    importRestore, importFriend, summary, StoreError, SCHEMA, KEY,
    mergeProfiles, parseCloudProfile, validateProfile, stableStringify,
  };
  if (typeof module !== "undefined") module.exports = Store;
  else root.Store = Store;
})(typeof window !== "undefined" ? window : globalThis);
