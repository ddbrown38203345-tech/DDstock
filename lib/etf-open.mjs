// 政府資料開放平臺 157399、43476、46443、160547、58207。每張表各自有資料日、快取和失敗備援。
import { getText } from './http.mjs';
import { openCsv } from './open-csv.mjs';
import { taipeiDay } from './open-cache.mjs';

const SITCA = 'https://www.sitca.org.tw/MemberK0000/F/03/', TDCC = 'https://opendata.tdcc.com.tw/getOD.ashx?id=2-41';
const clean = s => String(s ?? '').trim(), ticker = id => /^00\d{2,3}[A-Z0-9]?$/.test(id), etf = s => /^\(?(?:AH|AL)\d+\b/.test(clean(s));
const amount = s => {
  const t = clean(s);
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(t)) return null;
  const v = Number(t.replaceAll(',', '')); return Number.isFinite(v) && v <= Number.MAX_SAFE_INTEGER ? v : null;
};
const count = s => { const v = amount(s); return Number.isSafeInteger(v) ? v : null; };
const day = s => {
  const t = clean(s); if (!/^\d{7,8}$/.test(t)) return null;
  const y = +t.slice(0, -4) + (t.length === 7 ? 1911 : 0), m = t.slice(-4, -2), d = t.slice(-2);
  return y >= 1900 && new Date(Date.UTC(y, +m - 1, +d)).toISOString().startsWith(y + '-' + m + '-' + d) ? y + '-' + m + '-' + d : null;
};
// 月資料的 asOf 是該月末日，畫面只顯示年月。規模和除息另存實際日期。
const end = s => { const t = clean(s); return /^\d{4}(0[1-9]|1[012])$/.test(t) && +t.slice(0, 4) >= 1900 ? new Date(Date.UTC(+t.slice(0, 4), +t.slice(4), 0)).toISOString().slice(0, 10) : null; };
const previous = date => new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, 0)).toISOString().slice(0, 10);
const compact = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

// 只採最新一期。相同鍵有互相衝突的值就不取，不能靠檔案順序決定是哪一筆。
function table(data, read, optional = false) {
  let asOf = '', rows = {};
  for (const r of data) {
    const item = read(r); if (!item) continue;
    const [date, key, value] = item;
    if (!date || date < asOf) continue;
    if (date > asOf) { asOf = date; rows = {}; }
    if (!Object.hasOwn(rows, key)) rows[key] = value;
    else if (JSON.stringify(rows[key]) !== JSON.stringify(value)) rows[key] = null;
  }
  rows = compact(rows); if (!Object.keys(rows).length) { if (optional) return null; throw new Error('ETF 月表沒有可核對的資料'); }
  return { asOf, rows };
}

