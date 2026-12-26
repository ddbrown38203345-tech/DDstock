// 公司簡介與題材（know/ 裡不會每天變的內容）的規則。純函式，瀏覽器與測試共用
// 一包一包存：代號前兩碼相同的放在同一個檔案
export const packOf = id => `co/${id.slice(0, 2)}`;
export const CYC = { 循環: ['景氣循環股', '獲利大起大落。賺最多的時候本益比最低，看起來便宜常常是陷阱。'], 防禦: ['受景氣影響小', '景氣差的時候比較撐得住，景氣好的時候也漲得比較慢。'], 一般: ['受景氣影響普通', ''] };
// 手上哪些股票做的是同一種生意。rows：[{ id, name, value }]，T：know/tags.json。只看主力生意；成員完全被另一組包住的不重複列
export function kin(rows, T) {
  const has = new Map(rows.map(r => [r.id, r])), out = []; T.rows.forEach((x, t) => { const ids = x.core.filter(id => has.has(id)); if (ids.length > 1) out.push({ t, name: x.n, ids, value: ids.reduce((s, id) => s + (has.get(id).value || 0), 0) }); });
  out.sort((a, b) => b.ids.length - a.ids.length || b.value - a.value || a.t - b.t); return out.filter((x, i) => !out.slice(0, i).some(y => x.ids.every(id => y.ids.includes(id))));
}
// 準備買這一檔：手上已經有哪幾檔做同一種生意
export const same = (id, held, T) => kin([...held.filter(h => h.id !== id), { id, name: '' }], T).filter(k => k.ids.includes(id)).map(k => ({ ...k, ids: k.ids.filter(x => x !== id) }));
// 這一檔沒有整理過題材，就比對不了；手上有台股個股的時候要說出來，不能默默當成沒有重複
export const blind = (id, held, T) => held.some(h => h.id !== id && /^[1-9]/.test(h.id)) && !T.rows.some(x => x.core.includes(id) || x.side.includes(id));
// 一個題材的平均漲跌（每檔權重相同）與通過兩大條件的檔數。by：總表，ok(r)：過不過
export function tagStat(ids, by, ok = () => false) { const l = ids.map(id => by[id]).filter(Boolean), avg = k => { const v = l.map(r => r[k]).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }; return { n: l.length, chg: avg('chg'), r20: avg('r20'), r60: avg('r60'), pass: l.filter(ok).length, up: l.filter(r => r.chg > 0).length }; }
