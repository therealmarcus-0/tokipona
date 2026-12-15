// End-to-end test: drives the real app in headless Chrome (no npm packages needed).
// Usage: node tools/e2e.mjs . /tmp/some-empty-dir    (screenshots land in that dir)
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";

const APP = path.resolve(process.argv[2]);
const OUT = process.argv[3];
const PORT = 9333;
const profileDir = mkdtempSync(path.join(OUT, "chrome-"));
const chrome = spawn("/usr/bin/google-chrome", [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
  "--no-first-run", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1280,900", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0;
const pending = new Map();
const errors = [];
async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const pg = list.find((t) => t.type === "page");
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl);
        await new Promise((r) => ws.addEventListener("open", r));
        ws.addEventListener("message", (m) => {
          const msg = JSON.parse(m.data);
          if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
          if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
          if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
          if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") errors.push("LOG: " + msg.params.entry.text + " " + (msg.params.entry.url || ""));
        });
        return;
      }
    } catch {}
    await sleep(200);
  }
  throw new Error("chrome did not start");
}
function send(method, params = {}) {
  return new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
}
async function ev(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error("eval failed: " + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  return r.result.result.value;
}
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.result.data, "base64"));
}
const results = [];
function ok(cond, label) { results.push((cond ? "PASS " : "FAIL ") + label); }

// In-page solver: answers the current exercise correctly (or wrongly if asked).
const SOLVER = `
window.__solve = function (wrong) {
  const $ = (s) => document.querySelector(s);
  const G = Exercises.gloss;
  const q = $("#ex");
  if (!q) return "noex";
  const next = $("#next");
  if (next) { next.click(); return "next"; }
  const opts = [...document.querySelectorAll(".opt:not(.m)")];
  const h = $(".q")?.textContent || "";
  const sents = COURSE.units.flatMap(u => u.lessons.flatMap(l => l.sentences));
  if (opts.length) {
    let target;
    const tp = $(".q b.tp")?.textContent;
    const play = $(".q [data-play]")?.dataset.play;
    if (h.startsWith("What does")) target = G(tp);
    else if (h.startsWith("Which word means")) { const g = h.match(/“(.*)”/)[1]; target = Object.keys(WORDS).find(w => G(w) === g && opts.some(o => o.textContent.trim().endsWith(" " + w))); }
    else if (h.startsWith("Listen")) target = play;
    else if (h.startsWith("Translate")) target = sents.find(s => s.tp === tp).en;
    else if (h.startsWith("Which word is this glyph")) { const g = $(".q .sp").textContent; target = Object.keys(WORDS).find(w => WORDS[w].glyph === g); }
    else if (h.startsWith("Which glyph")) target = WORDS[tp].glyph;
    const idx = opts.findIndex(o => o.textContent.replace(/^\\s*\\d\\s*/, "").trim() === String(target).trim());
    if (idx < 0) return "MCFAIL " + h + " target=" + target;
    (wrong ? opts[(idx + 1) % opts.length] : opts[idx]).click();
    return "mc";
  }
  if ($("#ti")) {
    const tp = $(".q b.tp")?.textContent;
    let v;
    if (h.startsWith("Type the meaning")) v = Answers.meaningsFromDef(WORDS[tp].def)[0];
    else { const g = h.match(/“(.*)”/)[1]; v = Object.keys(WORDS).find(w => G(w) === g && COURSE.units.some(u => u.lessons.some(l => l.words.includes(w)))); }
    $("#ti").value = wrong ? "zzzz" : v;
    $("#check").click();
    return "type";
  }
  if (document.querySelector(".match")) {
    const L = [...document.querySelectorAll('.m[data-side=l]')];
    if (wrong) { const r = [...document.querySelectorAll('.m[data-side=r]')].find(x => x.dataset.w !== L[0].dataset.w); L[0].click(); r.click(); }
    for (const l of L) { l.click(); document.querySelector('.m[data-side=r][data-w="' + l.dataset.w + '"]').click(); }
    return "match";
  }
  if ($("#bank")) {
    const en = q.querySelector("h2 b").textContent;
    const s = sents.find(x => x.en === en);
    for (const w of s.tp.split(" ")) [...document.querySelectorAll("#bank .tile")].find(t => t.textContent === w).click();
    $("#check").click();
    return "tiles";
  }
  return "unknown";
};`;

