// 帳號：登入、要不要同步、雲端用了多少、登出所有裝置、刪除雲端資料。還沒設定 Google 登入時，教怎麼開
import { $, $$, esc, store, copy, toast } from '../util.js';
import { GUEST, LOCKED, byLink, byPassword, forget, how, linkOf, rawKey } from '../lock.js';
import * as cloud from '../cloud.js';
import { count, encode } from '../core/merge.js';
import { ROOM, bytes, snapshot } from '../core/sync.js';
import { MAX_ALARMS, caps } from '../core/backup.js';
import { mailsIn, ready, readConfig } from '../core/google.js';

// 名稱、單位、最多幾個。個股計畫的上限在 core/backup.js 的 listLimit
const UNIT = [['tx', '買賣與股利紀錄', '筆', caps.tx[0]], ['memo', '個股計畫與停損', '檔', 1000], ['notes', '策略與筆記', '則', caps.notes[0]], ['scr', '自訂選股', '組', caps.scr[0]], ['watch', '自選', '檔'], ['al', '提醒', '個', MAX_ALARMS], ['sim', '模擬帳戶的單', '張', caps.sim[0]]];
const kb = b => b < 1000 ? '不到 1 KB' : `${(b / 1000).toLocaleString('zh-TW', { maximumFractionDigits: b < 1e5 ? 1 : 0 })} KB`;
// 複製給 Firebase 的規則：把信箱填好
const myRules = mail => RULES.replace("'你的信箱@gmail.com'", `'${mail}'`);
const when = t => new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const link2 = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
// 和 firebase/firestore.rules 相同，測試會核對
export const RULES = `rules_version = '2';
// DDstock 的雲端規則：用專用連結進來過、或由自己另一個 Gmail 加進來的才進得來，進來的權限都一樣，各存各的紀錄，互相讀不到。其他人登入，什麼都讀不到也寫不進去。
// GitHub 裡設了 FIREBASE_KEY 的話，每次發布會自己把這一份放上去，不用手動貼。
// 沒有設的話：把「你的信箱@gmail.com」換成你自己的 Gmail（全部小寫），整份貼到 Firebase 主控台 → Firestore Database → 規則，按「發布」。
service cloud.firestore {
  match /databases/{database}/documents {
    function mail() { return request.auth.token.email.lower(); }
    function out() { return /databases/$(database)/documents/out/$(request.auth.uid); }
    // 只認用 Google 登入、信箱確認過的，免得有人拿你的信箱另外設一組密碼。按過「登出所有裝置」的，在那之前登入的都不算
    function signed() {
      return request.auth != null && request.auth.token.email_verified == true && request.auth.token.firebase.sign_in_provider == 'google.com'
        && (!exists(out()) || get(out()).data.at <= request.auth.token.auth_time);
    }
    function member() { return signed() && (mail() == '你的信箱@gmail.com' || exists(/databases/$(database)/documents/members/$(mail()))); }
    // 進得來的 Gmail。要加進來，得交出專用連結裡的那把鑰匙：加自己，或由已經進得來的加另一個
    match /members/{email} {
      allow get, list, delete: if member();
      allow create: if signed() && (email == mail() || member() && email == email.lower() && email.matches('[^@/ ]+@[^@/ ]+[.][^@/ ]+') && email.size() < 100)
        && request.resource.data.keys().hasOnly(['v', 'k']) && request.resource.data.k == get(/databases/$(database)/documents/site/key).data.k;
    }
    // 盤中快照：GitHub 在開盤日放上來，內容和看盤資料一樣上了鎖。只能讀，網頁改不了
    match /site/{id} {
      allow get: if id in ['live', 'tick', 'us'] && member();
    }
    // 富果行情金鑰：在網頁貼一次，每個進得來的 Gmail 都能用。內容用看盤資料的鑰匙上了鎖
    match /site/fg {
      allow get, delete: if member();
      allow create, update: if member() && request.resource.data.keys().hasOnly(['d', 'v']) && request.resource.data.v == 1
        && request.resource.data.d is string && request.resource.data.d.size() < 1000;
    }
    // 打開真實行情的鑰匙。同一份裡的手機通知主題和網站網址由 GitHub 放，網頁改不了
    match /site/key {
      allow get: if member();
      function mine() { return request.resource.data.k is string && request.resource.data.k.size() < 60; }
      allow create: if member() && mine() && request.resource.data.keys().hasOnly(['k', 'v']);
      allow update: if member() && mine() && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['k', 'v']);
    }
    // 登出所有裝置的時間：只能往後改，不能寫成未來，也不能刪
    match /out/{uid} {
      allow get: if request.auth != null && request.auth.uid == uid;
      allow create, update: if member() && request.auth.uid == uid && request.resource.data.keys().hasOnly(['at']) && request.resource.data.at is int
        && request.resource.data.at <= request.time.toMillis() / 1000 && (resource == null || request.resource.data.at >= resource.data.at);
    }
    // 手機通知要盯的提醒和停損：每個帳號一份，GitHub 會來讀
    match /push/{uid} {
      allow get, delete: if signed() && request.auth.uid == uid;
      allow create, update: if member() && request.auth.uid == uid && request.resource.data.keys().hasOnly(['d', 'u', 'n', 'ack', 'got'])
        && request.resource.data.d is string && request.resource.data.d.size() < 60000 && request.resource.data.u is int && request.resource.data.n is string && request.resource.data.n.size() < 40;
    }
    // 每個帳號自己的紀錄：別的帳號讀不到，大小也有上限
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
  if (GUEST) { box.innerHTML = '<h1>帳號與同步</h1><div class="card" style="margin-top:14px"><h2 style="margin-top:0">你現在是訪客</h2><p>沒有建立帳號，也沒有上傳任何資料。這裡可以隨意按、隨意記，都只是示範，不會和正式的紀錄混在一起。</p><p style="margin-top:10px">數字是編的示意資料。真實行情的來源不准公開，所以這裡不放。</p><p class="row" style="margin-top:14px"><a class="btn main" href="./">回到登入畫面</a></p></div>'; return; }
  box.innerHTML = '<h1>帳號與同步</h1><div id="o" style="margin-top:14px"></div><div id="f"></div><div id="g"></div>'; const o = $('#o', box), f = $('#f', box), g = $('#g', box); let shown = '', bad = '', kin = '', log = null, site = null, list = [];
  const fail = e => { bad = e.message; shown = ''; draw(cloud.S); }, home = me => { if (kin === me) return; kin = me; more(); if (LOCKED) connect(); cloud.info().then(r => { log = r; more(); }, () => {}); };
  // 登出：換回沒有登入的那一份紀錄，所以要重新載入。只靠 Google 進來的，連打開資料的鑰匙一起丟掉，回到門口
  const bye = async text => { if (cloud.S.claude) { if (text) toast(text); return; } const out = how() === 'google'; if (text) cloud.note(text); if (out) await forget(); history.replaceState(null, '', out ? './' : '#acct'); location.reload(); };
  const drop = () => cloud.drop().then(all => bye(all ? '雲端的紀錄和登入紀錄都刪掉了。這台的還在，用同一個 Gmail 登入就看得到' : '雲端的紀錄刪掉了。登入紀錄（只有信箱）太久以前建立的，要重新登入再刪一次才會消失'), fail);
  // 這台登入過的其他 Gmail，按一下就切換
  const rest = () => { const l = cloud.others(); return !l.length ? '' : `<h2>其他 Gmail</h2><div class="card"><p>每個 Gmail 各有一份自己的紀錄，不會混在一起。</p>${l.map(a => `<p class="row between" style="margin-top:12px;gap:8px"><span style="min-width:0;overflow-wrap:anywhere">${esc(a.email)}</span><span class="row" style="gap:8px"><button data-to="${esc(a.uid)}">切換</button><button class="text" data-part="${esc(a.uid)}">移出這台</button></span></p>`).join('')}<small style="display:block;margin-top:10px">移出之後，這台的紀錄還在，用那個 Gmail 登入就看得到。</small></div>`; };
  // 換一個 Gmail：這台有鑰匙，新的那個會自己加進來。先登出就沒有鑰匙了，所以只靠 Google 進來的，登出前先說一聲
  const swap = '<button id="more">換一個 Gmail</button>', out = () => { const b = $('#out', o), go = () => cloud.signOut().then(() => bye(), fail); if (cloud.S.claude || how() !== 'google') { b.onclick = go; return; } twice(b, '還是要登出', go); b.addEventListener('click', () => { if (b.isConnected) $('#om', o).textContent = '換 Gmail 不用登出。按「換一個 Gmail」可直接加入新帳號，登出後要再確認。'; }); };
  const wire = () => {
    for (const b of $$('[data-to]', o)) b.onclick = () => { b.disabled = true; cloud.change(b.dataset.to); };
    for (const b of $$('[data-part]', o)) twice(b, '確定移出', () => { cloud.part(b.dataset.part); shown = ''; draw(cloud.S); });
    const b = $('#more', o); if (b) b.onclick = () => { b.disabled = true; cloud.signIn().catch(e => { b.disabled = false; fail(e); }); };
  };
  function draw(S) {
    const c = count(snapshot(store).data), key = JSON.stringify([S, c, bad]); if (key === shown) return; const error = bad || S.err;
    const err = error?.startsWith('連不到雲端') && !S.sync ? '連不到雲端。連線後請重新登入。' : error;
    shown = key; bad = '';
    const list = x => UNIT.map(([k, t, u]) => `<tr><td>${t}</td>${x.map(v => `<td class="num">${v[k]} ${u}</td>`).join('')}</tr>`).join(''), room = () => {
      const b = bytes(encode(snapshot(store))), p = b / ROOM * 100; return `<h2>雲端容量</h2><div class="card"><p>${S.sync ? '已用' : '打開同步的話，會用掉'} <b>${kb(b)}</b>，一個帳號最多 ${kb(ROOM)}（${p < 1 ? '不到 1' : Math.ceil(p)}%）</p><div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, Math.max(1, p)).toFixed(1)}%"></i></div><details style="margin-top:12px"><summary>每一種各有多少、最多幾筆</summary><div class="scroll"><table><thead><tr><th></th><th>現在</th><th>上限</th></tr></thead><tbody>${UNIT.map(([k, t, u, m]) => `<tr><td>${t}</td><td class="num">${c[k].toLocaleString('zh-TW')} ${u}</td><td class="num">${m ? `${m.toLocaleString('zh-TW')} ${u}` : '每組 300 檔'}</td></tr>`).join('')}</tbody></table></div><small>畫線、風控規則和漲跌顏色也算在裡面。快滿時會先擋下來，不會丟掉舊的。</small></details></div>`;
    }, msg = err ? `<p class="serious" role="alert" style="margin-bottom:12px">${esc(err)}</p>` : '';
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
      o.innerHTML = `<div class="card">${msg}<div class="row"><span class="av big">${esc([...S.who.email][0] || '我')}</span><p style="min-width:0;overflow-wrap:anywhere"><b>${esc(S.who.email)}</b><br><small>已登入</small></p></div><p style="margin-top:12px">你的自選、持股和筆記<b>只存在這台裝置</b>，沒有上傳。</p><p class="row" style="margin-top:14px">${swap}<button id="out">登出</button></p><small id="om" role="status"></small></div>${rest()}
        <h2>換手機也想看到？</h2><div class="card"><p>打開同步，會把${UNIT.map(x => x[1]).join('、')}存一份到你自己的 Google 資料庫，在別台登入就看得到。不開也能用全部功能。</p><p style="margin-top:12px"><button class="main" id="syn">打開同步</button></p></div>${room()}
        <h2>不想用了</h2><div class="card"><p>刪掉這個網站的登入紀錄（信箱）和雲端的紀錄。這台的紀錄不受影響。</p><p style="margin-top:10px"><button id="del">刪除登入紀錄</button></p></div>`;
      out(); $('#syn', o).onclick = () => cloud.sync(true); twice($('#del', o), '確定刪除', drop); wire(); home(S.who.email); return;
    }
    if (S.kind === 'in') {
      const name = S.claude ? '你的 Claude 帳號' : S.who.name || S.who.email;
      o.innerHTML = `<div class="card">${msg}<div class="row"><span class="av big">${esc([...name][0] || '我')}</span><p style="min-width:0;overflow-wrap:anywhere"><b>${esc(name)}</b><br><small>${S.claude ? '紀錄存在你的 Claude 帳號，只有你自己看得到' : S.who.name ? esc(S.who.email) : '已登入，同步打開中'}</small></p></div><p style="margin-top:12px" role="status">${S.busy ? '同步中…' : err ? '這次沒有同步成功，資料都還在這台' : S.at ? `✓ 已同步（${when(S.at)}）` : '準備同步'}</p><p class="mute">改了東西，幾秒後會自動同步；在別台打開網頁時也會自動帶過去。沒有網路時照常記錄，連上後補同步。</p><p class="row" style="margin-top:14px"><button class="main" id="go" ${S.busy ? 'disabled' : ''}>立即同步</button>${S.claude ? '' : `<button id="stop">停止同步</button>${swap}`}<button id="out">${S.claude ? '停止同步' : '登出'}</button></p><small id="om" role="status"></small></div>${S.claude ? '' : rest()}${S.claude ? `<h2>已同步的內容</h2><div class="card"><div class="scroll"><table>${list([c])}</table></div><p class="mute" style="margin-top:8px">畫線、風控規則和漲跌顏色也會一起同步。</p></div>` : room()}<h2>離開或刪除</h2><div class="card"><p>用的是別人的裝置，離開前把${S.claude ? '' : '這個 Gmail 在'}這台的資料清掉。雲端那份會留著，下次登入就回來。</p><p style="margin-top:10px"><button id="wipe">${S.claude ? '停止同步' : '登出'}並清除這台的資料</button></p><p style="margin-top:20px">不想再用雲端：把雲端那份永久刪除。這台的資料不受影響。</p><p style="margin-top:10px"><button id="del">刪除雲端資料</button></p></div>`;
      $('#go', o).onclick = () => cloud.run(); out(); if (!S.claude) $('#stop', o).onclick = () => { cloud.sync(false); toast('已停止同步。雲端那份還在，重新打開就會接上'); };
      twice($('#wipe', o), '確定清除這台的資料', () => cloud.signOut(true).then(() => bye('已清除這台的資料'), fail)); twice($('#del', o), '確定永久刪除', drop); if (!S.claude) { wire(); home(S.who.email); } return;
    }
    const inApp = /Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent), off = S.kind === 'off', lost = store.get('space', null)?.email;
    o.innerHTML = `<div class="card">${msg || (lost ? `<p class="serious" role="alert" style="margin-bottom:12px">${esc(lost)} 的登入已經失效，重新登入就會接著同步。下面是它存在這台的紀錄。</p>` : '')}<h2 style="margin-top:0">換手機、換電腦，都看得到自己的紀錄</h2><p>登入後可以打開同步：${UNIT.map(x => x[1]).join('、')}，還有畫線和風控規則。</p><p style="margin-top:14px">${S.kind === 'wait' ? '<span role="status">確認登入狀態中…</span>' : off ? (S.claude ? '這個頁面現在連不到你的 Claude 儲存空間，紀錄會先存在這個瀏覽器。' : '這個網站還沒開啟 Google 登入，紀錄目前只存在這個瀏覽器。') : `<button class="main" id="in">${S.claude ? '開始同步' : '用 Google（Gmail）登入'}</button>`}</p>${inApp && !off ? '<p class="serious" style="margin-top:10px">Google 不允許在 LINE、Facebook 裡面登入。請用右上角選單改在 Safari 或 Chrome 開啟。</p>' : ''}${S.claude ? '' : '<ul class="tick" style="margin-top:14px"><li>每個 Gmail 各有一份自己的紀錄，換帳號就換成那個帳號的</li><li>只看你的信箱。看不到你的信件和聯絡人，也不會寄信</li><li>登入之後，紀錄還是只留在這台，除非你自己打開同步</li><li>不登入也能用全部功能，紀錄就只留在這台</li><li>這裡只做紀錄，不會連到證券帳戶，也不能下單</li></ul>'}</div>${off || c.tx + c.watch + c.notes + c.scr ? `<h2>這台現在有的紀錄</h2><div class="card"><div class="scroll"><table>${list([c])}</table></div><p class="mute" style="margin-top:8px">沒有登入時，換裝置前可以到<a href="#set/data">設定</a>下載備份。</p></div>` : ''}`;
    const b = $('#in', o); if (b) b.onclick = () => { b.disabled = true; cloud.signIn().catch(e => { b.disabled = false; fail(e); }); };
    if (!g.innerHTML && off && !S.claude) guide(); if (!off && LOCKED && rawKey() && kin !== '-') { kin = '-'; g.innerHTML = share(); wireShare(); }
  }
  // 專用連結
  const link = () => linkOf(site?.url || cloud.home(), rawKey());
  const share = () => !rawKey() ? '' : `<h2>專用連結</h2><div class="card"><p>打開就是真實行情，不用登入、不用密碼。存成書籤，或傳給自己，換手機也能用。</p><p class="row" style="margin-top:12px"><button class="main" id="lc">複製專用連結</button></p>${site?.url && new URL(site.url).origin !== location.origin ? `<p style="margin-top:12px">新的網址是 <b>${esc(new URL(site.url).host)}</b>。紀錄不會自己跟過去：先在這裡打開同步，再到新網址用同一個 Gmail 登入；或用<a href="#set/data">備份檔</a>搬。</p>` : ''}<small style="display:block;margin-top:12px">拿到連結的人都看得到真實行情，還能把自己的 Gmail 加進來，所以不要貼出去。連結裡沒有你的持股和筆記。外流的話，換掉網站密碼，舊連結就失效。</small></div>`;
  const wireShare = () => { const b = $('#lc', g); if (b) b.onclick = () => copy(link(), '已複製，存成書籤就好'); };
  // 把自己的其他 Gmail 加進來：加過的在任何一台用 Google 登入，都直接看到真實行情
  const invite = far => `<h2>讓我的其他 Gmail 也能登入</h2><div class="card"><p>一次可以貼好幾個。加過一次，在任何一台登入都直接看到真實行情。</p><form id="iv" style="margin-top:12px"><label for="im">你的其他 Gmail<textarea id="im" rows="2" spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="一行一個，或用空格隔開"></textarea></label><p style="margin-top:12px"><button class="main">加進來</button></p><p class="serious" role="alert" style="margin-top:10px"></p></form>${far.length ? `<details style="margin-top:14px"><summary>已經加進來的（${far.length} 個）</summary>${far.map(({ mail: m }) => `<p class="row between" style="margin-top:10px;gap:8px"><span style="min-width:0;overflow-wrap:anywhere">${esc(m)}</span><button data-off="${esc(m)}">移除</button></p>`).join('')}<small>看到不認識的，除了移除，也要換掉網站密碼，舊的專用連結才會失效。</small></details>` : ''}</div>`;
  function wireInvite(typed) {
    const v = $('#iv', g); if (!v) return; const t = $('#im', v), say = $('[role=alert]', v); t.value = typed;
    v.onsubmit = async e => {
      e.preventDefault(); const b = $('button', v), { all, odd } = mailsIn(t.value); say.textContent = ''; if (!all.length && !odd.length) return t.focus();
      if (odd.length) { say.textContent = `這不像信箱：${odd.slice(0, 3).join('、')}`; return; } if (all.length > 30) { say.textContent = '一次最多加 30 個'; return; } b.disabled = true;
      try { list = await cloud.invite(all); t.value = ''; more(); toast(`加進來了：${all.length} 個`); } catch (x) { b.disabled = false; if (x.status === 403) { say.innerHTML = '<span>還不能加。</span><div id="iu"></div>'; rules($('#iu', v)); } else say.textContent = x.message; }
    };
  }
  // 登入之後：確認雲端有鑰匙、這個 Gmail 進得來。平常不會出現任何東西
  async function connect() {
    let h; try { h = await cloud.connect(); } catch (e) { if (e.status !== 403) return; if (!rawKey()) return ask('這個 Gmail 還沒加進來。用另一個進得來的 Gmail 在「帳號與同步」把它加進來，或在這裡輸入一次網站密碼'); f.innerHTML = '<h2>還差一步</h2><div class="card"><p>這個 Gmail 還不能同步，也不能直接登入。</p><div id="ro"></div></div>'; rules($('#ro', f)); return; }
    if (!h) return ask('輸入一次網站密碼，之後用 Google 就能直接進來'); if (!rawKey()) await byLink(h.k); site = h; f.innerHTML = ''; if (kin === cloud.S.who?.email) { more(); cloud.members().then(l => { list = l; more(); }, () => {}); }
  }
  function ask(text) {
    f.innerHTML = `<h2>還差一步</h2><form class="card" id="fk"><label>${text}<input id="fp" type="password" required autocomplete="current-password"></label><p style="margin-top:12px"><button class="main">完成</button></p><p class="serious" role="alert"></p><small>密碼不會上傳。放到你雲端的是用密碼算出來的鑰匙，只能打開行情資料。</small></form>`;
    const fk = $('#fk', f); fk.onsubmit = async e => { e.preventDefault(); const b = $('button', fk), p = $('[role=alert]', fk); if (b.disabled) return; b.disabled = true; p.textContent = ''; try { if (!await byPassword($('#fp', fk).value)) throw new Error('密碼不對，請再試一次'); toast('完成了'); await connect(); } catch (x) { p.textContent = x.message; b.disabled = false; } };
  }
  // Firebase 裡還是以前貼的規則：教他換成新的
  function rules(el) {
    el.innerHTML = `<p style="margin-top:10px">Firebase 裡的規則是舊版，要更新一次：</p><ol class="steps"><li><button data-rl>複製新的規則</button></li><li>打開 ${link2('https://console.firebase.google.com/', 'Firebase 主控台')} → Firestore → 規則，整份換掉，按「發布」。</li><li>等一分鐘，再回來重新整理。</li></ol><small>在 GitHub 設好 FIREBASE_KEY 的話不用手動貼，下一次發布會自己更新。</small>`; $('[data-rl]', el).onclick = () => copy(myRules(cloud.S.who.email.toLowerCase()), '已複製，信箱也填好了');
  }
  // 登入之後才有的：專用連結、帳號安全；設定只存在這個瀏覽器時，提醒把它放進網站
  function more() {
    const c = cloud.local(), file = c && `export const CLOUD = {\n  apiKey: '${c.apiKey}',\n  projectId: '${c.projectId}',\n  clientId: '${c.clientId}',\n};\n`, me = cloud.S.who?.email?.toLowerCase(), far = list.filter(m => m.mail !== me), typed = $('#im', g)?.value || '';
    g.innerHTML = `${LOCKED && rawKey() ? invite(far) : ''}${LOCKED ? share() : ''}<h2>帳號安全</h2><div class="card">${log?.last ? `<p style="margin-bottom:10px">最近一次登入：${when(log.last)}${log.first ? `<br><small>第一次登入：${new Date(log.first).toLocaleDateString('zh-TW')}。時間是 Google 記的</small>` : ''}</p>` : ''}<p>手機掉了，或在別人的電腦登入過：按下面這個鍵，這個 Gmail 在所有裝置都要重新登入，包括這一台。</p><p style="margin-top:10px"><button id="all">登出所有裝置</button></p><div id="am"></div></div>${file ? `<h2>手機還不能用 Google 登入</h2><div class="card"><p>登入的設定現在只存在這個瀏覽器。在 GitHub 設好 FIREBASE_KEY，下一次發布就會自己放進網站。不想設的話，把下面這段<b>貼給 Claude</b>，請它放進 <code>web/config.js</code>。這三個值是公開的識別碼，不是密碼，可以貼。</p><pre class="code">${esc(file)}</pre><p><button id="cc">複製</button></p></div>` : ''}`;
    wireShare(); wireInvite(typed); if (file) $('#cc', g).onclick = () => copy(file);
    for (const b of $$('[data-off]', g)) twice(b, '確定移除', () => cloud.remove(b.dataset.off).then(() => { const it = list.find(m => m.mail === b.dataset.off); list = list.filter(m => m !== it); more(); toast(it?.fixed ? '已移除。也要從 GitHub 的 MY_GMAILS 拿掉，不然會再加回來' : '已移除'); }, e => toast(e.message)));
    twice($('#all', g), '確定全部登出', () => cloud.expire().then(() => bye('所有裝置都登出了，請重新登入'), e => { const m = $('#am', g); if (e.old) rules(m); else m.innerHTML = `<p class="serious" role="alert" style="margin-top:10px">${esc(e.message)}</p>`; }));
  }
  // 還沒設定 Google 登入時，教怎麼開。設定好之後就不再出現
  function guide() {
    const url = cloud.home();
    g.innerHTML = `<h2>開啟 Google 登入</h2><details class="card" open><summary>設定步驟（只做一次，免費，不用綁信用卡）</summary><ol class="steps"><li><b>建立 Firebase 專案。</b>用你自己的 Gmail 打開 ${link2('https://console.firebase.google.com/', 'Firebase 主控台')}，按「建立專案」，名稱隨意，Google Analytics 可以關掉。</li><li><b>開啟 Google 登入。</b>左邊選單找 Authentication（可能收在 Security 裡）→ 開始使用 → Sign-in method → Google → 啟用，選自己的信箱當支援信箱，按儲存。</li><li><b>建立資料庫。</b>左邊選單找 Firestore（可能收在 Databases &amp; Storage 裡）→ 建立資料庫。問到版本選 Standard，位置選 asia-east1（台灣），用正式版（production）模式。建好後打開「規則」分頁，整份換成下面這段，按「發布」。規則寫好之後，只有這個 Gmail 看得到真實行情、存得了紀錄。<label for="cb" style="margin-top:8px">你自己的 Gmail（只用來填進規則，不會上傳）<input id="cb" type="email" autocomplete="email" placeholder="名字@gmail.com"></label><button id="cr" style="margin-top:8px">複製存取規則</button></li><li><b>拿到設定值。</b>左上齒輪 → 專案設定 → 最下面「你的應用程式」按網頁圖示 <code>&lt;/&gt;</code> 註冊，把畫面上 <code>firebaseConfig</code> 那段複製起來。</li><li><b>允許這個網址登入。</b>打開 ${link2('https://console.cloud.google.com/apis/credentials', 'Google Cloud 憑證頁')}（上方要選同一個專案），點「OAuth 2.0 用戶端 ID」裡的網頁用戶端。在「已授權的重新導向 URI」新增下面這個網址並儲存，再複製同一頁的「用戶端 ID」。<br><code id="ru">${esc(url)}</code><br><button id="cu" style="margin-top:8px">複製網址</button></li></ol><form id="cf" style="margin-top:14px"><label for="ct">把 firebaseConfig 那段和用戶端 ID 都貼在這裡<textarea id="ct" rows="6" spellcheck="false" autocomplete="off" placeholder="apiKey: &quot;…&quot;, projectId: &quot;…&quot;&#10;…apps.googleusercontent.com"></textarea></label><p style="margin-top:12px"><button class="main">儲存設定</button></p><div id="cm" aria-live="polite"></div></form></details>`;
    $('#cr', g).onclick = () => { const [m] = mailsIn($('#cb', g).value).all; if (!m) return toast('先在上面填你的 Gmail'); copy(myRules(m), '已複製，貼到 Firebase 的「規則」分頁'); }; $('#cu', g).onclick = () => copy(url, '已複製網址');
    $('#cf', g).onsubmit = e => {
      e.preventDefault(); const c = readConfig($('#ct', g).value), miss = [['apiKey', 'apiKey'], ['projectId', 'projectId'], ['clientId', '用戶端 ID（結尾是 apps.googleusercontent.com）']].filter(([k]) => !c[k]).map(x => x[1]), m = $('#cm', g);
      if (miss.length || !ready(c)) { m.innerHTML = `<p class="serious" style="margin-top:10px">${miss.length ? `還少了：${miss.join('、')}` : '格式不對，請重新複製整段'}</p>`; return; }
      const file = `export const CLOUD = {\n  apiKey: '${c.apiKey}',\n  projectId: '${c.projectId}',\n  clientId: '${c.clientId}',\n};\n`;
      m.innerHTML = `<p style="margin-top:12px">✓ 這個瀏覽器可以登入了。請到最上面，用你的 Gmail 登入，再輸入一次網站密碼就完成了。Google 那邊的網址設定有時要等幾分鐘才生效。</p><p style="margin-top:10px">想讓手機也能登入，把下面這段<b>貼給 Claude</b>，請它放進 <code>web/config.js</code>。這三個值是公開的識別碼，不是密碼，可以貼：</p><pre class="code">${esc(file)}</pre><p><button type="button" id="cc">複製</button></p>`; $('#cc', g).onclick = () => copy(file); cloud.setup(c); scrollTo(0, 0); toast('設定完成，可以登入了');
    };
  }
  const stop = cloud.watch(draw); return stop;
}
