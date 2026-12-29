// 歷史大跌：每一次跌多深、多久回來、跟著燈號會少賠多少，以及當時發生了什麼事
// 數字每次更新都用指數重算（core/macro.js 的 drops），故事是長期不變的靜態檔（know/crash.json）
import { $, esc, load, loadK, know, n, pc, store } from '../util.js';
import { BESIDE } from '../core/macro.js';
import { LEVELS } from '../core/market.js';
import { line } from '../charts.js';
import { subnav, say, how, easyNote } from './parts.js';

const D = d => d.replaceAll('-', '/'), mid = a => { const s = [...a].sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; }, NAME = Object.fromEntries(BESIDE);
// 天數換成好懂的說法
const span = d => d < 45 ? `${n(d)} 天` : d < 700 ? `${n(d / 30.4)} 個月` : `${n(d / 365, 1)} 年`;
const SITE = [['cna.com.tw', '中央社'], ['twse.com.tw', '證交所'], ['cbc.gov.tw', '中央銀行'], ['federalreserve', '美國聯準會'], ['imf.org', '國際貨幣基金'], ['worldbank', '世界銀行'], ['bis.org', '國際清算銀行'], ['wikipedia', '維基百科'], ['ltn.com.tw', '自由時報'], ['udn.com', '聯合新聞網'], ['ctee.com.tw', '工商時報'], ['tvbs', 'TVBS'], ['pts.org.tw', '公視'], ['taipeitimes', 'Taipei Times'], ['reuters', '路透社'], ['yahoo', 'Yahoo'], ['who.int', '世界衛生組織'], ['sec.gov', '美國證管會'], ['whitehouse', '美國白宮'], ['ustr.gov', '美國貿易代表署'], ['stats.gov.cn', '中國統計局'], ['csrc.gov.cn', '中國證監會'], ['boj.or.jp', '日本央行'], ['ecb.europa', '歐洲央行'], ['europa.eu', '歐盟'], ['fdic.gov', '美國存保公司'], ['ndc.gov.tw', '國發會'], ['fsc.gov.tw', '金管會'], ['apple.com', '蘋果公司'], ['eia.gov', '美國能源署']];
export const site = u => { let h = ''; try { h = new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } return SITE.find(([k]) => h.includes(k))?.[1] || h; };
// 來源連結：同一個網站只列一次，最多五個
export const links = (src = []) => { const s = new Set(); return src.filter(u => { const k = site(u); if (!/^https:\/\//.test(u) || !k || s.has(k)) return false; s.add(k); return true; }).slice(0, 5).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(site(u))}</a>`).join('、'); };

export default async function (box, _, sub) {
  const [M, S] = await Promise.all([load('macro'), know('crash').catch(() => ({ rows: {} }))]), all = M.drops || [], x = sub && all.find(d => d.id === sub);
  if (!all.length) { box.innerHTML = `${subnav('learn', 'crash')}<h1>歷史大跌</h1><p class="card" style="margin-top:14px">這份資料裡沒有跌超過 15% 的紀錄。</p>`; return; }
  if (sub === 'y1990' && S.rows.y1990) return story(box, { id: 'y1990', name: '1990 年泡沫破裂', top: ['1990-02-12', 12682], low: ['1990-10-12', 2485], fall: -80.4, days: 242, old: 1 }, S, all);
  return x ? story(box, x, S, all) : list(box, M, S, all);
}

function list(box, M, S, all) {
  const v = [...all].reverse(), R = all.filter(d => d.rule != null), won = R.filter(d => d.rule - d.fall >= 3), same = R.filter(d => d.rule - d.fall < 3), back = all.filter(d => d.back), years = (Date.parse(M.asOf) - Date.parse('1999-12-27')) / 864e5 / 365, avg = k => R.reduce((s, d) => s + d[k], 0) / R.length, late = all.filter(d => Math.abs(Date.parse(d.low[0]) - Date.parse(d.worst[0])) <= 14 * 864e5).length;
  box.innerHTML = `${subnav('learn', 'crash')}<h1>歷史大跌</h1><p class="lead">1999 年底到現在，加權指數從高點跌超過 15% 一共 ${all.length} 次，平均大約 ${n(years / all.length, 1)} 年一次。<b>以後還會有，只是沒有人知道哪一天。</b></p>
  <div class="kpis k3" style="margin-top:14px"><div><small>通常跌多少</small><b class="num dn">${pc(mid(all.map(d => d.fall)), 0)}</b><small>最深 ${pc(Math.min(...all.map(d => d.fall)), 0)}</small></div><div><small>多久跌到底</small><b class="num">${span(mid(all.map(d => d.days)))}</b><small>最久 ${span(Math.max(...all.map(d => d.days)))}</small></div><div><small>多久漲回來</small><b class="num">${span(mid(back.map(d => d.back[1])))}</b><small>最久 ${span(Math.max(...back.map(d => d.back[1])))}</small></div></div><small>「通常」是把每一次排起來，取中間那一次。</small>
  <h2>跟著燈號調整，會少賠多少</h2><div class="card">${say(`算得出來的 ${R.length} 次裡，${won.length} 次少賠了`)}<p>股票比例照紅綠燈的上限調整（綠燈 80%、黃燈 55%、橘燈 30%、紅燈 10%），從高點到低點平均賠 ${n(-avg('rule'), 0)}%；全部抱著平均賠 ${n(-avg('fall'), 0)}%。${same.length ? `${same.map(d => esc(d.name)).join('、')}沒有比較好：${same.length > 1 ? '那幾次' : '那次'}是來來回回慢慢跌，燈號一直跟著進出。` : ''}</p>
  <p class="row" style="margin-top:14px"><label for="amt" style="margin:0">假設手上有</label><input id="amt" type="number" inputmode="numeric" min="0" step="10000" value="${esc(store.get('crash', 1000000))}" style="max-width:9.5em"><span>元的股票</span></p><div id="cmp" style="margin-top:8px"></div>
  ${how('這是用現在的燈號規則，回頭套到以前的指數，每調整一次扣 0.3% 的成本。以前沒有真的這樣做過，而且規則是現在訂的，實際上不會這麼準。代價是大漲的時候也會少賺，因為最多只放 80%。2000 年那次的資料太早，算不出當時的燈號。', '這個比較公平嗎')}</div>
  <h2>每一次發生了什麼事</h2><div class="card"><ul class="plays">${v.map(d => { const s = S.rows[d.id]; return `<li><div><a href="#crash/${d.id}"><b>${esc(d.name)}</b></a> <b class="num dn">${pc(d.fall, 0)}</b><small>${D(d.top[0])} 起，跌了 ${span(d.days)}，${d.back ? `再過 ${span(d.back[1])}漲回來` : '還沒漲回來'}</small>${s ? `<small>${esc(s.one)}</small>` : ''}</div>${s ? `<a class="btn" href="#crash/${d.id}" aria-label="看${esc(d.name)}的經過">看經過</a>` : ''}</li>`; }).join('')}${S.rows.y1990 ? `<li><div><a href="#crash/y1990"><b>1990 年泡沫破裂</b></a> <b class="num dn">-80%</b><small>1990/02/12 起，8 個月跌掉八成。這是報紙上的盤中數字，本站的指數資料從 1999 年底開始</small></div><a class="btn" href="#crash/y1990" aria-label="看 1990 年泡沫破裂的經過">看經過</a></li>` : ''}</ul></div>
  <h2>${all.length} 次大跌，教我們的事</h2><div class="card"><ol class="steps" style="margin-top:0"><li><b>大跌之前，通常會先跌破季線。</b>${all.length} 次裡，指數第一次收在季線下面時，通常只跌了 ${n(-mid(all.filter(d => d.m60).map(d => d.m60[1])), 0)}%，後面還有一大段。${M.breaks ? `但反過來不成立：${M.breaks.n} 次跌破季線裡，後來三個月內又跌超過 10% 的只有 ${M.breaks.big} 次。所以跌破時先減一點，不用全部賣光。` : ''}</li><li><b>跌得越深，越難回來。</b>跌 30% 要漲 43% 才回本，跌 58% 要漲 140%。所以重點是不要賠太多，不是買在最低點。</li><li><b>借錢買股票的人，等不到漲回來。</b>跌兩三成就會被強迫賣出，後面漲多少都和他沒關係。</li><li><b>跌最兇的那天才賣，常常太晚。</b>${all.length} 次裡，單日跌最多的那天有 ${late} 次離最低點不到兩週；另外 ${all.length - late} 次是還會再跌。當下分不出是哪一種，所以要先想好跌到哪裡就走。</li></ol><p class="row" style="margin-top:12px;gap:8px"><a class="btn" href="#hold">看我的持股會賠多少</a><a class="btn" href="#risk">算這一筆該買幾股</a><a class="btn" href="#buy">大跌時停扣，划算嗎</a></p></div>`;
  const draw = () => {
    const a = Math.max(0, +$('#amt', box).value || 0), w = v => Math.min(100, -v / 60 * 100), won = v => v >= 1e8 ? `${n(v / 1e8, 2)} 億` : v >= 1e4 ? `${n(v / 1e4, v < 1e6 ? 1 : 0)} 萬` : n(v);
    $('#cmp', box).innerHTML = `<div class="two2">${v.filter(d => d.rule != null).map(d => `<div><div class="row between"><b>${esc(d.name)}</b><small>${d.lamp ? `跌 ${n(Math.max(0, -d.lamp[1]))}% 時轉${esc(LEVELS[d.lamp[2]].name)}` : '一直沒有轉燈號'}</small></div><div class="hb"><span>全部抱著</span><i><u style="width:${w(d.fall)}%;background:var(--axis)"></u></i><b class="num">${pc(d.fall, 0)}</b><small class="num">剩 ${won(a * (1 + d.fall / 100))}</small></div><div class="hb"><span>跟著燈號</span><i><u style="width:${w(d.rule)}%;background:var(--blue)"></u></i><b class="num">${pc(d.rule, 0)}</b><small class="num">剩 ${won(a * (1 + d.rule / 100))}</small></div></div>`).join('')}</div>`;
  };
  $('#amt', box).oninput = () => { store.set('crash', Math.max(0, +$('#amt', box).value || 0)); draw(); }; draw();
}

async function story(box, d, S, all) {
  const s = S.rows[d.id], v = [...all].reverse(), at = v.findIndex(x => x.id === d.id), prev = v[at - 1], next = at < 0 ? null : v[at + 1], P = (t, h) => h ? `<h2>${t}</h2><div class="card">${h}</div>` : '', L = a => `<ul class="dots">${a.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`, O = Object.entries(d.other || {});
  box.innerHTML = `${subnav('learn', 'crash')}<p><a href="#crash">← 全部的大跌</a></p><h1 style="margin-top:8px">${esc(d.name)}</h1>${s ? `<p class="lead">${esc(s.one)}</p>` : '<p class="lead">這一次還沒有整理經過，先看數字。</p>'}
  <div class="kpis" style="margin-top:14px"><div><small>從高點跌了</small><b class="num dn">${pc(d.fall, 1)}</b><small>${n(d.top[1])} → ${n(d.low[1])}</small></div><div><small>跌了多久</small><b class="num">${span(d.days)}</b><small>${D(d.top[0])} 到 ${D(d.low[0])}</small></div>${d.old ? '' : `<div><small>最慘的一天</small><b class="num dn">${pc(d.worst[1], 1)}</b><small>${D(d.worst[0])}</small></div><div><small>多久漲回來</small><b class="num">${d.back ? span(d.back[1]) : '還沒'}</b><small>${d.back ? `從低點算，${D(d.back[0])}` : `現在離高點還有 ${pc(d.now, 0)}`}</small></div>`}</div>
  ${d.old ? '<small>這是盤中最高到盤中最低，數字來自媒體報導。本站自己的指數資料從 1999 年底開始。</small>' : `<div class="card" style="margin-top:12px"><div id="cc"></div><small>高點當作 0，線往下是跌了幾 %。</small></div>`}
  ${s ? `<h2>發生了什麼事</h2><div class="card"><p>${esc(s.why)}</p><ul class="next" style="margin-top:10px">${s.flow.map(([a, t]) => `<li><b>${esc(D(a))}</b><span>${esc(t)}</span></li>`).join('')}</ul></div>` : ''}
  ${d.old ? '' : P('那時候的燈號會怎麼走', d.rule == null ? '<p>這一次的資料太早，算不出當時的燈號。</p>' : `${say(d.lamp ? `${D(d.lamp[0])} 轉成${esc(LEVELS[d.lamp[2]].name)}，那時跌了 ${n(Math.max(0, -d.lamp[1]), 1)}%` : '從頭到尾都沒有轉成橘燈或紅燈')}<p>照燈號調整股票比例，從高點到低點大約賠 ${n(-d.rule, 0)}%，全部抱著賠 ${n(-d.fall, 0)}%。${d.rule - d.fall < 3 ? '這一次燈號沒有幫上忙，因為是來來回回慢慢跌。' : ''}${d.m60 ? `指數在 ${D(d.m60[0])} 第一次收在季線下面，那時跌了 ${n(Math.max(0, -d.m60[1]), 1)}%。` : ''}</p><small>用現在的規則回頭算的，當時並沒有這個燈號。</small>`)}
  ${s ? P('跌之前有什麼徵兆', L(s.signs)) + P('誰跌最多', `<p>${esc(s.hurt)}</p>${s.held ? `<h3 style="margin-top:12px">誰比較撐得住</h3><p>${esc(s.held)}</p>` : ''}`) : ''}
  ${O.length ? P('同一段時間，別的東西怎麼走', `<div class="kpis in">${O.map(([k, p]) => `<div><small>${esc(NAME[k] || k)}</small><b class="num">${pc(p, 1)}</b></div>`).join('')}</div><small>「美元換台幣」是漲，代表台幣貶值。期間同樣是 ${D(d.top[0])} 到 ${D(d.low[0])}。</small>`) : ''}
  ${s ? P('很多人做錯的事', `<p>${esc(s.mistake)}</p>`) + P('學到什麼', L(s.lesson)) + P(d.back || d.old ? '後來怎麼漲回來' : '後來呢', `<p>${esc(s.back)}</p>`) : ''}
  <p class="row between" style="margin-top:20px">${prev ? `<a class="btn" href="#crash/${prev.id}">← ${esc(prev.name)}</a>` : '<span></span>'}${next ? `<a class="btn" href="#crash/${next.id}">${esc(next.name)} →</a>` : ''}</p>
  ${s ? `<p class="mute" style="margin-top:16px"><small>事件經過整理於 2026 年 12 月，請以原始資料為準。跌幅、天數和燈號由指數計算。參考來源　${links(s.src)}。</small></p>` : ''}`;
  if (d.old) return; const K = await loadK('IX_TWII').catch(() => null), el = $('#cc', box); if (!K || !el) return;
  const i = K.bars.findIndex(b => b[0] === d.top[0]), j = K.bars.findIndex(b => b[0] === d.low[0]); if (i < 0 || j < 0) return; const pad = Math.max(40, j - i), B = K.bars.slice(Math.max(0, i - 40), Math.min(K.bars.length, j + pad)), step = Math.max(1, Math.ceil(B.length / 260)), base = K.bars[i][4];
  line(el, B.filter((b, k) => k % step === 0 || k === B.length - 1 || b[0] === d.low[0] || b[0] === d.top[0]).map(b => [b[0], (b[4] / base - 1) * 100]), { h: 220, series: [{ k: 1, name: '離高點', color: 'var(--blue)' }], unit: '%', d: 1, zero: true, label: `${d.name}前後的加權指數走勢` });
}
