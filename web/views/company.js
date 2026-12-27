// 個股頁的「公司」分頁：做什麼、在市場裡的分量、賣 100 元賺多少、優點缺點、和誰競爭、這一行怎麼運作、長期要看什麼。ETF 另有一套說明
// 數字由 core/company.js 從總表和財報算，每天跟著資料更新；文字是 know/ 裡不會每天變的知識
import { esc, know, go, n, px, delta, pc } from '../util.js';
import { CYC } from '../core/co.js';
import { ETFS, KINDS, LONG, crew, hundred, paid, place, rankIn, rivals, sides, years } from '../core/company.js';
import { what, origin } from './co.js';
import { how, say } from './parts.js';

const li = L => L.map(x => `<li>${x}</li>`).join(''), yi = v => v == null ? '' : v >= 1e4 ? `${n(v / 1e4, 1)} 兆` : `${n(v)} 億`;
const two = (g, b) => `<div class="pc2"><section class="card gd"><h3>優點</h3><ul>${g || '<li>目前的數字裡沒有特別突出的。</li>'}</ul></section><section class="card bd"><h3>缺點和風險</h3><ul>${b || '<li>目前的數字裡沒有特別要注意的，但仍要設停損。</li>'}</ul></section></div>`, row = ([t, d]) => `<b>${esc(t)}</b><br><span class="mute">${esc(d)}</span>`;

const size = p => `<h2>在市場裡有多重</h2><section class="card">${say(`${p.word}：${esc(p.mk)}公司裡市值第 ${n(p.rank)} 大，共 ${n(p.of)} 家`)}<div class="wt"><i style="width:${Math.max(0.6, Math.min(100, p.w)).toFixed(2)}%"></i></div><p>約占全部${esc(p.mk)}公司市值的 <b>${n(p.w, p.w < 1 ? 2 : 1)}%</b>。${p.pts == null ? '' : `它漲或跌 1%，加權指數大約跟著動 <b>${n(p.pts, p.pts < 10 ? 1 : 0)} 點</b>。`}</p><p class="mute" style="margin-top:6px">${{ big: '權值股就是市值大、對大盤影響大的股票。外資買賣台股時一定會碰到它，大盤型 ETF 也一定有它；買了這種 ETF 又單買它，等於加碼同一檔。', mid: '中型股比權值股活潑，法人願不願意買差很多，看籌碼比較有參考價值。', small: '小型股成交少，消息和少數大戶就能影響股價，漲跌都快。買的金額要小，而且一定先想好怎麼賣。' }[p.k]}</p>${how('用市值占比推算。官方算指數時會扣掉特別股等少數股票，所以和證交所公布的比重會差一點。')}</section>`;

function money(h) {
  const cost = Math.max(0, h.cost), fee = Math.max(0, h.fee), op = Math.max(0, h.op), sum = cost + fee + op || 1, S = [['cost', '做產品的成本', cost], ['fee', '人事、研發、行銷等費用', fee], ['op', '本業賺到', op]];
  return `<h2>每賣 100 元，留下多少</h2><section class="card">${say(h.net > 0 ? `最後賺 ${n(h.net, 1)} 元` : `最後倒賠 ${n(-h.net, 1)} 元`)}<div class="hun" role="img" aria-label="${S.map(x => `${x[1]} ${n(x[2], 1)} 元`).join('，')}">${S.filter(x => x[2] > 0).map(([k, , v]) => `<i class="${k}" style="width:${(v / sum * 100).toFixed(1)}%">${v / sum > 0.09 ? n(v) : ''}</i>`).join('')}</div><p class="legend">${S.map(([k, t, v]) => `<span><i class="hu ${k}"></i>${t} ${n(k === 'op' ? h.op : v, 1)}</span>`).join('')}</p><p class="mute" style="margin-top:8px">${h.op <= 0 ? '本業本身是虧的。' : ''}從本業再加減利息、投資和稅，才是最後賺的 ${n(h.net, 1)} 元${h.net > h.op * 1.3 && h.op > 0 ? '。最後賺的比本業還多，代表有不少業外收入，要看是不是每年都有' : ''}。${h.when ? `資料：${esc(h.when)}。` : ''}</p></section>`;
}

