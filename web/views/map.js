// 資金地圖：面積＝成交金額，顏色＝漲跌
import { $, $$, esc, load, n, go, press, store, settings } from '../util.js';
import { treemap } from '../charts.js';
import { subnav } from './parts.js';

export default async function (box) {
  const [m, t] = await Promise.all([load('market'), load('themes')]), hint = { us: '綠色上漲、紅色下跌', cb: '橘色上漲、藍色下跌' }[settings().color] || '紅色上漲、綠色下跌', K = [['ind', '依產業'], ['th', '依族群'], ['stk', '依個股']]; let now = store.get('map', 'ind'); if (!K.some(k => k[0] === now)) now = 'ind';
  box.innerHTML = `${subnav('flow', 'map')}<h1>全市場資金地圖</h1><p class="mute">${esc(m.asOf)}。面積是當天的成交金額，${hint}，顏色越深漲跌越多。</p><div class="chips" style="margin:12px 0">${K.map(([k, v]) => `<button data-m="${k}" aria-pressed="${k === now}">${v}</button>`).join('')}</div><div id="tree" class="tree tall"></div><small id="tn"></small>`;
  const by = Object.fromEntries((await load('stocks')).rows.map(r => [r.id, r])), items = { ind: () => m.industries.filter(x => x.amt > 0).slice(0, 24).map(x => ({ name: x.name, v: x.amt, chg: x.chg, sub: `漲 ${x.up} 跌 ${x.dn}，法人 ${n(x.inst, 1)} 億` })), th: () => t.themes.map(x => ({ name: x.name, v: x.members.reduce((s, q) => s + (by[q.id]?.amt || 0), 0), chg: x.chg, href: `#t-${x.id}`, sub: `漲 ${x.up}／${x.n} 檔` })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 48), stk: () => Object.values(by).filter(r => r.ind !== 'ETF' && r.amt > 0).sort((a, b) => b.amt - a.amt).slice(0, 48).map(x => ({ name: x.name, v: x.amt, chg: x.chg, href: go(x.id) })) };
  const draw = k => { store.set('map', k); const e = $('#tree', box).cloneNode(false); $('#tree', box).replaceWith(e); treemap(e, items[k]()); $('#tn', box).textContent = { ind: '產業是證交所與櫃買的官方分類，漲跌以成交金額加權。', th: '族群的漲跌是成分股平均；一檔股票可以屬於好幾個族群，所以面積會重複計算。點下去看族群詳細頁。', stk: '成交金額最大的 48 檔。點下去看個股。' }[k]; };
  $$('[data-m]', box).forEach(b => b.onclick = () => { press(b.parentNode, b); draw(b.dataset.m); }); draw(now);
}
