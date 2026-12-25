// 設定、備份與還原
import { $, $$, esc, store, settings, applySettings, copy, toast, alarms } from '../util.js';
import { mine } from '../book.js';
import { makeBackup, readBackup } from '../core/backup.js';
import { install } from '../pwa.js';
import { S as account, signOut } from '../cloud.js';
import { modeSwitch } from './parts.js';
import { LOCKED, forget } from '../lock.js';

export default function (box) {
  const s = settings(), set = o => { if (!store.set('set', { ...settings(), ...o })) toast('瀏覽器不允許儲存設定'); applySettings(); };
  box.innerHTML = `<h1>設定與備份</h1>
  <h2>想看多少資訊</h2><div class="card"><p>${modeSwitch()}</p><p class="mute" style="margin-top:10px">簡易版只留結論、停損價和該做什麼，適合剛開始看盤。專業版顯示全部的技術、籌碼、基本面和條件設定。</p></div>
  <h2>漲跌顏色</h2><div class="card" id="col">${[['tw', '台灣習慣：紅漲綠跌'], ['us', '美國習慣：綠漲紅跌'], ['cb', '色弱友善：橘漲藍跌']].map(([k, t]) => `<label class="ck"><input type="radio" name="col" value="${k}" ${s.color === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
  <h2>查詢更多股票的籌碼</h2><div class="card"><label class="ck"><input type="checkbox" id="fm" ${s.fm ? 'checked' : ''}>看追蹤名單以外的股票時，自動向 FinMind 查法人、融資與財報</label><small>打開後，你的瀏覽器會把股票代號送到 FinMind（api.finmindtrade.com），不會送出其他資料。免費次數每小時約 300 次。</small></div>
  <h2>手機推播（選用）</h2><div class="card"><p>每次資料更新後，把今天的燈號、你的提醒和跌破停損的持股送到手機。免費，不需要 AI，但要自己設定一次：</p><ol class="steps"><li><b>手機安裝 ntfy。</b>在 App Store 或 Google Play 搜尋「ntfy」，按加號訂閱一個主題，名稱用下面這個別人猜不到的亂碼。<span class="row" style="margin-top:8px;gap:8px"><code id="tp"></code><button id="tpc">複製主題名稱</button></span></li><li><b>在 GitHub 專案新增密鑰。</b>Settings → Secrets and variables → Actions → New repository secret，名稱填 <code>NTFY_TOPIC</code>，內容貼上同一個主題名稱。</li><li><b>想收到自己的提醒和停損，再新增一個。</b>名稱填 <code>DD_ALERTS</code>，內容貼上下面複製的文字。之後改了提醒或停損，要重新貼一次。<span class="row" style="margin-top:8px"><button id="ac">複製我的提醒和停損</button></span></li></ol><small>主題名稱就像密碼，知道的人都看得到內容，不要告訴別人。訊息會經過 ntfy.sh 的伺服器。推播在台灣時間約 17:43、21:23 和早上 6:47 之後送出，不是盤中即時通知。盤中想盯停損，可以用<a href="#live">盤中看盤</a>，那一頁開著時才會提醒。</small></div>
  <h2>備份</h2><div class="card"><p>自選、持股紀錄、策略筆記、選股條件、提醒、畫線和設定都存在這個瀏覽器。${account.kind === 'in' ? '你已經登入，雲端也有一份；想自己多留一份就下載備份。' : '換手機、換瀏覽器或清除瀏覽資料前，先備份一次，或用<a href="#acct">登入同步</a>。'}</p><div class="row" style="margin-top:12px"><button id="dl" class="main">下載備份檔</button><button id="cp">複製備份文字</button></div></div>
  <h2>還原</h2><div class="card"><label for="bk">貼上備份文字，或選擇備份檔<textarea id="bk" rows="4" spellcheck="false"></textarea></label><div class="row" style="margin-top:12px"><label for="bf" class="sr">選擇備份檔</label><input id="bf" type="file" accept=".json,application/json" style="flex:1 1 220px;padding:8px"><button id="rs">檢查內容</button></div><div id="ro" style="margin-top:10px" aria-live="polite"></div></div>
  ${LOCKED ? '<h2>密碼鎖</h2><div class="card"><p>這個網站的資料是加密的。這台裝置要借人或不再使用時，可以先鎖上，下次打開要重新輸入密碼。你的持股和筆記不會消失。</p><p style="margin-top:12px"><button id="lk">在這台裝置鎖上</button></p></div>' : ''}
  <h2>清除資料</h2><div class="card"><p>刪除這個瀏覽器裡的自選、持股紀錄、策略筆記、選股條件、提醒、畫線和設定。${account.kind === 'in' ? '會一起登出，雲端那份不會刪；要刪雲端的請到<a href="#acct">帳號與同步</a>。' : '刪掉後救不回來，建議先備份。'}</p><p style="margin-top:12px"><button id="cl">清除全部</button></p></div><div id="ins" style="margin-top:14px"></div>`;
  $('#col', box).onchange = e => { set({ color: e.target.value }); toast('已更改漲跌顏色'); }; $('#fm', box).onchange = e => set({ fm: e.target.checked });
  let topic = store.get('topic', ''); if (!/^dd-[a-z0-9]{20}$/.test(topic)) { topic = 'dd-' + [...crypto.getRandomValues(new Uint8Array(20))].map(v => 'abcdefghijklmnopqrstuvwxyz0123456789'[v % 36]).join(''); store.set('topic', topic); } $('#tp', box).textContent = topic; $('#tpc', box).onclick = () => copy(topic, '已複製主題名稱');
  $('#ac', box).onclick = () => { const st = mine.calc().hold.filter(h => mine.memo(h.id).stop).map(h => { const m = mine.memo(h.id); return { id: h.id, p: m.stop, at: new Date((m.u || Date.now()) + 288e5).toISOString().slice(0, 10) }; }), al = alarms.all().map(({ id, op, p, at }) => ({ id, op, p, at })); if (!al.length && !st.length) return toast('還沒有提醒，也沒有設停損的持股'); copy(JSON.stringify({ al, st }), `已複製 ${al.length} 個提醒、${st.length} 檔停損`); };
  const text = () => JSON.stringify(makeBackup(store.keys(), k => store.get(k, null)));
  $('#dl', box).onclick = () => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text()], { type: 'application/json' })); a.href = u; a.download = `dd-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast('已下載。沒有反應時，請改用「複製備份文字」'); };
  $('#cp', box).onclick = () => copy(text(), '已複製，貼到記事本或傳給自己保存');
  $('#bf', box).onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 2e6) return toast('檔案太大，不是本站的備份'); $('#bk', box).value = await f.text(); check(); };
  const check = () => {
    const r = readBackup($('#bk', box).value.trim()), o = $('#ro', box); if (!r.ok) { o.innerHTML = `<p class="serious">${esc(r.reason)}</p>`; return; }
    o.innerHTML = `<p>備份日期 ${esc(r.at)}：自選 ${r.watch} 檔、買賣與股利紀錄 ${r.pos} 筆、筆記與策略 ${r.data.notes?.filter(x => !x.x).length || 0} 則、提醒 ${r.alarms} 個。還原會蓋掉現在的內容${account.kind === 'in' ? '，雲端比較新的紀錄會再合併回來' : ''}。</p><p style="margin-top:10px"><button class="main">確定還原</button></p>`;
    $('button', o).onclick = () => { for (const [k, v] of Object.entries(r.data)) if (!store.set(k, v)) return toast('瀏覽器不允許儲存，還原沒有完成'); applySettings(); toast('已還原'); location.hash = '#watch'; };
  };
  $('#rs', box).onclick = check; if (LOCKED) $('#lk', box).onclick = async () => { await forget(); location.reload(); };
  $('#cl', box).onclick = async e => { const b = e.target; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '確定清除，救不回來'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '清除全部'; } }, 4000); return; } if (account.kind === 'in') await signOut(); const keep = store.get('cloud', null); for (const k of store.keys()) store.del(k); if (keep) store.raw('cloud', keep); applySettings(); toast('已清除'); location.hash = '#home'; };
  return install($('#ins', box));
}
