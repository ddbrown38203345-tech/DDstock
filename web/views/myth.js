// 說法查證：網路筆記和影片常見的方法、口訣，用同一套規則和十年的日 K 檢查一次；筆記裡常寫錯的地方也列出來
import { $, esc, load, n, pc, go, press, trail, onDay } from '../util.js';
import { RULE, SAYINGS } from '../core/strategy.js';
import { subnav } from './parts.js';
import { gradeTag, sign } from './lab.js';

const WORD = { good: '說對了，但差距小', none: '看不出差別', bad: '剛好相反' }, TONE = { good: 'buy', none: '', bad: 'watch' }, RANK = { good: 0, small: 1, none: 2, bad: 3 };
const tag = g => `<span class="tag ${TONE[g]}">${WORD[g]}</span>`, gap = v => `每次比隨便買${v >= 0 ? '多' : '少'} ${n(Math.abs(v), 1)} 個百分點`;
// 筆記裡常寫錯、或說得太滿的地方：[常見的寫法, 錯在哪裡或要怎麼看]
const WRONG = (L, by) => {
  const d = id => { const r = by[id]?.d20; return r ? `出現後 20 天平均 ${pc(r[2])}，同一天的其他股票 ${pc(r[3])}` : ''; }, H = L.rules.find(r => r.id === 'harm');
  return [
    ['MACD 柱子由紅轉綠，要漲了', '那是國外圖表的配色。台股是紅漲綠跌，轉強時柱子由綠轉紅。看柱子在零軸上面還是下面最準，不要記顏色。'],
    ['弱背離和隱藏背離是同一件事', '不一樣。<b>一般頂背離</b>：股價創新高、指標沒有跟上。<b>弱背離</b>：股價創新高、指標和上次差不多高。<b>隱藏頂背離</b>：股價的高點變低、指標反而更高，說的是「反彈完會繼續跌」。底背離把上下反過來看。'],
    ['成交量沒辦法造假', '可以。自己賣給自己、當沖來回買賣，都能把量灌大。量大只代表交易多，看不出是誰在買。台股每天公布<a href="#inst">三大法人買賣超</a>，看那個比較實在。'],
    ['股價跌、量縮小，是洗盤不是真的跌', `要看趨勢。多頭裡縮量拉回，${d('vPull')}，差距很小；空頭裡縮量下跌，${d('vDry')}，反而比較弱。`],
    ['訂單塊、流動性缺口就是大戶的位置', 'K 線看不出是誰買賣的，這只是事後的解釋。同樣的圖，散戶追價也畫得出來。'],
    ['諧波型態勝率很高', H ? `用標準比例檢查，十年只出現 ${n(H.n)} 次，做 100 次大約贏 ${H.win} 次，平均每次 ${pc(H.avg)}。看到「高勝率」，先問有沒有附上每一筆的紀錄。` : '沒有附上每一筆紀錄的「高勝率」，都當成沒有根據。'],
    ['只在某幾個小時交易，勝率比較高', '那些時段是照外匯和美國期貨的盤中習慣訂的，台股日線用不上。'],
    ['央行放水的時候，債券會跌', '要看時間點。美國五次宣布買債前的一個月，中長期公債 ETF 有四次先漲（最多 5.5%）；宣布後的半年，反而有四次小跌（1.6% 到 6.2%）。好消息常常在宣布之前就漲完了。'],
    ['通膨失控，黃金一定大漲', '2022 年美國通膨是四十年來最高，金價全年幾乎沒動，因為那一年升息升得更快。'],
  ];
};

