// 族群輪動：哪個族群正在變強、資金往哪裡跑
import { $, $$, esc, load, n, delta, money, pc, store, press } from '../util.js';
import { spark, tint } from '../charts.js';
import { QUAD } from '../core/themes.js';
import { subnav, sortRows, headCells, turn } from './parts.js';

const quad = x => x.quad ? `<span class="tag q${Object.keys(QUAD).indexOf(x.quad)}" title="${esc(QUAD[x.quad].tip)}">${esc(x.quad)}</span>${x.hot ? ' <span class="tag warn">過熱</span>' : ''}` : '—';
const COLS = [['score', '強度', x => n(x.score)], ['spark', '60 日走勢', x => spark(x.spark), x => x.r60], ['chg', '今日', x => delta(x.chg)], ['r5', '5 日', x => delta(x.r5, 1)], ['r20', '20 日', x => delta(x.r20, 1)], ['heat', '資金熱度', x => pc(x.heat, 0)], ['f5', '外資 5 日', x => money(x.f5)], ['t5', '投信 5 日', x => money(x.t5)], ['pe', '本益比', x => n(x.pe, 1)], ['rc', '營收年增', x => pc(x.rc)], ['pass', '通過兩大條件', x => x.pass == null ? '—' : `${x.pass}／${x.n}`, x => x.pass == null ? null : x.pass / x.n]];

export default async function (box) {
  const [m, t] = await Promise.all([load('market'), load('themes')]), st = { g: 'all', view: 'list', sort: 'score', dir: -1, ...store.get('flow', {}) }, th = t.themes.filter(x => x.score != null), next = th.filter(x => ['領先', '轉強'].includes(x.quad) && !x.hot).slice(0, 5), weak = th.slice(-3).reverse(), names = l => l.map(x => `<a href="#t-${x.id}"><b>${esc(x.name)}</b></a>`).join('、');
  const G = [['all', '全部'], ...m.groups.filter(([k]) => t.themes.some(x => x.group === k))]; if (!G.some(g => g[0] === st.g)) st.g = 'all'; if (!COLS.some(c => c[0] === st.sort)) st.sort = 'score';
  box.innerHTML = `${subnav('flow', 'flow')}<h1>錢正在流到哪些族群</h1><p class="mute">資料日 ${esc(m.asOf)}，追蹤 ${t.themes.length} 個族群、${new Set(t.themes.flatMap(x => x.members.map(s => s.id))).size} 檔股票。點族群名稱看它的 K 線、體質和成分股。</p>
  <div class="card" style="margin-top:14px"><p>${next.length ? `目前走勢強、資金占比在增加，又還沒漲過頭的是${names(next)}。` : '目前沒有族群同時符合「走勢強、資金流入、還沒過熱」。'}最弱的是${names(weak)}，先不要碰。</p>
  <p class="mute" style="margin-top:6px">${t.bt?.ok ? `用這個分數選族群，過去 ${t.bt.n} 次（每 ${t.bt.h} 個交易日換一次前 ${t.bt.top} 名）平均比全部族群多 ${pc(t.bt.excess, 2)}，贏的次數占 ${(t.bt.win * 100).toFixed(0)}%。${t.bt.excess < 0.5 || t.bt.win < 0.55 ? '優勢很小，只能當線索，不能當保證。' : '有優勢，但不是每次都對。'}名單是現在挑的，實際效果會比回測差。` : '歷史資料不足，還沒檢驗過這個方法準不準。'}</p></div>
  <div class="chips slide" id="gs" style="margin-top:16px">${G.map(([k, v]) => `<button data-g="${k}" aria-pressed="${st.g === k}">${esc(v)}</button>`).join('')}</div>
  <div class="row" style="margin-top:10px"><span class="seg" id="vw" role="group" aria-label="顯示方式">${[['list', '清單'], ['heat', '近 10 日熱度'], ['quad', '四種狀態']].map(([k, v]) => `<button data-v="${k}" aria-pressed="${st.view === k}">${v}</button>`).join('')}</span></div><div id="out" style="margin-top:12px"></div>`;
  const draw = () => {
    store.set('flow', st); const rows = t.themes.filter(x => st.g === 'all' || x.group === st.g), out = $('#out', box);
    if (st.view === 'list') out.innerHTML = `<div class="card scroll"><table><thead><tr><th>族群</th><th>狀態</th>${headCells(COLS, st)}</tr></thead><tbody>${sortRows(rows, COLS, st).map(x => `<tr data-go="#t-${x.id}"><td><a href="#t-${x.id}"><b>${esc(x.name)}</b><br><small>漲 ${x.up}／${x.n} 檔</small></a></td><td>${quad(x)}</td>${COLS.map(c => `<td class="num">${c[2](x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><small>點欄名可以排序。強度 0～100，看 20 日和 5 日贏大盤多少、資金占比有沒有增加，離季線太遠會扣分。資金熱度＝近 5 日成交占大盤的比重和近 60 日相比。本益比與營收年增是成分股的中位數。法人金額單位億元；每年 6 月和 12 月高股息 ETF 換股，投信的數字會失真。</small>`;
    else if (st.view === 'heat') {
      const c = tint(5), d = m.lastDays, v = sortRows(rows, COLS, { sort: 'r5', dir: -1 }); out.innerHTML = `<div class="card scroll"><table class="heat"><thead><tr><th>族群</th>${d.map(x => `<th>${esc(x.slice(5).replace('-', '/'))}</th>`).join('')}<th>5 日</th></tr></thead><tbody>${v.map(x => `<tr data-go="#t-${x.id}"><td><a href="#t-${x.id}"><b>${esc(x.name)}</b></a></td>${x.d10.map(p => `<td class="num" style="background:${c(p)}">${p == null ? '—' : (p > 0 ? '+' : '') + p.toFixed(1)}</td>`).join('')}<td>${delta(x.r5, 1)}</td></tr>`).join('')}</tbody></table></div><small>每格是那一天族群平均漲跌幅（%），顏色越深漲跌越多。連續好幾格同色，代表資金持續進出，比單日大漲可靠。</small>`;
    } else out.innerHTML = `<div class="quads">${Object.entries(QUAD).map(([k, q]) => { const l = rows.filter(x => x.quad === k); return `<section class="card"><h3>${k} <small>${l.length} 個</small></h3><p class="mute">${esc(q.tip)}</p><p>${esc(q.todo)}</p><div class="chips" style="margin-top:10px">${l.map(x => `<a class="btn" href="#t-${x.id}">${esc(x.name)} ${delta(x.r20, 1)}</a>`).join('') || '<small>目前沒有</small>'}</div></section>`; }).join('')}</div><small>名稱旁邊是近 20 日漲跌。以加權指數為基準：近 20 日贏大盤又在加速是「領先」，開始減速是「降溫」；輸大盤但近 5 日轉強是「轉強」，其餘是「落後」。</small>`;
  };
  $$('#gs button', box).forEach(b => b.onclick = () => { st.g = b.dataset.g; press(b.parentNode, b); draw(); }); $$('#vw button', box).forEach(b => b.onclick = () => { st.view = b.dataset.v; press(b.parentNode, b); draw(); });
  $('#out', box).addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (b) { turn(st, b.dataset.sort); draw(); $(`[data-sort="${b.dataset.sort}"]`, box)?.focus(); } }); draw();
}
