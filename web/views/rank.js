// 排行：今天誰漲最多、量最大、法人買最多。每個榜都附「上榜之後通常怎樣」，提醒不要看到就追
import { $, esc, load, n, md, px, pc, delta, money, go, act, trail, store, chipWord } from '../util.js';
import { qualify, rowFund } from '../core/stock.js';
import { atLimit, nowRows } from '../core/day.js';
import { follow } from '../board.js';
import { subnav, nameCell, listTable, wideBtn, strips, easyNote, EASY } from './parts.js';

const yi = v => `${money(v)} 億`, pos = v => v > 0 ? v : null, neg = v => v < 0 ? -v : null, amt = ['成交值', r => `${n(r.amt, r.amt < 10 ? 1 : 0)} 億`];
// [代號, 名稱, 排序值（大的在前，null 不上榜）, [欄名, 顯示], 一句說明, 成績單的榜]
export const RANKS = [
  ['漲跌', [['up', '漲最多', r => pos(r.chg), amt, '當天漲幅最大的股票。', 'up'], ['dn', '跌最多', r => neg(r.chg), amt, '當天跌幅最大的股票。', 'dn'], ['top', '漲停', r => atLimit(r) > 0 ? r.amt : null, amt, '價格停在漲停的股票，成交值大的在前。漲停時掛買單常常買不到。'], ['bot', '跌停', r => atLimit(r) < 0 ? r.amt : null, amt, '價格停在跌停的股票，成交值大的在前。跌停時想賣常常賣不掉，所以停損要設在跌停之前。'], ['w1', '一週漲最多', r => pos(r.r5), ['5 天', r => delta(r.r5, 1)], '最近 5 個交易日漲最多。'], ['m1', '一個月漲最多', r => pos(r.r20), ['20 天', r => delta(r.r20, 1)], '最近 20 個交易日漲最多。', 'm20'], ['m1d', '一個月跌最多', r => neg(r.r20), ['20 天', r => delta(r.r20, 1)], '最近 20 個交易日跌最多。跌很多不等於便宜。']]],
  ['量能', [['amt', '成交值最大', r => r.amt, amt, '當天最多錢在買賣的股票，好買也好賣。', 'amt'], ['vr', '量突然變大', r => r.vr >= 1.5 ? r.vr : null, ['平常的幾倍', r => `${n(r.vr, 1)} 倍`], '當天的成交量是近 20 天平均的幾倍。', 'vr']]],
  ['新高新低', [['hi', '創一年新高', r => r.hiD >= 240 ? r.amt : null, amt, '收盤是一年來最高，成交值大的在前。', 'hi'], ['lo', '創一年新低', r => r.loD >= 240 ? r.amt : null, amt, '收盤是一年來最低，成交值大的在前。先不要接。', 'lo']]],
  ['法人', [['f', '外資買最多', r => pos(r.f1), ['買超', r => yi(r.f1)], '外資當天買超金額最大。', 'f'], ['fx', '外資賣最多', r => neg(r.f1), ['賣超', r => yi(r.f1)], '外資當天賣超金額最大。'], ['t', '投信買最多', r => pos(r.t1), ['買超', r => yi(r.t1)], '投信當天買超金額最大。', 't'], ['tx', '投信賣最多', r => neg(r.t1), ['賣超', r => yi(r.t1)], '投信當天賣超金額最大。'], ['f5', '外資 5 天買最多', r => pos(r.f5), ['5 天', r => yi(r.f5)], '外資最近 5 個交易日加起來買超金額最大。'], ['t5', '投信 5 天買最多', r => pos(r.t5), ['5 天', r => yi(r.t5)], '投信最近 5 個交易日加起來買超金額最大。'], ['ts', '投信連買最久', r => r.ts > 0 ? r.ts * 1e5 + Math.min(r.amt, 9e4) : null, ['連買', r => `${r.ts} 天`], '投信每天都買超，連續最多天。'], ['fs', '外資連買最久', r => r.fs > 0 ? r.fs * 1e5 + Math.min(r.amt, 9e4) : null, ['連買', r => `${r.fs} 天`], '外資每天都買超，連續最多天。']]],
  ['基本面', [['yd', '殖利率最高', r => pos(r.yd), ['殖利率', r => `${n(r.yd, 1)}%`], '去年配的股利除以現在的股價。特別高的，常是股價大跌或一次性獲利，不一定每年都有。'], ['pe', '本益比最低', r => r.pe > 0 ? 1 / r.pe : null, ['本益比', r => `${n(r.pe, 1)} 倍`], '股價除以近四季獲利。景氣循環股在最賺錢的時候本益比最低，反而要小心。'], ['rc', '營收成長最多', r => r.rev >= 1 ? pos(r.rc) : null, ['今年累計', r => pc(r.rc)], '今年累計營收比去年多最多（單月營收 1 億以上）。']]],
];
const ALL = Object.fromEntries(RANKS.flatMap(([g, l]) => l.map(x => [x[0], { g, x }]))), FLOOR = 0.3;
const SAY = { good: '比同一天隨便買好一些', none: '和同一天隨便買差不多', bad: '比同一天隨便買還差' };
// 把一週和一個月的結果說成一句話
export const verdict = o => { const [a, b] = [o.d5[5], o.d20[5]], low = o.d20[2] < 50 && (a === 'good' || b === 'good'); return `${a === b ? `不管抱一週還是一個月，都${SAY[a]}` : `抱一週${SAY[a]}，抱一個月${SAY[b]}`}。${low ? '但賺錢的機會不到一半，是靠少數大漲的把平均拉高，所以一定要設停損。' : a === 'bad' ? '不用急著追。' : a === 'good' || b === 'good' ? '' : '上榜本身不是買進的理由。'}`; };
// 上榜之後：和同一天所有股票比
export const after = (k, L, open) => { const o = k && L?.ranks?.[k]; if (!o) return ''; const y = Math.round((Date.parse(L.asOf) - Date.parse(o.from)) / 864e5 / 365.25 * 2) / 2; return `<p style="margin-top:6px"><b>上榜之後，${verdict(o)}</b>${o.miss >= 3 ? `而且有 ${o.miss}% 隔天一開盤就漲停，想買也買不到。` : ''}</p><details class="q" ${open ? 'open' : ''}><summary>看歷史成績</summary><table class="fit"><thead><tr><th>抱多久</th><th>平均</th><th>隨便買</th><th>賺錢的機會</th></tr></thead><tbody>${[['d1', '1 天'], ['d5', '1 週'], ['d20', '1 個月']].map(([d, s]) => `<tr><td>${s}</td><td class="num"><b class="${o[d][0] > 0 ? 'up' : 'dn'}">${pc(o[d][0], 2)}</b></td><td class="num">${pc(o[d][1], 2)}</td><td class="num">${o[d][2]}%<small style="display:block">平常 ${o[d][3]}%</small></td></tr>`).join('')}</tbody></table><small>${y < 3 ? `只有最近 ${y} 年的法人資料，參考就好。` : `過去 ${Math.round(y)} 年`}每天的前 20 名，共 ${n(o.n)} 次，都在隔天開盤買進，還沒扣手續費和稅（一買一賣約 0.6%）。</small></details>`; };

