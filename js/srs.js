// Spaced-repetition scheduler — a simplified version of Anki's SM-2.
//
// Why this exists: Duolingo-style lessons are fun but you forget words fast.
// Spaced repetition shows each card again *just before* you'd forget it, and the
// gaps grow every time you remember (1 day → 3 days → 8 days → 3 weeks …).
//
// A card looks like:
//   { id, word, dir, state, step, ease, interval, due, reps, lapses, leech }
//   dir      "rec"   = see toki pona, recall English   (recognise)
//            "prod"  = see English, type toki pona     (produce)
//            "glyph" = see sitelen pona glyph, recall the word
//   state    "new" | "learning" | "review" | "relearning"
//   step     which learning step we're on (index into LEARN_STEPS_MIN)
//   ease     how fast intervals grow (2.5 = each gap is 2.5x the last)
//   interval current gap in DAYS (only meaningful in review)
//   due      timestamp in ms when the card should be shown next
//
// Ratings: 1 = Again (forgot), 2 = Hard, 3 = Good, 4 = Easy.
(function (root) {
  const MIN = 60 * 1000;
  const DAY = 24 * 60 * MIN;
  const LEARN_STEPS_MIN = [1, 10]; // new cards: see again in 1 min, then 10 min
  const RELEARN_STEP_MIN = 10; // forgotten review cards: see again in 10 min
  const GRADUATE_DAYS = 1; // finishing learning with "Good" → see tomorrow
  const EASY_DAYS = 4; // "Easy" on a new card → see in 4 days
  const START_EASE = 2.5;
  const MIN_EASE = 1.3;
  const LEECH_LAPSES = 8; // forgotten this many times → flag as a "leech"
  const MATURE_DAYS = 21; // interval this long counts as "mature" (well known)

  const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;

  // Midnight (local time) of the day `now` falls in. Review cards are due at
  // the start of a day, so a card "due in 1 day" shows up first thing tomorrow
  // instead of at the exact minute you studied it.
  function startOfDay(now) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  // Add whole calendar days (safe across daylight-saving changes, unlike n*DAY).
  function addDays(dayStart, days) {
    const d = new Date(dayStart);
    d.setDate(d.getDate() + days);
    return d.getTime();
  }

  function newCard(word, dir) {
    return {
      id: word + ":" + dir,
      word,
      dir,
      state: "new",
      step: 0,
      ease: START_EASE,
      interval: 0,
      due: 0,
      reps: 0,
      lapses: 0,
      leech: false,
    };
  }

  // Returns a NEW card object (never edits the one passed in), so a bug here
  // can't half-update saved progress.
  function grade(card, rating, now) {
    if (![AGAIN, HARD, GOOD, EASY].includes(rating)) {
      throw new Error("rating must be 1-4, got " + rating);
    }
    const c = { ...card, reps: card.reps + 1 };
    const today = startOfDay(now);

    if (c.state === "new" || c.state === "learning") {
      if (rating === AGAIN) {
        c.state = "learning";
        c.step = 0;
        c.due = now + LEARN_STEPS_MIN[0] * MIN;
      } else if (rating === HARD) {
        // repeat the current step
        c.state = "learning";
        c.due = now + LEARN_STEPS_MIN[c.step] * MIN;
      } else if (rating === GOOD) {
        const next = c.state === "new" ? 1 : c.step + 1;
        if (next >= LEARN_STEPS_MIN.length) {
          graduate(c, GRADUATE_DAYS, today);
        } else {
          c.state = "learning";
          c.step = next;
          c.due = now + LEARN_STEPS_MIN[next] * MIN;
        }
      } else {
        graduate(c, EASY_DAYS, today);
      }
      return c;
    }

    if (c.state === "relearning") {
      if (rating === AGAIN || rating === HARD) {
        c.due = now + RELEARN_STEP_MIN * MIN;
      } else {
        // back to normal reviews using the (already shrunk) interval
        graduate(c, Math.max(1, c.interval), today);
      }
      return c;
    }

    // state === "review"
    if (rating === AGAIN) {
      c.lapses += 1;
      c.ease = Math.max(MIN_EASE, c.ease - 0.2);
      c.interval = Math.max(1, Math.round(c.interval * 0.5)); // used after relearning
      c.state = "relearning";
      c.step = 0;
      c.due = now + RELEARN_STEP_MIN * MIN;
      if (c.lapses >= LEECH_LAPSES) c.leech = true;
      return c;
    }
    let next;
    if (rating === HARD) {
      c.ease = Math.max(MIN_EASE, c.ease - 0.15);
      next = c.interval * 1.2;
    } else if (rating === GOOD) {
      next = c.interval * c.ease;
    } else {
      next = c.interval * c.ease * 1.3;
      c.ease += 0.15;
    }
    // Always move forward at least one day, otherwise a 1-day card could stay at 1 forever.
    next = Math.max(c.interval + 1, Math.round(next));
    graduate(c, next, today);
    return c;
  }

  function graduate(c, days, today) {
    c.state = "review";
    c.step = 0;
    c.interval = days;
    c.due = addDays(today, days);
  }

  function isDue(card, now) {
    return card.state !== "new" && card.due <= now;
  }

  // Short human label like "1 min", "10 min", "4 days" — shown on the grade buttons.
  function previewLabel(card, rating, now) {
    const c = grade(card, rating, now);
    if (c.state === "review") {
      const d = c.interval;
      return d < 31 ? d + (d === 1 ? " day" : " days") : Math.round(d / 30) + " mo";
    }
    const ms = c.due - now;
    if (ms < 60 * MIN) return Math.max(1, Math.round(ms / MIN)) + " min";
    if (ms < DAY) return Math.round(ms / (60 * MIN)) + " h";
    const days = Math.round(ms / DAY);
    if (days < 31) return days + (days === 1 ? " day" : " days");
    return Math.round(days / 30) + " mo";
  }

  const SRS = {
    newCard, grade, isDue, previewLabel, startOfDay, addDays,
    AGAIN, HARD, GOOD, EASY, MATURE_DAYS, LEARN_STEPS_MIN, MIN, DAY,
  };
  if (typeof module !== "undefined") module.exports = SRS;
  else root.SRS = SRS;
})(typeof window !== "undefined" ? window : globalThis);
