// 公司簡介改過之後跑一次（npm run know）：重新整理「每家一句話」和「題材的成員」，並列出還沒有簡介的公司
// 只改 web/know/co/ 和 web/know/us.json 就好，one.json 和 tags.json 的成員由這支程式產生
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url)), read = f => JSON.parse(readFileSync(WEB + f, 'utf8')), save = (f, o, a, b) => writeFileSync(WEB + f, JSON.stringify(o).replaceAll(a, b) + '\n');
const packs = readdirSync(WEB + 'know/co').sort().map(f => read('know/co/' + f)), CO = Object.assign({}, ...packs.map(p => p.rows)), ids = Object.keys(CO).sort(), asOf = packs.map(p => p.asOf).sort().at(-1), T = read('know/tags.json');
const of = (t, main) => ids.filter(id => CO[id].tags?.some(x => x[0] === t && x[1] === main));
save('know/one.json', { asOf, rows: Object.fromEntries(ids.map(id => [id, CO[id].one])) }, '","', '",\n"');
const US = read('know/us.json').rows, usOf = t => Object.keys(US).filter(id => US[id].tags?.some(x => x[0] === t && x[1] === 1)); // 美股只列主力
save('know/tags.json', { asOf, groups: T.groups, rows: T.rows.map((x, t) => ({ ...x, core: of(t, 1), side: of(t, 0), us: usOf(t) })) }, '},{', '},\n{');
console.log(`公司簡介 ${ids.length} 家、題材 ${T.rows.length} 個，已經重新整理`);
// 示意資料只有幾百檔，拿來比對會誤以為很多公司下市了
if (existsSync(WEB + 'data/market.json') && read('data/market.json').demo) console.log('現在是示意資料，不比對哪些公司還沒有簡介。');
else if (existsSync(WEB + 'data/stocks.json')) {
  const S = read('data/stocks.json'), at = Object.fromEntries(S.cols.map((c, i) => [c, i])), now = S.rows.filter(r => r[at.ind] !== 'ETF'), live = new Set(now.map(r => String(r[at.id]))), list = l => l.length ? `${l.length} 檔：${l.slice(0, 30).join('、')}${l.length > 30 ? '…' : ''}` : '沒有';
  console.log('還沒有簡介的：' + list(now.filter(r => !CO[r[at.id]]).map(r => `${r[at.id]} ${r[at.name]}`)) + '\n已經不在市場上的：' + list(ids.filter(id => !live.has(id)).map(id => `${id} ${CO[id].one.slice(0, 12)}`)));
}
