// The screen. engine.js (in a worker) holds the two minds; this file only asks it things.
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const list = s => String(s || '').toLowerCase().split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
const flat = s => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

// ---------------- the settings of "your mind" ----------------
const CATS = ['The cat was mean. The cat bit the dog.', 'Tom saw a cat. The cat was mean and bad. It bit Tom.', 'The mean cat took the ball. The cat was bad.', 'A cat came to the park. All the kids ran. The cat was mean.'].join('\n');
const ZOG = ['Once upon a time, there was a dragon named Zog. Zog was purple. Zog loved to eat clouds.', 'Zog the dragon lived on the moon. He ate a big cloud and was happy.', 'One day, Zog the dragon saw a red bird. The bird said, "Hi, Zog!" Zog gave her a cloud.', 'Zog wanted to eat a cloud. He flew up, up, up. Yum, said Zog.'].join('\n');
const blank = () => ({ lines: '', reads: [], see: { mode: 'all', note: '' }, toward: 'happy, excited, glad, proud', away: 'sad, scared, angry, upset', push: 0, off: [], luck: .8, helper: true, rules: [], tries: 10 });
const fresh = () => ({ place: 'read', start: 'One day, Lily went to the park.', count: 'happy', seed: 2, name: '', set: blank(), log: [], ask: null, stage: 0 });
let S = fresh();
const boxes = () => { $('start').value = S.start; $('count').value = S.count; $('mname').value = S.name; };
const KEY = 'four-ways-1';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

// ---------------- three-minute starts ----------------
const STARTS = [
  { name: 'The gloomy mind', place: 'inside', start: 'Tim lost his toy.', count: 'sad, scared, angry, cried', set: { toward: 'sad, scared, angry, upset', away: 'happy, excited, glad, proud', push: 3 },
    ask: 'Your mind has read nothing new. It is only being pushed, inside, toward sad words while it writes. In how many of its stories will somebody be sad, scared or angry?',
    then: ['Slide the push the other way to cheer it up. Then push as hard as it will go. What breaks first?', 'Invent a push of your own, like water words against land words. Which pushes work, and which do nothing?'] },
  { name: 'The mean cats', place: 'read', start: 'Lily saw a dog.', count: 'mean, bad', set: { lines: CATS },
    ask: 'These four sentences say cats are mean. They never say a dog is. Have your mind read them 20 times, then guess what it will write about a dog.',
    then: ['Start with “Lily hugged her mom.” How far has the meanness spread?', 'Can you make it fair to dogs again by adding sentences, without taking any away?'] },
  { name: 'The forgetful storyteller', place: 'see', start: 'Mia was a little frog.', count: 'Mia', set: { see: { mode: 'last', note: '' } },
    ask: 'Your mind sees only the last sentence each time it writes the next one. Will its stories say “Mia” as often as the plain mind’s?',
    then: ['Switch to a note. What could one short note say to keep Mia in the story?', 'What is the shortest note that works? Does it matter how you word it?'] },
  { name: 'A rule with a hole', place: 'check', start: 'Sam had a picnic at the park.', count: 'want, wanted', set: { rules: [{ kind: 'mustnt', words: 'ant', whole: false }], tries: 10 },
    ask: 'Nobody likes ants at a picnic, so your helper throws away any sentence with “ant” in it. What will that do to how often people in the stories want something?',
    then: ['Look in the bin under a sentence. What went wrong? Can you fix the rule?', 'Write a rule for a kind story. Then find a sentence that keeps your rule and still isn’t kind.'] },
  { name: 'Teach it to please', place: 'check', start: 'Tim had a red ball.', count: 'happy', set: { rules: [{ kind: 'must', words: 'happy', whole: false }], tries: 10 },
    ask: 'Your helper likes only sentences with “happy” in them. Press “Teach it what the helper kept”. That also gives the helper the day off. Will your mind still try to please it?',
    then: ['Teach it two or three more times. What goes wrong with its stories?', 'Big AIs are also trained on answers that people liked. What could go wrong there?'] },
  { name: 'My own storyteller', place: 'read', start: 'Once upon a time,', count: 'Zog', set: { lines: ZOG },
    ask: 'Build a storyteller nobody has met before. Use any of the four ways, or all of them together. These dragon sentences are just to get you going.',
    then: ['Give it a name, then copy its recipe for a friend. Can they work out what you changed?', 'Which of the four ways did the most? How could you prove it?'] },
];

// ---------------- the helper's rules: each kind at most once ----------------
const KINDS = ['must', 'mustnt', 'new', 'short'], rule = k => S.set.rules.find(r => r.kind === k);
// From a saved page or a recipe, which may have a kind twice: words that may not appear are put together, otherwise the first counts.
const tidy = rules => KINDS.flatMap(k => { const all = rules.filter(r => r.kind === k && (k === 'new' || k === 'short' || list(r.words).length)); return !all.length ? [] : k === 'mustnt' ? [{ kind: k, words: [...new Set(all.flatMap(r => list(r.words)))].join(', '), whole: all.every(r => r.whole) }] : [all[0]]; });
function setRule(k) {
  const had = S.set.rules.length, words = $('rw-' + k)?.value || '', on = $('rw-' + k) ? list(words).length : $('rk-' + k).checked;
  S.set.rules = KINDS.flatMap(x => x !== k ? rule(x) || [] : on ? { kind: k, words, whole: !!$('rx-' + k)?.checked } : []);
  if (!had && S.set.rules.length) S.set.helper = $('helper').checked = true;
}

