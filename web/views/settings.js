// 設定、備份與還原
import { $, $$, esc, store, settings, applySettings, copy, toast } from '../util.js';
import { makeBackup, readBackup } from '../core/backup.js';
import { install } from '../pwa.js';

export default function (box) {
  const s = settings(), set = o => { if (!store.set('set', { ...settings(), ...o })) toast('瀏覽器不允許儲存設定'); applySettings(); };
  box.innerHTML = `<h1>設定與備份</h1>
  <h2>漲跌顏色</h2><div class="card" id="col">${[['tw', '台灣習慣：紅漲綠跌'], ['us', '美國習慣：綠漲紅跌'], ['cb', '色弱友善：橘漲藍跌']].map(([k, t]) => `<label class="ck"><input type="radio" name="col" value="${k}" ${s.color === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
  <h2>查詢更多股票的籌碼</h2><div class="card"><label class="ck"><input type="checkbox" id="fm" ${s.fm ? 'checked' : ''}>看追蹤名單以外的股票時，自動向 FinMind 查法人、融資與財報</label><small>打開後，你的瀏覽器會把股票代號送到 FinMind（api.finmindtrade.com），不會送出其他資料。免費次數每小時約 300 次。</small></div>
  <h2>備份</h2><div class="card"><p>自選、持股紀錄、策略筆記、選股條件、提醒、畫線和設定都只存在這個瀏覽器。換手機、換瀏覽器或清除瀏覽資料前，先備份一次。</p><div class="row" style="margin-top:12px"><button id="dl" class="main">下載備份檔</button><button id="cp">複製備份文字</button></div></div>
  <h2>還原</h2><div class="card"><label for="bk">貼上備份文字，或選擇備份檔<textarea id="bk" rows="4" spellcheck="false"></textarea></label><div class="row" style="margin-top:12px"><label for="bf" class="sr">選擇備份檔</label><input id="bf" type="file" accept=".json,application/json" style="flex:1 1 220px;padding:8px"><button id="rs">檢查內容</button></div><div id="ro" style="margin-top:10px" aria-live="polite"></div></div>
  <h2>清除資料</h2><div class="card"><p>刪除這個瀏覽器裡的自選、持股紀錄、策略筆記、選股條件、提醒、畫線和設定。刪掉後救不回來，建議先備份。</p><p style="margin-top:12px"><button id="cl">清除全部</button></p></div><div id="ins" style="margin-top:14px"></div>`;
  $('#col', box).onchange = e => { set({ color: e.target.value }); toast('已更改漲跌顏色'); }; $('#fm', box).onchange = e => set({ fm: e.target.checked });
  const text = () => JSON.stringify(makeBackup(store.keys(), k => store.get(k, null)));
  $('#dl', box).onclick = () => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text()], { type: 'application/json' })); a.href = u; a.download = `dd-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast('已下載。沒有反應時，請改用「複製備份文字」'); };
  $('#cp', box).onclick = () => copy(text(), '已複製，貼到記事本或傳給自己保存');
  $('#bf', box).onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 2e6) return toast('檔案太大，不是本站的備份'); $('#bk', box).value = await f.text(); check(); };
  const check = () => {
    const r = readBackup($('#bk', box).value.trim()), o = $('#ro', box); if (!r.ok) { o.innerHTML = `<p class="serious">${esc(r.reason)}</p>`; return; }
    o.innerHTML = `<p>備份日期 ${esc(r.at)}：自選 ${r.watch} 檔、買賣與股利紀錄 ${r.pos} 筆、筆記與策略 ${r.data.notes?.filter(x => !x.x).length || 0} 則、提醒 ${r.alarms} 個。還原會蓋掉現在的內容。</p><p style="margin-top:10px"><button class="main">確定還原</button></p>`;
    $('button', o).onclick = () => { for (const [k, v] of Object.entries(r.data)) if (!store.set(k, v)) return toast('瀏覽器不允許儲存，還原沒有完成'); applySettings(); toast('已還原'); location.hash = '#watch'; };
  };
  $('#rs', box).onclick = check;
  $('#cl', box).onclick = e => { const b = e.target; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '確定清除，救不回來'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '清除全部'; } }, 4000); return; } for (const k of store.keys()) store.del(k); applySettings(); toast('已清除'); location.hash = '#home'; };
  return install($('#ins', box));
}
