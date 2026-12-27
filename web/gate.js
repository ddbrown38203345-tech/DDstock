// 上鎖網站的門口：用 Google 登入，或當訪客看示意資料。沒有上鎖的版本會直接通過
// 真實行情的來源不准公開，所以只有主人的 Gmail（寫在雲端規則裡）拿得到鑰匙。其他 Gmail 登入後直接去看示意資料，登入紀錄當場刪掉
// 密碼欄（網站密碼）平常不出現，只有三種時候：還沒設定 Google 登入、主人的雲端還沒有鑰匙、網址加上 ?pw（Google 出狀況時的備用入口）
import { $, esc } from './util.js';
import { GUEST, LOCKED, byGoogle, byPassword, forget, how, linked, saved, toShare } from './lock.js';
import * as cloud from './cloud.js';

const PW = /[?&]pw\b/.test(location.search), LOADING = '<p class="loading">讀取資料中…</p>', inApp = () => /Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
const GOOGLE = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const TOUR = '<a class="btn" id="tour" href="./?tour">我是DD的訪客，先逛逛</a><small>不用帳號，也不會留下資料。功能都一樣，但數字是編的示意資料，不是真實行情。</small>';

// back：從 Google 登入回來時網址帶的內容。用不到的（本來就進得來，是到「帳號」登入的）原樣還回去
export async function gate(view, back) {
  if (!LOCKED || GUEST) return back;
  if (!globalThis.crypto?.subtle || !globalThis.DecompressionStream) { view.innerHTML = '<div class="card gate"><h1>瀏覽器太舊</h1><p>這個網站的資料是加密的，需要比較新的瀏覽器才能打開。請更新 Chrome、Edge、Safari 或 Firefox。</p></div>'; return new Promise(() => {}); }
  const was = await saved(); if (was === 'ok') return back; document.body.classList.add('locked');
  // say 要告訴他的話；no 不是主人的 Gmail；gone 登入紀錄刪掉了；boss 是主人，只差網站密碼
  const s = { say: was === 'old' ? '網站密碼換過了，請重新登入。' : '', no: false, gone: false, boss: false };
  const card = h => { view.innerHTML = `<div class="card gate">${h}</div>`; };
  // 用現在登入的帳號拿鑰匙。打得開就回傳 true，不然把原因記下來
  async function knock(back) {
    card('<p class="loading" role="status">確認你的帳號…</p>'); const r = await cloud.door(back); Object.assign(s, { no: !!r.no, gone: !!r.gone, boss: false, say: r.err || '' });
    if (r.no || r.err !== undefined) return false; if (r.key && await byGoogle(r.key)) return true;
    s.boss = true; s.say = r.key ? '網站密碼換過了。輸入一次新的密碼，之後用這個帳號就能直接進來。' : '登入成功。最後一步：輸入一次網站密碼，之後用這個帳號就能直接進來。'; return false;
  }
  if (PW || !(back || cloud.signed()) || !await knock(back)) { await new Promise(ok => screen(ok)); }
  document.body.classList.remove('locked'); view.innerHTML = LOADING; return '';

  function screen(ok) {
    if (s.no) { card(`<h1>歡迎來逛逛</h1><p>接下來看到的是示意資料，每個功能都可以按。真實行情的來源不准公開，所以這裡不放。</p>${s.gone ? '<p class="mute">沒有留下你的信箱，剛才的登入紀錄已經刪掉了。</p>' : ''}<a class="btn main" id="tour" href="./?tour">我是DD朋友訪客</a>`); return; }

    const tell = text => { $('[role=alert]', view).textContent = text; };
    const google = !!cloud.conf() && !PW, line = /Line\//.test(navigator.userAgent);
    const button = inApp() ? `<p>LINE、Facebook 裡面不能用 Google 登入，請改用 Safari 或 Chrome 打開。</p>${line ? '<a class="btn main" href="./?openExternalBrowser=1">用瀏覽器打開</a>' : ''}` : `<button class="gg" id="gg">${GOOGLE}${s.boss ? '換一個 Google 帳號' : '用 Google 帳號登入'}</button>`;
    const pass = `<form id="pf"><input type="text" name="username" autocomplete="username" value="DDstock" hidden><label>網站密碼<input id="gpw" type="password" name="password" autocomplete="current-password" required></label>
      ${s.boss ? '' : '<label class="ck"><input id="keep" type="checkbox" checked>在這台裝置記住，下次直接打開</label>'}<button class="main">打開</button><p class="serious" role="alert" id="pe"></p></form>`;
    card(`<h1>DDstock</h1><p>DD自製的台股看盤和風險控制</p><p ${s.boss ? '' : 'class="serious" '}role="alert">${esc(s.say)}</p>${PW ? '<p class="mute">備用入口。<a href="./">回到登入畫面</a></p>' : !google ? '<p class="mute">Google 登入還沒開通，可以先當訪客看看。</p>' : s.boss ? '' : `${button}<small>登入只用來認出你，只會用到信箱，不會讀你的信件和聯絡人。</small>`}${s.boss ? pass + TOUR + button : TOUR + (google ? '' : pass)}`);

    const gg = $('#gg', view); if (gg) gg.onclick = () => { gg.disabled = true; cloud.signIn().catch(e => { gg.disabled = false; tell(e.message); }); };
    const pf = $('#pf', view); if (pf) pf.onsubmit = async e => {
      const b = $('button', pf), pw = $('#gpw', pf), pe = $('#pe', pf); e.preventDefault(); if (b.disabled) return; b.disabled = true; b.textContent = '開啟中…'; pe.textContent = '';
      if (await byPassword(pw.value, $('#keep', pf)?.checked ?? true)) {
        // 主人剛用 Google 登入過：順便把鑰匙放上雲端，下次就不用再打密碼。放不上去也先讓他進來，「帳號與同步」還可以再放一次
        if (s.boss) await toShare(pw.value).then(cloud.share).then(linked).catch(() => {}); return ok();
      }
      pe.textContent = '密碼不對，請再試一次。'; pw.select(); b.disabled = false; b.textContent = '打開';
    };
  }
}
// 登入進來的：每次打開、有網路時再確認一次。按過「登出所有裝置」或登入失效，就把這台鎖上。連不上網不算
export async function recheck() { if (how() !== 'google' || !navigator.onLine) return; const r = await cloud.door(''); if (r.again) { await forget(); location.reload(); } }
