// 台灣月、季資料與 SEC 公開申報。不同資料頻率分開保留，絕不併入大盤燈號或歷史回測。
import { getText, getJSON } from './http.mjs';
import { openCsv } from './open-csv.mjs';
import { realDay } from './open-cache.mjs';

const moneyURL = 'https://www.cbc.gov.tw/public/data/OpenData/經研處/EF15M01.csv';
const gdpURL = 'https://ws.dgbas.gov.tw/001/Upload/461/relfile/11525/230514/na8101a1q.xml';
const revenue = 'RevenueFromContractWithCustomerExcludingAssessedTax';
export const SEC = { NVDA: ['0001045810', 'Revenues'], AAPL: ['0000320193', revenue], MSFT: ['0000789019', revenue] };
const number = v => {
  const t = String(v ?? '').trim();
  if (!t || t === '-') return null;
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t) || !Number.isFinite(+t)) throw new Error('數字格式不符');
  return +t;
};
const end = (year, m) => new Date(Date.UTC(+year, +m, 0)).toISOString().slice(0, 10);
function series(data, size) {
  const rows = [...data].sort(([a], [b]) => a.localeCompare(b));
  if (!rows.length || rows.at(-1)[1].length !== size || rows.at(-1)[1].every(v => v == null)) throw new Error('找不到最近一期');
  return { asOf: rows.at(-1)[0], rows: rows.map(([d, v]) => [d, ...v]) };
}

export function parseMoney(csv) {
  const periods = new Map();
  for (const r of openCsv(csv)) {
    const m = /^(\d{4})M(0[1-9]|1[0-2])$/.exec(r.期間);
    if (!m) throw new Error('貨幣月份不符');
    const d = end(m[1], m[2]);
    if (periods.has(d)) throw new Error('貨幣月份重複');
    const rates = Object.fromEntries(Object.entries(r).map(([k, v]) => [k.normalize('NFKC').replace(/\s/g, ''), v]));
    const a = ['M1A', 'M1B', 'M2'].map(key => {
      const field = '貨幣總計數-' + key + '-年增率';
      if (!Object.hasOwn(rates, field)) throw new Error('缺少貨幣欄位');
      return number(rates[field]);
    });
    periods.set(d, a);
  }
  const out = series(periods, 3);
  if (out.rows.at(-1).slice(2).some(v => v == null)) throw new Error('貨幣年增率不齊');
  return out;
}

const gdpNames = ['經濟成長率(%)', '國內生產毛額GDP(名目值，百萬元)', '平均匯率(元/美元)'];
export function parseGdp(xml) {
  if (!/<DataSet\b/.test(xml) || !/<\/DataSet>\s*$/.test(xml) || /<!DOCTYPE/i.test(xml)) throw new Error('主計總處資料不完整');
  const periods = new Map();
  for (const [, obs] of xml.matchAll(/<Obs>([\s\S]*?)<\/Obs>/g)) {
    const item = /<Item>([^<]*)<\/Item>/.exec(obs)?.[1]?.trim(), i = gdpNames.indexOf(item);
    if (i < 0 || !/<TYPE>原始值<\/TYPE>/.test(obs)) continue;
    const q = /<TIME_PERIOD>(\d{4})Q([1-4])<\/TIME_PERIOD>/.exec(obs), v = /<Item_VALUE>([^<]*)<\/Item_VALUE>/.exec(obs);
    if (!q || !v || !/<FREQ>Q<\/FREQ>/.test(obs)) throw new Error('GDP 原始值格式錯誤');
    const d = end(q[1], +q[2] * 3), row = periods.get(d) || [];
    if (i in row) throw new Error('同季重複');
    row[i] = number(v[1]); periods.set(d, row);
  }
  for (const row of periods.values()) if (gdpNames.some((_, i) => !(i in row))) throw new Error('GDP 季資料欄位不完整');
  const out = series(periods, 3);
  if (out.rows.at(-1)[1] == null) throw new Error('缺經濟成長率');
  return out;
}

// 同一期間可能在後續季報重列。只保留最後申報，若同日值不同就捨棄，半年和九個月累計都不當單季。
export function parseRevenue(id, facts) {
  const [cik, tag] = SEC[id] || [];
  if (!cik || +facts?.cik !== +cik || facts.tag !== tag || facts.taxonomy !== 'us-gaap' || !Array.isArray(facts.units?.USD)) throw new Error('申報公司、科目或幣別不符');
  const periods = new Map();
  for (const { start, end, filed, form, accn, val } of facts.units.USD) {
    if (!/^10-[QK](?:\/A)?$/.test(form) || !realDay(start) || !realDay(end) || !realDay(filed) || start >= end || end > filed || !Number.isSafeInteger(val) || !/^\d{10}-\d{2}-\d{6}$/.test(accn)) continue;
    const n = (Date.parse(end) - Date.parse(start)) / 864e5 + 1;
    const kind = n >= 80 && n <= 100 ? 'q' : n >= 350 && n <= 380 && form.startsWith('10-K') ? 'y' : '';
    if (!kind) continue;
    const key = start + '/' + end, old = periods.get(key);
    if (!old || filed > old.filed) periods.set(key, { start, end, filed, form, accn, kind, val });
    else if (filed === old.filed && old.val !== val) old.val = null;
  }
  const rows = [...periods.values()].filter(r => r.val != null).sort((a, b) => b.end.localeCompare(a.end) || a.start.localeCompare(b.start));
  if (!rows.length) throw new Error('沒有可比對的美元營收');
  return { asOf: rows[0].end, rows };
}

export async function economyOpen(use, { text = getText, json = getJSON } = {}) {
  const [money, gdp, ...us] = await Promise.all([
    use('tw-money', 24, async () => parseMoney(await text(moneyURL, { headers: { Accept: 'text/csv' }, tries: 1 }))),
    use('tw-gdp', 24, async () => parseGdp(await text(gdpURL, { xml: true, manual: true, tries: 1 }))),
    ...Object.entries(SEC).map(([id, [cik, tag]]) => use('sec-' + id, 24, async () => parseRevenue(id, await json(
      `https://data.sec.gov/api/xbrl/companyconcept/CIK${cik}/us-gaap/${tag}.json`,
      { headers: { 'User-Agent': 'DDstock public filings (+https://github.com/ddbrown38203345-tech/DDstock/issues)' }, tries: 1 },
    )))),
  ]);
  return { money, gdp, filings: Object.fromEntries(Object.keys(SEC).map((id, i) => [id, us[i]]).filter(([, data]) => data)) };
}