async function playThrough(label, wrongFirstGraded = false) {
  let steps = 0, wrongDone = !wrongFirstGraded, log = [];
  while (steps++ < 200) {
    await ev(SOLVER);
    const onPlayer = await ev(`!!document.querySelector(".player")`);
    if (!onPlayer) break;
    const isGraded = await ev(`!document.querySelector("#next") && !!(document.querySelector(".opt,#ti,#bank"))`);
    const r = await ev(`__solve(${!wrongDone && isGraded})`);
    if (isGraded && !wrongDone) wrongDone = true;
    log.push(r);
    if (r.startsWith("MCFAIL") || r === "unknown") { results.push("FAIL " + label + ": " + r); await shot("fail-" + label); break; }
    await sleep(30);
  }
  return log;
}

process.on("exit", () => chrome.kill()); // never leave headless Chrome running
await connect();
await send("Runtime.enable");
await send("Log.enable");
await send("Page.enable");
const url = "file://" + path.join(APP, "index.html");
await send("Page.navigate", { url });
await sleep(1200);

// 1. first run → profile screen
ok(await ev(`!!document.getElementById("newProfile")`), "first run shows profile creation");
await shot("01-profiles");
await ev(`document.getElementById("pname").value="Marcus"; document.querySelector("#newProfile button").click()`);
await sleep(300);
ok(await ev(`location.hash==="#/home" && !!document.querySelector(".path")`), "profile created → home");
ok(await ev(`document.fonts.check('40px "nasin-nanpa"', "\\u{F196C}")`), "glyph font loaded");
await ev(`document.fonts.ready`);
await shot("02-home");

// 2. lesson 1 with one wrong answer
await ev(`location.hash="#/lesson/u1l1"`);
await sleep(300);
await shot("03-lesson-notes");
// step to first intro & check audio element works
await ev(`document.getElementById("next").click()`);
await sleep(200);
await shot("04-intro");
const audioOk = await ev(`new Promise(r=>{const a=new Audio(WORDS.jan.audio);a.oncanplaythrough=()=>r(true);a.onerror=()=>r(false);a.load();})`);
ok(audioOk, "bundled audio file loads (jan.mp3)");
const log = await playThrough("u1l1", true);
ok(log.includes("next"), "lesson 1 played: " + log.filter(x=>x!=="next").length + " graded steps");
await shot("05-lesson-done");
ok(await ev(`document.body.textContent.includes("Lesson complete")`), "lesson complete screen");
const st = await ev(`JSON.parse(localStorage.getItem("sona.v1"))`);
const me = st.profiles[st.activeId];
ok(me.lessons.u1l1?.done, "u1l1 marked done");
ok(Object.keys(me.cards).length === 8, "8 cards created (4 words x 2) → " + Object.keys(me.cards).length);
ok(Object.values(me.cards).some(c => c.state === "learning" && c.step === 0), "missed word's card restarted (Again)");
ok(me.xp > 10, "xp earned: " + me.xp);
ok(me.streak.current === 1, "streak = 1");

