// 個股總覽的三張卡：短中長期、現在貴不貴、多方和空方的理由。算法在 core/span.js 和 core/value.js，這裡只負責畫
import { $, esc, n, pc, settings, valueLive, PACK } from '../util.js';
import { ADVICE, spans, sum, versus } from '../core/span.js';
import { band, perOf, prefer, worth, TEST } from '../core/value.js';
import { how, say, tm } from './parts.js';

const TAG = { ok: 'buy', wait: 'hot', watch: 'watch', no: 'avoid' }, SIGN = { up: ['▲', 'up'], hot: ['▲', 'up'], dn: ['▼', 'dn'], side: ['—', ''] };
const mark = ok => `<span class="${ok ? 'good' : ok == null ? 'mute' : 'serious'}" aria-hidden="true">${ok ? '✓' : ok == null ? '?' : '✕'}</span>`, list = l => `<ul class="checks two">${l.map(([ok, t]) => `<li>${mark(ok)}<span>${esc(t)}</span></li>`).join('')}</ul>`;

// 成績單的一格 → 一句話。平均要差得夠穩定才說好壞；中途大跌的機會差 5 個百分點以上才提
export function word(h) { const g = h[0] - h[1], d = h[4] - h[5]; return `${h[7] >= 2 && g > 0 ? '比隨便買好一點' : h[7] <= -2 && g < 0 ? '比隨便買差' : '和隨便買差不多'}${d >= 5 ? '，但中途大跌的機會高很多' : d <= -5 ? '，中途大跌的機會低一些' : ''}`; }
const past = (x, L) => { const h = L?.spans?.[x.k]?.[x.state]; if (!h) return ''; const y = Math.round((Date.parse(L.asOf) - Date.parse(L.from)) / 864e5 / 365.25); return `<p style="margin-top:8px"><b>以前的成績：${word(h)}。</b></p><details class="q"><summary>看歷史成績</summary><table class="fit"><thead><tr><th>抱 ${x.hold} 個交易日</th><th>這種情形</th><th>隨便買</th></tr></thead><tbody><tr><td>平均報酬</td><td class="num">${pc(h[0], 1)}</td><td class="num">${pc(h[1], 1)}</td></tr><tr><td>賺錢的機會</td><td class="num">${h[2]}%</td><td class="num">${h[3]}%</td></tr><tr><td>中途跌超過 ${x.dip}%</td><td class="num">${h[4]}%</td><td class="num">${h[5]}%</td></tr></tbody></table><small>全部上市櫃股票過去約 ${y} 年，出現「${x.trend}」共 ${n(h[6])} 次，隔天開盤買，還沒扣手續費和稅。只有現在還掛牌的股票，會比實際樂觀一點。</small></details>`; };

// 短、中、長期。o：spans() 要的資料；L：策略成績單（只有台股個股有）；dp：價格怎麼寫
export function drawSpans(el, o, { L, dp }) {
  const S = spans(o), ok = S.filter(x => x.state); el.hidden = !ok.length; if (!ok.length) return; const wide = matchMedia('(min-width:761px)').matches; let on = wide ? 'm' : '';
  if (on && !S.find(x => x.k === on).state) on = ok[0].k;
  const draw = () => {
    const x = S.find(v => v.k === on);
    el.innerHTML = `<h3>短期、中期、長期</h3>${say(sum(S))}<div class="sns" role="group" aria-label="看哪一段">${S.map(v => `<button type="button" data-s="${v.k}" aria-pressed="${v.k === on}"${v.state ? '' : ' disabled'}><small>${v.name}<i>${v.len}</i></small>${v.state ? `<b class="${SIGN[v.state][1]}">${SIGN[v.state][0]} ${{ hot: '漲多了' }[v.state] || v.trend}</b><span class="tag ${TAG[v.advice]}">${ADVICE[v.advice]}</span>` : '<b class="mute">資料不夠</b>'}</button>`).join('')}</div>${x ? `<div class="snd"><p><b>${x.name}${ADVICE[x.advice]}：</b>${esc(x.why)}。</p>${list([...x.line, ...x.more])}<p>${x.key.up ? `收盤跌破${x.key.name} <b class="num">${dp(x.key.p)}</b>，就不算向上了。` : `收盤站回${x.key.name} <b class="num">${dp(x.key.p)}</b>，再重新看。`}</p>${past(x, L)}${how('三段用同一套規則，只是均線長度不同。短期看 5 日線和月線，中期看月線和季線，長期看季線和年線：股價和快線都在慢線上面、慢線也往上，才算向上；全部相反算向下；其他是盤整。比慢線高出 10%、20%、40% 算漲多了。下面幾項是輔助：偏弱的比較多，就算趨勢向上也改成先觀察。大盤紅燈、橘燈，或沒通過兩大條件時，最多只給「先觀察」。')}</div>` : '<p class="mute snh">點一段，看根據和要注意的價位。</p>'}`;
  };
  el.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; on = on === b.dataset.s ? '' : b.dataset.s; draw(); $(`[data-s="${b.dataset.s}"]`, el).focus({ preventScroll: true }); }; draw();
}

