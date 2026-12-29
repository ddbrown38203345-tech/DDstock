// ETF 專區：先看懂種類，再挑一檔，最後算每個月存一筆會變多少
import { $, $$, esc, all, load, loadK, n, px, pc, delta, go, store, trail } from '../util.js';
import { GROUPS, AVOID, dca } from '../core/etf.js';
import { line } from '../charts.js';
import { stockField, bindStock } from '../lookup.js';
import { subnav, listTable, nameCell, sortRows, turn, wideBtn, say, how, warnBox, easyNote, EASY } from './parts.js';
import { mine } from '../book.js';

const yr = v => v == null ? '' : pc(v), wan = (v, u = '元') => v >= 1e4 ? `${n(v / 1e4, 1)} 萬${u}` : `${n(v)} ${u}`, yi = v => v == null ? '' : v >= 1e4 ? `${n(v / 1e4, 2)} 兆` : `${n(v, v < 0.1 ? 2 : v < 10 ? 1 : 0)} 億`;
const COLS = [
  ['c', '現價', r => px(r.c), null, 'a'], ['chg', '漲跌', r => r.chg == null ? '' : delta(r.chg), null, 'b'], ['hot', '定期定額', r => r.hot ? wan(r.hot, '戶') : '', null, ''],
  ['r5', '5 年每年賺', r => r.r5 == null ? '' : `<b>${yr(r.r5)}</b>`, null, 'c'], ['dd', '最深跌', r => yr(r.dd), null, 'c'], ['yd', '殖利率', r => r.yd == null ? '' : `${n(r.yd, 1)}%`, null, 'c'],
  ['r3', '3 年每年賺', r => yr(r.r3), null, 'm'], ['r1', '近一年', r => yr(r.r1), null, 'm'], ['n', '一年配', r => r.n ? `${r.n} 次` : r.monthly?.dividends?.length ? '待核' : '未查得', null, 'pro m'], ['sz', '市價估算', r => yi(r.sz), null, 'm'], ['amt', '成交值', r => yi(r.amt), null, 'pro m'],
];
// 每個欄位只比較同月的數字。缺資料就沿用原本的欄位和排序。
const MONTH = [
  ['fee', '月費用率', 'feeDay', v => n(v, 5) + '%'],
  ['size', '公會月末規模', 'sizeDay', v => v > 0 && v < 1e6 ? n(v) + ' 元' : n(v / 1e8, 2) + ' 億'],
  ['holders', '集保戶數', 'custodyDay', v => n(v) + ' 戶'],
  ['changePct', '保管數月增率', 'custodyDay', v => pc(v, 2)],
];
function monthly(rows) {
  const extra = [], dates = new Map();
  for (const [key, label, day, fmt] of MONTH) {
    const period = r => Number.isFinite(r.monthly?.[key]) && typeof r.monthly[day] === 'string' && /^\d{4}-(?:0[1-9]|1[012])-\d{2}$/.test(r.monthly[day]) ? r.monthly[day].slice(0, 7) : '';
    const date = rows.map(period).sort().at(-1); if (!date) continue;
    const get = r => period(r) === date ? r.monthly[key] : null;
    if (!dates.has(date)) dates.set(date, []); dates.get(date).push(label);
    extra.push([key, label, r => get(r) == null ? '' : fmt(get(r)), get, 'm']);
  }
  const days = [...new Set(rows.filter(r => r.sz != null).map(r => r.priceDay || ''))];
  const price = !days.length ? '' : days.length > 1 ? '各檔收盤日不同，請看市價估算欄。' :
    days[0] ? `市價估算的行情日為 ${esc(days[0])}。` : '市價估算缺少收盤日。';
  const cols = COLS.map(c => {
    if (c[0] !== 'sz' || days.length <= 1) return c;
    return [c[0], c[1], r => r.sz == null ? '' : `${yi(r.sz)}<br><small>${esc(r.priceDay || '收盤日未提供')}</small>`, c[3], c[4]];
  });
  if (!extra.length) return { cols, note: price ? `<p class="mute" style="margin-bottom:10px">${price}</p>` : '' };
  // 手機優先顯示月費用率，沒有費用時改列集保戶數。
  const fee = extra[0][0] === 'fee', next = fee ? 0 : Math.max(0, extra.findIndex(c => c[0] === 'holders'));
  const [first] = extra.splice(next, 1); first[4] = 'c';
  cols.splice(2, 0, first); cols.splice(7, 0, ...extra);
  const datesText = [...dates].map(([d, labels]) => esc(d) + ' ' + labels.join('、')).join('。');
  return { cols, note: `<p class="mute" style="margin-bottom:10px">${datesText}。${price}${fee ? '月費用率只計當月，點欄名可切換高低。' : ''}</p>` };
}
export const RISKY = { lev: '這一類不適合長抱。它每天重新調整成兩倍，盤整時會越抱越少，跌起來也是兩倍。', inv: '這一類不適合長抱。大盤長期往上，它就長期往下，抱越久通常賠越多。', fut: '這一類不適合長抱。期貨每個月要換約，商品價格沒漲時也可能慢慢變少。' };

