// 僅供查閱的上櫃公告，和判斷風控的最晚一筆摘要分開。11736、11396 每次都沿用 flags 的同一份回應。
export const noticeDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const modeNames = { AlteredTrading: '變更交易', PeriodicTrading: '分盤交易', ManagedStock: '管理股票', SuspensionOfTrading: '停止交易' };
const frequency = s => typeof s === 'string' && /^\d{1,4}$/.test(s) && +s > 0;
const yes = x => /^[YＹ]$/.test(String(x ?? '').trim());
export function tradingMode(r, date) {
  const flags = Object.entries(modeNames).filter(([key]) => yes(r[key])).map(([, label]) => label);
  const raw = String(r.MatchingFrequency ?? '').trim();
  return flags.length && noticeDay(date) ? { date, flags, ...(frequency(raw) && { frequency: raw }) } : null;
}

export function validNotice(v) {
  if (!v || !Array.isArray(v.periods) || !v.mode && !v.periods.length) return false;
  const m = v.mode;
  if (m != null && (!noticeDay(m.date) || !Array.isArray(m.flags) || !m.flags.length || !m.flags.every(x => Object.values(modeNames).includes(x))
    || m.frequency != null && !frequency(m.frequency))) return false;
  return v.periods.every(p => noticeDay(p?.date) && noticeDay(p.from) && noticeDay(p.to) && p.from <= p.to &&
    (p.min == null || Number.isSafeInteger(p.min) && p.min > 0) && typeof p.terms === 'string' && p.terms.length <= 1500);
}
