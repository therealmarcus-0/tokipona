// Turns course data into lists of exercises for the lesson player.
//
// Exercise objects (the player in app.js knows how to show each `type`):
//   { type: "notes", title, notes }                    grammar card, no answer
//   { type: "intro", word }                            new word card, no answer
//   { type: "glyphs", words }                          table of glyphs to look at
//   { type: "mc", ask, prompt, options, answer, word } multiple choice
//        ask = "tp2en" | "en2tp" | "audio" | "glyph2tp" | "tp2glyph" | "sent"
//   { type: "typeEn", word }                           type the English meaning
//   { type: "typeTp", word }                           type the toki pona word
//   { type: "match", pairs: [[left, right]], glyph }   tap matching pairs
//   { type: "tiles", en, answer, alt, tiles }          build the sentence from tiles
(function (root) {
  const W = () => root.WORDS;
  const C = () => root.COURSE;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function sample(arr, n) {
    return shuffle(arr).slice(0, n);
  }

  // Short English gloss for buttons, e.g. "communicate, say, think".
  // Particles have no plain meanings, so we show their bracketed explanation.
  // Short meaning shown on buttons/questions. Course words use data/glosses.js
  // (hand-written, 1–3 words). Other words: top 2 from the ku survey, else the
  // dictionary definition.
  function gloss(word) {
    const g = root.GLOSSES && root.GLOSSES[word];
    if (g) return g;
    const w = W()[word];
    if (!w) return word;
    if (w.ku && w.ku.length) return w.ku.slice(0, 2).join(", ");
    // for display keep the original wording (e.g. "e.g."), just drop bracketed notes
    const shown = w.def.replace(/\[[^\]]*\]|\([^)]*\)/g, " ").split(/[,;]/).map((s) => s.trim()).filter(Boolean);
    if (root.Answers.meaningsFromDef(w.def).length && shown.length) return shown.slice(0, 3).join(", ");
    return w.def.replace(/^\(particle\)\s*/, "").replace(/^\[|\]$/g, "");
  }

  // All words, in course order, that are taught in lessons up to and including `lessonId`.
  function wordsUpTo(lessonId) {
    const out = [];
    for (const u of C().units)
      for (const l of u.lessons) {
        out.push(...l.words);
        if (l.id === lessonId) return out;
      }
    return out;
  }

  function allCourseWords() {
    return C().units.flatMap((u) => u.lessons.flatMap((l) => l.words));
  }

  function findLesson(id) {
    for (const u of C().units) {
      const l = u.lessons.find((x) => x.id === id);
      if (l) return { unit: u, lesson: l };
    }
    return null;
  }

  // Wrong options for a multiple-choice question: other known words whose
  // gloss is different (so two buttons never say the same thing).
  function distractors(word, pool, n) {
    const g = gloss(word);
    let cands = pool.filter((w) => w !== word && gloss(w) !== g);
    if (cands.length < n) cands = allCourseWords().filter((w) => w !== word && gloss(w) !== g);
    // no two buttons may show the same meaning (ale and ali both mean "all")
    const picked = [], seen = new Set([g]);
    for (const w of shuffle([...new Set(cands)])) {
      if (seen.has(gloss(w))) continue;
      seen.add(gloss(w));
      picked.push(w);
      if (picked.length === n) break;
    }
    return picked;
  }

  function mcWord(word, ask, pool) {
    const opts = shuffle([word, ...distractors(word, pool, 3)]);
    return { type: "mc", ask, word, options: opts, answer: word };
  }

  // Wrong options for a sentence question: English of other sentences.
  function sentenceMC(s, allSentences) {
    const others = sample(allSentences.filter((x) => x.en !== s.en).map((x) => x.en), 3);
    return { type: "mc", ask: "sent", prompt: s.tp, options: shuffle([s.en, ...others]), answer: s.en };
  }

  function tiles(s, pool) {
    const words = s.tp.split(" ");
    const extra = sample(pool.filter((w) => !words.includes(w)), Math.min(3, Math.max(2, 6 - words.length)));
    return { type: "tiles", en: s.en, answer: s.tp, alt: s.alt || [], tiles: shuffle([...words, ...extra]) };
  }

  function hasMeanings(word) {
    return root.Answers.meaningsFromDef(W()[word]?.def).length > 0;
  }

  // A normal lesson: grammar → word intros → practice (mixed) → sentences.
  function buildLesson(lessonId) {
    const found = findLesson(lessonId);
    if (!found) return null;
    const { lesson } = found;
    const pool = wordsUpTo(lessonId);
    const sentencesSoFar = C().units
      .flatMap((u) => u.lessons)
      .slice(0, C().units.flatMap((u) => u.lessons).findIndex((l) => l.id === lessonId) + 1)
      .flatMap((l) => l.sentences);
    const ex = [{ type: "notes", title: lesson.title, notes: lesson.notes }];

    // Introduce each word, immediately followed by a quick recognition check.
    for (const w of lesson.words) {
      ex.push({ type: "intro", word: w });
      ex.push(mcWord(w, "tp2en", pool));
    }

    const practice = [];
    for (const w of lesson.words) {
      practice.push(mcWord(w, "en2tp", pool));
      if (W()[w].audio) practice.push(mcWord(w, "audio", pool));
      practice.push(hasMeanings(w) ? { type: "typeEn", word: w } : mcWord(w, "tp2en", pool));
    }
    // Match pairs: new words + a few older ones for review.
    const older = pool.filter((w) => !lesson.words.includes(w));
    const matchWords = [...lesson.words, ...sample(older, Math.max(0, 5 - lesson.words.length))].slice(0, 5);
    if (matchWords.length >= 3) practice.push({ type: "match", pairs: matchWords.map((w) => [w, gloss(w)]) });
    ex.push(...shuffle(practice));

    // Producing toki pona is the hardest skill, so it comes last.
    for (const w of sample(lesson.words, 2)) ex.push({ type: "typeTp", word: w });
    const sents = lesson.sentences || [];
    sents.forEach((s, i) => ex.push(i % 2 === 0 ? sentenceMC(s, sentencesSoFar) : tiles(s, pool)));
    return ex;
  }

  // Unit test: no intros, no grammar; ~15 questions across the unit's words and sentences.
  function buildTest(unitId) {
    const unit = C().units.find((u) => u.id === unitId);
    if (!unit) return null;
    const lastLesson = unit.lessons[unit.lessons.length - 1].id;
    const pool = wordsUpTo(lastLesson);
    const words = unit.lessons.flatMap((l) => l.words);
    const sents = unit.lessons.flatMap((l) => l.sentences);
    const allSents = C().units.flatMap((u) => u.lessons.flatMap((l) => l.sentences));
    const qs = [];
    for (const w of words) {
      const kinds = ["en2tp", "typeTp"];
      if (hasMeanings(w)) kinds.push("typeEn");
      const k = kinds[Math.floor(Math.random() * kinds.length)];
      qs.push(k === "en2tp" ? mcWord(w, "en2tp", pool) : { type: k, word: w });
    }
    for (const s of sample(sents, 5)) qs.push(Math.random() < 0.5 ? sentenceMC(s, allSents) : tiles(s, pool));
    return shuffle(qs).slice(0, Math.max(12, Math.min(18, qs.length)));
  }

  // sitelen pona lesson n (0-based): the glyphs for words in that group of units.
  function glyphWords(groupIndex) {
    const group = C().sitelen.groups[groupIndex];
    if (!group) return null;
    return C()
      .units.filter((u) => group.includes(u.id))
      .flatMap((u) => u.lessons.flatMap((l) => l.words))
      .filter((w) => W()[w]?.glyph);
  }

  function buildGlyphLesson(groupIndex) {
    const words = glyphWords(groupIndex);
    if (!words) return null;
    const ex = [];
    if (groupIndex === 0) ex.push({ type: "notes", title: "sitelen pona", notes: C().sitelen.notes });
    ex.push({ type: "glyphs", words });
    const practice = [];
    for (const w of words) practice.push(mcWord(w, "glyph2tp", words));
    for (const w of sample(words, Math.ceil(words.length / 2))) practice.push(mcWord(w, "tp2glyph", words));
    for (let i = 0; i < 2; i++) practice.push({ type: "match", glyph: true, pairs: sample(words, 5).map((w) => [w, w]) });
    ex.push(...shuffle(practice));
    return ex;
  }

  function buildGlyphTest() {
    const words = allCourseWords().filter((w) => W()[w]?.glyph);
    return sample(words, 20).map((w) => mcWord(w, Math.random() < 0.6 ? "glyph2tp" : "tp2glyph", words));
  }

  const Exercises = {
    buildLesson, buildTest, buildGlyphLesson, buildGlyphTest, glyphWords,
    gloss, shuffle, findLesson, allCourseWords, wordsUpTo,
  };
  if (typeof module !== "undefined") module.exports = Exercises;
  else root.Exercises = Exercises;
})(typeof window !== "undefined" ? window : globalThis);
