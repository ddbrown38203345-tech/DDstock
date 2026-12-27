// 公開報表的可比期間。只供顯示，不回填選股或回測用的日期。
const days = (end, start) => (Date.parse(end) - Date.parse(start)) / 864e5;
const nearYear = (a, b) => Math.abs(days(a, b) - 365) <= 8;

// 一年可能有 52 或 53 週。當期和去年同期的起訖日都要對得上，排除財年切換及不確定的基期。
export function revenueYoY(row, reports) {
  if (!row || !Number.isFinite(row.val)) return null;
  const same = reports.filter(r => r.kind === row.kind && nearYear(row.end, r.end) && nearYear(row.start, r.start));
  if (same.length !== 1 || !Number.isFinite(same[0].val) || same[0].val <= 0) return null;
  return (row.val - same[0].val) / same[0].val * 100;
}

export function holderChange(current, before, i) {
  if (!current || !before || !Number.isFinite(current[i]) || !Number.isFinite(before[i])) return null;
  const d = days(current[0], before[0]);
  return d > 0 ? { change: current[i] - before[i], when: d === 7 ? '上週' : before[0] } : null;
}

export const moneyGap = ([, , m1b, m2]) => Number.isFinite(m1b) && Number.isFinite(m2) ? m1b - m2 : null;

// 月營收用元換算成億元，保留到元。先取整到 0.01 億再算年增會讓小額公司的正負和幅度失真。
export const revenueSeries = rows => rows.filter(r => Number.isFinite(r[1])).map(([period, amount]) => [period, Math.round(amount) / 1e8]);

export function revenueGrowth(rows, company, fund) {
  const latest = company?.revenue;
  const values = new Map(rows);
  return rows.slice(-36).map(([k, v]) => {
    const current = latest?.ym?.replace('-', '') === String(k);
    const base = current && Number.isFinite(latest.yearAgo) ? latest.yearAgo / 1e8 : values.get(k - 100);
    const reported = current && Number.isFinite(fund?.revYoY) && base !== 0;
    const rate = reported ? fund.revYoY : base > 0 && Number.isFinite(v) ? (v - base) / base * 100 : null;
    const note = base === 0 ? '基期為 0' : base < 0 ? (reported ? '公告值，基期為負' : '基期為負') : '';
    return [k, v, rate, note];
  });
}

// 融資序列以最後一根 K 棒為右端，尾端空格不能當成本日。比前 20 日要求前後有值。
export function marginSnapshot(values, bars, current) {
  const m = values || [], i = m.findLastIndex(Number.isFinite);
  const when = i < 0 ? null : bars[bars.length - m.length + i]?.[0] ?? null;
  const prior = bars[bars.length - m.length + i - 20]?.[0];
  const comparable = prior && when && prior < when && Number.isFinite(m[i - 20]);
  if (Number.isFinite(current?.bal) && (i < 0 || current.asOf && (!when || current.asOf >= when))) {
    const same = current.asOf && current.asOf === when && current.bal === m[i];
    return { value: current.bal, date: current.asOf ?? null, change: same && comparable ? m[i] - m[i - 20] : null };
  }
  return i < 0 ? null : { value: m[i], date: when, change: comparable ? m[i] - m[i - 20] : null };
}
