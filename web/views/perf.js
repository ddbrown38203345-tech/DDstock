// 績效，三個分頁。和 0050 比：賺賠多少、哪幾檔幫忙或拖累。買賣習慣：勝率、賺賠比、計畫有沒有照做。股利：未來一年大概領多少
import { $, $$, esc, all, load, loadK, n, pc, px, cls, go, md, fileOf, store, amt } from '../util.js';
import { mine } from '../book.js';
import { live, isUS, offDay, missing, stats, TYPES } from '../core/ledger.js';
import { versus, verdict, versusWord, monthly, income, NHI, WIRE } from '../core/perf.js';
import { line, bars } from '../charts.js';
import { subnav, listTable, nameCell, sortRows, turn, wideBtn, say, how, easyNote, tabBar, panel, tabs } from './parts.js';
import { checkup } from '../checkup.js';
import { record, txForm, addDivs } from './forms.js';

const D = d => d.replaceAll('-', '/'), sign = v => `<span class="num amt ${cls(Math.round(v))}">${v > 0 ? '+' : ''}${n(v)}</span>`, won = v => `${v < 0 ? '賠' : '賺'} ${amt(n(Math.abs(v)))} 元`, TABS = [['vs', '和 0050 比'], ['habit', '買賣習慣'], ['div', '股利']], DAY = 864e5, gap = (a, b) => (Date.parse(b) - Date.parse(a)) / DAY;
const COLS = [['gain', '賺賠', r => `<b>${sign(r.gain)}</b>`, null, 'a'], ['diff', '比 0050', r => sign(r.diff), null, 'c'], ['gain0', '改買 0050', r => sign(r.gain0), null, 'c'], ['pct', '報酬率', r => pc(r.pct), null, ''], ['pct0', '0050 報酬率', r => pc(r.pct0), null, 'pro'], ['paid', '總共買進', r => amt(n(r.paid)), null, 'pro']];

