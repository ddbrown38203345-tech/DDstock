// 當天的走勢（每 5 分鐘一點）和盤中快照。抓資料的程式和網頁共用，不碰畫面
// 走勢：{ d 哪一天, a 開盤是幾分（540＝09:00）, z 收盤是幾分, s 幾分鐘一點, pv 前一天收盤, p: [價格或 null] }
const dp = v => v >= 1000 ? 1 : v >= 20 ? 2 : 4, cut = v => +v.toFixed(dp(v));

// Yahoo 一檔的回應 → { day 走勢, c 現價, h, l, pv, v 量（股）, at 時間 }。沒有成交的回傳 null
export function readSpark(x) {
  const r = x?.response?.[0], m = r?.meta, T = r?.timestamp || [], C = r?.indicators?.quote?.[0]?.close || []; if (!(m?.regularMarketPrice > 0) || !T.length) return null;
  const off = +m.gmtoffset || 0, tw = off === 28800, s = 5, min = t => Math.round(((t + off) % 86400) / 60), a = tw ? 540 : 570, z = tw ? 810 : 960, d = new Date((T[0] + off) * 1e3).toISOString().slice(0, 10), p = [];
  T.forEach((t, i) => { const v = C[i], k = Math.round((min(t) - a) / s); if (v > 0 && k >= 0 && k <= (z - a) / s) { while (p.length < k) p.push(null); p[k] = cut(v); } });
  const pv = m.previousClose ?? m.chartPreviousClose ?? null; if (p.filter(v => v != null).length < 2) return null;
  return { day: { d, a, z, s, pv: pv == null ? null : cut(pv), p }, c: m.regularMarketPrice, h: m.regularMarketDayHigh ?? null, l: m.regularMarketDayLow > 0 ? m.regularMarketDayLow : null, pv, v: m.regularMarketVolume || 0, at: m.regularMarketTime * 1e3 };
}
export const parseDay = j => Object.fromEntries((j?.spark?.result || []).map(x => [String(x.symbol).replace(/\.TWO?$/, ''), readSpark(x)]).filter(x => x[1]));

// 走勢只有在「同一天、最後的價格和官方收盤接近」時才放進網站。來源給錯天、或算到別家公司時就不放。pv 用官方的參考價（除權息當天和前一天收盤不同）
export function fitDay(day, { d, c, pv }) {
  if (!day || day.d !== d || !(c > 0)) return null; const last = day.p.findLast(v => v != null); if (!(Math.abs(last / c - 1) < 0.02)) return null;
  const q = { ...day, p: [...day.p] }; q.p[(day.z - day.a) / day.s] = cut(c); for (let i = 0; i < q.p.length; i++) q.p[i] ??= null; if (pv > 0) q.pv = cut(pv); return q.pv > 0 ? q : null;
}

// 整個市場的快照。存兩份：live 給區塊圖和清單（每檔現價、漲跌、成交金額），tick 給 K 線牆的當日走勢。價格記成和前一點的差，檔案小很多
export function packBoard(q) {
  const live = {}, tick = {}; for (const [id, x] of Object.entries(q)) { live[id] = [cut(x.c), +((x.c / x.pv - 1) * 100).toFixed(2), +(x.v * x.c / 1e8).toFixed(2), cut(x.pv)]; let b = 0; const k = 10 ** dp(x.pv); tick[id] = [cut(x.pv), k, x.day.p.map(v => { if (v == null) return null; const n = Math.round(v * k), o = n - b; b = n; return o; })]; }
  return { live, tick };
}
export function unpackTick(t, { d, a = 540, z = 810, s = 5 }) { if (!t) return null; let b = 0; return { d, a, z, s, pv: t[0], p: t[2].map(v => v == null ? null : (b += v) / t[1]) }; }

// 用快照蓋掉前一天的收盤：價格、漲跌、成交金額換成現在的；沒有報價的不列入。rows 是 stocks.json 的列
export const nowRows = (rows, live) => rows.filter(r => live[r.id]).map(r => { const [c, chg, amt] = live[r.id]; return { ...r, c, chg, amt }; });
// 快照裡的一檔，換成和即時報價同樣的格式。昨收在除權息當天是參考價
export const slowQuote = (id, r, B) => r?.[0] > 0 ? { id, p: r[0], trial: null, ref: r[3] > 0 ? r[3] : r[0] / (1 + r[1] / 100), chg: r[1], at: B.at, day: B.day, slow: true } : null;
// 持股用快照的價格算：現值、今天賺賠。只算台股，沒有報價的不列入
export function holdNow(hold, rows) { let v = 0, day = 0, n = 0; for (const h of hold) { const r = rows?.[h.id]; if (!(r?.[0] > 0 && r[3] > 0)) continue; v += r[0] * h.shares; day += (r[0] - r[3]) * h.shares; n++; } return n ? { v, day, n } : null; }
export const clockOf = ms => new Date(ms + 288e5).toISOString().slice(11, 16);
