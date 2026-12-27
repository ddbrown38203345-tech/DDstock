// 總經、個股、關於各用一段。歷史資料隨既有快照載入，換年份不連外。
import { esc, n, pc } from '../util.js';
import { revenueYoY, moneyGap } from '../core/open.js';
import { filingLink, filingText } from '../core/health.js';
import { rowsTable } from './parts.js';

const year = label => String(label).slice(0, 4), ym = d => esc(String(d).slice(0, 7));
const quarter = d => esc(year(d)) + ' 年第 ' + n(+String(d).slice(5, 7) / 3) + ' 季';
const unit = (v, label, dp) => Number.isFinite(v) ? n(v, dp) + ' ' + label : '—';
const gap = r => unit(moneyGap(r), '個百分點', 2);
const moneyHead = r => ['貨幣年增率', `<small>${ym(r[0])}</small><br>M1B ${pc(r[2], 2)}<br>M2 ${pc(r[3], 2)}<br><small>相差 ${gap(r)}</small>`];
const outputHead = r => ['經濟成長率', `<small>${quarter(r[0])}</small><br>${pc(r[1], 2)}`];
const ciks = { NVDA: '1045810', AAPL: '320193', MSFT: '789019' };
const section = (kind, label, rows) => {
  const years = [...new Set(rows.map(r => year(r.end || r[0])))].sort().reverse();
  return `<details class="fold" data-series="${kind}"><summary>${label}</summary><div class="card">
    <label>年份 <select aria-label="${label}年份">${years.map(y => `<option>${esc(y)}</option>`).join('')}</select></label>
    <div data-history></div></div></details>`;
};
export function economyNotes(m) {
  const a = m.money?.rows, b = m.gdp?.rows;
  if (!a?.length && !b?.length) return '';
  return `<h2>台灣景氣與資金</h2><section class="card">
    ${rowsTable([a?.length && moneyHead(a.at(-1)), b?.length && outputHead(b.at(-1))].filter(Boolean))}
    <small>央行的 M1B 以現金和可隨時動用的存款為主，M2 還含定存等資金。差距用 M1B 年增率減 M2 年增率。經濟成長率採主計總處實質 GDP 年增率。兩項都不計入風向分數。</small>
    ${a?.length ? section('money', '歷年月貨幣年增率', a) : ''}
    ${b?.length ? section('gdp', '歷年季成長率、產值與匯率', b) : ''}</section>`;
}

const revenue = r => unit(r.val / 1e8, '億美元', 2);
const duration = r => r.kind === 'q' ? '單季' : '全年';
const period = r => esc(r.start) + ' 至 ' + esc(r.end);
const growth = (r, rows) => {
  const v = revenueYoY(r, rows);
  return v == null ? '沒有可比的去年同期' : '年增 ' + pc(v, 2);
};

function filingNotes(sec) {
  if (!sec) return '';
  const rows = sec.rows || [], items = rows.map(r => {
    const href = filingLink(sec, r), date = esc(r.date);
    const stamp = href ? `<a href="${esc(href)}" target="_blank" rel="noopener" referrerpolicy="no-referrer">${date} SEC 原文</a>` : date;
    return `<p>${esc(filingText(r))}<br><small>${stamp} · ${esc(r.form)}${r.item ? ' 第 ' + esc(r.item) + ' 項' : ''}</small></p>`;
  });
  const note = sec.unavailable ? `這次查不到${sec.asOf ? '，上次查到 ' + esc(sec.asOf) : ''}` :
    `${sec.demo ? '示意資料' : '查核日 ' + esc(sec.asOf)}${items.length ? '，以下是最近一年申報' : '，最近一年沒有這幾種申報'}`;
  return `<section class="card"><h3>美股重要申報</h3>
    <p>${note}。</p>${items.slice(0, 3).join('')}${items.length > 3 ? `<details><summary>另有 ${items.length - 3} 筆</summary>${items.slice(3).join('')}</details>` : ''}
    <small>只看財報不能採信、上市資格、破產或接管、簽證會計師異動與年報、季報延遲申報。申報後可能已有進展。</small></section>`;
}