// 3. review: fast-forward the cards so they're due, then review one correct, one blank
await ev(`(()=>{const s=JSON.parse(localStorage.getItem("sona.v1"));for(const c of Object.values(s.profiles[s.activeId].cards))c.due=0;localStorage.setItem("sona.v1",JSON.stringify(s));location.hash="#/home";})()`);
await sleep(200); await send("Page.reload"); await sleep(900);
ok(await ev(`document.querySelector(".top nav .pill")?.textContent==="4"`), "header shows 4 reviews due (one card per word, not 8)");
await ev(`location.hash="#/review"`); await sleep(300);
await shot("06-review");
// answer first card correctly
await ev(`(()=>{const w=document.querySelector(".big-word").textContent.trim(); const isRec=document.querySelector(".big-word.tp"); const word=isRec?w.split(" ")[0]:Object.keys(WORDS).find(k=>"“"+Exercises.gloss(k)+"”"===w); document.getElementById("ri").value=isRec?Answers.meaningsFromDef(WORDS[word].def)[0]||"x":word; document.getElementById("check").click();})()`);
await sleep(200);
await shot("07-review-answer");
const sugg = await ev(`document.querySelector(".grade.suggested")?.dataset.g`);
ok(sugg === "3", "correct review answer suggests Good (got " + sugg + ")");
await ev(`document.querySelector(".grade.suggested").click()`); await sleep(200);
// blank answer → Again suggested
await ev(`document.getElementById("check").click()`); await sleep(200);
ok(await ev(`document.querySelector(".grade.suggested")?.dataset.g`) === "1", "blank answer suggests Again");
await ev(`document.querySelector(".grade.g1").click()`); await sleep(200);
const st2 = await ev(`JSON.parse(localStorage.getItem("sona.v1"))`);
const cards2 = Object.values(st2.profiles[st2.activeId].cards);
ok(cards2.filter(c => c.reps === 2).length === 2, "two cards were graded in review (reps 1→2)");
// finish the session pressing Again on everything: each word must appear exactly once, then the session ends
const shownWords = [];
for (let i = 0; i < 20; i++) {
  if (!(await ev(`!!document.getElementById("ri")`))) break;
  shownWords.push(await ev(`document.querySelector(".big-word").textContent.trim().split(" ")[0]`));
  await ev(`document.getElementById("check").click()`); await sleep(120);
  await ev(`document.querySelector(".grade.g1").click()`); await sleep(150);
}
ok(shownWords.length === 2 && new Set(shownWords).size === 2, "review: remaining 2 words shown once each, then done (" + shownWords.join(",") + ")");
ok(await ev(`document.body.textContent.includes("Reviews done")`), "review: session ends instead of repeating cards");
// a fresh session today shows nothing new from the other direction of those words
await ev(`location.hash="#/home"`); await sleep(200); await ev(`location.hash="#/review"`); await sleep(300);
ok(await ev(`!document.getElementById("ri") && document.body.textContent.includes("All caught up")`), "review: reopening right away shows nothing (Again = next session, not now)");
// later today, when everything is due again: only the SAME direction returns, never the sibling
await ev(`(() => { const st = JSON.parse(localStorage.getItem("sona.v1")); for (const c of Object.values(st.profiles[st.activeId].cards)) c.due = 0; localStorage.setItem("sona.v1", JSON.stringify(st)); })()`);
await send("Page.reload"); await sleep(800);
await ev(`location.hash="#/review"`); await sleep(300);
const buried = await ev(`JSON.parse(localStorage.getItem("sona.buried")).words`);
let siblingShown = false, count = 0;
for (let i = 0; i < 20; i++) {
  if (!(await ev(`!!document.getElementById("ri")`))) break;
  const isRec = await ev(`!!document.querySelector(".big-word.tp")`);
  const word = isRec ? await ev(`document.querySelector(".big-word").textContent.trim().split(" ")[0]`) : null;
  if (isRec && buried[word] && buried[word] !== "rec") siblingShown = true;
  count++;
  await ev(`document.getElementById("check").click()`); await sleep(100);
  await ev(`document.querySelector(".grade.g3").click()`); await sleep(120);
}
ok(count === 4 && !siblingShown, `review: later today, 4 cards (one per word), no sibling direction (${count})`);

