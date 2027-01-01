// node tests/run-all.js [filter]   No installs needed. The final PASS count is the build fingerprint, as in Tiny Mind.
import { readdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url)), only = process.argv[2];
let pass = 0; const failed = [];
const check = (name, ok, saw = '') => { if (ok) pass++; else failed.push(name); console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${saw === '' ? '' : '   [' + saw + ']'}`); };
for (const f of (await readdir(here)).filter(f => f.endsWith('.test.js') && (!only || f.includes(only))).sort()) {
  console.log(`\n== ${f}`); await (await import(pathToFileURL(join(here, f)).href)).run(check);
}
console.log(`\nFINGERPRINT: ${pass} PASS, ${failed.length} FAIL`);
if (failed.length) { console.log('Failed:\n  ' + failed.join('\n  ')); process.exit(1); }
