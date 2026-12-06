#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { watch } from 'node:fs';
import { join, extname, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build-posts.mjs';

const ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..'));
const PORT = Number(process.env.PORT) || 4173;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8',
};

const RELOAD_SNIPPET = `<script>
new EventSource('/__reload').onmessage = function () { location.reload(); };
</script>`;

const clients = new Set();

function notifyReload() {
  for (const res of clients) res.write('data: reload\n\n');
}

async function rebuild(reason) {
  try {
    const { written } = await build(ROOT, { dev: true });
    console.log(`  rebuilt ${written.length} file(s) — ${reason}`);
    notifyReload();
  } catch (err) {
    console.error(`\n  BUILD FAILED — ${reason}\n${err.message}\n`);
  }
}

createServer(async (req, res) => {
  let url;
  try {
    url = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 — Bad Request');
    return;
  }

  if (url === '/__reload') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write('\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
  const file = resolve(ROOT, rel);
  if (file !== ROOT && !file.startsWith(ROOT + sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 — Forbidden');
    return;
  }

  try {
    const info = await stat(file);
    if (info.isDirectory()) throw new Error('directory');
    const ext = extname(file).toLowerCase();
    let body = await readFile(file);
    if (ext === '.html') body = Buffer.concat([body, Buffer.from(RELOAD_SNIPPET)]);
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`404 — ${rel}`);
  }
}).listen(PORT, async () => {
  await rebuild('startup');

  let pending = null;
  const onChange = (label) => () => {
    clearTimeout(pending);
    pending = setTimeout(() => rebuild(label), 120);  // coalesce editor multi-writes
  };

  watch(join(ROOT, 'posts'), { recursive: true }, onChange('posts/'));
  watch(join(ROOT, 'scripts', 'templates'), { recursive: true }, onChange('templates/'));

  console.log(`\n  Dev server  http://localhost:${PORT}/`);
  console.log(`  Posts       http://localhost:${PORT}/posts.html`);
  console.log(`  Watching posts/ and scripts/templates/ — Ctrl+C to stop\n`);
});
