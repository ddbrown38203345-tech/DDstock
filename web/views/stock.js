// 個股頁：分成幾個分頁，一次只看一件事。總覽只回答「現在能不能買、跌到哪裡要走」
import { $, $$, esc, load, loadK, know, all, n, px, pc, delta, store, settings, act, copy, toast, cls, md, go, lists, alarms, trail, chipLive, finLive, press, refit, twDay, onDay, ACT, PACK, amt } from '../util.js';
import { lineAlarms, linePrice, readLine } from '../core/alarm.js';
import { bars, dayline, mini } from '../charts.js';
import { probs, oneMonth, warnBox, rowsTable, easyNote, tabBar, panel, tabs, tm, say, how } from './parts.js';
import { BROAD, CHIP, ETF_NAME, chipTable, isCyclic, riskParts } from '../core/stock.js';
import { GROUPS, AVOID } from '../core/etf.js';
import { peers } from '../core/vs.js';
import { same, blind } from '../core/co.js';
import { peak, value, TYPES } from '../core/ledger.js';
import { stance } from '../core/health.js';
import { adjust, epsNow, moves } from '../core/kbars.js';
import { alive, when } from '../core/dates.js';
import { mine } from '../book.js';
import { record, planForm, noteForm, bellForm, modal } from './forms.js';
import { stockField, bindStock, seen, lineOf } from '../lookup.js';
import { askBox, stockText } from '../ai.js';
import { stockNews } from './news.js';
import { tradingDetail } from './cal.js';
import { profile, basic, brief } from './co.js';
import { place } from '../core/company.js';
import { usWord, usTodo, vixWord } from './us.js';
import { blink, follow, live, ticks, usNow } from '../board.js';
import { crowdCard } from './crowd.js';
import { stand } from '../core/guide.js';
import { pair, perch } from '../sprite.js';
import { costLine } from '../core/over.js';
import { revenueGrowth, marginSnapshot } from '../core/open.js';
import { companyNotes, directorNotes, revenueAmount, ratioLabel, marginPair } from './company-open.js';
import { chipsNotes, holderRows, marginUsage } from './chips-open.js';
import { etfNotes } from './etf-open.js';
import { statementNotes, bindEconomy } from './economy-open.js';
import { drawValue, drawCash, drawShort } from './deep.js';
import { drawSpans, drawVersus, drawWorth } from './judge.js';

const askNote = '包含代號、行情、基本面、程式參考停損、公告與新聞標題。不含個人持股、停損計畫或筆記。';
const askCard = `<h2>拿去問 AI</h2><div class="card"><p>${askNote}</p><details><summary>先看看內容</summary><pre id="pt" style="white-space:pre-wrap;overflow-wrap:anywhere;font:inherit"></pre></details><p style="margin-top:10px"><button id="cp" class="main">複製 AI 分析指令</button></p></div><section id="ai"></section>`;
function bindAsk(box, s, m, close, save) {
  const text = stockText(s, m, close);
  $('#pt', box).textContent = text;
  $('#cp', box).onclick = () => copy(text, '已複製，請先確認內容再送出');
  askBox($('#ai', box), { shown: () => $('#cp', box)?.classList.remove('main'), title: '請 Claude 說明', note: '送出上面的分析指令。', label: `分析 ${s.name}`, make: () => text, web: !m.demo, prepared: true, save });
}

