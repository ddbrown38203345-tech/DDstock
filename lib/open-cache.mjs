// 與既有工作流程共用快取目錄。快取只寫入解析後的公開數值，不儲存原始回應或個人姓名。
import { readCache, writeCache } from './http.mjs';

export const realDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
// 紀錄是公開的：只寫狀態碼和種類，不照抄錯誤訊息，免得帶出網址或金鑰
export const whyOf = e => { const m = String(e?.message || ''), h = /HTTP (\d{3})\b/.exec(m); return h ? 'HTTP ' + h[1] : /資料檢查未通過/.test(m) ? '內容沒通過檢查' : /timeout|aborted/i.test(m + e?.name) ? '太久沒回應' : /fetch failed|ENOTFOUND|ECONN|EAI_AGAIN|socket/i.test(m + e?.cause?.code) ? '連不上' : '格式不符'; };
const count = data => data?.rows && typeof data.rows === 'object' ? Object.keys(data.rows).length : 0;
const day = 86400e3;
export const taipeiDay = at => new Date(at + 8 * 3600e3).toISOString().slice(0, 10);
// 統計不能晚於取得當天。上市當沖是預告，另外兩張無日期的表只記取得日。
export function sourceDateOK(id, asOf, at, now) {
  if (!realDay(asOf) || !Number.isFinite(at) || at < 0 || at > now) return false;
  if (id === 'market-ownership' || id === 'market-industry') return at > 0 && asOf === taipeiDay(at);
  // 舊快取用 0 表示沒留下時間。只保留可核對資料日的表，不把 1970 年當成取得日。
  return asOf <= taipeiDay((at || now) + (id === 'chips-day-tw' ? 21 * day : 0));
}
// 整份上市櫃名單和月表若突然少掉一半，多半是欄名變更。排行、配息與事件筆數本來就會浮動。
const stable = /^(etf-(size|fee|custody)|chips-(foreign|short|sale|day-otc|day-tw)|market-(hq|branches|ownership|industry)|tw-(money|gdp)|sec-[A-Z]+)$/;
export function openCache({ offline = false, read = readCache, write = writeCache, now = Date.now, status = [], warnings = [] } = {}) {
  const clock = typeof now === 'function' ? now : () => now;
  return async (id, hours, load, check = () => true) => {
    if (!/^[a-zA-Z0-9-]+$/.test(id)) throw new Error('來源名稱不正確');
    const key = 'open/' + id, start = clock();
    // 讀快取和寫入前套用同一份來源檢查。舊檔損壞時視為缺資料，離線不補抓。
    const accepted = (data, at, time) => sourceDateOK(id, data?.asOf, at, time) && count(data) > 0 && check(data, at || time);
    let c;
    try {
      c = await read(key);
      if (!c || !await accepted(c.data, c.at, start)) c = null;
    } catch { c = null; }
    const previous = c?.data ?? null;
    const record = (state, data, checked) => {
      status.push({ id, state, asOf: data?.asOf || null, checked: checked ? new Date(checked).toISOString() : null, ...(checked === 0 && { legacyAt: 0 }) });
      return data;
    };
    if (offline || previous && start - c.at < hours * 3600e3) return record(previous ? 'stored' : 'empty', previous, previous && c.at);
    try {
      // 每張表完成後各記一次。無日期的表也用這個時間，避免跨午夜時兩處差一天。
      let done;
      const finish = () => done ??= clock();
      const data = await load(previous, finish), at = finish();
      if (!(at > 0) || !await accepted(data, at, at) || previous && (data.asOf < previous.asOf || stable.test(id) && count(data) < count(previous) / 2)) throw new Error('資料檢查未通過');
      await write(key, { at, data });
      return record('fresh', data, at);
    } catch (e) {
      const stale = previous ? (c.at ? new Date(c.at).toISOString() : '先前資料（無取得時間）') : null;
      warnings.push({ name: key, error: `來源未更新或資料檢查未通過（${whyOf(e)}）`, stale });
      return record(previous ? 'stale' : 'empty', previous, previous && c.at);
    }
  };
}
