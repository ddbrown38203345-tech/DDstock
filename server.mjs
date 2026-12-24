// 本機伺服器：提供網頁與盤中即時報價。用法：npm start，然後開 http://localhost:5173
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mis } from './lib/providers.mjs';
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'web'), PORT = Number(process.env.PORT || 5173), HOST = process.env.HOST || '127.0.0.1';
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let market = null, last = { key: '', at: 0, data: [] };
async function live(ids) {
  market ??= Object.fromEntries(JSON.parse(await readFile(join(ROOT, 'data/stocks.json'), 'utf8')).rows.map(r => [r.id, r.mk])); const key = ids.join(); if (last.key === key && Date.now() - last.at < 5000) return last.data;
  const data = await mis(ids.map(id => `${market[id] === '上櫃' ? 'otc' : 'tse'}_${id}.tw`)); last = { key, at: Date.now(), data }; return data;
}
export const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), send = (s, b, t = '.json') => { res.writeHead(s, { 'Content-Type': TYPE[t] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); res.end(b); };
  try {
    if (u.pathname === '/api/ping') return send(200, '{"ok":true}');
    if (u.pathname === '/api/live') { const ids = (u.searchParams.get('ids') || '').split(',').filter(x => /^[0-9A-Z]{4,6}$/.test(x)).slice(0, 50); if (!ids.length) return send(400, '[]'); try { return send(200, JSON.stringify(await live(ids))); } catch { return send(502, '[]'); } }
    const f = normalize(join(ROOT, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname))); if (!f.startsWith(ROOT + sep)) return send(403, ''); send(200, await readFile(f), extname(f));
  } catch (e) { send(e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : 500, ''); }
});
if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(PORT, HOST, () => console.log(`DD 看盤已啟動：http://localhost:${PORT}`));
