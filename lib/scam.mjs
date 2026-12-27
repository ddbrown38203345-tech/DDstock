// 警政署 165。舊資料集 160055 已引導到 176455。檔案識別碼會換，每次先查授權及下載位置。
import { domainToUnicode } from 'node:url';
import { getJSON, getText, readCache, writeCache } from './http.mjs';
import { openCsv } from './open-csv.mjs';
import { realDay, taipeiDay, whyOf } from './open-cache.mjs';
import { hostOf, isDomain } from '../web/core/scam.js';

const meta = 'https://data.gov.tw/api/v2/rest/dataset/176455';
const file = /^https:\/\/opdadm\.moi\.gov\.tw\/api\/v1\/no-auth\/resource\/api\/dataset\/29E8E643-88ED-4952-B21E-BD42A3B7108C\/resource\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\/download$/i;
const label = '165反詐騙諮詢專線_遭停止解析涉詐網站';

export function resourceOf(json) {
  const r = json?.result, url = r?.distribution?.find(o => o.resourceFormat === 'CSV')?.resourceDownloadUrl;
  if (json?.success !== true || r?.datasetId !== 176455 || r.title !== label || r.license !== '1' || !file.test(url)) throw Error('165 名單的資料集、授權或檔案位置已變更');
  return url;
}
export function parseScam(text, today) {
  const rows = openCsv(text), unique = new Set();
  let asOf = '', bad = 0;
  for (const row of rows) {
    const month = row['民國年月'], domain = hostOf(row['網域']);
    if (!/^\d{3}(0[1-9]|1[0-2])$/.test(month)) throw Error('165 名單缺少正確的年月');
    const date = (+month.slice(0, 3) + 1911) + '-' + month.slice(-2);
    if (date > today.slice(0, 7)) throw Error('165 名單年月超前');
    if (!domain) { bad++; continue; }
    if (date > asOf) asOf = date;
    unique.add(domain);
  }
  // 警政署原檔有極少數不完整字串。無法判讀就不臆測，若逾百分之一則整份沿用上次。
  if (!unique.size || bad > rows.length / 100) throw Error('165 名單缺少有效網域');
  return { asOf, domains: [...unique].sort() };
}
export const validScam = (data, today) => !!(data && /^\d{4}-(0[1-9]|1[0-2])$/.test(data.asOf) && data.asOf <= today.slice(0, 7) &&
  Array.isArray(data.domains) && data.domains.length && data.domains.every((d, i, all) => isDomain(d) && (!i || all[i - 1] < d)));

export { exampleScam } from '../web/core/scam.js';

export async function fetchScam(today, json = getJSON, text = getText) {
  const url = resourceOf(await json(meta, { tries: 1, timeout: 15000 }));
  const result = parseScam(await text(url, { tries: 1, timeout: 55000, headers: { Accept: 'text/csv' } }), today);
  // 檔案原有十多萬列。只回傳部分頁面的短檔不能當作首次成功。
  if (result.domains.length < 1000) throw Error('165 名單不完整');
  return result;
}

// 每月取一次。失敗隔天再試，一天最多一次，才不會一次斷線就整個月沒有名單。輸出不含貼上的網址、地點或來源的其他欄位。
export async function collectScam({ today = taipeiDay(Date.now()), offline = false, read = readCache, write = writeCache, fetch = fetchScam, warn = () => {} } = {}) {
  const key = 'scam165';
  let saved;
  try { saved = await read(key); } catch { /* 沒有可用的快取 */ }
  const checked = saved?.checked, tried = saved?.tried;
  let data = realDay(checked) && checked <= today && validScam(saved, checked) ?
    { asOf: saved.asOf, domains: saved.domains, checked } : null;
  let stale = !data || tried !== checked;
  const done = realDay(tried) && tried <= today && (tried === today || (!stale && tried.slice(0, 7) === today.slice(0, 7)));
  if (!offline && !done) {
    try {
      const fresh = await fetch(today);
      if (!validScam(fresh, today) || (data && (fresh.asOf < data.asOf || fresh.domains.length < data.domains.length * 0.65))) throw Error('名單縮短或月份倒退');
      data = { asOf: fresh.asOf, domains: fresh.domains, checked: today }; stale = false;
    } catch (e) { stale = true; warn(whyOf(e)); }
    try { await write(key, { ...data, tried: today }); } catch { /* 這個來源無法寫入時也不擋行情 */ }
  }
  if (!data) return null;
  // 瀏覽器會把外文網域轉成 xn-- 編碼。另保留同一網域的文字寫法，供近似字比對。
  const idn = data.domains.filter(d => d.includes('xn--')).map(d => domainToUnicode(d)).filter(Boolean);
  return { ...data, ...(idn.length ? { idn } : {}), stale: stale || checkedTooOld(data.checked, today) };
}
const checkedTooOld = (day, today) => day.slice(0, 7) !== today.slice(0, 7);
