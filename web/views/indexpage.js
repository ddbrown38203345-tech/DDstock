// 大盤與國際指數：K 線、燈號怎麼來的、接下來的機率
import { $, esc, load, loadK, n, delta, pc, cls, md, twDay } from '../util.js';
import { kchart } from '../kchart.js';
import { mood } from '../core/guide.js';
import { pal } from '../sprite.js';
import { lineOf } from '../lookup.js';
import { INDEX, INDEX_BY } from '../core/indices.js';
import { MARKETS, USES, STAYS, ZONES, HOLD, SOON, LEAST } from '../core/vix.js';
import { probs, oneMonth, checks, rowsTable, say, sigCard, tabBar, panel, tabs, how, easyNote, subnav } from './parts.js';

const TONE = { red: 'crit', orange: 'orange', yellow: 'warn', green: 'good' };

export default async function (box, k, sub) {
  const X = INDEX_BY[k]; if (!X) throw new Error('沒有這個指數'); const [m, s, K, vt] = await Promise.all([load('market'), load('s/IX_' + k), loadK('IX_' + k), k === 'VIX' ? load('macro').then(x => x.vix, () => null) : null]), tw = k === 'TWII', L = m.light, last = K.bars.at(-1), prev = K.bars.at(-2), f = v => n(v, X.dp), away = v => v ? `${f(v)}<br><small>現在比它${s.c >= v ? '高' : '低'} ${n(Math.abs(s.c / v - 1) * 100, 1)}%</small>` : '—', order = INDEX.map(x => x.k).filter(x => m.indices.some(i => i.k === x));
  const items = [['k', 'K 線'], ...(tw ? [['why', '燈號原因']] : []), ...(s.fc ? [['p', '機率']] : []), ...(vt ? [['ok', '準不準']] : [])], start = items.some(x => x[0] === sub) ? sub : 'k', P = (id, h) => panel(id, start, h), sig = (side, on) => m.signals.filter(g => g.side === side && !!g.on === on), low = m.blocks.filter(b => b.v != null).sort((a, b) => b.w * (100 - b.v) - a.w * (100 - a.v)).slice(0, 2);
  const side = (id, t, none) => `<section><h2>${t}：亮了 ${sig(id, true).length} 個</h2><div class="sig">${sig(id, true).map(sigCard).join('') || `<div class="card">${none}</div>`}</div><details class="pro"><summary>沒有亮的 ${sig(id, false).length} 個</summary><div class="sig">${sig(id, false).map(sigCard).join('')}</div></details></section>`;
  box.innerHTML = `${subnav('market', 'index')}<div class="chips slide" id="ixs">${m.indices.map(i => `<a class="btn" href="#i-${i.k}" ${i.k === k ? 'aria-current="true"' : ''}>${esc(i.name)} ${i.k === k ? '' : `<small class="${cls(i.chg)}">${i.chg > 0 ? '+' : ''}${n(i.chg, 1)}%</small>`}</a>`).join('')}</div>
  <div class="row between title" style="margin-top:12px"><div><h1>${esc(X.name)}</h1><small>${esc(X.group)}・${md(s.asOf)} 收盤</small></div><div style="text-align:right"><span class="price num ${cls(s.chg)}">${f(s.c)}</span><br>${delta(s.chg)} <small class="num">${prev ? (last[4] - prev[4] > 0 ? '+' : '') + f(last[4] - prev[4]) : ''}</small></div></div>
  ${items.length > 1 ? tabBar(items, start, `${esc(X.name)}的分頁`) : ''}
  ${P('k', `${tw ? `<p class="lt"><span class="dot" style="background:var(--${TONE[L.id]})"></span> <b>${esc(L.name)}：${esc(L.act)}</b>，股票最多放資金的 ${L.max}%</p>` : ''}<div class="card kcard" id="k"></div><p class="mute" style="margin-top:8px">${esc(X.how)}</p>
  <div class="grid pro" style="margin-top:14px"><section class="card"><h3>現在的位置</h3>${rowsTable([['月線（20 日）', away(s.ma20)], ['季線（60 日）', away(s.ma60)], ['年線（240 日）', away(s.ma240)], ['近一年最高', away(s.hi)], ['近一年最低', away(s.lo)]])}</section>
  <section class="card">${s.reasons.length ? `<h3>走勢檢查</h3>${checks(s.reasons.filter(([, t]) => !/^(股價|指數)在/.test(t)))}` : '<h3>最近的漲跌</h3>'}${rowsTable([['近 20 日', delta(s.r20, 1)], ['近 60 日', delta(s.r60, 1)]])}<small>K 線從 ${esc(s.from)} 開始${tw ? '。副圖可以換成三大法人、外資期貨、融資、站上季線的股票比例' : ''}。</small></section></div>${easyNote('畫線、副圖這些工具，和離均線多遠的數字')}`)}
  ${tw ? P('why', `<div id="pal-k"></div><section class="card">${say(`${esc(L.name)}：市場溫度 ${n(L.score)} 分，已經 ${L.since} 個交易日`)}<p>拖累分數最多的是${low.map(b => `<b>${esc(b.name)}</b>（${n(b.v)} 分）`).join('和')}。${L.id === 'green' || !(L.fallGreen > 0) ? '' : `歷史上亮${esc(L.name)}之後的 20 天內，大盤中途跌超過 5% 的情形是綠燈時的 ${(L.fall / L.fallGreen).toFixed(1)} 倍。`}${oneMonth(m.fc) ? `再加上現在的波動，${oneMonth(m.fc).text}。` : ''}</p>
  <div class="blocks pro" style="margin-top:14px">${m.blocks.map(b => `<div><span>${esc(b.name)}</span><div class="bar"><i style="width:${b.v ?? 0}%"></i></div><b class="num" style="text-align:right">${b.v == null ? '—' : n(b.v)}</b><small>${esc(b.tip)}，占 ${b.w}%</small></div>`).join('')}</div>${how('每一項都是 0 到 100 分，越高越好，照比重加總就是市場溫度：65 分以上綠燈、50 以上黃燈、35 以上橘燈，其餘紅燈。跌破季線或年線時會強制降級，所以分數變高燈號也可能沒變。')}</section>
  <div class="grid">${side('risk', '大跌徵兆', '目前沒有任何下跌徵兆亮起。')}${side('bull', '轉強徵兆', '目前沒有任何轉強徵兆亮起。')}</div>${easyNote('每一項的分數，和沒有亮的徵兆')}`) : ''}
  ${s.fc ? P('p', `<div class="card">${probs(tw ? m.fc : s.fc)}</div>`) : ''}${vt ? P('ok', vixCheck(vt)) : ''}`;
  const nav = d => location.replace('#i-' + order[(order.indexOf(k) + d + order.length) % order.length]); let chart = null;
  // 小K 說市場情緒。原因就在下面，不用再連過來
  if (tw) { const G = mood(m, twDay()); for (const x of G?.lines || []) if (x.to === 'i-TWII/why') delete x.to; pal($('#pal-k', box), 'k', G); }
  const draw = () => { chart = kchart($('#k', box), { key: 'IX_' + k, kind: tw ? 'twii' : 'index', title: X.name, bars: K.bars, chip: K.chip, dp: X.dp, other: lineOf, volName: '成交量', volUnit: tw || k === 'TPEX' ? ' 億元' : ' 百萬股', units: tw ? { vol: ' 億', flow: ' 億', m: ' 億', fut: ' 口', ad: ' 家', hl: ' 家' } : k === 'TPEX' ? { vol: ' 億' } : {}, nav, defaults: tw ? ['vol', 'f', 'temp'] : ['kd', 'macd'] }); };
  if (items.length > 1) tabs(box, start, (t, first) => { if (t === 'k' && first) draw(); history.replaceState(history.state, '', `#i-${k}${t === 'k' ? '' : '/' + t}`); }); else draw();
  $('#ixs [aria-current]', box)?.scrollIntoView({ inline: 'center', block: 'nearest' }); return () => chart?.destroy();
}

