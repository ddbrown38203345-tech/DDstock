// 盤中看盤：持股和自選現在的價格、離停損多遠。只看行情，不會下單。
// 不用金鑰就能看：登入的帳號看 GitHub 放的快照（慢約 20 分鐘），其他人看最近一次收盤。有富果金鑰才會即時跳動
import { $, esc, load, loadK, all, n, md, pc, cls, delta, go, lists, toast, trail, twDay, PACK } from '../util.js';
import { value } from '../core/ledger.js';
import { restDays } from '../core/dates.js';
import { slowQuote } from '../core/day.js';
import { liveGuard } from '../core/guide.js';
import { pair, pal } from '../sprite.js';
import { mine, ledger } from '../book.js';
import { indexHTML, live } from '../board.js';
import { GUEST, SAMPLE } from '../lock.js';
import { hasKey, isShared, ready, saveKey, dropKey, join, tryKey, reset, status, liveIndex, watchPrice, tick, session, DOCS } from '../live.js';
import { keyOk, quote, sweep, clock, dayOf, LIMIT } from '../core/live.js';
import { subnav, showTab, listTable, nameCell, wideBtn } from './parts.js';
import { cutText } from './lab.js';

const EVERY = 30e3, SLOW = 305e3, wait = () => '—';
export default async function (box) {
  const head = `${subnav('watch', 'live')}<h1>盤中看盤</h1>`; let off = null, dead = false;
  if (PACK) { box.innerHTML = `${head}<div class="card" style="margin-top:12px"><p>這個快照不能連到外面，所以沒有即時報價。完整版（自己電腦或自己的網站）才有。</p></div>`; return; }
  const [m, by, C, T, O, LB] = await Promise.all([load('market'), all(), load('cal').catch(() => null), loadK('IX_TWII').catch(() => null), loadK('IX_TPEX').catch(() => null), load('lab').catch(() => null), ready()]);
  // 休市日：行事曆列的，加上最後交易日到下一個交易日之間
  const rest = [...restDays(C?.events)], ses = () => { const d = dayOf(Date.now()); return m.nextOpen && d > m.asOf && d < m.nextOpen ? 'shut' : session(Date.now(), rest); };

  // 金鑰：選用。沒有的時候教怎麼拿，有的時候可以移除
  const keyBox = key => key ? `<details><summary>金鑰與連線</summary><div class="card"><p>${isShared() ? '金鑰上了鎖，存在你自己的 Firebase，你登入過的每個 Gmail、每台裝置都能用，不用再貼。' : GUEST ? '你現在是訪客，關掉這一頁，金鑰就清掉。' : '金鑰只存在這個瀏覽器。登入後再打開這一頁，會改成每個 Gmail 共用。'}檢查停損的手機通知也會用它。免費方案一次只能有一台連線、看 ${LIMIT} 個項目：名單比較長時每 30 秒輪流更新，另一台正在用的時候，這台會先用慢 20 分鐘的報價。</p><p style="margin-top:10px"><button id="rm">移除金鑰</button></p></div></details>`
    : `<details id="kd"><summary>想看即時跳動的價格和五檔（選用，免費）</summary><div class="card"><ol class="steps"><li>到<a href="${DOCS}" target="_blank" rel="noopener">富果開發者網站</a>註冊並登入，新增一把「行情」金鑰。</li><li>貼在下面，按「測試並儲存」。連得上才會存起來。</li></ol>
    <form id="f" class="fields" style="grid-template-columns:minmax(0,1fr)"><label for="k">富果行情金鑰<input id="k" type="password" autocomplete="off" spellcheck="false" required></label><button class="main">測試並儲存</button></form><p id="r" role="status" style="margin-top:10px"></p>
    <small>${GUEST ? '你現在是訪客，關掉這一頁，金鑰就清掉。' : '登入的時候貼一次就好：上了鎖存在你自己的 Firebase，你的每個 Gmail 都能用。沒登入的話只存在這個瀏覽器。'}</small></div></details>`;

  async function show() {
    const key = hasKey(), hold = (await ledger(by)).hold.filter(h => /^\d/.test(h.id)), ids = [...new Set([...hold.map(h => h.id), ...lists.ids().filter(i => /^\d/.test(i))])].slice(0, 60), H = Object.fromEntries(hold.map(h => [h.id, h])), Q = {}; if (dead) return; trail.set(ids);
    box.innerHTML = `${head}<p class="row between" style="margin-top:6px"><span id="st" role="status"></span><span class="row" style="gap:8px"><button id="ntf" hidden>允許跳出通知</button><button id="re" hidden>重新連線</button></span></p>
    <div class="card row lvi" id="ix" style="margin-top:10px"></div><div id="sum"></div><div id="pal-d" hidden></div>
    ${ids.length ? `<div class="head"><h2>持股和自選</h2>${wideBtn()}</div><div id="ql">${listTable({ first: r => nameCell(r, H[r.id] ? ' <span class="tag">持有</span>' : ''), cols: [['p', '現價', wait, null, 'a x'], ['chg', '今天', wait, null, 'b x'], ['room', '離停損', wait, null, 'c x'], ['pnl', '損益', r => H[r.id] ? '—' : '', null, 'c x'], ['at', '時間', wait, null, 'c x']], rows: ids.map(id => ({ id, name: by[id]?.name || id, w: by[id]?.w || '' })), href: r => go(r.id) })}</div>` : `<div class="card" style="margin-top:12px">${pair('hold')}<p>還沒有持股或自選股。先到<a href="#hold">我的持股</a>記一筆，或在個股頁按「加入自選」。</p></div>`}
    <div class="card" style="margin-top:12px"><h2 style="margin-top:0">碰到停損怎麼辦</h2><p>照計畫賣，不要攤平，也不要把停損價往下改。沒空看盤的話，很多券商 App 有「智慧單」（觸價單、停損單），先設好，到價會自動送出。沒有設的話，收盤後看到跌破，隔天一開盤就賣。</p><p style="margin-top:8px"><small>${cutText(LB)}股票一秒會跳好幾次，一直盯著看容易做錯決定，開盤後和收盤前各看一次就夠了。均線和爆量的提醒要等收盤資料才會檢查，下單前以券商報價為準。</small></p></div>
    ${keyBox(key)}`;
    showTab(box); const st = $('#st', box); let D, said = '', timer = 0, slowly = 0, busy = false, last = 0, stream = null, J = null, stopIx = null;
    function draw(q) {
      if (Q[q.id]?.at > q.at) return; Q[q.id] = q; const today = dayOf(Date.now()), old = q.day && q.day < today; if (q.at) watchPrice(q, by[q.id]?.name || q.id); const r = $('#ql tbody', box)?.rows[ids.indexOf(q.id)]; if (!r) return; const p = q.p ?? q.trial, chg = q.ref ? (p / q.ref - 1) * 100 : null, stop = mine.memo(q.id).stop, room = stop && q.p ? (1 - stop / q.p) * 100 : null, h = H[q.id], own1 = h && q.p ? value([h], { [q.id]: { c: q.p } }, { fees: mine.fees(), asOf: q.day })[0] : null, c = r.cells;
      c[1].className = `num a x ${cls(chg)}`; c[1].innerHTML = `<b>${tick(p)}</b>${q.p == null ? '<br><small>試撮</small>' : q.up ? '<br><small>漲停</small>' : q.dn ? '<br><small>跌停</small>' : ''}`; c[2].innerHTML = delta(chg); c[3].innerHTML = room == null ? '<small>沒設</small>' : room <= 0 ? `<b class="critical">${room < 0 ? '低於' : '碰到'} ${tick(stop)}</b>` : `${n(room, 1)}%`; if (own1) c[4].innerHTML = `<span class="num ${cls(own1.pnl)}">${pc(own1.pnlPct)}</span>`; c[5].innerHTML = `<small>${old ? md(q.day) : q.at ? clock(q.at).slice(0, 5) : '收盤'}</small>`;
      const own = hold.filter(x => Q[x.id]?.p), v = own.reduce((s, x) => s + Q[x.id].p * x.shares, 0), day = own.reduce((s, x) => s + (Q[x.id].ref ? (Q[x.id].p - Q[x.id].ref) * x.shares : 0), 0), bad = own.filter(x => mine.memo(x.id).stop >= Q[x.id].p);
      $('#sum', box).innerHTML = own.length ? `<div class="kpis" style="margin-top:12px"><div><small>台股持股現值${own.length < hold.length ? `（${own.length}／${hold.length} 檔）` : ''}</small><b class="num amt">${n(v)}</b></div><div><small>${old ? `${md(q.day)} 當天` : '今天'}</small><b class="num amt ${cls(day)}">${day > 0 ? '+' : ''}${n(day)}</b></div><div><small>碰到或低於停損</small><b class="num ${bad.length ? 'critical' : ''}">${bad.length} 檔</b></div></div>` : '';
      // 小盾：有變化才換，價格一直跳的時候動畫才不會重來
      const G = liveGuard(own.map(x => ({ id: x.id, name: by[x.id]?.name || x.id, p: Q[x.id].p, day: Q[x.id].day, stop: mine.memo(x.id).stop }))), now = JSON.stringify(G); if (now !== said) { said = now; if (D && G) D.set(G); else D = pal($('#pal-d', box), 'd', G); }
    }
    // 慢的報價：今天的快照；沒有（還沒開盤、沒登入、今天的收盤已經到了）就用最近一次收盤
    async function slow() {
      clearTimeout(slowly); if (dead || J?.feed.state === 'on') return; const B = await live(m.asOf); if (dead || J?.feed.state === 'on') return;
      for (const id of ids) { const r = by[id], q = slowQuote(id, B?.rows[id], B) || (r?.c > 0 && !Q[id] ? { id, p: r.c, trial: null, ref: r.chg == null ? null : r.c / (1 + r.chg / 100), chg: r.chg, at: null, day: r.asOf || m.asOf } : null); if (q) draw(q); }
      const two = K => K?.bars?.length > 1 ? [K.bars.at(-1)[4], K.bars.at(-2)[4], K.bars.at(-1)[0]] : null; $('#ix', box).innerHTML = indexHTML(B, { TWII: two(T), TPEX: two(O) }, `<small>${B?.ix ? B.when : `${md(m.asOf)} 收盤`}</small>`);
      const s = ses(), say = B ? B.when >= '13:30' ? `${B.word}，三大法人和燈號等收盤後那次更新` : `${B.word}，每 10 分鐘更新` : m.asOf === twDay() ? `今天的收盤價（${md(m.asOf)}）` : s === 'open' ? `${md(m.asOf)} 收盤。${SAMPLE ? '' : '今天的報價大約開盤 25 分鐘後出現'}` : `${md(m.asOf)} 收盤，現在不是交易時間`;
      st.innerHTML = J ? `${status(J.feed)}。先看${esc(say)}` : `<span class="dot" style="background:var(--${B ? 'good' : 'mute'})"></span> ${esc(say)}`; if (!SAMPLE && s !== 'shut' || B) slowly = setTimeout(slow, SLOW);
    }
    // 名單少就一直訂閱；名單多就分批輪流。收盤後只查一次
    async function run() {
      if (dead || J.feed.state !== 'on' || !ids.length) return; const room = LIMIT - 2; if (ids.length <= room) { stream ??= J.feed.want('aggregates', ids, d => { const q = quote(d); if (q) draw(q); }); return; }
      if (busy || Date.now() - last < 5e3) return; busy = true; try { await sweep(J.feed, ids, draw, { size: room, stop: () => dead || document.hidden && !hold.length }); } finally { busy = false; last = Date.now(); } clearTimeout(timer); if (!dead && ses() !== 'shut') timer = setTimeout(run, EVERY);
    }
    if (key) {
      const stay = { stay: hold.length > 0 }; J = join(f => { if (dead || !J) return; $('#re', box).hidden = !['gone', 'busy'].includes(f.state); if (f.state === 'on') { clearTimeout(slowly); st.innerHTML = `${status(f)}${ses() === 'shut' ? '，現在不是交易時間，顯示最後一次的價格' : ''}`; run(); } else if (['gone', 'busy', 'bad'].includes(f.state)) slow(); else st.innerHTML = status(f); }, stay);
      st.innerHTML = status(J.feed); stopIx = liveIndex($('#ix', box), { TWII: T?.bars, TPEX: O?.bars }, '', stay);
    } else slow();
    const nt = $('#ntf', box); if (globalThis.Notification?.permission === 'default') { nt.hidden = false; nt.onclick = async () => { const r = await Notification.requestPermission(); nt.hidden = true; toast(r === 'granted' ? '好，這一頁開著時碰到停損會跳通知' : '沒有允許通知，改成只在網頁裡提示'); }; }
    const leave = () => { clearTimeout(timer); clearTimeout(slowly); stream?.(); stopIx?.(); J?.leave(); off = null; }; off = leave; const again = async () => { leave(); reset(); await show(); };
    $('#re', box).onclick = () => { J.feed.close(); J.feed.open(); };
    $('#rm', box)?.addEventListener('click', async e => { e.target.disabled = true; const all = isShared(); try { await dropKey(); } catch (x) { e.target.disabled = false; toast(`沒有移除成功：${x.message}`); return; } toast(all ? '已移除，每個 Gmail 都不再使用這把金鑰' : '已移除金鑰'); again(); });
    $('#f', box)?.addEventListener('submit', async e => {
      e.preventDefault(); const k = $('#k', box).value.trim(), r = $('#r', box), b = $('#f button', box), bad = t => { b.disabled = false; r.className = 'serious'; r.textContent = t; }; if (!keyOk(k)) { bad('這看起來不像金鑰，請確認有完整複製，前後不要有空白。'); return; }
      b.disabled = true; r.className = 'mute'; r.textContent = '連線測試中…'; const t = await tryKey(k); if (dead) return; if (t) { bad(t); return; } const at = await saveKey(k); if (dead) return; if (!at) { bad('金鑰可以用，但這個瀏覽器不允許儲存。'); return; }
      toast(at === 'all' ? '連上了，你的每個 Gmail 都能用，不用再貼' : GUEST ? '連上了，關掉這一頁就清掉' : '連上了，金鑰已存在這個瀏覽器'); again();
    });
  }
  await show(); return () => { dead = true; off?.(); };
}
