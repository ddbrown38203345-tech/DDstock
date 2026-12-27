// 記錄用的小視窗：記一筆買賣或股利、寫這檔的計畫
import { $, $$, esc, n, px, toast, all, load, loadK, fileOf, md, twDay, alarms, store } from '../util.js';
import { stockField, bindStock, stockOf } from '../lookup.js';
import { onTick } from '../core/risk.js';
import { can } from '../push.js';
import { mine, sameTx, AUTO } from '../book.js';
import { TYPES, isUS, live, missing, offDay, newId, saleConflict } from '../core/ledger.js';
import { isRest, lastOpen, restDays, wd } from '../core/dates.js';

// onSubmit 回傳文字＝還不能存，原因寫在按鈕上面（寫成小提示會被視窗蓋住，手機鍵盤開著時也看不到）；回傳 false＝先不關，不用說明
export function modal(title, html, onSubmit) {
  const d = document.createElement('dialog'); d.innerHTML = `<form method="dialog"><div class="row between"><h2 style="margin:0">${esc(title)}</h2><button type="button" data-close aria-label="關閉">關閉</button></div>${html}</form>`; document.body.append(d);
  d.addEventListener('close', () => d.remove()); $('[data-close]', d).onclick = () => d.close();
  // 點旁邊的空白就關掉，但要「按下和放開都在外面、而且還沒填東西」。選字選到外面、手指碰到邊緣，都不會把打好的字弄丟
  const out = e => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); }; let from = false, typed = false, busy = false;
  d.addEventListener('input', () => { typed = true; }); d.addEventListener('pointerdown', e => { from = out(e); }); d.addEventListener('click', e => { if (from && !typed && out(e)) d.close(); });
  const why = t => { const o = $('.oops', d); if (!t) return o?.remove(); const e = o || document.createElement('p'); e.className = 'oops'; e.setAttribute('role', 'alert'); e.textContent = t; if (!o) { const b = $$('button.main', d).at(-1); (b.closest('p') || b).before(e); } e.scrollIntoView({ block: 'nearest' }); };
  for (const k of ['input', 'change']) d.addEventListener(k, () => why(''));
  // 存到一半再按一次不算，免得同一筆記兩次
  $('form', d).onsubmit = async e => { e.preventDefault(); if (busy) return; busy = true; try { const r = await onSubmit(d, e.submitter); if (typeof r === 'string') why(r); else if (r !== false) d.close(); } finally { busy = false; } }; addEventListener('hashchange', () => d.close(), { once: true }); d.showModal(); return d;
}
export const today = () => twDay();
const num = (id, label, v = '', extra = '') => `<label for="${id}">${label}<input id="${id}" type="number" inputmode="decimal" step="any" min="0" value="${esc(v ?? '')}" ${extra}></label>`;

