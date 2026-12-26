// 策略教室各頁共用：評價標籤、輸贏長條、型態示意圖、今天符合的股票
import { esc, n, px, pc, act, flags, go, load, trail, onDay } from '../util.js';
import { GRADES, PAT_GRADES, RULES, costOf, prep, recap, spot, stateOf, stopAt, trades } from '../core/strategy.js';
import { adjust } from '../core/kbars.js';
import { qualify, rowFund } from '../core/stock.js';

const TONE = { good: 'buy', small: 'watch', none: '', bad: 'avoid' };
export const gradeTag = g => `<span class="tag ${TONE[g]}">${GRADES[g][0]}</span>`;
export const patTag = g => `<span class="tag ${{ good: 'buy', none: '', bad: 'watch' }[g]}">${PAT_GRADES[g][0]}</span>`;
export const sign = (v, d = 1) => `<b class="num ${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${pc(v, d)}</b>`;
// 做 100 次會贏幾次、輸幾次，各賺賠多少
// 停損要碰到就賣，還是等收盤？同一批訊號兩種做法各算一次
export const cutText = L => { const c = L?.cut; return c?.now[0] ? `把 ${L.rules.length} 種策略碰到停損的交易重算一次：<b>碰到就賣</b>，平均賠 ${n(-c.now[1], 1)}%，最慘的 5% 至少賠 ${n(-c.now[2])}%；<b>等收盤跌破、隔天再賣</b>，平均賠 ${n(-c.late[1], 1)}%，最慘的 5% 至少賠 ${n(-c.late[2])}%。${c.late[2] < c.now[2] ? '等收盤偶爾能躲過假跌破，但遇到大跌會賠得更多。' : ''}` : ''; };
export const winBar = (r, unit = 100) => `<div class="wl" role="img" aria-label="做 ${unit} 次大約贏 ${r.win} 次"><i style="width:${r.win}%"></i><u style="width:${100 - r.win}%"></u></div><div class="row between wlt"><small>贏 ${r.win} 次，平均賺 <b class="up num">${n(r.up, 1)}%</b></small><small>輸 ${100 - r.win} 次，平均賠 <b class="dn num">${n(-r.dn, 1)}%</b></small></div>`;
// 型態示意圖：最近三根以內，用相對高低畫，不是真實價格
export const sketch = (draw, w = 96, h = 84) => { const s = w / (draw.length + 0.6), y = v => 4 + (10 - v) / 10 * (h - 8); return `<svg width="${w}" height="${h}" aria-hidden="true">${draw.map(([o, hi, lo, c], i) => { const x = s * (i + 0.8), k = c >= o ? 'var(--up)' : 'var(--dn)', a = y(Math.max(o, c)), z = y(Math.min(o, c)), b = Math.min(18, s * 0.62); return `<path d="M${x.toFixed(1)} ${y(hi).toFixed(1)}V${y(lo).toFixed(1)}" stroke="${k}" stroke-width="1.6"/><rect x="${(x - b / 2).toFixed(1)}" y="${a.toFixed(1)}" width="${b.toFixed(1)}" height="${Math.max(1.6, z - a).toFixed(1)}" rx="1" fill="${k}"/>`; }).join('')}</svg>`; };

