// 策略教室：沒有穩賺不賠，把常見做法用歷史重做一次給你看
import { $, esc, load, n, pc, go, press, onDay } from '../util.js';
import { RULE } from '../core/strategy.js';
import { subnav, easyNote } from './parts.js';
import { cutText, gradeTag, winBar, sign } from './lab.js';

const WAYS = {
  etf: ['0050 一直抱著', '買了就不賣。賺最多，但跌的時候要抱得住。'], etfl: ['0050 照本站的燈號', '紅燈只留 10%、橘燈 30%、黃燈 55%、綠燈 80%。賺得少一些，跌得最淺。'], etfy: ['0050 站上年線才抱', '跌破 240 日平均價就先賣，站回去再買。'],
  calm: ['波動最小的 20 檔', '在季線上的股票裡，挑近半年波動最小的 20 檔平均放，每月換一次。'], calmhi: ['又穩又接近新高的 20 檔', '先留下波動比較小的一半，再挑最接近一年高點的 20 檔，每月換一次。'], mom: ['近半年漲最多的 20 檔', '只追最強的股票，每月換一次。'],
};
const POOR = new Set(['none', 'bad']), ORDER = ['good', 'small', 'none', 'bad'], HEAD = { good: '比隨便買好一些', small: '優勢很小，扣掉失誤可能就沒了', none: '和隨便買差不多', bad: '長期比隨便買還差' };
const bar = (v, max, c) => `<div class="bar" style="margin-top:4px"><i style="width:${Math.min(100, Math.abs(v) / max * 100)}%;background:${c}"></i></div>`;

// 四個重點都從成績單算出來，數字會跟著資料變
function facts(L) {
  const R = L.rules, etf = L.ways.find(w => w.id === 'etf'), hi = [...R].sort((a, b) => b.win - a.win)[0], up = R.filter(r => r.grade === 'good').sort((a, b) => a.win - b.win)[0], beat = etf ? R.filter(r => r.port.cagr[0] > etf.cagr).length : null, cut = R.filter(r => r.none.p5 < r.p5 - 3).sort((a, b) => b.n - a.n)[0], lamp = R.map(r => r.port.mdd - r.light.mdd).filter(v => v < 0), out = [];
  out.push([`勝率 ${hi.win}%`, hi.port.cagr[0] < 0 ? '還是賠錢' : '賺得不多', `贏最多次的是「${RULE[hi.id].name}」，但每次只賺一點、輸的時候賠比較多。照做 ${years(L)}，平均每年 ${pc(hi.port.cagr[0], 0)}。`]);
  if (up) out.push([`勝率 ${up.win}%`, '反而比較好', `「${RULE[up.id].name}」100 次裡有 ${100 - up.win} 次是小賠，靠少數幾次大賺（平均 ${pc(up.up, 0)}）補回來。輸的時候一定要照規則賣。`]);
  if (beat != null) out.push([beat ? `${beat} 種` : '0 種', `贏過 0050`, `${R.length} 種策略同時抱 ${L.hold} 檔，${beat ? `只有 ${beat} 種` : '沒有一種'}贏過一直抱著 0050（平均每年 ${pc(etf.cagr, 0)}）。`]);
  if (cut) out.push([`${n(cut.none.p5, 0)}% → ${n(cut.p5, 0)}%`, '停損的用處', `以「${RULE[cut.id].name}」為例，最慘的那 5% 至少賠這麼多。停損不會讓你賺更多，但不會一次受重傷。`]);
  return out;
}
const years = L => `${Math.round((Date.parse(L.asOf) - Date.parse(L.from)) / 864e5 / 365.25)} 年`;

