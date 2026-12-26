// K 線型態圖鑑：教科書怎麼說、實際準不準、今天哪些股票出現
import { $, esc, load, n, pc, go, press, trail, onDay } from '../util.js';
import { PATTERNS } from '../core/strategy.js';
import { subnav, easyNote } from './parts.js';
import { patTag, sketch } from './lab.js';

export default async function (box) {
  const [L, S] = await Promise.all([load('lab'), load('stocks')]), by = Object.fromEntries(S.rows.map(r => [r.id, r])), P = Object.fromEntries(L.pats.map(p => [p.id, p])), bad = L.pats.filter(p => p.grade === 'bad').length, good = L.pats.filter(p => p.grade === 'good').length; let side = 0;
  box.innerHTML = `${subnav('learn', 'shape')}<h1>K 線型態</h1><p class="lead">${PATTERNS.length} 種最常被教的型態，畫給你看、也拿歷史檢查。結果是：<b>${PATTERNS.length - bad - good} 種和平常差不多，${bad} 種甚至和教科書說的相反</b>${good ? `，方向對的只有 ${good} 種，差距也很小` : ''}。把它當成「多看一眼」的提醒，不要單獨拿來買賣。</p>
  <div class="card" style="margin-top:14px"><h2 class="h3">一根 K 線怎麼看</h2><div class="row" style="gap:18px;margin-top:8px;flex-wrap:nowrap">${sketch([[3, 9.4, 1, 7.6]], 60, 110)}<p>粗的叫<b>實體</b>，是開盤到收盤；細線叫<b>影線</b>，是當天到過、但沒站住的價格。紅色是收得比開盤高，綠色是收得比開盤低。<b>實體長代表一方很強，影線長代表那個方向被擋回來。</b></p></div></div>
  <div class="chips" id="sd" style="margin-top:16px" role="group" aria-label="看哪一種">${[[0, '全部'], [1, '看漲型態'], [-1, '看跌型態']].map(([k, t]) => `<button data-s="${k}" aria-pressed="${!k}">${t}</button>`).join('')}</div><div id="out" class="shapes" style="margin-top:12px"></div>
  <small class="pro">「出現後」是型態完成的隔天開盤買、10 天後的結果；「平常」是同一天所有股票的平均。期間 ${esc(L.from)} 到 ${esc(L.asOf)}，每天成交 3,000 萬元以上才算。</small>${easyNote('每種型態的歷史數字')}`;
  const draw = () => {
    $('#out', box).innerHTML = PATTERNS.filter(p => !side || p.side === side).map(p => {
      const r = P[p.id], [u, u0, a, a0] = r.d10, now = r.now.filter(id => by[id]), d = a - a0; return `<section class="card"><div class="row between"><h3>${esc(p.name)}</h3>${patTag(r.grade)}</div><div class="row" style="flex-wrap:nowrap;gap:14px;align-items:flex-start;margin-top:8px"><div class="sk">${sketch(p.draw)}<small>${p.side > 0 ? '教科書：看漲' : '教科書：看跌'}</small></div><p>${esc(p.book)}</p></div>
      <table class="fit pro" style="margin-top:8px"><thead><tr><th>10 天後</th><th>出現後</th><th>平常</th></tr></thead><tbody><tr><td>上漲的機會</td><td class="num"><b>${n(u, 0)}%</b></td><td class="num">${n(u0, 0)}%</td></tr><tr><td>平均漲跌</td><td class="num"><b>${pc(a, 1)}</b></td><td class="num">${pc(a0, 1)}</td></tr></tbody></table>
      ${now.length ? `<details><summary><b>${onDay(L.asOf)}出現在 ${now.length} 檔</b></summary><div class="chips" data-now="${p.id}">${now.slice(0, 30).map(id => `<a class="btn" href="${go(id)}">${esc(by[id].name)}</a>`).join('')}</div></details>` : `<small>${onDay(L.asOf)}沒有股票出現</small>`}<br><small class="pro">過去出現 ${n(r.n)} 次${Math.abs(d) < 0.15 || r.grade === 'none' ? '，差距小到看不出意義' : ''}</small></section>`;
    }).join('');
  };
  $('#sd', box).onclick = e => { const b = e.target.closest('button'); if (b) { side = +b.dataset.s; press(b.parentNode, b); draw(); } }; $('#out', box).addEventListener('click', e => { const d = e.target.closest('[data-now]')?.dataset.now; if (d) trail.set(P[d].now); }); draw();
}
