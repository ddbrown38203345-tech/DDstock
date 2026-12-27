// 發布前用不同頁面的實際欄位交叉核對。不把空白當成 0，不靠漲跌幅猜測哪天除息。
import { dayNo, dayStr } from '../web/core/kbars.js';
import { withRev } from '../web/core/finmind.js';
import { LEVELS } from '../web/core/market.js';

const num = Number.isFinite;
const close = (a, b, tol) => num(a) && num(b) && Math.abs(a - b) <= tol + 1e-8;
const same = (a, b, tol) => a == null && b == null || close(a, b, tol);
const score = v => num(v) && v >= 0 && v <= 100;
const day = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && num(dayNo(d)) && dayStr(dayNo(d)) === d;

export function marketErrors(m, ix, bars, counts, missing = []) {
  const bad = [], L = m.light, I = m.index, e = bars.at(-1);
  if (!Number.isInteger(L?.level) || !score(L?.max) || L.max !== LEVELS[L.level]?.max || L.id !== LEVELS[L.level]?.id) bad.push('燈號和持股上限');
  if (ix?.lv && ix.lv.at?.(-1) !== L?.level || ix?.temp && !close(ix.temp.at?.(-1), L?.score, 0.5001)) bad.push('燈號或分數與指數歷史');
  if (!Array.isArray(m.updown) || m.updown.length !== 2 || !m.updown.every(v => Number.isInteger(v) && v >= 0) || !(m.updown[0] + m.updown[1] <= m.total)
    || counts && (counts.up !== m.updown[0] || counts.down !== m.updown[1])) bad.push('漲跌家數');
  // 法人涵蓋數含 ETF 及只輸出明細的股票。總表能核對的是下限。
  if (counts && (!Number.isInteger(m.instN) || m.instN < counts.inst || m.instDate !== (m.instN ? m.asOf : null))) bad.push('法人涵蓋數與資料日');
  // 指數檔的收盤取至小數點後兩位，成交金額以億元儲存、取至整數。
  if (!e || !close(I?.close, e[4], 0.0051) || !(e[4] > 0)) bad.push('加權指數收盤');
  if (e && (!close(I?.amount ?? 0, e[5], 0.5001) || I?.amount < 0)) bad.push('大盤成交億元');
  if (I?.amount == null) missing.push('大盤成交金額');
  const prev = bars.at(-2)?.[4];
  if (prev > 0 && I && (counts || I.pts != null || I.chg != null)) {
    // 前一日指數四捨五入誤差 0.005 點，首頁點數、百分比及收盤保留四位。
    const v = 1 + I.chg / 100;
    if (!close(I.close - I.pts, prev, 0.0051) || !num(I.pts) || !num(I.chg)
      || !close(I.close, prev * v, 0.00005 + 0.005 * Math.abs(v) + 0.0000005 * (prev + 0.005))) bad.push('指數漲跌點數或百分比');
  }
  const at = new Map(bars.slice(-100).map((b, i, a) => [b[0], i - a.length]));
  const flow = m.flows?.inst || [];
  if (!Array.isArray(flow)) return [...bad, '法人資料格式'];
  for (const item of flow) {
    if (!Array.isArray(item) || !day(item[0]) || !Array.isArray(item[1]) || item[1].length !== 3) { bad.push('法人資料格式'); break; }
    const [d, values] = item;
    const pos = at.get(d);
    if (pos == null) { missing.push('三大法人 ' + d); continue; }
    if (['f', 't', 'd'].some((k, j) => !same(ix?.[k]?.at?.(pos), values[j], 0.0001))) { bad.push('三大法人買賣超 ' + d); break; }
  }
  return bad;
}

