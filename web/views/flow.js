// 族群輪動：比較強弱、成交占比變化和法人買賣超
import { $, $$, esc, load, n, md, delta, money, pc, store, press } from '../util.js';
import { spark, tint } from '../charts.js';
import { QUAD, todo } from '../core/themes.js';
import { subnav, sortRows, listTable, wideBtn, turn, say, how, easyNote, EASY } from './parts.js';

export const quad = x => x.quad ? `<span class="tag q${Object.keys(QUAD).indexOf(x.quad)}" title="${esc(QUAD[x.quad].tip)}">${esc(x.quad)}</span>${x.hot ? ' <span class="tag warn" title="離季線超過 20%">漲過頭</span>' : ''}` : '';
const COLS = [['chg', '當天', x => delta(x.chg), null, 'b'], ['r5', '5 日', x => delta(x.r5, 1), null, 'c'], ['r20', '20 日', x => delta(x.r20, 1), null, 'c'], ['spark', '60 日走勢', x => spark(x.spark), x => x.r60], ['score', '強度', x => n(x.score)], ['heat', '5日占比增減', x => pc(x.heat, 0), null, 'm'], ['f5', '外資5日(億)', x => money(x.f5, 1), null, 'm'], ['t5', '投信5日(億)', x => money(x.t5, 1), null, 'm'], ['pe', '本益比', x => n(x.pe, 1), null, 'pro m'], ['rc', '營收年增', x => pc(x.rc), null, 'pro m'], ['pass', '通過條件', x => x.pass == null ? '' : `${x.pass}／${x.n}`, x => x.pass == null ? null : x.pass / x.n, 'pro m']];
const VIEWS = [['list', '清單'], ['heat', '10 日漲跌'], ['quad', '五種狀態']];