// o：要修改的紀錄或預填值 { id, t, q, p, d }；done：存好之後
let opening = false;
export async function txForm(o, done) {
  // 修改按鈕可能還在舊頁面，但交易已被另一頁刪除或還原備份取代。
  if (!o || o.x) { toast('這筆紀錄已刪除或找不到了，請重新確認'); done?.(); return; }
  // 網路慢的時候，再按一次不會開兩個；已經換到別頁就不要跳出來
  if (opening) return; opening = true; const page = location.hash, slow = setTimeout(() => toast('讀取資料中…'), 600); let by, C; try { by = await all(); C = await load('cal').catch(() => null); } finally { opening = false; clearTimeout(slow); } if (location.hash !== page) return;
  const edit = !!o.i, rest = restDays(C?.events); let kind = o.t || 'buy', warned = '', K = null, kid = '';
  // 和那天的股價比對，抓出填錯的日期或價格
  const odd = t => ['buy', 'sell'].includes(kind) && K && kid === stockOf($('#ti', d))?.id ? offDay(K, t.d, t.p) : null, range = x => `${md(x.d)} 的股價在 ${px(x.lo)} 到 ${px(x.hi)} 之間`;
  // 分割或減資之前買的：存的時候一起記下來，股數和成本才對得上現在的股價。k：這檔的 K 線
  const cutsOf = (id, t, k) => k && ['buy', 'sell'].includes(kind) && t.q > 0 && t.p > 0 ? missing([...mine.tx().filter(x => x.id === id && x.i !== o.i), { ...t, t: kind, id, i: o.i || 'new' }], {}, today(), store.get('skip', []), { [id]: k }) : [], cutWord = x => `${x.d.replaceAll('-', '/')} ${x.q > 1 ? '分割' : '減資'}過，1 股變 ${+x.q.toFixed(4)} 股`;
  // 反過來：分割已經記了，這筆卻填分割後的股數和價格，會多算好幾倍。回傳當時應該填的數字
  const twice = (id, t, k) => { const c = k?.bars.find(b => b[0] >= t.d)?.[4], q = live(mine.tx()).filter(x => x.id === id && x.t === 'split' && x.d > t.d && x.i !== o.i).reduce((a, x) => a * x.q, 1); return kind === 'buy' && c > 0 && Math.abs(Math.log(q)) > 0.2 && Math.abs(Math.log(t.p / c)) < Math.abs(Math.log(t.p / q / c)) ? { q: t.q / q, p: t.p * q } : null; };
  // 手續費和稅：原本就是自動算的，改了股數或價格要跟著重算；自己填過的才保留
  const calc = mine.feeOf({ t: kind, id: o.id, q: o.q, p: o.p, d: o.d }); let auto = !edit || (+o.fee || 0) === calc.fee && (+o.tax || 0) === calc.tax;
  const changed = tx => edit && !sameTx(tx.find(x => x.i === o.i), o);
  const d = modal(edit ? '修改紀錄' : '記一筆', `<div class="chips" id="tk" style="margin:12px 0">${Object.entries(TYPES).map(([k, v]) => `<button type="button" data-t="${k}" aria-pressed="${k === kind}">${v}</button>`).join('')}</div><div class="fields">${stockField('ti', '股票代號或名稱', o.id || '', 'required')}<label for="td">日期<input id="td" type="date" required value="${esc(o.d || lastOpen(today(), o.id && isUS(o.id) ? new Set() : rest))}" max="${today()}"></label>${num('tq', '<span id="tql">股數</span>', o.q)}<span id="tpw">${num('tp', '<span id="tpl">每股價格</span>', o.p)}</span></div><p class="mute" id="tn" style="margin-top:8px"></p><details ${o.fee || o.tax || o.n ? 'open' : ''}><summary>手續費、交易稅與備註</summary><div class="fields">${num('tf', '手續費（元）', o.fee)}${num('tx', '交易稅（元）', o.tax)}<label for="tm" style="grid-column:1/-1">備註<input id="tm" maxlength="100" value="${esc(o.n || '')}"></label></div></details><p style="margin-top:14px"><button class="main">存起來</button>${edit ? ' <button value="drop" class="text">刪除這筆</button>' : ''}</p>`, async (d, btn) => {
    if (btn?.value === 'drop') {
      const message = mine.changeDeleted(o.i, true, o);
      if (message) return message;
      toast('已刪除，可以在交易紀錄復原'); done?.(); return;
    }
    const r = stockOf($('#ti', d)), t = read(d); if (!r) return '找不到這檔股票，請從清單裡選'; if (!(t.q > 0) || (['buy', 'sell', 'div'].includes(kind) && !(t.p > 0))) return '請把數字填完整';
    if (t.d > today()) return '日期不能是未來';
    const shut = !isUS(r.id) && ['buy', 'sell'].includes(kind) && isRest(t.d, rest); if (shut && warned !== t.d) { warned = t.d; return `${md(t.d)} 是${[0, 6].includes(wd(t.d)) ? '週末' : '休市日'}，台股沒有交易。日期沒錯的話，再按一次存起來`; }
    const x = odd(t), key = `${t.d}|${t.p}`; if (x && warned !== key) { warned = key; return `${range(x)}，和你填的 ${px(t.p)} 差很多。沒填錯的話，再按一次存起來`; }
    const k = kid === r.id && K || await loadK(fileOf(r.id)).catch(() => null), two = twice(r.id, t, k); if (!d.open) return false; /* 讀取時已經按了關閉 */ if (two && warned !== `x${key}`) { warned = `x${key}`; return `這檔的分割已經記過了，這筆要填分割前的數字：${n(two.q)} 股、每股 ${px(two.p)} 元。照現在這樣存會多算好幾倍`; }
    const next = { ...t, i: edit ? o.i : newId(), t: kind, id: r.id, p: kind === 'stk' || kind === 'split' ? 0 : t.p };
    const cuts = cutsOf(r.id, t, k).map(x => ({ t: 'split', id: x.id, d: x.d, q: x.q, p: 0, n: AUTO }));
    const tx = mine.tx();
    if (changed(tx)) return '這筆紀錄在另一頁有變動，請關閉後重新確認';
    const issue = mine.addIssue(cuts.length + (edit ? 0 : 1), tx);
    if (issue) return issue;
    const bad = saleConflict(tx, next, cuts);
    if (bad) return bad.i === next.i
      ? `${bad.d} 當時只有 ${n(bad.have)} 股，不能賣出 ${n(bad.q)} 股。請先核對日期或補上買進。`
      : `這樣會讓 ${bad.d} 的 ${bad.id} 賣出 ${n(bad.q)} 股時只剩 ${n(bad.have)} 股。請先核對那筆紀錄。`;
    if (!mine.put(next, cuts)) return '瀏覽器不允許儲存'; toast(`${edit ? '已修改' : '已記下'}：${r.name} ${TYPES[kind]}${cuts.length ? `，${cuts[0].q > 1 ? '分割' : '減資'}也一起記好了` : ''}`); done?.(r.id, kind);
  });
  const read = d => ({ d: $('#td', d).value, q: +$('#tq', d).value, p: +$('#tp', d).value, fee: +$('#tf', d).value || 0, tax: +$('#tx', d).value || 0, n: $('#tm', d).value.trim() });
  const draw = () => {
    const r = stockOf($('#ti', d)), t = read(d), usd = r && isUS(r.id); $('#tql', d).textContent = { split: '股數變成幾倍（例如 1 拆 4 填 4）', div: '參加配息的股數', stk: '配到的股數' }[kind] || '股數（1 張＝1000 股）'; $('#tpl', d).textContent = kind === 'div' ? '每股配多少現金' : usd ? '每股價格（美元）' : '每股價格'; $('#tpw', d).hidden = kind === 'stk' || kind === 'split';
    if (auto && r) { const f = mine.feeOf({ t: kind, id: r.id, ...t }); $('#tf', d).value = f.fee || ''; $('#tx', d).value = f.tax || ''; } const fee = +$('#tf', d).value || 0, tax = +$('#tx', d).value || 0, amt = t.q * t.p;
    $('#tn', d).textContent = !r ? (!$('#ti', d).value ? '' : $('#ti-l button', d) ? '從清單裡選一檔。' : '找不到這檔股票') : `${r.name}${r.c ? `，最近收盤 ${px(r.c)}` : ''}${amt > 0 && kind !== 'stk' && kind !== 'split' ? `。${{ buy: '總共付', sell: '實際拿回', div: '實際收到' }[kind]} ${n(kind === 'buy' ? amt + fee : amt - fee - tax)} ${usd ? '美元' : '元'}（含手續費 ${n(fee)}${kind === 'sell' ? `、交易稅 ${n(tax)}` : ''}）` : ''}`; const x = r && odd(t); if (x) $('#tn', d).insertAdjacentHTML('beforeend', `<br><span class="serious">${range(x)}，請確認日期和價格。</span>`);
    const cut = r && kid === r.id ? cutsOf(r.id, t, K) : [], m = cut.reduce((a, x) => a * x.q, 1); if (cut.length) $('#tn', d).insertAdjacentHTML('beforeend', `<br><b>這檔在 ${cut.map(cutWord).join('、')}。</b>${kind === 'buy' ? `你填的是之前的股數和價格，存的時候會一起記下來，等於現在的 ${n(Math.floor(t.q * m + 1e-6))} 股、每股 ${px(t.p / m)} 元。` : '還沒補記，存的時候會一起記下來。'}`);
    if (r && kid !== r.id) { kid = r.id; K = null; loadK(fileOf(r.id)).then(k => { if (kid === r.id && d.isConnected) { K = k; draw(); } }).catch(() => { /* 沒有歷史股價就不比對 */ }); }
  };
  $('#tk', d).onclick = e => { const b = e.target.closest('button'); if (!b) return; kind = b.dataset.t; $$('#tk button', d).forEach(x => x.setAttribute('aria-pressed', x === b)); const r = stockOf($('#ti', d)), h = r && mine.own(r.id, kid === r.id ? K : null, today()).h; if (h && ['sell', 'div'].includes(kind) && !$('#tq', d).value) $('#tq', d).value = h.shares; draw(); };
  d.addEventListener('input', e => { if (['tf', 'tx'].includes(e.target.id)) auto = false; draw(); }); await bindStock($('#ti', d), { onPick: () => draw() }); draw(); if (o.id && !edit) $('#tq', d).focus();
}

