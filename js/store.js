// Progress is kept in the browser (localStorage) on this device.
// Export/import in Settings is the backup.

const KEY = 'grl-state-v1';

const empty = () => ({
  cards: {},      // lemma -> FSRS card + context sentence
  known: {},      // lemma -> true when marked known
  passages: {},   // passage id -> { best, passed, lastScore, date }
  streak: { last: null, count: 0 },
  settings: { unlockAll: false, rate: 0.9 },
});

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty(), ...JSON.parse(raw) } : empty();
  } catch {
    return empty();
  }
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export const get = () => state;

export function replace(next) {
  state = { ...empty(), ...next };
  save();
}

export function reset() {
  state = empty();
  save();
}

const today = () => new Date().toLocaleDateString('en-CA');

// Counts a day toward the streak whenever you review or finish a passage.
export function touchStreak() {
  const t = today();
  const s = state.streak;
  if (s.last === t) return;
  const y = new Date(Date.now() - 864e5).toLocaleDateString('en-CA');
  s.count = s.last === y ? s.count + 1 : 1;
  s.last = t;
  save();
}

export function streakCount() {
  const s = state.streak;
  const y = new Date(Date.now() - 864e5).toLocaleDateString('en-CA');
  return s.last === today() || s.last === y ? s.count : 0;
}

export function wordStatus(lemma) {
  if (state.known[lemma]) return 'known';
  if (state.cards[lemma]) return 'learning';
  return 'new';
}