export default async function (box, _, sub) {
  const [by, m, tt] = await Promise.all([all(), load('market'), load('themes')]), st = { sort: 'diff', dir: -1 }; let span = 'all', year = '', tab = TABS.some(x => x[0] === sub) ? sub : 'vs', dead = false; const fx = m.indices.find(x => x.k === 'TWD')?.c || 32;
  box.innerHTML = `${subnav('hold', 'perf')}<h1>績效</h1><div id="out"><p class="loading">讀取資料中…</p></div>`;
  const out = $('#out', box);

  async function draw() {
    const tx = mine.tx(), T = live(tx), ids = [...new Set(T.filter(t => t.t === 'buy').map(t => t.id))];
    if (!ids.length) { out.innerHTML = `<div class="card" style="margin-top:14px"><h2 class="h3">記下買賣後，這裡會回答一個問題</h2><p style="margin-top:8px"><b>你花時間選股，有比直接買 0050 好嗎？</b></p><p style="margin-top:8px">做法是：你每次買進時，假設同一天拿一樣多的錢買 0050。你賣掉幾成，0050 也賣掉幾成。最後比誰賺得多、誰中途跌得深。</p><p class="row" style="margin-top:12px;gap:8px"><button class="main" id="add">記一筆</button><a class="btn" href="#hold">一次貼上多檔</a></p></div>`; $('#add', out).onclick = () => record({}, draw); return; }
    const [base, ...ks] = await Promise.all(['0050', ...ids.map(fileOf)].map(f => loadK(f).catch(() => null))), K = Object.fromEntries(ids.map((id, i) => [id, ks[i]])), { H, C } = await checkup(by, { themes: tt.themes, light: m.light }), r = base ? versus(tx, K, base, { fees: mine.fees(), fx, cuts: H.cuts }) : null, hold = H.hold, broke = C.list.filter(x => x.ok === false).length, divs = Object.fromEntries((await Promise.all(ids.map(id => load('s/' + fileOf(id)).catch(() => null)))).map((s, i) => [ids[i], s?.div || []])); if (dead) return;
    // 先看紀錄本身有沒有問題：價格和那天對不起來、漏記分割或股利，都會讓比較失準
    const pending = list => missing(list, divs, m.asOf, store.get('skip', []), K);
    const odd = T.filter(t => t.t === 'buy' || t.t === 'sell').map(t => [t, offDay(K[t.id], t.d, +t.p)]).filter(x => x[1]), gone = pending(tx), cut = H.cuts.length > 0, lost = gone.filter(x => x.t === 'div').reduce((s, x) => s + x.q * x.p * (isUS(x.id) ? fx : 1), 0), nm = id => esc(by[id]?.name || id);
    const I = income(hold.filter(h => !isUS(h.id)), divs, m.asOf), worth = hold.filter(h => !isUS(h.id)).reduce((s, h) => s + h.shares * (by[h.id]?.c ?? h.cost), 0), top = I.months.indexOf(Math.max(...I.months)), us = hold.some(h => isUS(h.id));
    const fix = `${H.bad.length ? `<div class="alert serious" style="margin-top:12px"><b class="serious">要修正</b><span>有 ${H.bad.length} 筆賣出超過當時持股，整筆交易和費稅都先不計入績效。<a href="#log">查看交易紀錄</a></span></div>` : ''}${cut ? `<div class="alert serious" style="margin-top:12px"><b class="serious">先補記</b><span><b>有股票分割或減資過，紀錄還沒跟著改</b><br>下面先照新的股數算。<a href="#hold">到持股頁補記</a></span></div>` : ''}${odd.length ? `<div class="alert serious" style="margin-top:12px"><b class="serious">先確認</b><span><b>有 ${odd.length} 筆的價格和那天的股價對不起來，比較會不準</b><br>請改成實際買賣的日期和價格。<ul class="als">${odd.slice(0, 3).map(([t, x]) => `<li><span>${nm(t.id)} ${D(t.d)} ${TYPES[t.t]} ${amt(px(+t.p))}<br><small>${md(x.d)} 的股價在 ${px(x.lo)} 到 ${px(x.hi)} 之間</small></span><button data-e="${esc(t.i)}">改</button></li>`).join('')}</ul>${odd.length > 3 ? `<small>還有 ${odd.length - 3} 筆，改好後會接著列出來。</small>` : ''}</span></div>` : ''}${!cut && gone.length ? `<div class="alert warning" style="margin-top:12px"><b class="warning">漏記</b><span><b>有 ${gone.length} 筆股利或配股還沒記${lost ? `，少算了大約 ${amt(n(lost))} 元` : ''}</b><br><span class="row" style="gap:8px;margin-top:8px"><a class="btn" href="#hold">一筆一筆看</a></span></span></div>` : ''}`;
    // 對帳明細一次只顯示一個入口，切換分頁也保留原有的修正動作。
    const reason = H.bad.length ? '超賣未計入' : cut ? '分割待補記' : odd.length ? `${odd.length} 筆價格待核對` : '股利待補記';
    const add = !cut && gone.length ? `<button class="main" id="allin">補記 ${gone.length} 筆股利</button>` : '';
    const review = fix ? `<div id="pf-fix"><details class="fold"><summary class="serious">暫估・${reason}</summary>${fix}</details>${add}</div>` : '';
    const money = `<h2 style="margin-top:14px">未來一年大約會領多少股利</h2>${I.rows.length ? `<div class="card">${say(`大約 ${amt(n(I.net))} 元，${worth ? `是現在市值的 ${n(I.gross / worth * 100, 1)}%` : ''}。${I.months[top] > 0 ? `最多的是 ${top + 1} 月。` : ''}`)}<div class="mon12" role="list" aria-label="每個月大約領多少">${I.months.map((v, i) => `<div role="listitem"${v > 0 ? '' : ' class="mute"'}><small>${i + 1} 月</small><b class="num">${v > 0 ? amt(n(v)) : '—'}</b></div>`).join('')}</div>${how(`假設每一檔都和最近一年配得一樣多，用你現在的股數算。單筆 ${n(NHI.min)} 元以上先扣 ${NHI.rate * 100}% 健保補充保費，每筆再扣 ${WIRE} 元匯費，還沒算所得稅。月份是除息的月份，錢通常晚三到六週才入帳。公司明年可能配得比較多，也可能不配。${us ? '美股沒有算進來。' : ''}`)}</div>
    <div style="margin-top:12px">${listTable({ first: x => nameCell(x, `・一年配 ${x.n} 次`), cols: [['net', '實拿', x => `<b>${amt(n(x.net))} 元</b>`, null, 'a'], ['y', '殖利率', x => x.y == null ? '' : `${n(x.y, 1)}%`, null, 'c'], ['gross', '扣除前', x => amt(n(x.gross)), null, ''], ['nhi', '補充保費', x => x.nhi ? amt(n(x.nhi)) : '0', null, 'pro']].map(c => [c[0], c[1], c[2], c[3], `${c[4]} x`.trim()]), rows: I.rows.map(x => { const h = hold.find(y => y.id === x.id), v = h.shares * (by[x.id]?.c ?? h.cost); return { ...x, name: by[x.id]?.name || x.id, w: by[x.id]?.w || '', y: v ? x.gross / v * 100 : null }; }), href: x => go(x.id) + '/fund' })}</div>` : `<p class="mute">${hold.length ? `你現在的持股最近一年都沒有配息${us ? '，或是美股（還沒算進來）' : ''}。` : '現在沒有持股。'}</p>`}<p class="row" style="margin-top:14px"><a class="btn" href="#etf">看 ETF 專區</a></p>`;
    out.innerHTML = `${tabBar(TABS, tab, '績效的分頁')}${review}${panel('vs', tab, r ? board(r, broke) : '<p class="mute" style="margin-top:14px">你的買進日期比 0050 的資料還早，或 0050 的資料讀不到，暫時不能比較。</p>')}${panel('habit', tab, `<div id="hb">${habit(H)}</div>`)}${panel('div', tab, money)}
    <p class="row" style="margin-top:20px"><a class="btn" href="#log">看每一筆交易紀錄</a></p>${easyNote('費用、投入金額、每個月賺賠的圖，和平均賺賠')}`;
    if ($('#allin', out)) $('#allin', out).onclick = () => addDivs(gone, () => pending(mine.tx()), () => { if (!dead) draw(); });
    tabs(out, tab, (k, first) => {
      tab = k;
      if (k === 'vs' && first && r) pick(r);
      const note = $('#pf-fix', out);
      if (note) {
        if (k === 'vs' && r) $('#pfs', out).after(note);
        else $('#tp-' + k, out).prepend(note);
      }
      history.replaceState(history.state, '', `#perf${k === 'vs' ? '' : '/' + k}`);
    });
    out.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.e) txForm(mine.tx().find(t => t.i === b.dataset.e), draw); else if (b.dataset.y != null) { year = b.dataset.y; $('#hb', out).innerHTML = habit(H); $(`[data-y="${year}"]`, out)?.focus(); } else if (b.dataset.sp) { span = b.dataset.sp; pick(r); } else if (b.dataset.sort) { turn(st, b.dataset.sort); table(r); $(`[data-sort="${st.sort}"]`, out)?.focus(); } };
  }

  // 已經賣掉的：勝率、賺賠比、看得出來的壞習慣，和當時寫的計畫有沒有照做。筆數太少時不下結論
  function habit(H) {
    const f = id => isUS(id) ? fx : 1, years = [...new Set([...H.closed, ...H.divs].map(c => c.d.slice(0, 4)))].sort().reverse(), its = x => !year || x.d.startsWith(year), sold = H.closed.filter(its).map(c => ({ ...c, pnl: c.pnl * f(c.id), stop: mine.planOf(c).stop })), S = stats(sold), div = H.divs.filter(its).reduce((s, d) => s + d.a * f(d.id), 0);
    if (!years.length) return '<div class="card" style="margin-top:14px"><p>還沒有賣出過，也還沒有收過股利。累積 5 筆賣出之後，這裡會看出你的買賣習慣有沒有問題。</p></div>';
    const tell = [], late = sold.filter(c => c.stop > 0 && c.p < c.stop * 0.95), more = late.reduce((s, c) => s + (c.stop - c.p) * c.q * f(c.id), 0); if (late.length) tell.push(['serious', `有 ${late.length} 筆比自己寫的停損價低 5% 以上才賣，多賠了約 ${amt(n(more))} 元。跌破停損就照計畫賣，不要等反彈。`]);
    if (S.n >= 5) { if (S.gain != null && S.loss != null && Math.abs(S.loss) > S.gain) tell.push(['serious', `平均賠 ${n(Math.abs(S.loss), 1)}%，比平均賺 ${n(S.gain, 1)}% 還多。停損太慢，賺的又太早賣。`]); if (S.dl != null && S.dw != null && S.dl > S.dw * 1.3) tell.push(['serious', `賠錢的股票平均抱 ${n(S.dl)} 天，賺錢的只抱 ${n(S.dw)} 天。應該反過來。`]); if (S.pf != null && S.pf < 1) tell.push(['serious', '總賺少於總賠。先把每筆金額減半，直到賺賠比回到 1 以上。']); if (!tell.length) tell.push(['good', '賺的比賠的多，賠錢的也沒有抱比較久。維持這樣的紀律。']); }
    // 當時寫的計畫和最後賣在哪裡放在一起看，下次才知道要改什麼
    const old = H.closed.filter(c => c.end && its(c)).map(c => [c, mine.planOf(c)]).filter(([c, p]) => p.i === c.i && (p.stop || p.why)).reverse().slice(0, 20);
    return `${years.length > 1 ? `<div class="chips" style="margin-top:14px" role="group" aria-label="看哪一年">${['', ...years].map(y => `<button data-y="${y}" aria-pressed="${year === y}">${y || '全部年度'}</button>`).join('')}</div>` : ''}
    <div class="kpis" style="margin-top:14px"><div><small>已實現損益</small><b>${sign(S.total)}</b><small>${S.n} 筆賣出</small></div><div><small>收到股利</small><b class="num amt">${n(div)}</b><small>已扣手續費和稅</small></div><div><small>勝率</small><b class="num">${S.win == null ? '—' : n(S.win * 100) + '%'}</b><small>賺錢的筆數</small></div><div class="pro"><small>平均賺</small><b class="num up">${pc(S.gain)}</b><small>${S.dw == null ? '還沒有賺錢的賣出' : `平均抱 ${n(S.dw)} 天`}</small></div><div class="pro"><small>平均賠</small><b class="num dn">${pc(S.loss)}</b><small>${S.dl == null ? '還沒有賠錢的賣出' : `平均抱 ${n(S.dl)} 天`}</small></div><div class="pro"><small>賺賠比</small><b class="num">${S.pf == null ? '—' : n(S.pf, 2)}</b><small>總賺 ÷ 總賠</small></div></div>${tell.map(([k, t]) => `<div class="alert"><b class="${k}">${k === 'good' ? '很好' : '要改'}</b><span>${t}</span></div>`).join('')}${S.n && S.n < 5 ? '<p class="mute" style="margin-top:8px">累積 5 筆賣出後，會幫你看出操作習慣的問題。</p>' : ''}${sold.some(c => isUS(c.id)) ? `<p class="mute" style="margin-top:8px">美股用現在的匯率 ${n(fx, 2)} 換成台幣再加總。</p>` : ''}
    ${old.length ? `<h2>賣光的股票，計畫有沒有照做</h2>${old.map(([c, p]) => `<article class="card"><div class="row between"><div><h3><a href="${go(c.id)}">${esc(by[c.id]?.name || c.id)}</a></h3><small>${esc(D(c.d))} 賣光，抱了 ${n(c.days)} 天</small></div><b class="num gain ${cls(c.pnl)}">${pc(c.pct)}</b></div><p style="margin-top:6px">${p.stop ? `停損寫 ${px(p.stop)}，賣在 ${px(c.p)}。${c.pnl > 0 ? '這筆有賺到。' : c.p >= p.stop * 0.98 ? '<span class="good">有照計畫停損。</span>' : `<span class="serious">比停損價低 ${n((1 - c.p / p.stop) * 100, 1)}% 才賣。</span>`}` : `沒有寫停損，賣在 ${px(c.p)}。`}</p>${p.why ? `<p class="why">${esc(p.why.slice(0, 160))}${p.why.length > 160 ? '…' : ''}</p>` : ''}</article>`).join('')}` : ''}`;
  }

  // 低潮有多久：不到兩天的不用講
  const low = (t, a, b) => !a || a.n < 2 ? '' : `<div class="pro"><small>${t}</small><b class="num">${n(a.n)} 天</b><small>${a.open ? '到現在還沒回去' : `${md(a.from)} 到 ${md(a.to)}`}。0050 是 ${b?.n > 1 ? `${n(b.n)} 天${b.open ? '，還沒回去' : ''}` : '0 天'}</small></div>`;
  // 結論＋圖＋數字的外框，內容依選的期間更新
  function board(r, broke) {
    const [k, t, d] = verdict(r, broke, '先到<a href="#hold">我的持股</a>處理'), bad = r.rows.filter(x => !x.known), old = r.old.map(id => by[id]?.name || id);
    const ranges = [['all', '全部'], ['year', '近一年'], ['ytd', '今年'], ['month', `${+r.to.slice(5, 7)} 月`]];
    return `<div class="seg pf-when" role="group" aria-label="比較哪段時間">${ranges.map(([x, w]) => `<button data-sp="${x}" aria-pressed="${x === span}">${w}</button>`).join('')}</div>
    <div id="pfs" aria-live="polite" style="margin-top:12px"></div><div class="alert ${k === 'good' || k === 'mute' ? '' : k}" style="margin-top:12px"><b class="${k}">${k === 'good' ? '很好' : k === 'mute' ? '先看看' : '建議'}</b><span><small>看全部紀錄</small><b>${t}</b><br>${d}</span></div>
    <div class="card" style="margin-top:14px"><div class="row between"><h2 class="h3">賺賠的走勢 <small id="un"></small></h2></div><div class="legend"><span><i style="background:var(--c1)"></i>你</span><span><i style="background:var(--c2)"></i>同樣的錢買 0050</span></div><div id="ln" class="amtc" style="min-height:220px"></div></div>
    <div class="kpis" style="margin-top:12px"><div><small>全部期間最深跌</small><b class="num">${n(r.dd, 1)}%</b><small>0050 是 ${n(r.dd0, 1)}%</small></div>${low('最久沒回到高點', r.under, r.under0)}${r.tail ? `<div class="pro"><small>最糟的 5% 日子</small><b class="num">${n(r.tail.avg, 1)}%</b><small>平均一天，共 ${r.tail.n} 天。0050 是 ${n(r.tail0.avg, 1)}%</small></div>` : ''}<div class="pro"><small>花掉的手續費和稅</small><b class="num amt">${n(r.cost)}</b><small>占買進金額 ${n(r.cost / r.rows.reduce((s, x) => s + x.paid, 0) * 100, 2)}%</small></div><div class="pro"><small>最多同時投入</small><b class="num amt">${n(r.most)}</b><small>元，含手續費</small></div><div class="pro"><small>時間加權報酬率</small><b class="num">${pc(r.twr)}</b><small>0050 是 ${pc(r.twr0)}</small></div></div>
    ${how(`你的買賣用帳本記錄的費稅和股利，還持有的股票會先估算賣出費稅。比較時，假設同一天拿相同的錢買 0050，配息再投入。你賣掉幾成，0050 也賣掉幾成。這個比較允許買小數股，買賣手續費照設定的費率和折扣按比例算，沒有最低手續費，賣出另扣 0.1% 稅。小額交易的實際費用可能高得多，所以即使你也買 0050，賺賠仍可能不同。「中途最深跌」是從最高點跌下來最多幾 %，「最久沒回到高點」是跌下來之後過了幾個交易日才回去，都不受你中間加錢或賣出影響。${r.tail ? '「最糟的 5% 日子」是把每一天的漲跌排出來，最差那 5% 的平均；這是過去的紀錄，以後可能更糟。' : ''}美股用現在的匯率 ${n(fx, 2)} 換成台幣。${bad.length ? `${esc(bad.map(x => by[x.id]?.name || x.id).join('、'))}沒有歷史股價，先用成本價算。` : ''}${old.length ? `${esc(old.join('、'))}的第一次買進比 0050 的資料還早，沒有列入比較。` : ''}`)}
    <div class="head"><h2>全部期間的各股賺賠</h2>${wideBtn()}</div><p class="mute">「比 0050」是這檔比同樣的錢買 0050 多賺（少賺）多少。</p><div id="tb" style="margin-top:10px"></div>
    <div class="pro"><h2>每個月賺賠 <small id="um"></small></h2><div class="card"><div id="mo" class="amtc" style="min-height:190px"></div></div></div>`;
  }
  function pick(r) {
    const last = r.days.at(-1)[0], cut = span === 'month' ? last.slice(0, 7) + '-01' : span === 'ytd' ? `${last.slice(0, 4)}-01-01` : span === 'year' ? `${last.slice(0, 4) - 1}${last.slice(4)}` : '', i = cut ? r.days.findIndex(d => d[0] >= cut) : 0, z = i > 0 ? r.days[i - 1] : [r.from, 0, 0], L = [...(i > 0 ? [[z[0], 0, 0]] : []), ...r.days.slice(Math.max(0, i)).map(d => [d[0], d[1] - z[1], d[2] - z[2]])], a = L.at(-1)[1], b = L.at(-1)[2], k = Math.max(...L.flatMap(d => [Math.abs(d[1]), Math.abs(d[2])])) >= 2e5 ? 1e4 : 1, u = k > 1 ? '萬元' : '元';
    $('#pfs', out).innerHTML = `${say(`${span === 'all' ? `從 ${md(r.from)} 到 ${md(last)}` : span === 'month' ? `${last.slice(0, 4)} 年 ${+last.slice(5, 7)} 月截至 ${md(last)}` : span === 'ytd' ? '今年' : '最近一年'}，你${won(a)}。`)}<p style="margin-top:4px">同樣的錢改買 0050，會${won(b)}，你<b class="${a >= b ? 'good' : 'serious'}">${versusWord(a, b)} ${amt(n(Math.abs(a - b)))} 元</b>。</p>`;
    $$('[data-sp]', out).forEach(x => x.setAttribute('aria-pressed', x.dataset.sp === span));
    $('#un', out).textContent = `（${u}）`; line(fresh('#ln'), L.map(d => [D(d[0]), d[1] / k, d[2] / k]), { h: 220, series: [{ k: 1, color: 'var(--c1)', name: '你' }, { k: 2, color: 'var(--c2)', name: '0050' }], unit: ` ${u}`, d: k > 1 ? 1 : 0, zero: true, label: `賺賠走勢：你 ${n(a)} 元，0050 ${n(b)} 元` });
    const M = monthly(r.days).slice(-24), q = Math.max(...M.map(x => Math.abs(x[1]))) >= 1e5 ? 1e4 : 1; $('#um', out).textContent = `（${q > 1 ? '萬元' : '元'}）`; bars(fresh('#mo'), M.map(x => [x[0].replace('-', '/'), x[1] / q]), { unit: q > 1 ? ' 萬元' : ' 元', label: '每個月賺賠長條圖', x: x => x[0] }); table(r);
  }
  // 圖表會自己加滑動監聽，重畫時換一個新的容器
  function fresh(s) { const o = $(s, out), e = o.cloneNode(false); o.replaceWith(e); return e; }
  function table(r) { $('#tb', out).innerHTML = listTable({ first: x => nameCell(x, x.open ? '' : ' 已賣光'), cols: COLS, rows: sortRows(r.rows.map(x => ({ ...x, diff: x.gain - x.gain0, name: by[x.id]?.name || x.id, w: by[x.id]?.w || '' })), COLS, st), st, href: x => go(x.id) + '/my' }); }

  await draw(); return () => { dead = true; };
}
