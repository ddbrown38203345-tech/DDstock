// 個股：兩大條件篩選、技術／籌碼／基本面評分、買賣區間與停損。全部是固定規則，畫面上都看得到理由。
import { enrich, clamp, mean } from './indicators.js';
import { onTick } from './risk.js';
import { trapWarn } from './trap.js';

export const DEFAULT_RULES = { maxPE: 25, minRevYoY: 0, minMonthRev: 1e8, maxNonOp: 50 };
const pct = (v, d = 1) => v == null ? '無資料' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`, yi = v => (v / 1e8).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// 近四季虧損：交易所對虧損的公司不公布本益比，所以有估值資料卻沒有本益比就是虧損
const lost = f => !!f.loss || (f.epsTTM != null && f.epsTTM <= 0);
// 你的兩大條件：① 本益比不能過高 ② 不能是還在轉型、沒營收或虧損的公司。ok: true / false / null（無資料，視為未通過）
const reason = (list, f, r) => { const no = k => list.find(x => x.id === k).ok === false; return no('eps') ? '近四季虧損' : no('op') ? '本業虧損' : no('size') ? '營收規模太小' : no('nonop') ? '獲利多半來自業外' : no('rev') ? (f.revCumYoY < 0 ? `今年營收比去年少 ${(-f.revCumYoY).toFixed(1)}%` : '今年營收沒有成長') : no('pe') ? `本益比 ${f.pe.toFixed(0)} 倍，超過 ${r.maxPE} 倍` : list.some(x => x.ok == null) ? '財報資料不齊' : ''; };
export function qualify(f = {}, rules = {}) {
  const r = { ...DEFAULT_RULES, ...rules }, fin = f.industry === '金融保險業';
  const nonOp = f.opIncome == null || f.preTax == null || !(f.preTax > 0) ? null : clamp((f.preTax - f.opIncome) / f.preTax * 100, -999, 999);
  const list = [
    { id: 'pe', group: 1, name: `本益比不超過 ${r.maxPE} 倍`, ok: f.pe == null ? (lost(f) ? false : null) : f.pe > 0 && f.pe <= r.maxPE, detail: f.pe == null ? (lost(f) ? '虧損，沒有本益比' : '無資料') : `${f.pe.toFixed(1)} 倍` },
    { id: 'eps', group: 2, name: '近四季有賺錢', ok: lost(f) ? false : f.epsTTM == null ? null : f.epsTTM > 0, detail: f.epsTTM != null && f.epsTTM !== 0 ? `每股${f.epsTTM > 0 ? '賺' : '賠'} ${Math.abs(f.epsTTM).toFixed(2)} 元` : lost(f) ? `虧損${f.eps < 0 && f.epsQ ? `，今年前 ${f.epsQ} 季每股賠 ${Math.abs(f.eps).toFixed(2)} 元` : ''}` : '無資料' },
    { id: 'op', group: 2, name: '本業有賺錢', ok: fin ? (f.netIncome == null ? null : f.netIncome > 0) : f.opIncome == null ? null : f.opIncome > 0, detail: fin ? '金融業以稅後淨利判斷' : f.opIncome == null ? '無資料' : `今年累計營業利益 ${yi(f.opIncome)} 億` },
    { id: 'nonop', group: 2, name: `獲利不是靠業外（≤ ${r.maxNonOp}%）`, ok: fin ? true : nonOp == null ? null : nonOp <= r.maxNonOp, detail: fin ? '金融業不適用' : nonOp == null ? '無資料' : `業外占 ${nonOp.toFixed(0)}%` },
    { id: 'rev', group: 2, name: '營收還在成長', ok: fin ? true : f.revCumYoY == null ? null : f.revCumYoY > r.minRevYoY, detail: fin ? '金融業不適用，月營收含投資損益，忽高忽低' : `今年累計年增 ${pct(f.revCumYoY)}` },
    { id: 'size', group: 2, name: '有實際營收規模', ok: f.rev == null ? null : f.rev >= r.minMonthRev, detail: f.rev == null ? '無資料' : `單月 ${yi(f.rev)} 億` },
  ];
  return { pass: list.every(x => x.ok === true), failed: list.some(x => x.ok === false), why: reason(list, f, r), pe: list[0].ok === true, healthy: list.slice(1).every(x => x.ok === true), missing: list.some(x => x.ok == null), list };
}

// 景氣循環股：獲利到頂時本益比反而最低，「看起來便宜」常是陷阱
const CYC_THEME = new Set(['abf', 'mem', 'wafer', 'panel', 'passive', 'ship', 'bulk', 'air', 'chemi', 'steel', 'cement']), CYC_IND = new Set(['航運業', '鋼鐵工業', '塑膠工業', '水泥工業', '造紙工業', '橡膠工業', '玻璃陶瓷', '油電燃氣業']);
// 有追蹤族群的以族群為準（官方把航太廠也歸在航運業）；不在名單內、但營收翻倍而本益比不到 8 倍的，多半也是價格暴漲帶來的短期獲利，一樣要提醒
// 總表的一列（金額單位億元）→ 兩大條件與循環股判斷要用的格式
export const rowFund = r => ({ industry: r.ind, pe: r.pe, epsTTM: r.epsTTM, loss: r.ls, opIncome: r.op == null ? null : r.op * 1e8, preTax: r.pt == null ? null : r.pt * 1e8, netIncome: r.ni == null ? null : r.ni * 1e8, rev: r.rev == null ? null : r.rev * 1e8, revCumYoY: r.rc });
export const rowCyclic = r => isCyclic({ themes: (r.th || '').split(' ').filter(Boolean), industry: r.ind, pe: r.pe, revYoY: r.rc });
export const isCyclic = ({ themes = [], industry, pe, revYoY }) => (themes.length ? themes.some(t => CYC_THEME.has(t)) : CYC_IND.has(industry)) || (pe > 0 && pe < 8 && revYoY > 100);

// ETF 的種類看代號最後一個字：L 槓桿、R 反向、U 期貨、B／D 債券、A 主動式。槓桿、反向和期貨型不能當一般股票看
const KIND = { L: 'lev', R: 'inv', U: 'fut', B: 'bond', D: 'bond', A: 'active', C: 'bond' };
export const etfKind = id => !/^00\d/.test(id) ? '' : KIND[id.at(-1)] || 'etf';
export const ETF_NAME = { lev: '槓桿型', inv: '反向型', fut: '期貨型', bond: '債券', active: '主動式', etf: '' };
// 追蹤整個台股大盤的市值型 ETF（依證交所公布的追蹤指數挑的）：定期定額不用看燈號
export const BROAD = new Set(['0050', '006208', '009816', '009804', '006204', '006203', '0057', '00692', '00850', '00922', '00923']);
const RISKY = {
  inv: ['反向型 ETF：大盤跌它才漲，不適合長抱', '它每天重新調整，抱越久和指數差越多，盤整時也會慢慢變少。只適合很短的避險，而且一定要先設停損。'],
  lev: ['槓桿型 ETF：漲跌都放大，不適合長抱', '它每天重新調整，抱越久和指數差越多，指數跌一成它會跌兩成以上。只適合很短的時間，而且一定要先設停損。'],
  uslev: ['單一股票的槓桿 ETF：漲跌都放大兩倍，不適合長抱', '它每天重新調整成兩倍，只押一家公司。那檔股票一天跌一成，它大約跌兩成；來回震盪時，就算股票回到原價，它也會變少。只適合很短的時間，而且一定要先設停損。'],
};

const sumN = (a, k, n) => a.slice(-n).reduce((s, r) => s + (r[k] || 0), 0);
// 籌碼一句話：近 5 天外資加投信買賣超占成交量的比例。2 大買、1 小買、0 中立、-1 小賣、-2 大賣
export const CHIP = { 2: '大買', 1: '小買', 0: '中立', '-1': '小賣', '-2': '大賣' };
export const chipLevel = p => p == null || !Number.isFinite(p) ? null : p >= 10 ? 2 : p >= 3 ? 1 : p > -3 ? 0 : p > -10 ? -1 : -2;
// 籌碼表。chip：每日買賣超（張，和 K 棒靠右對齊），bars 的成交量是股數。回傳最近 1、5、20 天合計、連買（賣）幾天，還有一句話
// 有額度但餘額空白時保留缺值，避免誤判為零使用率。
export function marginRate(g) {
  if (!Number.isFinite(g?.bal) || g.bal < 0 || !Number.isFinite(g.limit) || g.limit <= 0) return null;
  // 先乘再除，14 張除以 100 張才不會超過選股上限 14%。
  const v = g.bal * 100 / g.limit;
  return Number.isFinite(v) ? v : null;
}
export function marginLabel(pct) {
  if (!Number.isFinite(pct) || pct < 0) return null;
  return pct > 0 && pct < 0.005 ? '低於 0.01%' : pct.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
}
export function chipTable(chip, bars) {
  const K = [['f', '外資'], ['t', '投信'], ['d', '自營商']].filter(([k]) => chip?.[k]?.some(v => v != null)); if (!K.length) return null;
  const N = bars.length, at = (k, i) => chip[k][chip[k].length - N + i]; let L = N - 1; while (L > 0 && K.every(([k]) => at(k, L) == null)) L--;
  const sum = (k, n) => { let s = 0; for (let i = Math.max(0, L - n + 1); i <= L; i++) s += at(k, i) || 0; return s; }, run = k => { let c = 0; for (let i = L; i >= 0; i--) { const g = Math.sign(at(k, i) || 0); if (!g || c && Math.sign(c) !== g) break; c += g; } return c; };
  const vol = bars.slice(Math.max(0, L - 4), L + 1).reduce((s, b) => s + (b[5] || 0), 0) / 1000, net = ['f', 't'].reduce((s, k) => s + (chip[k] ? sum(k, 5) : 0), 0), p = vol && chip.f ? net / vol * 100 : null;
  return { d: bars[L][0], net, pct: p, lv: chipLevel(p), rows: K.map(([k, name]) => ({ k, name, d1: at(k, L), d5: sum(k, 5), d20: sum(k, 20), run: run(k) })) };
}
export function streak(inst, k) { let n = 0; for (let i = inst.length - 1; i >= 0; i--) { const v = Math.sign(inst[i][k] || 0); if (!v) break; if (!n) n = v; else if (Math.sign(n) === v) n += v; else break; } return n; }

// 交易所公告的風險狀態。avoid：直接避開；cap：最多只給「觀察」
const FLAG = { stop: { avoid: true, name: '停止交易' }, alter: { avoid: true, name: '變更交易（全額交割）' }, punish: { avoid: true, name: '處置股票' }, near: { name: '快被列為處置股' }, notice: { name: '注意股票' }, tv: { name: '投資節目異常推介' }, fresh: { name: '剛掛牌不久' } };
const active = (flags, date) => (flags || []).filter(f => FLAG[f.k] && !(f.k === 'punish' && f.to && date && f.to <= date));

const THIN = 1e7; // 近 20 日平均一天成交不到 1,000 萬元，算成交太少
// 買之前要先知道的事：交易所警示、財務體質、質押、內部人賣股、除權息、流動性。回傳 [嚴重度, 標題, 說明]
export function cautions({ flags = [], traps = [], fund = {}, exdiv = [], asOf = '', turnover = null, etf = false, kind = '' } = {}) {
  const o = [], on = active(flags, asOf), get = k => on.find(f => f.k === k), md = d => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '';
  if (RISKY[kind]) o.push(['critical', kind === 'inv' ? '反向型 ETF，和大盤相反' : '槓桿型 ETF，漲跌放大', RISKY[kind][1]]); if (kind === 'fut') o.push(['warning', '期貨型 ETF', '買的是期貨，每個月換約都有成本，長期會比現貨的價格少賺。']);
  if (get('stop')) o.push(['critical', '停止交易', '目前暫停買賣，買不到也賣不掉。']);
  if (get('alter')) o.push(['critical', '變更交易（全額交割）', '買進前要先付清全額現金，通常是財務或資訊揭露出問題的公司。']);
  const p = get('punish'); if (p) o.push(['critical', '處置股票', `${md(p.from)}～${md(p.to)} 期間${p.min ? `大約每 ${p.min} 分鐘才成交一次` : '改成分盤交易'}，想停損時很可能賣不掉。`]);
  if (get('near')) o.push(['serious', '快被列為處置股', '再符合一次異常標準就會被處置，之後會很難進出。']);
  const t = get('notice'); if (t) o.push(['serious', '注意股票', `交易所公告：${t.note || '近期漲跌或成交量異常'}`]);
  const nw = get('fresh'); if (nw) o.push(['serious', '剛掛牌不久', `${md(nw.from)} 才在目前的市場掛牌。之前如果是興櫃，那段 K 線沒有漲跌幅限制、成交也少，所以均線、支撐和大跌機率都比較不準。`]);
  if (get('tv')) o.push(['serious', '被投資節目異常推介', '證交所公告這檔股票被投資理財節目異常推介，追高的風險比較大，先不要跟。']);
  if (!etf) {
    o.push(...trapWarn(traps, asOf));
    if (fund.debt > 70 && fund.industry !== '金融保險業') o.push(['warning', '負債比偏高', `負債占資產 ${fund.debt.toFixed(0)}%，景氣差或升息時壓力大。`]);
    if (fund.cur != null && fund.cur < 100 && fund.industry !== '金融保險業') o.push(['warning', '短期償債能力偏弱', `流動比 ${fund.cur.toFixed(0)}%，一年內要還的錢比手上能動用的多。`]);
    if (fund.pledge >= 50) o.push(['warning', '董監事質押比例高', `董監事把 ${fund.pledge.toFixed(0)}% 的持股拿去借錢，股價大跌時可能被迫賣股。`]);
    if (fund.insider?.shares) o.push(['warning', '內部人申報賣股', `${fund.insider.who.slice(0, 2).join('、') || '內部人'}申報要轉讓約 ${Math.round(fund.insider.shares / 1000).toLocaleString('en-US')} 張。`]);
  }
  if (turnover != null && turnover < THIN) o.push(['warning', '成交量太小', `近 20 日平均一天只成交 ${Math.round(turnover / 1e4).toLocaleString('en-US')} 萬元，要賣的時候可能沒有人接。`]);
  const e = exdiv.find(x => x.date > asOf); if (e) o.push(['info', e.sub ? '即將現金增資除權' : e.stock ? '即將除權息' : '即將除息', `${md(e.date)}${e.pending ? ' 現金股利尚未公告' : e.cash ? ` 配發現金 ${+e.cash.toFixed(3)} 元` : ''}${e.sub ? ' 發行新股，股本會變大' : ''}。當天參考價會往下調，不是真的下跌。`]);
  return o;
}

// 風險分數由三項相加，越高越危險：平常震得多大（70% 波動＝45 分）、近半年跌得多深（跌一半＝30 分）、漲離季線多遠（高出 40%＝25 分）。單位都是 %
export const riskParts = ({ vol, mdd, d60 }) => ({ vol: Math.max(0, (vol - 15) / 55 * 45), mdd: clamp(-mdd / 50, 0, 1) * 30, far: clamp(d60 / 40, 0, 1) * 25 });
// kind：'stock' 台股（要通過兩大條件）、ETF 的種類、'us'、'index'
export function analyze({ bars, inst = [], fund = {}, margin = null, index = null, level = 2, flags = [], turnover = null, kind = '' }) {
  const x = enrich(bars), i = bars.length - 1, c = x.close[i];
  if (i < 65) return { ok: false, reason: '上市時間太短，資料不足' };
  const up60 = x.ma60[i] > x.ma60[i - 10], d20 = (c / x.ma20[i] - 1) * 100, d60 = (c / x.ma60[i] - 1) * 100, atrPct = x.atr[i] / c * 100;
  const r20 = (c / x.close[i - 20] - 1) * 100, r60 = (c / x.close[i - 60] - 1) * 100;
  const ix60 = index && index.length > 60 ? (index.at(-1) / index.at(-61) - 1) * 100 : null;
  // 技術
  const me = kind === 'index' ? '指數' : '股價', T = [
    [c > x.ma20[i], 15, `${me}在月線之${c > x.ma20[i] ? '上' : '下'}（${pct(d20)}）`],
    [x.ma20[i] > x.ma60[i], 15, `月線在季線之${x.ma20[i] > x.ma60[i] ? '上' : '下'}`],
    [c > x.ma60[i], 20, `${me}在季線之${c > x.ma60[i] ? '上' : '下'}（${pct(d60)}）`],
    [up60, 15, `季線${up60 ? '往上' : '往下'}`],
    ...(ix60 == null ? [] : [[r60 > ix60, 15, Math.abs(r60 - ix60) < 0.5 ? '近 60 日和大盤差不多' : `近 60 日${r60 > ix60 ? '贏過' : '輸給'}大盤 ${Math.abs(r60 - ix60).toFixed(0)} 個百分點`]]),
    [x.macd.hist[i] > 0, 10, `MACD 柱狀體${x.macd.hist[i] > 0 ? '為正，動能向上' : '為負，動能向下'}`],
    [x.kd.k[i] > x.kd.d[i], 10, `KD：K ${x.kd.k[i].toFixed(0)}／D ${x.kd.d[i].toFixed(0)}`],
  ];
  const tech = T.reduce((s, t) => s + (t[0] ? t[1] : 0), 0) / T.reduce((s, t) => s + t[1], 0) * 100;
  // 籌碼
  let chip = null, C = [], big = null;
  if (inst.length >= 5) {
    // 法人資料可能比股價晚一天，成交量用同樣的日子加總，比重才不會算錯
    const vol = new Map(bars.slice(-60).map(b => [b[0], b[5] || 0])), vs = k => inst.slice(-k).reduce((a, r) => a + (vol.get(r[0]) || 0), 0) || 1, n20 = Math.min(20, inst.length), v5 = vs(5), v20 = vs(n20);
    const fr5 = sumN(inst, 1, 5) / v5 * 100, fr20 = sumN(inst, 1, n20) / v20 * 100, tr5 = sumN(inst, 2, 5) / v5 * 100, tr20 = sumN(inst, 2, n20) / v20 * 100;
    const net = sumN(inst, 1, 5) + sumN(inst, 2, 5), rate = net / v5 * 100; big = { lv: chipLevel(rate), pct: rate, net }; // 一句話：近 5 天外資加投信
    const m = (v, w) => clamp(50 + v / w * 50, 0, 100);
    chip = m(fr20, 12) * 0.35 + m(fr5, 15) * 0.2 + m(tr20, 6) * 0.3 + m(tr5, 8) * 0.15;
    const fs = streak(inst, 1), ts = streak(inst, 2), lots = v => `${Math.abs(Math.round(v / 1000)).toLocaleString()} 張`;
    C = [
      [fr20 > 0, 0, `外資近 ${n20} 日${fr20 >= 0 ? '買' : '賣'}超 ${lots(sumN(inst, 1, n20))}（占成交 ${Math.abs(fr20).toFixed(1)}%）`],
      [tr20 > 0, 0, `投信近 ${n20} 日${tr20 >= 0 ? '買' : '賣'}超 ${lots(sumN(inst, 2, n20))}（占成交 ${Math.abs(tr20).toFixed(1)}%）`],
      ...(Math.abs(fs) >= 3 ? [[fs > 0, 0, `外資連 ${Math.abs(fs)} 日${fs > 0 ? '買' : '賣'}超`]] : []),
      ...(Math.abs(ts) >= 3 ? [[ts > 0, 0, `投信連 ${Math.abs(ts)} 日${ts > 0 ? '買' : '賣'}超`]] : []),
    ];
    const use = marginRate(margin);
    if (use != null) { C.push([use < 30, 0, `融資使用率 ${marginLabel(use)}${use >= 30 ? '，散戶槓桿偏高' : ''}`]); if (use >= 30) chip = Math.max(0, chip - 10); }
  }
  // 基本面
  const q = qualify(fund), fin = fund.industry === '金融保險業'; let basic = null;
  if (fund.epsTTM != null || fund.loss || fund.pe != null) {
    basic = 0;
    if (fund.epsTTM > 0 || fund.pe > 0) basic += 25;
    if (fund.pe > 0) basic += clamp((40 - fund.pe) / 28, 0, 1) * 30;
    if ((fin ? fund.netIncome : fund.opIncome) > 0) basic += 15; // 金控沒有營業利益這一項，看稅後淨利
    if (fin) basic = basic / 70 * 100; // 金融業不看月營收，其餘三項照比例算滿分
    else { if (fund.revCumYoY != null) basic += clamp((fund.revCumYoY + 5) / 35, 0, 1) * 20; if (fund.revYoY != null) basic += fund.revYoY > 0 ? 10 : 0; }
  }
  // 風險（越高越危險）。最低 5 分：再穩的股票也不是零風險。一天成交不到 1,000 萬元的至少 40 分：沒人交易所以看起來很穩，要賣時卻可能賣不掉。槓桿和反向 ETF 一律算高風險
  const vol = x.vol120[i] ? x.vol120[i] * Math.sqrt(245) * 100 : x.vol20[i] * Math.sqrt(245) * 100;
  let peak = -Infinity, mdd = 0; for (let j = Math.max(0, i - 119); j <= i; j++) { peak = Math.max(peak, x.close[j]); mdd = Math.min(mdd, x.close[j] / peak - 1); }
  const rp = riskParts({ vol, mdd: mdd * 100, d60 }), risk = clamp(rp.vol + rp.mdd + rp.far, RISKY[kind] ? 65 : turnover != null && turnover < THIN ? 40 : 5, 100);
  // 狀態
  const hotLine = Math.max(10, atrPct * 3);
  let state = c < x.ma60[i] && x.ma20[i] < x.ma60[i] ? 'broken' : d20 > hotLine || x.rsi[i] > 78 ? 'hot' : c > x.ma60[i] && up60 && Math.abs(d20) <= Math.max(3, atrPct) ? 'pullback' : c > x.ma20[i] && x.ma20[i] > x.ma60[i] ? 'up' : 'mixed';
  const S = {
    broken: ['趨勢向下，先不要接', '股價和月線都在季線下方。跌深不等於便宜，等站回季線再看。', 'avoid'],
    hot: ['漲太急，不要追', `已高出月線 ${d20.toFixed(0)}%（RSI ${x.rsi[i].toFixed(0)}），追進去的停損距離太遠。已經持有的用移動停利保護。`, 'hot'],
    pullback: ['回檔到月線附近，可小量分批', '中期趨勢仍向上，現價離停損近，風險報酬比較好算。', 'buy'],
    up: ['多頭中，持有者續抱', '趨勢向上但離月線有段距離；想買等回檔，已持有用移動停利保護。', 'hold'],
    mixed: ['方向不明，等訊號', '均線糾結或正在轉折，等站穩月線與季線再決定。', 'watch'],
  }[state];
  let act = S[2], title = S[0], why = S[1]; if (act === 'buy' && level <= 1) { act = 'watch'; title = kind === 'us' ? '個股條件可以，但標普 500 跌破 200 日線，先觀察' : '個股條件可以，但大盤燈號不佳，先觀察'; }
  // 你的兩大條件是底線：沒通過就最多只給「觀察」，走勢再漂亮也一樣
  const no = kind === 'stock' && !q.pass ? q.why : ''; if (no && act !== 'avoid') { act = 'watch'; title = `${no}，不符合你的條件`; why = '兩大條件是底線，沒通過就先不買，走勢再漂亮也一樣。已經持有的照停損價執行。'; }
  // 槓桿和反向 ETF：均線那套判斷不適用
  if (RISKY[kind]) { act = 'avoid'; [title, why] = RISKY[kind]; }
  // 交易所警示優先於技術面
  const warn = active(flags, bars[i][0]), bad = warn.find(f => FLAG[f.k].avoid);
  if (bad) { act = 'avoid'; title = `${FLAG[bad.k].name}，先避開`; why = '交易所已對這檔股票採取限制措施，流動性和風險都和平常不同，先不要碰。'; } else if (warn.length && act === 'buy') { act = 'watch'; title = `${FLAG[warn[0].k].name}，先觀察`; }
  // 價位
  // 價位都對到能掛單的跳動單位
  const T1 = v => ['us', 'uslev', 'index', ''].includes(kind) ? v : onTick(v, kind !== 'stock'), stop = T1(clamp(c - 2.5 * x.atr[i], c * 0.88, c * 0.96)), h22 = Math.max(...x.high.slice(-22)), trail = T1(h22 - 3 * x.atr[i]), zone = !RISKY[kind];
  const parts = [[tech, 35], [chip, 25], [basic, 40]].filter(p => p[0] != null), score = parts.reduce((s, p) => s + p[0] * p[1], 0) / parts.reduce((s, p) => s + p[1], 0);
  return {
    ok: true, close: c, chg: (c / x.close[i - 1] - 1) * 100, r5: (c / x.close[i - 5] - 1) * 100, r20, r60, d20, d60, rsi: x.rsi[i], k: x.kd.k[i], d: x.kd.d[i], atr: x.atr[i], atrPct, vol, mdd: mdd * 100,
    score, tech, chip, basic, risk, big, riskLabel: risk >= 65 ? '高' : risk >= 40 ? '中' : '低', state, act, title, why,
    levels: { stop, trail, buyLow: zone ? T1(x.ma20[i] - x.atr[i]) : null, buyHigh: zone ? T1(x.ma20[i] + x.atr[i] * 0.5) : null, target: T1(c + 2 * (c - stop)), ma20: x.ma20[i], ma60: x.ma60[i] },
    reasons: { tech: T.map(t => [t[0], t[2]]), chip: C.map(t => [t[0], t[2]]) }, qualify: q,
  };
}
export { mean };
