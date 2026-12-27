// K 線圖副圖的定義：每個副圖用哪些資料、怎麼算、給新手的一句話看法。只有計算、不碰畫面，方便測試。
// 每個副圖回傳 [{ name, type: 'bar' | 'line', v: [...], color?, tone? }]，v 和 K 棒一樣長，沒有資料的位置是 null。
import { sma, kd, macd, rsi, bias, williams, obv, dmi, drawdown } from './indicators.js';
import { roll, padLeft, carry } from './kbars.js';

export const UNIT = { D: '日', W: '週', M: '月', Q: '季' };
export const MA = [
  { n: 5, color: '--m5' }, { n: 10, color: '--m10' }, { n: 20, color: '--m20' }, { n: 60, color: '--m60' }, { n: 120, color: '--m120' }, { n: 240, color: '--m240' },
];
// 均線的俗名：日線的 20 日叫月線、60 日叫季線、240 日叫年線
export const maName = (n, unit = 'D') => unit === 'D' ? { 20: '月線', 60: '季線', 120: '半年線', 240: '年線' }[n] || `${n} 日` : `${n} ${UNIT[unit]}`;

// 顏色寫變數名稱，深色、淺色、色弱模式各有一套（styles.css）
const A = '--l1', B = '--l2', col = (b, k) => b.map(r => r[k]);
// sn：手機上用的短名稱
const signed = (name, v, sn = '') => ({ name, type: 'bar', v, tone: 'sign', ...(sn ? { sn } : {}) });
const line = (name, v, color = A, sn = '') => ({ name, type: 'line', v, color, ...(sn ? { sn } : {}) });
const add = (...a) => a[0].map((_, i) => a.every(x => x[i] == null) ? null : a.reduce((s, x) => s + (x[i] || 0), 0));
// 籌碼：每日數列靠右對齊到日線，再依週期加總（買賣超）或取期末值（餘額）
const flow = (c, k) => c.chip[k] ? roll(padLeft(c.chip[k], c.days), c.end, 'sum') : null;
const level = (c, k) => c.chip[k] ? roll(padLeft(c.chip[k], c.days), c.end, 'last') : null;
const flowPanel = (id, k, name, how) => ({ id, name, group: '籌碼', unit: 'flow', how, has: c => !!c.chip[k], calc: c => [signed(name, flow(c, k))] });

