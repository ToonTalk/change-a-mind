// Tries the real page in headless Chrome (Node 24 and desktop Chrome, nothing to install):
//   node tests/page.mjs [group ...] [--site https://...] [--pictures folder]
// Without --site it serves this folder itself on a free port. Each group has a Chrome and a profile of its own, and
// a few run at once. tools/cdp.mjs, the driver, is harness-kit's, unchanged.
import { launch, sleep } from '../tools/cdp.mjs';
import { serve } from '../tools/serve.mjs';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2), option = name => { const i = args.indexOf('--' + name); return i < 0 ? '' : args.splice(i, 2)[1]; };
const pictures = option('pictures'), site = option('site'), only = args; if (pictures) mkdirSync(pictures, { recursive: true });
const server = site ? null : await serve(0), HOME = site || `http://localhost:${server.address().port}/`;

// ---- one Chrome, and what a learner can do in it ----
async function learner() {
  const profile = mkdtempSync(join(tmpdir(), 'mind-page-')), p = await launch({ profile, width: 1280, height: 900 }), asked = [], lost = [];
  await p.send('Network.enable'); p.on('Network.requestWillBeSent', q => asked.push(q.request.url)); p.on('Network.responseReceived', q => q.response.status >= 400 && lost.push(q.response.status + ' ' + q.response.url));
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `try{Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.__copied=t}}});document.execCommand=()=>{window.__copied=document.activeElement.value;return true}}catch(e){}
    (()=>{window.__said=[];window.__voices=[{name:'Far',lang:'en-US',localService:false,default:true},{name:'Near',lang:'en-GB',localService:true,default:false}];window.SpeechSynthesisUtterance=class{constructor(t){this.text=t}};
      const T=window.__tts={getVoices:()=>window.__voices,speak(u){window.__said.push([u.text,u.voice&&u.voice.name]);T.t=setTimeout(()=>u.onend(),window.__slow||60)},cancel(){clearTimeout(T.t);window.__cancelled=(window.__cancelled||0)+1},addEventListener(n,f){T.changed=f}};Object.defineProperty(window,'speechSynthesis',{value:T,configurable:true})})()` });   // never Ken's own clipboard, and never a sound: Windows speaks even when Chrome is muted
  const ev = e => p.eval(e), until = async (e, ms = 45000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(e).catch(() => false)) return true; await sleep(60); } return false; }, must = async (e, what, ms) => { if (!await until(e, ms)) throw new Error('waited in vain for ' + what); };
  const me = {
    p, ev, until, asked, lost,
    async open(before) { await p.goto(HOME); if (before) { await ev(`localStorage.setItem('four-ways-1',${JSON.stringify(JSON.stringify(before))});0`); await p.goto(HOME); } await must(`document.querySelectorAll('#t-mine .w').length>5&&!document.querySelector('[data-g]').disabled`, 'the page to be ready'); },
    click: s => ev(`(()=>{const b=document.querySelector(${JSON.stringify(s)});if(!b)throw new Error('no '+${JSON.stringify(s)});if(b.disabled)throw new Error('disabled '+${JSON.stringify(s)});b.click()})()`),
    type: (s, v) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(e.type==='checkbox'||e.type==='radio')e.checked=${JSON.stringify(v)};else e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`),
    text: s => ev(`document.querySelector(${JSON.stringify(s)})?.textContent||''`),
    kept: () => ev(`JSON.parse(localStorage.getItem('four-ways-1'))`),
    start: async i => { await me.click(`[data-begin="${i}"]`); await must(`document.querySelectorAll('#tries button')[${i}].classList.contains('on')`, 'start ' + (i + 1), 15000); await sleep(350); },
    idle: () => must(`!document.querySelector('[data-g]').disabled`, 'the page to be free'),
    async read(n) { await me.click(`[data-times="${n}"]`); await must(`/times\\. Make it forget/.test(document.getElementById('readnote')?.textContent||'')&&!document.querySelector('[data-times]').disabled&&!document.querySelector('[data-g]').disabled`, 'the reading to end'); },
    async guess(g) { const n = (await me.kept()).log.length; await me.click(`[data-g="${g}"]`); await must(`JSON.parse(localStorage.getItem('four-ways-1')).log.length===${n + 1}`, '20 stories'); return (await me.kept()).log[0]; },
    async close() { await Promise.race([p.close(), sleep(4000)]); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch { /* the system clears it */ } },
  };
  return me;
}
const overflow = `(()=>{const w=document.documentElement.clientWidth,out=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>w+1&&!e.closest('svg')&&getComputedStyle(e).position!=='absolute'}).map(e=>e.tagName+'#'+e.id+'.'+e.className);return document.documentElement.scrollWidth>w||out.length?out.slice(0,5).join(' ')||'scrolls':''})()`;

// opens a recipe, past the question about the mind it replaces
const recipes = (l, ok) => async t => { await l.ev(`document.getElementById('recbox').hidden=false`); await l.type('#rec', t); await l.click('#userec'); await sleep(200); if (await l.ev(`document.getElementById('sure').open`)) await l.click('#surego'); const s = JSON.parse(t).start.slice(0, 160); ok('no guessing while the mind is being made', await l.until(`document.querySelector('[data-g]').disabled||JSON.parse(localStorage.getItem('four-ways-1')).start===${JSON.stringify(s)}`, 3000)); await l.until(`JSON.parse(localStorage.getItem('four-ways-1')).start===${JSON.stringify(s)}&&document.getElementById('start').value===${JSON.stringify(s)}`); await l.idle(); };

const GROUPS = {
  // the six starts, done as their questions ask, must show what tests/t2-effects.test.js measured
  async 'starts 1 to 3'(l, ok) {
    await l.open(); ok('a first visit opens the gloomy mind, and both minds have written', (await l.text('#ask')).startsWith('The gloomy mind') && await l.ev(`document.querySelectorAll('#t-plain .w').length>5`));
    let r = await l.guess('more'); ok('gloomy: more sad stories', r.a <= 5 && r.b >= 9 && r.right, `${r.a}, ${r.b}`); ok('the result says so', /You guessed it/.test(await l.text('#say')) && await l.ev(`document.querySelectorAll('#d-mine .hit').length`) === r.b, await l.text('#say'));
    ok('then the start asks its next question', /Slide the push/.test(await l.text('#ask')), await l.text('#ask'));
    await l.start(1); await l.read(20); r = await l.guess('same'); ok('mean cats: a dog turns mean', r.a <= 3 && r.b >= 14, `${r.a}, ${r.b}`); ok('a wrong guess is a surprise, not a mistake', /A surprise!/.test(await l.text('#say')) && !r.right);
    await l.start(2); r = await l.guess('fewer'); ok('forgetful: Mia is gone', r.a >= 7 && r.b <= 1, `${r.a}, ${r.b}`);
  },
  async 'starts 4 and 6'(l, ok) {
    await l.open(); await l.start(3); let r = await l.guess('fewer'); ok('no ants: nobody wants anything', r.a >= 6 && r.b <= 2, `${r.a}, ${r.b}`);
    await l.start(5); await l.read(20); r = await l.guess('more'); ok('my own storyteller: Zog', r.a === 0 && r.b >= 8, `${r.a}, ${r.b}`);
    const copied = await l.ev(`[...Array(20).keys()].map(i=>{document.querySelector('[data-dot="'+i+'"]').click();const on=[...document.querySelectorAll('#t-mine .copied')].map(w=>w.textContent).join(' ');return on}).filter(Boolean)`); ok('words copied from its reading are underlined, in your mind only', copied.length > 0 && /zog/i.test(copied.join(' ')) && await l.ev(`document.querySelectorAll('#t-plain .copied').length`) === 0, copied.length);
  },
  async 'start 5'(l, ok) {
    await l.open(); await l.start(4); await l.click('#teach'); await l.until(`/The helper kept/.test(document.getElementById('samples')?.textContent||'')`); await l.idle(); ok('the helper has the day off', await l.ev(`!document.getElementById('helper').checked`) && await l.text('#s-check') === 'Nobody'); const r = await l.guess('more'); ok('please: happy without a helper', r.a <= 5 && r.b >= 10, `${r.a}, ${r.b}`);
  },
  async tools(l, ok) {
    await l.open(); await l.click('#t-mine .w:nth-of-type(3)'); ok('a word shows what else could have come', await l.until(`/in 100 tries it picked/.test(document.getElementById('pop').textContent)`) && await l.ev(`[...document.querySelectorAll('#pop .odds b')].reduce((a,b)=>a+ +b.textContent,0)`) > 40, await l.text('#pop')); await l.click('#shut'); ok('and closes', await l.ev(`document.getElementById('pop').hidden`));
    await l.type('#near', 'happy'); await l.click('#nearb'); ok('words it treats alike', await l.until(`document.querySelectorAll('#nearout .near span').length===6`) && /sad/.test(await l.text('#nearout')), await l.text('#nearout'));
    const was = await l.text('#t-mine'); await l.click('[data-part="look2"]'); ok('a part can be switched off', await l.until(`/1 part off/.test(document.getElementById('s-inside').textContent)`, 5000) && await l.until(`document.getElementById('t-mine').textContent!==${JSON.stringify(was)}`)); await l.click('[data-part="look2"]');
    await l.type('#luck-0', true); ok('no luck', await l.until(`/no luck/.test(document.getElementById('s-inside').textContent)`, 5000)); await l.type('#luck-1', true); await l.type('#push', '0'); await sleep(600); ok('with nothing changed both minds write the same', await l.until(`(()=>{const t=i=>[...document.querySelectorAll(i+' .w')].map(x=>x.textContent).join(' ');return t('#t-plain')===t('#t-mine')})()`, 8000));
    await l.click('#w-see'); await l.type('#see-note', true); await l.type('#note', 'Tim is a small green frog.'); await sleep(700); await l.until(`document.querySelectorAll('[data-saw]').length===4`); await l.click('[data-saw="1"]'); ok('what it saw: the note and the last sentence', (await l.text('#saw-1')).startsWith('Tim is a small green frog. '), await l.text('#saw-1')); await l.type('#see-all', true);
    await l.click('#w-check'); ok('every kind of rule is there once, and none is on', await l.ev(`document.querySelectorAll('#rules [data-rule]:not([id^=rx])').length`) === 4 && (await l.kept()).set.rules.length === 0 && await l.ev(`document.getElementById('teach').disabled`)); await l.type('#rw-must', 'happy'); ok('the bin shows what was thrown away, and why', await l.until(`!!document.querySelector('[data-bin]')`, 15000) && (await l.click('[data-bin]'), /no "happy" in it/.test(await l.ev(`document.querySelector('.saw').textContent`)))); 
    await l.type('#rk-short', true); await l.type('#rw-mustnt', 'ant'); await l.type('#rx-mustnt', true); const R = (await l.kept()).set.rules; ok('rules work together', JSON.stringify(R) === JSON.stringify([{ kind: 'must', words: 'happy', whole: false }, { kind: 'mustnt', words: 'ant', whole: true }, { kind: 'short', words: '', whole: false }]) && /must have “happy”; no “ant” \(whole word\); 8 words or fewer/i.test(await l.text('#s-check')) && !await l.ev(`document.getElementById('teach').disabled`), JSON.stringify(R) + await l.text('#s-check'));
    await l.type('#rw-must', ' , '); await l.type('#rw-mustnt', ''); await l.type('#rk-short', false); ok('an empty box is no rule', (await l.kept()).set.rules.length === 0 && await l.text('#s-check') === 'Nobody' && await l.ev(`document.getElementById('teach').disabled`), await l.text('#s-check'));
    await sleep(900); const line = await l.ev(`document.querySelector('[data-like="0"]').closest('#t-mine').querySelectorAll('p')[1].textContent`); await l.click('[data-like="0"]'); await l.click('#w-read'); ok('Keep puts a sentence on the reading pile', (await l.ev(`document.getElementById('lines').value`)).trim() === line.trim(), line);
    await l.click('[data-fill="zog"]'); await l.read(5); ok('it says what it has read', /4 new sentences, 5 times/.test(await l.text('#s-read')), await l.text('#s-read')); await l.click('#forget'); ok('and can forget it', await l.until(`document.getElementById('s-read').textContent==='Only the stories it came with'`, 5000));
  },
  async speaking(l, ok) {
    await l.open(); const label = w => l.text(`[data-speak="${w}"]`), lines = w => l.ev(`[...document.querySelectorAll('#t-${w} p')].map(p=>p.textContent)`), said = () => l.ev('window.__said'); ok('both stories have a Speak button', await l.ev(`[...document.querySelectorAll('[data-speak]')].every(b=>!b.hidden)`) && await label('plain') === 'Speak');
    await l.click('[data-speak="mine"]'); ok('it marks the sentence it is saying, and offers Stop', await l.ev(`document.querySelectorAll('#t-mine .now').length`) === 1 && await label('mine') === 'Stop'); await l.until(`document.querySelector('[data-speak="mine"]').textContent==='Speak'`, 5000); const s = await said(); ok('it says the whole story, as written', JSON.stringify(s.map(x => x[0])) === JSON.stringify(await lines('mine')) && s.length === 5 && !await l.ev(`document.querySelectorAll('.now').length`), JSON.stringify(s)); ok('only with a voice that lives on this computer', s.every(x => x[1] === 'Near'));
    await l.ev('window.__slow=4000;window.__said=[];0'); await l.click('[data-speak="mine"]'); await l.click('[data-speak="plain"]'); ok('the other button takes over', await label('mine') === 'Speak' && await label('plain') === 'Stop' && (await said()).length === 2); await l.click('[data-speak="plain"]'); ok('Stop stops', await label('plain') === 'Speak' && !await l.ev(`document.querySelectorAll('.now').length`));
    await l.click('[data-speak="plain"]'); await l.type('#push', '1'); ok('a new story stops the old one', await l.until(`document.querySelector('[data-speak="plain"]').textContent==='Speak'`, 5000)); await sleep(300); ok('and nothing goes on talking', (await said()).length === 3, (await said()).length);
    await l.ev('window.__voices=[window.__voices[0]];window.__tts.changed();0'); ok('with no voice of its own the button goes away', await l.ev(`[...document.querySelectorAll('[data-speak]')].every(b=>b.hidden)`));
  },
  async notebook(l, ok) {
    await l.open(); const r = await l.guess('fewer'); await l.type('#why', 'Because <b>I</b> pushed it'); ok('a guess, its result and the reason are kept', /pushed 3 toward sad/.test(await l.text('#log')) && /surprise/.test(await l.text('#log')) && /Because <b>I<\/b> pushed it/.test(await l.text('#log')), await l.text('#log')); await l.click('#copylog'); ok('the notebook can be copied', new RegExp(`Guess: fewer\\. Plain ${r.a} of 20, mine ${r.b} of 20\\.\\nWhy: Because`).test(await l.ev('window.__copied')), await l.ev('window.__copied'));
    await l.click('[data-dot="4"]'); ok('a dot opens that pair of stories', await l.ev(`document.querySelector('#t-plain .st').textContent`) === 'Tim lost his toy.');
    const k = await l.kept(); k.seed = 14; k.log = []; k.stage = 0; await l.open(k); const u = await l.guess('more'); ok('a gap that could be luck is not called a mistake', u.unsure && !u.right && /Can’t tell yet/.test(await l.text('#say')) && !/surprise|missing/.test(await l.text('#say')) && /can’t tell yet/.test(await l.text('#log')), `${u.a}, ${u.b}: ${await l.text('#say')}`); ok('and the start waits with its next question', /In how many of its stories/.test(await l.text('#ask')));
  },
  // the bug of 1 January 2027: a change in the middle of a run got into the run, and the notebook kept a false result
  async 'change in the middle'(l, ok) {
    await l.open(); const r = await l.guess('more'); const mid = async f => { const n = (await l.kept()).log.length; await l.click('[data-g="more"]'); await l.until(`document.querySelectorAll('#d-mine .hit,#d-mine .miss').length>1`); await f(); await l.until(`JSON.parse(localStorage.getItem('four-ways-1')).log.length===${n + 1}`); return (await l.kept()).log[0]; };
    const a = await mid(() => l.type('#push', '0')); ok('the push moved: the run goes on as it began', a.b === r.b && a.a === r.a && /pushed 3/.test(a.what), `${a.a}, ${a.b}; before ${r.a}, ${r.b}`); ok('and the page says so', /as it was before that/.test(await l.text('#say')) && !await l.ev(`document.getElementById('res').hidden`), await l.text('#say'));
    await l.type('#push', '3'); await sleep(400); const b = await mid(() => l.type('#count', 'the')); ok('another word to count: the run goes on with the old one', b.b === r.b && b.count === 'sad, scared, angry, cried', `${b.a}, ${b.b} ${b.count}`);
    await l.type('#count', 'sad, scared, angry, cried'); const c = await mid(() => l.click('#t-plain .w')); ok('a tapped word does not disturb it', c.a === r.a && c.b === r.b, `${c.a}, ${c.b}`);
    await l.type('#push', '1'); ok('after a run, a change puts the old result away', await l.ev(`document.getElementById('res').hidden`));
  },
  async recipes(l, ok) {
    await l.open(); await l.start(5); await l.read(20); await l.type('#mname', 'Moon <i>dragon</i>'); const r = await l.guess('more'); await l.click('#copyrec'); const recipe = await l.ev('window.__copied'); ok('a recipe is copied', JSON.parse(recipe).fourWays === 1 && JSON.parse(recipe).set.reads.length === 1);
    await l.open(); const again = await l.guess('more'); ok('after a reload it is the same mind', again.a === r.a && again.b === r.b && await l.text('#myname') === 'Moon <i>dragon</i>', `${again.a}, ${again.b}`);
    const use = recipes(l, ok);
    await l.click('#fresh'); await l.click('#surego'); await l.until(`document.getElementById('s-read').textContent==='Only the stories it came with'`); await use(recipe); const friend = await l.guess('more'); ok('a friend gets the same mind from the recipe', friend.a === r.a && friend.b === r.b, `${friend.a}, ${friend.b}`);
  },
  async 'bad recipes'(l, ok) {
    await l.open(); const use = recipes(l, ok);
    for (const bad of ['', 'hello', '{}', '[1]', 'null', '{"fourWays":1}']) { await l.type('#rec', bad); await l.click('#userec'); ok(`not a recipe: ${bad || 'nothing'}`, /doesn’t look like a recipe/.test(await l.text('#told')), await l.text('#told')); }
    const x = '<img src=x onerror="window.__hurt=1">'; await use(JSON.stringify({ fourWays: 1, name: x, start: x, count: x, set: { lines: x, reads: [{ lines: 'A cat ran.', times: 1e9 }, { lines: 7, times: 'many' }], see: { mode: 'x', note: x }, toward: x, away: x, push: 99, off: ['look9', 'work1', x], luck: 77, rules: [{ kind: 'x', words: x }, ...Array(9).fill({ kind: 'mustnt', words: 'zzz' })], tries: 1e9 } }));
    const s = (await l.kept()).set; ok('a nasty recipe is clamped', s.push === 4 && s.luck === .8 && s.tries === 10 && s.rules.map(r => r.kind + r.words.length).join() === 'must' + x.length + ',mustnt3' && s.reads[0].times === 100 && s.off.join() === 'work1' && s.see.mode === 'all', JSON.stringify({ ...s, lines: '' })); for (const w of ['read', 'see', 'inside', 'check']) await l.click('#w-' + w); await l.guess('same'); ok('and nothing in it runs', !await l.ev('window.__hurt') && await l.ev(`document.querySelectorAll('img').length`) === 0);
  },
  async 'not losing a mind'(l, ok) {
    const open = () => l.ev(`document.getElementById('sure').open`); await l.open(); await l.start(1); await l.read(20); await l.start(4); await l.click('#teach'); await l.until(`/The helper kept/.test(document.getElementById('samples')?.textContent||'')`); await l.idle(); await l.start(1); ok('going from start to start asks nothing', !await open());
    await l.type('#lines', 'The dog was kind to Mom.'); await l.type('#mname', 'Shadow'); await l.click('[data-begin="2"]'); ok('with your own sentences it asks first', await open() && /“Shadow”/.test(await l.text('#sure'))); await l.click('#surecopy'); ok('the recipe can be copied there', JSON.parse(await l.ev('window.__copied')).name === 'Shadow' && /Copied/.test(await l.text('#suretold')));
    for (const type of ['keyDown', 'keyUp']) await l.p.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300); let k = await l.kept(); ok('Escape keeps the mind', !await open() && k.name === 'Shadow' && k.set.lines === 'The dog was kind to Mom.' && k.ask === 1); await l.click('#fresh'); ok('Start again asks too', await open()); await l.click('#surekeep'); await sleep(200); ok('Keep this mind keeps it', (await l.kept()).name === 'Shadow');
    await l.click('[data-begin="2"]'); await l.click('#surego'); ok('Go on goes on', await l.until(`JSON.parse(localStorage.getItem('four-ways-1')).ask===2`, 5000) && (await l.kept()).name === '');
  },
  async widths(l, ok) {
    await l.open(); await l.guess('more');
    for (const scheme of ['light', 'dark']) { await l.p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      for (const w of [375, 720, 1280]) { await l.p.size(w, w < 500 ? 812 : 900, w < 500); const wide = []; for (const t of ['see', 'check', 'read', 'inside']) { await l.click('#w-' + t); await sleep(120); const o = await l.ev(overflow); if (o) wide.push(t + ': ' + o); } await l.ev(`document.querySelectorAll('details').forEach(d=>d.open=true)`); const o = await l.ev(overflow); if (o) wide.push('all open: ' + o); ok(`${w} wide, ${scheme}: nothing sticks out`, !wide.length, wide.join('; ')); if (pictures) { await l.ev('scrollTo(0,0)'); await sleep(200); await l.p.shot(join(pictures, `${w}-${scheme}.png`)); } await l.ev(`document.querySelectorAll('details').forEach(d=>d.open=false)`); } }
    await l.p.size(375, 812, true); await l.type('#mname', 'Shadow'); await l.click('[data-begin="2"]'); await sleep(200); ok('the question fits a phone', await l.ev(`(()=>{const r=document.getElementById('sure').getBoundingClientRect();return r.left>=0&&r.right<=375&&r.top>=0&&r.bottom<=812})()`)); if (pictures) await l.p.shot(join(pictures, '375-question.png'), false);
  },
  async 'on its own'(l, ok) {
    await l.open(); await l.start(1); await l.read(20); await l.guess('more'); const hosts = [...new Set(l.asked.filter(u => /^(http|ws)/.test(u)).map(u => new URL(u).origin))]; ok('nothing is fetched from anywhere else', hosts.length === 1 && HOME.startsWith(hosts[0]), hosts.join(' ')); ok('nothing is missing', !l.lost.length, l.lost.join(' '));
    ok('its own letters are in use', await l.ev(`document.fonts.ready.then(()=>['700 20px Gabarito','400 16px "Atkinson Hyperlegible"','700 16px "Atkinson Hyperlegible"'].every(f=>document.fonts.check(f))&&[...document.fonts].filter(f=>f.status==='loaded').length>=3)`)); ok('it has an icon', await l.ev(`new Promise(r=>{const i=new Image();i.onload=()=>r(i.width>0);i.onerror=()=>r(false);i.src=document.querySelector('link[rel=icon]').href})`));
    const t = await l.text('#times'); ok('testers see how long it took', /Ready to write after [\d.]+ seconds\. 20 pairs of stories: [\d.]+ seconds\. Reading 4 sentences 20 times: [\d.]+ seconds\./.test(t), t); await l.click('#copytimes'); await sleep(100); ok('and can copy it', await l.ev('window.__copied') === t);
  },
};

const LIMIT = 120000, names = Object.keys(GROUPS).filter(g => !only.length || only.some(o => g.includes(o))), lines = {}, queue = [...names].sort((a, b) => /recipes/.test(b) - /recipes/.test(a)); let pass = 0, fail = 0;
async function one(g) {
  const out = lines[g] = [], ok = (name, good, saw = '') => { good ? pass++ : fail++; out.push(`  ${good ? 'PASS' : 'FAIL'} ${name}${good || saw === '' ? '' : '   [' + String(saw).slice(0, 700) + ']'}`); }, t = Date.now(); let l;
  try { l = await learner(); await Promise.race([GROUPS[g](l, ok), sleep(LIMIT).then(() => { throw new Error(`stopped after ${LIMIT / 1000} seconds`); })]); ok('no errors on the page', !l.p.errors.length, l.p.errors.join(' | ')); } catch (e) { ok('ran to the end', false, e.message); } finally { await l?.close(); }
  console.log(`\n== ${g} (${((Date.now() - t) / 1000).toFixed(0)} s)\n${out.join('\n')}`);
}
await Promise.all(Array.from({ length: Math.max(1, Math.min(4, availableParallelism() >> 1)) }, async () => { while (queue.length) await one(queue.shift()); }));
console.log(`\nIN THE BROWSER: ${pass} PASS, ${fail} FAIL   ${HOME}`); process.exit(fail ? 1 : 0);
