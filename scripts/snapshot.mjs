// 把目前的網頁和資料打包成檔案數很少的靜態快照（dist/），方便放到有檔案數限制的地方。
// 只收優先整理的股票、各產業的代表股、一天成交 3,000 萬元以上的、全部 ETF、族群、指數和美股。用法：先 npm run data，再 npm run snapshot
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { FIELDS } from '../web/core/screen.js';
import { INDEX } from '../web/core/indices.js';
const OUT = 'dist', K = { s: 48, k: 120 }, SKIP = new Set(['data', 'sw.js', 'manifest.webmanifest']), json = async f => JSON.parse(await readFile(f, 'utf8'));
const packOf = (id, k) => [...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % k; // 和 web/util.js 相同
await rm(OUT, { recursive: true, force: true }); await mkdir(`${OUT}/data`, { recursive: true });
for (const f of await readdir('web')) if (!SKIP.has(f) && !f.startsWith('data')) await cp(`web/${f}`, `${OUT}/${f}`, { recursive: true });
const [stocks, market] = [await json('web/data/stocks.json'), await json('web/data/market.json')], at = c => stocks.cols.indexOf(c), lab = await json('web/data/lab.json');
// 排行只列成交 3,000 萬元以上的，策略教室會畫出真實例子和今天符合的股票，所以這些都要有 K 線
const keep = new Set([...stocks.rows.filter(r => r[at('core')] || r[at('ind')] === 'ETF' || r[at('amt')] >= 0.3).map(r => r[at('id')]), ...market.industries.flatMap(i => i.top.map(t => t.id)), ...lab.rules.flatMap(r => [...r.eg.filter(Boolean).map(e => e.id), ...r.now]), ...lab.pats.flatMap(p => p.now)]);
stocks.rows = stocks.rows.filter(r => keep.has(r[at('id')])); await writeFile(`${OUT}/data/stocks.json`, JSON.stringify(stocks)); for (const f of ['market', 'themes', 'us', 'check', 'cal', 'lab', 'news', 'etf']) await cp(`web/data/${f}.json`, `${OUT}/data/${f}.json`);
let files = 0; for (const [d, n] of Object.entries(K)) { const packs = Array.from({ length: n }, () => []); for (const f of await readdir(`web/data/${d}`)) { const id = f.slice(0, -5); if (keep.has(id) || /^(IX|US|T)_/.test(id)) packs[packOf(id, n)].push(`${JSON.stringify(id)}:${await readFile(`web/data/${d}/${f}`, 'utf8')}`); } for (const [i, p] of packs.entries()) { await writeFile(`${OUT}/data/${d}-${i}.json`, `{${p.join(',\n')}}`); files++; } }
// 快照放在別的網站裡：安全設定由對方提供，也不支援安裝與離線
const html = await readFile('web/index.html', 'utf8'), about = `DDstock：台股為主、美股為輔的看盤、選股、持股紀錄與風控頁面，宗旨是「不一定賺很多，但風險控制一定做好」。封面有紅綠燈、持股上限、大盤看板、大跌與轉強徵兆、各天期機率；另有自選清單、${INDEX.length} 個指數與 ${stocks.rows.length} 檔個股的日週月 K 線、${(await json('web/data/themes.json')).themes.length} 個族群輪動、${Object.values(FIELDS).flat().length} 種條件選股、排行、ETF 專區、個股比較、${lab.rules.length} 種 K 線策略的歷史成績、看圖練習、持股損益與健檢、績效對照 0050、每日新聞、行事曆、美股、名詞解釋。資料日 ${market.asOf}。`; await writeFile(`${OUT}/index.html`, html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, '').replace(/<link rel="manifest"[^>]*>\n/, '').replace('</title>', `</title>\n<meta name="claude:search" content="${about}">\n<meta name="dd-pack" content="${Object.entries(K).map(([k, v]) => `${k}:${v}`).join(',')}">`));
console.log(`快照完成：${OUT}/，個股 ${keep.size} 檔，合併成 ${files} 包，資料日 ${market.asOf}`);
