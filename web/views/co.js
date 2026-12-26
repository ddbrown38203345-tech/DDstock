// 公司簡介（個股頁總覽）：做什麼、向誰買、賣給誰、優勢、長期風險、做類似生意的公司。內容是 AI 整理的靜態檔（know/co、know/us）
import { esc, know, go, px, delta, n, act } from '../util.js';
import { packOf, CYC } from '../core/co.js';

export const profile = (code, usd) => know(usd ? 'us' : packOf(code)).then(K => K.rows[code] ? { ...K.rows[code], asOf: K.asOf } : null, () => null);
const li = l => `<ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`, site = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }, host = u => site(u).split('.').slice(-3).join('.');
const ext = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
// 營收占比：拆得開的畫長條，拆不開的留文字
const mix = m => !m ? '' : typeof m === 'string' ? `<h3>營收從哪裡來</h3><p>${esc(m)}</p>` : `<h3>營收從哪裡來 <small>${m[0]} 年</small></h3><div class="mixb">${m[1].map(([t, v]) => `<div><span>${esc(t)}</span><i class="bar"><i style="width:${v}%"></i></i><b class="num">${n(v, v < 10 && v % 1 ? 1 : 0)}%</b></div>`).join('')}</div>`;

// o：know/co 的一筆，T：know/tags.json
export function card(o, T) {
  const c = CYC[o.cyc], y = (o.asOf || '').split('-'), own = o.web && host(o.web);
  return `<section class="card cop"><p class="say">${esc(o.one)}</p>
  <div class="chain">${o.up ? `<div><small>向誰買</small>${li(o.up)}</div>` : ''}<div class="me"><small>它做什麼</small>${li(o.prod || [])}<span class="tag">${esc(o.kind)}</span></div>${o.down ? `<div><small>賣給誰</small>${li(o.down)}${o.cust ? `<p>大客戶：${o.cust.map(esc).join('、')}</p>` : ''}</div>` : ''}</div>
  ${mix(o.mix)}
  <h3>長期要小心什麼</h3><ul class="dots">${(o.risk || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  <h3>它的優勢</h3><p>${esc(o.moat)}</p>
  <h3>${c[0]}</h3><p>${esc(o.why || '')}${o.why && !/。$/.test(o.why) ? '。' : ''}${c[1] ? `<b>${c[1]}</b>` : ''}</p>
  ${o.riv ? `<h3>主要對手</h3><p>${o.riv.map(([t, id]) => id ? `<a href="${go(id)}">${esc(t)}</a>` : esc(t)).join('、')}</p>` : ''}
  ${o.note ? `<p class="info" style="margin-top:12px">${esc(o.note)}</p>` : ''}
  ${T && o.tags ? `<h3>題材</h3><div class="chips sm">${o.tags.map(([t, k]) => `<a class="btn" href="#tag-${t}">${esc(T.rows[t].n)}${k ? '' : ' <small>不是主力</small>'}</a>`).join('')}</div>` : ''}
  <details class="q"><summary>這些內容從哪裡來</summary><p>AI 在 ${y[0]} 年 ${+y[1]} 月上網查過再整理，不會每天更新，可能有錯或過時${o.sure === 'mid' ? '；這一家查得到的資料比較少，更要小心' : ''}。重要的決定，請以公司年報為準。${o.src ? `查過的網頁：${o.src.map(u => ext(u, own && site(u).endsWith(own) ? `公司官網` : site(u))).filter((x, i, a) => a.indexOf(x) === i).join('、')}。` : ''}${o.web ? `${ext(o.web, '打開公司官網')}` : ''}</p></details></section>`;
}
// 還沒有整理簡介的公司（多半是剛上市櫃的）：先放官方登記的資料，每天會自動更新。who：[全名, 成立, 掛牌, 官網]
export const basic = (who, ind, cap) => `<section class="card"><p>這家還沒有整理簡介，先放官方登記的資料。</p><dl class="kv co" style="margin-top:8px"><dt>公司全名</dt><dd>${esc(who[0])}</dd>${ind ? `<dt>產業</dt><dd>${esc(ind)}</dd>` : ''}${who[1] ? `<dt>成立</dt><dd>${esc(who[1].replaceAll('-', '/'))}</dd>` : ''}${who[2] ? `<dt>掛牌</dt><dd>${esc(who[2].replaceAll('-', '/'))}</dd>` : ''}${cap ? `<dt>市值</dt><dd>${n(cap)} 億元</dd>` : ''}</dl>${who[3] ? `<p style="margin-top:10px">${ext(who[3], '到公司官網看它在做什麼')}</p>` : ''}<small>來源：證交所、櫃買中心的公司基本資料。</small></section>`;
// 做類似生意的公司：比產品、客戶和題材有多像，不是比股價走勢
export function kinTable(ids, by, code) {
  const l = ids.map(id => by[id]).filter(Boolean); if (!l.length) return '';
  return `<h2>做類似生意的公司</h2><section class="card"><table class="fit"><thead><tr><th>公司</th><th>收盤</th><th>本益比</th><th>現在</th></tr></thead><tbody>${l.map(r => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b> <small>${esc(r.id)}</small></a></td><td class="num">${px(r.c)}<br>${delta(r.chg)}</td><td class="num">${r.pe == null ? '虧損' : n(r.pe, 1)}</td><td>${act(r.act)}</td></tr>`).join('')}</tbody></table><p class="mute" style="margin-top:8px">生意像，漲跌也常常一起來。同時買好幾檔，風險並沒有分散。</p><p style="margin-top:10px"><a class="btn" href="#vs/${[code, ...l.slice(0, 3).map(r => r.id)].join(',')}">放在一起比較</a></p></section>`;
}