// 4. finish unit 1 lessons + test
for (const l of ["u1l2", "u1l3"]) { await ev(`location.hash="#/lesson/${l}"`); await sleep(250); await playThrough(l); }
await ev(`location.hash="#/test/u1"`); await sleep(250);
await shot("08-test");
await playThrough("u1test");
await shot("09-test-done");
const st3 = await ev(`JSON.parse(localStorage.getItem("sona.v1"))`);
ok(st3.profiles[st3.activeId].tests.u1?.passed, "unit 1 test passed → " + JSON.stringify(st3.profiles[st3.activeId].tests.u1));
await ev(`location.hash="#/home"`); await sleep(250);
ok(await ev(`!!document.querySelector('a.node.current[href="#/lesson/u2l1"]')`), "unit 2 unlocked");
await shot("10-home-after");

// 5. locked lesson can't be opened by URL
await ev(`location.hash="#/lesson/u5l1"`); await sleep(250);
ok(await ev(`location.hash==="#/home"`), "locked lesson redirects home");

// 6. sitelen pona peek + glyph lesson
await ev(`document.getElementById("peek").click()`); await sleep(250);
await ev(`location.hash="#/sp/0"`); await sleep(250);
await shot("11-sp-notes");
await ev(`document.getElementById("next").click()`); await sleep(200);
await ev(`document.fonts.ready`);
await shot("12-glyph-grid");
await playThrough("sp0");
const st4 = await ev(`JSON.parse(localStorage.getItem("sona.v1"))`);
ok(st4.profiles[st4.activeId].lessons.sp0?.done, "glyph lesson 1 done");
ok(Object.keys(st4.profiles[st4.activeId].cards).some(k => k.endsWith(":glyph")), "glyph cards created");

// 7. dictionary search + star, sets, flashcards
await ev(`location.hash="#/dict"`); await sleep(300);
await ev(`const q=document.getElementById("q"); q.value="water"; q.dispatchEvent(new Event("input"))`); await sleep(150);
ok(await ev(`[...document.querySelectorAll(".drow b.tp")].some(b=>b.textContent==="telo")`), "dictionary search 'water' finds telo");
await ev(`document.querySelector('[data-star="telo"]').click()`);
await shot("13-dict");
await ev(`location.hash="#/sets"`); await sleep(250);
await shot("14-sets");
await ev(`document.querySelector('[data-add="colours"]').click()`); await sleep(250);
const st5 = await ev(`JSON.parse(localStorage.getItem("sona.v1"))`);
ok(st5.profiles[st5.activeId].cards["jelo:rec"]?.state === "new", "colour set added as new cards");
ok(st5.profiles[st5.activeId].starred.includes("telo"), "starred telo saved");
await ev(`location.hash="#/flash/colours"`); await sleep(250);
await ev(`document.getElementById("fc").click()`); await sleep(150);
await shot("15-flashcard");

// 8. export, second profile, import as friend
const exported = await ev(`Store.exportProfile(Object.values(JSON.parse(localStorage.getItem("sona.v1")).profiles)[0])`);
const f = path.join(OUT, "marcus-export.json");
writeFileSync(f, exported);
await ev(`location.hash="#/profiles"`); await sleep(250);
await ev(`document.getElementById("pname").value="Anthony"; document.querySelectorAll("input[name=av]")[1].click(); document.querySelector("#newProfile button").click()`);
await sleep(300);
const st6 = await ev(`JSON.parse(localStorage.getItem("sona.v1"))`);
const anth = st6.profiles[st6.activeId];
ok(anth.name === "Anthony" && anth.xp === 0 && Object.keys(anth.cards).length === 0, "second profile starts fresh (separate)");
await ev(`location.hash="#/profile"`); await sleep(300);
const doc = await send("DOM.getDocument");
const node = await send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: "#impFriend" });
await send("DOM.setFileInputFiles", { nodeId: node.result.nodeId, files: [f] });
await sleep(600);
ok(await ev(`document.querySelector(".compare")?.textContent.includes("Marcus")`), "friend compare card shows Marcus");
// bad file import shows friendly error and changes nothing
const bad = path.join(OUT, "bad.json"); writeFileSync(bad, "not json");
const before = await ev(`localStorage.getItem("sona.v1")`);
const doc2 = await send("DOM.getDocument");
const node2 = await send("DOM.querySelector", { nodeId: doc2.result.root.nodeId, selector: "#impRestore" });
await send("DOM.setFileInputFiles", { nodeId: node2.result.nodeId, files: [bad] });
await sleep(500);
ok(await ev(`document.getElementById("impMsg").textContent.includes("not valid JSON")`), "bad import shows friendly error");
ok((await ev(`localStorage.getItem("sona.v1")`)) === before, "bad import changed nothing");
await shot("16-profile-compare");

