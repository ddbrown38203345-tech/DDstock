// 帳號與同步：登入、同步狀態、登出、刪除雲端資料。網站還沒設定時，教管理者怎麼開
import { $, esc, store, copy, toast } from '../util.js';
import * as cloud from '../cloud.js';
import { count } from '../core/merge.js';
import { snapshot } from '../core/sync.js';
import { ready, readConfig } from '../core/google.js';

const UNIT = [['tx', '買賣與股利紀錄', '筆'], ['memo', '個股計畫與停損', '檔'], ['notes', '策略與筆記', '則'], ['scr', '自訂選股', '組'], ['watch', '自選', '檔'], ['al', '提醒', '個'], ['sim', '模擬帳戶的單', '張']];
const when = t => new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
// 和 firebase/firestore.rules 相同，測試會核對
export const RULES = `rules_version = '2';
// DDstock 雲端同步的存取規則：每個人只能讀寫自己的那一份。
// 用法：Firebase 主控台 → Firestore Database → 規則，整份貼上後按「發布」。
service cloud.firestore {
  match /databases/{database}/documents {
    function mine(uid) {
      return request.auth != null && request.auth.uid == uid
        // 只想給自己用時，把下一行開頭的兩條斜線拿掉，換成自己的 Gmail
        // && request.auth.token.email in ['你的信箱@gmail.com']
        && request.auth.token.email_verified == true;
    }
    function ok() {
      let d = request.resource.data;
      return d.keys().hasOnly(['d', 'v']) && d.keys().hasAll(['d', 'v'])
        && d.v == 1 && d.d is string && d.d.size() < 900000;
    }
    match /users/{uid} {
      allow get, delete: if mine(uid);
      allow create, update: if mine(uid) && ok();
    }
  }
}
`;
// 按兩次才執行，避免誤觸
const twice = (b, text, fn) => { b.onclick = () => { if (b.dataset.sure) return fn(); const old = b.textContent; b.dataset.sure = 1; b.textContent = text; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = old; } }, 5000); }; };