export default async function (box, _, sub) {
  const [E, by] = await Promise.all([load('etf'), all()]), rows = E.rows.map(r => ({ ...r, name: by[r.id]?.name || r.id, c: by[r.id]?.c, chg: by[r.id]?.chg, amt: by[r.id]?.amt, w: by[r.id]?.w || '' })).filter(r => r.c > 0), G = Object.fromEntries(E.groups.map(g => [g.g, g]));
  const st = { g: GROUPS[sub] ? sub : 'broad', sort: 'hot', dir: -1, ...(GROUPS[sub] ? {} : store.get('etf', {})) }, full = E.groups.filter(g => g.r5 != null), best = G.broad, d = G.div, bond = G.bond, inv = G.inv, at = id => rows.find(r => r.id === id); let show = 20, dead = false;
  if (!G[st.g]) st.g = E.groups[0].g;
  const mis = [
    d?.r5 != null && best?.r5 != null && ['殖利率高，就賺得比較多？', `過去 5 年，高股息${tag(d)}，市值型${tag(best)}。配息是從股價裡拿出來的，領了股利股價會跟著降，所以要看「含息的報酬」，不要只看殖利率。`],
    bond?.r5 != null && ['債券 ETF 很安全？', `債券${tag(bond)}。${at('00679B')?.r5 != null ? `例如 20 年期以上的美債（00679B），過去 5 年平均每年 ${pc(at('00679B').r5)}，最深跌 ${pc(at('00679B').dd)}。` : ''}利率上升時，年期越長跌越多。想要穩定，看 1 到 3 年期的短債。`],
    inv?.r5 != null && ['大盤要跌，就抱反向 ETF？', `反向型${tag(inv)}。${at('00632R')?.r5 != null ? `元大台灣50反1（00632R）過去 5 年平均每年 ${pc(at('00632R').r5)}。` : ''}覺得大盤會跌，減少持股、多留現金就好，不用花錢賭跌。`],
    at('00631L')?.r5 != null && at('0050')?.r5 != null && ['兩倍槓桿，就賺兩倍？', `過去 5 年，00631L 平均每年 ${pc(at('00631L').r5)}，0050 是 ${pc(at('0050').r5)}，沒有兩倍；但最深跌 ${pc(at('00631L').dd)}，0050 是 ${pc(at('0050').dd)}。`],
  ].filter(Boolean);
  function tag(g) { return `平均每年 ${pc(g.r5)}，中途最深跌 ${pc(g.dd)}`; }
  box.innerHTML = `${subnav('pick', 'etf')}<h1>ETF 專區</h1><p class="lead">不想自己選股，或想放長期的錢，從這裡開始。</p>
  <h2>先看懂種類</h2><div class="card">${best?.r5 != null ? say(`過去 5 年，市值型平均每年賺 ${n(best.r5, 1)}%，中途最深跌 ${n(Math.abs(best.dd))}%`) : ''}<ul class="kinds">${full.map(g => `<li${AVOID.has(g.g) ? ' class="no"' : ''}><button type="button" data-g="${g.g}"><span><b>${GROUPS[g.g][0]}</b>${AVOID.has(g.g) ? ' <span class="tag bad">不適合長抱</span>' : ''}<small>${GROUPS[g.g][1]}</small></span><span class="num"><b>${pc(g.r5)}</b><small>最深跌 ${pc(g.dd, 0)}</small></span></button></li>`).join('')}</ul>${how(`右邊是上市滿 5 年的 ETF「平均每年賺幾 %」和「中途最深跌幾 %」的中位數，配息都算再投入。主動式和股債平衡的大多上市不到 5 年，所以沒有列。已經下市的 ETF 不在裡面，實際平均會再差一點。這 5 年台股漲很多，以後不一定這麼好。`)}</div>
  <div class="head"><h2 id="ls">挑一檔</h2>${wideBtn()}</div><div class="chips" id="gs" role="group" aria-label="種類">${E.groups.map(g => `<button data-g="${g.g}" aria-pressed="false">${GROUPS[g.g][0]} <small>${rows.filter(r => r.g === g.g).length}</small></button>`).join('')}</div><div id="tb" style="margin-top:12px"></div>
  <h2>每個月存一筆，會變多少</h2><div class="card" id="dc"><form class="fields" style="align-items:end">${stockField('de', '買哪一檔', '0050')}<label for="da">每個月多少錢（元）<input id="da" type="number" inputmode="numeric" min="100" step="100" value="${store.get('dca', 5000)}"></label><label for="dy">從哪一年開始<select id="dy"></select></label></form><div id="dr" aria-live="polite" style="margin-top:14px"></div></div><p class="row" style="margin-top:10px"><a class="btn" href="#buy">和其他買法比，哪種最賺</a></p>
  <h2>常見的誤會</h2>${mis.map(([q, t]) => `<div class="card" style="margin-top:10px"><h3>${q}</h3><p style="margin-top:6px">${t}</p></div>`).join('')}
  <p class="mute" style="margin-top:16px">${rows.some(r => r.monthly) ? `市價估算用收盤價乘以發行單位數。追蹤指數、發行單位數來自證交所${E.at ? `（${esc(E.at)} 出表）` : ''}。定期定額戶數另取自證交所排行。公會月末規模以新台幣列出各級別，月費用率不能當成年費率。集保戶數和定期定額戶數不同，保管數的變動也不能當成資金流入。月表取自金融監督管理委員會證券期貨局，依<a href="https://data.gov.tw/license" target="_blank" rel="noopener" referrerpolicy="no-referrer">政府資料開放授權條款第 1 版</a>使用。` : `發行單位數乘以收盤價得到市價估算。追蹤指數、發行單位數來自證交所${E.at ? `（${esc(E.at)} 出表）` : ''}。定期定額戶數另取自證交所排行。上櫃的債券 ETF 沒有這些資料。內扣費用請到發行公司的網站看，長期放的話，費用越低越好。`}</p>`;

  function table() {
    const g = GROUPS[st.g], group = rows.filter(r => r.g === st.g), { cols, note } = monthly(group);
    if (!cols.some(c => c[0] === st.sort)) { st.sort = group.some(r => r.hot) ? 'hot' : 'amt'; st.dir = -1; }
    const V = sortRows(group, cols, st), small = V.filter(r => r.sz != null && r.sz < 2); trail.set(V.map(r => r.id)); store.raw('etf', { g: st.g, sort: st.sort, dir: st.dir }); $$('#gs button', box).forEach(b => b.setAttribute('aria-pressed', b.dataset.g === st.g));
    $('#tb', box).innerHTML = `${RISKY[st.g] ? warnBox([['critical', '不適合長抱', RISKY[st.g].replace('這一類不適合長抱。', '')]]) : `<p style="margin-bottom:10px">${g[1]}</p>`}${small.length ? `<p class="mute" style="margin-bottom:10px"><span class="serious">按市價估算不到 2 億元：</span>${small.slice(0, 6).map(r => esc(r.name)).join('、')}${small.length > 6 ? `等 ${small.length} 檔` : ''}。太小的 ETF 可能被清算下市。</p>` : ''}${note}${listTable({ head: 'ETF', first: r => nameCell(r, r.ix ? `<span class="wd ix"> ${esc(r.ix)}</span>` : ''), cols, rows: V.slice(0, show), st, href: r => go(r.id), easy: EASY })}${V.length > show ? `<p class="pro" style="margin-top:10px"><button data-more>再看 ${Math.min(30, V.length - show)} 檔</button></p>` : ''}<small>「5 年每年賺」含配息再投入；上市不到 5 年的沒有這一欄，「最深跌」從上市開始算。</small>${V.length > EASY ? easyNote(`第 ${EASY + 1} 檔以後的 ETF`) : ''}`;
  }
  const pick = g => { st.g = g; show = 20; if (st.sort === 'hot' && !rows.some(r => r.g === g && r.hot)) { st.sort = 'amt'; st.dir = -1; } table(); };
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset; if (k.g) { pick(k.g); if (b.closest('.kinds')) $('#ls', box).scrollIntoView({ block: 'start' }); } else if (k.sort) { turn(st, k.sort, k.sort === 'fee' ? 1 : -1); table(); $(`[data-sort="${k.sort}"]`, box)?.focus(); } else if ('more' in k) { show += 30; table(); } });
  pick(st.g);

  // ── 定期定額試算 ──
  let K = null, cur = at('0050') || rows[0], seq = 0; const dy = $('#dy', box), da = $('#da', box), dr = $('#dr', box);
  async function pickK(r) {
    if (!r) { dr.innerHTML = '<p class="mute">找不到這一檔，請從清單裡選。</p>'; return; } cur = r; const me = ++seq; dr.innerHTML = '<p class="loading">讀取資料中…</p>'; K = await loadK(r.id).catch(() => null); if (dead || me !== seq) return;
    if (!K || K.bars.length < 60) { dr.innerHTML = '<p class="mute">這檔上市時間太短，或這份快照沒有收它的歷史股價，先換一檔試試。</p>'; dy.innerHTML = ''; return; }
    const first = +K.bars[0][0].slice(0, 4), y1 = +K.bars.at(-1)[0].slice(0, 4), old = +dy.value || y1 - 5; dy.innerHTML = Array.from({ length: y1 - first + 1 }, (_, i) => first + i).map(y => `<option ${y === Math.max(first, Math.min(y1, old)) ? 'selected' : ''}>${y}</option>`).join(''); calc();
  }
  function calc() {
    if (!K) return; const amt = +da.value, y = dy.value; if (!(amt >= 100)) { dr.innerHTML = '<p class="mute">每個月至少填 100 元。</p>'; return; } store.set('dca', amt);
    const r = dca(K.bars, K.factor, { amt, from: `${y}-01-01`, rate: mine.fees().rate * mine.fees().off / 100, tax: /^00/.test(cur.id) ? 0.001 : 0.003 }); if (!r) { dr.innerHTML = '<p class="mute">這段時間沒有資料。</p>'; return; }
    const win = r.v - r.put, k = r.v >= 2e5 ? 1e4 : 1, w = AVOID.has(cur.g); dr.innerHTML = `${say(`存了 ${n(r.n)} 個月，放進去 ${wan(r.put)}，現在值 ${wan(r.v)}`)}<p>${win >= 0 ? `多了 ${wan(win)}` : `<span class="serious">少了 ${wan(-win)}</span>`}${r.irr == null ? '' : `，平均每年 ${pc(r.irr)}`}。${r.low ? r.low.r < 0 ? `最難熬的是 ${r.low.d.replaceAll('-', '/')}，帳面賠 ${wan(-r.low.lose)}（${pc(r.low.r)}），撐過去才有現在的結果。` : '中途帳面沒有賠過。' : ''}</p>${w ? `<p class="serious" style="margin-top:6px">${RISKY[cur.g]}</p>` : ''}<div class="legend" style="margin-top:10px"><span><i style="background:var(--c1)"></i>現在值多少</span><span><i style="background:var(--c2)"></i>放進去的錢</span><span>（${k > 1 ? '萬元' : '元'}）</span></div><div id="dl" style="min-height:210px"></div>${how('每個月第一個交易日用開盤價買進一樣多的錢，買到零股，配息再買回同一檔，已扣手續費和賣出時的交易稅。過去的結果不代表以後也一樣。')}`;
    line($('#dl', dr), r.rows.map(x => [x[0].replaceAll('-', '/'), x[2] / k, x[1] / k]), { h: 210, series: [{ k: 1, color: 'var(--c1)', name: '值多少' }, { k: 2, color: 'var(--c2)', name: '放進去' }], unit: k > 1 ? ' 萬' : ' 元', d: k > 1 ? 1 : 0, zero: true, label: `定期定額試算：投入 ${n(r.put)} 元，現在 ${n(r.v)} 元` });
  }
  $('#dc form', box).onsubmit = e => e.preventDefault(); dy.onchange = calc; let t; da.oninput = () => { clearTimeout(t); t = setTimeout(calc, 300); };
  await bindStock($('#de', box), { kinds: ['tw'], onPick: x => { if (x && x.id !== cur.id) pickK(at(x.id) || x); } }); await pickK(cur);
  return () => { dead = true; clearTimeout(t); };
}