// 9. corrupt storage → error screen, data untouched
await ev(`localStorage.setItem("sona.v1","{broken")`);
await send("Page.reload"); await sleep(800);
ok(await ev(`document.body.textContent.includes("Can't load progress")`), "corrupt storage shows error screen");
ok((await ev(`localStorage.getItem("sona.v1")`)) === "{broken", "corrupt data left untouched");

// 10. mobile width screenshot
await ev(`localStorage.setItem("sona.v1", ${JSON.stringify(before)})`);
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await send("Page.reload"); await sleep(900);
await ev(`location.hash="#/home"`); await sleep(300);
await shot("17-mobile-home");

// 10b. Skip + the bottom bar is reachable without scrolling on desktop, iPhone and Android sizes.
await ev(`localStorage.setItem("sona.v1", ${JSON.stringify(before)})`);
for (const [w, h, label] of [[1280, 800, "desktop"], [390, 844, "iphone"], [412, 915, "android"]]) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
  await send("Page.reload"); await sleep(700);
  await ev(`location.hash="#/lesson/u1l1"`); await sleep(300);
  // step through notes + first intro, then sit on the first real question
  for (let i = 0; i < 6 && !(await ev(`!!document.getElementById("skip")`)); i++) { await ev(`document.getElementById("next")?.click()`); await sleep(120); }
  const vis = await ev(`(() => { const b = document.getElementById("skip").getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && window.scrollY === 0; })()`);
  ok(vis, `${label}: Skip/Check bar visible without scrolling`);
  await shot(`21-${label}-question`);
  const total = await ev(`document.querySelector(".player-top .bar div").style.width`);
  await ev(`document.getElementById("skip").click()`); await sleep(150);
  const after = await ev(`(() => { const b = document.getElementById("next").getBoundingClientRect(); return { vis: b.top >= 0 && b.bottom <= innerHeight, skipped: document.querySelector(".fb-msg").textContent.includes("Skipped") }; })()`);
  ok(after.vis && after.skipped, `${label}: Skip shows the answer and Continue is visible`);
  await shot(`22-${label}-skipped`);
}
// a skipped question comes back at the end of the lesson
await ev(`location.hash="#/home"`); await sleep(200);
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await ev(`location.hash="#/lesson/u1l1"`); await sleep(300);
for (let i = 0; i < 6 && !(await ev(`!!document.getElementById("skip")`)); i++) { await ev(`document.getElementById("next")?.click()`); await sleep(120); }
await ev(`document.getElementById("skip").click()`); await sleep(100);
const skipLog = await playThrough("skip-lesson");
ok(await ev(`document.body.textContent.includes("Lesson complete") || document.body.textContent.includes("replayed")`), "lesson with a skip still completes");
// sound: a sentence question creates audio for its words
await ev(`window.__played = []; const _A = window.Audio; window.Audio = function (src) { __played.push(src); const a = new _A(src); return a; };`);
await ev(`location.hash="#/lesson/u1l2"`); await sleep(300);
let sawSentence = false;
for (let i = 0; i < 60; i++) {
  await ev(SOLVER);
  if (!(await ev(`!!document.querySelector(".player")`))) break;
  if (await ev(`(document.querySelector(".q")?.textContent || "").startsWith("Translate")`)) { sawSentence = true; await sleep(1500); break; }
  await ev(`__solve(false)`); await sleep(40);
}
const played = await ev(`__played.length`);
ok(sawSentence && played > 3, `sounds: words were played during the lesson (${played} clips)`);