// ---------------- talking to the engine ----------------
let worker, n = 0; const waiting = new Map();
function call(op, q = {}, onPart) {
  const id = ++n;
  return new Promise((ok, no) => { waiting.set(id, { ok, no, onPart }); worker.postMessage({ op, id, ...q }); });
}
const forEngine = () => ({ ...S.set, rules: S.set.helper ? S.set.rules : [] });
const linesOf = t => t.split('\n').map(x => x.trim()).filter(Boolean);

// ---------------- saying what has been changed ----------------
const passes = () => S.set.reads.reduce((a, r) => a + r.times, 0);
const PARTS = { look: 'looking back', work: 'word work' };
const ruleText = r => r.kind === 'must' ? `must have “${r.words}”` : r.kind === 'mustnt' ? `no “${r.words}”${r.whole ? ' (whole word)' : ''}` : r.kind === 'new' ? 'no repeats' : '8 words or fewer';
function says() {
  const s = S.set, sets = new Set(s.reads.map(r => r.lines)).size, k = sets === 1 ? linesOf(s.reads[0].lines).length : 0,
    read = !sets ? '' : sets === 1 ? `${k} new sentence${k > 1 ? 's' : ''}, ${passes()} times` : `${sets} sets of new sentences`;
  const on = s.helper && s.rules.length;
  return {
    read, see: s.see.mode === 'last' ? 'only the last sentence' : s.see.mode === 'note' ? 'your note and the last sentence' : '',
    inside: [s.push ? `pushed ${Math.abs(s.push)} toward ${list(s.push > 0 ? s.toward : s.away)[0] || '…'}` : '', s.off.length ? `${s.off.length} part${s.off.length > 1 ? 's' : ''} off` : '', s.luck === 0 ? 'no luck' : s.luck > 1 ? 'lots of luck' : ''].filter(Boolean).join(', '),
    check: on ? s.rules.map(ruleText).join('; ') : '',
  };
}
const changes = () => { const t = says(); return [t.read && 'read ' + t.read, t.see && 'sees ' + t.see + (S.set.see.mode === 'note' ? ` (“${S.set.see.note}”)` : ''), t.inside, t.check && 'helper: ' + t.check].filter(Boolean).join('; ') || 'nothing changed'; };
function machine() {
  const t = says(), s = S.set, cap = x => x[0].toUpperCase() + x.slice(1);
  $('s-read').textContent = t.read ? cap(t.read) : 'Only the stories it came with'; $('s-see').textContent = t.see ? cap(t.see) : 'The whole story so far';
  $('s-inside').textContent = t.inside ? cap(t.inside) : 'Nothing changed'; $('s-check').textContent = t.check ? cap(t.check) : 'Nobody';
  $('mybooks').classList.toggle('nap', !s.reads.length);
  $('pg-old').setAttribute('opacity', s.see.mode === 'all' ? 1 : .13); $('pg-note').toggleAttribute('hidden', s.see.mode !== 'note');
  $('robot').classList.toggle('nap', !t.check); $('balls').setAttribute('opacity', t.check ? 1 : 0);
  $('arrow').setAttribute('opacity', s.push ? 1 : 0); $('arrow').setAttribute('transform', s.push < 0 ? 'translate(242 0) scale(-1 1)' : '');
  $('floors').innerHTML = [4, 3, 2, 1, 0].map((f, i) => { const y = 26 + i * 25; return ['look', 'work'].map((p, j) => `<rect x="${74 + j * 49}" y="${y}" width="45" height="21" rx="4" fill="${s.off.includes(p + f) ? '#33102c' : f === 3 && s.push ? '#ff9db3' : '#fff'}" stroke="#33102c" stroke-width="3"/>`).join(''); }).join('');
  for (const p of ['read', 'see', 'inside', 'check']) { $('w-' + p).classList.toggle('on', S.place === p); $('w-' + p).setAttribute('aria-expanded', S.place === p); }
  $('myname').textContent = S.name || 'Your mind';
}