export default function (box) {
  box.innerHTML = '<h1>帳號與同步</h1><div id="o" style="margin-top:14px"></div><div id="g"></div>'; const o = $('#o', box), g = $('#g', box); let shown = '', bad = '';
  const fail = e => { bad = e.message; shown = ''; draw(cloud.S); };
  function draw(S) {
    const c = count(snapshot(store).data), key = JSON.stringify([S, c, bad]); if (key === shown) return; const err = bad || S.err; shown = key; bad = '';
    const list = x => UNIT.map(([k, t, u]) => `<tr><td>${t}</td>${x.map(v => `<td class="num">${v[k]} ${u}</td>`).join('')}</tr>`).join(''), msg = err ? `<p class="serious" role="alert" style="margin-bottom:12px">${esc(err)}</p>` : '';
    if (S.ask) {
      o.innerHTML = `<div class="card"><h2 style="margin-top:0">這台和雲端都有資料，要怎麼處理？</h2><div class="scroll"><table><tr><td></td><th>這台</th><th>雲端</th></tr>${list([S.ask.here, S.ask.there])}</table></div>${msg}${S.ask.twin ? `<p class="serious" style="margin-top:12px">有 ${S.ask.twin} 筆買賣兩邊一模一樣（日期、股票、股數、價格都相同），看起來是同一筆記了兩次。</p>` : ''}<p class="row" style="margin-top:14px"><button class="main" id="k1">${S.ask.twin ? '合併，相同的只留一份' : '合併，兩邊都留'}</button>${S.ask.twin ? '<button id="k4">合併，全部都留</button>' : ''}<button id="k2">只用雲端的</button><button id="k3">只用這台的</button></p><p class="mute" style="margin-top:8px">${S.ask.twin ? '不確定就選第一個。真的買了兩次一樣的才選「全部都留」。' : '不確定就選合併，不會少任何一筆。'}最後兩個選項會刪掉另一邊的資料，救不回來。</p></div>`;
      $('#k1', o).onclick = () => cloud.run('both'); if (S.ask.twin) $('#k4', o).onclick = () => cloud.run('all'); twice($('#k2', o), '確定刪掉這台的，改用雲端', () => cloud.run('cloud')); twice($('#k3', o), '確定蓋掉雲端，改用這台', () => cloud.run('here')); return;
    }
    if (S.kind === 'in') {
      const name = S.claude ? '你的 Claude 帳號' : S.who.name || S.who.email;
      o.innerHTML = `<div class="card">${msg}<div class="row"><span class="av big">${esc([...name][0] || '我')}</span><p><b>${esc(name)}</b><br><small>${S.claude ? '紀錄存在你的 Claude 帳號，只有你自己看得到' : esc(S.who.email)}</small></p></div><p style="margin-top:12px" role="status">${S.busy ? '同步中…' : err ? '這次沒有同步成功，資料都還在這台' : S.at ? `✓ 已同步（${when(S.at)}）` : '準備同步'}</p><p class="mute">改了東西，幾秒後會自動同步；在別台打開網頁時也會自動帶過去。沒有網路時照常記錄，連上後補同步。</p><p class="row" style="margin-top:14px"><button class="main" id="go" ${S.busy ? 'disabled' : ''}>立即同步</button><button id="out">${S.claude ? '停止同步' : '登出'}</button></p></div><h2>已同步的內容</h2><div class="card"><div class="scroll"><table>${list([c])}</table></div><p class="mute" style="margin-top:8px">畫線、風控規則和漲跌顏色也會一起同步。</p></div><h2>離開或刪除</h2><div class="card"><p>用的是別人的裝置，離開前把這台的資料清掉。雲端那份會留著，下次登入就回來。</p><p style="margin-top:10px"><button id="wipe">${S.claude ? '停止同步' : '登出'}並清除這台的資料</button></p><p style="margin-top:20px">不想再用雲端：把雲端那份永久刪除。這台的資料不受影響。</p><p style="margin-top:10px"><button id="del">刪除雲端資料</button></p></div>`;
      $('#go', o).onclick = () => cloud.run(); $('#out', o).onclick = () => cloud.signOut().catch(fail); twice($('#wipe', o), '確定清除這台的資料', () => cloud.signOut(true).then(() => toast('已清除這台的資料'), fail)); twice($('#del', o), '確定永久刪除', () => cloud.drop().then(all => toast(all ? '雲端資料已刪除' : '雲端資料已刪除。登入紀錄（只有信箱）要重新登入後再刪一次才會消失'), fail)); return;
    }
    const inApp = /Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent), off = S.kind === 'off';
    o.innerHTML = `<div class="card">${msg}<h2 style="margin-top:0">換手機、換電腦，都看得到自己的紀錄</h2><p>登入後會自動同步：${UNIT.map(x => x[1]).join('、')}，還有畫線和風控規則。</p><p style="margin-top:14px">${S.kind === 'wait' ? '<span role="status">確認登入狀態中…</span>' : off ? (S.claude ? '這個頁面現在連不到你的 Claude 儲存空間，紀錄會先存在這個瀏覽器。' : '這個網站還沒開啟 Google 登入，紀錄目前只存在這個瀏覽器。') : `<button class="main" id="in">${S.claude ? '開始同步' : '用 Google（Gmail）登入'}</button>`}</p>${inApp && !off ? '<p class="serious" style="margin-top:10px">Google 不允許在 LINE、Facebook 裡面登入。請用右上角選單改在 Safari 或 Chrome 開啟。</p>' : ''}${S.claude ? '' : '<ul class="tick" style="margin-top:14px"><li>只會看到你的名字和信箱，看不到你的信件，也不會寄信</li><li>紀錄存在網站管理者的 Google 資料庫。別的使用者看不到，但管理者在後台技術上看得到</li><li>不登入也能用全部功能，紀錄就只留在這台</li><li>這裡只做紀錄，不會連到證券帳戶，也不能下單</li></ul>'}</div>${off || c.tx + c.watch + c.notes + c.scr ? `<h2>這台現在有的紀錄</h2><div class="card"><div class="scroll"><table>${list([c])}</table></div><p class="mute" style="margin-top:8px">沒有登入時，換裝置前可以到<a href="#set">設定</a>下載備份。</p></div>` : ''}`;
    const b = $('#in', o); if (b) b.onclick = () => { b.disabled = true; cloud.signIn().catch(e => { b.disabled = false; fail(e); }); };
    if (!g.innerHTML && !S.claude) guide(off);
  }
  // 網站管理者做一次的設定
  function guide(off) {
    const url = cloud.home();
    g.innerHTML = `<h2>網站管理者：${off ? '開啟' : '更改'} Google 登入</h2><details class="card" ${off ? 'open' : ''}><summary>設定步驟（只做一次，免費，不用綁信用卡）</summary><ol class="steps"><li><b>建立 Firebase 專案。</b>打開 ${link('https://console.firebase.google.com/', 'Firebase 主控台')}，用你的 Google 帳號登入，按「建立專案」，名稱隨意，Google Analytics 可以關掉。</li><li><b>開啟 Google 登入。</b>左邊選單找 Authentication → 開始使用 → Sign-in method → Google → 啟用，選自己的信箱當支援信箱，按儲存。</li><li><b>建立資料庫。</b>左邊選單找 Firestore Database → 建立資料庫，位置選 asia-east1（台灣），用正式版模式。建好後打開「規則」分頁，整份換成下面這段，按「發布」。這段規則讓每個人只能看自己的資料。<br><button id="cr" style="margin-top:8px">複製存取規則</button></li><li><b>拿到設定值。</b>左上齒輪 → 專案設定 → 最下面「你的應用程式」按網頁圖示 <code>&lt;/&gt;</code> 註冊，把畫面上 <code>firebaseConfig</code> 那段複製起來。</li><li><b>允許這個網址登入。</b>打開 ${link('https://console.cloud.google.com/apis/credentials', 'Google Cloud 憑證頁')}（上方要選同一個專案），點「OAuth 2.0 用戶端 ID」裡的網頁用戶端。在「已授權的重新導向 URI」新增下面這個網址並儲存，再複製同一頁的「用戶端 ID」。<br><code id="ru">${esc(url)}</code><br><button id="cu" style="margin-top:8px">複製網址</button></li></ol><form id="cf" style="margin-top:14px"><label for="ct">把 firebaseConfig 那段和用戶端 ID 都貼在這裡<textarea id="ct" rows="6" spellcheck="false" autocomplete="off" placeholder="apiKey: &quot;…&quot;, projectId: &quot;…&quot;&#10;…apps.googleusercontent.com"></textarea></label><p style="margin-top:12px"><button class="main">儲存設定</button></p><div id="cm" aria-live="polite"></div></form></details>`;
    $('#cr', g).onclick = () => copy(RULES, '已複製規則'); $('#cu', g).onclick = () => copy(url, '已複製網址');
    $('#cf', g).onsubmit = e => {
      e.preventDefault(); const c = readConfig($('#ct', g).value), miss = [['apiKey', 'apiKey'], ['projectId', 'projectId'], ['clientId', '用戶端 ID（結尾是 apps.googleusercontent.com）']].filter(([k]) => !c[k]).map(x => x[1]), m = $('#cm', g);
      if (miss.length || !ready(c)) { m.innerHTML = `<p class="serious" style="margin-top:10px">${miss.length ? `還少了：${miss.join('、')}` : '格式不對，請重新複製整段'}</p>`; return; }
      const file = `export const CLOUD = {\n  apiKey: '${c.apiKey}',\n  projectId: '${c.projectId}',\n  clientId: '${c.clientId}',\n};\n`;
      m.innerHTML = `<p style="margin-top:12px">✓ 這個瀏覽器可以登入了，請到最上面按登入試試看。Google 那邊的網址設定有時要等幾分鐘才生效。</p><p style="margin-top:10px">想讓手機和其他裝置也能登入，把下面這段貼到專案的 <code>web/config.js</code>（這三個值是公開的識別碼，不是密碼）：</p><pre class="code">${esc(file)}</pre><p><button type="button" id="cc">複製</button></p>`; $('#cc', g).onclick = () => copy(file); cloud.setup(c); scrollTo(0, 0); toast('設定完成，可以登入了');
    };
  }
  const stop = cloud.watch(draw); return stop;
}
