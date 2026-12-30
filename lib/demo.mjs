// 示意資料：只用來在沒有網路時檢查畫面與跑測試。數字全部是亂數，不是行情；畫面會一直顯示「示意資料」橫幅。
import { THEMES, US } from './universe.mjs';
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = r => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
export const weekdaysBack = (end, n) => { const out = []; for (let t = Date.parse(end + 'T00:00:00Z'); out.length < n; t -= 864e5) { const w = new Date(t).getUTCDay(); if (w && w < 6) out.unshift(new Date(t).toISOString().slice(0, 10)); } return out; };
export function walk(r, dates, start, vol, mkt = null, beta = 1, drift = 0.0003) { let c = start, reg = 0; const bars = []; dates.forEach((d, i) => { if (r() < 0.01) reg = gauss(r) * 0.0012; const ret = drift + reg + (mkt ? beta * mkt[i] : 0) + gauss(r) * vol, o = c * (1 + gauss(r) * vol * 0.3), n = c * Math.exp(Math.max(-0.1, Math.min(0.095, ret))); bars.push([d, o, Math.max(o, n) * (1 + r() * vol * 0.6), Math.min(o, n) * (1 - r() * vol * 0.6), n, Math.round(2e6 * (0.6 + r()) * (1 + Math.abs(ret) * 30))]); c = n; }); return bars; }
// 族群對到官方的產業名稱，區塊圖才會像真的市場分成很多塊；大公司的成交量也放大一點
const KINDS = { 金融保險業: 'fin bank', 電腦及週邊設備業: 'server ipc', 電子零組件業: 'cool psu hinge conn pcb ccl abf passive xtal probe', 通信網路業: 'net leo tel', 光電業: 'optic lens panel led', 電子通路業: 'chan', 電機機械: 'grid robot tool mil', 電器電纜: 'cable', 綠能環保: 'green waste bbu', 汽車工業: 'car', 橡膠工業: 'tire', 航運業: 'ship bulk air', 塑膠工業: 'chemi', 鋼鐵工業: 'steel', 水泥工業: 'cement', 紡織纖維: 'textile', 運動休閒: 'shoe sport', 食品工業: 'food', 貿易百貨業: 'retail', 觀光餐旅: 'dine', 建材營造業: 'build fab', 生技醫療業: 'drug pharm med health', 數位雲端: 'soft game', 其他電子業: 'mech equip' };
const kindOf = id => Object.keys(KINDS).find(k => KINDS[k].split(' ').includes(id)) || '半導體業', LEAD = { 2330: 40, 2317: 14, 2454: 12, 2308: 9, 2382: 8, 3231: 7, 3037: 6, 2303: 5, 2603: 5, 2881: 4, 2882: 4, 2891: 4, 2412: 3, 3711: 4, 6669: 6, 3017: 5, 2345: 5, 2327: 4 };
// 給訪客看的那一份會公開：真的公司只有亂數的股價和財報，不編虧損、處分、違約這類壞消息，那些全部放在下面五家不存在的公司
export const MADE = [['9991', '示範電子'], ['9992', '示範營造'], ['9993', '示範生技'], ['9994', '示範航運'], ['9995', '示範食品']].map(([id, name]) => ({ id, name }));
export const TOUR = { days: 1700, stocks: 150, tour: true };
export function demo(end = '2026-12-24', { days = 3200, stocks = Infinity, tour = false } = {}) {
  const r = rng(7), dates = weekdaysBack(end, days), twii = walk(r, dates, 9000, 0.009), mret = twii.map((b, i) => i ? Math.log(b[4] / twii[i - 1][4]) : 0), D = f => Object.fromEntries(dates.map((d, i) => [d, f(i)])), raw = { demo: true, generatedAt: new Date().toISOString(), twii, amount: D(i => 3.5e11 * (0.8 + r() * 0.5) * (1 + Math.abs(mret[i]) * 15)), totalInst: D(i => ({ f: mret[i] * 1.2e12 + gauss(r) * 8e9, t: gauss(r) * 2e9, d: gauss(r) * 3e9 })) };
  let m = 3e11, o = -20000; raw.margin = D(i => (m *= 1 + mret[i] * 0.5 + gauss(r) * 0.003)); raw.futOI = D(() => (o = o * 0.98 - 400 + gauss(r) * 2500));
  raw.otc = walk(r, dates, 120, 0.011, mret, 1).map(b => [...b.slice(0, 5), 8e10 * (0.7 + r())]); const flat = (c, v) => walk(r, dates, c, v, null, 1, 0);
  raw.us = { DJI: walk(r, dates, 25000, 0.007, mret, 0.4), N225: walk(r, dates, 22000, 0.01, mret, 0.4), KS11: walk(r, dates, 2300, 0.01, mret, 0.5), TNX: flat(3, 0.01), SOX: walk(r, dates, 3000, 0.012, mret, 0.8), VIX: dates.map((d, i) => { const v = 15 + Math.abs(mret[i]) * 500 + r() * 4; return [d, v, v, v, v, 0]; }), TWD: walk(r, dates, 31, 0.002, null, 1, 0), SPX: walk(r, dates, 2500, 0.007, mret, 0.4), IXIC: walk(r, dates, 9000, 0.009, mret, 0.5), TSM: walk(r, dates, 60, 0.014, mret, 1) }; { const q = rng(23), w = (c, v, k = 1) => walk(q, dates, c, v, mret, k, 0); Object.assign(raw.us, { DXY: w(100, 0.004, -0.05), GOLD: w(1800, 0.008, 0), OIL: w(70, 0.02, 0.3), BTC: w(20000, 0.03, 0.8) }); raw.extra = { IRX: w(3, 0.006, 0), HYG: w(80, 0.003, 0.2), IEF: w(95, 0.003, -0.1) }; }
  /* 含股息的指數：示意資料一年當作配 3% */ const total = b => b.map((x, i) => [x[0], x[4] * 1.03 ** (i / 245)]); raw.twTotal = total(twii); raw.usTotal = total(raw.us.SPX).map(([d, c]) => [d, c, c, c, c, 0]); /* 格式和真的來源一樣：FinMind 只有收盤，Yahoo 是整根日 K、沒有成交量 */
  raw.list = []; raw.quotes = {}; raw.val = {}; raw.rev = {}; raw.eps = {}; raw.marginStock = {}; raw.feed = { at: raw.generatedAt, mk: { tw: [[`${end} 13:40`, '示意新聞：不是真的', '示意', 'https://example.com/a']], intl: [], ex: [] }, co: [[end, '17:05', tour ? '9991' : '2330', '示意公告：公告本公司董事會決議辦理現金增資']], st: {} }; raw.usBars = {}; raw.flags = {}; raw.exdiv = {}; raw.ratios = {}; raw.balance = {}; raw.pledge = {}; raw.insider = {}; raw.big = {}; raw.traps = {}; const B = {}, C = {}, H = {};
  const PIN = new Set(['3037', '0050']), all = THEMES.flatMap(t => t.stocks.map((s, k) => [t, s, PIN.has(s.id) ? -1 : k])).sort((a, b) => a[2] - b[2]), size = rng(29), ids = [...(tour ? MADE.map(s => [{ id: '' }, s, 0]) : []), ...all.slice(0, stocks)], made = new Set(MADE.map(s => s.id)), real = id => tour && !made.has(id), idates = dates.slice(-300);
  for (const [t, s] of ids) {
    if (B[s.id]) continue; const etf = t.id === 'etf', b = walk(r, dates, 20 + r() * 200, etf ? 0.004 : 0.012 + r() * 0.012, mret, etf ? 0.9 : 0.6 + r() * 0.8), big = Math.exp(gauss(size) * 1.1) * (LEAD[s.id] || 1); for (const x of b) x[5] = Math.round(x[5] * big); const l = b.at(-1), p = b.at(-2); const cut = etf ? 0 : dates.length - 160, factor = b.map((_, k) => k < cut ? 0.96 : 1); B[s.id] = { bars: b, factor, adj: b.map((x, k) => x[4] * factor[k]), div: etf ? [] : [2022, 2023, 2024, 2025, 2026].map(y => [`${y}-07-15`, Math.round(r() * 60) / 10, 0]) };
    raw.quotes[s.id] = { date: end, name: s.name, o: l[1], h: l[2], l: l[3], c: l[4], v: l[5], amt: l[4] * l[5], chg: l[4] - p[4], mk: '上市' }; let mb = 4000; C[s.id] = { full: true, inst: idates.map(d => [d, Math.round(gauss(r) * 2e5), Math.round(gauss(r) * 8e4), Math.round(gauss(r) * 4e4)]), mg: idates.map(d => [d, Math.round(mb = Math.max(100, mb + gauss(r) * 60)), Math.round(r() * 200)]) };
    if (etf) continue; const loss = r() < 0.15 && !real(s.id), sales = 1e9 * (1 + r() * 50); raw.list.push({ id: s.id, name: s.name, industry: kindOf(t.id), market: '上市', shares: Math.round(1e8 * (1 + r() * 20)), ...(!real(s.id) && { full: `${s.name}股份有限公司（示意）`, est: '2001-05-08', on: '2010-03-15', web: 'https://example.com/' }) });
    raw.val[s.id] = { pe: loss ? null : 8 + r() * 45, pb: 1 + r() * 5, yield: r() * 6 }; raw.rev[s.id] = { ym: '11511', rev: sales / 9, yoy: gauss(r) * 25 + 8, mom: gauss(r) * 8, cum: sales, cumYoY: gauss(r) * 22 + 8 }; raw.eps[s.id] = { year: 115, q: 3, eps: loss ? -1 : 2 + r() * 10, sales, opIncome: sales * (loss ? -0.05 : 0.12), preTax: sales * (loss ? -0.04 : 0.14), netIncome: sales * (loss ? -0.04 : 0.11) }; raw.marginStock[s.id] = { bal: 5000 * r(), prev: 5000 * r(), limit: 20000, short: 100 };
    raw.ratios[s.id] = { period: '2026-Q3', gm: 10 + r() * 50, om: loss ? -5 : 12, nm: loss ? -4 : 11 }; raw.balance[s.id] = { debt: 20 + r() * 60, cur: 80 + r() * 200, bvps: 20 + r() * 80 }; raw.pledge[s.id] = r() < 0.2 && !real(s.id) ? r() * 90 : 0;
    const w = r(); if (tour ? s.id === '9991' || s.id === '9992' : w < 0.12) raw.flags[s.id] = [(tour ? s.id === '9991' : w < 0.04) ? { k: 'punish', from: '2026-12-21', to: '2027-01-05', min: 5 } : w < 0.06 ? { k: 'alter' } : { k: 'notice', from: end, note: '最近六個營業日累積之最後成交價漲幅達 32%' }]; if (r() < 0.1) raw.exdiv[s.id] = [{ date: '2027-01-05', cash: 2.5, stock: 0, sub: 0, price: 0 }];
    let rv = sales / 12; const rev = [], q = []; for (let k = 47; k >= 1; k--) { const t = new Date(Date.UTC(2026, 11 - k, 1)); rv *= 1 + gauss(r) * 0.05; rev.push([t.getUTCFullYear() * 100 + t.getUTCMonth() + 1, rv]); } for (let y = 2023; y <= 2026; y++) for (let k = 1; k <= (y === 2026 ? 3 : 4); k++) { const v = sales / 3 * (0.7 + r() * 0.5); q.push([y * 10 + k, v, v * 0.3, v * (loss ? -0.05 : 0.12), v * (loss ? -0.04 : 0.1), (loss ? -0.4 : 1) * (0.5 + r() * 2)]); } H[s.id] = { rev, q };
    // 每季獲利和本益比、股價要對得上：近四季加起來等於股價除以本益比
    if (!loss) { const sum = l => l.reduce((a, x) => a + x[5], 0), f = B[s.id].bars.at(-1)[4] / raw.val[s.id].pe / sum(q.slice(-4)); for (const x of q) x[5] = +(x[5] * f).toFixed(2); raw.eps[s.id].eps = +sum(q.slice(-3)).toFixed(2); }
  }
  for (const u of US) { const b = walk(r, dates, 50 + r() * 300, 0.015, mret, 0.6); raw.usBars[u.id] = { bars: b, adj: b.map(x => x[4]) }; }
  // 當天走勢：從開盤隨機走到收盤，中間不超出當天的最高最低
  raw.day = {}; { const q = rng(41), walk5 = (b, pv, a, z) => { const n = (z - a) / 5, p = []; let w = 0; const W = Array.from({ length: n + 1 }, (_, i) => i ? w += gauss(q) : 0); for (let i = 0; i <= n; i++) { const v = b[1] + (b[4] - b[1]) * i / n + (W[i] - w * i / n) / Math.sqrt(n) * (b[2] - b[3]) * 0.35; p.push(+Math.max(b[3], Math.min(b[2], v)).toFixed(2)); } return { day: { d: b[0], a, z, s: 5, pv: +pv.toFixed(2), p } }; };
    for (const [id, b] of Object.entries(B)) raw.day[id] = walk5(b.bars.at(-1), b.bars.at(-2)[4], 540, 810); for (const [id, b] of Object.entries(raw.usBars)) raw.day[id] = walk5(b.bars.at(-1), b.bars.at(-2)[4], 570, 960); }
  const L = raw.list.map(x => x.id); raw.holidays = [['2027-01-01', '中華民國開國紀念日', 1, ''], ['2027-01-04', '國曆新年開始交易日', 0, '']]; raw.meetings = [[L[0], '2026-12-30', '臨時會', 1]]; raw.conf = [[L[1], '2026-12-29', '14:00', '本公司受邀參加法人說明會']]; raw.halts = [[L[2], '2026-12-28', '2026-12-31', '除息']]; raw.directors = { ym: '11511', rows: Object.fromEntries(raw.list.map(x => [x.id, [Math.round(x.shares * r() * 0.4), 0]])) }; raw.dirHist = { 11510: Object.fromEntries(raw.list.map(x => [x.id, Math.round(x.shares * 0.1)])), 11511: {} };
  [[1, 'fine', '示意：處罰鍰新臺幣24萬元。'], [2, 'late', '示意：違約金 3 萬元。'], [3, 'dir', '示意：董事照規定要有 5,000 張，還差 1,200 張', 4], [4, 'own', '示意：董事全面改選。'], [5, 'biz', '示意：處分主要廠房。']].forEach(([j, k, t, n]) => { const i = tour ? j - 1 : j; if (L[i]) raw.traps[L[i]] = [{ k, d: '2026-11-20', t, ...(n && { n }) }]; });
  // 只在訪客的虛構「示範電子」演示兩次處置，不在真實公司新增警示。
  if (tour) {
    raw.quotes['9991'].mk = '上櫃'; raw.list.find(s => s.id === '9991').market = '上櫃';
    raw.flags['9991'].push({ k: 'trading', mode: { date: end, flags: ['變更交易', '分盤交易'], frequency: '030' }, periods: [
      { date: '2026-12-18', from: '2026-12-21', to: '2027-01-05', min: 5, terms: '示意條件，逐筆預收款券。' },
      { date: '2026-12-16', from: '2026-12-17', to: '2026-12-30', min: 2, terms: '示意條件，達公告門檻才預收款券。' },
    ] });
  }
  raw.ids = Object.keys(B); raw.core = new Set(raw.ids); raw.bar = id => B[id]; raw.chip = id => C[id]; raw.finHist = id => H[id]; raw.failures = [];
  raw.open = demoOpen(raw, end, tour);
  return raw;
}

