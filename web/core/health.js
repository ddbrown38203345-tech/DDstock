// 持股健檢：把「我的風控規則」一條一條拿來檢查，列出盲點與該做的事。純函式。
import { TRAP } from './trap.js';

// 美國申報的項次是分類，尤其 3.01 也會公告後續進展。不要由項次推斷公司現在一定會下市。
const topics = {
  '4.02': '部分財報或查核結果不能再採信，請核對期間與更正',
  '3.01': '上市資格、可能下市或轉換交易所，請核對原文',
  '1.03': '破產或被接管的申報',
  '4.01': '簽證會計師異動，單獨列為資訊',
};
export const filingText = r => /^NT 10-K(?:\/A)?$/.test(r.form) ? '年報延遲申報通知' :
  /^NT 10-Q(?:\/A)?$/.test(r.form) ? '季報延遲申報通知' :
    Object.hasOwn(topics, r.item) ? topics[r.item] : '請查看申報原文';

export function filingLink(sec, r) {
  if (sec?.demo || typeof sec?.cik !== 'string' || !/^\d{10}$/.test(sec.cik) || !+sec.cik ||
    typeof r?.accn !== 'string' || !/^\d{10}-\d{2}-\d{6}$/.test(r.accn)) return '';
  return `https://www.sec.gov/Archives/edgar/data/${+sec.cik}/${r.accn.replaceAll('-', '')}/${r.accn}-index.html`;
}
function usCheck(rows) {
  const us = rows.filter(r => r.us && r.row?.sec && !r.row.sec.demo);
  if (!us.length) return null;
  const info = [], links = [], unknown = [], quiet = [];
  let attention = false;
  for (const { id, name, row: { sec } } of us) {
    if (sec.unavailable) unknown.push(name + (sec.asOf ? '（上次查到 ' + sec.asOf + '）' : ''));
    else if (!sec.rows?.length) quiet.push(name);
    for (const f of sec.rows || []) {
      if (f.item !== '4.01') attention = true;
      const url = filingLink(sec, f);
      if (url) links.push({ id, date: f.date, url });
      info.push(`${name} ${f.date} ${filingText(f)}`);
    }
  }
  // 績效把 ok === false 算成「沒照自己的風控規則」。公司事件只需要核對，不代表持有人違規。
  const ok = attention || unknown.length ? null : true;
  const summary = [...info, ...(unknown.length ? [unknown.join('、') + '這次查不到'] : []),
    ...(quiet.length ? [quiet.join('、') + '最近一年沒有這幾種申報'] : [])];
  return { k: 'sec', ok, attention, lv: attention ? 'warning' : null, links,
    name: attention ? '美股有重要申報' : unknown.length ? '美股申報待確認' : '美股重要申報',
    why: summary.join('。') + '。' + (links.length ? '到個股頁「美股重要申報」點日期看 SEC 原文。' : ''),
    todo: attention ? '核對申報內容與後續公告。' : '' };
}
export const RULES = { risk: 1, one: 20, group: 40, stop: 8, all: 6, back: 50 };
export const RULE_TEXT = {
  risk: ['一筆買進最多賠總資金的', '%', 0.25, 5, '賠錢是一定會發生的，先決定賠多少，再決定買幾股。'],
  one: ['單一個股最多占總資金的', '%', 5, 100, '再看好的公司也可能突然出事。'],
  group: ['同一族群最多占總資金的', '%', 10, 100, '同族群會一起跌，買五檔載板等於只買一檔。'],
  stop: ['買進後最多容忍跌', '%', 2, 30, '沒有停損價時，用這個比例幫你估。'],
  all: ['全部跌到停損，最多賠總資金的', '%', 1, 30, '每一檔都設了停損，加起來也可能賠太多。'],
  back: ['獲利最多吐回', '%', 20, 90, '賺過 20% 以上的股票，吐回超過這個比例就提醒你先保住獲利。'],
};
// 找不到報價時，帳本用成本暫估市值，不能拿它判斷是否觸及停損。
const quoted = r => r.known !== false && Number.isFinite(r.price) && r.price > 0 && (!r.row || r.row.c > 0);
const restrictions = { stop: '停止交易', alter: '全額交割', punish: '處置' };
const limits = w => (w || '').split(' ').filter(k => Object.hasOwn(restrictions, k)).map(k => restrictions[k]).join('、');
// 已經買的股票：有報價時分為續抱、減碼、出場，沒有報價時待確認。回傳 { k, name, why }
// r：{ price, stop, trail, act, w 交易所警示, etf, peak: { pct, now }, pnlPct 目前賺賠 %, limit 自己最多容忍跌幾 % }
export function stance(r) {
  const { price, stop = null, target = null, trail = null, act = '', w = '', etf = false, kind = '', peak = null, pnlPct = null, limit = RULES.stop } = r;
  const f = v => n(v, v >= 1000 ? 0 : v >= 100 ? 1 : 2), o = (k, name, why) => ({ k, name, why });
  if (!quoted(r)) return o('unknown', '待確認', limits(w) ? `${limits(w)}，缺少報價，請先確認交易狀態。` : '沒有可用的收盤價，無法判斷是否碰到停損。');
  if (stop > 0 && price <= stop) return o('out', '出場', `已經碰到你設的停損 ${f(stop)}，碰到就賣。${limits(w) ? `目前${limits(w)}，請先確認能否成交。` : ''}`);
  if (limits(w)) return o('cut', '減碼', `${limits(w)}，交易受限，請先確認能否賣出。`);
  if (trail && price < trail && peak?.pct >= 20) return o('cut', '減碼', `最多賺過 ${n(peak.pct)}%，現在跌破移動停利 ${f(trail)}，先把獲利收一部分。`);
  if (['lev', 'inv'].includes(kind) && !(stop > 0)) return o('cut', '減碼', '槓桿和反向 ETF 每天重新調整，不適合長抱。要留著就先設停損。');
  if (!etf && !(stop > 0) && pnlPct != null && pnlPct <= -limit) return o('cut', '減碼', `沒有設停損，已經賠 ${n(-pnlPct, 1)}%，超過你最多容忍的 ${n(limit)}%。先減一半，剩下的寫好停損。`);
  if (act === 'avoid' && !etf && !(stop > 0)) return o('cut', '減碼', '趨勢向下，又還沒有停損價。寫不出停損就先減一半。');
  if (target > 0 && price >= target) return o('keep', '到目標', `已經到你設的目標 ${f(target)}。照計畫先收一部分，留下的把停損往上移，不要讓賺的又還回去。`);
  if (stop > 0) return o('keep', '續抱', `再跌 ${n((1 - stop / price) * 100, 1)}% 就到停損 ${f(stop)}，到了就賣。`);
  return o('keep', '續抱', etf ? 'ETF 可以不設停損，改看大盤燈號調整水位。' : '還沒有停損價，先寫下跌到多少要賣。');
}
const n = (v, d = 0) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), names = a => a.slice(0, 4).map(x => x.name).join('、') + (a.length > 4 ? `等 ${a.length} 檔` : '');

