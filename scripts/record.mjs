// 每月一次，把資料檢查的結果記進「資料檢查紀錄.md」，由 update.yml 執行。這個月記過就不再記；有不合格的那次更新走不到這裡，不會記。
// 專案是公開的，只記幾項、幾檔和要留意的地方，不放行情，也不碰使用者的紀錄。
// 用法：node scripts/record.mjs（這個月還沒記的話，交出要記的內容）；RECORD=內容 node scripts/record.mjs --save（寫進檔案）
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FILE = '資料檢查紀錄.md', HEAD = '# 資料檢查紀錄\n\n每個月第一次更新成功時，自動記一段：檢查了幾項、收了幾檔、哪些要留意。最新的在最上面，不用自己改。\n';
const n = v => Number(v).toLocaleString('en-US'), one = s => String(s ?? '').replace(/[\s<>]+/g, ' ').trim(), cut = s => [...s].length > 120 ? [...s].slice(0, 120).join('') + '…' : s;
// M、S、H：web/data 的 market、stocks、health。沒有的數字就不寫，不猜
export function entry({ M, S, H, ver }) {
  if (!M || !S || !H || M.demo) return null; const t = new Date(Date.parse(H.at) + 8 * 36e5).toISOString(), col = S.cols.indexOf('ind'), etf = S.rows.filter(r => r[col] === 'ETF').length, [done, all] = M.official?.all || [];
  return { month: t.slice(0, 7), text: [`${t.slice(0, 16).replaceAll('-', '/').replace('T', ' ')} 檢查，版本 ${ver}，資料日 ${M.asOf}。`, '', `- 檢查 ${H.n} 項，沒有不合格，${H.warn.length ? `${H.warn.length} 項要留意` : '也沒有要留意的'}。`, `- 個股 ${n(S.rows.length - etf)} 檔、ETF ${n(etf)} 檔。${all ? `十年股價換成官方資料的 ${n(done)}／${n(all)} 檔。` : ''}`, ...H.warn.map(([a, b]) => `- 要留意：${cut(one(a) + (b ? `（${one(b)}）` : ''))}`)].join('\n') };
}
const title = m => `## ${m.slice(0, 4)} 年 ${+m.slice(5)} 月`;
export const has = (old, month) => old.split('\n').includes(title(month));
// 加在最上面。這個月已經有了就回傳 null
export function add(old, { month, text }) { if (!/^\d{4}-\d\d$/.test(month) || !text) throw new Error('紀錄的格式不對'); if (has(old, month)) return null; const at = old.indexOf('\n## '), top = at < 0 ? old.trimEnd() : old.slice(0, at).trimEnd(); return `${top}\n\n${title(month)}\n\n${text.trim()}\n${at < 0 ? '' : old.slice(at)}`; }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const old = existsSync(FILE) ? readFileSync(FILE, 'utf8') : HEAD, read = f => { try { return JSON.parse(readFileSync(`${process.env.OUT_DIR || 'web/data'}/${f}.json`, 'utf8')); } catch { return null; } };
  if (process.argv.includes('--save')) { const s = add(old, JSON.parse(process.env.RECORD)); if (s) writeFileSync(FILE, s); console.log(s ? '寫好了' : '這個月已經記過'); }
  else { const e = entry({ M: read('market'), S: read('stocks'), H: read('health'), ver: JSON.parse(readFileSync('package.json', 'utf8')).version }), go = e && !has(old, e.month); console.log(e ? `${title(e.month)}\n\n${e.text}\n\n${go ? '這個月還沒記，會存進專案' : '這個月已經記過'}` : '沒有真實資料，不記'); if (go && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `out=${JSON.stringify(e)}\n`); }
}
