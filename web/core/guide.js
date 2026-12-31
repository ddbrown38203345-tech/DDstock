// 小精靈說的話：小K 講市場情緒，小盾講危險還是沒事，換頁時帶路。都是固定規則，只說已經發生的數字，不猜漲跌
// 回傳 { pose 表情, tag 標籤, tone 顏色, lines: [{ t 一句話, d 補充, to 連到哪, go 連結的字 }] }；畫面在 sprite.js
import { addDays, wd } from './dates.js';

// 「關於」的固定排程和小K 的時鐘共用。盤中快照、官方一公布就補跑的時間不固定，不算在內。
export const TIMES = { early: '06:47', news: ['09:37', '12:37'], close: '17:43', margin: '21:23', weekend: ['13:17', '20:17'] };
export function nextUpdate(day, hm, rest = false) {
  const { early, news, close, margin, weekend } = TIMES;
  for (const d of [day, addDays(day, 1)]) {
    const w = wd(d), times = [
      ...(w ? [[early, w === 1 ? '新聞與公告' : '官方收盤']] : []),
      ...([0, 6].includes(w) ? weekend : news).map(t => [t, '新聞']),
      ...(!w || w === 6 || rest ? [] : [[close, '收盤與法人'], [margin, '融資融券']]),
    ];
    for (const [t, what] of times) if (d > day || t > hm) return {
      t: `${md(d)} 約 ${t} 更新${what}`,
      d: '這是台灣時間的下次固定排程，可能延後，盤中報價另計。', to: 'about/data', go: '看時間表',
    };
  }
}
export const daily = (rows, day) => rows[Date.parse(day) / 864e5 % rows.length];
const closed = (day, g) => [0, 6].includes(wd(day)) || day > g.asOf && day < g.nextOpen || !!g.rest?.has(day);
export function scene(day, hm, g) {
  if (closed(day, g)) return 'sleep';
  if (hm < '09:00') return 'stretch';
  if (g.asOf === day && Math.abs(g.chg) >= 2) return g.chg > 0 ? 'wipe' : 'rain';
  return hm < '13:30' ? 'lens' : 'tea';
}

