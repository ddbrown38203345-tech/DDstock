// 大戶與散戶：用法人買賣超、集保千張大戶、股東人數和融資，看籌碼往哪邊集中。不是券商分點資料
import { $, esc, load, n, md, px, delta, go, pc, press, store, trail } from '../util.js';
import { EDGE, LISTS, SIDE, byGroup, crowd, pickBy } from '../core/crowd.js';
import { subnav, listTable, sortRows, turn, wideBtn, how, easyNote, EASY } from './parts.js';

const sg = (v, d, u) => v == null ? '' : `${v > 0 ? '+' : ''}${n(v, d)}${u}`, mark = v => v == null ? '<span class="mute">無資料</span>' : v > 0 ? '<b class="up">偏大戶</b>' : v < 0 ? '<b class="dn">偏散戶</b>' : '<span class="mute">沒變化</span>';
export const NOT = '這不是券商分點資料，看不到是哪一家券商、哪一個人在買。';
// 個股頁用的卡片
export function crowdCard(r, cost = '') {
  const c = crowd(r); if (!c.n) return ''; const [t, tone] = SIDE[c.k];
  return `<section class="card"><div class="row between"><h3>大戶還是散戶在買</h3><b class="${tone}">${t}</b></div><table class="rows cw"><tbody>${c.rows.map(x => `<tr><td>${x.name}<br><small>${esc(x.text)}</small></td><td>${mark(x.v)}</td></tr>`).join('')}</tbody></table>${cost}${how(`${c.rows.map(x => `<b>${x.name}</b>：${x.how}`).join('<br>')}<br>至少兩項有資料才下結論，偏大戶和偏散戶互相抵銷後差兩項以上才算有方向。${NOT}門檻是本站訂的，只描述已經發生的事，不代表接下來會漲或跌。<a href="#crowd">看全部股票</a>`)}</section>`;
}

const ASK = [
  ['為什麼不能直接看「主力進出」', '主力進出是用每家券商分公司的買賣（分點資料）算的。證交所只讓人在網頁上一檔一檔查，還要輸入驗證碼；整批的資料要付錢買。本站不花錢、也不繞過驗證碼，所以改用這四種免費又公開的數字。櫃買中心有公布當天最熱門 30 檔的整家券商買賣量，在個股的「籌碼」分頁看得到。'],
  ['千張大戶增加，一定是好事嗎', '不一定。大股東把股票從自己名下轉到公司名下、可轉債換成股票、股東會前把借出去的股票收回來，都會讓數字跳一下，跟看好後市沒有關係。一週跳好幾個百分點，先去看公司公告。'],
  ['為什麼融資增加算「偏散戶」', '外資和投信不能用融資買股票，借錢買的多半是一般人。融資暴增又遇到股價下跌，券商會要求補錢，補不出來就會被強迫賣掉，跌得更快。'],
  ['這個能拿來決定買賣嗎', '不能單獨用。它的好處是提醒你「股價在漲，但籌碼在散」這種不一致的時候。要買之前一樣先看兩大條件、趨勢，並且先訂好停損。'],
];

