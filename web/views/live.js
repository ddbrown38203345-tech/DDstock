// 盤中看盤：用自己的富果金鑰看即時價，檢查持股有沒有碰到停損。只看行情，不會下單
import { $, esc, load, loadK, all, n, pc, cls, delta, go, store, lists, toast, trail, PACK, amt } from '../util.js';
import { value } from '../core/ledger.js';
import { restDays } from '../core/dates.js';
import { mine, ledger } from '../book.js';
import { hasKey, join, tryKey, reset, status, liveIndex, watchPrice, tick, session, DOCS } from '../live.js';
import { keyOk, sweep, clock, dayOf, LIMIT } from '../core/live.js';
import { subnav, showTab, listTable, nameCell, wideBtn } from './parts.js';
import { cutText } from './lab.js';

const EVERY = 30e3, wait = () => '—';
export default async function (box) {
  const head = `${subnav('watch', 'live')}<h1>盤中看盤</h1>`; let off = null, dead = false;
  if (PACK) { box.innerHTML = `${head}<div class="card" style="margin-top:12px"><p>這個快照不能連到外面，所以沒有即時報價。完整版（自己電腦或自己的網站）才有。</p></div>`; return; }

  function setup() {
    box.innerHTML = `${head}<p class="lead">平常的資料一天更新幾次，盤中不會跳動。想看即時價、五檔和分時走勢，可以接上你自己的富果行情金鑰。這裡只看行情，不會下單。</p>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">設定一次就好</h2><ol class="steps"><li><b>申請行情 API 金鑰。</b>到<a href="${DOCS}" target="_blank" rel="noopener">富果開發者網站</a>註冊會員並登入，新增一把「行情」金鑰。基本方案免費。</li><li><b>貼在下面，按「測試並儲存」。</b>連得上才會存起來。</li></ol>
    <form id="f" class="fields" style="grid-template-columns:minmax(0,1fr)"><label for="k">富果行情金鑰<input id="k" type="password" autocomplete="off" spellcheck="false" required></label><button class="main">測試並儲存</button></form><p id="r" role="status" style="margin-top:10px"></p>
    <small>金鑰只存在這個瀏覽器，不會上傳、不會放進備份，也不會跟著帳號同步。共用電腦請不要存。免費方案一次只能看 ${LIMIT} 個即時項目，持股較多時會每 30 秒輪流更新。</small></div>
    <div class="card"><h2 style="margin-top:0">不想申請的話</h2><p>在任何個股頁按「盤中即時價（證交所）」，會打開證交所的官方即時報價。大盤可以看<a href="https://mis.twse.com.tw/stock/index.jsp" target="_blank" rel="noopener">證交所基本市況</a>。</p></div>`;
    showTab(box); $('#f', box).onsubmit = async e => { e.preventDefault(); const k = $('#k', box).value.trim(), r = $('#r', box), b = $('#f button', box); if (!keyOk(k)) { r.className = 'serious'; r.textContent = '這看起來不像金鑰，請確認有完整複製，前後不要有空白。'; return; } b.disabled = true; r.className = 'mute'; r.textContent = '連線測試中…'; const t = await tryKey(k); if (dead) return; b.disabled = false; if (t) { r.className = 'serious'; r.textContent = t; return; } if (!store.set('fg', k)) { r.className = 'serious'; r.textContent = '金鑰可以用，但這個瀏覽器不允許儲存。'; return; } reset(); toast('連上了，金鑰已存在這個瀏覽器'); show(); };
  }

  async function show() {
    const [m, by, C, T, O, LB] = await Promise.all([load('market'), all(), load('cal').catch(() => null), loadK('IX_TWII').catch(() => null), loadK('IX_TPEX').catch(() => null), load('lab').catch(() => null)]); if (dead) return;
    // 休市日：行事曆列的，加上最後交易日到下一個交易日之間
    const rest = [...restDays(C?.events)], ses = () => { const d = dayOf(Date.now()); return m.nextOpen && d > m.asOf && d < m.nextOpen ? 'shut' : session(Date.now(), rest); };
    const hold = (await ledger(by)).hold.filter(h => /^\d/.test(h.id)), ids = [...new Set([...hold.map(h => h.id), ...lists.ids().filter(i => /^\d/.test(i))])].slice(0, 60), H = Object.fromEntries(hold.map(h => [h.id, h])), Q = {}; trail.set(ids);
    box.innerHTML = `${head}<p class="row between" style="margin-top:6px"><span id="st" role="status"></span><span class="row" style="gap:8px"><button id="ntf" hidden>允許跳出通知</button><button id="re" hidden>重新連線</button></span></p>
    <div class="card row lvi" id="ix" style="margin-top:10px"></div><div id="sum"></div>
    ${ids.length ? `<div class="head"><h2>持股和自選</h2>${wideBtn()}</div><div id="ql">${listTable({ first: r => nameCell(r, H[r.id] ? ' <span class="tag">持有</span>' : ''), cols: [['p', '現價', wait, null, 'a x'], ['chg', '今天', wait, null, 'b x'], ['room', '離停損', wait, null, 'c x'], ['pnl', '損益', r => H[r.id] ? '—' : '', null, 'c x'], ['at', '時間', wait, null, 'c x']], rows: ids.map(id => ({ id, name: by[id]?.name || id, w: by[id]?.w || '' })), href: r => go(r.id) })}</div>` : `<div class="card" style="margin-top:12px"><p>還沒有持股或自選股。先到<a href="#hold">我的持股</a>記一筆，或在個股頁按「加入自選」。</p></div>`}
    <div class="card" style="margin-top:12px"><h2 style="margin-top:0">碰到停損怎麼辦</h2><p>照計畫賣，不要攤平，也不要把停損價往下改。沒空看盤的話，很多券商 App 有「智慧單」（觸價單、停損單），先設好，到價會自動送出。沒有設的話，收盤後看到跌破，隔天一開盤就賣。</p><p style="margin-top:8px"><small>${cutText(LB)}股票一秒會跳好幾次，一直盯著看容易做錯決定，開盤後和收盤前各看一次就夠了。</small></p></div>
    <details><summary>金鑰與連線</summary><div class="card"><p>行情來自富果，用你自己的金鑰連線，只在這個瀏覽器顯示。${ids.length > LIMIT - 2 ? `免費方案一次只能看 ${LIMIT} 個項目，所以名單每 30 秒輪流更新一次。` : ''}均線和爆量的提醒要等收盤資料才會檢查。下單前以券商報價為準。</p><p style="margin-top:10px"><button id="rm">移除金鑰</button></p></div></details>`;
    showTab(box); const st = $('#st', box), J = join(f => { st.innerHTML = `${status(f)}${f.state === 'on' && ses() === 'shut' ? '，現在不是交易時間，顯示最後一次的價格' : ''}`; $('#re', box).hidden = !['gone', 'busy'].includes(f.state); if (f.state === 'on') run(); }), stopIx = liveIndex($('#ix', box), { TWII: T?.bars, TPEX: O?.bars });
    let busy = false, last = 0, timer = 0, keep = null;
    function draw(q) {
      Q[q.id] = q; watchPrice(q, by[q.id]?.name || q.id); const r = $('#ql tbody', box)?.rows[ids.indexOf(q.id)]; if (!r) return; const p = q.p ?? q.trial, chg = q.ref ? (p / q.ref - 1) * 100 : null, stop = mine.memo(q.id).stop, room = stop && q.p ? (1 - stop / q.p) * 100 : null, h = H[q.id], own1 = h && q.p ? value([h], { [q.id]: { c: q.p } }, { fees: mine.fees(), asOf: q.day })[0] : null, old = q.day && q.day < dayOf(Date.now()), c = r.cells;
      c[1].className = `num a x ${cls(chg)}`; c[1].innerHTML = `<b>${tick(p)}</b>${q.p == null ? '<br><small>試撮</small>' : q.up ? '<br><small>漲停</small>' : q.dn ? '<br><small>跌停</small>' : ''}`; c[2].innerHTML = delta(chg); c[3].innerHTML = room == null ? '<small>沒設</small>' : room <= 0 ? `<b class="critical">低於 ${tick(stop)}</b>` : `${n(room, 1)}%`; if (own1) c[4].innerHTML = `<span class="num ${cls(own1.pnl)}">${pc(own1.pnlPct)}</span>`; c[5].innerHTML = `<small>${old ? esc(q.day.slice(5).replace('-', '/')) : q.at ? clock(q.at).slice(0, 5) : ''}</small>`;
      const own = hold.filter(x => Q[x.id]?.p), v = own.reduce((s, x) => s + Q[x.id].p * x.shares, 0), day = own.reduce((s, x) => s + (Q[x.id].ref ? (Q[x.id].p - Q[x.id].ref) * x.shares : 0), 0), bad = own.filter(x => mine.memo(x.id).stop >= Q[x.id].p);
      $('#sum', box).innerHTML = own.length ? `<div class="kpis" style="margin-top:12px"><div><small>台股持股現值${own.length < hold.length ? `（${own.length}／${hold.length} 檔）` : ''}</small><b class="num amt">${n(v)}</b></div><div><small>今天</small><b class="num amt ${cls(day)}">${day > 0 ? '+' : ''}${n(day)}</b></div><div><small>低於停損價</small><b class="num ${bad.length ? 'critical' : ''}">${bad.length} 檔</b></div></div>` : '';
    }
    // 名單少就一直訂閱；名單多就分批輪流。收盤後只查一次
    async function run() {
      if (dead || J.feed.state !== 'on' || !ids.length) return; const room = LIMIT - 2; if (ids.length <= room) { keep ??= (await import('../core/live.js')).quote; if (!stream) stream = J.feed.want('aggregates', ids, d => { const q = keep(d); if (q) draw(q); }); return; }
      if (busy || Date.now() - last < 5e3) return; busy = true; try { await sweep(J.feed, ids, draw, { size: room, stop: () => dead || document.hidden && !hold.length }); } finally { busy = false; last = Date.now(); } clearTimeout(timer); if (!dead && ses() !== 'shut') timer = setTimeout(run, EVERY);
    }
    let stream = null; run();
    const nt = $('#ntf', box); if (globalThis.Notification?.permission === 'default') { nt.hidden = false; nt.onclick = async () => { const r = await Notification.requestPermission(); nt.hidden = true; toast(r === 'granted' ? '好，這一頁開著時碰到停損會跳通知' : '沒有允許通知，改成只在網頁裡提示'); }; }
    $('#re', box).onclick = () => { J.feed.close(); J.feed.open(); }; $('#rm', box).onclick = () => { store.del('fg'); leave(); reset(); toast('已移除金鑰'); setup(); };
    const leave = () => { clearTimeout(timer); stream?.(); stopIx(); J.leave(); off = null; }; off = leave;
  }
  if (hasKey()) await show(); else setup(); return () => { dead = true; off?.(); };
}