// 走勢有多像：兩兩相關係數的平均，以及「看起來 N 檔，實際上等於幾檔」。part：整體的漲跌起伏有幾成來自這一檔（加起來是 1，互相抵消的會是負的）
export function alike(series, w) {
  const N = series.length, K = []; if (N < 2) return null; const z = series.map(s => { const m = s.reduce((a, b) => a + b, 0) / s.length, d = s.map(v => v - m), k = Math.sqrt(d.reduce((a, v) => a + v * v, 0)); K.push(k); return k ? d.map(v => v / k) : null; }); if (z.some(x => !x)) return null;
  const W = w.reduce((a, b) => a + b, 0) || 1; const V = w.map((x, i) => x / W * K[i]), part = V.map(() => 0); let sum = 0, off = 0, c = 0, best = null; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { let r = 0; for (let k = 0; k < z[i].length; k++) r += z[i][k] * z[j][k]; sum += w[i] / W * (w[j] / W) * r; part[i] += V[i] * V[j] * r; if (j > i) { off += r; c++; if (!best || r > best.r) best = { i, j, r }; } }
  const all = part.reduce((a, b) => a + b, 0); return { avg: off / c, eff: 1 / Math.max(sum, 1e-9), best, part: all > 1e-18 ? part.map(v => v / all) : null };
}

