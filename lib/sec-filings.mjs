// 申報清單只取日期、表種、項次和收件編號。沒有抓申報人個資或申報全文。
import { getJSON, readCache, writeCache } from './http.mjs';
import { realDay, taipeiDay, whyOf } from './open-cache.mjs';
import { MADE } from './demo.mjs';

const catalog = 'https://www.sec.gov/files/company_tickers.json';
const archive = 'https://data.sec.gov/submissions/';
const headers = { 'User-Agent': 'DDstock public filings (+https://github.com/ddbrown38203345-tech/DDstock/issues)' };
const cikOf = v => (typeof v === 'string' || Number.isSafeInteger(v)) && /^\d{1,10}$/.test(String(v)) && +v > 0 ? String(v).padStart(10, '0') : '';
const dateFrom = today => {
  if (!realDay(today)) throw Error('申報查核日期錯誤');
  const d = new Date(today);
  d.setUTCFullYear(d.getUTCFullYear() - 1); // 2/29 往前沒有這一天時，用 3/1
  return d.toISOString().slice(0, 10);
};
const events = new Set(['1.03', '3.01', '4.01', '4.02']);
const notice = /^NT 10-[KQ](?:\/A)?$/, report = /^8-K(?:\/A)?$/;
const accession = /^\d{10}-\d{2}-\d{6}$/;
const bad = () => { throw Error('SEC 申報清單缺漏或格式已改'); };

export function parseTickers(data) {
  if (!data || Array.isArray(data) || typeof data !== 'object') bad();
  const map = new Map();
  for (const o of Object.values(data)) {
    if (typeof o?.ticker !== 'string' || !/^[A-Z][A-Z0-9.-]*$/.test(o.ticker)) continue;
    const sym = o.ticker.replaceAll('.', '-'), id = cikOf(o.cik_str);
    if (id) map.set(sym, !map.has(sym) || map.get(sym) === id ? id : null);
  }
  if (!map.size) bad();
  return Object.fromEntries([...map].filter(([, id]) => id));
}

function readTable(table, from, today, collected) {
  const keys = ['filingDate', 'form', 'items', 'accessionNumber'];
  const n = table?.filingDate?.length;
  if (!n || keys.some(k => !Array.isArray(table[k]) || table[k].length !== n)) bad();
  for (let i = 0; i < n; i++) {
    const date = table.filingDate[i], form = table.form[i], accn = table.accessionNumber[i];
    if (!realDay(date) || date > today || typeof form !== 'string' || !form.trim()) bad();
    const normalized = form.trim().toUpperCase();
    if (form !== normalized && (report.test(normalized) || notice.test(normalized))) bad();
    if (date < from || !(report.test(form) || notice.test(form))) continue;
    if (typeof accn !== 'string' || !accession.test(accn)) bad();
    const add = item => collected.set(accn + '|' + item, { date, form, item, accn });
    if (notice.test(form)) { add(''); continue; }
    const raw = table.items[i];
    if (typeof raw !== 'string' || !raw.trim()) bad();
    for (const item of raw.split(',').map(x => x.trim())) {
      if (!/^\d{1,2}\.\d{2,3}$/.test(item)) bad();
      if (events.has(item)) add(item);
    }
  }
}

function older(data, cik, today) {
  const parts = data?.filings?.files;
  if (!cikOf(cik) || cikOf(data?.cik) !== cik || !Array.isArray(parts)) bad();
  const from = dateFrom(today), list = [];
  for (const part of parts) {
    if (!realDay(part?.filingTo)) bad();
    if (part.filingTo < from) continue;
    if (typeof part.name !== 'string' || !part.name.startsWith('CIK' + cik + '-') || !/^CIK\d{10}-submissions-\d{3}\.json$/.test(part.name)) bad();
    list.push(part.name);
  }
  return list;
}

export function parseFilings(data, cik, today, parts = []) {
  const from = dateFrom(today), collected = new Map();
  if (older(data, cik, today).length !== parts.length) bad();
  for (const table of [data.filings.recent, ...parts]) readTable(table, from, today, collected);
  return { asOf: today, cik, rows: [...collected.values()].sort((a, b) => b.date.localeCompare(a.date) || a.accn.localeCompare(b.accn)) };
}

function prior(doc, cik, today) {
  if (doc?.cik !== cik || !realDay(doc.asOf) || doc.asOf > today || !Array.isArray(doc.rows)) return null;
  const rows = [];
  for (const r of doc.rows) {
    if (!realDay(r?.date) || r.date > doc.asOf || typeof r.accn !== 'string' || !accession.test(r.accn) ||
      typeof r.form !== 'string' || !(report.test(r.form) ? events.has(r.item) : notice.test(r.form) && r.item === '')) return null;
    if (r.date >= dateFrom(today)) rows.push({ date: r.date, form: r.form, item: r.item, accn: r.accn });
  }
  return { asOf: doc.asOf, cik, rows };
}

