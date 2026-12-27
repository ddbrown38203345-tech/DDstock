// K 線圖元件：日／週／月線、寬螢幕並排、縮放拖曳、十字線數值、均線與布林、1～4 個可換的副圖、畫線、除權息標記、全螢幕。
// 計算都在 core/（kbars、panels、ink），這個檔只負責畫面與操作。
import { createChart, createSeriesMarkers, CandlestickSeries, HistogramSeries, LineSeries, LineStyle, PriceScaleMode } from './vendor/lightweight-charts.mjs';
import { $, $$, esc, n, px, md, cls, store, css, short, onDay, saveInk } from './util.js';
import { adjust, exDays, resample, roll, slotOf, indexOf } from './core/kbars.js';
import { sma, boll } from './core/indicators.js';
import { pointPrice } from './core/alarm.js';
import { PANEL, available, MA, UNIT, maName } from './core/panels.js';
import { DASHES, INKS, MIN, MOST, NEXT, TEXT, TOOLS, WIDTHS, ahead, extend, fibLevels, goal, grip, history as steps, hit, measure, odds, ordered, profile, shift, snap, tidy, turn } from './core/ink.js';
import { costOf, edge, GRADES, RULES, RULE, prep, recap, spot, stateOf, trades } from './core/strategy.js';

