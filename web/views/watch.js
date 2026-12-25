// 自選：分群組、排序、K 線牆、到價提醒
import { $, $$, esc, load, loadK, n, px, delta, money, act, go, all, lists, alarms, flags, cls, trail, toast, store, press, fileOf } from '../util.js';
import { mini } from '../charts.js';
import { adjust, resample } from '../core/kbars.js';

const COLS = [['act', '燈號', r => act(r.act, 1) || '—'], ['c', '收盤', r => `<span class="${cls(r.chg)}">${px(r.c)}</span><span class="easy"><br>${delta(r.chg)}</span>`], ['chg', '漲跌', r => delta(r.chg), 'pro'], ['score', '綜合', r => n(r.score), 'pro'], ['risk', '風險', r => n(r.risk), 'pro'], ['r20', '20 日', r => delta(r.r20, 1), 'pro'], ['f5', '外資 5 日（億）', r => money(r.f5), 'pro'], ['t5', '投信 5 日（億）', r => money(r.t5), 'pro'], ['pe', '本益比', r => n(r.pe, 1), 'pro']], ORDER = { buy: 4, hold: 3, watch: 2, avoid: 1 };

export default async function (box) {
  const [by, m] = await Promise.all([all(), load('market')]), st = store.get('watch', { view: 'list', unit: 'D', sort: '', dir: -1 }); let io = null;
  box.innerHTML = `<div class="row between"><h1>自選股</h1><small>${esc(m.asOf)} 收盤</small></div>
  <div class="chips" id="gs" style="margin-top:14px"></div><div class="row" id="gt" style="margin-top:10px;gap:8px"></div>
  <form class="card row" id="add" style="margin-top:12px"><label for="ai" class="sr">股票代號或名稱</label><input id="ai" list="sl" placeholder="輸入代號或名稱加入這個群組" autocomplete="off" style="flex:1 1 200px"><datalist id="sl">${Object.values(by).filter(r => r.score != null).map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</datalist><button class="main">加入</button></form>
  <div id="out" style="margin-top:12px"></div>
  <h2 id="alh">提醒</h2><p class="mute">每天收盤資料更新後檢查，打開網頁就會看到。要新增，請到個股頁按「設提醒」。想收到手機通知，到<a href="#set">設定</a>看做法。</p><div id="al" style="margin-top:10px"></div>`;

  const rowsOf = g => { const r = g.ids.map(id => by[id]).filter(Boolean), v = x => st.sort === 'act' ? ORDER[x.act] ?? 0 : x[st.sort] ?? -Infinity; return st.sort ? r.sort((a, b) => (v(a) - v(b)) * st.dir || 0) : r; };
  function draw() {
    const W = lists.all(), g = W.g[W.cur] || W.g[0]; io?.disconnect(); store.set('watch', st);
    $('#gs', box).innerHTML = W.g.map((x, i) => `<button data-g="${i}" aria-pressed="${i === W.cur}">${esc(x.n)}（${x.ids.length}）</button>`).join('') + '<button data-x="new">＋ 新群組</button>';
    $('#gt', box).innerHTML = `<span class="seg" role="group" aria-label="顯示方式"><button data-v="list" aria-pressed="${st.view === 'list'}">清單</button><button data-v="wall" aria-pressed="${st.view === 'wall'}">K 線牆</button></span>${st.view === 'wall' ? `<span class="seg" role="group" aria-label="K 線週期">${[['D', '日線'], ['W', '週線'], ['M', '月線']].map(([k, t]) => `<button data-u="${k}" aria-pressed="${st.unit === k}">${t}</button>`).join('')}</span>` : ''}<button data-x="name" class="text">改群組名稱</button>${W.g.length > 1 ? '<button data-x="drop" class="text">刪除這個群組</button>' : ''}`;
    const R = rowsOf(g), out = $('#out', box); trail.set(R.map(r => r.id));
    if (!g.ids.length) { out.innerHTML = `<div class="card"><p>這個群組還沒有股票。可以在上面輸入代號，或到任何個股頁按「加入自選」。</p><p style="margin-top:10px"><a class="btn" href="#pick">去選股</a></p></div>`; return; }
    if (st.view === 'list') out.innerHTML = `<div class="card scroll"><table><thead><tr><th>股票</th>${COLS.map(([k, t, , c = '']) => `<th class="${c}" ${st.sort === k ? `aria-sort="${st.dir < 0 ? 'descending' : 'ascending'}"` : ''}><button data-s="${k}">${t}${st.sort === k ? (st.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}<th><span class="sr">操作</span></th></tr></thead><tbody>${R.map(r => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b> ${flags(r.w)}<br><small>${esc(r.id)} ${esc(r.ind || '美股')}</small></a></td>${COLS.map(c => `<td class="num ${c[3] || ''}">${c[2](r)}</td>`).join('')}<td><button data-del="${esc(r.id)}" aria-label="從群組移除 ${esc(r.name)}"><span class="pro">移除</span><span class="easy">✕</span></button></td></tr>`).join('')}</tbody></table></div><small>點欄位名稱可以排序。綜合分數越高越好，風險分數越低越穩。「續抱」是給已經持有的人看的，還沒買的先等回檔。</small>`;
    else {
      out.innerHTML = `<div class="wall">${R.map(r => `<a href="${go(r.id)}" data-w="${esc(r.id)}"><span class="row between"><span><b>${esc(r.name)}</b> <small>${esc(r.id)}</small></span><span>${delta(r.chg)}</span></span><span class="row between"><small>${px(r.c)}</small>${act(r.act, 1)}</span><div data-c style="height:150px"></div></a>`).join('')}</div>`;
      // 捲到才載入，檔數多也不會卡
      io = new IntersectionObserver(es => es.filter(e => e.isIntersecting).forEach(async e => { io.unobserve(e.target); const el = $('[data-c]', e.target); try { const K = await loadK(fileOf(e.target.dataset.w)); if (el.isConnected) mini(el, resample(adjust(K.bars, K.factor), st.unit).bars, { h: 150, count: st.unit === 'D' ? 80 : 60, label: 'K 線縮圖' }); } catch { el.innerHTML = '<p class="mute">沒有 K 線資料</p>'; } }), { rootMargin: '200px' }); $$('[data-w]', out).forEach(a => io.observe(a));
    }
  }
  function drawAl() {
    const A = alarms.all(); $('#al', box).innerHTML = !A.length ? '<p class="card">還沒有設定提醒。</p>' : `<div class="card scroll"><table><thead><tr><th>股票</th><th>條件</th><th>收盤</th><th>狀態</th><th><span class="sr">操作</span></th></tr></thead><tbody>${A.map((a, i) => { const r = by[a.id], hit = alarms.hit(a, r); return `<tr><td><a href="${go(a.id)}"><b>${esc(r?.name || a.id)}</b></a></td><td>${esc(alarms.say(a))}</td><td class="num">${px(r?.c)}</td><td>${hit ? `<b class="serious">已發生</b><br><small>${esc(alarms.now(a, r))}</small>` : r ? alarms.gap(a, r) : '沒有資料'}</td><td><button data-ad="${i}">刪除</button></td></tr>`; }).join('')}</tbody></table></div>`;
  }
  const ask = (label, value, fn) => { const f = document.createElement('form'); f.className = 'card row'; f.innerHTML = `<label for="nm" style="flex:1 1 200px">${label}<input id="nm" maxlength="12" value="${esc(value)}"></label><button class="main">存起來</button><button type="button">取消</button>`; $('#gt', box).replaceChildren(f); $('#nm', f).select(); f.onsubmit = e => { e.preventDefault(); const v = $('#nm', f).value.trim(); if (v) fn(v); draw(); }; $('button[type=button]', f).onclick = draw; };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, W = lists.all();
    if (d.g != null) { W.cur = +d.g; lists.save(W); draw(); } else if (d.v) { st.view = d.v; draw(); } else if (d.u) { st.unit = d.u; draw(); }
    else if (d.s) { if (st.sort === d.s) { if (st.dir < 0) st.dir = 1; else { st.sort = ''; st.dir = -1; } } else { st.sort = d.s; st.dir = -1; } draw(); }
    else if (d.del) { W.g[W.cur].ids = W.g[W.cur].ids.filter(x => x !== d.del); lists.save(W); toast(`已移除 ${by[d.del]?.name || d.del}`); draw(); }
    else if (d.ad != null) { alarms.del(+d.ad); drawAl(); }
    else if (d.x === 'new') { if (W.g.length >= 12) return toast('最多 12 個群組'); ask('新群組的名稱', '', v => { if (W.g.some(x => x.n === v)) return toast('已經有同名的群組'); W.g.push({ n: v, ids: [] }); W.cur = W.g.length - 1; lists.save(W); }); }
    else if (d.x === 'name') ask('群組名稱', W.g[W.cur].n, v => { if (W.g.some((x, i) => x.n === v && i !== W.cur)) return toast('已經有同名的群組'); W.g[W.cur].n = v; lists.save(W); });
    else if (d.x === 'drop') { if (!d.sure) { d.sure = 1; b.textContent = `確定刪除「${W.g[W.cur].n}」`; setTimeout(() => { if (b.isConnected) draw(); }, 4000); } else { W.g.splice(W.cur, 1); W.cur = 0; lists.save(W); draw(); } }
  });
  $('#add', box).onsubmit = e => { e.preventDefault(); const i = $('#ai', box), t = i.value.trim().toUpperCase(), r = by[t] || Object.values(by).find(x => x.name.toUpperCase() === t) || Object.values(by).find(x => t && x.name.toUpperCase().includes(t)); if (!r) return toast('找不到這檔股票'); const W = lists.all(), g = W.g[W.cur]; if (g.ids.includes(r.id)) toast(`${r.name} 已經在這個群組`); else { g.ids.push(r.id); if (lists.save(W)) toast(`已加入 ${r.name}`); else toast('瀏覽器不允許儲存，重新整理後會消失'); } i.value = ''; draw(); };
  draw(); drawAl(); return () => io?.disconnect();
}