// 每家公司在一天內只抓一次，兩次請求的間隔由 http.mjs 統一限制。限流時立刻停，不因一個選用來源拖住發布。
export async function collectFilings({ ids, today = taipeiDay(Date.now()), offline = false, read = readCache, write = writeCache, json = getJSON, clock = Date.now, warn = () => {} }) {
  const from = dateFrom(today), key = 'sec-filings', result = {}, byCIK = {}, until = clock() + 240000;
  let saved, network = !offline, consecutive = 0;
  try { saved = await read(key); } catch { /* 能連線就重建 */ }
  let blocked = saved?.blocked === today ? today : undefined;
  if (blocked) network = false;
  const value = v => realDay(v) && v <= today;
  const request = async url => {
    if (!network || clock() >= until) throw Error('本輪先停止查詢');
    try {
      const data = await json(url, { headers, timeout: 10000, tries: 1 });
      consecutive = 0; return data;
    } catch (e) {
      warn(whyOf(e));
      if (/HTTP (?:403|429)\b/.test(e.message)) blocked = today;
      if (++consecutive >= 3 || blocked) network = false;
      throw e;
    }
  };
  const reset = !value(saved?.asOf) || !saved?.tickers || typeof saved.tickers !== 'object';
  let tickers = reset ? null : saved.tickers, asOf = reset ? null : saved.asOf;
  const due = reset || (Date.parse(today) - Date.parse(asOf)) >= 7 * 86400000;
  let checked = value(saved?.checked) ? saved.checked : null;
  if (due && network && checked !== today) {
    checked = today;
    try {
      const map = parseTickers(await request(catalog));
      tickers = Object.fromEntries(ids.filter(id => map[id]).map(id => [id, map[id]]));
      if (saved?.tickers && Object.keys(tickers).length < 0.65 * Object.keys(saved.tickers).length) bad();
      asOf = today;
    } catch { tickers = reset ? null : saved.tickers; network = false; }
  }
  const staleMap = due && asOf !== today;
  // 若上一次的時間只夠查前面幾檔，從沒試過或最久沒試的開始。
  const lastTry = id => {
    const t = saved?.companies?.[cikOf(tickers?.[id])]?.tried;
    return value(t) ? t : '';
  };
  for (const id of [...ids].sort((a, b) => lastTry(a).localeCompare(lastTry(b)))) {
    if (!tickers || !asOf) { result[id] = { unavailable: true }; continue; }
    const cik = cikOf(tickers[id]);
    if (!cik) { if (staleMap) result[id] = { unavailable: true }; continue; }
    if (Object.hasOwn(byCIK, cik)) { result[id] = byCIK[cik].value; continue; }
    const old = saved?.companies?.[cik];
    let doc = prior(old?.value, cik, today), tried = value(old?.tried) ? old.tried : null;
    if (!staleMap && network && tried !== today && doc?.asOf !== today && clock() < until) {
      tried = today;
      try {
        const root = await request(archive + 'CIK' + cik + '.json'), parts = [];
        for (const file of older(root, cik, today)) parts.push(await request(archive + file));
        const next = parseFilings(root, cik, today, parts);
        // 欄位一樣長也可能是截短的清單。原本仍在一年內的事件突然不見時，不把它解讀成沒有申報。
        if (doc?.rows.some(old => !next.rows.some(r =>
          r.accn === old.accn && r.item === old.item && r.form === old.form && r.date === old.date))) bad();
        doc = next;
      } catch { /* 下面明列查不到，留最近一次可核對的資料 */ }
    }
    if (doc?.rows) doc.rows = doc.rows.filter(r => r.date >= from);
    const current = doc?.asOf === today && !staleMap;
    const answer = current ? doc : { ...doc, unavailable: true };
    result[id] = answer;
    byCIK[cik] = { tried, value: answer };
  }
  if (!offline) {
    try { await write(key, { tickers, asOf, checked, blocked, companies: byCIK }); } catch { /* 不擋住其餘資料 */ }
  }
  return result;
}

// 五種情境只配給專案原本的虛構公司。沒有 CIK、收件編號或仿造的官方網址。
export function exampleFilings(day) {
  return Object.fromEntries(MADE.map(({ id }, i) => [id, {
    demo: true, name: MADE[i].name, asOf: day, rows: [{ date: day, form: i === 4 ? 'NT 10-Q' : '8-K', item: ['4.02', '3.01', '1.03', '4.01', ''][i] }],
  }]));
}
