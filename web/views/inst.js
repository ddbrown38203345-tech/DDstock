// 三大法人：外資、投信、自營商今天買還是賣、錢搬到哪個族群、買賣最多的股票同時發生了什麼事，還有外資期貨和散戶融資
// 全部照固定規則從官方數字算出來，不需要人或 AI 每天整理
import { $, $$, esc, load, n, md, delta, money, go, pc, trail, press, onDay } from '../util.js';
import { fillActivity } from './activity-open.js';
import { bars, line } from '../charts.js';
import { facts, flowBy } from '../core/why.js';
import { subnav, say, how, easyNote } from './parts.js';

const WHO = ['外資', '投信', '自營商'], amt = v => `${n(Math.abs(v), Math.abs(v) < 10 ? 1 : 0)} 億`, side = v => v >= 0 ? '買' : '賣';
// 一句話：今天誰在買、近五天的方向，再加上外資期貨
export function gist(F) {
  const r = F.inst.at(-1)?.[1]; if (!r) return null; const s5 = i => F.inst.slice(-5).reduce((s, x) => s + (x[1][i] || 0), 0), f5 = s5(0), t5 = s5(1), fut = F.fut.at(-1)?.[1], old = F.fut.at(-6)?.[1];
  const head = `外資${onDay(F.inst.at(-1)[0])}${side(r[0])}超 ${amt(r[0])}，投信${side(r[1])}超 ${amt(r[1])}`, both = r[0] < 0 === f5 < 0 ? `近 5 天外資也是${side(f5)}超，共 ${amt(f5)}` : `不過近 5 天外資是${side(f5)}超，共 ${amt(f5)}`;
  const f = fut == null ? '' : `外資在台指期的${fut < 0 ? '空單比多單多' : '多單比空單多'} ${n(Math.abs(fut))} 口${old == null || Math.abs(fut - old) < 2000 ? '' : fut < old ? '，這 5 天又往看跌的方向加' : '，這 5 天往看漲的方向移'}。`;
  return { head, text: `${both}，投信${side(t5)}超 ${amt(t5)}。${f}`, tone: f5 < 0 && fut < 0 ? '外資現貨和期貨同時偏空，先把持股比例顧好。' : f5 > 0 && fut > 0 ? '外資現貨和期貨同時偏多。' : '' };
}