export default async function (box, _, sub) {
  const [L, m, S] = await Promise.all([load('lab'), load('market'), load('stocks')]), by = Object.fromEntries(S.rows.map(r => [r.id, r])), Y = years(L), F = facts(L), best = L.ways.filter(w => w.now), W = L.rules.filter(r => RULE[r.id].web), st = { l: 0, k: 'once' };
  const card = r => { const d = RULE[r.id]; return `<a class="card tile rule" href="#r-${r.id}"><div class="row between"><h3>${esc(d.name)}</h3>${gradeTag(r.grade)}</div><p>${esc(d.one)}</p>${winBar(r)}<div class="row between"><small>平均每次 ${sign(r.avg)}</small><small>${r.now.length ? `<b class="good">${onDay(L.asOf)}有 ${r.now.length} 檔</b>` : `${onDay(L.asOf)}沒有訊號`}</small></div></a>`; };
  box.innerHTML = `${subnav('learn', 'learn')}<h1>策略教室</h1><p class="lead">先說結論：<b>沒有穩賺不賠的 K 線策略</b>。這裡把書上和網路上最常教的 ${L.rules.length} 種方法，用 ${n(L.n)} 檔股票、${Y}的歷史一筆一筆重做，贏多少、賠多少都寫出來。</p>
  <h2>重做一次之後，最重要的四件事</h2><div class="facts">${F.map(([a, b, c]) => `<section class="card"><small>${esc(a)}</small><h3>${esc(b)}</h3><p>${esc(c)}</p></section>`).join('')}</div>
  <h2>最接近「不容易賠」的做法：抱得夠久</h2><div class="card"><div class="row" style="gap:8px"><span class="seg" id="lk" role="group" aria-label="買法"><button data-k="once" aria-pressed="true">買一次抱著</button><button data-k="dca" aria-pressed="false">每月定額</button></span><span class="seg" id="ll" role="group" aria-label="標的">${L.long.map((x, i) => `<button data-l="${i}" aria-pressed="${!i}">${esc(x.name)}</button>`).join('')}</span></div><div id="lo"></div></div>
  <h2>六種做法，${Y}下來差多少</h2><div class="card scroll"><table class="ways"><thead><tr><th>做法</th><th>平均每年</th><th>中途最深跌</th><th>最差的一年</th></tr></thead><tbody>${L.ways.map(w => `<tr><td><b>${WAYS[w.id][0]}</b><br><small>${WAYS[w.id][1]}</small></td><td class="num" data-h="平均每年">${sign(w.cagr)}${bar(w.cagr, 25, 'var(--blue)')}</td><td class="num" data-h="中途最深跌"><b>${pc(w.mdd)}</b>${bar(w.mdd, 60, 'var(--orange)')}</td><td class="num" data-h="最差的一年">${pc(w.bad[1])} <small>${w.bad[0]} 年</small></td></tr>`).join('')}</tbody></table></div><small>已扣手續費和交易稅，股息算進報酬。這段期間台股是大多頭，以後不一定這麼好。想賺多，就要忍受中途跌得深；想睡得好，就用燈號控制水位。</small>
  ${best.length ? `<details class="card" style="margin-top:12px"><summary>照這些做法，現在會是哪 20 檔</summary>${best.map(w => `<h3 style="margin-top:12px">${WAYS[w.id][0]}</h3><div class="chips" style="margin-top:8px">${w.now.map(id => by[id] ? `<a class="btn" href="${go(id)}">${esc(by[id].name)}</a>` : '').join('')}</div>`).join('')}<p class="mute" style="margin-top:12px">這是規則挑出來的，沒有看本益比和獲利。買之前還是要看兩大條件。</p></details>` : ''}
  <h2>${L.rules.length} 種 K 線策略</h2><p class="mute">點進去看怎麼用、真實例子、什麼時候會失效，還有剛出現訊號的股票。${m.light.level < 2 ? `<b class="serious">現在是${esc(m.light.name)}，股票最多放 ${m.light.max}%，訊號出現也要買得比平常少。</b>` : ''}</p>
  <div class="chips" id="lw" style="margin-top:12px" role="group" aria-label="看哪一種">${[['', `全部 ${L.rules.length} 種`], ['web', `網路很紅的 ${W.length} 種`]].map(([k, t]) => `<button data-w="${k}" aria-pressed="${k === (sub === 'web' ? 'web' : '')}">${t}</button>`).join('')}</div><div id="lr"></div>
  <h2>怎麼用才安全</h2><div class="card"><ol class="steps"><li><b>先看<a href="#home">大盤燈號</a>。</b>紅燈和橘燈時，大部分的突破都是假的。</li><li><b>只挑一種策略，固定用。</b>每次換方法，等於沒有方法。</li><li><b>用<a href="#risk">風控工具</a>算能買幾股。</b>一筆最多賠總資金的 1%，連輸十次也還有九成本錢。</li><li><b>買的當天就把停損價寫進個股頁的計畫。</b>跌到就賣，不攤平。沒空看盤，可以用券商 App 的「智慧單」（觸價單、停損單）先設好。</li><li><b>寫進<a href="#plan">筆記</a>。</b>做滿 20 次再看成績，不要因為一兩次輸贏就改。</li></ol><p style="margin-top:12px"><a class="btn" href="#quiz">先用過去的 K 線練習</a> <a class="btn" href="#paper">用假錢照真行情練習</a></p></div>
  <details class="card" style="margin-top:12px"><summary>停損要碰到就賣，還是等收盤？</summary><p style="margin-top:10px">${cutText(L)}所以本站一律用「碰到就賣」。</p></details>
  <details class="card pro" style="margin-top:12px"><summary>這些數字怎麼算的、有什麼限制</summary><ul class="brief"><li>期間 ${esc(L.from)} 到 ${esc(L.asOf)}，只用還原權息後的日線。收盤出現訊號，隔天開盤買賣；漲停買不到就放棄，跌停賣不掉就等。</li><li>每天成交 3,000 萬元以上的股票才算。已扣買進 0.1425%、賣出 0.4425% 的手續費和證交稅。</li><li>停損用個股頁同一套：2.5 倍平常震幅，最近 4%、最遠 12%。</li><li>「和隨便買比」是同一天隨機買別檔股票、抱一樣久。差距夠大、每個月看都差不多、前後兩段時間都成立，才會說有優勢。</li><li>已經下市的股票不在裡面，所以真實結果會比這裡差一些。</li><li>每種策略的參數都用最多人教的數字，沒有挑過去成績最好的。過去有效，不代表以後有效。</li></ul></details>${easyNote(`和隨便買差不多、或還比較差的 ${L.rules.filter(r => POOR.has(r.grade)).length} 種策略，和算法說明`)}`;
  const long = () => { const x = L.long[st.l], v = x[st.k]; $('#lo', box).innerHTML = `<table class="fit longt" style="margin-top:12px"><thead><tr><th>${st.k === 'dca' ? '連續扣' : '抱'}多久</th><th>賺錢的機會</th><th>最差</th><th>一般情況</th></tr></thead><tbody>${v.map(([y, p, lo, mid]) => `<tr><td>${y} 年</td><td><b class="num">${p >= 99.95 ? '每次都賺' : n(p, p > 99 ? 1 : 0) + '%'}</b>${bar(p, 100, 'var(--blue)')}</td><td class="num ${lo < 0 ? 'dn' : 'up'}">${pc(lo, 0)}</td><td class="num">${pc(mid, 0)}</td></tr>`).join('')}</tbody></table><small>從 ${esc(x.from.slice(0, 4))} 年起，任何一天${st.k === 'dca' ? '開始每月買固定金額' : '買進'}都算一次。${x.name === '0050' ? '含股息，但只有近十年的大多頭，太樂觀。' : '不含股息，實際會再好一些。'}過去沒賠過，不代表以後不會。</small>`; };
  // 策略清單：全部，或只看網路上很紅的那幾種
  const list = web => { $('#lr', box).innerHTML = ORDER.map(g => { const v = (web ? W : L.rules).filter(r => r.grade === g); return v.length ? `<div${POOR.has(g) && !web ? ' class="pro"' : ''}><h3 class="gh">${HEAD[g]}</h3><div class="rulesg">${v.map(card).join('')}</div></div>` : ''; }).join(''); };
  list(sub === 'web'); $('#lw', box).onclick = e => { const b = e.target.closest('button'); if (b) { press(b.parentNode, b); list(!!b.dataset.w); } }; if (sub === 'web') requestAnimationFrame(() => $('#lw', box)?.scrollIntoView({ block: 'start' }));
  long(); $('#lk', box).onclick = e => { const b = e.target.closest('button'); if (b) { st.k = b.dataset.k; press(b.parentNode, b); long(); } }; $('#ll', box).onclick = e => { const b = e.target.closest('button'); if (b) { st.l = +b.dataset.l; press(b.parentNode, b); long(); } };
}
