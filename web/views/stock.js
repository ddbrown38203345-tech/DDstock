import { $, $$, esc, load, n, px, pc, delta, store, act, copy, toast, quotes, cls } from '../util.js';
import { kline, bars } from '../charts.js';
import { probs } from './home.js';
import { isCyclic } from '../core/stock.js';

const PROMPT = (s, m) => { const f = s.fund, a = s.a; return `台股 ${s.name}（${s.id}）是做什麼的？請包括公司的業務、近幾年的營收與獲利狀況、未來的發展，以及公司最大的護城河是什麼。
如果近期有重大新聞或重要合作也一併告訴我。
最後，以現在股價 ${px(a.close)} 元，請告訴我你的看法。

以下是我手上的資料（${s.asOf}），請以此為準並指出和你查到的不一致之處：
- 產業：${s.industry || '未提供'}；族群：${s.themes.map(t => t.name).join('、') || '無'}
- 本益比 ${f.pe ?? '無（虧損或無資料）'}、股價淨值比 ${f.pb ?? '無'}、殖利率 ${f.yield ?? '無'}%、近四季 EPS 約 ${f.epsTTM ?? '無'}
- ${f.ym || ''} 月營收年增 ${pc(f.revYoY)}、今年累計年增 ${pc(f.revCumYoY)}
- 今年累計營業利益 ${f.opIncome == null ? '無' : n(f.opIncome / 1e8, 1) + ' 億'}、稅後淨利 ${f.netIncome == null ? '無' : n(f.netIncome / 1e8, 1) + ' 億'}
- 近 20 日漲跌 ${pc(a.r20)}、距月線 ${pc(a.d20)}、距季線 ${pc(a.d60)}、RSI ${n(a.rsi)}
${a.reasons.chip.map(r => '- ' + r[1]).join('\n')}
- 大盤燈號：${m.light.name}（${m.light.title}）

請特別檢查兩件事：1. 本益比是否過高、是否處在景氣循環高點；2. 公司是否還在轉型、沒有營收或仍在虧損。
請分開寫「事實」和「你的推論」，並列出會讓你看錯的理由。`; };

