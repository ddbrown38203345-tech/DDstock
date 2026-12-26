// 截圖：把某幾頁存成圖片。改過畫面一定要自己看過，程式檢查不出來「好不好讀」。存到 shots/（不進版本控制）
// 用法：npm run look -- 390 home s-2330/k          手機寬度，兩頁。頁名就是網址 # 後面的字
//       npm run look -- 1280:m:easy:light hold     版面的寫法和 npm run ui 相同
// 可加：--top 只截第一個畫面（預設整頁，太長會切成好幾欄並排）　--tag=名稱 加在檔名後面
//       --do=檔案.mjs 截圖前先操作，內容是 export default async (page, 頁名) => { await page.click('…'); }
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isLayout, layout, start } from './browser.mjs';

const args = process.argv.slice(2), opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; })), rest = args.filter(a => !a.startsWith('--')), layouts = rest.filter(isLayout), pages = rest.filter(a => !isLayout(a)), COL = 1100;
if (!layouts.length || !pages.length) { console.log('用法：npm run look -- 390 home s-2330/k'); process.exit(1); }
const act = opt.do ? (await import(pathToFileURL(resolve(opt.do)))).default : null, { open, watch, visit, stop } = await start(); mkdirSync('shots', { recursive: true });
await Promise.all(layouts.map(layout).flatMap(L => pages.map(async h => {
  const c = await open(L, { h: L.w < 700 ? 844 : 900 }), p = await c.newPage(), err = watch(p); if (await visit(p, h)) err.push('卡在讀取'); if (act) try { await act(p, h); } catch (e) { err.push('操作失敗 ' + e.message.slice(0, 300)); }
  const f = `shots/${`${L.s}-${h}${opt.tag ? '-' + opt.tag : ''}`.replace(/[^\w.-]+/g, '_')}.png`; if (opt.top) await p.screenshot({ path: f });
  else {
    // 底部選單會蓋住內容，整頁截圖前先讓它不要固定
    await p.addStyleTag({ content: '#tabs,#top{position:static!important}' }); await p.waitForTimeout(80); const img = await p.screenshot({ fullPage: true }), all = await p.evaluate(() => document.documentElement.scrollHeight), n = Math.ceil(all / COL);
    if (n < 2) writeFileSync(f, img); else { const q = await c.newPage(); await q.setViewportSize({ width: n * (L.w + 12), height: COL }); await q.setContent(`<body style="margin:0;background:#888;display:flex;gap:12px">${Array.from({ length: n }, (_, i) => `<div style="width:${L.w}px;height:${COL}px;flex:none;background:url(data:image/png;base64,${img.toString('base64')}) 0 -${i * COL}px no-repeat"></div>`).join('')}`); await q.waitForTimeout(200); await q.screenshot({ path: f }); }
  }
  console.log(f, err.length ? '｜' + err.join('；') : ''); await c.close();
})));
await stop(); process.exit(0);
