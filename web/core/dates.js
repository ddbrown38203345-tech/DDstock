// 日期相關的小計算：休市日、事件的說法、月曆格子、給手機行事曆用的檔案。純函式，瀏覽器與測試共用。
// 事件：[日期, 種類, 代號或 null, 說明, 最後一天（跨好幾天的才有）]
const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10), ms = d => Date.parse(d + 'T00:00:00Z'), md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
export const WD = '日一二三四五六', wd = d => new Date(ms(d)).getUTCDay();
export const addDays = (d, k) => iso(ms(d) + k * DAY), gap = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
export const dayName = d => `${md(d)}（${WD[wd(d)]}）`;

// 月/日。不是今年、離今天又超過兩個月的，把年份寫出來；剛跨年時，上個月的日子還是只寫月日
export const dayWord = (d, today) => !d ? '' : `${d.slice(0, 4) !== today.slice(0, 4) && Math.abs(gap(today, d.slice(0, 10))) > 60 ? d.slice(0, 4) + '/' : ''}${md(d)}`;

// 休市的每一天。連假在資料裡只有第一天和最後一天，中間的日子要展開
export const restDays = events => { const s = new Set(); for (const [d, k, , , to] of events || []) if (k === 'hol') for (let t = ms(d); t <= ms(to || d); t += DAY) s.add(iso(t)); return s; };
export const isRest = (d, rest) => [0, 6].includes(wd(d)) || rest.has(d);
// 這一天，或之前最近一個有開市的日子
export const lastOpen = (d, rest) => { while (isRest(d, rest)) d = addDays(d, -1); return d; };

// 下次什麼時候開盤。今天就是開盤日、而今天的收盤資料還沒進來時，要說清楚這裡是哪一天的資料（hm：台灣時間 09:30 這種寫法）
export function openWord(asOf, next, today, hm = '') {
  if (!next) return ''; if (today < next) return `下次開盤 ${dayName(next)}`;
  return today > next ? `這裡還是 ${md(asOf)} 的資料` : hm < '09:00' ? '今天 9 點開盤' : hm < '13:30' ? `今天盤中，這裡是 ${md(asOf)} 收盤的資料` : `今天已經收盤，這裡還是 ${md(asOf)} 的資料`;
}

// 還沒結束的事件；事件離今天多久。跨好幾天而且已經開始的寫「進行中」
export const alive = (e, today) => (e[4] || e[0]) >= today;
export function when(e, today) {
  const [d, , , , to] = e, k = gap(today, d);
  if (to && k <= 0 && to >= today) return { date: dayName(d), when: to === today ? '今天是最後一天' : `進行中，到 ${md(to)}`, on: true };
  return { date: dayName(d), when: k === 0 ? '今天' : k === 1 ? '明天' : k > 1 ? `${k} 天後` : `${-k} 天前`, on: false };
}

// 月曆的格子：從 d 那一週的星期日開始，連續 k 週
export const weeks = (d, k = 5) => Array.from({ length: k * 7 }, (_, i) => addDays(d, i - wd(d)));
// 每一天有哪些事件；跨好幾天的（停止融券、連假）每一天都算
export function byDay(events) { const m = {}; for (const e of events) for (let t = ms(e[0]); t <= ms(e[4] || e[0]); t += DAY) (m[iso(t)] ??= []).push(e); return m; }

// ── 手機行事曆檔（.ics，RFC 5545）──
const text = s => String(s ?? '').replace(/[\\;,]/g, c => '\\' + c).replace(/\r?\n/g, '\\n');
// 一行最多 75 個位元組，超過就折到下一行；不能從一個中文字的中間切開
const fold = l => { const out = []; let cur = '', size = 0; for (const c of l) { const p = c.codePointAt(0), b = p < 128 ? 1 : p < 2048 ? 2 : p < 65536 ? 3 : 4; if (size + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0; } cur += c; size += b; } out.push(cur); return out.join('\r\n '); };
// list：[{ uid, d, to, time, title, note }]。有時間的照台灣時間排，沒有的排整天；前一天晚上 8 點提醒
export function toICS(list, { stamp = Date.now(), name = 'DDstock 行事曆' } = {}) {
  const z = t => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, ''), day = d => d.replaceAll('-', '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DDstock//calendar//ZH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${text(name)}`];
  for (const e of list) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(e.time || ''), at = m && ms(e.d) + (+m[1] - 8) * 36e5 + +m[2] * 6e4;
    L.push('BEGIN:VEVENT', `UID:${e.uid}@ddstock`, `DTSTAMP:${z(stamp)}`, ...(m ? [`DTSTART:${z(at)}`, `DTEND:${z(at + 36e5)}`] : [`DTSTART;VALUE=DATE:${day(e.d)}`, `DTEND;VALUE=DATE:${day(addDays(e.to || e.d, 1))}`]), `SUMMARY:${text(e.title)}`, ...(e.note ? [`DESCRIPTION:${text(e.note)}`] : []), 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(e.title)}`, `TRIGGER:-PT${4 + (m ? +m[1] : 0)}H${m && +m[2] ? `${+m[2]}M` : ''}`, 'END:VALARM', 'END:VEVENT');
  }
  return [...L, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