export default async function (box) {
  const S = await load('stocks'), rows = S.rows, tt = await load('themes').catch(() => ({ themes: [] })), name = Object.fromEntries(tt.themes.map(t => [t.id, t.name])), st = { k: 'in', sort: '', dir: -1, by: 'th', ...store.get('crowd', {}) }; if (!LISTS[st.k]) st.k = 'in'; let count = 30;
  const has = rows.filter(r => r.bw != null).length, lend = rows.filter(r => r.m5 != null).length, all = Object.fromEntries(Object.keys(LISTS).map(k => [k, pickBy(rows, k)]));
  box.innerHTML = `${subnav('market', 'crowd')}<div class="row between"><h1>大戶與散戶</h1>${wideBtn()}</div><p class="lead">股票現在往大戶集中，還是往散戶分散？用四種官方免費公布的數字一起看：<b>法人買賣超、千張大戶持股、股東人數、融資</b>。${NOT}</p>
  <p class="mute" style="margin-top:6px">${md(S.asOf)} 收盤。法人每天更新，融資晚上更新，大戶和股東人數由集保每週公布一次。</p>${has ? '' : `<p class="alert info"><b class="info">知道一下</b><span>集保每週才公布一次，要存滿兩週才能比，所以大戶和股東人數現在是空的。先用法人和融資，兩項同方向才列；融資的歷史補好了 ${n(lend)} 檔，每天自動增加。</span></p>`}
  <div class="chips slide" id="ks" role="group" aria-label="看哪一種" style="margin-top:14px">${Object.entries(LISTS).map(([k, [t]]) => `<button data-k="${k}" aria-pressed="${k === st.k}">${t}（${all[k].length}）</button>`).join('')}</div><p class="mute" id="kt" style="margin-top:8px"></p><div id="out" aria-live="polite" style="margin-top:8px"></div>
  <div class="row between" style="margin-top:24px"><h2 style="margin:0">哪些族群正在集中</h2><span class="seg" id="gb" role="group" aria-label="怎麼分"><button data-b="th" aria-pressed="${st.by === 'th'}">族群</button><button data-b="ind" aria-pressed="${st.by === 'ind'}">產業</button></span></div><p class="mute" style="margin-top:4px">「集中的檔數」減「分散的檔數」，占這一群的比例。至少五檔有資料才列。</p><div class="grid" id="gs" style="margin-top:10px"></div>
  <h2>常見的疑問</h2>${ASK.map(([q, a]) => `<details class="card" style="margin-top:10px"><summary>${q}</summary><p style="margin-top:8px">${a}</p></details>`).join('')}
  <p class="mute" style="margin-top:12px">門檻是本站訂的：法人占成交量 3%、大戶一週 ${EDGE.bw} 個百分點、股東人數一週 ${EDGE.hw}%、融資 5 天 ${EDGE.m5}%。成交 3,000 萬元以上的股票才列入，ETF 不算。</p>`;
  const cols = [['c', '收盤', r => px(r.c), null, 'a'], ['chg', '漲跌', r => delta(r.chg), null, 'b'], ['r5', '近 5 天', r => pc(r.r5, 1), null, 'c'], ['cs', '偏大戶', r => `${r.cw.sum > 0 ? '+' : ''}${r.cw.sum}／${r.cw.n}`, null, 'c'], ['bw', '大戶一週', r => sg(r.bw, 2, ''), null, 'pro'], ['hw', '人數一週', r => sg(r.hw, 1, '%'), null, 'pro'], ['m5', '融資 5 天', r => sg(r.m5, 1, '%'), null, 'pro m'], ['bg', '千張大戶', r => r.bg == null ? '' : `${n(r.bg, 1)}%`, null, 'pro m']];
  function draw() {
    store.set('crowd', st); $('#kt', box).textContent = LISTS[st.k][2]; const L = st.sort ? sortRows([...all[st.k]], cols, st) : [...all[st.k]].sort((a, b) => Math.abs(b.cs) - Math.abs(a.cs) || b.amt - a.amt); trail.set(L.map(r => r.id));
    $('#out', box).innerHTML = L.length ? `${listTable({ cols, rows: L.slice(0, count), st, href: r => go(r.id), easy: EASY })}${L.length > count ? `<p class="pro" style="margin-top:10px"><button data-more="1">再看 30 檔（共 ${n(L.length)} 檔）</button></p>` : ''}${L.length > EASY ? easyNote(`第 ${EASY + 1} 名以後的股票`) : ''}` : `<p class="card">現在沒有符合的股票。${has ? '' : '資料還在累積，可以先看<a href="#inst">三大法人買什麼</a>。'}</p>`;
  }
  function groups() {
    const G = byGroup(rows, st.by === 'th' ? r => (r.th || '').split(' ').filter(Boolean) : r => [r.ind]), T = (t, L, c) => `<div class="card"><h3>${t}</h3>${L.length ? `<table class="fit"><tbody>${L.map(g => `<tr><td>${st.by === 'th' ? `<a href="#t-${esc(g.g)}">${esc(name[g.g] || g.g)}</a>` : esc(g.g)}<br><small>${g.n} 檔：集中 ${g.in}、分散 ${g.out}</small></td><td class="num ${c}">${g.net > 0 ? '+' : ''}${n(g.net)}%</td></tr>`).join('')}</tbody></table>` : '<p class="mute">沒有。</p>'}</div>`;
    $('#gs', box).innerHTML = T('往大戶集中', G.filter(g => g.net > 0).slice(0, 6), 'up') + T('往散戶分散', G.filter(g => g.net < 0).slice(-6).reverse(), 'dn');
  }
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.k && LISTS[d.k]) { st.k = d.k; st.sort = ''; count = 30; press(b.parentNode, b); draw(); } else if (d.sort) { turn(st, d.sort); draw(); $(`#out [data-sort="${d.sort}"]`, box)?.focus({ preventScroll: true }); } else if (d.more) { count += 30; draw(); } else if (d.b) { st.by = d.b; press(b.parentNode, b); store.set('crowd', st); groups(); } });
  draw(); groups();
}
