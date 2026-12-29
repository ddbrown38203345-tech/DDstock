// 哪種買法最賺：同一筆錢換不同買法，用真的歷史重做很多次。字越少越好，主要看長條
import { $, esc, load, n, pc, go, press } from '../util.js';
import { subnav } from './parts.js';
import { sign } from './lab.js';

// 每種買法：[名稱, 一句話]。頭兩種是比較的基準；lo、hi 沒有人做得到，只拿來看「挑日子」差多少
const WAY = {
  once: ['一次買完', '第一天全部買進，之後不動'], split: ['分 12 個月買', '每個月買十二分之一'], ma: ['站上年線才抱', '跌破 240 日平均價就賣，站回去再買'],
  dca: ['每月固定買', '發薪水就買，不看漲跌'], half: ['平常買一半', '留一半，跌 20% 時全部買進'], stop: ['大跌就停扣', '跌 20% 先不買，漲回來再補'], lo: ['每月都買在最低點', '沒有人做得到'], hi: ['每月都買在最高點', '運氣最差的人'],
}, DIP = ['等大跌才買', '跌 20% 才買，平常抱現金'], LAMP = { once: ['照本站的燈號', '紅燈只放 10%，綠燈放到 80%'], dca: ['黃燈以上才買', '紅燈和橘燈先存著，轉黃燈再買'] };
const nameOf = (k, id) => id === 'dip' ? DIP : id === 'lamp' ? LAMP[k] : WAY[id];
// 原本在策略教室的六種做法
const WAYS = {
  etf: ['0050 一直抱著', '買了就不賣，跌的時候要抱得住。'], etfl: ['0050 照本站的燈號', '紅燈只留 10%、橘燈 30%、黃燈 55%、綠燈 80%。'], etfy: ['0050 站上年線才抱', '跌破 240 日平均價就先賣，站回去再買。'],
  calm: ['波動最小的 20 檔', '在季線上的股票裡挑，每月換一次。'], calmhi: ['又穩又接近新高的 20 檔', '波動小的一半裡挑最接近一年高點的，每月換一次。'], mom: ['近半年漲最多的 20 檔', '只追最強的股票，每月換一次。'],
};
const bar = (v, max, c) => `<div class="bar" style="margin-top:4px"><i style="width:${Math.min(100, Math.abs(v) / max * 100)}%;background:${c}"></i></div>`, gap = v => n(Math.abs(v), 1), sort = l => [...l].sort((a, b) => b.mid - a.mid), real = l => sort(l.filter(x => x.top != null));

// 一句話的結論。算出來是什麼就寫什麼：每月固定買沒有贏的時候，也直接說輸多少
function verdict(x, k) {
  const L = real(x[k]), [a, b] = L, base = x[k][0], me = nameOf(k, base.id)[0];
  if (a === base) return `<b>「${me}」賺最多。</b>第二名「${nameOf(k, b.id)[0]}」${a.mid - b.mid < 0.1 ? '幾乎一樣多' : `一年少 ${gap(a.mid - b.mid)} 個百分點`}，${x.n} 次裡${b.beat ? `有 ${b.beat}% 反過來贏` : '一次都沒贏'}。`;
  return `<b>「${nameOf(k, a.id)[0]}」賺最多，</b>一年比「${me}」多 ${gap(a.mid - base.mid)} 個百分點，${a.beat < 100 ? `但 ${x.n} 次裡有 ${100 - a.beat}% 沒有贏` : `${x.n} 次每次都贏`}。`;
}
// 最上面的結論：每月固定買在幾個市場是第一名，不是第一的差多少
function lead(B) {
  const V = B.map(x => { const [a] = real(x.dca), d = x.dca[0]; return [x.name, a === d, a.mid - d.mid]; }), win = V.filter(v => v[1]), lose = V.filter(v => !v[1]);
  const t = B.length < 2 ? `${esc(B[0].name)}：每月固定買${win.length ? '賺最多' : '不是賺最多的'}` : !lose.length ? `每月固定買，在這 ${B.length} 個市場都賺最多` : win.length ? `每月固定買，${B.length} 個市場裡有 ${win.length} 個賺最多` : '每月固定買，不是賺最多的買法';
  return `<b>${t}。</b>${lose.map(v => `${esc(v[0])}輸${v[2] < 1 ? '一點' : '給別的買法'}，一年差 ${gap(v[2])} 個百分點。`).join('')}${B.length < 3 ? '其他市場的資料還沒到，更新後會自己出現。' : ''}`;
}
// 三個重點，數字都從結果來
function facts(x, L) {
  const [dca] = x.dca, at = id => x.dca.find(w => w.id === id), stop = at('stop'), split = x.once.find(w => w.id === 'split'), out = [];
  out.push(['一次買，還是分 12 個月', `一次買贏 ${100 - split.beat}%`, split.hurt - x.once[0].hurt >= 1 ? `分批跌得淺一點：途中最多賠 ${n(-split.hurt)}%，一次買是 ${n(-x.once[0].hurt)}%。` : `分批沒有比較安全：途中最多都賠 ${n(-split.hurt)}%。`]);
  out.push(['大跌就停扣', stop.mid < dca.mid ? `一年少 ${gap(dca.mid - stop.mid)} 個百分點` : `一年多 ${gap(stop.mid - dca.mid)} 個百分點`, stop.beat ? `和不停扣比，${x.n} 次裡贏 ${stop.beat}%。` : `和不停扣比，${x.n} 次裡一次都沒贏。`]);
  const etf = L.ways.find(w => w.id === 'etf'); if (etf) { const m = L.rules.filter(r => r.port.cagr[0] > etf.cagr).length; out.unshift(['K 線策略', m ? `${L.rules.length} 種裡 ${m} 種贏 0050` : `${L.rules.length} 種，沒有一種贏 0050`, `同一段時間，一直抱著 0050 平均每年 ${pc(etf.cagr, 0)}。<a href="#learn">看每一種 ›</a>`]); }
  return out.map(([a, b, c]) => `<section class="card"><small>${a}</small><h3>${b}</h3><p>${c}</p></section>`).join('');
}