// 沒填總資金時，占比類的規則算不出來（ok＝null），不當成違規
// rows：{ id, name, group, value, paid, price, cost, stop, pnlPct, peak:{pct,now}, w, ok2 兩大條件過不過, why2 沒過的原因, etf, us, amt, down, cyc }
// kin：做同一種生意的（題材），[{ name, ids }]，和族群一起算進「同一族群不超過」
export function health({ rows, capital = 0, rules = {}, light = {}, like = null, crash = null, kin = [] }) {
  const R = { ...RULES, ...rules }, total = rows.reduce((s, r) => s + r.value, 0), base = Math.max(capital, total), list = [], add = (k, name, bad, ok, lv, why, todo, items) => list.push({ k, ...(items?.length ? { items } : {}), name: ok === false ? bad : name, ok, lv: ok === false ? lv : null, why, todo: ok === false ? todo : '' }), ask = capital > 0 ? add : (k, name) => list.push({ k, name, ok: null, lv: null, why: '填了總資金才算得出來。', todo: '' }); // name：通過時的標題，bad：沒通過時的標題
  if (!rows.length) return { list, total, base, expo: 0, groups: [], open: 0 };
  const sec = usCheck(rows); if (sec) list.push(sec);
  const pct = v => base ? v / base * 100 : 0, by = {}; for (const r of rows) by[r.group || '其他'] = (by[r.group || '其他'] || 0) + r.value; const groups = Object.entries(by).map(([name, v]) => ({ name, value: v, pct: pct(v), of: total ? v / total * 100 : 0 })).sort((a, b) => b.value - a.value), expo = pct(total);
  const unpriced = rows.filter(r => !quoted(r)), hit = rows.filter(r => quoted(r) && r.stop > 0 && r.price <= r.stop), none = rows.filter(r => !(r.stop > 0) && !r.etf), big = rows.filter(r => pct(r.value) > (r.etf ? 60 : R.one) + 0.5), grp = groups.filter(g => g.name !== 'ETF' && g.pct > R.group + 0.5).map(g => ({ ...g, ids: rows.filter(r => (r.group || '其他') === g.name).map(r => r.id) })), flag = rows.filter(r => limits(r.w)), soft = rows.filter(r => !flag.includes(r) && /near|notice|tv/.test(r.w || ''));
  for (const k of kin) { const l = rows.filter(r => k.ids.includes(r.id)), p = pct(l.reduce((s, r) => s + r.value, 0)); if (l.length > 1 && p > R.group + 0.5 && !grp.some(g => l.every(r => g.ids.includes(r.id)))) grp.push({ name: k.name, pct: p, ids: k.ids, by: names(l) }); } // 官方分在不同產業、其實做同一種生意的
  const open = unpriced.length ? null : rows.reduce((s, r) => s + Math.max(0, r.value - r.value / r.price * (r.stop > 0 ? r.stop : r.price * (1 - R.stop / 100))), 0), back = rows.filter(r => r.peak && r.peak.pct >= 20 && (r.peak.pct - r.peak.now) / r.peak.pct * 100 > R.back), poor = rows.filter(r => r.ok2 === false), thin = rows.filter(r => !r.us && r.amt != null && r.amt < 0.3), fat = rows.filter(r => !r.us && !thin.includes(r) && r.amt > 0 && r.value > r.amt * 1e7), down = rows.filter(r => r.down > 0 && r.pnlPct < 0), cyc = rows.filter(r => r.cyc), wild = cyc.filter(r => none.includes(r)), deep = rows.filter(r => quoted(r) && !hit.includes(r) && r.pnlPct <= -15);
  // 查不到資料的，沒發現問題也不能算通過，要寫成「待確認」
  const lost = (test, l) => { const m = test ? rows.filter(l) : []; return m.length ? m : null; }, sure = (k, name, bad, ok, lv, why, todo, items, m) => m ? list.push({ k, name: `${name}：待確認`, ok: null, lv: null, why: `${names(m)}查不到資料，還不能判斷。${m.length < rows.length ? '其他持股沒有這個問題。' : ''}`, todo: '' }) : add(k, name, bad, ok, lv, why, todo, items), noRow = r => !r.us && r.known === false;
  if (unpriced.length) add('quote', '', '持股缺少報價', false, 'serious', `${names(unpriced)}沒有可用的收盤價，市值暫以成本估算，無法判斷是否碰到停損。`, '請先核對報價和交易狀態。');
  add('hit', '有報價的持股未碰到停損', '持股碰到停損', !hit.length, 'critical', hit.length ? `${names(hit)}已經碰到你設的停損價。` : '有報價的持股都沒有碰到停損價。', '停損碰到就賣。交易受限時，請先確認能否成交。', hit.map(({ id, name }) => ({ id, name, reason: '碰到停損' })));
  const flagged = flag.map(({ id, name, w }) => ({ id, name, reason: limits(w) }));
  sure('flag', '沒有交易受限的股票', '持股有交易限制', !flag.length, 'critical', flag.length ? `${names(flagged.map(x => ({ name: `${x.name}（${x.reason}）` })))}，想賣可能賣不掉。` : soft.length ? `${names(soft)}有注意或接近處置的紀錄，先不要加碼。` : '都沒有處置或變更交易的紀錄。', '先看個股頁的交易限制，能減碼就先減碼。', flagged, lost(!flag.length, noRow));
  const trap = rows.filter(r => r.tr); sure('trap', '公司都沒有出過事', '有公司出過事', !trap.length, 'warning', trap.length ? `${trap.slice(0, 4).map(r => `${r.name}：${r.tr.split(' ').map(k => TRAP[k]?.[0]).filter(Boolean).join('、')}`).join('；')}${trap.length > 4 ? `；另外還有 ${trap.length - 4} 檔` : ''}。` : '最近一年沒有被罰、換經營權或董監持股不足的紀錄。', '到個股頁的「風險」看發生什麼事。公司不老實，財報好看也要打折，部位不要大。', null, lost(!trap.length, noRow));
  add('stop', '每檔都有停損價', `有 ${none.length} 檔還沒設停損價`, !none.length, 'serious', none.length ? `${names(none)}還沒有停損價。${wild.length ? `${wild.length < none.length ? `其中${names(wild)}` : wild.length > 1 ? '這幾檔都' : '它'}是景氣循環股，獲利最好的時候往往就是股價高點，更不能沒有停損。` : ''}` : '每檔股票都設好停損價了。', '寫下「跌到多少就賣」。寫不出來，代表還沒想好就買了。');
  sure('back', '獲利沒有大幅吐回', '獲利大幅吐回', !back.length, 'serious', back.length ? back.slice(0, 3).map(r => `${r.name}最多曾賺 ${n(r.peak.pct)}%，現在${r.peak.now >= 0 ? `剩 ${n(r.peak.now)}%` : `變成賠 ${n(-r.peak.now)}%`}`).join('；') + '。' : '沒有「抱上去又抱下來」的情形。', '用移動停利保住剩下的獲利，不要等它漲回最高點。', null, lost(!back.length, r => r.peak === null));
  ask('one', `單一個股不超過 ${n(R.one)}%`, `單一個股超過 ${n(R.one)}%`, !big.length, 'serious', big.length ? big.slice(0, 3).map(r => `${r.name}占 ${n(pct(r.value))}%`).join('、') + '。' : `最大的一檔占 ${n(Math.max(...rows.map(r => pct(r.value))))}%。`, '一檔出事就會傷到整體，分批降到上限以下。');
  ask('group', `同一族群不超過 ${n(R.group)}%`, `同一族群超過 ${n(R.group)}%`, !grp.length, 'serious', grp.length ? grp.map(g => `「${g.name}」${g.by ? `（${g.by}）` : ''}占 ${n(g.pct)}%`).join('、') + '。' : `最集中的是「${groups[0].name}」，占 ${n(groups[0].pct)}%。`, '同族群會一起跌，先減最弱的那一檔。');
  if (light.max != null) ask('level', `持股水位不超過燈號上限 ${light.max}%`, `持股水位超過燈號上限 ${light.max}%`, expo <= light.max + 5, 'serious', `目前持股占資金 ${n(expo)}%${rows.some(r => r.us) && rows.some(r => !r.us) ? `（台股 ${n(pct(rows.filter(r => !r.us).reduce((s, r) => s + r.value, 0)))}%、美股 ${n(pct(rows.filter(r => r.us).reduce((s, r) => s + r.value, 0)))}%，大跌時常一起跌，所以合起來算）` : ''}，${light.name}建議最多 ${light.max}%。`, '先把最弱、沒有獲利的股票減掉，讓現金變多。');
  if (open == null) add('all', '全部停損金額待確認', '', null, null, '持股缺少報價，無法估算全部跌到停損會賠多少。');
  else ask('all', `全部停損最多賠 ${n(R.all)}%`, `全部停損會賠超過 ${n(R.all)}%`, pct(open) <= R.all + 0.05, 'serious', `如果每一檔都跌到停損，會賠 ${n(open)} 元，占資金 ${n(pct(open), 1)}%。`, '減少股數，或把已經賺錢的股票停損價往上調。');
  if (crash != null) ask('crash', '大盤跌一成時撐得住', '大盤跌一成時會賠太多', Math.abs(pct(crash)) <= 10, 'warning', `估計會賠 ${n(Math.abs(crash))} 元，占資金 ${n(Math.abs(pct(crash)), 1)}%。`, '波動大的股票占太多，換一部分成波動小的，或保留現金。');
  if (like) add('like', '有真正分散', '看起來分散，走勢其實很像', !(like.avg > 0.6 || (rows.length >= 4 && like.eff < 2)), 'warning', `你有 ${rows.length} 檔，但走勢相似，分散效果約等於 ${n(like.eff, 1)} 檔${like.pair ? `；最像的是${like.pair}` : ''}。${like.top ? `整體的漲跌起伏有 ${n(like.top.part)}% 來自${like.top.name}，它只占這些股票的 ${n(like.top.w)}%。` : ''}`, '加買同類股票不會降低風險，要分散就選不同產業。');
  sure('ok2', '都通過兩大條件', `有 ${poor.length} 檔沒通過兩大條件`, !poor.length, 'warning', poor.length ? `${poor.slice(0, 4).map(r => `${r.name}：${r.why2 || '條件不符'}`).join('；')}${poor.length > 4 ? `；另外還有 ${poor.length - 4} 檔` : ''}。` : '沒有本益比過高、轉型或虧損的公司。', '這類股票跌起來沒有支撐，部位要更小、停損要更快。', null, lost(!poor.length, r => !r.us && !r.etf && r.ok2 === null));
  add('down', '沒有越跌越買', '越跌越買', !down.length, 'warning', down.length ? `${names(down)}在低於平均成本時又加碼，而且現在還在賠。` : '沒有往下攤平的情形。', '攤平會讓最弱的股票占最多錢。要加碼，等它漲過成本再說。');
  sure('thin', '隨時賣得掉', '有股票不容易賣掉', !thin.length && !fat.length, 'warning', thin.length || fat.length ? `${thin.length ? `${names(thin)}一天成交不到 3,000 萬，急著賣時可能要賣在很低的價格。` : ''}${fat.slice(0, 3).map(r => `你的${r.name}等於它一天成交的 ${n(r.value / r.amt / 1e6)}%，要分好幾天才賣得完。`).join('')}` : '每檔的成交量都夠，你的部位也沒有占太多。', '先分批減到自己能接受的張數。', null, lost(!thin.length && !fat.length, r => !r.us && r.amt === null));
  if (cyc.length && !wild.length) add('cyc', '循環股都有停損', '', true, null, `${names(cyc)}是景氣循環股，獲利最好的時候往往就是股價高點，停損要守住。`, ''); // 沒設停損的併在上面「還沒設停損價」一起講，不重複
  if (deep.length) add('deep', '沒有大賠的部位', '有大賠的部位', false, 'serious', deep.slice(0, 3).map(r => `${r.name}賠 ${n(-r.pnlPct)}%，要漲 ${n((1 / (1 + r.pnlPct / 100) - 1) * 100)}% 才回本`).join('；') + '。', '重新問自己：如果今天手上是現金，還會買它嗎？不會就該賣。');
  const o = { critical: 0, serious: 1, warning: 2 }; return { list: list.sort((a, b) => (a.ok === false ? o[a.lv] : 9) - (b.ok === false ? o[b.lv] : 9)), total, base, expo, groups, open, guess: none.length, openPct: open == null ? null : pct(open), pass: list.filter(x => x.ok).length };
}
