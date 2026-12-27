// 風控工具：先看能不能買，再算買幾股；出場規則回放；賠多少要漲多少才回本。保命規則在筆記頁
import { $, esc, load, loadK, all, n, px, pc, store, cls, fileOf, act, ACT, lists, toast, amt } from '../util.js';
import { positionSize, recover, replay, onTick } from '../core/risk.js';
import { adjust, indexOf, later, asNow } from '../core/kbars.js';
import { live } from '../core/ledger.js';
import { stockField, bindStock, stockOf } from '../lookup.js';
import { mine, holdings } from '../book.js';
import { subnav, easyNote } from './parts.js';
import { planForm, record, bellForm, today } from './forms.js';

const DEMO = 500000;
export default async function (box) {
  const [m, by] = await Promise.all([load('market'), all()]), L = m.light, R = mine.rules(), pick = (list, v) => [...new Set([...list, +v])].sort((a, b) => a - b);
  // 記帳或另一頁修改後，先依最新交易與分割重算。讀取期間不保留舊的可買股數。
  const snapshot = () => JSON.stringify([mine.tx(), store.get('skip', []), mine.fees()]);
  let saved = snapshot(), H = await holdings(by), refreshing = false;
  const c = { ...store.get('calc', {}), risk: R.risk, max: R.one }, rp = store.get('replay', { id: '3037', date: '', price: '' }), buys = live(mine.tx()).filter(t => t.t === 'buy' && by[t.id]).slice(-6).reverse(); let dead = false;
  const num = (id, label, v, step = 'any') => `<label for="${id}"><span>${label}</span><input id="${id}" type="number" inputmode="decimal" min="0" step="${step}" value="${esc(v ?? '')}"></label>`, sel = (id, label, list, v) => `<label for="${id}">${label}<select id="${id}">${pick(list, v).map(x => `<option value="${x}" ${+v === x ? 'selected' : ''}>${x}%</option>`).join('')}</select></label>`;
  box.innerHTML = `${subnav('hold', 'risk')}<h1>風控工具</h1>
  <h2 style="margin-top:12px">試算股數</h2><p class="mute" style="margin-bottom:10px">依<a href="#plan">風控規則</a>試算，不改帳本。股票和現金總額在<a href="#hold">我的持股</a>設定。</p><div class="grid${c.id && c.entry && c.stop ? ' risk-ready' : ''}"><form class="card fields" id="f" style="align-items:end;align-content:space-evenly">${stockField('sid', '哪一檔', c.id || '')}${num('cap', '試算資金（台幣）', mine.cap() || '')}${num('ent', '買進價', c.entry)}${num('stp', '停損價', c.stop)}${sel('rk', '這筆最多賠總資金的', [0.5, 1, 1.5, 2], c.risk)}${sel('mx', '單一個股上限', [10, 15, 20, 30], c.max)}</form><div class="card" id="res" aria-live="polite"></div></div>
  <div class="pro"><h2>如果當時有照規則出場</h2><p class="mute">選一筆過去的買進，看不同出場方法差多少。這就是「抱上去又抱下來」和「漲多回落就先走」的差別。</p>
  ${buys.length ? `<div class="chips slide" style="margin:10px -16px">${buys.map((t, i) => `<button type="button" data-b="${i}">${esc(by[t.id].name)} ${esc(t.d.slice(2).replaceAll('-', '/'))}</button>`).join('')}</div>` : ''}<div class="card"><form class="fields" id="rf" style="align-items:end">${stockField('ri', '哪一檔', rp.id)}<label for="rd">買進日期<input id="rd" type="date" value="${esc(rp.date)}"></label>${num('rp', '買進價（空白＝當日收盤）', rp.price)}<button class="main">算給我看</button></form><div id="ro" style="margin-top:14px"></div></div></div>
  <section class="pro"><h2>賠多少要漲多少才回本</h2><div class="card"><table><thead><tr><th>賠掉</th><th>要漲</th></tr></thead><tbody>${[10, 20, 30, 50, 60].map(v => `<tr><td>${v}%</td><td class="num">${n(recover(v))}%</td></tr>`).join('')}</tbody></table><small>所以停損要早：賠 10% 很容易賺回來，賠 60% 要再漲 1.5 倍。</small></div></section>${easyNote('「如果當時有照規則出場」的回放，和回本對照表')}`;

  const usd = id => !!id && !/^\d/.test(id), label = id => { for (const [k, t] of [['ent', '買進價'], ['stp', '停損價']]) $(`label[for=${k}] span`, box).textContent = t + (usd(id) ? '（美元）' : ''); };
  // 只記住試算的股票和價位。總資金由持股頁儲存，這裡的金額只用於當次試算。
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      const version = snapshot(), next = await holdings(by);
      if (dead) return;
      saved = version; H = next;
    } catch {
      if (!dead) $('#res', box).textContent = '無法核對持股，請重新整理後再試。';
      return;
    } finally { refreshing = false; }
    calc();
  }
  let now = null, who = null; const calc = e => {
    if (dead) return;
    const r0 = stockOf($('#sid', box)), id = r0?.id || '', typed = $('#sid', box).value.trim(), cap = $('#cap', box), own = +cap.value, capital = cap.value ? own : DEMO, entry = +$('#ent', box).value, stop = +$('#stp', box).value, risk = +$('#rk', box).value, max = +$('#mx', box).value, us = usd(id), k = us ? H.fx : 1, F = mine.fees(), out = $('#res', box);
    if (e && e.target?.id !== 'cap' && id) store.set('calc', { id, name: r0.name, entry, stop }); now = null; who = r0 && { id, name: r0.name, c: by[id]?.c ?? entry };
    if (saved !== snapshot()) {
      out.textContent = '正在重算目前持股…';
      refresh();
      return;
    }
    const held = H.rows.reduce((s, r) => s + r.value, 0);
    if (own > 0 && H.rows.some(row => !row.known || !Number.isFinite(by[row.id]?.c) || by[row.id].c <= 0)) {
      out.innerHTML = '<p class="serious">部分持股沒有可用報價，無法核對目前市值。請先到<a href="#hold">我的持股</a>確認。</p>';
      return;
    }
    if (typed && !id) { out.innerHTML = `<p class="serious">找不到「${esc(typed.slice(0, 20))}」，請從清單裡選一檔。</p>`; return; }
    if (cap.validity.badInput || !(capital > 0)) { out.innerHTML = '<p class="serious">請填大於 0 的試算總資金。</p>'; return; }
    if (own > 0 && own < held) { out.innerHTML = `<h3>總資金好像填錯了</h3><p class="serious">試算的 ${amt(n(own))} 元，比持股市值 ${amt(n(held))} 元還少。總資金要包含股票和現金。這裡只是試算，你原本設的總資金沒有改變。</p>`; return; }
    const inv = own > 0 ? held : 0, same = inv && id ? H.rows.find(h => h.id === id)?.value || 0 : 0;
    const r = positionSize({ capital: capital / k, riskPct: risk, entry, stop, maxPct: max, exposureMax: L.max, invested: inv / k, investedHere: same / k, id, d: today(), fees: F }), unit = us ? '美元' : '元', tw = v => us ? `（約台幣 ${n(v * k)} 元）` : '';
    // 先講這檔現在能不能買，再講股數。現在不能買的，下一步是加入自選、設提醒，等它好轉
    const bad = ['avoid', 'hot'].includes(r0?.act), later = who ? `${lists.has(id) ? '' : '<button type="button" data-do="wl">加入自選</button>'}<button type="button" data-do="bell">價格到了提醒我</button>` : '', step = h => h ? `<p class="row" style="gap:8px;margin-top:14px">${h}</p>` : '';
    const basis = r0?.c > 0 && entry === +r0.c.toFixed(2) ? '以最近收盤價假設買進' : id ? '以欄內價格假設買進' : '未選代號，按一般台股試算';
    const head = !r0 ? '' : bad ? `<div class="alert critical" style="margin:0 0 12px"><b>先不要買</b><span>${esc(r0.name)}現在是「${ACT[r0.act]}」${r0.title ? `：${esc(r0.title)}` : ''}。下面是等它好轉之後，最多能買的數量。</span></div>` : r0.act ? `<p style="margin-bottom:10px">${act(r0.act)} ${r0.act === 'watch' ? '<b class="serious">先不要買，只看額度。</b>' : ''}<small>${esc(r0.name)}${r0.title ? `：${esc(r0.title)}` : ''}</small></p>` : '', flag = /stop|alter|punish/.test(r0?.w || '') ? '<p class="serious">這檔正被交易所處置或變更交易，建議先不要買。</p>' : '';
    if (!r.ok) { out.innerHTML = `${head}<p>${esc(r.reason)}</p>`; return; }
    const room = `${esc(L.name)}時股票最多放資金的 ${L.max}%${inv ? `，你已經持有 ${n(inv / capital * 100)}%` : ''}`;
    const reserved = same ? `這檔已占總資金 ${n(same / capital * 100, 1)}%，已從單檔上限扣除。` : '';
    if (!r.shares) { out.innerHTML = `${head}<h3>這次不要買</h3><p>${reserved}${r.limit.startsWith('大盤') ? `${room}，沒有額度了。要買新的，先賣掉比較弱的。` : `照你的規則，買 1 股就會超過上限（${esc(r.limit)}）。`}</p>${step(later)}`; return; }
    now = { id, name: r0?.name, q: r.shares, entry, stop };
    const part = us || !(r0?.amt > 0) ? 0 : r.amount / r0.amt / 1e6, heavy = part > 10 ? `<p class="serious">這等於它一天成交的 ${n(part)}%，想賣的時候可能要分好幾天，或賣在比較低的價格。</p>` : '';
    out.innerHTML = `${head}<p class="mute">${basis}，買進價 ${n(entry, 2)} ${unit}、停損價 ${n(stop, 2)} ${unit}。</p><small>${esc(r0?.name || '這檔股票')}${bad || r0?.act === 'watch' ? '的試算上限' : '最多買'}</small><div class="price num">${n(r.shares)} 股</div><p>${us ? '' : r.lots ? `${n(r.lots)} 張${r.odd ? `又 ${n(r.odd)} 股` : ''}，` : '用零股買，'}市值約 ${n(r.amount, us ? 2 : 0)} ${unit}${tw(r.amount)}，占資金 ${n(r.pct, 1)}%</p><p>停損碰到就賣。若按停損價成交（${pc(r.stopPct)}），含買賣費稅約賠 <b>${n(r.loss, Number.isInteger(r.loss) ? 0 : 2)}</b> ${unit}，占資金 ${n(r.lossPct, 2)}%。跳空或賣不掉可能賠更多。</p>${flag}${heavy}<small>${reserved}這次的上限來自${esc(r.limit)}。${room}。${own > 0 ? '' : `<b class="serious">還沒填總資金，先用 ${n(DEMO)} 元舉例。</b>`}${us ? `匯率用 ${n(H.fx, 2)}；手續費用${F.us ? `你填的 ${F.us}%` : ' 0，可以到交易紀錄改成你的券商費率'}。` : ''}</small>${id ? step(`${bad ? later : ''}<button type="button" data-do="plan">寫成計畫</button><button type="button" data-do="buy">已經買了，記到持股</button>${us ? '' : `<a class="btn" href="#paper/${id}">用假錢試買</a>`}`) : ''}`;
  };
  // 換一檔就帶入它的收盤價和停損；認不得就清掉，免得用到上一檔的數字
  const fill = r => { const mm = r && mine.memo(r.id).stop, s = !r ? null : mm > 0 && mm < r.c ? mm : r.stop > 0 ? r.stop : r.c * (1 - R.stop / 100); label(r?.id); $('#ent', box).value = r?.c > 0 ? +r.c.toFixed(2) : ''; $('#stp', box).value = r ? (usd(r.id) ? +s.toFixed(2) : onTick(s, /^00/.test(r.id))) : ''; calc({}); };
  $('#f', box).addEventListener('input', e => { if (e.target.id !== 'sid') calc(e); }); $('#f', box).onsubmit = e => e.preventDefault();
  $('#res', box).addEventListener('click', e => { const k = e.target.closest('[data-do]')?.dataset.do; if (!k || !who) return; if (saved !== snapshot()) { calc(); return; } if (k === 'wl') { if (lists.has(who.id)) toast('已在自選'); else toast(...lists.star(who.id, () => { if (box.isConnected) calc(); })); calc(); } else if (k === 'bell') bellForm(who.id, who.name, who.c, m.asOf); else if (!now) return; else if (k === 'plan') planForm(now.id, now.name, { price: by[now.id]?.c ?? now.entry, stop: now.stop, set: now.stop }, () => toast('計畫已存好，在個股頁的「我的」和持股頁都看得到')); else record({ t: 'buy', id: now.id, q: now.q, p: now.entry, stop: now.stop }, () => calc()); });

  // 回放用還原權息的價格算報酬，畫面上的價格換回當天實際成交價
  const doReplay = async keep => {
    const r0 = stockOf($('#ri', box)), id = r0?.id || (keep ? '' : rp.id), d = $('#rd', box).value, price = +$('#rp', box).value, o = $('#ro', box); if (!id) { o.innerHTML = '<p class="serious">找不到這檔股票，請從清單裡選。</p>'; return; }
    const K = await loadK(fileOf(id)).catch(() => null); if (dead) return; if (!K || K.bars.length < 80) { o.innerHTML = '<p>這檔沒有足夠的歷史資料。</p>'; return; }
    const B = adjust(K.bars, K.factor), date = d || K.bars.at(-60)[0], fx = x => (K.factor[Math.max(0, indexOf(K.bars, x))] || 1) * later(K.sp, x); $('#rd', box).value = date; const s = K.bars.findIndex(b => b[0] >= date), r = s < 0 ? null : replay(B, date, price > 0 ? price * asNow(K, date, price) * K.factor[s] : 0, { id, us: mine.fees().us }); if (keep) store.set('replay', { id, date, price: price || '' });
    if (!r) { o.innerHTML = `<p>可以回放的日期是 ${K.bars[0][0].replaceAll('-', '/')} 到 ${K.bars.at(-2)[0].replaceAll('-', '/')}。</p>`; return; }
    const best = Math.max(...r.results.map(x => x.pct)); o.innerHTML = `<p><b>${esc(K.name)}</b>　${esc(r.start.replaceAll('-', '/'))} 以 ${px(r.entry / fx(r.start))} 買進，最高收盤曾到 ${px(r.peak.price / fx(r.peak.date))}（${esc(r.peak.date.replaceAll('-', '/'))}，含息 ${pc(r.peak.pct)}）</p><table class="fit" style="margin-top:8px"><thead><tr><th>出場方法</th><th>出場日</th><th>價格</th><th>報酬</th></tr></thead><tbody>${r.results.map(x => `<tr><td>${esc(x.name)}</td><td>${x.held ? '還持有' : esc(x.exit.slice(2).replaceAll('-', '/'))}</td><td class="num">${px(x.price / fx(x.exit))}</td><td class="num ${cls(x.pct)}"><b>${pc(x.pct)}</b>${x.pct === best ? '<br><small>最好</small>' : ''}</td></tr>`).join('')}</tbody></table><small>報酬含股利、已扣手續費和稅。固定停損碰到就賣；其他方法收盤觸發、隔天開盤賣出。單一例子不能證明哪個方法最好，移動停利在盤整時會被洗出場；重點是有規則就不會放著大賠。</small>`;
  };
  $('#rf', box).onsubmit = e => { e.preventDefault(); doReplay(true); };
  box.addEventListener('click', e => { const t = buys[e.target.closest('[data-b]')?.dataset.b]; if (!t) return; $('#ri', box).setStock(t.id); $('#rd', box).value = t.d; $('#rp', box).value = t.p; doReplay(true); });
  await Promise.all([bindStock($('#sid', box), { onPick: fill }), bindStock($('#ri', box), { onPick: () => { $('#rd', box).value = ''; $('#rp', box).value = ''; } })]); if (dead) return;
  const changed = () => { if (!dead && saved !== snapshot()) calc(); };
  const storage = e => { if (e.key == null || /[.](tx|skip|fee|pos)$/.test(e.key)) changed(); };
  window.addEventListener('storage', storage);
  window.addEventListener('focus', changed);
  label(c.id); calc(); doReplay();
  return () => { dead = true; window.removeEventListener('storage', storage); window.removeEventListener('focus', changed); };
}
