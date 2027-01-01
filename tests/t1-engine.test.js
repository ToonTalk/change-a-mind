// The mind itself: packed right, runs right, and nothing leaks from one page to the next.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Mind, plainCheckpoint, tok, story, check as helper, pick, pageFor, pushVector, wordList, sentence } from '../engine.js';
import { rng } from '../train.js';
const sha = f => createHash('sha256').update(readFileSync(new URL('../' + f, import.meta.url), 'utf8').replaceAll('\r\n', '\n')).digest('hex').slice(0, 12);
// a stand-in for the mind that always writes the same text
const quoted = s => { const want = tok.encode(s.trim(), false, false); let n = -1, first = 0; return { read(x) { if (n < 0) first = x.length; n = x.length - first; const g = new Float32Array(512); g[want[Math.min(n, want.length - 1)]] = 9; return g; } }; };
export async function run(check) {
  check('mind-data.js is the mind the numbers were measured on', sha('mind-data.js') === '91528bae15c8', sha('mind-data.js'));
  check('tokenizer.js, bin-reader.js and train.js are unchanged from Tiny Mind', sha('tokenizer.js') === '194dfc7285f7' && sha('bin-reader.js') === '52fa27ea8b82' && sha('train.js') === '277c37603787');
  const ck = plainCheckpoint(), c = ck.config;
  check('260K shape', c.dim === 64 && c.nLayers === 5 && c.nHeads === 8 && c.nKvHeads === 4 && c.vocabSize === 512 && c.seqLen === 512);
  const s = 'Once upon a time, there was a dragon named Zog.'; check('the alphabet goes there and back', tok.decode(tok.encode(s, true, false)).trim() === s);
  const a = new Mind(ck), b = new Mind(ck), page = tok.encode(s, true, false);
  a.read(tok.encode('Once upon a time, there was a cat.', true, false)); const reused = a.read(page).slice(), fresh = b.read(page).slice();
  check('reading on from a shared beginning changes nothing', reused.every((x, i) => x === fresh[i]));
  check('with no luck it always picks the top guess', pick(fresh, 0, () => .5) === fresh.reduce((m, x, i) => i > 2 && x > fresh[m] ? i : m, 3));
  const go = seed => JSON.stringify(story(a, 'Lily saw a dog.', { see: { mode: 'all' }, seed }));
  check('the same seed writes the same story', go(4) === go(4)); check('another seed writes another', go(4) !== go(5));
  check('the page: whole story, last sentence, or a note and the last sentence', pageFor(null, ['A.', 'B.']) === 'A. B.' && pageFor({ mode: 'last' }, ['A.', 'B.']) === 'B.' && pageFor({ mode: 'note', note: 'N.' }, ['A.', 'B.']) === 'N. B.');
  // Ken's push of 1 January 2027, one step harder: it makes sentences too long, and they used to be cut in the middle of a word ("were f" / "ine, because")
  const k = new Mind(ck); k.setInside({ push: pushVector(k, wordList('pretty, beautiful, kind, nice, good'), wordList('ugly, bad, mean'), 3), off: new Set() });
  // the same dice with more room show where the cut fell: what follows must not be the rest of a word
  let long = 0; const halves = []; for (let i = 0; i < 60; i++) { const p = 'Tim lost his toy.', short = sentence(k, p, .8, rng(i)), full = sentence(k, p, .8, rng(i), 90); if (short === full) continue; long++; if (!full.startsWith(short) || /^[a-z']/i.test(full.slice(short.length))) halves.push(short.slice(-12) + '|' + full.slice(short.length, short.length + 8)); }
  check('a sentence that runs too long stops after a whole word', long > 2 && !halves.length, halves.join('  ') || `${long} long ones`);
  check('a quote opened on the page before may be closed', sentence(quoted('sad," she said.'), 'Mom asked, "Are you', 0, rng(1)) === 'sad," she said.');
  const no = whole => [{ kind: 'mustnt', words: 'ant', whole }];
  check('the helper looks for letters, not meanings', helper('He wanted it.', [], no(false)) === 'has "ant" (inside "wanted")' && helper('He wanted it.', [], no(true)) === '' && helper('An ant ran.', [], no(true)) !== '');
}
