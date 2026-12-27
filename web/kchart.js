// K 線圖元件：日／週／月線、寬螢幕並排、縮放拖曳、十字線數值、均線與布林、1～4 個可換的副圖、畫線、除權息標記、全螢幕。
// 計算都在 core/（kbars、panels、ink），這個檔只負責畫面與操作。
import { AreaSeries, BarSeries, BaselineSeries, createChart, createSeriesMarkers, createTextWatermark, CandlestickSeries, HistogramSeries, LineSeries, LineStyle, LineType, PriceScaleMode } from './vendor/lightweight-charts.mjs';
import { $, $$, esc, n, px, md, cls, store, css, short, onDay, saveInk } from './util.js';
import { adjust, exDays, resample, roll, slotOf, indexOf } from './core/kbars.js';
import { sma, boll } from './core/indicators.js';
import { pointPrice } from './core/alarm.js';
import { PANEL, available, MA, UNIT, maName } from './core/panels.js';
import { EMOJI, MOST, QUICK, TEXT, TOOLS, ahead, goal, goalShort, history as steps, next as nextStep, pointsOf, profile, snap, thin, tidy, turn, withPoints } from './core/ink.js';
import { geo, grip, hit } from './core/draw.js';
import { OVER, OVERS, heikin } from './core/over.js';
import { autoLines, checklist, deduct, diverge, gaps, leg, levels } from './core/trend.js';
import { painter } from './kpaint.js';
import { KEYS as HOT, bar as barHtml, favs as favHtml, float as floatHtml, fly as flyHtml, ico, things } from './kui.js';
import { costOf, edge, GRADES, RULES, RULE, prep, recap, spot, stateOf, trades } from './core/strategy.js';

const SPAN = { D: [['1 月', 1], ['3 月', 3], ['6 月', 6], ['今年', 'y'], ['1 年', 12], ['3 年', 36], ['5 年', 60], ['全部', 0]], W: [['1 年', 12], ['3 年', 36], ['5 年', 60], ['全部', 0]], M: [['3 年', 36], ['5 年', 60], ['10 年', 120], ['全部', 0]] };
const DAYS = '日一二三四五六', PX = { up: '--up', dn: '--dn' }, narrow = () => innerWidth < 760, easy = () => document.documentElement.dataset.mode === 'easy';
const monthsBack = (d, m) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() - m); return t.toISOString().slice(0, 10); };
const FULL = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span class="wider">全螢幕</span>';
const TYPES = [['c', 'K 線'], ['o', '空心 K 線'], ['ha', '平均 K 線'], ['b', '美國線'], ['l', '折線'], ['s', '階梯線'], ['a', '面積圖'], ['z', '基準線']];
const AUTO = [['ck', '趨勢檢查表'], ['st', '高低點結構'], ['tl', '自動趨勢線'], ['sr', '支撐和壓力'], ['fb', '自動黃金分割'], ['dv', 'RSI 背離'], ['gp', '還沒補的缺口'], ['dd', '均線扣抵']];
// 一次換好均線、指標和副圖。自己存的放在 kt
const SETS = [['乾淨', { ma: [20, 60], boll: false, vp: false, over: [], panels: ['vol'], auto: {} }], ['順勢', { ma: [20, 60, 240], boll: false, vp: false, over: ['st'], panels: ['vol', 'dmi'], auto: { ck: true, st: true, tl: true } }], ['波段', { ma: [5, 20, 60], boll: true, vp: false, over: [], panels: ['vol', 'kd', 'macd'], auto: { sr: true } }], ['籌碼', { ma: [20, 60], boll: false, vp: false, over: ['cost'], panels: ['vol', 'f', 't', 'big'], auto: {} }], ['支撐壓力', { ma: [60], boll: false, vp: true, over: ['hl'], panels: ['vol', 'rsi'], auto: { sr: true, gp: true } }]];
const LOOK = ['type', 'ma', 'boll', 'vp', 'over', 'panels', 'auto', 'log', 'pct'], FAV = ['l', 'h', 'hr', 'c', 'ar', 'b', 'el', 'br', 'p', 'm'];
let clip = null; // 複製的圖形，換股票也能貼上
let uid = 0, wantFull = false; // 全螢幕時切換上一檔／下一檔，換到新股票仍維持全螢幕

