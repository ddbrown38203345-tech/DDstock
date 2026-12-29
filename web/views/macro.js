// 總經風向：美元、利率、信用、恐慌這五項是順風還是逆風，過去同樣的情況台股後來怎樣。只用來提醒風險，不影響紅綠燈
import { $, esc, load, n, pc, md } from '../util.js';
import { economyNotes, bindEconomy } from './economy-open.js';
import { MACRO, BANDS, WIN, AHEAD, CASES, CASE_COLS } from '../core/macro.js';
import { bars, spark, tint } from '../charts.js';
import { subnav, say, how, easyNote } from './parts.js';

const SIGN = { 1: ['順風', 'keep'], 0: ['沒有方向', ''], '-1': ['逆風', 'cut'] }, BAND = Object.fromEntries(BANDS.map(b => [b[0], b[3]]));
const TODO = { b: '新買的部位小一點，停損先設好，不要用融資。', c: '照平常的規則就好，留意逆風有沒有變多。', d: '好壞互相抵消，照平常的規則就好。', e: '大環境沒有扯後腿，但每一檔還是要設停損。', f: '大環境沒有扯後腿，但每一檔還是要設停損。' };
// 順風幾項、逆風幾項，用文字說。首頁也用這一句
export const windWord = list => { const g = list.filter(v => v > 0).length, b = list.filter(v => v < 0).length; return [b && `${b} 項逆風`, g && `${g} 項順風`].filter(Boolean).join('、') || '都沒有明顯方向'; };
// 過去同樣狀態的一句話：r＝[天數, 平均漲跌, 中途大跌的比例]
const odds = (r, b) => r ? `中途跌超過 5% 的機率是 <b>${n(r[2])}%</b>，平常是 ${n(b[2])}%` : '';
const moved = (x, D) => D.way === 'lv' ? `${D.lo} 以下算平靜，${D.hi} 以上算恐慌。` : `和 ${WIN} 個交易日前比，${x.chg >= 0 ? (D.way === 'dif' ? '升' : '漲') : (D.way === 'dif' ? '降' : '跌')}了 ${n(Math.abs(x.chg), D.way === 'dif' ? 2 : 1)}${D.way === 'dif' ? ' 個百分點' : '%'}。`;

