// 上鎖網站的門口：管理員和家人朋友用 Google 登入，訪客看示意資料。沒有上鎖的版本會直接通過
// 密碼欄平常不出現，只有三種時候：還沒開通 Google 登入、管理員要補一次密碼、網址加上 ?pw（Google 出狀況時的備用入口）
import { $, esc, copy } from './util.js';
import { GUEST, LOCKED, byGoogle, byPassword, forget, how, saved, toShare } from './lock.js';
import * as cloud from './cloud.js';

const PW = /[?&]pw\b/.test(location.search), LOADING = '<p class="loading">讀取資料中…</p>', inApp = () => /Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
// back：從 Google 登入回來時網址帶的內容。用不到的（本來就進得來，是到「帳號」登入的）原樣還回去
export async function gate(view, back) {
  if (!LOCKED || GUEST) return back;
  if (!globalThis.crypto?.subtle || !globalThis.DecompressionStream) { view.innerHTML = '<div class="card gate"><h1>瀏覽器太舊</h1><p>這個網站的資料是加密的，需要比較新的瀏覽器才能打開。請更新 Chrome、Edge、Safari 或 Firefox。</p></div>'; return new Promise(() => {}); }
  const was = await saved(); if (was === 'ok') return back; document.body.classList.add('locked');
  const done = () => { document.body.classList.remove('locked'); view.innerHTML = LOADING; }; let say = '', no = '', boss = false;
  // 剛從 Google 回來，或以前登入過、網站主人換了密碼：直接拿新的鑰匙
  if (!PW && (back || cloud.signed())) {
    view.innerHTML = '<div class="card gate"><p class="loading" role="status">確認你在不在名單上…</p></div>'; const r = await cloud.door(back);
    if (r.key) { if (await byGoogle(r.key)) { done(); return ''; } boss = await cloud.boss(); say = boss ? '網站密碼換過了。你是管理員，請在下面輸入一次新的密碼，之後這個帳號就能直接登入。' : '網站主人換過密碼，但還沒更新給你的鑰匙。請告訴他：到左上角選單的「帳號」把「家人朋友」重新打開一次。'; } else { boss = !!r.boss; no = r.no || ''; say = no ? '' : r.err || ''; }
  } else if (was === 'old') say = '網站的密碼換過了，請重新登入或輸入新的密碼。';
  const google = !!cloud.conf() && !PW, ask = !google || boss;
  view.innerHTML = `<div class="card gate"><h1>DDstock</h1><p>DD自製的台股看盤和風險控制</p>
    ${no ? `<div class="serious" role="alert"><p><b>這個帳號還不在名單上</b></p><p>把你的信箱傳給邀請你的人，請他加進去，再登入一次：</p><p class="row" style="margin-top:8px;gap:8px"><code>${esc(no)}</code><button id="cm">複製信箱</button></p></div>` : `<p class="serious" role="alert">${esc(say)}</p>`}
    ${PW ? '<p class="mute">備用入口，給管理員用。<a href="./">回到登入畫面</a></p>' : !google ? '<p class="mute">家人朋友用的 Google 登入還沒開通，可以先當訪客看看。</p>' : inApp() ? `<p class="serious">Google 不允許在 LINE、Facebook 裡面登入。請改用 Safari 或 Chrome 打開。</p>${/Line\//.test(navigator.userAgent) ? '<a class="btn main" href="./?openExternalBrowser=1">用瀏覽器打開</a>' : ''}` : `<button class="${boss ? '' : 'main'}" id="gg">${boss ? '換一個 Google 帳號' : '用 Google 帳號登入'}</button>`}
    ${google && !boss ? '<ul class="tick"><li><b>只看你的信箱</b>，網站主人用它確認你在名單上。不會讀你的信件、聯絡人、相簿或雲端硬碟，也不會寄信</li><li>你的自選、持股和筆記<b>只存在你這台裝置</b>，網站主人看不到</li><li>只能看，不能下單，也不會連到證券帳戶</li></ul>' : ''}
    <a class="btn" id="tour" href="./?tour">我是DD的訪客，先逛逛</a><small>不用帳號，也不會留下資料。畫面和正式版一樣，但數字是編的示意資料，不是真實行情。</small>
    ${ask ? `<details open><summary>${google ? '輸入網站密碼' : '我是網站主人，用密碼打開'}</summary><form style="display:grid;gap:14px;margin-top:12px"><input type="text" name="username" autocomplete="username" value="DDstock" hidden><label>密碼<input id="gpw" type="password" name="password" autocomplete="current-password" required></label>
    <label class="ck"><input id="keep" type="checkbox" checked>在這台裝置記住，下次直接打開</label><button class="main">打開</button><p class="serious" role="alert" id="pe"></p>
    <small>就是你在 GitHub 設定的 SITE_PASSWORD。忘記的話，換一組新的、再更新一次資料就好。你記錄的持股和策略不會因此消失。</small></form></details>` : ''}</div>`;
  const f = $('form', view), pw = $('#gpw', view), b = f && $('button', f), pe = $('#pe', view), gg = $('#gg', view), cm = $('#cm', view); if (cm) cm.onclick = () => copy(no, '已複製信箱');
  if (gg) gg.onclick = () => { gg.disabled = true; cloud.signIn().catch(e => { gg.disabled = false; $('[role=alert]', view).textContent = e.message; }); };
  await new Promise(ok => { if (f) f.onsubmit = async e => {
    e.preventDefault(); if (b.disabled) return; b.disabled = true; b.textContent = '開啟中…'; pe.textContent = '';
    if (await byPassword(pw.value, $('#keep', view).checked)) {
      // 管理員剛用 Google 登入過：順便把鑰匙放上雲端，下次就不用再打密碼。放不上去也先讓他進來，「帳號」頁還可以再放一次
      if (boss) await toShare(pw.value).then(k => cloud.family().share(k)).catch(() => {}); return ok();
    } pe.textContent = '密碼不對，請再試一次。'; pw.select(); b.disabled = false; b.textContent = '打開';
  }; });
  if (back) history.replaceState(null, '', '#acct'); done(); return '';
}
// 用 Google 進來的：每次打開、有網路時再確認一次。被移出名單、登入失效，或主人不開放了，就把這台鎖上。連不上網不算
export async function recheck() { if (how() !== 'google' || !navigator.onLine) return; const r = await cloud.door(''); if (r.no || r.again || r.off) { await forget(); location.reload(); } }
