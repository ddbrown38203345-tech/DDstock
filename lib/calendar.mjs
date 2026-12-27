// 行事曆：把除權息、股東會、法說會、處置、停止融券、休市、期貨結算與公布期限排成一張表。純函式。
// 事件：[日期, 種類, 代號或 null, 說明, 最後一天（跨好幾天的才有）]
import { validNotice } from './market-notices.mjs';
import { haltRows } from './providers.mjs';

const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10), md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
export const KINDS = { ex: '除權息', conf: '法說會', meet: '股東會', punish: '處置', halt: '停止融券', settle: '期貨結算', due: '公布期限', hol: '休市' };

// 台指期每月第三個星期三結算；遇到休市順延到下一個交易日
export function settleDays(last, closed, months = 4) {
  const out = []; const y0 = +last.slice(0, 4), m0 = +last.slice(5, 7) - 1;
  for (let k = 0; k <= months; k++) { const first = Date.UTC(y0, m0 + k, 1), w = new Date(first).getUTCDay(); let t = first + ((3 - w + 7) % 7 + 14) * DAY; while (closed.has(iso(t)) || [0, 6].includes(new Date(t).getUTCDay())) t += DAY; if (iso(t) >= last) out.push(iso(t)); }
  return out.slice(0, months);
}
// 上市櫃公司公布營收與財報的法定期限（一般行業）
export function dueDays(last, months = 5) {
  const out = [], y0 = +last.slice(0, 4), m0 = +last.slice(5, 7) - 1, Q = { 3: [31, '去年第四季與全年財報'], 5: [15, '第一季財報'], 8: [14, '第二季財報'], 11: [14, '第三季財報'] };
  for (let k = 0; k <= months; k++) { const y = y0 + Math.floor((m0 + k) / 12), m = (m0 + k) % 12 + 1, p = `${y}-${String(m).padStart(2, '0')}-`; out.push([p + '10', `${m === 1 ? 12 : m - 1} 月營收公布期限，遇到假日通常順延`]); if (Q[m]) out.push([p + Q[m][0], `${Q[m][1]}公布期限，金融業較晚`]); }
  return out.filter(x => x[0] >= last);
}

// 法說會公告的長句子只留主辦的券商，例如「兆豐證券主辦」
const host = t => { const m = /(?:由|參加|受邀|應)(?!由|邀|參加)([\u4e00-\u9fffA-Za-z]{2,6}?(?:證券|投顧|金控|銀行))/.exec(t || ''); return m ? `${m[1]}主辦` : /線上/.test(t || '') ? '線上' : ''; };
export function calendar({ last, raw, name, span = 150 }) {
  const end = iso(Date.parse(last + 'T00:00:00Z') + span * DAY), ev = [], put = (d, k, id, t, to = null) => { if (d && d >= last && d <= end) ev.push([d, k, id, t, ...(to ? [to] : [])]); };
  // 轉板時公司清單和行情可能不同步。任一方已列上市就不套上櫃明細，沒有行情仍可查停牌股。
  const listed = new Set((raw.list || []).filter(r => r?.market === '上市').map(r => r.id));
  const allowOTC = id => !listed.has(id) && raw.quotes?.[id]?.mk !== '上市';
  // 官方休市表在年底就換成明年的，今年剩下的休市日用交易日曆補：最後交易日到下一個交易日之間的平日就是休市
  const off = (raw.holidays || []).filter(h => h[2]).map(h => [...h]); if (raw.nextOpen) for (let t = Date.parse(last + 'T00:00:00Z') + DAY; iso(t) < raw.nextOpen; t += DAY) { const d = iso(t); if (![0, 6].includes(new Date(t).getUTCDay()) && !off.some(h => h[0] === d)) off.push([d, d.slice(5) === '12-25' ? '行憲紀念日' : '市場休市', 1]); }
  const closed = new Set(off.map(h => h[0]));
  for (const [id, l] of Object.entries(raw.exdiv || {})) for (const e of l) if (e.date > last) put(e.date, 'ex', id, [e.pending ? '現金股利尚未公告' : e.cash ? `現金 ${+e.cash.toFixed(4)} 元` : '', e.stock ? '配股' : '', e.sub ? `現金增資${e.price ? `，每股 ${+e.price.toFixed(2)} 元` : ''}` : ''].filter(Boolean).join('、') || '除權息');
  for (const [id, d, kind, elect] of raw.meetings || []) put(d, 'meet', id, `股東${kind || '會'}${elect ? '，改選董監事' : ''}`);
  for (const [id, d, time, title] of raw.conf || []) put(d, 'conf', id, [time, host(title)].filter(Boolean).join('　') || '時間看公告');
  for (const [id, a, b, why, asOf] of haltRows(raw.halts)) if (b >= last && (!asOf || allowOTC(id))) put(a < last ? last : a, 'halt', id, `${md(a)}～${md(b)} 停止融券${why ? `（${why}）` : ''}`, b);
  // 同檔同一天只建一個行事曆事件，避免手機匯出重複。公告與交易條件另保留每段明細。
  const trading = {};
  for (const [id, rows] of Object.entries(raw.flags || {})) {
    const info = rows.find(f => f.k === 'trading'), dates = new Set();
    if (info && allowOTC(id) && validNotice(info)) {
      trading[id] = { mode: info.mode, periods: info.periods };
      for (const p of info.periods) dates.add(p.to);
      for (const d of dates) {
        const minutes = new Set(info.periods.filter(p => p.to === d).map(p => p.min)), [gap] = minutes;
        const interval = minutes.size === 1 && gap ? `，期間約每 ${gap} 分鐘撮合一次` : '';
        put(d, 'punish', id, '處置公告預定迄日，可能順延' + interval);
      }
    }
    // 舊快取只有單筆摘要，沒有明細仍可顯示。
    for (const f of rows) if (f.k === 'punish' && f.to >= last && !dates.has(f.to)) put(f.to, 'punish', id, `處置最後一天${f.min ? `，期間約每 ${f.min} 分鐘才成交一次` : ''}`);
  }
  for (const d of settleDays(last, closed)) put(d, 'settle', null, '台指期、選擇權月結算，尾盤容易震盪');
  for (const [d, t] of dueDays(last)) put(d, 'due', null, t);
  // 連續放假合併成一列
  const hol = off.filter(h => h[0] >= last).sort((a, b) => a[0] < b[0] ? -1 : 1); for (let i = 0; i < hol.length;) { let j = i; while (j + 1 < hol.length && Date.parse(hol[j + 1][0]) - Date.parse(hol[j][0]) <= DAY) j++; put(hol[i][0], 'hol', null, `${hol[Math.min(j, i + 2)][1]}${j > i ? `，休市到 ${md(hol[j][0])}` : '，休市一天'}`, j > i ? hol[j][0] : null); i = j + 1; }
  ev.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : Object.keys(KINDS).indexOf(a[1]) - Object.keys(KINDS).indexOf(b[1]));
  const ids = new Set([...ev.map(e => e[2]).filter(Boolean), ...Object.keys(trading)]);
  return { kinds: KINDS, names: Object.fromEntries([...ids].map(id => [id, name(id)])), events: ev, ...(Object.keys(trading).length && { trading }) };
}
