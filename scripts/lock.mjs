// 把網頁和資料打包成上鎖的網站（site/）：資料全部加密，只有拿到專用連結、或用加進來的 Gmail 登入才打得開。另外附一份編出來的示意資料給訪客看，不上鎖。
// 用法：SITE_PASSWORD='至少 12 個字' node scripts/lock.mjs。程式本身是公開的，不加密
import { mkdirSync, writeFileSync } from 'node:fs';
import { appendFile, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bitsOf, makeLock, seal, toB64, toKey, weak, wrap } from '../web/core/lock.js';
import { compose } from '../lib/compose.mjs';
import { TOUR, demo } from '../lib/demo.mjs';

// 鹽由專案名稱決定，每次更新都一樣，記住密碼的裝置才不用重新輸入。手機推播的設定（notify.mjs）也用同一把金鑰
export const saltOf = (repo = 'ddstock') => new Uint8Array(createHash('sha256').update(`ddstock:${repo.toLowerCase()}`).digest()).slice(0, 16);
// 訪客看的示意資料。用程式編的，和真實行情完全無關
export function tour(dir, o = TOUR) { let n = 0; compose(demo(undefined, o), (name, d) => { const f = `${dir}/${name}.json`; mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(d)); n++; }); return n; }
// 「我的入口」公開的那一半（scripts/entry.mjs 產生）。沒有這個檔案就沒有入口
export const entryOf = async (file = 'firebase/entry.json') => { let s; try { s = await readFile(file, 'utf8'); } catch { return ''; } const { pub } = JSON.parse(s); if (!/^[\w-]{43}\.[\w-]{43}$/.test(pub || '')) throw new Error(`${file} 的內容不對`); return pub; };
export async function lock({ from = 'web', to = 'site', password = '', repo = 'ddstock', rounds, entry = '' } = {}) {
  const bad = weak(password); if (bad) throw new Error(`SITE_PASSWORD ${bad}`);
  const salt = saltOf(repo), bits = await bitsOf(password, salt, rounds), key = await toKey(bits);
  await rm(to, { recursive: true, force: true }); await mkdir(to, { recursive: true }); for (const f of await readdir(from)) if (!f.startsWith('data')) await cp(`${from}/${f}`, `${to}/${f}`, { recursive: true });
  const html = await readFile(`${from}/index.html`, 'utf8'); if (!html.includes('</title>')) throw new Error('index.html 沒有標題，不知道鎖頭要放哪裡'); await writeFile(`${to}/index.html`, html.replace('</title>', `</title>\n<meta name="dd-lock" content="${await makeLock(key, salt, rounds)}">${entry && `\n<meta name="dd-entry" content="${await wrap(entry, toB64(bits))}">`}`));
  const files = (await readdir(`${from}/data`, { recursive: true })).filter(f => f.endsWith('.json')).map(f => f.replaceAll('\\', '/')); if (!files.length) throw new Error('沒有資料可以打包，請先執行 npm run data'); for (const d of new Set(files.map(f => dirname(`${to}/data/${f}`)))) await mkdir(d, { recursive: true });
  let size = 0; const one = async f => { const b = await seal(key, await readFile(`${from}/data/${f}`, 'utf8'), f.slice(0, -5)); size += b.length; await writeFile(`${to}/data/${f}`, b); }, queue = [...files]; await Promise.all(Array.from({ length: 16 }, async () => { while (queue.length) await one(queue.pop()); }));
  return { files: files.length, size };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { const r = await lock({ password: process.env.SITE_PASSWORD, repo: process.env.GITHUB_REPOSITORY, entry: await entryOf() }); const n = tour('site/tour'); console.log(`已上鎖：${r.files} 個資料檔，共 ${(r.size / 1e6).toFixed(1)} MB，在 site/。另外有訪客看的示意資料 ${n} 檔`); }
  catch (e) { console.log(`${process.env.GITHUB_ACTIONS ? '::error::' : ''}${e.message}`); if (process.env.GITHUB_STEP_SUMMARY && /^SITE_PASSWORD/.test(e.message)) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### 資料已更新，但網站沒有發布\n\n${e.message}。\n\n到 Settings → Secrets and variables → Actions，把 **SITE_PASSWORD** 換成至少 12 個字、而且有英文字母的密碼，再重新執行一次。\n`); process.exit(1); }
}