function fight(r, L, C, o, dv, by) {
  const R = [['市值', 'cap', 1], ['毛利率', 'gm', 1], ['營收成長', 'rc', 1], ['股東權益報酬', 'roe', 1], ['本益比（低的在前）', 'pe', -1]].map(([t, k, d]) => [t, rankIn(r, C.rows, k, d)]).filter(x => x[1]);
  return `<h2>和誰競爭</h2><section class="card">${dv ? `<p style="margin-bottom:10px">${esc(dv)}</p>` : ''}${o?.riv ? `<p>主要對手：${o.riv.map(([t, id]) => id ? `<a href="${go(id)}">${esc(t)}</a>` : esc(t)).join('、')}。</p>` : ''}
  ${R.length ? `<h3>在「${esc(C.name)}」${n(C.rows.length)} 家裡排第幾</h3><div class="mixb rk">${R.map(([t, x]) => `<div><span>${t}</span><i class="bar"><i style="width:${((x.of - x.rank + 1) / x.of * 100).toFixed(1)}%"></i></i><b class="num">${x.rank}／${x.of}</b></div>`).join('')}</div>` : ''}
  ${L.length > 1 ? `<h3>放在一起看</h3><table class="fit riv"><thead><tr><th>公司</th><th>市值</th><th>毛利率</th><th>營收年增</th><th>本益比</th><th class="m">今天</th></tr></thead><tbody>${L.map(x => `<tr${x.id === r.id ? ' class="me"' : ` data-go="${go(x.id)}"`}><td>${x.id === r.id ? `<b>${esc(x.name)}</b>` : `<a href="${go(x.id)}">${esc(x.name)}</a>`}</td><td>${yi(x.cap)}</td><td>${x.gm ? `${n(x.gm, 1)}%` : ''}</td><td>${x.rc == null ? '' : pc(x.rc, 0)}</td><td>${x.pe == null ? '虧損' : n(x.pe, 1)}</td><td class="m">${delta(x.chg)}</td></tr>`).join('')}</tbody></table><p class="mute" style="margin-top:8px">做的生意像，漲跌也常一起來。同時買好幾檔，風險沒有分散。</p><p style="margin-top:10px"><a class="btn" href="#vs/${[r.id, ...L.filter(x => x.id !== r.id).slice(0, 3).map(x => x.id)].join(',')}">把走勢放在一起比</a></p>` : ''}</section>`;
}

const trade = (o, T, W) => { const L = (o?.tags || []).filter(x => x[1]).map(x => [x[0], T.rows[x[0]], W.rows[T.rows[x[0]]?.n]]).filter(x => x[2]).slice(0, 4); return !L.length ? '' : `<h2>這一行怎麼運作</h2>${L.map(([t, x, w], i) => `<details class="card" style="margin-top:10px"${i ? '' : ' open'}><summary><b>${esc(x.n)}</b> <small>${esc(x.d)}</small></summary><dl class="ind"><dt>怎麼賺錢</dt><dd>${esc(w.h)}</dd><dt>先看什麼數字</dt><dd>${esc(w.k)}</dd><dt>競爭</dt><dd>${esc(w.r)}</dd><dt>長期要小心</dt><dd>${esc(w.l)}</dd></dl><p style="margin-top:10px"><a class="btn" href="#tag-${t}">看做這門生意的全部公司</a></p></details>`).join('')}`; };

function long(o, d, y, div) {
  const K = KINDS[o?.kind], C = o && LONG[o.cyc], most = Math.max(1e-9, ...y.rows.map(x => Math.abs(x[1])));
  return `<h2>長期抱要看什麼</h2><section class="card">${C ? say(C[0]) + `<p>${esc(C[1])}${o.why ? `這家公司的情況：${esc(o.why.replace(/。$/, ''))}。` : ''}</p>` : ''}${d ? `<h3>這一檔的重點</h3><p>${esc(d)}</p>` : ''}
  ${y.rows.length > 1 ? `<h3>過去每年每股賺多少</h3><div class="mixb">${y.rows.map(([k, v]) => `<div><span>${k} 年</span><i class="bar"><i style="width:${(Math.abs(v) / most * 100).toFixed(1)}%${v < 0 ? ';background:var(--crit)' : ''}"></i></i><b class="num">${n(v, 2)}</b></div>`).join('')}</div><p class="mute" style="margin-top:6px">${y.rows.length} 個完整年度裡有 ${y.win} 年賺錢，${y.up > 0 ? '最後一年比第一年多' : '最後一年沒有比第一年多'}。${div ? `股利已經連續發了 ${div} 年。` : ''}</p>` : ''}
  ${K ? `<h3>每季財報出來時，盯這三件事</h3><ol class="steps">${li(K[3].map(esc))}</ol>` : ''}<p class="mute">長期持有也要有賣出的理由。先寫下「當初為什麼買」，理由不在了就賣，不要等回本。</p></section>`;
}

