// 上鎖網站的門口：登入、第一次使用的註冊、等管理員同意；訪客看示意資料。沒有上鎖的版本會直接通過
// 密碼欄（網站密碼）平常不出現，只有三種時候：還沒開通登入、管理員要補一次密碼、網址加上 ?pw（Google 出狀況時的備用入口）
import { $, $$, esc, copy } from './util.js';
import { GUEST, LOCKED, byGoogle, byPassword, forget, how, saved, toShare } from './lock.js';
import * as cloud from './cloud.js';

const PW = /[?&]pw\b/.test(location.search), LOADING = '<p class="loading">讀取資料中…</p>', inApp = () => /Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
const GOOGLE = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const TOUR = '<a class="btn" id="tour" href="./?tour">我是DD的訪客，先逛逛</a><small>不用帳號，也不會留下資料。畫面和正式版一樣，但數字是編的示意資料，不是真實行情。</small>';

// back：從 Google 登入回來時網址帶的內容。用不到的（本來就進得來，是到「帳號」登入的）原樣還回去
export async function gate(view, back) {
  if (!LOCKED || GUEST) return back;
  if (!globalThis.crypto?.subtle || !globalThis.DecompressionStream) { view.innerHTML = '<div class="card gate"><h1>瀏覽器太舊</h1><p>這個網站的資料是加密的，需要比較新的瀏覽器才能打開。請更新 Chrome、Edge、Safari 或 Firefox。</p></div>'; return new Promise(() => {}); }
  const was = await saved(); if (was === 'ok') return back; document.body.classList.add('locked');
  // say 要告訴他的話；no 還沒被同意的信箱；wait 還沒收確認信的信箱；boss 是管理員，只差網站密碼；up 在註冊那一頁
  const s = { say: was === 'old' ? '網站的密碼換過了，請重新登入或輸入新的密碼。' : '', no: '', wait: '', boss: false, asked: undefined, up: false, mail: '' };
  const card = h => { view.innerHTML = `<div class="card gate">${h}</div>`; };
  // 用現在登入的帳號拿鑰匙。打得開就回傳 true，不然把原因記下來。fresh：剛登入或剛註冊
  async function knock(back, fresh) {
    card('<p class="loading" role="status">確認你的帳號…</p>'); const r = await cloud.door(back, fresh);
    Object.assign(s, { no: r.no || '', wait: r.wait || '', boss: !!r.boss, asked: r.asked, say: r.no || r.wait ? '' : r.err || '' });
    if (!r.key) return false; if (await byGoogle(r.key)) return true;
    s.boss = await cloud.boss(); s.say = s.boss ? '網站密碼換過了。你是管理員，請在下面輸入一次新的密碼，之後這個帳號就能直接登入。' : '網站主人換過密碼，但還沒更新給你的鑰匙。請告訴他：到左上角選單的「帳號」把「家人朋友」重新打開一次。'; return false;
  }
  if (PW || !(back || cloud.signed()) || !await knock(back, !!back)) { await new Promise(ok => screen(ok)); if (s.boss) history.replaceState(null, '', '#acct'); }
  document.body.classList.remove('locked'); view.innerHTML = LOADING; return '';

  function screen(ok) {
    const alert = () => `<p class="serious" role="alert">${esc(s.say)}</p>`, tell = text => { s.say = text; $('[role=alert]', view).textContent = text; }, again = () => screen(ok);
    // 按下去之後先不能再按；失敗就說原因，讓他再試
    const on = (q, fn) => { const b = $(q, view); if (b) b.onclick = async () => { if (b.disabled) return; b.disabled = true; try { await fn(b); } catch (e) { tell(e.message); } b.disabled = false; }; };
    const twice = (q, text, fn) => on(q, async b => { if (b.dataset.sure) return fn(); b.dataset.sure = 1; b.textContent = text; });
    const enter = async fresh => { if (await knock('', fresh)) return ok(); again(); }, out = async () => { await cloud.signOut(); Object.assign(s, { say: '', no: '', wait: '', boss: false }); again(); };

    if (s.wait) {
      card(`<h1>去收一封確認信</h1><p>信寄到 <b style="overflow-wrap:anywhere">${esc(s.wait)}</b>。打開信裡的連結，再回來按下面的按鈕。找不到的話，看看垃圾信件。</p>${alert()}<button class="main" id="chk">我按過連結了</button><button id="more">再寄一次</button><button class="text" id="other">信箱打錯了，重新註冊</button>`);
      on('#chk', async () => { if (await knock('', true)) return ok(); if (s.wait) s.say = '還沒收到確認。請先打開信裡的連結，再按一次。'; again(); });
      on('#more', async () => { await cloud.confirm(); tell('已經再寄一次。'); }); on('#other', async () => { await cloud.leave(); s.up = true; await out(); }); return;
    }
    if (s.no) {
      card(`<h1>${s.asked ? '註冊好了，等管理員同意' : '還在等管理員同意'}</h1><p>${s.asked ? '你的信箱已經送給管理員。他同意之後，重新打開這個網頁就看得到真實行情：' : s.asked === false ? '申請沒有送出去，請再送一次，或把信箱傳給邀請你的人：' : '這個信箱要管理員同意，才看得到真實行情。送過申請就不用再送，直接跟他說一聲最快：'}</p><p class="row" style="gap:8px"><code style="overflow-wrap:anywhere">${esc(s.no)}</code><button id="cm">複製信箱</button></p>${alert()}
        <button class="main" id="chk">看看同意了沒</button>${s.asked ? '' : '<button id="ask">再送一次申請</button>'}${TOUR}<p class="row" style="gap:8px"><button class="text" id="bye">登出</button><button class="text" id="del">取消申請，刪除帳號</button></p>`);
      on('#cm', () => copy(s.no, '已複製信箱')); on('#chk', async () => { if (await knock('', false)) return ok(); if (s.no) s.say = '還沒同意。急的話，直接跟他說一聲。'; again(); });
      on('#ask', async () => { await cloud.ask(); s.asked = true; s.say = ''; again(); }); on('#bye', out);
      twice('#del', '確定刪除，雲端的紀錄也會一起刪', async () => { const all = await cloud.leave(); Object.assign(s, { no: '', say: all ? '帳號和申請都刪掉了。' : '申請和紀錄都刪掉了。帳號太久以前登入的，要重新登入再刪一次。' }); again(); }); return;
    }

    const google = !!cloud.conf() && !PW, app = inApp(), up = s.up, word = up ? '註冊' : '登入';
    const button = app ? `<p class="serious">Google 不允許在 LINE、Facebook 裡面登入。請改用 Safari 或 Chrome 打開${s.boss ? '' : '，或用下面的信箱'}。</p>${/Line\//.test(navigator.userAgent) ? '<a class="btn main" href="./?openExternalBrowser=1">用瀏覽器打開</a>' : ''}` : `<button class="gg" id="gg">${GOOGLE}${s.boss ? '換一個 Google 帳號' : `用 Google 帳號${word}`}</button>`;
    const people = `<div class="seg two" role="group" aria-label="登入或註冊"><button data-up="" aria-pressed="${!up}">登入</button><button data-up="1" aria-pressed="${up}">註冊</button></div>${button}<p class="or">或用其他信箱</p>
      <form id="mf"><label>信箱<input id="ml" type="email" name="email" autocomplete="username" required value="${esc(s.mail)}"></label><label>${up ? '設一組密碼（至少 8 個字）' : '密碼'}<input id="mp" type="password" name="password" autocomplete="${up ? 'new' : 'current'}-password" minlength="${up ? 8 : 1}" required></label><button class="main">${word}</button>${up ? '' : '<button type="button" class="text" id="lost">忘記密碼</button>'}</form>
      ${up ? '<ul class="tick"><li>註冊會把<b>你的信箱送給管理員</b>，他同意之後才看得到真實行情</li><li>不會讀你的信件、聯絡人、相簿或雲端硬碟</li><li>你的自選、持股和筆記<b>只存在你這台裝置</b>，網站主人看不到</li><li>只能看，不能下單，也不會連到證券帳戶</li></ul>' : '<small>第一次來，請先按上面的「註冊」。登入只看你的信箱。你的持股和筆記只存在這台裝置，網站主人看不到。</small>'}`;
    const pass = `<details open><summary>${google ? '輸入網站密碼' : '我是網站主人，用密碼打開'}</summary><form id="pf" style="margin-top:12px"><input type="text" name="username" autocomplete="username" value="DDstock" hidden><label>密碼<input id="gpw" type="password" name="password" autocomplete="current-password" required></label>
      <label class="ck"><input id="keep" type="checkbox" checked>在這台裝置記住，下次直接打開</label><button class="main">打開</button><p class="serious" role="alert" id="pe"></p>
      <small>就是你在 GitHub 設定的 SITE_PASSWORD。忘記的話，換一組新的、再更新一次資料就好。你記錄的持股和策略不會因此消失。</small></form></details>`;
    card(`<h1>DDstock</h1><p>DD自製的台股看盤和風險控制</p>${alert()}${PW ? '<p class="mute">備用入口，給管理員用。<a href="./">回到登入畫面</a></p>' : !google ? '<p class="mute">登入和註冊還沒開通，可以先當訪客看看。</p>' : s.boss ? button : people}${TOUR}${!google || s.boss ? pass : ''}`);

    on('#gg', b => { const p = cloud.signIn(); return p.then(() => new Promise(() => { b.disabled = true; })); });
    $$('[data-up]', view).forEach(b => { b.onclick = () => { s.mail = $('#ml', view).value; s.up = !!b.dataset.up; s.say = ''; again(); }; });
    const mf = $('#mf', view), pf = $('#pf', view);
    if (mf) {
      const ml = $('#ml', view), mp = $('#mp', view), b = $('button', mf), gmail = () => cloud.isGmail(ml.value) && (tell('Gmail 請直接按上面的 Google 按鈕，不用另外設密碼。'), true);
      mf.onsubmit = async e => {
        e.preventDefault(); if (b.disabled || gmail()) return; b.disabled = true; b.textContent = `${word}中…`; s.mail = ml.value.trim();
        try { await cloud.mail(up ? 'join' : 'login', s.mail, mp.value); } catch (x) { tell(x.message); b.disabled = false; b.textContent = word; return; } await enter(true);
      };
      on('#lost', async () => { if (!ml.value || !ml.checkValidity()) return tell('先在上面填你註冊的信箱。'); if (gmail()) return; await cloud.reset(ml.value.trim()); tell('註冊過的信箱會收到重設密碼的信。找不到的話，看看垃圾信件。'); });
    }
    if (pf) pf.onsubmit = async e => {
      const b = $('button', pf), pw = $('#gpw', pf), pe = $('#pe', pf); e.preventDefault(); if (b.disabled) return; b.disabled = true; b.textContent = '開啟中…'; pe.textContent = '';
      if (await byPassword(pw.value, $('#keep', pf).checked)) {
        // 管理員剛用 Google 登入過：順便把鑰匙放上雲端，下次就不用再打密碼。放不上去也先讓他進來，「帳號」頁還可以再放一次
        if (s.boss) await toShare(pw.value).then(k => cloud.family().share(k)).catch(() => {}); return ok();
      }
      pe.textContent = '密碼不對，請再試一次。'; pw.select(); b.disabled = false; b.textContent = '打開';
    };
  }
}
// 登入進來的：每次打開、有網路時再確認一次。被移出名單、登入失效，或主人不開放了，就把這台鎖上。連不上網不算
export async function recheck() { if (how() !== 'google' || !navigator.onLine) return; const r = await cloud.door(''); if (r.no || r.wait || r.again || r.off) { await forget(); location.reload(); } }
