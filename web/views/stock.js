// 個股頁：能不能買、K 線、籌碼、基本面、風險
import { $, $$, esc, load, loadK, all, n, px, pc, delta, store, settings, act, copy, toast, cls, md, go, fileOf, lists, alarms, trail, chipLive, finLive, newsLive, press, refit, PACK } from '../util.js';
import { kchart } from '../kchart.js';
import { bars, bars as bars_ } from '../charts.js';
import { probs, warnBox, checks, scores, rowsTable, jumpBar, jump, modeSwitch, easyNote } from './parts.js';
import { isCyclic } from '../core/stock.js';
import { missing } from '../core/ledger.js';
import { epsNow, moves } from '../core/kbars.js';
import { mine } from '../book.js';
import { line, day } from './cal.js';
import { txForm, planForm, noteForm } from './forms.js';
import { askBox } from '../ai.js';

const prompt = (s, m) => { const f = s.fund, a = s.a; return `台股 ${s.name}（${s.id}）是做什麼的？請包括公司的業務、近幾年的營收與獲利狀況、未來的發展，以及公司最大的護城河是什麼。
如果近期有重大新聞或重要合作也一併告訴我。
最後，以現在股價 ${px(a.close)} 元，請告訴我你的看法。

以下是我手上的資料（${s.asOf}），請以此為準並指出和你查到的不一致之處：
- 產業：${s.industry || '未提供'}；族群：${s.themes.map(t => t.name).join('、') || '無'}
- 本益比 ${f.pe ?? '無（虧損或無資料）'}、股價淨值比 ${f.pb ?? '無'}、殖利率 ${f.yield ?? '無'}%、近四季 EPS 約 ${f.epsTTM ?? '無'}
- 毛利率 ${pc(f.gm)}、營業利益率 ${pc(f.om)}、負債比 ${pc(f.debt, 0)}
- ${f.ym || ''} 月營收年增 ${pc(f.revYoY)}、今年累計年增 ${pc(f.revCumYoY)}
- 今年累計營業利益 ${f.opIncome == null ? '無' : n(f.opIncome / 1e8, 1) + ' 億'}、稅後淨利 ${f.netIncome == null ? '無' : n(f.netIncome / 1e8, 1) + ' 億'}
- 近 20 日漲跌 ${pc(a.r20)}、距月線 ${pc(a.d20)}、距季線 ${pc(a.d60)}、RSI ${n(a.rsi)}
${a.reasons.chip.map(r => '- ' + r[1]).join('\n')}${s.warn.length ? '\n' + s.warn.map(w => `- 注意：${w[1]}，${w[2]}`).join('\n') : ''}
- 大盤燈號：${m.light.name}（${m.light.title}）

請特別檢查兩件事：1. 本益比是否過高、是否處在景氣循環高點；2. 公司是否還在轉型、沒有營收或仍在虧損。
請分開寫「事實」和「你的推論」，並列出會讓你看錯的理由。`; };

const ym = v => `${Math.floor(v / 100)}/${String(v % 100).padStart(2, '0')}`, yq = v => `${Math.floor(v / 10)} Q${v % 10}`;

