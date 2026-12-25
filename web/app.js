import { $, $$, esc, load, go, px, PACK } from './util.js';
import home from './views/home.js';
import flow from './views/flow.js';
import pick from './views/pick.js';
import stock from './views/stock.js';
import risk from './views/risk.js';
import us from './views/us.js';
import check from './views/check.js';

const V = { home, flow, pick, risk, us, check }; let clean = null, seq = 0;
async function route() {
  const me = ++seq, h = location.hash.slice(1) || 'home', id = /^s-(us-)?([\w.-]+)$/.exec(h), view = $('#view');
  const tab = id ? (id[1] ? 'us' : 'pick') : V[h] ? h : 'home'; $$('#tabs a').forEach(a => a.dataset.t === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  clean?.(); clean = null; const box = document.createElement('div'); box.innerHTML = '<p class="loading">讀取資料中…</p>'; view.replaceChildren(box); scrollTo(0, 0);
  try { const c = id ? await stock(box, (id[1] ? 'US_' : '') + id[2]) : await V[tab](box); if (me !== seq) c?.(); else clean = c || null; }
  catch (e) { console.error(e); if (me === seq) box.innerHTML = `<div class="card"><h2>這一頁的資料讀不到</h2><p>${esc(e.message)}</p><p class="mute">如果是第一次使用，請先執行 npm run data 產生資料。</p><p><a class="btn" href="#home">回速報</a></p></div>`; }
}
addEventListener('hashchange', route);

(async () => {
  try {
    const m = await load('market'); $('#asof').textContent = `資料日 ${m.asOf}`; const days = (Date.now() - Date.parse(m.asOf + 'T14:00:00+08:00')) / 864e5, no = $('#notice');
    if (PACK) { no.hidden = false; no.textContent = `這是 ${m.asOf} 收盤的快照，不會自動更新。`; }
    if (m.demo) { no.hidden = false; no.textContent = '目前顯示的是示意資料（亂數產生），不是真實行情。'; } else if (days > 5) { no.hidden = false; no.textContent = `資料停在 ${m.asOf}，已經超過 5 天沒有更新，請先不要拿來判斷進出。`; }
  } catch { /* 由各頁顯示錯誤 */ }
  route();
  // 搜尋
  const q = $('#q'), hits = $('#hits'); let list = null;
  const find = async () => { const t = q.value.trim().toUpperCase(); if (!t) { hits.hidden = true; return; } list ??= await Promise.all([load('stocks'), load('us')]).then(([a, b]) => [...a.rows, ...b.rows]); const r = list.filter(s => s.id.startsWith(t) || s.name.toUpperCase().includes(t)).sort((a, b) => (b.id === t) - (a.id === t) || (b.amt || 0) - (a.amt || 0)).slice(0, 12); hits.hidden = false; hits.innerHTML = r.map(s => `<li><a href="${go(s.id)}"><span><b>${esc(s.name)}</b> ${esc(s.id)}</span><span class="num">${px(s.c)}</span></a></li>`).join('') || '<li class="mute" style="padding:10px">找不到這檔股票</li>'; };
  q.addEventListener('input', find); q.addEventListener('focus', find); $('#search').addEventListener('submit', e => { e.preventDefault(); const a = $('#hits a'); if (a) location.hash = a.getAttribute('href'); hits.hidden = true; q.blur(); });
  document.addEventListener('click', e => { if (!e.target.closest('#search') || e.target.closest('#hits a')) hits.hidden = true; const tr = e.target.closest('tr[data-go]'); if (tr && !e.target.closest('a,button')) location.hash = tr.dataset.go; });
  if ('serviceWorker' in navigator && location.protocol === 'https:' && window.top === window) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
