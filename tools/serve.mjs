// A small local server:  node tools/serve.mjs [port]   then open the address it prints.
// The page needs http (a module worker does not start from a file:// page).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = normalize(join(fileURLToPath(import.meta.url), '..', '..')), port = +process.argv[2] || 8123;
const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
createServer(async (q, a) => {
  try {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), file = normalize(join(root, path.endsWith('/') ? path + 'index.html' : path));
    if (!file.startsWith(root + (root.endsWith(sep) ? '' : sep))) throw 0;
    const body = await readFile(file); a.writeHead(200, { 'content-type': type[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); a.end(body);
  } catch { a.writeHead(404); a.end('not found'); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/`));
