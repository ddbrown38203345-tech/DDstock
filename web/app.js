// 進入點：換頁、搜尋、頂端提示、離線與更新
import { $, $$, esc, load, md, pull, twDay, store, PACK, KEPT, applySettings, settings, toast, hush } from './util.js';
import { gate, recheck } from './gate.js';
import { GUEST, SAMPLE, isLink } from './lock.js';
import { INDEX } from './core/indices.js';
import { register } from './pwa.js';
import * as cloud from './cloud.js';
import * as push from './push.js';
import { SUBS, showTab } from './views/parts.js';
import { finderOf, hitRow, seen as looked } from './lookup.js';
import { setLook } from './prefs.js';
import { TIPS, helpOf } from './core/guide.js';
import { pair, pal } from './sprite.js';
import * as tape from './tape.js';
import { again } from './board.js';

applySettings();
// 從 Google 登入回來：憑證先收起來，立刻從網址列拿掉
let back = cloud.returning() ? location.hash : ''; if (back) history.replaceState(null, '', location.pathname);
// 上鎖的網站：登入、輸入密碼，或當訪客，才往下走。沒有上鎖的會直接通過。已經進得來的人在「帳號」按登入，回來時留在那一頁
back = await gate($('#view'), back); if (back) history.replaceState(null, '', '#acct');
// 用到才載入，首頁不必等 K 線元件
const V = { home: () => import('./views/home.js'), watch: () => import('./views/watch.js'), index: () => import('./views/indexpage.js'), flow: () => import('./views/flow.js'), tag: () => import('./views/tag.js'), inst: () => import('./views/inst.js'), crowd: () => import('./views/crowd.js'), map: () => import('./views/map.js'), pick: () => import('./views/pick.js'), hold: () => import('./views/hold.js'), log: () => import('./views/log.js'), plan: () => import('./views/plan.js'), risk: () => import('./views/risk.js'), more: () => import('./views/more.js'), cal: () => import('./views/cal.js'), msg: () => import('./views/msg.js'), us: () => import('./views/us.js'), check: () => import('./views/check.js'), gloss: () => import('./views/gloss.js'), macro: () => import('./views/macro.js'), crash: () => import('./views/crash.js'), exam: () => import('./views/exam.js'), set: () => import('./views/settings.js'), about: () => import('./views/about.js'), acct: () => import('./views/acct.js'), live: () => import('./views/live.js'), news: () => import('./views/news.js'), rank: () => import('./views/rank.js'), buy: () => import('./views/buy.js'), learn: () => import('./views/learn.js'), draw: () => import('./views/draw.js'), shape: () => import('./views/shape.js'), myth: () => import('./views/myth.js'), perf: () => import('./views/perf.js'), paper: () => import('./views/paper.js'), etf: () => import('./views/etf.js'), vs: () => import('./views/vs.js'), trap: () => import('./views/trap.js'), quiz: () => import('./views/quiz.js'), ver: () => import('./views/ver.js') }, SUB = { ...Object.fromEntries(Object.entries(SUBS).flatMap(([g, l]) => l.map(([k]) => [k, g]))), ...Object.fromEntries(['more', 'check', 'set', 'about', 'ver', 'acct'].map(k => [k, 'menu'])) };
let clean = null, seq = 0, tab = 'home', stamp = 0, last = null; const seen = new Map();
// 直接打開網站（網址沒有指定哪一頁）時，先看使用者選的那一頁
const START = settings().start; if (!location.hash && START !== 'home' && Object.hasOwn(V, START || '')) history.replaceState(null, '', '#' + START);
function parse() {
  let h = 'home'; try { h = decodeURIComponent(location.hash.slice(1)) || h; } catch { /* 網址打錯就回速報 */ }
  // 專用連結：鑰匙先留在網址上，這時存成書籤才有用。換頁就不見了
  if (isLink(location.hash)) h = Object.hasOwn(V, START || '') ? START : 'home';
  // 網址後面的 /k、/why 是那一頁的分頁
  const [, p, sub] = /^([^/]*)(?:\/([a-z0-9]{1,8}))?$/.exec(h) || /^(paper)\/(\d\w{3,5})$/.exec(h) || [, h]; h = p;
  // 台積電 ADR 有完整的個股頁，指數那一頁不重複；「大盤」就是加權指數那一頁
  const same = { 'i-TSM': 's-us-TSM', index: 'i-TWII' }[h]; if (same) { h = same; history.replaceState(history.state, '', '#' + h); }
  // 個股比較：#vs/2330,2454
  const w = /^vs\/([\w.,-]{1,60})$/.exec(h); if (w) return { load: V.vs, sub: w[1], tab: 'pick', key: 'vs' };
  const s = /^s-(us-)?([\w.^=-]+)$/.exec(h), i = INDEX.find(x => h === 'i-' + x.k), t = /^t-([a-z]{2,10})$/.exec(h), r = /^r-([a-z0-9]{2,8})$/.exec(h), g = /^tag-(\d{1,3})$/.exec(h);
  if (s) return { load: () => import('./views/stock.js'), arg: (s[1] ? 'US_' : '') + s[2], sub, tab, key: 's' }; if (i) return { load: () => import('./views/indexpage.js'), arg: i.k, sub, tab: 'market', key: i.k === 'TWII' ? 'i' : '' };
  if (t) return { load: () => import('./views/theme.js'), arg: t[1], tab: 'market' }; if (g) return { load: V.tag, arg: g[1], tab: 'market' }; if (r) return { load: () => import('./views/rule.js'), arg: r[1], tab: 'learn' };
  const k = Object.hasOwn(V, h) ? h : 'home'; return { load: V[k], sub, key: k, tab: SUB[k] || k, lost: k === h ? '' : h };
}
// 每一頁的說明：第一次打開時，小精靈在標題下面帶路；按 ✕ 收起來以後，標題旁邊留一個「?」，忘了隨時再按。
// 看過哪些頁整台共用，換 Gmail 不會重來。直接連到某個分頁的不自動帶，一樣按得到
function lead(box, key, auto) {
  const help = helpOf(key), h = help && $('h1', box); if (!h) return; let at = h; while (at.parentElement !== box) at = at.parentElement; if (h.closest('.lamp')) at = h; let e = null; // 標題在大卡片裡的（速報），說明緊接在標題下面，不用捲就看得到
  const q = document.createElement('button'); q.type = 'button'; q.className = 'ask'; q.setAttribute('aria-label', '這一頁怎麼看'); q.setAttribute('aria-expanded', 'false'); h.append(q);
  const shut = () => { if (Object.hasOwn(TIPS, key)) store.raw('tips', [...new Set([...store.get('tips', []), key])]); e?.remove(); e = null; q.hidden = false; q.setAttribute('aria-expanded', 'false'); };
  const show = open => {
    const [who, lines] = help; e = document.createElement('div'); at.after(e); q.setAttribute('aria-expanded', 'true');
    // 小精靈關掉的人，按了「?」照樣看得到，只是沒有圖
    if (!pal(e, who, { pose: key === 'trap' ? 'scam' : '', tag: '帶路', lines, open }, shut) && open) { e.hidden = false; e.className = 'card helpc'; e.innerHTML = `${lines.map(x => `<p><b>${esc(x.t)}</b><br>${esc(x.d)}</p>`).join('')}<button type="button" class="text">知道了</button>`; $('button', e).onclick = () => { shut(); q.focus({ preventScroll: true }); }; }
  };
  q.onclick = () => e ? shut() : show(true);
  if (auto && Object.hasOwn(TIPS, key) && !store.get('tips', []).includes(key)) { show(false); q.hidden = !e.hidden; if (e.hidden) { e.remove(); e = null; q.setAttribute('aria-expanded', 'false'); } }
}
async function route() {
  const me = ++seq, r = parse(), view = $('#view'); stale = false; notice(); hush(); if (last != null) seen.set(last, scrollY);
  // 每個瀏覽紀錄給一個編號：按上一頁時回到原本捲到的位置
  const back = history.state?.n != null; if (!back) history.replaceState({ n: ++stamp }, ''); last = history.state.n; stamp = Math.max(stamp, last);
  tab = r.tab; $$('#tabs a').forEach(a => a.dataset.t === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); $('#menu').classList.toggle('on', tab === 'menu');
  clean?.(); clean = null; const box = document.createElement('div'); box.innerHTML = `<p class="loading sp-wait" role="status">${pair('wait')}讀取資料中…</p>`; view.replaceChildren(box); scrollTo(0, 0);
  try { const c = await (await r.load()).default(box, r.arg, r.sub); if (me !== seq) { c?.(); return; } clean = c || null; lead(box, r.key, !r.sub); showTab(box); if (back && seen.get(last)) scrollTo(0, seen.get(last)); if (r.lost) toast(`沒有「${r.lost.slice(0, 20)}」這一頁，先帶你回速報`); }
  catch (e) { console.error(e); if (me !== seq) return; box.innerHTML = `<div class="card"><h1>這一頁讀不到</h1>${navigator.onLine ? '' : pair('offline')}<p style="margin-top:8px">${navigator.onLine ? '資料檔讀取失敗，可能正在更新，請稍後再試。' : '目前沒有網路，而且這一頁之前沒有開過，所以沒有存檔可以看。'}</p>${/[\u4e00-\u9fff]/.test(e.message) ? `<p class="mute">${esc(e.message)}</p>` : ''}<p class="row" style="margin-top:10px"><button class="main">再試一次</button><a class="btn" href="#home">回速報</a></p></div>`; $('button', box).onclick = route; }
  const h = $('h1', box); document.title = `${h ? h.textContent.replace(/\s+/g, ' ').trim() : '速報'}｜DDstock`;
}
addEventListener('hashchange', () => { route(); $('#view').focus({ preventScroll: true }); }); history.scrollRestoration = 'manual';

