// 區塊圖的分組：把全市場的股票分到產業或族群，每一組放得下幾檔就放幾檔，其餘合成一格「其他」，面積才不會少算。不碰畫面
// rows：stocks.json 展開後的列；by：ind 產業、th 族群；mode：chg 成交金額和漲跌、big 外資加投信買賣超
export const BY = [['ind', '依產業'], ['th', '依族群']], MODE = [['chg', '漲跌'], ['big', '大戶買賣']];
const net = r => r.f1 == null && r.t1 == null ? null : (r.f1 || 0) + (r.t1 || 0);
export const short = t => t.replace(/(工業|事業|業)$/, '').replace(/^電腦及週邊設備$/, '電腦週邊');

export function heatOf(rows, { by = 'ind', mode = 'chg', names = {}, most = 110 } = {}) {
  const S = rows.filter(r => r.ind !== 'ETF' && r.amt > 0).map(r => ({ r, net: net(r), v: mode === 'big' ? Math.abs(net(r) || 0) : r.amt })).filter(x => x.v > 0).sort((a, b) => b.v - a.v), all = S.reduce((s, x) => s + x.v, 0); if (!all) return { groups: [], total: 0, shown: 0 };
  // 一檔可以屬於好幾個族群，只放在第一個，不然錢會重複算；沒有分到族群的放在「其他」
  const G = new Map(), of = r => by === 'th' ? names[(r.th || '').split(' ').find(t => names[t])] || '其他' : r.ind || '其他';
  S.forEach((x, i) => { const k = of(x.r), g = G.get(k) || G.set(k, { name: k, in: [], rest: [] }).get(k); (i < most ? g.in : g.rest).push(x); });
  const L = [...G.values()].map(g => {
    const l = [...g.in, ...g.rest], amt = l.reduce((s, x) => s + x.r.amt, 0), sum = l.reduce((s, x) => s + (x.net || 0), 0), chg = amt ? l.reduce((s, x) => s + (x.r.chg || 0) * x.r.amt, 0) / amt : 0, v = l.reduce((s, x) => s + x.v, 0);
    return { name: g.name, v, amt, net: sum, chg, n: l.length, up: l.filter(x => x.r.chg > 0).length, dn: l.filter(x => x.r.chg < 0).length, in: g.in, rest: g.rest };
  }).sort((a, b) => b.v - a.v);
  // 太小的產業合在一起，圖才不會有一排看不到字的細條
  const big = L.filter((g, i) => i < 3 || g.v / all >= 0.012 && g.in.length), small = L.filter(g => !big.includes(g));
  if (small.length) { const o = big.find(g => g.name === '其他') || (big.push({ name: '其他', v: 0, amt: 0, net: 0, chg: 0, n: 0, up: 0, dn: 0, in: [], rest: [] }), big.at(-1)), w = o.chg * o.amt + small.reduce((s, g) => s + g.chg * g.amt, 0); for (const g of small) { o.in.push(...g.in); o.rest.push(...g.rest); for (const k of ['v', 'amt', 'net', 'n', 'up', 'dn']) o[k] += g[k]; } o.chg = o.amt ? w / o.amt : 0; }
  return { groups: big, total: all, shown: S.length };
}
// 顏色的深淺：漲跌用 %；大戶買賣用買賣超占成交金額的比例，10% 就很重
export const shade = (x, mode) => mode === 'big' ? x.net / Math.max(x.amt ?? x.r?.amt, 0.01) * 100 : x.chg ?? x.r?.chg;
export const FULL = { chg: 5, big: 12 };