// 法人為什麼買賣：不會每天變的知識。怎麼看出來那一句，講的都是在這個網站查得到的
const WHY = [
  ['看好或看壞公司', '營收、訂單或財報變了，研究報告跟著調高或調低。', '月營收年增明顯變化、同族群一起動、投信連續買或賣好幾天。'],
  ['指數換股', '追蹤指數的基金一定要照名單買賣，跟看不看好無關。MSCI 在 2、5、8、11 月調整，0050 這類 ETF 每季或每半年換一次。', '只有一天特別大、量集中在尾盤，隔天就停了。'],
  ['ETF 有人申購或贖回', '投信的買賣超包含自家發行的 ETF。很多人買高股息 ETF，投信就會被動買進成分股。', '同一檔 ETF 的成分股，同一天一起被買超。'],
  ['季底作帳', '投信在每季最後幾週，常被觀察到加碼手上持股多的中小型股，讓季報好看一點；季初有時反過來。', '發生在 3、6、9、12 月中下旬，集中在投信本來就買很多的股票。'],
  ['匯率', '台幣貶值時，外資就算股價沒跌也會賠匯差，有時會一起賣出大型股。', '外資賣的多是權值股，而且台幣同時在貶值，到<a href="#macro">總經風向</a>看匯率。'],
  ['避險', '外資可能一邊買股票、一邊在期貨放空，賺的是價差，不是看漲。自營商發行權證後，也要跟著買賣股票避險。', '現貨買超、但台指期空單也增加；自營商單日買超很大，隔天又賣掉。'],
  ['除權息', '外資領股利要扣稅，有些會在除息前先賣、除息後再買回來。', '賣超集中在除息前幾天，日期在<a href="#cal">行事曆</a>。'],
  ['停利或停損', '漲太多先賣一部分，或是跌破他們自己設的停損。', '股價在一年高點附近或剛大跌、量很大、連續賣好幾天。'],
];
const clock = t => new Date(t).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export default async function (box) {
  const [m, S, tt] = await Promise.all([load('market'), load('stocks'), load('themes').catch(() => ({ themes: [] }))]), F = m.flows, last = F.inst.at(-1), G = gist(F), sum = (i, k) => F.inst.slice(-k).reduce((s, r) => s + r[1][i], 0);
  const rows = S.rows.filter(r => r.ind !== 'ETF'), st = { by: 'ind', d: '1' }, name = Object.fromEntries(tt.themes.map(t => [t.id, t.name])), tags = r => (r.th || '').split(' ').filter(Boolean), members = {}; for (const r of rows) for (const t of tags(r)) (members[t] ??= []).push(r);
  box.innerHTML = `${subnav('market', 'inst')}<h1>三大法人買什麼</h1>
  ${last ? `<div class="card" style="margin-top:14px">${say(G.head)}<p>${G.text}${G.tone}</p>${how('外資是國外的基金和券商，投信是國內的基金公司，自營商是券商自己的錢。證交所和櫃買中心下午公布，隔天可能再修正，所以和新聞寫的數字會差一點。法人買超不等於隔天會漲，要和趨勢、停損一起看。', '這些數字怎麼看')}</div>
  <div class="kpis pro" style="margin-top:12px">${WHO.map((x, i) => `<div><small>${x}　${md(last[0])}</small><b>${money(last[1][i], 1)} 億</b><small>近 5 日 ${money(sum(i, 5), 0)} 億</small></div>`).join('')}${F.fut.length ? `<div><small>外資台指期淨部位</small><b class="num">${n(F.fut.at(-1)[1])} 口</b><small>前一日 ${n(F.fut.at(-2)?.[1])} 口</small></div>` : ''}${F.margin.length ? `<div><small>散戶融資餘額</small><b class="num">${n(F.margin.at(-1)[1])} 億</b><small>20 日 ${pc((F.margin.at(-1)[1] / F.margin.at(-21)?.[1] - 1) * 100)}</small></div>` : ''}</div>
  <p class="mute" style="margin-top:10px">法人資料到 ${md(last[0])}${m.generatedAt ? `，網站 ${clock(m.generatedAt)} 更新` : ''}。每個交易日傍晚自動更新，沒有用到 AI，<a href="#inst" data-to="auto">看怎麼做到的</a>。${last[0] < m.asOf ? `股價已經到 ${md(m.asOf)}，法人的數字公布後會自己補上。` : ''}</p>` : '<p class="card">三大法人資料這次沒有取得。</p>'}
  ${m.activity ? '<div data-activity><p class="mute">正在讀取分市場統計…</p></div>' : ''}
  <h2>錢搬到哪裡</h2><div class="row" style="gap:10px"><span class="seg" role="group" aria-label="怎麼分"><button data-by="ind" aria-pressed="true">產業</button><button data-by="th" aria-pressed="false">族群</button></span><span class="seg" role="group" aria-label="哪一段時間"><button data-d="1" aria-pressed="true">最近一天</button><button data-d="5" aria-pressed="false">近 5 天</button></span></div><p class="mute" style="margin-top:6px">外資加投信的買賣超，用股數乘以收盤價估算。</p><div class="grid" id="flow" style="margin-top:10px"></div>
  <h2>${onDay(m.asOf)}買賣最多的股票</h2><p class="mute">每檔下面列的是<b>同一段時間也發生的事</b>，都查得到，但不等於買賣的原因。法人不會公布為什麼買。</p>
  <div class="chips" id="rk" style="margin-top:8px"><button data-k="f" aria-pressed="true">外資</button><button data-k="t" aria-pressed="false">投信</button></div><div class="grid" id="rank" style="margin-top:10px"></div>${m.instN < m.total * 0.95 ? `<small>個股法人資料目前涵蓋 ${n(m.instN)}／${n(m.total)} 檔，其餘分批補齊。</small>` : ''}
  <h2>法人為什麼會買或賣</h2><p class="mute">常見的八種原因，還有怎麼看出來比較像哪一種。只有第一種是因為對公司的看法變了。</p><div class="shapes" style="margin-top:10px">${WHY.map(([t, a, b], i) => `<section class="card"><h3>${i + 1}. ${t}</h3><p style="margin-top:4px">${a}</p><p class="mute" style="margin-top:6px"><b>怎麼看出來</b>：${b}</p></section>`).join('')}</div>
  <div class="pro"><h2>每天買賣超（億元）</h2><div class="chips" id="who">${WHO.map((x, i) => `<button data-i="${i}" aria-pressed="${!i}">${x}</button>`).join('')}</div><div class="card" style="margin-top:10px"><div id="inst"></div></div>
  <div class="grid"><section><h2>外資台指期淨部位（口）</h2><div class="card"><div id="fut"></div><small>負數代表空單比多單多。看的是變化方向：快速往下代表避險或看跌。</small></div></section><section><h2>散戶融資餘額（億元）</h2><div class="card"><div id="mar"></div><small>借錢買股票的總額。指數跌、融資卻增加時要小心。</small></div></section></div>
  <p class="mute" style="margin-top:12px">想和指數一起看，到<a href="#i-TWII">大盤 K 線</a>把副圖換成外資、投信或期貨。想看千張大戶和股東人數，到<a href="#crowd">大戶與散戶</a>。</p></div>${easyNote('每天的數字，還有買賣超、台指期和融資的圖')}
  <h2 id="auto">這一頁怎麼自動更新</h2><div class="card">${say('全部由固定的程式抓資料、寫成句子，沒有用到 AI，也不需要有人每天整理。')}<ol class="steps"><li><b>抓資料</b>：每個交易日收盤後，GitHub 上的程式每 10 分鐘看一次官方資料，三大法人一公布就開始更新；最晚台灣時間 17:43 再跑一次。21:23 再跑一次，補上晚上才公布的融資。排程常會晚幾十分鐘。</li><li><b>檢查</b>：和官方收盤價、日期核對。對不上、日期不對，或少了一大塊，就不發布，網站留著上一份正確的。</li><li><b>寫成句子</b>：「連買 5 天」「同族群也被買超」都是比大小、數天數得到的，規則寫在程式裡，每次結果都一樣。</li><li><b>失敗會自己重試</b>：每天早上有另一支程式檢查，失敗的重新跑。還是修不好時，網頁上方會寫資料是舊的。</li></ol><p class="mute">「法人為什麼會買或賣」是不會每天變的知識，所以是寫好的文字；每天會變的都在它上面幾段。</p></div>`;
  if (m.activity) fillActivity($('[data-activity]', box), m.sources, load('activity'));
  const inst = i => { const e = document.createElement('div'); e.id = 'inst'; $('#inst', box).replaceWith(e); if (F.inst.length) bars(e, F.inst.map(r => [r[0], r[1][i]]), { label: '法人每日買賣超長條圖' }); }; inst(0); $$('#who button', box).forEach(b => b.onclick = () => { press(b.parentNode, b); inst(+b.dataset.i); });
  if (F.fut.length > 2) line($('#fut', box), F.fut, { label: '外資台指期淨部位折線圖' }); if (F.margin.length > 2) line($('#mar', box), F.margin, { label: '融資餘額折線圖' });
  function flow() {
    const th = st.by === 'th', L = flowBy(rows, th ? tags : r => [r.ind], st.d), most = Math.max(1e-9, ...L.map(z => Math.abs(z.v)));
    const row = (z, c) => `<li><div class="row between"><b>${th ? `<a href="#t-${esc(z.g)}">${esc(name[z.g] || z.g)}</a>` : esc(z.g)}</b><b>${money(z.v, 1)} 億</b></div><i style="width:${(Math.abs(z.v) / most * 100).toFixed(1)}%;background:var(--${c})"></i><small>${z.n} 檔裡 ${z.buy} 檔買超。${z.v > 0 ? '買' : '賣'}最多：${z.L.map(([r]) => `<a href="${go(r.id)}">${esc(r.name)}</a>`).join('、')}</small></li>`;
    const card = (h, a, c) => `<div class="card"><h3>${h}</h3>${a.length ? `<ul class="fl">${a.map(z => row(z, c)).join('')}</ul>` : '<p class="mute">沒有。</p>'}</div>`;
    $('#flow', box).innerHTML = L.length ? card('買超最多', L.filter(z => z.v > 0).slice(0, 5), 'up') + card('賣超最多', L.filter(z => z.v < 0).slice(-5).reverse(), 'dn') : '<p class="card">個股法人資料這次沒有取得。</p>';
  }
  const rank = k => {
    const c = k + '1', v = rows.filter(r => r[c]).sort((a, b) => b[c] - a[c]);
    const one = r => {
      const t = tags(r).find(t => members[t].length > 3), f = facts(r, k, { last: m.asOf, chg: m.index?.chg ?? null, group: t ? { name: name[t] || t, rows: members[t] } : { name: r.ind, rows: rows.filter(x => x.ind === r.ind) } });
      return `<li><div class="row between"><a href="${go(r.id)}"><b>${esc(r.name)}</b> <small>${esc(r.id)}</small></a><span class="row" style="gap:10px;flex-wrap:nowrap">${delta(r.chg)}<b>${money(r[c], 1)} 億</b></span></div>${f.length ? `<ul class="ft">${f.slice(0, 4).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="mute">沒有查到其他明顯的變化。</p>'}<details class="q" data-news="${esc(r.id)}"><summary>最近的新聞和公告</summary><div></div></details></li>`;
    };
    const card = (h, a, to) => `<div class="card"><h3>${h}</h3><ul class="fl wy">${a.map(one).join('')}</ul><p style="margin-top:10px"><a href="#rank/${to}">看完整排行，和上榜之後通常怎樣</a></p></div>`, up = v.filter(r => r[c] > 0).slice(0, 5), dn = v.filter(r => r[c] < 0).slice(-5).reverse();
    $('#rank', box).innerHTML = v.length ? card('買最多', up, k) + card('賣最多', dn, k + 'x') : '<p class="card">個股法人資料這次沒有取得。</p>'; trail.set([...up, ...dn].map(r => r.id));
  };
  // 打開才讀那一檔，不先載入十檔
  $('#rank', box).addEventListener('toggle', async e => {
    const d = e.target.closest?.('[data-news]'); if (!d?.open || d.dataset.ok) return; d.dataset.ok = 1; const el = $('div', d); el.innerHTML = '<p class="mute">讀取中…</p>';
    const s = await load('s/' + d.dataset.news).catch(() => null), L = [...(s?.news || []).slice(0, 3).map(x => [x[0], '公告', x[2]]), ...(s?.hl || []).slice(0, 4).map(x => [String(x[0]).slice(0, 10), x[2] || '新聞', x[1], x[3]])];
    el.innerHTML = L.length ? `<ul class="ft">${L.map(([t, a, b, u]) => `<li><small>${md(t)} ${esc(a)}</small>　${/^https:\/\//.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(b)}</a>` : esc(b)}</li>`).join('')}</ul>` : '<p class="mute">最近沒有新聞或公告。</p>';
  }, true);
  $$('[data-by],[data-d]', box).forEach(b => b.onclick = () => { press(b.parentNode, b); if (b.dataset.by) st.by = b.dataset.by; else st.d = b.dataset.d; flow(); });
  const jump = $('[data-to=auto]', box); if (jump) jump.onclick = e => { e.preventDefault(); $('#auto', box).scrollIntoView({ block: 'start' }); };
  flow(); rank('f'); $$('#rk button', box).forEach(b => b.onclick = () => { press(b.parentNode, b); rank(b.dataset.k); });
}
