// 帳號：登入、要不要同步、登出、刪除雲端資料。網站主人另外有「家人朋友」的名單（family.js）；還沒設定登入時，教他怎麼開
import { $, esc, store, copy, toast } from '../util.js';
import { GUEST, LOCKED, forget, how } from '../lock.js';
import { family } from './family.js';
import * as cloud from '../cloud.js';
import { count } from '../core/merge.js';
import { snapshot } from '../core/sync.js';
import { ready, readConfig } from '../core/google.js';

const UNIT = [['tx', '買賣與股利紀錄', '筆'], ['memo', '個股計畫與停損', '檔'], ['notes', '策略與筆記', '則'], ['scr', '自訂選股', '組'], ['watch', '自選', '檔'], ['al', '提醒', '個'], ['sim', '模擬帳戶的單', '張']];
const when = t => new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
// 和 firebase/firestore.rules 相同，測試會核對
export const RULES = `rules_version = '2';
// DDstock 的雲端規則：誰能進來看，還有每個人只能讀寫自己的那一份。
// 用法：把「你的信箱@gmail.com」換成網站主人的 Gmail（全部小寫），整份貼到 Firebase 主控台 → Firestore Database → 規則，按「發布」。
service cloud.firestore {
  match /databases/{database}/documents {
    function mail() { return request.auth.token.email.lower(); }
    function google() { return request.auth.token.firebase.sign_in_provider == 'google.com'; }
    // 信箱要確認過。Gmail 只認用 Google 登入的，免得有人拿你的信箱另外設一組密碼
    function signed() { return request.auth != null && request.auth.token.email_verified == true && (google() || !mail().matches('.*@(gmail|googlemail)[.]com')); }
    function owner() { return signed() && google() && mail() == '你的信箱@gmail.com'; }
    function member() { return owner() || (signed() && exists(/databases/$(database)/documents/members/$(mail()))); }
    // 名單：只有網站主人看得到、改得了
    match /members/{email} {
      allow get, list, delete: if owner();
      allow create, update: if owner() && email == email.lower() && request.resource.data.keys().hasOnly(['v']);
    }
    // 申請加入：每個人只能送出、收回自己的信箱，只有網站主人看得到、能處理
    match /requests/{email} {
      allow get, list: if owner();
      allow delete: if owner() || (signed() && email == mail());
      allow create, update: if signed() && email == mail() && request.resource.data.keys().hasOnly(['v']) && request.resource.data.v == 1;
    }
    // 打開看盤資料的鑰匙：名單上的人讀得到，只有網站主人能放、能換
    match /site/key {
      allow get: if member();
      allow create, update: if owner() && request.resource.data.keys().hasOnly(['k', 'v']) && request.resource.data.k is string && request.resource.data.k.size() < 60;
      allow delete: if owner();
    }
    // 每個人自己的紀錄：別人讀不到。離開名單之後還是可以拿回、刪掉自己的
    function ok() {
      let d = request.resource.data;
      return d.keys().hasOnly(['d', 'v']) && d.keys().hasAll(['d', 'v'])
        && d.v == 1 && d.d is string && d.d.size() < 900000;
    }
    match /users/{uid} {
      allow get, delete: if signed() && request.auth.uid == uid;
      allow create, update: if member() && request.auth.uid == uid && ok();
    }
  }
}
`;
// 按兩次才執行，避免誤觸
const twice = (b, text, fn) => { b.onclick = () => { if (b.dataset.sure) return fn(); const old = b.textContent; b.dataset.sure = 1; b.textContent = text; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = old; } }, 5000); }; };

