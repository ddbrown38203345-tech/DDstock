// 資金地圖：面積＝成交金額，顏色＝漲跌。電腦點一下就進去；手機先跳出小卡，看完再決定要不要進去
import { $, $$, esc, load, n, md, go, press, store, settings, delta, money } from '../util.js';
import { treemap } from '../charts.js';
import { heatBox } from './heat.js';
import { subnav } from './parts.js';

const K = [['all', '產業＋個股'], ['ind', '只看產業'], ['th', '只看族群'], ['stk', '只看個股']];
export default async function (box) {
  const [m, t, S] = await Promise.all([load('market'), load('themes'), load('stocks')]), hint = { us: '綠色上漲、紅色下跌', cb: '橘色上漲、藍色下跌' }[settings().color] || '紅色上漲、綠色下跌', by = Object.fromEntries(S.rows.map(r => [r.id, r])), touch = matchMedia('(hover:none)').matches || innerWidth <= 760; let now = store.get('map2', 'all'); if (!K.some(k => k[0] === now)) now = 'all';
  box.innerHTML = `${subnav('market', 'map')}<h1>資金地圖</h1><p class="mute" id="mlead">${md(m.asOf)} 收盤。格子越大成交越多，${hint}，顏色越深漲跌越多。</p><div class="chips" style="margin:12px 0">${K.map(([k, v]) => `<button data-m="${k}" aria-pressed="${k === now}">${v}</button>`).join('')}</div><div id="heat"></div><div id="tree" class="tree tall"></div><div id="card" aria-live="polite"></div><div id="rest"></div><small id="mnote"></small>`;
  const share = v => `占全市場 ${n(v / S.rows.reduce((s, r) => s + (r.ind === 'ETF' ? 0 : r.amt || 0), 0) * 100, 1)}%`;
  // 每一格：名稱、成交金額、漲跌、要去哪、幾個重點
  const items = {
    ind: () => m.industries.filter(x => x.amt > 0).map(x => ({ name: x.name, short: x.name.replace(/(工業|業)$/, ''), v: x.amt, chg: x.chg, pick: x.name, rows: [['漲跌家數', `${x.up} 漲 ${x.dn} 跌`], ['法人買賣超', `${money(x.inst, 1)} 億`]], top: x.top })),
    th: () => t.themes.map(x => ({ name: x.name, v: x.members.reduce((s, q) => s + (by[q.id]?.amt || 0), 0), chg: x.chg, href: `#t-${x.id}`, rows: [['漲的家數', `${x.up}／${x.n} 檔`], ['近 20 日', delta(x.r20, 1)], ['外資近 5 日', `${money(x.f5, 1)} 億`]], top: x.members.map(q => ({ ...q, amt: by[q.id]?.amt || 0 })) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v),
    stk: () => Object.values(by).filter(r => r.ind !== 'ETF' && r.amt > 0).sort((a, b) => b.amt - a.amt).slice(0, 60).map(x => ({ name: x.name, v: x.amt, chg: x.chg, href: go(x.id), rows: [['產業', esc(x.ind)], ['外資當天', `${money(x.f1, 1)} 億`], ['近 20 日', delta(x.r20, 1)]] })),
  };
  const link = x => x.href ? `<a class="btn main" href="${x.href}">${x.top ? '看這個族群' : '看這檔股票'}</a>` : `<button class="main" data-pick="${esc(x.pick)}">從這個產業選股</button>`;
  const card = x => `<div class="card" style="margin-top:12px"><div class="row between"><h3>${esc(x.name)}</h3><b>${delta(x.chg)}</b></div><p class="mute">成交 ${n(x.v)} 億，${share(x.v)}</p><p class="few">${x.rows.map(([k, v]) => `<span><small>${k}</small>${v}</span>`).join('')}</p>${x.top?.length ? `<div class="chips" style="margin-top:10px">${x.top.slice(0, 5).map(q => `<a class="btn" href="${go(q.id)}">${esc(q.name)} ${delta(q.chg, 1)}</a>`).join('')}</div>` : ''}<p style="margin-top:12px">${link(x)}</p></div>`;
  let L = [];
  const draw = k => {
    store.set('map2', k); now = k; const full = k === 'all'; for (const i of ['#tree', '#card', '#rest', '#mnote', '#mlead']) $(i, box).hidden = full; $('#heat', box).hidden = !full; if (full) { if (!$('#heat', box).children.length) heatBox($('#heat', box), { tall: true }); return; } const e = $('#tree', box).cloneNode(false); $('#tree', box).replaceWith(e); L = items[k](); $('#card', box).innerHTML = ''; // 太小的格子寫不下字，也按不準，收到下面的清單
    const area = e.clientWidth * e.clientHeight; let sum = 0, cap = 0; for (const x of L) { if (cap && x.v / (sum + x.v) * area < 2100) break; sum += x.v; cap++; } const big = L.slice(0, cap), rest = L.slice(cap);
    treemap(e, big); e.onclick = v => { const a = v.target.closest('[data-i]'); if (!a) return; const x = big[+a.dataset.i]; if (!touch && x.href && !v.detail) return; if (touch || !x.href) { v.preventDefault(); $$('[data-i]', e).forEach(q => q.classList.toggle('on', q === a)); $('#card', box).innerHTML = card(x); $('#card', box).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
    $('#rest', box).innerHTML = rest.length ? `<details class="fold" style="margin-top:12px"><summary>格子太小，放不進圖裡的 ${rest.length} 個</summary><div class="card"><table><tbody>${rest.map(x => `<tr ${x.href ? `data-go="${x.href}"` : ''}><td>${x.href ? `<a href="${x.href}"><b>${esc(x.name)}</b></a>` : `<b>${esc(x.name)}</b>`}</td><td>${delta(x.chg)}</td><td class="num">${n(x.v, x.v < 10 ? 1 : 0)} 億</td></tr>`).join('')}</tbody></table></div></details>` : '';
    $('#mnote', box).textContent = { ind: '產業是證交所與櫃買的官方分類，漲跌以成交金額加權。', th: '族群的漲跌是成分股平均；一檔股票可以屬於好幾個族群，所以面積會重複計算。', stk: '成交金額最大的 60 檔。' }[k];
  };
  // 從產業選股：帶著產業條件到選股頁
  box.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b) { store.set('pick3', { ...store.get('pick3', {}), th: 'i:' + b.dataset.pick }); location.hash = '#pick'; } });
  $$('[data-m]', box).forEach(b => b.onclick = () => { press(b.parentNode, b); draw(b.dataset.m); }); draw(now);
}