export default async function (box) {
  const [L, S] = await Promise.all([load('lab'), load('stocks')]), names = Object.fromEntries(S.rows.map(r => [r.id, r])), by = Object.fromEntries((L.says || []).map(p => [p.id, p])), W = L.rules.filter(r => RULE[r.id].web).sort((a, b) => RANK[a.grade] - RANK[b.grade] || b.edge - a.edge), num = g => SAYINGS.filter(p => by[p.id]?.grade === g).length, st = { k: '' };
  const good = W.filter(r => ['good', 'small'].includes(r.grade)), poor = W.filter(r => r.grade === 'bad');
  box.innerHTML = `${subnav('learn', 'myth')}<h1>說法查證</h1><p class="lead">網路筆記和影片常教的方法，換成寫得出來的條件，用 ${n(L.n)} 檔股票、將近十年的日 K 重做一次。<b>${W.length} 種熱門方法裡，比隨便買好的${good.length ? `只有 ${good.length} 種（${good.map(r => esc(RULE[r.id].name)).join('、')}）` : '一種也沒有'}，還有 ${poor.length} 種比隨便買更差。</b></p>
  <h2>熱門方法，測起來怎樣</h2><div class="card"><ul class="plays">${W.map(r => `<li><div><a href="#r-${r.id}"><b>${esc(RULE[r.id].name)}</b></a> ${gradeTag(r.grade)}<small>做 100 次大約贏 ${r.win} 次，平均每次 ${sign(r.avg)}，${gap(r.edge)}</small></div><a class="btn" href="#r-${r.id}" aria-label="看${esc(RULE[r.id].name)}怎麼做">看做法</a></li>`).join('')}</ul></div>
  <small>「隨便買」是同一天隨機買別檔股票、抱一樣久。這裡測的是台股日 K、隔天開盤買。BOS、CHoCH、FVG、OB、諧波原本多用在外匯和加密貨幣的短線圖，那邊的結果不能直接套過來，這裡的結果也不能套過去。</small>
  <h2>${SAYINGS.length} 句口訣，準不準</h2><p class="mute">方向對的有 ${num('good')} 句，剛好相反的有 ${num('bad')} 句，其他 ${num('none')} 句和平常差不多。所以聽到「一定會漲」「一定會跌」，先當成參考就好。</p>
  <div class="chips" id="sk" style="margin-top:12px" role="group" aria-label="看哪一種">${[['', '全部'], ['bad', WORD.bad], ['good', '說對了'], ['none', WORD.none]].map(([k, t]) => `<button data-k="${k}" aria-pressed="${!k}">${t}</button>`).join('')}</div><div id="so" class="shapes" style="margin-top:12px"></div>
  <small>「出現後」是隔天開盤買、10 天後的結果；「平常」是同一天所有股票的平均。期間 ${esc(L.from)} 到 ${esc(L.asOf)}，每天成交 3,000 萬元以上才算。</small>
  <h2>筆記裡常寫錯，或說得太滿的地方</h2>${WRONG(L, by).map(([q, a]) => `<details class="card" style="margin-top:10px"><summary>「${esc(q)}」</summary><p style="margin-top:8px">${a}</p></details>`).join('')}
  <h2>看到一個新方法，先問這四件事</h2><div class="card"><ol class="steps" style="margin-top:0"><li><b>買和賣的條件，寫得出來嗎？</b>寫不出來，就沒辦法檢查，事後怎麼說都對。</li><li><b>輸的那幾次有沒有算進去？</b>只放賺錢的截圖，看不出這個方法好不好。</li><li><b>有沒有扣手續費和稅？</b>台股買賣一次大約 0.6%，常常進出的方法多半輸在這裡。</li><li><b>有沒有和隨便買比？</b>大多頭的時候，隨便買也會賺，那不是方法厲害。</li></ol><p class="row" style="margin-top:12px;gap:8px"><a class="btn" href="#learn">看全部 ${L.rules.length} 種策略的成績</a><a class="btn" href="#quiz">用過去的 K 線自己試</a></p></div>`;
  const draw = () => {
    const v = SAYINGS.filter(p => by[p.id] && (!st.k || by[p.id].grade === st.k)); $('#so', box).innerHTML = v.map(p => {
      const r = by[p.id], [u, u0, a, a0] = r.d10, now = r.now.filter(id => names[id]);
      return `<section class="card"><div class="row between"><h3>${esc(p.name)}</h3>${tag(r.grade)}</div><p style="margin-top:6px">${esc(p.say)}</p><p style="margin-top:6px">10 天後平均 <b class="num">${pc(a, 1)}</b>，平常 <b class="num">${pc(a0, 1)}</b>。${r.grade === 'bad' ? p.turn ? '出現之後，比較常照原來的方向繼續走。' : '出現之後，走勢和說法相反。' : ''}</p>
      <details class="q"><summary>詳細數字</summary><table class="fit" style="margin-top:8px"><thead><tr><th>隔天買進</th><th>5 天</th><th>10 天</th><th>20 天</th></tr></thead><tbody><tr><td>出現後</td>${[r.d5, r.d10, r.d20].map(x => `<td class="num"><b>${pc(x[2], 1)}</b></td>`).join('')}</tr><tr><td>平常</td>${[r.d5, r.d10, r.d20].map(x => `<td class="num">${pc(x[3], 1)}</td>`).join('')}</tr><tr><td>上漲機會</td><td></td><td class="num">${n(u)}%<br><small>平常 ${n(u0)}%</small></td><td></td></tr></tbody></table><p>怎麼算出現：${esc(p.def)}過去出現 ${n(r.n)} 次。</p></details>
      ${now.length ? `<details><summary><b>${onDay(L.asOf)}出現在 ${now.length} 檔</b></summary><div class="chips" data-now="${p.id}">${now.slice(0, 30).map(id => `<a class="btn" href="${go(id)}">${esc(names[id].name)}</a>`).join('')}</div></details>` : ''}</section>`;
    }).join('') || '<p class="card">沒有這一種。</p>';
  };
  $('#sk', box).onclick = e => { const b = e.target.closest('button'); if (b) { st.k = b.dataset.k; press(b.parentNode, b); draw(); } };
  $('#so', box).addEventListener('click', e => { const d = e.target.closest('[data-now]')?.dataset.now; if (d) trail.set(by[d].now); }); draw();
}
