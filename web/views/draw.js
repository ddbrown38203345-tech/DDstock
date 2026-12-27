// 學畫圖看趨勢：六個步驟、常見錯誤、用過去的 K 線練習判斷，還有每一種工具什麼時候用。練習的答案照 core/trend.js 的固定規則
import { $, esc, load, loadK, go, press, delta } from '../util.js';
import { mini } from '../charts.js';
import { adjust } from '../core/kbars.js';
import { checklist } from '../core/trend.js';
import { GROUPS, TOOLS } from '../core/ink.js';
import { KEYS, ico } from '../kui.js';
import { seen } from '../lookup.js';
import { subnav, easyNote, say } from './parts.js';

// 示意圖：價格是手畫的折線，座標 0～240 × 0～120
const pic = (label, price, more) => `<svg class="dp" viewBox="0 0 240 124" role="img" aria-label="${label}">${more[0] || ''}<path d="M${price.map(p => p.join(' ')).join('L')}" class="p"/>${more[1] || ''}</svg>`, T = (x, y, t, c = '') => `<text x="${x}" y="${y}" class="${c}">${t}</text>`, dot = (x, y) => `<circle cx="${x}" cy="${y}" r="3.500"/>`, L = (a, b, c, d, k = '') => `<path d="M${a} ${b}L${c} ${d}" class="l ${k}"/>`;
const UP = [[6, 108], [40, 66], [66, 88], [108, 40], [136, 68], [184, 18], [208, 46], [234, 26]];
const STEPS = [
  ['先看週線，再看日線', '大方向決定你站哪一邊。先切「週」看一年以上往哪走，再切「日」找位置。週線往下、日線往上，多半只是反彈，部位要小。', pic('週線往下，日線的反彈只是其中一小段', [[6, 14], [50, 48], [78, 30], [128, 82], [160, 60], [234, 112]], [`<rect x="122" y="54" width="44" height="34" rx="5" class="z"/>`, T(172, 56, '日線在反彈') + T(20, 100, '週線往下', 'm')])],
  ['找出高點和低點', '<b>往上</b>：高點更高，每次拉回的低點也更高。<b>往下</b>剛好相反。只對一半，就是沒有方向，這時候畫什麼線都不可靠。圖上方「看趨勢」裡的「高低點結構」會幫你標出來，可以拿來對答案。', pic('高點和低點都墊高', UP, ['', [[40, 66], [108, 40], [184, 18]].map(([x, y]) => dot(x, y) + T(x - 8, y - 8, '高')).join('') + [[66, 88], [136, 68], [208, 46]].map(([x, y]) => dot(x, y) + T(x - 6, y + 17, '低')).join('')])],
  ['把低點連起來，就是上升趨勢線', '往上走連低點，往下走連高點。兩個點就能畫，<b>第三次碰到又彈開，才算有人在看這條線</b>。跌破看收盤，盤中刺穿一下不算。跌破之後不要改線，把它當成「我看錯了」的訊號。', pic('連接三個低點的上升趨勢線', UP, [L(40, 103, 238, 27), [[66, 88], [136, 68], [208, 46]].map(p => dot(...p)).join('') + T(150, 100, '第三次碰到')])],
  ['支撐和壓力是一個區間', '找同一個價位附近來回轉折最多次的地方，用「方框」框起來，不要只畫一條線。站上壓力之後，那裡常被當成新的支撐，但要等拉回時真的守住才算數。', pic('價格三次在同一區遇到壓力，突破後拉回守住', [[6, 96], [38, 44], [64, 84], [100, 42], [126, 76], [154, 20], [182, 42], [234, 12]], ['<rect x="0" y="36" width="240" height="13" class="z"/>', T(8, 32, '壓力') + T(168, 62, '變成支撐')])],
  ['看有沒有量', '量代表有多少人參與。衝過壓力、量卻沒有比平常大，先當成還沒確認。量價的口訣準不準，<a href="#myth">說法查證</a>用十年資料檢查過，很多和平常差不多。', pic('突破時成交量放大', [[6, 78], [40, 46], [66, 70], [104, 44], [132, 62], [180, 16], [234, 26]], [`${[8, 11, 7, 12, 8, 10, 28, 24, 14].map((h, i) => `<rect x="${10 + i * 25}" y="${120 - h}" width="13" height="${h}" class="${i === 6 || i === 7 ? 'v on' : 'v'}"/>`).join('')}${L(0, 42, 240, 42, 'd')}`, T(150, 88, '量放大')])],
  ['先寫下「哪裡算我看錯」', '這一步最重要。用「做多部位」先點買進價、再點停損價，圖上會算出一次賠多少、要漲到哪裡才划算。目標是停損距離的 2 倍時，10 次裡對 4 次，扣掉手續費前就是賺的。', pic('做多部位：停損在下面，目標是兩倍的距離', [[6, 100], [40, 66], [70, 86], [112, 56]], ['<rect x="112" y="4" width="112" height="52" class="g"/><rect x="112" y="56" width="112" height="26" class="r"/>', T(120, 20, '目標') + T(120, 52, '買進') + T(120, 77, '停損')])],
];
const WRONG = [['整張圖都是線', '線一多，怎麼走都有一條說得通。一檔留兩三條真的會照著做的就好，其他的刪掉。'], ['挑對自己有利的點', '已經買了才畫線，很容易只連看漲的那幾點。先畫線、再決定買不買。'], ['跌破了就把線往下移', '移了就永遠不會錯，也永遠不會停損。要改，就另外畫一條，把舊的留著對照。'], ['型態一出現就買', '頭肩、五浪、諧波是事後才看得清楚的。用十年資料檢查，大部分和隨便買差不多，看<a href="#shape">K 線型態</a>和<a href="#myth">說法查證</a>。'], ['黃金分割一定會停在 61.8%', '那只是很多人會看的位置，沒有保證。要搭配前面的高低點一起看，也要先想好沒停住時怎麼辦。']];
const USE = { line: '最常用的一組。先學趨勢線、水平線和平行通道，這三種就夠判斷大部分的圖。', fib: '估計拉回和下一段的位置。起點和終點要挑最明顯的高低點，挑錯整組都不對。', pat: '標出型態用的。畫完會檢查規則，例如五浪不合規則時會直接寫出來。', pos: '做決定用的。買賣之前先放「做多部位」，量漲跌幅和成交集中的價位也在這裡。', geo: '圈重點、框整理區間。', txt: '寫下當時的想法。過一個月回來看，最有學習效果。' };

