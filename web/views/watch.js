// 自選：台股和美股分開看，分群組、自己排順序、K 線牆、到價提醒
import { $, $$, esc, load, loadK, n, px, delta, money, act, go, all, lists, alarms, trail, toast, store, fileOf, md, RANK, chipWord } from '../util.js';
import { mini } from '../charts.js';
import { adjust, resample } from '../core/kbars.js';
import { mine } from '../book.js';
import { stockField, bindStock, stockOf } from '../lookup.js';
import { listTable, nameCell, sortRows, wideBtn, easyNote } from './parts.js';
import { bellForm } from './forms.js';

const COLS = [['c', '收盤', r => px(r.c), null, 'a'], ['chg', '漲跌', r => delta(r.chg), null, 'b'], ['act', '燈號', r => act(r.act), r => RANK[r.act], 'c'], ['cv', '籌碼', r => chipWord(r.cv), null, 'c'], ['score', '綜合', r => n(r.score), null, 'pro'], ['risk', '風險', r => n(r.risk), null, 'pro'], ['r20', '近 20 日', r => delta(r.r20, 1), null, 'pro'], ['f5', '外資 5 日（億）', r => money(r.f5), null, 'pro m'], ['t5', '投信 5 日（億）', r => money(r.t5), null, 'pro m'], ['pe', '本益比', r => n(r.pe, 1), null, 'pro m']];

// 按住把手上下拉就換位置；用鍵盤時按上下鍵。done 拿到新的順序
function sorter(ul, done) {
  let li = null; const mid = x => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }, save = () => done([...ul.children].map(x => x.dataset.id));
  const move = e => { const p = li.previousElementSibling, q = li.nextElementSibling; if (p && e.clientY < mid(p)) ul.insertBefore(li, p); else if (q && e.clientY > mid(q)) ul.insertBefore(q, li); }, end = () => { li.classList.remove('on'); li = null; for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) removeEventListener(k, f); save(); };
  ul.addEventListener('pointerdown', e => { const g = e.target.closest('[data-grip]'); if (!g || li) return; e.preventDefault(); li = g.closest('li'); li.classList.add('on'); addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end); });
  ul.addEventListener('keydown', e => { const g = e.target.closest('[data-grip]'), x = g?.closest('li'), up = e.key === 'ArrowUp'; if (!x || !up && e.key !== 'ArrowDown') return; e.preventDefault(); const y = up ? x.previousElementSibling : x.nextElementSibling; if (!y) return; if (up) ul.insertBefore(x, y); else ul.insertBefore(y, x); g.focus(); save(); });
}

const US_COLS = COLS.filter(c => !['cv', 'score', 'f5', 't5', 'pe'].includes(c[0])); // 美股沒有籌碼和本益比
const isUS = id => !/^\d/.test(id), MK = [['tw', '台股'], ['us', '美股']];