export default async function (box) {
  const [m, t] = await Promise.all([load('market'), load('themes')]), st = { g: 'all', view: 'list', sort: 'score', dir: -1, ...store.get('flow', {}) }, L = m.light, red = L.level === 0, th = t.themes.filter(x => x.score != null), next = th.filter(x => ['領先', '轉強'].includes(x.quad) && !x.hot).slice(0, 5), weak = th.slice(-3).reverse(), names = l => l.map(x => `<a href="#t-${x.id}">${esc(x.name)}</a>`).join('、');
  const G = [['all', '全部'], ...m.groups.filter(([k]) => t.themes.some(x => x.group === k))]; if (!G.some(g => g[0] === st.g)) st.g = 'all'; if (!COLS.some(c => c[0] === st.sort)) st.sort = 'score'; if (!VIEWS.some(v => v[0] === st.view)) st.view = 'list';
  box.innerHTML = `${subnav('market', 'flow')}<h1>族群強弱與成交占比變化</h1>
  <div class="card" style="margin-top:14px">${say(next.length ? `領先或轉強、還沒漲過頭的有${names(next)}` : '目前沒有又強又還沒漲過頭的族群')}
  <p>${red ? `大盤是紅燈（${esc(L.title)}），強的族群也先觀察，不要新買進。` : '想買就從這裡挑離月線近的，不要追漲最多的那一檔。'}最弱的是${names(weak)}，先不要碰。</p>
  ${how(`看 20 日和 5 日各贏大盤多少、成交占比有沒有增加，離季線太遠會扣分，再排名次。「強度」80，代表比 80% 的族群強。${t.bt?.ok ? `用這個方法選族群，過去 ${t.bt.n} 次（每 ${t.bt.h} 個交易日換一次前 ${t.bt.top} 名）平均比全部族群多 ${pc(t.bt.excess, 2)}，贏的次數占 ${(t.bt.win * 100).toFixed(0)}%。${t.bt.excess < 0.5 || t.bt.win < 0.55 ? '優勢很小，只能當線索，不能當保證。' : '有優勢，但不是每次都對。'}名單是現在挑的，實際效果會比回測差。` : '歷史資料不足，還沒檢驗過這個方法準不準。'}`, '怎麼算的，準不準')}</div>
  <div class="chips slide" id="gs" style="margin-top:16px">${G.map(([k, v]) => `<button data-g="${k}" aria-pressed="${st.g === k}">${esc(v)}</button>`).join('')}</div>
  <div class="row between" style="margin-top:10px"><span class="seg" id="vw" role="group" aria-label="顯示方式">${VIEWS.map(([k, v]) => `<button data-v="${k}" aria-pressed="${st.view === k}">${v}</button>`).join('')}</span><span id="wd">${wideBtn()}</span></div><div id="out" style="margin-top:12px"></div>`;
  const draw = () => {
    store.set('flow', st); const rows = t.themes.filter(x => st.g === 'all' || x.group === st.g), out = $('#out', box), more = rows.length > EASY ? easyNote(`第 ${EASY + 1} 名以後的 ${rows.length - EASY} 個族群`) : ''; $('#wd', box).hidden = st.view !== 'list';
    if (st.view === 'list') out.innerHTML = `<p style="margin-bottom:10px">強度最高 100 分。成交占比比較近 5 日和近 60 日的平均值，占比上升不代表資金淨流入。外資、投信列近 5 日買賣超估計金額（億元），正數買超、負數賣超。</p>
      ${listTable({ head: '族群', first: x => `<a class="nm" href="#t-${x.id}"><b>${esc(x.name)}</b> ${quad(x)}<small class="wd">${x.up}／${x.n} 檔漲</small></a>`, cols: COLS, rows: sortRows(rows, COLS, st), st, href: x => `#t-${x.id}`, easy: EASY })}<small class="pro">${md(m.asOf)} 收盤，${t.themes.length} 個族群、裡面一共 ${new Set(t.themes.flatMap(x => x.members.map(s => s.id))).size} 檔股票，按欄位名稱可以排序。成交占比是族群成交金額占大盤的比重。通過條件是有幾檔通過兩大條件。每年 6 月和 12 月高股息 ETF 換股，投信的數字會失真。</small>${more}`;
    else if (st.view === 'heat') {
      const c = tint(5), d = m.lastDays, v = sortRows(rows, COLS, { sort: 'r5', dir: -1 }); out.innerHTML = `<div class="card scroll"><table class="heat"><thead><tr><th>族群</th>${d.map(x => `<th>${md(x)}</th>`).join('')}<th>5 日</th></tr></thead><tbody>${v.map((x, i) => `<tr data-go="#t-${x.id}"${i >= EASY ? ' class="pro"' : ''}><td><a href="#t-${x.id}"><b>${esc(x.name)}</b></a></td>${x.d10.map(p => p == null ? '<td class="num na">—</td>' : `<td class="num" style="background:${c(p)}">${p > 0 ? '+' : ''}${p.toFixed(1)}</td>`).join('')}<td>${delta(x.r5, 1)}</td></tr>`).join('')}</tbody></table></div><small>每格是那一天族群平均漲跌幅（%），顏色越深漲跌越多。最後一欄是近 5 日漲跌幅。</small>${more}`; const s = $('.scroll', out); s.scrollLeft = s.scrollWidth;
    } else out.innerHTML = `<div class="quads">${Object.entries(QUAD).map(([k, q]) => { const l = rows.filter(x => x.quad === k); return `<section class="card"><h3>${k} <small>${l.length} 個</small></h3><p><b>${esc(q.tip)}</b></p><p>${esc(todo(k, L))}</p><div class="chips" style="margin-top:10px">${l.map(x => `<a class="btn" href="#t-${x.id}">${esc(x.name)} ${delta(x.r20, 1)}</a>`).join('') || '<small>目前沒有</small>'}</div></section>`; }).join('')}</div><small>名稱旁邊是近 20 日漲跌。以加權指數為基準：近 20 日贏大盤又在加速，而且強度在前 10 名、真的有漲的，才叫「領先」；其餘贏大盤的是「偏強」，開始減速是「降溫」；輸大盤但近 5 日轉強是「轉強」，其餘是「落後」。</small>`;
  };
  $$('#gs button', box).forEach(b => b.onclick = () => { st.g = b.dataset.g; press(b.parentNode, b); draw(); }); $$('#vw button', box).forEach(b => b.onclick = () => { st.view = b.dataset.v; press(b.parentNode, b); draw(); });
  $('#out', box).addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (b) { turn(st, b.dataset.sort); draw(); $(`[data-sort="${b.dataset.sort}"]`, box)?.focus({ preventScroll: true }); } }); draw();
}
