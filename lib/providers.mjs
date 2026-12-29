// 免費資料源的抓取與解析。證交所／櫃買欄位對照參考了 EquiLens（MIT，https://github.com/wakin61043/tw-trading-dashboard）。
// 來源：證交所與櫃買中心的 OpenAPI、集保開放資料、FinMind API；長期日 K 與國際指數用 Yahoo Finance（沒有官方開放介面，只適合個人使用）。
// 證交所網站（www、mis 開頭的網址）的使用條款禁止用程式自動下載，所以這裡不抓；要看盤中報價時由畫面連到官方網頁。
import { getJSON, getText } from './http.mjs';
import { realDay, taipeiDay } from './open-cache.mjs';
import { openCsv } from './open-csv.mjs';
import { etfList } from './etf-open.mjs';
import { INDUSTRY } from './universe.mjs';
import { reportMonth, reportQuarter } from './company-open.mjs';
import { later } from '../web/core/kbars.js';
import { idle } from './series.mjs';
import { noticeDay, tradingMode } from './market-notices.mjs';
import { plain } from '../web/core/news.js';
import { fmURL, parseInstStock, parseTotalInst, parseMarginHist, parseRevHist, parseFinHist } from '../web/core/finmind.js';
export { parseInstStock, parseTotalInst, parseMarginHist, parseRevHist, parseFinHist };