// 全站的「記一筆」都走這裡：剛買進、又還沒有停損價的，接著就問計畫。這是最重要的習慣
export const record = (o, done) => txForm(o, async (id, kind) => { done?.(id, kind); if (kind !== 'buy' || !id || mine.memo(id).stop) return; const r = (await all())[id]; planForm(id, r?.name || id, { price: r?.c, stop: o.stop || r?.stop, set: o.stop, saved: true }, done); });

// 設提醒：到價、單日漲跌、爆量、跌破均線
export function bellForm(id, name, price, asOf, done) {
  const label = isUS(id) ? '股價（美元）' : '股價（元）';
  const d = modal(`${name}的提醒`, `<div class="fields" style="margin-top:12px;align-items:end"><label for="bo">什麼情況要提醒<select id="bo"><option value="px">股價到多少</option><option value="pu">單日漲幅達到</option><option value="pd">單日跌幅達到</option><option value="vol">爆量（平常的幾倍）</option>${isUS(id) ? '' : '<option value="ma20">跌破月線</option><option value="ma60">跌破季線</option><option value="ma240">跌破年線</option>'}</select></label><label for="bp"><span id="bu">${label}</span><input id="bp" aria-describedby="bpHint" type="number" inputmode="decimal" step="any" min="0" value="${+price.toFixed(2)}"></label></div><p id="bpHint" role="status" style="margin-top:10px;overflow-wrap:anywhere"></p><p style="margin-top:14px"><button class="main">加入提醒</button></p><small>每次更新收盤資料後檢查，打開網頁就會看到。${can() ? '想收到手機通知，到<a href="#set/push">設定</a>打開推播，價位和漲跌幅盤中也會檢查。' : ''}</small>`, d => {
    const k = $('#bo', d).value, ma = /^ma/.test(k), p = ma ? +k.slice(2) : +$('#bp', d).value, op = ma ? 'ma' : k === 'px' ? (p >= price ? 'up' : 'dn') : k; if (!(p > 0)) return '請填大於 0 的數字';
    const a = { id, op, p, at: asOf }; const no = alarms.add(a); if (no) return no; toast(`已加入提醒：${name}${alarms.say(a)}`); done?.();
  });
  const field = $('#bp', d), preview = () => {
    const p = +field.value, hint = $('#bpHint', d);
    hint.hidden = $('#bo', d).value !== 'px' || !(p > 0);
    hint.textContent = hint.hidden ? '' : `${p >= price ? '漲到' : '跌到'} ${p.toLocaleString('en-US', { maximumFractionDigits: 20 })} 時提醒${p === price ? '（與收盤同價）' : ''}`;
  };
  field.oninput = preview;
  $('#bo', d).onchange = e => { const k = e.target.value, ma = /^ma/.test(k); field.parentNode.hidden = ma; $('#bu', d).textContent = k === 'px' ? label : k === 'vol' ? '幾倍' : '幾 %'; if (!ma) field.value = k === 'px' ? +price.toFixed(2) : alarms.OPS[k].v; preview(); };
  preview();
}

