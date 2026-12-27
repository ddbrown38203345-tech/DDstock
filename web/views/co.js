// 公司簡介：做什麼、向誰買、賣給誰、營收占比、資料來源。個股頁的總覽放短版，「公司」分頁（company.js）放完整的。內容是 AI 整理的靜態檔（know/co、know/us）
import { esc, know, n } from '../util.js';
import { packOf, CYC } from '../core/co.js';

export const profile = (code, usd) => know(usd ? 'us' : packOf(code)).then(K => K.rows[code] ? { ...K.rows[code], asOf: K.asOf } : null, () => null);
const li = l => `<ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`, site = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }, host = u => site(u).split('.').slice(-3).join('.');
const ext = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
// 營收占比：拆得開的畫長條，拆不開的留文字
const mix = m => !m ? '' : typeof m === 'string' ? `<h3>營收從哪裡來</h3><p>${esc(m)}</p>` : `<h3>營收從哪裡來 <small>${m[0]} 年</small></h3><div class="mixb">${m[1].map(([t, v]) => `<div><span>${esc(t)}</span><i class="bar"><i style="width:${v}%"></i></i><b class="num">${n(v, v < 10 && v % 1 ? 1 : 0)}%</b></div>`).join('')}</div>`;

// 一句話、向誰買、它做什麼、賣給誰、營收占比。o：know/co 的一筆，one：要不要把那句話放大
export const what = (o, one = true) => `${one ? `<p class="say">${esc(o.one)}</p>` : ''}<div class="chain">${o.up ? `<div><small>向誰買</small>${li(o.up)}</div>` : ''}<div class="me"><small>它做什麼</small>${li(o.prod || [])}<span class="tag">${esc(o.kind)}</span></div>${o.down ? `<div><small>賣給誰</small>${li(o.down)}${o.cust ? `<p>大客戶：${o.cust.map(esc).join('、')}</p>` : ''}</div>` : ''}</div>${mix(o.mix)}`;
// 總覽放的短版，其餘在「公司」分頁
export const brief = (o, p) => `<section class="card cop">${what({ ...o, mix: null })}<p class="row" style="margin-top:14px;gap:8px">${p ? `<span class="tag">${esc(p.word)}</span>` : ''}<span class="tag">${CYC[o.cyc][0]}</span></p><p style="margin-top:12px"><button type="button" data-to="co">看優缺點、競爭和長期</button></p></section>`;
export function origin(o) {
  const y = (o.asOf || '').split('-'), own = o.web && host(o.web);
  return `<details class="q"><summary>這些內容從哪裡來</summary><p>公司簡介整理於 ${y[0]} 年 ${+y[1]} 月，產業說明整理於 2026 年 12 月，未逐日更新，資料可能有誤或過時${o.sure === 'mid' ? '。這家公司的公開資料較少，請多方核對' : ''}。重要的決定，請以公司年報為準。${o.src ? `查過的網頁：${o.src.map(u => ext(u, own && site(u).endsWith(own) ? `公司官網` : site(u))).filter((x, i, a) => a.indexOf(x) === i).join('、')}。` : ''}${o.web ? `${ext(o.web, '打開公司官網')}` : ''}</p></details>`;
}
// 還沒有整理簡介的公司（多半是剛上市櫃的）：先放官方登記的資料，每天會自動更新。who：[全名, 成立, 掛牌, 官網]
export const basic = (who, ind, cap) => `<section class="card"><p>這家還沒有整理簡介，先放官方登記的資料。</p><dl class="kv co" style="margin-top:8px"><dt>公司全名</dt><dd>${esc(who[0])}</dd>${ind ? `<dt>產業</dt><dd>${esc(ind)}</dd>` : ''}${who[1] ? `<dt>成立</dt><dd>${esc(who[1].replaceAll('-', '/'))}</dd>` : ''}${who[2] ? `<dt>掛牌</dt><dd>${esc(who[2].replaceAll('-', '/'))}</dd>` : ''}${cap ? `<dt>市值</dt><dd>${n(cap)} 億元</dd>` : ''}</dl>${who[3] ? `<p style="margin-top:10px">${ext(who[3], '到公司官網看它在做什麼')}</p>` : ''}<small>來源：證交所、櫃買中心的公司基本資料。</small></section>`;
