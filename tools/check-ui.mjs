// 把每一頁打開檢查一次：程式錯誤、卡在讀取、左右超出、怪字、字疊在一起或被切掉、字和底色不夠清楚。改過畫面都要跑
// 用法：npm run ui                            小手機、一般手機、平板、電腦各看一次
//       npm run ui -- 390:l:easy home s-2330  只看某種版面和某幾頁。版面＝寬:字級(s m l xl xx):模式(pro easy):背景(dark light):漲跌色(tw us cb)，後面的可以省略
//       npm run ui -- colors                  六種配色都看一次。改顏色或背景時用
// 有問題就列出來，並以錯誤結束。先要有資料：npm run demo（示意資料）或 npm run data（真實資料）
import { PAGES, isLayout, layout, start } from './browser.mjs';

const args = process.argv.slice(2), COLORS = ['dark', 'light'].flatMap(t => ['tw', 'us', 'cb'].map(c => `1280:m:pro:${t}:${c}`)), picked = args.filter(isLayout), pages = args.filter(a => a !== 'colors' && !isLayout(a));
const layouts = (args.includes('colors') ? COLORS : picked.length ? picked : ['360:xl:easy:light', '390', '768:l:pro:light:cb', '1280:m:pro:dark:us']).map(layout), list = pages.length ? pages : PAGES;

