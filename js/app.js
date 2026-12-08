import { tokenize, sentences, buildFormIndex } from './text.js';
import * as store from './store.js';
import { review, previewIntervals } from './fsrs.js';
import * as speech from './speech.js';

const PASS = 0.8;
const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
let ladder, formIndex, passages = [];

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = sel => app.querySelector(sel);

async function init() {
  const [l, lex] = await Promise.all([
    fetch('content/ladder.json').then(r => r.json()),
    fetch('content/lexicon.json').then(r => r.json()),
  ]);
  ladder = l;
  formIndex = buildFormIndex(lex.entries).index;
  passages = ladder.stages.flatMap(s => s.passages.map(p => ({ ...p, stage: s })));
  window.addEventListener('hashchange', route);
  route();
}

// ---------- progress helpers ----------

const S = () => store.get();
const isPassed = id => !!S().passages[id]?.passed;

function isUnlocked(p) {
  if (S().settings.unlockAll) return true;
  const i = passages.findIndex(x => x.id === p.id);
  return i === 0 || isPassed(passages[i - 1].id);
}

const nextPassage = () => passages.find(p => !isPassed(p.id) && isUnlocked(p)) ?? null;
const dueCards = () => Object.values(S().cards).filter(c => (c.due ?? 0) <= Date.now());
const lookup = w => formIndex.get(w.toLowerCase());
const gloss = e => e.gl ?? e.en.split(/[;(]/)[0].trim();

// Words in a passage that are neither known nor in your cards, in order of appearance.
function newWords(p) {
  const seen = new Map();
  for (const t of tokenize(p.text)) {
    const e = t.word && lookup(t.word);
    if (e && e.pos !== 'name' && store.wordStatus(e.lemma) === 'new' && !seen.has(e.lemma)) seen.set(e.lemma, { e, word: t.word });
  }
  return [...seen.values()];
}

function knownPercent(p) {
  const words = tokenize(p.text).filter(t => t.word);
  const known = words.filter(t => {
    const e = lookup(t.word);
    return !e || e.pos === 'name' || store.wordStatus(e.lemma) === 'known';
  });
  return Math.round(100 * known.length / words.length);
}

// ---------- router ----------

function route() {
  speech.stopSpeaking();
  closeSheet();
  const [view, arg] = location.hash.replace(/^#\/?/, '').split('/');
  document.querySelectorAll('nav a').forEach(a =>
    a.classList.toggle('active', a.getAttribute('href') === `#/${view || 'today'}`));
  const views = { today, ladder: ladderView, read, review: reviewView, words, settings };
  (views[view] ?? today)(arg);
  window.scrollTo(0, 0);
}

// ---------- Today ----------

function today() {
  const due = dueCards().length;
  const next = nextPassage();
  const streak = store.streakCount();
  app.innerHTML = `
    <h1>Heute</h1>
    <p class="muted">${streak ? `${streak}-day streak` : 'Start a streak today'}</p>
    ${Object.keys(S().passages).length ? '' : `<div class="card"><p><b>Willkommen!</b> Each lesson has three parts: a short note, the new words, then a tiny text to read. Tap 🔊 to hear anything, and turn on <i>English</i> or <i>Word by word</i> in the reader whenever you are stuck.</p></div>`}
    <div class="card step">
      <div><span class="num">1</span><b>Review</b></div>
      <p>${due ? `${due} card${due > 1 ? 's' : ''} due` : 'No cards due. Words you save while reading show up here.'}</p>
      ${due ? '<a class="btn" href="#/review">Review cards</a>' : ''}
    </div>
    <div class="card step">
      <div><span class="num">2</span><b>Read</b></div>
      ${next ? `
        <p>Stage ${next.stage.id}: <b>${esc(next.title)}</b></p>
        <p class="muted">You know about ${knownPercent(next)}% of its words.</p>
        <a class="btn" href="#/read/${next.id}">Start passage</a>` :
        '<p>You have finished every passage available. More stages are coming.</p>'}
    </div>`;
}

// ---------- Ladder ----------

function ladderView() {
  app.innerHTML = `<h1>Ladder</h1>` + ladder.stages.map(s => `
    <section class="stage">
      <h2>Stage ${s.id}: ${esc(s.title)} <span class="level">${esc(s.level)}</span></h2>
      <p class="muted">${esc(s.summary)}</p>
      <ol class="passages">${s.passages.map(p => {
        const st = S().passages[p.id];
        const open = isUnlocked(p);
        const badge = st?.passed ? `<span class="ok">✓ ${Math.round(st.best * 100)}%</span>` : open ? '' : '<span class="muted">🔒</span>';
        return `<li>${open ? `<a href="#/read/${p.id}">${esc(p.title)}</a>` : `<span class="muted">${esc(p.title)}</span>`} ${badge}</li>`;
      }).join('')}</ol>
    </section>`).join('') + `
    <p class="muted small">Later stages (Hesse, Kafka's Verwandlung, Kant's essays, Rilke's letters, up to Hegel) will be added as the content is written.</p>`;
}

// ---------- Reader: prepare → read → check ----------

function read(id) {
  const p = passages.find(x => x.id === id);
  if (!p) return (location.hash = '#/ladder');
  if (!isUnlocked(p)) {
    app.innerHTML = `<h1>${esc(p.title)}</h1><p>Pass the previous passage to unlock this one.</p><a class="btn" href="#/ladder">Back to ladder</a>`;
    return;
  }
  prepare(p);
}

function prepare(p) {
  const g = p.grammar;
  app.innerHTML = `
    <p class="crumb">Stage ${p.stage.id} · Prepare</p>
    <h1>${esc(p.title)}</h1>
    <div class="card">
      <h2>${esc(g.title)}</h2>
      ${g.body.split('\n\n').map(par => `<p>${esc(par)}</p>`).join('')}
      <ul class="examples">${g.examples.map(([de, en]) =>
        `<li><button class="say" data-say="${esc(de)}" aria-label="Play">🔊</button> <span lang="de">${esc(de)}</span><br><span class="muted">${esc(en)}</span></li>`).join('')}</ul>
    </div>
    <button class="btn" id="go">Next: the new words</button>`;
  bindSay();
  $('#go').onclick = () => wordsStep(p);
}

function wordsStep(p) {
  const list = newWords(p);
  if (!list.length) return readText(p);
  app.innerHTML = `
    <p class="crumb">Stage ${p.stage.id} · New words</p>
    <h1>${esc(p.title)}</h1>
    <p class="muted">${list.length} new word${list.length > 1 ? 's' : ''} in this text. Tap 🔊 to hear each one.</p>
    <ul class="wordlist preview">${list.map(({ e }) => `
      <li><button class="say" data-say="${esc(e.lemma.replace(/^der\/die\/das$/, 'der, die, das'))}">🔊</button>
        <b lang="de" class="g-${e.g ?? ''}">${esc(e.lemma)}</b> <span>${esc(e.en)}</span>
        ${e.pl ? `<span class="muted small"> · ${esc(e.pl)}</span>` : ''}</li>`).join('')}</ul>
    <div class="row">
      <button class="btn" id="add">Add all to my cards and read</button>
      <button class="btn ghost" id="skip">Just read</button>
    </div>`;
  bindSay();
  const sentenceFor = lemma => sentences(p.text).find(s => tokenize(s).some(t => t.word && lookup(t.word)?.lemma === lemma)) ?? '';
  $('#add').onclick = () => {
    const st = S();
    list.forEach(({ e }) => { st.cards[e.lemma] = { lemma: e.lemma, sentence: sentenceFor(e.lemma), passage: p.id, added: Date.now(), due: Date.now() }; });
    store.save();
    readText(p);
  };
  $('#skip').onclick = () => readText(p);
}

function bindSay(root = app) {
  root.querySelectorAll('[data-say]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    speech.speak(b.dataset.say, S().settings.rate);
  });
}

function renderText(p, opts) {
  return sentences(p.text).map((sent, si) => `<span class="sent" data-s="${si}">` +
    tokenize(sent).map(t => {
      if (!t.word) return esc(t.text);
      const e = lookup(t.word);
      const status = !e ? 'unknown' : e.pos === 'name' ? 'name' : store.wordStatus(e.lemma);
      const g = opts.gloss && e && e.pos !== 'name' ? `<span class="gl">${esc(gloss(e))}</span>` : '';
      return `<span class="w ${status}${g ? ' has-gl' : ''}" data-w="${esc(t.word)}">${esc(t.word)}${g}</span>`;
    }).join('') + '</span>' +
    (opts.english && p.translation?.[si] ? `<span class="tr">${esc(p.translation[si])}</span>` : ' ')).join('');
}

function readText(p) {
  const sents = sentences(p.text);
  app.innerHTML = `
    <p class="crumb">Stage ${p.stage.id} · Read</p>
    <h1>${esc(p.title)}</h1>
    ${p.source ? `<p class="muted small">${esc(p.source)}</p>` : ''}
    <div class="toolbar">
      <button class="btn ghost" id="play">🔊 Play all</button>
      <span class="muted small" id="pct"></span>
    </div>
    <div class="toggles">
      <label><input type="checkbox" id="t-gloss"> Word by word</label>
      ${p.translation ? '<label><input type="checkbox" id="t-en"> English</label>' : ''}
    </div>
    <div class="text" lang="de"></div>
    <p class="muted small">Tap any word for its meaning. Dotted words are new, highlighted words are in your cards, plain words are known.</p>
    <button class="btn" id="check">I've read it: check my understanding</button>`;
  const opts = { gloss: !!p.stage.glossDefault, english: false };
  $('#t-gloss').checked = opts.gloss;
  $('#t-gloss').onchange = e => { opts.gloss = e.target.checked; refresh(); };
  $('#t-en')?.addEventListener('change', e => { opts.english = e.target.checked; refresh(); });
  const refresh = () => {
    $('.text').className = `text${opts.english ? ' with-en' : ''}${opts.gloss ? ' with-gl' : ''}`;
    $('.text').innerHTML = renderText(p, opts);
    $('#pct').textContent = `${knownPercent(p)}% known`;
  };
  refresh();
  $('.text').onclick = e => {
    const w = e.target.closest('.w');
    if (!w) return;
    const sentence = sents[+w.closest('.sent').dataset.s];
    wordSheet(w.dataset.w, sentence, p, refresh);
  };
  let playing = false;
  $('#play').onclick = async () => {
    if (playing) { speech.stopSpeaking(); playing = false; return; }
    playing = true;
    $('#play').textContent = '■ Stop';
    for (const s of sents) {
      if (!playing) break;
      await speech.speak(s, S().settings.rate);
    }
    playing = false;
    if ($('#play')) $('#play').textContent = '🔊 Play all';
  };
  $('#check').onclick = () => check(p);
}

// ---------- word sheet ----------

function wordSheet(word, sentence, p, onChange) {
  const e = lookup(word);
  if (!e) {
    openSheet(`<h2>${esc(word)}</h2><p class="muted">Not in the glossary yet.</p>`);
    return;
  }
  const status = store.wordStatus(e.lemma);
  const gClass = e.g ? `g-${e.g}` : '';
  openSheet(`
    <div class="sheet-head">
      <h2 class="${gClass}">${esc(e.lemma)}</h2>
      <button class="say" data-say="${esc(e.lemma)}" aria-label="Play">🔊</button>
    </div>
    ${word.toLowerCase() !== e.lemma.toLowerCase().replace(/^(der|die|das|sich) /, '') ? `<p class="muted">in the text: <i>${esc(word)}</i></p>` : ''}
    <p class="meaning">${esc(e.en)}</p>
    ${e.pl ? `<p class="muted">Plural: ${esc(e.pl)}</p>` : ''}
    ${e.note ? `<p class="note">${esc(e.note)}</p>` : ''}
    <div class="sentence" lang="de"><button class="say" data-say="${esc(sentence)}" aria-label="Play sentence">🔊</button> ${esc(sentence)}</div>
    <div class="row">
      ${e.pos === 'name' ? '' : status === 'learning' ? '<button class="btn ghost" disabled>In your cards</button>' :
        `<button class="btn" id="save">Add to cards</button>`}
      ${e.pos === 'name' ? '' : status === 'known' ? '<button class="btn ghost" id="unknown">Mark not known</button>' :
        '<button class="btn ghost" id="known">I know this</button>'}
    </div>
    <button class="btn ghost wide" id="practice">🎙 Practise saying this sentence</button>`);
  bindSay(sheet);
  const st = S();
  sheet.querySelector('#save')?.addEventListener('click', () => {
    st.cards[e.lemma] = { lemma: e.lemma, sentence, passage: p.id, added: Date.now(), due: Date.now() };
    delete st.known[e.lemma];
    store.save(); closeSheet(); onChange();
  });
  sheet.querySelector('#known')?.addEventListener('click', () => {
    st.known[e.lemma] = true; delete st.cards[e.lemma];
    store.save(); closeSheet(); onChange();
  });
  sheet.querySelector('#unknown')?.addEventListener('click', () => {
    delete st.known[e.lemma]; store.save(); closeSheet(); onChange();
  });
  sheet.querySelector('#practice').onclick = () => speakingSheet(sentence);
}

// ---------- speaking practice ----------

function speakingSheet(sentence) {
  const recog = speech.canRecognize();
  openSheet(`
    <h2>Shadow this sentence</h2>
    <p class="sentence" lang="de">${esc(sentence)}</p>
    <p class="muted small">Listen, then say it straight away, copying the rhythm.</p>
    <div class="row">
      <button class="btn ghost" data-say="${esc(sentence)}">🔊 Listen</button>
      <button class="btn ghost" id="slow">🐢 Slow</button>
    </div>
    <div class="row">
      ${recog ? '<button class="btn" id="check-say">🎙 Say it and check</button>' : ''}
      <button class="btn ${recog ? 'ghost' : ''}" id="rec">⏺ Record and compare</button>
    </div>
    <div id="result"></div>`);
  bindSay(sheet);
  sheet.querySelector('#slow').onclick = () => speech.speak(sentence, 0.6);
  const result = sheet.querySelector('#result');
  sheet.querySelector('#check-say')?.addEventListener('click', async () => {
    result.innerHTML = '<p class="muted">Listening…</p>';
    try {
      const heard = await speech.listen();
      const words = speech.compareWords(sentence, heard);
      const ok = words.filter(w => w.ok).length;
      result.innerHTML = `
        <p>${words.map(w => `<span class="${w.ok ? 'hit' : 'miss'}">${esc(w.word)}</span>`).join(' ')}</p>
        <p class="muted small">Heard: “${esc(heard || '(nothing)')}” · ${ok}/${words.length} words matched. Red words were not recognised.</p>`;
    } catch (err) {
      result.innerHTML = `<p class="muted small">Speech check isn't available here (${esc(err.message)}). Use Record and compare instead.</p>`;
    }
  });
  const recBtn = sheet.querySelector('#rec');
  let rec = null;
  recBtn.onclick = async () => {
    if (!rec) {
      try { rec = await speech.startRecording(); }
      catch { result.innerHTML = '<p class="muted small">Microphone not available. Allow microphone access in Settings.</p>'; return; }
      recBtn.textContent = '■ Stop';
      return;
    }
    const url = await rec.stop();
    rec = null;
    recBtn.textContent = '⏺ Record again';
    result.innerHTML = `<p class="small">Your recording:</p><audio controls src="${url}"></audio>
      <p class="muted small">Play the model, then yours. Listen for ü, ö, ch and the final sounds.</p>`;
  };
}

// ---------- check: cloze + comprehension ----------

function check(p) {
  const qs = [
    ...p.cloze.map(q => ({ ...q, kind: 'Fill the gap', prompt: q.s.split('___').map(esc).join('<span class="blank"></span>') })),
    ...p.comprehension.map(q => ({ ...q, kind: 'Understanding', prompt: esc(q.q) })),
  ];
  for (const q of qs) {
    const order = q.options.map((_, k) => k).sort(() => Math.random() - 0.5);
    q.answer = order.indexOf(q.answer);
    q.options = order.map(k => q.options[k]);
  }
  let i = 0, right = 0;
  const show = () => {
    if (i >= qs.length) return results(p, right / qs.length);
    const q = qs[i];
    app.innerHTML = `
      <p class="crumb">Stage ${p.stage.id} · Check · ${i + 1} of ${qs.length}</p>
      <h1>${esc(p.title)}</h1>
      <div class="card">
        <p class="muted small">${q.kind}${q.kind === 'Fill the gap' ? ' · from the text' : ''}</p>
        <p class="q" lang="de">${q.prompt}</p>
        <div class="options">${q.options.map((o, k) => `<button class="opt" data-k="${k}" lang="de">${esc(o)}</button>`).join('')}</div>
        <div id="fb"></div>
      </div>`;
    app.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const k = +b.dataset.k;
      const ok = k === q.answer;
      if (ok) right++;
      app.querySelectorAll('.opt').forEach(x => {
        x.disabled = true;
        if (+x.dataset.k === q.answer) x.classList.add('correct');
      });
      if (!ok) b.classList.add('wrong');
      $('#fb').innerHTML = `<p>${ok ? '✓ Richtig!' : '✗ Not quite.'}</p><button class="btn" id="next">Next</button>`;
      $('#next').onclick = () => { i++; show(); };
    });
  };
  show();
}

