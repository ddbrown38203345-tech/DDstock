// 設定，四個分頁：畫面、速報放什麼、手機通知、備份與資料（備份還原、資料查詢、鎖上、清除）
import { $, $$, esc, store, settings, applySettings, copy, toast, twDay, md, PACK, saveFile } from '../util.js';
import { makeBackup, readBackup } from '../core/backup.js';
import { install } from '../pwa.js';
import { S as account, signOut } from '../cloud.js';
import { lookHTML } from '../prefs.js';
import { HOMES, homeOrder, sorter, tabBar, panel, tabs } from './parts.js';
import { GUEST, LOCKED, SAMPLE, canLock, forget, how } from '../lock.js';
import * as push from '../push.js';

const clock = t => { const d = new Date(t + 288e5).toISOString(); return `${md(d)} ${d.slice(11, 16)}`; };
// 直接打開網站時先看哪一頁
const START = [['home', '速報'], ['watch', '自選股'], ['index', '大盤 K 線'], ['hold', '我的持股'], ['pick', '選股'], ['news', '新聞']];
export default function (box, _, sub) {
  const s = settings(), set = o => { if (!store.set('set', { ...settings(), ...o })) toast('瀏覽器不允許儲存設定'); applySettings(); }, inn = account.kind === 'in' && account.sync; let dead = false;
  const TABS = [['view', '畫面'], ['home', '速報'], ...(push.can() ? [['push', '手機通知']] : []), ['data', '備份與資料']], start = TABS.some(x => x[0] === sub) ? sub : 'view', P = (k, h) => panel(k, start, h);
  box.innerHTML = `<h1>設定</h1>${tabBar(TABS, start, '設定的分頁')}
  ${P('view', `<div class="card" style="margin-top:14px">${lookHTML()}<p style="margin-top:12px"><button type="button" id="tpa">每一頁再帶路一次</button></p></div><div class="card" style="margin-top:10px"><label for="st"><b>打開網站時先看</b><select id="st">${START.map(([k, t]) => `<option value="${k}" ${(s.start || 'home') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div><div id="ins" style="margin-top:14px"></div>`)}
  ${P('home', `<p class="mute" style="margin-top:14px">選速報要放什麼、照什麼順序。按住 ≡ 上下拉就能換位置。紅綠燈、你設的提醒和風控警告固定放在最上面，不能關。</p><ul class="card ed" id="hs" style="margin-top:10px"></ul><p class="row" style="margin-top:12px;gap:8px"><a class="btn" href="#home">看速報</a><button id="hr">恢復原本的樣子</button></p>`)}
  ${PACK || GUEST ? '' : P('push', '<div class="card" id="ps" style="margin-top:14px"></div>')}
  ${P('data', `<h2 style="margin-top:14px">備份</h2><div class="card"><p>自選、持股紀錄、筆記、選股條件、提醒、畫線、收藏和設定${GUEST ? '，訪客的不會存，關掉這一頁就清掉。想留著就先下載備份' : '都存在這個瀏覽器'}。${GUEST ? '' : inn ? '你已經登入，雲端也有一份；想自己多留一份就下載備份。' : `換手機、換瀏覽器或清除瀏覽資料前，先備份一次${account.kind === 'off' ? '' : '，或打開<a href="#acct">雲端同步</a>'}。`}</p><div class="row" style="margin-top:12px"><button id="dl" class="main">下載備份檔</button><button id="cp">複製備份文字</button></div></div>
  <details class="fold"><summary>還原備份</summary><div class="card"><label for="bk">貼上備份文字，或選擇備份檔<textarea id="bk" rows="4" spellcheck="false"></textarea></label><div class="row" style="margin-top:12px"><label for="bf" class="sr">選擇備份檔</label><input id="bf" type="file" accept=".json,application/json" style="flex:1 1 220px;padding:8px"><button id="rs">檢查內容</button></div><div id="ro" style="margin-top:10px" aria-live="polite"></div></div></details>
  ${PACK || SAMPLE ? '' : `<h2>查詢更多股票的資料</h2><div class="card"><label class="ck"><input type="checkbox" id="fm" ${s.fm ? 'checked' : ''}>看個股時，自動向 FinMind 查更多資料</label><small>所有台股的河流圖、現金流、借券和當沖，還有冷門股的法人、融資、財報和新聞，都要打開才看得到。你的瀏覽器會把股票代號送到 FinMind（api.finmindtrade.com），不會送出其他資料。免費次數每小時約 300 次，一檔全部看完約用 10 次，同一天再看不會重查。</small></div>`}
  ${LOCKED && canLock() ? '<h2>鎖上這台裝置</h2><div class="card"><p>這個網站的資料是加密的。這台裝置要借人或不再使用時，可以先鎖上，下次打開要重新登入或輸入密碼。鎖上和登出不一樣：鎖上之後，這台不再記得你。你的持股和筆記不會消失。</p><p style="margin-top:12px"><button id="lk">在這台裝置鎖上</button></p></div>' : ''}
  <h2>清除資料</h2><div class="card"><p>刪除這個瀏覽器裡${inn ? '這個 Gmail ' : ''}的自選、持股紀錄、筆記、選股條件、提醒、畫線、收藏和設定。${inn ? '會一起登出，其他 Gmail 的紀錄不受影響，雲端那份不會刪；要刪雲端的請到<a href="#acct">帳號與同步</a>。' : '刪掉後救不回來，建議先備份。'}</p><p style="margin-top:12px"><button id="cl">清除全部</button></p></div>`)}`;
  tabs(box, start, k => history.replaceState(history.state, '', `#set${k === 'view' ? '' : '/' + k}`));
  $('#st', box).onchange = e => { set({ start: e.target.value }); toast('下次直接打開網站時，會先看這一頁'); };
  $('#tpa', box).onclick = () => { store.raw('tips', []); toast('好了。打開每一頁時，小精靈會再說明一次'); };
  // 速報的區塊：打勾才顯示，照清單的順序放
  const ul = $('#hs', box), keep = () => set({ seq: [...ul.children].map(x => x.dataset.id), off: $$('input:not(:checked)', ul).map(x => x.closest('li').dataset.id) }), names = Object.fromEntries(HOMES);
  const listHome = () => { ul.innerHTML = homeOrder(settings()).map(([k, on]) => `<li data-id="${k}"><button type="button" data-grip aria-label="調整${names[k]}的位置：按住上下拉，或按上下鍵">≡</button><span><b>${names[k]}</b></span><label class="ck"><input type="checkbox" ${on ? 'checked' : ''} aria-label="顯示${names[k]}">顯示</label></li>`).join(''); };
  listHome(); sorter(ul, keep); ul.onchange = keep; $('#hr', box).onclick = () => { set({ seq: [], off: [] }); listHome(); toast('已恢復原本的樣子'); };
  const fm = $('#fm', box); if (fm) fm.onchange = e => set({ fm: e.target.checked }); if (!PACK && !GUEST) pushCard();

  // 推播：主題名稱由網站密碼算出來，所以換手機、清除資料都不會變
  async function pushCard() {
    const el = $('#ps', box); if (!LOCKED) { el.innerHTML = '<p>手機推播要在你自己的網站上打開：先在 GitHub 設好網站密碼（SITE_PASSWORD），等第一次發布完成，再用手機打開那個網站的這一頁。</p><small>現在看的是自己電腦上的版本，沒有固定在跑的主機，所以不能推播。</small>'; return; }
    el.innerHTML = '<p class="mute">確認中…</p>'; const g = await push.way(); if (dead) return;
    if (!g) { el.innerHTML = account.kind === 'in' ? '<p>還差一個設定：GitHub 要能讀到你在雲端的提醒，才能幫你盯盤。</p><small>到 GitHub 的 Secrets 新增 FIREBASE_KEY，做法在專案說明（README）的「手機通知」。設好之後，等下一次更新資料就能打開。</small>' : '<p>登入之後就能打開。每個 Gmail 各盯各的提醒和停損。</p><p style="margin-top:10px"><a class="btn main" href="#acct">用 Google 登入</a></p>'; return; }
    const T = g.t, W = push.what(), on = push.isOn(); if (dead) return;
    el.innerHTML = `<p>把今天的燈號、你的提醒和碰到停損的持股送到手機。免費，設定一次就好，之後改提醒或停損會自動跟上。</p>
    <ol class="steps"><li><b>手機安裝 ntfy。</b>在 App Store 或 Google Play 搜尋「ntfy」，按加號，訂閱下面這個主題。<span class="row" style="margin-top:8px;gap:8px"><code>${esc(T)}</code><button data-p="cp">複製主題名稱</button></span></li><li><b>按「打開推播」。</b>手機馬上會收到一則測試訊息。</li></ol>
    <p class="row" style="gap:8px;margin-top:12px">${on ? '<button data-p="hi">傳一則測試</button><button data-p="off">關閉推播</button>' : '<button class="main" data-p="on">打開推播</button>'}</p><p id="pn" role="status" style="margin-top:10px">${on ? `已打開，會一起盯 ${W.al.length} 個提醒和目標價、${W.st.length} 檔停損。` : ''}</p>
    <h3 style="margin:18px 0 6px">什麼時候會通知</h3><ul class="brief"><li><b>開盤日的盤中：</b>大約每 5 分鐘檢查一次，碰到停損、目標價或漲跌幅提醒就通知，同一件事一天只說一次。</li><li><b>收盤資料更新後（傍晚）：</b>今天的燈號、所有提醒，還有收盤跌破停損的持股。美股的提醒在隔天早上。</li></ul>
    <p class="mute" style="margin-top:8px">盤中的不是即時通知：報價慢 20 分鐘（在盤中看盤接上富果金鑰，就會用即時價檢查），GitHub 早上也可能晚一點才開始。想要一碰到就賣，請用券商 App 的「智慧單」；想自己盯著看，用<a href="#live">盤中看盤</a>。</p>
    <small>${g.cloud ? '每個 Gmail 各盯各的，通知都送到同一個主題，前面會寫是哪個帳號，所以手機只要訂閱一次。' : ''}推播內容會經過 ntfy.sh 的伺服器。主題名稱就像密碼，不要告訴別人。</small>`;
    el.onclick = async e => { const b = e.target.closest('[data-p]'); if (!b) return; const k = b.dataset.p; if (k === 'cp') return copy(T, '已複製主題名稱'); b.disabled = true; try { if (k !== 'hi') await push.turn(k === 'on'); if (k !== 'off') await push.hello(); toast({ on: '推播已打開，看看手機有沒有收到測試訊息', off: '推播已關閉', hi: '已送出測試訊息，看看手機' }[k]); } catch (x) { toast(x.message); } if (!dead) { b.disabled = false; if (k !== 'hi') pushCard(); } };
    if (on) push.heard().then(p => { const e = $('#pn', el); if (dead || !e || !p.u) return; e.insertAdjacentHTML('beforeend', `<br><small>${p.ack >= p.u ? `GitHub 已經收到最新的設定（${clock(p.got)}）。` : `最新的設定在 ${clock(p.u)} 送出，GitHub 下一次執行時會收到，最慢大約三小時。`}</small>`); }).catch(() => {});
  }

  const text = () => JSON.stringify(makeBackup(store.keys(), k => store.get(k, null)));
  $('#dl', box).onclick = () => { saveFile(`dd-backup-${twDay()}.json`, text(), 'application/json', '已下載。沒有反應時，請改用「複製備份文字」'); };
  $('#cp', box).onclick = () => copy(text(), '已複製，貼到記事本或傳給自己保存');
  const clearCheck = () => $('#ro', box).replaceChildren();
  $('#bk', box).oninput = clearCheck;
  $('#bf', box).onchange = async e => { clearCheck(); const f = e.target.files[0]; if (!f) return; if (f.size > 2e6) return toast('檔案太大，不是本站的備份'); $('#bk', box).value = await f.text(); check(); };
  const check = () => {
    const input = $('#bk', box).value.trim(), r = readBackup(input), o = $('#ro', box); if (!r.ok) { o.innerHTML = `<p class="serious">${esc(r.reason)}</p>`; return; }
    if (r.incomplete) { o.innerHTML = '<p class="serious">備份裡有紀錄無法讀取，沒有還原任何資料。請保留原檔，核對自選、提醒、交易、持股、模擬單和筆記。</p>'; return; }
    if (r.data.tx?.length && store.get('pos', [])?.length) {
      o.innerHTML = '<p class="serious">這台還有未轉入的舊版持股，沒有還原。請先開啟「我的持股」，確認股數和停損都轉入後再試。</p>'; return;
    }
    if (r.data.pos?.length && (r.data.tx?.length || store.get('tx', [])?.length)) {
      o.innerHTML = '<p class="serious">舊版持股無法和交易紀錄一起還原。請保留原檔，先用空白帳本匯入舊版持股，再核對股數和停損。這台的紀錄沒有變動。</p>'; return;
    }
    o.innerHTML = `<p>備份日期 ${esc(r.at.replaceAll('-', '/'))}：自選 ${r.watch} 檔、買賣與股利紀錄 ${r.pos} 筆、筆記與策略 ${r.data.notes?.filter(x => !x.x).length || 0} 則、提醒 ${r.alarms} 個。還原會蓋掉現在的內容${account.kind === 'in' ? '。開啟同步並完成後，雲端較新的紀錄可能會合併回來' : ''}。</p><p style="margin-top:10px"><button class="main">確定還原</button></p>`;
    // 只比對這份備份會覆寫的資料。舊版自選會轉成群組，舊版持股也可能轉成交易和停損。
    const keys = new Set(Object.keys(r.data));
    if (r.data.wls) keys.add('wl');
    if (r.data.tx) keys.add('pos');
    if (r.data.pos?.length) { keys.add('tx'); if (r.data.pos.some(p => p.stop)) keys.add('memo'); }
    const current = () => JSON.stringify(Array.from(keys, k => store.get(k, null))), before = current();
    $('button', o).onclick = () => {
      if (input !== $('#bk', box).value.trim() || before !== current()) { clearCheck(); return toast('備份或本機資料已有變動，請再檢查一次'); }
      try { store.restore(r.data); } catch (e) { return toast(e.message); }
      applySettings(); toast('已還原'); location.hash = '#watch';
    };
  };
  $('#rs', box).onclick = check; if (LOCKED && canLock()) $('#lk', box).onclick = async () => { if (account.kind === 'in') await signOut(); await forget(); location.reload(); };
  $('#cl', box).onclick = async e => { const b = e.target; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '確定清除，救不回來'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '清除全部'; } }, 4000); return; } if (push.isOn()) await push.turn(false).catch(() => {}); if (account.kind === 'in') await signOut(); for (const k of store.keys()) store.del(k); if (store.moved()) { if (how() === 'google') await forget(); location.reload(); return; } applySettings(); toast('已清除'); location.hash = '#home'; };
  const off = install($('#ins', box)); return () => { dead = true; off?.(); };
}