export function quoteErrors(r) {
  const bad = [];
  if (!(num(r.c) && r.c > 0)) bad.push('收盤價');
  if (r.risk != null && !score(r.risk)) bad.push('風險分數');
  if (['score', 'tech', 'chip', 'basic'].some(k => r[k] != null && !score(r[k]))) bad.push('個股評分');
  if (r.debt != null && (!num(r.debt) || r.debt < 0)) bad.push('負債比');
  if (r.pl != null && !score(r.pl)) bad.push('董監設質');
  if (r.cap != null && (!num(r.cap) || r.cap < 0)) bad.push('市值');
  // 參考價和漲幅都只留兩位。比回金額，才不會誤擋低價股、初上市股票。
  if (r.chg != null || r.pv != null) {
    const v = 1 + r.chg / 100;
    if (!num(r.chg) || !num(r.pv) || r.pv <= 0 || !close(r.c, r.pv * v, 0.005 * Math.abs(v) + 0.00005 * (r.pv + 0.005))) bad.push('漲跌幅與參考價');
  }
  return bad;
}

// 只保留最後一根收盤及法人資料日的位置，不把全市場歷史放進記憶體。
function lastPrice(k, instDate) {
  const n = k?.v?.length;
  if (!n || !Array.isArray(k.v) || typeof k.g !== 'string' || k.g.length !== n - 1 || !Array.isArray(k.p) || k.p.length !== n * 4 || !Number.isInteger(k.s) || k.s < 1 || k.u !== 1000 || !day(k.d0)) return null;
  const target = instDate && dayNo(instDate);
  let date = dayNo(k.d0), c = 0, pos = null;
  for (let i = 0; i < n; i++) {
    if (i) {
      const gap = k.g.charCodeAt(i - 1) - 48;
      if (!(gap > 0)) return null;
      date += gap;
    }
    if (date === target) pos = i - n;
    const j = i * 4;
    if (!num(k.v[i]) || k.v[i] < 0 || !num(k.p[j]) || !num(k.p[j + 1]) || !num(k.p[j + 2]) || k.p[j + 2] < 0 || !num(k.p[j + 3]) || k.p[j + 3] < 0) return null;
    c += k.p[j];
  }
  if (!num(c) || c <= 0 || date > dayNo('9999-12-31')) return null;
  return { n, date: dayStr(date), c: c / k.s, tol: 0.5 / k.s + 0.0001, pos };
}

const metrics = [
  ['pe', 'pe', 0.0001], ['pb', 'pb', 0.0001], ['yd', 'yield', 0.0001],
  ['roe', 'roe', 0.0501], ['debt', 'debt', 0.5001],
  ['ry', 'revYoY', 0.0501], ['rc', 'revCumYoY', 0.0501], ['gm', 'gm', 0.0501],
  ['epsTTM', 'epsTTM', 0.0001], ['pl', 'pledge', 0.5001],
  ['rev', 'rev', 0.0051, 1e8], ['ni', 'netIncome', 0.0051, 1e8],
  ['op', 'opIncome', 0.0051, 1e8], ['pt', 'preTax', 0.0051, 1e8],
];
function analysisErrors(r, s, us = false) {
  const a = s.a, bad = [];
  if (!a || typeof a !== 'object') return s.ok || r.risk != null ? ['缺分析結果'] : [];
  const tol = us ? 0.0001 : 0.5001;
  for (const key of us ? ['risk', 'score'] : ['risk', 'score', 'tech', 'chip', 'basic']) {
    if (!s.ok && !(key in a)) continue;
    if (!same(r[key], a[key], tol) || a[key] != null && !score(a[key])) bad.push(key);
  }
  if (s.ok && (!score(a.risk) || !score(a.score) || r.act !== a.act)) bad.push('評分或行動');
  if (s.ok || a.levels) {
    if (!same(r.stop, a.levels?.stop, us ? 0.0001 : 0.0051)) bad.push('停損');
    if (!us && (!same(r.lo, a.levels?.buyLow, 0.0051) || !same(r.hi, a.levels?.buyHigh, 0.0051))) bad.push('買進區');
  }
  return bad;
}

