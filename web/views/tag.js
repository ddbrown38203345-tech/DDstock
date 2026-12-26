// 題材：哪些公司做同一種生意。#tag 是全部題材，#tag-編號 是一個題材。成員照各公司的主要產品分（know/tags.json，AI 整理）
import { $, esc, all, load, know, n, px, pc, delta, act, go, trail, toast, lists, store, press, md, RANK } from '../util.js';
import { tagStat } from '../core/co.js';
import { qualify, rowFund } from '../core/stock.js';
import { subnav, sortRows, listTable, wideBtn, turn, how, easyNote, yiWan, EASY } from './parts.js';

const ok = r => qualify(rowFund(r)).pass, src = T => { const [y, m] = T.asOf.split('-'); return `成員由 AI 在 ${y} 年 ${+m} 月依照各公司的主要產品整理，可能有錯或漏掉，不會每天更新。`; };
export default async function (box, id) {
  const [T, by, m] = await Promise.all([know('tags'), all(), load('market')]); if (id != null) return one(box, +id, T, by, m);
  const st = { g: -1, sort: 'r20', dir: -1, ...store.get('tag', {}) }, rows = T.rows.map((x, t) => ({ ...x, t, ...tagStat(x.core, by, ok) })).filter(x => x.n);
  const COLS = [['chg', '當天', x => delta(x.chg), null, 'b'], ['r20', '20 日', x => delta(x.r20, 1), null, 'c'], ['r60', '60 日', x => delta(x.r60, 1), null, 'c'], ['pass', '兩大條件', x => `${x.pass}／${x.n} 檔`, x => x.pass / x.n, 'c'], ['n', '公司', x => `${x.n} 家`]]; if (!COLS.some(c => c[0] === st.sort)) st.sort = 'r20'; if (!T.groups[st.g]) st.g = -1;
  box.innerHTML = `${subnav('market', 'tag')}<h1>題材：誰在做同一種生意</h1><p class="lead">照公司實際在賣的東西分成 ${rows.length} 類。想知道資金現在流向哪裡，看<a href="#flow">族群輪動</a>；想找同行、上下游或概念股，看這裡。</p>
  <div class="chips slide" id="tg" style="margin-top:14px" role="group" aria-label="哪一類"><button data-g="-1" aria-pressed="${st.g < 0}">全部</button>${T.groups.map((g, i) => `<button data-g="${i}" aria-pressed="${st.g === i}">${esc(g)}</button>`).join('')}</div>
  <div class="row between" style="margin-top:10px"><small>${md(m.asOf)} 收盤，每家公司權重相同</small>${wideBtn()}</div><div id="to" style="margin-top:8px"></div><small>只算主力在做這門生意的公司。「兩大條件」是有幾檔通過本益比和獲利的檢查。${src(T)}</small>`;
  const draw = () => { store.set('tag', st); const v = sortRows(rows.filter(x => st.g < 0 || x.g === st.g), COLS, st); $('#to', box).innerHTML = listTable({ head: '題材', first: x => `<a class="nm" href="#tag-${x.t}"><b>${esc(x.n0)}</b><small class="wd">${esc(x.d)}</small></a>`, cols: COLS, rows: v, st, href: x => `#tag-${x.t}`, easy: EASY }) + (v.length > EASY ? easyNote(`第 ${EASY + 1} 個以後的題材`) : ''); };
  rows.forEach(x => { x.n0 = T.rows[x.t].n; }); draw();
  $('#tg', box).onclick = e => { const b = e.target.closest('button'); if (b) { st.g = +b.dataset.g; press(b.parentNode, b); draw(); } };
  $('#to', box).addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (b) { turn(st, b.dataset.sort); draw(); $(`[data-sort="${b.dataset.sort}"]`, box)?.focus({ preventScroll: true }); } });
}

