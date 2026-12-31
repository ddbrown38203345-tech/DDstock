// 上鎖網站的門口：用 Google 登入，或當訪客。沒有上鎖的版本會直接通過
// 真實行情的來源不准公開，所以網址本身只放示意資料。看得到真實行情的有兩種：手上有鑰匙的裝置（用過的、從專用連結或「我的入口」打開過的），和加進來過的 Gmail
// 訪客不用帳號、不存紀錄，其他都一樣：這台有鑰匙就看真實行情，沒有就看示意資料
// 「第一次用 Google 帳號註冊」：把這個 Gmail 加進名單，之後在任何一台用 Google 登入就進來。用過的裝置、從「我的入口」打開的裝置直接完成；其他的要證明一次是本人（網站密碼、專用連結或加過的 Gmail）
// 還沒加進來的 Gmail 按「登入」的，有兩個按鈕：「我是DD朋友訪客」只看不存；「我是DD的好朋友」是使用者本人，加進來看真實行情、存紀錄
// 好朋友在自己用過的裝置（登出過、鑰匙還在）按一下就進來。沒用過的裝置要確認一次：網址是公開的，按了就放行的話，陌生人也會變成本人
// 密碼欄（網站密碼）平常不出現，只有三種時候：還沒設定 Google 登入、雲端還沒有鑰匙、網址加上 ?pw（備用入口）
import { $, esc, store } from './util.js';
import { ENTRY, GUEST, LOCKED, byGoogle, byLink, byPassword, current, forget, how, inEntry, inLink, isLink, linked, rawKey, saved, spare, toShare, trust, visit } from './lock.js';
import * as cloud from './cloud.js';
import { sprites } from './sprite.js';

const PW = /[?&]pw\b/.test(location.search), APP = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, LOADING = '<p class="loading">讀取資料中…</p>', inApp = () => /Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
const GOOGLE = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
// 登入畫面這四句是使用者給的原文，不要改寫或縮短（「和頭貼」是 1.16.0 加頭貼時一起改的）。工作單的「60 個字以內」不算這四句
const ICON = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const MAN = ICON('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.6-4 3.600-6 7.5-6s6.900 2 7.5 6'), ADD = ICON('M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3 20.5c.6-4 3.300-6 7-6 1.300 0 2.5.3 3.5.7M18 14.5v6m-3-3h6'), SAFE = ICON('M12 3.5c2.300 1.5 4.700 2.200 7.5 2.400v5.600c0 4.600-3 7.600-7.5 9.200-4.5-1.600-7.5-4.600-7.5-9.200V5.900c2.800-.2 5.200-.9 7.5-2.400zM8.700 12l2.400 2.400 4.400-4.600');
const TOUR = `<a class="btn lite" id="tour" href="./?tour">${MAN}我是DD的訪客，先逛逛~^^</a>`;
const OFF = '連不到雲端，請再按一次。';
const brief = text => text.includes('不允許儲存') ? '不允許儲存，請換成一般視窗。' : text;