// ── 以下三個函式在網頁裡執行 ──
// 左右超出、讀不到、怪字、簡易版收了東西卻沒說
const basic = easy => {
  const V = document.querySelector('#view'), text = V.innerText, over = document.documentElement.scrollWidth - document.documentElement.clientWidth, odd = /.{0,12}(undefined|NaN|\[object|null 元|Infinity).{0,12}/.exec(text), shown = s => [...V.querySelectorAll(s)];
  return [over > 0 && `左右超出 ${over}px`, /這一頁讀不到/.test(text) && '這一頁讀不到', odd && `怪字「${odd[0]}」`, easy && shown('.pro').some(e => e.parentElement.offsetParent && !e.closest('.lst')) && !shown('.easy').some(e => e.offsetParent) && '簡易版收了東西沒有說明'].filter(Boolean);
};
// 相鄰的格子或並排的元素，文字露出來的範圍有沒有重疊；被不能捲的框切掉一半的字（用「…」收尾的不算）
const clash = () => {
  const out = new Set(), say = e => (e.innerText || '').replace(/\s+/g, ' ').slice(0, 28), folded = e => { for (let d = e.closest('details'); d; d = d.parentElement.closest('details')) if (!d.open && !d.querySelector(':scope>summary')?.contains(e)) return true; return false; };
  const box = e => {
    const g = document.createRange(), t = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode, p = n.parentElement; if (!n.data.trim() || !p.offsetParent || p.closest('.sr') || folded(p) || getComputedStyle(p).visibility === 'hidden') continue;
      const frames = []; for (let x = p; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (s.overflowX !== 'visible') frames.push([x.getBoundingClientRect(), /hidden|clip/.test(s.overflowX) && s.textOverflow !== 'ellipsis']); }
      g.selectNodeContents(n); for (const q of g.getClientRects()) { let { left, right, top, bottom } = q, cut = false; for (const [f, hard] of frames) { const l = Math.max(left, f.left), r = Math.min(right, f.right); cut ||= hard && r - l < right - left - 2; left = l; right = r; top = Math.max(top, f.top); bottom = Math.min(bottom, f.bottom); } if (bottom - top > 1 && (cut || right - left > 1)) t.push({ left, right, top, bottom, cut, n }); }
    } return t;
  };
  const pair = (a, b, t) => { const see = x => box(x).filter(q => q.right - q.left > 1), A = see(a), B = see(b); if (A.some(p => B.some(q => p.right - q.left > 1.5 && q.right - p.left > 1.5 && p.bottom - q.top > 4 && q.bottom - p.top > 4))) out.add(`${t}疊在一起：「${say(a)}」和「${say(b)}」`); }, next = (l, t) => { for (let i = 0; i + 1 < l.length; i++) pair(l[i], l[i + 1], t); };
  for (const tr of document.querySelectorAll('tr')) if (tr.offsetParent) next([...tr.cells].filter(x => x.offsetParent), '表格');
  // 表格比卡片裡的空間寬：這台剛好沒被切到，換一支字比較寬的手機就會
  for (const t of document.querySelectorAll('#view table')) { const f = t.parentElement; if (!t.offsetParent || getComputedStyle(f).overflowX !== 'visible') continue; const c = getComputedStyle(f), over = t.getBoundingClientRect().right - f.getBoundingClientRect().right + parseFloat(c.paddingRight); if (over > 1.5) out.add(`表格比卡片寬 ${Math.round(over)}px：「${say(t)}」`); }
  for (const e of document.querySelectorAll('#view *')) if (e.offsetParent && !e.closest('svg,table,canvas') && e.children.length <= 40 && /flex|grid/.test(getComputedStyle(e).display)) next([...e.children].filter(x => x.offsetParent && getComputedStyle(x).position !== 'absolute'), '並排');
  for (const q of box(document.querySelector('#view'))) if (q.cut && !q.n.parentElement.closest('svg')) out.add(`字被切掉：「${say(q.n.parentElement)}」`);
  for (const e of document.querySelectorAll('#view :is(b,small,span,button,a,td,h1,h2,h3)')) { const f = e.offsetParent && !e.closest('svg,.slide,.scroll') && e.closest('.card,.kpis>div,.board>a,.fc'), z = f && f.getBoundingClientRect().right + 1; if (f && box(e).some(x => x.right > z)) out.add(`字超出框：「${say(e)}」`); }
  return [...out].slice(0, 8);
};
// 每一段字和它底色的對比：一般字至少 4.5，大字至少 3。會把收起來的都打開，所以最後才做
const contrast = () => {
  const rgb = c => { const m = c.match(/-?[\d.]+(?:e-?\d+)?/g), k = /^color\(srgb/.test(c) ? 255 : 1; return m ? [m[0] * k, m[1] * k, m[2] * k, m[3] == null ? 1 : +m[3]] : [0, 0, 0, 0]; }, over = (a, z) => [0, 1, 2].map(i => a[i] * a[3] + z[i] * (1 - a[3])).concat(1);
  const lum = c => { const [r, g, b] = c.map(x => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, ratio = (a, z) => { const x = lum(a), y = lum(z); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const back = e => { const stack = []; for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c[3] > 0) stack.push(c); if (c[3] >= 1) break; } return stack.reduceRight((z, c) => over(c, z), [255, 255, 255, 1]); }, name = e => e ? e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().replace(/\s+/g, '.') : '') : '', out = new Map();
  document.querySelectorAll('details').forEach(d => { d.open = true; }); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const s = w.currentNode.data.trim(), e = w.currentNode.parentElement; if (!s || !e || /^(SCRIPT|STYLE|TITLE|OPTION|NOSCRIPT)$/.test(e.tagName) || e.closest('[hidden],[disabled],[aria-disabled=true],template')) continue; const g = document.createRange(); g.selectNodeContents(w.currentNode); const q = g.getBoundingClientRect(), cs = getComputedStyle(e); if (!q.width || !q.height || cs.visibility !== 'visible') continue;
    let o = 1; for (let x = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; if (o < 0.05) continue; const svg = e.closest('svg'), z = back(svg || e), c = rgb(svg ? cs.fill : cs.color); c[3] *= o; const r = ratio(over(c, z), z), px = parseFloat(cs.fontSize);
    if (r < (px >= 24 || px >= 18.6 && +cs.fontWeight >= 700 ? 3 : 4.5)) out.set(`${name(e)} < ${name(e.parentElement)}`, `字不夠清楚（${r.toFixed(1)}）：「${s.slice(0, 20)}」 ${name(e)} < ${name(e.parentElement)}`);
  }
  return [...out.values()].slice(0, 8);
};

const t0 = Date.now(), { open, watch, visit, stop } = await start(), found = new Map(); let seen = 0;
await Promise.all(layouts.map(async L => {
  const c = await open(L), queue = [...list];
  // 一種版面開兩個分頁輪流看，比較快
  await Promise.all([0, 1].map(async () => { const p = await c.newPage(), err = watch(p); for (let h; (h = queue.shift());) { err.length = 0; const stuck = await visit(p, h); let bad; try { bad = [...await p.evaluate(basic, L.look.mode === 'easy'), ...await p.evaluate(clash), ...await p.evaluate(contrast)]; } catch (e) { bad = ['檢查中斷 ' + e.message.slice(0, 120)]; } seen++; for (const x of [stuck && '卡在讀取', ...err, ...bad].filter(Boolean)) found.set(x, [...found.get(x) || [], `${L.s} #${h}`]); } }));
  await c.close();
}));
await stop(); for (const [x, at] of found) console.log(`✘ ${x}\n    ${at.slice(0, 4).join('、')}${at.length > 4 ? ` 等 ${at.length} 處` : ''}`);
console.log(`${layouts.map(L => L.s).join('、')}：看了 ${seen} 頁次，${found.size ? `有 ${found.size} 種問題` : '沒有問題'}（${Math.round((Date.now() - t0) / 1000)} 秒）`); process.exit(found.size ? 1 : 0);
