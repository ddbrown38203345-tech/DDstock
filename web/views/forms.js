// 記錄用的小視窗：記一筆買賣或股利、寫這檔的計畫
import { $, $$, esc, n, px, toast, all, load } from '../util.js';
import { mine } from '../book.js';
import { TYPES, isUS } from '../core/ledger.js';

export function modal(title, html, onSubmit) {
  const d = document.createElement('dialog'); d.innerHTML = `<form method="dialog"><div class="row between"><h2 style="margin:0">${esc(title)}</h2><button type="button" data-close aria-label="關閉">關閉</button></div>${html}</form>`; document.body.append(d);
  d.addEventListener('close', () => d.remove()); $('[data-close]', d).onclick = () => d.close(); d.addEventListener('click', e => { if (e.target === d) d.close(); });
  $('form', d).onsubmit = async e => { e.preventDefault(); if (await onSubmit(d, e.submitter) !== false) d.close(); }; addEventListener('hashchange', () => d.close(), { once: true }); d.showModal(); return d;
}
export const today = () => { const t = new Date(Date.now() + 8 * 36e5); return t.toISOString().slice(0, 10); };
const num = (id, label, v = '', extra = '') => `<label for="${id}">${label}<input id="${id}" type="number" inputmode="decimal" step="any" min="0" value="${esc(v ?? '')}" ${extra}></label>`;

