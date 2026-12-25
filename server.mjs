// 本機伺服器：在自己的電腦上看網頁。用法：npm start，然後開 http://localhost:5173
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'web'), PORT = Number(process.env.PORT || 5173), HOST = process.env.HOST || '127.0.0.1';
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
export const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), send = (s, b, t = '.json') => { res.writeHead(s, { 'Content-Type': TYPE[t] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); res.end(b); };
  try {
    const f = normalize(join(ROOT, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname))); if (!f.startsWith(ROOT + sep)) return send(403, ''); send(200, await readFile(f), extname(f));
  } catch (e) { send(e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : 500, ''); }
});
if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(PORT, HOST, () => console.log(`DDstock 已啟動：http://localhost:${PORT}`));