export default async function (box) {
  const [M, m] = await Promise.all([load('macro'), load('market')]), D = Object.fromEntries(MACRO.map(x => [x.id, x])), L = m.light;
  if (!M.items.length) { box.innerHTML = `${subnav('market', 'macro')}<h1>總經風向</h1><p class="card" style="margin-top:14px">這次沒有取得美元、利率這些資料，下次更新再看。</p>${economyNotes(M)}`; bindEconomy(box, M); return; }
  const now = M.bands[M.band], card = x => { const d = D[x.id], [w, t] = SIGN[x.s], r = x.st[x.s]; return `<section class="card"><div class="row between"><h3>${esc(d.name)}</h3><span class="tag ${t}">${w}</span></div><div class="row between" style="margin-top:6px"><b class="price num">${n(x.v, d.dp)}${d.unit}</b>${spark(x.spark, 120, 34, 'var(--mute)')}</div><p style="margin-top:6px"><b>${esc(x.s > 0 ? d.good : x.s < 0 ? d.bad : d.flat)}。</b>${moved(x, d)}</p><p class="mute">${esc(d.why)}</p>${r ? `<p class="pro" style="margin-top:6px"><small>過去${x.s ? `是${w}` : '沒有方向'}的時候，台股 ${AHEAD} 天內${odds(r, x.base).replaceAll('<b>', '').replaceAll('</b>', '')}。</small></p>` : ''}${d.link ? `<p style="margin-top:6px"><a href="#${d.link}">看走勢圖</a>${x.id === 'vix' && M.vix ? '　<a href="#i-VIX/ok">拿來抓買賣點準不準</a>' : ''}</p>` : ''}</section>`; };
  const top = Math.max(...Object.values(M.bands).filter(Boolean).map(r => r[2]), M.base?.[2] || 0, 40), shade = tint(45), wk = M.hist.filter((r, i, a) => r[1] != null && (a.length - 1 - i) % 5 === 0);
  box.innerHTML = `${subnav('market', 'macro')}<h1>總經風向</h1>
  <section class="card" style="margin-top:14px">${say(`${M.n < 5 ? `只拿到 ${M.n} 項資料：` : ''}${BAND[M.band]}（${windWord(M.items.map(x => x.s))}）`)}<p>${now ? `過去也是這種情況的時候，台股接下來 ${AHEAD} 個交易日裡，${odds(now, M.base)}。` : ''}${TODO[M.band]}</p><p class="mute" style="margin-top:6px">這一頁猜不準漲跌，只能提醒你現在的風險比平常大還是小。要不要進場，還是看<a href="#i-TWII/why">大盤燈號</a>（現在是${esc(L.name)}）。</p></section>
  <div class="links" style="margin-top:10px"><a href="#buy"><b>風向猜不準，那要怎麼買？ ›</b><small>每月固定買、一次買、等大跌，用歷史比一次</small></a></div>
  ${economyNotes(M)}
  <h2>五項指標</h2><div class="grid">${M.items.map(card).join('')}</div><small>${md(M.asOf)} 美國收盤。</small>
  <h2>這樣分，有沒有用</h2><div class="card"><table class="prob"><thead><tr><th>當時的風向</th><th>${AHEAD} 天內跌超過 5% 的機率</th><th>${AHEAD} 天後<wbr>平均</th></tr></thead><tbody>${BANDS.filter(([k]) => M.bands[k]).map(([k, , , t]) => { const r = M.bands[k]; return `<tr${k === M.band ? ' class="on"' : ''}><td><b>${t}</b>${k === M.band ? '<br><small>現在</small>' : ''}</td><td><span class="row between"><small>${n(r[0])} 天</small><b class="num">${n(r[2])}%</b></span><span class="track" role="img" aria-label="${n(r[2])}%，平常 ${n(M.base[2])}%"><i style="width:${r[2] / top * 100}%"></i><u style="left:${M.base[2] / top * 100}%"></u></span></td><td class="num">${pc(r[1], 1)}</td></tr>`; }).join('')}</tbody></table>${how(`從 ${esc(M.from)} 到現在，每天都算一次。橘色長條是那種風向時的機率，直線是平常的機率（${n(M.base[2])}%）。逆風多的時候，中途大跌的機會明顯比較高；但「${AHEAD} 天後平均」差不多，代表猜不準漲跌。這些日子常常連在一起，所以實際上只有 ${n(M.eps?.b || 0)} 段不同的「逆風多」，不要當成很精準的數字。`, '這張表怎麼看')}</div>
  <h2>過去一年的風向</h2><div class="card"><div id="mh"></div><small>零以上是順風比較多，零以下是逆風比較多。每 5 個交易日一根。</small></div>
  <h2>不同的情況，什麼會漲、什麼會跌</h2><p class="mute">每一格是那段期間真實的漲跌（%）。同樣的情況，下次的結果不一定一樣。</p>
  <div class="card scroll" style="margin-top:10px"><table class="heat fitc"><thead><tr><th>情況</th>${CASE_COLS.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${CASES.map(c => { const r = M.cases?.find(x => x.id === c.id)?.r || []; return `<tr><td><b>${esc(c.name)}</b></td>${CASE_COLS.map((_, i) => r[i] == null ? '<td class="num na">—</td>' : `<td class="num" style="background:${shade(r[i])}">${Math.round(r[i]) > 0 ? '+' : ''}${n(r[i])}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
  <details class="card" style="margin-top:10px"><summary>每一種情況是什麼意思</summary><dl class="kv">${CASES.map(c => `<dt>${esc(c.name)}</dt><dd>${esc(c.what)}<br><small>表格裡用的是${esc(c.when)}（${esc(c.from)} 到 ${esc(c.to)}）。</small></dd>`).join('')}</dl></details>
  <h2>怎麼用這一頁</h2><div class="card"><ol class="steps" style="margin-top:0"><li><b>先看燈號，再看風向。</b>燈號是台股自己的狀況，風向是國外的大環境。</li><li><b>兩個都不好，就少買一點。</b>逆風多的時候，把每一筆的金額減半，比猜會跌到哪裡有用。</li><li><b>大跌的時候，常常什麼都一起跌。</b>2020 年 3 月最慌的 10 天，連黃金和公債都跌，只有美元漲。所以保命的是現金，不是買很多種東西。</li></ol><p style="margin-top:12px"><a class="btn" href="#crash">看歷史上的大跌</a></p></div>
  <div style="margin-top:14px">${how(`美元指數、信用風險：和 ${WIN} 個交易日前比，漲跌超過 2% 才算有方向。10 年期利率要動 0.3 個百分點、短期利率要動 0.2 個百分點。恐慌指數看高低。五項一樣重，順風加 1 分、逆風扣 1 分。門檻都用整數，沒有為了讓過去的成績好看去調。台股收盤的時候美股還沒開盤，所以歷史都用前一天的美國收盤來算。資料來自 Yahoo Finance。`)}</div>${easyNote('每一項指標過去的成績')}`;
  bindEconomy(box, M);
  bars($('#mh', box), wk, { h: 150, label: '過去一年每週的總經風向分數', x: r => r[0], color: r => r[1] < 0 ? 'var(--orange)' : 'var(--good)', tip: r => `<b>${r[1] > 0 ? '+' : ''}${r[1]} 分</b>　${esc(r[0])}` });
}
