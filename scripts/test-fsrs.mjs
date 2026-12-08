// Sanity checks for the scheduler. Run: node scripts/test-fsrs.mjs
import assert from 'node:assert/strict';
import { review } from '../js/fsrs.js';
const DAY = 864e5;
let t = 0;
let c = review({ lemma: 'x' }, 3, t);
assert.ok(c.due - t >= DAY, 'new card rated Good waits at least a day');
const first = c.due - t;
t = c.due; c = review(c, 3, t);
assert.ok(c.due - t > first, 'second Good grows the interval');
const before = c.stability;
t = c.due; c = review(c, 1, t);
assert.ok(c.stability < before && c.lapses === 1, 'Again shrinks stability and counts a lapse');
assert.ok(c.due - t < DAY, 'Again comes back the same day');
const easy = review({ lemma: 'y' }, 4, 0), hard = review({ lemma: 'z' }, 2, 0);
assert.ok(easy.due > hard.due, 'Easy schedules later than Hard');
console.log('FSRS OK');
