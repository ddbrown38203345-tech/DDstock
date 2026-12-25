// 族群詳細頁：族群 K 線與資金、什麼時候漲跌、體質、風險、成分股比較
import { $, $$, esc, load, loadK, n, px, pc, delta, money, act, flags, go, cls, trail, toast, lists, store } from '../util.js';
import { kchart } from '../kchart.js';
import { QUAD } from '../core/themes.js';
import { probs, rowsTable, sortRows, headCells, turn } from './parts.js';
import { askBox } from '../ai.js';

const COLS = [['act', '燈號', r => act(r.act, 1) || '—', r => ({ buy: 4, hold: 3, watch: 2, avoid: 1 })[r.act]], ['c', '收盤', r => px(r.c)], ['chg', '今日', r => delta(r.chg)], ['r5', '5 日', r => delta(r.r5, 1)], ['r20', '20 日', r => delta(r.r20, 1)], ['r60', '60 日', r => delta(r.r60, 1)], ['score', '綜合', r => n(r.score)], ['risk', '風險', r => n(r.risk)], ['pe', '本益比', r => r.pe == null ? (r.ind === 'ETF' ? '—' : '虧損／無') : n(r.pe, 1)], ['rc', '營收年增', r => pc(r.rc)], ['gm', '毛利率', r => r.gm == null ? '—' : n(r.gm, 1) + '%'], ['cap', '市值（億）', r => n(r.cap)], ['f5', '外資 5 日', r => money(r.f5)], ['t5', '投信 5 日', r => money(r.t5)]];