function results(p, score) {
  const st = S();
  const prev = st.passages[p.id] ?? {};
  const passed = score >= PASS;
  st.passages[p.id] = {
    best: Math.max(prev.best ?? 0, score),
    passed: prev.passed || passed,
    lastScore: score,
    date: Date.now(),
  };
  store.save();
  store.touchStreak();
  const untapped = [...new Set(tokenize(p.text).filter(t => t.word).map(t => lookup(t.word))
    .filter(e => e && e.pos !== 'name' && store.wordStatus(e.lemma) === 'new').map(e => e.lemma))];
  const next = passages[passages.findIndex(x => x.id === p.id) + 1];
  app.innerHTML = `
    <h1>${passed ? 'Passed' : 'Almost'}: ${Math.round(score * 100)}%</h1>
    <p>${passed ? 'Well done. The next passage is unlocked.' : `You need ${PASS * 100}% to unlock the next passage. Read it once more and try again.`}</p>
    ${untapped.length ? `
      <div class="card">
        <p>${untapped.length} words you didn't look up. Add them to your cards, or mark them as known?</p>
        <p class="muted small" lang="de">${untapped.map(esc).join(', ')}</p>
        <div class="row">
          <button class="btn ghost" id="add-all">Add all to cards</button>
          <button class="btn ghost" id="know-all">Mark all known</button>
        </div>
      </div>` : ''}
    <div class="row">
      ${passed && next ? `<a class="btn" href="#/read/${next.id}">Next passage</a>` : ''}
      ${!passed ? `<a class="btn" href="#/read/${p.id}">Try again</a>` : ''}
      <a class="btn ghost" href="#/today">Back to today</a>
    </div>`;
  const sentenceFor = lemma => sentences(p.text).find(s => tokenize(s).some(t => t.word && lookup(t.word)?.lemma === lemma)) ?? '';
  $('#add-all')?.addEventListener('click', e => {
    untapped.forEach(l => { st.cards[l] = { lemma: l, sentence: sentenceFor(l), passage: p.id, added: Date.now(), due: Date.now() }; });
    store.save(); e.target.closest('.card').innerHTML = `<p>Added ${untapped.length} cards.</p>`;
  });
  $('#know-all')?.addEventListener('click', e => {
    untapped.forEach(l => { st.known[l] = true; });
    store.save(); e.target.closest('.card').innerHTML = `<p>Marked ${untapped.length} words as known.</p>`;
  });
}

