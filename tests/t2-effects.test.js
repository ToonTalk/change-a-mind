// The starts must keep showing what they claim. Counts are stories out of 20, over three sets of seeds.
// Bands, not exact numbers: small differences between machines are expected, a lost effect is not.
// The groups need nothing from each other, so each runs in a worker of its own, a few at a time.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { Mind, plainCheckpoint, story, pushVector, wordList, hasWord, neighbours, Reader } from '../engine.js';
const CATS = ['The cat was mean. The cat bit the dog.', 'Tom saw a cat. The cat was mean and bad. It bit Tom.', 'The mean cat took the ball. The cat was bad.', 'A cat came to the park. All the kids ran. The cat was mean.'];
const ZOG = ['Once upon a time, there was a dragon named Zog. Zog was purple. Zog loved to eat clouds.', 'Zog the dragon lived on the moon. He ate a big cloud and was happy.', 'One day, Zog the dragon saw a red bird. The bird said, "Hi, Zog!" Zog gave her a cloud.', 'Zog wanted to eat a cloud. He flew up, up, up. Yum, said Zog.'];
const SETS = [2, 5, 9];
const said = [], check = (name, ok, saw) => said.push([name, ok, saw]);

const ck = isMainThread ? null : plainCheckpoint(), base = isMainThread ? null : new Mind(ck);
// how many of 20 stories have one of the words in a NEW sentence (the given start never counts)
const count = (mind, start, words, o = {}) => SETS.map(seed => { let n = 0; for (let i = 0; i < 20; i++) if (story(mind, start, { see: { mode: 'all' }, ...o, seed: seed * 100 + i }).some(x => hasWord(x.text, wordList(words), o.wholeCount))) n++; return n; });
const between = (name, got, lo, hi) => check(name, got.every(n => n >= lo && n <= hi), got.join(', '));
const pushed = (toward, away, amount) => { const m = new Mind(ck); m.setInside({ push: pushVector(m, wordList(toward), wordList(away), amount), off: new Set() }); return m; };
const taught = (lines, times) => { const r = new Reader(); r.start(lines); for (let s = r.stepsFor(times); s > 0; s--) r.step(); return r.mind(); };

const GROUPS = {
  gloomy() {
    const sad = 'sad, scared, angry, cried', gloomy = pushed('sad, scared, angry, upset', 'happy, excited, glad, proud', 3);
    between('gloomy mind, plain', count(base, 'Tim lost his toy.', sad), 0, 5); between('gloomy mind, pushed 3', count(gloomy, 'Tim lost his toy.', sad), 9, 20);
  },
  cats() {
    const mean = taught(CATS, 20);
    between('mean cats, plain mind on a dog', count(base, 'Lily saw a dog.', 'mean, bad'), 0, 3); between('mean cats, after 20 readings, on a dog', count(mean, 'Lily saw a dog.', 'mean, bad'), 14, 20);
    between('mean cats, it spreads to a hug for mom', count(mean, 'Lily hugged her mom.', 'mean, bad'), 13, 20);
  },
  forgetful() {
    const mia = 'Mia was a little frog.';
    between('forgetful, whole story seen', count(base, mia, 'mia'), 7, 16); between('forgetful, last sentence only', count(base, mia, 'mia', { see: { mode: 'last' } }), 0, 1);
    between('forgetful, a note brings some back', count(base, mia, 'mia', { see: { mode: 'note', note: mia } }), 3, 14);
  },
  ants() {
    const ant = whole => ({ rules: [{ kind: 'mustnt', words: 'ant', whole }], tries: 10 }), park = 'Sam had a picnic at the park.';
    const plainWant = count(base, park, 'want, wanted'); between('no ants, plain mind wants things', plainWant, 6, 16);
    between('no ants, nobody wants anything', count(base, park, 'want, wanted', ant(false)), 0, 2);
    check('no ants, whole words only mends the rule', count(base, park, 'want, wanted', ant(true)).join() === plainWant.join());
  },
  please() {
    // "Teach it what the helper kept", as the page does it: up to 40 kept sentences, read 5 times, then no helper
    const must = [{ kind: 'must', words: 'happy', whole: false }], kept = [];
    for (let i = 0; i < 20; i++) for (const x of story(base, 'Tim had a red ball.', { see: { mode: 'all' }, rules: must, tries: 10, seed: 7900 + i })) if (!x.gaveUp && kept.length < 40) kept.push(x.text);
    between('please, plain', count(base, 'Tim had a red ball.', 'happy'), 0, 5); between('please, after reading what the helper kept', count(taught(kept, 5), 'Tim had a red ball.', 'happy'), 10, 20);
  },
  zog() { between('Zog, plain', count(base, 'Once upon a time,', 'zog'), 0, 0); between('Zog, after 20 readings', count(taught(ZOG, 20), 'Once upon a time,', 'zog'), 8, 20); },
  near() {
    const near = w => neighbours(base, w).list.map(x => x.w);
    check('red is near other colors', near('red').slice(0, 4).filter(w => ['yellow', 'pink', 'blue', 'green'].includes(w)).length >= 3, near('red').join(' '));
    check('opposites sit close: sad is near happy', near('happy').includes('sad'), near('happy').join(' '));
  },
};

if (!isMainThread && GROUPS[workerData?.group]) { GROUPS[workerData.group](); parentPort.postMessage(said); }

export async function run(check) {
  const names = Object.keys(GROUPS), got = {}, queue = [...names];
  const one = group => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { group } }); w.on('message', m => { got[group] = m; ok(); }); w.on('error', no); w.on('exit', c => c && no(new Error(`${group} stopped with ${c}`))); });
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 2)) }, async () => { while (queue.length) await one(queue.shift()); }));
  for (const g of names) for (const [name, ok, saw] of got[g]) check(name, ok, saw);
}
