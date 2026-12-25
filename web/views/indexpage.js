// 大盤與國際指數：日、週、月 K 線加上籌碼副圖
import { $, $$, esc, load, loadK, n, delta, pc, cls } from '../util.js';
import { kchart } from '../kchart.js';
import { INDEX, INDEX_BY } from '../core/indices.js';
import { probs, checks, rowsTable } from './parts.js';

export default async function (box, k) {
  const X = INDEX_BY[k]; if (!X) throw new Error('沒有這個指數'); const [m, s, K] = await Promise.all([load('market'), load('s/IX_' + k), loadK('IX_' + k)]), tw = k === 'TWII', L = m.light, last = K.bars.at(-1), prev = K.bars.at(-2), f = v => n(v, X.dp), away = v => v ? `${f(v)}（${pc((s.c / v - 1) * 100)}）` : '—', order = INDEX.map(x => x.k).filter(x => m.indices.some(i => i.k === x));
  box.innerHTML = `<div class="chips slide" id="ixs">${m.indices.map(i => `<a class="btn" href="#i-${i.k}" ${i.k === k ? 'aria-current="true"' : ''}>${esc(i.name)} ${i.k === k ? '' : `<small class="${cls(i.chg)}">${i.chg > 0 ? '+' : ''}${n(i.chg, 1)}%</small>`}</a>`).join('')}</div>
  <div class="row between title" style="margin-top:14px"><div><h1>${esc(X.name)}</h1><small>${esc(X.group)}・${esc(s.asOf)}</small></div><div style="text-align:right"><span class="price num ${cls(s.chg)}">${f(s.c)}</span><br>${delta(s.chg)} <small class="num">${prev ? (last[4] - prev[4] > 0 ? '+' : '') + f(last[4] - prev[4]) : ''}</small></div></div>
  <p class="lead">${esc(X.how)}</p>
  ${tw ? `<div class="alert"><span class="dot" style="background:var(--${{ red: 'crit', orange: 'serious', yellow: 'warn', green: 'good' }[L.id]});margin-top:7px"></span><span><b>${esc(L.name)}：${esc(L.title)}</b>　${esc(L.act)}，股票最多放資金的 ${L.max}%。<a href="#home">看原因</a></span></div>` : ''}
  <div class="card kcard" id="k" style="margin-top:12px"></div><p class="mute" style="margin-top:6px">資料從 ${esc(s.from)} 開始${tw ? '，副圖可以換成三大法人、外資期貨、融資、站上季線的股票比例等（金額單位：億元）' : ''}。</p>
  <div class="cols"><section><h2>目前位置</h2><div class="card">${rowsTable([['月線（20 日）', away(s.ma20)], ['季線（60 日）', away(s.ma60)], ['年線（240 日）', away(s.ma240)], ['近一年最高', away(s.hi)], ['近一年最低', away(s.lo)], ['近 20 日', delta(s.r20, 1)], ['近 60 日', delta(s.r60, 1)]])}<small>括號是目前位置離它多遠。</small></div></section>
  ${s.reasons.length ? `<section><h2>技術面</h2><div class="card">${checks(s.reasons)}</div></section>` : ''}
  ${s.fc ? `<section><h2>接下來的風險與機率</h2><div class="card">${probs(s.fc)}</div></section>` : ''}</div>`;
  const nav = d => location.replace('#i-' + order[(order.indexOf(k) + d + order.length) % order.length]);
  const chart = kchart($('#k', box), { key: 'IX_' + k, kind: tw ? 'twii' : 'index', title: X.name, bars: K.bars, chip: K.chip, dp: X.dp, volName: '成交量', volUnit: tw || k === 'TPEX' ? ' 億元' : ' 百萬股', units: tw ? { vol: ' 億', flow: ' 億', m: ' 億', fut: ' 口', ad: ' 家', hl: ' 家' } : k === 'TPEX' ? { vol: ' 億' } : {}, nav, defaults: tw ? ['vol', 'f', 'temp'] : ['kd', 'macd'] });
  $('#ixs [aria-current]', box)?.scrollIntoView({ inline: 'center', block: 'nearest' }); return () => chart.destroy();
}