// 10b2. Edit profile: change name + avatar in Settings.
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await ev(`location.hash="#/profile"`); await sleep(400);
await ev(`document.getElementById("editProfile").click()`); await sleep(500);
await ev(`document.getElementById("sname").value = "jan Mako"; document.querySelector('input[name=savatar][value="🐼"]').click(); document.querySelector("#settings button").click()`);
await sleep(400);
const prof = await ev(`(() => { const st = JSON.parse(localStorage.getItem("sona.v1")); const p = st.profiles[st.activeId]; return { name: p.name, avatar: p.avatar }; })()`);
ok(prof.name === "jan Mako" && prof.avatar === "🐼", "profile: name + avatar changed and saved");
ok(await ev(`document.querySelector(".top .me").textContent.includes("jan Mako")`), "profile: header shows the new name");
await ev(`document.getElementById("sname").value = "   "; document.querySelector("#settings button").click()`); await sleep(300);
ok((await ev(`JSON.parse(localStorage.getItem("sona.v1")).profiles[JSON.parse(localStorage.getItem("sona.v1")).activeId].name`)) === "jan Mako", "profile: blank name is ignored");
await shot("24-edit-profile");

// 10c. Theme: light by default, toggles to dark, survives a reload.
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await ev(`localStorage.removeItem("sona.theme")`);
await ev(`location.hash="#/home"`); await send("Page.reload"); await sleep(700);
ok(await ev(`document.documentElement.dataset.theme`) === "light", "theme: light by default");
const bgLight = await ev(`getComputedStyle(document.body).backgroundColor`);
await ev(`document.querySelector("[data-theme-toggle]").click()`); await sleep(100);
const bgDark = await ev(`getComputedStyle(document.body).backgroundColor`);
await send("Page.reload"); await sleep(700);
ok(bgLight !== bgDark && (await ev(`document.documentElement.dataset.theme`)) === "dark", "theme: toggle to dark, kept after reload");
await shot("23-dark-home");
await ev(`document.querySelector("[data-theme-toggle]").click()`); await sleep(100);

// 10d. No screen scrolls sideways on a phone.
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
for (const r of ["#/home", "#/review", "#/sets", "#/dict", "#/profile", "#/flash/colours", "#/lesson/u1l1"]) {
  await ev(`location.hash="${r}"`); await sleep(400);
  const w = await ev(`document.documentElement.scrollWidth`);
  ok(w <= 391, `phone: ${r} has no sideways scroll (width ${w})`);
}
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

// 11. CLOUD SYNC with the in-memory fake cloud (window.SONA_TEST).
await send("Emulation.clearDeviceMetricsOverride");
await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.SONA_TEST = true;" });
await ev(`localStorage.clear()`);
await send("Page.reload"); await sleep(900);
await ev(`location.hash="#/profiles"`); await sleep(200);
ok(await ev(`!!document.getElementById("cloudSignIn")`), "sync: first-run screen offers Google sign-in");
await ev(`document.getElementById("pname").value="Marcus"; document.querySelector("#newProfile button").click()`); await sleep(300);
ok(await ev(`document.getElementById("syncChip")?.textContent`) === "☁ Sign in", "sync: header chip says Sign in");
await ev(`location.hash="#/lesson/u1l1"`); await sleep(250);
await playThrough("sync-u1l1");
await ev(`location.hash="#/profile"`); await sleep(250);
await ev(`document.getElementById("cloudSignIn").click()`); await sleep(200);
ok(await ev(`!!document.querySelector("[data-link]")`), "sync: after sign-in, asks which profile is yours");
await shot("18-sync-link");
await ev(`document.querySelector("[data-link]").click()`); await sleep(300);
ok(await ev(`document.getElementById("syncChip").textContent`) === "☁ Synced", "sync: linked → chip says Synced");
ok(await ev(`(__fakeCloud.users.uidMarcus1234||"").includes("jan:rec")`), "sync: lesson progress uploaded to cloud");
await shot("19-sync-linked");

