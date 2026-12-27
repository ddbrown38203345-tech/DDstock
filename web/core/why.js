// 法人買賣的那幾檔，同一段時間還發生了什麼。只列查得到的事實，不推測原因。純函式
const near = (a, b) => (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5, md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, by = { f: ['外資', '投信'], t: ['投信', '外資'] };
// r：總表的一列。k：'f' 外資、't' 投信。group：這檔所屬的族群 { name, rows }。last：資料日
export function facts(r, k, { group = null, last = '', chg = null } = {}) {
  const o = [], [me, other] = by[k], x = k === 'f' ? 't' : 'f', v = r[k + '1'], s = Math.sign(v), run = r[k + 's'], word = s > 0 ? '買' : '賣';
  if (run != null && Math.sign(run) === s && Math.abs(run) >= 3) o.push(`${me}連${word} ${Math.abs(run)} 天`);
  if (r[x + '1'] && Math.abs(r[x + '1']) >= 0.3) o.push(Math.sign(r[x + '1']) === s ? `${other}也${word}超` : `${other}反過來${s > 0 ? '賣' : '買'}超`);
  if (group) { const L = group.rows.filter(z => z.id !== r.id && z[k + '1']); if (L.length >= 3) { const same = L.filter(z => Math.sign(z[k + '1']) === s).length; if (same / L.length >= 0.7) o.push(`同族群「${group.name}」另外 ${L.length} 檔有 ${same} 檔也${word}超，像是整個族群一起動`); else if (same / L.length <= 0.3) o.push(`同族群「${group.name}」多半沒有跟著${word}，是這一檔自己的事`); } }
  if (r.ex?.[0] && near(last, r.ex[0]) <= 14) o.push(`${md(r.ex[0])} 除權息，法人常在前後調整部位`);
  if (r.ry != null && (r.ry >= 20 || r.ry <= -15)) o.push(`最近公布的月營收比去年同月${r.ry > 0 ? '多' : '少'} ${Math.abs(r.ry).toFixed(0)}%`);
  if (r.hiD >= 60) o.push(`股價是 ${r.hiD >= 240 ? '一年多' : `${r.hiD} 個交易日`}來最高`); else if (r.loD >= 60) o.push(`股價是 ${r.loD >= 240 ? '一年多' : `${r.loD} 個交易日`}來最低`);
  if (r.vr >= 2) o.push(`成交量是平常的 ${r.vr.toFixed(1)} 倍`);
  if (r.m5 != null && Math.abs(r.m5) >= 5) o.push(`融資 5 天${r.m5 > 0 ? '增加' : '減少'} ${Math.abs(r.m5).toFixed(0)}%`);
  if (chg != null && Math.abs(chg) >= 1.5 && Math.sign(chg) === s) o.push(`大盤當天${chg > 0 ? '漲' : '跌'} ${Math.abs(chg).toFixed(1)}%，整個市場都在${word}`);
  return o;
}
// 錢往哪一群：把個股的買賣超加起來。key 是 '1' 今天或 '5' 近五天
export function flowBy(rows, keyOf, key) {
  const G = {}; for (const r of rows) { if (r.ind === 'ETF') continue; const f = r['f' + key], t = r['t' + key]; if (f == null && t == null) continue; const v = (f || 0) + (t || 0); for (const g of keyOf(r)) { const z = G[g] ??= { g, v: 0, n: 0, buy: 0, L: [] }; z.v += v; z.n++; if (v > 0) z.buy++; z.L.push([r, v]); } }
  return Object.values(G).map(z => ({ ...z, L: z.L.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).filter(x => Math.sign(x[1]) === Math.sign(z.v)).slice(0, 3) })).sort((a, b) => b.v - a.v);
}