// 157399 沿用 providers.etf 的原始表，缺欄時不影響原本的 ETF 資料。
export function etfList(data) {
  if (!Array.isArray(data)) return null;
  return table(data, r => {
    const id = clean(r.基金代號), key = clean(r.基金統一編號);
    if (ticker(id) && /^\d{8}[A-Z]?$/.test(key)) return [day(r.出表日期), id, key];
  }, true);
}
function sizes(data) {
  return table(data, r => {
    const key = r.統編, isin = r['基金ISIN Code'], date = day(r.基金規模日期), period = end(r.年月);
    if (!etf(r.基金類型別) || !/^\d{8}[A-Z]?$/.test(key) || !/^TW000[A-Z0-9]{6}\d$/.test(isin) || !date || date.slice(0, 7) !== period?.slice(0, 7)) return;
    // 基金計價幣別和規模幣別可不同。只取明列為台幣的級別金額，不用整檔金額代替。
    const size = /^(?:新?[臺台]幣|TWD)$/.test(r.基金規模幣別) ? count(r.基金級別規模_金額) : null;
    return [period, key, compact({ isin, sizeDay: date, size })];
  });
}
function fees(data) {
  return table(data, r => {
    const v = amount(r.合計_比率);
    if (etf(r.類型代號) && /^\d{8}$/.test(r.基金統編) && v != null) return [end(r.年月), r.基金統編, v];
  });
}
// 表裡可能已經有這個月的除息日，資料日就不能寫到月底（那是未來，整張表會被退回）
export function payouts(data, today = taipeiDay(Date.now())) {
  const t = table(data, r => {
    const key = r.基金統編, ex = day(r.除息日), pay = day(r.收益分配發放日), ccy = r.配息幣別, v = amount(r.每單位分派金額);
    if (!etf(r.基金類型) || !/^\d{8}[A-Z]?$/.test(key) || !ex || !/^[A-Z]{3}$/.test(ccy) || v == null || (pay && pay < ex)) return;
    return [end(ex.slice(0, 7).replace('-', '')), [key, ex, ccy].join('/'), compact({ ex, pay, ccy, amount: v })];
  });
  return t.asOf > today && t.asOf.slice(0, 7) === today.slice(0, 7) ? { ...t, asOf: today } : t;
}
function custody(data, last) {
  return table(data, r => {
    const id = r.證券代號, date = end(r.資料年月), custody = count(r.本月底保管數), prior = count(r.前月底保管數), holders = count(r.集保戶數);
    if (!date || !ticker(id) || (custody == null && holders == null)) return;
    // 單位沿用集保原值。前期為零時，原表的 100 不能解讀為成長一倍。
    const change = custody != null && prior != null ? custody - prior : null, changePct = change != null && prior > 0 ? +(change / prior * 100).toFixed(2) : null;
    const old = last?.rows?.[id], base = last?.asOf === previous(date) ? old?.holders : last?.asOf === date ? old?.base : null;
    return [date, id, compact({ custody, change, changePct, holders, base: Number.isSafeInteger(base) && base >= 0 ? base : null })];
  });
}

export async function etfOpen(use, { ids, text = getText } = {}) {
  const get = async url => openCsv(await text(url, { tries: 1, headers: { Accept: 'text/csv, text/plain, */*;q=0.5' } }));
  const [assets, rates, cash, tdcc] = await Promise.all([
    use('etf-size', 24, async () => sizes(await get(SITCA + '43476投信投顧公會境內基金基本資料.csv'))),
    use('etf-fee', 24, async () => fees(await get(SITCA + '46443投信投顧公會境內基金各項費用資料.csv'))),
    use('etf-div', 24, async () => payouts(await get(SITCA + '160547投信投顧公會境內基金配息資料.csv'))),
    use('etf-custody', 24, async last => custody(await get(TDCC), last)),
  ]);
  const rows = {}, divs = {}, confirmed = {};
  for (const [key, v] of Object.entries(cash?.rows || {})) (divs[key.split('/')[0]] ??= []).push(v);
  for (const [id, key] of Object.entries(ids?.rows || {})) {
    const entry = assets?.rows?.[key];
    // 先有 157399 明列的證券代號及相同統編，再核對級別 ISIN，避免多幣別櫃檯誤配。絕不把 ISIN 截成代號。
    if (!ticker(id) || entry?.isin?.slice(0, -1) !== 'TW000' + id.padEnd(6, '0')) continue;
    confirmed[key] = Object.hasOwn(confirmed, key) ? null : id;
  }
  for (const [key, id] of Object.entries(confirmed)) {
    if (!id) continue;
    const entry = assets.rows[key];
    const r = {};
    if (entry.size != null) Object.assign(r, { sizeDay: entry.sizeDay, size: entry.size });
    if (rates?.rows?.[key] != null) Object.assign(r, { feeDay: rates.asOf, fee: rates.rows[key] });
    if (divs[key]) r.dividends = divs[key].sort((a, b) => a.ex.localeCompare(b.ex));
    if (Object.keys(r).length) rows[id] = r;
  }
  for (const [id, { base, ...data }] of Object.entries(tdcc?.rows || {})) {
    if (!ticker(id)) continue;
    if (base != null && data.holders != null) data.holdersChange = data.holders - base;
    Object.assign(rows[id] ??= {}, { custodyDay: tdcc.asOf, ...data });
  }
  return rows;
}