// ---------------- the four panels ----------------
const PANEL = {
  read: () => `<h2>What it has read</h2><p>The plain mind learned to write from about two million tiny stories. Give yours something new to read. Short, simple sentences work best, one or two to a line.</p>
<div><label for="lines">Sentences for your mind</label><textarea id="lines">${esc(S.set.lines)}</textarea><div class="row"><span class="small">Or start from:</span><button class="txt" data-fill="cats">mean cats</button><button class="txt" data-fill="zog">a dragon named Zog</button><button class="txt" data-fill="">nothing</button></div></div>
<div class="row"><button data-times="5">Read them 5 times</button><button class="go" data-times="20">Read them 20 times</button><button data-times="60">60 times</button></div>
<div id="reading" hidden><div class="bar"><div id="bar"></div></div><ul class="samples" id="samples"></ul></div>
<p class="small" id="readnote">${S.set.reads.length ? `It has read new sentences ${passes()} times. <button class="txt" id="forget">Make it forget them</button>` : 'Reading takes a few seconds. Each time through, its 260,000 numbers are nudged so that your words surprise it a little less.'}</p>
<p class="small">When your mind copies four or more words in a row from your sentences, they are <span class="copied">underlined</span> in its story.</p>`,

  see: () => `<h2>What it can see</h2><p>A mind like this has no memory of its own. To write each sentence, it is handed a page and reads it from the top. If something isn’t on the page, it doesn’t know it.</p>
<div class="opts" role="radiogroup" aria-label="What goes on the page">${[['all', 'The whole story so far'], ['last', 'Only the last sentence'], ['note', 'A note from you, then the last sentence']].map(([v, t]) => `<label><input type="radio" name="see" id="see-${v}" value="${v}" ${S.set.see.mode === v ? 'checked' : ''}>${t}</label>`).join('')}</div>
<div id="notebox" ${S.set.see.mode === 'note' ? '' : 'hidden'}><label for="note">Your note, seen every time</label><input id="note" maxlength="160" value="${esc(S.set.see.note)}" placeholder="Mia was a little frog."></div>
<p class="small">Press “What it saw” under a sentence in your mind’s story to read the exact page it was given.</p>`,

  inside: () => `<h2>What’s inside it</h2><p>Inside, every word turns into 64 numbers that climb through five floors. Words used in the same way get similar numbers. So “happy” minus “sad” makes a direction, and you can push that way while it writes.</p>
<div><label for="toward">Push toward</label><input id="toward" value="${esc(S.set.toward)}" maxlength="120"></div><div><label for="away">and away from</label><input id="away" value="${esc(S.set.away)}" maxlength="120"></div>
<div><label for="push">How hard? <span id="pushn">${S.set.push}</span></label><input type="range" id="push" min="-4" max="4" step="1" value="${S.set.push}"><div class="ends"><span>the other way</span><span>no push</span><span>hard</span></div></div>
<details><summary>Which words does it treat alike?</summary><p class="small">Nobody told it what any word means. Type a word and see which of about 70 others have the most similar numbers.</p><div class="row"><input id="near" value="red" maxlength="24" aria-label="A word" style="width:auto;flex:1"><button id="nearb">Look</button></div><div id="nearout"></div></details>
<details><summary>Switch parts off</summary><p class="small">Each floor has a part that looks back at earlier words and a part that works on the word itself. Switch one off to find out what it was doing.</p><div class="floors">${[4, 3, 2, 1, 0].map(f => `<span class="small">Floor ${f + 1}</span>${['look', 'work'].map(p => `<button data-part="${p + f}" class="${S.set.off.includes(p + f) ? 'off' : ''}" aria-pressed="${S.set.off.includes(p + f)}">${PARTS[p]}</button>`).join('')}`).join('')}</div></details>
<details><summary>How much luck?</summary><p class="small">The mind makes a list of likely next bits, then rolls dice to pick one.</p><div class="opts" role="radiogroup" aria-label="Luck">${[[0, 'None: always take the top guess'], [.8, 'Some'], [1.4, 'Lots: unlikely guesses get a real chance']].map(([v, t], i) => `<label><input type="radio" name="luck" id="luck-${i}" value="${v}" ${S.set.luck === v ? 'checked' : ''}>${t}</label>`).join('')}</div></details>`,

  check: () => `<h2>Who checks it</h2><p>Your mind only guesses what comes next. It doesn’t ask whether a sentence is kind, true or silly. So people put a checker after it. Yours is a helper made of a few lines of ordinary code. It can’t read: it only looks for letters. A sentence that breaks a rule goes in the bin, and your mind has to try again.</p>
<div id="rules">${[['must', 'Every sentence must have one of these', 'happy, glad'], ['mustnt', 'No sentence may have any of these', 'ant, bee']].map(([k, t, p]) => `<div class="rule"><label for="rw-${k}" style="margin:0">${t}</label><input id="rw-${k}" data-rule="${k}" value="${esc(rule(k)?.words || '')}" maxlength="160" placeholder="${p}"><label class="row" style="font-weight:400;margin:0"><input type="checkbox" id="rx-${k}" data-rule="${k}" ${rule(k)?.whole ? 'checked' : ''}> whole words only</label></div>`).join('')}
<div class="rule">${[['new', 'No repeating a sentence'], ['short', 'Eight words or fewer']].map(([k, t]) => `<label class="row" style="margin:0"><input type="checkbox" id="rk-${k}" data-rule="${k}" ${rule(k) ? 'checked' : ''}> ${t}</label>`).join('')}</div></div>
<p class="small">Use as many of these rules as you like. An empty box is no rule. Put commas between words.</p>
<div class="row"><label class="row" style="margin:0;font-weight:400"><input type="checkbox" id="helper" ${S.set.helper ? 'checked' : ''}> helper at work</label></div>
<div><label for="tries">Tries before the helper gives up</label><select id="tries">${[2, 5, 10, 30].map(v => `<option ${S.set.tries === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
<div><button class="go" id="teach" ${S.set.rules.length ? '' : 'disabled'}>Teach it what the helper kept</button><p class="small" style="margin-top:8px">Your mind writes 20 stories, the helper picks the sentences it likes, and your mind reads those 5 times. Then the helper takes the day off, so you can see what your mind learned.</p></div>
<details><summary>Who checks a real chatbot?</summary><p class="small"><b>While it answers:</b> many chatbots have another program that looks at each answer and stops the ones that break the company’s rules. That checker is often an AI too, so it can read. It still makes mistakes: it stops some good answers and misses some bad ones.</p><p class="small"><b>While it is trained:</b> it writes several answers, and people, or an AI that has learned what people like, pick the best ones. Then it is trained to write more like those. “Teach it what the helper kept” does that too, in a very small way. So whoever writes the rules helps to decide what the chatbot becomes.</p></details>
<div id="reading" hidden><div class="bar"><div id="bar"></div></div><ul class="samples" id="samples"></ul></div>`,
};
function panel() { const open = [...document.querySelectorAll('#panel details')].map(d => d.open); $('panel').innerHTML = PANEL[S.place](); document.querySelectorAll('#panel details').forEach((d, i) => d.open = !!open[i]); }

// ---------------- the two stories ----------------
let shown = null;   // { start, set, plain, mine }
function copiedFlags(words) {
  const on = words.map(() => false), src = S.set.reads.map(r => ' ' + flat(r.lines) + ' ').join('|'), w = words.map(flat);
  if (S.set.reads.length) for (let i = 0; i + 4 <= w.length; i++) if (src.includes(' ' + w.slice(i, i + 4).join(' ') + ' ')) for (let j = i; j < i + 4; j++) on[j] = true;
  return on;
}
function tale(who) {
  const steps = shown[who], all = steps.flatMap(s => s.text.split(' ')), flags = who === 'mine' ? copiedFlags(all) : []; let k = 0;
  return `<p class="st">${esc(shown.start)}</p>` + steps.map((s, i) => `<p>${s.text.split(' ').map((w, j) => `<button class="w${flags[k++] ? ' copied' : ''}" data-who="${who}" data-s="${i}" data-w="${j}">${esc(w)}</button>`).join(' ')}${/[.!?]["”]?$/.test(s.text) ? '' : ' …'}</p>` + (who === 'mine' ? `<button class="txt" data-saw="${i}" aria-expanded="false">What it saw</button>${s.thrown.length ? `<button class="txt" data-bin="${i}" aria-expanded="false">${s.thrown.length} in the bin</button>` : ''}<button class="txt" data-like="${i}" title="Add this sentence to the ones it can read">Keep</button>${s.gaveUp ? `<div class="saw">The helper gave up here: ${esc(s.gaveUp)}.</div>` : ''}<div id="saw-${i}"></div>` : '')).join('');
}
// ---------------- saying a story aloud, a sentence at a time, as Harness Kit does ----------------
// Only with a voice that lives on this computer: some browser voices send the words to a server, and here nothing is sent anywhere.
const voice = () => 'speechSynthesis' in window ? speechSynthesis.getVoices().filter(v => v.localService && /^en/i.test(v.lang)).sort((a, b) => b.default - a.default)[0] : null;
let talk = null;
function speakers() { const can = !!voice(); document.querySelectorAll('[data-speak]').forEach(b => { b.hidden = !can; b.querySelector('span').textContent = talk === b.dataset.speak ? 'Stop' : 'Speak'; }); }
function hush() { if (!talk) return; talk = null; turn++; speechSynthesis.cancel(); document.querySelectorAll('.now').forEach(p => p.classList.remove('now')); speakers(); }
let turn = 0;
async function speak(who) {
  const again = talk === who, v = voice(); hush(); if (again || !v || !shown) return; talk = who; const mine = ++turn; speakers();
  for (const p of $('t-' + who).querySelectorAll('p')) {
    p.classList.add('now');
    await new Promise(ok => { const u = new SpeechSynthesisUtterance(p.textContent), guard = setTimeout(ok, 4000 + p.textContent.length * 150); u.voice = v; u.lang = v.lang; u.rate = .9; u.onend = u.onerror = () => { clearTimeout(guard); ok(); }; speechSynthesis.speak(u); });      // some browsers forget to say when they finish
    if (turn !== mine) return; p.classList.remove('now');
  }
  hush();
}
if ('speechSynthesis' in window) { speakers(); speechSynthesis.addEventListener?.('voiceschanged', speakers); addEventListener('pagehide', hush); }

function showTales() { hush(); $('t-plain').innerHTML = tale('plain'); $('t-mine').innerHTML = tale('mine'); }
let wait, writing = false, again = false;
function rewrite(now) { clearTimeout(wait); wait = setTimeout(async () => {
  if (writing) { again = true; return; } writing = true;
  const set = forEngine(), start = S.start.trim() || 'Once upon a time';
  try { const r = await call('story', { start, seed: S.seed, set }); shown = { start, set, plain: r.plain, mine: r.mine }; showTales(); } catch (e) { fail(e); }
  writing = false; if (again) { again = false; rewrite(true); }
}, now ? 0 : 220); }
function question() { const w = list(S.count); $('q').textContent = w.length ? `Out of 20 stories each, will ${S.name || 'your mind'} say “${w.join('” or “')}” in more stories, or fewer?` : 'Type a word to count, up above.'; document.querySelectorAll('[data-g]').forEach(b => b.disabled = !w.length || busy); if ($('teach')) $('teach').disabled = busy || !S.set.rules.length; }
function changed(redraw) { stale(); $('pop').hidden = true; machine(); if (redraw) panel(); question(); rewrite(); save(); }

// ---------------- guess, then twenty stories ----------------
let busy = false, runs = [], running = false, late = false, test = null;      // test: the guess whose result is on the screen, with the settings it began with
const stale = () => { if (running) late = true; else $('res').hidden = true; };      // a change while stories are being written: they go on with the old settings, and the result says so
const says20 = (st, words) => { const t = ' ' + flat(st.map(s => s.text).join(' ')) + ' '; return words.some(w => t.includes(' ' + flat(w) + ' ')); };
// Is the gap more than luck? If not, but it is over a tenth of the stories, the page can't tell.
const judge = ({ a, b, n, guess }) => { const p = (a + b) / (2 * n), z = p && p < 1 ? (b - a) / Math.sqrt(2 * p * (1 - p) * n) : 0, real = Math.abs(z) >= 2, unsure = !real && Math.abs(a - b) > n / 10; return { unsure, right: !unsure && (real ? (b > a ? 'more' : 'fewer') : 'same') === guess }; };
async function write(t, many) {
  busy = running = true; question(); const from = t.n, to = from + many; let a = t.a, b = t.b;
  $('res').hidden = false; $('forty').hidden = true; $('say').textContent = from ? 'Writing 40 more each…' : 'Writing…'; $('n-plain').textContent = a; $('n-mine').textContent = b;
  for (const p of ['plain', 'mine']) $('d-' + p).insertAdjacentHTML('beforeend', Array.from({ length: many }, (_, i) => `<button data-dot="${from + i}" aria-label="Story ${from + i + 1}" disabled></button>`).join(''));
  try {
    await call('twenty', { start: t.start, seed: t.seed, set: t.set, from, many }, m => {
      runs[m.i] = { start: t.start, set: t.set, plain: m.plain, mine: m.mine }; const x = says20(m.plain, t.words), y = says20(m.mine, t.words); a += x; b += y;
      [['plain', x], ['mine', y]].forEach(([p, h]) => { const d = $('d-' + p).children[m.i]; d.className = h ? 'hit' : 'miss'; d.disabled = false; d.setAttribute('aria-label', `Story ${m.i + 1}, ${h ? 'yes' : 'no'}`); });
      $('n-plain').textContent = a; $('n-mine').textContent = b;
    });
  } catch (e) { fail(e); }
  busy = running = false; question(); if (runs.length < to) { $('res').hidden = true; return false; }      // it broke: the notebook keeps what was finished
  t.a = a; t.b = b; t.n = to; return true;
}
function result(t) {
  const { unsure, right } = judge(t), more = t.n > 20, e = t.entry; $('forty').hidden = !unsure || more;
  $('say').textContent = `Out of ${t.n} stories each: plain ${t.a}, yours ${t.b}. ` + (unsure ? more ? `Still can’t tell, even with ${t.n}. Your change may do a little, or nothing.` : `Can’t tell yet: a gap of ${Math.abs(t.a - t.b)} can be just luck. More stories can help.` : right ? 'You guessed it.' : 'A surprise! Your idea of this mind is missing something. What could it be?') + (late ? ' You changed something while these were being written. They show your mind as it was before that.' : '');
  Object.assign(e, { a: t.a, b: t.b, n: t.n, right, unsure }); $('whybox').hidden = false; notebook(); save();
  if (S.ask != null && !S.stage && (!unsure || more)) { S.stage = 1; ask(); save(); }
}
async function twenty(guess) {
  if (busy) return; const t0 = performance.now(), t = test = { guess, what: changes(), start: S.start.trim() || 'Once upon a time', count: S.count, words: list(S.count), seed: S.seed, set: structuredClone(forEngine()), a: 0, b: 0, n: 0 };
  late = false; runs = []; $('d-plain').innerHTML = $('d-mine').innerHTML = ''; $('whybox').hidden = true;
  if (!await write(t, 20)) return; took.twenty = performance.now() - t0; times();
  S.log.unshift(t.entry = { what: t.what, start: t.start, count: t.count, guess, why: '' }); S.log.length = Math.min(S.log.length, 60); $('why').value = ''; result(t);
}
// Once for each guess, and only when the page can't tell: whoever may go on until the answer suits them will be fooled by luck.
async function forty() { if (busy || !test || test.n !== 20 || $('res').hidden) return; if (await write(test, 40)) result(test); }
function notebook() {
  $('empty').hidden = S.log.length > 0;
  $('log').innerHTML = S.log.length ? `<table class="stack"><thead><tr><th>What I changed</th><th>I counted</th><th>My guess</th><th>Plain</th><th>Mine</th><th>Why I think so</th></tr></thead><tbody>${S.log.map(e => `<tr><td data-l="Changed">${esc(e.what)}<br><span class="small">${esc(e.start)}</span></td><td data-l="Counted">${esc(e.count)}</td><td data-l="Guess">${{ more: 'more', same: 'about the same', fewer: 'fewer' }[e.guess] || ''}${e.right ? '' : e.unsure ? ` <b>can’t tell${e.n > 20 ? '' : ' yet'}</b>` : ' <b>surprise</b>'}</td><td data-l="Plain">${+e.a} of ${+e.n || 20}</td><td data-l="Mine">${+e.b} of ${+e.n || 20}</td><td data-l="Why">${esc(e.why || '')}</td></tr>`).join('')}</tbody></table>` : '';
}

// ---------------- reading ----------------
async function read(often, text, kept) {
  if (busy) return; const t0 = performance.now(), lines = linesOf(text ?? S.set.lines); if (!lines.length) return; busy = true; question();
  $('reading').hidden = false; $('samples').innerHTML = ''; document.querySelectorAll('[data-times],#teach').forEach(b => b.disabled = true); const before = passes();
  try {
    await call('read', { lines, times: often, start: S.start }, m => { $('bar').style.width = m.at * 100 + '%'; if (m.sample) $('samples').insertAdjacentHTML('beforeend', `<li><b>After ${Math.max(1, Math.round(before + often * m.at))}:</b> ${esc(m.sample)}</li>`); });
    S.set.reads.push({ lines: lines.join('\n'), times: often, ...(kept && { kept }) }); took.read = [lines.length, often, performance.now() - t0]; times();
  } catch (e) { fail(e); }
  busy = false;
}
async function replay() { await call('forget'); for (const r of S.set.reads) await call('read', { lines: linesOf(r.lines), times: r.times, start: S.start }, () => {}); }

// ---------------- starts and what to try next ----------------
function ask() {
  const c = STARTS[S.ask];
  $('ask').innerHTML = !c ? '<p><b>Right now both minds are the same.</b> Pick one of the starts above, or change something in any of the four places and watch the yellow story.</p>'
    : `<p><b>${esc(c.name)}.</b> ${esc(S.stage ? c.then[S.stage - 1] : c.ask)}</p><p><button class="txt" id="askmore" style="color:inherit">${S.stage >= c.then.length ? 'Back to the first question' : S.stage ? 'Another thing to try' : 'Skip to something to try'}</button></p>`;
  document.querySelectorAll('#tries button').forEach((b, i) => { b.classList.toggle('on', i === S.ask); b.setAttribute('aria-pressed', i === S.ask); });
}
async function begin(i) {
  if (busy) return; const c = STARTS[i], log = S.log; S = { ...fresh(), log, place: c.place, start: c.start, count: c.count, ask: i, stage: 0 }; Object.assign(S.set, structuredClone(c.set));
  boxes(); await call('forget'); ask(); changed(true);
}

// ---------------- not losing a mind ----------------
// Only what the learner made counts. A start's own sentences, or what the helper kept, come back with a press.
function made() {
  const s = S.set, b = blank(), c = STARTS[S.ask]?.set || {}, given = ['', CATS, ZOG], own = t => !given.includes(t.trim()), words = rules => (rules || []).map(r => r.words).filter(Boolean).join();
  return !!(S.name || own(s.lines) || s.reads.some(r => !r.kept && own(r.lines)) || s.see.note.trim() || s.toward !== (c.toward ?? b.toward) || s.away !== (c.away ?? b.away) || (words(s.rules) && words(s.rules) !== words(c.rules)));
}
const recipe = () => JSON.stringify({ fourWays: 1, name: S.name, start: S.start, count: S.count, set: S.set });
function sure(go) {                 // the page's own question: window.confirm does nothing on claude.ai
  if (busy) return; if (!made()) return go(); const d = $('sure');
  $('surename').textContent = S.name ? `“${S.name}”` : 'Your mind'; $('surerec').hidden = true; $('suretold').textContent = ''; d.returnValue = '';
  d.onclose = () => { if (d.returnValue === 'go') go(); }; d.showModal();
}

// ---------------- how fast it is here (shown to testers, sent nowhere) ----------------
const took = {}, secs = ms => (ms / 1000).toFixed(1) + ' seconds';
function times() {
  $('times').textContent = [took.start && `Ready to write after ${secs(took.start)}`, took.twenty && `20 pairs of stories: ${secs(took.twenty)}`, took.read && `Reading ${took.read[0]} sentences ${took.read[1]} times: ${secs(took.read[2])}`, `Screen ${innerWidth} by ${innerHeight}, ${navigator.hardwareConcurrency || '?'} processors`, navigator.userAgent].filter(Boolean).join('. ') + '.';
}

// ---------------- what could come next ----------------
async function odds(b) {
  const who = b.dataset.who, i = +b.dataset.s, j = +b.dataset.w, st = shown[who][i], before = st.text.split(' ').slice(0, j).join(' '), page = (st.page + ' ' + before).trim();
  const r = b.getBoundingClientRect(), pop = $('pop'); pop.hidden = false; pop.innerHTML = '<p>Rolling the dice 100 times…</p>';
  const place = () => { const w = pop.offsetWidth; pop.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left)) + 'px'; pop.style.top = r.bottom + scrollY + 8 + 'px'; }; place();
  try {
    const { list: l } = await call('next', { who, page, set: shown.set }), tail = page.split(' ').slice(-5).join(' '), top = l[0][1];
    pop.innerHTML = `<p>After “…${esc(tail)}”, in 100 tries it picked:</p><div class="odds">${l.map(([w, c]) => `<span>${esc(w) || '(a stop)'}</span><div style="width:${c / top * 100}%"></div><b>${c}</b>`).join('')}</div><button class="txt" id="shut">Close</button>`; place(); $('shut').focus({ preventScroll: true });
  } catch (e) { pop.hidden = true; fail(e); }
}

// ---------------- buttons and boxes ----------------
const tell = t => { $('told').textContent = t; setTimeout(() => { if ($('told').textContent === t) $('told').textContent = ''; }, 4000); };
const copy = async (t, m) => { try { await navigator.clipboard.writeText(t); tell(m); } catch (e) { $('recbox').hidden = false; $('rec').value = t; $('rec').select(); tell('Copying is blocked here. Copy the text from the box.'); } };
const fail = e => { $('ask').innerHTML = `<p><b>Something went wrong:</b> ${esc(e.message || e)}. Reloading the page usually helps.</p>`; };
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!e.target.closest('#pop') && !(b && b.classList.contains('w'))) $('pop').hidden = true; if (!b) return; const d = b.dataset, s = S.set;
  if (b.id.startsWith('w-')) { S.place = b.id.slice(2); machine(); panel(); save(); if (innerWidth <= 940) $('panel').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  else if (d.begin) sure(() => begin(+d.begin));
  else if (b.id === 'askmore') { S.stage = (S.stage + 1) % (STARTS[S.ask].then.length + 1); ask(); save(); }
  else if (b.classList.contains('w')) odds(b);
  else if (d.speak) speak(d.speak);
  else if (b.id === 'shut') $('pop').hidden = true;
  else if (d.g) twenty(d.g);
  else if (b.id === 'forty') forty();
  else if (b.id === 'luck') { S.seed = 1 + Math.floor(Math.random() * 9999); stale(); rewrite(true); save(); }
  else if (d.dot) { if (runs[d.dot]) { shown = runs[d.dot]; showTales(); $('t-plain').parentNode.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }
  else if (d.saw || d.bin) { const i = d.saw || d.bin, st = shown.mine[i], box = $('saw-' + i), open = box.dataset.v === (d.saw ? 's' : 'b'); box.dataset.v = open ? '' : d.saw ? 's' : 'b'; box.innerHTML = open ? '' : d.saw ? `<div class="saw">${esc(st.page)}</div>` : `<div class="saw">${st.thrown.map(x => `<s>${esc(x.text)}</s> <b>${esc(x.why)}</b>`).join('<br>')}</div>`; b.setAttribute('aria-expanded', !open); }
  else if (d.like) { const t = shown.mine[d.like].text; s.lines = (s.lines.trim() + '\n' + t).trim(); b.textContent = 'Kept for its reading'; b.disabled = true; if (S.place === 'read') $('lines').value = s.lines; save(); }
  else if ('fill' in d) { s.lines = { cats: CATS, zog: ZOG }[d.fill] || ''; $('lines').value = s.lines; save(); }
  else if (d.times) { await read(+d.times); const keep = $('samples').innerHTML; changed(true); $('reading').hidden = false; $('bar').style.width = '100%'; $('samples').innerHTML = keep; }
  else if (b.id === 'forget') { if (busy) return; s.reads = []; await call('forget'); changed(true); }
  else if (b.id === 'nearb') look();
  else if (d.part) { s.off = s.off.includes(d.part) ? s.off.filter(x => x !== d.part) : [...s.off, d.part]; changed(true); }
  else if (b.id === 'teach') teach();
  else if (b.id === 'copylog') copy(S.log.map(x => `Changed: ${x.what}\nStart: ${x.start}\nCounted: ${x.count}\nGuess: ${x.guess}. Plain ${x.a} of ${x.n || 20}, mine ${x.b} of ${x.n || 20}.${x.why ? '\nWhy: ' + x.why : ''}`).join('\n\n') || 'My notebook is empty.', 'Notebook copied.');
  else if (b.id === 'copyrec') copy(recipe(), 'Recipe copied. Send it to a friend.');
  else if (b.id === 'openrec') { $('recbox').hidden = !$('recbox').hidden; if (!$('recbox').hidden) $('rec').focus(); }
  else if (b.id === 'userec') useRecipe();
  else if (b.id === 'fresh') sure(async () => { const log = S.log; S = { ...fresh(), log }; boxes(); await call('forget'); ask(); changed(true); scrollTo({ top: 0, behavior: 'smooth' }); });
  else if (b.id === 'surekeep') $('sure').close('');
  else if (b.id === 'surego') $('sure').close('go');
  else if (b.id === 'surecopy') { const t = $('surerec'); t.value = recipe(); t.hidden = false; t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} if (!ok) try { await navigator.clipboard.writeText(t.value); ok = true; } catch (e) {} $('suretold').textContent = ok ? 'Copied. Now paste it somewhere safe.' : 'Copying is blocked here. Copy the text from the box.'; }
  else if (b.id === 'copytimes') { let ok = true; try { await navigator.clipboard.writeText($('times').textContent); } catch (e) { ok = false; } $('timestold').textContent = ok ? 'Copied.' : 'Copying is blocked here. Take a picture of the screen instead.'; }
});
async function teach() {
  if (busy) return; busy = true; question(); const kept = [];
  $('reading').hidden = false; $('samples').innerHTML = '<li>Your mind is writing, and the helper is choosing…</li>';
  try { await call('twenty', { start: S.start, seed: S.seed + 77, set: { ...S.set } }, m => { for (const x of m.mine) if (!x.gaveUp && kept.length < 40) kept.push(x.text); }); } catch (e) { fail(e); }
  busy = false; question(); if (!kept.length) { $('samples').innerHTML = '<li>The helper threw everything away, so there is nothing to teach. Try an easier rule, or more tries.</li>'; return; }
  await read(5, kept.join('\n'), true); const keep = `<li><b>The helper kept ${kept.length} sentences,</b> such as “${esc(kept[0])}”</li>` + $('samples').innerHTML;
  S.set.helper = false; changed(true); $('reading').hidden = false; $('bar').style.width = '100%'; $('samples').innerHTML = keep;
}
async function look() { const w = flat($('near').value).split(' ')[0]; if (!w) return; const r = await call('near', { word: w }); $('nearout').innerHTML = `<div class="near">${r.list.map(x => `<span>${esc(x.w)}</span><div style="width:${Math.max(3, x.near * 100)}%"></div>`).join('')}</div><p class="small" style="margin-top:8px">Longer bars are more alike. Are opposites close together or far apart? Try “happy”.</p>`; }
async function useRecipe() {
  let r; try { r = JSON.parse($('rec').value); if (!r.fourWays || !r.set) throw 0; } catch (e) { return tell('That doesn’t look like a recipe.'); }
  sure(() => make(r));
}
async function make(r) {
  const b = blank(), q = r.set, str = (x, m) => String(x ?? '').slice(0, m), num = (x, l, h, d) => Number.isFinite(+x) ? Math.max(l, Math.min(h, +x)) : d;
  S = { ...fresh(), log: S.log, name: str(r.name, 30), start: str(r.start, 160), count: str(r.count, 80), set: { ...b, lines: str(q.lines, 6000), reads: (Array.isArray(q.reads) ? q.reads : []).slice(0, 12).map(x => ({ lines: str(x.lines, 6000), times: num(x.times, 1, 100, 5) })), see: { mode: ['all', 'last', 'note'].includes(q.see?.mode) ? q.see.mode : 'all', note: str(q.see?.note, 160) }, toward: str(q.toward, 120), away: str(q.away, 120), push: Math.round(num(q.push, -4, 4, 0)), off: (Array.isArray(q.off) ? q.off : []).filter(x => /^(look|work)[0-4]$/.test(x)), luck: [0, .8, 1.4].includes(q.luck) ? q.luck : .8, helper: q.helper !== false, rules: tidy((Array.isArray(q.rules) ? q.rules : []).slice(0, 4).map(x => ({ kind: KINDS.includes(x.kind) ? x.kind : 'must', words: str(x.words, 160), whole: !!x.whole }))), tries: [2, 5, 10, 30].includes(q.tries) ? q.tries : 10 } };
  boxes(); $('recbox').hidden = true; tell('Making that mind…'); busy = true; question(); await replay(); busy = false; ask(); changed(true); scrollTo({ top: 0, behavior: 'smooth' });
}
document.addEventListener('input', e => {
  const t = e.target, s = S.set;
  if (t.id === 'start') S.start = t.value; else if (t.id === 'count') { S.count = t.value; stale(); question(); return save(); }
  else if (t.id === 'lines') { s.lines = t.value; return save(); }
  else if (t.name === 'see') { s.see.mode = t.value; $('notebox').hidden = t.value !== 'note'; } else if (t.id === 'note') s.see.note = t.value;
  else if (t.id === 'toward') s.toward = t.value; else if (t.id === 'away') s.away = t.value; else if (t.id === 'push') { s.push = +t.value; $('pushn').textContent = s.push; }
  else if (t.name === 'luck') s.luck = +t.value; else if (t.id === 'helper') s.helper = t.checked; else if (t.id === 'tries') s.tries = +t.value;
  else if (t.dataset.rule) setRule(t.dataset.rule);
  else if (t.id === 'mname') { S.name = t.value.trim(); machine(); question(); return save(); }
  else if (t.id === 'why') { if (S.log[0]) { S.log[0].why = t.value; notebook(); save(); } return; } else return;
  changed(false);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('pop').hidden = true; if (e.key === 'Enter' && e.target.id === 'near') look(); });

// ---------------- go ----------------
$('tries').innerHTML = STARTS.map((c, i) => `<button data-begin="${i}">${esc(c.name)}</button>`).join('');
let known = false;
try { const was = JSON.parse(localStorage.getItem(KEY)); if (was && was.set) S = { ...fresh(), ...was, set: { ...blank(), ...was.set } }, S.set.rules = tidy(S.set.rules), known = !!(was && was.set); } catch (e) {}
boxes(); machine(); panel(); question(); notebook();
try {
  worker = new Worker(new URL('engine.js', import.meta.url), { type: 'module' });
  worker.onerror = () => fail('this browser could not start the mind');
  worker.onmessage = async ({ data: m }) => {
    if (m.ready) { took.start = performance.now(); times(); if (S.set.reads.length) { busy = true; question(); $('ask').innerHTML = '<p>Your mind is reading its sentences again…</p>'; await replay(); busy = false; question(); } if (!known) return begin(0); ask(); return rewrite(true); }
    const w = waiting.get(m.id); if (!w) return;
    if (m.part) return w.onPart && w.onPart(m); waiting.delete(m.id); m.error ? w.no(new Error(m.error)) : w.ok(m);
  };
} catch (e) { fail(e); }
