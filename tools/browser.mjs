// 檢查工具共用：開本機伺服器和看不見的瀏覽器，放進編出來的持股資料。外面的網站一律擋掉，不會用到任何額度
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { server } from '../server.mjs';

// 先取走各指令共用的參數，以免當成頁名或截圖資料夾。
const engineAt = process.argv.indexOf('webkit', 2);
export const WEBKIT = engineAt >= 0;
if (WEBKIT) process.argv.splice(engineAt, 1);

const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
export const STATE = JSON.parse(read('state.json')); // 假的自選、持股、計畫和筆記，不是任何人的資料

// 要看的每一頁：app.js 登記過的會自動列入，另外加上要帶代號或分頁的。新增這類頁面時加在這裡
const EXTRA = ['i-TWII', 'i-TWII/why', 'i-TWII/p', 'i-TPEX', 'i-SOX', 'i-VIX', 'i-VIX/ok', 'us/chip', 't-robot', 't-pcb', 'tag-13', 'crash/covid', 'crash/y1990', 'r-harm', 'etf/hi', 'vs/2330,2454,2317', 'r-brk60', 'r-kd', 'paper/2330', 'perf/habit', 'perf/div', 'set/home', 'set/push', 'set/data', 'about/data', 'about/how', 'about/law', 'learn/web', 's-2330', 's-2330/k', 's-2330/chip', 's-2330/fund', 's-2330/news', 's-2330/risk', 's-2330/my', 's-0050', 's-0050/fund', 's-0050/risk', 's-00631L', 's-2882/fund', 's-1101/chip', 's-1103', 's-1435/risk', 's-us-NVDA', 's-us-TSM/k', 's-us-RKLB', 's-us-AXTX', 's-9999'];
export const PAGES = [...[.../const V = \{(.+?)\}, SUB/s.exec(read('../web/app.js'))[1].matchAll(/(\w+): \(\)/g)].map(m => m[1]), ...EXTRA];

// 版面寫成「寬:字級:模式:背景:漲跌色」，後面的可以省略。例如 390、360:xl:easy、1280:m:pro:light:us
export const layout = s => { const [w, size = 'm', mode = 'pro', theme = 'dark', color = 'tw'] = s.split(':'); return { s, w: +w, look: { size, mode, theme, color } }; };
export const isLayout = s => /^\d{3,4}(:(s|m|l|xl|xx)(:(pro|easy)(:(dark|light|auto)(:(tw|us|cb))?)?)?)?$/.test(s);

// WebKit 沒有 Chromium 的 CDP。只轉接 draw 用的三個輸入動作，其他指令一律報錯。
// 點按仍用 Playwright 的 touchscreen.tap；合成的拖曳本身不會捲頁，另外要求網頁真的攔下 touchmove。
function webkitInput(p) {
  let target, point, ime;
  return { async send(cmd, args) {
    if (cmd === 'Input.dispatchTouchEvent') {
      const type = { touchStart: 'pointerdown', touchMove: 'pointermove', touchEnd: 'pointerup' }[args.type];
      if (!type) throw Error('不支援的觸控動作');
      if (args.touchPoints.length) point = args.touchPoints[0];
      if (type === 'pointerdown') target = await p.evaluateHandle(({ x, y }) => document.elementFromPoint(x, y), point);
      await target.evaluate((el, { type, x, y }) => {
        if (!el?.isConnected) throw Error('拖曳的目標不存在');
        const up = type === 'pointerup', pos = { clientX: x, clientY: y }, opt = { bubbles: true, cancelable: true };
        el.dispatchEvent(new window.PointerEvent(type, { ...opt, ...pos, pointerType: 'touch', pointerId: 1, isPrimary: true, buttons: up ? 0 : 1 }));
        const touch = [{ ...pos, target: el, identifier: 1 }], touches = up ? [] : touch;
        const ev = new Event({ pointerdown: 'touchstart', pointermove: 'touchmove', pointerup: 'touchend' }[type], opt);
        el.dispatchEvent(Object.assign(ev, { touches, targetTouches: touches, changedTouches: touch }));
        if (!up && !ev.defaultPrevented) throw Error('拖線沒有阻止捲動：' + ev.type);
      }, { type, ...point });
      if (type === 'pointerup') { await target.dispose(); target = null; }
    } else if (cmd === 'Input.imeSetComposition' || cmd === 'Input.insertText') {
      const end = cmd === 'Input.insertText';
      if (!ime) ime = await p.evaluateHandle(() => {
        const el = document.activeElement, before = el.value.slice(0, el.selectionStart), after = el.value.slice(el.selectionEnd);
        el.dispatchEvent(new window.CompositionEvent('compositionstart', { bubbles: true }));
        return { el, before, after };
      });
      await ime.evaluate(({ el, before, after }, { text, end }) => {
        if (document.activeElement !== el) throw Error('組字途中換掉輸入框或失焦');
        const opt = { data: text, bubbles: true };
        if (!end) el.dispatchEvent(new window.CompositionEvent('compositionupdate', opt));
        el.value = before + text + after; el.setSelectionRange(before.length + text.length, before.length + text.length);
        el.dispatchEvent(end ? new window.CompositionEvent('compositionend', opt) : new window.InputEvent('input', { ...opt, inputType: 'insertCompositionText', isComposing: true }));
      }, { text: args.text, end });
      if (end) { await ime.dispose(); ime = null; }
    } else throw Error('WebKit 不支援 ' + cmd);
  } };
}