export default async function (box, _, sub) {
  const [by, m] = await Promise.all([all(), load('market')]), st = { view: 'list', unit: 'D', sort: '', dir: -1, mk: 'tw', ...store.get('watch', {}) }, held = new Set(mine.calc().hold.map(h => h.id)); let io = null, editing = false;
  box.innerHTML = `<div class="row between"><h1>自選股</h1><span id="ms"></span></div>
  <div class="chips slide" id="gs" style="margin-top:14px"></div>
  <form class="row addf" id="add">${stockField('ai', '加入股票')}<button class="main">加入</button></form>
  <div class="row" id="gt" style="margin:12px 0;gap:8px"></div><div id="out"></div>
  <section id="alh"><h2>提醒</h2><p class="mute">每天收盤資料更新後檢查，打開網頁就會看到。想收到手機通知，到<a href="#set">設定</a>打開推播，價位和漲跌幅盤中也會檢查。</p><form class="row addf" id="alf">${stockField('ax', '要提醒哪一檔')}<button>設提醒</button></form><div id="al" style="margin-top:12px"></div></section>${easyNote('綜合分數、風險、本益比、法人買賣這些欄位')}`;

  // 一個群組裡可以兩種都有，但一次只看一種；只有其中一種的時候就直接看那一種
  const side = g => { const has = MK.filter(([k]) => g.ids.some(id => isUS(id) === (k === 'us'))).map(x => x[0]); return has.length === 1 ? has[0] : st.mk; }, only = (g, k = side(g)) => g.ids.filter(id => isUS(id) === (k === 'us'));
  let shown, shownAlerts;
  const cur = () => { const W = lists.all(); return [W, W.g[W.cur]]; }, name = id => by[id]?.name || id;
  const keep = W => { if (lists.save(W)) shown = JSON.stringify(W); else toast('瀏覽器不允許儲存'); };
  // 編輯工具的位置和群組編號來自上一次繪製。其他分頁已經動過時，先重畫再讓使用者操作。
  const stale = () => {
    if (shown === JSON.stringify(lists.all())) return false;
    draw(); toast('自選已有變動，請重新確認'); return true;
  };
  const undoable = (t, fn) => {
    const W = lists.all(); fn(W);
    const result = lists.commit(W, t, () => { if (box.isConnected) draw(); }); draw(); toast(...result);
  };
  function draw() {
    const [W, g] = cur(), out = $('#out', box), any = g.ids.length > 0, mk = side(g), ids = only(g, mk), cols = mk === 'us' ? US_COLS : COLS; io?.disconnect(); store.set('watch', st); if (!any) editing = false;
    shown = JSON.stringify(W);
    $('#ms', box).innerHTML = any ? `<span class="seg" role="group" aria-label="市場">${MK.map(([k, t]) => `<button data-mk="${k}" aria-pressed="${k === mk}" ${only(g, k).length ? '' : 'disabled'}>${t}（${only(g, k).length}）</button>`).join('')}</span>` : '';
    $('#gs', box).innerHTML = W.g.map((x, i) => `<button data-g="${i}" aria-pressed="${i === W.cur}">${esc(x.n)}（${x.ids.length}）</button>`).join('') + '<button data-x="new">＋ 新群組</button>';
    $('#gt', box).innerHTML = editing ? `<button data-x="name">改名稱</button>${W.g.length > 1 ? '<button data-x="drop">刪除群組</button>' : ''}<span style="flex:1"></span><button class="main" data-x="done">完成</button>` : `<span class="seg" role="group" aria-label="顯示方式"><button data-v="list" aria-pressed="${st.view === 'list'}">清單</button><button data-v="wall" aria-pressed="${st.view === 'wall'}">K 線牆</button></span>${st.view === 'wall' ? `<span class="seg" role="group" aria-label="K 線週期">${[['D', '日線'], ['W', '週線'], ['M', '月線']].map(([k, t]) => `<button data-u="${k}" aria-pressed="${st.unit === k}">${t}</button>`).join('')}</span>` : any ? wideBtn() : ''}<span style="flex:1"></span>${any || W.g.length > 1 ? '<button data-x="edit">編輯</button>' : ''}`;
    if (!any) { out.innerHTML = `<div class="card"><p>這個群組還沒有股票。在上面輸入代號或名稱，或到任何個股頁按「☆ 自選」。</p><p style="margin-top:10px"><a class="btn" href="#pick">去選股</a></p></div>`; return; }
    if (editing) {
      out.innerHTML = `<ul class="card ed">${ids.map(id => `<li data-id="${esc(id)}"><button type="button" data-grip aria-label="調整 ${esc(name(id))} 的順序：按住上下拉，或按上下鍵">≡</button><span><b>${esc(name(id))}</b> <small>${esc(id)}</small></span><button type="button" data-top>置頂</button>${W.g.length > 1 ? `<select data-mv aria-label="把 ${esc(name(id))} 移到"><option value="">移到…</option>${W.g.map((x, i) => i === W.cur ? '' : `<option value="${i}">${esc(x.n)}</option>`).join('')}</select>` : ''}<button type="button" data-del aria-label="移除 ${esc(name(id))}">移除</button></li>`).join('')}</ul><small>按住 ≡ 上下拉就能換順序。</small>`;
      sorter($('.ed', out), to => { if (stale()) return; const [W2, g2] = cur(), q = [...to]; g2.ids = g2.ids.map(id => isUS(id) === (mk === 'us') ? q.shift() : id); keep(W2); }); return;
    }
    const R = sortRows(ids.map(id => by[id]).filter(Boolean), cols, st), day = mk === 'us' ? R.map(r => r.asOf).sort().at(-1) || m.asOf : m.asOf, up = R.filter(r => r.chg > 0).length, dn = R.filter(r => r.chg < 0).length, ok = R.filter(r => r.act === 'buy').length, gone = ids.filter(id => !by[id]); trail.set(R.map(r => r.id));
    const line = `<p class="mute" style="margin-bottom:10px">${md(day)} 收盤，${mk === 'us' ? '美股' : '台股'}有 <span class="up">${up} 檔漲</span>、<span class="dn">${dn} 檔跌</span>，${ok ? `其中 ${ok} 檔可以分批買` : '目前沒有可以買的'}。${gone.length ? `找不到資料的有 ${esc(gone.join('、'))}，可能已經下市。` : ''}</p>`;
    if (st.view === 'list') out.innerHTML = line + listTable({ first: r => nameCell(r, held.has(r.id) ? ' <span class="tag">持有</span>' : ''), cols, rows: R, st, href: r => go(r.id) }) + `<small>${st.sort ? '再按一次欄位名稱會反過來排，按第三次回到你自己排的順序。' : '按欄位名稱可以排序；要改自己的順序，按「編輯」。'}<span class="pro">綜合分數越高越好，風險分數越低越穩。</span></small>`;
    else {
      out.innerHTML = `${line}<div class="wall">${R.map(r => `<a href="${go(r.id)}" data-w="${esc(r.id)}"><span class="row between"><span><b>${esc(r.name)}</b> <small>${esc(r.id)}</small></span><span>${delta(r.chg)}</span></span><span class="row between"><small>${px(r.c)}${r.cv == null ? '' : `　籌碼 ${chipWord(r.cv)}`}</small>${act(r.act)}</span><div data-c style="height:150px"></div></a>`).join('')}</div>`;
      // 捲到才載入，檔數多也不會卡
      io = new IntersectionObserver(es => es.filter(e => e.isIntersecting).forEach(async e => { io.unobserve(e.target); const el = $('[data-c]', e.target); try { const K = await loadK(fileOf(e.target.dataset.w)); if (el.isConnected) mini(el, resample(adjust(K.bars, K.factor), st.unit).bars, { h: 150, count: st.unit === 'D' ? 80 : 60, label: 'K 線縮圖' }); } catch { el.innerHTML = '<p class="mute">沒有 K 線資料</p>'; } }), { rootMargin: '200px' }); $$('[data-w]', out).forEach(a => io.observe(a));
    }
  }
  function drawAl() {
    shownAlerts = alarms.all();
    const A = shownAlerts.map((a, i) => ({ a, i, r: by[a.id], hit: alarms.hit(a, by[a.id]) })).sort((x, y) => y.hit - x.hit);
    $('#al', box).innerHTML = !A.length ? '<p class="card">還沒有設定提醒。</p>' : `<ul class="card als">${A.map(({ a, i, r, hit }) => `<li><span><a href="${go(a.id)}"><b>${esc(r?.name || a.id)}</b></a>　${esc(alarms.say(a))}<br>${hit ? `<b class="serious">到了</b> <small>${esc(alarms.now(a, r))}</small>` : `<small>${r ? `${esc(alarms.gap(a, r))}，現在 ${px(r.c)}` : '沒有資料'}</small>`}</span><button data-ad="${i}" aria-label="刪除提醒：${esc(r?.name || a.id)}${esc(alarms.say(a))}">刪除</button></li>`).join('')}</ul>`;
  }
  const ask = (label, value, fn) => { const f = document.createElement('form'); f.className = 'card row addf'; f.innerHTML = `<label for="nm">${label}<input id="nm" maxlength="12" value="${esc(value)}"></label><button class="main">存起來</button><button type="button">取消</button>`; $('#gt', box).replaceChildren(f); $('#nm', f).select(); f.onsubmit = e => { e.preventDefault(); const v = $('#nm', f).value.trim(); if (v && !stale()) fn(v); draw(); }; $('button[type=button]', f).onclick = draw; };
  const add = r => {
    if (stale()) return;
    const i = $('#ai', box);
    if (!r) return toast(i.value.trim() ? '找不到這檔股票，請從清單裡選' : '先輸入代號或名稱');
    const [W, g] = cur(); let result;
    if (g.ids.includes(r.id)) result = [`${r.name} 已經在這個群組`];
    else {
      g.ids.push(r.id); result = lists.commit(W, `已加入 ${r.name}`, () => { if (box.isConnected) draw(); });
      if (!result[1]) return toast(...result);
    }
    st.mk = isUS(r.id) ? 'us' : 'tw'; i.value = ''; draw(); toast(...result);
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, id = b.closest('.ed li')?.dataset.id, [W, g] = cur();
    if ((d.g != null || d.x || 'top' in d || 'del' in d) && stale()) return;
    if (d.g != null) { store.raw('wcur', +d.g); editing = false; draw(); } else if (d.mk) { st.mk = d.mk; draw(); $(`[data-mk="${d.mk}"]`, box)?.focus(); } else if (d.v) { st.view = d.v; draw(); } else if (d.u) { st.unit = d.u; draw(); }
    // 排序按三次：大到小、小到大、回到自己排的順序
    else if (d.sort) { if (st.sort !== d.sort) { st.sort = d.sort; st.dir = -1; } else if (st.dir < 0) st.dir = 1; else { st.sort = ''; st.dir = -1; } draw(); }
    else if ('top' in d) { g.ids = [id, ...g.ids.filter(x => x !== id)]; keep(W); draw(); }
    else if ('del' in d) undoable(`已移除 ${name(id)}`, W2 => { const G = W2.g[W2.cur]; G.ids = G.ids.filter(x => x !== id); });
    else if (d.ad != null) { toast(...alarms.del(shownAlerts[d.ad], () => { if (box.isConnected) drawAl(); })); drawAl(); }
    else if (d.x === 'edit' || d.x === 'done') { editing = d.x === 'edit'; draw(); }
    else if (d.x === 'new') { if (W.g.length >= 12) return toast('最多 12 個群組'); ask('新群組的名稱', '', v => { if (W.g.some(x => x.n === v)) return toast('已經有同名的群組'); W.g.push({ n: v, ids: [] }); W.cur = W.g.length - 1; keep(W); }); }
    else if (d.x === 'name') ask('群組名稱', g.n, v => { if (W.g.some((x, i) => x.n === v && i !== W.cur)) return toast('已經有同名的群組'); g.n = v; keep(W); });
    else if (d.x === 'drop') undoable(`已刪除群組「${g.n}」`, W2 => { W2.g.splice(W2.cur, 1); W2.cur = 0; editing = false; });
  });
  box.addEventListener('change', e => { if (!('mv' in e.target.dataset) || e.target.value === '' || stale()) return; const id = e.target.closest('li').dataset.id, to = +e.target.value; undoable(`已把 ${name(id)} 移到「${lists.all().g[to].n}」`, W => { const G = W.g[W.cur]; G.ids = G.ids.filter(x => x !== id); if (!W.g[to].ids.includes(id)) W.g[to].ids.push(id); }); });
  $('#add', box).onsubmit = e => { e.preventDefault(); add(stockOf($('#ai', box))); };
  $('#alf', box).onsubmit = e => { e.preventDefault(); const i = $('#ax', box), r = stockOf(i); if (!r) return toast(i.value.trim() ? '找不到這檔股票，請從清單裡選' : '先輸入代號或名稱'); bellForm(r.id, r.name, r.c, m.asOf, () => { i.value = ''; drawAl(); }); };
  draw(); drawAl(); bindStock($('#ai', box), { onTake: add }); bindStock($('#ax', box)); if (sub === 'al') requestAnimationFrame(() => $('#alh', box)?.scrollIntoView()); return () => io?.disconnect();
}
