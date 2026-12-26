// 檢查工具共用：開本機伺服器和看不見的瀏覽器，放進編出來的持股資料。外面的網站一律擋掉，不會用到任何額度
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { server } from '../server.mjs';

const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
export const STATE = JSON.parse(read('state.json')); // 假的自選、持股、計畫和筆記，不是任何人的資料

// 要看的每一頁：app.js 登記過的會自動列入，另外加上要帶代號或分頁的。新增這類頁面時加在這裡
const EXTRA = ['i-TWII', 'i-TWII/why', 'i-TWII/p', 'i-TPEX', 'i-SOX', 'i-VIX', 'i-VIX/ok', 'us/chip', 't-robot', 't-pcb', 'tag-13', 'crash/covid', 'crash/y1990', 'r-harm', 'etf/hi', 'vs/2330,2454,2317', 'r-brk60', 'r-kd', 'paper/2330', 'perf/habit', 'perf/div', 'set/home', 'set/push', 'set/data', 'about/data', 'about/how', 'about/law', 'learn/web', 's-2330', 's-2330/k', 's-2330/chip', 's-2330/fund', 's-2330/news', 's-2330/risk', 's-2330/my', 's-0050', 's-0050/fund', 's-0050/risk', 's-00631L', 's-2882/fund', 's-1101/chip', 's-1103', 's-1435/risk', 's-us-NVDA', 's-us-TSM/k', 's-us-RKLB', 's-us-AXTX', 's-9999'];
export const PAGES = [...[.../const V = \{(.+?)\}, SUB/s.exec(read('../web/app.js'))[1].matchAll(/(\w+): \(\)/g)].map(m => m[1]), ...EXTRA];

// 版面寫成「寬:字級:模式:背景:漲跌色」，後面的可以省略。例如 390、360:xl:easy、1280:m:pro:light:us
export const layout = s => { const [w, size = 'm', mode = 'pro', theme = 'dark', color = 'tw'] = s.split(':'); return { s, w: +w, look: { size, mode, theme, color } }; };
export const isLayout = s => /^\d{3,4}(:(s|m|l|xl|xx)(:(pro|easy)(:(dark|light|auto)(:(tw|us|cb))?)?)?)?$/.test(s);

export async function start() {
  let chromium; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.error('這裡沒有 Playwright。先執行 npm install --no-save playwright，再執行 npx playwright install chromium。'); process.exit(1); }
  const b = await chromium.launch(); await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}/`;
  // DejaVu 比手機的字寬兩成，用它檢查會誤報「字超出框」。看到這句先裝字型，不要去改版面
  { const p = await b.newPage(), wide = await p.evaluate(() => { const c = document.createElement('canvas').getContext('2d'), w = f => { c.font = `600 100px ${f}`; return c.measureText('+11,593,508').width; }; return w('system-ui') === w('"DejaVu Sans", monospace') && w('system-ui') > 680; }); await p.close(); if (wide) console.warn('注意：這台的字型比手機寬很多，「字超出框」可能是誤報。先執行 bash tools/setup.sh'); }
  // 一種版面一個獨立的環境。state 只在第一次打開時放進去，之後在頁面上的操作不會被蓋掉
  const open = async ({ w, look }, { h = 900, state = STATE, scale = 1 } = {}) => {
    const c = await b.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, hasTouch: w < 700, deviceScaleFactor: scale, reducedMotion: 'reduce' /* 按鈕的漸變跑到一半時，量到的顏色不準 */ }); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
    await c.addInitScript(([s, look]) => { if (localStorage['dd.set']) return; for (const [k, v] of Object.entries(s)) localStorage['dd.' + k] = JSON.stringify(v); localStorage['dd.set'] = JSON.stringify({ ...s.set, ...look }); }, [state, look]); return c;
  };
  // 打開一頁，等到沒有「讀取中」。回傳有沒有卡住，和這一頁印出的錯誤
  const watch = p => { const err = []; p.on('pageerror', e => err.push('程式錯誤 ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/net::ERR|Failed to load resource|Access to fetch/.test(m.text())) err.push('主控台 ' + m.text().slice(0, 160)); }); return err; };
  const visit = async (p, hash, wait = 9000) => { await p.goto(`${base}#${hash}`); const stuck = await p.waitForFunction(() => document.querySelector('#view')?.children.length && [...document.querySelectorAll('#view .loading')].every(e => !e.offsetParent), null, { timeout: wait }).then(() => false, () => true); await p.waitForTimeout(300); return stuck; };
  return { base, open, watch, visit, stop: async () => { await b.close(); server.close(); } };
}