export async function start() {
  let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { console.error('這裡沒有 Playwright。先執行 bash tools/setup.sh webkit。'); process.exit(1); }
  const b = WEBKIT ? await pw.webkit.launch({ executablePath: process.env.DDSTOCK_WEBKIT }) : await pw.chromium.launch();
  if (WEBKIT) console.log('WebKit', b.version()); await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}/`;
  // DejaVu 比手機的字寬兩成，用它檢查會誤報「字超出框」。看到這句先裝字型，不要去改版面
  { const p = await b.newPage(), wide = await p.evaluate(() => { const c = document.createElement('canvas').getContext('2d'), w = f => { c.font = `600 100px ${f}`; return c.measureText('+11,593,508').width; }; return w('system-ui') === w('"DejaVu Sans", monospace') && w('system-ui') > 680; }); await p.close(); if (wide) console.warn('注意：這台的字型比手機寬很多，「字超出框」可能是誤報。先執行 bash tools/setup.sh'); }
  // 一種版面一個獨立的環境。state 只在第一次打開時放進去，之後在頁面上的操作不會被蓋掉
  const open = async ({ w, look }, { h = 900, state = STATE, scale = 1 } = {}) => {
    const c = await b.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: WEBKIT && w < 700, deviceScaleFactor: scale, reducedMotion: 'reduce' /* 按鈕的漸變跑到一半時，量到的顏色不準 */ }); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
    if (WEBKIT) {
      c.newCDPSession = webkitInput;
      // 表單及畫圖時才建立的輸入框，靜態巡頁看不到。
      if (w < 700) await c.addInitScript(() => addEventListener('focusin', ({ target: e }) => {
        if (e.matches('input:not([type=checkbox],[type=radio],[type=range],[type=file]),textarea,select') && parseFloat(getComputedStyle(e).fontSize) < 16) console.error('輸入時可能放大 ' + (e.id || e.type));
      }));
    }
    await c.addInitScript(([s, look]) => { if (localStorage['dd.set']) return; for (const [k, v] of Object.entries(s)) localStorage['dd.' + k] = JSON.stringify(v); localStorage['dd.set'] = JSON.stringify({ ...s.set, ...look }); }, [state, look]); return c;
  };
  // 打開一頁，等到沒有「讀取中」。回傳有沒有卡住，和這一頁印出的錯誤
  const watch = p => { const err = []; p.on('pageerror', e => err.push('程式錯誤 ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/net::ERR|Failed to load resource|Access to fetch/.test(m.text())) err.push('主控台 ' + m.text().slice(0, 160)); }); return err; };
  const visit = async (p, hash, wait = 9000) => { await p.goto(`${base}#${hash}`); const stuck = await p.waitForFunction(() => document.querySelector('#view')?.children.length && [...document.querySelectorAll('#view .loading')].every(e => !e.offsetParent), null, { timeout: wait }).then(() => false, () => true); await p.waitForTimeout(300); return stuck; };
  return { base, open, watch, visit, stop: async () => { await b.close(); server.close(); } };
}