export default async function (box) {
  const S = await load('stocks'), pool = S.rows.filter(r => /^\d{4}$/.test(r.id) && (r.amt || 0) > 1).sort((a, b) => b.amt - a.amt).slice(0, 200), first = seen.get().find(id => S.rows.some(r => r.id === id)) || '2330', name = S.rows.find(r => r.id === first)?.name || '';
  box.innerHTML = `${subnav('learn', 'draw')}<h1>學畫圖看趨勢</h1><p class="lead">畫線不會告訴你明天漲還是跌。它的用處是<b>把現在的走勢看清楚，並且先決定跌到哪裡就認錯</b>。</p>
  <p class="row" style="margin-top:12px;gap:8px"><a class="btn main" href="${go(first)}/k">打開${esc(name)}的圖</a><a class="btn" href="#draw" data-go="try">先練習判斷趨勢</a></p>${easyNote('畫線工具')}
  <h2>六個步驟</h2><ol class="ds">${STEPS.map(([t, d, p], i) => `<li class="card">${p}<h3>${i + 1}. ${t}</h3><p>${d}</p></li>`).join('')}</ol>
  <h2 id="try">練習：這張圖是哪一種趨勢</h2><div class="card"><p class="mute">隨機挑一檔股票過去的 120 天，先自己判斷，再看照規則的答案。</p><div id="dq" style="margin-top:10px"></div><div class="chips" id="a" style="margin-top:12px" role="group" aria-label="你的判斷"><button data-a="up">往上</button><button data-a="dn">往下</button><button data-a="side">沒有明確方向</button></div><div id="r" role="status"></div></div>
  <h2>最常犯的五個錯</h2>${WRONG.map(([q, a]) => `<details class="card" style="margin-top:10px"><summary>${q}</summary><p style="margin-top:8px">${a}</p></details>`).join('')}
  <h2>每一種工具什麼時候用</h2><p class="mute">圖左邊一格是一組，按右下的小三角形打開整組，手機在圖的下面。畫好以後點它一下，可以換顏色、粗細、鎖住或刪掉。</p>${GROUPS.map(([g, t]) => `<details class="card" style="margin-top:10px"><summary>${t}</summary><p style="margin-top:8px">${USE[g]}</p><ul class="dts">${Object.entries(TOOLS).filter(([, x]) => x.g === g).map(([k, x]) => `<li>${ico(k, 22)}<span><b>${x.name}</b><small>${x.hint}</small></span></li>`).join('')}</ul></details>`).join('')}
  <h2>其他好用的功能</h2><div class="card"><ul class="plain"><li><b>重播</b>：在圖上點過去的某一天，後面的先遮起來，一天一天往前走，還可以按「假裝買進」看看結果。練判斷最有效。</li><li><b>看趨勢</b>：自動標出高低點、趨勢線、支撐壓力、背離和缺口，都照固定規則算，用來對答案。</li><li><b>版面</b>：一次換好均線、指標和副圖，也可以把自己習慣的存起來。</li><li><b>比較</b>：疊上另一檔或大盤，看誰比較強。</li><li><b>趨勢線提醒</b>：畫好趨勢線點它一下，可以設「跌破時提醒我」。</li></ul>
  <details class="pro" style="margin-top:10px"><summary>電腦的快捷鍵</summary><dl class="dk">${KEYS.map(([k, t]) => `<div><dt><kbd>${k}</kbd></dt><dd>${t}</dd></div>`).join('')}</dl></details></div>`;

  // 練習題。名稱和日期答完才出現，免得靠記憶猜
  let now = null, done = 0, right = 0, gone = false; const word = { up: '往上', dn: '往下', side: '沒有明確方向', turn: '沒有明確方向' }, out = $('#dq', box), res = $('#r', box), keys = $('#a', box);
  async function next() {
    now = null; res.innerHTML = ''; keys.hidden = false; press(keys, null); for (let k = 0; k < 8 && !gone; k++) {
      const s = pool[Math.floor(Math.random() * pool.length)]; if (!s) break; const K = await loadK(s.id).catch(() => null); if (!K || K.bars.length < 320) continue;
      const b = adjust(K.bars, K.factor), end = 260 + Math.floor(Math.random() * (b.length - 285)), v = b.slice(Math.max(0, end - 400), end), C = checklist(v); if (!C.T) continue; now = { s, b, end, v, C };
      return mini(out, v, { h: 230, count: 120, vol: true, label: '練習題：過去 120 天的 K 線' });
    }
    out.innerHTML = '<p class="mute">現在拿不到題目，等一下再試。</p>'; keys.hidden = true;
  }
  keys.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b || !now || res.innerHTML) return; const { s, b: B, end, v, C } = now, k = C.k === 'turn' ? 'side' : C.k, ok = b.dataset.a === k, z = B[Math.min(B.length - 1, end + 19)]; press(keys, b); done++; if (ok) right++;
    mini(out, v, { h: 230, count: 120, vol: true, label: '標出高低點的 K 線', path: C.S.map(x => ({ d: v[x.i][0], p: x.p, text: x.tag })) });
    res.innerHTML = `${say(ok ? `和規則一樣：${word[C.k]}` : `規則看到的是「${word[C.k]}」`, ok ? 'good' : 'serious')}<p>${C.say}。這是 <a href="${go(s.id)}/k">${esc(s.name)}</a> 到 ${v.at(-1)[0].replaceAll('-', '/')}，連起來的線是高低點。</p><ul class="kc-list" style="margin-top:8px">${C.rows.map(r => `<li><b class="${r.v > 0 ? 'up' : r.v < 0 ? 'dn' : 'mute'}">${r.v > 0 ? '偏多' : r.v < 0 ? '偏空' : '不明'}</b>${esc(r.name)}：${esc(r.why)}</li>`).join('')}</ul><p class="mute">之後 20 天 ${delta((z[4] / v.at(-1)[4] - 1) * 100)}。這只是這一次的結果，不代表照規則看就會賺。</p><p class="row" style="margin-top:10px"><button type="button" class="main" id="nx">下一題</button><small>做了 ${done} 題，${right} 題和規則一樣</small></p>`; $('#nx', res).onclick = next;
  };
  box.querySelector('[data-go]').onclick = e => { e.preventDefault(); $('#try', box).scrollIntoView({ block: 'start' }); };
  next(); return () => { gone = true; };
}
