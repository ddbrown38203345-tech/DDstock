// 離線功能：一律先上網拿最新的，連不上或太慢才用上次存的
const APP = 'dd-app-1.0.0', DATA = 'dd-data', KEEP = 260, WAIT = 7000;
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'util.js', 'book.js', 'charts.js', 'kchart.js', 'pwa.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png', 'vendor/lightweight-charts.mjs', 'core/backup.js', 'core/finmind.js', 'core/forecast.js', 'core/health.js', 'core/indicators.js', 'core/indices.js', 'core/ink.js', 'core/kbars.js', 'core/ledger.js', 'core/market.js', 'core/panels.js', 'core/risk.js', 'core/screen.js', 'core/stock.js', 'core/themes.js', 'views/about.js', 'views/check.js', 'views/flow.js', 'views/gloss.js', 'views/home.js', 'views/forms.js', 'views/hold.js', 'views/indexpage.js', 'views/inst.js', 'views/log.js', 'views/map.js', 'views/more.js', 'views/parts.js', 'views/pick.js', 'views/plan.js', 'views/risk.js', 'views/settings.js', 'views/stock.js', 'views/theme.js', 'views/us.js', 'views/watch.js'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('dd-') && k !== APP && k !== DATA) await caches.delete(k); await self.clients.claim(); })()));
const save = async (name, req, res) => { const c = await caches.open(name); await c.put(req, res); if (name === DATA) { const k = await c.keys(); for (const old of k.slice(0, Math.max(0, k.length - KEEP))) await c.delete(old); } };
self.addEventListener('fetch', e => {
  const { request } = e; if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return; const isData = new URL(request.url).pathname.includes('/data/');
  const net = fetch(request).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(save(isData ? DATA : APP, request, copy).catch(() => {})); } return r; });
  e.respondWith((async () => { try { return await Promise.race([net, new Promise((_, no) => setTimeout(() => no(new Error('慢')), WAIT))]); } catch { return await caches.match(request, { ignoreSearch: true }) || net; } })());
});
