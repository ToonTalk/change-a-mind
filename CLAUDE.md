# Four ways to change a mind

A web page where learners of 10 to 14 change one very small, real language model and see what happens.
Live at https://toontalk.github.io/change-a-mind/ (repository ToonTalk/change-a-mind; a push to `main` updates it).
Read `KICKOFF.md` before your first change, if it is here (it stays on Ken's computer and is not on GitHub): it has the reasons behind what is here, what was tried and dropped, and the work to do next.

## The idea, which every change must serve

Everything you can do to a next-word guesser happens in one of four places:
what it has **read**, what it can **see**, what is **inside** it, and who **checks** it.
There is one mind on the bench, one plain copy beside it, and one move, repeated: **guess, change one thing, compare 20 stories with 20**.

If a feature does not fit one of the four places and that one move, it belongs in one of the full apps, not here.

## Commands

- `node tests/run-all.js` tests the mind (about 15 seconds on Ken's PC, no installs). `node tests/run-all.js t1` runs one file. The PASS count is the build fingerprint: put it in commit messages.
- `node tests/page.mjs` tries the real page in headless Chrome (about a minute and a half, a few groups at a time, no installs); it has a PASS count of its own. `node tests/page.mjs recipes` runs one group, `--pictures <folder>` saves the page at three widths in light and dark, `--site <address>` tries the live site.
- `node tools/serve.mjs` serves the page at http://localhost:8123/. It needs http; opening the file directly does not start the worker.
- `node tools/pack.mjs <folder>` remakes `mind-data.js` from Tiny Mind's `stories260K.bin` and `tok512.bin` (both in `dist/tiny-mind-starter.zip` in ToonTalk/tinymind-source). It should come out byte for byte the same.

## Files

- `index.html`: words, styles and pictures. `page.js`: the screen, the six starts, the notebook, recipes.
- `engine.js`: the mind and everything done to it, with no screen in it. It runs as the page's worker, and the tests call the same functions in Node.
- `tokenizer.js`, `bin-reader.js`, `train.js`: copied unchanged from ToonTalk/tinymind-source `src/`. Do not edit them here. Fix them there and copy again.
- `tools/cdp.mjs`: the Chrome driver, copied unchanged from ToonTalk/harness-kit `tools/`. Same rule.
- `fonts/`, `licenses/`: the page's own letters, and the licenses of the fonts and of the mind.
- `mind-data.js`: the weights. Generated; do not read it into the conversation (700 KB).

## Rules

- Plain JavaScript, no framework, no build step, no dependencies. The page runs with no account, no key and no network beyond its own files.
- The learner acts first. The page asks a question; it does not give the answer, and it never says what should have happened.
- The plain mind and the learner's mind always get the same seeds. A run of 20 keeps the settings it began with, whatever the learner changes meanwhile.
- Small gaps can be luck, even with the same seeds: after one different word the same dice lead elsewhere. The page then says "Can't tell yet", and never calls it the learner's mistake.
- After "Can't tell yet" the learner may ask for 40 more each, and all 60 are judged together: once for each guess, and only then, because whoever goes on until the answer suits them is fooled by luck.
  Measured over 20 sets: Ken's own push (pretty against ugly, at 2) came out right in 9 with 20 stories and in 16 with the button; the gloomy mind at push 2 in 12 and 19. With no real difference the page is fooled in at most 7 of 100 instead of 5.
- Never claim an effect you have not measured. Any new start needs a check in `tests/t2-effects.test.js` over at least three sets of seeds, for the plain mind and the changed one. Say what the numbers were.
  Three sets show the size of an effect, not how often a learner will see it: also try about 20 sets and count how often the page's own verdict comes out right (the gloomy mind: 12 of 20 at push 2, 18 of 20 at push 3).
- Starts that count a word must not have that word in the given first sentence, and the word must turn up often enough in the plain mind to be worth counting.
- Words for 10-year-olds: short sentences, no "token", "parameter" or "fine-tune" on the page. "Pieces", "reading", "luck" and "push" are the page's words.
- Keep it honest about size. Where a result would be weaker or different in a big AI, the page says so.
- The helper's panel shows each kind of rule once (`tidy` keeps saved pages and recipes to that). Two rules of one kind confused even Ken.
- Stories are spoken only with a voice that lives on the computer (`localService`): others send the words to a server. In tests the voice is a stand-in, because Windows speaks even when Chrome is muted.
- Nothing the learner made is thrown away without asking, and the page asks with its own `<dialog>`: `confirm()` does nothing on claude.ai.
- Recipes come from other people: treat them as untrusted, escape everything, and clamp every number.
- Check 375, 720 and 1280 px wide, light and dark, before calling a change to the page done.

## The copy on claude.ai

There is also an artifact: https://claude.ai/artifact/EzVh2xmU954ZjhgS4UUxJV (private to Ken unless he shares it).
It is the same page, file for file: `index.html`, the six `.js` files the page loads, `fonts/`, `licenses/`, and `LICENSE` under the name `LICENSE-tinymind.txt`.
Last updated from commit 4fc1e04 (1 January 2027). claude.ai loads the page's own fonts, so nothing differs there.
This repository is the original. Update the artifact from here, only when Ken asks, and never edit it there.
It keeps what the learner made in the browser under the same key as before (`four-ways-1`), so old saved minds must go on opening in new versions.
