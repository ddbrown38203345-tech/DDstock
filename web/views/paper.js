// 模擬帳戶：用假錢照真的行情練習。收盤後下單，下一個交易日開盤成交，碰到停損自動賣；最後和「全部買 0050」比
import { $, $$, esc, all, load, loadK, n, pc, px, cls, act, go, md, store, toast, ACT } from '../util.js';
import { mine } from '../book.js';
import { newId, stats, isETF } from '../core/ledger.js';
import { run, openDay, dueDay, START } from '../core/paper.js';
import { positionSize, onTick, buyCost, stopLoss, affordable } from '../core/risk.js';
import { restDays, dayName } from '../core/dates.js';
import { qualify, rowFund } from '../core/stock.js';
import { stockField, bindStock, stockOf } from '../lookup.js';
import { line } from '../charts.js';
import { subnav, listTable, nameCell, say, how, warnBox } from './parts.js';
import { modal } from './forms.js';
import { verdict, versusWord } from '../core/perf.js';
import { health } from '../core/health.js';

const NO = '瀏覽器不允許儲存', list = () => store.get('sim', []), cash = () => +store.get('simc', 0) || mine.cap() || START, sign = v => `<span class="num ${cls(Math.round(v))}">${v > 0 ? '+' : ''}${n(v)}</span>`, won = v => `${v < 0 ? '賠' : '賺'} ${n(Math.abs(v))} 元`, wan = v => v % 1e4 ? n(v) + ' 元' : n(v / 1e4) + ' 萬';
const save = o => { const a = list(), x = { ...o, i: o.i || newId(), u: Date.now() }, i = a.findIndex(y => y.i === x.i); if (i < 0) a.push(x); else a[i] = x; return store.set('sim', a); };
const num = (id, label, v = '', more = '') => `<label for="${id}">${label}<input id="${id}" type="number" inputmode="decimal" step="any" min="0" value="${esc(v)}" ${more}></label>`;
const COLS = [['pct', '賺賠', c => `<b class="${cls(c.pct)}">${pc(c.pct)}</b>`, null, 'a x'], ['pnl', '金額', c => sign(c.pnl), null, 'b x'], ['how', '怎麼賣的', c => c.how === 'stop' ? '停損' : '自己賣', null, 'c x'], ['after', '賣掉之後', c => Math.abs(c.after) < 0.05 ? '—' : `<span class="${cls(c.after)}">${pc(c.after)}</span>`, null, 'c x'], ['d', '賣出日', c => md(c.d), null, 'c x'], ['days', '抱了幾天', c => n(c.days), null, 'pro x m'], ['p', '賣出價', c => px(c.p), null, 'pro x m']];