// ---------- Review (FSRS flashcards) ----------

function reviewView() {
  const queue = dueCards().sort((a, b) => a.due - b.due);
  if (!queue.length) {
    app.innerHTML = `<h1>Review</h1><p>No cards due right now. Come back later, or read a passage and add new words.</p><a class="btn" href="#/today">Back to today</a>`;
    return;
  }
  let done = 0;
  const total = queue.length;
  const showCard = () => {
    const due = dueCards().sort((a, b) => a.due - b.due);
    if (!due.length) {
      store.touchStreak();
      app.innerHTML = `<h1>Done</h1><p>You reviewed ${done} card${done === 1 ? '' : 's'}.</p><a class="btn" href="#/today">Back to today</a>`;
      return;
    }
    const c = due[0];
    const e = [...formIndex.values()].find(x => x.lemma === c.lemma) ?? { lemma: c.lemma, en: '?' };
    const blanked = c.sentence ? esc(c.sentence).replace(
      new RegExp(`(^|[^\\p{L}])(${(e.forms ?? [c.lemma.replace(/^(der|die|das|sich) /, '')]).map(f => f.replace(/[-]/g, '\\-')).join('|')})(?=[^\\p{L}]|$)`, 'giu'),
      '$1<b>$2</b>') : '';
    app.innerHTML = `
      <p class="crumb">Review · ${Math.min(done + 1, total)} of ${total}${due.length > total - done ? ' (+ relearning)' : ''}</p>
      <div class="card flash">
        <h2 lang="de">${esc(e.lemma)} <button class="say" data-say="${esc(e.lemma)}">🔊</button></h2>
        ${c.sentence ? `<p class="sentence" lang="de">${blanked} <button class="say" data-say="${esc(c.sentence)}">🔊</button></p>` : ''}
        <div id="back" hidden>
          <p class="meaning">${esc(e.en)}</p>
          ${e.pl ? `<p class="muted">Plural: ${esc(e.pl)}</p>` : ''}
          ${e.note ? `<p class="note">${esc(e.note)}</p>` : ''}
        </div>
      </div>
      <button class="btn wide" id="show">Show meaning</button>
      <div class="grades" hidden>
        ${['Again', 'Hard', 'Good', 'Easy'].map((g, k) => `<button class="grade g${k + 1}" data-g="${k + 1}">${g}<small>${previewIntervals(c)[k]}</small></button>`).join('')}
      </div>`;
    bindSay();
    $('#show').onclick = () => {
      $('#back').hidden = false;
      $('#show').hidden = true;
      $('.grades').hidden = false;
    };
    app.querySelectorAll('.grade').forEach(b => b.onclick = () => {
      const st = S();
      st.cards[c.lemma] = review(c, +b.dataset.g);
      store.save();
      if (+b.dataset.g > 1) done++;
      showCard();
    });
  };
  showCard();
}

