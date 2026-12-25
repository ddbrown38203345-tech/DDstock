// 個股頁：能不能買、K 線、籌碼、基本面、風險
import { $, $$, esc, load, loadK, all, n, px, pc, delta, store, settings, act, copy, toast, cls, md, go, fileOf, lists, alarms, trail, chipLive, finLive, press, PACK } from '../util.js';
import { kchart } from '../kchart.js';
import { bars } from '../charts.js';
import { probs, warnBox, checks, scores, rowsTable } from './parts.js';
import { isCyclic } from '../core/stock.js';
import { mine } from '../book.js';
import { txForm, planForm, noteForm } from './forms.js';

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
function fundCharts(el, s) {
  const rev = s.rev.map((r, i, a) => { const p = a.find(x => x[0] === r[0] - 100)?.[1]; return [r[0], r[1], p > 0 ? (r[1] / p - 1) * 100 : null]; }).slice(-36), fin = s.fin.slice(-16);
  el.innerHTML = `${rev.length > 3 ? `<h3>每月營收（億元）</h3><div class="row"><small>紅色是比去年同月多，綠色是比去年同月少，灰色是沒有去年可以比</small></div><div data-c="rev"></div>` : ''}${fin.length > 1 ? `<h3 style="margin-top:14px">單季每股盈餘（元）</h3><div data-c="eps"></div><details><summary>看每一季的數字</summary><div class="scroll"><table><thead><tr><th>季</th><th>營收（億）</th><th>毛利率</th><th>營益率</th><th>淨利（億）</th><th>EPS</th></tr></thead><tbody>${[...fin].reverse().map(r => `<tr><td>${yq(r[0])}</td><td class="num">${n(r[1], 1)}</td><td class="num">${r[1] && r[2] != null ? n(r[2] / r[1] * 100, 1) + '%' : '—'}</td><td class="num">${r[1] && r[3] != null ? n(r[3] / r[1] * 100, 1) + '%' : '—'}</td><td class="num ${cls(r[4])}">${n(r[4], 1)}</td><td class="num ${cls(r[5])}">${n(r[5], 2)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}${rev.length <= 3 && fin.length <= 1 ? '<p class="mute">這檔還沒有多年的財報歷史。</p>' : ''}`;
  const a = $('[data-c=rev]', el), b = $('[data-c=eps]', el);
  if (a) bars(a, rev, { h: 170, label: '每月營收長條圖', x: r => ym(r[0]), color: r => r[2] == null ? '#777' : r[2] >= 0 ? 'var(--up)' : 'var(--dn)', tip: r => `<b>${n(r[1], 1)} 億</b>　${ym(r[0])}　年增 ${pc(r[2])}` });
  if (b) bars(b, fin.map(r => [r[0], r[5], r]), { h: 150, label: '單季每股盈餘長條圖', x: r => yq(r[0]), tip: r => `<b>${n(r[1], 2)} 元</b>　${yq(r[0])}　淨利 ${n(r[2][4], 1)} 億` });
}

export default async function (box, id) {
  const usd = id.startsWith('US_'), code = id.replace('US_', ''), [s, K, m, ix] = await Promise.all([load('s/' + id).catch(() => null), loadK(id).catch(() => null), load('market'), loadK(usd ? 'IX_SPX' : 'IX_TWII').catch(() => null)]);
  if (!s || !K) { const r = (await all())[code]; box.innerHTML = `<h1>${esc(r?.name || code)}</h1><div class="card" style="margin-top:12px"><p>${r ? `收盤 ${px(r.c)}（${pc(r.chg)}），本益比 ${n(r.pe, 1)}，今年累計營收年增 ${pc(r.rc)}。` : '找不到這檔股票。'}</p><p class="mute">${PACK ? '這個快照只收追蹤名單的股票。完整版才有全市場。' : navigator.onLine ? '這檔目前沒有 K 線資料，可能是剛上市或長期停止交易。' : '目前沒有網路，而且這檔之前沒有開過，所以沒有存檔可以看。'}</p></div>`; return; }
  const a = s.a, f = s.fund, etf = s.etf, L = a?.levels, q = a?.qualify, dp = v => usd || v < 1000 ? n(v, 2) : n(v), last = K.bars.at(-1), prev = K.bars.at(-2), close = a?.close ?? last[4], chg = a?.chg ?? (prev ? (last[4] / prev[4] - 1) * 100 : null);
  const list = trail.get(), at = list.indexOf(code), nav = at >= 0 && list.length > 1 ? d => { location.replace(go(list[(at + d + list.length) % list.length])); } : null, chipOK = !usd && !etf || K.chip.f;
  box.innerHTML = `
  <div class="row between title"><div><h1>${esc(s.name)} <small>${esc(code)}</small></h1><small>${esc([...new Set([s.market, s.industry, ...s.themes.map(t => t.name)])].filter(Boolean).join('・'))}</small></div><div style="text-align:right"><span class="price num ${cls(chg)}">${dp(close)}</span><br>${delta(chg)} <small>${esc(s.asOf)} 收盤</small></div></div>
  <div class="row" style="margin-top:12px;gap:8px"><button id="wl"></button>${L ? '<button id="calc" class="main">算我該買幾股</button>' : ''}<button id="bell">到價提醒</button><button id="rec">記到持股</button>${usd ? '' : `<a class="btn" href="https://mis.twse.com.tw/stock/fibest.jsp?stock=${esc(code)}" target="_blank" rel="noopener">盤中即時價（證交所）</a>`}${nav ? `<span class="seg"><button data-n="-1">上一檔</button><button data-n="1">下一檔</button></span>` : ''}</div>
  <form id="bf" class="card fields" style="margin-top:10px;align-items:end" hidden><label for="bp">股價到多少時提醒<input id="bp" type="number" inputmode="decimal" step="any" min="0" value="${+close.toFixed(2)}"></label><button class="main">加入提醒</button><small style="grid-column:1/-1">資料一天更新一次，所以是你打開網頁時用最新收盤價檢查，不會在盤中跳通知。</small></form>
  ${warnBox(s.warn)}
  ${s.desc ? `<p style="margin-top:10px">${esc(s.desc)}</p>` : ''}
  ${a ? `<div class="grid" style="margin-top:14px"><section class="verdict"><div class="row">${act(a.act)}<small>綜合 ${n(a.score)} 分・風險${a.riskLabel}（${n(a.risk)}）</small></div><h2 style="margin-top:8px">${esc(a.title)}</h2><p>${esc(a.why)}</p><div style="margin-top:14px">${scores(a, [['技術', a.tech], ['籌碼', a.chip], ['基本面', a.basic]])}</div></section>
  <section class="card"><h3>如果要買，先看這四個價位</h3>${rowsTable([['比較合理的買進區', `${dp(L.buyLow)} – ${dp(L.buyHigh)}`], ['以現價買進的停損價', `${dp(L.stop)}（${pc((L.stop / a.close - 1) * 100)}）`], ['已持有的移動停利價', `${dp(L.trail)}${a.close < L.trail ? '（已跌破）' : ''}`], ['賺賠比 2 比 1 的目標', `${dp(L.target)}（${pc((L.target / a.close - 1) * 100)}）`]])}<small>買進區＝月線附近；停損＝現價減 2.5 倍日常震幅（限制在 4% 到 12%）；移動停利＝近 22 日最高價減 3 倍日常震幅，只會往上調，不往下調。</small></section></div>` : `<p class="card" style="margin-top:12px">${esc(s.reason || '')}，先只提供 K 線。</p>`}
  <h2>我的分析與計畫</h2><div class="card" id="my"></div>
  <h2>K 線與大戶動向</h2><div class="card kcard" id="k"></div><p class="mute" id="kn" style="margin-top:6px"></p>
  <div class="cols">${etf || usd || !q ? '' : `<section><h2>你的兩大條件</h2><div class="card"><p><b class="${q.pass ? 'good' : 'serious'}">${q.pass ? '兩大條件都通過' : q.missing ? '有資料缺漏，視為未通過' : '沒有通過'}</b></p><ul class="checks">${q.list.map(c => `<li><span class="${c.ok ? 'good' : 'serious'}">${c.ok ? '✓' : c.ok == null ? '?' : '✕'}</span><span>${esc(c.name)}</span><span>${esc(c.detail)}</span></li>`).join('')}</ul>${isCyclic({ themes: s.themes.map(t => t.id), industry: s.industry, pe: f.pe, revYoY: f.revCumYoY }) ? '<p class="serious" style="margin-top:10px">留意景氣循環：這類股票獲利到頂時本益比反而最低，看起來便宜常是陷阱。</p>' : ''}</div></section>`}
  ${a ? `<section><h2>技術面</h2><div class="card">${checks(a.reasons.tech)}</div></section>` : ''}
  ${chipOK ? `<section><h2>籌碼面</h2><div class="card">${a?.reasons.chip.length ? checks(a.reasons.chip) : ''}<div class="chips" id="iw" style="margin:12px 0"><button data-k="f" aria-pressed="true">外資</button><button data-k="t" aria-pressed="false">投信</button><button data-k="d" aria-pressed="false">自營商</button></div><div id="ib"><p class="mute">讀取法人資料中…</p></div><small>近 40 日每日買賣超張數</small></div></section>` : ''}
  ${etf || usd ? '' : `<section><h2>基本面</h2><div class="card">${rowsTable([['本益比', n(f.pe, 1)], ['股價淨值比', n(f.pb, 2)], ['股東權益報酬率（推算）', f.roe == null ? '—' : n(f.roe, 1) + '%'], ['殖利率', f.yield == null ? '—' : n(f.yield, 2) + '%'], ['近四季 EPS（推算）', f.epsTTM > 0 ? n(f.epsTTM, 2) : '虧損或無資料'], ['毛利率／營益率', f.gm == null ? '—' : `${n(f.gm, 1)}%／${n(f.om, 1)}%`], ['負債比', f.debt == null ? '—' : n(f.debt) + '%'], ['流動比', f.cur == null ? '—' : n(f.cur) + '%'], ['董監事質押', f.pledge == null ? '—' : n(f.pledge) + '%'], [`月營收${f.ym ? `（${f.ym.slice(0, -2)}/${f.ym.slice(-2)}）` : ''}`, f.rev == null ? '—' : n(f.rev / 1e8, 1) + ' 億'], ['月營收年增', pc(f.revYoY)], ['今年累計營收年增', pc(f.revCumYoY)], [`${f.epsYear ? `${f.epsYear} 年前 ${f.epsQ} 季` : '累計'}稅後淨利`, f.netIncome == null ? '—' : n(f.netIncome / 1e8, 1) + ' 億']])}</div></section><section><h2>營收與獲利走勢</h2><div class="card" id="fd"></div></section>`}
  <section><h2>接下來的風險與機率</h2><div class="card">${probs(s.fc, '<br><small>用這檔自己的歷史走勢估算，並扣掉它過去的暴漲或暴跌，換成大盤的長期漲幅，避免過度樂觀。突發消息估不到。</small>')}</div></section>
  ${a ? `<section><h2>風險有多大</h2><div class="card">${rowsTable([['平常一天會震', `約 ${n(a.atrPct, 1)}%`], ['一年的波動', `${n(a.vol)}%`], ['近半年從高點最深跌', pc(a.mdd)], ['離季線', pc(a.d60)]])}</div></section>` : ''}
  ${s.exdiv.length ? `<section><h2>除權息</h2><div class="card">${rowsTable(s.exdiv.map(e => [e.date, [e.cash ? `現金 ${+e.cash.toFixed(4)} 元` : '', e.stock ? `配股 ${n((e.stock > 5 ? e.stock / 1000 : e.stock) * 10, 2)} 元` : '', e.sub ? `現金增資，每股 ${e.price ? n(e.price, 2) + ' 元' : '價格未公告'}` : ''].filter(Boolean).join('、')]))}</div></section>` : ''}</div>
  ${s.themes.length ? `<h2>所屬族群</h2><div class="links">${s.themes.map(t => `<a href="#t-${esc(t.id)}"><b>${esc(t.name)}</b><small>${esc(t.note)}</small></a>`).join('')}</div>` : ''}
  ${s.news.length ? `<h2>公司公告（公開資訊觀測站）</h2><div class="card"><ul class="brief">${s.news.map(x => `<li>${esc(x.date || '')} ${esc(x.title)}</li>`).join('')}</ul></div>` : ''}
  <h2>想看更深入</h2><div class="card">${usd || etf || !a ? '' : '<p>把下面的指令複製給任何 AI 聊天工具，它會照你習慣的問法分析，並附上這一頁的最新數字。</p><p style="margin:10px 0"><button id="cp" class="main">複製 AI 分析指令</button></p><details><summary>先看看內容</summary><pre id="pt" style="white-space:pre-wrap;font:inherit"></pre></details>'}<div class="row" style="margin-top:10px">${(usd ? [['Yahoo Finance', `https://finance.yahoo.com/quote/${encodeURIComponent(code)}`]] : [['新聞（Yahoo 股市）', `https://tw.stock.yahoo.com/quote/${code}/news`], ['財報（Goodinfo）', `https://goodinfo.tw/tw/StockDetail.asp?STOCK_ID=${code}`], ['公開資訊觀測站', 'https://mops.twse.com.tw/']]).map(([t, h]) => `<a class="btn" href="${esc(h)}" target="_blank" rel="noopener">${t}</a>`).join('')}</div></div>`;

  // ── K 線 ──
  const refMap = ix ? new Map(ix.bars.map(b => [b[0], b[4]])) : null; let carry = null; const ref = refMap ? K.bars.map(b => carry = refMap.get(b[0]) ?? carry) : null;
  const own = () => mine.calc().hold.find(h => h.id === code) || null, marks = () => [...(L && !mine.memo(code).stop ? [{ p: L.stop, color: '#dc3c3d', title: '停損' }] : []), ...(own() ? [{ p: own().cost, color: '#bdbdbd', title: '成本' }] : []), ...(mine.memo(code).stop ? [{ p: mine.memo(code).stop, color: '#dc3c3d', title: '我的停損' }] : []), ...(mine.memo(code).target ? [{ p: mine.memo(code).target, color: '#0aac23', title: '我的目標' }] : []), ...alarms.all().filter(x => x.id === code).map(x => ({ p: x.p, color: '#fbb315', title: '提醒' }))];
  const addAlarm = p => { if (!(p > 0)) return toast('請填大於 0 的價格'); alarms.add({ id: code, op: p >= close ? 'up' : 'dn', p, at: s.asOf }); toast(`已加入提醒：${s.name}${p >= close ? '漲到' : '跌到'} ${n(p, 2)}`); chart.update({ lines: marks() }); };
  const chart = kchart($('#k', box), { key: id, kind: usd ? 'us' : etf ? 'etf' : 'stock', title: `${s.name} ${code}`, bars: usd ? K.bars : K.bars.map(b => [...b.slice(0, 5), b[5] / 1000]), factor: K.factor, chip: K.chip, big: K.big, ref, dp: 2, volName: '成交量', volUnit: usd ? ' 股' : ' 張', units: usd ? { vol: ' 股' } : { vol: ' 張', flow: ' 張', m: ' 張', sh: ' 張' }, lines: marks(), nav, onAlert: addAlarm, defaults: chipOK ? ['vol', 'f', 't'] : ['vol', 'kd', 'macd'] });
  const note = t => { $('#kn', box).textContent = t; }, from = K.bars[0][0].slice(0, 7).replace('-', '/');
  const chipNote = d => `K 線從 ${from} 開始${usd ? '' : '，價格預設還原權息，可以在「指標」關掉'}。${d ? `法人買賣超到 ${d}${d < s.asOf ? '，比股價慢一天' : ''}，單位：張。` : ''}`;

  // ── 籌碼：追蹤名單內的已備好；其他股票由瀏覽器直接向 FinMind 查 ──
  let chip = K.chip; const drawInst = k => { const e = $('#ib', box); if (!e) return; const v = chip[k], N = K.bars.length, r = v ? v.map((x, i) => [K.bars[N - v.length + i][0], x]).filter(x => x[1] != null).slice(-40) : []; const d = document.createElement('div'); d.id = 'ib'; e.replaceWith(d); if (r.length) bars(d, r, { unit: '張', label: '法人每日買賣超長條圖' }); else d.innerHTML = '<p class="mute">這檔沒有法人買賣資料。</p>'; };
  note(chipNote(s.instDate)); drawInst('f'); $$('#iw button', box).forEach(b => b.onclick = () => { press(b.parentNode, b); drawInst(b.dataset.k); });
  const thin = chipOK && (!chip.f || chip.f.length < 60) && !PACK; let gone = false;
  if (thin && settings().fm) { note(chipNote(null) + '正在向 FinMind 查這檔的法人資料…'); chipLive(code, K.bars, s.asOf).then(r => { if (gone) return; if (!r) return note(chipNote(s.instDate)); chip = r; chart.update({ chip: r, panels: ['vol', 'f', 't'] }); drawInst($('#iw [aria-pressed=true]', box)?.dataset.k || 'f'); note(chipNote(r.last)); }).catch(() => { if (!gone) note(chipNote(s.instDate) + '這次查不到法人資料，可能是 FinMind 的免費次數用完了，一小時後再試。'); }); }
  const fd = $('#fd', box); if (fd) { fundCharts(fd, s); if (!s.histOk && s.fin.length < 4 && settings().fm && !PACK) { const io = new IntersectionObserver(e => { if (!e.some(x => x.isIntersecting)) return; io.disconnect(); finLive(code, s.asOf).then(r => { if (!gone && r?.rev?.length) fundCharts(fd, { rev: r.rev, fin: r.fin }); }).catch(() => {}); }); io.observe(fd); } }

  // ── 我的分析 ──
  const my = $('#my', box); async function drawMy() {
    const h = own(), p = mine.memo(code), N = mine.notes('note').filter(x => x.id === code), S = mine.notes('plan').find(x => x.i === p.s);
    my.innerHTML = `${h ? `<p>持有 <b>${n(h.shares)}</b> 股，平均成本 ${n(h.cost, 2)}，目前 <b class="${cls(close - h.cost)}">${pc((close / h.cost - 1) * 100)}</b>。<a href="#hold">看持股健檢</a></p>` : ''}${p.stop || p.target || S ? `<p>${[p.stop ? `停損 ${n(p.stop, 2)}（離現價 ${pc((p.stop / close - 1) * 100)}）` : '', p.target ? `目標 ${n(p.target, 2)}` : '', S ? `策略：${esc(S.t)}` : ''].filter(Boolean).join('　')}</p>` : ''}${p.why ? `<p class="why">${esc(p.why)}</p>` : ''}${N.slice(0, 5).map(x => `<div class="why"><b>${esc(x.t)}</b> <small>${esc(x.d)}</small><p class="pre" style="margin:0">${esc(x.b)}</p></div>`).join('')}${h || p.stop || p.why || N.length ? '' : '<p class="mute">寫下你對這檔的看法、停損和目標，之後每次打開都看得到。</p>'}<p class="row" style="margin-top:12px;gap:8px"><button data-m="plan">${p.stop || p.why ? '改計畫' : '寫計畫'}</button><button data-m="note">寫筆記</button></p>`;
  }
  my.addEventListener('click', async e => { const k = e.target.dataset?.m, done = () => { drawMy(); chart.update({ lines: marks() }); }; if (k === 'plan') planForm(code, s.name, { price: close, stop: L?.stop }, done); if (k === 'note') noteForm('note', { id: code }, await all(), done); }); drawMy();
  $('#rec', box).onclick = () => txForm({ id: code, p: close }, () => { drawMy(); chart.update({ lines: marks() }); });

  // ── 按鈕 ──
  const w = $('#wl', box), wt = () => { w.textContent = lists.has(code) ? '★ 已在自選' : '☆ 加入自選'; w.setAttribute('aria-pressed', lists.has(code)); }; wt(); w.onclick = () => { toast(lists.toggle(code) ? '已加入自選' : '已從自選移除'); wt(); };
  $('#bell', box).onclick = () => { const b = $('#bf', box); b.hidden = !b.hidden; if (!b.hidden) $('#bp', box).select(); }; $('#bf', box).onsubmit = e => { e.preventDefault(); addAlarm(+$('#bp', box).value); $('#bf', box).hidden = true; };
  $$('[data-n]', box).forEach(b => b.onclick = () => nav(+b.dataset.n));
  const c = $('#calc', box); if (c) c.onclick = () => { store.set('calc', { ...store.get('calc', {}), id: code, name: s.name, entry: +a.close.toFixed(2), stop: +L.stop.toFixed(2) }); location.hash = '#risk'; };
  const cp = $('#cp', box); if (cp) { const t = prompt(s, m); $('#pt', box).textContent = t; cp.onclick = () => copy(t, '已複製，貼到任何 AI 聊天視窗就能用'); }
  return () => { gone = true; chart.destroy(); };
}