// 還能往右滑的表格，右邊淡出，看得出後面還有欄位；滑到底就不淡
const more = e => e.toggleAttribute('data-more', e.scrollWidth - e.clientWidth - e.scrollLeft > 3), wide = new ResizeObserver(L => L.forEach(x => more(x.target)));
new MutationObserver(M => { for (const m of M) for (const x of m.addedNodes) if (x.nodeType === 1) { if (x.matches('.scroll')) wide.observe(x); for (const e of $$('.scroll', x)) wide.observe(e); } }).observe($('#view'), { childList: true, subtree: true });
addEventListener('scroll', e => { if (e.target.classList?.contains('scroll')) more(e.target); }, { capture: true, passive: true });

// 頂端提示：示意資料 > 離線 > 有新資料 > 資料過舊 > 快照
let info = null, fresh = false, stale = false;
function notice() {
  // 看示意資料的，在圖示左邊提醒，清單捲到底也看得見。圖示要留著，手機放不下時只收起 DDstock 這幾個字
  const icon = (SAMPLE || info?.demo) && !$('.brand .demo') && $('.brand img');
  if (icon) {
    const tag = document.createElement('span'); tag.className = 'demo'; tag.textContent = '示意資料';
    icon.parentElement.setAttribute('aria-label', 'DDstock 示意資料，回到速報'); icon.before(tag);
  }
  const e = $('#notice'); let t = '', b = null, quiet = false; const old = info && !SAMPLE && (Date.now() - Date.parse(info.asOf + 'T14:00:00+08:00')) / 864e5 > 5 && !(twDay() < info.nextOpen); // 連假還沒開市不算過舊
  const login = ['登入', () => location.assign('./')]; if (SAMPLE) { t = '你現在是 DD 的訪客，只是來參觀，沒有建立帳號。畫面上是示意資料，不是真實行情。'; b = login; } else if (info?.demo) t = '目前顯示的是示意資料（亂數產生），不是真實行情。'; else if (!navigator.onLine) t = `目前沒有網路，顯示的是${info ? ` ${info.asOf} ` : ''}存下來的資料。`; else if (fresh) { t = '有新的資料。'; b = ['載入', () => location.reload()]; } else if (stale) { t = '已從雲端帶回其他裝置的修改。'; b = ['更新畫面', () => route()]; } else if (old) t = PACK ? `這份快照停在 ${info.asOf}，已經超過 5 天，而且不會自動更新，請先不要拿來判斷進出。` : `資料停在 ${info.asOf}，已經超過 5 天沒有更新，請先不要拿來判斷進出。`; else if (!GUEST && !KEPT && cloud.S.kind !== 'in') t = '這個瀏覽器不允許儲存，關掉頁面後，自選和持股紀錄會不見。'; else if (PACK) { t = `${info?.asOf || ''} 收盤的快照，不會自動更新`; quiet = true; }
  if (GUEST && !SAMPLE) { quiet = !t; t += '你是訪客，看的是真實行情，記的東西不會存。'; b ??= login; }
  e.hidden = !t; e.classList.toggle('quiet', quiet); e.textContent = t; if (b) { const x = document.createElement('button'); x.textContent = b[0]; x.onclick = b[1]; e.append(x); }
}
addEventListener('online', notice); addEventListener('offline', notice);
// 網頁放著沒關時，回來看就檢查有沒有新的一天
let peeked = Date.now(); addEventListener('visibilitychange', async () => { if (document.hidden || PACK || Date.now() - peeked < 6e5) return; peeked = Date.now(); try { const r = await pull('market', { cache: 'no-cache' }); if (info && r.generatedAt !== info.generatedAt) { fresh = true; notice(); } } catch { /* 離線時略過 */ } });