// 現在貴不貴：和這檔自己的過去比，再換算成三個價位。cyc()：是不是景氣循環股；live()：頁面還在不在
export async function drawWorth(el, { id, asOf, bars, sp, fin, close, cyc, dp, pe }, live) {
  const web = !PACK && settings().fm; let rows = null, own = false; if (web) { el.hidden = false; el.innerHTML = '<h3>現在貴不貴</h3><p class="loading">正在查歷年的本益比…</p>'; rows = await valueLive(id, asOf).catch(() => null); }
  const loop = await cyc(); if (!live()) return; if (!rows?.length) { rows = perOf(bars, fin); own = true; const last = rows.at(-1)?.[1]; if (!(pe > 0 && last > 0 && Math.abs(Math.log(last / pe)) < 0.25)) rows = []; } // 自己算的和公布的本益比差太多，就不用
  const B = [, band(rows, bars, 1, own ? [] : sp), band(rows, bars, 2, own ? [] : sp)], c = prefer(B[1], B[2], loop), b = B[c], w = worth(b, close), NAME = [, '本益比', '股價淨值比'][c], u = c === 1 ? 1 : 2;
  if (!w || own && loop) { el.hidden = false; el.innerHTML = `<h3>現在貴不貴</h3><p class="mute" style="margin-top:6px">${b && b.now == null ? '最近四季虧損，沒有本益比，不能用這個方法估價位。' : loop ? '景氣循環股要看淨值比，這次查不到，先不寫價位。' : '過去的資料太少，還不能和自己比。'}</p>`; return; }
  const lo = Math.min(close, w.lo) * 0.97, hi = Math.max(close, w.hi) * 1.03, at = v => Math.round((v - lo) / (hi - lo) * 1000) / 10, to = v => `<small>${pc((v / close - 1) * 100, 0)}</small>`;
  el.hidden = false; el.innerHTML = `<h3>現在貴不貴</h3>${say(`和自己的過去比：${b.word}`, b.word === '很貴' ? 'serious' : '')}<p>${tm(NAME)} <b class="num">${n(b.now, u)}</b> 倍，過去 ${b.years} 年有 ${n(b.rank * 100)}% 的時間比現在便宜。</p>
  <div class="wsc" role="img" aria-label="便宜價 ${dp(w.cheap)}，合理價 ${dp(w.fair)}，偏貴價 ${dp(w.dear)}，現在 ${dp(close)}"><i style="left:0;width:${at(w.cheap)}%"></i><i style="left:${at(w.cheap)}%;width:${at(w.dear) - at(w.cheap)}%"></i><i style="left:${at(w.dear)}%;right:0"></i><u style="left:${at(w.fair)}%"></u><b style="left:${at(close)}%"></b></div>
  <div class="ws3">${[['便宜價', w.cheap], ['合理價', w.fair], ['偏貴價', w.dear]].map(([t, v]) => `<div><small>${t}</small><b class="num">${dp(v)}</b>${to(v)}</div>`).join('')}</div>
  <p class="mute" style="margin-top:8px">圓點是現在的 ${dp(close)}。${w.zone === 'cheap' ? '<b class="serious">便宜通常有原因，先看獲利是不是變差，不代表會漲回去。</b>' : '這是用過去的倍數推算，不是預測會漲到哪裡。'}</p>
  ${how(`現在每股${c === 1 ? '獲利' : '淨值'}約 ${n(w.e, 2)} 元，乘上這檔自己過去 ${b.years} 年的${NAME}：四分之一的時間低於 ${n(b.q[1], u)} 倍（便宜價），一半低於 ${n(b.q[2], u)} 倍（合理價），四分之三低於 ${n(b.q[3], u)} 倍（偏貴價）。${c === 1 ? '獲利變了，三個價位就跟著變。' : loop ? '景氣循環股獲利最好時本益比最低，所以改看淨值比。' : ''}${own ? '這次用本站存的每季獲利算，和交易所公布的本益比會差一點。' : ''}<br>便宜不等於會漲：回測裡，本益比在自己過去偏低的，之後一年沒有漲得比較多。看得出差別的是淨值比太高的時候：最高一成時，一年後跌掉兩成以上的有 ${TEST.top}%，其他時候 ${TEST.rest}%。`)}`;
}

// 多方和空方各有哪些理由
export function drawVersus(el, o) {
  const V = versus(o), all = V.up + V.dn; el.hidden = !all; if (!all) return;
  el.innerHTML = `<h3>多方和空方的理由</h3><div class="row between vsn"><b class="up">多方 ${V.up}</b><b class="dn">空方 ${V.dn}</b></div><i class="ud" role="img" aria-label="多方 ${V.up} 個理由，空方 ${V.dn} 個"><i style="width:${V.up / all * 100}%"></i></i><details class="q"><summary>看是哪些</summary>${V.rows.map(r => `<h4>${r.name}</h4>${list([...r.up.map(t => [true, t]), ...r.dn.map(t => [false, t])])}`).join('')}<small>只數看得到的理由有幾個，不是勝率。</small></details>`;
}
