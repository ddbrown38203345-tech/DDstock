// 大戶買賣：三大法人、外資期貨、融資，以及個股買賣超排行
import { $, $$, esc, load, n, delta, money, go, pc, trail, press } from '../util.js';
import { bars, line } from '../charts.js';
import { subnav } from './parts.js';

export default async function (box) {
  const m = await load('market'), F = m.flows, last = F.inst.at(-1), K = [['f1', '外資今日'], ['t1', '投信今日'], ['f5', '外資 5 日'], ['t5', '投信 5 日'], ['fs', '外資連買賣天數'], ['ts', '投信連買賣天數']];
  box.innerHTML = `${subnav('flow', 'inst')}<h1>大戶今天在買什麼</h1><p class="mute">資料日 ${esc(m.asOf)}。三大法人每天下午公布，本站傍晚更新。想看歷史走勢，到<a href="#i-TWII">大盤 K 線</a>把副圖換成外資、投信或期貨。</p>
  ${last ? `<div class="kpis" style="margin-top:14px">${['外資', '投信', '自營商'].map((x, i) => `<div><small>${x}今日</small><b>${money(last[1][i])} 億</b><small>近 5 日 ${money(F.inst.slice(-5).reduce((s, r) => s + r[1][i], 0), 0)} 億</small></div>`).join('')}${F.fut.length ? `<div><small>外資台指期淨部位</small><b class="num">${n(F.fut.at(-1)[1])} 口</b><small>前一日 ${n(F.fut.at(-2)?.[1])} 口</small></div>` : ''}${F.margin.length ? `<div><small>散戶融資餘額</small><b class="num">${n(F.margin.at(-1)[1])} 億</b><small>20 日 ${pc((F.margin.at(-1)[1] / F.margin.at(-21)?.[1] - 1) * 100)}</small></div>` : ''}</div>` : '<p class="card">三大法人資料這次沒有取得。</p>'}
  <h2>個股排行</h2><div class="chips slide" id="rk">${K.map(([k, x], i) => `<button data-k="${k}" aria-pressed="${!i}">${x}</button>`).join('')}</div><p class="mute" style="margin-top:8px">${m.instN < m.total * 0.95 ? `個股法人資料目前涵蓋 ${n(m.instN)}／${n(m.total)} 檔（追蹤名單優先，其餘分批補齊），排行以有資料的為準。` : ''}</p><div class="grid" id="rank" style="margin-top:10px"></div>
  <h2>三大法人每日買賣超（億元）</h2><div class="chips" id="who">${['外資', '投信', '自營商'].map((x, i) => `<button data-i="${i}" aria-pressed="${!i}">${x}</button>`).join('')}</div><div class="card" style="margin-top:10px"><div id="inst"></div></div>
  <div class="grid"><section><h2>外資台指期淨部位（口）</h2><div class="card"><div id="fut"></div><small>負數代表空單比多單多。看的是變化方向：快速往下代表避險或看跌。</small></div></section><section><h2>散戶融資餘額（億元）</h2><div class="card"><div id="mar"></div><small>借錢買股票的總額。指數跌、融資卻增加時要小心。</small></div></section></div>`;
  const inst = i => { const e = document.createElement('div'); e.id = 'inst'; $('#inst', box).replaceWith(e); if (F.inst.length) bars(e, F.inst.map(r => [r[0], r[1][i]]), { label: '法人每日買賣超長條圖' }); }; inst(0); $$('#who button', box).forEach(b => b.onclick = () => { press(b.parentNode, b); inst(+b.dataset.i); });
  if (F.fut.length > 2) line($('#fut', box), F.fut, { label: '外資台指期淨部位折線圖' }); if (F.margin.length > 2) line($('#mar', box), F.margin, { label: '融資餘額折線圖' });
  const S = (await load('stocks')).rows.filter(r => r.ind !== 'ETF'), rank = k => {
    const day = k === 'fs' || k === 'ts', key = day ? r => r[k] * 1e4 + Math.min(9999, r.amt) * Math.sign(r[k]) : r => r[k], v = S.filter(r => r[k] != null && (!day || r.amt >= 0.5)).sort((a, b) => key(b) - key(a)), val = r => day ? `<b class="num ${r[k] > 0 ? 'up' : 'dn'}">連 ${Math.abs(r[k])} 日</b>` : `${money(r[k])} 億`;
    const T = (h, a) => `<div class="card"><h3>${h}</h3><table><tbody>${a.map(r => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b> <small>${esc(r.id)}</small></a></td><td>${delta(r.chg)}</td><td>${val(r)}</td></tr>`).join('')}</tbody></table></div>`; $('#rank', box).innerHTML = v.length ? T(day ? '連續買超' : '買超前 12 名', v.filter(r => r[k] > 0).slice(0, 12)) + T(day ? '連續賣超' : '賣超前 12 名', v.filter(r => r[k] < 0).slice(-12).reverse()) : '<p class="card">個股法人資料這次沒有取得。</p>';
  };
  $('#rank', box).addEventListener('click', e => { const t = e.target.closest('table'); if (t) trail.set($$('tr', t).map(r => r.dataset.go.slice(3))); }); rank('f1'); $$('#rk button', box).forEach(b => b.onclick = () => { press(b.parentNode, b); rank(b.dataset.k); });
}
