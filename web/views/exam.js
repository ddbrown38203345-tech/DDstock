// 觀念測驗：一次 10 題，答完馬上講為什麼。題庫在 know/quiz.json
import { $, esc, know, n, press, store, toast } from '../util.js';
import { LV, ROUND, pick, mix, mark, report } from '../core/exam.js';
import { subnav, say } from './parts.js';

export default async function (box) {
  const Q = (await know('quiz')).rows, G = [...new Set(Q.map(r => r.g))], st = { lv: 0, g: '' }, score = () => store.get('exam', {}); let set = [], at = 0, log = [], opts = [];
  box.innerHTML = `${subnav('learn', 'exam')}<h1>觀念測驗</h1><p class="lead">一共 ${Q.length} 題，每次 ${ROUND} 題。答完馬上告訴你為什麼，答錯的之後會再出現。</p>
  <div class="row" style="margin-top:14px;gap:10px"><span class="seg" id="xl" role="group" aria-label="難度"><button data-l="0" aria-pressed="true">全部</button>${Object.entries(LV).map(([k, t]) => `<button data-l="${k}" aria-pressed="false">${t}</button>`).join('')}</span></div>
  <div class="chips slide" id="xg" style="margin-top:10px" role="group" aria-label="哪一類"><button data-g="" aria-pressed="true">全部</button>${G.map(g => `<button data-g="${esc(g)}" aria-pressed="false">${esc(g)}</button>`).join('')}</div>
  <section class="card" id="xq" style="margin-top:14px" aria-live="polite"></section><div id="xs"></div>`;
  const C = $('#xq', box);
  const sum = () => {
    const r = report(Q, score()); $('#xs', box).innerHTML = !r.done ? '' : `<h2>我的進度</h2><section class="card">${say(`做過 ${r.done} 題，會 ${r.ok} 題`)}<p>${r.weak ? `最需要加強的是<b>${esc(r.weak)}</b>。` : r.done < 20 ? '再多做幾題，才看得出哪一類比較弱。' : '每一類都答對八成以上，很好。'}${r.miss ? `還有 ${r.miss} 題答錯過、還沒答對。` : ''}</p><div class="blocks w" style="margin-top:12px">${r.list.map(b => `<div><span>${esc(b.g)}</span><div class="bar"><i style="width:${b.ok / b.n * 100}%"></i></div><b class="num" style="text-align:right">${b.ok}</b><small>一共 ${b.n} 題，做過 ${b.done} 題</small></div>`).join('')}</div><p class="row" style="margin-top:14px">${r.miss ? '<button type="button" id="xm">只練答錯的</button>' : ''}<button type="button" id="xr">重新計分</button><a class="btn" href="#gloss">查名詞</a></p><small>題目由 AI 出題，每一題都檢查過答案；規則以 2026 年 12 月為準。</small></section>`;
    if ($('#xm', box)) $('#xm', box).onclick = () => start(true);
    if ($('#xr', box)) $('#xr', box).onclick = () => { const old = score(); store.set('exam', {}); start(); toast('成績已清掉', ['復原', () => { store.set('exam', old); sum(); }]); };
  };
  const start = (miss = false) => { set = pick(Q, score(), miss ? { miss } : st); at = 0; log = []; ask(); sum(); if (miss) C.scrollIntoView({ block: 'start' }); };
  const ask = () => {
    if (!set.length) { C.innerHTML = '<p>這一類沒有題目，換一類試試。</p>'; return; }
    const q = set[at]; opts = mix(q); C.innerHTML = `<div class="row between"><small>第 ${at + 1} 題，共 ${set.length} 題</small><small>${esc(q.g)}・${LV[q.lv]}</small></div><h2 class="qh">${esc(q.q)}</h2><div class="opts" role="group" aria-label="選項">${opts.map(([t], k) => `<button type="button" data-k="${k}">${esc(t)}</button>`).join('')}</div><div id="xw"></div>`;
  };
  const done = () => {
    const no = log.filter(x => !x[1]), good = log.length - no.length; C.innerHTML = `${say(`${log.length} 題答對 ${good} 題`, good / log.length >= 0.8 ? 'good' : '')}<p>${no.length ? '答錯的在下面，看懂了再做一輪。' : '全部答對，可以換難一點的。'}</p>${no.map(([q]) => `<details style="margin-top:8px"><summary>${esc(q.q)}</summary><p style="margin-top:6px"><b class="good">${esc(q.a[q.ok])}</b></p><p>${esc(q.why)}</p></details>`).join('')}<div class="btn2"><button type="button" class="main" id="xn">再來 ${ROUND} 題</button></div>`; $('#xn', C).onclick = () => { start(); C.scrollIntoView({ block: 'start' }); }; $('#xn', C).focus({ preventScroll: true });
  };
  C.addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b || b.disabled) return; const q = set[at], right = opts[+b.dataset.k][1]; log.push([q, right]); store.set('exam', mark(score(), q.i, right));
    C.querySelectorAll('[data-k]').forEach((x, k) => { x.disabled = true; if (opts[k][1]) x.className = 'yes'; else if (x === b) x.className = 'no'; });
    $('#xw', C).innerHTML = `${say(right ? '答對了' : '答錯了', right ? 'good' : 'serious')}<p>${esc(q.why)}</p><div class="btn2"><button type="button" class="main" id="xt">${at + 1 < set.length ? '下一題' : '看這一輪的成績'}</button></div>`; const t = $('#xt', C); t.onclick = () => { if (++at < set.length) { ask(); C.scrollIntoView({ block: 'start' }); } else done(); }; t.focus({ preventScroll: true }); sum();
  });
  $('#xl', box).onclick = e => { const b = e.target.closest('button'); if (b) { st.lv = +b.dataset.l; press(b.parentNode, b); start(); } }; $('#xg', box).onclick = e => { const b = e.target.closest('button'); if (b) { st.g = b.dataset.g; press(b.parentNode, b); start(); } }; start();
}