// 先用最新庫存重算。另一頁已補記、選了不用或更正了參加配息的股數，就請使用者重新確認。
export function addDivs(list, current, done, single = false) {
  const key = x => [x.id, x.t, x.d, x.q, x.p].join('|'), available = new Set(current().map(key));
  if (!list.every(x => available.delete(key(x)))) { toast('待補紀錄已有變動，請重新確認'); done(); return; }
  const { added, error } = mine.tryAdd(list.map(x => ({ t: x.t, id: x.id, d: x.d, q: x.q, p: +x.p.toFixed(3), n: AUTO })));
  if (error) return toast(error);
  done();
  if (single) return toast(list[0].t === 'split' ? '已記進分割，股數和成本換算好了' : '已記進股利');
  toast(`已補記 ${list.length} 筆，金額請以入帳通知為準`, ['復原', () => {
    const message = mine.undoBatch(added);
    if (message) toast(message);
    done();
  }]);
}
// 這檔的計畫：停損、目標、策略、為什麼買。hint：{ price, stop } 建議值；set 直接填進停損欄
export async function planForm(id, name, hint = {}, done) {
  const m = mine.memo(id), S = mine.notes('plan'), R = mine.rules(), T = v => isUS(id) ? +v.toFixed(2) : onTick(v, /^00/.test(id)), h = mine.calc().hold.find(x => x.id === id), low = hint.price ? T(hint.price * (1 - R.stop / 100)) : null, past = (m.old || []).at(-1);
  modal(`${name}的計畫`, `${hint.saved ? '<p class="good" style="margin-top:8px"><b>✓ 買進已記好。</b>接著設停損價。</p>' : '<p class="mute" style="margin-top:8px">先想好何時賣，跌的時候才不會慌。</p>'}${past && !m.stop ? `<p class="mute" style="margin-top:8px">上一次（${esc(past.d.replaceAll('-', '/'))} 賣光）${past.stop ? `停損設在 ${px(past.stop)}` : '沒有設停損'}。這次的成本不同，請重新想一次。</p>` : ''}<div class="fields" style="margin-top:12px">${num('ps', '停損價（碰到就賣）', hint.set ?? m.stop ?? '')}${num('pgo', '目標價（可以不填）', hint.goal ?? m.target ?? '')}<label for="pg">用哪個策略<select id="pg"><option value="">還沒分類</option>${S.map(s => `<option value="${esc(s.i)}" ${m.s === s.i ? 'selected' : ''}>${esc(s.t)}</option>`).join('')}</select></label></div>${hint.stop || hint.price ? `<div class="chips" style="margin-top:10px">${hint.stop ? `<button type="button" data-v="${+(+hint.stop).toFixed(2)}">建議停損 ${n(hint.stop, 2)}</button>` : ''}${hint.price ? `<button type="button" data-v="${low}">現價跌 ${R.stop}%：${n(low, 2)}</button>` : ''}</div>` : ''}
  <label for="pw" style="margin-top:12px">為什麼買、什麼情況代表看錯了<textarea id="pw" rows="4" maxlength="2000">${esc(m.why || '')}</textarea></label><p style="margin-top:14px"><button class="main">存起來</button></p>`, d => { const stop = +$('#ps', d).value || null, target = +$('#pgo', d).value || null; if (stop && target && target <= stop) return '目標價要高於停損價'; if (stop && hint.price && stop >= hint.price && d.dataset.ok !== String(stop)) { d.dataset.ok = stop; return '停損價比現價還高，存了會馬上變成「已跌破」。確定的話再按一次'; } if (!mine.setMemo(id, { stop, target, s: $('#pg', d).value, why: $('#pw', d).value.trim() })) return '瀏覽器不允許儲存'; toast('計畫已存好'); done?.(); }).addEventListener('click', e => { const v = e.target.dataset?.v; if (v) $('#ps', e.currentTarget).value = v; });
}