// 指標總覽的一列：每一天偏多（1）、偏空（−1）或沒資料（null）
const band = (name, v) => ({ name, type: 'band', v });
// 最長均線加總 60 筆。只排除與原數值同量級的浮點尾差，沿用相等時的顏色。
// MACD 的柱狀體可能接近 0，要用原股價估計尾差，不能用柱高本身。
const direction = (diff, scale) => diff > 64 * Number.EPSILON * Math.abs(scale) ? 1 : -1;
const above = (a, b) => a.map((v, i) => v == null || b[i] == null ? null : direction(v - b[i], v));
export const BIG_WEEKS = 8;
export const PANELS = [
  { id: 'vol', name: '成交量', group: '量價', unit: 'vol', how: '量是推動股價的燃料。上漲有量比較可靠；下跌爆大量代表很多人搶著賣。灰線是 20 期平均量。', has: c => c.bars.some(b => b[5] > 0), calc: c => { const v = col(c.bars, 5); return [{ name: c.volName || '成交量', type: 'bar', v, tone: 'candle' }, line('20 期均量', sma(v, 20), '--c0', '均量')]; } },
  flowPanel('f', 'f', '外資', '紅色是買超、綠色是賣超。看連續性，不看單日：外資連買且股價在月線上，趨勢比較穩。'),
  flowPanel('t', 't', '投信', '國內基金的買賣。投信連續買超的中小型股常走出一段行情；六月和十二月的 ETF 換股會干擾判讀。'),
  flowPanel('d', 'd', '自營商', '證券商自己的部位，含權證避險，進出很快，參考價值比外資和投信低。'),
  { id: 'i3', name: '三大法人合計', group: '籌碼', unit: 'flow', how: '外資、投信、自營商加總。三方同時買超時力道最強。', has: c => !!(c.chip.f && c.chip.t && c.chip.d), calc: c => [signed('三大法人合計', add(flow(c, 'f'), flow(c, 't'), flow(c, 'd')))] },
  { id: 'fc', name: '法人累計買超', group: '籌碼', unit: 'flow', how: '從資料開始那天一路累加。線往上代表大戶一直在收，股價跌、線卻往上時常是低檔承接。', has: c => !!(c.chip.f && c.chip.t), calc: c => { const cum = a => { let s = 0; return a.map(v => v == null ? null : (s += v)); }; return [line('外資累計', cum(flow(c, 'f'))), line('投信累計', cum(flow(c, 't')), B)]; } },
  { id: 'm', name: '融資餘額', group: '籌碼', unit: 'level', how: '散戶借錢買股票還沒還的量。股價跌、融資卻增加最危險；融資大減後止跌，籌碼比較乾淨。', has: c => !!c.chip.m, calc: c => [line('融資餘額', level(c, 'm'), B)] },
  { id: 'sh', name: '融券餘額', group: '籌碼', unit: 'level', how: '借股票來賣、賭下跌的量。融券很多時股價若上漲，放空的人被迫買回，會加速上漲（軋空）。', has: c => !!c.chip.sh, calc: c => [line('融券餘額', level(c, 'sh'))] },
  { id: 'big', name: '大戶持股比例', group: '籌碼', unit: 'pct', how: '集保每週公布。持有超過 400 張的人占多少股份：比例上升代表籌碼集中到大戶手上。', has: c => c.big?.length >= BIG_WEEKS, calc: c => [line('400 張以上', carry(c.bars, c.big, 1), A, '400 張'), line('1000 張以上', carry(c.bars, c.big, 2), B, '1000 張')] },
  { id: 'wt', name: '資金占比', group: '籌碼', unit: 'pct', how: '這個族群的成交金額占大盤多少。突然放大代表熱錢湧入；股價還在漲、占比卻一路往下，代表追價的人變少了。', has: c => !!c.chip.wt, calc: c => [line('占大盤成交 %', level(c, 'wt'), B)] },
  { id: 'tbr', name: '成分股站上季線', group: '籌碼', unit: 'pct', range: [0, 100], marks: [30, 50, 70], how: '族群裡有多少比例的股票在季線之上。族群創新高、這條線卻往下，代表只剩一兩檔在撐。', has: c => !!c.chip.tbr, calc: c => [line('站上季線 %', level(c, 'tbr'))] },
  { id: 'fut', name: '外資期貨淨部位', group: '籌碼', unit: 'level', how: '外資在台指期的多單減空單（口）。負得越多代表越偏空或在避險，看變化方向比看絕對數字準。', has: c => !!c.chip.fut, calc: c => [signed('淨部位（口）', level(c, 'fut'))] },
  { id: 'temp', name: '市場溫度', group: '市場', unit: 'pct', range: [0, 100], marks: [35, 50, 65], how: '本站的 0～100 分綜合判斷：65 以上綠燈、50 以上黃燈、35 以上橘燈、其餘紅燈。', has: c => !!c.chip.temp, calc: c => [line('市場溫度', level(c, 'temp'), B)] },
  { id: 'br', name: '站上季線的股票', group: '市場', unit: 'pct', range: [0, 100], marks: [30, 50, 70], how: '全市場有多少比例的股票在季線之上。指數創新高、這條線卻往下，代表只剩權值股在撐。', has: c => !!c.chip.br, calc: c => [line('站上季線 %', level(c, 'br'))] },
  { id: 'ad', name: '漲跌家數差', group: '市場', unit: 'level', how: '當天上漲家數減下跌家數。指數漲但家數差是負的，代表大多數人的股票在跌。', has: c => !!c.chip.ad, calc: c => [signed('上漲−下跌（家）', flow(c, 'ad'))] },
  { id: 'hl', name: '新高減新低家數', group: '市場', unit: 'level', how: '創一年新高的家數減創一年新低的家數。由正轉負、而且越來越負，是大盤轉弱的早期徵兆。', has: c => !!c.chip.hl, calc: c => [signed('新高−新低（家）', level(c, 'hl'))] },
  { id: 'kd', name: 'KD', group: '技術', unit: 'num', range: [0, 100], marks: [20, 80], how: '短線的冷熱。K 線（藍）由下往上穿過 D 線（橘）是黃金交叉。80 以上偏熱、20 以下偏冷；強勢股可以一直在 80 以上，不能只看它賣出。', has: c => c.bars.length > 9, calc: c => { const x = kd(col(c.bars, 2), col(c.bars, 3), col(c.bars, 4)); return [line('K', x.k), line('D', x.d, B)]; } },
  { id: 'macd', name: 'MACD', group: '技術', unit: 'num', how: '中期動能。柱狀體翻紅代表動能轉強、翻綠代表轉弱。藍線 DIF 在橘線之上偏多。', has: c => c.bars.length > 35, calc: c => { const x = macd(col(c.bars, 4)); return [signed('柱狀體', x.hist, '柱'), line('DIF', x.dif), line('訊號線', x.signal, B, '訊號')]; } },
  { id: 'rsi', name: 'RSI', group: '技術', unit: 'num', range: [0, 100], marks: [30, 70], how: '14 期的漲跌力道比。70 以上偏熱、30 以下偏冷。股價創新高、RSI 卻沒有，要小心動能背離。', has: c => c.bars.length > 14, calc: c => [line('RSI(14)', rsi(col(c.bars, 4)))] },
  { id: 'bias', name: '乖離率', group: '技術', unit: 'pct', how: '股價離 20 期均線多遠。離太遠容易被拉回，追高的風險比較大。', has: c => c.bars.length > 20, calc: c => [signed('離 20 期均線 %', bias(col(c.bars, 4), 20))] },
  { id: 'dmi', name: 'DMI 趨勢強度', group: '技術', unit: 'num', marks: [25], how: 'ADX（灰）看趨勢強不強：25 以上代表有明確趨勢，但不分漲跌；+DI（藍）高於 −DI（橘）是上漲趨勢。', has: c => c.bars.length > 30, calc: c => { const x = dmi(col(c.bars, 2), col(c.bars, 3), col(c.bars, 4)); return [line('+DI', x.pdi), line('−DI', x.mdi, B), line('ADX', x.adx, '--c0')]; } },
  { id: 'obv', name: 'OBV 能量潮', group: '技術', unit: 'level', how: '上漲日把量加進來、下跌日扣掉。股價盤整、OBV 卻往上，常是有人在默默收貨。', has: c => c.bars.some(b => b[5] > 0), calc: c => [line('OBV', obv(col(c.bars, 4), col(c.bars, 5)))] },
  { id: 'wr', name: '威廉指標', group: '技術', unit: 'num', range: [-100, 0], marks: [-80, -20], how: '收盤落在近 14 期高低區間的哪裡。−20 以上偏熱、−80 以下偏冷，反應比 KD 快、假訊號也多。', has: c => c.bars.length > 14, calc: c => [line('威廉 %R', williams(col(c.bars, 2), col(c.bars, 3), col(c.bars, 4)))] },
  { id: 'sum', name: '指標總覽', group: '技術', unit: 'band', how: '每一列是一個指標：漲色代表那天偏多，跌色代表偏空。多列同時變色，代表短線和中期方向一致。這幾列大多是從股價算出來的，常常一起變，不能當成五個人都同意；要不要買賣，還是看燈號和停損。', has: c => c.bars.length > 60, calc: c => {
    const close = col(c.bars, 4), x = kd(col(c.bars, 2), col(c.bars, 3), close), m = macd(close), f = c.chip.f && c.chip.t ? add(flow(c, 'f'), flow(c, 't')) : null;
    return [band(maName(20, c.unit), above(close, sma(close, 20))), band(maName(60, c.unit), above(close, sma(close, 60))), band('MACD', m.hist.map((v, i) => v == null ? null : direction(v, close[i]))), band('KD', above(x.k, x.d)), ...(f ? [band('法人 5 期', f.map((_, i) => { const w = f.slice(Math.max(0, i - 4), i + 1); return i < 4 || w.some(v => v == null) ? null : Math.sign(w.reduce((s, v) => s + v, 0)) || null; }))] : [])];
  } },
  { id: 'dd', name: '離一年高點跌幅', group: '風控', unit: 'pct', how: '從近一年最高收盤跌了多少。跌 20% 以上叫空頭；跌越深，回本需要的漲幅越大。', has: c => c.bars.length > 5, calc: c => [line('離高點 %', drawdown(col(c.bars, 4), c.unit === 'D' ? 240 : c.unit === 'W' ? 52 : 12), '--crit')] },
  { id: 'rs', name: '比大盤強弱', group: '風控', unit: 'num', how: '股價除以加權指數，畫面起點設為 100。線往上代表贏大盤。大盤跌、它卻走平或往上的，通常是下一波領頭的股票。', has: c => !!c.ref, calc: c => { const v = c.bars.map((b, i) => c.ref[i] ? b[4] / c.ref[i] : null), f = v.find(x => x != null); return [line('相對強弱', v.map(x => x == null || !f ? null : x / f * 100))]; } },
];
export const PANEL = Object.fromEntries(PANELS.map(p => [p.id, p]));
// 這檔資料能用的副圖
export const available = ctx => PANELS.filter(p => p.has(ctx));
