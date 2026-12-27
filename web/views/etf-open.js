// 個股及 ETF 共用。月末資料和用收盤價推算的規模各自標日期。
import { esc, n, pc } from '../util.js';

const num = Number.isFinite, signed = v => (v > 0 ? '+' : '') + n(v), month = d => esc(String(d).slice(0, 7));
const source = (id, name) => `<a href="https://data.gov.tw/dataset/${id}" target="_blank" rel="noopener" referrerpolicy="no-referrer">${name}</a>`;
export function etfNotes(m) {
  if (!m) return '';
  const lines = [], refs = [];
  if (m.sizeDay && num(m.size)) {
    const size = m.size >= 1e6 ? n(m.size / 1e8, 2) + ' 億元' : n(m.size) + ' 元';
    lines.push(`<p>${esc(m.sizeDay)}　公會月末規模 <b>新台幣 ${size}</b>，按基金級別列示。</p>`);
    refs.push(source(43476, '級別規模'));
  }
  if (m.feeDay && num(m.fee)) {
    lines.push(`<p>${month(m.feeDay)}　實際月費用率 <b>${n(m.fee, 5)}%</b>，只計這一個月，不能當年費率。</p>`);
    refs.push(source(46443, '費用'));
  }
  const pays = Array.isArray(m.dividends) ? m.dividends.filter(d => d?.ex && num(d.amount) && d.ccy) : [];
  for (const d of pays) lines.push(`<p>${esc(d.ex)} 除息，每單位 <b>${esc(d.amount)} ${esc(d.ccy)}</b>${d.pay ? '，' + esc(d.pay) + ' 發放' : '，發放日未提供'}。</p>`);
  if (pays.length) refs.push(source(160547, '配息'));
  if (refs.length) refs.unshift(source(157399, '代號'));
  if (m.custodyDay && (num(m.holders) || num(m.custody))) {
    const date = month(m.custodyDay);
    if (num(m.holders)) lines.push(`<p>${date}　集保 <b>${n(m.holders)} 戶</b>${num(m.holdersChange) ? '，較上月 ' + signed(m.holdersChange) + ' 戶' : ''}。</p>`);
    if (num(m.custody)) {
      const diff = num(m.change) ? '，較上月 ' + signed(m.change) + (num(m.changePct) ? '（' + pc(m.changePct, 2) + '）' : m.change === m.custody ? '（上月為零，不算增幅）' : '') : '';
      lines.push(`<p>${date}　月底保管數 <b>${n(m.custody)}</b>${diff}。保管數沿用原表單位，不能當成資金淨流入。</p>`);
    }
    refs.push(source(58207, '集保'));
  }
  if (!lines.length) return '';
  return `<details class="fold"><summary>ETF 月報</summary><div class="card">${lines.join('')}<small>未列配息不代表沒有配息。公會資料按統編與級別核對，集保按證券代號。金融監督管理委員會證券期貨局開放資料，來源為${refs.join('、')}。<a href="https://data.gov.tw/license" target="_blank" rel="noopener" referrerpolicy="no-referrer">政府資料開放授權條款第 1 版</a></small></div></details>`;
}
