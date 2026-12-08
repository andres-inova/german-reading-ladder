// Text helpers shared by the app and the content checker.

const WORD = /\p{L}+(?:-\p{L}+)*/gu;

// Splits text into a list of tokens: { word } for words, { text } for everything else.
export function tokenize(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ word: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

// Splits text into sentences, keeping closing quotes with their sentence.
export function sentences(text) {
  return text.match(/[^.!?]+[.!?]+[“”«»"]*\s*/g)?.map(s => s.trim()) ?? [text];
}

// Default surface form of an entry: the lemma without its article.
export function bareLemma(lemma) {
  return lemma.replace(/^(der|die|das|sich)\s+/i, '');
}

// Maps every lowercase surface form to its lexicon entry.
export function buildFormIndex(entries) {
  const index = new Map();
  const duplicates = [];
  for (const e of entries) {
    const forms = e.forms ?? [bareLemma(e.lemma)];
    for (const f of forms) {
      const key = f.toLowerCase();
      if (index.has(key)) duplicates.push({ form: key, a: index.get(key).lemma, b: e.lemma });
      else index.set(key, e);
    }
  }
  return { index, duplicates };
}
