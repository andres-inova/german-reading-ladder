// A small FSRS (Free Spaced Repetition Scheduler) implementation, version 4.5,
// with its published default parameters. Ratings: 1 Again, 2 Hard, 3 Good, 4 Easy.
// https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm

const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474,
  0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const DAY = 24 * 60 * 60 * 1000;

export const DESIRED_RETENTION = 0.9;
export const MAX_INTERVAL_DAYS = 365;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function retrievability(elapsedDays, stability) {
  return Math.pow(1 + FACTOR * elapsedDays / stability, DECAY);
}

function intervalDays(stability) {
  const days = stability / FACTOR * (Math.pow(DESIRED_RETENTION, 1 / DECAY) - 1);
  return clamp(Math.round(days), 1, MAX_INTERVAL_DAYS);
}

const initDifficulty = g => clamp(W[4] - (g - 3) * W[5], 1, 10);

function nextDifficulty(d, g) {
  const next = d - W[6] * (g - 3);
  return clamp(W[7] * initDifficulty(3) + (1 - W[7]) * next, 1, 10);
}

function recallStability(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
}

function forgetStability(d, s, r) {
  return Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
}

// A new card has no state yet. Returns the card's next state after a rating.
// Cards rated Again (or new cards rated Again/Hard) come back in the same session.
export function review(card, rating, now = Date.now()) {
  let { stability: s, difficulty: d, lastReview, reps = 0, lapses = 0 } = card;
  if (!s) {
    s = W[rating - 1];
    d = initDifficulty(rating);
  } else {
    const elapsed = Math.max(0, (now - lastReview) / DAY);
    const r = retrievability(elapsed, s);
    d = nextDifficulty(d, rating);
    if (rating === 1) { s = forgetStability(card.difficulty, s, r); lapses++; }
    else s = recallStability(card.difficulty, s, r, rating);
  }
  const relearn = rating === 1;
  const due = relearn ? now + 60 * 1000 : now + intervalDays(s) * DAY;
  return { ...card, stability: s, difficulty: d, lastReview: now, due, reps: reps + 1, lapses };
}

// Human-readable preview of the interval each rating would give.
export function previewIntervals(card, now = Date.now()) {
  return [1, 2, 3, 4].map(g => {
    const next = review(card, g, now);
    const days = Math.round((next.due - now) / DAY);
    return days < 1 ? '<1d' : days < 30 ? `${days}d` : `${Math.round(days / 30)}mo`;
  });
}