export function statementNotes(s) {
  if (!s.us) return '';
  const notes = filingNotes(s.sec);
  const rows = s.statements?.rows;
  if (!rows?.length || !Object.hasOwn(ciks, s.id)) return notes;
  const recent = ['q', 'y'].map(k => rows.find(r => r.kind === k)).filter(Boolean);
  return notes + `<section class="card"><h3>美國申報營收</h3>
    ${recent.map(r => `<p><b>${duration(r)} ${revenue(r)}</b>，${growth(r, rows)}<br><small>${period(r)}</small></p>`).join('')}
    <small>依 SEC 申報列出最近有單列的期間，保留後來重列的值。沒有單列的季度不推算。</small>
    ${section('statements', '歷年營收與申報日', rows)}</section>`;
}

function filing(id, r, demo) {
  const label = esc(r.filed) + ' ' + esc(r.form);
  if (demo || !Object.hasOwn(ciks, id) || !/^\d{10}-\d{2}-\d{6}$/.test(r.accn)) return label;
  return `<a href="https://www.sec.gov/Archives/edgar/data/${ciks[id]}/${r.accn.replaceAll('-', '')}/${r.accn}-index.html" target="_blank" rel="noopener" referrerpolicy="no-referrer">${label}</a>`;
}

export function bindEconomy(box, data, demo = false) {
  for (const el of box.querySelectorAll('[data-series]')) {
    const k = el.dataset.series, rows = data[k].rows, select = el.querySelector('select');
    const show = () => {
      const chosen = rows.filter(r => year(r.end || r[0]) === select.value);
      const content = k === 'statements'
        ? chosen.map(r => `<p><b>${duration(r)} ${revenue(r)}</b>，${growth(r, rows)}<br><small>${period(r)}<br>申報 ${filing(data.id, r, demo)}</small></p>`).join('')
        : rowsTable(chosen.reverse().map(r => k === 'money'
          ? [ym(r[0]), `M1A ${pc(r[1], 2)}<br>M1B ${pc(r[2], 2)}<br>M2 ${pc(r[3], 2)}<br><small>M1B 減 M2 為 ${gap(r)}</small>`]
          : [quarter(r[0]), `年增 ${pc(r[1], 2)}<br><small>名目 GDP ${r[2] == null ? '—' : unit(r[2] / 100, '億元', 2)}<br>平均每美元 ${unit(r[3], '元', 2)}</small>`]));
      el.querySelector('[data-history]').innerHTML = content;
    };
    select.onchange = show;
    el.ontoggle = () => { if (el.open) show(); };
  }
}

const sources = {
  'chips-brokers': '上櫃熱門股券商', 'chips-adjust': '上櫃融資券降成', 'chips-day-otc': '上櫃當沖名單', 'chips-day-tw': '上市當沖名單',
  'market-hq': '上櫃券商總公司', 'market-branches': '上櫃營業據點', 'market-inst': '上櫃法人金額', 'market-intraday': '上櫃當沖比重',
  'market-industry': '上市各業外資持股', 'market-ownership': '上市外資持股前二十', 'chips-sale': '上櫃融券借券成交', 'chips-usage': '上櫃融資融券使用率',
  'chips-fee': '上櫃券差費率', 'chips-short': '上櫃借券賣出', 'chips-foreign': '上櫃外資持有',
  'etf-size': '基金規模', 'etf-fee': '基金費用率', 'etf-div': '基金配息', 'etf-custody': 'ETF 集保',
  'tw-money': '央行貨幣', 'tw-gdp': '台灣 GDP', 'sec-AAPL': '蘋果營收', 'sec-MSFT': '微軟營收', 'sec-NVDA': '輝達營收',
};
export function sourceNotes(m) {
  const state = { fresh: '本次取得', empty: '未取得', stored: '使用快取', stale: '更新失敗，沿用前次' };
  const rows = (m?.sources || []).filter(r => Object.hasOwn(sources, r.id) && Object.hasOwn(state, r.state));
  if (!rows.length) return '';
  return `<details class="card"><summary>公開資料的日期與更新狀況</summary><small>各項按自己的週期公布。日期是資料期末或名單適用日，可能與股價日期不同。上次取得時間以台北時間顯示。</small>
    ${rowsTable(rows.map(r => [sources[r.id], `${r.asOf ? (['market-industry', 'market-ownership'].includes(r.id) ? '原表無日期' : esc(r.asOf)) + '<br>' : ''}${state[r.state]}${r.checked ? '<br><small>取得 ' + esc(new Date(r.checked).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })) + '</small>' : ''}`]))}</details>`;
}
