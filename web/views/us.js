// 美股：自己的大盤狀況、指數，和分組的個股。和台股分開看，不用台股的燈號判斷
import { $, esc, load, n, md, delta, act, go, trail, lists, RANK } from '../util.js';
import { spark } from '../charts.js';
import { mine } from '../book.js';
import { ZONES } from '../core/vix.js';
import { subnav, say, sortRows, listTable, wideBtn, turn, strips, easyNote, EASY } from './parts.js';

const COLS = [['c', '收盤', r => n(r.c, 2), null, 'a'], ['chg', '漲跌', r => delta(r.chg), null, 'b'], ['act', '燈號', r => act(r.act), r => RANK[r.act], 'c'], ['r20', '20 日', r => delta(r.r20, 1), null, 'c'], ['r60', '60 日', r => delta(r.r60, 1)], ['amt', '一天成交', r => r.amt == null ? '' : `${n(r.amt, r.amt < 10 ? 1 : 0)} 億`], ['risk', '風險', r => n(r.risk), null, 'pro']];
const TILES = ['SPX', 'IXIC', 'SOX', 'VIX', 'DJI', 'TNX', 'DXY', 'BTC'], MAIN = 4; // 簡易版只留前四個
// 美股大盤的一句話：標普 500 在 200 日線上還是下。個股頁也用這一句
export const usWord = M => `標普 500 在 200 日線${M.spx.up ? '上' : '下'} ${n(Math.abs(M.spx.gap), 1)}%${M.ixic ? `，那斯達克在線${M.ixic.up ? '上' : '下'} ${n(Math.abs(M.ixic.gap), 1)}%` : ''}`;
export const usTodo = M => M.lv < 2 ? '標普 500 跌破 200 日線，美股先不要加碼，條件再好也先觀察。' : M.ixic && !M.ixic.up ? '科技股比大盤弱，買科技股的部位小一點。' : '大盤沒有扯後腿，個股照自己的條件看，停損一樣要先設好。';
export const vixWord = V => V?.fall == null ? '' : `VIX 是 ${n(V.v, 1)}（${ZONES[V.z][2]}）。過去在這一區的時候，標普 500 在 20 個交易日內中途跌超過 5% 的機率是 <b>${n(V.fall)}%</b>，平常是 ${n(V.base)}%。`;

export default async function (box, _, sub) {
  const [u, m] = await Promise.all([load('us'), load('market')]), M = u.mk, X = Object.fromEntries(m.indices.map(i => [i.k, i])), mineIds = new Set([...lists.ids(), ...mine.calc().hold.map(h => h.id)]), own = u.rows.filter(r => mineIds.has(r.id)), G = [['all', '全部', u.rows], ...(own.length ? [['mine', '我的', own]] : []), ...(u.groups || []).map(([k, t]) => [k, t, u.rows.filter(r => r.g === k)]).filter(x => x[2].length)], st = { sort: 'amt', dir: -1, g: G.some(x => x[0] === sub) ? sub : 'all' }, day = u.rows.map(r => r.asOf).sort().at(-1); let count = history.state?.more || 30;
  box.innerHTML = `${subnav('market', 'us')}<div class="row between"><h1>美股</h1>${day ? `<small>${md(day)} 收盤</small>` : ''}</div>${M ? `<section class="card" style="margin-top:14px">${say(usWord(M), M.lv < 2 ? 'serious' : '')}<p>${usTodo(M)}</p>${M.vix?.fall != null ? `<p class="mute" style="margin-top:6px">${vixWord(M.vix)}<a href="#i-VIX/ok">VIX 準不準</a></p>` : ''}</section>` : ''}
  <div class="kpis ten" style="margin-top:12px">${TILES.map(k => X[k]).filter(Boolean).map((g, i) => `<a class="tile${i < MAIN ? '' : ' pro'}" href="#i-${g.k}"><small>${esc(g.name)}</small><b class="num">${n(g.c, 2)}</b><span class="row between" style="flex-wrap:nowrap;gap:6px">${delta(g.chg)}<small>${md(g.date)}</small></span>${spark(g.spark, 96, 28, 'var(--mute)')}</a>`).join('')}</div>
  <div class="row between" style="margin-top:28px"><h2 style="margin:0">個股和 ETF</h2>${wideBtn()}</div><div id="ug" class="chips slide sm" role="group" aria-label="分組" style="margin-top:10px"></div><div id="ut" style="margin-top:10px"></div><p class="mute" style="margin-top:10px">價格和成交金額都是美元，成交是近 20 天平均。小公司漲跌大，很多還在虧損；一天成交不到 1 億美元的，急著賣可能賣不到好價格。美股只有技術面、風險和機率，沒有本益比與財報，所以燈號不包含「體質好不好」。</p>${easyNote('道瓊、利率、美元和比特幣，和第 11 名以後的股票')}`;
  const draw = () => {
    const [, , rows] = G.find(x => x[0] === st.g), v = sortRows(rows, COLS, st); trail.set(v.map(r => r.id)); history.replaceState({ ...history.state, more: count }, '', `#us${st.g === 'all' ? '' : '/' + st.g}`);
    $('#ug', box).innerHTML = G.map(([k, t, l]) => `<button data-g="${k}" aria-pressed="${k === st.g}">${esc(t)}（${l.length}）</button>`).join('');
    $('#ut', box).innerHTML = v.length ? `${listTable({ first: r => `<a class="nm" href="${go(r.id)}"><b>${esc(r.name)}</b> <small>${esc(r.id)}<span class="wd"> ${esc(r.desc)}</span></small></a>`, cols: COLS, rows: v.slice(0, count), st, href: r => go(r.id), easy: EASY })}${v.length > count ? `<p class="pro" style="margin-top:10px"><button data-more="1">再看 30 檔（共 ${n(v.length)} 檔）</button></p>` : ''}` : '<p class="card">這次沒有取得美股資料。</p>'; strips(box);
  };
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.g) { st.g = d.g; count = 30; draw(); $(`[data-g="${st.g}"]`, box)?.focus({ preventScroll: true }); } else if (d.more) { count += 30; draw(); } else if (d.sort) { turn(st, d.sort); draw(); $(`[data-sort="${d.sort}"]`, box)?.focus({ preventScroll: true }); } }); draw();
}