export default async function (box, id) {
  const [s, K, tt, S, ix] = await Promise.all([load('s/T_' + id), loadK('T_' + id), load('themes'), load('stocks'), loadK('IX_TWII').catch(() => null)]), by = Object.fromEntries(S.rows.map(r => [r.id, r])), order = [...tt.themes].sort((a, b) => a.order - b.order).map(x => x.id), rank = tt.themes.filter(x => x.score != null).findIndex(x => x.id === id) + 1, total = tt.themes.filter(x => x.score != null).length;
  const q = QUAD[s.quad], st = { sort: 'cap', dir: -1 }, mem = s.mem.map(([x]) => by[x]).filter(Boolean), miss = s.mem.length - mem.length, away = v => v ? pc((s.c / v - 1) * 100) : '—', kp = (a, b, c = '') => `<div><small>${a}</small><b class="num">${b}</b>${c ? `<small>${c}</small>` : ''}</div>`;
  box.innerHTML = `<p><a href="#flow">← 族群輪動</a>　<small>${esc(s.gname)}</small></p>
  <div class="row between title" style="margin-top:8px"><div><h1>${esc(s.name)}</h1><small>${esc(s.asOf)}・${s.n} 檔成分股平均</small></div><div style="text-align:right"><span class="price num ${cls(s.chg)}">${pc(s.chg, 2)}</span><br><small>今天漲 ${s.nUp} 檔、跌 ${mem.filter(r => r.chg < 0).length} 檔</small></div></div>
  <p class="lead">${esc(s.note)}</p>
  ${q ? `<section class="verdict" style="margin-top:14px"><div class="row"><span class="tag q${Object.keys(QUAD).indexOf(s.quad)}">${esc(s.quad)}</span>${s.hot ? '<span class="tag warn">過熱</span>' : ''}<small>強度 ${n(s.score)} 分，${total} 個族群中排第 ${rank}</small></div><h2 style="margin-top:8px">${esc(q.tip)}</h2><p>${s.hot ? `平均價格已經高出季線 ${n(s.ext)}%，追進去的停損距離太遠，等回檔再說。` : esc(q.todo)}</p></section>` : ''}
  <div class="row" style="margin-top:12px;gap:8px"><a class="btn main" href="#pick" id="pk">從這個族群選股</a><button id="wl">整組加入自選</button></div>
  <h2>族群 K 線與資金</h2><div class="card kcard" id="k"></div><p class="mute" style="margin-top:6px">把成分股每天的漲跌平均後連成的指數，每檔權重相同，起點是 100；上下影線是估計值。量是成交金額（億元）。${s.instN < s.n ? `法人資料目前涵蓋 ${s.instN}／${s.n} 檔。` : ''}</p>
  <div class="kpis" style="margin-top:12px">${kp('近 5 日', delta(s.r5, 1))}${kp('近 20 日', delta(s.r20, 1), s.rs20 == null ? '' : `${s.rs20 >= 0 ? '贏' : '輸'}大盤 ${n(Math.abs(s.rs20), 1)} 個百分點`)}${kp('近 60 日', delta(s.r60, 1))}${kp('近一年', delta(s.r240, 1))}${kp('占大盤成交', s.share == null ? '—' : n(s.share, 1) + '%', s.heat == null ? '' : `比平常${s.heat >= 0 ? '多' : '少'} ${n(Math.abs(s.heat))}%`)}${kp('站上季線', s.above == null ? '—' : n(s.above) + '%', '成分股比例')}</div>
  <div class="cols">
  ${s.up ? `<section><h2>什麼時候漲、什麼時候跌</h2><div class="card"><dl class="kv"><dt class="up">容易漲</dt><dd>${esc(s.up)}</dd><dt class="dn">容易跌</dt><dd>${esc(s.dn)}</dd><dt>要盯什麼</dt><dd>${esc(s.see)}</dd></dl></div></section>` : ''}
  <section><h2>大戶動向</h2><div class="card">${rowsTable([['外資今日', `${money(s.f1)} 億`], ['外資近 5 日', `${money(s.f5)} 億`], ['外資近 20 日', `${money(s.f20)} 億`], ['投信今日', `${money(s.t1)} 億`], ['投信近 5 日', `${money(s.t5)} 億`], ['投信近 20 日', `${money(s.t20)} 億`]])}<small>成分股買賣超張數乘上股價後加總。</small></div></section>
  ${s.etf ? '' : `<section><h2>體質</h2><div class="card">${rowsTable([['通過兩大條件', `${s.pass}／${s.n} 檔`], ['近四季虧損', `${s.loss} 檔`], ['本益比中位數', n(s.pe, 1)], ['股價淨值比中位數', n(s.pb, 2)], ['殖利率中位數', s.yd == null ? '—' : n(s.yd, 1) + '%'], ['毛利率中位數', s.gm == null ? '—' : n(s.gm, 1) + '%'], ['股東權益報酬率中位數', s.roe == null ? '—' : n(s.roe, 1) + '%'], ['負債比中位數', s.debt == null ? '—' : n(s.debt) + '%'], ['上個月合計營收', s.revSum == null ? '—' : `${n(s.revSum)} 億（年增 ${pc(s.revYoY)}）`], ['今年累計營收年增中位數', pc(s.rc)]])}</div></section>`}
  <section><h2>風險有多大</h2><div class="card">${rowsTable([['一年的波動', s.vol == null ? '—' : n(s.vol) + '%'], ['近一年從高點最深跌', pc(s.mdd)], ['大盤漲跌 1% 時', s.beta == null ? '—' : `平均動 ${n(s.beta, 2)}%`], ['離月線', away(s.ma20)], ['離季線', away(s.ma60)], ['離年線', away(s.ma240)], ['有交易所警示', `${s.warn} 檔`]])}</div></section>
  <section><h2>接下來的風險與機率</h2><div class="card">${probs(s.fc, '<br><small>用族群平均走勢估算。單一個股的波動會比族群更大。</small>')}</div></section>
  ${s.us.length || s.rel.length ? `<section><h2>跟誰連動</h2><div class="card">${s.us.length ? `<h3>美股</h3><table><tbody>${s.us.map(u => `<tr data-go="${go(u.id)}"><td><a href="${go(u.id)}"><b>${esc(u.name)}</b> <small>${esc(u.id)}</small></a></td><td>${delta(u.chg)}</td><td><small>20 日</small> ${delta(u.r20, 1)}</td></tr>`).join('')}</tbody></table>` : ''}${s.rel.length ? `<h3 style="margin-top:10px">相關族群</h3><div class="chips" style="margin-top:8px">${s.rel.map(r => { const x = tt.themes.find(t => t.id === r.id); return `<a class="btn" href="#t-${r.id}">${esc(r.name)} ${x ? delta(x.r20, 1) : ''}</a>`; }).join('')}</div>` : ''}</div></section>` : ''}</div>
  <h2>成分股比一比</h2><div id="mt"></div><small>點欄名可以排序。綜合分數越高越好，風險分數越低越穩。法人金額單位億元。${miss ? `有 ${miss} 檔今天沒有行情。` : ''}</small>
  <section id="ai"></section>
  <h2>每家公司在做什麼</h2><div class="card"><dl class="kv co">${s.mem.map(([x, d]) => `<dt><a href="${go(x)}">${esc(by[x]?.name || x)}</a> <small>${esc(x)}</small></dt><dd>${esc(d)}</dd>`).join('')}</dl></div>`;
  const table = () => { const v = sortRows(mem, COLS, st); trail.set(v.map(r => r.id)); $('#mt', box).innerHTML = `<div class="card scroll"><table><thead><tr><th>股票</th>${headCells(COLS, st)}</tr></thead><tbody>${v.map(r => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b> ${flags(r.w)}<br><small>${esc(r.id)} ${esc(r.ind)}</small></a></td>${COLS.map(c => `<td class="num">${c[2](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; };
  $('#mt', box).addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (b) { turn(st, b.dataset.sort); table(); $(`[data-sort="${b.dataset.sort}"]`, box)?.focus(); } }); table();
  $('#pk', box).onclick = () => store.set('pick3', { ...store.get('pick3', {}), th: id });
  $('#wl', box).onclick = () => { const W = lists.all(), name = s.name.slice(0, 12), g = W.g.find(x => x.n === name); if (g) g.ids = [...new Set([...g.ids, ...mem.map(r => r.id)])]; else { if (W.g.length >= 12) return toast('自選群組已經有 12 個，請先刪掉一個'); W.g.push({ n: name, ids: mem.map(r => r.id) }); } toast(lists.save(W) ? `已建立自選群組「${name}」` : '瀏覽器不允許儲存'); };
  const m = ix ? new Map(ix.bars.map(b => [b[0], b[4]])) : null; let carry = null; const ref = m ? K.bars.map(b => carry = m.get(b[0]) ?? carry) : null, nav = d => location.replace('#t-' + order[(order.indexOf(id) + d + order.length) % order.length]);
  const chart = kchart($('#k', box), { key: 'T_' + id, kind: 'theme', title: `${s.name}（族群平均）`, bars: K.bars, chip: K.chip, ref, dp: 2, volName: '成交金額', volUnit: ' 億元', units: { vol: ' 億', flow: ' 億' }, nav, defaults: ['wt', 'f', 't'] });
  askBox($('#ai', box), { title: '請 Claude 查這個族群最近的消息', note: '最近一個月的產業新聞、報價和政策，為什麼漲跌，接下來要盯什麼。', label: `整理${s.name}`, web: true, make: () => `請說明台股「${s.name}」族群（${s.note}）最近的狀況：先用三句話說明這個族群靠什麼賺錢、主要公司怎麼分工，再查最近一個月的重大新聞、產品報價、法說會與政策，解釋近期漲跌的原因，最後列出接下來要盯的三件事，以及什麼情況代表看錯了。

以下是我手上的資料（${s.asOf}），請以此為準並指出和你查到的不一致之處：
- 近 5、20、60 日漲跌：${pc(s.r5)}、${pc(s.r20)}、${pc(s.r60)}${s.quad ? `；狀態：${s.quad}（${QUAD[s.quad].tip}）` : ''}
- 近 5 日外資 ${n(s.f5, 1)} 億、投信 ${n(s.t5, 1)} 億；成分股 ${n(s.above)}% 站上季線
- 本益比中位數 ${n(s.pe, 1)}、今年累計營收年增中位數 ${pc(s.rc)}、近四季虧損 ${s.loss ?? '無資料'} 檔
- 成分股：${mem.slice(0, 15).map(r => `${r.name} ${r.id}`).join('、')}

請分開寫「事實」和「推論」。` });
  return () => chart.destroy();
}
