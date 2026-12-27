// 個股基本面和籌碼頁。快照尚未更新時仍能顯示原有 fund、dir 欄位，不從其他期間補值。
import { n, pc, esc } from '../util.js';
import { rowsTable, how } from './parts.js';

const number = Number.isFinite, ratio = v => number(v) && v >= 0, percentage = v => ratio(v) && v <= 100;
const money = v => Math.abs(v) >= 1e6 || v === 0 ? `${n(v / 1e8, 2)} 億元` : `${n(v)} 元`;
export const revenueAmount = v => Math.abs(v) >= 1e8 || v === 0 ? money(v) : Math.abs(v) >= 1e4 ? `${n(v / 1e4, 2)} 萬元` : `${n(v)} 元`;
const year = v => /^\d{2,3}$/.test(String(v)) && +v > 0 ? 1911 + +v : /^\d{4}$/.test(String(v)) && +v > 1911 ? +v : null;
const month = v => { const m = /^(\d{2,4})[/-]?(0[1-9]|1[0-2])$/.exec(String(v)); return m && year(m[1]) ? `${year(m[1])} 年 ${+m[2]} 月` : ''; };
const quarter = v => { const q = /^(\d{4})-Q([1-4])$/.exec(String(v)); return q && year(q[1]) ? `${q[1]} 年第 ${q[2]} 季末` : ''; };

// 比率表是年初起累計。資料期以這張表為準，不用損益表或行情日補。
export function ratioLabel(period) {
  const p = /^(\d{4})-Q([1-4])$/.exec(String(period));
  if (!p || !year(p[1])) return '';
  return p[1] + (p[2] === '1' ? ' 年第 1 季' : p[2] === '4' ? ' 年全年' : ' 年前 ' + p[2] + ' 季');
}
export function marginPair({ gm, om }) {
  const rate = v => number(v) ? n(v, 2) + '%' : '—';
  return number(gm) || number(om) ? rate(gm) + '／' + rate(om) : '—';
}

// 交易所已提供的增減率優先。分母為零或負時不自行算年增，負基期仍可辨識官方數字。
function growth(value, base, reported, label) {
  if (base === 0) return `${label}基期為 0，無法計算`;
  if (number(reported)) return `${label} ${pc(reported, 2)}${base < 0 ? '（公告值，基期為負）' : ''}`;
  if (base < 0) return `${label}基期為負`;
  if (!(base > 0)) return '';
  const pct = (value - base) / base * 100;
  return number(pct) ? `${label} ${pc(pct, 2)}（自算）` : '';
}
const note = (...a) => a.filter(Boolean).map(t => `<br><small>${t}</small>`).join('');

// 比較家數按報表各自對期。去年同月金額不為正不比較，損益兩平仍計入分母。
function peerNotes(s, ym, end) {
  const r = s.peers?.revenue, p = s.peers?.profit, lines = [];
  const count = v => Number.isSafeInteger(v) && v >= 0;
  const valid = g => g && ['上市', '上櫃'].includes(g.market) && (!s.market || s.market === g.market)
    && typeof g.industry === 'string' && g.industry.trim() && count(g.count) && g.count > 0;
  const share = (n1, total) => `${n(n1)} 家（${n(n1 / total * 100, 1)}%）`;
  if (ym && valid(r) && month(r.ym) === ym && count(r.up) && count(r.base) && r.up <= r.base && r.base <= r.count) {
    const base = r.base ? `去年同月營收為正的 ${n(r.base)} 家中，營收年增 ${share(r.up, r.base)}。` : '沒有去年同月營收為正的資料可供比較。';
    lines.push(`${ym}，${r.market}${esc(r.industry)}有 ${n(r.count)} 家公布月營收。${base}`);
  }
  if (end && valid(p) && p.period === end && count(p.gain) && count(p.loss) && p.gain + p.loss <= p.count) {
    const zero = p.count - p.gain - p.loss;
    lines.push(`${end.slice(0, 4)} 年前 ${end.slice(-1)} 季，${p.market}${esc(p.industry)}有 ${n(p.count)} 家公布累計稅後淨利，獲利 ${share(p.gain, p.count)}、虧損 ${share(p.loss, p.count)}${zero ? '、損益兩平 ' + n(zero) + ' 家' : ''}。`);
  }
  return lines.length ? how(lines.join('<br>'), '同業比較（含本公司）') : '';
}

