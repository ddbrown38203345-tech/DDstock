// 交易紀錄：每一筆買賣與股利、成績檢討（哪些習慣要改）、匯出
import { $, esc, all, load, n, px, pc, cls, toast, store, twDay, saveFile } from '../util.js';
import { mine, ledger } from '../book.js';
import { TYPES, FEES, live, stats, toCSV, isUS } from '../core/ledger.js';
import { subnav, easyNote, listTable, nameCell, sortRows, turn, wideBtn } from './parts.js';
import { txForm, record } from './forms.js';

const sign = v => `<span class="num ${cls(v)}">${v > 0 ? '+' : ''}${n(v)}</span>`, D = d => d.replaceAll('-', '/');

export default async function (box) {
  const [by, M] = await Promise.all([all(), load('market').catch(() => null)]), name = id => by[id]?.name || id, rate = M?.indices.find(x => x.k === 'TWD')?.c || 32, fx = id => isUS(id) ? rate : 1, st = { sort: 'd', dir: -1 }; let kind = '', year = '', show = 50, dead = false;
  box.innerHTML = `${subnav('hold', 'log')}<div class="row between"><h1>交易紀錄</h1><div class="row" style="gap:8px"><button class="main" id="add">記一筆</button><button id="csv">匯出 CSV</button></div></div><div id="out"></div>
  <h2>手續費設定</h2><form class="card fields" id="fee" style="align-items:end">${[['off', '台股手續費打幾折（6 折填 0.6）', 0.01, 1, 0.01], ['min', '台股每筆最低手續費（元）', 0, 100, 1], ['us', '美股手續費（%，不知道就填 0）', 0, 5, 0.01]].map(([k, t, a, b, s]) => `<label for="f-${k}">${t}<input id="f-${k}" type="number" inputmode="decimal" min="${a}" max="${b}" step="${s}" value="${mine.fees()[k]}"></label>`).join('')}<button class="main">存起來</button><small style="grid-column:1/-1">台股牌告費率 ${FEES.rate}%。賣出股票另有 0.3% 交易稅，ETF 是 0.1%，債券 ETF 免稅。記錄時會先幫你算好，你可以改成對帳單上的數字。</small></form>`;
  $('#add', box).onclick = () => record({}, draw); $('#csv', box).onclick = () => { const t = mine.tx(); if (!live(t).length) return toast('還沒有紀錄可以匯出'); saveFile(`ddstock-${twDay()}.csv`, toCSV(t, name), 'text/csv;charset=utf-8'); };
  $('#fee', box).onsubmit = e => { e.preventDefault(); const off = +$('#f-off', box).value, min = +$('#f-min', box).value, us = +$('#f-us', box).value; if (!(off > 0 && off <= 1) || !(min >= 0)) return toast('折數請填 0.01 到 1'); if (!(us >= 0 && us <= 5)) return toast('美股手續費請填 0 到 5'); toast(store.set('fee', { ...mine.fees(), off, min, us }) ? '已存好，之後記的紀錄會用新的費率' : '瀏覽器不允許儲存'); };

  let gone = [];
  async function draw() {
    const r = await ledger(by); if (dead) return; const tx = mine.tx(), T = live(tx).reverse(), C = Object.fromEntries(r.closed.map(c => [c.i, c])), years = [...new Set(T.map(t => t.d.slice(0, 4)))], sold = r.closed.filter(c => !year || c.d.startsWith(year)).map(c => ({ ...c, pnl: c.pnl * fx(c.id), stop: mine.planOf(c).stop })), S = stats(sold), div = r.divs.filter(d => !year || d.d.startsWith(year)).reduce((s, d) => s + d.a * fx(d.id), 0), us = T.some(t => isUS(t.id));
    const invalid = new Set(r.bad.map(b => b.i));
    const V = T.filter(t => (!kind || t.t === kind) && (!year || t.d.startsWith(year))).map(t => ({ ...t, w: by[t.id]?.w || '', name: name(t.id), c: C[t.i], amt: !invalid.has(t.i) && t.q * t.p ? (t.t === 'buy' ? t.q * t.p + (+t.fee || 0) : t.q * t.p - (+t.fee || 0) - (+t.tax || 0)) : null })), out = $('#out', box);
    gone = tx.filter(t => t.x).sort((a, b) => b.u - a.u).slice(0, 5);
    const issue = mine.addIssue(0, tx);
    if (issue) { out.innerHTML = '<p class="alert" role="alert">' + esc(issue) + '</p>'; return; }
    // 看得出來的壞習慣。筆數太少時不下結論
    const say = [], late = sold.filter(c => c.stop > 0 && c.p < c.stop * 0.95), more = late.reduce((s, c) => s + (c.stop - c.p) * c.q * fx(c.id), 0); if (late.length) say.push(['serious', `有 ${late.length} 筆比自己寫的停損價低 5% 以上才賣，多賠了約 ${n(more)} 元。跌破停損就照計畫賣，不要等反彈。`]);
    if (S.n >= 5) { if (S.gain != null && S.loss != null && Math.abs(S.loss) > S.gain) say.push(['serious', `平均賠 ${n(Math.abs(S.loss), 1)}%，比平均賺 ${n(S.gain, 1)}% 還多。停損太慢，賺的又太早賣。`]); if (S.dl != null && S.dw != null && S.dl > S.dw * 1.3) say.push(['serious', `賠錢的股票平均抱 ${n(S.dl)} 天，賺錢的只抱 ${n(S.dw)} 天。應該反過來。`]); if (S.pf != null && S.pf < 1) say.push(['serious', '總賺少於總賠。先把每筆金額減半，直到賺賠比回到 1 以上。']); if (!say.length) say.push(['good', '賺的比賠的多，賠錢的也沒有抱比較久。維持這樣的紀律。']); }
    const cols = [['t', '做了什麼', t => `${TYPES[t.t] || ''} ${t.t === 'split' ? `${+t.q} 倍` : `${n(t.q)} 股`}`, null, 'a'], ['d', '日期', t => D(t.d), null, 'c'], ['p', '價格', t => t.p ? (t.t === 'div' ? +(+t.p).toFixed(3) : px(t.p)) : '', null, 'm'], ['amt', '金額', t => t.amt ? `${n(t.amt)}${isUS(t.id) ? ' 美元' : ''}` : '', t => t.amt == null ? null : t.amt * fx(t.id), 'c'], ['pnl', '損益', t => invalid.has(t.i) ? '<span class="serious">未計入</span>' : t.c ? `<span class="num ${cls(t.c.pnl)}">${t.c.pnl > 0 ? '+' : ''}${n(t.c.pnl)}（${pc(t.c.pct)}）</span>` : '', t => t.c ? t.c.pnl * fx(t.id) : null, 'c'], ['n', '備註', t => esc(t.n || ''), null, 'pro x m']];
    out.innerHTML = (!T.length ? `<div class="card" style="margin-top:14px"><p>目前沒有使用中的交易紀錄。買進、賣出、收到股利時按「記一筆」，這裡會自動算出平均成本、已實現損益和你的勝率。</p></div>` : `${years.length > 1 ? `<div class="chips" style="margin-top:14px">${['', ...years].map(y => `<button data-y="${y}" aria-pressed="${year === y}">${y || '全部年度'}</button>`).join('')}</div>` : ''}
    <h2>成績檢討</h2><div class="kpis"><div><small>已實現損益</small><b>${sign(S.total)}</b><small>${S.n} 筆賣出</small></div><div><small>收到股利</small><b class="num">${n(div)}</b><small>已扣手續費和稅</small></div><div><small>勝率</small><b class="num">${S.win == null ? '—' : n(S.win * 100) + '%'}</b><small>賺錢的筆數</small></div><div class="pro"><small>平均賺</small><b class="num up">${pc(S.gain)}</b><small>${S.dw == null ? '還沒有賺錢的賣出' : `平均抱 ${n(S.dw)} 天`}</small></div><div class="pro"><small>平均賠</small><b class="num dn">${pc(S.loss)}</b><small>${S.dl == null ? '還沒有賠錢的賣出' : `平均抱 ${n(S.dl)} 天`}</small></div><div class="pro"><small>賺賠比</small><b class="num">${S.pf == null ? '—' : n(S.pf, 2)}</b><small>總賺 ÷ 總賠</small></div></div>${say.map(([k, t]) => `<div class="alert"><b class="${k}">${k === 'good' ? '很好' : '要改'}</b><span>${t}</span></div>`).join('')}${S.n && S.n < 5 ? '<p class="mute" style="margin-top:8px">累積 5 筆賣出後，會幫你看出操作習慣的問題。</p>' : ''}${us ? `<p class="mute" style="margin-top:8px">美股的損益和股利用現在的匯率 ${n(rate, 2)} 換成台幣再加總。</p>` : ''}${r.cuts.length ? `<div class="alert"><b class="serious">先補記</b><span>${esc([...new Set(r.cuts.map(x => name(x.id)))].join('、'))}分割或減資過，紀錄還是之前的股數。這裡的損益先照新的股數算，<a href="#hold">到我的持股補記</a>。</span></div>` : ''}${r.bad.length ? `<div class="alert"><b class="serious">要修正</b><span>${esc(r.bad.map(b => `${D(b.d)} 賣出 ${name(b.id)} ${n(b.q)} 股，但當時只有 ${n(b.have)} 股`).join('；'))}。這些賣出整筆未計入持股和損益，原紀錄仍在。請核對日期、股數或補上買進。</span></div>` : ''}
    <div class="head"><h2>全部紀錄</h2>${wideBtn()}</div><div class="chips" style="margin-bottom:10px">${[['', '全部'], ...Object.entries(TYPES)].filter(([k]) => !k || T.some(t => t.t === k)).map(([k, v]) => `<button data-k="${k}" aria-pressed="${kind === k}">${v}</button>`).join('')}</div>${listTable({ first: t => nameCell(t), cols, rows: sortRows(V, cols, st).slice(0, show), st, end: t => `<button data-e="${esc(t.i)}" aria-label="修改 ${esc(t.name)} ${D(t.d)} 的紀錄">改</button>` })}${V.length > show ? `<p style="margin-top:10px"><button id="more">再看 50 筆</button></p>` : ''}<small>金額和損益都已算進手續費與交易稅，成本用移動平均計算。</small>${easyNote('平均賺賠和賺賠比')}`) + `
    ${gone.length ? `<details class="fold"><summary>最近刪除的 ${gone.length} 筆</summary><ul class="card als">${gone.map(t => `<li><span>${esc(D(t.d))} ${esc(name(t.id))} ${TYPES[t.t]} ${t.t === 'split' ? `${+t.q} 倍` : `${n(t.q)} 股`}</span><button data-b="${esc(t.i)}">復原</button></li>`).join('')}</ul></details>` : ''}`;
  }
  $('#out', box).onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.y != null) { year = d.y; show = 50; draw(); } else if (d.k != null) { kind = d.k; show = 50; draw(); } else if (d.sort) { turn(st, d.sort); draw().then(() => $(`[data-sort="${d.sort}"]`, box)?.focus()); } else if (d.e) txForm(mine.tx().find(t => t.i === d.e), draw); else if (d.b) {
      // 保留畫面上那一版。別頁可能已復原、更改股數，再刪了一次。
      const shown = gone.find(t => t.i === d.b);
      const message = shown ? mine.changeDeleted(d.b, false, shown) : '找不到原紀錄，請重新確認';
      toast(message || '已復原');
      draw();
    } else if (b.id === 'more') { show += 50; draw(); }
  };
  await draw(); return () => { dead = true; };
}