const SPAN = { D: [['3 月', 3], ['6 月', 6], ['1 年', 12], ['3 年', 36], ['全部', 0]], W: [['1 年', 12], ['3 年', 36], ['5 年', 60], ['全部', 0]], M: [['3 年', 36], ['5 年', 60], ['10 年', 120], ['全部', 0]] };
const DAYS = '日一二三四五六', PX = { up: '--up', dn: '--dn' }, narrow = () => innerWidth < 760, easy = () => document.documentElement.dataset.mode === 'easy';
const monthsBack = (d, m) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() - m); return t.toISOString().slice(0, 10); };
const FULL = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span class="wide">全螢幕</span>';
// 畫線工具列的圖示（20×20）
const ICON = { h: 'M3 10h14M7 8v4', l: 'M4 15L16 5M3 16h2M15 4h2', c: 'M3 11L14 4M6 16l11-7', b: 'M4 5h12v10H4z', f: 'M3 4h14M3 8h14M3 12h14M3 16h14', p: 'M4 3h12v8H4zM4 11h12v5H4zM8 7l2-2 2 2', m: 'M5 5h10M10 5v11', r: 'M3 13L13 3l4 4L7 17zM7 9l2 2M10 6l2 2', snap: 'M6 3v7a4 4 0 008 0V3M6 6h2M12 6h2', undo: 'M8 5L4 9l4 4M4 9h8a4 4 0 010 7h-2', redo: 'M12 5l4 4-4 4M16 9H8a4 4 0 000 7h2', lock: 'M6 9V7a4 4 0 018 0v2M5 9h10v7H5z', hide: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zM10 8.5v3M3 17L17 3', clear: 'M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10' };
const ico = k => `<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="${ICON[k]}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
let uid = 0, wantFull = false; // 全螢幕時切換上一檔／下一檔，換到新股票仍維持全螢幕

// 並排只記在這次開著的分頁，切換股票可以延續。不改備份或手機的偏好。
let peerUnit = '';
export function kchart(host, opt) {
  const { key, kind = 'stock', bars, factor = bars.map(() => 1), dp = 2, title = '', nav = null, onAlert = null } = opt;
  if (bars.length < 2) { host.innerHTML = '<p class="mute">這檔的歷史資料不足，還畫不出 K 線。</p>'; return { destroy() {}, update() {} }; }
  let { chip = {}, big = null, ref = null, lines = [], defaults = ['vol', 'kd'] } = opt, chart = null, ro = null, S = null, tool = null, draft = null, ruler = null, sel = null, cursor = null, peeked = null, live = null /* 正在拖曳的那個圖形 */, grab = null, looks = false;
  const saved = store.get('kc.' + kind, {}), st = { unit: 'D', ma: [5, 20, 60], boll: false, log: false, adj: true, ex: true, tag: true, mark: true, room: false, vp: false, snap: true, lock: false, hide: false, panels: defaults.slice(0, narrow() ? 2 : 3), span: {}, rule: '', pat: false, ...saved }; if (!UNIT[st.unit]) st.unit = 'D';
  const keep = () => store.set('kc.' + kind, st), tools = on => { $('.kc-bar', root).classList.toggle('open', on); $('[data-do=tools]', root).setAttribute('aria-expanded', on); }, hasAdj = factor.some(f => Math.abs(f - 1) > 1e-4), id = `kc${++uid}`;
  // 畫線：每個動作存一步，可以復原。st.bar 是工具列開著沒有，沒選過時電腦打開、手機收起來
  let ink = store.get('ink.' + key, []);
  const past = steps(ink), barOn = () => st.bar ?? !narrow();
  function showError(error) {
    select(null);
    say(error);
    S?.redraw?.();
  }
  function commit(change) {
    const error = saveInk(key, past, change);
    if (error) { showError(error); return false; }
    ink = past.now; inkBar(); S?.redraw?.();
    return true;
  }

  const wide = matchMedia('(min-width: 1280px)'), periods = ['D', 'W', 'M'];
  let peer = null;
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
      <button data-do="bar">畫線</button>
      <button data-do="pair" aria-pressed="false" hidden>並排看圖</button></span>
      <button data-do="full" aria-label="全螢幕">${FULL}</button>
    </div>
    <div class="kc-info"><div class="kc-read num" data-g="read"></div><div class="kc-ma num" data-g="ma"></div><div class="kc-tip" data-g="hint" role="status" hidden></div></div><div class="kc-play" data-g="said" hidden></div>
    <div class="kc-pair" data-g="compare" hidden>
      <div><b data-g="primary"></b><span>對照日 <time data-g="focus"></time></span><small>週、月取最後交易日</small></div>
      <div><span class="seg" role="group" aria-label="右圖週期">${periods.map(u => `<button data-peer="${u}" aria-label="右圖${UNIT[u]}線">${UNIT[u]}線</button>`).join('')}</span><span class="num" data-g="peer"></span></div>
    </div>
    <div class="kc-wrap"><div class="kc-ink pro" role="toolbar" aria-label="畫線工具" data-g="ink" hidden></div><div class="kc-ex num" data-g="ex" hidden></div><div class="kc-plot" tabindex="0" role="group" aria-label="K 線圖。左右方向鍵移動十字線，加減鍵縮放，Esc 取消"></div><div class="kc-other" role="group" aria-label="右圖" hidden></div></div>
    <p class="sr" aria-live="polite" data-g="live"></p>
    <div class="kc-foot"><details class="kc-how"><summary>現在這些副圖怎麼看</summary><dl data-g="how"></dl></details><small>圖表元件：<a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a></small></div>
  </div>`;
  const root = $('.kc', host), plot = $('.kc-plot', root), G = k => $(`[data-g="${k}"]`, root), say = t => { const h = G('hint'); h.hidden = !t; h.textContent = t || ''; }, C = c => c.startsWith('--') ? css(c) : c, V = c => c.startsWith('--') ? `var(${c})` : c, zoomFont = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
  // 同一格價軸每次重畫都會格式化多次。只記本圖最近一批數字，確保格式仍與全站一致。
  const reuse = format => {
    const cache = new Map();
    return v => {
      if (cache.has(v)) return cache.get(v);
      if (cache.size >= 2048) cache.clear();
      const label = format(v); cache.set(v, label); return label;
    };
  };
  const num = reuse(v => n(v, Math.abs(v) >= 10000 ? Math.min(dp, 0) : dp)), full = reuse(v => n(v, dp)), brief = reuse(short);

  // ── 資料：還原 → 換週期 → 指標 ──
  function data(unit = st.unit) {
    const room = st.room && !easy();
    const base = st.adj ? adjust(bars, factor) : bars, { bars: b, end } = resample(base, unit), close = b.map(r => r[4]);
    const ctx = { bars: b, end, days: bars.length, unit, chip, big, ref: ref ? roll(ref, end, 'last') : null, volName: opt.volName }, ok = available(ctx), E = easy();
    const panels = (E ? ['vol'] : st.panels).filter(p => ok.some(x => x.id === p)); if (!panels.length) panels.push(ok[0].id);
    return { b, end, close, ctx, ok, panels, easy: E, next: room ? ahead(b.at(-1)[0], unit, narrow() ? 12 : 24) : [], ma: (E ? [20, 60] : st.ma).map(k => ({ ...MA.find(m => m.n === k), v: sma(close, k) })), boll: st.boll && !E ? boll(close) : null };
  }

  // ── 策略：把一種規則在這檔的買賣點畫出來。一律用還原日線算，週線和月線標在那一週、那一月 ──
  let X = null; const cost = { ...costOf(kind), from: opt.on ? Math.max(0, bars.findIndex(b => b[0] >= opt.on)) : 0 }, pts = () => X ??= prep(adjust(bars, factor)), day = d => d.replaceAll('-', '/');
  function playMarks(D) {
    const out = [], say2 = G('said'), r = D.easy ? null : RULE[st.rule]; say2.hidden = !r;
    if (r) {
      const x = pts(), T = trades(x, r, cost), q = recap(T, x, cost), s = stateOf(T, x), g = opt.grades?.[r.id];
      for (const t of T) { if (!t.wait) out.push([x.d[t.i], 1, '買']); if (!t.wait && !t.open) out.push([x.d[t.x], 0, `賣 ${t.r > 0 ? '+' : ''}${(t.r * 100).toFixed(0)}%`]); }
      const at = s.k === 'hold' || s.k === 'none' ? edge(adjust(bars, factor), r, s.k === 'hold' ? 'sell' : 'buy', cost.cap ?? 0.1) : null, now4 = bars.at(-1)[4], near = !at || at.now ? '' : `明天收盤${at.up ? '到' : '跌到'} ${num(at.p)} ${at.up ? '以上' : '以下'}，就會出現${s.k === 'hold' ? '賣出' : '買進'}訊號（離現在 ${at.up ? '+' : ''}${((at.p / now4 - 1) * 100).toFixed(1)}%）。`;
      const pc = v => `<b class="num ${cls(v)}">${v > 0 ? '+' : ''}${n(v * 100, Math.abs(v) < 1 ? 1 : 0)}%</b>`, short2 = { buy: '<b class="good">買進訊號</b>', sell: '<b class="serious">賣出訊號</b>', hold: `抱著 ${pc(s.r || 0)}`, none: '現在空手' }[s.k], now = { buy: `<b class="good">${onDay(bars.at(-1)[0])}出現買進訊號</b>，隔天開盤才買`, sell: `<b class="serious">${onDay(bars.at(-1)[0])}出現賣出訊號</b>，這次 ${pc(s.r || 0)}`, hold: `照規則還抱著，${day(s.d || '')} 買進到現在 ${pc(s.r || 0)}`, none: s.d ? `現在空手，上次 ${day(s.d)} 賣出 ${pc(s.r)}` : '現在空手' }[s.k];
      say2.innerHTML = `<details${narrow() ? '' : ' open'}><summary><b>${esc(r.name)}</b>　${short2}</summary><p>${g ? `<span class="tag ${{ good: 'buy', small: 'watch', none: '', bad: 'avoid' }[g]}">全市場${GRADES[g][0]}</span> ` : ''}${q.from && q.n + (s.k === 'hold') ? `${day(q.from).slice(0, 7)} 到現在做了 ${q.n} 次、贏 ${q.win} 次。連續照做 ${pc(q.sum)}，一直抱著 ${pc(q.hold)}。${now}。` : q.from ? `這檔還沒有出現過完整的一次買賣。${now}。` : '這檔掛牌不到一年，還不能試算。'}${near}<a href="#r-${r.id}">這個策略怎麼用</a></p></details><button data-do="norule" aria-label="不畫策略">✕</button>`;
    }
    const m = out.map(([d, buy, text]) => ({ i: slotOf(D.b, d), buy, text })), p = !st.pat || D.easy || st.unit !== 'D' ? [] : spot(pts(), 250).map(([i, l]) => ({ i, l }));
    return { m, p };
  }
  const paintMarks = (D, k, dense) => {
    const c = D.play, a = c.m.map(q => ({ time: D.b[q.i][0], position: q.buy ? 'belowBar' : 'aboveBar', shape: q.buy ? 'arrowUp' : 'arrowDown', color: css(q.buy ? '--mark' : '--mark2'), size: 1, text: dense ? '' : q.text })), b = dense ? [] : c.p.flatMap(q => q.l.slice(0, 1).map(z => ({ time: D.b[q.i][0], position: z.side > 0 ? 'belowBar' : 'aboveBar', shape: 'square', color: css('--t-info'), size: 0.5, text: z.tag })));
    const all = [...a, ...b].sort((x, y) => x.time < y.time ? -1 : x.time > y.time ? 1 : 0); if (D.marker) D.marker.setMarkers(all); else if (all.length) D.marker = createSeriesMarkers(k, all); D.dense = dense;
  };

  // ── 畫圖 ──
  // 同一份還原設定、均線、布林、價格標記與刻度。畫線和策略仍在主圖操作。
  function candles(node, D) {
    const up = css(PX.up), dn = css(PX.dn), last = D.b.length - 1;
    const chart = createChart(node, {
      autoSize: true, layout: { background: { color: 'transparent' }, textColor: css('--mute'), fontSize: Math.round(12 * zoomFont), fontFamily: getComputedStyle(document.body).fontFamily, attributionLogo: false, panes: { separatorColor: css('--line'), separatorHoverColor: css('--axis') + '44' } },
      grid: { vertLines: { visible: false }, horzLines: { color: css('--grid') } }, rightPriceScale: { borderVisible: false, entireTextOnly: true, minimumWidth: narrow() ? 52 : 64 }, timeScale: { borderVisible: false, rightOffset: 3, minBarSpacing: 0.02 }, localization: { locale: 'zh-TW', dateFormat: 'yyyy/MM/dd' }, crosshair: { mode: 0 },
      handleScroll: { vertTouchDrag: false, mouseWheel: isFull() }, handleScale: { mouseWheel: isFull() },
    });
    const k = chart.addSeries(CandlestickSeries, { upColor: up, borderUpColor: up, wickUpColor: up, downColor: dn, borderDownColor: dn, wickDownColor: dn, priceLineVisible: false, priceFormat: { type: 'custom', minMove: 10 ** -dp, formatter: num } });
    k.setData(D.b.map(r => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] }))); k.priceScale().applyOptions({ mode: st.log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal, scaleMargins: { top: 0.08, bottom: 0.06 } });
    const pts = v => v.map((x, i) => x == null ? { time: D.b[i][0] } : { time: D.b[i][0], value: x });
    const addLine = (v, color, pane = 0, o = {}) => { const s = chart.addSeries(LineSeries, { color: C(color), lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...o }, pane); s.setData(pts(v)); return s; };
    const cb = document.documentElement.dataset.color === 'cb'; for (const m of D.ma) addLine(m.v, m.color, 0, cb && m.n >= 120 ? { lineStyle: m.n === 240 ? LineStyle.Dotted : LineStyle.LargeDashed } : {}); if (D.boll) for (const q of ['up', 'dn']) addLine(D.boll[q], '--c0', 0, { lineStyle: LineStyle.Dashed, lineWidth: 1 });
    // 停損、成本、目標：順便寫離現在多遠（電腦才放得下）
    const far = p => narrow() || D.easy ? '' : ` ${p >= D.close[last] ? '+' : ''}${((p / D.close[last] - 1) * 100).toFixed(1)}%`;
    if (st.mark) for (const l of lines) if (l.p > 0) k.createPriceLine({ price: l.p, color: C(l.color), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.title + far(l.p) });
    if (D.next.length) { const w = chart.addSeries(LineSeries, { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); w.setData([...D.b.slice(-1).map(r => ({ time: r[0] })), ...D.next.map(d => ({ time: d }))]); }
    // 除權息：當天參考價會往下調，標出來才不會誤以為是大跌
    if (st.ex) { const at = new Map(); for (const e of exDays(bars, factor)) at.set(slotOf(D.b, e.date), e); if (at.size) createSeriesMarkers(k, [...at].sort((a, b) => a[0] - b[0]).map(([i]) => ({ time: D.b[i][0], position: 'belowBar', shape: 'circle', color: css('--mute'), size: 0.4, text: narrow() ? '' : '權息' }))); D.ex = at; }

    return { chart, k, addLine, up, dn, last };
  }

  function build(range = null) {
    const D = data();
    ro?.disconnect(); chart?.remove(); plot.replaceChildren();
    const main = candles(plot, D), { k, addLine, up, dn, last } = main;
    chart = main.chart;
    D.play = playMarks(D); paintMarks(D, k, false);

    // 副圖
    const fmt = { type: 'custom', minMove: 0.01, formatter: brief }, tone = { sign: (v) => v >= 0 ? up : dn, candle: (v, i) => (i ? D.close[i] >= D.close[i - 1] : D.b[i][4] >= D.b[i][1]) ? up + 'bb' : dn + 'bb' };
    D.sub = D.panels.map((pid, j) => {
      const p = PANEL[pid], out = p.calc(D.ctx); let first = null;
      if (out[0]?.type === 'band') { first = addLine(D.b.map(() => 0.5), 'transparent', j + 1, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', minMove: 1, formatter: () => '' }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 1 } }) }); first.priceScale().applyOptions({ mode: PriceScaleMode.Normal, scaleMargins: { top: 0, bottom: 0 } }); first.attachPrimitive(bands(out)); return { p, out }; }
      for (const s of out) {
        const o = { priceLineVisible: false, lastValueVisible: false, priceFormat: fmt, ...(p.range ? { autoscaleInfoProvider: () => ({ priceRange: { minValue: p.range[0], maxValue: p.range[1] } }) } : {}) };
        if (s.type === 'bar') { const h = chart.addSeries(HistogramSeries, o, j + 1); h.setData(s.v.map((v, i) => v == null ? { time: D.b[i][0] } : { time: D.b[i][0], value: v, color: tone[s.tone](v, i) })); first ??= h; } else first ??= addLine(s.v, s.color, j + 1, o); if (s.type === 'line' && first && s !== out[0]) addLine(s.v, s.color, j + 1, o);
      }
      for (const m of p.marks || []) first.createPriceLine({ price: m, color: css('--axis'), lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
      first.priceScale().applyOptions({ mode: PriceScaleMode.Normal, entireTextOnly: true, scaleMargins: { top: 0.28, bottom: 0.04 } }); return { p, out };
    });
    chart.panes().forEach((p, i) => p.setStretchFactor(!i ? 5 : D.panels[i - 1] === 'sum' ? 1.9 : 1.25));
    k.attachPrimitive(layer(D)); S = { D, k, last };
    // 重畫時沿用選取的線，提醒的方向、價格和按下去存的兩點都要跟著新圖。
    if (sel && opt.trend && ink.some(s => s.id === sel && ['l', 'c'].includes(s.t))) select(sel);

    // 每個副圖左上角：可以換指標的選單＋目前數值
    const byGroup = D.ok.reduce((m, p) => ((m[p.group] ??= []).push(p), m), {});
    D.panels.forEach((pid, j) => { const h = document.createElement('div'); h.className = 'kc-ph'; h.innerHTML = D.easy ? `<b>${esc(PANEL[pid].name)}</b><span class="num"></span>` : `<select aria-label="第 ${j + 1} 個副圖" style="--n:${[...PANEL[pid].name].reduce((s, c) => s + (c < '\u2e80' ? 0.65 : 1), 0)}">${Object.entries(byGroup).map(([g, l]) => `<optgroup label="${g}">${l.map(p => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}${D.panels.length > 1 ? '<option value="">移除這個副圖</option>' : ''}</select><span class="num"></span>`; if (!D.easy) $('select', h).onchange = e => { const v = e.target.value, next = [...D.panels]; if (v) next[j] = v; else next.splice(j, 1); st.panels = next; keep(); build(view()); menus(); }; plot.append(h); });
    ro = new ResizeObserver(place); ro.observe(plot);
    for (const pane of chart.panes()) { const row = pane.getHTMLElement(); if (row) ro.observe(row); }
    requestAnimationFrame(place);
    if (range) chart.timeScale().setVisibleLogicalRange(range); else span();
    // 縮得很小時字會疊在一起，只留箭頭
    if (D.play.m.length || D.play.p.length) chart.timeScale().subscribeVisibleLogicalRangeChange(r => { const t = !!r && r.to - r.from > (narrow() ? 140 : 320); if (t !== D.dense) paintMarks(D, k, t); });
    chart.subscribeCrosshairMove(e => { if (grab || press?.pan || peer && (peer.busy || e.point && !e.sourceEvent)) return; if (tool && draft && tool !== 'm' && e.point && e.paneIndex === 0) { draft[draft.b0 ? 'e' : 'b'] = pick(e, true); S.redraw?.(); } show(e.point && e.logical != null ? Math.max(0, Math.min(last, e.logical)) : null); });
    chart.subscribeDblClick(() => { if (!tool) span(); });
    // 自己拖曳或縮放之後，範圍按鈕就不該還亮著
    chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && aim && (Math.abs(r.from - aim.from) > 2 || Math.abs(r.to - aim.to) > 2)) { aim = null; lit(null); } });
    G('how').innerHTML = D.sub.map(({ p }) => `<dt>${esc(p.name)}</dt><dd>${esc(p.how)}</dd>`).join('') + (st.vp && !D.easy ? '<dt>分價量</dt><dd>畫面上這一段時間，每個價位成交了多少股，縮放時會重算。一天的量平均分在當天的最高到最低之間，所以是估計。它只說明很多人買在哪裡，不是買賣訊號：我們用過去的資料比過，上方有沒有大量成交，之後 20 天的漲跌沒有明顯差別。</dd>' : ''); pair(); show(null);
  }
  // 兩個週期的索引不同。以游標所在 K 棒的末交易日為基準，在另一圖找「涵蓋該日」的 K 棒。
  const side = $('.kc-other', root), toggle = $('[data-do=pair]', root);
  function pair() {
    peer?.chart.remove(); peer = null; side.replaceChildren();
    const can = wide.matches && !easy(), on = can && !!peerUnit;
    toggle.hidden = !can; toggle.setAttribute('aria-pressed', on);
    G('compare').hidden = side.hidden = !on; root.classList.toggle('paired', on);
    if (!on) return;
    if (peerUnit === st.unit) peerUnit = st.unit === 'D' ? 'W' : 'D';
    G('primary').textContent = `主圖 · ${UNIT[st.unit]}線`;
    $$('[data-peer]', root).forEach(b => { b.hidden = b.dataset.peer === st.unit; b.setAttribute('aria-pressed', b.dataset.peer === peerUnit); });
    const D = data(peerUnit), { chart: right, k, up, dn } = candles(side, D);
    peer = { D, chart: right, k }; side.setAttribute('aria-label', `${title} ${UNIT[peerUnit]}線對照圖`);
    if (D.b.some(b => b[5] > 0)) {
      const v = right.addSeries(HistogramSeries, { lastValueVisible: false, priceLineVisible: false, priceFormat: { type: 'custom', minMove: 0.01, formatter: brief } }, 1);
      v.setData(D.b.map(([time, o, , , c, value], i) => ({ time, value, color: (c >= (i ? D.close[i - 1] : o) ? up : dn) + 'bb' })));
      right.panes()[0].setStretchFactor(4);
    }
    const visible = { D: 120, W: 80, M: 48 }[peerUnit];
    right.timeScale().setVisibleLogicalRange({ from: Math.max(0, D.b.length - visible) - 0.5, to: D.b.length + 2 });
    right.subscribeCrosshairMove(e => {
      if (peer?.chart !== right || peer.busy || e.point && !e.sourceEvent) return;
      link(e.point && e.logical != null ? Math.round(e.logical) : null, true);
    });
    link(null);
  }
  function link(i, fromRight = false) {
    if (!peer || peer.busy) return;
    const source = fromRight ? peer : S, target = fromRight ? S : peer;
    const dst = fromRight ? chart : peer.chart;
    const day = i == null ? null : source.D.b[i]?.[0];
    const j = day ? slotOf(target.D.b, day) : null;
    const movement = peer.movement = {};
    peer.busy = true;
    try {
      if (j == null) dst.clearCrosshairPosition();
      else {
        const scale = dst.timeScale(), range = scale.getVisibleLogicalRange();
        // 另一張圖若已拖到別的時段，先讓目標出現在畫面內。
        if (range && (j < range.from + .5 || j > range.to - .5)) {
          const width = range.to - range.from, from = Math.max(-.5, Math.min(j - width / 2, target.D.b.length + 2 - width));
          scale.setVisibleLogicalRange({ from, to: from + width });
          // 縮放在下一幀才生效。若游標已移到別處，先前的定位就失效。
          requestAnimationFrame(() => { if (peer?.movement === movement) dst.setCrosshairPosition(target.D.close[j], target.D.b[j][0], target.k); });
        }
        dst.setCrosshairPosition(target.D.close[j], target.D.b[j][0], target.k);
      }
      if (fromRight) show(j);
      const peerIndex = day ? (fromRight ? i : j) : peer.D.b.length - 1;
      const b = peer.D.b[peerIndex], date = day || bars.at(-1)[0];
      const first = bars[(peer.D.end[peerIndex - 1] ?? -1) + 1][0], last = b[0];
      const fmt = v => v.replaceAll('-', '/'), interval = first === last ? fmt(last) : `${fmt(first)}～${fmt(first.slice(0, 4) === last.slice(0, 4) ? last.slice(5) : last)}`;
      const focus = G('focus'), read = G('peer');
      focus.dateTime = date; focus.textContent = fmt(date);
      read.dataset.end = last; read.textContent = `${interval}　收 ${full(b[4])}`;
    } finally { peer.busy = false; }
  }
  // 分隔線或視窗改變高度時才重排。一起讀完位置再一次寫回，不要每次移動滑鼠就輪流量字、改位置。
  function place() {
    if (!chart) return;
    if (S && S.readWidth !== innerWidth) {
      if ((S.readWidth < 760) !== narrow()) inkBar();
      show(cursor);
    }
    const top = plot.getBoundingClientRect().top, right = chart.priceScale('right').width() + 6 + 'px';
    const positions = chart.panes().slice(1).map(p => p.getHTMLElement()?.getBoundingClientRect().top);
    $$('.kc-ph', plot).forEach((h, j) => {
      if (positions[j] != null) h.style.top = positions[j] - top + 2 + 'px';
      h.style.right = right;
    });
  }
  const view = () => { const r = chart?.timeScale().getVisibleLogicalRange(); return r ? { from: r.from, to: r.to } : null; };
  const wantSpan = () => st.span[st.unit] ?? (narrow() ? { D: 3, W: 12, M: 36 } : { D: 6, W: 36, M: 60 })[st.unit]; let aim = null;
  const lit = m => $$('[data-span]', root).forEach(x => x.setAttribute('aria-pressed', m != null && +x.dataset.span === m));
  function span(m = wantSpan()) { const b = S?.D.b || data().b, a = m ? slotOf(b, monthsBack(b.at(-1)[0], m)) : 0; aim = { from: a - 0.5, to: b.length + (S?.D.next.length || Math.max(1, (b.length - a) * 0.03)) }; chart.timeScale().setVisibleLogicalRange(aim); lit(m); }
  function zoom(f) { const r = view(), len = S.D.b.length; if (!r) return; const w = r.to - r.from, nw = Math.max(12, Math.min(len + 6 + S.D.next.length, w * f)), to = r.to >= len - 1 ? r.to : (r.from + r.to) / 2 + nw / 2; aim = null; chart.timeScale().setVisibleLogicalRange({ from: to - nw, to }); lit(null); }

  // ── 數值列 ──
  function show(i) {
    if (peer && !peer.busy) link(i);
    if (S.readIndex === i && S.readWidth === innerWidth) return;
    S.readIndex = i; S.readWidth = innerWidth;
    const { D, last } = S, unit = p => opt.units?.[p.id] ?? opt.units?.[p.unit] ?? (p.unit === 'pct' ? '%' : ''); cursor = i; const j = i ?? last, r = D.b[j], p = D.b[j - 1]?.[4], c = p ? (r[4] / p - 1) * 100 : null, amp = p ? (r[2] - r[3]) / p * 100 : null, small = narrow(), T = v => small ? px(v) : full(v), t = v => `<b class="${p ? cls(v - p) : ''}">${T(v)}</b>`, y0 = D.b[last][0].slice(0, 4), from = st.unit === 'D' ? null : bars[(D.end[j - 1] ?? -1) + 1][0], e = D.ex?.get(j), real = st.adj && hasAdj ? bars[st.unit === 'D' ? j : D.end[j]]?.[4] : null;
    const op = `<span>開 ${t(r[1])}</span>`, hl = `<span>高 ${t(r[2])}</span><span>低 ${t(r[3])}</span>`, pct = c == null ? '' : `<span class="${cls(c)}"><b>${c > 0 ? '▲' : c < 0 ? '▼' : ''} ${Math.abs(c).toFixed(2)}%</b></span>`, when = st.unit === 'M' ? r[0].slice(0, 7).replace('-', '/') : r[0].slice(0, 4) === y0 ? r[0].slice(5).replace('-', '/') : r[0].slice(2).replaceAll('-', '/');
    const note = `${real != null && Math.abs(real - r[4]) > 0.005 ? `<span class="mute">當時實際收 ${full(real)}</span>` : ''}${e ? `<span class="mute">除權息（還原 ${e.pct.toFixed(1)}%）</span>` : ''}${st.unit === 'D' && r[5] && r[1] === r[4] && r[2] === r[3] && Math.abs(c) < 9 ? '<span class="mute">來源只有收盤價</span>' : ''}`;
    // 手機只占一行：先寫收盤和漲跌，放不下的整項不顯示；補充說明疊在圖的左上角，圖才不會上下跳
    G('ex').hidden = !small || !note; G('ex').innerHTML = small ? note : ''; G('read').classList.toggle('tight', small && (innerWidth < 380 || r[4] >= 10000 || when.length > 5));
    G('read').innerHTML = small ? `<span>${when}</span><span>收 ${t(r[4])}</span>${pct}${hl}${op}` : `<span>${from && from !== r[0] ? `${esc(from.replaceAll('-', '/'))}～${esc(r[0].slice(5).replace('-', '/'))}` : `${esc(r[0].replaceAll('-', '/'))}（${DAYS[new Date(r[0] + 'T00:00:00Z').getUTCDay()]}）`}</span>${op}${hl}<span>收 ${t(r[4])}</span>${pct}${c == null ? '' : `<span>振幅 ${amp.toFixed(1)}%</span>`}${r[5] ? `<span>量 ${brief(r[5])}${esc(opt.volUnit || '')}</span>` : ''}${note}`;
    G('ma').innerHTML = D.ma.map(m => `<span><i style="background:${V(m.color)}"></i>${maName(m.n, st.unit)} ${m.v[j] == null ? '—' : T(m.v[j])}${m.v[j] != null && m.v[j - 1] != null ? (m.v[j] >= m.v[j - 1] ? '↑' : '↓') : ''}</span>`).join('') + (D.boll ? `<span><i style="background:var(--c0)"></i>布林 ${D.boll.up[j] == null ? '—' : `${T(D.boll.dn[j])}～${T(D.boll.up[j])}`}</span>` : '');
    $$('.kc-ph>span', plot).forEach((el, k) => { const O = D.sub[k].out; if (O[0]?.type === 'band') { const v = O.map(s => s.v[j]).filter(x => x != null); el.innerHTML = `<span>${v.length ? `<b>${v.filter(x => x > 0).length}</b>／${v.length} 個偏多` : '沒有資料'}</span>`; return; } el.innerHTML = O.map(s => { const v = s.v[j]; return `<span>${s.color ? `<i style="background:${V(s.color)}"></i>` : ''}${D.sub[k].out.length > 1 && s.name !== D.sub[k].p.name ? `<em${s.sn ? ' class="wide"' : ''}>${esc(s.name)}</em>${s.sn ? `<em class="thin">${esc(s.sn)}</em>` : ''} ` : ''}<b class="${s.tone === 'sign' ? cls(v) : ''}">${v == null ? '沒有資料' : (s.tone === 'sign' && v > 0 ? '+' : '') + brief(v) + unit(D.sub[k].p)}</b></span>`; }).join(''); });
  }

  // 指標總覽：一列一個指標，偏多用漲色、偏空用跌色
  function bands(out) {
    // 這些值隨配色、字級變動時會重建，不在每一列都強制瀏覽器重新讀取樣式。
    const font = getComputedStyle(document.body).fontFamily, glass = css('--glass'), ink = css('--ink');
    let ch = null; const up = css(PX.up), dn = css(PX.dn), draw = target => target.useMediaCoordinateSpace(({ context: c, mediaSize: { height: H } }) => {
      const ts = ch.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return; const top = 26, half = ts.options().barSpacing / 2, h = (H - top - 2) / out.length, a = Math.max(0, Math.floor(r.from)), z = Math.min(out[0].v.length - 1, Math.ceil(r.to)), fs = Math.round(Math.min(12 * zoomFont, h - 2)); c.save();
      out.forEach((s, k) => { const y = top + k * h; let i = a; while (i <= z) { const v = s.v[i]; let j = i; while (j < z && s.v[j + 1] === v) j++; if (v) { const x0 = ts.logicalToCoordinate(i) - half, x1 = ts.logicalToCoordinate(j) + half; c.fillStyle = (v > 0 ? up : dn) + (v > 0 ? 'cc' : '99'); c.fillRect(x0, y + 1, Math.max(1, x1 - x0), Math.max(2, h - 2)); } i = j + 1; }
        if (fs >= 9) { c.font = `${fs}px ` + font; c.textBaseline = 'middle'; const w = c.measureText(s.name).width; c.fillStyle = glass; c.fillRect(0, y + 1, w + 8, Math.max(2, h - 2)); c.fillStyle = ink; c.fillText(s.name, 4, y + h / 2); } });
      c.restore();
    }); const v = [{ zOrder: () => 'bottom', renderer: () => ({ draw }) }];
    return { attached(p) { ch = p.chart; }, detached() { ch = null; }, updateAllViews() {}, paneViews: () => ch ? v : [] };
  }

  // ── 畫線圖層：可視範圍的最高最低、使用者畫的線 ──
  const quoteDay = bars.at(-1)[0];
  const priceAt = q => {
    const p = q.at ? pointPrice(q, quoteDay, opt.sp) : q.p;
    return p == null ? null : q.d && st.adj ? p * (factor[indexOf(bars, q.d)] ?? 1) : p;
  };
  const spot2 = (D, d) => { const z = D.b.length - 1; if (!D.next.length || d <= D.b[z][0]) return slotOf(D.b, d); const i = D.next.findIndex(x => x >= d); return z + (i < 0 ? D.next.length : i + 1); }, dayAt = (D, i) => D.b[i]?.[0] ?? D.next[i - D.b.length], shapes = () => st.hide ? [] : live ? ink.map(s => s.id === live.id ? live : s) : ink;
  function layer(D) {
    let ch = null, sr = null, queued = false, frozen = null;
    const sheet = document.createElement('canvas'), c = sheet.getContext('2d');
    sheet.className = 'kc-sheet'; sheet.setAttribute('aria-hidden', 'true'); plot.append(sheet);
    const X = i => ch.timeScale().logicalToCoordinate(i), Y = p => sr.priceToCoordinate(p);
    const colors = new Map(), colorOf = token => {
      if (!colors.has(token)) colors.set(token, css(token));
      return colors.get(token);
    };
    const font = getComputedStyle(document.body).fontFamily;
    const place2 = s => { const q = z => { const p = s.t === 'h' ? z.p : priceAt(z); return { x: s.t === 'h' ? 0 : X(spot2(D, z.d)), y: p == null ? null : Y(p) }; }, a = q(s.a), b = s.b ? q(s.b) : null, e = s.e ? q(s.e) : null; return [a, b, e].some(z => z && (z.x == null || z.y == null)) ? null : { ...s, a, b, e, s, ...(s.t === 'm' ? { box: S?.boxes?.[s.id] } : {}) }; };
    // 非同步資料、縮放或重建時依元件更新座標。只拖線時在透明圖層上重畫，不使所有副圖失效。
    function paint(W, H, user = false) {
      const scale = window.devicePixelRatio || 1, w = Math.round(W * scale), h = Math.round(H * scale);
      if (sheet.width !== w || sheet.height !== h || sheet.style.width !== W + 'px') {
        sheet.width = w; sheet.height = h; sheet.style.width = W + 'px'; sheet.style.height = H + 'px';
      }
      // 拖曳期間沿用沒有移動的圖形，只重畫手上的一個。縮放或圖表刷新就作廢。
      const reuse = user && live && frozen && frozen.grab === grab && frozen.w === w && frozen.h === h;
      if (!reuse && frozen) { frozen.base.remove(); frozen = null; }
      c.setTransform(scale, 0, 0, scale, 0, 0);
      c.clearRect(0, 0, W, H);
      c.save(); c.font = `${Math.round(12 * zoomFont)}px ` + font; c.textBaseline = 'middle';
      const label = (t, x, y, color, align = 'left') => { const w = c.measureText(t).width, x0 = align === 'right' ? x - w - 8 : align === 'center' ? x - w / 2 - 4 : x; c.fillStyle = colorOf('--glass'); c.fillRect(x0, y - 9 * zoomFont, w + 8, 18 * zoomFont); c.fillStyle = color; c.fillText(t, x0 + 4, y); };
      const stroke = (a, b, color, w = 1.5, dash = []) => { c.strokeStyle = color; c.lineWidth = w; c.setLineDash(dash); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]); };
      // 分價量：畫面上這一段，每個價位成交多少。最長的那一格標出價位
      if (!reuse && st.vp && !D.easy) {
        const r = ch.timeScale().getVisibleLogicalRange(), P = r ? profile(D.b.slice(Math.max(0, Math.ceil(r.from)), Math.floor(r.to) + 1)) : [], most = Math.max(...P.map(q => q.v));
        if (P.length && most > 0) for (const q of P) { const y1 = Y(q.hi), y0 = Y(q.lo); if (y1 == null || y0 == null) continue; const w = q.v / most * W * 0.24, top = q.v === most; c.fillStyle = colorOf(top ? '--mark' : '--vbar') + (top ? '80' : '66'); c.fillRect(0, y1 + 0.5, w, Math.max(1, y0 - y1 - 1)); if (top) label(narrow() ? `${num((q.lo + q.hi) / 2)} 最多` : `${num(q.lo)}～${num(q.hi)} 成交最多`, w + 4, (y0 + y1) / 2, colorOf('--ink')); }
      }
      if (!reuse && st.tag) {
        const r = ch.timeScale().getVisibleLogicalRange(); if (r) { const a = Math.max(0, Math.ceil(r.from)), z = Math.min(D.b.length - 1, Math.floor(r.to)); let hi = a, lo = a; for (let i = a; i <= z; i++) { if (D.b[i][2] > D.b[hi][2]) hi = i; if (D.b[i][3] < D.b[lo][3]) lo = i; } if (z > a) for (const [i, p, up] of [[hi, D.b[hi]?.[2], 1], [lo, D.b[lo]?.[3], 0]]) { const x = X(i), y = Y(p); if (x == null || y == null) continue; const right = x < W / 2, yy = Math.max(10, Math.min(H - 10, y + (up ? -4 : 6))); stroke({ x, y }, { x: x + (right ? 18 : -18), y: yy }, colorOf('--c0'), 1); label(`${num(p)}（${D.b[i][0].slice(st.unit === 'D' && z - a < 230 ? 5 : 2).replaceAll('-', '/')}）`, x + (right ? 18 : -18), yy, colorOf('--ink'), right ? 'left' : 'right'); } }
      }
      const one = s => {
        const v = place2(s); if (!v) return; const on = s.id === sel, color = colorOf((INKS[s.k] || INKS.y)[0]), wide = [1, 1.75, 3][(s.w || 2) - 1] + (on ? 0.75 : 0), dash = [[], [7, 5], [2, 4]][s.s || 0], dot = q => { c.fillStyle = color; c.beginPath(); c.arc(q.x, q.y, on ? 6 : 3.5, 0, 7); c.fill(); if (on) { c.strokeStyle = colorOf('--ink'); c.lineWidth = 2; c.stroke(); } }, ray = (p, q) => { const [a, b] = ordered(p, q); stroke(a, b, color, wide, dash); stroke(b, extend(a, b, W), color, Math.max(1, wide - 0.5), dash.length ? dash : [5, 4]); };
        if (s.t === 'h') { stroke({ x: 0, y: v.a.y }, { x: W, y: v.a.y }, color, wide, dash); label(num(s.a.p), 6, v.a.y - 11, color); return; }
        if (s.t === 'm') { c.save(); c.font = `600 ${Math.round([13, 15, 19][(s.w || 2) - 1] * zoomFont)}px ` + font; const w = c.measureText(s.x).width, h = 13 * zoomFont, x = Math.max(2, Math.min(v.a.x, W - w - 10)); (S.boxes ??= {})[s.id] = { l: x, r: x + w + 8, t: v.a.y - h, b: v.a.y + h }; c.fillStyle = colorOf('--glass'); c.fillRect(x, v.a.y - h, w + 8, h * 2); if (on) { c.strokeStyle = color; c.lineWidth = 1.5; c.strokeRect(x, v.a.y - h, w + 8, h * 2); } c.fillStyle = color; c.fillText(s.x, x + 4, v.a.y); c.restore(); return; }
        if (!v.b) { dot(v.a); return; }
        if (s.t === 'l') { ray(v.a, v.b); dot(v.a); dot(v.b); }
        if (s.t === 'c') { ray(v.a, v.b); dot(v.a); dot(v.b); if (v.e) { const [p, q] = shift(v.a, v.b, v.e), [a, b] = ordered(v.a, v.b), [a2, b2] = ordered(p, q), z = extend(a, b, W), z2 = extend(a2, b2, W); c.fillStyle = color + '1f'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(z.x, z.y); c.lineTo(z2.x, z2.y); c.lineTo(a2.x, a2.y); c.fill(); ray(p, q); if (on) dot(v.e); } }
        if (s.t === 'b') { const x = Math.min(v.a.x, v.b.x), y = Math.min(v.a.y, v.b.y), w = Math.abs(v.b.x - v.a.x), h = Math.abs(v.b.y - v.a.y); c.fillStyle = color + '1f'; c.fillRect(x, y, w, h); c.strokeStyle = color; c.lineWidth = wide; c.setLineDash(dash); c.strokeRect(x, y, w, h); c.setLineDash([]); if (on) { dot(v.a); dot(v.b); } }
        if (s.t === 'p') {
          const P = k => priceAt(s[k]), end = v.e || { x: v.b.x, y: Y(goal(P('a'), P('b'))) ?? v.a.y }, target = s.e ? P('e') : goal(P('a'), P('b')), o = odds(P('a'), P('b'), target), x = Math.min(v.a.x, v.b.x, end.x), w = Math.max(v.a.x, v.b.x, end.x, x + MIN) - x, ok = o.risk < 0;
          c.fillStyle = colorOf(PX.up) + '2e'; c.fillRect(x, Math.min(v.a.y, end.y), w, Math.abs(end.y - v.a.y)); c.fillStyle = colorOf(PX.dn) + '3d'; c.fillRect(x, Math.min(v.a.y, v.b.y), w, Math.abs(v.b.y - v.a.y)); for (const y of [v.a.y, v.b.y, end.y]) stroke({ x, y }, { x: x + w, y }, colorOf(y === v.a.y ? '--ink' : y === v.b.y ? PX.dn : PX.up), 1.5);
          const say3 = [[end.y - 11, ok ? `目標 ${num(target)}　${o.gain > 0 ? '+' : ''}${o.gain.toFixed(1)}%` : ''], [v.a.y, `買 ${num(P('a'))}${ok ? `　賺賠比 ${o.rr.toFixed(1)}` : ''}`], [v.b.y + 11, `停損 ${num(P('b'))}　${o.risk.toFixed(1)}%`]]; for (const [y, t] of say3) if (t) label(t, Math.max(2, Math.min(x + 4, W - c.measureText(t).width - 10)), Math.max(10, Math.min(H - 10, y)), colorOf('--ink'));
          if (on) for (const k of ['a', 'b', 'e']) if (v[k]) dot(v[k]);
        }
        if (s.t === 'f') { const x = Math.min(v.a.x, v.b.x), pa = priceAt(s.a), pb = priceAt(s.b); stroke(v.a, v.b, color, 1, [3, 3]); if (on) { dot(v.a); dot(v.b); } for (const l of fibLevels(pa, pb)) { const y = Y(l.p); if (y == null) continue; stroke({ x, y }, { x: W, y }, color, l.r === 0.5 || l.r === 0.618 || l.r === 0.382 ? 1.5 : 0.75); label(`${(l.r * 100).toFixed(1).replace('.0', '')}%　${num(l.p)}`, Math.max(4, x + 4), y - 9, color); } }
        if (s.t === 'r') { const pa = priceAt(s.a), pb = priceAt(s.b), m = measure(pa, pb, spot2(D, s.a.d), spot2(D, s.b.d)), good = m.pct >= 0, col = colorOf(good ? PX.up : PX.dn); c.fillStyle = col + '2e'; c.fillRect(Math.min(v.a.x, v.b.x), Math.min(v.a.y, v.b.y), Math.abs(v.b.x - v.a.x), Math.abs(v.b.y - v.a.y)); stroke(v.a, v.b, col, 1.5); dot(v.a); dot(v.b); label(`${good ? '+' : ''}${m.pct.toFixed(1)}%　${good ? '+' : ''}${full(m.diff)}　${m.bars} 根`, Math.max(70, Math.min(W - 90, (v.a.x + v.b.x) / 2)), Math.max(12, Math.min(v.a.y, v.b.y) - 12), colorOf('--ink'), 'center'); }
      };
      if (!reuse) {
        for (const s of shapes()) if (!live || s.id !== live.id) one(s);
        if (ruler) one(ruler); if (draft) one(draft);
        if (live) {
          const base = sheet.cloneNode();
          base.className = 'kc-rest';
          base.getContext('2d').drawImage(sheet, 0, 0);
          sheet.before(base); c.clearRect(0, 0, W, H);
          frozen = { base, grab, w, h };
        }
      }
      if (live) one(live);
      c.restore();
    }
    function redraw() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (ch && S?.D === D) paint(ch.timeScale().width(), ch.panes()[0].getHeight(), true);
      });
    }
    const draw = target => target.useMediaCoordinateSpace(({ mediaSize }) => paint(mediaSize.width, mediaSize.height));
    const v = [{ zOrder: () => 'top', renderer: () => ({ draw }) }];
    return { attached(p) { ch = p.chart; sr = p.series; queueMicrotask(() => { if (ch && S?.D === D) { S.redraw = redraw; S.at0 = z => { const x = X(spot2(D, z.d)), y = Y(priceAt(z)); return x == null || y == null ? null : { x, y }; }; S.screen = () => shapes().map(place2).filter(Boolean); } }); }, detached() { ch = null; sheet.remove(); frozen?.base.remove(); }, updateAllViews() {}, paneViews: () => ch ? v : [] };
  }
  // 點擊位置 → 日期與價格（會吸附到附近的開高低收）
  function at(x, y, { px: near = 12, flat = false } = {}) { const { D, k, last } = S, i = Math.max(0, Math.min(last + D.next.length, Math.round(chart.timeScale().coordinateToLogical(x) ?? last))), raw = k.coordinateToPrice(y), p = (st.snap && near && D.b[i] ? snap(D.b[i], y, q => k.priceToCoordinate(q), near) : null) ?? raw, d = dayAt(D, i); return { d, p: flat ? p : p / (st.adj ? factor[indexOf(bars, d)] ?? 1 : 1), ...(opt.trend && ['l', 'c'].includes(grab?.s.t || tool) ? { at: quoteDay } : {}) }; }
  // 按著 Shift 畫第二點：角度固定在 15 度的倍數（水平、垂直都包含）
  function pick(e, soft = false) { let { x, y } = e.point, free = false; if (e.sourceEvent?.shiftKey && draft && !draft.b0) { const v = S.at0?.(draft.a); if (v) { ({ x, y } = turn(v, { x, y })); free = true; } } return at(x, y, { px: free ? 0 : soft ? 8 : 12, flat: tool === 'h' }); }
  // 點擊自己判斷：圖表元件會把半秒內的第二下當成雙擊，畫得快的人第二點會沒反應
  let press = null;
  function click(e) {
    if (e.paneIndex !== 0) { if (!tool && matchMedia('(pointer:coarse)').matches) peek(e); return; } ruler = null;
    if (tool) {
      const q = pick(e); if (!(q.p > 0)) return;
      if (tool === 'm') { draft = { t: 'm', a: q, x: '' }; write('', x => { const a = draft?.a; setTool(null); if (x && a) finish({ t: 'm', a, x }); }); }
      else if (TOOLS[tool].points === 1) finish({ t: tool, a: q });
      else if (!draft) { draft = { t: tool, a: q, b: null }; ask(NEXT[tool]); }
      else if (tool === 'c' && !draft.b0) { draft = { t: 'c', a: draft.a, b: q, b0: true }; ask(NEXT.c2); }
      else if (tool === 'c') finish({ t: 'c', a: draft.a, b: draft.b, e: q });
      else if (tool === 'p') { const a = priceAt(draft.a), b = priceAt(q); if (!(b < a)) return ask('停損要比買進價低，請再點一次停損價'); const k = priceAt({ d: q.d, p: 1 }); finish({ t: 'p', a: draft.a, b: q, e: { d: q.d, p: goal(a, b) / k } }); }
      else finish({ t: tool, a: draft.a, b: q });
      S.redraw?.(); return;
    }
    const touch = matchMedia('(pointer:coarse)').matches, got = st.lock ? null : hit(S.screen?.() || [], e.point, plot.clientWidth, touch ? 16 : 9); select(got); S.redraw?.(); if (touch && !got) peek(e);
  }
  // 觸控：點一下看那一天的數值，再點同一天取消
  function peek(e) { const { D, k, last } = S, i = Math.max(0, Math.min(last, Math.round(chart.timeScale().coordinateToLogical(e.point.x) ?? last))); if (i === peeked) { peeked = null; chart.clearCrosshairPosition(); show(null); } else { peeked = i; chart.setCrosshairPosition(D.b[i][4], D.b[i][0], k); show(i); } }
  function finish(s) {
    s = s.t === 'r' ? s : tidy(s, q => q, Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36)); draft = null; if (!s) return setTool(null);
    if (s.t === 'r') { ruler = s; return setTool(null); } if (ink.length >= MOST) { setTool(null); return say(`一檔最多 ${MOST} 個，先刪掉幾個再畫`); } setTool(null); if (commit([...ink, s])) select(s.id);
  }
  function setTool(t) { tool = t; draft = null; if (t) { ruler = null; select(null); if (st.hide) { st.hide = false; keep(); } } inkBar(); plot.classList.toggle('drawing', !!t); if (t) ask(TOOLS[t].hint); else say(''); S.redraw?.(); }
  const ask = t => { const h = G('hint'); h.hidden = false; h.innerHTML = `<span>${esc(t)}</span><button data-do="stop">取消</button>`; };
  function select(i) {
    if (i !== sel) looks = false; sel = i; const s = ink.find(x => x.id === i), h = G('hint'); if (!s) { sel = null; if (!tool) say(''); return; }
    const B = (k, t, o = '') => `<button data-ink="${k}" ${o}>${t}</button>`, P = k => +priceAt(s[k]).toFixed(dp), touch = matchMedia('(pointer:coarse)').matches;
    const options = ['l', 'c'].includes(s.t) && opt.trend ? opt.trend(s, st) : null;
    const buttons = !options ? '' : options.length ? options.map((o, j) => o.run ? B('line:' + j, esc(o.label), 'style="white-space:normal"') : `<small>${esc(o.label)}</small>`).join('') : '<small>請選不同根、已有報價的兩個點</small>';
    h.hidden = false; h.innerHTML = `<span>${TOOLS[s.t].name}${s.z ? '（鎖住了）' : `<small>　拖${s.t === 'h' || s.t === 'm' ? '著它' : '圓點'}可以移動</small>`}</span>${buttons}${s.t === 'h' && onAlert ? B('alert', '到這個價位提醒我') : ''}${s.t === 'p' && opt.onPlan ? B('size', '能買幾股') + B('plan', '寫成計畫') : ''}${s.t === 'm' && !s.z ? B('text', '改字') : ''}${s.z ? '' : s.t === 'p' ? '' : B('looks', '樣式', `aria-expanded="${looks}"`)}${B('z', s.z ? '解鎖' : '鎖住')}${s.z ? '' : B('del', '刪除')}${B('ok', '完成')}${looks && !s.z ? `<div class="kc-look">${Object.entries(INKS).map(([k, [v, t]]) => B('k:' + k, `<i style="background:var(${v})"></i>`, `aria-label="${t}色" aria-pressed="${(s.k || 'y') === k}"`)).join('')}${B('w', s.t === 'm' ? ['小字', '中字', '大字'][(s.w || 2) - 1] : WIDTHS[(s.w || 2) - 1], 'aria-label="換粗細"')}${s.t === 'm' ? '' : B('s', DASHES[s.s || 0], 'aria-label="換線型"')}</div>` : ''}`; if (!touch) h.classList.remove('low');
    const set = o => { if (commit(ink.map(x => x.id === s.id ? tidy({ ...s, ...o }) : x))) select(s.id); };
    $$('[data-ink]', h).forEach(b => b.onclick = () => {
      const [k, v] = b.dataset.ink.split(':'); if (k === 'k') return set({ k: v }); if (k === 'w') return set({ w: (s.w || 2) % 3 + 1 }); if (k === 's') return set({ s: ((s.s || 0) + 1) % 3 }); if (k === 'z') return set({ z: s.z ? 0 : 1 }); if (k === 'looks') { looks = !looks; return select(s.id); }
      if (k === 'text') return write(s.x, x => x ? set({ x }) : select(s.id)); if (k === 'size' || k === 'plan') return opt.onPlan(k, { entry: P('a'), stop: P('b'), target: P('e') });
      if (k === 'line') { const error = options[+v].run(); if (error) return showError(error); }
      if (k === 'alert') onAlert(+s.a.p.toFixed(dp)); if (k === 'del') remove(s.id); else select(null); S.redraw?.();
    });
  }
  // 寫字：放在提示列，手機的鍵盤不會蓋住
  function write(was, done) { const h = G('hint'); h.hidden = false; h.innerHTML = `<form class="kc-write"><input maxlength="${TEXT}" value="${esc(was)}" aria-label="要寫的字" placeholder="例如：跌破這裡就賣"><button>好</button><button type="button" data-no>取消</button></form>`; const f = $('form', h), i = $('input', h); i.focus(); f.onsubmit = e => { e.preventDefault(); done(i.value.trim()); }; $('[data-no]', h).onclick = () => done(was); }
  const remove = i => { if (ink.find(x => x.id === i)?.z) return; if (commit(ink.filter(x => x.id !== i))) { select(null); S.redraw?.(); } }, wayBack = k => { if (commit(k)) select(null); };
  function inkBar() {
    const el = G('ink'), on = barOn() && !easy(); el.hidden = !on; $('[data-do=bar]', root).setAttribute('aria-pressed', on); if (!on) return; const B = (d, k, t, o = '') => `<button ${d} ${o}>${ico(k)}<small>${t}</small></button>`, was = el.scrollLeft;
    el.innerHTML = Object.entries(TOOLS).filter(([k]) => k !== 'p' || opt.onPlan).map(([k, t]) => B(`data-tool="${k}"`, k, t.sn, `aria-label="${t.name}" title="${t.name}：${t.hint}" aria-pressed="${tool === k}"`)).join('') + '<i></i>' + B('data-do="snap"', 'snap', '吸附', `title="自動對齊最近的開高低收" aria-pressed="${!!st.snap}"`) + B('data-do="undo"', 'undo', '復原', past.canUndo ? '' : 'disabled') + B('data-do="redo"', 'redo', '重做', past.canRedo ? '' : 'disabled') + B('data-do="lock"', 'lock', st.lock ? '已鎖' : '鎖定', `title="鎖定之後不會誤碰到線" aria-label="鎖定全部畫線" aria-pressed="${!!st.lock}"`) + B('data-do="hide"', 'hide', st.hide ? '已藏' : '隱藏', `aria-label="隱藏全部畫線" aria-pressed="${!!st.hide}"`) + B('data-do="clear"', 'clear', '清除', 'aria-label="清除全部畫線"'); el.scrollLeft = was;
  }
  // 拖曳：先點選，再拖圓點（改形狀）或拖線（整條移動）。放開才存成一步
  const where = e => { const r = plot.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function down(e) {
    press = e.isPrimary && !(e.button > 0) && !e.target.closest?.('.kc-ph') ? { ...where(e), id: e.pointerId, pan: !peer && !tool && e.pointerType === 'mouse' } : null;
    if (tool || !sel || st.lock || st.hide || e.button > 0 || !e.isPrimary || e.target.closest?.('.kc-ph')) return; const s = ink.find(x => x.id === sel); if (!s || s.z) return; const v = S.screen?.().find(x => x.id === sel), p = where(e), touch = e.pointerType !== 'mouse'; if (!v) return;
    const k = grip(v, p, touch ? 24 : 12) || (hit([v], p, plot.clientWidth, touch ? 18 : 9) ? 'all' : ''); if (!k) return;
    press.pan = false;
    grab = { k, s, v, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, touch }; plot.setPointerCapture?.(e.pointerId); e.preventDefault(); e.stopPropagation();
  }
  function drag(e) {
    if (!e.buttons && e.pointerType === 'mouse') press = null;
    if (!grab || e.pointerId !== grab.id) return; const { k, s, v } = grab, dx = e.clientX - grab.x, dy = e.clientY - grab.y; if (!grab.moved && Math.hypot(dx, dy) < 4) return; grab.moved = true; const flat = s.t === 'h', one = z => at(v[z].x + dx, v[z].y + dy, { px: k === 'all' && !flat ? 0 : 8, flat }); let next = { ...s };
    if (flat) next.a = { d: s.a.d, p: one('a').p }; else for (const z of k === 'all' ? ['a', 'b', 'e'] : [k]) if (s[z]) next[z] = one(z);
    if (['a', 'b', 'e'].some(z => next[z] && !(next[z].p > 0)) || s.t === 'p' && !(priceAt(next.b) < priceAt(next.a))) return; live = next; const m = next[k === 'all' ? 'a' : k]; $('span', G('hint')).textContent = `${num(flat ? m.p : priceAt(m))}　${flat ? '' : m.d.replaceAll('-', '/')}`; S.redraw?.();
  }
  function lift(e) {
    const a = press, b = where(e); press = null;
    if (!a || a.id !== e.pointerId) return;
    // 平移時數值列對應同一根 K 棒，不必對每一個中間座標反覆拆、建整排副圖標籤。
    if (Math.hypot(b.x - a.x, b.y - a.y) > 8) {
      if (a.pan) show(Math.min(S.last, Math.max(0, Math.round(chart.timeScale().coordinateToLogical(b.x) ?? S.last))));
      return;
    }
    if (b.x > 0 && b.x < plot.clientWidth - chart.priceScale('right').width() && b.y < plot.clientHeight - chart.timeScale().height()) click({ point: b, paneIndex: b.y < chart.panes()[0].getHeight() ? 0 : 1, sourceEvent: e });
  }
  function drop(e) { if (e.type === 'pointercancel') press = null; if (!grab || e.pointerId !== grab.id) return; const g = grab, next = live; grab = live = null; if (g.moved && next && e.type === 'pointerup' && !commit(ink.map(x => x.id === next.id ? tidy(next) : x))) return; select(g.s.id); S.redraw?.(); }
  // 圖表元件自己也聽滑鼠和觸控，拖線的時候不讓它收到，圖才不會跟著跑
  const mute = e => { if (grab) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); } };

  // ── 工具列 ──
  const D0 = () => ({ vol: bars.some(b => b[5] > 0) });
  function menus() {
    $$('[data-unit]', root).forEach(b => b.setAttribute('aria-pressed', b.dataset.unit === st.unit)); const cur = wantSpan(); $('[data-do=adj]', root)?.setAttribute('aria-pressed', !!st.adj);
    G('span').innerHTML = SPAN[st.unit].map(([t, m]) => `<button data-span="${m}" aria-pressed="${!!aim && cur === m}">${t}</button>`).join('');
    G('opt').innerHTML = `<fieldset><legend>均線</legend>${MA.map(m => `<label class="ck"><input type="checkbox" data-ma="${m.n}" ${st.ma.includes(m.n) ? 'checked' : ''}><i style="background:${V(m.color)}"></i>${m.n} ${UNIT[st.unit]}${maName(m.n, st.unit) !== `${m.n} ${UNIT[st.unit]}` ? `（${maName(m.n, st.unit)}）` : ''}</label>`).join('')}</fieldset>
      <fieldset><legend>主圖</legend>${[['boll', '布林通道（20, 2）'], ['log', '對數刻度（看長期）'], ...(D0().vol ? [['vp', '分價量：哪個價位成交最多']] : []), ['room', '右邊留空白（看線會走到哪）'], ...(hasAdj ? [['ex', '標示除權息']] : []), ['tag', '標示最高最低價'], ...(lines.length ? [['mark', '顯示停損與成本線']] : [])].map(([k, t]) => `<label class="ck"><input type="checkbox" data-opt="${k}" ${st[k] ? 'checked' : ''}>${t}</label>`).join('')}</fieldset>
      <fieldset><legend>副圖</legend><span class="row" style="flex-wrap:nowrap;gap:8px"><button data-do="more" ${S?.D.panels.length >= 4 ? 'disabled' : ''}>多加一個</button><button data-do="less" ${S?.D.panels.length <= 1 ? 'disabled' : ''}>拿掉一個</button></span><small>副圖左上角可以換成別的指標</small></fieldset>`;
    G('play').innerHTML = `<fieldset><legend>把買賣點畫在圖上</legend>${[['', '不畫'], ...RULES.map(r => [r.id, r.name])].map(([k, t]) => `<label class="ck"><input type="radio" name="${id}-rule" data-rule="${k}" ${st.rule === k ? 'checked' : ''}>${esc(t)}${opt.grades?.[k] ? ` <small class="${GRADES[opt.grades[k]][1]}">${GRADES[opt.grades[k]][0]}</small>` : ''}</label>`).join('')}</fieldset><fieldset><legend>K 線型態</legend><label class="ck"><input type="checkbox" data-opt="pat" ${st.pat ? 'checked' : ''}>標出近一年的型態（日線）</label></fieldset><small>沒有一種穩賺。先看<a href="#learn">策略教室</a>的成績再決定要不要用。</small>`;
  }
  const isFull = () => root.classList.contains('full');
  function setFull(on, push = true) { if (on === isFull()) return; root.classList.toggle('full', on); const fb = $('[data-do=full]', root); fb.innerHTML = on ? '離開' : FULL; fb.setAttribute('aria-label', on ? '離開全螢幕' : '全螢幕'); document.documentElement.classList.toggle('kc-lock', on); chart?.applyOptions({ handleScroll: { mouseWheel: on }, handleScale: { mouseWheel: on } }); peer?.chart.applyOptions({ handleScroll: { mouseWheel: on }, handleScale: { mouseWheel: on } }); if (on && push) history.pushState({ kc: id }, ''); if (!on && push && history.state?.kc === id) history.back(); requestAnimationFrame(place); if (on) plot.focus({ preventScroll: true }); }
  const back = () => { if (isFull()) { setFull(false, false); } };
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return; const d = b.dataset;
    if (d.do === 'pair') { peerUnit = peer ? '' : st.unit === 'D' ? 'W' : 'D'; pair(); show(null); }
    else if (d.peer && d.peer !== st.unit) { peerUnit = d.peer; pair(); show(null); }
    else if (d.unit) { if (d.unit === peerUnit) peerUnit = st.unit; st.unit = d.unit; keep(); build(); menus(); span(); }
    else if (d.span != null) { st.span = { ...st.span, [st.unit]: +d.span }; keep(); span(+d.span); }
    else if (d.tool) { setTool(tool === d.tool ? null : d.tool); plot.focus({ preventScroll: true }); }
    else if (d.nav) { wantFull = isFull(); nav(+d.nav); }
    else if (d.do === 'close') b.closest('details').open = false; else if (d.do === 'bar') { st.bar = !barOn(); keep(); if (tool) setTool(null); inkBar(); } else if (d.do === 'undo' || d.do === 'redo') wayBack(d.do); else if (d.do === 'snap' || d.do === 'lock' || d.do === 'hide') { st[d.do] = !st[d.do]; keep(); select(null); inkBar(); S.redraw?.(); if (d.do === 'lock') say(st.lock ? '畫線鎖住了，不會誤碰到' : ''); }
    else if (d.do === 'tools') { st.open = !st.open; keep(); tools(st.open); } else if (d.do === 'stop') { setTool(null); plot.focus({ preventScroll: true }); } else if (d.do === 'adj') { st.adj = !st.adj; keep(); build(view()); menus(); }
    else if (d.do === 'in') zoom(0.65); else if (d.do === 'out') zoom(1.55); else if (d.do === 'full') setFull(!isFull()); else if (d.do === 'exit') setFull(false);
    else if (d.do === 'clear') { if (!ink.length) return say('這檔還沒有畫線'); const all = ink.filter(s => !s.z), left = ink.length - all.length; if (!all.length) return say('剩下的都鎖住了，先解鎖再刪'); if (!commit(ink.filter(s => s.z))) return; select(null); say(`清掉 ${all.length} 個畫線${left ? `，鎖住的 ${left} 個留著` : ''}。按「復原」可以拿回來`); }
    else if (d.do === 'more') { const next = S.D.ok.find(p => !S.D.panels.includes(p.id)); if (next) { st.panels = [...S.D.panels, next.id].slice(0, 4); keep(); build(view()); menus(); } }
    else if (d.do === 'norule') { st.rule = ''; keep(); build(view()); menus(); }
    else if (d.do === 'less') { st.panels = S.D.panels.slice(0, -1); keep(); build(view()); menus(); }
  });
  root.addEventListener('change', e => { const d = e.target.dataset; if (d.ma) { const v = +d.ma; st.ma = e.target.checked ? [...st.ma, v].sort((a, b) => a - b) : st.ma.filter(x => x !== v); } else if (d.rule != null) { st.rule = d.rule; e.target.closest('details').open = false; } else if (d.opt) st[d.opt] = e.target.checked; else return; keep(); build(view()); });
  plot.addEventListener('keydown', e => {
    if (e.target !== plot) return;
    const current = S, { D, k, last } = S, i = cursor ?? last;
    const move = j => {
      j = Math.max(0, Math.min(last, j));
      const r = view(), point = () => chart.setCrosshairPosition(D.b[j][4], D.b[j][0], k);
      if (r && (j < r.from + 1 || j > r.to - 1)) {
        const w = r.to - r.from, f = j < r.from + 1 ? j - 1 : j - w + 1;
        chart.timeScale().setVisibleLogicalRange({ from: f, to: f + w });
        // Home、End 跨出可見範圍時，等圖表換好時間軸，再定位十字線。
        requestAnimationFrame(() => { if (chart && S === current && cursor === j) point(); });
      } else point();
      show(j);
      const c = j ? (D.b[j][4] / D.b[j - 1][4] - 1) * 100 : 0;
      G('live').textContent = `${D.b[j][0]} 收 ${full(D.b[j][4])}，${c >= 0 ? '漲' : '跌'} ${Math.abs(c).toFixed(2)}%`;
    };
    const act = { ArrowLeft: () => move(i - (e.shiftKey ? 10 : 1)), ArrowRight: () => move(i + (e.shiftKey ? 10 : 1)), Home: () => move(0), End: () => move(last), '+': () => zoom(0.65), '=': () => zoom(0.65), '-': () => zoom(1.55), Delete: () => sel && remove(sel), Backspace: () => sel && remove(sel), ...(e.ctrlKey || e.metaKey ? { z: () => wayBack(e.shiftKey ? 'redo' : 'undo'), Z: () => wayBack('redo'), y: () => wayBack('redo') } : {}) }[e.key]; if (act) { e.preventDefault(); act(); }
  });
  const esckey = e => { if (e.key !== 'Escape') return; const m = $('details.menu[open]', root); if (m) { m.open = false; $('summary', m).focus(); } else if (tool || draft || sel || ruler) { setTool(null); ruler = null; select(null); S.redraw?.(); } else if (isFull()) setFull(false); };
  const outside = e => $$('details.menu[open]', root).forEach(m => { if (!m.contains(e.target)) m.open = false; });
  // 滾輪：沒按 Ctrl 時頁面照常捲動；按著 Ctrl 才縮放，左右滑則移動圖。全螢幕時直接縮放
  let told = false; const wheel = e => { if (isFull() || !S) return; if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY > 0 ? 1.18 : 0.85); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); const r = view(), w = r.to - r.from, dx = e.deltaX / plot.clientWidth * w; if (r.to + dx < S.last + w * 0.5 && r.from + dx > -w * 0.5) chart.timeScale().setVisibleLogicalRange({ from: r.from + dx, to: r.to + dx }); } else if (!told && !tool) { told = true; say('按住 Ctrl 再滾，可以放大縮小'); setTimeout(() => { if (!tool && !sel) say(''); }, 1800); } };
  plot.addEventListener('wheel', wheel, { passive: false }); const look = () => { build(view()); menus(); inkBar(); }; addEventListener('dd:look', look);
  plot.addEventListener('pointerdown', down, true); plot.addEventListener('pointermove', drag); for (const t of ['pointerup', 'pointercancel']) plot.addEventListener(t, drop); plot.addEventListener('pointerup', lift); for (const t of ['mousedown', 'mousemove', 'touchstart', 'touchmove']) plot.addEventListener(t, mute, { capture: true, passive: false });
  addEventListener('keydown', esckey); addEventListener('popstate', back); document.addEventListener('pointerdown', outside);

  wide.addEventListener('change', pair);
  tools(!!st.open); menus(); build(); menus(); inkBar(); if (wantFull) { wantFull = false; setFull(true); }
  return {
    // 籌碼晚一步載入時，補上資料重畫，不動目前的縮放位置
    update(o = {}) { if ('chip' in o) chip = o.chip; if ('big' in o) big = o.big; if ('lines' in o) lines = o.lines; if ('ref' in o) ref = o.ref; if ('rule' in o) { st.rule = o.rule; keep(); } if ('pat' in o) { st.pat = o.pat; keep(); } if (o.panels && !saved.panels) st.panels = o.panels.slice(0, narrow() ? 2 : 3); build(view()); menus(); },
    destroy() { wide.removeEventListener('change', pair); peer?.chart.remove(); peer = null; removeEventListener('dd:look', look); removeEventListener('keydown', esckey); removeEventListener('popstate', back); document.removeEventListener('pointerdown', outside); document.documentElement.classList.remove('kc-lock'); ro?.disconnect(); chart?.remove(); chart = null; },
  };
}