export default function (box) {
  if (GUEST) { box.innerHTML = '<h1>帳號與同步</h1><div class="card" style="margin-top:14px"><h2 style="margin-top:0">你現在是訪客</h2><p>沒有建立帳號，也沒有上傳任何資料。這裡可以隨意按、隨意記，都只是示範，不會和正式的紀錄混在一起。</p><p style="margin-top:10px">想看真實行情，回到登入畫面註冊，等管理員同意就看得到。</p><p class="row" style="margin-top:14px"><a class="btn main" href="./">回到登入畫面</a></p></div>'; return; }
  box.innerHTML = '<h1>帳號與同步</h1><div id="o" style="margin-top:14px"></div><div id="f"></div><div id="g"></div>'; const o = $('#o', box), g = $('#g', box); let shown = '', bad = '', kin = '', boss = false;
  const fail = e => { bad = e.message; shown = ''; draw(cloud.S); }, home = me => { if (LOCKED && kin !== me) { kin = me; boss = false; family($('#f', box), me).then(b => { if (b && kin === me) { boss = true; draw(cloud.S); } }); } };
  // 用 Google 進來的，登出就是離開：連打開資料的鑰匙一起丟掉，回到門口
  const bye = async text => { if (how() === 'google') { await forget(); history.replaceState(null, '', './'); location.reload(); return; } kin = ''; $('#f', box).innerHTML = ''; if (text) toast(text); };
  const drop = () => cloud.drop().then(all => all ? bye('雲端資料已刪除') : fail(new Error('雲端資料已刪除。登入紀錄（只有信箱）太久以前建立的，要重新登入後再刪一次才會消失')), fail);
  function draw(S) {
    const c = count(snapshot(store).data), key = JSON.stringify([S, c, bad, boss]); if (key === shown) return; const err = bad || S.err; shown = key; bad = '';
    const list = x => UNIT.map(([k, t, u]) => `<tr><td>${t}</td>${x.map(v => `<td class="num">${v[k]} ${u}</td>`).join('')}</tr>`).join(''), msg = err ? `<p class="serious" role="alert" style="margin-bottom:12px">${esc(err)}</p>` : '';
    if (S.ask) {
      const events = S.ask.events;
      const changed = S.ask.changed ? '<p class="serious" role="alert">確認前有紀錄變動，請再看一次。</p>' : '';
      const warning = events ? `<p>同一天、同一檔股票的股利或分割可能重複。這台 ${events.here} 筆，雲端 ${events.there} 筆。</p>
        <ul>${events.labels.slice(0, 8).map(s => `<li>${esc(s)}</li>`).join('')}</ul>
        ${events.labels.length > 8 ? `<p>另有 ${events.labels.length - 8} 項，請在兩台的交易紀錄核對。</p>` : ''}
        <p>${events.same ? '兩邊的股數、價格、費稅和備註相同。重複入帳會改變庫存或損益。' : '兩邊的筆數或內容不同。請先到交易紀錄核對，重複的只在其中一台更正，然後再同步。'}</p>` : '';
      if (S.ask.linked && events) {
        o.innerHTML = `<div class="card"><h2 style="margin-top:0">股利或分割有沒有記兩次？</h2>${msg}${changed}${warning}
          <p class="row" style="margin-top:14px">${events.same ? '<button class="main" id="oneEvent">同一批，只留一份</button>' : ''}<button id="allEvents">不同筆，兩邊都留</button><a href="#log">查看交易紀錄</a></p>
          <p class="mute">選擇只影響上面這批股利或分割，平常的買賣不會合成一筆。</p></div>`;
        if (events.same) $('#oneEvent', o).onclick = () => cloud.run('eventsOne');
        twice($('#allEvents', o), '確定兩邊都要入帳', () => cloud.run('eventsAll'));
        return;
      }
      o.innerHTML = `<div class="card"><h2 style="margin-top:0">這台和雲端都有資料，要怎麼處理？</h2><div class="scroll"><table><tr><td></td><th>這台</th><th>雲端</th></tr>${list([S.ask.here, S.ask.there])}</table></div>${msg}${changed}${warning}${S.ask.twin ? `<p class="serious" style="margin-top:12px">有 ${S.ask.twin} 筆交易或股利兩邊一模一樣（日期、股票、種類、股數、價格、費稅及備註都相同），看起來是同一筆記了兩次。</p>` : ''}<p class="row" style="margin-top:14px"><button class="main" id="k1">${S.ask.twin ? '合併，相同的只留一份' : '合併兩邊的資料'}</button>${S.ask.twin ? '<button id="k4">合併，全部都留</button>' : ''}<button id="k2">只用雲端的</button><button id="k3">只用這台的</button></p><p class="mute" style="margin-top:8px">${events && !events.same ? '請先核對兩邊內容再選擇。' : S.ask.twin ? '同一筆才選「只留一份」。分開成交的兩筆請選「全部都留」。不確定時請先核對。' : '各自新增的交易會一起保留。同一編號的交易以較新的修改或刪除為準。'}最後兩個選項會刪掉另一邊的資料，救不回來。</p></div>`;
      $('#k1', o).onclick = () => cloud.run('both'); if (S.ask.twin) $('#k4', o).onclick = () => cloud.run('all'); twice($('#k2', o), '確定刪掉這台的，改用雲端', () => cloud.run('cloud')); twice($('#k3', o), '確定蓋掉雲端，改用這台', () => cloud.run('here')); return;
    }
    // 登入了，但沒有打開同步：這是預設，紀錄只留在這台
    if (S.kind === 'in' && !S.sync) {
      const mine = boss || how() !== 'google'; o.innerHTML = `<div class="card">${msg}<div class="row"><span class="av big">${esc([...S.who.email][0] || '我')}</span><p style="min-width:0;overflow-wrap:anywhere"><b>${esc(S.who.email)}</b><br><small>已登入。這個網站只有你的信箱</small></p></div><p style="margin-top:12px">你的自選、持股和筆記<b>只存在這台裝置</b>，${mine ? '沒有上傳' : '網站主人看不到'}。</p><p class="row" style="margin-top:14px"><button id="out">登出</button></p></div>
        <h2>換手機也想看到？</h2><div class="card"><p>打開同步，會把${UNIT.map(x => x[1]).join('、')}存一份到雲端，在別台登入就看得到。不開也能用全部功能。</p><p class="${mine ? 'mute' : 'serious'}" style="margin-top:10px">${mine ? '雲端是你自己的 Google 資料庫，其他人看不到。' : '雲端是網站主人的 Google 資料庫。其他人看不到，但網站主人在後台技術上看得到。介意就不要開，換手機時改用<a href="#set/data">備份檔</a>。'}</p><p style="margin-top:12px"><button id="syn">${mine ? '打開同步' : '我知道了，打開同步'}</button></p></div>
        <h2>不想用了</h2><div class="card"><p>刪掉你在這個網站的登入紀錄（信箱）。這台的紀錄不受影響。</p><p style="margin-top:10px"><button id="del">刪除登入紀錄</button></p></div>`;
      $('#out', o).onclick = () => cloud.signOut().then(() => bye(), fail); $('#syn', o).onclick = () => cloud.sync(true); twice($('#del', o), '確定刪除', drop); home(S.who.email); return;
    }
    if (S.kind === 'in') {
      const name = S.claude ? '你的 Claude 帳號' : S.who.name || S.who.email;
      o.innerHTML = `<div class="card">${msg}<div class="row"><span class="av big">${esc([...name][0] || '我')}</span><p><b>${esc(name)}</b><br><small>${S.claude ? '紀錄存在你的 Claude 帳號，只有你自己看得到' : esc(S.who.email)}</small></p></div><p style="margin-top:12px" role="status">${S.busy ? '同步中…' : err ? '這次沒有同步成功，資料都還在這台' : S.at ? `✓ 已同步（${when(S.at)}）` : '準備同步'}</p><p class="mute">改了東西，幾秒後會自動同步；在別台打開網頁時也會自動帶過去。沒有網路時照常記錄，連上後補同步。</p><p class="row" style="margin-top:14px"><button class="main" id="go" ${S.busy ? 'disabled' : ''}>立即同步</button>${S.claude ? '' : '<button id="stop">停止同步</button>'}<button id="out">${S.claude ? '停止同步' : '登出'}</button></p></div><h2>已同步的內容</h2><div class="card"><div class="scroll"><table>${list([c])}</table></div><p class="mute" style="margin-top:8px">畫線、風控規則和漲跌顏色也會一起同步。</p></div><h2>離開或刪除</h2><div class="card"><p>用的是別人的裝置，離開前把這台的資料清掉。雲端那份會留著，下次登入就回來。</p><p style="margin-top:10px"><button id="wipe">${S.claude ? '停止同步' : '登出'}並清除這台的資料</button></p><p style="margin-top:20px">不想再用雲端：把雲端那份永久刪除。這台的資料不受影響。</p><p style="margin-top:10px"><button id="del">刪除雲端資料</button></p></div>`;
      $('#go', o).onclick = () => cloud.run(); $('#out', o).onclick = () => cloud.signOut().then(() => bye(), fail); if (!S.claude) $('#stop', o).onclick = () => { cloud.sync(false); toast('已停止同步。雲端那份還在，重新打開就會接上'); };
      twice($('#wipe', o), '確定清除這台的資料', () => cloud.signOut(true).then(() => bye('已清除這台的資料'), fail)); twice($('#del', o), '確定永久刪除', drop); if (!S.claude) home(S.who.email); return;
    }
    const inApp = /Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent), off = S.kind === 'off';
    o.innerHTML = `<div class="card">${msg}<h2 style="margin-top:0">換手機、換電腦，都看得到自己的紀錄</h2><p>登入後可以打開同步：${UNIT.map(x => x[1]).join('、')}，還有畫線和風控規則。${LOCKED ? '網站主人登入後，還可以讓家人朋友用他們自己的 Google 帳號進來看。' : ''}</p><p style="margin-top:14px">${S.kind === 'wait' ? '<span role="status">確認登入狀態中…</span>' : off ? (S.claude ? '這個頁面現在連不到你的 Claude 儲存空間，紀錄會先存在這個瀏覽器。' : '這個網站還沒開啟 Google 登入，紀錄目前只存在這個瀏覽器。') : `<button class="main" id="in">${S.claude ? '開始同步' : '用 Google（Gmail）登入'}</button>`}</p>${inApp && !off ? '<p class="serious" style="margin-top:10px">Google 不允許在 LINE、Facebook 裡面登入。請用右上角選單改在 Safari 或 Chrome 開啟。</p>' : ''}${S.claude ? '' : '<ul class="tick" style="margin-top:14px"><li>只看你的信箱。看不到你的信件和聯絡人，也不會寄信</li><li>登入之後，紀錄還是只留在這台，除非你自己打開同步</li><li>不登入也能用全部功能，紀錄就只留在這台</li><li>這裡只做紀錄，不會連到證券帳戶，也不能下單</li></ul>'}</div>${off || c.tx + c.watch + c.notes + c.scr ? `<h2>這台現在有的紀錄</h2><div class="card"><div class="scroll"><table>${list([c])}</table></div><p class="mute" style="margin-top:8px">沒有登入時，換裝置前可以到<a href="#set/data">設定</a>下載備份。</p></div>` : ''}`;
    const b = $('#in', o); if (b) b.onclick = () => { b.disabled = true; cloud.signIn().catch(e => { b.disabled = false; fail(e); }); };
    if (!g.innerHTML && !S.claude) guide(off);
  }
  // 網站主人做一次的設定
  function guide(off) {
    const url = cloud.home();
    g.innerHTML = `<h2>網站主人：${off ? '開啟' : '更改'} Google 登入</h2><details class="card" ${off ? 'open' : ''}><summary>設定步驟（只做一次，免費，不用綁信用卡）</summary><ol class="steps"><li><b>建立 Firebase 專案。</b>用你要當<b>管理員</b>的 Gmail 打開 ${link('https://console.firebase.google.com/', 'Firebase 主控台')}，按「建立專案」，名稱隨意，Google Analytics 可以關掉。</li><li><b>開啟 Google 登入。</b>左邊選單找 Authentication（可能收在 Security 裡）→ 開始使用 → Sign-in method → Google → 啟用，選自己的信箱當支援信箱，按儲存。家人沒有 Gmail 的話，同一頁再啟用「電子郵件／密碼」（Email/Password），他們就能用其他信箱註冊。</li><li><b>建立資料庫。</b>左邊選單找 Firestore（可能收在 Databases &amp; Storage 裡）→ 建立資料庫。問到版本選 Standard，位置選 asia-east1（台灣），用正式版（production）模式。建好後打開「規則」分頁，整份換成下面這段，按「發布」。這段規則決定<b>誰是管理員</b>、誰能進來，也讓每個人只能看自己的紀錄。<label for="cb" style="margin-top:8px">管理員的 Gmail（就是你自己的。只用來填進規則，不會上傳）<input id="cb" type="email" autocomplete="email" placeholder="名字@gmail.com"></label><button id="cr" style="margin-top:8px">複製存取規則</button></li><li><b>拿到設定值。</b>左上齒輪 → 專案設定 → 最下面「你的應用程式」按網頁圖示 <code>&lt;/&gt;</code> 註冊，把畫面上 <code>firebaseConfig</code> 那段複製起來。</li><li><b>允許這個網址登入。</b>打開 ${link('https://console.cloud.google.com/apis/credentials', 'Google Cloud 憑證頁')}（上方要選同一個專案），點「OAuth 2.0 用戶端 ID」裡的網頁用戶端。在「已授權的重新導向 URI」新增下面這個網址並儲存，再複製同一頁的「用戶端 ID」。<br><code id="ru">${esc(url)}</code><br><button id="cu" style="margin-top:8px">複製網址</button></li></ol><form id="cf" style="margin-top:14px"><label for="ct">把 firebaseConfig 那段和用戶端 ID 都貼在這裡<textarea id="ct" rows="6" spellcheck="false" autocomplete="off" placeholder="apiKey: &quot;…&quot;, projectId: &quot;…&quot;&#10;…apps.googleusercontent.com"></textarea></label><p style="margin-top:12px"><button class="main">儲存設定</button></p><div id="cm" aria-live="polite"></div></form></details>`;
    $('#cr', g).onclick = () => { const m = $('#cb', g).value.trim().toLowerCase(); if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(m)) return toast('先在上面填管理員的 Gmail'); copy(RULES.replace('你的信箱@gmail.com\'; }', `${m}'; }`), '已複製，貼到 Firebase 的「規則」分頁'); }; $('#cu', g).onclick = () => copy(url, '已複製網址');
    $('#cf', g).onsubmit = e => {
      e.preventDefault(); const c = readConfig($('#ct', g).value), miss = [['apiKey', 'apiKey'], ['projectId', 'projectId'], ['clientId', '用戶端 ID（結尾是 apps.googleusercontent.com）']].filter(([k]) => !c[k]).map(x => x[1]), m = $('#cm', g);
      if (miss.length || !ready(c)) { m.innerHTML = `<p class="serious" style="margin-top:10px">${miss.length ? `還少了：${miss.join('、')}` : '格式不對，請重新複製整段'}</p>`; return; }
      const file = `export const CLOUD = {\n  apiKey: '${c.apiKey}',\n  projectId: '${c.projectId}',\n  clientId: '${c.clientId}',\n};\n`;
      m.innerHTML = `<p style="margin-top:12px">✓ 這個瀏覽器可以登入了。請到最上面，用管理員的 Gmail 登入，再到「家人朋友」輸入一次網站密碼。看到「你是管理員」就完成了。Google 那邊的網址設定有時要等幾分鐘才生效。</p><p style="margin-top:10px">想讓你的手機和家人朋友也能登入，把下面這段<b>貼給 Claude</b>，請它放進 <code>web/config.js</code>。這三個值是公開的識別碼，不是密碼，可以貼：</p><pre class="code">${esc(file)}</pre><p><button type="button" id="cc">複製</button></p>`; $('#cc', g).onclick = () => copy(file); cloud.setup(c); scrollTo(0, 0); toast('設定完成，可以登入了');
    };
  }
  const stop = cloud.watch(draw); return stop;
}