// o：要修改的紀錄或預填值 { id, t, q, p, d }；done：存好之後
export async function txForm(o = {}, done) {
  const by = await all(), edit = !!o.i; let kind = o.t || 'buy', auto = !edit;
  const d = modal(edit ? '修改紀錄' : '記一筆', `<div class="chips slide" id="tk" style="margin:12px 0">${Object.entries(TYPES).map(([k, v]) => `<button type="button" data-t="${k}" aria-pressed="${k === kind}">${v}</button>`).join('')}</div><div class="fields"><label for="ti">股票代號或名稱<input id="ti" list="tl" autocomplete="off" required value="${esc(o.id || '')}"></label><datalist id="tl">${Object.values(by).filter(r => r.score != null).map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</datalist><label for="td">日期<input id="td" type="date" required value="${esc(o.d || today())}" max="${today()}"></label>${num('tq', '<span id="tql">股數</span>', o.q)}<span id="tpw">${num('tp', '<span id="tpl">每股價格</span>', o.p)}</span></div><p class="mute" id="tn" style="margin-top:8px"></p><details ${o.fee || o.tax || o.n ? 'open' : ''}><summary>手續費、交易稅與備註</summary><div class="fields">${num('tf', '手續費（元）', o.fee)}${num('tx', '交易稅（元）', o.tax)}<label for="tm" style="grid-column:1/-1">備註<input id="tm" maxlength="100" value="${esc(o.n || '')}"></label></div></details><p style="margin-top:14px"><button class="main">存起來</button>${edit ? ' <button value="drop" class="text">刪除這筆</button>' : ''}</p>`, (d, btn) => {
    if (btn?.value === 'drop') { mine.drop(o.i); toast('已刪除，可以在交易紀錄復原'); done?.(); return; }
    const r = find($('#ti', d).value), t = read(d); if (!r) { toast('找不到這檔股票'); return false; } if (!(t.q > 0) || (['buy', 'sell', 'div'].includes(kind) && !(t.p > 0))) { toast('請把數字填完整'); return false; }
    if (t.d > today()) { toast('日期不能是未來'); return false; } if (kind === 'sell') { const have = (mine.calc().hold.find(h => h.id === r.id)?.shares || 0) + (edit && o.t === 'sell' && o.id === r.id ? o.q : 0); if (t.q > have + 1e-6) { toast(`目前只記錄了 ${n(have)} 股，不能賣超過這個數字`); return false; } }
    if (!mine.put({ ...(edit ? { i: o.i } : {}), t: kind, id: r.id, d: t.d, q: t.q, p: kind === 'stk' || kind === 'split' ? 0 : t.p, fee: t.fee, tax: t.tax, n: t.n })) { toast('瀏覽器不允許儲存'); return false; } toast(`已記下：${r.name} ${TYPES[kind]}`); done?.(r.id, kind);
  });
  const find = v => { const t = String(v).trim().toUpperCase(); return by[t] || Object.values(by).find(x => x.name.toUpperCase() === t) || null; }, read = d => ({ d: $('#td', d).value, q: +$('#tq', d).value, p: +$('#tp', d).value, fee: +$('#tf', d).value || 0, tax: +$('#tx', d).value || 0, n: $('#tm', d).value.trim() });
  const draw = () => {
    const r = find($('#ti', d).value), t = read(d), usd = r && isUS(r.id); $('#tql', d).textContent = { split: '股數變成幾倍（例如 1 拆 4 填 4）', div: '參加配息的股數', stk: '配到的股數' }[kind] || '股數（1 張＝1000 股）'; $('#tpl', d).textContent = kind === 'div' ? '每股配多少現金' : usd ? '每股價格（美元）' : '每股價格'; $('#tpw', d).hidden = kind === 'stk' || kind === 'split';
    if (auto && r) { const f = mine.feeOf({ t: kind, id: r.id, ...t }); $('#tf', d).value = f.fee || ''; $('#tx', d).value = f.tax || ''; } const fee = +$('#tf', d).value || 0, tax = +$('#tx', d).value || 0, amt = t.q * t.p;
    $('#tn', d).textContent = !r ? ($('#ti', d).value ? '找不到這檔股票' : '') : `${r.name}${r.c ? `，最近收盤 ${px(r.c)}` : ''}${amt > 0 && kind !== 'stk' && kind !== 'split' ? `。${{ buy: '總共付', sell: '實際拿回', div: '實際收到' }[kind]} ${n(kind === 'buy' ? amt + fee : amt - fee - tax)} ${usd ? '美元' : '元'}（含手續費 ${n(fee)}${kind === 'sell' ? `、交易稅 ${n(tax)}` : ''}）` : ''}`;
  };
  $('#tk', d).onclick = e => { const b = e.target.closest('button'); if (!b) return; kind = b.dataset.t; $$('#tk button', d).forEach(x => x.setAttribute('aria-pressed', x === b)); const r = find($('#ti', d).value), h = r && mine.calc().hold.find(x => x.id === r.id); if (h && ['sell', 'div'].includes(kind) && !$('#tq', d).value) $('#tq', d).value = h.shares; draw(); };
  d.addEventListener('input', e => { if (['tf', 'tx'].includes(e.target.id)) auto = false; draw(); }); draw(); if (o.id && !edit) $('#tq', d).focus();
}

// 這檔的計畫：停損、目標、策略、為什麼買。hint：{ price, stop } 建議值
export async function planForm(id, name, hint = {}, done) {
  const m = mine.memo(id), S = mine.notes('plan'), R = mine.rules();
  modal(`${name}的計畫`, `<p class="mute" style="margin-top:8px">買之前就想好什麼情況要賣，跌的時候才不會慌。</p><div class="fields" style="margin-top:12px">${num('ps', '停損價：跌到這裡就賣', m.stop ?? '')}${num('pt', '目標價（可以不填）', m.target ?? '')}<label for="pg">用哪個策略<select id="pg"><option value="">還沒分類</option>${S.map(s => `<option value="${esc(s.i)}" ${m.s === s.i ? 'selected' : ''}>${esc(s.t)}</option>`).join('')}</select></label></div>${hint.stop || hint.price ? `<div class="chips" style="margin-top:10px">${hint.stop ? `<button type="button" data-v="${(+hint.stop).toFixed(2)}">建議停損 ${px(hint.stop)}</button>` : ''}${hint.price ? `<button type="button" data-v="${(hint.price * (1 - R.stop / 100)).toFixed(2)}">現價跌 ${R.stop}%：${px(hint.price * (1 - R.stop / 100))}</button>` : ''}</div>` : ''}
  <label for="pw" style="margin-top:12px">為什麼買、什麼情況代表看錯了<textarea id="pw" rows="4" maxlength="2000">${esc(m.why || '')}</textarea></label><p style="margin-top:14px"><button class="main">存起來</button></p>`, d => { const stop = +$('#ps', d).value || null, target = +$('#pt', d).value || null; if (stop && target && target <= stop) { toast('目標價要高於停損價'); return false; } if (!mine.setMemo(id, { stop, target, s: $('#pg', d).value, why: $('#pw', d).value.trim() })) { toast('瀏覽器不允許儲存'); return false; } toast('計畫已存好'); done?.(); }).addEventListener('click', e => { const v = e.target.dataset?.v; if (v) $('#ps').value = v; });
}

