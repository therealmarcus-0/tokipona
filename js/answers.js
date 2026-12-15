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

  // English: also drop filler words so "to eat" == "eat" and "the sun" == "sun".
  function normEnglish(s) {
    return clean(s).split(" ").filter((w) => w && !FILLER.has(w)).join(" ");
  }

  // Turns a linku definition like
  //   "communicate, say, think; conversation, story; language"
  //   "(particle) [marks the start of an indicative verb (statement)]"
  // into a list of accepted meanings: ["communicate","say","think",…].
  // Bracketed/parenthesised notes are explanations, not answers, so they're removed.
  function meaningsFromDef(def) {
    let s = String(def ?? "");
    // remove nested brackets/parentheses (loop handles "[… (…) …]")
    let prev;
    do {
      prev = s;
      s = s.replace(/\([^()]*\)/g, " ").replace(/\[[^\[\]]*\]/g, " ");
    } while (s !== prev);
    return s
      .split(/[,;/]/)
      .map((m) => normEnglish(m))
      .filter((m) => m.length > 0);
  }

  // Classic edit distance (insert/delete/replace = 1 each).
  function levenshtein(a, b) {
    if (a === b) return 0;
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let diag = dp[0];
      dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
        diag = tmp;
      }
    }
    return dp[b.length];
  }

  // A typo is allowed only on longer answers, so "jan" vs "jo" is never "close enough".
  function closeEnough(input, target) {
    return target.length >= 5 && levenshtein(input, target) <= 1;
  }

  // Returns { correct, typo, expected } where `typo` means "right, but check your spelling".
  function checkEnglish(input, meanings) {
    const got = normEnglish(input);
    if (!got) return { correct: false, typo: false };
    for (const m of meanings) if (got === m) return { correct: true, typo: false, expected: m };
    for (const m of meanings) if (closeEnough(got, m)) return { correct: true, typo: true, expected: m };
    return { correct: false, typo: false };
  }

  function checkTokiPona(input, accepted) {
    const got = clean(input);
    if (!got) return { correct: false, typo: false };
    const list = Array.isArray(accepted) ? accepted : [accepted];
    for (const a of list) if (got === clean(a)) return { correct: true, typo: false, expected: a };
    for (const a of list) if (closeEnough(got, clean(a))) return { correct: true, typo: true, expected: a };
    return { correct: false, typo: false };
  }

  const Answers = { clean, normEnglish, meaningsFromDef, levenshtein, checkEnglish, checkTokiPona };
  if (typeof module !== "undefined") module.exports = Answers;
  else root.Answers = Answers;
})(typeof window !== "undefined" ? window : globalThis);