export function pairedErrors(r, s, k, date = s?.asOf, marketDate, missing = []) {
  const bad = [];
  if (!s || !k) return ['缺明細或 K 線'];
  if (s.id !== r.id || k.id !== r.id || s.name !== r.name || k.name !== r.name) bad.push('代號或名稱');
  const e = lastPrice(k.k, s.instDate);
  if (!e || s.asOf !== e.date || s.days !== e.n || (s.ok || r.days != null) && r.days !== s.days) bad.push('K 線日期、天數、價量或單位');
  if (e && s.asOf === date && !close(e.c, r.c, e.tol)) bad.push('同日 K 線與總表收盤');
  if (s.asOf !== date) missing.push('行情與 K 線不同日');
  // a.close 是還原價，分割／除息調整需先乘上最後的還原係數。
  if (e && s.a && !close(s.a.close, e.c * (k.k.a?.at?.(-1)?.[1] ?? 1), e.tol + 0.000001 * e.c)) bad.push('個股收盤');
  // 分割與減資紀錄是同一份資料，直接對照日期和比例，不從價格跳動反推。
  if (JSON.stringify(r.sp ?? []) !== JSON.stringify(k.sp ?? [])) bad.push('分割與減資紀錄');
  bad.push(...analysisErrors(r, s));
  if (s.etf != null && s.etf !== r.id.startsWith('00')) bad.push('股票與 ETF 分類');
  if (!s.etf) {
    for (const [key, field, tol, unit = 1] of metrics) {
      const v = s.fund?.[field];
      if (v != null && !num(v) || !same(r[key], v == null ? null : v / unit, tol)) bad.push(field);
    }
    if (s.fund?.debt < 0) bad.push('負債比');
    if (s.fund?.pledge != null && !score(s.fund.pledge)) bad.push('董監設質');
    if (!same(r.dir, s.dir?.pct, 0.0501)) bad.push('董監持股');
    // 董監持股與發行股數未必同月。減資時兩頁比率一致但超過 100%，先查股本基期。
    else if (s.dir?.pct > 100) missing.push('董監持股超過 100%，需核對發行股數基期');
    if (s.dir?.pct < 0) bad.push('董監持股');
  }
  if (!same(r.cap, s.cap, 0.5501) || s.cap < 0) bad.push('市值');
  // compose 用大盤日決定是否列出單日金額，乘的是總表收盤價。對應的法人張數可能在倒數第二根。
  const dated = Object.hasOwn(s, 'instDate'), hasAmount = r.f1 != null || r.t1 != null;
  if (dated && s.instDate && (!day(s.instDate) || e?.pos == null)) bad.push('法人日期未對應 K 線');
  if (dated && (!s.instDate || marketDate && s.instDate !== marketDate)) {
    if (hasAmount) bad.push('法人金額與大盤日期');
    return bad;
  }
  if (!dated && s.asOf !== date) return bad;
  const pos = dated ? e?.pos : -1;
  if (pos == null) return bad;
  if (hasAmount && dated && s.instDate !== date) missing.push('法人日和行情日不同，金額按總表價估算');
  for (const [key, field] of [['f1', 'f'], ['t1', 't']]) {
    const lots = k[field]?.at?.(pos);
    if (r[key] == null && lots == null && dated && marketDate) missing.push(field === 'f' ? '外資缺股數及金額' : '投信缺股數及金額');
    if (r[key] == null && (lots == null || !marketDate)) continue;
    if (field === 't' && lots == null && r[key] === 0) { missing.push('投信缺股數，無法確認零元'); continue; }
    // 金額取到 0.01 億元，張數取整。兩項的半個最小單位都要算進容許誤差。
    if (!num(lots) || !close(r[key], lots * r.c / 1e5, 0.005 + r.c / 2e5)) bad.push(key === 'f1' ? '外資股數與金額' : '投信股數與金額');
  }
  return bad;
}