// 手機從主畫面打開時，往下拉就更新：盤中報價、收盤資料、其他裝置的紀錄一起看。頁面上有打到一半的字就不重新載入
async function renew() {
  if (!navigator.onLine) return '現在沒有網路'; if (!info) { location.reload(); return ''; }
  const [r, B] = await Promise.all([pull('market', { cache: 'no-cache' }), again(info.asOf), cloud.run()]); peeked = Date.now();
  if (r.generatedAt !== info.generatedAt) { if (!$$('#view :is(input,textarea)').some(x => !['checkbox', 'radio'].includes(x.type) && x.value !== x.defaultValue)) { location.reload(); return ''; } fresh = true; notice(); return '有新的資料，按上面的「載入」'; }
  return SAMPLE ? '示意資料不會更新' : B ? `已更新，${B.word}` : `已經是最新，${md(info.asOf)} 收盤`;
}
if (!PACK && (matchMedia('(display-mode: standalone)').matches || navigator.standalone)) import('./pull.js').then(m => m.pullable(renew), () => { /* 讀不到就沒有這個手勢，其他照常 */ });
// 手機鍵盤打開時，貼在底部的小視窗要移到鍵盤上面。兩指放大時不算
const vv = globalThis.visualViewport, lift = () => document.documentElement.style.setProperty('--kb', `${vv.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop))}px`);
vv?.addEventListener('resize', lift); vv?.addEventListener('scroll', lift);