// VIX 準不準：先說結論，再列數字。結論由資料決定，不是寫死的
function vixCheck(T) {
  const L = MARKETS.filter(([k]) => T.mk[k]), z0 = ZONES.findIndex(([a, b]) => T.v >= a && T.v < b), nm = k => MARKETS.find(x => x[0] === k)[1], use = id => USES.find(u => u.id === id).name, S = T.mk.SPX || T.mk[L[0][0]], ends = [S.zone[0], S.zone[4]], top = Math.max(...L.flatMap(([k]) => T.mk[k].zone.filter(Boolean).map(r => r[1]))), th = L.map(([, t]) => `<th>${t}</th>`).join(''), pp = v => `${v > 0 ? '+' : ''}${n(v, 1)}`;
  return `<section class="card">${say(T.ok.length ? `抓買賣點：${T.ok.length} 種做法過關` : '抓買賣點不準，看風險有用')}<p>${T.ok.length ? `過關的是${T.ok.map(([k, id]) => `${nm(k)}「${use(id)}」`).join('、')}。` : `常見的 ${USES.length} 種用法，在美股和台股都沒有一種過關，所以沒有放進買賣判斷。`}${ends[0] && ends[1] ? `但是 VIX 越高，接下來越容易大跌：標普 500 在 ${SOON} 個交易日內中途跌超過 5% 的機率，VIX 低於 15 時是 <b>${n(ends[0][1])}%</b>，30 以上是 <b>${n(ends[1][1])}%</b>。` : ''}</p><p class="mute" style="margin-top:6px">所以這裡只拿它來決定「買多少」：VIX 高的時候部位小一點，不用它決定「什麼時候買、什麼時候賣」。</p></section>
  <h2>VIX 越高，大跌的機率越高</h2><div class="card scroll"><table class="heat fitc ink"><thead><tr><th>當時的 VIX</th>${th}</tr></thead><tbody>${ZONES.map(([, , t], i) => `<tr><td><b>${t}</b>${i === z0 ? '<br><small>現在</small>' : ''}</td>${L.map(([k]) => { const r = T.mk[k].zone[i]; return r ? `<td class="num" style="background:color-mix(in srgb,var(--orange) ${Math.round(r[1] / top * 45)}%,transparent)">${n(r[1])}%</td>` : '<td class="num na">—</td>'; }).join('')}</tr>`).join('')}<tr><td><b>平常</b></td>${L.map(([k]) => `<td class="num">${n(T.mk[k].fall)}%</td>`).join('')}</tr></tbody></table><small>接下來 ${SOON} 個交易日內，中途跌超過 5% 的機率。從 ${esc(S.from)} 開始算。</small></div>
  <h2>照著買賣，比平常好嗎</h2><div class="card scroll"><table class="heat fitc ink"><thead><tr><th>做法</th>${th}</tr></thead><tbody>${USES.map((u, i) => `<tr><td><b>${esc(u.name)}</b></td>${L.map(([k]) => { const r = T.mk[k].sig[i]; return r.n ? `<td class="num">${pp(r.x)}<br><small>${r.ok ? '<b class="good">過關</b>' : `${r.n} 次`}</small></td>` : '<td class="num na">—</td>'; }).join('')}</tr>`).join('')}</tbody></table>${how(`數字是訊號出現之後 ${HOLD} 個交易日的漲跌，比「隨便哪一天買」多幾個百分點。買進要是正的才有用，賣出要是負的才有用。要同時符合三件事才算過關：發生過 ${LEAST} 次以上、前半段和後半段的結果同一個方向、而且差距大到不像運氣（t 值 2 以上）。進場都用訊號之後第一個開盤價，台股只看得到前一天的美國收盤。同一種訊號 20 個交易日內只算一次。`, '這張表怎麼看')}</div>
  <h2>如果整段都照做</h2><div class="card scroll"><table class="heat fitc ink"><thead><tr><th>做法</th>${th}</tr></thead><tbody>${STAYS.map(([, t], i) => `<tr><td><b>${esc(t)}</b></td>${L.map(([k]) => { const r = T.mk[k].stay[i]; return `<td class="num">${n(r[1], 1)}%<br><small class="dn">${n(r[2])}%</small></td>`; }).join('')}</tr>`).join('')}</tbody></table><small>上面是每年平均賺多少，下面是中途最多賠多少。</small>${how('用的是指數，沒有算股利；空手的時候當作沒有利息，每次進出扣掉一點成本。VIX 高就空手，會連後面的反彈一起躲掉，所以長期少賺很多。想少賠一點，看 200 日線的效果比看 VIX 好。', '這張表怎麼看')}</div>`;
}