const ym = v => `${Math.floor(v / 100)}/${String(v % 100).padStart(2, '0')}`, yq = v => `${Math.floor(v / 10)} Q${v % 10}`;
// 月營收與單季獲利的歷史圖。note：財報歷史還沒補齊時的說明
function fundCharts(el, s, ev, note = '') {
  const rev = revenueGrowth(s.rev, s.company, s.fund), fin = s.fin.slice(-16), cut = fin.length && ev.some(e => +e[0].slice(0, 4) * 10 + Math.ceil(+e[0].slice(5, 7) / 3) > fin[0][0]);
  el.innerHTML = `${note}${rev.length > 1 ? `<h3>每月營收（億元）</h3><small>紅色是比去年同月多，綠色是比去年同月少，灰色是沒有去年可以比</small><div data-c="rev"></div>` : ''}${fin.length > 1 ? `<h3 style="margin-top:14px">單季每股盈餘（元）</h3>${cut ? '<small>這檔分割、減資或大量配股過，以前的每股盈餘已換算成現在的股數，會和當時公布的不同。</small>' : ''}<div data-c="eps"></div><details><summary>看每一季的數字（金額是億元）</summary><div class="scroll"><table class="fit"><thead><tr><th>季</th><th>每股</th><th>營收</th><th>淨利</th><th>毛利率</th><th>營益率</th></tr></thead><tbody>${[...fin].reverse().map(r => `<tr><td>${yq(r[0])}</td><td class="num ${cls(r[5])}">${n(r[5], 2)}</td><td class="num">${n(r[1], r[1] >= 100 ? 0 : 1)}</td><td class="num ${cls(r[4])}">${n(r[4], Math.abs(r[4]) >= 100 ? 0 : 1)}</td><td class="num">${r[1] && r[2] != null ? n(r[2] / r[1] * 100, 1) + '%' : '—'}</td><td class="num">${r[1] && r[3] != null ? n(r[3] / r[1] * 100, 1) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div></details>` : ''}`;
  const a = $('[data-c=rev]', el), b = $('[data-c=eps]', el);
  if (a) bars(a, rev, { h: 170, label: '每月營收長條圖', x: r => ym(r[0]), color: r => r[2] == null ? 'var(--c0)' : r[2] >= 0 ? 'var(--up)' : 'var(--dn)', tip: r => `<b>${revenueAmount(r[1] * 1e8)}</b>　${ym(r[0])}　年增 ${pc(r[2], 2)}${r[3] ? '（' + esc(r[3]) + '）' : ''}` });
  if (b) bars(b, fin.map(r => [r[0], r[5], r]), { h: 150, label: '單季每股盈餘長條圖', x: r => yq(r[0]), tip: r => `<b>${n(r[1], 2)} 元</b>　${yq(r[0])}　淨利 ${n(r[2][4], 1)} 億` });
}

// 歷年配息：每年合計（分割過的換算成現在的每股金額）、用除息前一天股價算的殖利率、除息日
function divTable(el, div) {
  const by = {}; for (const [d, c, k, yd, now = 1] of div) { const o = by[d.slice(0, 4)] ??= { c: 0, raw: 0, k: 0, yd: 0, l: [] }; o.c += c * now; o.raw += c; o.k += k; o.yd += yd || 0; o.l.push(d); }
  const Y = Object.entries(by).map(([y, o]) => ({ y, ...o })), cut = Y.some(r => Math.abs(r.c - r.raw) > 0.005), max = Y.reduce((a, r) => r.c > a.c ? r : a, Y[0]), jump = Y.length > 3 && max.c > 2.5 * [...Y].map(r => r.c).sort((a, b) => a - b)[Math.floor(Y.length / 2)];
  el.innerHTML = `<div data-c></div><details><summary>看每一年的數字</summary><div class="scroll"><table><thead><tr><th>年與除息日</th><th>現金合計</th><th>配股</th><th>殖利率</th></tr></thead><tbody>${[...Y].reverse().map(r => `<tr><td>${r.y}<br><small>${r.l.length > 4 ? `一年 ${r.l.length} 次` : r.l.map(md).join('、')}</small></td><td class="num">${r.c ? n(r.c, 2) + ' 元' : '—'}${Math.abs(r.c - r.raw) > 0.005 ? `<br><small>當年公告 ${n(r.raw, 2)}</small>` : ''}</td><td class="num">${r.k ? n(r.k * 10, 2) + ' 元' : '—'}</td><td class="num">${r.yd ? n(r.yd, 1) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div></details><small>${jump ? `${max.y} 年特別多，像是一次性的配息，不要用那一年的數字估計以後。` : ''}殖利率用除息前一天的股價計算。${cut ? '這檔分割或減資過，以前的配息已換算成現在的每股金額。' : ''}金額可能有小誤差，以公司公告為準。</small>`;
  bars($('[data-c]', el), Y.map(r => [r.y, r.c, r]), { h: 150, label: '歷年現金股利長條圖', x: r => r[0], color: () => 'var(--blue)', tip: r => `<b>${n(r[1], 2)} 元</b>　${r[0]} 年${r[2].yd ? `　殖利率 ${n(r[2].yd, 1)}%` : ''}${r[2].k ? `　配股 ${n(r[2].k * 10, 2)} 元` : ''}` });
}

// 找不到這檔：分清楚是沒有這個代號，還是只有收盤價、沒有 K 線
async function none(box, code, m, us) {
  const r = (await all().catch(() => ({})))[code]; if (r) { box.innerHTML = `<h1>${esc(r.name)} <small>${esc(code)}</small></h1><div class="card" style="margin-top:12px">${!PACK && !navigator.onLine ? pair('offline') : ''}<p>收盤 ${px(r.c)}（${pc(r.chg)}），本益比 ${n(r.pe, 1)}，今年累計營收年增 ${pc(r.rc)}。</p><p class="mute">${PACK ? '這份快照只收部分股票的 K 線，完整版才有全市場。' : navigator.onLine ? '這檔還沒有 K 線資料，可能剛掛牌，或長期停止交易。' : '目前沒有網路，而且這檔之前沒有開過，所以沒有存檔可以看。'}</p></div>${askCard}`;
    bindAsk(box, { id: code, name: r.name, us, etf: /^00/.test(code), industry: r.ind, asOf: r.asOf || (!us && m.asOf), fund: { pe: r.pe, revCumYoY: r.rc }, limited: true }, m, r.c);
    return;
  }
  box.innerHTML = `<h1>沒有「${esc(code.slice(0, 12))}」這個代號</h1><div class="card" style="margin-top:12px">${pair(navigator.onLine ? 'lost' : 'offline')}<p style="margin-bottom:12px">${navigator.onLine ? '上市、上櫃、ETF 和本站收的美股裡都沒有。打名稱找找看：' : '目前沒有網路，存下來的資料裡沒有這檔。'}</p>${stockField('nf', '股票代號或名稱')}</div>`; await bindStock($('#nf', box), { onPick: x => { if (x) location.hash = go(x.id); } });
}

// 四個面向各用一個詞，點了看那一頁。圓點是燈號（好壞），紅字綠字是方向（買賣、漲跌），兩種不混用
const facet = (to, t, word, tone, note) => `<button type="button" class="fc" data-to="${to}"><small>${t}</small><b${['up', 'dn'].includes(tone) ? ` class="${tone}"` : ''}>${['up', 'dn', ''].includes(tone) ? '' : `<i class="dot" style="background:var(--${tone})"></i>`}${word}</b><small>${note}</small></button>`;
const STATE = { broken: ['向下', 'crit'], hot: ['漲太急', 'orange'], pullback: ['拉回月線', 'good'], up: ['向上', 'good'], mixed: ['不明', 'warn'] };

export default async function (box, id, sub) {
  const usd = id.startsWith('US_'), code = id.replace('US_', ''), [s, K, m, ix, C, LAB, U] = await Promise.all([load('s/' + id).catch(() => null), loadK(id).catch(() => null), load('market'), loadK(usd ? 'IX_SPX' : 'IX_TWII').catch(() => null), load('cal').catch(() => null), load('lab').catch(() => null), usd ? load('us').catch(() => null) : null]);
  if (!s || !K) return none(box, code, m, usd); seen.add(code);
  const a = s.a, f = s.fund, etf = s.etf, kind = usd ? 'us' : etf ? 'etf' : 'stock', full = kind === 'stock', L = a?.levels, q = a?.qualify, dp = v => usd || v < 1000 ? n(v, 2) : n(v), last = K.bars.at(-1), prev = K.bars.at(-2), close = a?.close ?? last[4], chg = a?.chg ?? (prev ? (last[4] / prev[4] - 1) * 100 : null), T = twDay(); refit({ [code]: { name: s.name, sp: K.sp, c: close } });
  const EV = C ? C.events.filter(e => e[2] === code && alive(e, T)) : [], list = trail.get(), at = list.indexOf(code), publicChip = usd ? '' : chipsNotes(s), chipOK = !usd && !!(full || K.chip.f || publicChip || K.big?.length), cap = s.cap == null ? '—' : s.cap >= 1e4 ? n(s.cap / 1e4, 2) + ' 兆' : n(s.cap) + ' 億';
  const items = [['top', '總覽'], ['k', 'K 線'], ...(chipOK ? [['chip', '籌碼']] : []), ...(full ? [['fund', '基本面']] : s.div?.length ? [['fund', '配息']] : []), ['co', etf || usd && s.industry === 'ETF' ? '介紹' : '公司'], ...(usd ? [] : [['news', '新聞']]), ['risk', '風險'], ['my', '我的']], start = items.some(x => x[0] === sub) ? sub : 'top', P = (k, h) => panel(k, start, h); let tab = start, gone = false;
  const nav = at >= 0 && list.length > 1 ? d => { location.replace(go(list[(at + d + list.length) % list.length]) + (tab === 'top' ? '' : '/' + tab)); } : null, own = () => mine.own(code, K, s.asOf).h, w = s.warn.some(x => x[0] === 'critical' && /停止交易|變更交易|處置/.test(x[1])) ? 'punish' : '';
  let chip = K.chip, big = a?.big || null;
  const quote = [['開盤', dp(last[1])], ['最高', dp(last[2])], ['最低', dp(last[3])], ['昨收', prev ? dp(prev[4]) : '—'], ['成交量', usd ? last[5] >= 1e8 ? n(last[5] / 1e8, 2) + ' 億股' : n(last[5] / 1e4) + ' 萬股' : n(last[5] / 1000) + ' 張'], ...(full ? [['本益比', f.pe == null ? '虧損／無' : n(f.pe, 1)], ['殖利率', f.yield == null ? '—' : n(f.yield, 2) + '%'], ['市值', cap]] : [])];
  // 報價格子：寬螢幕在最上面；手機放在結論下面，第一眼先看到能不能買
  const phone = matchMedia('(max-width:760px)').matches, board = `<dl class="quote card pro q8" id="qt" aria-label="${onDay(last[0]).trim()}的報價">${quote.map(([k, v]) => `<div data-q="${k}"><dt>${tm(k)}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>`;
  const chipFacet = () => big ? facet('chip', '籌碼', CHIP[big.lv], big.lv > 0 ? 'up' : big.lv < 0 ? 'dn' : '', '近 5 天法人') : facet('chip', '籌碼', K.big?.length ? '大戶持股' : publicChip ? '交易條件' : '沒有資料', '', K.big?.length ? md(K.big.at(-1)[0]) + ' 集保' : publicChip ? '看交易所資料' : PACK ? '這份快照沒收' : '點進去查');
  const facets = a ? [facet('k', '走勢', ...STATE[a.state], `離季線 ${pc(a.d60, 0)}`), ...(chipOK ? [chipFacet()] : []), ...(full ? [facet('fund', '兩大條件', ...(q.pass ? ['通過', 'good', '本益比、獲利、營收'] : [q.failed ? '沒通過' : '資料不齊', q.failed ? 'crit' : 'warn', esc(q.why)]))] : etf ? [facet(s.div?.length ? 'fund' : 'risk', '種類', GROUPS[s.eg]?.[0] || ETF_NAME[s.kind] || (BROAD.has(code) ? '市值型' : '一般'), AVOID.has(s.eg) || ['lev', 'inv'].includes(s.kind) ? 'crit' : '', 'ETF')] : [facet('k', '近一月', pc(a.r20), a.r20 > 0 ? 'up' : 'dn', `近三月 ${pc(a.r60, 0)}`)]), facet('risk', '風險', esc(a.riskLabel), { 低: 'good', 中: 'warn', 高: 'crit' }[a.riskLabel], `${n(a.risk)} 分，越高越危險`)] : [];
  const trading = s.market === '上櫃' && C?.asOf === m.asOf ? tradingDetail(C, code) : '';
  const evs = EV.slice(0, 6).map(e => { const x = when(e, T); return `<li><b>${x.on ? '進行中' : x.date}</b> <small>${x.on ? x.when.replace('進行中，', '') : x.when}</small>　<span class="tag ${e[1] === 'punish' ? 'bad' : e[1] === 'halt' ? 'warn' : ''}">${esc(C.kinds[e[1]])}</span> ${esc(e[3])}</li>`; }).join(''), hard = s.warn.filter(x => x[0] === 'critical' && x[2] !== a?.why), soft = s.warn.filter(x => x[0] !== 'critical'), one = oneMonth(s.fc);

  // 風險分頁的第一張卡：和總覽同一個分數，再說它是怎麼加起來的
  const riskCard = () => {
    const p = riskParts(a), all = Math.round(a.risk), L = [['平常震多大', p.vol, `一年的波動 ${n(a.vol)}%。放 10 萬元在這檔，一天裡的起伏大約 ${n(Math.round(a.atrPct * 10) * 100)} 元`], ['跌過多深', p.mdd, `近半年從最高點最多跌 ${n(-a.mdd, 1)}%`], ['漲得太急', p.far, a.d60 > 0 ? `現在比季線高 ${n(a.d60, 1)}%` : `現在比季線低 ${n(-a.d60, 1)}%，沒有追高的問題`]].map(x => [x[0], Math.round(x[1]), x[2]]), sum = L.reduce((s, x) => s + x[1], 0), top = [...L].sort((x, y) => y[1] - x[1])[0];
    if (Math.abs(all - sum) === 1) top[1] += all - sum; // 四捨五入差 1 分，補在最大的那一項，加起來才對得上
    const floor = all > sum + 1 ? ['lev', 'inv'].includes(s.kind) ? '槓桿和反向 ETF 一律當成高風險。' : all === 40 ? '這檔成交太少，急著賣時可能賣不掉，至少算 40 分。' : '再穩的股票也不是零風險，最低 5 分。' : '';
    return `<section class="card">${say(`風險${esc(a.riskLabel)}：${n(all)} 分`, { 低: 'good', 高: 'serious' }[a.riskLabel] || '')}<p class="mute">滿分 100，越高越危險。65 分以上算高，40 分以上算中。${floor}</p><div class="blocks w" style="margin-top:12px">${L.map(([t, v, d]) => `<div><span>${t}</span><div class="bar"><i style="width:${Math.min(100, v * 2)}%"></i></div><b class="num" style="text-align:right">${v}</b><small>${d}</small></div>`).join('')}</div>${how('三項相加就是風險分數。平常震多大：一年波動 15% 算 0 分，70% 算 45 分。跌過多深：跌掉一半以上算滿 30 分。漲得太急：高出季線 40% 以上算滿 25 分。')}${usd || s.warn.length ? '' : '<p class="mute" style="margin-top:8px">交易所目前沒有把這檔列入注意或處置。</p>'}</section>`;
  };
  const fund = () => `<section class="card">${q ? `${say(q.pass ? '兩大條件都通過' : q.failed ? `沒有通過：${esc(q.why)}` : '財報資料不齊，先當作沒通過', q.pass ? 'good' : 'serious')}<ul class="checks">${q.list.map(c => `<li><span class="${c.ok ? 'good' : c.ok == null ? 'mute' : 'serious'}" aria-hidden="true">${c.ok ? '✓' : c.ok == null ? '?' : '✕'}</span><span>${esc(c.name)}</span><span>${esc(c.detail)}</span></li>`).join('')}</ul><p class="serious" id="cy" style="margin-top:10px" ${isCyclic({ themes: s.themes.map(t => t.id), industry: s.industry, pe: f.pe, revYoY: f.revCumYoY }) ? '' : 'hidden'}>留意景氣循環：這類股票獲利到頂時本益比反而最低，看起來便宜常是陷阱。</p>` : '<p class="mute">掛牌時間太短，還不能檢查兩大條件。</p>'}</section>
    ${companyNotes(s)}<h2>和自己的過去比，貴不貴</h2><div class="card" id="rv"></div><h2>現金流健檢</h2><div class="card" id="cf"></div>
    <h2>歷年走勢</h2><div class="card" id="fd"></div>
    <div class="pro"><h2>其他數字</h2><div class="card">${rowsTable([['殖利率', f.yield == null ? '—' : n(f.yield, 2) + '%'], ['股價淨值比', n(f.pb, 2)], ['市值', cap], [ratioLabel(f.ratioPeriod) + '毛利率／營益率', marginPair(f)], ['股東權益報酬率（推算）', f.roe == null ? '—' : n(f.roe, 1) + '%']])}</div></div>
    ${s.div?.length ? '<h2>歷年配息</h2><div class="card" id="dv"></div>' : ''}${s.exdiv.length ? `<h2>即將除權息</h2><div class="card">${rowsTable(s.exdiv.map(e => [e.date, [e.pending ? '現金股利尚未公告' : e.cash ? `現金 ${+e.cash.toFixed(4)} 元` : '', e.stock ? `配股 ${n((e.stock > 5 ? e.stock / 1000 : e.stock) * 10, 2)} 元` : '', e.sub ? `現金增資，每股 ${e.price ? n(e.price, 2) + ' 元' : '價格未公告'}` : ''].filter(Boolean).join('、')]))}</div>` : ''}
    ${askCard}${easyNote('殖利率、淨值比、毛利率、負債比這些數字')}`;
  box.innerHTML = `
  <div class="row between title stock-title"><div><h1>${esc(s.name)} <small>${esc(code)}</small></h1><small>${esc([...new Set([s.market, s.industry, ...s.themes.map(t => t.name)])].filter(Boolean).join('・'))}</small></div><div style="text-align:right"><span id="pn"><span class="price num ${cls(chg)}">${dp(close)}</span><br>${delta(chg)} <small>${md(s.asOf)} 收盤</small></span></div></div>
  <div class="row acts"><button id="wl"></button><button id="rec">記一筆</button><button id="bell">提醒</button>${nav ? `<span class="seg"><button data-n="-1" aria-label="上一檔">‹</button><button data-n="1" aria-label="下一檔">›</button></span>` : ''}</div>
  ${tabBar(items, start, `${esc(s.name)}的分頁`)}
  ${P('top', `${usd ? '' : '<section id="lv" class="card" style="margin-bottom:12px" hidden></section>'}${warnBox(hard)}${trading}${phone ? '' : board}<div class="grid ov"><div class="stack"><div id="vd"></div>${phone ? board : ''}<div id="kn0"></div><section class="card" id="sn" hidden></section>${full ? '<section class="card" id="wo" hidden></section>' : ''}${facets.length ? `<div class="fcs">${facets.join('')}</div>` : ''}<div id="pv"></div><section class="card" id="vsc" hidden></section>${etf ? '<section id="ef" class="card" hidden></section>' + etfNotes(s.monthly) : usd ? statementNotes(s) : ''}</div>
    <div class="stack"><section class="card" id="dc" hidden><div class="row between"><h3 id="dd"></h3><span id="dn"></span></div><button type="button" class="mk" data-to="k" id="dl"></button><p class="mute">虛線是前一天收盤：在上面是漲，在下面是跌。</p></section><section class="card"><div class="row between"><h3>近四個月</h3><button type="button" class="text" data-to="k">看大張 K 線</button></div><button type="button" class="mk" data-to="k" id="mk"></button><p class="legend"><span><i style="background:var(--m20)"></i>月線</span><span><i style="background:var(--m60)"></i>季線</span>${L ? '<span><i style="background:var(--crit)"></i>停損</span>' : ''}</p></section>
    ${one ? `<section class="card"><p>${one.c === 'serious' ? '<b class="serious">' : '<b>'}${one.text}。</b></p><p><button type="button" class="text" style="margin-left:-8px" data-to="risk">看 1 天到 1 年的機率</button></p></section>` : ''}
    ${U?.mk ? `<section class="card"><h3>美股大盤</h3><p>${usWord(U.mk)}。${usTodo(U.mk)}</p>${U.mk.vix?.fall != null ? `<p class="mute" style="margin-top:6px">${vixWord(U.mk.vix)}</p>` : ''}</section>` : ''}
    ${evs ? `<section class="card"><h3>接下來的日子</h3><ul class="evs">${evs}</ul></section>` : ''}${soft.length ? `<section class="card"><h3>要留意</h3>${warnBox(soft)}</section>` : ''}</div></div>
    <div id="co">${!s.eg && (s.desc || s.themes.length) ? `<h2>${etf || usd && s.industry === 'ETF' ? '這是什麼' : '這家公司在做什麼'}</h2>${s.desc ? `<p>${esc(s.desc)}</p>` : ''}${s.themes.length ? `<div class="links" style="margin-top:10px">${s.themes.map(t => `<a href="#t-${esc(t.id)}"><b>${esc(t.name)}</b><small>${esc(t.note)}</small></a>`).join('')}</div>` : ''}` : ''}</div>
    <p class="row" style="margin-top:16px;gap:8px">${full ? '<button type="button" id="cmp">和同類股票比較</button>' : ''}${(usd ? [['Yahoo Finance', `https://finance.yahoo.com/quote/${encodeURIComponent(code)}`]] : [['盤中即時價（證交所）', `https://mis.twse.com.tw/stock/fibest.jsp?stock=${code}`], ['Yahoo 股市', `https://tw.stock.yahoo.com/quote/${code}`]]).map(([t, h]) => `<a class="btn" href="${esc(h)}" target="_blank" rel="noopener">${t}</a>`).join('')}</p>${full ? '' : askCard}${easyNote('開盤、最高、最低這些報價')}`)}
  ${P('k', '<div class="card kcard" id="k"><p class="loading">載入 K 線中…</p></div><p class="mute" id="kn" style="margin-top:6px"></p><h2>K 線策略訊號</h2><div class="card" id="sg"></div>' + easyNote('其他副圖、5 日線、畫線工具，和每種策略在這檔的成績'))}
  ${chipOK ? P('chip', `<div id="cp0"></div>${publicChip}${publicChip ? '<details class="fold" id="short-history"><summary>看放空、當沖和外資持股歷史</summary><div class="card" id="sh"></div></details>' : '<h2>放空、當沖和外資持股</h2><div class="card" id="sh"></div>'}`) : ''}
  ${full ? P('fund', fund()) : items.some(x => x[0] === 'fund') ? P('fund', '<div class="card" id="dv"></div>') : ''}
  ${P('co', '<div id="ab"><p class="loading">整理中…</p></div>')}
  ${usd ? '' : P('news', `<div class="card" id="nw"></div><p class="row" style="margin-top:12px;gap:8px">${[['Yahoo 股市新聞', `https://tw.stock.yahoo.com/quote/${code}/news`], ...(full ? [['財報（Goodinfo）', `https://goodinfo.tw/tw/StockDetail.asp?STOCK_ID=${code}`]] : []), ['公開資訊觀測站', 'https://mops.twse.com.tw/']].map(([t, h]) => `<a class="btn" href="${esc(h)}" target="_blank" rel="noopener">${t}</a>`).join('')}</p>`)}
  ${P('risk', `${warnBox(s.warn)}${trading}${a ? riskCard() : ''}
    <h2>接下來大跌的機率</h2><div class="card">${probs(s.fc, '用這檔自己的歷史走勢估算，並扣掉它過去的暴漲或暴跌，換成大盤的長期漲幅，避免過度樂觀。突發消息估不到。')}</div>
    ${a ? '' : '<p class="mute" style="margin-top:10px">掛牌時間太短，還算不出風險分數。</p>'}`)}
  ${P('my', '<div id="my" class="stack"></div>')}`;

  // ── 總覽：結論與價位。記一筆或改計畫之後會重畫 ──
  function drawTop() {
    const h = own(), p = mine.memo(code), vd = $('#vd', box), pv = $('#pv', box); if (!a) { vd.innerHTML = `<p class="card">${esc(s.reason || '上市時間太短，資料不足')}，先只提供 K 線。</p>`; return; }
    const broad = BROAD.has(code) ? '<p class="info" style="margin-top:8px">市值型 ETF 分開看：一次大買先看燈號；每個月定期定額的照常扣，不用停。</p>' : '', to = v => `<small>${pc((v / close - 1) * 100)}</small>`;
    if (h) {
      const v = value([h], { [code]: { c: close, chg } }, { fees: mine.fees(), asOf: s.asOf || last[0] })[0], g = stance({ price: close, stop: p.stop, target: p.target, trail: L.trail, act: a.act, w, etf, kind: s.kind, peak: peak(h, K.bars, K.factor, K.sp), pnlPct: v.pnlPct, limit: mine.rules().stop });
      vd.innerHTML = `<section class="verdict"><div class="perch"></div><div class="row between"><span class="tag ${g.k}">${g.name}</span><b class="num ${cls(v.pnl)}">${pc(v.pnlPct)}</b></div><h2>${esc(g.why)}</h2><p class="mute">你有 ${amt(n(h.shares))} 股，平均成本 ${amt(px(h.cost))}，報酬率已扣掉手續費和稅。</p><p class="mute">給還沒買的人：${ACT[a.act]}，${esc(a.title)}。</p>${broad}</section>`;
      perch($('.perch', vd), 'd', stand({ held: g, shut: hard.length > 0 }));
      const low = v => close <= v ? '<small class="serious">已跌破</small>' : to(v);
      pv.innerHTML = `<section class="card"><h3>要記住的價位</h3>${rowsTable([['停損', p.stop ? `${dp(p.stop)} ${low(p.stop)}` : '<span class="serious">還沒設</span>'], ['移動停利', `${dp(L.trail)} ${low(L.trail)}`], ...(p.target ? [['目標', `${dp(p.target)} ${close >= p.target ? '<small class="good">已經到了</small>' : to(p.target)}`]] : []), ['平均成本', amt(px(h.cost))]])}<p class="row" style="margin-top:12px;gap:8px"><button type="button" class="${p.stop ? '' : 'main'}" data-m="plan">${p.stop ? '改計畫' : '設停損價'}</button><button type="button" data-m="sell">${['out', 'cut'].includes(g.k) ? '賣了，記下來' : '記賣出'}</button></p></section>`; return;
    }
    // 避開、別追或沒通過兩大條件的時候，價位收起來、按鈕不醒目，免得看起來像可以買
    const fail = full && q && !q.pass && a.act === 'watch', bad = fail || ['avoid', 'hot'].includes(a.act), rows = rowsTable([['停損', `${dp(L.stop)} ${to(L.stop)}`], ...(L.buyLow == null ? [] : [['買進區', `${dp(L.buyLow)} – ${dp(L.buyHigh)}`]]), ['目標', `${dp(L.target)} ${to(L.target)}`]]) + `<p class="mute" style="margin-top:10px">先用收盤價 ${dp(close)} 試算，可改買進價。</p>${L.buyLow != null && L.stop >= L.buyLow ? `<p class="serious">買進區下緣不高於停損價，兩者無法一起試算。請重新確認買進價和停損價。</p>` : ''}` + how('買進區是月線附近；停損是現價減 2.5 倍日常震幅，限制在 4% 到 12%；目標是停損距離的兩倍。都已經對到能掛單的價位。');
    // 沒有持股時，先說明為何要等回檔。其他燈號保留原本的警示和原因。
    const title = a.act !== 'hold' ? a.title : Number.isFinite(a.d20) && a.d20 >= 0.1 ? `${ACT.hold}，股價比月線高 ${n(a.d20, 1)}%` : '先等回檔再評估';
    vd.innerHTML = `<section class="verdict"><div class="perch"></div><div class="row">${act(a.act)}<small>給還沒買的人看</small></div><h2>${esc(title)}</h2><p class="row" style="gap:8px;margin:8px 0"><button type="button" id="calc"${a.act === 'buy' ? ' class="main"' : ''}>試算股數</button>${bad ? '<small class="serious">先不要買，只看額度</small>' : '<small>用收盤價，可改價</small>'}</p><p>${esc(a.why)}</p>${broad}</section>`;
    perch($('.perch', vd), 'd', stand({ act: a.act, shut: hard.length > 0, fail }));
    pv.innerHTML = bad ? `<details class="fold"${innerWidth > 760 ? ' open' : ''}><summary>${fail ? '通過兩大條件之後再看的價位' : a.act === 'hot' ? '拉回之後再看的價位' : '轉強之後再看的價位'}</summary><section class="card">${rows}</section></details>` : `<section class="card"><h3>要買的話，先看這幾個價位</h3>${rows}</section>`;
  }

  // ── 短中長期、多空理由：都用這一頁已經有的資料。法人資料查到之後再畫一次 ──
  const adj = adjust(K.bars, K.factor), eps4 = i => { const l = s.fin.slice(-4 - i, s.fin.length - i); return l.length === 4 && l.every(r => r[5] != null) ? l.reduce((x, r) => x + r[5], 0) : null; };
  function drawJudge() {
    if (!a) return; const net = chip.f && chip.t ? chip.f.map((v, i) => v == null ? null : v + (chip.t[chip.t.length - chip.f.length + i] || 0)) : null, fin = s.industry === '金融保險業';
    drawSpans($('#sn', box), { bars: adj, raw: K.bars, net, index: ref, q: full ? q : null, word: usd ? '標普 500' : '大盤', fund: full ? { rev: fin ? null : f.revYoY, cum: fin ? null : f.revCumYoY, eps: eps4(0), epsWas: eps4(4) } : null,
      stop: a.act === 'avoid' && !/^趨勢向下/.test(a.title) ? a.title : '', hold: [!usd && m.light.level <= 1 ? `大盤是${m.light.name}，先不要新買進` : '', usd && U?.mk?.lv < 2 ? '標普 500 跌破 200 日線，先不要加碼' : '', full && !q.pass ? `${q.why}，不符合兩大條件` : ''].filter(Boolean) }, { L: full ? LAB : null, dp });
    drawVersus($('#vsc', box), { bars: adj, raw: K.bars, a, q: full ? q : null });
  }

  // ── 公司簡介：不會每天變的靜態檔，讀到了才換上去 ──
  let tags = null;
  async function drawCo() {
    const [o, T, by] = await Promise.all([profile(code, usd), know('tags').catch(() => null), all().catch(() => ({}))]); if (gone) return; tags = T; drawKin(by); const el = $('#co', box), th = $('.links', el)?.outerHTML || ''; if (!o && el && s.who) { el.innerHTML = `<h2>這家公司在做什麼</h2>${s.desc ? `<p>${esc(s.desc)}</p>` : ''}${basic(s.who, s.industry, s.cap)}${th ? `<h2>屬於哪些族群</h2>${th}` : ''}`; return; } if (!o || !el) return;
    el.innerHTML = `<h2>這家公司在做什麼</h2>${brief(o, usd ? null : place(by[code], Object.values(by)))}${th ? `<h2>屬於哪些族群</h2>${th}` : ''}`; const cy = $('#cy', box); if (cy && o.cyc === '循環') { cy.hidden = false; if (o.why) cy.textContent = `留意景氣循環：${o.why.replace(/。$/, '')}。這類股票獲利到頂時本益比反而最低，看起來便宜常是陷阱。`; }
  }
  // 完整的公司介紹：打開分頁才讀
  async function openCo() {
    const [o, T, by] = await Promise.all([profile(code, usd), know('tags').catch(() => null), all().catch(() => ({}))]), { fillAbout } = await import('./company.js'); if (!gone) await fillAbout($('#ab', box), { code, usd, s, by, o, T, index: m.index?.close, today: s.asOf });
  }
  // 還沒買這一檔，但手上已經有做同一種生意的：先說清楚，買了等於同一個賭注加大
  async function drawKin(by) {
    const el = $('#kn0', box); if (!el || !tags || usd || etf) return; by ??= await all().catch(() => ({})); const held = own() ? [] : mine.calc().hold.map(h => ({ id: h.id, name: '' })), k = same(code, held, tags)[0];
    el.innerHTML = k ? `<div class="alert serious" style="margin-top:12px"><b class="serious">先想一下</b><span><b>你已經有${k.ids.slice(0, 3).map(x => esc(by[x]?.name || x)).join('、')}${k.ids.length > 3 ? `等 ${k.ids.length} 檔` : ''}，也是做「${esc(k.name)}」的。</b>　同一種生意會一起跌，再買這檔不會分散風險，只會把同一個賭注加大。</span></div>` : blind(code, held, tags) ? '<p class="info" style="margin-top:12px">這家公司還沒整理簡介，沒辦法比對你手上有沒有做同一種生意的。買之前先自己看一下，免得重複押在同一種生意上。</p>' : '';
  }

  // ── ETF：追蹤什麼、規模多大、和同類比 ──
  async function drawEtf() {
    const E = await load('etf').catch(() => null), r = E?.rows.find(x => x.id === code), el = $('#ef', box); if (gone || !r || !el) return; const g = E.groups.find(x => x.g === r.g), G = GROUPS[r.g], rank = r.hot ? E.rows.filter(x => x.hot > r.hot).length + 1 : 0, v = (x, d = 1) => x == null ? '—' : pc(x, d), y = r.r5 != null && g.r5 != null ? ['5', r.r5, g.r5] : r.r3 != null && g.r3 != null ? ['3', r.r3, g.r3] : r.r1 != null && g.r1 != null ? ['1', r.r1, g.r1] : null, gap = y ? y[1] - y[2] : 0;
    el.innerHTML = `<h3>這是${G[0]} ETF</h3>${AVOID.has(r.g) ? `<p class="serious" style="margin-top:6px">不適合長抱${s.desc ? `。${esc(s.desc)}` : ''}</p>` : `<p style="margin-top:6px">${s.desc ? `${esc(s.desc)}。` : ''}${G[1]}</p>`}${y ? `<p style="margin-top:8px"><b>過去 ${y[0]} 年${y[0] === '1' ? '' : '平均每年'} ${pc(y[1])}，${Math.abs(gap) < 1 ? '和同類差不多' : `比同類${gap > 0 ? '好' : '差'} ${n(Math.abs(gap), 1)} 個百分點`}。</b></p>` : ''}
    <table class="fit" style="margin-top:8px"><thead><tr><th>配息再投入</th><th>這檔</th><th>同類中間值</th></tr></thead><tbody>${[['近 1 年', r.r1, g.r1], ['3 年，平均每年', r.r3, g.r3], ['5 年，平均每年', r.r5, g.r5], [r.full ? '5 年內最深跌' : '上市後最深跌', r.dd, g.dd]].filter(x => x[1] != null).map(([t, a, b]) => `<tr><td>${t}</td><td><b>${v(a)}</b></td><td>${v(b)}</td></tr>`).join('')}</tbody></table>
    ${rowsTable([...(r.ix ? [['追蹤的指數', esc(r.ix)]] : []), ...(r.sz != null ? [['市價估算', `${r.sz >= 1e4 ? n(r.sz / 1e4, 2) + ' 兆' : n(r.sz, r.sz < 10 ? 1 : 0) + ' 億'}元${r.priceDay ? '<br><small>收盤日 ' + esc(r.priceDay) + '</small>' : '<br><small>收盤日未提供</small>'}${r.sz < 2 ? '<br><small class="serious">太小，可能被清算下市</small>' : ''}`]] : []), ...(rank ? [['定期定額', `${n(r.hot / 1e4, 1)} 萬戶<br><small>全部 ETF 第 ${rank} 名</small>`]] : []), ['一年配息', r.n ? `${r.n} 次，合計 ${n(r.yd, 1)}%` : r.monthly?.dividends?.length ? '年度紀錄待核，已公布配息見月報' : '近一年未查得紀錄'], ['上市日', (r.on || '').replaceAll('-', '/')]])}<p class="row" style="margin-top:12px;gap:8px"><a class="btn" href="#etf/${r.g}">看同類的 ETF</a><a class="btn" href="#vs/${code}${code === '0050' ? ',0056' : ',0050'}">和 ${code === '0050' ? '0056' : '0050'} 比</a></p>`; el.hidden = false;
  }

  // ── K 線：打開分頁才載入 ──
  const refMap = ix ? new Map(ix.bars.map(b => [b[0], b[4]])) : null; let carry = null, chart = null; const ref = refMap ? K.bars.map(b => carry = refMap.get(b[0]) ?? carry) : null;
  const marks = () => { const p = mine.memo(code), h = own(); return [...(L && !p.stop ? [{ p: L.stop, color: '--crit', title: '建議停損' }] : []), ...(h && settings().veil !== '1' ? [{ p: h.cost, color: '--c0', title: '成本' }] : []), ...(p.stop ? [{ p: p.stop, color: '--crit', title: '我的停損' }] : []), ...(p.target ? [{ p: p.target, color: '--good', title: '我的目標' }] : []), ...alarms.all().filter(x => x.id === code && ['up', 'dn'].includes(x.op)).map(x => ({ p: x.p, color: '--warn', title: '提醒' }))]; };
  const refresh = () => { drawTop(); drawKin(); drawMy(); chart?.update({ lines: marks() }); }, addAlarm = p => { if (!(p > 0)) return toast('請填大於 0 的數字'); const x = { id: code, op: p >= close ? 'up' : 'dn', p, at: s.asOf }; toast(alarms.add(x) || `已加入提醒：${s.name}${alarms.say(x)}`); refresh(); };
  // 圖上的風險框：帶去算股數，或寫成計畫
  const lineRow = { line: K, asOf: last[0] };
  const trend = (shape, { unit, adj, log }) => {
    const warning = alarms.lineWarning(code, shape.id, K, shape);
    if (warning) return [{ label: warning }];
    const options = lineAlarms(code, shape, K, { unit, adj, log, close });
    const shown = { shape, alerts: alarms.all() };
    return options.map(a => {
      const { edge } = readLine(a), name = { d: '下緣', u: '上緣', l: '' }[edge];
      const locked = alarms.lineWarning(code, shape.id, K, shape, a);
      if (locked) return { label: name + locked };
      const direction = a.op === 'lineDn' ? '跌破' : '突破', price = linePrice(a, lineRow);
      return {
        label: `${name}${direction}時提醒我 ${n(price, 2)}`,
        run() {
          const why = alarms.add(a, K, shown);
          if (why) return why;
          toast(`已加入提醒：${s.name}${alarms.say(a, lineRow)}`);
          refresh();
        },
      };
    });
  };
  // 單筆刪除、清除全部、復原畫線共用一個入口。還原備份或雲端同步不彈出視窗。
  const unwatch = store.on((key, before, after) => {
    if (key !== 'ink.' + id || !Array.isArray(before) || !Array.isArray(after)) return;
    const removed = alarms.unlinked(code, before, after);
    if (!removed.length) return;
    modal('要一起刪除提醒嗎？', `<p>已刪除畫線。這 ${removed.length} 個提醒仍會依設定時的兩個點計算。</p>
      <ul>${removed.map(x => `<li>${esc(alarms.say(x, lineRow))}</li>`).join('')}</ul>
      <p class="row" style="margin-top:12px"><button class="main" value="keep">保留提醒</button><button value="remove">一起刪除</button></p>`,
    (_, button) => {
      if (button?.value !== 'remove') return;
      const error = alarms.removeLines(removed);
      if (error) return error;
      if (!gone) refresh();
      toast('已刪除畫線的提醒');
    });
  });

  const planOn = (k, { entry, stop, target }) => { if (k === 'size') { store.set('calc', { ...store.get('calc', {}), id: code, name: s.name, entry, stop }); location.hash = '#risk'; } else planForm(code, s.name, { price: close, set: stop, goal: target }, refresh); };
  const lag = d => { const k = d ? Math.round((Date.parse(s.asOf) - Date.parse(d)) / 864e5) : 0; return k > 10 ? `法人資料停在 ${d.replaceAll('-', '/')}，已經很久沒有更新，先不要參考。` : k > 0 ? `法人資料到 ${md(d)}，比股價慢 ${k} 天。` : ''; };
  const note = (t = '') => { $('#kn', box).innerHTML = `K 線從 ${K.bars[0][0].slice(0, 7).replace('-', '/')} 開始${usd ? '' : '，預設還原權息<span class="pro">，可以用圖上方的「還原權息」關掉</span>'}。${usd ? '' : s.off ? '股價和成交量都是官方逐日成交。' : '這檔的歷史還沒換成官方資料：近一年很接近，三年前的價格可能有誤差。'}${K.sp.length ? `${K.sp.at(-1)[0].replaceAll('-', '/')} ${K.sp.at(-1)[1] < 1 ? '分割' : '減資'}過，之前的價格已換算成現在的股數。` : ''}${esc(t)}`; };
  async function openK() {
    const [{ kchart }, { signals }] = await Promise.all([import('../kchart.js'), import('./lab.js')]); if (gone) return; const el = $('#k', box); el.replaceChildren();
    chart = kchart(el, { key: id, kind, title: `${s.name} ${code}`, bars: usd ? K.bars : K.bars.map(b => [...b.slice(0, 5), b[5] / 1000]), factor: K.factor, sp: K.sp, chip, big: K.big, ref, dp: 2, volName: '成交量', volUnit: usd ? ' 股' : ' 張', units: usd ? { vol: ' 股' } : { vol: ' 張', flow: ' 張', m: ' 張', sh: ' 張' }, lines: marks(), nav, onAlert: addAlarm, trend, other: lineOf, onPlan: planOn, on: s.on, grades: full && LAB ? Object.fromEntries(LAB.rules.map(r => [r.id, r.grade])) : null, defaults: chipOK ? ['vol', 'f', 't'] : ['vol', 'kd', 'macd'] });
    signals($('#sg', box), { bars: K.bars, factor: K.factor, kind, on: s.on, lab: full ? LAB : null, light: usd ? null : m.light, play: o => { chart.update(o); el.scrollIntoView({ block: 'start' }); } });
  }

  // ── 籌碼：追蹤名單內的已備好；其他股票由瀏覽器直接向 FinMind 查 ──
  let asked = false, pick = 'f', row = null;
  function drawInst() { const e = $('#ib', box); if (!e) return; const N = K.bars.length, v = chip[pick], r = v ? v.map((x, i) => [K.bars[N - v.length + i]?.[0], x]).filter(x => x[0] && x[1] != null).slice(-40) : [], d = document.createElement('div'); d.id = 'ib'; e.replaceWith(d); if (r.length) bars(d, r, { unit: '張', label: '法人每日買賣超長條圖' }); else d.innerHTML = '<p class="mute">沒有資料。</p>'; }
  // 法人推算成本：近 60 天買超那幾天的均價，照買超張數加權。是估算，不是法人真正的成本
  function costNote() {
    const N = K.bars.length, B = adjust(K.bars, K.factor), L = [['f', '外資'], ['t', '投信']].map(([k, t]) => { const v = chip[k]; if (!v) return null; const p = costLine(B, B.map((_, i) => v[v.length - N + i] ?? null)).at(-1); return p ? [t, p] : null; }).filter(Boolean); if (!L.length) return '';
    return `<p style="margin-top:10px">${L.map(([t, p]) => `${t}近 60 天買超的均價約 <b class="num">${px(p)}</b>，現在${close >= p ? '高' : '低'} ${n(Math.abs(close / p - 1) * 100, 1)}%`).join('；')}。<small>用買超那幾天的均價推算，K 線圖的「指標」可以把這條線畫出來。</small></p>`;
  }
  function drawChip(msg = '') {
    const el = $('#cp0', box), t = chipTable(chip, K.bars), B = K.big?.at(-1), B0 = K.big?.at(-2), g = s.margin, mg = marginSnapshot(chip.m, K.bars, g), c = t && LAB?.chips?.[t.lv]?.d20, S = v => `<span class="num ${cls(v)}">${v > 0 ? '+' : ''}${n(v)}</span>`;
    const usage = marginUsage(g);
    const rows = holderRows(B, B0);
    if (mg) rows.push(['融資餘額', `${n(mg.value)} 張${mg.date ? '<br><small>' + esc(mg.date) + '</small>' : '<br><small>沒有可核對的日期</small>'}${mg.change == null ? '' : `<br><small>近 20 日 ${mg.change >= 0 ? '+' : ''}${n(mg.change)} 張</small>`}`]);
    if (usage != null) rows.push(['融資使用率', `${usage}<br><small>按融資餘額與限額計算${g.asOf ? '，' + esc(g.asOf) : '，原表未附日期'}</small>`]);
    el.innerHTML = `<section class="card">${t ? `${say(`近 5 天外資加投信${t.net >= 0 ? '買超' : '賣超'} ${n(Math.abs(t.net))} 張${t.pct == null ? '' : `，占成交量 ${n(Math.abs(t.pct), 1)}%：<span class="${cls(t.lv)}">${CHIP[t.lv]}</span>`}`)}<table class="fit"><thead><tr><th>單位：張</th><th>最近一天</th><th>近 5 天</th><th>近 20 天</th></tr></thead><tbody>${t.rows.map(r => `<tr><td>${tm(r.name)}${Math.abs(r.run) > 1 ? `<br><small>連${r.run > 0 ? '買' : '賣'} ${Math.abs(r.run)} 天</small>` : ''}</td><td>${S(r.d1)}</td><td>${S(r.d5)}</td><td>${S(r.d20)}</td></tr>`).join('')}</tbody></table>${lag(t.d) ? `<p class="serious" style="margin-top:8px">${lag(t.d)}</p>` : ''}${how(`把近 5 天外資和投信的買賣超加起來，除以同一段時間的成交量：10% 以上是大買、3% 以上是小買，賣超也一樣分兩級。${c ? `全市場從 ${LAB.chips[t.lv].from.slice(0, 7).replace('-', '/')} 起回測，出現「${CHIP[t.lv]}」後抱一個月平均 ${pc(c[0])}，平常是 ${pc(c[1])}，${{ good: '略好一點', bad: '比較差', none: '看不出差別' }[c[5]]}。` : ''}法人買不代表會漲，只當參考。`)}` : `<p>${msg || (PACK ? '這份快照沒有收這檔的法人資料，完整版才看得到。' : '這檔沒有法人買賣資料。')}</p>`}</section>
    ${!usd && !etf ? crowdCard(row || {}, costNote()) : ''}
    ${t ? `<div class="pro"><h2>每天買賣超</h2><div class="card"><div class="chips sm" id="iw" role="group" aria-label="哪一種法人">${t.rows.map(r => `<button type="button" data-k="${r.k}" aria-pressed="${r.k === pick}">${r.name}</button>`).join('')}</div><div id="ib" style="margin-top:10px"></div><small>近 40 天，單位：張。想和股價一起看，到「K 線」分頁的副圖。</small></div></div>` : ''}
    ${rows.length ? `<h2>大戶與融資</h2><div class="card">${rowsTable(rows)}${B ? `<small>大戶持股由集保每週公布，資料日 ${esc(B[0])}。超過 400 張的統計包含超過 1,000 張的股東。${K.big.length < 8 ? `本站從 ${md(K.big[0][0])} 開始累積，滿 8 週之後會在 K 線下面畫成走勢線。` : ''}</small>` : ''}</div>` : ''}${full ? directorNotes(s) : ''}${t ? easyNote('每天買賣超的圖') : ''}`; drawInst();
  }
  async function needChip() {
    if (asked || !chipOK || PACK || chip.f?.length >= 60 || !settings().fm) return; asked = true; const wait = '正在向 FinMind 查這檔的法人資料…'; note(wait); if (!chip.f) drawChip(wait);
    try { const r = await chipLive(code, K.bars, s.asOf, K.sp); if (gone) return; if (r) { chip = r; const t = chipTable(r, K.bars); if (t?.lv != null) big ??= { lv: t.lv, pct: t.pct }; chart?.update({ chip: r, panels: ['vol', 'f', 't'] }); const e = $('.fc[data-to=chip]', box); if (e) e.outerHTML = chipFacet(); drawJudge(); } note(lag(r?.last)); drawChip(); }
    catch { if (!gone) { const t = '這次查不到法人資料，可能是 FinMind 的免費次數用完了，一小時後再試。'; note(t); drawChip(t); } }
  }

  // ── 基本面 ──
  function openFund() {
    const dv = $('#dv', box), fd = $('#fd', box); if (dv) divTable(dv, s.div); if (!fd) return; const ev = moves(K.sp, s.div), lack = !s.histOk && s.fin.length < 4, live = lack && settings().fm && !PACK, tip = t => `${f.eps != null && f.epsYear ? `<p>${f.epsYear} 年前 ${f.epsQ} 季每股${f.eps >= 0 ? '賺' : '賠'} <b class="num">${n(Math.abs(f.eps), 2)}</b> 元${f.epsTTM > 0 ? `，近四季合計約 <b class="num">${n(f.epsTTM, 2)}</b> 元` : ''}。</p>` : ''}<p class="mute" style="margin-bottom:12px">${t}</p>`;
    fundCharts(fd, s, ev, lack ? tip(live ? '正在向 FinMind 查多年的營收和財報…' : PACK ? '這份快照還沒有這檔多年的財報，完整版會每天自動補。' : '多年的營收和財報還在補：每天自動補一批，通常幾天內會補到。') : '');
    const more = live ? finLive(code, s.asOf) : null, yet = () => !gone, cyc = () => told.then(() => { const e = $('#cy', box); return !!e && !e.hidden; }); // 簡介讀完，才知道是不是循環股
    drawValue($('#rv', box), { id: code, asOf: s.asOf, bars: K.bars, sp: K.sp, cyc }, yet); drawCash($('#cf', box), { id: code, asOf: s.asOf, industry: s.industry, fin: async () => s.histOk ? s.fin : (await (more || finLive(code, s.asOf)))?.fin }, yet);
    if (live) more.then(r => { if (gone) return; if (r?.rev?.length) fundCharts(fd, { rev: r.rev, company: s.company, fund: s.fund, fin: epsNow(r.fin, ev, s.cap / close) }, ev); else throw new Error(); }).catch(() => { if (!gone) fundCharts(fd, s, ev, tip('這次查不到多年的財報，可能是 FinMind 的免費次數用完了，一小時後再試。')); });
  }

  const usMarket = U?.mk?.spx && Number.isFinite(U.mk.spx.gap) ? { asOf: U.mk.spx.d, text: usWord(U.mk) } : null;
  bindAsk(box, usd ? { ...s, usMarket } : s, m, close, b => noteForm('note', { id: code, t: `Claude 分析 ${s.name}`.slice(0, 40), b }, null, refresh));

  // ── 我的：持股、計畫、提醒、筆記 ──
  let shownAlerts;
  function drawMy() {
    shownAlerts = alarms.all();
    const { h, cuts: [cut] } = mine.own(code, K, s.asOf), p = mine.memo(code), N = mine.notes('note').filter(x => x.id === code), S = mine.notes('plan').find(x => x.i === p.s), X = mine.tx().filter(t => t.id === code && !t.x).sort((x, y) => x.d < y.d ? 1 : -1), v = h && value([h], { [code]: { c: close, chg } }, { fees: mine.fees(), asOf: s.asOf || last[0] })[0], A = shownAlerts.map((x, i) => [x, i]).filter(x => x[0].id === code);
    $('#my', box).innerHTML = `<section class="card"><h3>我的持股</h3>${h ? `${say(`${amt(n(h.shares))} 股，現在 <span class="${cls(v.pnl)}">${pc(v.pnlPct)}</span>`)}<p class="mute">平均成本 ${amt(px(h.cost))}，損益 ${amt(`${v.pnl > 0 ? '+' : ''}${n(v.pnl)}`)} ${usd ? '美元' : '元'}，已扣掉手續費和稅。</p>${cut ? `<p class="serious">這檔在 ${cut.d.replaceAll('-', '/')} ${cut.q > 1 ? '分割' : '減資'}過，你的紀錄還是之前的股數，這裡先照新的股數算。<a href="#hold">到我的持股補記</a></p>` : ''}` : '<p class="mute" style="margin-top:6px">還沒有紀錄。買了之後記一筆，這裡會幫你算損益，也會提醒你什麼時候該走。</p>'}${X.length ? `<ul class="evs">${X.slice(0, 5).map(t => `<li>${md(t.d)} ${TYPES[t.t]} <span class="num">${amt(n(t.q))}${['stk', 'split'].includes(t.t) ? '' : ` 股 @ ${amt(px(t.p))}`}</span></li>`).join('')}</ul>` : ''}<p class="row" style="margin-top:12px;gap:8px"><button data-m="rec">記一筆</button>${h ? '<button data-m="sell">記賣出</button>' : ''}${h ? '<a class="btn" href="#hold">看持股健檢</a>' : ''}${usd ? '' : `<a class="btn" href="#paper/${code}">用假錢試買</a>`}</p></section>
    <section class="card"><h3>我的計畫</h3>${p.stop || p.target || S || p.why ? `<p style="margin-top:6px">${[p.stop ? `停損 <b>${px(p.stop)}</b>${p.stop < close ? `，再跌 ${n((1 - p.stop / close) * 100, 1)}% 就到` : '，已跌破'}` : '還沒有停損價', p.target ? `目標 <b>${px(p.target)}</b>` : '', S ? `策略：${esc(S.t)}` : ''].filter(Boolean).join('；')}</p>${p.why ? `<p class="why">${esc(p.why)}</p>` : ''}` : '<p class="mute" style="margin-top:6px">買之前先寫好跌到多少要賣、為什麼買，跌的時候才不會慌。</p>'}<p style="margin-top:12px"><button data-m="plan">${p.stop || p.why ? '改計畫' : '寫計畫'}</button></p></section>
    <section class="card"><h3>提醒</h3>${A.length ? `<div class="chips" style="margin-top:10px">${A.map(([x, i]) => `<button type="button" data-ad="${i}" style="white-space:normal;overflow-wrap:anywhere" aria-label="刪除提醒 ${esc(alarms.say(x, lineRow))}">${esc(alarms.say(x, lineRow))} ✕</button>`).join('')}</div>` : '<p class="mute" style="margin-top:6px">到價、漲跌太多、爆量或跌破均線時提醒你。</p>'}<p style="margin-top:12px"><button data-m="bell">加提醒</button></p></section>
    <section class="card"><h3>筆記</h3>${N.slice(0, 5).map(x => `<div class="why"><b>${esc(x.t)}</b> <small>${esc(x.d)}</small><p class="pre" style="margin:0">${esc(x.b)}</p></div>`).join('') || '<p class="mute" style="margin-top:6px">寫下你對這檔的看法，之後每次打開都看得到。</p>'}<p style="margin-top:12px"><button data-m="note">寫筆記</button></p></section>`;
  }

  // ── 按鈕與分頁 ──
  const wl = $('#wl', box); let shown;
  const wt = () => {
    const W = lists.all(), on = W.g.some(g => g.ids.includes(code)); shown = W;
    wl.textContent = on ? '★ 自選' : '☆ 自選'; wl.setAttribute('aria-pressed', on); wl.setAttribute('aria-label', on ? '已在自選，按一下移除' : '加入自選');
  };
  wt(); wl.onclick = () => { toast(...lists.star(code, wt, shown)); wt(); };
  const act2 = { rec: () => record({ id: code, p: close }, refresh), sell: () => record({ t: 'sell', id: code, p: close, q: own()?.shares || '' }, refresh), plan: () => planForm(code, s.name, { price: close, stop: L?.stop }, refresh), bell: () => bellForm(code, s.name, close, s.asOf, refresh), note: () => noteForm('note', { id: code }, null, refresh) };
  if (full) $('#cmp', box).onclick = async () => { const by = await all(), l = peers(by[code], Object.values(by)); location.hash = '#vs/' + [code, ...l].join(','); };
  $('#rec', box).onclick = act2.rec; $('#bell', box).onclick = act2.bell; $$('[data-n]', box).forEach(b => b.onclick = () => nav(+b.dataset.n));
  if (usd) bindEconomy(box, s, m.demo);
  function openShort() {
    const e = $('#sh', box), fold = $('#short-history', box);
    if (!e) return;
    const draw = () => drawShort(e, { id: code, asOf: s.asOf, bars: K.bars, sp: K.sp, cap: s.cap }, () => !gone);
    if (!fold || fold.open) { draw(); return; }
    // 原生 toggle 可能等到下一次畫面更新才送出。第一次展開就先顯示設定提示或讀取狀態。
    const observer = new MutationObserver(() => {
      if (!gone && !fold.open) return;
      observer.disconnect();
      if (!gone) draw();
    });
    observer.observe(fold, { attributes: true, attributeFilter: ['open'] });
  }
  const open = { k: () => { note(chipOK ? lag(s.instDate) : ''); openK(); needChip(); }, chip: () => { drawChip(); all().then(a => { row = a[code]; if (row && !gone) drawChip(); }, () => {}); needChip(); openShort(); }, fund: openFund, co: () => openCo().catch(e => { if (!gone) $('#ab', box).innerHTML = `<p class="card">這次讀不到公司介紹：${esc(e.message)}。重新整理再試一次。</p>`; }), news: () => { off = stockNews($('#nw', box), { code, co: s.news, hl: s.hl || [] }); }, my: drawMy }; let off = null;
  drawTop(); drawJudge(); const told = drawCo().catch(() => { /* 讀不到就留著原本的一句話 */ }); if (etf) drawEtf(); mini($('#mk', box), adjust(K.bars, K.factor), { h: 190, count: 80, label: `${s.name}近四個月的 K 線，點一下看大張`, lines: L ? [{ p: mine.memo(code).stop || L.stop, text: `${mine.memo(code).stop ? '停損' : '建議停損'} ${dp(mine.memo(code).stop || L.stop)}` }] : [] });
  if (full) drawWorth($('#wo', box), { id: code, asOf: s.asOf, bars: K.bars, sp: K.sp, fin: s.fin, close, dp, pe: f.pe, cyc: () => told.then(() => { const e = $('#cy', box); return !!e && !e.hidden; }) }, () => !gone);
  // 當天從開盤到收盤的走勢；官方資料還沒到之前，登入的人看得到今天的（慢約 20 分鐘）
  const today = (day, when) => { if (!day || gone) return; const c = day.p.findLast(v => v != null); $('#dc', box).hidden = false; $('#dd', box).textContent = when ? !usd && when >= '13:30' ? '今天走勢' : `今天走勢（到${usd ? '台灣時間' : ''} ${when}）` : `${md(day.d)} 當天走勢`; $('#dn', box).innerHTML = delta((c / day.pv - 1) * 100); dayline($('#dl', box), day, { h: 150, label: `${s.name}當天走勢` }); };
  today(K.day); const unfollow = follow(usd ? s.asOf || last[0] : m.asOf, T => {
    const d = T.of(code), c = d?.p.findLast(v => v != null); if (!c || gone) return; today(d, T.when); const g = (c / d.pv - 1) * 100;
    $('#pn', box).innerHTML = `<span class="price num ${cls(g)}">${dp(c)}</span><br>${delta(g)} <small>${usd ? `台灣時間 ${T.when}</small><br><small>美股開盤中的報價` : T.when >= '13:30' ? '今天收盤' : `今天 ${T.when}</small><br><small>報價慢約 20 分鐘`}</small><br><small>${md(s.asOf || last[0])} 收盤 ${dp(close)}</small>`;
    { const e = $('#pn .price', box); if (was && was !== c) e.classList.add(c > was ? 'fu' : 'fd'); was = c; } if (usd) return;
    // 報價格子換成今天的。開盤價快照裡沒有，不猜
    live(m.asOf).then(B => { const r = B?.rows[code], q = $('#qt', box); if (!r || !q || gone) return; const put = (k, v, name) => { const e = [...q.children].find(x => x.dataset.q === k); if (!e) return; blink(e.lastElementChild, v); if (name) e.firstElementChild.textContent = name; }; q.setAttribute('aria-label', B.word); put('開盤', '—'); put('昨收', dp(d.pv)); put('最高', r[4] > 0 ? dp(r[4]) : '—'); put('最低', r[5] > 0 ? dp(r[5]) : '—'); put('成交量', `${n(r[2], r[2] < 10 ? 2 : 0)} 億`, '成交金額'); });
  }, usd ? usNow : ticks); let was = 0;
  const show = tabs(box, start, (k, first) => { tab = k; if (first) open[k]?.(); history.replaceState(history.state, '', go(code) + (k === 'top' ? '' : '/' + k)); });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-to],[data-m],[data-ad],[data-k],#calc'); if (!b) return; const d = b.dataset;
    if (d.to) { show(d.to); $('#tb-' + d.to, box)?.focus({ preventScroll: true }); } else if (d.m) act2[d.m](); else if (d.ad) { toast(...alarms.del(shownAlerts[d.ad], () => { if (box.isConnected) refresh(); })); refresh(); } else if (d.k && b.closest('#iw')) { pick = d.k; press(b.parentNode, b); drawInst(); }
    else if (b.id === 'calc') { store.set('calc', { ...store.get('calc', {}), id: code, name: s.name, entry: +close.toFixed(2), stop: +L.stop.toFixed(2) }); location.hash = '#risk'; }
  });
  // 有富果金鑰才有即時區塊
  let unlive = null; const lv = $('#lv', box); if (lv && !PACK) import('../live.js').then(async M => { if (await M.ready() && !gone) unlive = M.liveStock(lv, { code, name: s.name, own }); }).catch(() => {});
  return () => { gone = true; unfollow(); unwatch(); unlive?.(); off?.(); chart?.destroy(); };
}
