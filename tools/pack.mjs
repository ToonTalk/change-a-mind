// Makes mind-data.js from Tiny Mind's starter files (stories260K.bin and tok512.bin, both inside
// dist/tiny-mind-starter.zip in ToonTalk/tinymind-source):
//   node tools/pack.mjs <folder with the two files> [output file]
// Weights become 16-bit floats in base64. The tests check that the packed mind is the one the numbers were measured on.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [from, out = 'mind-data.js'] = process.argv.slice(2);
if (!from) { console.error('usage: node tools/pack.mjs <folder with stories260K.bin and tok512.bin> [output file]'); process.exit(1); }
const bin = readFileSync(join(from, 'stories260K.bin')), tok = readFileSync(join(from, 'tok512.bin'));
const f = new Float32Array(bin.buffer.slice(bin.byteOffset + 28, bin.byteOffset + bin.length)), view = new DataView(new ArrayBuffer(4));
function half(x) {                                    // nearest 16-bit float, ties away from zero
  view.setFloat32(0, x); const b = view.getUint32(0), s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 127 + 15; let m = b & 0x7fffff;
  if (e >= 31) return s | 0x7c00;
  if (e <= 0) { if (e < -10) return s; m |= 0x800000; const k = 14 - e, r = m >>> k, rest = m & ((1 << k) - 1), mid = 1 << (k - 1); return s | (r + (rest >= mid ? 1 : 0)); }
  const r = (e << 10) | (m >>> 13), rest = m & 0x1fff; return s | (r + (rest >= 0x1000 ? 1 : 0));
}
const h = Uint16Array.from(f, half), b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
writeFileSync(out, `// The plain mind: Andrej Karpathy's stories260K (MIT, llama2.c), trained on TinyStories, and its 512-piece alphabet.
// Weights are stored as 16-bit floats in base64; engine.js turns them back into 32-bit floats.
export const HEAD=${JSON.stringify(bin.subarray(0, 28).toString('base64'))};
export const WEIGHTS=${JSON.stringify(b64(h))};
export const TOKENS=${JSON.stringify(tok.toString('base64'))};
`);
console.log(`${out}: ${f.length} numbers, ${tok.length} bytes of alphabet`);