// a second device (phone) in the same page, with its own separate state
await ev(`(async () => {
  window.devB = { state: { schema: 1, activeId: null, profiles: {} } };
  const ad = __fakeCloud.device();
  devB.sync = Sync.makeSync(ad, { getState: () => devB.state, saveLocal: (s) => (devB.state = s), onChange(){}, onStatus(){}, onFriends(){} }, { debounceMs: 1 });
  await ad.signIn();
  await devB.sync.link(null);
})()`);
ok(await ev(`!!devB.state.profiles[devB.state.activeId].lessons.u1l1?.done`), "sync: phone downloaded the lesson done on the PC");

// start a lesson on the PC; the phone finishes a different lesson meanwhile
await ev(`location.hash="#/lesson/u1l2"`); await sleep(250);
await ev(`(async () => { const p = devB.state.profiles[devB.state.activeId]; p.lessons.u1l3 = { done: true, best: 77, times: 1 }; await devB.sync.pushNow(); })()`);
await sleep(100);
ok(await ev(`!!document.querySelector(".player")`), "sync: remote change didn't interrupt the open lesson");
await playThrough("sync-u1l2");
await sleep(3500); // debounce, then push
const synced = await ev(`JSON.parse(localStorage.getItem("sona.v1"))`);
const sp = synced.profiles[synced.activeId];
ok(sp.lessons.u1l2?.done && sp.lessons.u1l3?.done, "sync: PC kept its own lesson AND got the phone's lesson");
ok(await ev(`(__fakeCloud.users.uidMarcus1234||"").includes('"u1l2"')`), "sync: PC's lesson reached the cloud");

// a friend (Anthony) on another device
await ev(`(async () => {
  const st = { schema: 1, activeId: null, profiles: {} };
  const a = Store.createProfile("Anthony", "🐻"); a.xp = 42; st.profiles[a.id] = a; st.activeId = a.id;
  const ad = __fakeCloud.device();
  window.devA = Sync.makeSync(ad, { getState: () => st, saveLocal(){}, onChange(){}, onStatus(){}, onFriends(){} }, { debounceMs: 1 });
  await ad.signIn("uidAnthony999", "Anthony");
  await devA.link(a.id);
})()`);
await ev(`location.hash="#/profile"`); await sleep(250);
await ev(`document.getElementById("friendCode").value="uidAnthony999"; document.querySelector("#addFriend button").click()`);
await sleep(300);
ok(await ev(`document.querySelector(".compare")?.textContent.includes("Anthony") && document.querySelector(".compare").textContent.includes("42")`), "sync: friend's live stats card appears");
await sleep(300);
ok(/^[0-9]{6}$/.test(await ev(`document.getElementById("myCode")?.dataset.code`)), "sync: my friend code is 6 digits");
const anthonyCode = await ev(`Object.keys(__fakeCloud.codes).find((c) => __fakeCloud.codes[c] === "uidAnthony999")`);
ok(/^[0-9]{6}$/.test(anthonyCode || ""), "sync: friend got a 6-digit code too");
await ev(`(() => { const st = JSON.parse(localStorage.getItem("sona.v1")); })()`);
await ev(`location.hash="#/profile"`); await sleep(300);
await ev(`document.getElementById("friendCode").value="${anthonyCode.slice(0, 3)} ${anthonyCode.slice(3)}"; document.querySelector("#addFriend button").click()`);
await sleep(300);
ok(!(await ev(`document.getElementById("friendMsg")?.textContent || ""`)).length, "sync: adding a friend by 6-digit code works (no error)");
await ev(`document.getElementById("friendCode").value="<b>x"; document.querySelector("#addFriend button").click()`); await sleep(150);
ok(await ev(`/6 digits|friend code/i.test(document.getElementById("friendMsg").textContent)`), "sync: bad friend code rejected with message");
await shot("20-sync-friends");

ok(errors.length === 0, "no console errors" + (errors.length ? ": " + errors.join(" | ") : ""));
console.log(results.join("\n"));
chrome.kill();
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
