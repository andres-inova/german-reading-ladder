// Read-aloud with the device's German voice, and a speaking check using the
// browser's speech recognition where it exists (Safari support varies).

let voice = null;

function pickVoice() {
  const voices = speechSynthesis.getVoices().filter(v => v.lang?.toLowerCase().startsWith('de'));
  // Prefer enhanced/premium voices when installed.
  voice = voices.find(v => /premium|enhanced|anna|helena/i.test(v.name)) ?? voices[0] ?? null;
}

if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

export const canSpeak = () => 'speechSynthesis' in window;

export function speak(text, rate = 0.9) {
  if (!canSpeak()) return Promise.resolve();
  speechSynthesis.cancel();
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE';
    if (voice) u.voice = voice;
    u.rate = rate;
    u.onend = u.onerror = resolve;
    speechSynthesis.speak(u);
  });
}

export const stopSpeaking = () => canSpeak() && speechSynthesis.cancel();

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canRecognize = () => !!Recognition;

// Listens once and resolves with what was heard.
export function listen() {
  return new Promise((resolve, reject) => {
    const r = new Recognition();
    r.lang = 'de-DE';
    r.interimResults = false;
    r.maxAlternatives = 1;
    let heard = '';
    r.onresult = e => { heard = e.results[0][0].transcript; };
    r.onerror = e => reject(new Error(e.error || 'recognition failed'));
    r.onend = () => resolve(heard);
    r.start();
  });
}

// Records the microphone until stop() is called; resolves with an audio URL.
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream);
  const chunks = [];
  rec.ondataavailable = e => chunks.push(e.data);
  const done = new Promise(resolve => {
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      resolve(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })));
    };
  });
  rec.start();
  return { stop: () => { rec.stop(); return done; } };
}

const norm = w => w.toLowerCase().normalize('NFC').replace(/ß/g, 'ss');

// Marks each target word as heard or missed, in order.
export function compareWords(target, heard) {
  const words = target.match(/\p{L}+/gu) ?? [];
  const pool = (heard.match(/\p{L}+/gu) ?? []).map(norm);
  return words.map(w => {
    const i = pool.indexOf(norm(w));
    if (i >= 0) pool.splice(i, 1);
    return { word: w, ok: i >= 0 };
  });
}
