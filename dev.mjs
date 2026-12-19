// Local preview server. Serves ./public the way GitHub Pages does:
// /privacy resolves to privacy.html, unknown paths get 404.html.
// Usage: node dev.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const port = Number(process.argv[2] ?? process.env.PORT ?? 4173);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png',
  '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};

createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const candidates = path.endsWith('/') ? [path + 'index.html'] : [path, path + '.html'];
  for (const c of candidates) {
    const file = join(root, c);
    if (!file.startsWith(root)) break;
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      return res.end(body);
    } catch { /* try the next candidate */ }
  }
  res.writeHead(404, { 'content-type': types['.html'] });
  res.end(await readFile(join(root, '404.html')));
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
