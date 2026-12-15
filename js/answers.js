// Answer checking for typed answers.
//
// English answers are forgiving: case, punctuation, "a/an/the/to" and one typo
// (on longer words) don't matter, and ANY meaning from the dictionary counts.
// toki pona answers are checked strictly except for case, punctuation, extra
// spaces and a single typo on words of 5+ letters.
(function (root) {
  const FILLER = new Set(["a", "an", "the", "to"]);

  function clean(s) {
    return String(s ?? "")
      .toLowerCase()
      .replace(/[’']/g, "") // don't → dont
      .replace(/[^a-z0-9\s-]/g, " ") // punctuation → space
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Removes (round) and [square] bracketed notes, including nested ones.
  function stripBrackets(s) {
    let out = String(s ?? ""), prev;
    do {
      prev = out;
      out = out.replace(/\([^()]*\)/g, " ").replace(/\[[^\[\]]*\]/g, " ");
    } while (out !== prev);
    return out;
  }

  // English: drop bracketed notes and filler words so "to eat" == "eat" and
  // "the sun" == "sun" — but if ONLY filler is left ("to" for tawa), keep it.
  function normEnglish(s) {
    const c = clean(stripBrackets(s));
    const kept = c.split(" ").filter((w) => w && !FILLER.has(w)).join(" ");
    return kept || c;
  }

  // Turns a linku definition like
  //   "communicate, say, think; conversation, story; language"
  //   "(particle) [marks the start of an indicative verb (statement)]"
  // into a list of accepted meanings: ["communicate","say","think",…].
  // Bracketed/parenthesised notes are explanations, not answers, so they're removed.
  function meaningsFromDef(def) {
    return stripBrackets(def)
      .split(/[,;/]/)
      .map((m) => normEnglish(m))
      .filter((m) => m.length > 0);
  }

  // Edit distance: insert / delete / replace / swap two neighbouring letters
  // each cost 1 (so "plnat" → "plant" is a single typo).
  function levenshtein(a, b) {
    if (a === b) return 0;
    const d = [];
    for (let i = 0; i <= a.length; i++) d.push([i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }

  // How many typos we forgive: none on short words (so "jan" vs "jo" never
  // passes), 1 on words of 4+ letters, 2 on words of 8+ letters.
  function typosAllowed(len) {
    return len >= 8 ? 2 : len >= 4 ? 1 : 0;
  }
  function closeEnough(input, target) {
    const n = typosAllowed(target.length);
    return n > 0 && levenshtein(input, target) <= n;
  }

  // Very small "stemmer": cuts common English endings so that eat / eats /
  // eating / eaten and animal / animals all compare equal. It's rough, but it's
  // applied to BOTH sides, so it only needs to be consistent, not correct.
  function stem(w) {
    if (w.length <= 3) return w;
    if (w.endsWith("ies") && w.length > 4) w = w.slice(0, -3) + "y";
    else if (w.endsWith("ing") && w.length > 5) w = w.slice(0, -3);
    else if (w.endsWith("ed") && w.length > 4) w = w.slice(0, -2);
    else if (w.endsWith("en") && w.length > 5) w = w.slice(0, -2);
    else if (w.endsWith("es") && w.length > 4) w = w.slice(0, -2);
    else if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) w = w.slice(0, -1);
    if (w.endsWith("e") && w.length > 3) w = w.slice(0, -1);
    if (w.length > 3 && w[w.length - 1] === w[w.length - 2]) w = w.slice(0, -1); // runn → run
    return w;
  }
  const stemPhrase = (phrase) => phrase.split(" ").map(stem).join(" ");
  const NEGATIONS = new Set(["not", "no", "never", "non", "dont", "isnt"]);

  // Every English answer we accept for a word: its short gloss, its full
  // dictionary definition, and the ku survey list (what real speakers say).
  function acceptedMeanings(wordObj, glossText) {
    const out = new Set();
    for (const src of [glossText, wordObj && wordObj.def]) for (const m of meaningsFromDef(src)) out.add(m);
    for (const k of (wordObj && wordObj.ku) || []) {
      const m = normEnglish(k);
      if (m) out.add(m);
    }
    return [...out];
  }

  // Generous English check. Accepts (in this order):
  //   1. the whole answer matching a meaning (endings ignored: "eating" = "eat")
  //   2. any real word inside the answer matching a one-word meaning
  //      ("a good thing" ✓ for pona) — unless the answer adds a "not"
  //   3. small typos ("lanugage" ✓)
  // Returns { correct, typo, expected } — `typo` = "right, but not exact".
  function checkEnglish(input, meanings, shown) {
    // 0. Typing exactly what the app showed (the whole short meaning, or one
    //    part of it) is ALWAYS right — case, punctuation and brackets ignored.
    if (shown) {
      const all = [shown, ...String(shown).split(/[,;]/)];
      for (const keep of [false, true]) {
        // try with brackets removed, then with them kept (for "(marks the object)")
        const f = (x) => clean(keep ? x : stripBrackets(x));
        const typed = f(input);
        if (typed && all.map(f).includes(typed)) return { correct: true, typo: false, expected: typed };
      }
    }
    // A list typed with commas ("I, me, we") is right only if EVERY part is right,
    // so "good, bad" isn't accepted just because it contains "good".
    const listed = String(input ?? "").split(/[,;/]/).map((x) => x.trim()).filter(Boolean);
    const allRight = (parts) => {
      const results = parts.map((x) => checkOne(x, meanings));
      return results.every((r) => r.correct) ? { correct: true, typo: results.some((r) => r.typo), expected: results[0].expected } : null;
    };
    if (listed.length > 1) return allRight(listed) || { correct: false, typo: false };
    // "or" is trickier: "indoor space or shelter" is ONE dictionary meaning, so
    // check the whole answer first, and only then try "me or we" as a list.
    const whole = checkOne(input, meanings);
    if (whole.correct) return whole;
    const pieces = String(input ?? "").split(/\bor\b/).map((x) => x.trim()).filter(Boolean);
    if (pieces.length > 1) {
      const results = pieces.map((x) => checkOne(x, meanings));
      if (results.every((r) => r.correct)) return { correct: true, typo: results.some((r) => r.typo), expected: results[0].expected };
      return { correct: false, typo: false };
    }
    return whole;
  }

  function checkOne(input, meanings) {
    const got = normEnglish(input);
    if (!got) return { correct: false, typo: false };
    const gotStem = stemPhrase(got);
    for (const m of meanings) if (got === m) return { correct: true, typo: false, expected: m };
    for (const m of meanings) if (gotStem === stemPhrase(m)) return { correct: true, typo: false, expected: m };

    const tokens = got.split(" ");
    const negated = tokens.some((t) => NEGATIONS.has(t));
    const fits = (m) => !negated || m.split(" ").some((t) => NEGATIONS.has(t));
    if (tokens.length > 1) {
      for (const t of tokens) {
        if (t.length < 3 || NEGATIONS.has(t)) continue;
        for (const m of meanings) if (!m.includes(" ") && stem(t) === stem(m) && fits(m)) return { correct: true, typo: false, expected: m };
      }
    }
    for (const m of meanings) if (closeEnough(got, m) && fits(m)) return { correct: true, typo: true, expected: m };
    if (tokens.length > 1) {
      for (const t of tokens)
        for (const m of meanings) if (!m.includes(" ") && t.length >= 4 && closeEnough(t, m) && fits(m)) return { correct: true, typo: true, expected: m };
    }
    return { correct: false, typo: false };
  }

  // toki pona answers: exact, except a small typo — but never when the typo is
  // itself a different real word (pona vs pana are different words!).
  // `realWords` = optional set of every toki pona word.
  function checkTokiPona(input, accepted, realWords) {
    const got = clean(input);
    if (!got) return { correct: false, typo: false };
    const list = Array.isArray(accepted) ? accepted : [accepted];
    for (const a of list) if (got === clean(a)) return { correct: true, typo: false, expected: a };
    const isOtherWord = realWords && !got.includes(" ") && realWords.has(got);
    if (!isOtherWord) {
      for (const a of list) if (closeEnough(got, clean(a))) return { correct: true, typo: true, expected: a };
    }
    return { correct: false, typo: false };
  }

  const Answers = { clean, normEnglish, meaningsFromDef, levenshtein, checkEnglish, checkTokiPona, acceptedMeanings, stem };
  if (typeof module !== "undefined") module.exports = Answers;
  else root.Answers = Answers;
})(typeof window !== "undefined" ? window : globalThis);
