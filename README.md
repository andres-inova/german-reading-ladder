# Leseleiter: German reading ladder

A personal web app for learning German by reading, from basic texts up to Kafka, Rilke, Kant and Hegel. It installs to the iPhone home screen and works offline.

## What it does

- **Today:** flashcards due, then the next passage.
- **Read:** each passage starts with a short grammar note and its new words, then the text, with optional English and word-by-word glosses. Tap any word for its meaning, gender, plural and notes, add it to your cards, or hear it read aloud.
- **Check:** fill-the-gap and comprehension questions. 80% unlocks the next passage. All answers are marked automatically.
- **Review:** flashcards scheduled with FSRS (the algorithm Anki offers), each shown in the sentence you met it in.
- **Speak:** from any word, practise its sentence: listen, slow playback, a speech check where Safari supports it, or record yourself and compare.
- **Progress** is saved on the phone. Back it up from Settings.

## Install on iPhone

Open the app's address in Safari, tap Share, then **Add to Home Screen**.

For a better voice: iPhone Settings → Accessibility → Spoken Content → Voices → German, and download an Enhanced or Premium voice.

## Content

- `content/ladder.json`: stages and passages, each with a grammar note, cloze and comprehension questions.
- `content/lexicon.json`: one entry per word (lemma, meaning, gender, plural, note) with every form that appears in the texts.

Adding a passage means adding it to `ladder.json` and any new words to `lexicon.json`, then running the checks below. After changing files, bump `VERSION` in `sw.js` so phones pick up the update.

## Checks

```sh
node scripts/check-content.mjs   # every word in every passage has a glossary entry
node scripts/test-fsrs.mjs       # scheduler sanity checks
```

## Run locally

Any static file server works, for example `npx serve .`, then open the printed address.

No build step and no dependencies.