export function investmentErrors(items, rows, read) {
  const bad = [], seen = new Set();
  for (const item of items) if (['usd', 'vix'].includes(item.id) && !(num(item.v) && item.v > 0)) bad.push(item.id);
  for (const r of rows) {
    if (!/^[A-Z][A-Z.\d-]*$/.test(r.id) || seen.has(r.id)) { bad.push('美股代號'); continue; }
    seen.add(r.id);
    const s = read('s/US_' + r.id);
    if (s?.id !== r.id || !day(r.asOf) || s.asOf !== r.asOf || r.name && s.name !== r.name || !(r.c > 0) || !close(s.a?.close, r.c, 0.0001)) { bad.push(r.id); continue; }
    if (analysisErrors(r, s, true).length) bad.push(r.id + ' 評分或停損');
    if (s.ok || r.chg != null || r.pv != null) {
      const v = 1 + r.chg / 100;
      if (!close(s.a.chg, r.chg, 0.0001) || !num(r.pv) || r.pv <= 0
        || !close(r.c, r.pv * v, 0.00005 * (1 + Math.abs(v)) + 0.0000005 * (r.pv + 0.00005))) bad.push(r.id + ' 漲跌幅');
    }
  }
  return bad;
}

// 和原本相同的容忍範圍。EPS 可能因股數變動或重編而不相等，列出差異供核對，不代改原始值。
const salesGap = (v, ref) => !num(v) || Math.abs(v - ref) > Math.abs(ref) * 0.02;
export function earningsGap(t, eps, sales) {
  const bad = [];
  if (t.eps != null && (!num(eps) || Math.abs(eps - t.eps) > Math.max(0.15, Math.abs(t.eps) * 0.08))) bad.push('每股盈餘');
  if (t.sales != null && salesGap(sales, t.sales / 1e8)) bad.push('營收');
  return bad;
}

// 明細存到 0.01 億，120 萬元會顯示成 100 萬。逐季確認顯示無誤後，用未取整的元驗算 2%。
function exactSales(t, q, history) {
  const rows = v => Array.isArray(v) && v.every(Array.isArray);
  if (!rows(history?.q) || !rows(history.rev ?? [])) return null;
  const year = (t.year + 1911) * 10, last = year + t.q, source = new Map();
  for (const [period, value] of withRev(history.q, history.rev ?? [])) {
    if (!(period > year && period <= last)) continue;
    if (!Number.isInteger(period) || source.has(period) || !num(value)) return null;
    source.set(period, value);
  }
  // mergeFin 只在前幾季都有資料時才由累計推回末季。這時能驗算顯示值，不能當成獨立季報。
  const derived = !source.has(last);
  if (source.size !== (derived ? t.q - 1 : t.q)) return null;
  const total = [...source.values()].reduce((a, v) => a + v, 0);
  if (derived) source.set(last, t.sales - total);
  const wrong = q.some(([period, displayed]) => Math.round(source.get(period) / 1e8 * 100) / 100 !== displayed);
  return { derived, bad: wrong || !derived && salesGap(total, t.sales) };
}

// 分欄核對，不能把缺少的一季當零，也不能用同季兩筆湊滿季數。
export function quarterlyCheck(t, q, history) {
  const year = (t.year + 1911) * 10, missing = [];
  const complete = q.length === t.q && new Set(q.map(x => x[0])).size === t.q
    && q.every(x => Number.isInteger(x[0]) && x[0] > year && x[0] <= year + t.q);
  const sum = (key, i, name) => {
    if (t[key] == null) return null;
    if (!complete || !num(t[key]) || !q.every(x => num(x[i]))) { missing.push(name); return null; }
    return q.reduce((v, x) => v + x[i], 0);
  };
  const eps = sum('eps', 5, '每股盈餘'), sales = sum('sales', 1, '營收');
  const exact = sales == null ? null : exactSales(t, q, history);
  const bad = earningsGap({ eps: eps == null ? null : t.eps, sales: sales == null || exact ? null : t.sales }, eps, sales);
  if (exact?.bad) bad.push('營收');
  else if (exact?.derived) missing.push('營收（末季由累計推回）');
  const checked = eps != null || sales != null && !exact?.derived || bad.length > 0;
  return { checked, missing, bad };
}
