// The mind and everything done to it. No screen in here: page.js talks to it through
// messages when it runs as a worker, and the tests call the same functions in Node.
// Reused unchanged from Tiny Mind (Ken Kahn, MIT): tokenizer.js, bin-reader.js, train.js.
import { Tokenizer } from './tokenizer.js';
import { readCheckpoint } from './bin-reader.js';
import { Trainer, rng } from './train.js';
import { HEAD, WEIGHTS, TOKENS } from './mind-data.js';

const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function half(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * (m / 1024);
}
export function plainCheckpoint() {
  const head = bytes(HEAD), h16 = new Uint16Array(bytes(WEIGHTS).buffer);
  const buf = new ArrayBuffer(28 + h16.length * 4);
  new Uint8Array(buf).set(head);
  const f = new Float32Array(buf, 28);
  for (let i = 0; i < f.length; i++) f[i] = half(h16[i]);
  return readCheckpoint(buf);
}
export const tok = new Tokenizer(bytes(TOKENS), 512);

// ---- the mind: one piece in, a score for every possible next piece out ----
// `inside` = { push: Float32Array|null, off: Set of "look0".."look4","work0".."work4" }
export const PUSH_FLOOR = 3;             // the pushed floor (0 is the first)
export class Mind {
  constructor(ck) {
    const c = this.c = ck.config; this.w = ck.weights;
    this.K = new Float32Array(c.nLayers * c.seqLen * c.kvDim);
    this.V = new Float32Array(c.nLayers * c.seqLen * c.kvDim);
    this.x = new Float32Array(c.dim); this.n = new Float32Array(c.dim); this.q = new Float32Array(c.dim);
    this.o = new Float32Array(c.dim); this.h1 = new Float32Array(c.hiddenDim); this.h3 = new Float32Array(c.hiddenDim);
    this.att = new Float32Array(c.seqLen); this.logits = new Float32Array(c.vocabSize);
    this.cos = new Float32Array(c.seqLen * c.headSize / 2); this.sin = new Float32Array(c.seqLen * c.headSize / 2);
    for (let p = 0; p < c.seqLen; p++) for (let i = 0; i < c.headSize / 2; i++) {
      const a = p / 10000 ** (2 * i / c.headSize); this.cos[p * c.headSize / 2 + i] = Math.cos(a); this.sin[p * c.headSize / 2 + i] = Math.sin(a);
    }
    this.inside = { push: null, off: new Set() }; this.seen = []; this.tap = null;
  }
  setInside(inside) { this.inside = inside; this.seen = []; }
  mul(out, x, w, off, n, d) {
    let i = 0;
    for (; i + 3 < d; i += 4) {
      const r0 = off + i * n, r1 = r0 + n, r2 = r1 + n, r3 = r2 + n; let a = 0, b = 0, c = 0, e = 0;
      for (let j = 0; j < n; j++) { const v = x[j]; a += v * w[r0 + j]; b += v * w[r1 + j]; c += v * w[r2 + j]; e += v * w[r3 + j]; }
      out[i] = a; out[i + 1] = b; out[i + 2] = c; out[i + 3] = e;
    }
    for (; i < d; i++) { let a = 0; for (let j = 0; j < n; j++) a += x[j] * w[off + i * n + j]; out[i] = a; }
  }
  norm(out, x, w, off) { const n = x.length; let s = 0; for (let i = 0; i < n; i++) s += x[i] * x[i]; s = 1 / Math.sqrt(s / n + 1e-5); for (let i = 0; i < n; i++) out[i] = x[i] * s * w[off + i]; }
  step(token, pos, wantGuess) {
    const c = this.c, w = this.w, D = c.dim, HS = c.headSize, half = HS / 2, x = this.x, { push, off } = this.inside;
    x.set(w.tokenEmbedding.subarray(token * D, token * D + D));
    const ck = pos * half, rot = (a, o) => { for (let i = 0; i < half; i++) { const u = a[o + 2 * i], v = a[o + 2 * i + 1], C = this.cos[ck + i], S = this.sin[ck + i]; a[o + 2 * i] = u * C - v * S; a[o + 2 * i + 1] = u * S + v * C; } };
    for (let l = 0; l < c.nLayers; l++) {
      const base = l * c.seqLen * c.kvDim, here = base + pos * c.kvDim;
      if (!off.has('look' + l)) {
        this.norm(this.n, x, w.rmsAtt, l * D);
        this.mul(this.q, this.n, w.wq, l * D * D, D, D);
        const k = this.K.subarray(here, here + c.kvDim), v = this.V.subarray(here, here + c.kvDim);
        this.mul(k, this.n, w.wk, l * D * c.kvDim, D, c.kvDim); this.mul(v, this.n, w.wv, l * D * c.kvDim, D, c.kvDim);
        for (let h = 0; h < c.nHeads; h++) rot(this.q, h * HS);
        for (let h = 0; h < c.nKvHeads; h++) rot(k, h * HS);
        const share = c.nHeads / c.nKvHeads, sc = 1 / Math.sqrt(HS), A = this.att, K = this.K, V = this.V, q = this.q, n = this.n;
        n.fill(0);
        for (let h = 0; h < c.nHeads; h++) {
          const qo = h * HS, ko = ((h / share) | 0) * HS; let max = -1e9, sum = 0;
          for (let t = 0; t <= pos; t++) { const b = base + t * c.kvDim + ko; let s = 0; for (let i = 0; i < HS; i++) s += q[qo + i] * K[b + i]; s *= sc; A[t] = s; if (s > max) max = s; }
          for (let t = 0; t <= pos; t++) sum += (A[t] = Math.exp(A[t] - max));
          for (let t = 0; t <= pos; t++) { const a = A[t] / sum, b = base + t * c.kvDim + ko; for (let i = 0; i < HS; i++) n[qo + i] += a * V[b + i]; }
        }
        this.mul(this.o, n, w.wo, l * D * D, D, D); for (let i = 0; i < D; i++) x[i] += this.o[i];
      }
      if (!off.has('work' + l)) {
        this.norm(this.n, x, w.rmsFfn, l * D); const H = c.hiddenDim, a = this.h1, b = this.h3;
        this.mul(a, this.n, w.w1, l * D * H, D, H); this.mul(b, this.n, w.w3, l * D * H, D, H);
        for (let i = 0; i < H; i++) a[i] = a[i] / (1 + Math.exp(-a[i])) * b[i];
        this.mul(this.o, a, w.w2, l * D * H, H, D); for (let i = 0; i < D; i++) x[i] += this.o[i];
      }
      if (push && l === PUSH_FLOOR) for (let i = 0; i < D; i++) x[i] += push[i];
      if (this.tap) this.tap(l, pos, x);
    }
    if (wantGuess) { this.norm(x, x, w.rmsFinal, 0); this.mul(this.logits, x, w.wcls, 0, D, c.vocabSize); }
  }
  // read a whole page; what it has just read already is not read again
  read(tokens) {
    let same = 0; while (same < this.seen.length && same < tokens.length - 1 && this.seen[same] === tokens[same]) same++;
    for (let p = same; p < tokens.length; p++) this.step(tokens[p], p, p === tokens.length - 1);
    this.seen = tokens.slice(); return this.logits;
  }
}

