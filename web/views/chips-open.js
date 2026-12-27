// 個股「籌碼」內的公開資料。不同來源有各自的資料日，不能一律套用收盤日。
import { esc, n } from '../util.js';
import { holderChange } from '../core/open.js';
import { marginLabel, marginRate } from '../core/stock.js';

// 使用率以百分點顯示到小數第二位。餘額還有一張時，不能把使用率寫成零。
export function marginUsage(g) {
  return marginLabel(marginRate(g));
}

// 集保第 12 級從 400,001 股起算，第 15 級從 1,000,001 股起算。舊快取沒有分組人數。
export function holderRows(r, last) {
  if (!r) return [['集保大戶持股', '這期沒有可用資料']];
  const change = i => {
    const d = holderChange(r, last, i);
    return d ? `<br><small>比${esc(d.when)} ${d.change > 0 ? '+' : ''}${n(d.change, i === 3 ? 0 : 2)} ${i === 3 ? '人' : '個百分點'}</small>` : '';
  };
  const groups = [1, 2].filter(i => Number.isFinite(r[i])).map(i => [
    '超過 ' + (i === 1 ? '400' : '1,000') + ' 張',
    `${n(r[i], 2)}%${Number.isSafeInteger(r[i + 3]) ? '（' + n(r[i + 3]) + ' 人）' : ''}${change(i)}`,
  ]);
  if (Number.isSafeInteger(r[3])) groups.push(['集保總人數', n(r[3]) + ' 人' + change(3)]);
  return groups;
}

function brokers({ asOf, rank, buy, sell }) {
  const side = (title, rows) => `<div><b>${title}</b>${rows.map(([name, q], i) => `<p class="row between"><span>${i + 1}. ${esc(name)}</span><span>${n(q)}</span></p>`).join('')}</div>`;
  return `<section class="card"><h3>上櫃熱門股第 ${n(rank)} 名</h3>
    <p>${esc(asOf)} 櫃買中心公布的券商中，按總買量、總賣量各取前五家。每家都是整家券商合計，沒有分點明細。</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:16px;margin:12px 0">${side('買量前五', buy)}${side('賣量前五', sell)}</div>
    <small>原表沒說單位是股或張，這裡保留原值。買量和賣量分開看，不代表買賣超。</small></section>`;
}

function restrictions({ asOf, items }, halt) {
  const list = [...items].sort((a, b) => b.start.localeCompare(a.start)).map(x => {
    const end = halt ? x.end : x.resume;
    const past = halt && x.start < asOf ? '。表列最後回補日早於資料日，請向券商確認。' : '';
    return `<li>${halt ? '停券起日（最後回補日）' : '降成日'} ${esc(x.start)}，${halt ? '停券迄日' : '恢復日'} ${end ? esc(end) : '原表未填'}${x.why ? '。' + esc(x.why) : ''}${past}</li>`;
  });
  return `<p><b>${halt ? '暫停融券賣出' : '融資融券降成紀錄'}</b>（${esc(asOf)} 公告表）</p><ul>${list.join('')}</ul>`;
}

export function chipsNotes(s) {
  const x = s.extraChip; if (!x) return '';
  const otc = s.market === '上櫃', { day, fee, short, foreign } = x, lines = [];
  if (day?.market === s.market) {
    const flag = ['Y', '＊', '*'].includes(day.mark) ? '<b class="serious">暫停先賣後買</b>' : day.mark ? '先賣後買註記「' + esc(day.mark) + '」' : '沒有暫停先賣後買的註記';
    lines.push(`<p>${esc(day.asOf)} 列入${otc ? '上櫃' : '上市'}現股當沖名單，${flag}。名單不代表有當沖成交。</p>`);
  }
  if (otc) {
    if (x.halt) lines.push(restrictions(x.halt, true));
    if (x.adjust) lines.push(restrictions(x.adjust, false));
    if (x.halt || x.adjust) lines.push('<small>表內可能有已恢復或還沒開始的紀錄，請先核對日期。</small>');
    if (x.usage) lines.push(`<p>${esc(x.usage.asOf)} 上櫃融資融券使用率排行第 ${n(x.usage.rank)}，公布使用率 ${n(x.usage.pct, 2)}%。<small>本表按融資使用率排序。</small></p>`);
    if (x.sale) {
      const v = x.sale, amount = a => a >= 1e6 ? n(a / 1e8, 2) + ' 億元' : n(a) + ' 元';
      lines.push(`<p>${esc(v.asOf)} 融券賣出成交 ${n(v.marginLots)} 張（${amount(v.marginAmount)}），借券賣出成交 ${n(v.borrowedLots)} 張（${amount(v.borrowedAmount)}）。</p>`);
    }
    if (short) lines.push(`<p>${esc(short.asOf)} 借券賣出餘額 ${n(short.shares)} 股，${short.change ? '比前一日' + (short.change > 0 ? '多' : '少') + ' ' + n(Math.abs(short.change)) + ' 股' : '與前一日相同'}。餘額也受還券和調整影響。</p>`);
    if (foreign) lines.push(`<p>${esc(foreign.asOf)} 僑外資及陸資持有 ${n(foreign.shares)} 股，占 ${n(foreign.pct, 2)}%。${foreign.note ? '原表備註「' + esc(foreign.note) + '」' : ''}</p>`);
    if (fee) lines.push(`<p>${esc(fee.asOf)} 現股當沖券差借券 ${n(fee.shares)} 股，費率${fee.low === fee.high ? n(fee.low, 3) : n(fee.low, 3) + ' 到 ' + n(fee.high, 3) + '，按股數加權平均 ' + n(fee.weighted, 6)}。保留原表數值，僅適用該次券差，不能當成一般借券年利率。</p>`);
  }
  const top = otc && x.brokers ? brokers(x.brokers) : '';
  if (!top && !lines.length) return '';
  return `<h2>${otc ? '櫃買中心' : '證交所'}公開資料</h2>${top}${lines.length ? `<section class="card" style="display:grid;gap:10px">${lines.join('')}</section>` : ''}`;
}