// back：從 Google 登入回來時網址帶的內容。用不到的（本來就進得來，是到「帳號」登入的）原樣還回去
export async function gate(view, back) {
  if (GUEST) await visit(); if (!LOCKED || GUEST) return back;
  if (!globalThis.crypto?.subtle || !globalThis.DecompressionStream) { view.innerHTML = '<div class="card gate"><h1>瀏覽器太舊</h1><p>請更新 Chrome、Edge、Safari 或 Firefox 再試。</p></div>'; return new Promise(() => {}); }
  let pals = null; const card = h => { if (!pals?.card.isConnected) pals = sprites(view); pals.card.innerHTML = h; pals.busy(h.includes('class="loading"')); };
  let was = await saved(); const link = inLink(location.hash), door = inEntry(location.hash), add = cloud.wanted(), reg = cloud.joining(); if (link && await byLink(link) || was === 'ok') { if (add && !back && cloud.signed()) await admit(add); return back; } document.body.classList.add('locked');
  // 停在門口時，把連結貼在同一頁的網址列：瀏覽器不會自己重新載入，所以替他重載
  const pasted = () => { if (isLink(location.hash)) location.reload(); }; addEventListener('hashchange', pasted);
  if (door && was !== 'left') was = await trust(await linked(location.hash)) ? 'left' : 'old'; // 從「我的入口」打開：這台從現在起是自己的
  let mine = was === 'left' ? await spare() : ''; // 這台留著的鑰匙：登出過，或從入口打開過
  // say 要告訴他的話；no 沒加進來的 Gmail；gone 登入紀錄刪掉了；boss 登入成功，只差網站密碼
  const expired = PW || !cloud.conf() ? '舊的登入方式已失效，請輸入新密碼。' : `${link || door ? '這條專用連結' : '這台的鑰匙'}已經失效。請用 Google 登入。`;
  const s = { add: back ? add : '', mail: '', say: link || was === 'old' ? expired : cloud.noted(), no: false, gone: false, boss: false, reg: reg && !!back };
  const cheer = () => { for (const b of view.querySelectorAll('.gate .btn,.gate button')) { b.onpointerenter = () => pals.cheer(true); b.onpointerleave = () => pals.cheer(false); } };
  // 用現在登入的帳號拿鑰匙。打得開就回傳 true，不然把原因記下來
  async function knock(back) {
    s.say = ''; card('<p class="loading" role="status">確認你的帳號…</p>'); const r = await cloud.door(back, !!mine || s.reg); Object.assign(s, { no: !!r.no, gone: !!r.gone, mail: r.mail || '', boss: false, say: r.err || '' });
    if (r.no && (s.reg || door) && mine && !await enter(mine, r.mail)) return true; if (r.again && !r.err) s.say = cloud.noted(); if (r.no || r.again || r.err !== undefined) return false; if (r.key && await byGoogle(r.key)) return true;
    s.boss = true; s.say = r.key ? '網站密碼換過了。請輸入新密碼。' : '已登入。請輸入一次網站密碼。'; return false;
  }
  // 登入著的這個 Gmail 還沒加進來，手上有鑰匙：加進名單，直接進來。回傳空字串代表成功，不然是原因
  async function enter(raw, mail) {
    try { if (!await byGoogle(await cloud.befriend(raw))) return '這台的鑰匙過期了，請確認一次。'; } catch (e) { return e.net ? OFF : '這次沒有加成功，請確認一次。'; }
    cloud.auto(mail); cloud.note(`註冊好了，現在是 ${mail}，紀錄會自動同步`); return '';
  }
  if (PW || !(back || cloud.signed()) || !await knock(back)) { await new Promise(ok => screen(ok)); } else if (s.add) { if (store.moved()) cloud.want(s.add); else await admit(s.add); } // 換了一份紀錄的要先重新載入，載入後再加
  if (store.moved()) { location.replace('./'); return new Promise(() => {}); } if (link || door) history.replaceState(null, '', './');
  removeEventListener('hashchange', pasted); document.body.classList.remove('locked'); view.innerHTML = LOADING; return '';

  // 剛才那個 Gmail 還沒加進來，現在用進得來的 Gmail 確認過了：加進去，再問要用哪一個看
  async function admit(mail) {
    const me = cloud.mine(); if (mail === me.toLowerCase()) return; document.body.classList.add('locked'); card('<p class="loading" role="status">加進來…</p>'); let bad = ''; try { await cloud.invite([mail]); } catch (e) { bad = e.status === 403 ? '雲端的規則還是舊的，請先到「帳號與同步」更新。' : e.message; }
    const name = (when, who) => `<span style="white-space:normal;overflow-wrap:anywhere">${when}用 ${esc(who)} 看</span>`;
    const failure = [...bad].length > 40 ? `<details><summary>查看原因</summary><p>${esc(bad)}</p></details>` : `<p>${esc(bad)}</p>`;
    card(`<h1>${bad ? '還沒加成功' : '加進來了'}</h1>${bad ? failure : `<p>新帳號可以看真實行情了，紀錄會自動同步。</p><button class="gg" id="gg">${GOOGLE}${name('現在', mail)}</button>`}<button id="stay">${name('先', me)}</button><p class="serious" role="alert"></p>`);
    await new Promise(ok => { $('#stay', view).onclick = ok; const b = $('#gg', view); if (b) b.onclick = () => { b.disabled = true; cloud.auto(mail); cloud.signIn(mail).catch(e => { b.disabled = false; $('[role=alert]', view).textContent = brief(e.message); }); }; });
    document.body.classList.remove('locked'); view.innerHTML = LOADING;
  }

  function screen(ok) {
    if (s.no) {
      const mail = (s.add || s.mail).toLowerCase(), twice = s.add && s.mail.toLowerCase() !== s.add; // twice：拿來確認的那個，自己也還沒加進來
      const held = cloud.signed(), mode = s.add ? 'add' : s.reg ? 'reg' : ''; // held：登入還留著，證明是本人後不用再去 Google 一次
      const head = { add: ['還是進不來', twice ? '這個帳號也沒加入。請換已加入的帳號。' : '還是同一個 Gmail。請換已加入的。'], reg: ['註冊最後一步', ENTRY ? '從「我的入口」打開，就不用這一步。' : '第一次要證明是你本人，之後直接登入。'], '': ['歡迎來逛逛', `這個 Gmail 還沒註冊。${mine ? '兩個都看真實行情，好朋友才會存紀錄。' : '訪客看示意資料，好朋友看真實行情。'}`] }[mode];
      card(`<h1>${head[0]}</h1><p id="why">${head[1]}</p>${!mode && s.gone ? '<p class="mute" id="gone">沒有留下信箱。</p>' : ''}<a class="btn main" id="tour" href="./?tour">我是DD朋友訪客</a><button id="bud">我是DD的好朋友</button>
        <div id="mine" hidden>${s.add ? '' : `<p>加入 <b style="overflow-wrap:anywhere">${esc(mail)}</b></p>`}<form id="lf"><input type="text" name="username" autocomplete="username" value="DDstock" hidden><label>網站密碼或專用連結<input id="lk" type="password" autocomplete="current-password" placeholder="你在 GitHub 設的那組密碼" required></label><button class="main">完成註冊</button></form>
        <button class="gg" id="vouch">${GOOGLE}用加過的 Gmail 確認</button></div><p class="serious" role="alert"></p>`);
      const say = t => { $('.gate [role=alert]', view).textContent = t; }, v = $('#vouch', view); v.onclick = () => { v.disabled = true; cloud.want(mail); cloud.signIn().catch(e => { cloud.wanted(); v.disabled = false; say(brief(e.message)); }); };
      const bud = $('#bud', view), ask = text => { if (text) $('#why', view).textContent = text; $('#gone', view)?.remove(); bud.hidden = true; $('#mine', view).hidden = false; const t = $('#tour', view); t.classList.remove('main'); $('.gate [role=alert]', view).after(t); };
      bud.onclick = async () => {
        if (!mine) return ask('這台第一次用，確認一次就好。'); bud.disabled = true; bud.textContent = '加進來…';
        const bad = await enter(mine, mail); if (!bad) return ok(); if (bad !== OFF) return ask(bad); bud.disabled = false; bud.textContent = '我是DD的好朋友'; say(bad);
      };
      if (mode) ask('');
      // 登入還留著的，選了訪客就先刪掉再走
      if (held) $('#tour', view).onclick = async e => { e.preventDefault(); await cloud.decline(); location.assign('./?tour'); };
      // 密碼或連結對了：登入還留著就直接完成；已經刪掉的，再登入一次那個 Gmail，就會自己加進來
      $('#lf', view).onsubmit = async e => {
        e.preventDefault(); const go = $('#lf button', view), box = $('#lk', view); if (go.disabled) return; go.disabled = true; go.textContent = '確認中…'; say('');
        const free = text => { go.disabled = false; go.textContent = '完成註冊'; say(text); }, raw = await linked(box.value.trim()) || await toShare(box.value); if (!raw || !await current(raw)) { box.select(); return free('不對，請再試一次。'); }
        if (!held) { await byLink(raw); cloud.auto(mail); return cloud.signIn(mail).catch(() => ok()); }
        const bad = await enter(raw, mail); if (bad === OFF) return free(bad); if (bad) { await byLink(raw); cloud.note('可以看真實行情了，但這個 Gmail 還沒註冊成功'); } ok();
      }; cheer(); return;
    }

    const tell = text => { $('[role=alert]', view).textContent = brief(text); };
    const google = !!cloud.conf() && !PW, line = /Line\//.test(navigator.userAgent);
    const button = inApp() ? `<p>請用 Safari 或 Chrome 登入。</p>${line ? '<a class="btn main" href="./?openExternalBrowser=1">用瀏覽器打開</a>' : ''}` : `<button class="gg" id="gg">${GOOGLE}${s.boss ? '換一個 Google 帳號' : '用 Google 帳號登入'}</button>${s.boss ? '' : `<button class="lite" id="reg">${ADD}第一次用 Google 帳號註冊</button>`}`;
    const pass = `<form id="pf"><input type="text" name="username" autocomplete="username" value="DDstock" hidden><label>網站密碼<input id="gpw" type="password" name="password" autocomplete="current-password" required></label>
      ${s.boss ? '' : '<label class="ck"><input id="keep" type="checkbox" checked>記住這台裝置</label>'}<button class="main">打開</button><p class="serious" role="alert" id="pe"></p></form>`;
    const paste = '<details style="margin-top:14px"><summary>我有專用連結</summary><form id="lf"><label>貼上整條連結<input id="lk" type="password" autocomplete="off" required></label><button>打開</button><p class="serious" role="alert"></p></form></details>';
    const reason = s.say.startsWith('連不到雲端') ? '連不到雲端。連線後請重新登入。' : s.say;
    const message = [...reason].length > 29 ? '請查看原因後再試。' : reason;
    const details = message === reason ? '' : `<details><summary>查看原因</summary><p>${esc(reason)}</p></details>`;
    // 按鈕排在一起，說明收在下面，各用同一個圖示對上
    const fine = (i, t) => `<small>${i}<span>${t}</span></small>`, guest = PW || !google ? '' : fine(MAN, reason ? mine ? '訪客看真實行情，不會存。' : '訪客看到的是示意資料。' : `不用帳號也不會留下資料，功能都一樣${mine ? '，看的也是真實行情' : '（但數字是編的示意資料，不是真實行情）'}`);
    const intro = reason ? '' : '<p>DD自製的台股看盤和風險控制網站</p>';
    const privacy = !reason && !inApp() && google && !s.boss ? fine(SAFE, '登入只用來認出你，只會用到信箱和頭貼，並不會收集任何個人資訊。') + (mine ? fine(ADD, '這台認得你，註冊不用密碼。') : '') : '', notes = privacy + guest;
    card(`<div class="door"><img src="icon.svg" alt="" width="60" height="60"><h1>DDstock</h1>${intro}<p ${s.boss ? '' : 'class="serious" '}role="alert">${esc(message)}</p>${details}${PW ? '<p class="mute">備用入口。<a href="./">回到登入畫面</a></p>' : !google ? reason ? '' : '<p class="mute">尚未開通 Google 登入。</p>' : s.boss ? '' : button}${s.boss ? pass + TOUR + button : TOUR + (google ? '' : pass)}${notes ? `<div class="fine">${notes}</div>` : ''}${APP ? paste : ''}</div>`);

    // 放在手機主畫面的，沒有網址列可以貼連結，所以在這裡貼
    const lf = $('#lf', view); if (lf) lf.onsubmit = async e => { e.preventDefault(); const t = $('#lk', lf).value.trim(), raw = await linked(t); if (inEntry(t) && google && await trust(raw)) { mine = raw; s.say = ''; return screen(ok); } if (await byLink(raw)) return ok(); $('[role=alert]', lf).textContent = '這條連結打不開，請貼完整。'; };
    cheer();
    const gg = $('#gg', view); if (gg) gg.onclick = () => { gg.disabled = true; cloud.signIn().catch(e => { gg.disabled = false; tell(e.message); }); };
    const up = $('#reg', view); if (up) up.onclick = () => { up.disabled = true; cloud.join(); cloud.signIn().catch(e => { cloud.joining(); up.disabled = false; tell(e.message); }); };
    const pf = $('#pf', view); if (pf) pf.onsubmit = async e => {
      const b = $('button', pf), pw = $('#gpw', pf), pe = $('#pe', pf); e.preventDefault(); if (b.disabled) return; b.disabled = true; b.textContent = '開啟中…'; pe.textContent = '';
      if (await byPassword(pw.value, $('#keep', pf)?.checked ?? true)) {
        // 剛用 Google 登入過：順便把鑰匙放上雲端，下次就不用再打密碼。放不上去也先讓他進來，「帳號與同步」會再試
        if (s.boss) await cloud.share(rawKey()).catch(() => {}); return ok();
      }
      pe.textContent = '密碼不對，請再試一次。'; pw.select(); b.disabled = false; b.textContent = '打開';
    };
  }
}
// 登入過的：每次打開、有網路時再確認一次。按過「登出所有裝置」或登入失效，就登出；只靠 Google 進來的，連行情也鎖上。連不上網不算
export async function recheck() {
  const only = how() === 'google'; if (!LOCKED || !navigator.onLine || store.moved()) return; // 剛換帳號、正要重新載入的，等載入後再看
  // 剛才同步時就發現登入失效的，憑證已經刪掉了
  if (cloud.signed()) { if (!(await cloud.door('')).again) return; } else if (only) cloud.note(cloud.S.err || '登入已經失效，請重新登入。這台的紀錄都還在。'); else return;
  if (only) await forget(); else if (!store.moved()) return; location.reload();
}