export function companyNotes(s) {
  if (!s || s.etf || s.us) return '';
  const f = s.fund || {}, c = s.company || {}, rows = [];
  const r = c.revenue && (!f.ym || month(f.ym) === month(c.revenue.ym)) ? c.revenue : {}, b = c.balance || {};
  const financial = c.financial || [f.industry, s.industry].some(v => /金融|銀行|保險|證券期貨/.test(v || ''));
  const ym = month(r.ym ?? f.ym), y = year(f.epsYear), q = f.epsQ;
  if (ym && number(f.rev)) {
    rows.push([`${ym}營收`, revenueAmount(f.rev) + note(growth(f.rev, r.yearAgo, f.revYoY, '年增'), growth(f.rev, r.previous, f.revMoM, '月增'))]);
    if (number(r.yearAgo)) rows.push(['去年同月營收', revenueAmount(r.yearAgo)]);
    if (number(r.cum)) rows.push(['年初至當月營收', revenueAmount(r.cum) + note(growth(r.cum, r.priorCum, f.revCumYoY, '累計年增'))]);
  }
  const period = y && /^[1-4]$/.test(String(q)) ? `${y}-Q${q}` : null;
  let caution = '';
  if (period) {
    const end = `${y} 年前 ${q} 季`;
    if (!financial && number(f.opIncome)) rows.push([end + '營業利益', money(f.opIncome)]);
    if (number(f.netIncome)) rows.push([end + '稅後淨利', money(f.netIncome)]);
    if (number(f.eps)) rows.push([end + '每股盈餘', `${n(f.eps, 2)} 元`]);
    if (number(f.eps) && number(f.netIncome)) {
      if (f.eps * f.netIncome < 0) caution = '稅後淨利與每股盈餘的正負不同。請核對財報中歸屬母公司業主的損益和每股盈餘附註。';
      else if (f.eps === 0 && f.netIncome !== 0) caution = '公告每股盈餘為 0.00 元，稅後淨利仍有金額。';
    }
  }
  const debt = [], when = quarter(b.period);
  if (!financial && ratio(f.debt)) debt.push(['負債比', `${n(f.debt, 2)}%`]);
  if (!financial && ratio(f.cur)) debt.push(['流動比', `${n(f.cur, 2)}%`]);
  if (!rows.length && !debt.length) return '';
  const details = [['流動資產', b.currentAssets], ['流動負債', b.currentLiabilities], ['資產總計', b.assets], ['負債總計', b.liabilities]].filter(([, v]) => ratio(v));
  const sums = when && details.length ? details.map(([k, v]) => k + ' ' + money(v)).join('、') + '。' : '';
  return `<h2>${rows.length ? '營收與獲利' : '償債能力'}</h2><section class="card">${rows.length ? rowsTable(rows) : ''}
    ${caution ? '<small>' + caution + '</small>' : ''}
    ${peerNotes(s, number(f.rev) ? ym : null, number(f.netIncome) ? period : null)}
    ${financial ? '<small>金融業的月營收可能含投資損益。一般業的負債比和流動比不適用。</small>' : ''}
    ${debt.length ? `<h3>${rows.length ? '償債能力' : '資產負債表'}${when ? '（' + when + '）' : '（季別未提供）'}</h3>${rowsTable(debt)}${how(sums + '負債比是負債占資產的百分比。流動比是流動資產除以流動負債再乘 100%。流動資產也含應收款和存貨，不能視為手上現金。', sums ? '查看資產與負債金額' : '怎麼算的')}` : ''}</section>`;
}

export function directorNotes(s) {
  if (!s || s.etf || s.us) return '';
  const rows = [], dir = s.dir || {}, data = s.company?.directors, official = s.fund?.pledge;
  const d = data && (!dir.ym || month(dir.ym) === month(data.ym)) ? data : {}, ym = month(d.ym ?? dir.ym);
  const shares = !!ym && Number.isSafeInteger(d.held) && d.held >= 0, valid = shares && Number.isSafeInteger(d.pledged) && d.pledged >= 0 && d.pledged <= d.held;
  if (percentage(dir.pct)) {
    const delta = percentage(dir.prev) ? dir.pct - dir.prev : null;
    rows.push(['董監事持股', `${n(dir.pct, 2)}%` + note(ym && !shares ? ym : '', delta != null && Math.abs(delta) >= 0.05 ? `比上次${delta > 0 ? '多' : '少'} ${n(Math.abs(delta), 2)} 個百分點` : '')]);
  }
  if (percentage(official)) rows.push(['董監事質押（公告）', `${n(official, 2)}%`]);
  if (shares) {
    rows.push([`${ym}持股`, n(d.held) + ' 股']);
    if (valid) rows.push([`${ym}設質`, n(d.pledged) + ' 股']);
    if (!percentage(official) && valid && d.held > 0) rows.push(['設質比率（自算）', `${n(d.pledged / d.held * 100, 2)}%`]);
  }
  if (!rows.length) return '';
  return `<h2>董監持股與設質</h2><section class="card">${rowsTable(rows)}<small>持股比率以已發行股數為分母。設質比率以董監持股為分母。${shares ? '股數依董監本人申報彙總，不含關係人。' : ''}${percentage(official) ? '公告比率未附月份。' : ''}</small></section>`;
}
