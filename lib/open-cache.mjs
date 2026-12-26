// 與既有工作流程共用快取目錄。快取只寫入解析後的公開數值，不儲存原始回應或個人姓名。
import { readCache, writeCache } from './http.mjs';

export const realDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const count = data => data?.rows && typeof data.rows === 'object' ? Object.keys(data.rows).length : 0;
const day = 86400e3;
const valid = (data, now, ahead) => realDay(data?.asOf) && Date.parse(data.asOf) <= now + 8 * 3600e3 + ahead * day && count(data) > 0;
// 整份上市櫃名單和月表若突然少掉一半，多半是欄名變更。排行、配息與事件筆數本來就會浮動。
const stable = /^(etf-(size|fee|custody)|chips-(foreign|short|sale|day-otc|day-tw)|market-(hq|branches|ownership|industry)|tw-(money|gdp)|sec-[A-Z]+)$/;
export function openCache({ offline = false, read = readCache, write = writeCache, now = Date.now(), status = [], warnings = [] } = {}) {
  return async (id, hours, load, check = () => true) => {
    if (!/^[a-zA-Z0-9-]+$/.test(id)) throw new Error('來源名稱不正確');
    const key = 'open/' + id, ahead = id === 'chips-day-tw' ? 21 : 0;
    // 讀快取和寫入前套用同一份來源檢查。舊檔損壞時視為缺資料，離線不補抓。
    const accepted = data => valid(data, now, ahead) && check(data);
    let c;
    try {
      c = await read(key);
      if (!Number.isFinite(c?.at) || c.at < 0 || c.at > now || !await accepted(c.data)) c = null;
    } catch { c = null; }
    const previous = c?.data ?? null;
    const record = (state, data, checked) => {
      status.push({ id, state, asOf: data?.asOf || null, checked: checked == null ? null : new Date(checked).toISOString() });
      return data;
    };
    if (offline || previous && now - c.at < hours * 3600e3) return record(previous ? 'stored' : 'empty', previous, previous && c.at);
    try {
      const data = await load(previous);
      if (!await accepted(data) || previous && (data.asOf < previous.asOf || stable.test(id) && count(data) < count(previous) / 2)) throw new Error('資料檢查未通過');
      await write(key, { at: now, data });
      return record('fresh', data, now);
    } catch {
      const stale = previous ? new Date(c.at).toISOString() : null;
      warnings.push({ name: key, error: '來源未更新或資料檢查未通過', stale });
      return record(previous ? 'stale' : 'empty', previous, previous && c.at);
    }
  };
}
