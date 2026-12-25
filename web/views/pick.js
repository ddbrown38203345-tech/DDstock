// 選股：先用兩大條件刷掉有問題的公司，再用常用組合或自訂條件縮小範圍
import { $, $$, esc, load, n, px, delta, money, store, act, go, pc, flags, trail } from '../util.js';
import { qualify, isCyclic, DEFAULT_RULES } from '../core/stock.js';

const toFund = r => ({ industry: r.ind, pe: r.pe, epsTTM: r.epsTTM, opIncome: r.op == null ? null : r.op * 1e8, preTax: r.pt == null ? null : r.pt * 1e8, netIncome: r.ni == null ? null : r.ni * 1e8, rev: r.rev == null ? null : r.rev * 1e8, revCumYoY: r.rc });
// [代號, 名稱, 判斷]。沒有資料一律算沒通過，不猜
const FILTERS = [
  ['pass', '通過兩大條件', x => x.q.pass], ['clean', '沒有交易所警示', x => !x.r.w], ['nocyc', '不是景氣循環股', x => !x.cyc], ['low', '風險 50 分以下', x => x.r.risk != null && x.r.risk < 50],
  ['debt', '負債比 60% 以下', x => x.r.ind === '金融保險業' || (x.r.debt != null && x.r.debt <= 60)], ['pledge', '董監質押 30% 以下', x => (x.r.pl ?? 0) <= 30], ['liq', '當日成交 5,000 萬以上', x => x.r.amt >= 0.5],
  ['season', '股價在季線上', x => x.r.d60 > 0], ['near', '回檔到月線附近', x => x.r.act === 'buy' || /^個股條件可以/.test(x.r.title || '')], ['fbuy', '外資 5 日買超', x => x.r.f5 > 0], ['tbuy', '投信 5 日買超', x => x.r.t5 > 0],
  ['grow', '營收年增 20% 以上', x => x.r.rc >= 20], ['gm', '毛利率 30% 以上', x => x.r.gm >= 30], ['roe', '股東權益報酬率 15% 以上', x => x.r.roe >= 15], ['yd', '殖利率 4% 以上', x => x.r.yd >= 4],
], NAME = Object.fromEntries(FILTERS.map(f => [f[0], f[1]]));
const SETS = [
  ['safe', '最安全優先', ['pass', 'clean', 'nocyc', 'low', 'debt', 'pledge', 'liq'], 'risk', '體質好、波動小、沒有警示。適合新手先看。'],
  ['strong', '比大盤抗跌', ['pass', 'clean', 'season', 'liq'], 'r60', '還守在季線上的好公司。大盤止跌時常常先漲。'],
  ['pull', '回檔可分批', ['pass', 'clean', 'near', 'liq'], 'score', '中期趨勢向上、剛拉回月線附近，停損距離近。'],
  ['inst', '法人都在買', ['pass', 'clean', 'fbuy', 'tbuy', 'liq'], 't5', '外資和投信近 5 日同時買超。'],
  ['grow', '高成長', ['pass', 'clean', 'grow', 'gm', 'roe'], 'rc', '營收成長快、毛利高、賺錢效率好。'],
  ['yield', '穩定配息', ['pass', 'clean', 'yd', 'low', 'debt'], 'yd', '殖利率 4% 以上，負債和波動都不高。'],
  ['two', '只看兩大條件', ['pass'], 'score', '本益比不過高，而且不是轉型、沒營收或虧損的公司。'],
];
const SORT = { score: ['綜合分數', x => -(x.r.score ?? -1)], risk: ['風險低到高', x => x.r.risk ?? 1e9], pe: ['本益比低到高', x => x.r.pe ?? 1e9], rc: ['營收成長', x => -(x.r.rc ?? -1e9)], r20: ['近 20 日漲幅', x => -(x.r.r20 ?? -1e9)], r60: ['近 60 日漲幅', x => -(x.r.r60 ?? -1e9)], t5: ['投信 5 日買超', x => -(x.r.t5 ?? -1e9)], f5: ['外資 5 日買超', x => -(x.r.f5 ?? -1e9)], yd: ['殖利率高到低', x => -(x.r.yd ?? -1)], amt: ['成交金額', x => -x.r.amt] };

