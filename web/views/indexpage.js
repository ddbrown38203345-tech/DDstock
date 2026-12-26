// 大盤與國際指數：K 線、燈號怎麼來的、接下來的機率
import { $, esc, load, loadK, n, delta, pc, cls, md } from '../util.js';
import { kchart } from '../kchart.js';
import { INDEX, INDEX_BY } from '../core/indices.js';
import { probs, oneMonth, checks, rowsTable, say, sigCard, tabBar, panel, tabs, how, easyNote } from './parts.js';

const TONE = { red: 'crit', orange: 'orange', yellow: 'warn', green: 'good' };

export default async function (box, k, sub) {
  const X = INDEX_BY[k]; if (!X) throw new Error('沒有這個指數'); const [m, s, K] = await Promise.all([load('market'), load('s/IX_' + k), loadK('IX_' + k)]), tw = k === 'TWII', L = m.light, last = K.bars.at(-1), prev = K.bars.at(-2), f = v => n(v, X.dp), away = v => v ? `${f(v)}<br><small>現在比它${s.c >= v ? '高' : '低'} ${n(Math.abs(s.c / v - 1) * 100, 1)}%</small>` : '—', order = INDEX.map(x => x.k).filter(x => m.indices.some(i => i.k === x));
  const items = [['k', 'K 線'], ...(tw ? [['why', '燈號原因']] : []), ...(s.fc ? [['p', '機率']] : [])], start = items.some(x => x[0] === sub) ? sub : 'k', P = (id, h) => panel(id, start, h), sig = (side, on) => m.signals.filter(g => g.side === side && !!g.on === on), low = m.blocks.filter(b => b.v != null).sort((a, b) => b.w * (100 - b.v) - a.w * (100 - a.v)).slice(0, 2);
  const side = (id, t, none) => `<section><h2>${t}：亮了 ${sig(id, true).length} 個</h2><div class="sig">${sig(id, true).map(sigCard).join('') || `<div class="card">${none}</div>`}</div><details class="pro"><summary>沒有亮的 ${sig(id, false).length} 個</summary><div class="sig">${sig(id, false).map(sigCard).join('')}</div></details></section>`;
  box.innerHTML = `<div class="chips slide" id="ixs">${m.indices.map(i => `<a class="btn" href="#i-${i.k}" ${i.k === k ? 'aria-current="true"' : ''}>${esc(i.name)} ${i.k === k ? '' : `<small class="${cls(i.chg)}">${i.chg > 0 ? '+' : ''}${n(i.chg, 1)}%</small>`}</a>`).join('')}</div>
  <div class="row between title" style="margin-top:12px"><div><h1>${esc(X.name)}</h1><small>${esc(X.group)}・${md(s.asOf)} 收盤</small></div><div style="text-align:right"><span class="price num ${cls(s.chg)}">${f(s.c)}</span><br>${delta(s.chg)} <small class="num">${prev ? (last[4] - prev[4] > 0 ? '+' : '') + f(last[4] - prev[4]) : ''}</small></div></div>
  ${items.length > 1 ? tabBar(items, start, `${esc(X.name)}的分頁`) : ''}
  ${P('k', `${tw ? `<p class="lt"><span class="dot" style="background:var(--${TONE[L.id]})"></span> <b>${esc(L.name)}：${esc(L.act)}</b>，股票最多放資金的 ${L.max}%</p>` : ''}<div class="card kcard" id="k"></div><p class="mute" style="margin-top:8px">${esc(X.how)}</p>
  <div class="grid pro" style="margin-top:14px"><section class="card"><h3>現在的位置</h3>${rowsTable([['月線（20 日）', away(s.ma20)], ['季線（60 日）', away(s.ma60)], ['年線（240 日）', away(s.ma240)], ['近一年最高', away(s.hi)], ['近一年最低', away(s.lo)]])}</section>
  <section class="card">${s.reasons.length ? `<h3>走勢檢查</h3>${checks(s.reasons.filter(([, t]) => !/^(股價|指數)在/.test(t)))}` : '<h3>最近的漲跌</h3>'}${rowsTable([['近 20 日', delta(s.r20, 1)], ['近 60 日', delta(s.r60, 1)]])}<small>K 線從 ${esc(s.from)} 開始${tw ? '。副圖可以換成三大法人、外資期貨、融資、站上季線的股票比例' : ''}。</small></section></div>${easyNote('畫線、副圖這些工具，和離均線多遠的數字')}`)}
  ${tw ? P('why', `<section class="card">${say(`${esc(L.name)}：市場溫度 ${n(L.score)} 分，已經 ${L.since} 個交易日`)}<p>拖累分數最多的是${low.map(b => `<b>${esc(b.name)}</b>（${n(b.v)} 分）`).join('和')}。${L.id === 'green' || !(L.fallGreen > 0) ? '' : `歷史上亮${esc(L.name)}之後的 20 天內，大盤中途跌超過 5% 的情形是綠燈時的 ${(L.fall / L.fallGreen).toFixed(1)} 倍。`}${oneMonth(m.fc) ? `再加上現在的波動，${oneMonth(m.fc).text}。` : ''}</p>
  <div class="blocks pro" style="margin-top:14px">${m.blocks.map(b => `<div><span>${esc(b.name)}</span><div class="bar"><i style="width:${b.v ?? 0}%"></i></div><b class="num" style="text-align:right">${b.v == null ? '—' : n(b.v)}</b><small>${esc(b.tip)}，占 ${b.w}%</small></div>`).join('')}</div>${how('每一項都是 0 到 100 分，越高越好，照比重加總就是市場溫度：65 分以上綠燈、50 以上黃燈、35 以上橘燈，其餘紅燈。跌破季線或年線時會強制降級，所以分數變高燈號也可能沒變。')}</section>
  <div class="grid">${side('risk', '大跌徵兆', '目前沒有任何下跌徵兆亮起。')}${side('bull', '轉強徵兆', '目前沒有任何轉強徵兆亮起。')}</div>${easyNote('每一項的分數，和沒有亮的徵兆')}`) : ''}
  ${s.fc ? P('p', `<div class="card">${probs(tw ? m.fc : s.fc)}</div>`) : ''}`;
  const nav = d => location.replace('#i-' + order[(order.indexOf(k) + d + order.length) % order.length]); let chart = null;
  const draw = () => { chart = kchart($('#k', box), { key: 'IX_' + k, kind: tw ? 'twii' : 'index', title: X.name, bars: K.bars, chip: K.chip, dp: X.dp, volName: '成交量', volUnit: tw || k === 'TPEX' ? ' 億元' : ' 百萬股', units: tw ? { vol: ' 億', flow: ' 億', m: ' 億', fut: ' 口', ad: ' 家', hl: ' 家' } : k === 'TPEX' ? { vol: ' 億' } : {}, nav, defaults: tw ? ['vol', 'f', 'temp'] : ['kd', 'macd'] }); };
  if (items.length > 1) tabs(box, start, (t, first) => { if (t === 'k' && first) draw(); history.replaceState(history.state, '', `#i-${k}${t === 'k' ? '' : '/' + t}`); }); else draw();
  $('#ixs [aria-current]', box)?.scrollIntoView({ inline: 'center', block: 'nearest' }); return () => chart?.destroy();
}