// 其他裝置的修改同步進來：沒在輸入、也不是在看線圖時直接重畫，否則讓使用者自己按
addEventListener('dd:synced', () => { applySettings(); const a = document.activeElement; if (parse().arg == null && !(a?.closest('#view') && a.matches('input,textarea,select')) && !$('dialog[open]')) route(); else { stale = true; notice(); } });
// 同步沒有成功、或要他選怎麼合併時，三條線上面放一個點；細節在選單裡
cloud.watch(S => { const e = $('#menu'), bad = S.kind === 'in' && (S.err || S.ask) || S.kind === 'out' && store.get('space', null); e.classList.toggle('bad', !!bad); e.setAttribute('aria-label', `選單：收藏、畫面、學習、設定${bad ? '。同步需要你看一下' : ''}`); });

(async () => {
  route(); load('market').then(m => { info = m; $('#asof').textContent = `資料日 ${info.asOf}`; notice(); }).catch(() => { /* 由各頁顯示錯誤 */ });
  // 搜尋：股票、美股、指數、族群、策略與頁面；還沒打字時，列出最近看過的
  const q = $('#q'), hits = $('#hits'), close = () => { hits.hidden = true; }, put = h => { hits.innerHTML = h; hits.hidden = !h; };
  const find = async () => {
    const t = q.value.trim(), f = await finderOf().catch(() => null); if (q.value.trim() !== t || document.activeElement !== q) return null; if (!f) { put('<li class="none">資料還沒讀到，請稍後再試</li>'); return null; }
    if (!t) { const L = looked.get().map(id => f.at.get(id)).filter(Boolean).slice(0, 8); put(L.length ? `<li class="none">最近看過</li>${L.map(x => hitRow(x)).join('')}` : ''); return null; }
    const r = f.search(t); put(r.hits.length ? r.hits.map(x => hitRow(x)).join('') : `<li class="none">找不到「${esc(t.slice(0, 20))}」${r.near.length ? '，你是不是要找：' : '。可以打股號、名稱，或「費半」「記憶體」這樣的詞'}</li>${r.near.map(x => hitRow(x)).join('')}`); return r.hits[0] || null;
  };
  q.addEventListener('input', find); q.addEventListener('focus', find); $('#search').addEventListener('submit', async e => { e.preventDefault(); const x = await find(); if (!x) return; location.hash = x.href; q.value = ''; close(); q.blur(); });
  $('#search').addEventListener('keydown', e => { const A = $$('#hits a'), i = A.indexOf(document.activeElement); if (e.key === 'Escape') { close(); if (i >= 0) { q.focus(); close(); } } else if (e.key === 'ArrowDown' && A.length) { e.preventDefault(); A[Math.min(A.length - 1, i + 1)].focus(); } else if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); if (i) A[i - 1].focus(); else q.focus(); } });
  document.addEventListener('click', e => { if (e.target.closest('#hits a')) { q.value = ''; close(); } else if (!e.target.closest('#search')) close(); const tr = e.target.closest('tr[data-go]'); if (tr && !e.target.closest('a,button,select,input')) location.hash = tr.dataset.go; });
  // 頭貼讀不到：拿掉，露出底下的字
  document.addEventListener('error', e => { if (e.target.matches?.('.av img')) e.target.remove(); }, true);
  // 全站共用的小按鈕：名詞解釋、手機清單的「全部欄位」、展開收起來的列
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-tm],[data-wide],[data-unfold]'); if (!b) return; const d = b.dataset;
    if (d.tm) { e.preventDefault(); import('./term.js').then(m => m.explain(b)); }
    else if ('wide' in d) { const on = !store.get('wide', 0); store.raw('wide', on ? 1 : 0); $$('.lst').forEach(x => x.classList.toggle('wide', on)); $$('[data-wide]').forEach(x => x.setAttribute('aria-pressed', on)); }
    else { const w = b.closest('[data-fold]'); $$('[data-x]', w).forEach(x => { x.hidden = false; }); b.closest('p').remove(); }
  });
  // 左上角的三條線：按了才載入。字級、深淺、簡易或專業的按鈕，選單和各頁共用
  $('#menu').onclick = e => { const b = e.currentTarget; import('./menu.js').then(M => M.openMenu(b)).catch(() => toast('選單讀不到，請檢查網路')); };
  document.addEventListener('click', e => { const k = e.target.closest('[data-look]')?.dataset.look.split(':'); if (!k) return; setLook(...k); if (k[0] === 'mode' && !e.target.closest('.seg')) toast(k[1] === 'easy' ? '已切換到簡易版，只留結論和該做什麼' : '已切換到專業版，顯示全部數據'); });
  // 「/」快速搜尋
  addEventListener('keydown', e => { if (e.key === '/' && !e.target.closest?.('input,textarea,select')) { e.preventDefault(); q.focus(); } });
  tape.start().catch(() => { /* 讀不到就不放這一列 */ }); tape.bell(); setTimeout(() => tape.collect().catch(() => { /* 下次再整理 */ }), 1500); // 等畫面先出來
  register(); if (GUEST) return; const said = cloud.noted(); if (said) toast(said); cloud.start(back).then(recheck); push.start();
})();