async function one(box, t, T, by, m) {
  const x = T.rows[t], O = (await know('one').catch(() => ({ rows: {} }))).rows; if (!x) { box.innerHTML = '<h1>沒有這個題材</h1><p style="margin-top:12px"><a class="btn main" href="#tag">看全部題材</a></p>'; return; }
  const rows = l => l.map(id => by[id]).filter(Boolean).map(r => ({ ...r, ok: ok(r) })), core = rows(x.core), side = rows(x.side), us = rows(x.us || []), s = tagStat(x.core, by, ok), st = { sort: 'amt', dir: -1, ok: false }, R = s.r20 >= 30 ? (await load('lab').catch(() => null))?.ranks?.m20?.d20 : null, odd = core.filter(r => /punish|notice/.test(r.w || '')).length, near = T.rows.map((y, k) => ({ k, n: y.n, c: k === t ? 0 : y.core.filter(id => x.core.includes(id)).length })).filter(y => y.c > 1).sort((a, b) => b.c - a.c).slice(0, 8);
  const COLS = [['c', '收盤', r => px(r.c), null, 'a'], ['chg', '漲跌', r => delta(r.chg), null, 'b'], ['act', '燈號', r => act(r.act), r => RANK[r.act], 'c'], ['ok', '兩大條件', r => r.ok ? '<span class="good">通過</span>' : '', r => +r.ok, 'c'], ['r20', '20 日', r => delta(r.r20, 1), null, 'c'], ['pe', '本益比', r => r.pe == null ? '虧損' : n(r.pe, 1)], ['amt', '成交值', r => yiWan(r.amt), null, 'm'], ['cap', '市值（億）', r => n(r.cap), null, 'm'], ['r60', '60 日', r => delta(r.r60, 1), null, 'm l']];
  const kp = (a, b, c = '') => `<div><small>${a}</small><b class="num">${b}</b>${c ? `<small>${c}</small>` : ''}</div>`, about = l => `<dl class="kv co">${l.map(r => `<dt><a href="${go(r.id)}">${esc(r.name)}</a> <small>${esc(r.id)}</small></dt><dd>${esc(O[r.id] || r.desc || '')}</dd>`).join('')}</dl>`;
  box.innerHTML = `<p><a href="#tag">← 全部題材</a>　<small>${esc(T.groups[x.g])}</small></p><h1 style="margin-top:8px">${esc(x.n)}</h1><p class="lead">${esc(x.d)}</p>
  <div class="kpis k3" style="margin-top:14px">${kp('當天', delta(s.chg, 2), `${s.up}／${s.n} 檔漲`)}${kp('近 20 日', delta(s.r20, 1), `大盤 ${pc(by.TWII?.r20 ?? m.indices?.find(i => i.k === 'TWII')?.r20)}`)}${kp('通過兩大條件', `${s.pass}／${s.n}`, '本益比、獲利')}</div>
  <div class="alert" style="margin-top:12px"><b class="serious">提醒</b><span>${R ? `這個題材一個月平均已經漲了 ${n(s.r20)}%${odd ? `，有 ${odd} 檔被交易所列為注意或處置` : ''}。以前漲這麼兇的股票，再抱一個月賺錢的機會是 ${R[2]}%（平常 ${R[3]}%），靠少數大漲的把平均拉高。要買就少買一點，停損先設好。` : '題材熱的時候，沾到邊的都會漲，退的時候也一起跌。只挑主力真的在做、又通過兩大條件的，停損先設好。'}</span></div>
  <div class="row" style="margin-top:12px;gap:8px"><a class="btn main" href="#pick" id="tgpk">從這個題材選股</a><button type="button" id="tgwl">整組加入自選</button></div>
  <div class="row between" style="margin-top:24px"><h2 style="margin:0">主力在做的 ${core.length} 家</h2>${wideBtn()}</div>
  <label class="ck" style="margin-top:8px"><input type="checkbox" id="tgok"> 只看通過兩大條件的</label><div id="to" style="margin-top:10px"></div>
  ${side.length ? `<details class="fold" style="margin-top:14px"><summary>也有做，但不是主力 <small>${side.length} 家</small></summary><div class="card">${about(side)}</div></details>` : ''}
  ${us.length ? `<h2>美國的同行</h2><div class="card"><table class="fit"><tbody>${us.map(r => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b> <small>${esc(r.id)}</small></a></td><td>${delta(r.chg)}</td><td><small>20 日</small><br>${delta(r.r20, 1)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${near.length ? `<h2>常常一起出現的題材</h2><div class="chips">${near.map(y => `<a class="btn" href="#tag-${y.k}">${esc(y.n)} <small>${y.c} 家相同</small></a>`).join('')}</div>` : ''}
  <h2>每家公司在做什麼</h2><div class="card">${about([...core].sort((a, b) => (b.cap || 0) - (a.cap || 0)))}</div>${how(`${src(T)}一家公司可以有好幾個題材。「主力」是主要營收來源，「不是主力」是有在做、但占比不高。`, '怎麼分的')}`;
  const draw = () => { const v = sortRows(core.filter(r => !st.ok || r.ok), COLS, st); trail.set(v.map(r => r.id)); $('#to', box).innerHTML = v.length ? listTable({ cols: COLS, rows: v, st, href: r => go(r.id), easy: EASY }) + (v.length > EASY ? easyNote(`第 ${EASY + 1} 檔以後的公司`) : '') : '<p class="card">這個題材裡，目前沒有通過兩大條件的公司。</p>'; };
  $('#tgok', box).onchange = e => { st.ok = e.target.checked; draw(); }; $('#tgwl', box).onclick = () => toast(...lists.group(x.n, core.map(r => r.id))); $('#tgpk', box).onclick = () => store.set('pick3', { ...store.get('pick3', {}), th: 'g:' + t });
  $('#to', box).addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (b) { turn(st, b.dataset.sort); draw(); $(`[data-sort="${b.dataset.sort}"]`, box)?.focus({ preventScroll: true }); } }); draw();
}