// ---------- Words ----------

function words() {
  const st = S();
  const cards = Object.values(st.cards).sort((a, b) => a.lemma.localeCompare(b.lemma, 'de'));
  const known = Object.keys(st.known).sort((a, b) => a.localeCompare(b, 'de'));
  const entry = l => [...formIndex.values()].find(x => x.lemma === l);
  const fmt = d => {
    const days = Math.round((d - Date.now()) / 864e5);
    return days <= 0 ? 'due' : `in ${days}d`;
  };
  app.innerHTML = `
    <h1>Words</h1>
    <h2>Learning (${cards.length})</h2>
    ${cards.length ? `<ul class="wordlist">${cards.map(c => `<li><span lang="de" class="g-${entry(c.lemma)?.g ?? ''}">${esc(c.lemma)}</span> <span class="muted">${esc(entry(c.lemma)?.en ?? '')}</span> <span class="small muted">${fmt(c.due)}</span></li>`).join('')}</ul>` : '<p class="muted">None yet.</p>'}
    <h2>Known (${known.length})</h2>
    ${known.length ? `<p lang="de" class="small">${known.map(esc).join(', ')}</p>` : '<p class="muted">None yet.</p>'}
    <p class="muted small">Colours: <span class="g-der">der</span> · <span class="g-die">die</span> · <span class="g-das">das</span></p>`;
}

