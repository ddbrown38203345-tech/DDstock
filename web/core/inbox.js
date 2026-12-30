// 訊息中心：自己的持股和自選有什麼變化，一則一則記下來。只用已經有的收盤資料，不猜。純函式，不碰畫面
import { decode } from './span.js';
export const KEEP = 60; // 最多留幾則，舊的先丟
const SAID = { stop: '停止交易', alter: '變更交易（全額交割）', punish: '處置股票', near: '快被列為處置股', notice: '注意股票' }, HARD = ['stop', 'alter', 'punish'];
const WAY = { up: '向上', hot: '漲多了', side: '盤整', dn: '向下' }, same = s => s === 'hot' ? 'up' : s;

// o：{ asOf 資料日, today, light 燈號, rows 總表 { 代號: 列 }, held 持股代號, ids 自選代號, stops { 代號: 停損價 }, hits 到了的提醒 [{ id, text, now }], events 行事曆 [[日期, 種類, 代號, 說明, 到哪天]], kinds 種類的名稱, news 公司公告 [[日期, 時間, 代號, 主旨, 要留意的原因]], last 上次看到的三段趨勢 }
// 回傳 { list 這次的訊息, last 這次的三段趨勢 }。i 是編號，同一件事同一天只會有一則
export function gather({ asOf, today = asOf, light = null, rows = {}, held = [], ids = [], stops = {}, hits = [], events = [], kinds = {}, news = [], last = {}, go = id => '#s-' + id }) {
  const out = [], own = [...new Set([...held, ...ids])].filter(id => rows[id]), H = new Set(held), add = (k, d, lv, t, s, h) => out.push({ i: `${d}|${k}`, d, lv, t, s, h }), now = {}, px = v => +v.toFixed(2), nm = id => rows[id]?.name || id;
  if (light?.since === 1 && light.name) add('light', asOf, light.level < (light.prev ?? light.level) ? 'serious' : 'info', `大盤燈號換成${light.name}`, `${light.act || ''}${light.max == null ? '' : `，股票最多放資金的 ${light.max}%`}。`, '#i-TWII/why');
  for (const id of own) {
    const r = rows[id], d = r.asOf || asOf;
    if (H.has(id) && stops[id] > 0 && r.c > 0 && r.c <= stops[id]) add(`stop|${id}`, d, 'critical', `${r.name}碰到停損`, `收盤 ${px(r.c)}，你設的停損是 ${px(+stops[id])}。照計畫處理，不要把停損往下移。`, `${go(id)}/my`);
    for (const k of (r.w || '').split(' ')) if (Object.hasOwn(SAID, k)) add(`w|${k}|${id}`, d, HARD.includes(k) ? 'critical' : 'serious', `${r.name}被列為${SAID[k]}`, HARD.includes(k) ? '買賣受限制，想賣的時候可能賣不掉。' : '最近漲跌或成交量異常，先不要追。', go(id));
    if (r.cv === -2) add(`cv|${id}`, d, 'serious', `${r.name}被外資和投信大賣`, '近 5 天的賣超占成交量 10% 以上。', `${go(id)}/chip`); else if (r.cv === 2) add(`cv|${id}`, d, 'info', `${r.name}被外資和投信大買`, '近 5 天的買超占成交量 10% 以上。', `${go(id)}/chip`);
    // 短中長期和上次看到的比，方向變了才說。「漲多了」還是向上，不算變
    if (r.hz?.trim()) { now[id] = r.hz; const was = last[id]; if (was && was !== r.hz) { const A = decode(was), ch = decode(r.hz).map((x, j) => [x, A[j].state]).filter(([x, a]) => x.state && a && same(x.state) !== same(a)); if (ch.length) add(`hz|${id}`, d, ch.some(([x]) => x.state === 'dn') && H.has(id) ? 'serious' : 'info', `${r.name}趨勢變了`, `${ch.map(([x, a]) => `${x.name}從${WAY[a]}變成${WAY[x.state]}`).join('，')}。`, go(id)); } }
  }
  for (const a of hits) if (rows[a.id]) add(`al|${a.id}|${a.key || a.text}`, rows[a.id].asOf || asOf, 'serious', `${nm(a.id)}到了你設的提醒`, `${a.now}，達到「${a.text}」。`, '#watch/al');
  const S = new Set(own), soon = new Date(Date.parse(today + 'T00:00:00Z') + 2 * 864e5).toISOString().slice(0, 10);
  for (const [d, k, id, t, to] of events) if ((S.has(id) || k === 'hol') && d <= soon && (to || d) >= today) { const w = d === today ? '今天' : d < today ? '進行中' : +new Date(d + 'T00:00:00Z') - +new Date(today + 'T00:00:00Z') === 864e5 ? '明天' : `${+d.slice(5, 7)}/${+d.slice(8)}`; add(`ev|${k}|${id || ''}|${d}`, d < today ? today : d <= today ? d : today, 'info', id ? `${nm(id)}${w === '進行中' ? '' : w}${kinds[k] || ''}` : `${w}休市`, `${t || ''}${w === '進行中' ? '（進行中）' : ''}`, '#cal'); }
  for (const [d, t, id, title, why] of news) if (S.has(id) && d >= asOf) add(`co|${id}|${t}|${title.slice(0, 20)}`, d, why ? 'serious' : 'info', `${nm(id)}公告`, title, `${go(id)}/news`);
  return { list: out, last: now };
}
// 併進之前的：同一則不重複，已讀的還是已讀。新的在前面，同一天的急件在前面
const HEAVY = { critical: 0, serious: 1, info: 2 };
export function merge(old, fresh) {
  const m = new Map((old || []).map(x => [x.i, x])); for (const x of fresh) m.set(x.i, { ...x, ...(m.get(x.i)?.r ? { r: 1 } : {}) });
  return [...m.values()].sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : HEAVY[a.lv] - HEAVY[b.lv] || (a.i < b.i ? -1 : 1)).slice(0, KEEP);
}
export const unread = l => (l || []).filter(x => !x.r).length;
// 存在瀏覽器的格式檢查：只收認得的
export const tidy = v => ({ list: (Array.isArray(v?.list) ? v.list : []).filter(x => typeof x?.i === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && Object.hasOwn(HEAVY, x.lv) && typeof x.t === 'string' && /^#[\w./-]+$/.test(x.h)).slice(0, KEEP), last: v?.last && typeof v.last === 'object' && !Array.isArray(v.last) ? v.last : {} });
