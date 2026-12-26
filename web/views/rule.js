// 一種策略的詳細頁：怎麼看、真實的賺賠例子、十年成績、停損比較、今天出現訊號的股票
import { $, esc, load, loadK, n, pc, go, md } from '../util.js';
import { RULE } from '../core/strategy.js';
import { adjust } from '../core/kbars.js';
import { mini } from '../charts.js';
import { subnav } from './parts.js';
import { cutText, gradeTag, winBar, sign, today } from './lab.js';
import { noteForm } from './forms.js';
import { mine } from '../book.js';

const SAY = { good: '長期比隨便買好一些，但不到「穩賺」，也沒有贏過一直抱著 0050。', small: '比隨便買好一點點，買賣太頻繁就會被手續費吃掉。', none: '和同一天隨便買一檔差不多。可以拿來看方向，不要單獨拿來決定買賣。', bad: '長期比隨便買一檔還差。看懂它就好，不建議照著做。' };

export default async function (box, id) {
  const r0 = RULE[id]; if (!r0) { box.innerHTML = '<h1>找不到這個策略</h1><p style="margin-top:12px"><a class="btn" href="#learn">回策略教室</a></p>'; return; }
  const [L, m] = await Promise.all([load('lab'), load('market')]), r = L.rules.find(x => x.id === id), etf = L.ways.find(w => w.id === 'etf'), i = L.rules.findIndex(x => x.id === id), nx = L.rules[(i + 1) % L.rules.length]; let gone = false;
  const kpi = (t, v, d = '') => `<div><small>${t}</small><b class="num">${v}</b>${d ? `<small>${d}</small>` : ''}</div>`, stops = [['不設停損', r.none], ['固定跌 8% 就賣', r.tight], ['本站的停損，等收盤才賣', r.late], ['<b>本站的停損，碰到就賣</b>', r]].filter(x => x[1]),
    stopSay = r.none.p5 < r.p5 - 2 ? `不設停損，最慘的那 5% 會從賠 ${n(-r.p5)}% 變成賠 ${n(-r.none.p5)}% 以上${r.none.avg > r.avg ? '；平均雖然好看一點，但大部分的人撐不到漲回來' : ''}。` : `這個方法的賣出訊號來得快，另外設停損的差別不大${r.none.worst < r.worst ? `，但最慘的一次從賠 ${n(-r.none.worst)}% 變成賠 ${n(-r.worst)}%` : ''}。`;
  box.innerHTML = `${subnav('learn', 'learn')}<p><a href="#learn">‹ 策略教室</a></p><div class="row between" style="margin-top:6px"><h1>${esc(r0.name)}</h1>${gradeTag(r.grade)}</div><p class="lead">${esc(r0.one)}</p><p class="mute" style="margin-top:6px">${SAY[r.grade]}${r0.fx ? '這個方法原本多用在外匯和加密貨幣的短線圖，這裡測的是台股日 K。' : ''}</p>
  <h2>怎麼看，三個步驟</h2><div class="card"><ol class="steps" style="margin-top:0">${r0.see.map(s => `<li>${esc(s)}</li>`).join('')}</ol><dl class="kv co"><dt>買進</dt><dd>${esc(r0.buy)}隔天開盤買。</dd><dt>賣出</dt><dd>${esc(r0.sell)}隔天開盤賣。</dd><dt>停損</dt><dd>買進時就設好：現價減 2.5 倍平常震幅，最近 4%、最遠 12%。盤中跌到就賣，不等收盤。</dd></dl></div>
  <h2>真實的例子</h2><p class="mute">挑的是最接近平均的一次賺和一次賠，不是最漂亮的。</p><div class="grid" id="eg" style="margin-top:10px">${r.eg.map((e, k) => e ? `<section class="card"><div class="row between"><h3>${k ? '賠的時候' : '賺的時候'}</h3>${sign(e.r)}</div><p><a href="${go(e.id)}">${esc(e.name)} ${esc(e.id)}</a>　<small>${esc(e.buy.replaceAll('-', '/'))} 開盤買，${esc(e.sell.slice(0, 4) === e.buy.slice(0, 4) ? +e.sell.slice(5, 7) + '/' + +e.sell.slice(8) : e.sell.replaceAll('-', '/'))} ${e.stop ? '碰到停損賣' : '開盤賣（前一個交易日收盤出現賣出訊號）'}</small></p><div data-eg="${k}" style="min-height:240px"></div></section>` : '').join('')}</div>
  <div class="grid"><section><h2>為什麼有人用</h2><div class="card"><p>${esc(r0.why)}</p></div></section><section><h2>什麼時候會失效</h2><div class="card"><p>${esc(r0.trap)}</p></div></section></div>
  <h2>${esc(L.from.slice(0, 4))} 年到現在的成績</h2><div class="card">${winBar(r)}<div class="kpis in" style="margin-top:14px">${kpi('平均每次', sign(r.avg, 1), `隨便買一檔 ${pc(r.base)}`)}${kpi('平均抱多久', `${r.days} 天`)}${kpi('最慘的 5%', `${n(r.p5, 1)}% 以下`, `最慘一次 ${n(r.worst)}%`)}${kpi('通常會連輸', `${r.lose} 次`, '做 50 次的話')}</div><small>共 ${n(r.n)} 次，已扣手續費和交易稅。</small></div>
  <h2>停損有沒有用</h2><div class="card scroll"><table class="fit"><thead><tr><th>做法</th><th>勝率</th><th>平均每次</th><th>最慘的 5%</th><th>最慘一次</th></tr></thead><tbody>${stops.map(([t, x]) => `<tr><td>${t}</td><td class="num">${x.win}%</td><td class="num">${sign(x.avg)}</td><td class="num">${n(x.p5, 1)}%</td><td class="num">${n(x.worst)}%</td></tr>`).join('')}</tbody></table><p style="margin-top:10px">${stopSay}</p><p style="margin-top:8px">${cutText(L)}</p><small>最慘一次還是很深，因為連續跌停時停損單賣不掉，所以一檔不能放太多錢。</small></div>
  <h2>一直照著做，資金會變怎樣</h2><div class="card scroll"><table class="fit"><thead><tr><th>最多同時抱 ${L.hold} 檔</th><th>一般情況</th><th>運氣差</th><th>運氣好</th><th>中途最深跌</th></tr></thead><tbody>${[['訊號出現就買', r.port], ['再照大盤燈號控制水位', r.light]].map(([t, p]) => `<tr><td>${t}</td>${p.cagr.map(v => `<td class="num">${pc(v)}</td>`).join('')}<td class="num">${pc(p.mdd, 0)}</td></tr>`).join('')}${etf ? `<tr><td><b>什麼都不做，抱 0050</b></td><td class="num"><b>${pc(etf.cagr)}</b></td><td class="num">—</td><td class="num">—</td><td class="num">${pc(etf.mdd, 0)}</td></tr>` : ''}</tbody></table><small>前三欄是平均每年的報酬。同一天訊號太多時只能挑幾檔買，挑到哪幾檔差很多，所以隨機跑了 ${L.runs} 次，列出中間、比較差和比較好的結果。</small></div>
  <div class="head"><h2>剛出現買進訊號的股票</h2><small>${md(L.asOf)} 收盤</small></div>${m.light.level < 2 ? `<div class="alert serious"><b class="serious">${esc(m.light.name)}</b><span>大盤現在股票最多放 ${m.light.max}%。這種時候訊號常常是假的，寧可少做。</span></div>` : ''}<div id="now" style="margin-top:10px"></div>
  <div class="row" style="margin-top:20px;gap:8px"><button class="main" id="keep">寫進我的策略筆記</button><a class="btn" href="#risk">算能買幾股</a><a class="btn" href="#r-${nx.id}">下一種：${esc(RULE[nx.id].name)}</a></div>`;
  today($('#now', box), r.now);
  $('#keep', box).onclick = () => noteForm('plan', { t: r0.name, b: `買：${r0.buy}\n賣：${r0.sell}\n停損：買進當天就設，現價減 2.5 倍平常震幅（最近 4%、最遠 12%），跌到就賣。\n部位：一筆最多賠總資金 ${mine.rules().risk}%，單一個股不超過 ${mine.rules().one}%。\n會失效的時候：${r0.trap}\n過去成績：勝率 ${r.win}%，平均每次 ${pc(r.avg)}，通常會連輸 ${r.lose} 次。` }, {});
  // 例子的 K 線：買進前後各留一段，看得出訊號長什麼樣子
  r.eg.forEach(async (e, k) => {
    const el = box.querySelector(`[data-eg="${k}"]`); if (!e || !el) return; try {
      const K = await loadK(e.id); if (gone || !el.isConnected) return; const B = adjust(K.bars, K.factor), a = B.findIndex(b => b[0] >= e.buy), z = B.findIndex(b => b[0] >= e.sell), end = Math.min(B.length, z + 13);
      mini(el, B, { h: 250, end, count: Math.min(170, end - a + 45), ma: r0.ma.filter(x => [5, 20, 60, 240].includes(x)), marks: [{ d: e.buy, buy: true, text: '買' }, { d: e.sell, text: `賣 ${pc(e.r, 0)}` }], label: `${e.name}：${e.buy} 買進，${e.sell} 賣出，報酬 ${e.r}%` });
      el.insertAdjacentHTML('afterend', `<div class="legend">${r0.ma.map(x => `<span><i style="background:var(--m${x})"></i>${{ 5: '5 日線', 20: '月線', 60: '季線', 240: '年線' }[x]}</span>`).join('')}</div>`);
    } catch { el.innerHTML = '<p class="mute">這份快照沒有收這檔的 K 線。</p>'; el.style.minHeight = 0; }
  });
  return () => { gone = true; };
}
