// 看圖練習：隨機一檔股票、過去的某一天，先決定買不買，再看後來 20 天怎麼走
import { $, esc, load, loadK, n, pc, go, cls, store, toast, act } from '../util.js';
import { HOLD, room, play, pickDay, tally, report } from '../core/quiz.js';
import { analyze } from '../core/stock.js';
import { adjust } from '../core/kbars.js';
import { mini } from '../charts.js';
import { subnav, say, how } from './parts.js';

const SHOW = 90, D = d => d.replaceAll('-', '/');

export default async function (box) {
  const S = await load('stocks'), pool = S.rows.filter(r => /^[1-9]\d{3}$/.test(r.id) && r.amt >= 1); let q = null, next = null, dead = false, busy = false, again = false;
  box.innerHTML = `${subnav('learn', 'quiz')}<h1>看圖練習</h1><p class="lead">不用花錢的練習：看過去的 K 線，決定隔天要不要買。買了會自動設停損，最多抱 ${HOLD} 個交易日，再告訴你後來怎麼了。</p><section class="card" id="qz" style="margin-top:14px"><p class="loading">出題中…</p></section><div id="sc"></div>`;
  const Q = $('#qz', box);
  // 出題：隨機一檔成交夠大的股票、隨機一天。價格換算成那天收盤＝100，才不會一看就猜到是哪一檔
  async function make() {
    for (let t = 0; t < 12 && !dead; t++) {
      const r = pool[Math.floor(Math.random() * pool.length)], K = await loadK(r.id).catch(() => null); if (!K) continue; const i = pickDay(K.bars.length); if (i < 0) continue; if (K.bars[i - 60][5] === 0) continue;
      const raw = adjust(K.bars, K.factor), k = 100 / raw[i][4], B = raw.slice(Math.max(0, i - 260), i + HOLD + 1).map(b => [b[0], b[1] * k, b[2] * k, b[3] * k, b[4] * k, b[5]]), at = B.findIndex(b => b[0] === raw[i][0]), a = analyze({ bars: B.slice(0, at + 1), level: 3 }); if (!a.ok || !(a.atr > 0)) continue;
      const res = play(B, at, room(100, a.atr)); if (res) return { r, B, at, a, res, dist: room(100, a.atr) };
    }
    return null;
  }
  const chart = done => mini($('#qc', Q), q.B, { h: 300, end: done ? q.B.length : q.at + 1, count: done ? SHOW + HOLD : SHOW, ma: [20, 60], vol: true, cut: done ? q.B[q.at][0] : null, dp: 1, label: done ? '揭曉後的 K 線' : '題目的 K 線', lines: done && q.bought ? [{ p: q.res.stop, text: `停損 ${n(q.res.stop, 1)}` }] : [], marks: done && q.bought ? [{ d: q.res.buy, buy: true, text: '買' }, { d: q.res.exit, text: `賣 ${pc(q.res.pct)}` }] : [] });
  function ask() {
    if (!q) { Q.innerHTML = `<p>${navigator.onLine ? '這份資料裡能出題的股票不夠，請換完整版試試。' : '目前沒有網路，出不了題。'}</p><p style="margin-top:10px"><button id="re">再試一次</button></p>`; $('#re', Q).onclick = turn; return; }
    const a = q.a, tip = (ok, t) => `<li><span class="${ok ? 'good' : 'serious'}" aria-hidden="true">${ok ? '✓' : '✕'}</span><span>${t}</span><span></span></li>`;
    Q.innerHTML = `<h2 style="margin:0">隔天開盤，你會買嗎？</h2><div class="legend"><span><i style="background:var(--m20)"></i>月線</span><span><i style="background:var(--m60)"></i>季線</span><span>最後一天收盤當作 100</span></div><div id="qc" style="min-height:300px"></div>
      <div class="btn2"><button data-b="1">買</button><button data-b="0">跳過</button></div>
      <details style="margin-top:12px"><summary>給我提示</summary><ul class="checks">${tip(a.d60 > 0, `股價在季線${a.d60 > 0 ? '上面' : '下面'}（${pc(a.d60, 0)}）`)}${tip(a.levels.ma20 > a.levels.ma60, `月線在季線${a.levels.ma20 > a.levels.ma60 ? '上面，中期向上' : '下面，中期向下'}`)}${tip(Math.abs(a.d20) <= 6, `離月線 ${pc(a.d20, 0)}${Math.abs(a.d20) <= 6 ? '，停損不會太遠' : a.d20 > 0 ? '，追高的停損很遠' : '，跌得很急'}`)}</ul><p class="mute" style="margin-top:8px">買的話，停損會設在買進價下面 ${n(q.dist * 100, 1)}%。</p></details>`;
    chart(false); $('.btn2', Q).onclick = e => { const b = e.target.closest('[data-b]'); if (b) show(b.dataset.b === '1'); };
  }
  function show(bought) {
    if (busy) return; q.bought = bought; const { r, B, at, a, res } = q, s = tally(store.get('quiz', {}), bought, res.pct); store.raw('quiz', s); const good = res.pct > 0, D0 = B[at][0];
    const head = bought ? res.how === 'stop' ? `第 ${res.n} 天碰到停損，${good ? '賺' : '賠'} ${n(Math.abs(res.pct), 1)}%` : `抱了 ${HOLD} 天，${good ? '賺' : '賠'} ${n(Math.abs(res.pct), 1)}%` : good ? `跳過了，這次少賺 ${n(res.pct, 1)}%` : `跳過了，避開 ${n(-res.pct, 1)}% 的虧損`;
    const more = bought ? res.how === 'stop' ? res.held < res.pct - 1 ? `沒有停損的話，抱到第 ${HOLD} 天會賠 ${n(-res.held, 1)}%。停損幫你少賠了 ${n(res.pct - res.held, 1)} 個百分點。` : res.held > res.pct + 1 ? `這次停損之後又漲回來，抱到第 ${HOLD} 天會是 ${pc(res.held)}。這種事一定會發生，停損要防的是漲不回來的那幾次。` : `抱到第 ${HOLD} 天的結果也差不多（${pc(res.held)}）。` : `中途最高到 ${pc(res.top, 0)}，最低到 ${pc(res.low, 0)}。` : good ? '沒關係，機會每天都有。看不懂就跳過，比硬買好。' : '不買也是一種決定。少賠的錢，就是下一次的本錢。';
    Q.innerHTML = `<p class="mute">答案：<a href="${go(r.id)}/k"><b>${esc(r.name)}</b> ${esc(r.id)}</a>，${D(D0)}</p>${say(`<span class="${bought ? cls(res.pct) : ''}">${head}</span>`)}<p>${more}</p><div class="legend" style="margin-top:8px"><span><i style="background:var(--m20)"></i>月線</span><span><i style="background:var(--m60)"></i>季線</span><span>虛線右邊是後來的走勢</span></div><div id="qc" style="min-height:300px"></div>
      <p style="margin-top:10px">那天用本站的規則看走勢：${act(a.act)} ${esc(a.title)}。</p><div class="btn2"><button class="main" id="nx">下一題</button></div>`;
    chart(true); $('#nx', Q).onclick = turn; $('#nx', Q).focus({ preventScroll: true }); score();
  }
  function score() {
    const s = store.get('quiz', {}), r = report(s), el = $('#sc', box); if (!r) { el.innerHTML = ''; return; }
    el.innerHTML = `<h2>我的成績（${n(s.n)} 題）</h2><section class="card">${say(r.head)}<div class="kpis in" style="margin-top:12px"><div><small>買了賺錢的比例</small><b class="num">${r.rate == null ? '—' : n(r.rate) + '%'}</b><small>${n(s.win)} 賺・${n(s.buy - s.win)} 賠</small></div><div><small>我買的平均</small><b class="num ${cls(r.avg)}">${r.avg == null ? '—' : pc(r.avg)}</b><small>已扣手續費和稅</small></div><div><small>每題都買的平均</small><b class="num ${cls(r.base)}">${pc(r.base)}</b><small>拿來對照</small></div><div><small>跳過而且跳對了</small><b class="num">${s.skip ? n(s.dodge / s.skip * 100) + '%' : '—'}</b><small>${n(s.skip)} 題裡 ${n(s.dodge)} 題買了會賠</small></div></div>${r.tips.map(t => `<p style="margin-top:10px">${t}</p>`).join('')}<p class="row" style="margin-top:14px"><button type="button" id="rs">重新計分</button><a class="btn" href="#paper">用假錢照真行情練習</a></p>${how(`每題都是隨機挑一檔現在每天成交 1 億元以上的股票、隨機一天。買進是隔天開盤價，停損照個股頁的算法，碰到就賣，最多抱 ${HOLD} 天。因為是從「現在還很熱門」的股票裡挑，結果會比真實情況好一點。成績只存在這台裝置。`)}</section>`;
    $('#rs', el).onclick = () => { const old = store.get('quiz', {}); store.raw('quiz', {}); score(); toast('成績已清掉', ['復原', () => { store.raw('quiz', old); if (!dead) score(); }]); };
  }
  async function turn() { if (busy) return; busy = true; const b = $('#nx', Q); if (b) { b.disabled = true; b.textContent = '出題中…'; } q = await (next || make()); next = null; busy = false; if (dead) return; ask(); if (again) Q.scrollIntoView({ block: 'start' }); again = true; next = make(); }
  score(); await turn(); return () => { dead = true; };
}