export default async function (box) {
  const [L, S] = await Promise.all([load('lab'), load('stocks')]), by = Object.fromEntries(S.rows.map(r => [r.id, r])), B = L.buy || [], st = { m: 0, k: 'dca', l: 0, h: 'once' }, Y = Math.round((Date.parse(L.asOf) - Date.parse(L.from)) / 864e5 / 365.25), best = L.ways.filter(w => w.now);
  const seg = (id, label, l, now) => `<span class="seg" id="${id}" role="group" aria-label="${label}">${l.map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === now}">${t}</button>`).join('')}</span>`;
  box.innerHTML = `${subnav('learn', 'buy')}<h1>哪種買法最賺</h1>${B.length ? `<p class="lead">${lead(B)}</p>
  <div class="card" style="margin-top:12px"><div class="row" style="gap:8px">${seg('bk', '錢怎麼來', [['dca', '每月存錢'], ['once', '手上有一筆錢']], 'dca')}${seg('bm', '市場', B.map((x, i) => [i, esc(x.name)]), 0)}</div><div id="bw"></div></div>
  <div class="facts" id="bf" style="margin-top:12px"></div>` : '<p class="card" style="margin-top:14px">這一塊的資料還沒算好，下次更新之後就會出現。</p>'}
  <h2>抱多久才不容易賠</h2><div class="card"><div class="row" style="gap:8px">${seg('lk', '買法', [['once', '買一次抱著'], ['dca', '每月定額']], 'once')}${seg('ll', '標的', L.long.map((x, i) => [i, esc(x.name)]), 0)}</div><div id="lo"></div></div>
  <h2>${Y} 年長期分析：六種做法</h2><div class="card scroll"><table class="ways"><thead><tr><th>做法</th><th>平均每年</th><th>中途最深跌</th><th>最差的一年</th></tr></thead><tbody>${L.ways.map(w => `<tr><td><b>${WAYS[w.id][0]}</b><br><small>${WAYS[w.id][1]}</small></td><td class="num" data-h="平均每年">${sign(w.cagr)}${bar(w.cagr, 25, 'var(--blue)')}</td><td class="num" data-h="中途最深跌"><b>${pc(w.mdd)}</b>${bar(w.mdd, 60, 'var(--orange)')}</td><td class="num" data-h="最差的一年">${pc(w.bad[1])} <small>${w.bad[0]} 年</small></td></tr>`).join('')}</tbody></table></div><small>已扣手續費和交易稅，含股息。這段期間台股是大多頭，以後不一定這麼好。</small>
  ${best.length ? `<details class="card" style="margin-top:12px"><summary>照這些做法，現在會是哪 20 檔</summary>${best.map(w => `<h3 style="margin-top:12px">${WAYS[w.id][0]}</h3><div class="chips" style="margin-top:8px">${w.now.map(id => by[id] ? `<a class="btn" href="${go(id)}">${esc(by[id].name)}</a>` : '').join('')}</div>`).join('')}<p class="mute" style="margin-top:12px">這是規則挑出來的，沒有看本益比和獲利。買之前還是要看兩大條件。</p></details>` : ''}
  <h2>先想好這兩件事</h2><div class="card"><ol class="steps" style="margin-top:0"><li><b>三年內要用的錢不要放。</b>再好的買法，中途都會賠很深。</li><li><b>先決定跌的時候照樣買。</b>中途停掉，上面的成績就不是你的成績。</li></ol><p class="row" style="margin-top:12px;gap:8px"><a class="btn" href="#etf">自己試算每月存多少</a><a class="btn" href="#crash">看歷史大跌</a></p></div>
  <details class="card" style="margin-top:12px"><summary>怎麼算的、有什麼限制</summary><ul class="brief"><li>每個月初都當作一次開始，買到期滿再看賺多少，所以「一般」是中間那一次，「最差」是運氣最不好的那一次。各次的時間會重疊，不是各自獨立。</li><li>台股大盤和 S&P 500 用含股息的指數，0050 用還原股價。指數不能直接買，實際的 ETF 還要再扣內部費用；美股也沒有算匯率。</li><li>「大跌」是比最近一年的最高點低 20% 以上。</li><li>今天收盤才知道的事，隔天開盤才買賣。買進扣 0.1425%，賣出扣 0.2425%。沒投入的現金不算利息。</li><li>燈號的規則是現在訂的，拿去看過去，成績可能會好看一點。</li><li>過去哪種賺最多，不代表以後也是。</li></ul></details>`;
  const draw = () => {
    if (!B.length) return; const x = B[st.m], l = x[st.k], base = l[0], top = real(l), max = Math.max(...l.map(w => Math.abs(w.mid)), 0.1);
    const row = w => { const [a, b] = nameOf(st.k, w.id); return `<li${w === base ? ' class="me"' : ''}><b>${a}${w === top[0] ? ' <span class="tag">賺最多</span>' : ''}<small>${b}</small></b><strong class="num">${pc(w.mid)}</strong>${bar(w.mid, max, w.mid < 0 ? 'var(--orange)' : w === base ? 'var(--blue)' : 'var(--mute)')}${w.top == null ? '' : `<small class="num">最差一次 ${pc(w.low)}　途中最多賠 ${n(-w.hurt)}%</small>`}</li>`; }, luck = sort(l.filter(w => w.top == null));
    $('#bw', box).innerHTML = `<p style="margin-top:12px">${verdict(x, st.k)}</p><p class="mute">抱 ${x.years} 年，平均每年賺多少。從 ${x.from.slice(0, 4)} 年起，換 ${x.n} 個開始的月份重做。${x.k === 'e50' ? '這幾年是大多頭，成績會太好看。' : ''}</p><ol class="bw">${top.map(row).join('')}</ol>${luck.length ? `<h3 style="margin-top:16px">挑日子，一年差 ${gap(luck[0].mid - luck[1].mid)} 個百分點</h3><ol class="bw">${luck.map(row).join('')}</ol>` : ''}`; $('#bf', box).innerHTML = facts(x, L);
  };
  const long = () => { const x = L.long[st.l], v = x[st.h]; $('#lo', box).innerHTML = `<table class="fit longt" style="margin-top:12px"><thead><tr><th>${st.h === 'dca' ? '連續扣' : '抱'}多久</th><th>賺錢的機會</th><th>最差</th><th>一般情況</th></tr></thead><tbody>${v.map(([y, p, lo, mid]) => `<tr><td>${y} 年</td><td><b class="num">${p >= 99.95 ? '每次都賺' : n(p, p > 99 ? 1 : 0) + '%'}</b>${bar(p, 100, 'var(--blue)')}</td><td class="num ${lo < 0 ? 'dn' : 'up'}">${pc(lo, 0)}</td><td class="num">${pc(mid, 0)}</td></tr>`).join('')}</tbody></table><small>從 ${esc(x.from.slice(0, 4))} 年起，每一天都當作一次開始。${x.name === '0050' ? '含股息，但只有近十年的大多頭，太樂觀。' : '不含股息，實際會再好一些。'}過去沒賠過，不代表以後不會。</small>`; };
  const on = (id, key, num, then) => { const e = $('#' + id, box); if (e) e.onclick = ev => { const b = ev.target.closest('button'); if (b) { st[key] = num ? +b.dataset.v : b.dataset.v; press(b.parentNode, b); then(); } }; };
  draw(); long(); on('bk', 'k', false, draw); on('bm', 'm', true, draw); on('lk', 'h', false, long); on('ll', 'l', true, long);
}