// 並排只記在這次開著的分頁，切換股票可以延續。不改備份或手機的偏好。
let peerUnit = '';
export function kchart(host, opt) {
  const { key, kind = 'stock', bars, factor = bars.map(() => 1), dp = 2, title = '', nav = null, onAlert = null } = opt;
  if (bars.length < 2) { host.innerHTML = '<p class="mute">這檔的歷史資料不足，還畫不出 K 線。</p>'; return { destroy() {}, update() {} }; }
  let { chip = {}, big = null, ref = null, lines = [], defaults = ['vol', 'kd'] } = opt, chart = null, ro = null, S = null, tool = null, draft = null, hover = null /* 還沒點下去的下一點 */, ruler = null, sel = null, cursor = null, peeked = null, live = null /* 正在拖曳的那個圖形 */, grab = null, pop = '', open = '' /* 打開的那組工具 */, play = null /* 重播 */, cmp = [] /* 疊上來比較的 */;
  const saved = store.get('kc.' + kind, {}), st = { unit: 'D', ma: [5, 20, 60], boll: false, log: false, adj: true, ex: true, tag: true, mark: true, room: false, vp: false, snap: true, lock: false, hide: false, type: 'c', pct: false, inv: false, wm: true, over: [], auto: {}, fav: FAV, last: {}, panels: defaults.slice(0, narrow() ? 2 : 3), span: {}, rule: '', pat: false, ...saved }; if (!UNIT[st.unit]) st.unit = 'D';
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
  const popHead = t => `<div class="pop-h"><b>${t}</b><button data-do="close">完成</button></div>`, menu = (k, t, o = '') => `<details class="menu" ${o}><summary>${t}</summary><div class="pop">${popHead(t)}<div data-g="${k}"></div></div></details>`;
  host.innerHTML = `<div class="kc" id="${id}">
    <div class="kc-head"><b>${esc(title)}</b><span class="row">${nav ? '<button data-nav="-1" aria-label="上一檔">‹<span class="wide"> 上一檔</span></button><button data-nav="1" aria-label="下一檔"><span class="wide">下一檔 </span>›</button>' : ''}<button data-do="exit" aria-label="離開全螢幕">離開<span class="wide">全螢幕</span></button></span></div>
    <div class="kc-bar">
      <span class="seg o1" role="group" aria-label="K 線週期">${['D', 'W', 'M'].map(u => `<button data-unit="${u}" aria-label="${UNIT[u]}線">${UNIT[u]}<span class="wide">線</span></button>`).join('')}</span>
      <span class="seg" role="group" aria-label="縮放"><button data-do="out" aria-label="縮小，看更長的時間">－</button><button data-do="in" aria-label="放大，看更短的時間">＋</button></span>
      <button data-do="tools" class="thin pro" aria-expanded="false">工具</button>
      <span class="kc-more pro">
      ${menu('type', '圖表')}${menu('opt', '指標')}${menu('play', '策略')}${menu('trend', '看趨勢')}${menu('sets', '版面')}${opt.other ? menu('cmp', '比較') : ''}
      ${hasAdj ? '<button data-do="adj" title="把除權息造成的缺口補平，看報酬用；關掉就是當時實際成交的價格">還原權息</button>' : ''}
      <button data-do="bar">畫線</button>${menu('objs', '物件')}
      <button data-do="replay" aria-pressed="false">重播</button>
      <button data-do="pair" aria-pressed="false" hidden title="並排看兩種週期">並排</button>
      <button data-do="shot" class="ic" aria-label="存成圖片" title="存成圖片（Alt+S）">${ico('cam')}</button></span>
      <button data-do="full" aria-label="全螢幕">${FULL}</button>
    </div>
    <div class="kc-info"><div class="kc-read num" data-g="read"></div><div class="kc-ma num" data-g="ma"></div><div class="kc-tip" data-g="hint" role="status" hidden></div></div><div class="kc-play" data-g="said" hidden></div><div class="kc-play" data-g="check" hidden></div>
    <div class="kc-pair" data-g="compare" hidden>
      <div><b data-g="primary"></b><span>對照日 <time data-g="focus"></time></span><small>週、月取最後交易日</small></div>
      <div><span class="seg" role="group" aria-label="右圖週期">${periods.map(u => `<button data-peer="${u}" aria-label="右圖${UNIT[u]}線">${UNIT[u]}線</button>`).join('')}</span><span class="num" data-g="peer"></span></div>
    </div>
    <div class="kc-wrap"><div class="kc-ink pro" role="toolbar" aria-label="畫線工具" data-g="ink" hidden></div><div class="kc-fly" data-g="fly" hidden></div><div class="kc-fav pro" role="toolbar" aria-label="常用工具" data-g="fav" hidden></div><div class="kc-ex num" data-g="ex" hidden></div><div class="kc-plot" tabindex="0" role="group" aria-label="K 線圖。左右方向鍵移動十字線，加減鍵縮放，Esc 取消"></div><div class="kc-other" role="group" aria-label="右圖" hidden></div><div class="kc-float" role="toolbar" aria-label="這個畫線的設定" data-g="float" hidden></div><div class="kc-ctx" role="menu" data-g="ctx" hidden></div></div>
    <div class="kc-rep" role="toolbar" aria-label="重播" data-g="rep" hidden></div>
    <div class="kc-base"><span class="ks" role="group" aria-label="顯示範圍" data-g="span"></span><label class="kd pro" title="去某一天（Alt+G）">${ico('cal', 17)}<span class="wide">去某天</span><input type="date" data-go aria-label="去某一天" min="${bars[0][0]}" max="${bars.at(-1)[0]}"></label><span class="sp"></span><span class="ks pro" role="group" aria-label="刻度"><button data-do="pct" title="百分比刻度（Alt+P）">%</button><button data-do="log" title="對數刻度（Alt+L）">對數</button><button data-do="auto" title="自動調整上下範圍">自動</button><button data-do="inv" title="上下顛倒（Alt+I）">顛倒</button></span></div>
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
    const all = st.adj ? adjust(bars, factor) : bars, base = play?.i ? all.slice(0, play.i + 1) : all, { bars: b, end } = resample(base, unit), close = b.map(r => r[4]);
    const ctx = { bars: b, end, days: bars.length, unit, chip, big, ref: ref ? roll(ref, end, 'last') : null, volName: opt.volName }, ok = available(ctx), E = easy();
    const panels = (E ? ['vol'] : st.panels).filter(p => ok.some(x => x.id === p)); if (!panels.length) panels.push(ok[0].id);
    return { b, end, close, ctx, ok, panels, easy: E, next: room ? ahead(b.at(-1)[0], unit, narrow() ? 12 : 24) : [], ma: (E ? [20, 60] : st.ma).map(k => ({ ...MA.find(m => m.n === k), v: sma(close, k) })), boll: st.boll && !E ? boll(close) : null, show: st.type === 'ha' && !E ? heikin(b) : b, over: E ? [] : OVERS.filter(o => st.over.includes(o.id) && o.has(ctx)).map(o => ({ o, L: o.calc(ctx) })), sub: panels.map(p => ({ p: PANEL[p], out: PANEL[p].calc(ctx) })) };
  }

  // ── 策略：把一種規則在這檔的買賣點畫出來。一律用還原日線算，週線和月線標在那一週、那一月 ──
  let X = null; const cost = { ...costOf(kind), from: opt.on ? Math.max(0, bars.findIndex(b => b[0] >= opt.on)) : 0 }, pts = () => X ??= prep(adjust(bars, factor)), day = d => d.replaceAll('-', '/');
  function playMarks(D) {
    const out = [], say2 = G('said'), r = D.easy ? null : RULE[st.rule], stop = D.b.at(-1)[0]; say2.hidden = !r || !!play;
    if (r) {
      const x = pts(), T = trades(x, r, cost), q = recap(T, x, cost), s = stateOf(T, x), g = opt.grades?.[r.id];
      for (const t of T) { if (!t.wait && x.d[t.i] <= stop) out.push([x.d[t.i], 1, '買']); if (!t.wait && !t.open && x.d[t.x] <= stop) out.push([x.d[t.x], 0, `賣 ${t.r > 0 ? '+' : ''}${(t.r * 100).toFixed(0)}%`]); }
      const at = s.k === 'hold' || s.k === 'none' ? edge(adjust(bars, factor), r, s.k === 'hold' ? 'sell' : 'buy', cost.cap ?? 0.1) : null, now4 = bars.at(-1)[4], near = !at || at.now ? '' : `明天收盤${at.up ? '到' : '跌到'} ${num(at.p)} ${at.up ? '以上' : '以下'}，就會出現${s.k === 'hold' ? '賣出' : '買進'}訊號（離現在 ${at.up ? '+' : ''}${((at.p / now4 - 1) * 100).toFixed(1)}%）。`;
      const pc = v => `<b class="num ${cls(v)}">${v > 0 ? '+' : ''}${n(v * 100, Math.abs(v) < 1 ? 1 : 0)}%</b>`, short2 = { buy: '<b class="good">買進訊號</b>', sell: '<b class="serious">賣出訊號</b>', hold: `抱著 ${pc(s.r || 0)}`, none: '現在空手' }[s.k], now = { buy: `<b class="good">${onDay(bars.at(-1)[0])}出現買進訊號</b>，隔天開盤才買`, sell: `<b class="serious">${onDay(bars.at(-1)[0])}出現賣出訊號</b>，這次 ${pc(s.r || 0)}`, hold: `照規則還抱著，${day(s.d || '')} 買進到現在 ${pc(s.r || 0)}`, none: s.d ? `現在空手，上次 ${day(s.d)} 賣出 ${pc(s.r)}` : '現在空手' }[s.k];
      say2.innerHTML = `<details${narrow() ? '' : ' open'}><summary><b>${esc(r.name)}</b>　${short2}</summary><p>${g ? `<span class="tag ${{ good: 'buy', small: 'watch', none: '', bad: 'avoid' }[g]}">全市場${GRADES[g][0]}</span> ` : ''}${q.from && q.n + (s.k === 'hold') ? `${day(q.from).slice(0, 7)} 到現在做了 ${q.n} 次、贏 ${q.win} 次。連續照做 ${pc(q.sum)}，一直抱著 ${pc(q.hold)}。${now}。` : q.from ? `這檔還沒有出現過完整的一次買賣。${now}。` : '這檔掛牌不到一年，還不能試算。'}${near}<a href="#r-${r.id}">這個策略怎麼用</a></p></details><button data-do="norule" aria-label="不畫策略">✕</button>`;
    }
    const m = out.map(([d, buy, text]) => ({ i: slotOf(D.b, d), buy, text })), p = !st.pat || D.easy || st.unit !== 'D' || play ? [] : spot(pts(), 250).map(([i, l]) => ({ i, l }));
    return { m, p };
  }
  const paintMarks = (D, k, dense) => {
    const c = D.play, a = c.m.map(q => ({ time: D.b[q.i][0], position: q.buy ? 'belowBar' : 'aboveBar', shape: q.buy ? 'arrowUp' : 'arrowDown', color: css(q.buy ? '--mark' : '--mark2'), size: 1, text: dense ? '' : q.text })), b = dense ? [] : c.p.flatMap(q => q.l.slice(0, 1).map(z => ({ time: D.b[q.i][0], position: z.side > 0 ? 'belowBar' : 'aboveBar', shape: 'square', color: css('--t-info'), size: 0.5, text: z.tag })));
    const all = [...a, ...b].sort((x, y) => x.time < y.time ? -1 : x.time > y.time ? 1 : 0); if (D.marker) D.marker.setMarkers(all); else if (all.length) D.marker = createSeriesMarkers(k, all); D.dense = dense;
  };

  // ── 畫圖 ──
  // 同一份還原設定、均線、布林、價格標記與刻度。畫線和策略仍在主圖操作。feeds 記下每條線怎麼從資料來，重播時只換數字、不用整張重建
  const scaleMode = () => cmp.length || st.pct ? PriceScaleMode.Percentage : st.log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal;
  function candles(node, D, feeds = []) {
    const up = css(PX.up), dn = css(PX.dn), type = D.easy ? 'c' : st.type;
    const chart = createChart(node, {
      autoSize: true, layout: { background: { color: 'transparent' }, textColor: css('--mute'), fontSize: Math.round(12 * zoomFont), fontFamily: getComputedStyle(document.body).fontFamily, attributionLogo: false, panes: { separatorColor: css('--line'), separatorHoverColor: css('--axis') + '44' } },
      grid: { vertLines: { visible: false }, horzLines: { color: css('--grid') } }, rightPriceScale: { borderVisible: false, entireTextOnly: true, minimumWidth: narrow() ? 52 : 64 }, timeScale: { borderVisible: false, rightOffset: 3, minBarSpacing: 0.02 }, localization: { locale: 'zh-TW', dateFormat: 'yyyy/MM/dd' }, crosshair: { mode: 0 },
      handleScroll: { vertTouchDrag: false, mouseWheel: isFull() }, handleScale: { mouseWheel: isFull() },
    });
    const feed = (s, get) => { s.setData(get(D)); feeds.push([s, get]); return s; }, o = { priceLineVisible: false, priceFormat: { type: 'custom', minMove: 10 ** -dp, formatter: num } }, blue = css('--c1');
    const full4 = D => D.show.map((r, i) => { const x = { time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] }; if (type !== 'o') return x; const c = r[4] >= (D.show[i - 1]?.[4] ?? r[1]) ? up : dn; return { ...x, color: r[4] >= r[1] ? 'transparent' : c, borderColor: c, wickColor: c }; }), one4 = D => D.show.map(r => ({ time: r[0], value: r[4] }));
    const k = type === 'b' ? feed(chart.addSeries(BarSeries, { ...o, upColor: up, downColor: dn, thinBars: false }), full4) : type === 'l' || type === 's' ? feed(chart.addSeries(LineSeries, { ...o, color: blue, lineWidth: 2, lineType: type === 's' ? LineType.WithSteps : LineType.Simple }), one4) : type === 'a' ? feed(chart.addSeries(AreaSeries, { ...o, lineColor: blue, topColor: blue + '55', bottomColor: blue + '05', lineWidth: 2 }), one4)
      : type === 'z' ? feed(chart.addSeries(BaselineSeries, { ...o, baseValue: { type: 'price', price: D.close[0] }, topLineColor: up, topFillColor1: up + '55', topFillColor2: up + '08', bottomLineColor: dn, bottomFillColor1: dn + '08', bottomFillColor2: dn + '55', lineWidth: 2 }), one4) : feed(chart.addSeries(CandlestickSeries, { ...o, upColor: up, borderUpColor: up, wickUpColor: up, downColor: dn, borderDownColor: dn, wickDownColor: dn }), full4);
    if (type === 'z') chart.timeScale().subscribeVisibleLogicalRangeChange(r => { const i = r && Math.max(0, Math.min(D.b.length - 1, Math.ceil(r.from))); if (i != null) k.applyOptions({ baseValue: { type: 'price', price: D.close[i] } }); });
    k.priceScale().applyOptions({ mode: scaleMode(), invertScale: !!st.inv && !D.easy, scaleMargins: { top: 0.08, bottom: 0.06 } });
    const day = (D, i) => D.b[i]?.[0] ?? D.next[i - D.b.length], pts = (D, v, up4, fwd = 0) => Array.from({ length: D.b.length + (fwd ? Math.min(fwd, D.next.length) : 0) }, (_, i) => { const x = v[i - fwd]; return x == null ? { time: day(D, i) } : { time: day(D, i), value: x, ...(up4 ? { color: up4[i - fwd] ? up : dn } : {}) }; });
    const addLine = (get, color, pane = 0, { fwd = 0, tone = null, ...o } = {}) => feed(chart.addSeries(LineSeries, { color: C(color), lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...o }, pane), D => pts(D, get(D), tone?.(D), fwd));
    const cb = document.documentElement.dataset.color === 'cb'; D.ma.forEach((m, i) => addLine(D => D.ma[i].v, m.color, 0, cb && m.n >= 120 ? { lineStyle: m.n === 240 ? LineStyle.Dotted : LineStyle.LargeDashed } : {})); if (D.boll) for (const q of ['up', 'dn']) addLine(D => D.boll[q], '--c0', 0, { lineStyle: LineStyle.Dashed, lineWidth: 1 });
    D.over.forEach((x, i) => x.L.forEach((l, j) => addLine(D => D.over[i].L[j].v, l.color, 0, { fwd: l.fwd, tone: l.up ? D => D.over[i].L[j].up : null, ...(l.dot ? { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.6 } : {}), ...(l.dash ? { lineStyle: LineStyle.Dashed } : {}), ...(l.step ? { lineType: LineType.WithSteps, lineWidth: 1 } : {}), ...(l.cloud ? { lineWidth: 1 } : {}) })));
    cmp.forEach(x => addLine(D => { let v = null; return D.b.map(b => v = x.at.get(b[0]) ?? v); }, x.color, 0, { lineWidth: 2, lastValueVisible: true }));
    // 停損、成本、目標：順便寫離現在多遠（電腦才放得下）。重播時不畫，不然會先看到答案
    const far = p => narrow() || D.easy ? '' : ` ${p >= D.close.at(-1) ? '+' : ''}${((p / D.close.at(-1) - 1) * 100).toFixed(1)}%`;
    if (st.mark && !play) for (const l of lines) if (l.p > 0) k.createPriceLine({ price: l.p, color: C(l.color), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.title + far(l.p) });
    if (D.next.length) feed(chart.addSeries(LineSeries, { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }), D => [...D.b.slice(-1).map(r => ({ time: r[0] })), ...D.next.map(d => ({ time: d }))]);
    // 除權息：當天參考價會往下調，標出來才不會誤以為是大跌
    if (st.ex) { const at = new Map(), z = D.b.at(-1)[0]; for (const e of exDays(bars, factor)) if (e.date <= z) at.set(slotOf(D.b, e.date), e); if (at.size) createSeriesMarkers(k, [...at].sort((a, b) => a[0] - b[0]).map(([i]) => ({ time: D.b[i][0], position: 'belowBar', shape: 'circle', color: css('--mute'), size: 0.4, text: narrow() ? '' : '權息' }))); D.ex = at; }

    return { chart, k, addLine, feed, up, dn };
  }

  function build(range = null) {
    const D = data(), feeds = [];
    ro?.disconnect(); chart?.remove(); plot.replaceChildren();
    const main = candles(plot, D, feeds), { k, addLine, feed, up, dn } = main;
    chart = main.chart;
    D.play = playMarks(D); paintMarks(D, k, false);

    // 副圖
    const fmt = { type: 'custom', minMove: 0.01, formatter: brief }, tone = { sign: (v) => v >= 0 ? up : dn, candle: (v, i) => (i ? D.close[i] >= D.close[i - 1] : D.b[i][4] >= D.b[i][1]) ? up + 'bb' : dn + 'bb' };
    D.sub.forEach(({ p, out }, j) => {
      let first = null;
      if (out[0]?.type === 'band') { first = addLine(D => D.b.map(() => 0.5), 'transparent', j + 1, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', minMove: 1, formatter: () => '' }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 1 } }) }); first.priceScale().applyOptions({ mode: PriceScaleMode.Normal, scaleMargins: { top: 0, bottom: 0 } }); first.attachPrimitive(bands(() => D.sub[j].out)); return; }
      out.forEach((s, n) => {
        const o = { priceLineVisible: false, lastValueVisible: false, priceFormat: fmt, ...(p.range ? { autoscaleInfoProvider: () => ({ priceRange: { minValue: p.range[0], maxValue: p.range[1] } }) } : {}) }, get = D => D.sub[j].out[n]?.v || [];
        if (s.type === 'bar') { const h = feed(chart.addSeries(HistogramSeries, o, j + 1), D => get(D).map((v, i) => v == null ? { time: D.b[i][0] } : { time: D.b[i][0], value: v, color: tone[s.tone](v, i) })); first ??= h; } else { const l = addLine(get, s.color, j + 1, o); first ??= l; }
      });
      for (const m of p.marks || []) first.createPriceLine({ price: m, color: css('--axis'), lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
      first.priceScale().applyOptions({ mode: PriceScaleMode.Normal, entireTextOnly: true, scaleMargins: { top: 0.28, bottom: 0.04 } });
    });
    chart.panes().forEach((p, i) => p.setStretchFactor(!i ? 5 : D.panels[i - 1] === 'sum' ? 1.9 : 1.25));
    if (st.wm && title && !D.easy) createTextWatermark(chart.panes()[0], { horzAlign: 'center', vertAlign: 'center', lines: [{ text: title, color: css('--ink') + '12', fontSize: narrow() ? 26 : 46, fontStyle: 'bold' }] });
    k.attachPrimitive(layer(D)); S = { D, k, feeds, get last() { return D.b.length - 1; } };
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
    chart.subscribeCrosshairMove(e => { if (grab || press?.pan || peer && (peer.busy || e.point && !e.sourceEvent)) return; if (tool && draft?.L && e.point && e.paneIndex === 0) { hover = pick(e, true); S.redraw?.(); } show(e.point && e.logical != null ? Math.max(0, Math.min(S.last, e.logical)) : null); });
    chart.subscribeDblClick(() => { if (!tool) span(); });
    // 自己拖曳或縮放之後，範圍按鈕就不該還亮著
    chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && aim && (Math.abs(r.from - aim.from) > 2 || Math.abs(r.to - aim.to) > 2)) { aim = null; lit(null); } });
    G('how').innerHTML = [...D.over.map(({ o }) => o), ...D.sub.map(({ p }) => p)].map(p => `<dt>${esc(p.name)}</dt><dd>${esc(p.how)}</dd>`).join('') + (st.vp && !D.easy ? '<dt>分價量</dt><dd>畫面上這一段時間，每個價位成交了多少股，縮放時會重算。一天的量平均分在當天的最高到最低之間，所以是估計。它只說明很多人買在哪裡，不是買賣訊號：我們用過去的資料比過，上方有沒有大量成交，之後 20 天的漲跌沒有明顯差別。</dd>' : ''); pair(); verdict(); show(null);
  }
  // 重播走一步：只換每條線的數字，不重建整張圖，才不會閃
  function refresh() {
    const { D, k, feeds } = S, n0 = D.b.length, r = view(); Object.assign(D, data(), { trend: null }); D.play = playMarks(D); paintMarks(D, k, !!D.dense); for (const [s, get] of feeds) s.setData(get(D));
    const d = D.b.length - n0; if (r && d) chart.timeScale().setVisibleLogicalRange(r.to >= n0 - 1 ? { from: r.from + d, to: r.to + d } : r); S.readIndex = undefined; verdict(); show(null);
  }
  // 照規則看趨勢的檢查表，算一次就留著
  const trendOf = D => D.trend ??= checklist(D.b, UNIT[D.ctx.unit]);
  function verdict() {
    const el = G('check'), { D } = S; el.hidden = D.easy || !st.auto?.ck; if (el.hidden) return; const T = trendOf(D), was = $('details', el)?.open ?? !narrow();
    el.innerHTML = `<details ${was ? 'open' : ''}><summary><b>趨勢檢查</b>　<b class="${{ up: 'up', dn: 'dn' }[T.k] || 'mute'}">${T.say}</b></summary><ul class="kc-list">${T.rows.map(r => `<li><b class="${r.v > 0 ? 'up' : r.v < 0 ? 'dn' : 'mute'}">${r.v > 0 ? '偏多' : r.v < 0 ? '偏空' : '不明'}</b>　${r.name}：${r.why}</li>`).join('')}</ul>${T.T?.key && !T.T.broke ? `<p>收盤${T.T.k === 'up' ? '跌破' : '站上'} <b class="num">${num(T.T.key)}</b>，這個${T.T.k === 'up' ? '往上' : '往下'}的結構就不成立。</p>` : ''}<p class="mute">照固定規則描述已經發生的走勢，不是預測。<a href="#draw">怎麼自己判斷</a></p></details><button data-do="nocheck" aria-label="關掉趨勢檢查">✕</button>`;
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
  const lit = m => $$('[data-span]', root).forEach(x => x.setAttribute('aria-pressed', m != null && x.dataset.span === String(m)));
  function span(m = wantSpan()) { const b = S?.D.b || data().b, z = b.at(-1)[0], a = m === 'y' ? Math.max(0, slotOf(b, `${z.slice(0, 4) - 1}-12-31`)) : m ? slotOf(b, monthsBack(z, m)) : 0; aim = { from: a - 0.5, to: b.length + (S?.D.next.length || Math.max(1, (b.length - a) * 0.03)) }; chart.timeScale().setVisibleLogicalRange(aim); lit(m); }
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
    G('ma').innerHTML += D.over.flatMap(x => x.L).map(l => `<span><i style="background:${V(l.color)}"></i>${l.name} ${l.v[j - (l.fwd || 0)] == null ? '—' : T(l.v[j - (l.fwd || 0)])}</span>`).join('') + cmp.map(x => { const f = S.D.b[Math.max(0, Math.ceil(view()?.from ?? 0))]?.[0], a = x.near(f), z = x.near(D.b[j][0]); return `<span><i style="background:${V(x.color)}"></i>${esc(x.name)} ${a && z ? `${z >= a ? '+' : ''}${((z / a - 1) * 100).toFixed(1)}%` : '—'}</span>`; }).join('');
    $$('.kc-ph>span', plot).forEach((el, k) => { const O = D.sub[k].out; if (O[0]?.type === 'band') { const v = O.map(s => s.v[j]).filter(x => x != null); el.innerHTML = `<span>${v.length ? `<b>${v.filter(x => x > 0).length}</b>／${v.length} 個偏多` : '沒有資料'}</span>`; return; } el.innerHTML = O.map(s => { const v = s.v[j]; return `<span>${s.color ? `<i style="background:${V(s.color)}"></i>` : ''}${D.sub[k].out.length > 1 && s.name !== D.sub[k].p.name ? `<em${s.sn ? ' class="wide"' : ''}>${esc(s.name)}</em>${s.sn ? `<em class="thin">${esc(s.sn)}</em>` : ''} ` : ''}<b class="${s.tone === 'sign' ? cls(v) : ''}">${v == null ? '沒有資料' : (s.tone === 'sign' && v > 0 ? '+' : '') + brief(v) + unit(D.sub[k].p)}</b></span>`; }).join(''); });
  }

  // 指標總覽：一列一個指標，偏多用漲色、偏空用跌色
  function bands(get) {
    // 這些值隨配色、字級變動時會重建，不在每一列都強制瀏覽器重新讀取樣式。
    const font = getComputedStyle(document.body).fontFamily, glass = css('--glass'), ink = css('--ink');
    let ch = null; const up = css(PX.up), dn = css(PX.dn), draw = target => target.useMediaCoordinateSpace(({ context: c, mediaSize: { height: H } }) => {
      const ts = ch.timeScale(), r = ts.getVisibleLogicalRange(), out = get(); if (!r) return; const top = 26, half = ts.options().barSpacing / 2, h = (H - top - 2) / out.length, a = Math.max(0, Math.floor(r.from)), z = Math.min(out[0].v.length - 1, Math.ceil(r.to)), fs = Math.round(Math.min(12 * zoomFont, h - 2)); c.save();
      out.forEach((s, k) => { const y = top + k * h; let i = a; while (i <= z) { const v = s.v[i]; let j = i; while (j < z && s.v[j + 1] === v) j++; if (v) { const x0 = ts.logicalToCoordinate(i) - half, x1 = ts.logicalToCoordinate(j) + half; c.fillStyle = (v > 0 ? up : dn) + (v > 0 ? 'cc' : '99'); c.fillRect(x0, y + 1, Math.max(1, x1 - x0), Math.max(2, h - 2)); } i = j + 1; }
        if (fs >= 9) { c.font = `${fs}px ` + font; c.textBaseline = 'middle'; const w = c.measureText(s.name).width; c.fillStyle = glass; c.fillRect(0, y + 1, w + 8, Math.max(2, h - 2)); c.fillStyle = ink; c.fillText(s.name, 4, y + h / 2); } });
      c.restore();
    }); const v = [{ zOrder: () => 'bottom', renderer: () => ({ draw }) }];
    return { attached(p) { ch = p.chart; }, detached() { ch = null; }, updateAllViews() {}, paneViews: () => ch ? v : [] };
  }

  // ── 畫線圖層：可視範圍的最高最低、使用者畫的線 ──
  const quoteDay = bars.at(-1)[0];
  const priceAt = q => {
    if (q.raw) return q.p;
    const p = q.at ? pointPrice(q, quoteDay, opt.sp) : q.p;
    return p == null ? null : q.d && st.adj ? p * (factor[indexOf(bars, q.d)] ?? 1) : p;
  };
  const spot2 = (D, d) => { const z = D.b.length - 1; if (!D.next.length || d <= D.b[z][0]) return slotOf(D.b, d); const i = D.next.findIndex(x => x >= d); return z + (i < 0 ? D.next.length : i + 1); }, dayAt = (D, i) => D.b[i]?.[0] ?? D.next[i - D.b.length];
  // 重播時，畫在後面日期的先不顯示，不然會看到答案
  const seen = s => { if (!play?.i) return true; const z = S.D.next.at(-1) || S.D.b.at(-1)[0]; return pointsOf(s).every(q => s.t === 'h' || q.d <= z); };
  const shapes = () => st.hide ? [] : (live ? ink.map(s => s.id === live.id ? live : s) : ink).filter(s => !s.i && seen(s));
  // 看趨勢：把規則算出來的東西，換成和畫線一樣的零件
  function autos(D, env) {
    const on = k => st.auto?.[k] && !D.easy, { x: X, y: Y, W } = env, out = [], P = (i, p) => ({ x: X(i), y: Y(p) }), ok = (...q) => q.every(z => z.x != null && z.y != null), text = (q, t, o = {}) => ({ k: 't', x: q.x, y: q.y, text: t, ...o }), n = D.b.length; if (!Object.values(st.auto || {}).some(Boolean)) return out;
    const T = trendOf(D), L4 = ['st', 'sr', 'fb'].some(on) && T.S;
    if (on('st')) { const L = L4.slice(-16).map(s => ({ ...s, q: P(s.i, s.p) })).filter(s => ok(s.q)); L.slice(1).forEach((s, i) => out.push({ k: 'l', a: L[i].q, b: s.q, c: '--c0', w: 1.2, dash: s.open ? 1 : 0 })); for (const s of L) if (s.tag) out.push(text({ x: s.q.x, y: s.q.y + (s.up ? -13 : 13) }, s.tag, { at: 'center', bold: 1, c: s.tag.endsWith('↑') ? '--up' : s.tag.endsWith('↓') ? '--dn' : '--mute' })); }
    if (on('tl')) for (const l of autoLines(D.b, T.S)) { const a = P(l.a.i, l.a.p), b = P(l.b.i, l.b.p); if (!ok(a, b) || b.x <= a.x) continue; const z = { x: W, y: a.y + (b.y - a.y) * (W - a.x) / (b.x - a.x) }; out.push({ k: 'l', a, b: z, c: l.up ? '--c2' : '--c3' }, text({ x: Math.min(W - 130, b.x + 8), y: b.y + (l.up ? -16 : 16) }, `${l.up ? '下降壓力線' : '上升支撐線'}（碰 ${l.hit} 次）`, { c: l.up ? '--c2' : '--c3' })); }
    if (on('sr')) for (const l of levels(D.b)) { const a = P(l.i, l.p); if (!ok(a)) continue; out.push({ k: 'l', a: { x: 0, y: a.y }, b: { x: W, y: a.y }, c: l.up ? '--c2' : '--c3', w: 1.4, dash: 1 }, text({ x: 4, y: a.y - 11 }, `${l.up ? '壓力' : '支撐'} ${num(l.p)}（轉折 ${l.n} 次）`, { c: l.up ? '--c2' : '--c3' })); }
    if (on('gp')) for (const g of gaps(D.b)) { const a = P(g.i, g.hi), b = P(n - 1, g.lo); if (!ok(a, b)) continue; const w = Math.max(b.x + 20, a.x + 20); out.push({ k: 'p', L: [a, { x: w, y: a.y }, { x: w, y: b.y }, { x: a.x, y: b.y }], close: 1, fill: 0.2, bare: 1, c: g.up ? '--up' : '--dn' }, text({ x: a.x + 4, y: (a.y + b.y) / 2 }, `缺口 ${num(g.lo)}～${num(g.hi)}`, { c: '--ink' })); }
    if (on('dv')) for (const d of diverge(D.b, T.S).slice(-4)) { const a = P(d.a, d.pa), b = P(d.b, d.pb); if (ok(a, b)) out.push({ k: 'l', a, b, c: d.up ? '--c6' : '--crit', w: 2 }, text({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + (d.up ? 14 : -14) }, d.up ? '低檔背離' : '高檔背離', { at: 'center', c: d.up ? '--c6' : '--crit' })); }
    if (on('dd')) for (const m of st.ma.filter(m => m >= 5)) { const d = deduct(D.b, m); if (!d) continue; const q = P(d.i, D.b[d.i][3]); if (ok(q)) out.push({ k: 'p', L: [{ x: q.x, y: q.y + 6 }, { x: q.x + 6, y: q.y + 15 }, { x: q.x - 6, y: q.y + 15 }], close: 1, fill: 1, c: MA.find(z => z.n === m)?.color || '--c0' }, text({ x: q.x, y: q.y + 25 }, `${m} 扣抵 ${num(d.p)} ${d.up ? '往上' : '往下'}`, { at: 'center', c: '--ink' })); }
    if (on('fb')) { const l = leg(T.S); if (l) { const d = z => ({ d: D.b[z.i][0], p: z.p, raw: 1 }), v = { t: 'f', k: 'n', a: P(l.a.i, l.a.p), b: P(l.b.i, l.b.p) }; if (ok(v.a, v.b)) out.push(...geo(v, env).map(z => ({ ...z, c: z.c || '--c4' })), ...geo({ ...v, src: { t: 'f', a: d(l.a), b: d(l.b) } }, env).filter(z => z.k === 't').map(z => ({ ...z, c: '--c4' }))); } }
    return out;
  }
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
    // 換成畫面座標，再拆成零件。g 給畫圖和「點到哪一個」共用
    const env = () => ({ W: ch.timeScale().width(), H: ch.panes()[0].getHeight(), x: X, y: Y, bars: D.b, num, brief, idx: d => spot2(D, d), price: priceAt, wide: (t, size, bold) => { c.save(); c.font = `${bold ? 600 : 400} ${Math.round(size * zoomFont)}px ${font}`; const w = c.measureText(t).width; c.restore(); return w; } });
    const place2 = (s, E) => { const gap = ch.timeScale().options().barSpacing, L = pointsOf(s).map(z => { const p = s.t === 'h' ? z.p : priceAt(z), x = s.t === 'h' ? 0 : X(spot2(D, z.d)); return { x: x == null ? null : x + (z.o || 0) * gap, y: p == null ? null : Y(p) }; }); if (!L.length || L.some(z => z.x == null || z.y == null)) return null; const v = { ...withPoints(s, L), src: s }; v.g = geo(v, E); return v; };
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
      const E = env(), pen = painter(c, { colorOf, font, zoom: zoomFont, W, H }), one = s => { const v = place2(s, E); if (v) { pen.draw(v.g, s, s.id && s.id === sel); if (s.id && s.id === sel && !s.z) pen.knobs(v); } };
      if (!reuse) {
        const I = D.over.find(x => x.o.id === 'ichi'); if (I) { const [a4, b4] = [I.L[2].v, I.L[3].v]; for (let i = 1; i < a4.length; i++) { if ([a4[i], b4[i], a4[i - 1], b4[i - 1]].some(v => v == null) || i + 26 >= D.b.length + D.next.length) continue; const x0 = X(i + 25), x1 = X(i + 26); if (x1 < 0 || x0 > W) continue; const L = [[x0, a4[i - 1]], [x1, a4[i]], [x1, b4[i]], [x0, b4[i - 1]]].map(([x, p]) => [x, Y(p)]); if (L.some(q => q[1] == null)) continue; c.globalAlpha = 0.16; c.fillStyle = colorOf(a4[i] >= b4[i] ? PX.up : PX.dn); c.beginPath(); L.forEach(([x, y], j) => j ? c.lineTo(x, y) : c.moveTo(x, y)); c.fill(); c.globalAlpha = 1; } }
        pen.draw(autos(D, E));
        if (play && !play.i && cursor != null) { const x = X(cursor); if (x != null) { c.fillStyle = colorOf('--bg'); c.globalAlpha = 0.6; c.fillRect(x, 0, W - x, H); c.globalAlpha = 1; pen.draw([{ k: 'l', a: { x, y: 0 }, b: { x, y: H }, c: '--c1', w: 2 }]); } }
      }
      if (!reuse) {
        for (const s of shapes()) if (!live || s.id !== live.id) one(s);
        if (ruler) one(ruler); if (draft?.L) one(withPoints({ t: draft.t, k: st.style?.k, w: st.style?.w, x: draft.x || (draft.t === 'em' ? st.em : '') }, hover ? [...draft.L, hover] : draft.L));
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
    return { attached(p) { ch = p.chart; sr = p.series; queueMicrotask(() => { if (ch && S?.D === D) { S.redraw = redraw; S.at0 = z => { const x = X(spot2(D, z.d)), y = Y(priceAt(z)); return x == null || y == null ? null : { x, y }; }; S.env = env; S.screen = () => { const E = env(); return shapes().map(s => place2(s, E)).filter(Boolean); }; } }); }, detached() { ch = null; sheet.remove(); frozen?.base.remove(); }, updateAllViews() {}, paneViews: () => ch ? v : [] };
  }
  // 點擊位置 → 日期與價格（會吸附到附近的開高低收）
  function at(x, y, { px: near = 12, flat = false, free = false } = {}) { const { D, k, last } = S, g = chart.timeScale().coordinateToLogical(x) ?? last, i = Math.max(0, Math.min(last + D.next.length, Math.round(g))), raw = k.coordinateToPrice(y), p = (st.snap && near && D.b[i] ? snap(D.b[i], y, q => k.priceToCoordinate(q), near) : null) ?? raw, d = dayAt(D, i), exact = free ? (x - (S.at0({ d, p: raw, raw: 1 })?.x ?? x)) / chart.timeScale().options().barSpacing : 0; return { d, p: flat ? p : p / (st.adj ? factor[indexOf(bars, d)] ?? 1 : 1), ...(free ? { o: Math.max(-0.5, Math.min(0.5, exact)) } : {}), ...(opt.trend && ['l', 'c'].includes(grab?.s?.t || tool) ? { at: quoteDay } : {}) }; }
  // 按著 Shift 畫第二點：角度固定在 15 度的倍數（水平、垂直都包含）
  function pick(e, soft = false) { let { x, y } = e.point, free = false; if (e.sourceEvent?.shiftKey && draft?.L?.length && tool !== 'r') { const v = S.at0?.(draft.L.at(-1)); if (v) { ({ x, y } = turn(v, { x, y })); free = true; } } return at(x, y, { px: free ? 0 : soft ? 8 : 12, flat: tool === 'h' }); }
  // 點擊自己判斷：圖表元件會把半秒內的第二下當成雙擊，畫得快的人第二點會沒反應
  let press = null;
  function click(e) {
    if (play && !play.i) return startAt(e.point.x);
    if (e.paneIndex !== 0) { if (!tool && matchMedia('(pointer:coarse)').matches) peek(e); return; } ruler = null;
    if (!tool && e.sourceEvent?.shiftKey) setTool('r');
    if (tool) {
      const q = pick(e); if (!(q.p > 0)) return; const L = draft?.L || [], z = L.length && S.at0(L.at(-1));
      // 點數不固定的：在最後一點再點一下就結束
      if (TOOLS[tool].many && L.length > 1 && z && Math.hypot(z.x - e.point.x, z.y - e.point.y) < 10) return done(L);
      put([...L, q]); return;
    }
    const touch = matchMedia('(pointer:coarse)').matches, got = st.lock ? null : hit(S.screen?.() || [], e.point, plot.clientWidth, touch ? 16 : 9, S.env?.()); select(got); S.redraw?.(); if (touch && !got) peek(e);
  }
  // 點了一個位置：點夠了就完成，不夠就問下一個
  function put(L) {
    const t = tool, T = TOOLS[t]; if (t === 'm') { draft = { t, a: L[0] }; return write('', x => { setTool(null); if (x) finish({ t, a: L[0], x }); }); }
    if (['p', 'ps'].includes(t) && L.length === 2 && !(t === 'p' ? priceAt(L[1]) < priceAt(L[0]) : priceAt(L[1]) > priceAt(L[0]))) return ask(t === 'p' ? '停損要比買進價低，請再點一次停損價' : '停損要比放空價高，請再點一次停損價');
    if (L.length >= T.points) return done(L); draft = { t, L }; hover = null; ask(nextStep(t, L.length)); S.redraw?.();
  }
  function done(L) {
    const t = tool, [a, b] = L; if (TOOLS[t].many && L.length < 2) return;
    if (t === 'zm') { const [i, j] = [a, b].map(q => spot2(S.D, q.d)).sort((x, y) => x - y); setTool(null); if (j - i > 2) { aim = null; chart.timeScale().setVisibleLogicalRange({ from: i - 0.5, to: j + 0.5 }); lit(null); } return; }
    if (t === 'co') { draft = { t, L }; return write('', x => { setTool(null); if (x) finish({ t, a, b, x }); }); }
    if (t === 'p' || t === 'ps') { const g = (t === 'p' ? goal : goalShort)(priceAt(a), priceAt(b)); return finish({ t, a, b, e: { d: b.d, p: g / priceAt({ d: b.d, p: 1 }) } }); }
    finish(withPoints({ t, ...(t === 'em' ? { x: st.em || EMOJI[0] } : {}) }, L));
  }
  // 觸控：點一下看那一天的數值，再點同一天取消
  function peek(e) { const { D, k, last } = S, i = Math.max(0, Math.min(last, Math.round(chart.timeScale().coordinateToLogical(e.point.x) ?? last))); if (i === peeked) { peeked = null; chart.clearCrosshairPosition(); show(null); } else { peeked = i; chart.setCrosshairPosition(D.b[i][4], D.b[i][0], k); show(i); } }
  const newId = () => Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  function finish(s) {
    s = QUICK.includes(s.t) ? s : tidy({ ...st.style, ...s }, q => q, newId()); draft = hover = null; if (!s) return setTool(null);
    if (s.t === 'r') { ruler = s; return setTool(null); } if (ink.length >= MOST) { setTool(null); return say(`一檔最多 ${MOST} 個，先刪掉幾個再畫`); }
    const t = tool; setTool(null); if (!commit([...ink, s])) return; if (st.stay && t) setTool(t); else select(s.id);
  }
  function setTool(t) { tool = t; draft = hover = null; fold(); if (t) { ruler = null; select(null); const g = TOOLS[t].g; if (g !== 'tool') st.last = { ...st.last, [g]: t }; st.hide = false; keep(); } inkBar(); plot.classList.toggle('drawing', !!t); if (t) ask(TOOLS[t].hint); else say(''); S.redraw?.(); }
  const ask = t => { const h = G('hint'); h.hidden = false; h.innerHTML = `<span>${esc(t)}</span>${tool && TOOLS[tool].many && draft?.L?.length > 1 ? '<button data-do="done">完成</button>' : ''}<button data-do="stop">取消</button>`; };
  // 點到一個圖形：電腦浮在圖上、可以拖走，手機放在圖上方那一列
  function select(i, keepPop = false) {
    if (i !== sel || !keepPop) pop = ''; sel = i; const s = ink.find(x => x.id === i), h = G('float'); if (!s) { sel = null; h.hidden = true; if (!tool) say(''); return; }
    const touch = narrow() || matchMedia('(pointer:coarse)').matches, B = (k, t, o = '') => `<button data-ink="${k}" ${o}>${t}</button>`, P = k => +priceAt(s[k]).toFixed(dp);
    const options = ['l', 'c'].includes(s.t) && opt.trend ? opt.trend(s, st) : null;
    const extra = (!options ? '' : options.length ? options.map((o, j) => o.run ? B('line:' + j, `${ico('bell', 16)}${esc(o.label)}`, 'class="say"') : `<small>${esc(o.label)}</small>`).join('') : '<small>請選不同根、已有報價的兩個點</small>') + (['h', 'hr', 'pt'].includes(s.t) && onAlert ? B('alert', `${ico('bell', 16)}到價提醒`, 'class="say"') : '') + (s.t === 'p' && opt.onPlan ? B('size', '能買幾股', 'class="say"') + B('plan', '寫成計畫', 'class="say"') : '');
    if (!tool) say(''); const box = touch ? $('.kc-info', root) : $('.kc-wrap', root); if (h.parentNode !== box) box.append(h); h.hidden = false; h.classList.toggle('flat', touch); h.innerHTML = floatHtml(s, { pop, extra, touch });
    if (!touch) { const [x, y] = st.fpos || [0.5, 0.1]; h.style.left = `clamp(56px, calc(${(x * 100).toFixed(1)}% - ${h.offsetWidth / 2}px), calc(100% - ${h.offsetWidth + 70}px))`; h.style.top = `${(y * 100).toFixed(1)}%`; } else h.style.left = h.style.top = '';
    const set = o => { if (commit(ink.map(x => x.id === s.id ? tidy({ ...s, ...o }) : x))) select(s.id, true); }, like = o => { st.style = { ...st.style, ...o }; keep(); pop = ''; set(o); };
    $$('[data-pop]', h).forEach(b => b.onclick = () => { pop = pop === b.dataset.pop ? '' : b.dataset.pop; select(s.id, true); });
    $$('[data-ink]', h).forEach(b => b.onclick = () => {
      const [k, v] = b.dataset.ink.split(':'); if (k === 'k') return like({ k: v }); if (k === 'w' || k === 's') return like({ [k]: +v }); if (k === 'x') { pop = ''; return set({ x: v }); } if (k === 'o') return set({ o: s.o ? 0 : 1 }); if (k === 'z') return set({ z: s.z ? 0 : 1 });
      if (k === 'text') return write(s.x, x => { say(''); if (x) set({ x }); else select(s.id); }); if (k === 'size' || k === 'plan') return opt.onPlan(k, { entry: P('a'), stop: P('b'), target: P('e') });
      if (k === 'line') { const error = options[+v].run(); if (error) return showError(error); }
      if (k === 'clone') return copy(s); if (k === 'copy') { clip = s; select(s.id); return say('複製好了，按 Ctrl+V 貼上，換一檔股票也可以'); }
      if (k === 'top' || k === 'low') { const rest = ink.filter(x => x.id !== s.id); if (commit(k === 'top' ? [...rest, s] : [s, ...rest])) select(s.id); return; }
      if (k === 'i') { act('i', s.id); return select(null); }
      if (k === 'alert') onAlert(+(s.t === 'h' ? s.a.p : priceAt(s.a)).toFixed(dp)); if (k === 'del') remove(s.id); else select(null); S.redraw?.();
    });
  }
  // 再畫一個一樣的：往右下移一點，才看得出有兩個
  function copy(s) {
    if (ink.length >= MOST) return say(`一檔最多 ${MOST} 個，先刪掉幾個再畫`); const L = pointsOf(s).map(q => S.at0(q)), last = pointsOf(s); if (L.some(q => !q)) { const c = tidy(s, q => q, newId()); if (c && commit([...ink, c])) select(c.id); return; }
    const c = tidy({ ...withPoints(s, L.map((q, i) => { const z = at(q.x + 18, q.y + 18, { px: 0, flat: s.t === 'h' }); return last[i].at ? { ...z, at: last[i].at } : z; })), z: 0 }, q => q.p > 0 ? q : null, newId()); if (c && commit([...ink, c])) select(c.id);
  }
  const act = (k, i) => { const s = ink.find(x => x.id === i); if (!s) return; if (k === 'del') { if (s.z) return say('鎖住了，先解鎖再刪'); remove(i); } else commit(ink.map(x => x.id === i ? tidy({ ...x, [k]: x[k] ? 0 : 1 }) : x)); };
  // 寫字：放在提示列，手機的鍵盤不會蓋住
  function write(was, done) { const h = G('hint'); G('float').hidden = true; h.hidden = false; h.innerHTML = `<form class="kc-write"><input maxlength="${TEXT}" value="${esc(was)}" aria-label="要寫的字" placeholder="例如：跌破這裡就賣"><button>好</button><button type="button" data-no>取消</button></form>`; const f = $('form', h), i = $('input', h); i.focus(); f.onsubmit = e => { e.preventDefault(); done(i.value.trim()); }; $('[data-no]', h).onclick = () => done(was); }
  const remove = i => { if (ink.find(x => x.id === i)?.z) return; if (commit(ink.filter(x => x.id !== i))) { select(null); S.redraw?.(); } }, wayBack = k => { if (commit(k)) select(null); };
  const fold = () => { open = ''; G('fly').hidden = true; G('ctx').hidden = true; };
  function inkBar() {
    const el = G('ink'), F = G('fav'), on = barOn() && !easy(), o = { plan: !!opt.onPlan }, small = narrow(); el.hidden = !on; $('[data-do=bar]', root).setAttribute('aria-pressed', on); F.hidden = !on || small || st.favs === false || !(st.fav || []).length; objects(); if (!on) return fold();
    const was = [el.scrollLeft, el.scrollTop]; el.innerHTML = barHtml({ st, tool, small, undo: past.canUndo, redo: past.canRedo, opt: o }); [el.scrollLeft, el.scrollTop] = was; if (!F.hidden) { F.innerHTML = favHtml({ st, tool, opt: o }); const [x, y] = st.pos || [0.32, 0.02]; F.style.left = `clamp(56px, calc(${(x * 100).toFixed(1)}% - ${F.offsetWidth / 2}px), calc(100% - ${F.offsetWidth + 72}px))`; F.style.top = `${(y * 100).toFixed(1)}%`; }
    if (open) flyout(open, false);
  }
  function flyout(g, toggle = true) {
    const el = G('fly'); if (toggle && open === g) return fold(); open = g; G('ctx').hidden = true; el.innerHTML = flyHtml(g, { st, tool, opt: { plan: !!opt.onPlan } }); el.hidden = false; const b = $(`[data-fly="${g}"]`, G('ink')); if (narrow() || !b) { el.style.top = ''; return; }
    const w = $('.kc-wrap', root).getBoundingClientRect(), r = b.getBoundingClientRect(); el.style.top = Math.max(0, Math.min(r.top - w.top - 20, w.height - el.offsetHeight - 4)) + 'px';
  }
  const word = s => ['m', 'co', 'em'].includes(s.t) ? s.x : s.t === 'h' ? num(s.a.p) : pointsOf(s)[0].d.slice(2).replaceAll('-', '/');
  function objects() { const box = G('objs'); box.innerHTML = things(ink, sel, word); $('summary', box.closest('details')).textContent = ink.length ? `物件 ${ink.length}` : '物件'; }

  // ── 重播：先選一天，再一根一根往後走 ──
  function replay(on) {
    clearInterval(play?.t); if (tool) setTool(null); select(null); play = on ? { i: 0, sp: 1 } : null; $('[data-do=replay]', root).setAttribute('aria-pressed', !!on); plot.classList.toggle('cutting', !!on); G('rep').hidden = !on; if (!on) { say(''); build(); return; } repBar(); say('在圖上點一天，從那天開始往後播。後面的日期會先遮起來。');
  }
  function startAt(x) { const { D, last } = S, i = Math.max(20, Math.min(last - 1, Math.round(chart.timeScale().coordinateToLogical(x) ?? last))); Object.assign(play, { i: D.end[i], pos: null, sum: [] }); plot.classList.remove('cutting'); say(''); const r = view(), w = r.to - r.from; build({ from: i - w * 0.75, to: i + w * 0.25 }); repBar(); }
  function step(n) { if (!play?.i) return; const size = { D: 1, W: 5, M: 21 }[st.unit], i = Math.max(20, Math.min(bars.length - 1, play.i + n * size)); if (i === play.i) return run(false); play.i = i; if (n > 0) refresh(); else build(view()); repBar(); if (i >= bars.length - 1) run(false); }
  function run(on) { clearInterval(play.t); play.on = on; if (on) play.t = setInterval(() => root.isConnected ? step(1) : clearInterval(play?.t), 1000 / play.sp); repBar(); }
  // 重播裡的假裝買賣：只記這次，不會存
  function trade() { const p = S.D.close.at(-1), d = S.D.b.at(-1)[0]; if (play.pos) { play.sum = [...play.sum, p / play.pos.p - 1]; play.pos = null; } else play.pos = { p, d }; repBar(); }
  function repBar() {
    const el = G('rep'), B = (k, i, t, o = '') => `<button data-do="${k}" aria-label="${t}" title="${t}" ${o}>${ico(i, 18)}</button>`; if (!play) return; if (!play.i) { el.innerHTML = '<b>重播</b><span>先在圖上點一天</span><button data-do="replay">離開</button>'; return; }
    const now = S.D.close.at(-1), pc = v => `<b class="num ${cls(v)}">${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%</b>`, all = play.sum.reduce((s, r) => s * (1 + r), 1) - 1;
    el.innerHTML = `<b>重播</b>${B('repick', 'cal', '重新選一天')}${B('prev', 'back1', '退一根')}${B('run', play.on ? 'stop' : 'play', play.on ? '暫停' : '播放')}${B('step', 'fwd1', '往後一根（→）')}<span class="seg" role="group" aria-label="速度">${[1, 3, 8].map(v => `<button data-speed="${v}" aria-pressed="${play.sp === v}">${v} 倍</button>`).join('')}</span><button data-do="trade" class="${play.pos ? '' : 'main'}">${play.pos ? '假裝賣出' : '假裝買進'}</button><span class="num">${play.pos ? `抱著 ${pc(now / play.pos.p - 1)}` : ''}${play.sum.length ? `　做完 ${play.sum.length} 次，共 ${pc(all)}` : ''}</span><span class="sp"></span><small>還有 ${bars.length - 1 - play.i} 天</small><button data-do="replay">離開</button>`;
  }

  // ── 右鍵選單、存成圖片、比較、版面 ──
  function context(e) {
    if (matchMedia('(pointer:coarse)').matches || e.target.closest?.('.kc-ph') || easy()) return; e.preventDefault(); if (tool) return setTool(null); const p = where(e), el = G('ctx'), got = st.lock ? null : hit(S.screen?.() || [], p, plot.clientWidth, 9, S.env?.()), s = ink.find(x => x.id === got), price = p.y < chart.panes()[0].getHeight() ? S.k.coordinateToPrice(p.y) : null; select(got); S.redraw?.();
    const items = s ? [['clone', '再畫一個一樣的'], ['copy', '複製', 'Ctrl+C'], ['z', s.z ? '解鎖' : '鎖住'], ['i', '藏起來'], ...(s.z ? [] : [['del', '刪除', 'Delete']])] : [['reset', '回到原本的範圍', 'Alt+R'], ...(price > 0 ? [['line', `在 ${num(price)} 畫水平線`], ...(onAlert ? [['alert', `到 ${num(price)} 時提醒我`]] : [])] : []), ...(clip ? [['paste', `貼上${TOOLS[clip.t].name}`, 'Ctrl+V']] : []), ['shot', '存成圖片', 'Alt+S'], ['clear', '清除全部畫線'], ['wm', st.wm ? '不顯示背景的名稱' : '顯示背景的名稱'], ['keys', '快捷鍵']];
    el.innerHTML = items.map(([k, t, h]) => `<button role="menuitem" data-c="${k}">${esc(t)}${h ? `<kbd>${h}</kbd>` : ''}</button>`).join(''); fold(); el.hidden = false; const w = $('.kc-wrap', root).getBoundingClientRect(); el.style.left = Math.min(e.clientX - w.left, w.width - el.offsetWidth - 4) + 'px'; el.style.top = Math.max(0, Math.min(e.clientY - w.top, w.height - el.offsetHeight - 4)) + 'px';
    $$('[data-c]', el).forEach(b => b.onclick = () => { fold(); const k = b.dataset.c; if (s && ['z', 'i', 'del'].includes(k)) { act(k, s.id); return select(k === 'z' ? s.id : null); } ({ clone: () => copy(s), copy: () => { clip = s; }, reset: () => span(), line: () => finish({ t: 'h', a: { d: at(p.x, p.y).d, p: +price.toFixed(dp) } }), alert: () => onAlert(+price.toFixed(dp)), paste, shot, clear: () => $('[data-do=clear]', root)?.click(), wm: () => { st.wm = !st.wm; keep(); build(view()); }, keys: hotkeys })[k]?.(); }); $('button', el).focus({ preventScroll: true });
  }
  const paste = () => { if (clip) copy(clip); };
  const hotkeys = () => { const el = G('ctx'); el.innerHTML = `<b>快捷鍵</b><dl>${HOT.map(([k, t]) => `<dt>${k}</dt><dd>${t}</dd>`).join('')}</dl><button data-c="x">關閉</button>`; el.hidden = false; el.style.left = '60px'; el.style.top = '8px'; $('button', el).onclick = fold; };
  // 把圖和畫線存成一張圖片
  async function shot() {
    const base = chart.takeScreenshot(), k = base.width / plot.clientWidth, top = Math.round(34 * k), o = document.createElement('canvas'), c = o.getContext('2d'), z = S.D.b.at(-1); o.width = base.width; o.height = base.height + top; c.fillStyle = css('--bg'); c.fillRect(0, 0, o.width, o.height); c.drawImage(base, 0, top); for (const x of $$('.kc-rest,.kc-sheet', plot)) c.drawImage(x, 0, 0, x.width, x.height, 0, top, x.offsetWidth * k, x.offsetHeight * k);
    c.fillStyle = css('--ink'); c.font = `600 ${Math.round(15 * k)}px ${getComputedStyle(document.body).fontFamily}`; c.textBaseline = 'middle'; c.fillText(`${title}　${UNIT[st.unit]}線　${z[0].replaceAll('-', '/')} 收 ${full(z[4])}`, 10 * k, top / 2); c.textAlign = 'right'; c.fillStyle = css('--mute'); c.fillText('DDstock', o.width - 10 * k, top / 2);
    const blob = await new Promise(ok => o.toBlob(ok, 'image/png')), name = `${key}-${z[0]}.png`, file = new File([blob], name, { type: 'image/png' }); if (narrow() && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); say('圖片存好了'); setTimeout(() => { if (!tool && !sel) say(''); }, 1800);
  }
  const CMP = ['--c2', '--c5', '--c6'];
  async function compare(q) { if (cmp.length >= 3) return say('最多疊三檔，先拿掉一檔'); const x = await opt.other(q).catch(() => null); if (!x) return say(`找不到「${q}」`); if (cmp.some(y => y.name === x.name)) return; const L = x.bars, at = new Map(L.map(b => [b[0], b[4]])); cmp = [...cmp, { name: x.name, at, near: d => L[Math.max(0, slotOf(L, d))]?.[4], color: CMP.find(c => !cmp.some(y => y.color === c)) }]; say(''); build(view()); menus(); }

  // 拖曳：先點選，再拖圓點（改形狀）或拖線（整條移動）。放開才存成一步。選了工具時，按住拖就是直接畫
  const where = e => { const r = plot.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function down(e) {
    fold(); press = e.isPrimary && !(e.button > 0) && !e.target.closest?.('.kc-ph') ? { ...where(e), id: e.pointerId, pan: !peer && !tool && e.pointerType === 'mouse' } : null; if (!press || play && !play.i) return;
    if (tool) { const p = press; if (p.y > chart.panes()[0].getHeight() || p.x > plot.clientWidth - chart.priceScale('right').width()) return; grab = { draw: true, x: e.clientX, y: e.clientY, p, id: e.pointerId, L: [], moved: false }; plot.setPointerCapture?.(e.pointerId); return; }
    if (!sel || st.lock || st.hide) return; const s = ink.find(x => x.id === sel); if (!s || s.z) return; const v = S.screen?.().find(x => x.id === sel), p = where(e), touch = e.pointerType !== 'mouse'; if (!v) return;
    const g = grip(v, p, touch ? 24 : 12), k = g >= 0 ? g : hit([v], p, plot.clientWidth, touch ? 18 : 9, S.env()) ? 'all' : ''; if (k === '') return;
    press.pan = false;
    grab = { k, s, v: pointsOf(v), x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, touch }; plot.setPointerCapture?.(e.pointerId); e.preventDefault(); e.stopPropagation();
  }
  function drag(e) {
    if (!e.buttons && e.pointerType === 'mouse') press = null;
    if (!grab || e.pointerId !== grab.id) return; const dx = e.clientX - grab.x, dy = e.clientY - grab.y; if (!grab.moved && Math.hypot(dx, dy) < (grab.draw ? 8 : 4)) return; grab.moved = true;
    if (grab.draw) {
      const p = where(e), T = TOOLS[tool]; if (!T) return; if (T.free) { for (const q of e.getCoalescedEvents?.().map(where) || [p]) { const z = grab.L.at(-1); if (!z) grab.L.push({ ...grab.p, q: at(grab.p.x, grab.p.y, { px: 0, free: true }) }); else if (Math.hypot(q.x - z.x, q.y - z.y) > 2) grab.L.push({ ...q, q: at(q.x, q.y, { px: 0, free: true }) }); } draft = { t: tool, L: grab.L.map(z => z.q) }; hover = null; } else if (T.points > 1) { if (!grab.from) { const q = pick({ point: grab.p }); if (!(q.p > 0)) return; grab.from = draft?.L || []; if (!grab.from.length) grab.from = [q]; draft = { t: tool, L: grab.from }; } hover = pick({ point: p, sourceEvent: e }, true); } S.redraw?.(); return;
    }
    const { k, s, v } = grab, flat = s.t === 'h', free = TOOLS[s.t].free, L0 = pointsOf(s), one = i => { const z = at((flat ? 0 : v[i].x) + dx, v[i].y + dy, { px: k === 'all' && !flat ? 0 : 8, flat, free }); return flat ? { ...z, d: s.a.d } : z; }, L = L0.map((q, i) => k === 'all' || k === i ? one(i) : q), next = withPoints(s, L);
    if (L.some(q => !(q.p > 0)) || s.t === 'p' && !(priceAt(next.b) < priceAt(next.a)) || s.t === 'ps' && !(priceAt(next.b) > priceAt(next.a))) return; live = next; const m = L[k === 'all' ? 0 : k], say2 = $('[data-say]', G('float')); if (say2) say2.textContent = `${num(flat ? m.p : priceAt(m))}${flat ? '' : '　' + m.d.slice(2).replaceAll('-', '/')}`; S.redraw?.();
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
  function drop(e) {
    if (e.type === 'pointercancel') press = null; if (!grab || e.pointerId !== grab.id) return; const g = grab, next = live; grab = live = null;
    if (g.draw) { if (!g.moved || !tool) return; press = null; if (e.type !== 'pointerup') { draft = hover = null; return S.redraw?.(); } if (TOOLS[tool].free) { if (g.L.length > 1) done(thin(g.L).map(z => z.q)); else setTool(tool); } else if (g.from && hover) put([...g.from, hover]); return; }
    if (g.moved && next && e.type === 'pointerup' && !commit(ink.map(x => x.id === next.id ? tidy(next) : x))) return; select(g.s.id); S.redraw?.();
  }
  // 圖表元件自己也聽滑鼠和觸控，拖線的時候不讓它收到，圖才不會跟著跑
  const mute = e => { if (grab) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); } };

  // ── 工具列 ──
  const D0 = () => ({ vol: bars.some(b => b[5] > 0) });
  function menus() {
    $$('[data-unit]', root).forEach(b => b.setAttribute('aria-pressed', b.dataset.unit === st.unit)); const cur = wantSpan(); $('[data-do=adj]', root)?.setAttribute('aria-pressed', !!st.adj);
    G('span').innerHTML = SPAN[st.unit].map(([t, m]) => `<button data-span="${m}" aria-pressed="${!!aim && cur === m}">${t}</button>`).join('');
    for (const [k, on] of [['pct', st.pct || cmp.length], ['log', st.log && !st.pct && !cmp.length], ['inv', st.inv]]) $(`[data-do=${k}]`, root)?.setAttribute('aria-pressed', !!on);
    const ck = (attr, on, t, c = '', tip = '') => `<label class="ck"${tip ? ` title="${esc(tip)}"` : ''}><input type="checkbox" ${attr} ${on ? 'checked' : ''}>${c ? `<i style="background:${V(c)}"></i>` : ''}${t}</label>`;
    G('type').innerHTML = `<fieldset><legend>畫成什麼樣子</legend>${TYPES.map(([k, t]) => `<label class="ck"><input type="radio" name="${id}-type" data-type="${k}" ${st.type === k ? 'checked' : ''}>${t}</label>`).join('')}</fieldset>${st.type === 'ha' ? '<small>平均 K 線上的開高低收是平均過的，不是真的成交價。上方那一列才是真的。</small>' : ''}<fieldset>${ck('data-opt="wm"', st.wm, '背景顯示名稱')}</fieldset>`;
    const O = S ? OVERS.filter(o => o.has(S.D.ctx)) : [];
    G('opt').innerHTML = `<fieldset><legend>均線</legend>${MA.map(m => ck(`data-ma="${m.n}"`, st.ma.includes(m.n), `${m.n} ${UNIT[st.unit]}${maName(m.n, st.unit) !== `${m.n} ${UNIT[st.unit]}` ? `（${maName(m.n, st.unit)}）` : ''}`, m.color)).join('')}</fieldset>
      <fieldset><legend>疊在主圖</legend>${ck('data-opt="boll"', st.boll, '布林通道（20, 2）')}${D0().vol ? ck('data-opt="vp"', st.vp, '分價量：哪個價位成交最多') : ''}${O.map(o => ck(`data-over="${o.id}"`, st.over.includes(o.id), o.name, '', o.how)).join('')}</fieldset>
      <fieldset><legend>顯示</legend>${[['log', '對數刻度（看長期）'], ['room', '右邊留空白（看線會走到哪）'], ...(hasAdj ? [['ex', '標示除權息']] : []), ['tag', '標示最高最低價'], ...(lines.length ? [['mark', '顯示停損與成本線']] : [])].map(([k, t]) => ck(`data-opt="${k}"`, st[k], t)).join('')}</fieldset>
      <fieldset><legend>副圖</legend><span class="row" style="flex-wrap:nowrap;gap:8px"><button data-do="more" ${S?.D.panels.length >= 4 ? 'disabled' : ''}>多加一個</button><button data-do="less" ${S?.D.panels.length <= 1 ? 'disabled' : ''}>拿掉一個</button></span><small>副圖左上角可以換成別的指標</small></fieldset>`;
    G('trend').innerHTML = `<fieldset><legend>自動標在圖上</legend>${AUTO.map(([k, t]) => ck(`data-auto="${k}"`, st.auto?.[k], t)).join('')}</fieldset><small>都是照固定規則算的，只描述已經發生的走勢。<a href="#draw">學怎麼看趨勢</a></small>`;
    const own = store.get('kt', []); G('sets').innerHTML = `<fieldset><legend>一次換好指標和副圖</legend>${SETS.map(([t], i) => `<button data-set="${i}">${t}</button>`).join('')}</fieldset>${own.length ? `<fieldset><legend>自己存的</legend>${own.map((x, i) => `<span class="row" style="flex-wrap:nowrap;gap:4px"><button data-own="${i}" style="flex:1">${esc(x.n)}</button><button data-kill="${i}" aria-label="刪除「${esc(x.n)}」">✕</button></span>`).join('')}</fieldset>` : ''}<fieldset><legend>把現在的存起來</legend><span class="row" style="flex-wrap:nowrap;gap:6px"><input data-g="setn" maxlength="12" placeholder="取個名字" aria-label="版面名稱"><button data-do="saveset">存</button></span></fieldset>`;
    if (opt.other) G('cmp').innerHTML = `<fieldset><legend>疊上另一檔，比誰漲得多</legend><span class="row" style="flex-wrap:nowrap;gap:6px"><input data-g="cmpq" maxlength="20" placeholder="代號或名稱" aria-label="要比較的股票"><button data-do="addcmp">加入</button></span></fieldset>${cmp.length ? `<fieldset>${cmp.map((x, i) => `<button data-uncmp="${i}"><i style="background:${V(x.color)}"></i>${esc(x.name)}　✕</button>`).join('')}</fieldset><small>比較時改用百分比刻度，從畫面最左邊那天開始算。</small>` : ''}`;
    G('play').innerHTML = `<fieldset><legend>把買賣點畫在圖上</legend>${[['', '不畫'], ...RULES.map(r => [r.id, r.name])].map(([k, t]) => `<label class="ck"><input type="radio" name="${id}-rule" data-rule="${k}" ${st.rule === k ? 'checked' : ''}>${esc(t)}${opt.grades?.[k] ? ` <small class="${GRADES[opt.grades[k]][1]}">${GRADES[opt.grades[k]][0]}</small>` : ''}</label>`).join('')}</fieldset><fieldset><legend>K 線型態</legend><label class="ck"><input type="checkbox" data-opt="pat" ${st.pat ? 'checked' : ''}>標出近一年的型態（日線）</label></fieldset><small>沒有一種穩賺。先看<a href="#learn">策略教室</a>的成績再決定要不要用。</small>`;
  }
  const isFull = () => root.classList.contains('full');
  function setFull(on, push = true) { if (on === isFull()) return; root.classList.toggle('full', on); const fb = $('[data-do=full]', root); fb.innerHTML = on ? '離開' : FULL; fb.setAttribute('aria-label', on ? '離開全螢幕' : '全螢幕'); document.documentElement.classList.toggle('kc-lock', on); chart?.applyOptions({ handleScroll: { mouseWheel: on }, handleScale: { mouseWheel: on } }); peer?.chart.applyOptions({ handleScroll: { mouseWheel: on }, handleScale: { mouseWheel: on } }); if (on && push) history.pushState({ kc: id }, ''); if (!on && push && history.state?.kc === id) history.back(); requestAnimationFrame(place); if (on) plot.focus({ preventScroll: true }); }
  const back = () => { if (isFull()) { setFull(false, false); } };
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return; const d = b.dataset;
    if (d.fly) return flyout(d.fly);
    if (d.star) { const f = st.fav || []; st.fav = f.includes(d.star) ? f.filter(x => x !== d.star) : [...f, d.star].slice(-14); keep(); return inkBar(); }
    if (d.em) { st.em = d.em; keep(); return setTool('em'); }
    if (d.obj) { select(d.obj); S.redraw?.(); if (narrow()) b.closest('details').open = false; return objects(); }
    if (d.at) { const [k, i] = d.at.split(':'); act(k, i); if (sel === i && k !== 'z') select(null); return; }
    if (d.speed) { play.sp = +d.speed; return run(true); }
    if (d.set || d.own) { Object.assign(st, d.set ? SETS[+d.set][1] : Object.fromEntries(Object.entries(store.get('kt', [])[+d.own]?.s || {}).filter(([k]) => LOOK.includes(k)))); if (!Array.isArray(st.panels)) st.panels = defaults; if (!Array.isArray(st.ma)) st.ma = [20, 60]; if (!Array.isArray(st.over)) st.over = []; st.auto = { ...st.auto }; keep(); build(view()); return menus(); }
    if (d.kill) { store.set('kt', store.get('kt', []).filter((_, i) => i !== +d.kill)); return menus(); }
    if (d.uncmp) { cmp = cmp.filter((_, i) => i !== +d.uncmp); build(view()); return menus(); }
    if (d.do === 'pair') { peerUnit = peer ? '' : st.unit === 'D' ? 'W' : 'D'; pair(); show(null); }
    else if (d.peer && d.peer !== st.unit) { peerUnit = d.peer; pair(); show(null); }
    else if (d.unit) { if (d.unit === peerUnit) peerUnit = st.unit; st.unit = d.unit; keep(); build(); menus(); span(); if (play?.i) repBar(); }
    else if (d.span != null) { const m = d.span === 'y' ? 'y' : +d.span; st.span = { ...st.span, [st.unit]: m }; keep(); span(m); }
    else if (d.tool) { setTool(tool === d.tool ? null : d.tool); plot.focus({ preventScroll: true }); }
    else if (d.nav) { wantFull = isFull(); nav(+d.nav); }
    else if (d.do === 'close') b.closest('details').open = false; else if (d.do === 'bar') { st.bar = !barOn(); keep(); if (tool) setTool(null); inkBar(); } else if (d.do === 'undo' || d.do === 'redo') wayBack(d.do); else if (d.do === 'cursor') { setTool(null); select(null); S.redraw?.(); } else if (d.do === 'done') done(draft.L); else if (d.do === 'stay' || d.do === 'favs') { st[d.do] = d.do === 'favs' ? st.favs === false : !st.stay; keep(); inkBar(); } else if (d.do === 'snap' || d.do === 'lock' || d.do === 'hide') { st[d.do] = !st[d.do]; keep(); select(null); inkBar(); S.redraw?.(); if (d.do === 'lock') say(st.lock ? '畫線鎖住了，不會誤碰到' : ''); }
    else if (d.do === 'tools') { st.open = !st.open; keep(); tools(st.open); } else if (d.do === 'stop') { setTool(null); plot.focus({ preventScroll: true }); } else if (d.do === 'adj') { st.adj = !st.adj; keep(); build(view()); menus(); }
    else if (d.do === 'in') zoom(0.65); else if (d.do === 'out') zoom(1.55); else if (d.do === 'full') setFull(!isFull()); else if (d.do === 'exit') setFull(false);
    else if (d.do === 'clear') { if (!ink.length) return say('這檔還沒有畫線'); const all = ink.filter(s => !s.z), left = ink.length - all.length; if (!all.length) return say('剩下的都鎖住了，先解鎖再刪'); if (!commit(ink.filter(s => s.z))) return; select(null); say(`清掉 ${all.length} 個畫線${left ? `，鎖住的 ${left} 個留著` : ''}。按「復原」可以拿回來`); }
    else if (d.do === 'more') { const next = S.D.ok.find(p => !S.D.panels.includes(p.id)); if (next) { st.panels = [...S.D.panels, next.id].slice(0, 4); keep(); build(view()); menus(); } }
    else if (d.do === 'nocheck') { st.auto = { ...st.auto, ck: false }; keep(); verdict(); menus(); }
    else if (d.do === 'pct' || d.do === 'log' || d.do === 'inv') { if (d.do === 'pct' && cmp.length) return say('比較時一定要用百分比'); st[d.do] = !st[d.do]; if (d.do !== 'inv' && st[d.do]) st[d.do === 'pct' ? 'log' : 'pct'] = false; keep(); build(view()); menus(); }
    else if (d.do === 'auto') chart.panes().forEach((_, i) => chart.priceScale('right', i).applyOptions({ autoScale: true }));
    else if (d.do === 'replay') replay(!play); else if (d.do === 'repick') replay(true); else if (d.do === 'prev') { run(false); step(-1); } else if (d.do === 'step') { run(false); step(1); } else if (d.do === 'run') run(!play.on); else if (d.do === 'trade') trade();
    else if (d.do === 'shot') shot(); else if (d.do === 'addcmp') { const q = G('cmpq').value.trim(); if (q) compare(q); }
    else if (d.do === 'saveset') { const t = G('setn').value.trim(); if (!t) return G('setn').focus(); store.set('kt', [...store.get('kt', []).filter(x => x.n !== t), { n: t, s: Object.fromEntries(LOOK.map(k => [k, st[k]])) }].slice(-12)); menus(); }
    else if (d.do === 'norule') { st.rule = ''; keep(); build(view()); menus(); }
    else if (d.do === 'less') { st.panels = S.D.panels.slice(0, -1); keep(); build(view()); menus(); }
  });
  const pickDay = () => { const i = $('[data-go]', root); i.focus(); try { i.showPicker(); } catch { /* 有些瀏覽器不給程式打開日期 */ } };
  $('[data-go]', root)?.addEventListener('click', () => { if (matchMedia('(hover:hover)').matches) pickDay(); }); // 手機點了自己會開，滑鼠點到字也要能開
  root.addEventListener('change', e => { const d = e.target.dataset; if (d.go != null) return goDay(e.target.value); if (d.over) st.over = e.target.checked ? [...st.over, d.over].slice(-6) : st.over.filter(x => x !== d.over); else if (d.auto) { st.auto = { ...st.auto, [d.auto]: e.target.checked }; keep(); verdict(); S.redraw?.(); return; } else if (d.type) st.type = d.type; else if (d.ma) { const v = +d.ma; st.ma = e.target.checked ? [...st.ma, v].sort((a, b) => a - b) : st.ma.filter(x => x !== v); } else if (d.rule != null) { st.rule = d.rule; e.target.closest('details').open = false; } else if (d.opt) { st[d.opt] = e.target.checked; if (d.opt === 'log' && st.log) st.pct = false; } else return; keep(); build(view()); menus(); });
  // 去某一天：放在畫面中間
  function goDay(d) { if (!d) return; const r = view(), w = r.to - r.from, i = Math.max(0, slotOf(S.D.b, d)); aim = null; chart.timeScale().setVisibleLogicalRange({ from: i - w / 2, to: i + w / 2 }); lit(null); requestAnimationFrame(() => { if (!chart) return; chart.setCrosshairPosition(S.D.b[i][4], S.D.b[i][0], S.k); show(i); }); }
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
    const act = { ArrowLeft: () => move(i - (e.shiftKey ? 10 : 1)), ArrowRight: () => move(i + (e.shiftKey ? 10 : 1)), Home: () => move(0), End: () => move(last), '+': () => zoom(0.65), '=': () => zoom(0.65), '-': () => zoom(1.55), ...(play?.i ? { ArrowRight: () => { run(false); step(1); }, ArrowLeft: () => { run(false); step(-1); }, ' ': () => run(!play.on) } : {}) }[e.key]; if (act) { e.preventDefault(); act(); }
  });
  // 整頁都能用的快捷鍵：正在打字、或開著別的視窗時不搶
  function hot(e) {
    if (e.defaultPrevented || e.isComposing || easy() || !root.isConnected || !root.offsetParent || document.querySelector('dialog[open]') || e.target.closest?.('input,textarea,select,[contenteditable]')) return; const mod = e.ctrlKey || e.metaKey, k = e.code.replace('Key', ''); let f = null;
    if (e.altKey && !mod) { const t = Object.keys(TOOLS).find(t => TOOLS[t].key === k); f = t ? () => { if (!barOn()) { st.bar = true; } setTool(t); } : { R: () => span(), I: () => $('[data-do=inv]', root).click(), L: () => $('[data-do=log]', root).click(), P: () => $('[data-do=pct]', root).click(), G: pickDay, S: shot }[k]; }
    else if (mod) f = { Z: () => wayBack(e.shiftKey ? 'redo' : 'undo'), Y: () => wayBack('redo'), C: sel && !String(getSelection()) ? () => { clip = ink.find(s => s.id === sel); say('複製好了，按 Ctrl+V 貼上，換一檔股票也可以'); } : null, V: clip ? paste : null }[k];
    else if (sel && (e.key === 'Delete' || e.key === 'Backspace')) f = () => remove(sel); else if (e.key === 'Enter' && tool && TOOLS[tool].many && draft?.L?.length > 1) f = () => done(draft.L);
    if (f) { e.preventDefault(); f(); }
  }
  const esckey = e => { if (e.key !== 'Escape' || e.defaultPrevented) return; const m = $('details.menu[open]', root); if (m) { m.open = false; $('summary', m).focus(); } else if (!G('ctx').hidden || open) fold(); else if (tool || draft || sel || ruler) { setTool(null); ruler = null; select(null); S.redraw?.(); } else if (play) replay(false); else if (isFull()) setFull(false); };
  // 常用列和設定列可以拖走，位置記下來
  function haul(e) {
    const g = e.target.closest?.('[data-grip]'); if (!g || e.button > 0) return; e.preventDefault(); const el = g.parentNode, w = $('.kc-wrap', root).getBoundingClientRect(), r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; g.setPointerCapture(e.pointerId);
    const move = q => { el.style.left = Math.max(0, Math.min(q.clientX - w.left - dx, w.width - r.width)) + 'px'; el.style.top = Math.max(0, Math.min(q.clientY - w.top - dy, w.height - r.height)) + 'px'; }, end = () => { g.removeEventListener('pointermove', move); const z = el.getBoundingClientRect(); st[g.dataset.grip === 'fav' ? 'pos' : 'fpos'] = [(z.left - w.left + z.width / 2) / w.width, (z.top - w.top) / w.height].map(v => Math.round(v * 1000) / 1000); keep(); }; g.addEventListener('pointermove', move); g.addEventListener('pointerup', end, { once: true }); g.addEventListener('pointercancel', end, { once: true });
  }
  const outside = e => { $$('details.menu[open]', root).forEach(m => { if (!m.contains(e.target)) m.open = false; }); if ((open || !G('ctx').hidden) && !e.target.closest?.('.kc-fly,.kc-ctx,[data-fly]')) fold(); };
  // 滾輪：沒按 Ctrl 時頁面照常捲動；按著 Ctrl 才縮放，左右滑則移動圖。全螢幕時直接縮放
  let told = false; const wheel = e => { if (isFull() || !S) return; if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY > 0 ? 1.18 : 0.85); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); const r = view(), w = r.to - r.from, dx = e.deltaX / plot.clientWidth * w; if (r.to + dx < S.last + w * 0.5 && r.from + dx > -w * 0.5) chart.timeScale().setVisibleLogicalRange({ from: r.from + dx, to: r.to + dx }); } else if (!told && !tool) { told = true; say('按住 Ctrl 再滾，可以放大縮小'); setTimeout(() => { if (!tool && !sel) say(''); }, 1800); } };
  plot.addEventListener('wheel', wheel, { passive: false }); const look = () => { build(view()); menus(); inkBar(); }; addEventListener('dd:look', look);
  plot.addEventListener('pointerdown', down, true); plot.addEventListener('pointermove', drag); for (const t of ['pointerup', 'pointercancel']) plot.addEventListener(t, drop); plot.addEventListener('pointerup', lift); for (const t of ['mousedown', 'mousemove', 'touchstart', 'touchmove']) plot.addEventListener(t, mute, { capture: true, passive: false });
  root.addEventListener('pointerdown', haul); plot.addEventListener('contextmenu', context); addEventListener('keydown', hot); addEventListener('keydown', esckey); addEventListener('popstate', back); document.addEventListener('pointerdown', outside);

  wide.addEventListener('change', pair);
  tools(!!st.open); menus(); build(); menus(); inkBar(); if (wantFull) { wantFull = false; setFull(true); }
  return {
    // 籌碼晚一步載入時，補上資料重畫，不動目前的縮放位置
    update(o = {}) { if ('chip' in o) chip = o.chip; if ('big' in o) big = o.big; if ('lines' in o) lines = o.lines; if ('ref' in o) ref = o.ref; if ('rule' in o) { st.rule = o.rule; keep(); } if ('pat' in o) { st.pat = o.pat; keep(); } if (o.panels && !saved.panels) st.panels = o.panels.slice(0, narrow() ? 2 : 3); build(view()); menus(); },
    destroy() { wide.removeEventListener('change', pair); peer?.chart.remove(); peer = null; removeEventListener('dd:look', look); clearInterval(play?.t); play = null; removeEventListener('keydown', hot); removeEventListener('keydown', esckey); removeEventListener('popstate', back); document.removeEventListener('pointerdown', outside); document.documentElement.classList.remove('kc-lock'); ro?.disconnect(); chart?.remove(); chart = null; },
  };
}