// 只供本機與訪客看版面。數字、券商名稱和申報範例均為虛構，沒有正式文件編號或真實申報連結。
function demoOpen(raw, end, tour) {
  const id = tour ? '9991' : '1815', r = raw.list.find(x => x.id === id), chips = {}, funds = {};
  if (r) {
    r.market = raw.quotes[id].mk = '上櫃';
    chips[id] = {
      brokers: { asOf: end, rank: 2, buy: [['甲券商', 300], ['乙券商', 250], ['丙券商', 220], ['丁券商', 110], ['戊券商', 50]], sell: [['丁券商', 290], ['甲券商', 205], ['戊券商', 180], ['丙券商', 78], ['乙券商', 42]] },
      day: { asOf: end, market: '上櫃', mark: '' },
      sale: { asOf: end, marginLots: 12, marginAmount: 350000, borrowedLots: 32, borrowedAmount: 930000 },
      usage: { asOf: end, rank: 8, pct: Number((100 * raw.marginStock[id].bal / raw.marginStock[id].limit).toFixed(2)) },
      short: { asOf: end, shares: 190000, change: -12000 },
      foreign: { asOf: end, shares: 400000, pct: 10.25, note: '' },
      fee: { asOf: '2026-12-17', shares: 4000, low: 0.1, high: 0.2, weighted: 0.175 },
    };
    if (tour) chips[id].adjust = { asOf: end, items: [{ start: '2026-12-01', resume: '2026-12-15', why: '示意調整紀錄' }] };
  }
  for (const [i, code] of ['0050', '006208', '0056', '00878'].entries()) funds[code] = {
    sizeDay: '2026-11-30', size: (10 + i) * 1e9, feeDay: '2026-11-30', fee: [0.01345, 0.0096, 0, 0.025][i],
    custodyDay: '2026-11-30', custody: 2010000, change: 10000, changePct: 0.5, holders: 12000 + i, holdersChange: 200,
  };
  const known = raw.ids.filter(k => k !== '2330');
  const demoHolders = delta => Object.fromEntries(known.map((code, i) => [code, [25 + i % 20 + delta, 10 + i % 8 + delta * ((i * 7 % 11) - 5) * 0.3, Math.round((25000 + i) * (1 + delta * ((i * 5 % 9) - 4) * 0.01)), 21 + i, 6 + i]]));
  raw.big = { '2026-12-11': demoHolders(0), '2026-12-18': demoHolders(0.5) };
  for (const [code, b] of Object.entries(raw.balance)) {
    const rev = raw.rev[code]; rev.yearAgo = rev.yoy > -100 ? rev.rev / (1 + rev.yoy / 100) : null;
    Object.assign(b, { year: 115, q: 3, assets: 1e10, liabilities: 1e8 * b.debt, currentAssets: 1e7 * b.cur, currentLiabilities: 1e9 });
  }
  // 只改顯示資料，不影響既有燈號、選股與回測。
  const filings = {};
  for (const code of ['AAPL', 'MSFT', 'NVDA']) filings[code] = { asOf: '2026-09-30', rows: [
    { start: '2026-07-01', end: '2026-09-30', kind: 'q', form: '10-Q', filed: '2026-11-15', val: 10500000000 },
    { start: '2025-01-01', end: '2025-12-31', kind: 'y', form: '10-K', filed: '2026-02-15', val: 30400000000 },
    { start: '2025-07-01', end: '2025-09-30', kind: 'q', form: '10-Q', filed: '2025-11-15', val: 10000000000 },
  ] };
  const activity = {
    inst: { asOf: end, rows: [['外資及陸資(不含自營商)', 8e9, 7e9, 1e9], ['投信', 2e9, 2.1e9, -1e8], ['自營商合計', 1e9, 1e9, 0], ['三大法人合計*', 11e9, 10.1e9, 9e8]] },
    intraday: { asOf: end, rows: [[end, 2000000, 30, 200000000, 50, 201000000, 51]] },
    hq: { asOf: end, rows: [[1, '9990', '甲券商', 12, 11]] },
    branches: { asOf: end, rows: [[1, '9991', '甲券商中山', 3, 2.5], [2, '9991', '甲券商中山二', 2.5, 2]] },
    industry: { asOf: end, undated: true, rows: [['範例產業', 3, 10, 50000, 500000]] },
    ownership: { asOf: end, undated: true, rows: [[1, '9991', '範例公司', 20, 10000, 50000]] },
  };
  return { chips, funds, filings, activity, money: { asOf: '2026-10-31', rows: [['2025-12-31', null, 3, 4], ['2026-09-30', 4.2, 3, 6], ['2026-10-31', 4.8, 5.1, 4.9]] },
    gdp: { asOf: '2026-09-30', rows: [['2025-12-31', 2.1, 6170000, 32.0], ['2026-06-30', 2.2, 6200000, 31.5], ['2026-09-30', 3.5, 6420000, 30.1]] } };
}
