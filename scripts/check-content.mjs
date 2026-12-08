// Checks that every word in every passage has a lexicon entry,
// that no surface form maps to two entries, and that answers are valid.
// Run: node scripts/check-content.mjs
import { readFileSync } from 'node:fs';
import { tokenize, sentences, buildFormIndex } from '../js/text.js';

const ladder = JSON.parse(readFileSync(new URL('../content/ladder.json', import.meta.url)));
const lexicon = JSON.parse(readFileSync(new URL('../content/lexicon.json', import.meta.url)));

let problems = 0;
const { index, duplicates } = buildFormIndex(lexicon.entries);
for (const d of duplicates) { console.log(`duplicate form "${d.form}": ${d.a} / ${d.b}`); problems++; }

const ids = new Set();
for (const stage of ladder.stages) {
  for (const p of stage.passages) {
    if (ids.has(p.id)) { console.log(`duplicate passage id ${p.id}`); problems++; }
    ids.add(p.id);
    const missing = new Set();
    for (const t of tokenize(p.text)) {
      if (t.word && !index.has(t.word.toLowerCase())) missing.add(t.word);
    }
    if (missing.size) { console.log(`${p.id} missing: ${[...missing].join(', ')}`); problems += missing.size; }
    for (const q of [...p.comprehension, ...p.cloze]) {
      if (!(q.answer >= 0 && q.answer < q.options.length)) { console.log(`${p.id} bad answer index`); problems++; }
    }
    if (p.translation && p.translation.length !== sentences(p.text).length) {
      console.log(`${p.id} has ${p.translation.length} translations for ${sentences(p.text).length} sentences`); problems++;
    }
    for (const q of p.cloze) {
      if (!q.s.includes('___')) { console.log(`${p.id} cloze without blank: ${q.s}`); problems++; }
    }
  }
}
console.log(problems ? `${problems} problem(s)` : 'Content OK');
process.exit(problems ? 1 : 0);