export default async function (box, _, sub) {
  const [by, m, C] = await Promise.all([all(), load('market'), load('cal').catch(() => null)]), L = m.light, R = mine.rules(), rest = restDays(C?.events); let dead = false, res = null;
  box.innerHTML = `${subnav('learn', 'paper')}<div class="row between"><h1>模擬帳戶</h1><button class="main" id="buy">買進</button></div><p class="mute">用假錢照真的行情練習，不會真的下單。</p><div id="out"><p class="loading">讀取資料中…</p></div>`;
  const out = $('#out', box), nm = id => esc(by[id]?.name || id), etf = isETF, T = (v, id) => onTick(v, etf(id));

  function start() {
    res = null; const now = cash(), amt = [...new Set([now, 1e5, 5e5, 1e6, 3e6])].sort((a, b) => a - b);
    out.innerHTML = `<div class="card" style="margin-top:14px"><h2 class="h3">不花真錢，先練習兩個月</h2><ol class="steps"><li><b>下單。</b>收盤後選一檔、寫好停損價，會照你的風控規則算出最多買幾股。</li><li><b>成交。</b>下一個交易日用開盤價買進。跌到停損價就自動賣掉，和真的一樣會跳空，也會買不到。</li><li><b>比一比。</b>隨時看得到：同樣的錢全部買 0050，會不會比較好。</li></ol><p><b>要用多少假錢？</b>和你真的打算投入的一樣多，最有感覺。</p><div class="chips" id="amt" role="group" aria-label="要用多少假錢" style="margin:10px 0 14px">${amt.map(v => `<button type="button" data-c="${v}" aria-pressed="${v === now}">${wan(v)}</button>`).join('')}</div><button class="main" id="go">買進第一檔</button></div>`;
    $('#amt', out).onclick = e => { const b = e.target.closest('button'); if (b) { store.set('simc', +b.dataset.c); $$('#amt button', out).forEach(x => x.setAttribute('aria-pressed', x === b)); } }; $('#go', out).onclick = () => buyForm();
  }
  async function draw() {
    const O = list().filter(o => !o.x); $('#buy', box).hidden = !O.length; if (!O.length) return start();
    const ids = [...new Set(O.map(o => o.id))], [base, ...ks] = await Promise.all(['0050', ...ids].map(i => loadK(i).catch(() => null))), K = Object.fromEntries(ids.map((id, i) => [id, ks[i]])), divs = Object.fromEntries((await Promise.all(ids.map(id => load('s/' + id).catch(() => null)))).map((s, i) => [ids[i], s?.div || []])); if (dead) return;
    const r = res = run(O, K, base, { cash: cash(), fees: mine.fees(), divs }), inv = r.pos.reduce((s, h) => s + h.v, 0) / r.total * 100, S = stats(r.closed), cut = r.closed.filter(c => c.how === 'stop'), fell = cut.filter(c => c.after < 0), broke = health({ rows: r.pos.map(h => ({ id: h.id, name: by[h.id]?.name || h.id, value: h.v, price: h.c, stop: h.s, pnlPct: h.pct, etf: etf(h.id), w: by[h.id]?.w || '' })), capital: r.total, rules: R, light: L }).list.filter(x => x.ok === false && ['level', 'one', 'all', 'flag'].includes(x.k)), [k, t, d] = r.days.length ? verdict(r, broke.length, '先處理上面寫的') : [];
    const what = o => o.t === 'buy' ? `買進 ${n(o.q)} 股${o.s ? `，停損 ${px(o.s)}` : ''}` : o.t === 'sell' ? `賣出 ${n(o.q)} 股` : `停損改成 ${px(o.s)}`;
    const when = o => { const due = dueDay(o.d, rest); return r.to >= due ? '當天沒有成交（暫停交易，或跌停賣不掉），會繼續等' : due <= openDay() ? `${dayName(due)}已經開盤，等收盤資料更新後就會顯示結果` : `${dayName(due)}開盤${o.t === 'stop' ? '後生效' : '成交'}`; };
    out.innerHTML = `${r.days.length ? `<div style="margin-top:12px">${say(`從 ${md(r.from)} 到 ${md(r.to)}，你${won(r.gain)}。`)}<p style="margin-top:4px">同樣的錢全部買 0050，會${won(r.gain0)}，你<b class="${r.gain >= r.gain0 ? 'good' : 'serious'}">${versusWord(r.gain, r.gain0)} ${n(Math.abs(r.gain - r.gain0))} 元</b>。</p></div>` : ''}
    <div class="kpis" style="margin-top:14px"><div><small>總資產</small><b class="num">${n(r.total)}</b><small>本金 ${n(r.cash)}</small></div><div><small>賺賠</small><b>${pc(r.gain / r.cash * 100)}</b><small>0050 是 ${pc(r.gain0 / r.cash * 100)}</small></div><div><small>最多曾經跌</small><b class="num">${n(r.dd, 1)}%</b><small>0050 是 ${n(r.dd0, 1)}%</small></div><div><small>股票占</small><b class="num ${inv > L.max + 5 ? 'serious' : ''}">${n(inv)}%</b><small>${esc(L.name)}上限 ${L.max}%</small></div></div>
    ${broke.length ? `<div style="margin-top:12px">${warnBox(broke.map(x => [x.lv, x.name, x.why + x.todo]), { critical: '立刻處理', serious: '要處理', warning: '留意' })}</div>` : ''}
    ${r.days.length > 1 ? `<div class="alert ${k === 'good' || k === 'mute' ? '' : k}" style="margin-top:12px"><b class="${k}">${k === 'good' ? '很好' : k === 'mute' ? '先看看' : '建議'}</b><span><b>${t}</b><br>${d}</span></div><div class="card" style="margin-top:12px"><h2 class="h3">總資產的走勢</h2><div class="legend"><span><i style="background:var(--c1)"></i>你</span><span><i style="background:var(--c2)"></i>全部買 0050</span></div><div id="ln" style="min-height:200px"></div></div>` : ''}
    ${r.wait.length ? `<h2>等待中的單</h2><ul class="card als">${r.wait.map(o => `<li><span><b>${nm(o.id)}</b> ${what(o)}<br><small>${when(o)}</small></span><button data-x="${esc(o.i)}">取消</button></li>`).join('')}</ul>` : ''}
    <h2>現在有的</h2>${r.pos.length ? `<div class="hold">${r.pos.map(h => { const s = h.s ? (1 - h.s / h.c) * 100 : null; const w = selling(h); return `<article class="card"><div class="row between"><h3><a href="${go(h.id)}">${nm(h.id)}</a> <small>${esc(h.id)}</small></h3><b class="num ${cls(h.pct)}">${pc(h.pct)}</b></div><p style="margin-top:6px">${n(h.q)} 股，成本 ${px(h.cost)}，現價 ${px(h.c)}，${won(h.pnl)}${h.div ? `，另外領了股利 ${n(h.div)} 元` : ''}。</p><p class="mute">${h.s ? `跌到 ${px(h.s)} 會自動賣，還有 ${n(s, 1)}%。` : '<span class="serious">還沒設停損。</span>'}</p><div class="row" style="gap:8px;margin-top:10px"><button data-s="${esc(h.id)}">${h.s ? '調高停損' : '設停損'}</button>${w < h.q ? `<button data-o="${esc(h.id)}">賣出</button>` : ''}</div>${w ? `<p class="mute" style="margin-top:8px">已經下單賣 ${n(w)} 股。</p>` : ''}</article>`; }).join('')}</div>` : `<p class="mute">目前沒有持股。沒有好機會的時候抱現金，也是一種練習。</p>`}
    ${r.closed.length ? `<h2>賣掉的 ${r.closed.length} 筆</h2><p class="mute">${S.n >= 5 ? `勝率 ${n(S.win * 100)}%，賺的平均 ${pc(S.gain)}，賠的平均 ${pc(S.loss)}。` : ''}${cut.length ? `停損了 ${cut.length} 次，其中 ${fell.length} 次賣掉之後又繼續跌。` : ''}「賣掉之後」是股價從賣出到現在又漲跌多少。</p><div style="margin-top:10px">${listTable({ first: c => nameCell({ id: c.id, name: by[c.id]?.name || c.id }), cols: COLS, rows: [...r.closed].reverse().slice(0, 60), href: c => go(c.id) })}</div>` : ''}
    ${r.fail.length ? `<details class="fold"><summary>沒有成交的 ${r.fail.length} 張單</summary><ul class="card als">${[...r.fail].reverse().slice(0, 20).map(o => `<li><span>${md(o.on)} ${nm(o.id)} ${what(o)}<br><small>${o.why}</small></span></li>`).join('')}</ul></details>` : ''}
    ${r.fills.length ? `<details class="fold"><summary>全部的成交和配息</summary><ul class="card evs">${[...r.fills].reverse().slice(0, 60).map(f => `<li>${md(f.d)} ${nm(f.id)} ${f.t === 'buy' ? '買進' : f.t === 'sell' ? (f.how === 'stop' ? '停損賣出' : '賣出') : '除權息'} <span class="num">${f.t === 'div' ? `${f.amt ? `領 ${n(f.amt)} 元` : ''}${f.more ? ` 配 ${n(f.more)} 股` : ''}` : `${n(f.q)} 股 @ ${px(f.p)}`}</span>${f.less ? '（錢不夠，沒有買滿）' : ''}</li>`).join('')}</ul></details>` : ''}
    ${how('收盤後下單，下一個交易日用開盤價成交；早上 9 點以後下的單，算再下一個交易日，才不會先看到答案。跌到停損價當天就賣，跳空跌破就用開盤價賣。整天鎖在漲停買不到，鎖在跌停賣不掉。手續費、交易稅、配息和配股都照實算，除息那天停損價跟著往下調。0050 是同一天開盤把錢全部買進，配息再買回來。只有台股和 ETF，不能融資、融券、當沖。', '怎麼成交的')}
    <p style="margin-top:16px"><button class="text" id="re">重新開始</button></p>`;
    if (r.days.length > 1) line($('#ln', out), r.days.map(x => [x[0].replaceAll('-', '/'), x[1] / r.cash * 100, x[2] / r.cash * 100]), { h: 200, series: [{ k: 1, color: 'var(--c1)', name: '你' }, { k: 2, color: 'var(--c2)', name: '0050' }], unit: '%', d: 1, zero: true, label: `報酬率走勢：你 ${pc(r.gain / r.cash * 100)}，0050 ${pc(r.gain0 / r.cash * 100)}` });
    $('#re', out).onclick = () => modal('重新開始', '<p style="margin-top:12px">會清掉模擬帳戶全部的單，從頭來過。你真正的持股和紀錄不受影響。</p><p style="margin-top:14px"><button class="main">清掉，重新開始</button></p>', () => { const old = list(), u = Date.now(); store.set('sim', old.map(o => o.x ? o : { ...o, x: 1, u })); draw(); toast('已經清掉', ['復原', () => { store.set('sim', old.map(o => ({ ...o, u: Date.now() }))); if (!dead) draw(); }]); });
  }
  out.addEventListener('click', e => {
    const d = e.target.closest('button')?.dataset; if (!d) return; const h = res?.pos.find(x => x.id === (d.s || d.o));
    if (d.x) { const o = list().find(y => y.i === d.x); if (!save({ ...o, x: 1 })) return toast(NO); draw(); toast('已取消', ['復原', () => { save({ ...o }); if (!dead) draw(); }]); } else if (d.s && h) stopForm(h); else if (d.o && h) sellForm(h);
  });

  // 下一個成交日的說法，三個小視窗共用
  const soon = () => { const d = openDay(); return `${dayName(dueDay(d, rest))}開盤`; };
  async function buyForm(id = '') {
    let kid = null, hand = false;
    const fees = mine.fees(), pending = (res?.wait || []).filter(o => o.t === 'buy'), total = res?.total || cash();
    // 未成交的單也要預留手續費，水位仍按市值計算。
    const left = (res?.money ?? cash()) - pending.reduce((s, o) => s + buyCost(o.q, o.p, { id: o.id, fees }), 0);
    const held = (res?.pos || []).reduce((s, h) => s + h.v, 0) + pending.reduce((s, o) => s + o.q * o.p, 0);
    const low = id => res?.pos.find(h => h.id === id)?.s || 0, first = !store.get('simc', 0);
    // 和個股頁帶去風控試算的買進價一致，實際成交仍採下次開盤價。
    const price = r => r.c > 0 ? +r.c.toFixed(2) : 0;
    const trade = (r, stop) => ({ id: r.id, d: dueDay(openDay(), rest), fees, entry: price(r), stop, capital: total, riskPct: R.risk, maxPct: R.one, exposureMax: L.max, invested: held });
    const wrong = (r, s) => !(s > 0) ? '先寫好停損價，這是最重要的練習' : s >= price(r) ? `停損價要低於現在的 ${n(price(r), 2)}` : s < low(r.id) ? `這檔原本的停損是 ${px(low(r.id))}，加碼也不能往下調` : '';
    const d = modal('模擬買進', `<div class="fields" style="margin-top:12px">${stockField('pi', '買哪一檔（台股或 ETF）', id, 'required')}${num('ps', '跌到多少要賣（停損價）', '', 'required')}${num('pq', '買幾股', '', 'required step="1"')}</div><div id="pn" aria-live="polite" style="margin-top:10px"></div><p style="margin-top:14px"><button class="main">下單</button></p>`, async () => {
      const r = stockOf($('#pi', d)), s = r && T(+$('#ps', d).value, r.id), q = Math.floor(+$('#pq', d).value); if (!r) return '找不到這檔股票，請從清單裡選';
      if (wrong(r, s)) { $('#ps', d).focus(); return false; } if (!(q > 0)) return '請填要買幾股'; // 停損哪裡不對，欄位下面已經寫了
      const max = affordable(left, price(r), trade(r, s)); if (q > max) return `現金不夠，含手續費最多買 ${n(max)} 股`;
      if (!await loadK(r.id).catch(() => null)) return '讀不到這檔的歷史股價，先選別檔';
      if (!store.get('simc', 0)) store.set('simc', cash()); if (!save({ t: 'buy', id: r.id, q, d: openDay(), p: price(r), s })) return NO; toast(`已下單：${r.name}，${soon()}成交`); draw();
    });
    const calc = () => {
      const r = stockOf($('#pi', d)), N = $('#pn', d); if (!r) { N.innerHTML = !$('#pi', d).value ? '' : `<p class="mute">${$('#pi-l button', d) ? '從清單裡選一檔。' : '找不到這檔股票'}</p>`; kid = null; return; }
      if (kid !== r.id) { kid = r.id; hand = false; $('#ps', d).value = Math.max(low(r.id), T(r.stop > 0 && r.stop < r.c ? r.stop : r.c * (1 - R.stop / 100), r.id)); }
      const s = T(+$('#ps', d).value, r.id), e = wrong(r, s), order = trade(r, s), z = positionSize(order), max = affordable(left, order.entry, order);
      if (!hand) $('#pq', d).value = !e && z.ok && Math.min(z.shares, max) || '';
      const q = Math.max(0, Math.floor(+$('#pq', d).value) || 0), cost = buyCost(q, order.entry, order), loss = stopLoss(q, order), bad = [];
      if (!max || q > max) bad.push(`現金不夠，含手續費最多買 ${n(max)} 股。`);
      if (['avoid', 'hot'].includes(r.act)) bad.push(`${esc(r.name)}現在是「${ACT[r.act]}」${r.title ? `：${esc(r.title)}` : ''}。`); if (r.ind !== 'ETF') { const Q = qualify(rowFund(r)); if (!Q.pass) bad.push('沒有通過你的兩大條件（獲利穩定、價格不貴）。'); }
      if (z.ok && !z.shares) bad.push(z.limit.startsWith('大盤') ? `${esc(L.name)}時股票最多放資金的 ${L.max}%，你已經有 ${n(held / total * 100)}%，照規則這次不要買。` : `照你的規則，買 1 股就超過上限（${esc(z.limit)}）。`); else if (z.ok && q > z.shares) bad.push(`超過規則建議的 ${n(z.shares)} 股（${esc(z.limit)}）。`);
      N.innerHTML = `<p>按最近收盤 ${n(order.entry, 2)} 試算。${q && !e ? `買 ${n(q)} 股含手續費約 ${n(cost)} 元，占資金 ${n(cost / total * 100, 1)}%；在停損價 ${n(s, 2)}（${pc((s / order.entry - 1) * 100)}）成交，含費稅約賠 ${n(loss, Number.isInteger(loss) ? 0 : 2)} 元，占 ${n(loss / total * 100, 2)}%。` : ''}</p>${e ? `<p class="critical" style="margin-top:6px"><b>${e}。</b></p>` : bad.length ? `<div class="alert warning"><b class="warning">先想一下</b><span>${bad.join('<br>')}<br><small>這是練習，現金夠時仍可下單。</small></span></div>` : ''}<small>${soon()}成交，實際價格以當天開盤為準。${first ? `用 ${wan(cash())}假錢開始；想換金額，先關掉這個視窗再選。` : `還有現金 ${n(left)} 元。`}</small>`;
    };
    d.addEventListener('input', e => { if (e.target.id === 'pq') hand = true; calc(); }); await bindStock($('#pi', d), { kinds: ['tw'], onPick: calc, onTake: () => matchMedia('(pointer:coarse)').matches ? $('#pi', d).blur() : $('#ps', d).focus() }); calc(); // 選好股票先看一眼停損和股數，按 Enter 不會直接下單
  }
  const selling = h => (res?.wait || []).filter(o => o.t === 'sell' && o.id === h.id).reduce((s, o) => s + o.q, 0);
  function sellForm(h) {
    const max = h.q - selling(h), d = modal(`模擬賣出：${by[h.id]?.name || h.id}`, `<div class="fields" style="margin-top:12px">${num('sq', `賣幾股（最多 ${n(max)} 股）`, max, `required step="1" max="${max}"`)}</div><p class="mute" style="margin-top:8px">${soon()}成交，實際價格以當天開盤為準。</p><p style="margin-top:14px"><button class="main">下單</button></p>`, () => {
      const q = Math.floor(+$('#sq', d).value); if (!(q > 0) || q > max) return `請填 1 到 ${n(max)}`; if (!save({ t: 'sell', id: h.id, q, d: openDay(), p: h.c, s: 0 })) return NO; toast(`已下單，${soon()}成交`); draw();
    });
  }
  // 停損只能往上調。往下調等於沒有停損，這是最常見的壞習慣
  function stopForm(h) {
    const hint = by[h.id]?.stop > (h.s || 0) && by[h.id].stop < h.c ? by[h.id].stop : h.s || h.c * (1 - R.stop / 100), d = modal(`${h.s ? '調高停損' : '設停損'}：${by[h.id]?.name || h.id}`, `<div class="fields" style="margin-top:12px">${num('sp', '新的停損價', T(hint, h.id), 'required')}</div><p class="mute" style="margin-top:8px">現價 ${px(h.c)}，成本 ${px(h.cost)}${h.s ? `，原本 ${px(h.s)}` : ''}。賺錢之後把停損調到成本以上，除非跳空大跌，這筆就不會賠。</p><p style="margin-top:14px"><button class="main">存起來</button></p>`, () => {
      const s = T(+$('#sp', d).value, h.id); if (!(s > 0) || s >= h.c) return `停損價要低於現在的 ${px(h.c)}`; if (h.s && s <= h.s) return '停損只能往上調，不能往下調'; if (!save({ t: 'stop', id: h.id, q: 0, d: openDay(), p: h.c, s })) return NO; toast(`停損會從${soon()}後改成 ${px(s)}`); draw();
    });
  }

  $('#buy', box).onclick = () => buyForm(); await draw();
  if (/^\d\w{3,5}$/.test(sub || '')) { history.replaceState(history.state, '', '#paper'); if (!dead) buyForm(by[sub] ? sub : ''); }
  return () => { dead = true; };
}
