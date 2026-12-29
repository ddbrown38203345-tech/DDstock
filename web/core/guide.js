// 小精靈說的話：小K 講市場情緒，小盾講危險還是沒事，換頁時帶路。都是固定規則，只說已經發生的數字，不猜漲跌
// 回傳 { pose 表情, tag 標籤, tone 顏色, lines: [{ t 一句話, d 補充, to 連到哪, go 連結的字 }] }；畫面在 sprite.js
const n = (v, d = 0) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), pct = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n(Math.abs(v), 1)}%`;
const md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, few = (l, k = 3) => l.slice(0, k).join('、') + (l.length > k ? `等 ${l.length} 檔` : '');

// ── 小K：市場情緒。只看市場溫度（0 冷到 100 熱），分界和紅綠燈一樣是 35、50、65。燈號另外會因為跌破季線降級，所以兩邊可能差一級 ──
export const MOODS = [[65, 'hot', '偏熱'], [50, 'warm', '普通'], [35, 'cool', '偏冷'], [-1, 'cold', '很冷']];
// K 棒的高矮跟著指數漲跌：漲 1% 高 6%，最多差兩成
export const tall = chg => chg == null ? 1 : +Math.max(0.8, Math.min(1.16, 1 + chg * 0.06)).toFixed(2);
export function mood(m, today) {
  const L = m.light, score = L?.score; if (score == null) return null; const [, pose, name] = MOODS.find(x => score >= x[0]), day = m.asOf === today ? '今天' : `${md(m.asOf)} `, was = L.hist?.at(-6)?.[2], diff = was == null ? null : Math.round(score) - Math.round(was);
  const [up, dn] = m.updown || [], share = up == null || !(up + dn) ? null : up / (up + dn), chg = m.index?.chg ?? null, vix = m.indices?.find(x => x.k === 'VIX')?.c, lit = s => (m.signals || []).filter(g => g.side === s && g.on);
  const lines = [{ t: `${day}的市場情緒：${name}`, d: `市場溫度 ${n(score)} 分（0 冷、100 熱）${diff == null ? '' : diff ? `，比 5 個交易日前${diff > 0 ? '高' : '低'} ${Math.abs(diff)} 分` : '，和 5 個交易日前一樣'}。${share == null ? '' : `漲 ${n(up)} 檔、跌 ${n(dn)} 檔。`}`, to: 'i-TWII/why', go: '看原因' }];
  // 盤面上值得多說一句的，照重要的順序
  if (share != null && chg != null && chg >= 0.3 && share < 0.45) lines.push({ t: '指數漲，跌的股票卻比較多', d: `加權指數 ${pct(chg)}，上漲的只占 ${n(share * 100)}%，是少數大型股在撐。看指數不準，要看自己的股票。`, to: 'map', go: '看整個市場' });
  else if (share != null && chg != null && chg <= -0.3 && share > 0.55) lines.push({ t: '指數跌，漲的股票卻比較多', d: `加權指數 ${pct(chg)}，上漲的占 ${n(share * 100)}%，跌的多半是大型股。`, to: 'map', go: '看整個市場' });
  else if (share != null && share >= 0.75) lines.push({ t: '四檔裡有三檔以上在漲', d: '大家都在買的時候最容易追高。先寫好停損價，再決定要不要買。', to: 'risk', go: '算該買幾股' });
  else if (share != null && share <= 0.25) lines.push({ t: '四檔裡有三檔以上在跌', d: '先看自己的停損，不急著撿便宜。', to: 'hold', go: '看我的持股' });
  if (vix > 25) lines.push({ t: `國外也在緊張：VIX ${n(vix, 1)}`, d: 'VIX 超過 25，代表美股的人正在花錢避險，漲跌都會變大。', to: 'macro', go: '看總經風向' });
  const R = lit('risk'), B = lit('bull'); lines.push({ t: `亮著 ${R.length} 個下跌徵兆、${B.length} 個轉強徵兆`, d: [...R, ...B].length ? `${few([...R, ...B].map(g => g.name)).replace(/等 (\d+) 檔$/, '等 $1 個')}。` : '兩邊都沒有亮，現在沒有特別的訊號。', to: 'i-TWII/why', go: '看每一個' });
  return { pose, tag: '', score: Math.round(score), up: chg == null ? null : chg >= 0, tall: tall(chg), lines };
}
// 開盤中：溫度要等收盤才算，先說指數和持股現在的樣子
export const moodNow = (word, chg) => chg == null ? null : { pose: chg >= 0 ? 'warm' : 'cool', up: chg >= 0, tall: tall(chg), line: { t: `現在加權指數 ${pct(chg)}`, d: `這是${word}。市場溫度和燈號要等收盤才會重算。`, to: 'live', go: '看盤中' } };

// ── 小盾：危險、小心，還是目前沒事 ──
const LEVEL = { stop: ['危險', 'critical'], care: ['小心', 'serious'], ok: ['目前沒事', 'good'] }, make = (pose, lines, tag) => ({ pose, tag: tag || LEVEL[pose][0], tone: LEVEL[pose][1], lines });
const room = L => L ? [{ t: `${L.name}：股票最多放資金的 ${L.max}%`, d: `${L.act}。`, to: 'i-TWII/why', go: '為什麼' }] : [];
// list：健檢沒通過的（health 的 list，ok === false）；n：幾檔持股；cap：總資金；busy：每一檔的 K 線還沒讀完
export function guard(list, { count = 0, cap = null, light = null, busy = false } = {}) {
  if (!count) return make(light?.level === 0 ? 'stop' : light?.level === 1 ? 'care' : 'ok', [{ t: light?.level === 0 ? '紅燈，現在先不要新買進' : light?.level === 1 ? '橘燈，要買也只買一點點' : '記一檔持股，我就能幫你盯停損', d: '把持股記進來，每次打開都會檢查有沒有碰到停損、有沒有買太多。只做紀錄，不會下單。', to: 'hold', go: '記持股' }, ...room(light)], light?.level <= 1 ? null : '帶路');
  const at = lv => list.filter(x => x.lv === lv), bad = at('critical'), mid = at('serious'), low = at('warning'), line = x => ({ t: x.name, d: x.items?.length ? `${few([...new Set(x.items.map(i => i.name))])}。${x.todo || ''}` : x.todo || x.why, to: x.items?.length === 1 ? `${/^\d/.test(x.items[0].id) ? 's-' : 's-us-'}${x.items[0].id}/${x.k === 'hit' ? 'my' : 'risk'}` : 'hold', go: '去處理' });
  if (bad.length) return make('stop', [...bad, ...mid].slice(0, 5).map(line));
  if (mid.length) return make('care', [...mid, ...low].slice(0, 5).map(line));
  if (!cap) return make('care', [{ t: '還差總資金，我才算得出有沒有買太多', d: '總資金是股票加現金，填一次就好。', to: 'hold', go: '去填' }, ...low.map(line)], '還差一步');
  if (low.length) return make('ok', [{ t: `沒有急事，有 ${low.length} 件可以留意`, d: `${low.slice(0, 3).map(x => x.name).join('、')}。`, to: 'hold', go: '看持股健檢' }, ...room(light)], '留意');
  return make('ok', [{ t: busy ? '目前沒有碰到急事' : '你的持股都沒有違反風控規則', d: busy ? '正在檢查每一檔的走勢…' : '這不代表不會跌，照計畫走就好，不用每天買賣。', to: 'hold', go: '看持股健檢' }, ...room(light)]);
}
// 個股：站在結論旁邊的表情，點一下多說一句。held：stance 的結果（有買的人）；act：給還沒買的人的燈號；shut：處置、停牌這類嚴重的警示
export function stand({ held = null, act = '', shut = false, fail = false } = {}) {
  if (held) return held.k === 'out' ? ['stop', '碰到停損就賣，不要攤平，也不要把停損往下改'] : held.k === 'cut' || held.k === 'unknown' ? ['care', '先把風險降下來，再想會不會漲回去'] : shut ? ['care', '這檔有交易限制，先看能不能順利賣出'] : ['ok', '照計畫抱著就好，到了停損或目標再動'];
  if (shut || act === 'avoid') return ['stop', shut ? '這檔有嚴重的警示，先看完再說' : '往下掉的刀子不要接，等它自己站穩'];
  if (act === 'hot') return ['care', '漲太急了，追進去的人常常買在最高點']; if (fail) return ['care', '條件還沒過，再等等']; return act === 'buy' ? ['ok', '要買也先寫好停損價，而且分批買'] : ['care', act === 'hold' ? '離月線太遠，等它回來一點' : '看不懂的時候，不買也是一種選擇'];
}
// 盤中看盤：rows 是台股持股 [{ name, p 現價, stop }]；near 差多少 % 以內算快到了
export function liveGuard(rows, near = 2) {
  const R = rows.filter(r => r.p > 0); if (!R.length) return null; const hit = R.filter(r => r.stop > 0 && r.p <= r.stop), close = R.filter(r => r.stop > 0 && r.p > r.stop && (1 - r.stop / r.p) * 100 <= near), none = R.filter(r => !(r.stop > 0)), names = l => few(l.map(r => r.name));
  const no = none.length ? [{ t: `${none.length} 檔還沒設停損`, d: `${names(none)}。沒有停損價，我就沒辦法幫你盯。`, to: 'hold', go: '去設停損' }] : [];
  if (hit.length) return make('stop', [{ t: `${hit.length} 檔低於停損價`, d: `${names(hit)}。照計畫賣，不要攤平，也不要把停損往下改。` }, ...no]);
  if (close.length) return make('care', [{ t: `${close.length} 檔快碰到停損`, d: `${close.slice(0, 3).map(r => `${r.name}再跌 ${n((1 - r.stop / r.p) * 100, 1)}%`).join('、')}就到。先想好要不要賣。` }, ...no]);
  if (none.length) return make('care', no); return make('ok', [{ t: '有設停損的都還沒碰到', d: '開盤後和收盤前各看一次就夠了，不用一直盯著。' }]);
}

// ── 第一次打開某一頁時帶路：看完按 ✕ 就不再出現。個股、試算、績效不放：一打開就要看到結論或開始填 ──
export const TIPS = {
  watch: ['k', '把想看的股票加進來', '按「K 線牆」一次看完全部的圖；到了你要的價位想被叫，用「提醒」。'],
  live: ['d', '這一頁看今天的價格和離停損多遠', '不用金鑰也能看，報價慢約 20 分鐘。開盤後和收盤前各看一次就夠了。'],
  i: ['k', '先看上面的燈號，再看圖', '「燈號原因」把每一個徵兆攤開來講，連歷史上準不準都寫在旁邊。'],
  flow: ['k', '這一頁看錢往哪些族群跑', '點欄位名稱可以換排序。漲很多的族群不等於現在該買，先看它熱不熱。'],
  map: ['k', '格子越大，成交的錢越多', '顏色看漲跌。整片都同一個顏色，代表大家一起動，不是哪一檔特別好。'],
  inst: ['k', '外資、投信買了什麼，全部列在這裡', '法人買超不保證會漲。先看占成交量多少，再看是不是連續買。'],
  crowd: ['k', '股票往大戶那邊集中，還是散到散戶手上', '用四種官方數字一起看，不只看一個。大戶也會買錯，停損還是要設。'],
  pick: ['d', '選出來的是候選，不是買進名單', '每一檔點進去，先看停損在哪、會賠多少，再決定要不要買。'],
  plan: ['d', '規則先寫好，跌的時候才不會慌', '這幾個數字改了，持股健檢會照新的數字檢查。'],
  log: ['d', '每一筆買賣都記在這裡', '記得越完整，績效和風控算得越準。'],
  buy: ['k', '同一筆錢，換不同買法重做一次', '先看長條誰比較長，再看「途中最多賠」你受不受得了。'],
  learn: ['k', '每種策略都用歷史重做過一次', '勝率高不一定賺錢，要一起看平均賺多少、賠多少。'],
  draw: ['k', '六個步驟看懂趨勢', '照順序往下看，下面有練習：先自己判斷，再看照規則的答案。'],
  quiz: ['k', '用過去的 K 線練習，不會賠錢', '重點不是猜對幾次，是有沒有照停損走。'],
  paper: ['d', '用假錢練習，行情是真的', '先在這裡照規則做一個月，再用真的錢。'],
  trap: ['d', '買之前先來這裡查', '上面會先說你的持股和自選有沒有在名單上。可疑的網站也能貼進來查。'],
  macro: ['k', '利率、美元、VIX 對台股的影響', '這裡只說過去同樣的情形發生過什麼，不預測接下來。'],
  us: ['k', '美股收盤是台灣的清晨', '台股早上開盤前先看費半和台積電 ADR，知道昨晚發生什麼事。'],
  news: ['k', '看到新聞，先想股價是不是已經反映了', '也可以只看你的自選和持股。'],
  cal: ['k', '接下來哪天會有事', '除權息、法說會、股東會、休市都在這裡，也可以只看你自己的股票。'],
  vs: ['k', '兩檔以上放在一起比', '看誰比較便宜、誰在賺錢、誰震得比較大。同一個產業的放在一起比才準。'],
};