// 月營收與單季獲利的歷史圖
function fundCharts(el, s, ev) {
  const rev = s.rev.map((r, i, a) => { const p = a.find(x => x[0] === r[0] - 100)?.[1]; return [r[0], r[1], p > 0 ? (r[1] / p - 1) * 100 : null]; }).slice(-36), fin = s.fin.slice(-16), cut = fin.length && ev.some(e => +e[0].slice(0, 4) * 10 + Math.ceil(+e[0].slice(5, 7) / 3) > fin[0][0]);
  el.innerHTML = `${rev.length > 3 ? `<h3>每月營收（億元）</h3><div class="row"><small>紅色是比去年同月多，綠色是比去年同月少，灰色是沒有去年可以比</small></div><div data-c="rev"></div>` : ''}${fin.length > 1 ? `<h3 style="margin-top:14px">單季每股盈餘（元）</h3>${cut ? '<small>這檔分割、減資或大量配股過，以前的每股盈餘已換算成現在的股數，會和當時公布的不同。</small>' : ''}<div data-c="eps"></div><details><summary>看每一季的數字（金額是億元）</summary><div class="scroll"><table class="fit"><thead><tr><th>季</th><th>每股</th><th>營收</th><th>淨利</th><th>毛利率</th><th>營益率</th></tr></thead><tbody>${[...fin].reverse().map(r => `<tr><td>${yq(r[0])}</td><td class="num ${cls(r[5])}">${n(r[5], 2)}</td><td class="num">${n(r[1], r[1] >= 100 ? 0 : 1)}</td><td class="num ${cls(r[4])}">${n(r[4], Math.abs(r[4]) >= 100 ? 0 : 1)}</td><td class="num">${r[1] && r[2] != null ? n(r[2] / r[1] * 100, 1) + '%' : '—'}</td><td class="num">${r[1] && r[3] != null ? n(r[3] / r[1] * 100, 1) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div></details>` : ''}${rev.length <= 3 && fin.length <= 1 ? '<p class="mute">這檔還沒有多年的財報歷史。</p>' : ''}`;
  const a = $('[data-c=rev]', el), b = $('[data-c=eps]', el);
  if (a) bars(a, rev, { h: 170, label: '每月營收長條圖', x: r => ym(r[0]), color: r => r[2] == null ? '#777' : r[2] >= 0 ? 'var(--up)' : 'var(--dn)', tip: r => `<b>${n(r[1], 1)} 億</b>　${ym(r[0])}　年增 ${pc(r[2])}` });
  if (b) bars(b, fin.map(r => [r[0], r[5], r]), { h: 150, label: '單季每股盈餘長條圖', x: r => yq(r[0]), tip: r => `<b>${n(r[1], 2)} 元</b>　${yq(r[0])}　淨利 ${n(r[2][4], 1)} 億` });
}

// 歷年配息：每年合計（分割過的換算成現在的每股金額）、用除息前一天股價算的殖利率、除息日
function divTable(el, div) {
  const by = {}; for (const [d, c, k, yd, now = 1] of div) { const o = by[d.slice(0, 4)] ??= { c: 0, raw: 0, k: 0, yd: 0, l: [] }; o.c += c * now; o.raw += c; o.k += k; o.yd += yd || 0; o.l.push(d); }
  const Y = Object.entries(by).map(([y, o]) => ({ y, ...o })), cut = Y.some(r => Math.abs(r.c - r.raw) > 0.005), max = Y.reduce((a, r) => r.c > a.c ? r : a, Y[0]), jump = Y.length > 3 && max.c > 2.5 * [...Y].map(r => r.c).sort((a, b) => a - b)[Math.floor(Y.length / 2)];
  el.innerHTML = `<div data-c></div><details><summary>看每一年的數字</summary><div class="scroll"><table><thead><tr><th>年與除息日</th><th>現金合計</th><th>配股</th><th>殖利率</th></tr></thead><tbody>${[...Y].reverse().map(r => `<tr><td>${r.y}<br><small>${r.l.length > 4 ? `一年 ${r.l.length} 次` : r.l.map(md).join('、')}</small></td><td class="num">${r.c ? n(r.c, 2) + ' 元' : '—'}${Math.abs(r.c - r.raw) > 0.005 ? `<br><small>當年公告 ${n(r.raw, 2)}</small>` : ''}</td><td class="num">${r.k ? n(r.k * 10, 2) + ' 元' : '—'}</td><td class="num">${r.yd ? n(r.yd, 1) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div></details><small>${jump ? `${max.y} 年特別多，像是一次性的配息，不要用那一年的數字估計以後。` : ''}殖利率用除息前一天的股價計算。${cut ? '這檔分割或減資過，以前的配息已換算成現在的每股金額。' : ''}金額可能有小誤差，以公司公告為準。</small>`;
  bars_($('[data-c]', el), Y.map(r => [r.y, r.c, r]), { h: 150, label: '歷年現金股利長條圖', x: r => r[0], color: () => '#338ced', tip: r => `<b>${n(r[1], 2)} 元</b>　${r[0]} 年${r[2].yd ? `　殖利率 ${n(r[2].yd, 1)}%` : ''}${r[2].k ? `　配股 ${n(r[2].k * 10, 2)} 元` : ''}` });
}

export default async function (box, id) {
  const usd = id.startsWith('US_'), code = id.replace('US_', ''), [s, K, m, ix, C] = await Promise.all([load('s/' + id).catch(() => null), loadK(id).catch(() => null), load('market'), loadK(usd ? 'IX_SPX' : 'IX_TWII').catch(() => null), load('cal').catch(() => null)]);
  if (!s || !K) { const r = (await all())[code]; box.innerHTML = `<h1>${esc(r?.name || code)}</h1><div class="card" style="margin-top:12px"><p>${r ? `收盤 ${px(r.c)}（${pc(r.chg)}），本益比 ${n(r.pe, 1)}，今年累計營收年增 ${pc(r.rc)}。` : '找不到這檔股票。'}</p><p class="mute">${PACK ? '這個快照只收追蹤名單的股票。完整版才有全市場。' : navigator.onLine ? '這檔目前沒有 K 線資料，可能是剛上市或長期停止交易。' : '目前沒有網路，而且這檔之前沒有開過，所以沒有存檔可以看。'}</p></div>`; return; }
  const a = s.a, f = s.fund, etf = s.etf, L = a?.levels, q = a?.qualify, dp = v => usd || v < 1000 ? n(v, 2) : n(v), last = K.bars.at(-1), prev = K.bars.at(-2), close = a?.close ?? last[4], chg = a?.chg ?? (prev ? (last[4] / prev[4] - 1) * 100 : null); refit({ [code]: { name: s.name, sp: K.sp, c: close } });
  const EV = C ? C.events.filter(e => e[2] === code && e[1] !== 'ex') : [], list = trail.get(), at = list.indexOf(code), nav = at >= 0 && list.length > 1 ? d => { location.replace(go(list[(at + d + list.length) % list.length])); } : null, chipOK = !usd && !etf || K.chip.f, full = !usd && !etf;
  const cap = s.cap == null ? '—' : s.cap >= 1e4 ? n(s.cap / 1e4, 2) + ' 兆' : n(s.cap) + ' 億';
  const quote = [['開盤', dp(last[1])], ['最高', dp(last[2])], ['最低', dp(last[3])], ['昨收', prev ? dp(prev[4]) : '—'], ['成交量', usd ? n(last[5] / 1e6, 1) + ' 百萬股' : n(last[5] / 1000) + ' 張'], ...(full ? [['本益比', f.pe == null ? '虧損／無' : n(f.pe, 1)], ['殖利率', f.yield == null ? '—' : n(f.yield, 2) + '%'], ['市值', cap]] : [])];
  const secs = [...(a ? [['top', '重點']] : []), ['my', '我的計畫'], ['k', 'K 線'], ...(full && q ? [['two', '兩大條件']] : []), ...(chipOK ? [['chip', '籌碼', 'pro']] : []), ...(full ? [['fund', '基本面', 'pro']] : []), ['risk', '風險'], ...(s.div?.length ? [['div', '配息', 'pro']] : []), ...(s.news.length || !usd ? [['news', '新聞']] : [])];
  box.innerHTML = `
  <div class="row between title"><div><h1>${esc(s.name)} <small>${esc(code)}</small></h1><small>${esc([...new Set([s.market, s.industry, ...s.themes.map(t => t.name)])].filter(Boolean).join('・'))}</small></div><div style="text-align:right"><span class="price num ${cls(chg)}">${dp(close)}</span><br>${delta(chg)} <small>${esc(s.asOf)} 收盤</small></div></div>
  <div class="row" style="margin-top:12px;gap:8px"><button id="wl"></button>${L ? '<button id="calc" class="main">算我該買幾股</button>' : ''}<button id="bell" aria-expanded="false" aria-controls="bf">設提醒</button><button id="rec">記到持股</button>${usd ? '' : `<a class="btn" href="https://mis.twse.com.tw/stock/fibest.jsp?stock=${esc(code)}" target="_blank" rel="noopener">盤中即時價（證交所）</a>`}${nav ? `<span class="seg"><button data-n="-1">上一檔</button><button data-n="1">下一檔</button></span>` : ''}</div>
  <form id="bf" class="card" style="margin-top:10px" hidden><div class="fields" style="align-items:end"><label for="bo">什麼情況要提醒<select id="bo"><option value="px">股價到多少</option><option value="pu">單日漲幅達到</option><option value="pd">單日跌幅達到</option><option value="vol">爆量（平常的幾倍）</option>${usd ? '' : '<option value="ma20">跌破月線</option><option value="ma60">跌破季線</option><option value="ma240">跌破年線</option>'}</select></label><label for="bp"><span id="bu">股價（元）</span><input id="bp" type="number" inputmode="decimal" step="any" min="0" value="${+close.toFixed(2)}"></label><button class="main">加入提醒</button></div><div id="bl"></div><small>每天收盤資料更新後檢查，打開網頁就會看到。想收到手機通知，到<a href="#set">設定</a>看做法。</small></form>
  <dl class="quote pro">${quote.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>
  ${usd ? '' : '<section id="lv" class="card" style="margin-top:14px" hidden></section>'}
  ${jumpBar(secs)}
  ${warnBox([...s.warn, ...EV.filter(e => Date.parse(e[0]) - Date.now() < 14 * 864e5 && e[1] !== 'punish').slice(0, 3).map(e => { const x = day(e[0]); return ['info', `${x.when} ${x.date}：${C.kinds[e[1]]}`, e[3]]; })])}
  ${s.desc ? `<p style="margin-top:10px">${esc(s.desc)}</p>` : ''}
  ${a ? `<div class="grid" style="margin-top:14px" data-sec="top"><section class="verdict"><div class="row">${act(a.act)}<small>綜合 ${n(a.score)} 分・風險${esc(a.riskLabel)}（${n(a.risk)}）</small></div><h2 style="margin-top:8px">${esc(a.title)}</h2><p>${esc(a.why)}</p><div class="pro" style="margin-top:14px">${scores(a, [['技術', a.tech], ['籌碼', a.chip], ['基本面', a.basic]])}</div></section>
  <section class="card"><h3>如果要買，先看這四個價位</h3>${rowsTable([['比較合理的買進區', `${dp(L.buyLow)} – ${dp(L.buyHigh)}`], ['以現價買進的停損價', `${dp(L.stop)}（${pc((L.stop / a.close - 1) * 100)}）`], ['已持有的移動停利價', `${dp(L.trail)}${a.close < L.trail ? '（已跌破）' : ''}`], ['賺賠比 2 比 1 的目標', `${dp(L.target)}（${pc((L.target / a.close - 1) * 100)}）`]])}<small>買進區＝月線附近；停損＝現價減 2.5 倍日常震幅（限制在 4% 到 12%）；移動停利＝近 22 日最高價減 3 倍日常震幅，只會往上調，不往下調。</small></section></div>` : `<p class="card" style="margin-top:12px">${esc(s.reason || '')}，先只提供 K 線。</p>`}
  <h2 data-sec="my">我的分析與計畫</h2><div class="card" id="my"></div>
  <h2 data-sec="k">K 線與大戶動向</h2><div class="card kcard" id="k"></div><p class="mute" id="kn" style="margin-top:6px"></p>
  <div class="cols">${etf || usd || !q ? '' : `<section data-sec="two"><h2>你的兩大條件</h2><div class="card"><p><b class="${q.pass ? 'good' : 'serious'}">${q.pass ? '兩大條件都通過' : q.missing ? '有資料缺漏，視為未通過' : '沒有通過'}</b></p><ul class="checks">${q.list.map(c => `<li><span class="${c.ok ? 'good' : 'serious'}">${c.ok ? '✓' : c.ok == null ? '?' : '✕'}</span><span>${esc(c.name)}</span><span>${esc(c.detail)}</span></li>`).join('')}</ul>${isCyclic({ themes: s.themes.map(t => t.id), industry: s.industry, pe: f.pe, revYoY: f.revCumYoY }) ? '<p class="serious" style="margin-top:10px">留意景氣循環：這類股票獲利到頂時本益比反而最低，看起來便宜常是陷阱。</p>' : ''}</div></section>`}
  ${a ? `<section class="pro"><h2>技術面</h2><div class="card">${checks(a.reasons.tech)}</div></section>` : ''}
  ${chipOK ? `<section class="pro" data-sec="chip"><h2>籌碼面</h2><div class="card">${a?.reasons.chip.length ? checks(a.reasons.chip) : ''}<div class="chips" id="iw" style="margin:12px 0"><button data-k="f" aria-pressed="true">外資</button><button data-k="t" aria-pressed="false">投信</button><button data-k="d" aria-pressed="false">自營商</button></div><div id="ib"><p class="mute">讀取法人資料中…</p></div><small>近 40 日每日買賣超張數</small></div></section>` : ''}
  ${etf || usd ? '' : `<section class="pro" data-sec="fund"><h2>基本面</h2><div class="card">${rowsTable([['本益比', n(f.pe, 1)], ['股價淨值比', n(f.pb, 2)], ['股東權益報酬率（推算）', f.roe == null ? '—' : n(f.roe, 1) + '%'], ['殖利率', f.yield == null ? '—' : n(f.yield, 2) + '%'], ['近四季 EPS（推算）', f.epsTTM > 0 ? n(f.epsTTM, 2) : '虧損或無資料'], ['毛利率／營益率', f.gm == null ? '—' : `${n(f.gm, 1)}%／${n(f.om, 1)}%`], ['負債比', f.debt == null ? '—' : n(f.debt) + '%'], ['流動比', f.cur == null ? '—' : n(f.cur) + '%'], ['市值', cap], [`董監事持股${s.dir ? `（${+s.dir.ym.slice(0, -2)}/${s.dir.ym.slice(-2)}）` : ''}`, s.dir == null ? '—' : `${n(s.dir.pct, 1)}%${s.dir.prev == null || Math.abs(s.dir.pct - s.dir.prev) < 0.05 ? '' : `，比上月${s.dir.pct > s.dir.prev ? '多' : '少'} ${n(Math.abs(s.dir.pct - s.dir.prev), 1)}%`}`], ['董監事質押', f.pledge == null ? '—' : n(f.pledge) + '%'], [`月營收${f.ym ? `（${f.ym.slice(0, -2)}/${f.ym.slice(-2)}）` : ''}`, f.rev == null ? '—' : n(f.rev / 1e8, 1) + ' 億'], ['月營收年增', pc(f.revYoY)], ['今年累計營收年增', pc(f.revCumYoY)], [`${f.epsYear ? `${f.epsYear} 年前 ${f.epsQ} 季` : '累計'}稅後淨利`, f.netIncome == null ? '—' : n(f.netIncome / 1e8, 1) + ' 億']])}</div></section><section class="pro"><h2>營收與獲利走勢</h2><div class="card" id="fd"></div></section>`}
  <section data-sec="risk"><h2>接下來的風險與機率</h2><div class="card">${probs(s.fc, '<br><small>用這檔自己的歷史走勢估算，並扣掉它過去的暴漲或暴跌，換成大盤的長期漲幅，避免過度樂觀。突發消息估不到。</small>')}</div></section>
  ${a ? `<section><h2>風險有多大</h2><div class="card">${rowsTable([['平常一天會震', `約 ${n(a.atrPct, 1)}%`], ['一年的波動', `${n(a.vol)}%`], ['近半年從高點最深跌', pc(a.mdd)], ['離季線', pc(a.d60)]])}</div></section>` : ''}
  ${s.div?.length ? '<section class="pro" data-sec="div"><h2>歷年配息</h2><div class="card" id="dv"></div></section>' : ''}
  ${s.exdiv.length ? `<section class="pro"><h2>除權息</h2><div class="card">${rowsTable(s.exdiv.map(e => [e.date, [e.cash ? `現金 ${+e.cash.toFixed(4)} 元` : '', e.stock ? `配股 ${n((e.stock > 5 ? e.stock / 1000 : e.stock) * 10, 2)} 元` : '', e.sub ? `現金增資，每股 ${e.price ? n(e.price, 2) + ' 元' : '價格未公告'}` : ''].filter(Boolean).join('、')]))}</div></section>` : ''}</div>
  ${s.themes.length ? `<h2>所屬族群</h2><div class="links">${s.themes.map(t => `<a href="#t-${esc(t.id)}"><b>${esc(t.name)}</b><small>${esc(t.note)}</small></a>`).join('')}</div>` : ''}
  ${EV.length ? `<h2>接下來的重要日子</h2><div class="days">${EV.slice(0, 6).map(e => { const x = day(e[0]); return `<section class="card"><h3>${x.date}<small>${x.when}</small></h3><ul>${line([e[0], e[1], null, e[3]], C)}</ul></section>`; }).join('')}</div>` : ''}
  ${s.news.length || !usd ? `<h2 data-sec="news">新聞與公告</h2><div class="card">${s.news.length ? `<h3>公司公告（公開資訊觀測站）</h3><ul class="brief">${s.news.map(x => `<li>${esc(x.date || '')} ${esc(x.title)}</li>`).join('')}</ul>` : PACK ? '<p>最近沒有公司公告。想看新聞，可以用下面的 Yahoo 股市連結。</p>' : ''}${usd || PACK ? '' : '<div id="nw"><button>查近 5 天的新聞</button> <small>由你的瀏覽器向 FinMind 查詢，只會送出股票代號</small></div>'}</div>` : ''}
  <section id="ai"></section>
  <h2>想看更深入</h2><div class="card">${usd || etf || !a ? '' : '<p>把下面的指令複製給任何 AI 聊天工具，它會照你習慣的問法分析，並附上這一頁的最新數字。</p><p style="margin:10px 0"><button id="cp" class="main">複製 AI 分析指令</button></p><details><summary>先看看內容</summary><pre id="pt" style="white-space:pre-wrap;font:inherit"></pre></details>'}<div class="row" style="margin-top:10px">${(usd ? [['Yahoo Finance', `https://finance.yahoo.com/quote/${encodeURIComponent(code)}`]] : [['新聞（Yahoo 股市）', `https://tw.stock.yahoo.com/quote/${code}/news`], ['財報（Goodinfo）', `https://goodinfo.tw/tw/StockDetail.asp?STOCK_ID=${code}`], ['公開資訊觀測站', 'https://mops.twse.com.tw/']]).map(([t, h]) => `<a class="btn" href="${esc(h)}" target="_blank" rel="noopener">${t}</a>`).join('')}</div></div>
  ${easyNote('報價、技術、籌碼、基本面和配息的細節')}<p class="row pro" style="margin-top:20px;gap:8px 12px"><span class="mute">覺得資訊太多？</span>${modeSwitch()}</p>`;

  // ── K 線 ──
  const refMap = ix ? new Map(ix.bars.map(b => [b[0], b[4]])) : null; let carry = null; const ref = refMap ? K.bars.map(b => carry = refMap.get(b[0]) ?? carry) : null;
  const own = () => mine.calc().hold.find(h => h.id === code) || null, marks = () => [...(L && !mine.memo(code).stop ? [{ p: L.stop, color: '#dc3c3d', title: '停損' }] : []), ...(own() ? [{ p: own().cost, color: '#bdbdbd', title: '成本' }] : []), ...(mine.memo(code).stop ? [{ p: mine.memo(code).stop, color: '#dc3c3d', title: '我的停損' }] : []), ...(mine.memo(code).target ? [{ p: mine.memo(code).target, color: '#0aac23', title: '我的目標' }] : []), ...alarms.all().filter(x => x.id === code && ['up', 'dn'].includes(x.op)).map(x => ({ p: x.p, color: '#fbb315', title: '提醒' }))];
  const addAlarm = (p, op) => { if (!(p > 0)) return toast('請填大於 0 的數字'); const a = { id: code, op: op || (p >= close ? 'up' : 'dn'), p, at: s.asOf }; toast(alarms.add(a) ? `已加入提醒：${s.name}${alarms.say(a)}` : '瀏覽器不允許儲存'); chart.update({ lines: marks() }); drawBell(); };
  const chart = kchart($('#k', box), { key: id, kind: usd ? 'us' : etf ? 'etf' : 'stock', title: `${s.name} ${code}`, bars: usd ? K.bars : K.bars.map(b => [...b.slice(0, 5), b[5] / 1000]), factor: K.factor, chip: K.chip, big: K.big, ref, dp: 2, volName: '成交量', volUnit: usd ? ' 股' : ' 張', units: usd ? { vol: ' 股' } : { vol: ' 張', flow: ' 張', m: ' 張', sh: ' 張' }, lines: marks(), nav, onAlert: addAlarm, defaults: chipOK ? ['vol', 'f', 't'] : ['vol', 'kd', 'macd'] });
  const note = t => { $('#kn', box).textContent = t; }, from = K.bars[0][0].slice(0, 7).replace('-', '/');
  const chipNote = d => `K 線從 ${from} 開始${usd ? '' : '，價格預設還原權息，可以在「指標」關掉'}。${usd ? '' : s.off ? '股價和成交量都是官方逐日成交。' : '這檔的歷史還沒換成官方資料：近一年很接近，三年前的價格可能有誤差。'}${K.sp.length ? `${K.sp.at(-1)[0].replaceAll('-', '/')} ${K.sp.at(-1)[1] < 1 ? '分割' : '減資'}過，之前的價格已換算成現在的股數。` : ''}${d ? `法人買賣超到 ${d}${d < s.asOf ? '，比股價慢一天' : ''}，單位：張。` : ''}`;

  // ── 籌碼：追蹤名單內的已備好；其他股票由瀏覽器直接向 FinMind 查 ──
  let chip = K.chip; const drawInst = k => { const e = $('#ib', box); if (!e) return; const v = chip[k], N = K.bars.length, r = v ? v.map((x, i) => [K.bars[N - v.length + i][0], x]).filter(x => x[1] != null).slice(-40) : []; const d = document.createElement('div'); d.id = 'ib'; e.replaceWith(d); if (r.length) bars(d, r, { unit: '張', label: '法人每日買賣超長條圖' }); else d.innerHTML = '<p class="mute">這檔沒有法人買賣資料。</p>'; };
  note(chipNote(s.instDate)); drawInst('f'); $$('#iw button', box).forEach(b => b.onclick = () => { press(b.parentNode, b); drawInst(b.dataset.k); });
  const thin = chipOK && (!chip.f || chip.f.length < 60) && !PACK; let gone = false;
  if (thin && settings().fm) { note(chipNote(null) + '正在向 FinMind 查這檔的法人資料…'); chipLive(code, K.bars, s.asOf, K.sp).then(r => { if (gone) return; if (!r) return note(chipNote(s.instDate)); chip = r; chart.update({ chip: r, panels: ['vol', 'f', 't'] }); drawInst($('#iw [aria-pressed=true]', box)?.dataset.k || 'f'); note(chipNote(r.last)); }).catch(() => { if (!gone) note(chipNote(s.instDate) + '這次查不到法人資料，可能是 FinMind 的免費次數用完了，一小時後再試。'); }); }
  const dv = $('#dv', box); if (dv) divTable(dv, s.div);
  const nw = $('#nw button', box); if (nw) nw.onclick = async () => { const e = $('#nw', box); if (!settings().fm) return toast('請先到設定打開 FinMind 查詢'); e.innerHTML = '<p class="mute">查詢中…</p>'; try { const r = await newsLive(code, s.asOf); if (gone) return; e.innerHTML = r?.length ? `<h3 style="margin-top:12px">近 5 天新聞</h3><ul class="news">${r.map(x => `<li><a href="${esc(x.h)}" target="_blank" rel="noopener">${esc(x.t)}</a><small>${esc(x.d)}　${esc(x.s)}</small></li>`).join('')}</ul><small>標題由 FinMind 彙整，內容以原網站為準。新聞常在漲完之後才出現，不要只因為好消息就買。</small>` : '<p class="mute">近 5 天沒有查到這檔的新聞。</p>'; } catch { if (!gone) e.innerHTML = '<p class="mute">這次查不到，可能是 FinMind 的免費次數用完了，一小時後再試，或用下面的 Yahoo 股市連結。</p>'; } };
  const fd = $('#fd', box); if (fd) { const ev = moves(K.sp, s.div); fundCharts(fd, s, ev); if (!s.histOk && s.fin.length < 4 && settings().fm && !PACK) { const io = new IntersectionObserver(e => { if (!e.some(x => x.isIntersecting)) return; io.disconnect(); finLive(code, s.asOf).then(r => { if (!gone && r?.rev?.length) fundCharts(fd, { rev: r.rev, fin: epsNow(r.fin, ev, s.cap / close) }, ev); }).catch(() => {}); }); io.observe(fd); } }

  // ── 我的分析 ──
  const my = $('#my', box); async function drawMy() {
    const h = own(), p = mine.memo(code), N = mine.notes('note').filter(x => x.id === code), S = mine.notes('plan').find(x => x.i === p.s), cut = h && missing(mine.tx().filter(t => t.id === code), {}, s.asOf, store.get('skip', []), { [code]: K })[0];
    my.innerHTML = `${h ? `<p>持有 <b>${n(h.shares)}</b> 股，平均成本 ${n(h.cost, 2)}，目前 <b class="${cls(close - h.cost)}">${pc((close / h.cost - 1) * 100)}</b>。<a href="#hold">看持股健檢</a></p>${cut ? `<p class="serious">這檔在 ${cut.d.replaceAll('-', '/')} ${cut.q > 1 ? '分割' : '減資'}過，你的紀錄還是之前的股數，上面的損益不準。<a href="#hold">到我的持股補記</a></p>` : ''}` : ''}${p.stop || p.target || S ? `<p>${[p.stop ? `停損 ${n(p.stop, 2)}（離現價 ${pc((p.stop / close - 1) * 100)}）` : '', p.target ? `目標 ${n(p.target, 2)}` : '', S ? `策略：${esc(S.t)}` : ''].filter(Boolean).join('　')}</p>` : ''}${p.why ? `<p class="why">${esc(p.why)}</p>` : ''}${N.slice(0, 5).map(x => `<div class="why"><b>${esc(x.t)}</b> <small>${esc(x.d)}</small><p class="pre" style="margin:0">${esc(x.b)}</p></div>`).join('')}${h || p.stop || p.why || N.length ? '' : '<p class="mute">寫下你對這檔的看法、停損和目標，之後每次打開都看得到。</p>'}<p class="row" style="margin-top:12px;gap:8px"><button data-m="plan">${p.stop || p.why ? '改計畫' : '寫計畫'}</button><button data-m="note">寫筆記</button></p>`;
  }
  my.addEventListener('click', async e => { const k = e.target.dataset?.m, done = () => { drawMy(); chart.update({ lines: marks() }); }; if (k === 'plan') planForm(code, s.name, { price: close, stop: L?.stop }, done); if (k === 'note') noteForm('note', { id: code }, await all(), done); }); drawMy();
  $('#rec', box).onclick = () => txForm({ id: code, p: close }, () => { drawMy(); chart.update({ lines: marks() }); });

  // ── 按鈕 ──
  const w = $('#wl', box), wt = () => { w.textContent = lists.has(code) ? '★ 已在自選' : '☆ 加入自選'; w.setAttribute('aria-pressed', lists.has(code)); }; wt(); w.onclick = () => { toast(lists.toggle(code) ? '已加入自選' : '已從自選移除'); wt(); };
  function drawBell() { const A = alarms.all().map((a, i) => [a, i]).filter(x => x[0].id === code); $('#bl', box).innerHTML = A.length ? `<div class="chips" style="margin:10px 0 4px">${A.map(([a, i]) => `<button type="button" data-ad="${i}" aria-label="刪除提醒 ${esc(alarms.say(a))}">${esc(alarms.say(a))} ✕</button>`).join('')}</div>` : ''; }
  const bo = $('#bo', box), bp = $('#bp', box), kind = () => /^ma/.test(bo.value) ? ['ma', +bo.value.slice(2)] : [bo.value === 'px' ? null : bo.value, null]; bo.onchange = () => { const [op, ma] = kind(), o = alarms.OPS[op]; bp.parentNode.hidden = !!ma; $('#bu', box).textContent = op ? `${op === 'vol' ? '幾倍' : '幾 %'}` : '股價（元）'; bp.value = op ? o.v : +close.toFixed(2); }; drawBell();
  $('#bell', box).onclick = e => { const b = $('#bf', box); b.hidden = !b.hidden; e.currentTarget.setAttribute('aria-expanded', !b.hidden); if (!b.hidden) bo.focus(); }; $('#bf', box).onsubmit = e => { e.preventDefault(); const [op, ma] = kind(); addAlarm(ma || +bp.value, op); }; $('#bl', box).onclick = e => { const i = e.target.closest('[data-ad]')?.dataset.ad; if (i != null) { alarms.del(+i); drawBell(); chart.update({ lines: marks() }); toast('已刪除提醒'); } };
  $$('[data-n]', box).forEach(b => b.onclick = () => nav(+b.dataset.n));
  const c = $('#calc', box); if (c) c.onclick = () => { store.set('calc', { ...store.get('calc', {}), id: code, name: s.name, entry: +a.close.toFixed(2), stop: +L.stop.toFixed(2) }); location.hash = '#risk'; };
  const cp = $('#cp', box); if (cp) { const t = prompt(s, m); $('#pt', box).textContent = t; cp.onclick = () => copy(t, '已複製，貼到任何 AI 聊天視窗就能用'); askBox($('#ai', box), { title: '請 Claude 整理財報與新聞', note: '公司在做什麼、近幾年營收與獲利、未來發展、護城河、最近的重大新聞，最後說這個價位怎麼看。', label: `分析 ${s.name}`, make: () => t, web: true, save: async b => noteForm('note', { id: code, t: `Claude 分析 ${s.name}`.slice(0, 40), b: b.slice(0, 5000) }, await all(), drawMy) }); }
  // 有填富果金鑰才載入即時區塊
  let unlive = null; const lv = $('#lv', box); if (lv && !PACK && store.get('fg', '')) import('../live.js').then(M => { if (!gone && M.hasKey()) unlive = M.liveStock(lv, { code, name: s.name }); }).catch(() => {});
  const off = jump(box); return () => { gone = true; unlive?.(); off(); chart.destroy(); };
}