const STOCK = new Set(['pe', 'rc', 'top', 'bot']), NOW = new Set(['up', 'dn', 'top', 'bot', 'amt']); // ETF 沒有本益比、營收和 10% 的漲跌限制；NOW 是盤中會跟著變的榜
const ETF_YD = '最近一年配的現金除以現在的股價。ETF 常把漲上去賺到的價差也配出來，配完股價就跟著降，所以配得多不代表賺得多。要比誰真的賺，到 <a href="#etf">ETF 專區</a>看「每年賺」。';
export default async function (box, _, sub) {
  const [, e, k] = /^(etf)?(\w+)$/.exec(sub || '') || [], [S, L, m] = await Promise.all([load('stocks'), load('lab').catch(() => null), load('market')]), st = { k: 'up', etf: 0, ok: 0, ...store.get('rank', {}), ...(ALL[k] ? { k, etf: e ? 1 : 0 } : {}) }; if (!ALL[st.k]) st.k = 'up'; let count = history.state?.more || 30;
  // 直接沿用行情，先去掉成交不足的，再按需要判斷體質。
  const eligible = S.rows.filter(r => r.amt >= FLOOR), stocks = eligible.filter(r => r.ind !== 'ETF'), funds = eligible.filter(r => r.ind === 'ETF');
  let qualified, B = null;
  const base = () => st.etf ? funds : st.ok ? (qualified ??= stocks.filter(r => qualify(rowFund(r)).pass)) : stocks, pool = () => B && NOW.has(st.k) ? nowRows(base(), B.rows) : base();
  box.innerHTML = `${subnav('pick', 'rank')}<div class="row between"><h1>排行</h1>${wideBtn()}</div><p class="mute"><span id="rw"></span>，只列成交 3,000 萬元以上的。太冷門的，買得到不一定賣得掉。</p><div id="rk"></div><div class="row between" style="margin-top:12px;gap:8px 14px"><span class="row" style="gap:8px 14px"><span class="seg" id="ty" role="group" aria-label="種類"><button data-e="0">股票</button><button data-e="1">ETF</button></span><label class="ck" id="okl"><input type="checkbox" id="ok"> 只看通過兩大條件的</label></span></div><div id="out" aria-live="polite" style="margin-top:10px"></div>`;
  function draw() {
    if (st.etf && STOCK.has(st.k)) st.k = 'yd'; history.replaceState({ ...history.state, more: count }, '', `#rank/${st.etf ? 'etf' : ''}${st.k}`); // 從個股頁按上一頁，會回到同一個榜、同樣的檔數
    store.set('rank', st); const { g, x: [, name, f, [head, cell], tip, key] } = ALL[st.k], v = pool().map(r => [f(r), r]).filter(x => x[0] != null).sort((a, b) => b[0] - a[0]).map(x => x[1]), part = /^[ft]/.test(st.k) && m.instN < m.total * 0.95; trail.set(v.map(r => r.id));
    $('#rk', box).innerHTML = `<div class="chips slide" role="group" aria-label="榜的種類" style="margin-top:12px">${RANKS.map(([t, l]) => `<button data-g="${l[0][0]}" aria-pressed="${t === g}">${t}</button>`).join('')}</div><div class="chips slide sm" role="group" aria-label="${g}" style="margin-top:8px">${RANKS.find(x => x[0] === g)[1].filter(x => !st.etf || !STOCK.has(x[0])).map(x => `<button data-k="${x[0]}" aria-pressed="${x[0] === st.k}">${x[1]}</button>`).join('')}</div>`;
    for (const b of $('#ty', box).children) b.setAttribute('aria-pressed', +b.dataset.e === st.etf); $('#okl', box).hidden = !!st.etf; $('#ok', box).checked = !!st.ok;
    const nowOn = B && NOW.has(st.k); $('#rw', box).textContent = nowOn ? B.word : `${md(S.asOf)} 收盤`; const cols = [['c', nowOn ? '現在' : '收盤', r => px(r.c), null, 'a x'], ['chg', '漲跌', r => delta(r.chg), null, 'b x'], ['v', head, cell, null, 'c x'], ['act', '燈號', r => act(r.act), null, 'c x'], ['cv', '籌碼', r => chipWord(r.cv), null, 'pro x']];
    $('#out', box).innerHTML = `<div class="duo"><div>${v.length ? listTable({ head: esc(name), first: (r, i) => `<span class="rkn"><i class="num">${i + 1}</i>${nameCell(r)}</span>`, cols, rows: v.slice(0, count), href: r => go(r.id), easy: EASY }) : '<p class="card">沒有符合的。</p>'}${v.length > count ? `<p class="pro" style="margin-top:10px"><button data-more="1">再看 30 檔（共 ${n(v.length)} 檔）</button></p>` : ''}${part ? `<small>個股法人資料目前涵蓋 ${n(m.instN)}／${n(m.total)} 檔，其餘分批補齊。</small>` : ''}${v.length > EASY ? easyNote(`第 ${EASY + 1} 名以後的股票`) : ''}</div><div class="side"><section class="card"><p>${st.etf && st.k === 'yd' ? ETF_YD : tip}${g === '法人' ? '「籌碼」是外資加投信的合計，兩邊相反的時候會和這個榜不同。' : ''}</p>${st.etf ? '' : after(key, L, innerWidth > 1000)}</section></div></div>`; strips(box);
  }
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.g || d.k) { st.k = d.g || d.k; count = 30; draw(); $(`#rk [data-${d.g ? 'g' : 'k'}="${st.k}"]`, box)?.focus({ preventScroll: true }); } else if (d.e) { st.etf = +d.e; count = 30; draw(); } else if (d.more) { count += 30; draw(); } });
  $('#ok', box).onchange = e => { st.ok = e.target.checked ? 1 : 0; count = 30; draw(); }; draw();
  return follow(m.asOf, b => { B = b; if (box.isConnected && NOW.has(st.k)) draw(); });
}