const n = (v, d = 0) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), pct = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n(Math.abs(v), 1)}%`;
const md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, few = (l, k = 3) => l.slice(0, k).join('、') + (l.length > k ? `等 ${l.length} 檔` : '');

// ── 小K：市場情緒。只看市場溫度（0 冷到 100 熱），分界和紅綠燈一樣是 35、50、65。燈號另外會因為跌破季線降級，所以兩邊可能差一級 ──
export const MOODS = [[65, 'hot', '偏熱'], [50, 'warm', '普通'], [35, 'cool', '偏冷'], [-1, 'cold', '很冷']];
// K 棒的高矮跟著指數漲跌：漲 1% 高 6%，最多差兩成
export const tall = chg => chg == null ? 1 : +Math.max(0.8, Math.min(1.16, 1 + chg * 0.06)).toFixed(2);
export function mood(m, today, rest) {
  const L = m.light, score = L?.score; if (score == null) return null; const [, pose, name] = MOODS.find(x => score >= x[0]), day = m.asOf === today ? '今天' : `${md(m.asOf)} `, was = L.hist?.at(-6)?.[2], diff = was == null ? null : Math.round(score) - Math.round(was);
  const [up, dn] = m.updown || [], share = up == null || !(up + dn) ? null : up / (up + dn), chg = m.index?.chg ?? null, vix = m.indices?.find(x => x.k === 'VIX')?.c, lit = s => (m.signals || []).filter(g => g.side === s && g.on);
  const lines = [{ t: `${day}的市場情緒：${name}`, short: '市場情緒' + name, day: m.asOf, d: `市場溫度 ${n(score)} 分（0 冷、100 熱）${diff == null ? '' : diff ? `，比 5 個交易日前${diff > 0 ? '高' : '低'} ${Math.abs(diff)} 分` : '，和 5 個交易日前一樣'}。${share == null ? '' : `漲 ${n(up)} 檔、跌 ${n(dn)} 檔。`}`, to: 'i-TWII/why', go: '看原因' }];
  // 盤面上值得多說一句的，照重要的順序
  if (share != null && chg != null && chg >= 0.3 && share < 0.45) lines.push({ t: '指數漲，跌的股票卻比較多', d: `加權指數 ${pct(chg)}，上漲的只占 ${n(share * 100)}%，是少數大型股在撐。看指數不準，要看自己的股票。`, to: 'map', go: '看整個市場' });
  else if (share != null && chg != null && chg <= -0.3 && share > 0.55) lines.push({ t: '指數跌，漲的股票卻比較多', d: `加權指數 ${pct(chg)}，上漲的占 ${n(share * 100)}%，跌的多半是大型股。`, to: 'map', go: '看整個市場' });
  else if (share != null && share >= 0.75) lines.push({ t: '四檔裡有三檔以上在漲', d: '大家都在買的時候最容易追高。先寫好停損價，再決定要不要買。', to: 'risk', go: '算該買幾股' });
  else if (share != null && share <= 0.25) lines.push({ t: '四檔裡有三檔以上在跌', d: '先看自己的停損，不急著撿便宜。', to: 'hold', go: '看我的持股' });
  if (vix > 25) lines.push({ t: `國外也在緊張：VIX ${n(vix, 1)}`, d: 'VIX 超過 25，代表市場預期美股波動偏大。', to: 'macro', go: '看總經風向' });
  const R = lit('risk'), B = lit('bull'); lines.push({ t: `亮著 ${R.length} 個下跌徵兆、${B.length} 個轉強徵兆`, d: [...R, ...B].length ? `${few([...R, ...B].map(g => g.name)).replace(/等 (\d+) 檔$/, '等 $1 個')}。` : '兩邊都沒有亮，現在沒有特別的訊號。', to: 'i-TWII/why', go: '看每一個' });
  return { pose, demo: m.demo, asOf: m.asOf, nextOpen: m.nextOpen, rest, chg, score: Math.round(score), up: chg ? chg > 0 : null, tall: tall(chg), lines };
}
// 開盤中：溫度要等收盤才算，先說指數和持股現在的樣子
export const moodNow = (word, chg, asOf, today, hm) => !Number.isFinite(chg) ? null : { pose: chg >= 0 ? 'warm' : 'cool', asOf, chg, up: chg ? chg > 0 : null, tall: tall(chg), line: {
  t: `${asOf && asOf !== today ? md(asOf) + '加權指數' : asOf && /慢約/.test(word) ? '延遲加權指數' : hm ? hm + ' 加權' : '現在加權指數'} ${pct(chg)}`,
  d: `${word}。市場溫度和燈號要等收盤才會重算。`, to: 'live', go: '看盤中',
} };

// ── 小盾：危險、小心，還是目前沒事 ──
const LEVEL = { stop: ['危險', 'critical'], care: ['小心', 'serious'], ok: ['目前沒事', 'good'] }, make = (pose, lines, tag) => ({ pose, tag: tag || LEVEL[pose][0], tone: LEVEL[pose][1], lines });
const room = L => L ? [{ t: `${L.name}：股票最多放資金的 ${L.max}%`, d: `${L.act}。`, to: 'i-TWII/why', go: '為什麼' }] : [];
// list：健檢沒通過的（health 的 list，ok === false）；n：幾檔持股；cap：總資金；busy：每一檔的 K 線還沒讀完
function summary(list, { count = 0, cap = null, light = null, busy = false } = {}) {
  if (!count) return make(light?.level === 0 ? 'stop' : light?.level === 1 ? 'care' : 'ok', [{ t: light?.level === 0 ? '紅燈，現在先不要新買進' : light?.level === 1 ? '橘燈，要買也只買一點點' : '記一檔持股，我就能幫你盯停損', d: '把持股記進來，每次打開都會檢查有沒有碰到停損、有沒有買太多。只做紀錄，不會下單。', to: 'hold', go: '記持股' }, ...room(light)], light?.level <= 1 ? null : '帶路');
  const at = lv => list.filter(x => x.lv === lv), bad = at('critical'), mid = at('serious'), low = at('warning'), line = x => ({ t: x.name, d: x.items?.length ? `${few([...new Set(x.items.map(i => i.name))])}。${x.todo || ''}` : x.todo || x.why, to: x.items?.length === 1 ? `${/^\d/.test(x.items[0].id) ? 's-' : 's-us-'}${x.items[0].id}/${x.k === 'hit' ? 'my' : 'risk'}` : 'hold', go: '去處理' });
  if (bad.length) {
    const lines = [...bad, ...mid].slice(0, 5).map(line);
    if (bad[0].k === 'flag' && bad[0].items?.length) lines[0].short = few(bad[0].items.map(x => x.name), 1) + '有交易限制';
    return make('stop', lines);
  }
  if (mid.length) return make('care', [...mid, ...low].slice(0, 5).map(line));
  if (!cap) return make('care', [{ t: '先填總資金才能算水位', d: '總資金是股票加現金，填一次就好。', to: 'hold', go: '去填' }, ...low.map(line)], '還差一步');
  if (low.length) return make('ok', [{ t: `沒有急事，有 ${low.length} 件可以留意`, d: `${low.slice(0, 3).map(x => x.name).join('、')}。`, to: 'hold', go: '看持股健檢' }, ...room(light)], '留意');
  return make('ok', [{ t: busy ? '還在檢查走勢' : '持股符合風控規則', d: busy ? '正在檢查每一檔的走勢…' : '這不代表不會跌，照計畫走就好，不用每天買賣。', to: 'hold', go: '看持股健檢' }, ...room(light)]);
}
// 個股：站在結論旁邊的表情，點一下多說一句。held：stance 的結果（有買的人）；act：給還沒買的人的燈號；shut：處置、停牌這類嚴重的警示
export function stand({ held = null, act = '', shut = false, fail = false } = {}) {
  if (held) return held.k === 'out' ? ['stop', '停損碰到就賣，別攤平'] : held.k === 'cut' || held.k === 'unknown' ? ['care', '先把風險降下來，再想會不會漲回去'] : shut ? ['care', '這檔有交易限制，先看能不能順利賣出'] : ['ok', '照計畫抱著就好，到了停損或目標再動'];
  if (shut || act === 'avoid') return ['stop', shut ? '這檔有嚴重的警示，先看完再說' : '往下掉的刀子不要接，等它自己站穩'];
  if (act === 'hot') return ['care', '漲太急了，追進去的人常常買在最高點']; if (fail) return ['care', '條件還沒過，再等等']; return act === 'buy' ? ['ok', '要買也先寫好停損價，而且分批買'] : ['care', act === 'hold' ? '離月線太遠，等它回來一點' : '看不懂的時候，不買也是一種選擇'];
}
// 健檢的 price 可能只是成本，盤中試撮則沒有 p，這些都不能算距離。未到看現價還能跌幾 %，跌破看低於停損價幾 %。
const valid = p => Number.isFinite(p) && p > 0;
function distances(rows, near) {
  return rows.flatMap(r => {
    const p = r.p ?? r.price, { stop } = r;
    if (r.known === false || r.row && !valid(r.row.c) || !valid(p) || !valid(stop)) return [];
    const gap = (p - stop) * 100 / Math.max(p, stop), hit = p <= stop, close = !hit && gap <= near + 1e-10;
    const diff = Math.abs(gap) < 0.1 ? '<0.1%' : n(Math.abs(gap), 1) + '%', name = r.name || r.id;
    const label = name + (p < stop ? `低於停損${diff}` : hit ? '碰到停損' : `再跌${diff}到停損`);
    const short = label.length <= 16 ? label : (r.id || name) + '距停損' + diff;
    return [{ gap, hit, close, label, short, name, diff, day: r.day || r.row?.asOf, at: Math.min(100, Math.max(0, Math.round(gap * 100) / 10)) }];
  }).sort((a, b) => a.gap - b.gap);
}
export function guard(list, { rows = [], ...opt } = {}) {
  const [meter = null] = distances(rows, 2), g = summary(list, opt);
  if (meter) meter.day ||= opt.asOf;
  if (meter?.hit || meter?.close && g.pose !== 'stop') {
    const pose = meter.hit ? 'stop' : 'care';
    if (pose !== g.pose) return { ...make(pose, [{ t: meter.label, d: '停損碰到就賣。', to: 'hold', go: '看持股健檢' }, ...g.lines]), meter };
  }
  return { ...g, meter };
}
// 盤中看盤：先處理已碰到的，其次是接近的。距離同樣是以有報價的持股為準。
export function liveGuard(rows, near = 2) {
  const R = rows.filter(r => valid(r.p)); if (!R.length) return null;
  const all = distances(R, near), hit = all.filter(x => x.hit), close = all.filter(x => x.close), none = R.filter(r => !valid(r.stop)), names = l => few(l.map(r => r.name));
  const no = none.length ? [{ t: `${none.length} 檔還沒設停損`, d: `${names(none)}。沒有停損價，我就沒辦法幫你盯。`, to: 'hold', go: '去設停損' }] : [];
  const say = (pose, lines) => ({ ...make(pose, lines), meter: all[0] || null });
  if (hit.length) return say('stop', [{ t: `${hit.length} 檔${hit.every(x => x.gap < 0) ? '低於' : '碰到'}停損價`, d: `${names(hit)}。停損碰到就賣，不要攤平。` }, ...no]);
  if (close.length) return say('care', [{ t: `${close.length} 檔快碰到停損`, d: `${close.slice(0, 3).map(r => `${r.name}再跌 ${r.diff}`).join('、')} 就到，停損碰到就賣。` }, ...no]);
  if (none.length) return say('care', no); return say('ok', [{ t: '有設停損的都還沒碰到', d: '開盤後和收盤前各看一次就夠了，不用一直盯著。' }]);
}

// ── 第一次打開某一頁時帶路：看完按 ✕ 就不再出現。個股、試算、績效不放：一打開就要看到結論或開始填 ──
export const TIPS = {
  watch: ['k', '加進自選一起看', '按「K 線牆」一次看完全部的圖；到了你要的價位想被叫，用「提醒」。'],
  live: ['d', '離停損還多遠？', '登入後報價慢約 20 分鐘，沒登入先看收盤價。'],
  i: ['k', '先看燈號再看圖', '「燈號原因」把每一個徵兆攤開來講，連歷史上準不準都寫在旁邊。'],
  flow: ['k', '錢往哪裡跑？', '點欄位名稱可以換排序。漲很多的族群不等於現在該買，先看它熱不熱。'],
  map: ['k', '格子大，成交金額多', '顏色看漲跌。整片都同一個顏色，代表大家一起動，不是哪一檔特別好。'],
  inst: ['k', '法人買了什麼？', '法人買超不保證會漲。先看占成交量多少，再看是不是連續買。'],
  crowd: ['k', '籌碼往誰手上跑？', '用四種官方數字一起看，不只看一個。大戶也會買錯，停損還是要設。'],
  pick: ['d', '入選只是候選', '每一檔點進去，先看停損在哪、會賠多少，再決定要不要買。'],
  plan: ['d', '先寫好風控規則', '這幾個數字改了，持股健檢會照新的數字檢查。'],
  log: ['d', '記下每筆買賣', '記得越完整，績效和風控算得越準。'],
  buy: ['k', '同一筆錢，比買法', '先看長條誰比較長，再看「途中最多賠」你受不受得了。'],
  learn: ['k', '用歷史檢驗策略', '勝率高不一定賺錢，要一起看平均賺多少、賠多少。'],
  draw: ['k', '六步看趨勢', '照順序往下看，下面有練習：先自己判斷，再看照規則的答案。'],
  quiz: ['k', '用舊圖練停損', '重點不是猜對幾次，是有沒有照停損走。'],
  paper: ['d', '用模擬金練習', '先試著依計畫控制每筆風險，不會真的下單。'],
  trap: ['d', '先查可疑網站', '上面會先說你的持股和自選有沒有在名單上。可疑的網站也能貼進來查。'],
  macro: ['k', '海外變化怎麼看？', '這裡只說過去同樣的情形發生過什麼，不預測接下來。'],
  us: ['k', '清晨看美股收盤', '台股早上開盤前先看費半和台積電 ADR，知道昨晚發生什麼事。'],
  news: ['k', '股價反映消息了嗎？', '也可以只看你的自選和持股。'],
  cal: ['k', '哪天有大事？', '除權息、法說會、股東會、休市都在這裡，也可以只看你自己的股票。'],
  vs: ['k', '同業並排比', '看誰比較便宜、誰在賺錢、誰震得比較大。同一個產業的放在一起比才準。'],
};
// 一打開就要看結論或開始填的頁，不自動跳出來，按標題旁邊的「?」才說。[誰說, [標題, 內容], …]
export const ASKS = {
  home: ['k', ['先看燈號', '燈號會說股票最多放資金的幾成。紅燈和橘燈時不要急著買。'], ['再看自己的股票', '「我的持股」會列出要處理的，先看有沒有碰到停損。'], ['最後才看盤面', '漲跌家數、法人和美股是背景，不是買進的理由。']],
  s: ['d', ['先看結論和停損', '總覽先放結論，再來是要記住的價位。先看會賠多少，再想買不買。'], ['短中長期分開看', '短期一到兩週、中期一到三個月、長期半年以上。照你打算抱多久，看那一段。'], ['便宜要看原因', '「現在貴不貴」是和這檔自己的過去比。便宜時先看獲利有沒有變差。']],
  hold: ['d', ['先看要處理的', '碰到或快碰到停損的先處理，賺錢的可以晚點看。'], ['沒停損的先補上', '點進個股，在「我的」寫停損價，碰到時網站才知道要提醒你。']],
  perf: ['d', ['先看賠多少', '平均賠比平均賺還多，代表停損太慢，賺的又太早賣。']],
  risk: ['d', ['先算賠多少', '填買進價和停損價，會算出最多買幾股，讓一筆停損只賠資金的一小部分。']],
};
// 這一頁要說的話，統一成 [誰說, [{ t, d }…]]。沒有就是 null
export const helpOf = k => Object.hasOwn(TIPS, k || '') ? [TIPS[k][0], [{ t: TIPS[k][1], d: TIPS[k][2] }]] : Object.hasOwn(ASKS, k || '') ? [ASKS[k][0], ASKS[k].slice(1).map(([t, d]) => ({ t, d }))] : null;
