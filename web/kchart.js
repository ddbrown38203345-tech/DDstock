// K 線圖元件：日／週／月線、縮放拖曳、十字線數值、均線與布林、1～4 個可換的副圖、畫線、除權息標記、全螢幕。
// 計算都在 core/（kbars、panels、ink），這個檔只負責畫面與操作。
import { createChart, createSeriesMarkers, CandlestickSeries, HistogramSeries, LineSeries, LineStyle, PriceScaleMode } from './vendor/lightweight-charts.mjs';
import { $, $$, esc, n, px, md, cls, store, css, short, onDay } from './util.js';
import { adjust, exDays, resample, roll, slotOf, indexOf } from './core/kbars.js';
import { sma, boll } from './core/indicators.js';
import { PANEL, available, MA, UNIT, maName } from './core/panels.js';
import { TOOLS, ordered, extend, fibLevels, measure, snap, hit } from './core/ink.js';
import { costOf, GRADES, RULES, RULE, prep, recap, spot, stateOf, trades } from './core/strategy.js';

const SPAN = { D: [['3 月', 3], ['6 月', 6], ['1 年', 12], ['3 年', 36], ['全部', 0]], W: [['1 年', 12], ['3 年', 36], ['5 年', 60], ['全部', 0]], M: [['3 年', 36], ['5 年', 60], ['10 年', 120], ['全部', 0]] };
const DAYS = '日一二三四五六', PX = { up: '--up', dn: '--dn' }, narrow = () => innerWidth < 760, easy = () => document.documentElement.dataset.mode === 'easy';
const monthsBack = (d, m) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() - m); return t.toISOString().slice(0, 10); };
const FULL = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span class="wide">全螢幕</span>';
let uid = 0, wantFull = false; // 全螢幕時切換上一檔／下一檔，換到新股票仍維持全螢幕