// 範本裡的比例用使用者自己的風控規則
const tpl = R => [
  ['順勢波段', `買：大盤黃燈或綠燈；股價在季線上；拉回月線附近、出現止跌紅 K 才買。\n賣：跌到停損價就賣；賺超過 20% 後改用移動停利，跌破就賣。\n部位：一筆最多賠總資金 ${R.risk}%，同一族群不超過 ${R.group}%。\n不做：不追離月線超過 10% 的股票，跌破停損不攤平。`],
  ['穩定配息', `買：連續 5 年以上有配息、殖利率 4% 以上、負債比 60% 以下；分三次買，每次間隔一個月。\n賣：配息中斷，或今年累計營收連續三個月衰退就檢討；跌破年線先減一半。\n部位：單一個股不超過 ${Math.min(15, R.one)}%。\n不做：不因為除息前上漲才買。`],
  ['指數定期定額', `買：每月固定一天買進市值型 ETF，紅燈時照常扣款但不加碼。\n賣：不因為短期下跌賣出；需要用錢前一年開始分批贖回。\n部位：至少留 6 個月生活費不投入。\n不做：不用槓桿型 ETF 長期持有。`],
];

// 策略（k＝plan）或筆記（k＝note）
export const noteForm = async (k, o, by, done) => { const TPL = tpl(mine.rules()), box = modal(o.i ? '修改' : k === 'plan' ? '新增策略' : '寫一則筆記', `${k === 'plan' && !o.i ? `<p class="mute" style="margin-top:8px">可以從範本開始改：</p><div class="chips" style="margin-top:8px">${TPL.map((t, i) => `<button type="button" data-tpl="${i}">${t[0]}</button>`).join('')}</div>` : ''}<div class="fields" style="margin-top:12px"><label for="nt">${k === 'plan' ? '策略名稱' : '標題'}<input id="nt" maxlength="40" required value="${esc(o.t || '')}"></label>${k === 'note' ? `<label for="nd">日期<input id="nd" type="date" required value="${esc(o.d || today())}"></label>${stockField('nk', '相關股票（可以不填）', o.id || '')}` : ''}</div><label for="nb" style="margin-top:12px">${k === 'plan' ? '什麼時候買、什麼時候賣、最多放多少、什麼不做' : '內容'}<textarea id="nb" rows="9" maxlength="5000">${esc(o.b || '')}</textarea></label><p style="margin-top:14px"><button class="main">存起來</button>${o.i ? ' <button value="drop" class="text">刪除</button>' : ''}</p>`, (d, btn) => {
  if (btn?.value === 'drop') { mine.dropNote(o.i); toast('已刪除'); done?.(); return; } const nk = $('#nk', d), id = nk ? stockOf(nk)?.id || '' : ''; if (nk?.value.trim() && !id) return '找不到這檔股票，請從清單裡選，或清空';
  if (!mine.putNote({ ...(o.i ? { i: o.i } : {}), k, t: $('#nt', d).value.trim(), b: $('#nb', d).value.trim(), d: $('#nd', d)?.value || o.d || today(), id })) return '瀏覽器不允許儲存'; toast('已存好'); done?.();
}); box.addEventListener('click', e => { const i = e.target.dataset?.tpl; if (i != null) { $('#nt', box).value = TPL[i][0]; $('#nb', box).value = TPL[i][1]; } }); if (k === 'note') await bindStock($('#nk', box)); return box; };
