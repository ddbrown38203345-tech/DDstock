// 美股：國際指數與追蹤的美股
import { $, esc, load, n, md, delta, act, go, trail, RANK } from '../util.js';
import { spark } from '../charts.js';
import { subnav, say, sortRows, listTable, wideBtn, turn, easyNote } from './parts.js';

const COLS = [['c', '收盤', r => n(r.c, 2), null, 'a'], ['chg', '漲跌', r => delta(r.chg), null, 'b'], ['act', '燈號', r => act(r.act), r => RANK[r.act], 'c'], ['r20', '20 日', r => delta(r.r20, 1), null, 'c'], ['r60', '60 日', r => delta(r.r60, 1)], ['risk', '風險', r => n(r.risk), null, 'pro']];
const MAIN = new Set(['SOX', 'IXIC', 'SPX', 'TSM']); // 簡易版只留和台股最有關的四個
export default async function (box) {
  const [u, m] = await Promise.all([load('us'), load('market')]), st = { sort: '', dir: -1 }, G = m.indices.filter(g => g.group !== '台灣'), sox = G.find(g => g.k === 'SOX'), nv = u.rows.find(r => r.id === 'NVDA'), adr = u.rows.find(r => r.id === 'TSM'), word = v => v >= 1.5 ? '大漲' : v > 0 ? '漲' : v <= -1.5 ? '大跌' : v < 0 ? '跌' : '平盤';
  box.innerHTML = `${subnav('home', 'us')}<h1>美股</h1>${sox?.chg != null ? `<div class="card" style="margin-top:14px">${say(`費半${word(sox.chg)} ${n(Math.abs(sox.chg), 2)}%${adr?.chg != null ? `，台積電 ADR ${word(adr.chg)} ${n(Math.abs(adr.chg), 2)}%` : ''}${nv?.chg != null ? `，輝達${word(nv.chg)} ${n(Math.abs(nv.chg), 2)}%` : ''}`)}<p>${md(sox.date)} 美股收盤。台股開盤常跟著費半、輝達和台積電 ADR 走，起床看這一頁就好；早上 6:47 會更新。</p></div>` : ''}
  <div class="kpis ten" style="margin-top:12px">${G.map(g => `<a class="tile${MAIN.has(g.k) ? '' : ' pro'}" href="#i-${g.k}"><small>${esc(g.name)}</small><b class="num">${n(g.c, 2)}</b><span class="row between" style="flex-wrap:nowrap;gap:6px">${delta(g.chg)}<small>${md(g.date)}</small></span>${spark(g.spark, 96, 28, 'var(--mute)')}</a>`).join('')}</div>
  <div class="row between" style="margin-top:28px"><h2 style="margin:0">追蹤的美股</h2>${wideBtn()}</div><div id="ut" style="margin-top:12px"></div><p class="mute" style="margin-top:10px">價格單位是美元。美股只有技術面、風險和機率，沒有本益比與財報，所以燈號不包含「體質好不好」。</p>${easyNote('其他國家的指數、匯率和利率')}`;
  const draw = () => { const v = sortRows(u.rows, COLS, st); trail.set(v.map(r => r.id)); $('#ut', box).innerHTML = v.length ? listTable({ first: r => `<a class="nm" href="${go(r.id)}"><b>${esc(r.name)}</b> <small>${esc(r.id)}<span class="wd"> ${esc(r.desc)}</span></small></a>`, cols: COLS, rows: v, st, href: r => go(r.id) }) : '<p class="card">這次沒有取得美股資料。</p>'; };
  $('#ut', box).addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (b) { turn(st, b.dataset.sort); draw(); $(`[data-sort="${b.dataset.sort}"]`, box)?.focus({ preventScroll: true }); } }); draw();
}
