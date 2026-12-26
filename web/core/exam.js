// 觀念測驗：挑題目、記對錯、算哪一類比較弱。純函式，瀏覽器與測試共用
// 紀錄只有兩串題號：ok 最近一次答對的、miss 最近一次答錯的。題號是題庫（know/quiz.json）裡的順序，新題目只能接在後面
export const LV = { 1: '入門', 2: '進階', 3: '老手' }, ROUND = 10;
// 沒做過的先出，再來是答錯的，最後才是已經會的；同一種裡面隨機
export function pick(rows, s = {}, { lv = 0, g = '', miss = false, n = ROUND, rnd = Math.random } = {}) {
  const ok = new Set(s.ok), no = new Set(s.miss), rank = i => ok.has(i) ? 2 : no.has(i) ? 1 : 0;
  return rows.map((r, i) => ({ ...r, i })).filter(r => (!lv || r.lv === lv) && (!g || r.g === g) && (!miss || no.has(r.i))).map(r => [rank(r.i), rnd(), r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map(x => x[2]);
}
// 選項打亂，免得記成「第一個就是答案」。回傳 [[選項, 對不對], …]
export const mix = (r, rnd = Math.random) => r.a.map((t, k) => [rnd(), t, k === r.ok]).sort((a, b) => a[0] - b[0]).map(x => x.slice(1));
export const mark = (s = {}, i, right) => { const ok = (s.ok || []).filter(x => x !== i), miss = (s.miss || []).filter(x => x !== i); (right ? ok : miss).push(i); return { ok, miss }; };
// 每一類做過幾題、現在會幾題；做過 5 題以上、答對率最低而且不到八成的那一類，建議先補
export function report(rows, s = {}) {
  const ok = new Set((s.ok || []).filter(i => i < rows.length)), no = new Set((s.miss || []).filter(i => i < rows.length)), by = {}; rows.forEach((r, i) => { const b = by[r.g] ??= { g: r.g, n: 0, done: 0, ok: 0 }; b.n++; if (ok.has(i)) { b.ok++; b.done++; } else if (no.has(i)) b.done++; });
  const list = Object.values(by), weak = list.filter(b => b.done >= 5 && b.ok / b.done < 0.8).sort((a, b) => a.ok / a.done - b.ok / b.done)[0] || null; return { n: rows.length, done: ok.size + no.size, ok: ok.size, miss: no.size, list, weak: weak?.g || null };
}