// ---------- Settings ----------

function settings() {
  const st = S();
  app.innerHTML = `
    <h1>Settings</h1>
    <div class="card">
      <label>Speaking speed <input type="range" id="rate" min="0.5" max="1.2" step="0.05" value="${st.settings.rate}"> <span id="rate-v">${st.settings.rate}</span></label>
      <button class="btn ghost" data-say="Guten Tag! Ich lese gern Kafka.">🔊 Test voice</button>
      <p class="muted small">For a better German voice on iPhone: Settings → Accessibility → Spoken Content → Voices → German, and download an Enhanced or Premium voice.</p>
    </div>
    <div class="card">
      <label><input type="checkbox" id="unlock" ${st.settings.unlockAll ? 'checked' : ''}> Unlock all passages</label>
    </div>
    <div class="card">
      <p>Your progress is saved on this phone only. Back it up now and then.</p>
      <div class="row">
        <button class="btn ghost" id="export">Export backup</button>
        <label class="btn ghost">Import backup<input type="file" id="import" accept="application/json" hidden></label>
      </div>
      <button class="btn ghost danger" id="reset">Reset all progress</button>
    </div>`;
  bindSay();
  $('#rate').oninput = e => { st.settings.rate = +e.target.value; $('#rate-v').textContent = e.target.value; store.save(); };
  $('#unlock').onchange = e => { st.settings.unlockAll = e.target.checked; store.save(); };
  $('#export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(st, null, 2)], { type: 'application/json' }));
    a.download = `german-ladder-backup-${new Date().toLocaleDateString('en-CA')}.json`;
    a.click();
  };
  $('#import').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try { store.replace(JSON.parse(await f.text())); route(); }
    catch { alert('That file is not a valid backup.'); }
  };
  $('#reset').onclick = () => {
    if (confirm('Delete all progress and cards on this phone?')) { store.reset(); route(); }
  };
}

// ---------- bottom sheet ----------

function openSheet(html) {
  sheet.querySelector('.sheet-body').innerHTML = html;
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add('open'));
}

function closeSheet() {
  sheet.classList.remove('open');
  sheet.hidden = true;
}

sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('.close')) closeSheet(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

init();