export default async function (box, id) {
  const [s, m] = await Promise.all([load('s/' + id).catch(() => null), load('market')]), usd = !!s?.us, code = id.replace('US_', '');
  if (!s) { const r = (await load('stocks')).rows.find(x => x.id === code); box.innerHTML = `<h1>${esc(r?.name || code)}</h1><div class="card" style="margin-top:12px"><p>${r ? `收盤 ${px(r.c)}（${pc(r.chg)}），本益比 ${n(r.pe, 1)}，今年累計營收年增 ${pc(r.rc)}。` : '找不到這檔股票。'}</p><p class="mute">這檔不在完整分析的名單內（只收追蹤族群、成交熱門股，以及通過兩大條件且有流動性的股票）。</p></div>`; return; }
  if (!s.ok) { box.innerHTML = `<h1>${esc(s.name)} ${esc(code)}</h1><p class="card">${esc(s.reason)}</p>`; return; }
  const a = s.a, L = a.levels, f = s.fund, etf = s.etf, wl = () => store.get('wl', []), q = a.qualify, dp = v => usd || v < 1000 ? n(v, 2) : n(v);
  const lis = r => r.map(([ok, t]) => `<li><span class="${ok ? 'good' : 'serious'}" aria-hidden="true">${ok ? '✓' : '✕'}</span><span>${esc(t)}</span><span></span></li>`).join('');
  box.innerHTML = `
  <div class="row between"><div><h1>${esc(s.name)} <small>${esc(code)}</small></h1><small>${esc([s.market, s.industry, ...s.themes.map(t => t.name)].filter(Boolean).join('・'))}</small></div><div style="text-align:right"><span id="p" class="price num ${cls(a.chg)}">${dp(a.close)}</span><br><span id="c">${delta(a.chg)}</span> <small id="ts">${esc(s.asOf)} 收盤</small></div></div>
  ${s.desc ? `<p style="margin-top:8px">${esc(s.desc)}</p>` : ''}
  <div class="grid" style="margin-top:14px"><section class="verdict"><div class="row">${act(a.act)}<small>綜合 ${n(a.score)} 分・風險${a.riskLabel}（${n(a.risk)}）</small></div><h2 style="margin-top:8px">${esc(a.title)}</h2><p>${esc(a.why)}</p>
  <div class="blocks" style="margin-top:14px">${[['技術', a.tech], ['籌碼', a.chip], ['基本面', a.basic]].map(([k, v]) => `<div><span>${k}</span><div class="bar"><i style="width:${v ?? 0}%"></i></div><b class="num" style="text-align:right">${v == null ? '—' : n(v)}</b></div>`).join('')}</div>
  <div class="row" style="margin-top:16px"><button id="wl"></button><button id="calc" class="main">算我該買幾股</button></div></section>
  <section class="card"><h3>如果要買，先看這四個價位</h3><table><tbody><tr><td>比較合理的買進區</td><td class="num">${dp(L.buyLow)} – ${dp(L.buyHigh)}</td></tr><tr><td>以現價買進的停損價</td><td class="num">${dp(L.stop)}（${pc((L.stop / a.close - 1) * 100)}）</td></tr><tr><td>已持有的移動停利價</td><td class="num">${dp(L.trail)}${a.close < L.trail ? '（已跌破）' : ''}</td></tr><tr><td>賺賠比 2 比 1 的目標</td><td class="num">${dp(L.target)}（${pc((L.target / a.close - 1) * 100)}）</td></tr></tbody></table><small>買進區＝月線附近；停損＝現價減 2.5 倍日常震幅（限制在 4% 到 12%）；移動停利＝近 22 日最高價減 3 倍日常震幅，只會往上調，不往下調。</small></section></div>
  <h2>K 線與大戶動向</h2><div class="card"><div class="chips" id="sub">${[...(s.inst.length ? [['inst', '外資／投信']] : []), ['kd', 'KD'], ['macd', 'MACD'], ['rsi', 'RSI']].map(([k, v], i) => `<button data-k="${k}" aria-pressed="${!i}">${v}</button>`).join('')}</div><div class="legend"><span><i style="background:#cfcfcf"></i>5 日線</span><span><i style="background:var(--blue)"></i>月線（20 日）</span><span><i style="background:var(--orange)"></i>季線（60 日）</span></div><div id="k" class="chart big"></div><small id="kn"></small></div>
  <div class="cols">${etf || usd ? '' : `<section><h2>你的兩大條件</h2><div class="card"><p><b class="${q.pass ? 'good' : 'serious'}">${q.pass ? '兩大條件都通過' : q.missing ? '有資料缺漏，視為未通過' : '沒有通過'}</b></p><ul class="checks">${q.list.map(c => `<li><span class="${c.ok ? 'good' : 'serious'}">${c.ok ? '✓' : c.ok == null ? '?' : '✕'}</span><span>${esc(c.name)}</span><span>${esc(c.detail)}</span></li>`).join('')}</ul>${isCyclic({ theme: s.themes[0]?.id, industry: s.industry, pe: s.fund.pe, revYoY: s.fund.revCumYoY }) ? '<p class="serious" style="margin-top:10px">留意景氣循環：這類股票獲利到頂時本益比反而最低，看起來便宜常是陷阱。</p>' : ''}</div></section>`}
  <section><h2>技術面</h2><div class="card"><ul class="checks">${lis(a.reasons.tech)}</ul></div></section>
  ${s.inst.length ? `<section><h2>籌碼面</h2><div class="card"><ul class="checks">${lis(a.reasons.chip)}</ul><div class="chips" id="iw" style="margin:12px 0"><button data-i="1" aria-pressed="true">外資</button><button data-i="2" aria-pressed="false">投信</button><button data-i="3" aria-pressed="false">自營商</button></div><div id="ib"></div><small>每日買賣超張數</small></div></section>` : ''}
  ${etf || usd ? '' : `<section><h2>基本面</h2><div class="card"><table><tbody>${[['本益比', n(f.pe, 1)], ['股價淨值比', n(f.pb, 2)], ['殖利率', f.yield == null ? '—' : n(f.yield, 2) + '%'], ['近四季 EPS（推算）', f.epsTTM > 0 ? n(f.epsTTM, 2) : '虧損或無資料'], [`${f.epsYear ? `${f.epsYear} 年第 ${f.epsQ} 季累計 EPS` : '累計 EPS'}`, n(f.eps, 2)], [`月營收${f.ym ? `（${f.ym.slice(0, -2)}/${f.ym.slice(-2)}）` : ''}`, f.rev == null ? '—' : n(f.rev / 1e8, 1) + ' 億'], ['月營收年增', pc(f.revYoY)], ['今年累計營收年增', pc(f.revCumYoY)], ['今年累計營業利益', f.opIncome == null ? '—' : n(f.opIncome / 1e8, 1) + ' 億'], ['今年累計稅後淨利', f.netIncome == null ? '—' : n(f.netIncome / 1e8, 1) + ' 億']].map(r => `<tr><td>${esc(r[0])}</td><td class="num">${esc(r[1])}</td></tr>`).join('')}</tbody></table></div></section>`}
  <section><h2>接下來的風險與機率</h2><div class="card">${probs(s.fc, '<br><small>用這檔自己的歷史走勢估算，並扣掉它過去的暴漲或暴跌，換成大盤的長期漲幅，避免過度樂觀。突發消息估不到。</small>')}</div></section>
  <section><h2>風險有多大</h2><div class="card"><table><tbody><tr><td>平常一天會震</td><td class="num">約 ${n(a.atrPct, 1)}%</td></tr><tr><td>一年的波動</td><td class="num">${n(a.vol)}%</td></tr><tr><td>近半年從高點最深跌</td><td class="num">${pc(a.mdd)}</td></tr><tr><td>離季線</td><td class="num">${pc(a.d60)}</td></tr></tbody></table></div></section></div>
  ${s.themes.map(t => `<div class="card" style="margin-top:12px"><b>${esc(t.name)}這個族群</b><p>${esc(t.note)}</p></div>`).join('')}
  ${s.news.length ? `<h2>公司公告（公開資訊觀測站）</h2><div class="card"><ul class="brief">${s.news.map(x => `<li>${esc(x.date || '')} ${esc(x.title)}</li>`).join('')}</ul></div>` : ''}
  <h2>想看更深入</h2><div class="card">${usd || etf ? '' : '<p>把下面的指令複製給任何 AI 聊天工具，它會照你習慣的問法分析，並附上這一頁的最新數字。</p><p style="margin:10px 0"><button id="cp" class="main">複製 AI 分析指令</button></p><details><summary>先看看內容</summary><pre id="pt" style="white-space:pre-wrap;font:inherit"></pre></details>'}<div class="row" style="margin-top:10px">${(usd ? [['Yahoo Finance', `https://finance.yahoo.com/quote/${code}`]] : [['新聞（Yahoo 股市）', `https://tw.stock.yahoo.com/quote/${code}/news`], ['財報（Goodinfo）', `https://goodinfo.tw/tw/StockDetail.asp?STOCK_ID=${code}`], ['公開資訊觀測站', 'https://mops.twse.com.tw/']]).map(([t, h]) => `<a class="btn" href="${h}" target="_blank" rel="noopener">${t}</a>`).join('')}</div></div>`;
  let kill, sub = s.inst.length ? 'inst' : 'kd';
  const chart = () => { kill?.(); kill = kline($('#k', box), s.bars, { inst: s.inst, sub, zh: !usd, count: innerWidth < 700 ? 70 : 130, lines: [{ v: L.stop, c: '#dc3c3d', t: '停損' }] }); $('#kn', box).textContent = { inst: '下方依序是：成交量、外資買賣超、投信買賣超（張）。', kd: '下方依序是：成交量、KD（藍線 K、橘線 D）。', macd: '下方依序是：成交量、MACD（藍線 DIF、橘線訊號線）。', rsi: '下方依序是：成交量、RSI（高於 70 偏熱、低於 30 偏冷）。' }[sub] + (usd ? '成交量單位：股。' : '股價未還原除權息。'); };
  chart(); $$('#sub button', box).forEach(b => b.onclick = () => { $$('#sub button', box).forEach(x => x.setAttribute('aria-pressed', x === b)); sub = b.dataset.k; chart(); });
  if (s.inst.length) { const ib = i => { const e = document.createElement('div'); e.id = 'ib'; $('#ib', box).replaceWith(e); bars(e, s.inst.slice(-40).map(r => [r[0], r[i] / 1000]), { unit: '張' }); }; ib(1); $$('#iw button', box).forEach(b => b.onclick = () => { $$('#iw button', box).forEach(x => x.setAttribute('aria-pressed', x === b)); ib(+b.dataset.i); }); }
  const w = $('#wl', box), wt = () => { w.textContent = wl().includes(code) ? '已在自選，點一下移除' : '加入自選'; }; wt(); w.onclick = () => { const v = wl(); store.set('wl', v.includes(code) ? v.filter(x => x !== code) : [...v, code]); wt(); toast(wl().includes(code) ? '已加入自選，會顯示在速報頁' : '已從自選移除'); };
  $('#calc', box).onclick = () => { store.set('calc', { ...store.get('calc', {}), id: code, name: s.name, entry: +a.close.toFixed(2), stop: +L.stop.toFixed(2) }); location.hash = '#risk'; };
  const cp = $('#cp', box); if (cp) { const t = PROMPT(s, m); $('#pt', box).textContent = t; cp.onclick = () => copy(t); }
  const tick = async () => { const v = usd ? null : (await quotes([code]))[code]; if (v?.price && document.contains(box)) { $('#p', box).textContent = dp(v.price); $('#p', box).className = `price num ${cls(v.chg)}`; $('#c', box).innerHTML = delta(v.chg); $('#ts', box).textContent = `${v.time} 即時`; } }; tick(); const t = setInterval(tick, 8000);
  return () => { clearInterval(t); kill?.(); };
}
