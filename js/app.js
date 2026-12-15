// sona — main app: routing, screens, lesson player, review session.
//
// How it fits together:
//   data/words.js, data/course.js  → window.WORDS, window.COURSE, window.VOCAB_SETS
//   js/storage.js  → Store   (profiles + saving)
//   js/srs.js      → SRS     (flashcard scheduling)
//   js/answers.js  → Answers (checking typed answers)
//   js/exercises.js→ Exercises (building lesson/test question lists)
//
// Screens are chosen by the URL hash (#/home, #/lesson/u1l1, …). Each screen is
// a function that fills <main id="app"> with HTML, then wires up its buttons.
(function () {
  "use strict";

  const $app = document.getElementById("app");
  const store = Store.makeStore(window.localStorage);
  let state;
  let loadError = null;
  try {
    state = store.load();
  } catch (e) {
    loadError = e.message;
    state = null;
  }

  const AVATARS = ["🐸", "🐻", "🦊", "🐱", "🐶", "🦉", "🐢", "🐙", "🐼", "🐧", "🦁", "🐨", "🐰", "🐝", "🦄", "🐳",
    "🌞", "🌙", "🌱", "🌸", "🍄", "⭐", "🔥", "⚡", "🎮", "🎸", "⚽", "🏀", "🍕", "🚀", "👾", "🤖"];
  const XP = { lesson: 10, perfect: 5, test: 20, review: 1 };

  // ---------- small helpers ----------

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const W = (w) => window.WORDS[w];
  const P = () => (state && state.activeId ? state.profiles[state.activeId] : null);
  const gloss = (w) => Exercises.gloss(w);
  const glyph = (w, cls = "") => (W(w)?.glyph ? `<span class="sp ${cls}">${W(w).glyph}</span>` : "");

  function persist() {
    try {
      store.save(state);
      hideBanner();
      if (sync) sync.schedulePush(); // mirror to the cloud a few seconds later
      return true;
    } catch (e) {
      showBanner(e.message);
      return false;
    }
  }

  function showBanner(msg) {
    const b = document.getElementById("banner");
    b.textContent = "⚠ " + msg;
    b.hidden = false;
  }
  function hideBanner() {
    document.getElementById("banner").hidden = true;
  }

  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  // ---------- sound ----------
  // Every toki pona word you see or answer gets spoken. Only one recording plays
  // at a time (a new one cuts off the old one). Sounds can be muted per profile.

  const soundOn = () => P()?.settings.sound !== false;
  let playToken = 0; // bumped to cancel whatever is playing
  let current = null;

  function stopAudio() {
    playToken++;
    if (current) current.pause();
    current = null;
  }

  // Plays a word's recording. Tries the bundled file, falls back to the internet copy.
  // Returns a promise that resolves when it finishes (or fails / is cut off).
  function playOne(word, token) {
    return new Promise((done) => {
      const w = W(word);
      if (!w || !w.audio || token !== playToken) return done();
      const a = new Audio(w.audio);
      current = a;
      a.onended = done;
      a.play().catch(() => {
        if (!w.audioRemote || token !== playToken) return done();
        const b = new Audio(w.audioRemote);
        current = b;
        b.onended = done;
        b.play().catch(done);
      });
    });
  }

  function play(word) {
    if (!soundOn()) return;
    stopAudio();
    playOne(word, playToken);
  }

  // A whole sentence: each word's recording, one after another.
  async function playSentence(text, delayMs = 0) {
    if (!soundOn()) return;
    stopAudio();
    const token = playToken;
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    for (const w of String(text).toLowerCase().split(/\s+/)) {
      if (token !== playToken) return;
      if (W(w)) await playOne(w, token);
    }
  }

  // Short "correct" / "wrong" tones made with Web Audio (no sound files needed).
  let audioCtx = null;
  function tone(kind) {
    if (!soundOn()) return;
    try {
      audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
      const notes = kind === "good" ? [[660, 0], [880, 0.09]] : [[220, 0], [180, 0.12]];
      for (const [freq, at] of notes) {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = kind === "good" ? "sine" : "triangle";
        o.frequency.value = freq;
        const t = audioCtx.currentTime + at;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g).connect(audioCtx.destination);
        o.start(t);
        o.stop(t + 0.2);
      }
    } catch {
      /* no Web Audio: just skip the tone */
    }
  }
  const audioBtn = (w) => (W(w)?.audio ? `<button class="icon-btn" data-play="${esc(w)}" title="Play">🔊</button>` : "");

  function wireAudio(root = $app) {
    root.querySelectorAll("[data-play]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const text = b.dataset.play;
        if (text.includes(" ")) playSentence(text);
        else play(text);
      })
    );
  }

  // Every real toki pona word, for "is this typo actually another word?" checks.
  const REAL_WORDS = new Set(Object.keys(window.WORDS));
  // All answers we accept for a word in English (short gloss + dictionary + ku survey).
  const meaningsOf = (w) => Answers.acceptedMeanings(W(w), gloss(w));
  // Words that show the SAME short meaning (ale / ali both = "all, everything"):
  // when asked "type the word for X", any of them is right.
  const sameMeaning = (w) => [w, ...Exercises.allCourseWords().filter((o) => o !== w && gloss(o) === gloss(w))];
  const checkEn = (typed, w) => Answers.checkEnglish(typed, meaningsOf(w), gloss(w));
  const checkTp = (typed, w) => Answers.checkTokiPona(typed, sameMeaning(w), REAL_WORDS);

  function bar(pct, cls = "") {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    return `<div class="bar ${cls}"><div style="width:${p}%"></div></div>`;
  }

  // ---------- course progress ----------

  const units = () => window.COURSE.units;
  const allLessons = () => units().flatMap((u) => u.lessons);
  const spGroups = () => window.COURSE.sitelen.groups;

  function lessonDone(p, id) {
    return !!p.lessons[id]?.done;
  }
  function testPassed(p, unitId) {
    return !!p.tests[unitId]?.passed;
  }
  function unitUnlocked(p, i) {
    return i === 0 || testPassed(p, units()[i - 1].id);
  }
  function lessonUnlocked(p, unitIndex, lessonIndex) {
    if (!unitUnlocked(p, unitIndex)) return false;
    return lessonIndex === 0 || lessonDone(p, units()[unitIndex].lessons[lessonIndex - 1].id);
  }
  function unitLessonsDone(p, u) {
    return u.lessons.every((l) => lessonDone(p, l.id));
  }
  function spoken100(p) {
    return testPassed(p, units()[units().length - 1].id);
  }
  function spUnlocked(p) {
    return spoken100(p) || !!p.sitelenPeek;
  }

  function courseProgress(p) {
    let total = 0, done = 0;
    for (const u of units()) {
      for (const l of u.lessons) {
        total++;
        if (lessonDone(p, l.id)) done++;
      }
      total++;
      if (testPassed(p, u.id)) done++;
    }
    spGroups().forEach((_, i) => {
      total++;
      if (lessonDone(p, "sp" + i)) done++;
    });
    total++;
    if (testPassed(p, "sp")) done++;
    return { done, total, pct: (100 * done) / total };
  }

  function nextLesson(p) {
    for (let ui = 0; ui < units().length; ui++) {
      const u = units()[ui];
      if (!unitUnlocked(p, ui)) return null;
      for (const l of u.lessons) if (!lessonDone(p, l.id)) return { hash: "#/lesson/" + l.id, label: l.title };
      if (!testPassed(p, u.id)) return { hash: "#/test/" + u.id, label: `Unit ${ui + 1} test` };
    }
    if (spUnlocked(p)) {
      for (let i = 0; i < spGroups().length; i++)
        if (!lessonDone(p, "sp" + i)) return { hash: "#/sp/" + i, label: `sitelen pona ${i + 1}` };
      if (!testPassed(p, "sp")) return { hash: "#/sptest", label: "sitelen pona test" };
    }
    return null;
  }

  // ---------- flashcards ----------

  function ensureCard(p, word, dir) {
    const id = word + ":" + dir;
    if (!p.cards[id]) p.cards[id] = SRS.newCard(word, dir);
    return p.cards[id];
  }

  // After a lesson, the words you just learned go into your deck as "learning"
  // cards (you've seen them once), so they come back in ~10 min, then tomorrow.
  function addLessonCards(p, words, missed, dirs = ["rec", "prod"]) {
    const now = Date.now();
    for (const w of words)
      for (const dir of dirs) {
        const c = ensureCard(p, w, dir);
        if (c.state === "new") p.cards[c.id] = SRS.grade(c, missed.has(w) ? SRS.AGAIN : SRS.GOOD, now);
      }
  }

  // Words missed in a test become due right away.
  function markMissed(p, words, dirs = ["rec", "prod"]) {
    const now = Date.now();
    for (const w of words)
      for (const dir of dirs) {
        const c = ensureCard(p, w, dir);
        p.cards[c.id] = SRS.grade(c, SRS.AGAIN, now);
      }
  }

  function resetNewToday(p) {
    const today = Store.dayKey();
    if (p.newToday.day !== today) p.newToday = { day: today, count: 0 };
  }

  function dueCards(p, now = Date.now()) {
    return Object.values(p.cards)
      .filter((c) => c.state !== "new" && c.due <= now)
      .sort((a, b) => a.due - b.due);
  }
  function newCardsAvailable(p) {
    resetNewToday(p);
    const left = Math.max(0, p.settings.newPerDay - p.newToday.count);
    return Object.values(p.cards).filter((c) => c.state === "new").slice(0, left);
  }

  // Each word has 2 cards (toki pona→English and English→toki pona). Showing
  // both in a row feels like the same question twice, so — like Anki's
  // "bury siblings" — once you've reviewed one direction of a word today, the
  // other direction waits until tomorrow. Remembered per device in localStorage
  // (not part of progress, so nothing to sync).
  function buriedToday() {
    try {
      const b = JSON.parse(localStorage.getItem("sona.buried") || "{}");
      return b.day === Store.dayKey() && b.words && typeof b.words === "object" ? b.words : {};
    } catch {
      return {};
    }
  }
  function bury(word, dir) {
    const words = buriedToday();
    words[word] ??= dir; // remember which direction was done today
    try {
      localStorage.setItem("sona.buried", JSON.stringify({ day: Store.dayKey(), words }));
    } catch {
      /* storage full / private mode: worst case a sibling shows today */
    }
  }

  // The cards a review session will show: due cards first, then today's new
  // cards — at most ONE card per word, and never a buried sibling.
  function reviewQueue(p, now = Date.now()) {
    const buried = buriedToday();
    const seen = new Set();
    const out = [];
    for (const c of [...dueCards(p, now), ...newCardsAvailable(p)]) {
      if (seen.has(c.word)) continue;
      if (buried[c.word] && buried[c.word] !== c.dir) continue;
      seen.add(c.word);
      out.push(c);
    }
    return out;
  }

  function deckStats(p) {
    const byWord = {};
    for (const c of Object.values(p.cards)) {
      if (c.dir === "glyph") continue;
      // a word's level = its weakest card
      const lvl = c.state === "new" ? 0 : c.state !== "review" ? 1 : c.interval < SRS.MATURE_DAYS ? 2 : 3;
      byWord[c.word] = Math.min(byWord[c.word] ?? 9, lvl);
    }
    const v = Object.values(byWord);
    return {
      learning: v.filter((x) => x === 1).length,
      young: v.filter((x) => x === 2).length,
      mature: v.filter((x) => x === 3).length,
      fresh: v.filter((x) => x === 0).length,
    };
  }

  // ---------- layout ----------

  function header(p) {
    const today = p.xpByDay[Store.dayKey()] || 0;
    const goalPct = Math.min(100, (100 * today) / p.settings.dailyGoal);
    const due = reviewQueue(p).length;
    return `
      <header class="top">
        <a href="#/home" class="brand">sona <span class="sp">${W("sona")?.glyph || ""}</span></a>
        <nav>
          ${[["home", "Learn", "🏠"], ["review", "Review", "🧠"], ["sets", "Sets", "🗂"], ["dict", "Words", "📖"]]
            .map(([r, label, icon]) => `<a href="#/${r}" class="${route() === r ? "active" : ""}"><span class="nav-icon">${icon}</span>${label}${r === "review" && due ? ` <span class="pill">${due}</span>` : ""}</a>`)
            .join("")}
        </nav>
        <div class="stats">
          <span title="Streak" class="stat">🔥 ${Store.displayStreak(p)}</span>
          <span title="XP today / daily goal" class="stat goal">⚡ ${today}/${p.settings.dailyGoal}<span class="goal-bar"><span style="width:${goalPct}%"></span></span></span>
          ${sync ? `<a href="#/profile" id="syncChip" class="sync-chip" title="Cloud sync">${chipText()}</a>` : ""}
          ${themeBtn()}
          ${muteBtn()}
          <a href="#/profile" class="me" title="Profile">${esc(p.avatar)} <span class="me-name">${esc(p.name)}</span></a>
        </div>
      </header>`;
  }

  // ---------- colour theme (saved per device, not per profile) ----------
  const THEMES = { light: "Light", dark: "Dark", auto: "Auto (follow my device)" };
  const getTheme = () => document.documentElement.dataset.theme || "light";
  function setTheme(t) {
    if (!THEMES[t]) t = "light";
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem("sona.theme", t);
    } catch {
      /* private mode: theme just won't be remembered */
    }
  }
  const isDarkNow = () => getTheme() === "dark" || (getTheme() === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  function themeBtn() {
    return `<button class="icon-btn" data-theme-toggle title="Light / dark">${isDarkNow() ? "☀️" : "🌙"}</button>`;
  }
  function wireTheme(root = $app) {
    root.querySelectorAll("[data-theme-toggle]").forEach((b) =>
      b.addEventListener("click", () => {
        setTheme(isDarkNow() ? "light" : "dark");
        b.textContent = isDarkNow() ? "☀️" : "🌙";
      })
    );
  }

  // 🔊 / 🔇 button: turns all sounds on/off for this profile.
  function muteBtn() {
    return `<button class="icon-btn mute" data-mute title="Sounds on/off">${soundOn() ? "🔊" : "🔇"}</button>`;
  }
  function wireMute(root = $app) {
    root.querySelectorAll("[data-mute]").forEach((b) =>
      b.addEventListener("click", () => {
        const p = P();
        if (!p) return;
        p.settings.sound = !soundOn();
        if (!p.settings.sound) stopAudio();
        p.updatedAt = Date.now();
        persist();
        b.textContent = soundOn() ? "🔊" : "🔇";
      })
    );
  }

  function page(p, body) {
    $app.innerHTML = header(p) + `<div class="page">${body}</div>`;
    wireAudio();
    wireMute();
    wireTheme();
  }

  // ---------- screens ----------

  function screenProfiles() {
    const list = Object.values(state.profiles);
    $app.innerHTML = `
      <div class="center-card">
        <h1>sona <span class="sp">${W("sona")?.glyph || ""}</span></h1>
        <p class="muted">learn toki pona — lessons + spaced repetition</p>
        ${list.length ? `<h2>Who's learning?</h2><div class="profile-list">${list
          .map((p) => `<button class="profile-btn" data-id="${esc(p.id)}"><span class="big">${esc(p.avatar)}</span>${esc(p.name)}<small>${esc(p.xp)} XP · 🔥 ${Store.displayStreak(p)}</small></button>`)
          .join("")}</div>` : ""}
        ${sync && !sync.user() ? `<p><button class="btn" id="cloudSignIn">☁ Already learning on another device? Sign in with Google</button></p>` : ""}
        ${sync && sync.user() && !sync.linked() ? `<p>Signed in as <b>${esc(sync.user().name)}</b>. <button class="btn primary" id="cloudDownload">☁ Download my cloud progress</button></p><p class="tiny muted">(First time? Create a profile below, then link it on the Profile page.)</p>` : ""}
        <h2>${list.length ? "Add a profile" : "Create your profile"}</h2>
        <form id="newProfile" class="stack">
          <input id="pname" maxlength="30" placeholder="Your name" required autocomplete="off">
          <div class="avatars">${AVATARS.map((a, i) => `<label><input type="radio" name="av" value="${a}" ${i === 0 ? "checked" : ""}><span>${a}</span></label>`).join("")}</div>
          <button class="btn primary">Start learning</button>
        </form>
      </div>`;
    $app.querySelectorAll(".profile-btn").forEach((b) =>
      b.addEventListener("click", () => {
        state.activeId = b.dataset.id;
        persist();
        go("#/home");
      })
    );
    wireCloudButtons();
    document.getElementById("newProfile").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("pname").value.trim();
      if (!name) return;
      const av = $app.querySelector("input[name=av]:checked").value;
      const p = Store.createProfile(name, av);
      state.profiles[p.id] = p;
      state.activeId = p.id;
      if (persist()) go("#/home");
    });
  }

  function screenHome(p) {
    const prog = courseProgress(p);
    const queueNow = reviewQueue(p);
    const due = queueNow.filter((c) => c.state !== "new").length;
    const fresh = queueNow.length - due;
    const next = nextLesson(p);
    const ds = deckStats(p);
    const totalWords = Exercises.allCourseWords().length;
    const nudge = due > 50;

    let path = "";
    units().forEach((u, ui) => {
      const open = unitUnlocked(p, ui);
      const done = u.lessons.filter((l) => lessonDone(p, l.id)).length + (testPassed(p, u.id) ? 1 : 0);
      const tot = u.lessons.length + 1;
      path += `<section class="unit ${open ? "" : "locked"}">
        <div class="unit-head"><div><h3>Unit ${ui + 1}: ${esc(u.title)}</h3><small class="muted">${esc(u.book)}</small></div>
        <div class="unit-prog">${done}/${tot}${bar((100 * done) / tot)}</div></div>
        <div class="nodes">`;
      u.lessons.forEach((l, li) => {
        const ok = lessonUnlocked(p, ui, li);
        const d = lessonDone(p, l.id);
        const cls = d ? "done" : ok ? "current" : "locked";
        path += `<a class="node ${cls}" style="--i:${li}" ${ok ? `href="#/lesson/${l.id}"` : ""} title="${esc(l.title)}">
          <span class="dot">${d ? "✓" : ok ? "★" : "🔒"}</span><span class="lbl">${esc(l.title)}</span></a>`;
      });
      const testOk = open && unitLessonsDone(p, u);
      const tp = testPassed(p, u.id);
      path += `<a class="node test ${tp ? "done" : testOk ? "current" : "locked"}" style="--i:${u.lessons.length}" ${testOk ? `href="#/test/${u.id}"` : ""}>
          <span class="dot">${tp ? "🏆" : testOk ? "📝" : "🔒"}</span><span class="lbl">Unit test${p.tests[u.id]?.best != null ? ` · best ${esc(p.tests[u.id].best)}%` : ""}</span></a>
        </div></section>`;
    });

    // sitelen pona unit
    const spOpen = spUnlocked(p);
    const spDone = spGroups().filter((_, i) => lessonDone(p, "sp" + i)).length + (testPassed(p, "sp") ? 1 : 0);
    path += `<section class="unit sp-unit ${spOpen ? "" : "locked"}">
      <div class="unit-head"><div><h3>Final unit: sitelen pona <span class="sp">${W("sitelen").glyph}${W("pona").glyph}</span></h3>
      <small class="muted">${spoken100(p) ? "Required to finish the course" : "Unlocks after the Unit " + units().length + " test — required for 100%"}</small></div>
      <div class="unit-prog">${spDone}/${spGroups().length + 1}${bar((100 * spDone) / (spGroups().length + 1))}</div></div>`;
    if (!spOpen) {
      path += `<button class="btn" id="peek">👀 Peek early (optional)</button>`;
    } else {
      path += `<div class="nodes">`;
      spGroups().forEach((g, i) => {
        const ok = i === 0 || lessonDone(p, "sp" + (i - 1));
        const d = lessonDone(p, "sp" + i);
        path += `<a class="node ${d ? "done" : ok ? "current" : "locked"}" style="--i:${i}" ${ok ? `href="#/sp/${i}"` : ""}>
          <span class="dot">${d ? "✓" : ok ? "★" : "🔒"}</span><span class="lbl">Glyphs: units ${g.map((x) => x.slice(1)).join(", ")}</span></a>`;
      });
      const tOk = spGroups().every((_, i) => lessonDone(p, "sp" + i));
      const tp = testPassed(p, "sp");
      path += `<a class="node test ${tp ? "done" : tOk ? "current" : "locked"}" style="--i:${spGroups().length}" ${tOk ? `href="#/sptest"` : ""}>
        <span class="dot">${tp ? "🏆" : tOk ? "📝" : "🔒"}</span><span class="lbl">sitelen pona test</span></a></div>`;
    }
    path += `</section>`;

    page(
      p,
      `<div class="home-grid">
        <div class="card today ${due ? "hot" : ""}">
          <div class="today-row">
            <div><div class="today-label">🧠 Reviews</div>
              <div class="today-value">${due ? `<b>${due}</b> due${fresh ? ` · ${fresh} new` : ""}` : fresh ? `<b>${fresh}</b> new cards` : `<span class="muted">All done · next ${nextDueText(p)}</span>`}</div></div>
            ${due || fresh ? `<a class="btn ${due ? "primary" : ""}" href="#/review">Review</a>` : ""}
          </div>
          <div class="today-row">
            <div><div class="today-label">▶ Next lesson</div>
              <div class="today-value">${next ? esc(next.label) : "🎉 Course complete!"}</div></div>
            ${next ? `<a class="btn ${due ? "" : "primary"}" href="${next.hash}">Start</a>` : ""}
          </div>
          ${nudge ? `<p class="warn tiny">${due} reviews waiting — clear some before adding new words.</p>` : `<p class="tiny muted">Do reviews first every day — that's what makes words stick.</p>`}
        </div>
        <div class="card progress-card">
          <h2>Progress</h2>
          <p>Course: ${prog.done}/${prog.total} steps</p>${bar(prog.pct)}
          <p>Words: ${ds.learning + ds.young + ds.mature}/${totalWords} learned</p>
          <div class="stackbar" title="learning / young / mature">
            <div class="l" style="flex:${ds.learning}"></div><div class="y" style="flex:${ds.young}"></div><div class="m" style="flex:${ds.mature}"></div><div class="r" style="flex:${Math.max(0, totalWords - ds.learning - ds.young - ds.mature)}"></div>
          </div>
          <p class="tiny"><span class="key l"></span>learning ${ds.learning} <span class="key y"></span>young ${ds.young} <span class="key m"></span>mature ${ds.mature}</p>
        </div>
        <div class="path">${path}</div>
      </div>`
    );
    const peek = document.getElementById("peek");
    if (peek)
      peek.addEventListener("click", () => {
        p.sitelenPeek = true;
        persist();
        render();
      });
  }

  function nextDueText(p) {
    const upcoming = Object.values(p.cards).filter((c) => c.state !== "new").map((c) => c.due);
    if (!upcoming.length) return "after your first lesson";
    const ms = Math.min(...upcoming) - Date.now();
    if (ms < 3600e3) return "in " + Math.max(1, Math.round(ms / 60e3)) + " min";
    if (ms < 86400e3) return "in " + Math.round(ms / 3600e3) + " h";
    return "in " + Math.round(ms / 86400e3) + " days";
  }

  // ---------- lesson player ----------
  //
  // Shared by lessons, unit tests and sitelen pona. `opts`:
  //   kind: "lesson" | "test"  (tests: no retries of wrong answers, pass mark 80%)
  //   onFinish(result) → called with { correct, total, missedWords }

  function screenPlayer(p, exercises, opts) {
    if (!exercises) return go("#/home");
    const queue = exercises.slice();
    const graded = queue.filter((e) => !["notes", "intro", "glyphs"].includes(e.type)).length;
    let pos = 0;
    let correct = 0, answered = 0;
    const missed = new Set();
    const singleMissed = new Set(); // missed on a single-word question
    const isTest = opts.kind === "test";

    function draw() {
      if (pos >= queue.length) return finish();
      const ex = queue[pos];
      const pct = (100 * pos) / queue.length;
      $app.innerHTML = `
        <div class="player">
          <div class="player-top"><a href="#/home" class="icon-btn" title="Quit">✕</a>${bar(pct, "thick")}${muteBtn()}<span class="muted ptitle">${esc(opts.title)}</span></div>
          <div class="ex" id="ex"></div>
          <div class="feedback" id="fb"></div>
        </div>`;
      wireMute();
      renderExercise(ex);
    }

    function footer(html) {
      const fb = document.getElementById("fb");
      fb.className = "feedback";
      fb.innerHTML = `<div class="fb-inner">${html}</div>`;
    }

    // The bottom bar while a question is open: Skip on the left, Check (if any) on the right.
    function actionBar(ex, checkLabel) {
      footer(`<button class="btn ghost" id="skip">Skip</button>${checkLabel ? `<button class="btn primary" id="check">${checkLabel}</button>` : "<span></span>"}`);
      document.getElementById("skip").addEventListener("click", () => {
        const box = document.getElementById("ex");
        if (box.dataset.done) return;
        box.dataset.done = "1";
        box.querySelectorAll("button, input").forEach((el) => (el.disabled = true));
        if (ex.type === "mc") {
          // highlight the right option so you can see it
          box.querySelectorAll(".opt").forEach((b, j) => ex.options[j] === ex.answer && b.classList.add("right"));
        }
        result(false, ex, "", { skipped: true });
      });
    }

    // What the right answer looks like, for the feedback bar.
    function answerText(ex) {
      if (ex.type === "match") return ex.pairs.map((x) => `${esc(x[0])} = ${esc(gloss(x[0]))}`).join(" · ");
      if (ex.type === "tiles") return esc(ex.answer);
      if (ex.ask === "sent") return `${esc(ex.prompt)} = ${esc(ex.answer)}`;
      if (ex.ask === "tp2glyph" || ex.ask === "glyph2tp") return `${glyph(ex.word)} ${esc(ex.word)} = ${esc(gloss(ex.word))}`;
      return `${esc(ex.word)} = ${esc(gloss(ex.word))}`;
    }

    // Called by every graded exercise (and by Skip).
    function result(ok, ex, note = "", { skipped = false } = {}) {
      if (!(skipped && !isTest)) {
        // a skip in a LESSON doesn't count against your accuracy (it still comes back)
        answered++;
        p.stats.answered++;
      }
      if (ok) {
        correct++;
        p.stats.correct++;
        Store.addXP(p, 1);
      } else {
        for (const w of wordsOf(ex)) missed.add(w);
        if (ex.word) singleMissed.add(ex.word);
        // In lessons, wrong/skipped exercises come back at the end (not in tests).
        if (!isTest) queue.push({ ...ex, retry: true });
      }
      // Sound: a quick tone, then the toki pona answer spoken out loud.
      if (!skipped) tone(ok ? "good" : "bad");
      if (ex.type === "tiles") playSentence(ex.answer, 250);
      else if (ex.ask === "sent") playSentence(ex.prompt, 250);
      else if (ex.word) setTimeout(() => play(ex.word), 250);

      const fb = document.getElementById("fb");
      fb.className = "feedback " + (ok ? "good" : skipped ? "meh" : "bad");
      const full = ex.word && W(ex.word) ? `<div class="tiny muted full-def">Dictionary: ${esc(W(ex.word).def)}</div>` : "";
      fb.innerHTML = `<div class="fb-inner">
        <div class="fb-msg">${ok ? "✅ Correct!" : skipped ? "⏭ Skipped" : "❌ Not quite."} ${note}
          <div>${answerText(ex)}</div>${full}</div>
        <button class="btn ${ok ? "primary" : skipped ? "" : "danger"}" id="next">Continue ⏎</button></div>`;
      const next = document.getElementById("next");
      next.focus();
      next.addEventListener("click", () => {
        pos++;
        draw();
      });
    }

    function wordsOf(ex) {
      if (ex.word) return [ex.word];
      if (ex.type === "match") return ex.pairs.map((x) => x[0]);
      if (ex.type === "tiles") return ex.answer.split(" ").filter((w) => W(w));
      return [];
    }

    function continueOnly(label = "Continue ⏎") {
      footer(`<span></span><button class="btn primary" id="next">${label}</button>`);
      const n = document.getElementById("next");
      n.focus();
      n.addEventListener("click", () => {
        pos++;
        draw();
      });
    }

    function renderExercise(ex) {
      const box = document.getElementById("ex");
      const showG = p.settings.showGlyphs || opts.glyphs;
      const retry = ex.retry ? `<p class="retry">↻ Let's try that one again</p>` : "";
      stopAudio();

      if (ex.type === "notes") {
        box.innerHTML = `<h2>📖 ${esc(ex.title)}</h2><div class="notes">${ex.notes.map((n) => `<p>${n}</p>`).join("")}</div>`;
        return continueOnly("Got it ⏎");
      }
      if (ex.type === "intro") {
        const w = W(ex.word);
        box.innerHTML = `<p class="label">New word</p>
          <div class="word-card">
            <div class="big-word">${esc(ex.word)} ${audioBtn(ex.word)}</div>
            ${glyph(ex.word, "huge")}
            <div class="gloss">${esc(gloss(ex.word))}</div>
            <details class="more"><summary>Full dictionary meaning</summary>
              <div class="def">${esc(w.def)}</div>
              ${w.pu ? `<div class="pu muted"><b>pu:</b> ${esc(w.pu)}</div>` : ""}</details>
          </div>`;
        wireAudio(box);
        play(ex.word);
        return continueOnly();
      }
      if (ex.type === "glyphs") {
        box.innerHTML = `<h2>New glyphs</h2><p class="muted">Tap one to hear it. Many are little pictures of the meaning.</p>
          <div class="glyph-grid">${ex.words.map((w) => `<button class="glyph-cell" data-play="${esc(w)}">${glyph(w, "big")}<span>${esc(w)}</span><small>${esc(gloss(w))}</small></button>`).join("")}</div>`;
        wireAudio(box);
        return continueOnly();
      }
      if (ex.type === "mc") return renderMC(box, ex, retry, showG);
      if (ex.type === "typeEn" || ex.type === "typeTp") return renderType(box, ex, retry, showG);
      if (ex.type === "match") return renderMatch(box, ex, retry);
      if (ex.type === "tiles") return renderTiles(box, ex, retry);
    }

    function renderMC(box, ex, retry, showG) {
      let q, optLabel;
      switch (ex.ask) {
        case "tp2en":
          q = `What does <b class="tp">${esc(ex.word)}</b> mean? ${audioBtn(ex.word)} ${showG ? glyph(ex.word) : ""}`;
          optLabel = (o) => esc(gloss(o));
          break;
        case "en2tp":
          q = `Which word means <b>“${esc(gloss(ex.word))}”</b>?`;
          optLabel = (o) => esc(o);
          break;
        case "audio":
          q = `Listen — which word is it? <button class="icon-btn big" data-play="${esc(ex.word)}">🔊</button>`;
          optLabel = (o) => esc(o);
          break;
        case "glyph2tp":
          q = `Which word is this glyph?<div>${glyph(ex.word, "huge")}</div>`;
          optLabel = (o) => esc(o);
          break;
        case "tp2glyph":
          q = `Which glyph is <b class="tp">${esc(ex.word)}</b>? ${audioBtn(ex.word)}`;
          optLabel = (o) => glyph(o, "big");
          break;
        case "sent":
          q = `Translate: <b class="tp">${esc(ex.prompt)}</b> <button class="icon-btn" data-play="${esc(ex.prompt)}" title="Play">🔊</button>`;
          optLabel = (o) => esc(o);
          break;
      }
      box.innerHTML = `${retry}<h2 class="q">${q}</h2>
        <div class="options">${ex.options.map((o, i) => `<button class="opt" data-i="${i}"><kbd>${i + 1}</kbd> ${optLabel(o)}</button>`).join("")}</div>`;
      wireAudio(box);
      // Speak whatever toki pona is on screen (never the hidden answer).
      if (["tp2en", "audio", "tp2glyph"].includes(ex.ask)) play(ex.word);
      if (ex.ask === "sent") playSentence(ex.prompt);
      actionBar(ex, "");
      const choose = (i) => {
        if (box.dataset.done) return;
        box.dataset.done = "1";
        const ok = ex.options[i] === ex.answer;
        box.querySelectorAll(".opt").forEach((b, j) => {
          b.disabled = true;
          if (ex.options[j] === ex.answer) b.classList.add("right");
          else if (j === i) b.classList.add("wrong");
        });
        result(ok, ex);
      };
      box.querySelectorAll(".opt").forEach((b) =>
        b.addEventListener("click", () => {
          // en2tp / glyph options are toki pona words: say them when tapped? No —
          // that would give the answer away. They're spoken after you answer.
          choose(+b.dataset.i);
        })
      );
      keyHandler = (e) => {
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= ex.options.length && !box.dataset.done) choose(n - 1);
      };
    }

    function renderType(box, ex, retry, showG) {
      const toEn = ex.type === "typeEn";
      const q = toEn
        ? `Type the meaning of <b class="tp">${esc(ex.word)}</b> ${audioBtn(ex.word)} ${showG ? glyph(ex.word) : ""}`
        : `Type the toki pona word for <b>“${esc(gloss(ex.word))}”</b>`;
      box.innerHTML = `${retry}<h2 class="q">${q}</h2>
        <form id="tf"><input id="ti" class="type-in" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="${toEn ? "in English — close is fine" : "in toki pona"}"></form>`;
      wireAudio(box);
      if (toEn) play(ex.word);
      actionBar(ex, "Check ⏎");
      const input = document.getElementById("ti");
      input.focus();
      const check = () => {
        if (box.dataset.done || !input.value.trim()) return;
        box.dataset.done = "1";
        input.disabled = true;
        const r = toEn ? checkEn(input.value, ex.word) : checkTp(input.value, ex.word);
        // Right but not one of the short meanings / a typo → show what we matched.
        const note = r.correct && r.typo ? "(close enough — watch the spelling)" : "";
        result(r.correct, ex, note);
      };
      document.getElementById("tf").addEventListener("submit", (e) => {
        e.preventDefault();
        check();
      });
      document.getElementById("check").addEventListener("click", check);
    }

    function renderMatch(box, ex, retry) {
      const left = Exercises.shuffle(ex.pairs.map((x) => x[0]));
      const right = Exercises.shuffle(ex.pairs.map((x) => x[0]));
      const rightLabel = (w) => (ex.glyph ? glyph(w, "big") : esc(gloss(w)));
      box.innerHTML = `${retry}<h2 class="q">Tap the matching pairs</h2>
        <div class="match"><div>${left.map((w) => `<button class="opt m" data-side="l" data-w="${esc(w)}">${esc(w)}</button>`).join("")}</div>
        <div>${right.map((w) => `<button class="opt m" data-side="r" data-w="${esc(w)}">${rightLabel(w)}</button>`).join("")}</div></div>`;
      actionBar(ex, "");
      let sel = null, mistakes = 0, matched = 0;
      box.querySelectorAll(".m").forEach((b) =>
        b.addEventListener("click", () => {
          if (b.disabled) return;
          if (b.dataset.side === "l") play(b.dataset.w); // hear every toki pona word you tap
          if (!sel || sel.dataset.side === b.dataset.side) {
            if (sel) sel.classList.remove("sel");
            sel = b;
            b.classList.add("sel");
            return;
          }
          if (sel.dataset.w === b.dataset.w) {
            [sel, b].forEach((x) => {
              x.classList.remove("sel");
              x.classList.add("right");
              x.disabled = true;
            });
            matched++;
            if (b.dataset.side === "r") play(b.dataset.w);
            sel = null;
            if (matched === ex.pairs.length) {
              const ok = mistakes === 0;
              box.dataset.done = "1";
              result(ok, { ...ex, word: undefined }, ok ? "" : `(${mistakes} mistake${mistakes > 1 ? "s" : ""})`);
            }
          } else {
            mistakes++;
            tone("bad");
            const s = sel;
            [s, b].forEach((x) => x.classList.add("wrong"));
            setTimeout(() => [s, b].forEach((x) => x.classList.remove("wrong", "sel")), 500);
            sel = null;
          }
        })
      );
    }

    function renderTiles(box, ex, retry) {
      box.innerHTML = `${retry}<h2 class="q">Write this in toki pona:<br><b>${esc(ex.en)}</b></h2>
        <div class="answer-line" id="line"></div>
        <div class="tiles" id="bank">${ex.tiles.map((t, i) => `<button class="tile" data-i="${i}">${esc(t)}</button>`).join("")}</div>`;
      actionBar(ex, "Check ⏎");
      const line = document.getElementById("line");
      const bank = document.getElementById("bank");
      bank.querySelectorAll(".tile").forEach((t) =>
        t.addEventListener("click", () => {
          if (box.dataset.done) return;
          // move the tile between the bank and the answer line
          const adding = t.parentElement === bank;
          (adding ? line : bank).appendChild(t);
          if (adding) play(t.textContent); // hear each word as you build the sentence
          t.blur(); // so Enter means "Check", not "click this tile again"
        })
      );
      const check = () => {
        if (box.dataset.done || !line.children.length) return;
        box.dataset.done = "1";
        const built = [...line.children].map((t) => t.textContent).join(" ");
        const r = Answers.checkTokiPona(built, [ex.answer, ...ex.alt]);
        result(r.correct && !r.typo, ex);
      };
      document.getElementById("check").addEventListener("click", check);
    }

    function finish() {
      const pct = answered ? Math.round((100 * correct) / answered) : 100;
      // For tests, score only counts first attempts (there are no retries anyway).
      const score = isTest ? Math.round((100 * correct) / Math.max(1, graded)) : pct;
      const out = opts.onFinish({ correct, answered, score, missed, singleMissed });
      persist();
      $app.innerHTML = `
        <div class="center-card done-card">
          <h1>${out.passed === false ? "😬 Not yet" : "🎉 " + (out.headline || "Nice work!")}</h1>
          <p class="score">${score}%</p>
          <p>${correct} of ${answered} correct · +${out.xp} XP</p>
          ${out.message ? `<p>${out.message}</p>` : ""}
          ${missed.size ? `<p class="muted">Practise these: ${[...missed].map((w) => `<b>${esc(w)}</b>`).join(", ")} — they're in your review deck.</p>` : ""}
          <div class="row">${out.retryHash ? `<a class="btn" href="${out.retryHash}">Try again</a>` : ""}<a class="btn primary" href="#/home">Continue</a></div>
        </div>`;
    }

    draw();
  }

  // Keyboard: Enter presses the visible Continue/Check; number keys pick options.
  let keyHandler = null;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" && document.activeElement.closest("form")) return; // form submit handles it
      const btn = document.getElementById("next") || document.getElementById("check");
      if (btn && tag !== "BUTTON") {
        e.preventDefault();
        btn.click();
      }
      return;
    }
    if (document.activeElement?.tagName === "INPUT") return;
    if (keyHandler) keyHandler(e);
  });
  window.addEventListener("hashchange", () => (keyHandler = null));

  function startLesson(p, id) {
    const found = Exercises.findLesson(id);
    if (!found) return go("#/home");
    const ui = units().indexOf(found.unit);
    const li = found.unit.lessons.indexOf(found.lesson);
    if (!lessonUnlocked(p, ui, li)) return go("#/home");
    screenPlayer(p, Exercises.buildLesson(id), {
      kind: "lesson",
      title: found.lesson.title,
      onFinish: ({ score, missed }) => {
        const first = !lessonDone(p, id);
        const rec = (p.lessons[id] ??= { done: false, best: 0, times: 0 });
        rec.done = true;
        rec.times++;
        rec.best = Math.max(rec.best, score);
        addLessonCards(p, found.lesson.words, missed);
        const xp = XP.lesson + (missed.size === 0 ? XP.perfect : 0);
        Store.addXP(p, xp);
        return {
          xp,
          headline: first ? "Lesson complete!" : "Lesson replayed!",
          message: first ? `${found.lesson.words.length} new words added to your review deck.` : "",
        };
      },
    });
  }

  function startTest(p, unitId) {
    const ui = units().findIndex((u) => u.id === unitId);
    if (ui < 0 || !unitUnlocked(p, ui) || !unitLessonsDone(p, units()[ui])) return go("#/home");
    screenPlayer(p, Exercises.buildTest(unitId), {
      kind: "test",
      title: `Unit ${ui + 1} test`,
      onFinish: ({ score, missed, singleMissed }) => {
        const rec = (p.tests[unitId] ??= { passed: false, best: 0 });
        rec.best = Math.max(rec.best, score);
        const passed = score >= 80;
        // Only words tested on their own count as "missed" here — one wrong
        // sentence shouldn't reset every word in it.
        const missedWords = [...missed].filter((w) => singleMissed.has(w));
        if (missedWords.length) markMissed(p, missedWords);
        let xp = 0;
        if (passed) {
          xp = rec.passed ? 5 : XP.test;
          rec.passed = true;
          Store.addXP(p, xp);
        }
        return {
          passed,
          xp,
          headline: "Test passed!",
          message: passed ? (ui + 1 < units().length ? `Unit ${ui + 2} unlocked.` : "Spoken course finished — sitelen pona unlocked!") : "You need 80% to pass. Review the missed words, then try again.",
          retryHash: passed ? null : "#/test/" + unitId,
        };
      },
    });
  }

  function startGlyphLesson(p, i) {
    if (!spUnlocked(p) || !(i === 0 || lessonDone(p, "sp" + (i - 1)))) return go("#/home");
    const words = Exercises.glyphWords(i);
    screenPlayer(p, Exercises.buildGlyphLesson(i), {
      kind: "lesson",
      glyphs: true,
      title: "sitelen pona " + (i + 1),
      onFinish: ({ score, missed }) => {
        const rec = (p.lessons["sp" + i] ??= { done: false, best: 0, times: 0 });
        rec.done = true;
        rec.times++;
        rec.best = Math.max(rec.best, score);
        addLessonCards(p, words, missed, ["glyph"]);
        Store.addXP(p, XP.lesson);
        return { xp: XP.lesson, headline: "Glyphs learned!", message: `${words.length} glyph cards added to your review deck.` };
      },
    });
  }

  function startGlyphTest(p) {
    if (!spUnlocked(p) || !spGroups().every((_, i) => lessonDone(p, "sp" + i))) return go("#/home");
    screenPlayer(p, Exercises.buildGlyphTest(), {
      kind: "test",
      glyphs: true,
      title: "sitelen pona test",
      onFinish: ({ score, missed }) => {
        const rec = (p.tests.sp ??= { passed: false, best: 0 });
        rec.best = Math.max(rec.best, score);
        const passed = score >= 80;
        if (missed.size) markMissed(p, [...missed], ["glyph"]);
        let xp = 0;
        if (passed) {
          xp = rec.passed ? 5 : XP.test;
          rec.passed = true;
          Store.addXP(p, xp);
        }
        return { passed, xp, headline: "sitelen pona mastered!", retryHash: passed ? null : "#/sptest" };
      },
    });
  }

  // ---------- review session (the spaced-repetition part) ----------

  function screenReview(p) {
    resetNewToday(p);
    // Each card is shown ONCE per session; your answer decides when it comes
    // back (Again → next session, Good → tomorrow or later, …).
    const queue = reviewQueue(p).map((c) => c.id);
    let done = 0, right = 0;
    const startTotal = queue.length;

    if (!queue.length) {
      return page(p, `<div class="center-card"><h1>✨ All caught up</h1><p>No reviews due. Next one ${nextDueText(p)}.</p>
        <p class="muted">Want more? Do a lesson, or add a vocab set to your deck.</p>
        <div class="row"><a class="btn primary" href="#/home">Learn</a><a class="btn" href="#/sets">Vocab sets</a></div></div>`);
    }

    function draw() {
      if (!queue.length) return finished();
      const card = p.cards[queue[0]];
      const isNew = card.state === "new";
      let prompt, placeholder;
      if (card.dir === "rec") {
        prompt = `<div class="big-word tp">${esc(card.word)} ${audioBtn(card.word)}</div>${p.settings.showGlyphs ? glyph(card.word, "big") : ""}<p class="muted">Type the meaning</p>`;
        placeholder = "in English";
      } else if (card.dir === "prod") {
        prompt = `<div class="big-word">“${esc(gloss(card.word))}”</div><p class="muted">Type the toki pona word</p>`;
        placeholder = "in toki pona";
      } else {
        prompt = `${glyph(card.word, "huge")}<p class="muted">Which word is this glyph?</p>`;
        placeholder = "in toki pona";
      }
      $app.innerHTML = `
        <div class="player">
          <div class="player-top"><a href="#/home" class="icon-btn" title="Stop">✕</a>${bar((100 * done) / Math.max(1, startTotal), "thick")}${muteBtn()}<span class="muted ptitle">${queue.length} left</span></div>
          <div class="ex review-card">
            ${isNew ? `<span class="badge">new card</span>` : card.leech ? `<span class="badge warn">leech — this one's tricky</span>` : ""}
            ${prompt}
            <form id="rf"><input id="ri" class="type-in" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${placeholder}"></form>
          </div>
          <div class="feedback" id="fb"><div class="fb-inner"><button class="btn ghost" id="rskip">Skip</button><button class="btn primary" id="check">Check ⏎</button></div></div>
        </div>`;
      wireAudio();
      wireMute();
      const input = document.getElementById("ri");
      input.focus();
      if (card.dir === "rec" && !p.settings.showGlyphs) play(card.word);
      const reveal = () => {
        if (input.disabled) return;
        input.disabled = true;
        const val = input.value;
        let r = { correct: false, typo: false };
        if (val.trim()) {
          r = card.dir === "rec" ? checkEn(val, card.word) : checkTp(val, card.word);
          // particles have no typeable meaning — any attempt is self-graded
          if (card.dir === "rec" && !meaningsOf(card.word).length) r = { correct: true, typo: false, self: true };
        }
        const suggested = !val.trim() ? SRS.AGAIN : r.self ? SRS.GOOD : r.correct ? (r.typo ? SRS.HARD : SRS.GOOD) : SRS.AGAIN;
        const now = Date.now();
        const labels = { 1: "Again", 2: "Hard", 3: "Good", 4: "Easy" };
        const fb = document.getElementById("fb");
        fb.className = "feedback " + (suggested >= 3 ? "good" : suggested === 2 ? "meh" : "bad");
        if (val.trim() && !r.self) tone(r.correct ? "good" : "bad");
        fb.innerHTML = `<div class="fb-inner">
          <div class="fb-msg">${!val.trim() ? "Here's the answer:" : r.self ? "Check yourself:" : r.correct ? (r.typo ? "✅ Right (check spelling)" : "✅ Correct!") : "❌ Not quite."}
            <div><b class="tp">${esc(card.word)}</b> ${glyph(card.word)} ${audioBtn(card.word)} = <b>${esc(gloss(card.word))}</b></div>
            <div class="tiny muted full-def">Dictionary: ${esc(W(card.word).def)}</div></div>
          <div class="grades">${[1, 2, 3, 4]
            .map((g) => `<button class="btn grade g${g} ${g === suggested ? "suggested" : ""}" data-g="${g}"><kbd>${g}</kbd> ${labels[g]}<small>${SRS.previewLabel(card, g, now)}</small></button>`)
            .join("")}</div></div>`;
        wireAudio(fb);
        play(card.word);
        fb.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => gradeIt(+b.dataset.g)));
        fb.querySelector(".suggested").focus();
        keyHandler = (e) => {
          const n = parseInt(e.key, 10);
          if (n >= 1 && n <= 4) gradeIt(n);
        };
      };
      const gradeIt = (g) => {
        keyHandler = null;
        const now = Date.now();
        const wasNew = card.state === "new";
        const next = SRS.grade(card, g, now);
        p.cards[card.id] = next;
        if (wasNew) p.newToday.count++;
        p.stats.answered++;
        if (g >= 2) {
          p.stats.correct++;
          right++;
        }
        Store.addXP(p, XP.review);
        done++;
        queue.shift();
        bury(card.word, card.dir); // the other direction of this word waits until tomorrow
        persist();
        draw();
      };
      document.getElementById("rf").addEventListener("submit", (e) => {
        e.preventDefault();
        reveal();
      });
      document.getElementById("check").addEventListener("click", reveal);
      document.getElementById("rskip").addEventListener("click", () => {
        input.value = ""; // skipping = "I don't know" → shows the answer, suggests Again
        reveal();
      });
    }

    function finished() {
      persist();
      page(p, `<div class="center-card done-card"><h1>🎉 Reviews done!</h1>
        <p>${done} cards · ${done ? Math.round((100 * right) / done) : 0}% remembered · +${done * XP.review} XP</p>
        <p class="muted">Next review ${nextDueText(p)}.</p><a class="btn primary" href="#/home">Back to learning</a></div>`);
    }

    draw();
  }

  // ---------- vocab sets & flashcards ----------

  function allSets(p) {
    const sets = [];
    units().forEach((u, i) =>
      sets.push({ id: "unit-" + u.id, title: `Unit ${i + 1}: ${u.title}`, words: u.lessons.flatMap((l) => l.words), group: "Course units" })
    );
    for (const s of window.VOCAB_SETS) sets.push({ ...s, group: "Themes" });
    const vals = Object.values(window.WORDS);
    sets.push({ id: "all-pu", title: "All pu words", words: vals.filter((w) => w.book === "pu").map((w) => w.word), group: "Big sets" });
    sets.push({ id: "ku-suli", title: "ku suli (extra common words)", words: vals.filter((w) => w.book === "ku suli").map((w) => w.word), group: "Big sets" });
    sets.push({ id: "starred", title: "⭐ My starred words", words: p.starred.filter((w) => W(w)), group: "Mine" });
    return sets;
  }

  function screenSets(p) {
    const sets = allSets(p);
    const groups = [...new Set(sets.map((s) => s.group))];
    page(p, `<h1>Vocab sets</h1>
      <p class="muted">Browse any set as flashcards, or add it to your review deck so spaced repetition takes over. New cards enter at ${p.settings.newPerDay}/day (change in Profile).</p>
      ${groups
        .map((g) => `<h2>${esc(g)}</h2><div class="set-grid">${sets
          .filter((s) => s.group === g)
          .map((s) => {
            const inDeck = s.words.filter((w) => p.cards[w + ":rec"]).length;
            return `<div class="card set">
              <h3>${esc(s.title)}</h3>
              <p class="tiny muted">${s.words.length} words · ${inDeck} in your deck</p>
              ${bar(s.words.length ? (100 * inDeck) / s.words.length : 0)}
              <p class="set-preview">${s.words.slice(0, 8).map((w) => esc(w)).join(" · ")}${s.words.length > 8 ? " …" : ""}</p>
              <div class="row">${s.words.length ? `<a class="btn" href="#/flash/${s.id}">Flashcards</a>` : `<span class="muted tiny">Star words in the dictionary</span>`}
              ${s.words.length && inDeck < s.words.length ? `<button class="btn primary" data-add="${s.id}">+ Add to deck</button>` : ""}</div>
            </div>`;
          })
          .join("")}</div>`)
        .join("")}`);
    $app.querySelectorAll("[data-add]").forEach((b) =>
      b.addEventListener("click", () => {
        const s = sets.find((x) => x.id === b.dataset.add);
        let added = 0;
        for (const w of s.words)
          for (const dir of ["rec", "prod"])
            if (!p.cards[w + ":" + dir]) {
              ensureCard(p, w, dir);
              added++;
            }
        persist();
        render();
        showToast(`${added} new cards queued — they'll appear in Review (${p.settings.newPerDay}/day).`);
      })
    );
  }

  function showToast(msg) {
    document.querySelectorAll(".toast").forEach((t) => t.remove());
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  function screenFlash(p, setId) {
    const set = allSets(p).find((s) => s.id === setId);
    if (!set || !set.words.length) return go("#/sets");
    let order = set.words.slice();
    let i = 0, flipped = false, reverse = false;
    function draw() {
      const w = order[i];
      const front = reverse ? `<div class="big-word">“${esc(gloss(w))}”</div>` : `<div class="big-word tp">${esc(w)}</div>${p.settings.showGlyphs ? glyph(w, "big") : ""}`;
      const back = `<div class="big-word tp">${esc(w)} ${audioBtn(w)}</div>${glyph(w, "big")}<div class="def">${esc(W(w).def)}</div>${W(w).pu ? `<div class="pu muted"><b>pu:</b> ${esc(W(w).pu)}</div>` : ""}`;
      page(p, `<div class="flash-wrap">
        <div class="row between"><a href="#/sets">← Sets</a><b>${esc(set.title)}</b><span>${i + 1}/${order.length}</span></div>
        <button class="flashcard ${flipped ? "flipped" : ""}" id="fc">${flipped ? back : front}<span class="tiny muted">${flipped ? "" : "click or Space to flip"}</span></button>
        <div class="row center">
          <button class="btn" id="prev">← Prev</button><button class="btn" id="shuf">🔀 Shuffle</button>
          <button class="btn" id="rev">${reverse ? "EN → tp" : "tp → EN"}</button><button class="btn primary" id="nxt">Next →</button>
        </div>
        <p class="tiny muted center">Flashcards here don't affect your schedule. For real memorising, use “Add to deck” + Review.</p></div>`);
      document.getElementById("fc").addEventListener("click", flip);
      document.getElementById("prev").addEventListener("click", () => move(-1));
      document.getElementById("nxt").addEventListener("click", () => move(1));
      document.getElementById("shuf").addEventListener("click", () => {
        order = Exercises.shuffle(order);
        i = 0;
        flipped = false;
        draw();
      });
      document.getElementById("rev").addEventListener("click", () => {
        reverse = !reverse;
        flipped = false;
        draw();
      });
      if (flipped) play(w);
    }
    function flip() {
      flipped = !flipped;
      draw();
    }
    function move(d) {
      i = (i + d + order.length) % order.length;
      flipped = false;
      draw();
    }
    keyHandler = (e) => {
      if (e.key === " ") {
        e.preventDefault();
        flip();
      } else if (e.key === "ArrowRight") move(1);
      else if (e.key === "ArrowLeft") move(-1);
    };
    draw();
  }

  // ---------- dictionary ----------

  function screenDict(p) {
    const all = Object.values(window.WORDS).sort((a, b) => a.word.localeCompare(b.word));
    page(p, `<h1>Dictionary</h1>
      <p class="muted">${all.length} words from <a href="https://linku.la" target="_blank" rel="noopener">linku</a> (the data behind nimi.li). ⭐ a word to add it to your starred set.</p>
      <div class="filters">
        <input id="q" placeholder="Search toki pona or English…" autocomplete="off">
        <select id="book"><option value="">All books</option><option value="pu">pu (core 120)</option><option value="ku suli">ku suli</option><option value="ku lili">ku lili</option><option value="none">other</option></select>
        <select id="cat"><option value="">All usage</option><option>core</option><option>common</option><option>uncommon</option><option>obscure</option></select>
      </div>
      <div id="dlist" class="dict"></div>`);
    const q = document.getElementById("q"), book = document.getElementById("book"), cat = document.getElementById("cat");
    const list = document.getElementById("dlist");
    function draw() {
      const s = q.value.trim().toLowerCase();
      const rows = all.filter(
        (w) =>
          (!book.value || w.book === book.value) &&
          (!cat.value || w.category === cat.value) &&
          (!s || w.word.includes(s) || w.def.toLowerCase().includes(s))
      );
      list.innerHTML = rows.length
        ? rows
            .map((w) => {
              const known = p.cards[w.word + ":rec"] && p.cards[w.word + ":rec"].state !== "new";
              return `<details class="drow"><summary>
                <span class="sp gl">${w.glyph || ""}</span>
                <span class="dword"><b class="tp">${esc(w.word)}</b>${known ? ` <span class="tag ok">learned</span>` : ""}<span class="dgloss">${esc(gloss(w.word))}</span></span>
                <span class="dbtns">${audioBtn(w.word)}<button class="icon-btn star" data-star="${esc(w.word)}" title="Star">${p.starred.includes(w.word) ? "⭐" : "☆"}</button></span>
              </summary>
              <div class="dmore"><p><b>Dictionary:</b> ${esc(w.def)}</p>${w.pu ? `<p><b>pu definition:</b> ${esc(w.pu)}</p>` : ""}${w.emoji ? `<p>Emoji: ${w.emoji}</p>` : ""}
              <p class="tiny muted">Book: ${esc(w.book)} · usage: ${esc(w.category)}${w.audioAuthor ? ` · audio: ${esc(w.audioAuthor)}` : ""} · <a href="https://nimi.li/${encodeURIComponent(w.word)}" target="_blank" rel="noopener">nimi.li</a></p></div>
              </details>`;
            })
            .join("")
        : `<p class="muted">No words match.</p>`;
      wireAudio(list);
      list.querySelectorAll("[data-star]").forEach((b) =>
        b.addEventListener("click", (e) => {
          e.preventDefault();
          const w = b.dataset.star;
          p.starred = p.starred.includes(w) ? p.starred.filter((x) => x !== w) : [...p.starred, w];
          persist();
          b.textContent = p.starred.includes(w) ? "⭐" : "☆";
        })
      );
    }
    [q, book, cat].forEach((el) => el.addEventListener("input", draw));
    draw();
    q.focus();
  }

  // ---------- profile ----------

  function heatmap(p) {
    // 12 weeks, columns = weeks, rows = Mon..Sun
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 7 * 11);
    let cells = "";
    for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      const k = Store.dayKey(d.getTime());
      const xp = p.xpByDay[k] || 0;
      const lvl = xp === 0 ? 0 : xp < p.settings.dailyGoal / 2 ? 1 : xp < p.settings.dailyGoal ? 2 : 3;
      cells += `<div class="hm l${lvl}" title="${k}: ${xp} XP"></div>`;
    }
    return `<div class="heatmap">${cells}</div>`;
  }

  function statBlock(s) {
    return `<div class="statgrid">
      <div><b>${esc(s.xp)}</b><span>XP</span></div>
      <div><b>🔥 ${esc(s.streak)}</b><span>streak (best ${esc(s.longest)})</span></div>
      <div><b>${esc(s.wordsLearned)}</b><span>words learned</span></div>
      <div><b>${esc(s.wordsMature)}</b><span>mature words</span></div>
      <div><b>${esc(s.lessonsDone)}</b><span>lessons</span></div>
      <div><b>${esc(s.testsPassed)}</b><span>tests passed</span></div>
      <div><b>${esc(s.accuracy)}%</b><span>accuracy</span></div>
    </div>`;
  }

  function screenProfile(p) {
    const me = Store.summary(p);
    const friends = Object.values(p.friends);
    const live = Object.values(liveFriends);
    const backups = store.backups();
    page(p, `<div class="profile-title"><h1>${esc(p.avatar)} ${esc(p.name)}</h1><button class="btn" id="editProfile">✏️ Edit profile</button></div>
      <div class="card">${statBlock(me)}<h3>Last 12 weeks</h3>${heatmap(p)}</div>

      ${syncCard(p)}

      <div class="card"><h2>👥 Compare with a friend</h2>
        ${friends.length || live.length
          ? `<div class="compare"><div><h3>${esc(p.avatar)} You</h3>${statBlock(me)}</div>${live
              .map((f) => `<div><h3>${esc(f.avatar)} ${esc(f.name)} <span class="tag ok">live</span></h3>${statBlock(f)}</div>`)
              .join("")}${friends
              .map((f) => `<div><h3>${esc(f.avatar)} ${esc(f.name)}</h3>${statBlock(f)}<p class="tiny muted">from their file exported ${f.exported ? new Date(f.exported).toLocaleString() : "?"}</p></div>`)
              .join("")}</div>`
          : `<p class="muted">${sync ? "Add your friend's code in Cloud sync above to see their progress live, or" : "Ask your friend to"} <b>Export progress</b> and send you the file, then import it here as a friend.</p>`}
      </div>

      <div class="card"><h2>💾 Save & share progress</h2>
        <p class="muted">${sync && sync.linked() === p ? "This profile is synced to the cloud. Export still makes a handy backup file." : "Progress lives in this browser only."} Export it to back it up, move it to another computer, or send it to your friend.</p>
        <div class="row">
          <button class="btn primary" id="export">⬇ Export progress</button>
          <label class="btn">👥 Import friend's file<input type="file" accept=".json,application/json" id="impFriend" hidden></label>
          <label class="btn">♻ Restore my progress from file<input type="file" accept=".json,application/json" id="impRestore" hidden></label>
        </div>
        <p id="impMsg"></p>
        ${backups.length ? `<p class="tiny muted">Automatic backups before restores: ${backups.map((b, i) => `<a href="#" data-backup="${i}">${esc(b.profile.name)} @ ${new Date(b.at).toLocaleString()}</a>`).join(" · ")} (click to download)</p>` : ""}
      </div>

      <div class="card" id="settingsCard"><h2>⚙ Settings</h2>
        <form id="settings" class="settings">
          <h3>Your profile</h3>
          <label>Name <input id="sname" maxlength="30" required autocomplete="off" value="${esc(p.name)}"></label>
          <div class="avatar-pick">
            <span>Avatar</span>
            <div class="avatars">${AVATARS.map((a) => `<label><input type="radio" name="savatar" value="${a}" ${a === p.avatar ? "checked" : ""}><span>${a}</span></label>`).join("")}</div>
          </div>
          <h3>Learning</h3>
          <label>New cards per day (from vocab sets) <input type="number" min="0" max="100" id="snew" value="${p.settings.newPerDay}"></label>
          <label>Daily XP goal <input type="number" min="5" max="500" id="sgoal" value="${p.settings.dailyGoal}"></label>
          <label class="check"><input type="checkbox" id="sglyph" ${p.settings.showGlyphs ? "checked" : ""}> Show sitelen pona glyphs next to words everywhere</label>
          <label class="check"><input type="checkbox" id="ssound" ${soundOn() ? "checked" : ""}> Sounds (word audio + correct/wrong tones)</label>
          <label>Colour theme (this device) <select id="stheme">${Object.entries(THEMES).map(([k, v]) => `<option value="${k}" ${getTheme() === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
          <button class="btn">Save settings</button>
        </form>
      </div>

      <div class="card"><h2>Profiles</h2>
        <div class="row"><a class="btn" href="#/profiles">Switch / add profile</a>
        <button class="btn danger" id="del">Delete this profile</button></div>
        <p class="tiny muted">Deleting can't be undone — export first!</p>
      </div>

      <p class="tiny muted">Dictionary data & audio: <a href="https://linku.la" target="_blank" rel="noopener">lipu Linku</a> (CC BY-SA 4.0). Glyph font: nasin-nanpa by ETBCOR (MIT). Course order follows <i>Toki Pona: The Language of Good</i> by Sonja Lang; lesson text is original.</p>`);

    wireCloudButtons();
    document.getElementById("editProfile").addEventListener("click", () => {
      document.getElementById("settingsCard").scrollIntoView({ behavior: "smooth" });
      setTimeout(() => document.getElementById("sname").focus({ preventScroll: true }), 400);
    });
    document.getElementById("export").addEventListener("click", () => {
      download(`sona-${p.name.replace(/[^\w-]+/g, "_")}-${Store.dayKey()}.json`, Store.exportProfile(p));
    });
    const msg = document.getElementById("impMsg");
    const readFile = (input, then) =>
      input.addEventListener("change", () => {
        const f = input.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          try {
            then(Store.parseImport(r.result));
          } catch (e) {
            msg.className = "warn";
            msg.textContent = e.message;
          }
          input.value = "";
        };
        r.readAsText(f);
      });
    readFile(document.getElementById("impFriend"), ({ profile, exported }) => {
      state = Store.importFriend(state, p.id, profile, exported);
      persist();
      render();
      showToast(`Added ${profile.name} to compare.`);
    });
    readFile(document.getElementById("impRestore"), ({ profile }) => {
      if (profile.id !== p.id && state.profiles[profile.id] == null && !confirmInline(msg, `This file is for “${profile.name}”, not you. Click restore again to add it as a separate profile.`)) return;
      state = Store.importRestore(store, state, profile);
      persist();
      showToast(`Restored ${profile.name}'s progress (old copy backed up).`);
      go("#/home");
    });
    $app.querySelectorAll("[data-backup]").forEach((a) =>
      a.addEventListener("click", (e) => {
        e.preventDefault();
        const b = backups[+a.dataset.backup];
        download(`sona-backup-${b.profile.name}-${Store.dayKey(b.at)}.json`, Store.exportProfile(b.profile, b.at));
      })
    );
    document.getElementById("settings").addEventListener("submit", (e) => {
      e.preventDefault();
      const n = parseInt(document.getElementById("snew").value, 10);
      const g = parseInt(document.getElementById("sgoal").value, 10);
      if (Number.isFinite(n) && n >= 0) p.settings.newPerDay = Math.min(100, n);
      if (Number.isFinite(g) && g >= 5) p.settings.dailyGoal = Math.min(500, g);
      p.settings.showGlyphs = document.getElementById("sglyph").checked;
      p.settings.sound = document.getElementById("ssound").checked;
      setTheme(document.getElementById("stheme").value);
      // name + avatar (synced: the newest edit wins on every device)
      const newName = document.getElementById("sname").value.trim().slice(0, 30);
      if (newName) p.name = newName;
      const av = $app.querySelector("input[name=savatar]:checked")?.value;
      if (AVATARS.includes(av)) p.avatar = av;
      p.updatedAt = Date.now();
      persist();
      showToast("Settings saved.");
      render();
    });
    const del = document.getElementById("del");
    del.addEventListener("click", () => {
      if (!del.dataset.armed) {
        del.dataset.armed = "1";
        del.textContent = `Really delete ${p.name}? Click again`;
        return;
      }
      store.backup(p); // one last safety copy
      delete state.profiles[p.id];
      state.activeId = null;
      persist();
      go("#/profiles");
    });
  }

  // Two-step confirmation without browser popups. Returns true on the 2nd call.
  let pendingConfirm = null;
  function confirmInline(el, text) {
    if (pendingConfirm === text) {
      pendingConfirm = null;
      return true;
    }
    pendingConfirm = text;
    el.className = "warn";
    el.textContent = text;
    return false;
  }

  function download(name, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 0);
  }

  // ---------- cloud sync (see js/sync.js) ----------

  let sync = null;
  let syncStatus = "guest";
  let syncMsg = "";
  let liveFriends = {};
  const route = () => (location.hash || "#/home").split("/")[1] || "home";

  // Re-draw without jumping to the top, and never in the middle of a lesson,
  // review or while someone is typing.
  function softRender() {
    if (!["home", "profile", "profiles"].includes(route())) return updateChip();
    if (document.activeElement && document.activeElement.tagName === "INPUT") return updateChip();
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  // Cloud sync only works on the real website (http/https), with the Firebase
  // scripts loaded and a config filled in. Otherwise: guest mode, as before.
  // (window.SONA_TEST is only ever set by tools/e2e.mjs: it swaps Firebase for
  //  an in-memory fake cloud so the sync screens can be tested without Google.)
  const testCloud = window.SONA_TEST && window.Sync;
  if (!loadError && window.Sync && (testCloud || (location.protocol.startsWith("http") && window.firebase && window.FIREBASE_CONFIG))) {
    try {
      const adapter = testCloud
        ? (window.__fakeCloud ||= Sync.FakeCloud()).device()
        : Sync.firebaseAdapter(window.firebase, window.FIREBASE_CONFIG);
      if (testCloud) window.__adapter = adapter;
      sync = Sync.makeSync(adapter, {
        getState: () => state,
        saveLocal: (s) => {
          state = s;
          try {
            store.save(state);
          } catch (e) {
            showBanner(e.message);
          }
        },
        onChange: softRender,
        onStatus: (st, msg) => {
          syncStatus = st;
          syncMsg = msg || "";
          if (st === "signed-out") liveFriends = {};
          softRender();
        },
        onFriends: (f) => {
          liveFriends = f;
          if (route() === "profile") softRender();
        },
      });
      syncStatus = sync.status(); // "signed-out" until Google says who's signed in
      window.addEventListener("online", () => sync.retry());
      if (testCloud) window.__sync = sync;
    } catch (e) {
      console.warn("Cloud sync unavailable:", e);
      sync = null;
    }
  }

  function chipText() {
    if (!sync) return "";
    const active = P();
    if (sync.user() && sync.linked() && active && sync.linked() !== active) return "☁ not this profile";
    return {
      "signed-out": "☁ Sign in", "needs-link": "☁ Link profile", syncing: "⏳ Syncing",
      synced: "☁ Synced", offline: "⚠ Offline", error: "⚠ Sync error", guest: "",
    }[syncStatus] || "";
  }
  function updateChip() {
    const c = document.getElementById("syncChip");
    if (c) c.textContent = chipText();
  }

  function syncCard(p) {
    if (!sync) {
      return `<div class="card"><h2>☁ Cloud sync</h2><p class="muted">${location.protocol === "file:"
        ? "Open the online version (the github.io link) to sync progress between devices."
        : "Cloud sync isn't available right now (offline, or not set up yet)."}</p></div>`;
    }
    const u = sync.user();
    let body;
    if (!u) {
      body = `<p>Sign in to keep this progress on every device and see your friends' progress live.</p>
        <button class="btn primary" id="cloudSignIn">Sign in with Google</button>
        <p class="tiny muted">Use a personal Google account — school accounts often block sign-ins.</p>`;
    } else if (!sync.linked()) {
      const unlinked = Object.values(state.profiles).filter((x) => !x.cloudUid);
      body = `<p>Signed in as <b>${esc(u.name)}</b>. Which profile on this device is yours?</p>
        <div class="row">${unlinked.map((x) => `<button class="btn primary" data-link="${esc(x.id)}">This is me: ${esc(x.avatar)} ${esc(x.name)}</button>`).join("")}
        <button class="btn" id="cloudDownload">☁ Download my cloud progress instead</button></div>
        <p class="tiny muted">Linking merges this device's progress with anything already in your cloud copy — nothing is lost.</p>
        <button class="btn" id="cloudSignOut">Sign out</button>`;
    } else if (sync.linked() !== p) {
      body = `<p>Signed in as <b>${esc(u.name)}</b>, which is linked to the profile <b>${esc(sync.linked().name)}</b> — not this one.</p>
        <div class="row"><a class="btn" href="#/profiles">Switch profile</a><button class="btn" id="cloudSignOut">Sign out</button></div>`;
    } else {
      const labels = { syncing: "⏳ Syncing…", synced: "✅ All progress saved to the cloud", offline: "⚠ Offline — will sync when you're back online", error: "⚠ " + esc(syncMsg) };
      body = `<p>Signed in as <b>${esc(u.name)}</b> · ${labels[syncStatus] || esc(syncStatus)}</p>
        ${syncStatus === "error" ? `<p class="warn">The cloud copy looks damaged. Your progress on this device is safe.</p><button class="btn danger" id="cloudOverwrite">Replace cloud copy with this device's progress</button>` : ""}
        <h3>Friends</h3>
        ${p.friendCode
          ? `<p class="code-line">Your friend code: <span class="friend-code" id="myCode" data-code="${esc(p.friendCode)}">${esc(p.friendCode.slice(0, 3))} ${esc(p.friendCode.slice(3))}</span> <button class="btn" id="copyCode">Copy</button></p>`
          : `<p class="muted">Getting your friend code…</p>`}
        <form id="addFriend" class="row"><input id="friendCode" inputmode="numeric" maxlength="64" placeholder="Friend's 6-digit code" autocomplete="off"><button class="btn primary">Add friend</button></form>
        <p id="friendMsg"></p>
        <button class="btn" id="cloudSignOut">Sign out</button>`;
    }
    return `<div class="card"><h2>☁ Cloud sync</h2>${body}</div>`;
  }

  // Wires whichever cloud buttons are on screen right now.
  function wireCloudButtons() {
    if (!sync) return;
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", fn);
    };
    const fail = (e) => showToast(e && e.message ? e.message.replace(/^Firebase: /, "") : "Something went wrong.");
    on("cloudSignIn", () => sync.signIn().catch(fail));
    on("cloudSignOut", () => sync.signOut().catch(fail));
    on("cloudDownload", () => sync.link(null).then(() => go("#/home"), fail));
    on("cloudOverwrite", () => sync.overwriteCloud().then(() => showToast("Cloud copy replaced."), fail));
    on("copyCode", () => {
      navigator.clipboard?.writeText(document.getElementById("myCode").dataset.code).then(() => showToast("Code copied — send it to your friend."), () => {});
    });
    $app.querySelectorAll("[data-link]").forEach((b) =>
      b.addEventListener("click", () => sync.link(b.dataset.link).then(() => { showToast("Linked! Your progress now syncs."); softRender(); }, fail))
    );
    const form = document.getElementById("addFriend");
    if (form)
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        sync.addFriend(document.getElementById("friendCode").value).then(
          () => { showToast("Friend added."); document.getElementById("friendCode").value = ""; },
          (err) => {
            const m = document.getElementById("friendMsg");
            m.className = "warn";
            m.textContent = err.message;
          }
        );
      });
  }

  // ---------- router ----------

  function render() {
    keyHandler = null;
    stopAudio();
    window.scrollTo(0, 0);
    if (loadError) {
      $app.innerHTML = `<div class="center-card"><h1>⚠ Can't load progress</h1><p>${esc(loadError)}</p>
        <p class="muted">Nothing has been deleted. Your saved data is still in this browser under the key <code>${Store.KEY}</code>. Ask for help before clearing anything.</p></div>`;
      return;
    }
    const [, route, arg] = (location.hash || "#/home").split("/");
    const p = P();
    if (!p || route === "profiles") return screenProfiles();
    resetNewToday(p);
    switch (route) {
      case "lesson": return startLesson(p, arg);
      case "test": return startTest(p, arg);
      case "sp": return startGlyphLesson(p, parseInt(arg, 10));
      case "sptest": return startGlyphTest(p);
      case "review": return screenReview(p);
      case "sets": return screenSets(p);
      case "flash": return screenFlash(p, arg);
      case "dict": return screenDict(p);
      case "profile": return screenProfile(p);
      default: return screenHome(p);
    }
  }

  window.addEventListener("hashchange", render);
  render();

  // Offline support for the installed app (see sw.js). Only works on the real
  // website (http/https), not when index.html is opened as a file.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Offline mode unavailable:", e));
  }
})();