export function kchart(host, opt) {
  const { key, kind = 'stock', bars, factor = bars.map(() => 1), dp = 2, title = '', nav = null, onAlert = null } = opt;
  if (bars.length < 2) { host.innerHTML = '<p class="mute">這檔的歷史資料不足，還畫不出 K 線。</p>'; return { destroy() {}, update() {} }; }
  let { chip = {}, big = null, ref = null, lines = [], defaults = ['vol', 'kd'] } = opt, chart = null, ro = null, S = null, tool = null, draft = null, ruler = null, sel = null, cursor = null, peeked = null;
  const saved = store.get('kc.' + kind, {}), st = { unit: 'D', ma: [5, 20, 60], boll: false, log: false, adj: true, ex: true, tag: true, mark: true, panels: defaults.slice(0, narrow() ? 2 : 3), span: {}, rule: '', pat: false, ...saved }; if (!UNIT[st.unit]) st.unit = 'D';
  const keep = () => store.set('kc.' + kind, st), tools = on => { $('.kc-bar', root).classList.toggle('open', on); $('[data-do=tools]', root).setAttribute('aria-expanded', on); }, hasAdj = factor.some(f => Math.abs(f - 1) > 1e-4), id = `kc${++uid}`;
  let ink = store.get('ink.' + key, []); const saveInk = () => { if (!store.set('ink.' + key, ink)) say('瀏覽器不允許儲存，重新整理後畫線會消失'); };

  const popHead = t => `<div class="pop-h"><b>${t}</b><button data-do="close">完成</button></div>`;
  host.innerHTML = `<div class="kc" id="${id}">
    <div class="kc-head"><b>${esc(title)}</b><span class="row">${nav ? '<button data-nav="-1" aria-label="上一檔">‹<span class="wide"> 上一檔</span></button><button data-nav="1" aria-label="下一檔"><span class="wide">下一檔 </span>›</button>' : ''}<button data-do="exit" aria-label="離開全螢幕">離開<span class="wide">全螢幕</span></button></span></div>
    <div class="kc-bar">
      <span class="seg o1" role="group" aria-label="K 線週期">${['D', 'W', 'M'].map(u => `<button data-unit="${u}" aria-label="${UNIT[u]}線">${UNIT[u]}<span class="wide">線</span></button>`).join('')}</span>
      <span class="seg" role="group" aria-label="縮放"><button data-do="out" aria-label="縮小，看更長的時間">－</button><button data-do="in" aria-label="放大，看更短的時間">＋</button></span>
      <button data-do="tools" class="thin pro" aria-expanded="false">工具</button>
      <span class="kc-more pro"><span class="seg o2" role="group" aria-label="顯示範圍" data-g="span"></span>
      ${hasAdj ? '<button data-do="adj" title="把除權息造成的缺口補平，看報酬用；關掉就是當時實際成交的價格">還原權息</button>' : ''}
      <details class="menu"><summary>指標</summary><div class="pop">${popHead('指標')}<div data-g="opt"></div></div></details>
      <details class="menu"><summary>策略</summary><div class="pop">${popHead('策略')}<div data-g="play"></div></div></details>
      <details class="menu"><summary>畫線</summary><div class="pop">${popHead('畫線')}${Object.entries(TOOLS).map(([k, t]) => `<button data-tool="${k}">${t.name}</button>`).join('')}<button data-do="clear">清除全部畫線</button></div></details></span>
      <button data-do="full" aria-label="全螢幕">${FULL}</button>
    </div>
    <div class="kc-info"><div class="kc-read num" data-g="read"></div><div class="kc-ma num" data-g="ma"></div><div class="kc-tip" data-g="hint" role="status" hidden></div></div><div class="kc-play" data-g="said" hidden></div>
    <div class="kc-wrap"><div class="kc-ex num" data-g="ex" hidden></div><div class="kc-plot" tabindex="0" role="group" aria-label="K 線圖。左右方向鍵移動十字線，加減鍵縮放，Esc 取消"></div></div>
    <p class="sr" aria-live="polite" data-g="live"></p>
    <div class="kc-foot"><details class="kc-how"><summary>現在這些副圖怎麼看</summary><dl data-g="how"></dl></details><small>圖表元件：<a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a></small></div>
  </div>`;
  const root = $('.kc', host), plot = $('.kc-plot', root), G = k => $(`[data-g="${k}"]`, root), say = t => { const h = G('hint'); h.hidden = !t; h.textContent = t || ''; }, C = c => c.startsWith('--') ? css(c) : c, V = c => c.startsWith('--') ? `var(${c})` : c, zoomFont = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
  const num = v => n(v, Math.abs(v) >= 10000 ? Math.min(dp, 0) : dp), full = v => n(v, dp);

  // ── 資料：還原 → 換週期 → 指標 ──
  function data() {
    const base = st.adj ? adjust(bars, factor) : bars, { bars: b, end } = resample(base, st.unit), close = b.map(r => r[4]);
    const ctx = { bars: b, end, days: bars.length, unit: st.unit, chip, big, ref: ref ? roll(ref, end, 'last') : null, volName: opt.volName }, ok = available(ctx), E = easy();
    const panels = (E ? ['vol'] : st.panels).filter(p => ok.some(x => x.id === p)); if (!panels.length) panels.push(ok[0].id);
    return { b, end, close, ctx, ok, panels, easy: E, ma: (E ? [20, 60] : st.ma).map(k => ({ ...MA.find(m => m.n === k), v: sma(close, k) })), boll: st.boll && !E ? boll(close) : null };
  }

  // ── 策略：把一種規則在這檔的買賣點畫出來。一律用還原日線算，週線和月線標在那一週、那一月 ──
  let X = null; const cost = { ...costOf(kind), from: opt.on ? Math.max(0, bars.findIndex(b => b[0] >= opt.on)) : 0 }, pts = () => X ??= prep(adjust(bars, factor)), day = d => d.replaceAll('-', '/');
  function playMarks(D) {
    const out = [], say2 = G('said'), r = D.easy ? null : RULE[st.rule]; say2.hidden = !r;
    if (r) {
      const x = pts(), T = trades(x, r, cost), q = recap(T, x, cost), s = stateOf(T, x), g = opt.grades?.[r.id];
      for (const t of T) { if (!t.wait) out.push([x.d[t.i], 1, '買']); if (!t.wait && !t.open) out.push([x.d[t.x], 0, `賣 ${t.r > 0 ? '+' : ''}${(t.r * 100).toFixed(0)}%`]); }
      const pc = v => `<b class="num ${cls(v)}">${v > 0 ? '+' : ''}${n(v * 100, Math.abs(v) < 1 ? 1 : 0)}%</b>`, short2 = { buy: '<b class="good">買進訊號</b>', sell: '<b class="serious">賣出訊號</b>', hold: `抱著 ${pc(s.r || 0)}`, none: '現在空手' }[s.k], now = { buy: `<b class="good">${onDay(bars.at(-1)[0])}出現買進訊號</b>，隔天開盤才買`, sell: `<b class="serious">${onDay(bars.at(-1)[0])}出現賣出訊號</b>，這次 ${pc(s.r || 0)}`, hold: `照規則還抱著，${day(s.d || '')} 買進到現在 ${pc(s.r || 0)}`, none: s.d ? `現在空手，上次 ${day(s.d)} 賣出 ${pc(s.r)}` : '現在空手' }[s.k];
      say2.innerHTML = `<details${narrow() ? '' : ' open'}><summary><b>${esc(r.name)}</b>　${short2}</summary><p>${g ? `<span class="tag ${{ good: 'buy', small: 'watch', none: '', bad: 'avoid' }[g]}">全市場${GRADES[g][0]}</span> ` : ''}${q.from && q.n + (s.k === 'hold') ? `${day(q.from).slice(0, 7)} 到現在做了 ${q.n} 次、贏 ${q.win} 次。連續照做 ${pc(q.sum)}，一直抱著 ${pc(q.hold)}。${now}。` : q.from ? `這檔還沒有出現過完整的一次買賣。${now}。` : '這檔掛牌不到一年，還不能試算。'}<a href="#r-${r.id}">這個策略怎麼用</a></p></details><button data-do="norule" aria-label="不畫策略">✕</button>`;
    }
    const m = out.map(([d, buy, text]) => ({ i: slotOf(D.b, d), buy, text })), p = !st.pat || D.easy || st.unit !== 'D' ? [] : spot(pts(), 250).map(([i, l]) => ({ i, l }));
    return { m, p };
  }
  const paintMarks = (D, k, dense) => {
    const c = D.play, a = c.m.map(q => ({ time: D.b[q.i][0], position: q.buy ? 'belowBar' : 'aboveBar', shape: q.buy ? 'arrowUp' : 'arrowDown', color: css(q.buy ? '--mark' : '--mark2'), size: 1, text: dense ? '' : q.text })), b = dense ? [] : c.p.flatMap(q => q.l.slice(0, 1).map(z => ({ time: D.b[q.i][0], position: z.side > 0 ? 'belowBar' : 'aboveBar', shape: 'square', color: css('--t-info'), size: 0.5, text: z.tag })));
    const all = [...a, ...b].sort((x, y) => x.time < y.time ? -1 : x.time > y.time ? 1 : 0); if (D.marker) D.marker.setMarkers(all); else if (all.length) D.marker = createSeriesMarkers(k, all); D.dense = dense;
  };

  // ── 畫圖 ──
  function build(range = null) {
    const D = data(), up = css(PX.up), dn = css(PX.dn), last = D.b.length - 1; chart?.remove(); plot.replaceChildren(); if (chart) ro?.disconnect();
    chart = createChart(plot, {
      autoSize: true, layout: { background: { color: 'transparent' }, textColor: css('--mute'), fontSize: Math.round(12 * zoomFont), fontFamily: getComputedStyle(document.body).fontFamily, attributionLogo: false, panes: { separatorColor: css('--line'), separatorHoverColor: css('--axis') + '44' } },
      grid: { vertLines: { visible: false }, horzLines: { color: css('--grid') } }, rightPriceScale: { borderVisible: false, entireTextOnly: true, minimumWidth: narrow() ? 52 : 64 }, timeScale: { borderVisible: false, rightOffset: 3, minBarSpacing: 0.02 }, localization: { locale: 'zh-TW', dateFormat: 'yyyy/MM/dd' }, crosshair: { mode: 0 },
      handleScroll: { vertTouchDrag: false, mouseWheel: isFull() }, handleScale: { mouseWheel: isFull() },
    });
    const k = chart.addSeries(CandlestickSeries, { upColor: up, borderUpColor: up, wickUpColor: up, downColor: dn, borderDownColor: dn, wickDownColor: dn, priceLineVisible: false, priceFormat: { type: 'custom', minMove: 10 ** -dp, formatter: num } });
    k.setData(D.b.map(r => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] }))); k.priceScale().applyOptions({ mode: st.log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal, scaleMargins: { top: 0.08, bottom: 0.06 } });
    const pts = v => v.map((x, i) => x == null ? { time: D.b[i][0] } : { time: D.b[i][0], value: x });
    const addLine = (v, color, pane = 0, o = {}) => { const s = chart.addSeries(LineSeries, { color: C(color), lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...o }, pane); s.setData(pts(v)); return s; };
    const cb = document.documentElement.dataset.color === 'cb'; for (const m of D.ma) addLine(m.v, m.color, 0, cb && m.n >= 120 ? { lineStyle: m.n === 240 ? LineStyle.Dotted : LineStyle.LargeDashed } : {}); if (D.boll) for (const q of ['up', 'dn']) addLine(D.boll[q], '--c0', 0, { lineStyle: LineStyle.Dashed, lineWidth: 1 });
    if (st.mark) for (const l of lines) if (l.p > 0) k.createPriceLine({ price: l.p, color: C(l.color), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.title });
    // 除權息：當天參考價會往下調，標出來才不會誤以為是大跌
    if (st.ex) { const at = new Map(); for (const e of exDays(bars, factor)) at.set(slotOf(D.b, e.date), e); if (at.size) createSeriesMarkers(k, [...at].sort((a, b) => a[0] - b[0]).map(([i]) => ({ time: D.b[i][0], position: 'belowBar', shape: 'circle', color: css('--mute'), size: 0.4, text: narrow() ? '' : '權息' }))); D.ex = at; }

    D.play = playMarks(D); paintMarks(D, k, false);

    // 副圖
    const fmt = { type: 'custom', minMove: 0.01, formatter: short }, tone = { sign: (v) => v >= 0 ? up : dn, candle: (v, i) => (i ? D.close[i] >= D.close[i - 1] : D.b[i][4] >= D.b[i][1]) ? up + 'bb' : dn + 'bb' };
    D.sub = D.panels.map((pid, j) => {
      const p = PANEL[pid], out = p.calc(D.ctx); let first = null;
      for (const s of out) {
        const o = { priceLineVisible: false, lastValueVisible: false, priceFormat: fmt, ...(p.range ? { autoscaleInfoProvider: () => ({ priceRange: { minValue: p.range[0], maxValue: p.range[1] } }) } : {}) };
        if (s.type === 'bar') { const h = chart.addSeries(HistogramSeries, o, j + 1); h.setData(s.v.map((v, i) => v == null ? { time: D.b[i][0] } : { time: D.b[i][0], value: v, color: tone[s.tone](v, i) })); first ??= h; } else first ??= addLine(s.v, s.color, j + 1, o); if (s.type === 'line' && first && s !== out[0]) addLine(s.v, s.color, j + 1, o);
      }
      for (const m of p.marks || []) first.createPriceLine({ price: m, color: css('--axis'), lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
      first.priceScale().applyOptions({ mode: PriceScaleMode.Normal, entireTextOnly: true, scaleMargins: { top: 0.28, bottom: 0.04 } }); return { p, out };
    });
    chart.panes().forEach((p, i) => p.setStretchFactor(i ? 1.25 : 5));
    k.attachPrimitive(layer(D)); S = { D, k, last };

    // 每個副圖左上角：可以換指標的選單＋目前數值
    const byGroup = D.ok.reduce((m, p) => ((m[p.group] ??= []).push(p), m), {});
    D.panels.forEach((pid, j) => { const h = document.createElement('div'); h.className = 'kc-ph'; h.innerHTML = D.easy ? `<b>${esc(PANEL[pid].name)}</b><span class="num"></span>` : `<select aria-label="第 ${j + 1} 個副圖" style="--n:${[...PANEL[pid].name].reduce((s, c) => s + (c < '\u2e80' ? 0.65 : 1), 0)}">${Object.entries(byGroup).map(([g, l]) => `<optgroup label="${g}">${l.map(p => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}${D.panels.length > 1 ? '<option value="">移除這個副圖</option>' : ''}</select><span class="num"></span>`; if (!D.easy) $('select', h).onchange = e => { const v = e.target.value, next = [...D.panels]; if (v) next[j] = v; else next.splice(j, 1); st.panels = next; keep(); build(view()); menus(); }; plot.append(h); });
    ro = new ResizeObserver(place); ro.observe(plot); requestAnimationFrame(place);
    if (range) chart.timeScale().setVisibleLogicalRange(range); else span();
    // 縮得很小時字會疊在一起，只留箭頭
    if (D.play.m.length || D.play.p.length) chart.timeScale().subscribeVisibleLogicalRangeChange(r => { const t = !!r && r.to - r.from > (narrow() ? 140 : 320); if (t !== D.dense) paintMarks(D, k, t); });
    chart.subscribeCrosshairMove(e => { if (tool && draft && e.point && e.paneIndex === 0) { draft.b = pick(e, true); S.redraw?.(); } show(e.point && e.logical != null ? Math.max(0, Math.min(last, e.logical)) : null); });
    chart.subscribeClick(click); chart.subscribeDblClick(() => { if (!tool) span(); });
    // 自己拖曳或縮放之後，範圍按鈕就不該還亮著
    chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && aim && (Math.abs(r.from - aim.from) > 2 || Math.abs(r.to - aim.to) > 2)) { aim = null; lit(null); } });
    G('how').innerHTML = D.sub.map(({ p }) => `<dt>${esc(p.name)}</dt><dd>${esc(p.how)}</dd>`).join(''); show(null);
  }
  const place = () => { if (!chart) return; const t = plot.getBoundingClientRect().top, ax = chart.priceScale('right').width() + 6; chart.panes().slice(1).forEach((p, j) => { const e = p.getHTMLElement(), h = $$('.kc-ph', plot)[j]; if (e && h) { h.style.top = e.getBoundingClientRect().top - t + 2 + 'px'; h.style.right = ax + 'px'; } }); };
  const view = () => { const r = chart?.timeScale().getVisibleLogicalRange(); return r ? { from: r.from, to: r.to } : null; };
  const wantSpan = () => st.span[st.unit] ?? (narrow() ? { D: 3, W: 12, M: 36 } : { D: 6, W: 36, M: 60 })[st.unit]; let aim = null;
  const lit = m => $$('[data-span]', root).forEach(x => x.setAttribute('aria-pressed', m != null && +x.dataset.span === m));
  function span(m = wantSpan()) { const b = S?.D.b || data().b, a = m ? slotOf(b, monthsBack(b.at(-1)[0], m)) : 0; aim = { from: a - 0.5, to: b.length + Math.max(1, (b.length - a) * 0.03) }; chart.timeScale().setVisibleLogicalRange(aim); lit(m); }
  function zoom(f) { const r = view(), len = S.D.b.length; if (!r) return; const w = r.to - r.from, nw = Math.max(12, Math.min(len + 6, w * f)), to = r.to >= len - 1 ? r.to : (r.from + r.to) / 2 + nw / 2; aim = null; chart.timeScale().setVisibleLogicalRange({ from: to - nw, to }); lit(null); }

  // ── 數值列 ──
  function show(i) {
    const { D, last } = S, unit = p => opt.units?.[p.id] ?? opt.units?.[p.unit] ?? (p.unit === 'pct' ? '%' : ''); cursor = i; const j = i ?? last, r = D.b[j], p = D.b[j - 1]?.[4], c = p ? (r[4] / p - 1) * 100 : null, amp = p ? (r[2] - r[3]) / p * 100 : null, small = narrow(), T = v => small ? px(v) : full(v), t = v => `<b class="${p ? cls(v - p) : ''}">${T(v)}</b>`, y0 = D.b[last][0].slice(0, 4), from = st.unit === 'D' ? null : bars[(D.end[j - 1] ?? -1) + 1][0], e = D.ex?.get(j), real = st.adj && hasAdj ? bars[st.unit === 'D' ? j : D.end[j]]?.[4] : null;
    const op = `<span>開 ${t(r[1])}</span>`, hl = `<span>高 ${t(r[2])}</span><span>低 ${t(r[3])}</span>`, pct = c == null ? '' : `<span class="${cls(c)}"><b>${c > 0 ? '▲' : c < 0 ? '▼' : ''} ${Math.abs(c).toFixed(2)}%</b></span>`, when = st.unit === 'M' ? r[0].slice(0, 7).replace('-', '/') : r[0].slice(0, 4) === y0 ? r[0].slice(5).replace('-', '/') : r[0].slice(2).replaceAll('-', '/');
    const note = `${real != null && Math.abs(real - r[4]) > 0.005 ? `<span class="mute">當時實際收 ${full(real)}</span>` : ''}${e ? `<span class="mute">除權息（還原 ${e.pct.toFixed(1)}%）</span>` : ''}${st.unit === 'D' && r[5] && r[1] === r[4] && r[2] === r[3] && Math.abs(c) < 9 ? '<span class="mute">來源只有收盤價</span>' : ''}`;
    // 手機只占一行：先寫收盤和漲跌，放不下的整項不顯示；補充說明疊在圖的左上角，圖才不會上下跳
    G('ex').hidden = !small || !note; G('ex').innerHTML = small ? note : ''; G('read').classList.toggle('tight', small && (innerWidth < 380 || r[4] >= 10000 || when.length > 5));
    G('read').innerHTML = small ? `<span>${when}</span><span>收 ${t(r[4])}</span>${pct}${hl}${op}` : `<span>${from && from !== r[0] ? `${esc(from.replaceAll('-', '/'))}～${esc(r[0].slice(5).replace('-', '/'))}` : `${esc(r[0].replaceAll('-', '/'))}（${DAYS[new Date(r[0] + 'T00:00:00Z').getUTCDay()]}）`}</span>${op}${hl}<span>收 ${t(r[4])}</span>${pct}${c == null ? '' : `<span>振幅 ${amp.toFixed(1)}%</span>`}${r[5] ? `<span>量 ${short(r[5])}${esc(opt.volUnit || '')}</span>` : ''}${note}`;
    G('ma').innerHTML = D.ma.map(m => `<span><i style="background:${V(m.color)}"></i>${maName(m.n, st.unit)} ${m.v[j] == null ? '—' : T(m.v[j])}${m.v[j] != null && m.v[j - 1] != null ? (m.v[j] >= m.v[j - 1] ? '↑' : '↓') : ''}</span>`).join('') + (D.boll ? `<span><i style="background:var(--c0)"></i>布林 ${D.boll.up[j] == null ? '—' : `${T(D.boll.dn[j])}～${T(D.boll.up[j])}`}</span>` : '');
    $$('.kc-ph>span', plot).forEach((el, k) => { el.innerHTML = D.sub[k].out.map(s => { const v = s.v[j]; return `<span>${s.color ? `<i style="background:${V(s.color)}"></i>` : ''}${D.sub[k].out.length > 1 && s.name !== D.sub[k].p.name ? `<em${s.sn ? ' class="wide"' : ''}>${esc(s.name)}</em>${s.sn ? `<em class="thin">${esc(s.sn)}</em>` : ''} ` : ''}<b class="${s.tone === 'sign' ? cls(v) : ''}">${v == null ? '沒有資料' : (s.tone === 'sign' && v > 0 ? '+' : '') + short(v) + unit(D.sub[k].p)}</b></span>`; }).join(''); });
  }

  // ── 畫線圖層：可視範圍的最高最低、使用者畫的線 ──
  const priceAt = q => q.d && st.adj ? q.p * (factor[indexOf(bars, q.d)] ?? 1) : q.p; // 兩點的圖形存原始價，切換還原時跟著走
  function layer(D) {
    let ch = null, sr = null, req = () => {}; const X = i => ch.timeScale().logicalToCoordinate(i), Y = p => sr.priceToCoordinate(p);
    const place2 = s => { const q = z => ({ x: s.t === 'h' ? 0 : X(slotOf(D.b, z.d)), y: Y(s.t === 'h' ? z.p : priceAt(z)) }), a = q(s.a), b = s.b ? q(s.b) : null; return [a, b].some(z => z && (z.x == null || z.y == null)) ? null : { ...s, a, b, s }; };
    const draw = target => target.useMediaCoordinateSpace(({ context: c, mediaSize: { width: W, height: H } }) => {
      c.save(); c.font = `${Math.round(12 * zoomFont)}px ` + getComputedStyle(document.body).fontFamily; c.textBaseline = 'middle';
      const label = (t, x, y, color, align = 'left') => { const w = c.measureText(t).width, x0 = align === 'right' ? x - w - 8 : align === 'center' ? x - w / 2 - 4 : x; c.fillStyle = css('--glass'); c.fillRect(x0, y - 9 * zoomFont, w + 8, 18 * zoomFont); c.fillStyle = color; c.fillText(t, x0 + 4, y); };
      const stroke = (a, b, color, w = 1.5, dash = []) => { c.strokeStyle = color; c.lineWidth = w; c.setLineDash(dash); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]); };
      if (st.tag) {
        const r = ch.timeScale().getVisibleLogicalRange(); if (r) { const a = Math.max(0, Math.ceil(r.from)), z = Math.min(D.b.length - 1, Math.floor(r.to)); let hi = a, lo = a; for (let i = a; i <= z; i++) { if (D.b[i][2] > D.b[hi][2]) hi = i; if (D.b[i][3] < D.b[lo][3]) lo = i; } if (z > a) for (const [i, p, up] of [[hi, D.b[hi]?.[2], 1], [lo, D.b[lo]?.[3], 0]]) { const x = X(i), y = Y(p); if (x == null || y == null) continue; const right = x < W / 2, yy = Math.max(10, Math.min(H - 10, y + (up ? -4 : 6))); stroke({ x, y }, { x: x + (right ? 18 : -18), y: yy }, css('--c0'), 1); label(`${num(p)}（${D.b[i][0].slice(st.unit === 'D' && z - a < 230 ? 5 : 2).replaceAll('-', '/')}）`, x + (right ? 18 : -18), yy, css('--ink'), right ? 'left' : 'right'); } }
      }
      const one = s => {
        const v = place2(s); if (!v) return; const on = s.id === sel, color = css(on ? '--mark2' : '--mark'), dot = q => { c.fillStyle = color; c.beginPath(); c.arc(q.x, q.y, 4, 0, 7); c.fill(); };
        if (s.t === 'h') { stroke({ x: 0, y: v.a.y }, { x: W, y: v.a.y }, color, on ? 2 : 1.5); label(num(s.a.p), 6, v.a.y - 11, color); return; }
        if (!v.b) { dot(v.a); return; }
        if (s.t === 'l') { const [a, b] = ordered(v.a, v.b), e = extend(a, b, W); stroke(a, b, color, on ? 2.5 : 2); stroke(b, e, color, 1.5, [5, 4]); dot(a); dot(b); }
        if (s.t === 'f') { const x = Math.min(v.a.x, v.b.x), pa = priceAt(s.a), pb = priceAt(s.b); stroke(v.a, v.b, color, 1, [3, 3]); for (const l of fibLevels(pa, pb)) { const y = Y(l.p); if (y == null) continue; stroke({ x, y }, { x: W, y }, color, l.r === 0.5 || l.r === 0.618 || l.r === 0.382 ? 1.5 : 0.75); label(`${(l.r * 100).toFixed(1).replace('.0', '')}%　${num(l.p)}`, Math.max(4, x + 4), y - 9, color); } }
        if (s.t === 'r') { const pa = priceAt(s.a), pb = priceAt(s.b), m = measure(pa, pb, slotOf(D.b, s.a.d), slotOf(D.b, s.b.d)), good = m.pct >= 0, col = css(good ? PX.up : PX.dn); c.fillStyle = col + '2e'; c.fillRect(Math.min(v.a.x, v.b.x), Math.min(v.a.y, v.b.y), Math.abs(v.b.x - v.a.x), Math.abs(v.b.y - v.a.y)); stroke(v.a, v.b, col, 1.5); dot(v.a); dot(v.b); label(`${good ? '+' : ''}${m.pct.toFixed(1)}%　${good ? '+' : ''}${full(m.diff)}　${m.bars} 根`, Math.max(70, Math.min(W - 90, (v.a.x + v.b.x) / 2)), Math.max(12, Math.min(v.a.y, v.b.y) - 12), css('--ink'), 'center'); }
      };
      for (const s of ink) one(s); if (ruler) one(ruler); if (draft) one(draft); c.restore();
    });
    const v = [{ zOrder: () => 'top', renderer: () => ({ draw }) }];
    return { attached(p) { ch = p.chart; sr = p.series; req = p.requestUpdate; queueMicrotask(() => { if (S) { S.redraw = req; S.screen = () => ink.map(place2).filter(Boolean); } }); }, detached() { ch = null; }, updateAllViews() {}, paneViews: () => ch ? v : [] };
  }
  // 點擊位置 → 日期與價格（會吸附到附近的開高低收）
  function pick(e, soft = false) { const { D, k, last } = S, i = Math.max(0, Math.min(last, Math.round(chart.timeScale().coordinateToLogical(e.point.x) ?? last))), raw = k.coordinateToPrice(e.point.y), p = snap(D.b[i], e.point.y, q => k.priceToCoordinate(q), soft ? 8 : 12) ?? raw, d = D.b[i][0]; return { d, p: tool === 'h' ? p : p / (st.adj ? factor[indexOf(bars, d)] ?? 1 : 1) }; }
  function click(e) {
    if (!e.point) return; if ((e.paneIndex ?? 0) !== 0) { if (!tool && matchMedia('(pointer:coarse)').matches) peek(e); return; } ruler = null;
    if (tool) {
      const q = pick(e); if (!(q.p > 0)) return;
      if (TOOLS[tool].points === 1) finish({ t: tool, a: q }); else if (!draft) { draft = { t: tool, a: q, b: null }; ask('再點第二個位置'); } else finish({ t: tool, a: draft.a, b: q });
      S.redraw?.(); return;
    }
    const touch = matchMedia('(pointer:coarse)').matches, got = hit(S.screen?.() || [], e.point, plot.clientWidth, touch ? 16 : 9); select(got); S.redraw?.(); if (touch && !got) peek(e);
  }
  // 觸控：點一下看那一天的數值，再點同一天取消
  function peek(e) { const { D, k, last } = S, i = Math.max(0, Math.min(last, Math.round(chart.timeScale().coordinateToLogical(e.point.x) ?? last))); if (i === peeked) { peeked = null; chart.clearCrosshairPosition(); show(null); } else { peeked = i; chart.setCrosshairPosition(D.b[i][4], D.b[i][0], k); show(i); } }
  function finish(s) { s.id = Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); draft = null; if (s.t === 'r') { ruler = s; } else { ink = [...ink, s].slice(-40); saveInk(); } setTool(null); if (s.t !== 'r') select(s.id); }
  function setTool(t) { tool = t; draft = null; if (t) { ruler = null; select(null); } plot.classList.toggle('drawing', !!t); if (t) ask(TOOLS[t].hint); else say(''); S.redraw?.(); }
  const ask = t => { const h = G('hint'); h.hidden = false; h.innerHTML = `<span>${esc(t)}</span><button data-do="stop">取消</button>`; };
  function select(i) {
    sel = i; const s = ink.find(x => x.id === i), h = G('hint'); if (!s) { if (!tool) say(''); return; }
    h.hidden = false; h.innerHTML = `<span>已選取${TOOLS[s.t].name}</span>${s.t === 'h' && onAlert ? '<button data-ink="alert">到這個價位提醒我</button>' : ''}<button data-ink="del">刪除</button><button data-ink="ok">完成</button>`;
    $$('[data-ink]', h).forEach(b => b.onclick = () => { if (b.dataset.ink === 'alert') onAlert(+s.a.p.toFixed(dp)); if (b.dataset.ink === 'del') remove(s.id); else select(null); S.redraw?.(); });
  }
  const remove = i => { ink = ink.filter(x => x.id !== i); saveInk(); select(null); S.redraw?.(); };

  // ── 工具列 ──
  function menus() {
    $$('[data-unit]', root).forEach(b => b.setAttribute('aria-pressed', b.dataset.unit === st.unit)); const cur = wantSpan(); $('[data-do=adj]', root)?.setAttribute('aria-pressed', !!st.adj);
    G('span').innerHTML = SPAN[st.unit].map(([t, m]) => `<button data-span="${m}" aria-pressed="${!!aim && cur === m}">${t}</button>`).join('');
    G('opt').innerHTML = `<fieldset><legend>均線</legend>${MA.map(m => `<label class="ck"><input type="checkbox" data-ma="${m.n}" ${st.ma.includes(m.n) ? 'checked' : ''}><i style="background:${V(m.color)}"></i>${m.n} ${UNIT[st.unit]}${maName(m.n, st.unit) !== `${m.n} ${UNIT[st.unit]}` ? `（${maName(m.n, st.unit)}）` : ''}</label>`).join('')}</fieldset>
      <fieldset><legend>主圖</legend>${[['boll', '布林通道（20, 2）'], ['log', '對數刻度（看長期）'], ...(hasAdj ? [['ex', '標示除權息']] : []), ['tag', '標示最高最低價'], ...(lines.length ? [['mark', '顯示停損與成本線']] : [])].map(([k, t]) => `<label class="ck"><input type="checkbox" data-opt="${k}" ${st[k] ? 'checked' : ''}>${t}</label>`).join('')}</fieldset>
      <fieldset><legend>副圖</legend><span class="row" style="flex-wrap:nowrap;gap:8px"><button data-do="more" ${S?.D.panels.length >= 4 ? 'disabled' : ''}>多加一個</button><button data-do="less" ${S?.D.panels.length <= 1 ? 'disabled' : ''}>拿掉一個</button></span><small>副圖左上角可以換成別的指標</small></fieldset>`;
    G('play').innerHTML = `<fieldset><legend>把買賣點畫在圖上</legend>${[['', '不畫'], ...RULES.map(r => [r.id, r.name])].map(([k, t]) => `<label class="ck"><input type="radio" name="${id}-rule" data-rule="${k}" ${st.rule === k ? 'checked' : ''}>${esc(t)}${opt.grades?.[k] ? ` <small class="${GRADES[opt.grades[k]][1]}">${GRADES[opt.grades[k]][0]}</small>` : ''}</label>`).join('')}</fieldset><fieldset><legend>K 線型態</legend><label class="ck"><input type="checkbox" data-opt="pat" ${st.pat ? 'checked' : ''}>標出近一年的型態（日線）</label></fieldset><small>沒有一種穩賺。先看<a href="#learn">策略教室</a>的成績再決定要不要用。</small>`;
  }
  const isFull = () => root.classList.contains('full');
  function setFull(on, push = true) { if (on === isFull()) return; root.classList.toggle('full', on); const fb = $('[data-do=full]', root); fb.innerHTML = on ? '離開' : FULL; fb.setAttribute('aria-label', on ? '離開全螢幕' : '全螢幕'); document.documentElement.classList.toggle('kc-lock', on); chart?.applyOptions({ handleScroll: { mouseWheel: on }, handleScale: { mouseWheel: on } }); if (on && push) history.pushState({ kc: id }, ''); if (!on && push && history.state?.kc === id) history.back(); requestAnimationFrame(place); if (on) plot.focus({ preventScroll: true }); }
  const back = () => { if (isFull()) { setFull(false, false); } };
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return; const d = b.dataset;
    if (d.unit) { st.unit = d.unit; keep(); build(); menus(); span(); }
    else if (d.span != null) { st.span = { ...st.span, [st.unit]: +d.span }; keep(); span(+d.span); }
    else if (d.tool) { setTool(d.tool); b.closest('details').open = false; plot.focus({ preventScroll: true }); }
    else if (d.nav) { wantFull = isFull(); nav(+d.nav); }
    else if (d.do === 'close') b.closest('details').open = false; else if (d.do === 'tools') { st.open = !st.open; keep(); tools(st.open); } else if (d.do === 'stop') { setTool(null); plot.focus({ preventScroll: true }); } else if (d.do === 'adj') { st.adj = !st.adj; keep(); build(view()); menus(); }
    else if (d.do === 'in') zoom(0.65); else if (d.do === 'out') zoom(1.55); else if (d.do === 'full') setFull(!isFull()); else if (d.do === 'exit') setFull(false);
    else if (d.do === 'clear') { if (!ink.length) return say('這檔還沒有畫線'); if (d.sure) { ink = []; saveInk(); select(null); delete d.sure; b.textContent = '清除全部畫線'; S.redraw?.(); } else { d.sure = 1; b.textContent = `確定清除 ${ink.length} 個`; setTimeout(() => { if (d.sure) { delete d.sure; b.textContent = '清除全部畫線'; } }, 3000); } }
    else if (d.do === 'more') { const next = S.D.ok.find(p => !S.D.panels.includes(p.id)); if (next) { st.panels = [...S.D.panels, next.id].slice(0, 4); keep(); build(view()); menus(); } }
    else if (d.do === 'norule') { st.rule = ''; keep(); build(view()); menus(); }
    else if (d.do === 'less') { st.panels = S.D.panels.slice(0, -1); keep(); build(view()); menus(); }
  });
  root.addEventListener('change', e => { const d = e.target.dataset; if (d.ma) { const v = +d.ma; st.ma = e.target.checked ? [...st.ma, v].sort((a, b) => a - b) : st.ma.filter(x => x !== v); } else if (d.rule != null) { st.rule = d.rule; e.target.closest('details').open = false; } else if (d.opt) st[d.opt] = e.target.checked; else return; keep(); build(view()); });
  plot.addEventListener('keydown', e => {
    if (e.target !== plot) return; const { D, k, last } = S, i = cursor ?? last, move = j => { j = Math.max(0, Math.min(last, j)); const r = view(); if (r && (j < r.from + 1 || j > r.to - 1)) { const w = r.to - r.from, f = j < r.from + 1 ? j - 1 : j - w + 1; chart.timeScale().setVisibleLogicalRange({ from: f, to: f + w }); } chart.setCrosshairPosition(D.b[j][4], D.b[j][0], k); show(j); const c = j ? (D.b[j][4] / D.b[j - 1][4] - 1) * 100 : 0; G('live').textContent = `${D.b[j][0]} 收 ${full(D.b[j][4])}，${c >= 0 ? '漲' : '跌'} ${Math.abs(c).toFixed(2)}%`; };
    const act = { ArrowLeft: () => move(i - (e.shiftKey ? 10 : 1)), ArrowRight: () => move(i + (e.shiftKey ? 10 : 1)), Home: () => move(0), End: () => move(last), '+': () => zoom(0.65), '=': () => zoom(0.65), '-': () => zoom(1.55), Delete: () => sel && remove(sel), Backspace: () => sel && remove(sel) }[e.key]; if (act) { e.preventDefault(); act(); }
  });
  const esckey = e => { if (e.key !== 'Escape') return; const m = $('details.menu[open]', root); if (m) { m.open = false; $('summary', m).focus(); } else if (tool || draft || sel || ruler) { setTool(null); ruler = null; select(null); S.redraw?.(); } else if (isFull()) setFull(false); };
  const outside = e => $$('details.menu[open]', root).forEach(m => { if (!m.contains(e.target)) m.open = false; });
  // 滾輪：沒按 Ctrl 時頁面照常捲動；按著 Ctrl 才縮放，左右滑則移動圖。全螢幕時直接縮放
  let told = false; const wheel = e => { if (isFull() || !S) return; if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY > 0 ? 1.18 : 0.85); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); const r = view(), w = r.to - r.from, dx = e.deltaX / plot.clientWidth * w; if (r.to + dx < S.last + w * 0.5 && r.from + dx > -w * 0.5) chart.timeScale().setVisibleLogicalRange({ from: r.from + dx, to: r.to + dx }); } else if (!told && !tool) { told = true; say('按住 Ctrl 再滾，可以放大縮小'); setTimeout(() => { if (!tool && !sel) say(''); }, 1800); } };
  plot.addEventListener('wheel', wheel, { passive: false }); const look = () => { build(view()); menus(); }; addEventListener('dd:look', look);
  addEventListener('keydown', esckey); addEventListener('popstate', back); document.addEventListener('pointerdown', outside); plot.addEventListener('pointermove', e => { if (e.buttons) place(); });

  tools(!!st.open); menus(); build(); menus(); if (wantFull) { wantFull = false; setFull(true); }
  return {
    // 籌碼晚一步載入時，補上資料重畫，不動目前的縮放位置
    update(o = {}) { if ('chip' in o) chip = o.chip; if ('big' in o) big = o.big; if ('lines' in o) lines = o.lines; if ('ref' in o) ref = o.ref; if ('rule' in o) { st.rule = o.rule; keep(); } if ('pat' in o) { st.pat = o.pat; keep(); } if (o.panels && !saved.panels) st.panels = o.panels.slice(0, narrow() ? 2 : 3); build(view()); menus(); },
    destroy() { removeEventListener('dd:look', look); removeEventListener('keydown', esckey); removeEventListener('popstate', back); document.removeEventListener('pointerdown', outside); document.documentElement.classList.remove('kc-lock'); ro?.disconnect(); chart?.remove(); chart = null; },
  };
}
