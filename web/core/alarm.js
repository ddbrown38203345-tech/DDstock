// 提醒的判斷與說法。網頁和每天自動推播的程式共用，所以是純函式。
// 提醒：{ id 代號, op 種類, p 數值, at 設定時看到的是哪一天的收盤, s 設定當天（比 at 晚才記） }；r 是總表的一列（c 收盤、chg 漲跌 %、vr 量比、d20 d60 d240 離均線 %）
const MA = { 20: '月線', 60: '季線', 240: '年線' }, n = v => (+v).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const OPS = {
  up: { name: '股價漲到', unit: '元', hit: (r, p) => r.c != null && r.c >= p, say: p => `漲到 ${n(p)}`, now: r => `收盤 ${n(r.c)}` },
  dn: { name: '股價跌到', unit: '元', hit: (r, p) => r.c != null && r.c <= p, say: p => `跌到 ${n(p)}`, now: r => `收盤 ${n(r.c)}` },
  pu: { name: '單日漲幅達到', unit: '%', v: 5, hit: (r, p) => r.chg != null && r.chg >= p, say: p => `單日漲 ${n(p)}% 以上`, now: r => `當天漲 ${n(r.chg)}%` },
  pd: { name: '單日跌幅達到', unit: '%', v: 5, hit: (r, p) => r.chg != null && r.chg <= -p, say: p => `單日跌 ${n(p)}% 以上`, now: r => `當天跌 ${n(-r.chg)}%` },
  vol: { name: '爆量：成交量是平常的', unit: '倍', v: 2, hit: (r, p) => r.vr != null && r.vr >= p, say: p => `成交量達平常 ${n(p)} 倍`, now: r => `當天的量是平常 ${n(r.vr)} 倍` },
  ma: { name: '收盤跌破均線', unit: '日', v: 60, hit: (r, p) => r['d' + p] != null && r['d' + p] < 0, say: p => `跌破${MA[p]}`, now: (r, p) => `收盤低於${MA[p]} ${n(-r['d' + p])}%` },
};
export const hit = (a, r) => !!(r && Object.hasOwn(OPS, a.op) && OPS[a.op].hit(r, a.p));
export const say = a => OPS[a.op]?.say(a.p) || '';
export const now = (a, r) => OPS[a.op]?.now(r, a.p) || '';
// 設好價位之後股票才分割或減資：換算成現在的股數，不然會誤報跌破停損，或該提醒的不提醒。at：設定日；r.sp：[[日期, 價格變成幾倍], …]；r.c：現價。
// 停止交易那幾天設的，分不出填的是舊價還是新價，就看哪個比較接近現價
export function refit(p, at, r, today = new Date(Date.now() + 288e5).toISOString().slice(0, 10)) {
  const ev = at ? (r?.sp || []).filter(e => e[0] > at && e[0] <= today) : [], k = ev.reduce((x, e) => x * e[1], 1), far = v => Math.abs(Math.log(v / r.c)); if (!(p > 0) || Math.abs(k - 1) < 1e-6) return p;
  return ev.every(e => Date.parse(e[0]) - Date.parse(at) <= 12 * 864e5) && r.c > 0 && far(p) < far(p * k) ? p : Math.round(p * k * 100) / 100;
}
// 個股計畫的停損和目標。修改時間記成分割那天：使用者之後在別台改的才算比較新，不會被自動換算蓋掉
export function refitMemo(m, r, today = new Date(Date.now() + 288e5).toISOString().slice(0, 10)) {
  const at = m.u ? new Date(m.u + 288e5).toISOString().slice(0, 10) : '', stop = refit(m.stop, at, r, today), target = refit(m.target, at, r, today);
  return stop === m.stop && target === m.target ? m : { ...m, stop, target, u: Date.parse(r.sp.filter(e => e[0] <= today).at(-1)[0] + 'T00:00:00+08:00') };
}
export const isPrice = a => a.op === 'up' || a.op === 'dn';
// 盤中有沒有碰到。q：{ c 現價, h 今天最高, l 今天最低, pv 參考價 }。今天碰過就算，回傳碰到的那個價格；今天才設的只看現在，不算設定之前的高低點。
// 均線和爆量要等收盤才算得準，盤中不判斷
export function touched(a, q, today) {
  if (!['up', 'dn', 'pu', 'pd'].includes(a.op) || !(q?.c > 0)) return null; const up = a.op === 'up' || a.op === 'pu', v = (a.s || a.at) === today ? q.c : up ? Math.max(q.h ?? q.c, q.c) : Math.min(q.l ?? q.c, q.c);
  return OPS[a.op].hit({ c: v, chg: q.pv > 0 ? Math.round((v / q.pv - 1) * 1e4) / 100 : null }, a.p) ? v : null;
}
// 還差多少（只有價位型算得出來）
export const gap = (a, r) => ['up', 'dn'].includes(a.op) && r?.c ? `還差 ${Math.abs((a.p / r.c - 1) * 100).toFixed(1)}%` : '還沒發生';
export const clean = (a, ID, day) => ID.test(a?.id || '') && Object.hasOwn(OPS, a.op) && Number.isFinite(+a.p) && +a.p > 0 && (a.op !== 'ma' || MA[+a.p]) ? { id: a.id, op: a.op, p: +a.p, at: day(a.at) ? a.at : '', ...(day(a.s) && day(a.at) && a.s > a.at ? { s: a.s } : {}) } : null;