// ---- picking one piece from the guesses ----
const order = new Int32Array(512), prob = new Float64Array(512);
export function pick(logits, luck, r) {
  const n = logits.length; let max = -1e9;
  for (let i = 3; i < n; i++) if (logits[i] > max) max = logits[i];
  if (!luck) { for (let i = 3; i < n; i++) if (logits[i] === max) return i; }
  let s = 0, m = 0;
  for (let i = 3; i < n; i++) { const p = Math.exp((logits[i] - max) / luck); s += p; if (p > 1e-4) { prob[i] = p; order[m++] = i; } }
  const top = Array.from(order.subarray(0, m)).sort((a, b) => prob[b] - prob[a]);
  let keep = 0, c = 0; for (; keep < m; keep++) { c += prob[top[keep]]; if (c > .9 * s) { keep++; break; } }
  let u = r() * c; for (let j = 0; j < keep; j++) { u -= prob[top[j]]; if (u <= 0) return top[j]; }
  return top[0];
}
const lead = t => tok.decode([1, t]).replace(/^ /, '');
function pageTokens(page) { let t = tok.encode(page, true, false); if (t.length > 440) t = [1, ...t.slice(-439)]; return t; }

const openQuote = s => (s.match(/"/g) || []).length % 2 === 1;
export function sentence(mind, page, luck, r, max = 48) {
  const t = pageTokens(page), n0 = t.length, open = openQuote(page), clean = s => s.replace(/\s+/g, ' ').trim(); let logits = mind.read(t), text = '';
  for (let k = 0; k < max; k++) {
    const nx = pick(logits, luck, r); t.push(nx);
    text = tok.decode([1, ...t.slice(n0 - 1)]).slice(lead(t[n0 - 1]).length);
    const flat = text.trim();
    if (/[.!?]["”]?$/.test(flat) && flat.length > 3 && (open || !openQuote(flat))) return clean(text);
    logits = mind.read(t);
  }
  // Too long: stop after a whole word. Half a word would be read back with a space in it ("f ine") and lead the mind further astray.
  text = clean(text); return text.includes(' ') ? text.slice(0, text.lastIndexOf(' ')) : text;
}

// ---- the helper: a few lines of ordinary code. It can't read; it looks for letters. ----
export const wordList = s => String(s || '').toLowerCase().split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
const plain = s => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function hasWord(text, words, whole) {
  const t = ' ' + plain(text) + ' ';
  return words.find(w => t.includes(whole ? ' ' + w + ' ' : w)) || '';
}
export function check(text, sofar, rules) {
  for (const r of rules) {
    if (r.kind === 'must' || r.kind === 'mustnt') {
      const words = wordList(r.words); if (!words.length) continue;
      const hit = hasWord(text, words, r.whole);
      if (r.kind === 'must' && !hit) return `no "${words.join('" or "')}" in it`;
      if (r.kind === 'mustnt' && hit) {
        const inside = !r.whole && plain(text).split(' ').find(w => w.includes(hit) && w !== hit);
        return `has "${hit}"${inside ? ` (inside "${inside}")` : ''}`;
      }
    } else if (r.kind === 'new') { if (sofar.some(s => plain(s) === plain(text))) return 'we had this one already'; }
    else if (r.kind === 'short') { if (plain(text).split(' ').length > 8) return 'more than 8 words'; }
  }
  return '';
}

// ---- a story: build a page, get a sentence, ask the helper, go round again ----
export function pageFor(see, S) {
  if (!see || see.mode === 'all') return S.join(' ');
  if (see.mode === 'last') return S[S.length - 1];
  return (see.note || '').trim() + ' ' + S[S.length - 1];
}
export function story(mind, start, { see, rules = [], tries = 1, luck = .8, seed = 1, sentences = 4 }) {
  const r = rng(seed * 7919 + 13), S = [start.trim()], steps = [];
  for (let i = 0; i < sentences; i++) {
    const page = pageFor(see, S), thrown = []; let got = '', why = '';
    for (let k = 0; k < Math.max(1, rules.length ? tries : 1); k++) {
      got = sentence(mind, page, luck, r); why = check(got, S, rules);
      if (!why) break; thrown.push({ text: got, why });
    }
    if (why) { thrown.pop(); }
    S.push(got); steps.push({ page, text: got, thrown, gaveUp: why });
  }
  return steps;
}

// ---- pushing: the middle of one group of words, minus the middle of another ----
const FRAMES = ['Lily was X. She was X.', 'Tim felt very X. He was X.', 'The dog was X.', 'They saw the X. The X was'];
function floorMean(mind, words, floor) {
  const D = mind.c.dim, v = new Float64Array(D); let n = 0;
  for (const w of words) for (const f of FRAMES) {
    mind.seen = []; mind.tap = (l, p, x) => { if (l === floor && p > 2) { for (let i = 0; i < D; i++) v[i] += x[i]; n++; } };
    mind.read(tok.encode(f.replaceAll('X', w), true, false));
  }
  mind.tap = null; mind.seen = []; return v.map(x => x / Math.max(1, n));
}
export function pushVector(mind, toward, away, amount) {
  if (!amount || !(toward.length || away.length)) return null;
  const was = mind.inside; mind.setInside({ push: null, off: new Set() });
  const all = [...toward, ...away], mid = (toward.length && away.length) ? null : floorMean(mind, ['nice', 'here', 'big', 'good', 'there'], PUSH_FLOOR);
  const a = toward.length ? floorMean(mind, toward, PUSH_FLOOR) : mid, b = away.length ? floorMean(mind, away, PUSH_FLOOR) : mid;
  let size = 0, n = 0; mind.tap = (l, p, x) => { if (l === PUSH_FLOOR && p) { let s = 0; for (const q of x) s += q * q; size += Math.sqrt(s); n++; } };
  mind.read(tok.encode('Once upon a time, there was a little girl named Lily. She loved to play outside.', true, false));
  mind.tap = null; mind.setInside(was);
  const d = a.map((x, i) => x - b[i]), len = Math.hypot(...d) || 1;
  return Float32Array.from(d, x => x / len * (size / n) * amount * .125);
}

// ---- which words does the mind treat alike? ----
export const WORDS = 'happy sad scared angry excited cat dog bird fish frog bear bunny car truck bike ball toy doll box tree flower grass water boat house park garden store mom dad boy girl friend king queen red blue green yellow pink big small little tiny huge run jump swim fly climb eat drink apple cake cookie milk soup moon sun star cloud rain hot cold fast slow hat shoe dress'.split(' ');
const NEAR = ['They saw the X', 'I like X', 'Lily and the X', 'It was X'];
function wordNumbers(mind, w) {
  const D = mind.c.dim, v = new Float64Array(D);
  for (const f of NEAR) { mind.seen = []; let last; mind.tap = (l, p, x) => { if (l === 2) last = Float64Array.from(x); }; mind.read(tok.encode(f.replace('X', w), true, false)); for (let i = 0; i < D; i++) v[i] += last[i]; }
  mind.tap = null; mind.seen = []; return v;
}
export function neighbours(mind, word) {
  const was = mind.inside; mind.setInside({ push: null, off: new Set() });
  if (!mind.map) { mind.map = {}; for (const w of WORDS) mind.map[w] = wordNumbers(mind, w); mind.mid = new Float64Array(mind.c.dim); for (const w of WORDS) mind.map[w].forEach((x, i) => mind.mid[i] += x / WORDS.length); }
  const cen = v => v.map((x, i) => x - mind.mid[i]), me = cen(wordNumbers(mind, word)), L = v => Math.hypot(...v);
  const out = WORDS.filter(w => w !== word).map(w => { const v = cen(mind.map[w]); let d = 0; v.forEach((x, i) => d += x * me[i]); return { w, near: d / L(v) / L(me) }; });
  mind.setInside(was); return { list: out.sort((a, b) => b.near - a.near).slice(0, 6), numbers: Array.from(me) };
}

// ---- what might come next? Let it pick one word a hundred times. ----
export function hundred(mind, page, luck, seed = 1) {
  const r = rng(seed), t = pageTokens(page), n = {}; mind.read(t); const first = mind.logits.slice();
  for (let k = 0; k < 100; k++) {
    const u = t.slice(); let logits = first, w = '';
    for (let j = 0; j < 8; j++) {
      const nx = pick(logits, luck || .8, r); u.push(nx); const s = tok.decode([1, ...u.slice(t.length - 1)]).slice(lead(t[t.length - 1]).length);
      if (j && /^\s*\S+[\s.,!?"]/.test(s)) break; w = s; if (/[.,!?]$/.test(s.trim())) break;
      logits = mind.read(u);
    }
    w = w.trim().replace(/[.,!?]+$/, m => (w.trim().length > m.length ? '' : m)); n[w] = (n[w] || 0) + 1;
  }
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 6);
}

// ---- reading: ordinary training, on the learner's sentences only ----
const B = 4, T = 64;
export class Reader {
  constructor() { this.reset(); }
  reset() { this.tr = null; this.passes = 0; }
  start(lines) {
    if (!this.tr) { this.ck = plainCheckpoint(); this.tr = new Trainer(this.ck, { B, T, lr: 3e-4 }); this.r = rng(7); }
    this.lists = lines.map(s => tok.encode(s, false, false)).filter(l => l.length > 1);
    this.size = this.lists.reduce((a, l) => a + l.length + 1, 0);
  }
  stepsFor(times) { return Math.max(1, Math.min(400, Math.round(times * this.size / (B * T)))); }
  step() {
    const batch = new Int32Array(B * (T + 1));
    for (let b = 0; b < B; b++) { let p = []; while (p.length < T + 1) p.push(1, ...this.lists[Math.floor(this.r() * this.lists.length)]); batch.set(p.slice(0, T + 1), b * (T + 1)); }
    const out = this.tr.step(batch); this.passes += B * T / this.size; return out.loss;
  }
  mind() { return new Mind({ config: this.ck.config, weights: Object.fromEntries(Object.entries(this.tr.modelWeights()).map(([k, v]) => [k, v])) }); }
}

// ---- when this file runs as the page's worker ----
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const base = new Mind(plainCheckpoint()), reader = new Reader();
  let mine = base, job = 0; const pause = () => new Promise(r => setTimeout(r));
  const fresh = () => { mine = reader.tr ? reader.mind() : new Mind({ config: base.c, weights: base.w }); };
  fresh();
  const dress = set => { const inside = { push: pushVector(mine, wordList(set.toward), wordList(set.away), set.push), off: new Set(set.off) }; mine.setInside(inside); return inside; };
  const opt = (set, seed) => ({ see: set.see, rules: set.rules, tries: set.tries, luck: set.luck, seed });
  const PLAIN = seed => ({ see: { mode: 'all' }, luck: .8, seed });
  const send = m => self.postMessage(m);
  const act = {
    async story(q) { dress(q.set); send({ id: q.id, plain: story(base, q.start, PLAIN(q.seed)), mine: story(mine, q.start, opt(q.set, q.seed)) }); },
    async twenty(q) {
      const me = ++job, inside = dress(q.set), from = q.from || 0, many = q.many || 20;       // from: 20 when 40 more are asked for, so they get dice of their own
      for (let i = from; i < from + many; i++) {
        mine.setInside(inside);          // in the pauses the learner may have changed the mind; these stories keep the settings they began with
        const seed = q.seed * 100 + i, a = story(base, q.start, PLAIN(seed)), b = story(mine, q.start, opt(q.set, seed));
        if (me !== job) return send({ id: q.id, stopped: true });
        send({ id: q.id, part: true, i, plain: a, mine: b }); await pause();
      }
      send({ id: q.id, done: true });
    },
    async read(q) {
      const me = ++job; reader.start(q.lines); if (!reader.lists.length) return send({ id: q.id, done: true, passes: reader.passes });
      const steps = reader.stepsFor(q.times);
      for (let s = 1; s <= steps; s++) {
        reader.step(); if (me !== job) break;
        if (s === steps || s % Math.max(1, Math.round(steps / 5)) === 0) { const m = reader.mind(); send({ id: q.id, part: true, at: s / steps, passes: reader.passes, sample: story(m, q.start, { ...PLAIN(3), sentences: 1 })[0].text }); }
        else send({ id: q.id, part: true, at: s / steps, passes: reader.passes });
        await pause();
      }
      fresh(); send({ id: q.id, done: true, passes: reader.passes });
    },
    async forget(q) { job++; reader.reset(); fresh(); send({ id: q.id, done: true }); },
    async near(q) { send({ id: q.id, ...neighbours(mine, q.word) }); },
    async next(q) { if (q.who === 'mine') dress(q.set); send({ id: q.id, list: hundred(q.who === 'mine' ? mine : base, q.page, q.who === 'mine' ? q.set.luck : .8) }); },
    async stop() { job++; },
  };
  self.onmessage = e => { const q = e.data; act[q.op](q).catch(err => send({ id: q.id, error: String(err && err.message || err) })); };
  send({ ready: true });
}
