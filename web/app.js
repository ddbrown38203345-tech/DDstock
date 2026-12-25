// 進入點：換頁、搜尋、頂端提示、離線與更新
import { $, $$, esc, load, pull, go, px, all, store, settings, PACK, KEPT, applySettings, toast } from './util.js';
import { gate } from './lock.js';
import { INDEX } from './core/indices.js';
import { register } from './pwa.js';
import * as cloud from './cloud.js';
import { showTab } from './views/parts.js';

applySettings();
// 從 Google 登入回來：憑證先收起來，立刻從網址列拿掉
const back = cloud.returning() ? location.hash : ''; if (back) history.replaceState(null, '', location.pathname + '#acct');
// 上鎖的網站：密碼對了才往下走。沒有上鎖的會直接通過
await gate($('#view'));
// 用到才載入，首頁不必等 K 線元件
const V = { home: () => import('./views/home.js'), watch: () => import('./views/watch.js'), flow: () => import('./views/flow.js'), inst: () => import('./views/inst.js'), map: () => import('./views/map.js'), pick: () => import('./views/pick.js'), hold: () => import('./views/hold.js'), log: () => import('./views/log.js'), plan: () => import('./views/plan.js'), risk: () => import('./views/risk.js'), more: () => import('./views/more.js'), cal: () => import('./views/cal.js'), us: () => import('./views/us.js'), check: () => import('./views/check.js'), gloss: () => import('./views/gloss.js'), set: () => import('./views/settings.js'), about: () => import('./views/about.js'), acct: () => import('./views/acct.js'), live: () => import('./views/live.js'), news: () => import('./views/news.js'), learn: () => import('./views/learn.js'), shape: () => import('./views/shape.js') }, SUB = { news: 'home', learn: 'pick', shape: 'pick', inst: 'flow', map: 'flow', live: 'hold', log: 'hold', plan: 'hold', risk: 'hold', cal: 'more', us: 'more', check: 'more', gloss: 'more', set: 'more', about: 'more', acct: 'more' };
let clean = null, seq = 0, tab = 'home', stamp = 0, last = null; const seen = new Map();
function parse() {
  let h = 'home'; try { h = decodeURIComponent(location.hash.slice(1)) || h; } catch { /* 網址打錯就回速報 */ } const s = /^s-(us-)?([\w.^=-]+)$/.exec(h), i = INDEX.find(x => h === 'i-' + x.k), t = /^t-([a-z]{2,10})$/.exec(h), r = /^r-([a-z0-9]{2,8})$/.exec(h);
  if (s) return { load: () => import('./views/stock.js'), arg: (s[1] ? 'US_' : '') + s[2], tab: s[1] && tab === 'home' ? 'more' : tab }; if (i) return { load: () => import('./views/indexpage.js'), arg: i.k, tab: 'index' };
  if (t) return { load: () => import('./views/theme.js'), arg: t[1], tab: 'flow' }; if (r) return { load: () => import('./views/rule.js'), arg: r[1], tab: 'pick' };
  const k = V[h] ? h : 'home'; return { load: V[k], tab: SUB[k] || k };
}
async function route() {
  const me = ++seq, r = parse(), view = $('#view'); stale = false; notice(); if (last != null) seen.set(last, scrollY);
  // 每個瀏覽紀錄給一個編號：按上一頁時回到原本捲到的位置
  const back = history.state?.n != null; if (!back) history.replaceState({ n: ++stamp }, ''); last = history.state.n; stamp = Math.max(stamp, last);
  tab = r.tab; $$('#tabs a').forEach(a => a.dataset.t === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  clean?.(); clean = null; const box = document.createElement('div'); box.innerHTML = '<p class="loading" role="status">讀取資料中…</p>'; view.replaceChildren(box); scrollTo(0, 0);
  try { const c = await (await r.load()).default(box, r.arg); if (me !== seq) { c?.(); return; } clean = c || null; showTab(box); if (back && seen.get(last)) scrollTo(0, seen.get(last)); }
  catch (e) { console.error(e); if (me !== seq) return; box.innerHTML = `<div class="card"><h1 style="font-size:22px">這一頁讀不到</h1><p style="margin-top:8px">${navigator.onLine ? '資料檔讀取失敗，可能正在更新，請稍後再試。' : '目前沒有網路，而且這一頁之前沒有開過，所以沒有存檔可以看。'}</p><p class="mute">${esc(e.message)}</p><p class="row" style="margin-top:10px"><button class="main">再試一次</button><a class="btn" href="#home">回速報</a></p></div>`; $('button', box).onclick = route; }
  const h = $('h1', box); document.title = `${h ? h.textContent.replace(/\s+/g, ' ').trim() : '速報'}｜DDstock`;
}
addEventListener('hashchange', () => { route(); $('#view').focus({ preventScroll: true }); }); history.scrollRestoration = 'manual';

// 頂端提示：示意資料 > 離線 > 有新資料 > 資料過舊 > 快照
let info = null, fresh = false, stale = false;
function notice() {
  const e = $('#notice'); let t = '', b = null; const old = info && (Date.now() - Date.parse(info.asOf + 'T14:00:00+08:00')) / 864e5 > 5 && !(new Date(Date.now() + 288e5).toISOString().slice(0, 10) < info.nextOpen); // 連假還沒開市不算過舊
  if (info?.demo) t = '目前顯示的是示意資料（亂數產生），不是真實行情。'; else if (!navigator.onLine) t = `目前沒有網路，顯示的是${info ? ` ${info.asOf} ` : ''}存下來的資料。`; else if (fresh) { t = '有新的資料。'; b = ['載入', () => location.reload()]; } else if (stale) { t = '已從雲端帶回其他裝置的修改。'; b = ['更新畫面', () => route()]; } else if (old) t = PACK ? `這份快照停在 ${info.asOf}，已經超過 5 天，而且不會自動更新，請先不要拿來判斷進出。` : `資料停在 ${info.asOf}，已經超過 5 天沒有更新，請先不要拿來判斷進出。`; else if (!KEPT && cloud.S.kind !== 'in') t = '這個瀏覽器不允許儲存，關掉頁面後，自選和持股紀錄會不見。'; else if (PACK) t = `這是 ${info?.asOf || ''} 收盤的快照，只收追蹤名單的股票，不會自動更新。`;
  e.hidden = !t; e.textContent = t; if (b) { const x = document.createElement('button'); x.textContent = b[0]; x.onclick = b[1]; e.append(x); }
}
addEventListener('online', notice); addEventListener('offline', notice);
// 網頁放著沒關時，回來看就檢查有沒有新的一天
let looked = Date.now(); addEventListener('visibilitychange', async () => { if (document.hidden || PACK || Date.now() - looked < 6e5) return; looked = Date.now(); try { const r = await pull('market', { cache: 'no-cache' }); if (info && r.generatedAt !== info.generatedAt) { fresh = true; notice(); } } catch { /* 離線時略過 */ } });

// 其他裝置的修改同步進來：沒在輸入、也不是在看線圖時直接重畫，否則讓使用者自己按
addEventListener('dd:synced', () => { applySettings(); const a = document.activeElement; if (parse().arg == null && !(a?.closest('#view') && a.matches('input,textarea,select')) && !$('dialog[open]')) route(); else { stale = true; notice(); } });
cloud.watch(S => { const e = $('#me'), n = S.claude ? '我' : S.who?.name || S.who?.email || ''; e.innerHTML = S.kind === 'in' ? `<span class="av">${esc([...n][0] || '我')}</span>${S.err || S.ask ? '<i></i>' : ''}` : S.kind === 'wait' ? '…' : '登入'; e.setAttribute('aria-label', S.kind === 'in' ? `帳號：${n}，${S.ask ? '需要你選擇怎麼合併' : S.err ? '同步沒有成功' : S.busy ? '同步中' : '已同步'}` : '登入與同步'); });

(async () => {
  route(); load('market').then(m => { info = m; $('#asof').textContent = `資料日 ${info.asOf}`; notice(); }).catch(() => { /* 由各頁顯示錯誤 */ });
  // 搜尋：股票、美股與指數
  const q = $('#q'), hits = $('#hits'); let list = null;
  const find = async () => {
    const t = q.value.trim().toUpperCase(); if (!t) { hits.hidden = true; return; } list ??= [...INDEX.map(x => ({ id: x.k, name: x.name, href: '#i-' + x.k, amt: 1e6 })), ...Object.values(await all().catch(() => ({}))).map(r => ({ ...r, href: go(r.id) }))]; if (q.value.trim().toUpperCase() !== t) return;
    const r = list.filter(s => s.id.toUpperCase().startsWith(t) || s.name.toUpperCase().includes(t)).sort((a, b) => (b.id === t) - (a.id === t) || b.name.startsWith(t) - a.name.startsWith(t) || (b.amt || 0) - (a.amt || 0)).slice(0, 12); hits.hidden = false; hits.innerHTML = r.map(s => `<li><a href="${s.href}"><span><b>${esc(s.name)}</b> ${esc(s.id)}</span><span class="num">${s.c == null ? '指數' : px(s.c)}</span></a></li>`).join('') || '<li class="mute" style="padding:10px">找不到這檔股票</li>';
  };
  const close = () => { hits.hidden = true; }; q.addEventListener('input', find); q.addEventListener('focus', find); $('#search').addEventListener('submit', async e => { e.preventDefault(); await find(); const a = $('#hits a'); if (a) { location.hash = a.getAttribute('href'); q.value = ''; } close(); q.blur(); });
  $('#search').addEventListener('keydown', e => { const A = $$('#hits a'), i = A.indexOf(document.activeElement); if (e.key === 'Escape') { close(); q.focus(); } else if (e.key === 'ArrowDown' && A.length) { e.preventDefault(); A[Math.min(A.length - 1, i + 1)].focus(); } else if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); i ? A[i - 1].focus() : q.focus(); } });
  document.addEventListener('click', e => { if (e.target.closest('#hits a')) { q.value = ''; close(); } else if (!e.target.closest('#search')) close(); const tr = e.target.closest('tr[data-go]'); if (tr && !e.target.closest('a,button,select,input')) location.hash = tr.dataset.go; });
  // 簡易／專業切換：只換樣式，不必重畫，捲到的位置也不會跑掉
  document.addEventListener('click', e => { const k = e.target.closest('[data-set-mode]')?.dataset.setMode; if (!k) return; if (!store.set('set', { ...settings(), mode: k })) return toast('瀏覽器不允許儲存設定'); applySettings(); $$('[data-set-mode][aria-pressed]').forEach(x => x.setAttribute('aria-pressed', x.dataset.setMode === k)); dispatchEvent(new Event('scroll')); toast(k === 'easy' ? '已切換到簡易版，只留結論和該做什麼' : '已切換到專業版，顯示全部數據'); });
  // 「/」快速搜尋
  addEventListener('keydown', e => { if (e.key === '/' && !e.target.closest?.('input,textarea,select')) { e.preventDefault(); q.focus(); } });
  register(); cloud.start(back);
})();
