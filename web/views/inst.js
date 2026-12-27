// 三大法人：外資、投信、自營商今天買還是賣，外資期貨、散戶融資，以及買賣最多的股票
import { $, $$, esc, load, n, md, delta, money, go, pc, trail, press, onDay } from '../util.js';
import { fillActivity } from './activity-open.js';
import { bars, line } from '../charts.js';
import { subnav, say, how, easyNote } from './parts.js';

const WHO = ['外資', '投信', '自營商'], amt = v => `${n(Math.abs(v), Math.abs(v) < 10 ? 1 : 0)} 億`, side = v => v >= 0 ? '買' : '賣';
// 一句話：今天誰在買、近五天的方向，再加上外資期貨
export function gist(F) {
  const r = F.inst.at(-1)?.[1]; if (!r) return null; const s5 = i => F.inst.slice(-5).reduce((s, x) => s + (x[1][i] || 0), 0), f5 = s5(0), t5 = s5(1), fut = F.fut.at(-1)?.[1], old = F.fut.at(-6)?.[1];
  const head = `外資${onDay(F.inst.at(-1)[0])}${side(r[0])}超 ${amt(r[0])}，投信${side(r[1])}超 ${amt(r[1])}`, both = r[0] < 0 === f5 < 0 ? `近 5 天外資也是${side(f5)}超，共 ${amt(f5)}` : `不過近 5 天外資是${side(f5)}超，共 ${amt(f5)}`;
  const f = fut == null ? '' : `外資在台指期的${fut < 0 ? '空單比多單多' : '多單比空單多'} ${n(Math.abs(fut))} 口${old == null || Math.abs(fut - old) < 2000 ? '' : fut < old ? '，這 5 天又往看跌的方向加' : '，這 5 天往看漲的方向移'}。`;
  return { head, text: `${both}，投信${side(t5)}超 ${amt(t5)}。${f}`, tone: f5 < 0 && fut < 0 ? '外資現貨和期貨同時偏空，先把持股比例顧好。' : f5 > 0 && fut > 0 ? '外資現貨和期貨同時偏多。' : '' };
}

export default async function (box) {
  const m = await load('market'), F = m.flows, last = F.inst.at(-1), G = gist(F), sum = (i, k) => F.inst.slice(-k).reduce((s, r) => s + r[1][i], 0);
  box.innerHTML = `${subnav('market', 'inst')}<h1>三大法人買什麼</h1>
  ${last ? `<div class="card" style="margin-top:14px">${say(G.head)}<p>${G.text}${G.tone}</p>${how('外資是國外的基金和券商，投信是國內的基金公司，自營商是券商自己的錢。證交所和櫃買中心下午公布，隔天可能再修正，所以和新聞寫的數字會差一點。法人買超不等於隔天會漲，要和趨勢、停損一起看。', '這些數字怎麼看')}</div>
  <div class="kpis pro" style="margin-top:12px">${WHO.map((x, i) => `<div><small>${x}　${md(last[0])}</small><b>${money(last[1][i], 1)} 億</b><small>近 5 日 ${money(sum(i, 5), 0)} 億</small></div>`).join('')}${F.fut.length ? `<div><small>外資台指期淨部位</small><b class="num">${n(F.fut.at(-1)[1])} 口</b><small>前一日 ${n(F.fut.at(-2)?.[1])} 口</small></div>` : ''}${F.margin.length ? `<div><small>散戶融資餘額</small><b class="num">${n(F.margin.at(-1)[1])} 億</b><small>20 日 ${pc((F.margin.at(-1)[1] / F.margin.at(-21)?.[1] - 1) * 100)}</small></div>` : ''}</div>` : '<p class="card">三大法人資料這次沒有取得。</p>'}
  ${m.activity ? '<div data-activity><p class="mute">正在讀取分市場統計…</p></div>' : ''}
  <h2>${onDay(m.asOf)}買賣最多的股票</h2><p class="mute">個股排行的金額用買賣超股數乘以收盤價估算。</p>
  <div class="chips" id="rk"><button data-k="f" aria-pressed="true">外資</button><button data-k="t" aria-pressed="false">投信</button></div><div class="grid" id="rank" style="margin-top:10px"></div>${m.instN < m.total * 0.95 ? `<small>個股法人資料目前涵蓋 ${n(m.instN)}／${n(m.total)} 檔，其餘分批補齊。</small>` : ''}
  <div class="pro"><h2>每天買賣超（億元）</h2><div class="chips" id="who">${WHO.map((x, i) => `<button data-i="${i}" aria-pressed="${!i}">${x}</button>`).join('')}</div><div class="card" style="margin-top:10px"><div id="inst"></div></div>
  <div class="grid"><section><h2>外資台指期淨部位（口）</h2><div class="card"><div id="fut"></div><small>負數代表空單比多單多。看的是變化方向：快速往下代表避險或看跌。</small></div></section><section><h2>散戶融資餘額（億元）</h2><div class="card"><div id="mar"></div><small>借錢買股票的總額。指數跌、融資卻增加時要小心。</small></div></section></div>
  <p class="mute" style="margin-top:12px">想和指數一起看，到<a href="#i-TWII">大盤 K 線</a>把副圖換成外資、投信或期貨。</p></div>${easyNote('每天的數字，還有買賣超、台指期和融資的圖')}`;
  if (m.activity) fillActivity($('[data-activity]', box), m.sources, load('activity'));
  const inst = i => { const e = document.createElement('div'); e.id = 'inst'; $('#inst', box).replaceWith(e); if (F.inst.length) bars(e, F.inst.map(r => [r[0], r[1][i]]), { label: '法人每日買賣超長條圖' }); }; inst(0); $$('#who button', box).forEach(b => b.onclick = () => { press(b.parentNode, b); inst(+b.dataset.i); });
  if (F.fut.length > 2) line($('#fut', box), F.fut, { label: '外資台指期淨部位折線圖' }); if (F.margin.length > 2) line($('#mar', box), F.margin, { label: '融資餘額折線圖' });
  const S = (await load('stocks')).rows.filter(r => r.ind !== 'ETF'), rank = k => {
    const c = k + '1', v = S.filter(r => r[c]).sort((a, b) => b[c] - a[c]), T = (h, a, to) => `<div class="card"><h3>${h}</h3><table class="fit"><tbody>${a.map(r => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b> <small>${esc(r.id)}</small></a></td><td>${delta(r.chg)}</td><td>${money(r[c], 1)} 億</td></tr>`).join('')}</tbody></table><p style="margin-top:10px"><a href="#rank/${to}">看完整排行，和上榜之後通常怎樣</a></p></div>`;
    $('#rank', box).innerHTML = v.length ? T('買最多', v.filter(r => r[c] > 0).slice(0, 3), k) + T('賣最多', v.filter(r => r[c] < 0).slice(-3).reverse(), k + 'x') : '<p class="card">個股法人資料這次沒有取得。</p>';
  };
  $('#rank', box).addEventListener('click', e => { const t = e.target.closest('table'); if (t) trail.set($$('tr', t).map(r => r.dataset.go.slice(3))); }); rank('f'); $$('#rk button', box).forEach(b => b.onclick = () => { press(b.parentNode, b); rank(b.dataset.k); });
}