const TPL = [
  ['順勢波段', '買：大盤黃燈或綠燈；股價在季線上；拉回月線附近、出現止跌紅 K 才買。\n賣：收盤跌破停損價就賣；賺超過 20% 後改用移動停利，跌破就賣。\n部位：一筆最多賠總資金 1%，同一族群不超過 40%。\n不做：不追離月線超過 10% 的股票，跌破停損不攤平。'],
  ['穩定配息', '買：連續 5 年以上有配息、殖利率 4% 以上、負債比 60% 以下；分三次買，每次間隔一個月。\n賣：配息中斷，或今年累計營收連續三個月衰退就檢討；跌破年線先減一半。\n部位：單一個股不超過 15%。\n不做：不因為除息前上漲才買。'],
  ['指數定期定額', '買：每月固定一天買進市值型 ETF，紅燈時照常扣款但不加碼。\n賣：不因為短期下跌賣出；需要用錢前一年開始分批贖回。\n部位：至少留 6 個月生活費不投入。\n不做：不用槓桿型 ETF 長期持有。'],
];

// 策略（k＝plan）或筆記（k＝note）
export const noteForm = (k, o, by, done) => modal(o.i ? '修改' : k === 'plan' ? '新增策略' : '寫一則筆記', `${k === 'plan' && !o.i ? `<p class="mute" style="margin-top:8px">可以從範本開始改：</p><div class="chips" style="margin-top:8px">${TPL.map((t, i) => `<button type="button" data-tpl="${i}">${t[0]}</button>`).join('')}</div>` : ''}<div class="fields" style="margin-top:12px"><label for="nt">${k === 'plan' ? '策略名稱' : '標題'}<input id="nt" maxlength="40" required value="${esc(o.t || '')}"></label>${k === 'note' ? `<label for="nd">日期<input id="nd" type="date" required value="${esc(o.d || today())}"></label><label for="nk">相關股票（可以不填）<input id="nk" list="nks" autocomplete="off" value="${esc(o.id || '')}"><datalist id="nks">${Object.values(by).filter(r => r.score != null).map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</datalist></label>` : ''}</div><label for="nb" style="margin-top:12px">${k === 'plan' ? '什麼時候買、什麼時候賣、最多放多少、什麼不做' : '內容'}<textarea id="nb" rows="9" maxlength="5000">${esc(o.b || '')}</textarea></label><p style="margin-top:14px"><button class="main">存起來</button>${o.i ? ' <button value="drop" class="text">刪除</button>' : ''}</p>`, (d, btn) => {
  if (btn?.value === 'drop') { mine.dropNote(o.i); toast('已刪除'); done?.(); return; } const id = $('#nk', d)?.value.trim().toUpperCase() || ''; if (id && !by[id]) { toast('找不到這個股票代號'); return false; }
  if (!mine.putNote({ ...(o.i ? { i: o.i } : {}), k, t: $('#nt', d).value.trim(), b: $('#nb', d).value.trim(), d: $('#nd', d)?.value || o.d || today(), id })) { toast('瀏覽器不允許儲存'); return false; } toast('已存好'); done?.();
}).addEventListener('click', e => { const i = e.target.dataset?.tpl; if (i != null) { $('#nt').value = TPL[i][0]; $('#nb').value = TPL[i][1]; } });