// 今天出現訊號的股票：兩大條件都過的排前面。快照版只收部分股票，沒收的不給連結
export async function today(box, ids, { stop = true, empty = '沒有股票出現這個訊號。沒有訊號就不用做事，這也是策略的一部分。' } = {}) {
  const by = Object.fromEntries((await load('stocks')).rows.map(r => [r.id, r])), R = ids.map(id => by[id]).filter(Boolean).map(r => ({ ...r, pass: qualify(rowFund(r)).pass })), st = { all: !R.some(r => r.pass) }; if (!R.length) { box.innerHTML = `<p class="card">${ids.length ? '有訊號的股票都不在這份快照裡，完整版才看得到。' : empty}</p>`; return; }
  const draw = () => { const v = R.filter(r => st.all || r.pass); trail.set(v.map(r => r.id)); box.innerHTML = `<div class="chips" role="group" aria-label="篩選">${[[false, `通過兩大條件 ${R.filter(r => r.pass).length}`], [true, `全部 ${R.length}`]].map(([k, t]) => `<button data-all="${k ? 1 : ''}" aria-pressed="${st.all === k}">${t}</button>`).join('')}</div>${v.length ? `<div class="card scroll" style="margin-top:10px"><table><thead><tr><th>股票</th><th>收盤</th><th>燈號</th><th>風險</th>${stop ? '<th>停損價</th>' : ''}</tr></thead><tbody>${v.slice(0, 60).map(r => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b> ${flags(r.w)}<br><small>${esc(r.id)} ${esc(r.ind)}</small></a></td><td class="num">${px(r.c)}</td><td>${act(r.act, 1) || '—'}</td><td class="num">${n(r.risk)}</td>${stop ? `<td class="num">${r.atr ? px(r.c * stopAt(r.c, r.c * r.atr / 100)) : '—'}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="card" style="margin-top:10px">有訊號的股票都沒通過兩大條件：本益比太高、虧損或營收在衰退。建議這次先跳過。</p>'}`; };
  box.onclick = e => { const b = e.target.closest('[data-all]'); if (b) { st.all = !!b.dataset.all; draw(); } }; draw();
}

// 個股頁：每一種策略在這檔現在是買、賣、抱著還是空手，還有最近出現的型態
export function signals(el, { bars, factor, kind, on, lab, light, play }) {
  const x = prep(adjust(bars, factor)), cost = { ...costOf(kind), from: on ? Math.max(0, bars.findIndex(b => b[0] >= on)) : 0 }, day = d => d.slice(5).replace('-', '/'), full = d => d.replaceAll('-', '/');
  if (x.n - cost.from < 260) { el.innerHTML = '<p class="mute">這檔掛牌不到一年，還不能試算策略。</p>'; return; }
  const G = lab ? Object.fromEntries(lab.rules.map(r => [r.id, r.grade])) : {}, P = lab ? Object.fromEntries(lab.pats.map(p => [p.id, p.grade])) : {}, R = RULES.map(r => { const T = trades(x, r, cost); return { r, s: stateOf(T, x), q: recap(T, x, cost) }; }), of = k => R.filter(v => v.s.k === k), link = v => `<a href="#r-${v.r.id}">${esc(v.r.name)}</a>`, names = l => l.map(link).join('、'), buy = of('buy'), sell = of('sell'), hold = of('hold'), weak = buy.length && lab && buy.every(v => ['none', 'bad'].includes(G[v.r.id]));
  const pats = spot(x, 20).flatMap(([i, l]) => l.map(p => [x.d[i], p])).reverse().slice(0, 4), now = v => ({ buy: '<b class="good">買進訊號</b>', sell: `<b class="serious">賣出訊號</b>（${pc(v.s.r * 100)}）`, hold: `抱著（${pc(v.s.r * 100)}）`, none: '空手' }[v.s.k]);
  el.innerHTML = `<p>${buy.length ? `<b class="good">${onDay(x.d.at(-1))}出現買進訊號：</b>${names(buy)}。${weak ? '這幾種長期都沒有比隨便買好，不用因為它急著買。' : ''}` : `${onDay(x.d.at(-1))}沒有策略出現買進訊號。`}${sell.length ? ` <b class="serious">${onDay(x.d.at(-1))}出現賣出訊號：</b>${names(sell)}。` : ''}</p>${hold.length ? `<p class="mute" style="margin-top:4px">照規則還抱著的有 ${hold.length} 種${hold.length <= 5 ? `：${names(hold)}` : ''}，其餘空手。</p>` : ''}${buy.length && light?.level < 2 ? `<p class="serious" style="margin-top:4px">大盤是${esc(light.name)}，買進訊號常常是假的，寧可少做。</p>` : ''}
  <details class="pro" style="margin-top:4px"><summary>${RULES.length} 種策略在這檔的成績</summary><ul class="plays">${R.map(v => `<li><div>${link(v)}${G[v.r.id] ? ` ${gradeTag(G[v.r.id])}` : ''}<small>${now(v)}　${v.q.n ? `做過 ${v.q.n} 次、贏 ${v.q.win} 次　` : ''}${v.q.n || v.s.k === 'hold' ? `一直照做 ${sign(v.q.sum * 100, Math.abs(v.q.sum) < 1 ? 1 : 0)}` : '還沒出現過'}</small></div><button data-play="${v.r.id}" aria-label="把${esc(v.r.name)}的買賣點畫在圖上">畫圖</button></li>`).join('')}</ul><small>從 ${full(R[0].q.from)} 開始算，含手續費和稅。同一段時間一直抱著是 ${sign(R[0].q.hold * 100, Math.abs(R[0].q.hold) < 1 ? 1 : 0)}。單一檔的次數太少，標籤是全市場的成績，比較準。</small></details>
  ${pats.length ? `<p style="margin-top:10px"><b>最近的 K 線型態：</b>${pats.map(([d, p]) => `${day(d)} ${esc(p.name)}<small>（教科書${p.side > 0 ? '看漲' : '看跌'}${P[p.id] ? `，實際${PAT_GRADES[P[p.id]][0]}` : ''}）</small>`).join('、')}。<a href="#shape">看圖鑑</a></p>` : ''}
  <p class="row pro" style="margin-top:12px;gap:8px">${pats.length ? '<button data-pat="1">把型態標在圖上</button>' : ''}<a class="btn" href="#learn">策略教室</a></p>`;
  el.onclick = e => { const b = e.target.closest('button'); if (b?.dataset.play) play({ rule: b.dataset.play }); else if (b?.dataset.pat) play({ pat: true }); };
}
