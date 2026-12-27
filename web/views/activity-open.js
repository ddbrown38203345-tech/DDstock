// 三大法人頁。先看有日期的上櫃統計，有需要再展開查券商和證交所外資名單。
import { esc, n } from '../util.js';
import { rowsTable } from './parts.js';

const label = d => esc(String(d));
const yi = v => n(v / 1e8, 2) + ' 億元';
const pct = v => n(v, 2) + '%';
const line = r => r === 0 ? '買賣相同' : (r > 0 ? '買超 ' : '賣超 ') + yi(Math.abs(r));
function institutional(t) {
  if (!t) return '';
  const rows = t.rows.filter(([k]) => ['外資及陸資(不含自營商)', '投信', '自營商合計'].includes(k));
  const total = t.rows.find(([k]) => typeof k === 'string' && k.startsWith('三大法人合計'));
  if (!total) return '';
  return `<h3>上櫃三大法人</h3><p>${label(t.asOf)} 合計${line(total[3])}</p>
    ${rowsTable(rows.map(([k, , , net]) => [k.startsWith('外資') ? '外資及陸資' : k, line(net)]))}
    <small>外資自營商併入自營商，避免算兩次。金額採櫃買中心公布的上櫃買賣超。</small>`;
}
function intraday(t) {
  if (!t) return '';
  const [d, shares, ratio, buy, bp, sell, sp] = t.rows.at(-1);
  const row = ([day, q, v]) => [day, `${pct(v)}<br><small>${n(q)} 股</small>`];
  return `<h3>上櫃當沖</h3><p>${label(d)} 成交 ${n(shares)} 股，占上櫃成交股數 ${pct(ratio)}。買進 ${yi(buy)}（${pct(bp)}），賣出 ${yi(sell)}（${pct(sp)}）。</p>
    ${t.rows.length > 1 ? `<details class="fold"><summary>每日當沖股數占比</summary>${rowsTable(t.rows.slice().reverse().map(row))}</details>` : ''}`;
}
function brokerSearch(a) {
  const options = [['hq', '券商總公司'], ['branches', '營業據點']].filter(([k]) => a[k]);
  if (!options.length) return '';
  return `<details class="fold" data-activity-brokers><summary>查上櫃券商和營業據點</summary>
    <p class="mute">比的是各家在上櫃市場的成交金額占比。這份表無法看出某一檔股票在哪個分點買進或賣出。總公司已包含所屬據點，兩張表不要相加。</p>
    <div class="fields"><label>範圍<select>${options.map(([v, name]) => `<option value="${v}">${name}</option>`).join('')}</select></label>
    <label>名稱或代碼<input type="search" autocomplete="off" placeholder="留空看前五名"></label></div>
    <div data-brokers aria-live="polite"></div></details>`;
}
function ownership(t, industry) {
  if (!t) return '';
  const title = industry ? '各類股' : '持股比率前 20 名（含 ETF）';
  const rows = t.rows.map(r => industry
    ? [r[0] + '（' + n(r[1]) + ' 檔）', pct(r[2])]
    : [n(r[0]) + '. ' + r[2] + ' ' + r[1], pct(r[3])]);
  return `<details class="fold"><summary>上市外資及陸資持股 · ${title}</summary>
    <small>證交所原表未附資料日，${label(t.asOf)} 取得。這是持股占比，不能當成當日買進比率。</small>${rowsTable(rows)}</details>`;
}
export function activityNotes(a) {
  if (!a) return '';
  const body = [institutional(a.inst), intraday(a.intraday), brokerSearch(a), ownership(a.ownership, false), ownership(a.industry, true)].filter(Boolean);
  return body.length ? `<details class="fold" id="market-activity"><summary>分市場看法人、當沖與券商</summary><div class="card" style="display:grid;gap:12px">${body.join('')}</div></details>` : '';
}
export function bindActivity(box, a) {
  const fold = box.querySelector('[data-activity-brokers]'); if (!fold) return;
  const which = fold.querySelector('select'), input = fold.querySelector('input'), list = fold.querySelector('[data-brokers]');
  const show = () => {
    const t = a[which.value], q = input.value.trim().toUpperCase();
    const matches = t.rows.filter(([, id, name]) => !q || id.toUpperCase().includes(q) || name.toUpperCase().includes(q));
    const shown = matches.slice(0, q ? 20 : 5);
    list.innerHTML = `<small>${label(t.asOf)}。共 ${n(matches.length)} 筆${shown.length < matches.length ? '，顯示前 ' + n(shown.length) + ' 筆' : ''}。</small>` +
      (shown.length ? rowsTable(shown.map(([rank, id, name, today, month]) => [`${n(rank)}. ${name} ${id}`, `當日 ${pct(today)}<br><small>本月 ${pct(month)}</small>`])) : '<p>找不到，換個名稱或代碼試試。</p>');
  };
  fold.ontoggle = () => { if (fold.open) show(); };
  which.onchange = show; input.oninput = show;
}

// 離線時總表和補充表可能來自不同批次。只比各來源自己的日期，示意資料沒有來源清單。
export async function fillActivity(slot, sources, request) {
  const data = await request.catch(() => null);
  if (!slot?.isConnected) return;
  const a = {}, refs = Array.isArray(sources) ? sources : [];
  for (const key of ['inst', 'intraday', 'hq', 'branches', 'ownership', 'industry']) {
    const table = data?.[key], source = refs.find(s => s?.id === 'market-' + key);
    if (!table?.asOf || !Array.isArray(table.rows) || !table.rows.length || !table.rows.every(Array.isArray)) continue;
    if (key === 'intraday' && table.rows.at(-1)[0] !== table.asOf) continue;
    if (refs.length && (!source || source.state === 'empty' || source.asOf !== table.asOf)) continue;
    a[key] = table;
  }
  slot.innerHTML = activityNotes(a) || '<p class="mute">暫時讀不到這次的分市場統計，請稍後重新整理網頁。</p>';
  bindActivity(slot, a);
}