export const num = v => { if (v == null) return null; const s = String(v).replace(/<[^>]*>/g, '').replace(/[,+\s]/g, ''); if (!s || /^-+$/.test(s) || /^(N\/A|除.*|X.*)$/i.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
export const rocDate = s => { const m = /^(\d{2,4})[/.]?(\d{2})[/.]?(\d{2})$/.exec(String(s ?? '').trim()); if (!m) return null; const y = Number(m[1]); return `${y < 1911 ? y + 1911 : y}-${m[2]}-${m[3]}`; };
const code = v => String(v ?? '').trim();
const isStock = id => /^[1-9]\d{3}$/.test(id);
const isKnown = id => isStock(id) || /^00\d{2,4}[A-Z]?$/.test(id);
// 欄位名稱在上市／上櫃之間不一致，用關鍵字找
const pick = (r, ...res) => { for (const re of res) for (const k in r) if (re.test(k)) return r[k]; return undefined; };

// ── Yahoo 日 K ──
export function parseYahoo(body) {
  const r = body?.chart?.result?.[0]; if (!r?.timestamp) return null;
  const q = r.indicators.quote[0], adj = r.indicators.adjclose?.[0]?.adjclose, off = r.meta?.gmtoffset ?? 0, out = [], a = [];
  r.timestamp.forEach((t, i) => {
    const c = q.close[i]; if (!(c > 0)) return;
    const d = new Date((t + off) * 1000).toISOString().slice(0, 10), o = q.open[i] > 0 ? q.open[i] : c, h = Math.max(q.high[i] || c, o, c), l = Math.min(q.low[i] > 0 ? q.low[i] : c, o, c);
    const row = [d, o, h, l, c, q.volume?.[i] || 0], ac = adj?.[i] > 0 ? adj[i] : c;
    if (out.length && out.at(-1)[0] === d) { out[out.length - 1] = row; a[a.length - 1] = ac; } else { out.push(row); a.push(ac); }
  });
  // 還在交易中的最後一根不是收盤價，先拿掉；匯率全天交易，保留最新值
  const now = r.meta?.currentTradingPeriod?.regular, lastT = r.timestamp.at(-1); if (now && r.meta.instrumentType !== 'CURRENCY' && out.length > 1 && lastT >= now.start && Date.now() / 1000 < now.end) { out.pop(); a.pop(); }
  const tw = r.meta?.currency === 'TWD', E = parseEv(r.events, off, out, tw);
  // 分割或減資停牌期間沒有成交，Yahoo 有時寫成另一種比例的價格，統一沿用停牌前的（其他沒有量的日子不動：ETF 掛牌前的淨值、來源漏了量的收盤價都是真的）
  if (out.some(x => x[5] > 0)) for (const e of E) if (e.k !== 1 && !e.stk) { const h = out.findLastIndex(x => x[0] < e.d && x[5] > 0); if (h >= 0) for (let i = h + 1; i < out.length && !(out[i][5] > 0); i++) { const x = out[i], p = out[h][4]; a[i] *= p / x[4]; out[i] = [x[0], p, p, p, p, 0]; } }
  const b = basis(out, a, E, tw), div = divs(E, b); return { ...b, adj: fixEx(b, E, tw), div, name: r.meta?.shortName || '', currency: r.meta?.currency };
}
// 配息與分割清單，整理成一天一筆 → { d 日期, cash 每股現金（當年實際的金額）, raw 來源寫的金額, y 換成來源價格的比例後的金額, k 一股變幾股, stk 是配股, back 現金是減資退還的股款 }
// 配股也列在「分割」裡：當天同時除息的、不到兩倍的、（台股）沒有停牌換股票的是配股，其他是面額分割；小於一的是減資。
// Yahoo 會把以前的配息依後來的配股、分割往下調，這裡乘回去。面額 10 元的股票，減資退還的金額是 10 × 減資比例；Yahoo 寫的常差一點或多乘了倍數，接近的就用算式的
// 同一天又配息又配股時，Yahoo 有時把現金也除了當天的倍數：公告的金額大多是 0.05 元的倍數，乘回去才整齊的就乘回去
const tidy = v => Math.abs(v - Math.round(v * 20) / 20) < 6e-5 + v * 2e-5;
export function parseEv(ev, off = 0, bars = [], tw = false) {
  const at = t => new Date((t + off) * 1000).toISOString().slice(0, 10), m = {}, day = t => m[at(t)] ??= { d: at(t), cash: 0, raw: 0, k: 1 };
  for (const x of Object.values(ev?.splits || {})) if (x.numerator > 0 && x.denominator > 0) day(x.date).k *= x.numerator / x.denominator;
  for (const x of Object.values(ev?.dividends || {})) if (x.amount > 0) day(x.date).raw += x.amount;
  // 減資的退款有時記在停牌的第一天、分割記在恢復交易那天：中間都沒有成交，合成同一件事
  for (const e of Object.values(m)) if (e.k < 1 && !e.raw) { const c = Object.values(m).find(c => c.raw && c.k === 1 && c.d < e.d && Date.parse(e.d) - Date.parse(c.d) < 40 * 864e5 && !bars.some(b => b[0] >= c.d && b[0] < e.d && b[5] > 0)); if (c) { e.raw = c.raw; delete m[c.d]; } }
  const E = Object.values(m).sort((a, b) => a.d < b.d ? -1 : 1), halted = d => { const h = bars.findLast(b => b[0] < d && b[5] > 0), g = bars.find(b => b[0] >= d && b[5] > 0); return !h || !g || Date.parse(g[0]) - Date.parse(h[0]) > 5 * 864e5; }; let k = 1;
  for (const e of E.toReversed()) {
    e.cash = e.raw * k; e.stk = e.k > 1 && (e.raw > 0 || e.k < 1.95 || tw && !halted(e.d)); e.back = e.k < 1 && e.raw > 0; if (tw && e.stk && e.raw && !tidy(e.cash) && tidy(e.cash * e.k)) e.cash *= e.k;
    if (e.back) { const par = 10 * (1 - e.k), v = [1, e.k, e.k * e.k].map(z => e.cash * z).sort((p, q) => Math.abs(p - par) - Math.abs(q - par))[0]; e.cash = Math.abs(v / par - 1) < 0.15 ? par : v; }
    e.y = e.cash / k; k *= e.k;
  }
  return E;
}
// Yahoo 把配股也當成分割，連更早的成交價和成交量一起調整。這裡統一成：真正的分割與減資換算成現在的股數，配股保留當年實際的成交價（改算在還原係數裡）。
// 有時清單列了、價格卻沒有調整，或日期差幾天。判斷方法：比較那天前後的價格，看它比較像「已經調整過」還是「沒有調整」該有的樣子（當天的現金也算進去）；
// 前後 5 天的中位數也要符合，避免被單獨一天的壞資料騙。減資會停牌，所以和恢復交易那天比。回傳的 sp：[[分割或減資的日期, 價格變成幾倍], …]
export function basis(bars, adj, E, tw = false) {
  const n = bars.length, P = new Array(n).fill(1), A = new Array(n).fill(1), sp = [], still = idle(bars), mid = (a, b) => { const v = bars.slice(Math.max(0, a), b).map(r => r[4]).sort((x, y) => x - y); return v[v.length >> 1]; };
  for (const { d, k, y, stk } of E) {
    if (k === 1) continue; let i = bars.findIndex(r => r[0] >= d), at = 0; if (i === 0) continue; if (i < 0) i = n; const z = Math.abs(Math.log(k)), w = z >= 0.45 ? 8 : 0; let go = i; while (go < n - 1 && still(go)) go++;
    // x 不是當天時，「沒有發生」就是價格不變
    const off = (p, q, raw, x) => Math.abs(Math.log(q / Math.max(p / 20, raw ? (p - y) / k : x === go ? p - y / k : p))), like = (p, q, x) => off(p, q, true, x) < off(p, q, false, x);
    if (z >= 0.2) for (let x = Math.max(1, i - w), best = 9; x <= Math.min(n - 1, go + w); x++) if (!still(x) && like(bars[x - 1][4], bars[x][4], x) && like(mid(x - 5, x), mid(x, x + 5), x) && off(bars[x - 1][4], bars[x][4], true, x) < best) { best = off(bars[x - 1][4], bars[x][4], true, x); at = x; }
    const p = stk ? at ? 1 : k : at ? 1 / k : 1, a = at ? 1 / k : 1; if (!stk) sp.push([at ? bars[at][0] : d, 1 / k]); for (let x = 0; x < (at || i); x++) { P[x] *= p; A[x] *= a; }
    // 台股有漲跌幅限制，可以檢查：除權息前一天那根，Yahoo 偶爾多除一次倍數、多扣一次現金，或兩個都多。前後兩天有一天超過漲跌停、補回去就都正常 → 補正那一根
    if (!tw || at || i < 2 || go >= n || still(i - 1)) continue; const c = bars[i - 1][4], size = v => Math.max(Math.abs(Math.log(v / bars[i - 2][4])), Math.abs(Math.log(bars[go][4] / Math.max(v / 20, v - y / k)))), L = Math.log(1.106); if (size(c) <= L) continue;
    const v = [c * k, c + y / k, c * k + y / k].filter(v => size(v) <= L).sort((p, q) => size(p) - size(q))[0]; if (v) { P[i - 1] *= v / c; A[i - 1] *= v / c; }
  }
  return { bars: bars.map((r, i) => P[i] === 1 ? r : [r[0], r[1] * P[i], r[2] * P[i], r[3] * P[i], r[4] * P[i], r[5] / P[i]]), adj: adj.map((v, i) => v * A[i]), sp };
}
// 還原價以 Yahoo 的為主，它會算錯的情況照交易所的公式重算：同一天有現金又有配股或分割、減資退還股款、有配息卻完全沒有還原。
// 減資沒寫退款時，用兩個線索判斷是不是現金減資（每股退 10 × 減資比例）：之前 14 個月內發過現金股利（有累積虧損的公司不能發股利，
// 和官方公布的減資原因比對過，沒有誤判）；或恢復交易那天跌得超過跌停，扣掉退款就在漲跌停內
export function fixEx({ bars, adj, sp }, E, tw = false) {
  const n = bars.length, still = idle(bars); let out = adj; const f = k => out[k] / bars[k][4];
  for (const e of E) {
    // h：之前最後一個有成交的日子；g：之後第一個。停牌期間不管來源把還原放在哪一天，只看頭尾
    const i = bars.findIndex(r => r[0] >= e.d); if (i < 1) continue; let h = i - 1, g = i; while (h > 0 && still(h)) h--; while (g < n - 1 && still(g)) g++;
    const c = bars[h][4], m = later(sp, bars[h][0]); let cash = e.cash; if (tw && e.k < 1 && !cash) { const q = bars[g][4] / c, v = 10 * (1 - e.k), r = q / (1 - v * m / c), t = Date.parse(e.d); if (r > 0.894 && r < 1.106 && (q < 0.894 || E.some(x => x.cash && !x.back && x.d < e.d && t - Date.parse(x.d) < 430 * 864e5))) cash = v; }
    if (!cash) continue; const y = cash * m / c, none = y > 1e-3 && [0, 1, 2, 3].every(j => g + j >= n || Math.abs(f(h) / f(g + j) - 1) < 5e-4);
    if (y < 0.9 && (e.k !== 1 || none)) { const k = (1 - y) / (e.stk ? e.k : 1) / (f(h) / f(g)), F = f(h) * k; out = out.map((v, j) => j <= h ? v * k : j < g ? bars[j][4] * F : v); }
  }
  return out;
}
// 歷年配息：[[日期, 每股現金, 每股配股, 現金殖利率 %（除息前一天的股價）], …]，減資退還的股款不算。
// 剛分割過的股票，Yahoo 有時還沒把以前的配息往下調，乘回去會多好幾倍；金額要和它自己的還原價對得上，對不上就用原本寫的
export const divs = (E, { bars, adj, sp }) => E.filter(e => e.stk || e.cash && !e.back).map(e => {
  const i = bars.findIndex(r => r[0] >= e.d), p = i > 0 ? bars[i - 1][4] / later(sp, bars[i - 1][0]) : 0, step = i > 0 ? 1 - adj[i - 1] / bars[i - 1][4] / (adj[i] / bars[i][4]) : 0, far = v => Math.abs(v / p - step), cash = !e.stk && p && step > 1e-3 && far(e.cash) > 0.3 * step && far(e.raw) < 0.05 * step ? e.raw : e.cash;
  return [e.d, Math.round(cash * 1e4) / 1e4, e.stk ? Math.round((e.k - 1) * 1e4) / 1e4 : 0, p ? Math.round(cash / p * 1e5) / 1e3 : 0];
});
export async function yahoo(symbol, years = 10) {
  const p2 = Math.floor(Date.now() / 1000), p1 = p2 - Math.round(years * 365.25 * 86400);
  const x = parseYahoo(await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=1d&events=div%2Csplit`));
  if (!x) throw new Error(`Yahoo 沒有 ${symbol} 的資料`); return x;
}

// ── 證交所／櫃買 OpenAPI（全市場最新一日）──
const TW = 'https://openapi.twse.com.tw/v1/', TP = 'https://www.tpex.org.tw/openapi/v1/';
// shares：已發行普通股數，用來算市值與董監持股比例；on：在目前市場掛牌的日期
const since = v => /^(\d{4})(\d\d)(\d\d)$/.exec(code(v))?.slice(1).join('-') || null;
// 網址常常少了 http，或混進全形空白；看不懂的就不要
export const siteOf = v => { const t = String(v ?? '').replace(/[\s\u3000]/g, ''), u = /^https?:\/\//i.test(t) ? t : t && `http://${t}`; return /^https?:\/\/[\w-]+(\.[\w-]+)+(:\d+)?(\/[\w\-./%~?=&#]*)?$/i.test(u) ? u : ''; };
export const parseList = (l, o) => [
  ...l.map(r => ({ id: code(r['公司代號']), name: code(r['公司簡稱']), industry: INDUSTRY[code(r['產業別'])] || '其他', market: '上市', shares: num(pick(r, /^已發行普通股數/)), on: since(r['上市日期']), full: code(r['公司名稱']), est: since(r['成立日期']), web: siteOf(r['網址']) })),
  ...o.map(r => ({ id: code(r.SecuritiesCompanyCode), name: code(r.CompanyAbbreviation), industry: INDUSTRY[code(r.SecuritiesIndustryCode)] || '其他', market: '上櫃', shares: num(r.IssueShares), on: since(r.DateOfListing), full: code(r.CompanyName), est: since(r.DateOfIncorporation), web: siteOf(r.WebAddress) })),
].filter(r => isStock(r.id));
export const list = async () => parseList(await getJSON(TW + 'opendata/t187ap03_L'), await getJSON(TP + 'mopsfin_t187ap03_O', { timeout: 150000 }));

// ── ETF 基本資料（證交所）：追蹤什麼指數、發行幾個單位、誰在定期定額 ──
// rows[代號] = [類型, 追蹤的指數, 發行單位數, 上市日期]；hot、top：定期定額戶數前 20 名的 ETF 與個股
const text = v => plain(v).replace(/[®™]/g, '').replace(/^不適用$/, ''), rank20 = (rows, k) => rows.map(r => [code(r[`${k}sSecurityCode`]), num(r[`${k}sNumberofTradingAccounts`])]).filter(x => x[0] && x[1] > 0);
export const parseEtf = (rows, rank = []) => ({ at: rocDate(rows[0]?.['出表日期']), rows: Object.fromEntries(rows.map(r => [code(r['基金代號']), [text(r['基金類型']), text(r['標的指數/追蹤指數名稱']), num(r['發行單位數/轉換數']), rocDate(r['上市日期'])]]).filter(([id]) => /^00\d/.test(id))), hot: rank20(rank, 'ETF'), top: rank20(rank, 'STOCK') });
export const etf = async () => { const data = await getJSON(TW + 'opendata/t187ap47_L', { timeout: 60000 }), v = parseEtf(data, await getJSON(TW + 'ETFReport/ETFRank').catch(() => [])); if (Object.keys(v.rows).length < 100) throw new Error('ETF 基本資料筆數太少'); return { ...v, ids: etfList(data) }; };

export function parseQuotes(l, o) {
  const q = {};
  for (const r of l) { const id = code(r.Code), c = num(r.ClosingPrice); if (isKnown(id) && c > 0) q[id] = { date: rocDate(r.Date), name: code(r.Name), o: num(r.OpeningPrice) || c, h: num(r.HighestPrice) || c, l: num(r.LowestPrice) || c, c, v: num(r.TradeVolume) || 0, amt: num(r.TradeValue) || 0, chg: num(r.Change), mk: '上市' }; }
  for (const r of o) { const id = code(r.SecuritiesCompanyCode), c = num(r.Close); if (isKnown(id) && c > 0) q[id] = { date: rocDate(r.Date), name: code(r.CompanyName), o: num(r.Open) || c, h: num(r.High) || c, l: num(r.Low) || c, c, v: num(r.TradingShares) || 0, amt: num(r.TransactionAmount) || 0, chg: num(r.Change), mk: '上櫃' }; }
  return q;
}
// 上櫃用「上櫃股票行情」：成交量含零股與盤後，和歷史資料同一個算法。另一個「收盤行情」只算整股，有些股票會少兩成以上
export const quotes = async () => parseQuotes(await getJSON(TW + 'exchangeReport/STOCK_DAY_ALL'), await getJSON(TP + 'tpex_mainboard_daily_close_quotes', { timeout: 150000 }));

const markets = (rows, otc) => otc == null ? [[rows, '']] : [[rows, '上市'], [otc, '上櫃']];
// 估值和財務比率是現況表。市場不明的舊資料仍能讀取，新下載要保留來源以便和公司清單、行情核對。
function currentRows(rows, otc, read) {
  const out = new Map();
  for (const [list, market] of markets(rows, otc)) for (const r of list) {
    const [id, info] = read(r, market);
    if (!id) continue;
    if (market) info.market = market;
    // 一旦出現兩市同代號或同市場數字矛盾，後面的重複列不能自行解除衝突。
    if (!out.has(id)) out.set(id, info);
    else if (JSON.stringify(out.get(id)) !== JSON.stringify(info)) out.set(id, null);
  }
  return Object.fromEntries([...out].filter(([, v]) => v));
}
export function parseValuation(l, o = []) {
  return currentRows(l, o, (r, market) => {
    const listed = market === '上市', id = code(listed ? r.Code : r.SecuritiesCompanyCode);
    const pe = num(listed ? r.PEratio : r.PriceEarningRatio);
    return [id, { pe: pe > 0 ? pe : null, pb: num(listed ? r.PBratio : r.PriceBookRatio), yield: num(listed ? r.DividendYield : r.YieldRatio) }];
  });
}
export const valuation = async () => parseValuation(await getJSON(TW + 'exchangeReport/BWIBBU_ALL'), await getJSON(TP + 'tpex_mainboard_peratio_analysis'));

// 單一陣列仍可沿用原解析介面。正式下載分市場傳入，同代號跨市場或同期間有矛盾時不任選一筆。
const dollars = v => { const n = num(v); return n == null ? null : n * 1000; };
// 歷史走勢用民國年月（如 11511）和民國年度串接，不能把西元年再加一次 1911。
const rocMonth = key => String(+key.slice(0, 4) - 1911).padStart(2, '0') + key.slice(-2);
function reports(rows, otc, read, period) {
  const by = new Map();
  for (const [list, source] of markets(rows, otc)) for (const r of list || []) {
    const id = code(pick(r, /公司代號|CompanyCode/)); if (!isStock(id)) continue;
    const info = read(r), key = period(info), market = source || code(r.market || r['市場別']);
    if (!key && (source || info.ym || info.year != null || info.q != null)) continue;
    if (key && info.ym) info.ym = rocMonth(key);
    if (key && info.year) info.year = +key.slice(0, 4) - 1911;
    if (market) info.market = market;
    const old = by.get(id);
    if (old && old.market !== market) { old.conflict = true; continue; }
    if (!old || (key || '') > (old.key || '')) by.set(id, { key, market, info, conflict: old?.conflict });
    else if (key === old.key && JSON.stringify(old.info) !== JSON.stringify(info)) old.duplicate = true;
  }
  return Object.fromEntries([...by].filter(([, x]) => !x.conflict && !x.duplicate).map(([id, x]) => [id, x.info]));
}

// 月營收（來源單位：千元 → 元），保留上月與去年同月，才能分辨零基期和沒有資料
export function parseRevenue(rows, otc) {
  return reports(rows, otc, r => {
    const info = { ym: code(pick(r, /資料年月/)), rev: dollars(pick(r, /^營業收入-當月營收/)), yoy: num(pick(r, /^營業收入-去年同月增減/)), mom: num(pick(r, /^營業收入-上月比較增減/)), cum: dollars(pick(r, /當月累計營收/)), cumYoY: num(pick(r, /累計營業收入-前期比較增減/)) };
    for (const [key, field] of [['previous', '營業收入-上月營收'], ['yearAgo', '營業收入-去年當月營收'], ['priorCum', '累計營業收入-去年累計營收']]) {
      const v = dollars(r[field]); if (v != null) info[key] = v;
    }
    if (code(r['產業別'])) info.industry = code(r['產業別']);
    return info;
  }, r => reportMonth(r.ym));
}
export const revenue = async () => parseRevenue(await getJSON(TW + 'opendata/t187ap05_L'), await getJSON(TP + 'mopsfin_t187ap05_O'));

// 最新一季的累計損益（來源單位：千元 → 元）
export function parseEps(rows, otc) {
  return reports(rows, otc, r => {
    const op = dollars(pick(r, /^營業利益/)), non = dollars(pick(r, /營業外收入及支出/)), industry = code(r['產業別']);
    return { year: num(pick(r, /年度|^Year$/)), q: num(pick(r, /季別|^Season$/)), eps: num(pick(r, /每股盈餘/)), sales: dollars(pick(r, /^營業收入/)), opIncome: op, preTax: op == null || non == null ? null : op + non, netIncome: dollars(pick(r, /稅後淨利/)), ...(industry && { industry }) };
  }, reportQuarter);
}
export const eps = async () => parseEps(await getJSON(TW + 'opendata/t187ap14_L'), await getJSON(TP + 'mopsfin_t187ap14_O'));

// 個股融資（張）
export function parseMargin(l, o) {
  const m = {};
  for (const r of l) { const id = code(pick(r, /代號/)); if (isKnown(id)) m[id] = { market: '上市', bal: num(r['融資今日餘額']), prev: num(r['融資前日餘額']), limit: num(r['融資限額']), short: num(r['融券今日餘額']) }; }
  const conflict = new Set();
  for (const r of o) {
    const id = code(r.SecuritiesCompanyCode), asOf = chipDate(r.Date);
    if (!isKnown(id) || conflict.has(id) || !asOf) continue;
    if (m[id]?.market === '上市') { delete m[id]; conflict.add(id); continue; }
    if (m[id]?.asOf > asOf) continue;
    m[id] = { market: '上櫃', asOf, bal: num(r.MarginPurchaseBalance), prev: num(r.MarginPurchaseBalancePreviousDay), limit: num(r.MarginPurchaseQuota), short: num(r.ShortSaleBalance) };
  }
  return m;
}
export const marginStock = async () => parseMargin(await getJSON(TW + 'exchangeReport/MI_MARGN'), await getJSON(TP + 'tpex_mainboard_margin_balance'));

// 公司當日重大訊息（官方公告）→ [[日期, 時間, 代號, 主旨], …]
export function parseNews(rows) { const out = []; for (const r of rows) { const id = code(pick(r, /公司代號|CompanyCode/)), d = rocDate(pick(r, /發言日期/)), t = String(pick(r, /發言時間/) ?? '').replace(/\D/g, '').padStart(6, '0'), title = String(pick(r, /^主旨/) ?? '').replace(/\s+/g, ' ').replace(/(?<=[\u3000-\u9fff\uff00-\uffef]) (?=[\u3000-\u9fff\uff00-\uffef(])/g, '').trim().slice(0, 120); if (isStock(id) && d && title) out.push([d, /^([01]\d|2[0-3])[0-5]\d/.test(t) && +t ? `${t.slice(0, 2)}:${t.slice(2, 4)}` : '', id, title]); } return out; }
// 法人說明會（重大訊息第 12 款）→ [[代號, 日期, 時間, 主旨], …]。官方沒有整年的法說會清單，只能每天從公告累積
export function parseConf(rows) {
  const out = []; for (const r of rows) { const id = code(pick(r, /公司代號|CompanyCode/)), d = rocDate(pick(r, /事實發生日/)); if (!isStock(id) || !d || !/第\s*12\s*款/.test(pick(r, /符合條款/) || '')) continue; const t = /時間[：:]\s*(\d{1,2})\s*時\s*(\d{1,2})/.exec(pick(r, /^說明/) || ''); out.push([id, d, t ? `${t[1].padStart(2, '0')}:${t[2].padStart(2, '0')}` : '', String(pick(r, /^主旨/) ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)]); }
  return out;
}
export const bulletin = async () => { const rows = [...await getJSON(TW + 'opendata/t187ap04_L'), ...await getJSON(TP + 'mopsfin_t187ap04_O').catch(() => [])]; return { news: parseNews(rows), conf: parseConf(rows) }; };

// ── 三大法人個股買賣超（單位：股）──
// 上櫃：櫃買中心 OpenAPI，一次拿到全部上櫃股票最新一日 → { date, rows: { 代號: [外資, 投信, 自營] } }
export function parseInstOTC(rows) {
  const m = {}; let date = null, seen = 0;
  for (const r of rows) { const id = code(r.SecuritiesCompanyCode); if (!isKnown(id)) continue; seen++; date ??= rocDate(r.Date); const v = re => num(pick(r, re)), x = [v(/^Foreign\s*Investors\s*Include\s*Mainland\s*Area\s*Investors\s*-\s*Difference$/i), v(/^SecuritiesInvestmentTrustCompanies-Difference$/i), v(/^Dealers\s*-\s*Difference$/i)]; if (x.every(Number.isFinite)) m[id] = x; }
  // 少了數字的那檔留白。超過一半都少，多半是欄名改了：整份不收，才不會把 0 寫進歷史
  if (seen && Object.keys(m).length < seen / 2) throw new Error('上櫃法人的欄位對不上');
  return { date, rows: m };
}
export const instOTC = async () => parseInstOTC(await getJSON(TP + 'tpex_3insti_daily_trading', { timeout: 90000 }));
// 上市（以及上櫃的歷史）：FinMind 逐檔查詢 → [[日期, 外資, 投信, 自營], …]
export const instStock = async (id, from) => parseInstStock(await finmind('TaiwanStockInstitutionalInvestorsBuySell', { data_id: id, start_date: from }));
// 單檔日成交（官方資料整理），用來補 Yahoo 漏掉的日子 → [[日期, 開, 高, 低, 收, 量], …]
export const priceStock = async (id, from) => (await finmind('TaiwanStockPrice', { data_id: id, start_date: from })).filter(r => r.close > 0 && r.open > 0).map(r => [r.date, r.open, r.max, r.min, r.close, r.Trading_Volume]);
// 分割、反分割與面額變更（全部股票一次拿到）→ [[日期, 代號, 參考價 ÷ 變更前收盤], …]
export const splits = async () => (await finmind('TaiwanStockSplitPrice', { start_date: '2014-01-01' })).filter(r => r.before_price > 0 && r.after_price > 0).map(r => [r.date, r.stock_id, r.after_price / r.before_price]);
// 單檔減資後恢復買賣 → { 日期: 參考價 ÷ 停牌前收盤 }。減資同時除權息的，用除權息後的參考價
export const parseCut = rows => Object.fromEntries(rows.map(r => [r.date, (r.ExrightReferencePrice > 0 ? r.ExrightReferencePrice : r.PostReductionReferencePrice) / r.ClosingPriceonTheLastTradingDay]).filter(r => r[1] > 0 && r[1] < 1e3));
export const cutRef = async (id, from) => parseCut(await finmind('TaiwanStockCapitalReductionReferencePrice', { data_id: id, start_date: from }));
// 單檔除權息結果（交易所公布）→ { 日期: 參考價 ÷ 前一天收盤 }。用「減除股利參考價」：現金增資除權時，交易所當天的漲跌和漲跌停仍以前一天收盤計算
export const parseExRef = rows => Object.fromEntries(rows.map(r => [r.date, (r.reference_price > 0 ? r.reference_price : r.after_price) / r.before_price]).filter(r => r[1] > 0 && r[1] < 1e3));
export const exRef = async (id, from) => parseExRef(await finmind('TaiwanStockDividendResult', { data_id: id, start_date: from }));
// 融資融券歷史（張）→ [[日期, 融資餘額, 融券餘額], …]
export const marginHist = async (id, from) => parseMarginHist(await finmind('TaiwanStockMarginPurchaseShortSale', { data_id: id, start_date: from }));
// 月營收歷史（元）→ [[年*100+月, 營收], …]
export const revHist = async (id, from) => parseRevHist(await finmind('TaiwanStockMonthRevenue', { data_id: id, start_date: from }));
// 單季損益歷史（元）→ [[年*10+季, 營收, 毛利, 營業利益, 稅後淨利, EPS], …]
export const finHist = async (id, from) => parseFinHist(await finmind('TaiwanStockFinancialStatements', { data_id: id, start_date: from }));

// ── FinMind（免費；有 FINMIND_TOKEN 時額度較高）──
export async function finmind(dataset, params) {
  const token = process.env.FINMIND_TOKEN, b = await getJSON(fmURL(dataset, params), { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (b.status !== 200 || !Array.isArray(b.data)) throw new Error(`FinMind ${dataset}：${b.msg || '格式錯誤'}`); return b.data;
}
// 證交所當月每日指數與成交值（官方、免金鑰）→ [日期, 開, 高, 低, 收, 成交值]
export function parseIndexMonth(hist, trade) { const a = Object.fromEntries(trade.map(r => [r.Date, num(r.TradeValue)])); return hist.map(r => [rocDate(r.Date), num(r.OpeningIndex), num(r.HighestIndex), num(r.LowestIndex), num(r.ClosingIndex), a[r.Date] || 0]).filter(r => r[0] && r[4] > 0); }
export const indexMonth = async () => parseIndexMonth(await getJSON(TW + 'indicesReport/MI_5MINS_HIST'), await getJSON(TW + 'exchangeReport/FMTQIK'));
// 交易日曆（含未來日期；證交所的休市日清單在年底只剩隔年，會漏掉今年最後幾天）
export const tradingDates = async () => (await finmind('TaiwanStockTradingDate', { start_date: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10) })).map(r => r.date).sort();
export const taiex = async from => (await finmind('TaiwanStockPrice', { data_id: 'TAIEX', start_date: from })).map(r => [r.date, r.open, r.max, r.min, r.close, r.Trading_money]).filter(r => r[4] > 0);
// 加權報酬指數（把股息算進去的大盤，2003 年起）→ [日期, 收盤]
export const taiexTotal = async () => (await finmind('TaiwanStockTotalReturnIndex', { data_id: 'TAIEX', start_date: '2003-01-01' })).map(r => [r.date, r.price]).filter(r => r[1] > 0);
// 三大法人整體買賣超（元）
export const totalInst = async from => parseTotalInst(await finmind('TaiwanStockTotalInstitutionalInvestors', { start_date: from }));
export function parseTotalMargin(rows) { const m = {}; for (const r of rows) if (r.name === 'MarginPurchaseMoney') m[r.date] = r.TodayBalance; return m; }
export const totalMargin = async from => parseTotalMargin(await finmind('TaiwanStockTotalMarginPurchaseShortSale', { start_date: from }));
export function parseFutures(rows) { const m = {}; for (const r of rows) if (/外資/.test(r.institutional_investors)) m[r.date] = r.long_open_interest_balance_volume - r.short_open_interest_balance_volume; return m; }
export const futures = async from => parseFutures(await finmind('TaiwanFuturesInstitutionalInvestors', { data_id: 'TX', start_date: from }));

// 櫃買指數（FinMind 長歷史）→ 與 taiex 相同格式
export const otcIndex = async from => (await finmind('TaiwanStockPrice', { data_id: 'TPEx', start_date: from })).map(r => [r.date, r.open, r.max, r.min, r.close, r.Trading_money]).filter(r => r[4] > 0);

// ── 財務體質 ──
// 毛利率、營業利益率、稅後純益率（最新一季累計，%）
export function parseRatios(rows, otc, { requirePeriod = false } = {}) {
  return currentRows(rows, otc, r => {
    const id = code(pick(r, /公司代號|CompanyCode/));
    const year = pick(r, /年度|^Year$/), q = pick(r, /季別|^Season$/), period = reportQuarter({ year, q });
    if (!isStock(id) || !period && (requirePeriod || year != null || q != null)) return ['', null];
    // 零營收時有些列會把所有比率填成 0.00。分母有值時，四捨五入為零的比率則照留。
    const zero = num(pick(r, /^營業收入(?:\(百萬元\)|百萬元)$/)) === 0;
    const rate = key => zero ? null : num(pick(r, key));
    const info = { gm: rate(/^毛利率/), om: rate(/^營業利益率/), nm: rate(/^稅後純益率/) };
    if (period) info.period = period;
    return [id, info];
  });
}
export const ratios = async () => parseRatios(await getJSON(TW + 'opendata/t187ap17_L'), await getJSON(TP + 'mopsfin_187ap17_O'), { requirePeriod: true });
// 負債比、流動比（最新一季，%）與每股淨值；金融業的報表格式不同，不適用這兩項
export function parseBalance(rows, otc) {
  return reports(rows, otc, r => {
    const a = num(r['資產總計']), l = num(r['負債總計']), ca = num(r['流動資產']), cl = num(r['流動負債']);
    const info = { debt: a > 0 && l != null && l >= 0 ? l / a * 100 : null, cur: cl > 0 && ca != null && ca >= 0 ? ca / cl * 100 : null, bvps: num(r['每股參考淨值']) };
    const year = num(pick(r, /年度|^Year$/)), q = num(pick(r, /季別|^Season$/));
    if (year != null || q != null) {
      Object.assign(info, { year, q });
      if (info.debt != null) Object.assign(info, { assets: a * 1000, liabilities: l * 1000 });
      if (info.cur != null) Object.assign(info, { currentAssets: ca * 1000, currentLiabilities: cl * 1000 });
    }
    return info;
  }, reportQuarter);
}
export const balance = async () => parseBalance(await getJSON(TW + 'opendata/t187ap07_L_ci'), await getJSON(TP + 'mopsfin_t187ap07_O_ci'));
// 董監事持股設質比率（%）。來源把同一級距的公司寫在同一格："3040      遠見  99.36\r\n…"
export function parsePledge(rows) { const m = {}; for (const r of rows) for (const l of String(pick(r, /公司名稱|CompanyName/) || '').split(/\r?\n/)) { const x = /^\s*(\d{4})\s+\S+.*?([\d.]+)\s*$/.exec(l); if (x) m[x[1]] = +x[2]; } return m; }
export const pledge = async () => parsePledge([...await getJSON(TW + 'opendata/t187ap09_L'), ...await getJSON(TP + 'mopsfin_t187ap09_O')]);

// ── 交易所風險警示 ──
const CN = { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
export const cnNum = s => { if (/^\d+$/.test(s)) return +s; const m = /^([一二兩三四五六七八九]?)(十?)([一二三四五六七八九]?)$/.exec(s); return !m || !s ? null : m[2] ? (m[1] ? CN[m[1]] : 1) * 10 + (m[3] ? CN[m[3]] : 0) : CN[s] ?? null; };
const period = s => { const d = String(s || '').split(/[~～-]/).map(x => rocDate(x)); return d.length === 2 && d.every(noticeDay) && d[0] <= d[1] ? d : null; };
const gapMin = s => { const m = /約每\s*([\d零一二兩三四五六七八九十]+)\s*分鐘/.exec(String(s || '')); return m ? cnNum(m[1]) : null; };
// → { 代號: [{ k: 種類, from, to, min, note }] }；種類：punish 處置、near 快被處置、notice 注意、alter 變更交易（全額交割）、stop 停止交易、tv 投資理財節目異常推介
export function parseFlags({ punishL = [], punishO = [], noticeL = [], noticeO = [], nearL = [], nearO = [], alterL = [], modeO = [], tv = [] }) {
  const m = {}, put = (id, f) => { id = code(id); if (!isKnown(id)) return; const l = m[id] ??= [], same = l.find(x => x.k === f.k); if (!same) l.push(f); else if (f.to && f.to > (same.to || '')) Object.assign(same, f); };
  for (const r of punishL) { const p = period(r.DispositionPeriod); if (p) put(r.Code, { k: 'punish', from: p[0], to: p[1], min: gapMin(r.Detail) }); }
  const notices = new Map();
  const record = id => { if (!notices.has(id)) notices.set(id, { periods: [] }); return notices.get(id); };
  for (const r of punishO) {
    const id = code(r?.SecuritiesCompanyCode), p = period(r?.DispositionPeriod);
    if (!isKnown(id) || !p) continue;
    const [from, to] = p, date = rocDate(r.Date), gap = gapMin(r.DisposalCondition);
    const min = Number.isSafeInteger(gap) && gap > 0 ? gap : null;
    put(id, { k: 'punish', from, to, min });
    if (!noticeDay(date)) continue;
    // 保留各期的預收條件與例外，不合併相同起迄或撮合間隔但公告內容不同的紀錄。
    const text = plain(r.DisposalCondition).split(/處置措施\s*[：:]/).at(-1).trim();
    const terms = text.length <= 1500 ? text : '';
    const periods = record(id).periods;
    if (!periods.some(v => v.date === date && v.from === from && v.to === to && v.min === min && v.terms === terms)) periods.push({ date, from, to, min, terms });
  }
  for (const r of noticeL) put(r.Code, { k: 'notice', from: rocDate(r.Date), note: String(r.TradingInfoForAttention || '').trim().slice(0, 160) });
  for (const r of noticeO) put(r.SecuritiesCompanyCode, { k: 'notice', from: rocDate(r.Date), note: String(r.TradingInformation || '').trim().slice(0, 160) });
  for (const r of nearL) put(r.Code, { k: 'near' }); for (const r of nearO) put(r.SecuritiesCompanyCode, { k: 'near' });
  for (const r of alterL) put(r.Code, { k: 'alter' }); for (const r of tv) put(r.Code, { k: 'tv', from: rocDate(r.Date) });
  const Y = v => /^[YＹ]$/.test(code(v));
  for (const r of modeO) {
    const id = code(r?.SecuritiesCompanyCode); if (!isKnown(id)) continue;
    if (Y(r.SuspensionOfTrading)) put(id, { k: 'stop' }); else if (Y(r.AlteredTrading) || Y(r.ManagedStock)) put(id, { k: 'alter' });
    const mode = tradingMode(r, rocDate(r.Date));
    if (mode && (!record(id).mode || mode.date > record(id).mode.date)) record(id).mode = mode;
  }
  for (const [id, v] of notices) {
    v.periods.sort((a, b) => b.date.localeCompare(a.date) || b.to.localeCompare(a.to) || b.from.localeCompare(a.from));
    put(id, { k: 'trading', ...v });
  }
  return m;
}
export async function flags() {
  const T = f => getJSON(TW + f), O = f => getJSON(TP + f);
  const [punishL, noticeL, nearL, alterL] = [await T('announcement/punish'), await T('announcement/notice'), await T('announcement/notetrans'), await T('exchangeReport/TWT85U')];
  const [punishO, noticeO, nearO, modeO] = [await O('tpex_disposal_information'), await O('tpex_trading_warning_information'), await O('tpex_trading_warning_note'), await O('tpex_cmode')];
  return parseFlags({ punishL, punishO, noticeL, noticeO, nearL, nearO, alterL, modeO, tv: await T('Announcement/BFZFZU_T').catch(() => []) });
}
// ── 地雷警示：金管會裁罰、公告違規、經營權異動、本業大改、董監持股不足 ──
// 上市用中文欄名，上櫃的代號、名稱是英文。說明文字裡的換行是排版用的，會把字切斷，直接接起來
const flat = s => String(s ?? '').replace(/\s*[\r\n]+\s*●\s*/g, '；').replace(/[\r\n]+/g, '').replace(/[●\s\u3000]+/g, ' ').replace(/(?<=[^\x00-\x7F]) | (?=[^\x00-\x7F])/g, '').trim().slice(0, 400);
export function parseTraps({ fine = [], late = [], own = [], biz = [], dir = [], need = [] }) {
  const m = {}, id = r => code(pick(r, /公司代號|股票代號|CompanyCode/)), put = (i, x) => { if (isStock(i) && x.d) (m[i] ??= []).push(x); }, end = t => t && !/[。；]$/.test(t) ? t + '。' : t;
  for (const r of fine) put(id(r), { k: 'fine', d: rocDate(r['發函日期']), t: end(flat(r['裁處情形'])) + flat(r['違規事由']) });
  for (const r of late) { const w = num(pick(r, /^裁罰金額/)); put(id(r), { k: 'late', d: rocDate(r['發函日期']), t: (w > 0 ? `違約金 ${w} 萬元。` : '') + flat(r['違規事由']) }); }
  for (const r of own) put(id(r), { k: 'own', d: rocDate(r['經營權異動日期']), t: flat(r['經營權異動說明']) });
  // 本業大改只有年度和季別：用那一季的最後一天
  for (const r of biz) { const y = num(r['年度']), q = num(r['季別']); if (y > 0 && q >= 1 && q <= 4) put(id(r), { k: 'biz', d: `${y + 1911}-${['03-31', '06-30', '09-30', '12-31'][q - 1]}`, t: flat(r['營業範圍重大變更說明']) }); }
  // 董監持股：一份是連續不足幾個月（一格一家公司），一份是差多少股。兩份都要是同一次公布的
  const long = {}; for (const r of dir) for (const k in r) { const n = /逾\s*1\s*年/.test(k) ? 13 : +/不足達\s*(\d+)\s*個月/.exec(k)?.[1]; if (n) for (const i of String(r[k] ?? '').split(/\D+/)) if (isStock(i)) long[i] = n; }
  const lots = v => `${Math.round(v / 1000).toLocaleString('en-US')} 張`; for (const r of need) { const i = id(r), a = num(pick(r, /^全體董事.*應持有股數$/)), b = num(pick(r, /^全體董事.*不足股數$/)), c = num(pick(r, /^全體監察人應持有股數$/)), e = num(pick(r, /^全體監察人不足股數$/)); if (!(b > 0) && !(e > 0)) continue; put(i, { k: 'dir', d: rocDate(pick(r, /出表日期|^Date$/)), t: [b > 0 ? `董事照規定要有 ${lots(a)}，還差 ${lots(b)}` : '', e > 0 ? `監察人照規定要有 ${lots(c)}，還差 ${lots(e)}` : ''].filter(Boolean).join('；'), ...(long[i] ? { n: long[i] } : {}) }); }
  return m;
}
export async function traps() {
  const both = async n => [...await getJSON(TW + `opendata/t187ap${n}_L`), ...await getJSON(TP + `mopsfin_t187ap${n}_O`)];
  return parseTraps({ fine: await both('22'), late: await both('23'), own: await both('24'), biz: await both('25'), dir: await both('10'), need: await both('08') });
}
// 除權息預告 → { 代號: { date, cash, stock, sub, price } }（現金股利元、每股配股、現增認購比率與價格）；同一檔取最近一次
export function parseExDiv(l, o) {
  const m = {}, put = (id, x) => { id = code(id); if (!isKnown(id) || !x.date) return; (m[id] ??= []).push(x); };
  for (const r of l) put(r.Code, { date: chipDate(r.Date), cash: num(r.CashDividend), ...(code(r.CashDividend) === '尚未公告' && { pending: true }), stock: num(r.StockDividendRatio) || 0, sub: num(r.SubscriptionRatio) || 0, price: num(r.SubscriptionPricePerShare) || 0 });
  for (const r of o) put(r.SecuritiesCompanyCode, { date: chipDate(r.ExRrightsExDividendDate), cash: num(r.CashDividend), ...(code(r.CashDividend) === '尚未公告' && { pending: true }), stock: num(r.StockDividendRatio) || 0, sub: num(r.SubscriptionRatioToNewSharesIssued) || 0, price: num(r.SubscriptionPricePerShare) || 0 });
  for (const k in m) m[k].sort((a, b) => a.date < b.date ? -1 : 1); return m;
}
export const exDiv = async () => parseExDiv(await getJSON(TW + 'exchangeReport/TWT48U_ALL'), await getJSON(TP + 'tpex_exright_prepost'));
// 內部人申報轉讓：只留可能在市場上賣出的方式；信託、贈與不算
export function parseInsider(rows) { const m = {}; for (const r of rows) { const id = code(pick(r, /公司代號|CompanyCode/)), how = String(pick(r, /轉讓方式$/) || ''); if (!isStock(id) || !how || /信託|贈與|洽特定/.test(how)) continue; const sh = num(pick(r, /^預定轉讓總股數-自有持股/)) || 0; if (!sh) continue; const t = m[id] ??= { shares: 0, who: [] }; t.shares += sh; const w = String(pick(r, /身分$/) || '').trim(); if (w && !t.who.includes(w)) t.who.push(w); } return m; }
export const insider = async () => parseInsider([...await getJSON(TW + 'opendata/t187ap12_L'), ...await getJSON(TP + 'mopsfin_t187ap12_O')]);
// 舊版只取部分級距的相容介面。集保戶股權分散表（每週）→ { date, rows: { 代號: [400 張以上 %, 1000 張以上 %, 股東人數] } }
export function parseTDCC(csv) {
  const m = {}; let date = null;
  for (const l of csv.replace(/^\uFEFF/, '').split(/\r?\n/).slice(1)) { const [d, id0, lv, people, , pct] = l.split(','), id = code(id0); if (!isKnown(id) || !pct) continue; date ??= `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`; const t = m[id] ??= [0, 0, 0], k = +lv, p = +pct || 0; if (k >= 12 && k <= 15) t[0] += p; if (k === 15) t[1] += p; if (k === 17) t[2] = num(people) || 0; }
  for (const k in m) { m[k][0] = Math.round(m[k][0] * 100) / 100; m[k][1] = Math.round(m[k][1] * 100) / 100; } return { date, rows: m };
}
// 11452。只在同日、每檔各級都齊全且合計可對上時才交給快取。失敗時沿用前一期。
// rows 各列依序是第 12～15 級合計比例、第 15 級比例、總人數、前述兩種口徑的人數。
export function parseHoldingsByWeek(csv) {
  const by = new Map(), rows = {}; let date;
  const whole = v => /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(v) && Number.isSafeInteger(num(v));
  for (const r of openCsv(csv)) {
    const d = chipDate(r.資料日期), id = r.證券代號, k = r.持股分級, p = r['占集保庫存數比例%'];
    if (!d || !/^[0-9A-Z]{4,6}$/.test(id) || !/^(?:[1-9]|1[0-7])$/.test(k) || !whole(r.人數) || !whole(r.股數) || !/^\d+(?:\.\d{1,2})?$/.test(p) || +p > 100) throw new Error('集保分級欄位缺漏或格式不符');
    if (date && date !== d) throw new Error('集保分級混入不同日期');
    date = d;
    if (!by.has(id)) by.set(id, new Map());
    const levels = by.get(id);
    if (levels.has(+k)) throw new Error('集保持股級距重複');
    levels.set(+k, { people: num(r.人數), shares: num(r.股數), pct: Math.round(+p * 100) });
  }
  if (!date) throw new Error('集保分級沒有資料');
  const bad = [];
  for (const [id, levels] of by) {
    if (levels.size !== 17) throw new Error('集保持股級距不完整');
    const sum = (first, key) => { let n = 0; for (let i = first; i <= 15; i++) n += levels.get(i)[key]; return n; };
    const total = levels.get(17), top = levels.get(15), pct = sum(12, 'pct');
    // 第 16 級的股數從合計扣除，人數不能再加一次。
    // 每一級各自四捨五入，加起來可能多出百分之零點零幾，當成 100。真的對不上的只跳過那一檔
    if (total.pct !== 10000 || pct > 10005 || sum(1, 'people') !== total.people || sum(1, 'shares') - levels.get(16).shares !== total.shares) { bad.push(id); continue; }
    rows[id] = [Math.min(100, pct / 100), Math.min(100, top.pct / 100), total.people, sum(12, 'people'), top.people];
  }
  // 對不上的超過百分之一，多半是來源改了格式，整份不收，沿用前一週
  if (bad.length > by.size / 100) throw new Error('集保持股分級和合計不符');
  return { date, rows };
}
export const tdcc = async () => parseHoldingsByWeek(await getText('https://opendata.tdcc.com.tw/getOD.ashx?id=1-5'));

// ── 行事曆 ──
// 股東會 → [[代號, 日期, 常會或臨時會, 是否改選董監], …]
export const parseMeetings = rows => rows.map(r => [code(pick(r, /公司代號|CompanyCode/)), rocDate(pick(r, /^開會日期/)), String(pick(r, /^股東常/) || '').trim(), /是/.test(pick(r, /改選董監/) || '') ? 1 : 0]).filter(r => isStock(r[0]) && r[1]);
export const meetings = async () => parseMeetings([...await getJSON(TW + 'opendata/t187ap41_L'), ...await getJSON(TP + 't187ap41_O')]);
// 停券預告 → [[代號, 起, 迄, 原因, 上櫃資料日（選填）], …]。起迄日可以在未來。
// 上市和舊合表只有四欄。上櫃新表的第五欄是資料日，不能晚於台灣今天，也不能當成舊表略過。
export function haltRows(rows, today = taipeiDay(Date.now())) {
  if (!Array.isArray(rows)) return [];
  const kept = rows.filter(r => Array.isArray(r) && typeof r[0] === 'string' && isKnown(r[0]) &&
    realDay(r[1]) && realDay(r[2]) && r[1] <= r[2] && (r[3] == null || typeof r[3] === 'string') &&
    (r.length === 4 || r.length === 5 && realDay(r[4]) && r[4] <= today));
  return kept.length === rows.length ? rows : kept;
}
export const parseHalts = (l, o, today) => haltRows([
  ...l.map(r => [code(r?.Code), rocDate(r?.StartDate), rocDate(r?.EndDate), code(r?.Reason)]),
  ...o.map(r => [code(r?.SecuritiesCompanyCode), rocDate(r?.ShortSaleSuspensionStartDate), rocDate(r?.ShortSaleSuspensionEndDate), code(r?.Reason), rocDate(r?.Date)]),
], today);
// 分市場快取，避免其中一邊故障讓另一邊的停券預告也消失。舊快取用當前市場辨別。
export async function halts(use = async (_, hours, load) => load().catch(() => null), { json = getJSON, old = [], market = {} } = {}) {
  const part = async (key, url, parse) => {
    const cached = await use('halts/' + key, 6, async () => {
      const data = await json(url);
      if (!Array.isArray(data)) throw new Error('停券預告格式不符');
      const rows = parse(data);
      if (data.length && !rows.length) throw new Error('停券預告欄位或日期不符');
      return rows;
    });
    // 空陣列代表沒有預告。整份快取損壞則沿用舊合表中該市場的有效列。
    if (!Array.isArray(cached)) return null;
    const rows = haltRows(cached);
    return cached.length && !rows.length ? null : rows;
  };
  const [tw, otc] = await Promise.all([
    part('tw', TW + 'exchangeReport/BFI84U', data => parseHalts(data, [])),
    part('otc', TP + 'tpex_margin_trading_term', data => parseHalts([], data)),
  ]);
  old = haltRows(old);
  if (!tw && !otc && old.length) return old;
  const previous = mk => old.filter(r => (r[4] ? '上櫃' : market[r[0]]) === mk);
  return [...(tw || previous('上市')), ...(otc || previous('上櫃'))];
}
// 休市日 → [[日期, 名稱, 是否休市], …]。「最後交易日」「開始交易」那幾天有開盤
export const parseHolidays = rows => rows.map(r => { const t = `${r.Name || ''}${r.Description || ''}`, open = /最後交易日|開始交易日/.test(r.Name || ''); return [rocDate(r.Date), String(r.Name || '').replace(/[，。].*$/, '').trim(), open ? 0 : 1, /無交易/.test(t) && !open ? '只辦理交割' : '']; }).filter(r => r[0]);
export const holidays = async () => parseHolidays(await getJSON(TW + 'holidaySchedule/holidaySchedule'));

// ── 董監事持股 ──
// 只算董事、監察人「本人」（法人董事算公司本身，不加代表人個人持股）；同一個人兼好幾席只算一次 → { ym, rows: { 代號: [持股, 質押股數] } }
export function parseDirectors(rows, otc) {
  const by = new Map();
  for (const [list, source] of markets(rows, otc)) for (const r of list || []) {
    const id = code(pick(r, /公司代號/)), role = code(r?.['職稱']), month = reportMonth(r?.['資料年月']);
    if (!isStock(id) || !month || !/(董事|監察人).*本人$/.test(role) || role.includes('代表人')) continue;
    const market = source || code(r.market || r['市場別']), old = by.get(id);
    if (old && old.market !== market) { old.conflict = true; continue; }
    if (old && month < old.month) continue;
    if (!old || month > old.month) by.set(id, { market, month, ym: rocMonth(month), conflict: old?.conflict, people: new Map() });
    const group = by.get(id), who = code(r['姓名']), h = num(r['目前持股']), x = num(r['設質股數']), prev = group.people.get(who);
    if (!who || !Number.isSafeInteger(h) || h < 0 || prev && prev[0] !== h) group.invalid = true;
    if (!Number.isSafeInteger(x) || x < 0 || x > h || prev && prev[1] !== x) group.incomplete = true;
    group.people.set(who, [h, x]);
  }
  // 姓名只在解析當下去重，快取僅含公司合計。跨月時不給整份資料套同一個月份。
  const out = {}, months = {}, sources = {};
  for (const [id, g] of by) {
    if (g.invalid || g.conflict) continue;
    let held = 0, pledged = 0;
    for (const [h, x] of g.people.values()) { held += h; if (!g.incomplete) pledged += x; }
    out[id] = [held, g.incomplete ? null : pledged]; months[id] = g.ym;
    if (g.market) sources[id] = g.market;
  }
  const dates = [...new Set(Object.values(months))];
  return { ym: dates.length === 1 ? dates[0] : null, rows: out, ...(dates.length > 1 && { months }), ...(Object.keys(sources).length && { markets: sources }) };
}
export const directors = async () => parseDirectors(await getJSON(TW + 'opendata/t187ap11_L', { timeout: 150000 }), await getJSON(TP + 'mopsfin_t187ap11_O', { timeout: 150000 }));

// 櫃買中心公開資料會混用民國和西元年。日期不完整時不補今天。
export function chipDate(value) {
  const d = rocDate(value);
  return d && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d) ? d : null;
}

// G15。原表依整家券商列出熱門股成交排行，另按總買量、總賣量分別重排，不能拿淨額代替。
export function parseActiveBrokers(list) {
  const rows = {}, volume = v => Number.isSafeInteger(v) && v >= 0;
  let asOf = '';
  for (const r of list) {
    const d = chipDate(r?.Date);
    if (d > asOf) asOf = d;
  }
  for (const r of list) {
    if (!asOf || chipDate(r?.Date) !== asOf) continue;
    const id = /[（(]\s*(\d{4,6}[A-Z]?)\s*[）)]$/.exec(code(r.SecuritiesCompanyCodeAndCompanyName))?.[1];
    const rank = num(r.StockRanking), name = code(r.SecuritiesFirmsCode), buy = num(r.TotalPurchaseShares), sell = num(r.TotalSellShares);
    if (!id || !name || !Number.isInteger(rank) || rank < 1 || rank > 30 || !volume(buy) || !volume(sell)) continue;
    const x = rows[id] ??= { rank, buy: [], sell: [] };
    if (rank !== x.rank || x.buy.some(([n]) => n === name)) throw new Error('上櫃券商排行重複，暫不更新');
    x.buy.push([name, buy]); x.sell.push([name, sell]);
  }
  for (const x of Object.values(rows)) for (const k of ['buy', 'sell']) x[k] = x[k].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { asOf, rows };
}