// el：分頁，c：{ code, usd, s, by, o, T, index, today }
export async function fillAbout(el, { code, usd, s, by, o, T, index, today }) {
  const [W, D] = await Promise.all([know('trade').catch(() => ({ rows: {} })), know('deep').catch(() => ({ rows: {} }))]), d = D.rows[code], r = usd ? null : by[code], rows = usd ? [] : Object.values(by), name = Object.fromEntries((s.themes || []).map(t => [t.id, t.name]));
  if (s.eg || s.etf || s.industry === 'ETF') {
    const E = ETFS[s.eg]; el.innerHTML = `<h2>這檔 ETF 在買什麼</h2><section class="card">${say(esc(d?.s || s.desc || 'ETF 是把很多檔股票或債券裝在一起，切成小份來賣。'))}<p class="mute">ETF 是一籃子的股票或債券，像股票一樣買賣。你買的是整籃，單一公司倒閉影響有限，但整個市場下跌時一樣會跌。</p></section>
    <h2>優點和缺點</h2>${two(li((d?.g || E?.[0] || []).map(esc)), li((d?.b || E?.[1] || []).map(esc)))}
    <h2>長期抱要看什麼</h2><section class="card">${E ? say(E[2]) : ''}${d ? `<p>${esc(d.l)}</p><h3>和誰比</h3><p>${esc(d.v)}</p>` : ''}${E ? '' : '<p>先看它追蹤什麼、費用多少，再和市值型的 ETF 比長期報酬。</p>'}<h3>每半年檢查一次</h3><ol class="steps"><li><b>含息總報酬</b>：把配息加回去，和同類、和市值型比，不要只看配息率。</li><li><b>費用</b>：每年都會扣，差 0.5% 放二十年會差將近一成。</li><li><b>規模</b>：太小的 ETF 可能被清算下市。</li><li><b>折溢價</b>：市價比淨值貴超過 1% 時先不要買。</li></ol>${s.eg ? `<p style="margin-top:10px"><a class="btn" href="#etf/${esc(s.eg)}">看同類的 ETF</a></p>` : ''}</section>`; return;
  }
  const p = place(r, rows, index), h = hundred(s.fin, s.fund), y = years(s.fin), div = usd ? 0 : paid(s.div, today), C = r ? crew(r, rows, name) : { name: '', rows: [] }, S = r ? sides(r, { crew: C, place: p, paid: div, div: !!s.histOk }) : { good: [], bad: [] }, K = KINDS[o?.kind];
  const good = [...(d?.g || []).map(esc), ...(o && !d ? [esc(o.moat)] : []), ...S.good.map(row), ...(!d && K ? [`${esc(K[1])} <small>這類公司的共通點</small>`] : [])], bad = [...(d?.b || []).map(esc), ...(d ? [] : o?.risk || []).map(esc), ...S.bad.map(row), ...(!d && K ? [`${esc(K[2])} <small>這類公司的共通點</small>`] : [])];
  el.innerHTML = `<h2>這家公司在做什麼</h2><section class="card cop">${d ? `<p class="say">${esc(d.s)}</p>${o ? `<p>${esc(o.one)}</p>` : ''}` : ''}${o ? what(o, !d) : `<p>${esc(s.desc || '還沒有整理這家公司的簡介。')}</p>`}${K ? `<h3>靠什麼賺錢：${esc(o.kind)}</h3><p>${esc(K[0])}</p>` : ''}${o ? `<h3>${CYC[o.cyc][0]}</h3><p>${esc(CYC[o.cyc][1] || '獲利會跟著經濟好壞起伏，但不會像原物料那樣大賺大賠。')}</p>` : ''}${o?.note ? `<p class="info" style="margin-top:12px">${esc(o.note)}</p>` : ''}</section>
  ${p ? size(p) : ''}${h ? money(h) : ''}<h2>優點和缺點</h2>${two(li(good), li(bad))}<p class="mute" style="margin-top:8px">有數字的那幾條每天跟著資料重算，門檻是本站訂的。優點多不代表會漲，缺點多也不代表會跌。</p>
  ${r ? fight(r, rivals(r, rows, o?.like), C, o, d?.v) : o?.riv || d ? `<h2>和誰競爭</h2><section class="card">${d ? `<p>${esc(d.v)}</p>` : ''}${o?.riv ? `<p>主要對手：${o.riv.map(([t, id]) => id ? `<a href="${go(id)}">${esc(t)}</a>` : esc(t)).join('、')}。</p>` : ''}</section>` : ''}
  ${T ? trade(o, T, W) : ''}${long(o, d?.l, y, div)}
  ${T && o?.tags || s.themes?.length ? `<h2>同一群的股票</h2><section class="card">${s.themes?.length ? `<div class="links">${s.themes.map(t => `<a href="#t-${esc(t.id)}"><b>${esc(t.name)}</b><small>${esc(t.note)}</small></a>`).join('')}</div>` : ''}${T && o?.tags ? `<h3>題材</h3><div class="chips sm">${o.tags.map(([t, k]) => `<a class="btn" href="#tag-${t}">${esc(T.rows[t].n)}${k ? '' : ' <small>不是主力</small>'}</a>`).join('')}</div>` : ''}</section>` : ''}${o ? `<section class="card" style="margin-top:12px">${origin(o)}</section>` : ''}`;
}