export default async function (box) {
  const [S, T] = await Promise.all([load('stocks'), load('themes')]), st = { pe: DEFAULT_RULES.maxPE, th: 'all', set: 'safe', on: SETS[0][2], sort: 'risk', ...store.get('pick2', {}) }; let show = 50; if (!SORT[st.sort]) st.sort = 'score'; st.on = st.on.filter(k => NAME[k]);
  const names = { all: '追蹤族群全部', mkt: '全市場', ...Object.fromEntries([...T.themes].sort((a, b) => a.order - b.order).map(t => [t.id, t.name])) }, multi = Object.fromEntries(T.themes.map(t => [t.id, new Set(t.members.map(m => m.id))])), any = new Set(T.themes.flatMap(t => t.members.map(m => m.id))); if (!names[st.th]) st.th = 'all';
  const base = S.rows.filter(r => r.ind !== 'ETF').map(r => ({ r, cyc: isCyclic({ theme: r.th, industry: r.ind, pe: r.pe, revYoY: r.rc }) }));
  box.innerHTML = `<h1>選股：先刷掉有問題的公司</h1><p class="lead mute">依你的兩大條件：① 本益比不能太高；② 不能是還在轉型、沒營收或虧損的公司。通過代表體質過關，不代表現在就該買，進場時機看「燈號」欄。</p>
  <h2>想找哪一種</h2><div class="chips" id="sets">${SETS.map(s => `<button data-k="${s[0]}" aria-pressed="${st.set === s[0]}">${s[1]}</button>`).join('')}</div><p class="mute" id="setn" style="margin-top:8px"></p>
  <h2>從哪裡找</h2><div class="chips slide" id="th">${Object.entries(names).map(([k, v]) => `<button data-k="${k}" aria-pressed="${st.th === k}">${esc(v)}</button>`).join('')}</div>
  <details class="card" style="margin-top:14px"><summary>自己調整條件</summary><div class="fields" style="align-items:end"><label for="pe">本益比上限：<b id="pev" style="color:var(--ink)">${st.pe} 倍</b><input id="pe" type="range" min="10" max="60" step="1" value="${st.pe}"></label><label for="sort">排序<select id="sort">${Object.entries(SORT).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label></div><div class="fields" id="fs" style="margin-top:12px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">${FILTERS.map(f => `<label class="ck"><input type="checkbox" data-f="${f[0]}">${f[1]}</label>`).join('')}</div></details><div id="out" aria-live="polite"></div>`;
  const draw = () => {
    store.set('pick2', st); const on = new Set(st.on), set = SETS.find(s => s[0] === st.set); $$('[data-f]', box).forEach(i => { i.checked = on.has(i.dataset.f); }); $('#sort', box).value = st.sort; $$('#sets button', box).forEach(b => b.setAttribute('aria-pressed', b.dataset.k === st.set)); $('#setn', box).textContent = set ? set[4] : '自訂條件：' + (st.on.map(k => NAME[k]).join('、') || '沒有條件');
    const R = base.filter(x => st.th === 'mkt' || (st.th === 'all' ? any.has(x.r.id) : multi[st.th]?.has(x.r.id))).map(x => ({ ...x, q: qualify(toFund(x.r), { maxPE: st.pe }) })), ok = R.filter(x => x.q.pass), use = FILTERS.filter(f => on.has(f[0])), key = SORT[st.sort][1], v = R.filter(x => use.every(f => f[2](x))).sort((a, b) => key(a) - key(b)); trail.set(v.map(x => x.r.id));
    const cut = use.map(f => [f[1], R.filter(x => !f[2](x)).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    $('#out', box).innerHTML = `<h2>${esc(names[st.th])}：找到 ${v.length} 檔</h2><p class="mute">${R.length} 檔裡有 ${ok.length} 檔通過兩大條件。${cut.length ? `各條件刷掉的檔數：${cut.slice(0, 6).map(([k, c]) => `${esc(k)} ${c}`).join('、')}（可能重複）。` : ''}</p>
    <div class="card scroll" style="margin-top:10px"><table><thead><tr><th>股票</th><th>燈號</th><th>收盤</th><th>今日</th><th>綜合</th><th>風險</th><th>本益比</th><th>營收年增</th><th>毛利率</th><th>負債比</th><th>殖利率</th><th>20 日</th><th>外資 5 日</th><th>投信 5 日</th>${on.has('pass') ? '' : '<th>兩大條件</th>'}</tr></thead><tbody>${v.slice(0, show).map(({ r, q, cyc }) => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b>${cyc ? ' <span class="tag">循環</span>' : ''} ${flags(r.w)}<br><small>${esc(r.id)} ${esc(r.ind)}</small></a></td><td>${act(r.act, 1) || '—'}</td><td class="num">${px(r.c)}</td><td>${delta(r.chg)}</td><td class="num">${n(r.score)}</td><td class="num">${r.risk == null ? '—' : (r.risk >= 65 ? '高 ' : r.risk >= 40 ? '中 ' : '低 ') + n(r.risk)}</td><td class="num">${r.pe == null ? '虧損／無' : n(r.pe, 1)}</td><td class="num">${pc(r.rc)}</td><td class="num">${r.gm == null ? '—' : n(r.gm, 1) + '%'}</td><td class="num">${r.debt == null ? '—' : n(r.debt) + '%'}</td><td class="num">${r.yd == null ? '—' : n(r.yd, 1) + '%'}</td><td>${delta(r.r20, 1)}</td><td>${money(r.f5)}</td><td>${money(r.t5)}</td>${on.has('pass') ? '' : `<td>${esc(q.list.filter(c => c.ok !== true).map(c => `${c.name}（${c.detail}）`).join('；')) || '通過'}</td>`}</tr>`).join('') || '<tr><td colspan="15" style="position:static">沒有符合的股票。可以放寬本益比、少勾一個條件，或改看「全市場」。</td></tr>'}</tbody></table></div><small>「續抱」是給已經持有的人看的，還沒買的先等回檔。法人金額單位：億元。</small>${v.length > show ? `<p style="margin-top:10px"><button id="more">再顯示 ${Math.min(100, v.length - show)} 檔</button></p>` : ''}
    <details><summary>這些條件怎麼判斷</summary><div class="card"><p>1. 本益比在上限以內（證交所、櫃買公布，以近四季獲利計算）。<br>2. 近四季有賺錢、今年累計本業有賺錢、業外收入不超過獲利的一半、今年累計營收比去年成長、單月營收至少 1 億。<br>缺任何一項資料都算沒通過。</p><p class="mute" style="margin-top:8px">要小心的盲點：載板、記憶體、航運這類循環股，在景氣最高點時本益比反而最低。看到「很便宜」要先想是不是獲利已經到頂。名稱旁有「循環」標記的就是這類股票。</p></div></details>`;
    $('#more', box)?.addEventListener('click', () => { show += 100; draw(); });
  };
  const own = () => { st.set = ''; show = 50; draw(); };
  $$('#th button', box).forEach(b => b.onclick = () => { st.th = b.dataset.k; show = 50; $$('#th button', box).forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  $$('#sets button', box).forEach(b => b.onclick = () => { const s = SETS.find(x => x[0] === b.dataset.k); Object.assign(st, { set: s[0], on: [...s[2]], sort: s[3] }); show = 50; draw(); });
  $('#pe', box).oninput = e => { st.pe = +e.target.value; $('#pev', box).textContent = st.pe + ' 倍'; draw(); }; $('#sort', box).onchange = e => { st.sort = e.target.value; draw(); };
  $('#fs', box).onchange = e => { const k = e.target.dataset.f; st.on = e.target.checked ? [...new Set([...st.on, k])] : st.on.filter(x => x !== k); own(); }; draw();
}
