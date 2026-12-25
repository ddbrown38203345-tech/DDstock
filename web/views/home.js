// 速報：今天能不能進場、我的持股與提醒、接下來的機率、大跌與轉強徵兆
import { $, esc, load, loadK, PACK, n, px, delta, money, store, act, go, all, fileOf, lists, alarms, flags, cls, trail } from '../util.js';
import { mini, spark } from '../charts.js';
import { probs, sigCard, warnBox, modeSwitch, easyNote, subnav } from './parts.js';
import { health } from '../core/health.js';
import { missing } from '../core/ledger.js';
import { mine as my, holdings } from '../book.js';
import { line, day, own } from './cal.js';
import { homeNews } from './news.js';

// 資料來源的代號 → 看得懂的名稱
const SRC = { news: '財經新聞', quotes: '收盤行情', company: '公司基本資料', bulletin: '公司公告', meetings: '股東會', halts: '停止融券', holidays: '休市日', directors: '董監持股', valuation: '本益比', revenue: '月營收', eps: '季報', flags: '注意與處置股', exdiv: '除權息', ratios: '毛利率', balance: '負債比', pledge: '董監質押', insider: '內部人轉讓', marginStock: '個股融資', instOTC: '上櫃法人', taiex: '大盤歷史', indexMonth: '大盤當月行情', otcIndex: '櫃買指數', totalInst: '三大法人', totalMargin: '融資餘額', futures: '外資期貨', tradingDates: '交易日曆', tdcc: '大戶持股分級', index2: '國際指數', us: '美股', k: '個股 K 線' };
const srcName = f => SRC[f.split('/')[0]];

export default async function (box) {
  const [m, tt, by, C, NW] = await Promise.all([load('market'), load('themes'), all(), load('cal').catch(() => null), load('news').catch(() => null)]), L = m.light, sig = (s, on) => m.signals.filter(g => g.side === s && !!g.on === on), risks = sig('risk', true), bulls = sig('bull', true);
  const H = await holdings(by, { themes: tt.themes }), pos = H.rows, ids = lists.ids(), al = alarms.all().filter(a => alarms.hit(a, by[a.id])), wrong = health({ rows: pos, capital: my.cap(), rules: my.rules(), light: L }).list.filter(x => x.ok === false), sum = k => pos.reduce((s, r) => s + r[k], 0);
  // 買進之後才分割或減資、還沒補記的：損益會不準，先提醒
  const late0 = pos.filter(p => by[p.id]?.sp?.some(s => s[0] > p.first)), cuts = late0.length ? missing(my.tx(), {}, m.asOf, store.get('skip', []), Object.fromEntries(await Promise.all(late0.map(async p => [p.id, await loadK(fileOf(p.id)).catch(() => null)])))) : [];
  const near = C ? own(C, new Set([...ids, ...pos.map(p => p.id)])) : [], ev = near.slice(0, 5);
  // 大盤看板：一眼看完指數、漲跌家數、法人與美股
  const X = Object.fromEntries(m.indices.map(i => [i.k, i])), inst = m.flows.inst.at(-1)?.[1] || [], fut = m.flows.fut.at(-1)?.[1], [up, dn] = m.updown || [], tile = (h, t, v, d = '') => `<a href="${h}"><small>${t}</small><b class="num">${v}</b><span class="num">${d}</span></a>`, idx = k => X[k] ? tile('#i-' + k, esc(X[k].name), n(X[k].c, 2), delta(X[k].chg)) : '';
  const share = up == null ? 0 : up / (up + dn || 1) * 100, board = `<div class="board">${idx('TPEX')}${up == null ? '' : tile('#map', '上漲／下跌家數', `<span class="up">${n(up)}</span>／<span class="dn">${n(dn)}</span>`, `<i class="ud" role="img" aria-label="上漲的占 ${n(share)}%"><i style="width:${share}%"></i></i>`)}${tile('#inst', '外資（億元）', money(inst[0], 0), fut == null ? '' : `<small>期貨 ${n(fut)} 口</small>`)}${tile('#inst', '投信（億元）', money(inst[1], 0), `<small>自營商 ${inst[2] > 0 ? '+' : ''}${n(inst[2])}</small>`)}${idx('SOX')}${idx('TSM')}</div>`;
  const miss = old => [...new Set(m.failures.filter(f => !!f.stale === old).map(f => srcName(f.name)).filter(Boolean))].join('、'), late = miss(true), none = miss(false), fresh = !store.get('hi', 0) && !ids.length && !pos.length;
  box.innerHTML = `${subnav('home', 'home')}
  <div class="hero"><section class="lamp l${L.level}"><div class="lamps" aria-hidden="true">${[0, 1, 2, 3].map(i => `<i class="${i === L.level ? 'on' : ''}"></i>`).join('')}</div><h1>${esc(L.name)}：${esc(L.title)}</h1><p>${esc(L.act)}</p><div><p>股票最多放資金的 <b>${L.max}%</b></p><div class="meter"><i style="width:${L.max}%"></i></div></div><small>市場溫度 ${n(L.score)} 分（滿分 100），這個燈號已維持 ${L.since} 個交易日。歷史上亮${esc(L.name)}後 20 天內，大盤跌超過 5% 的機率是 ${(L.fall * 100).toFixed(0)}%${L.id === 'green' ? '' : `，綠燈時是 ${(L.fallGreen * 100).toFixed(0)}%`}。${m.nextOpen ? `下一個交易日 ${esc(m.nextOpen)}。` : ''}</small><p class="motto">不一定賺很多，但風險控制一定做好</p></section>
  <a class="card tile" href="#i-TWII" style="text-decoration:none"><div class="row between"><div><small>加權指數　${esc(m.asOf)}</small><div class="price num">${n(m.index.close, 2)}</div></div><div style="text-align:right">${delta(m.index.chg)}<br><small>成交 ${n(m.index.amount)} 億</small></div></div><div id="ix" style="margin-top:8px"></div><div class="legend"><span><i style="background:#338ced"></i>月線</span><span><i style="background:#e76624"></i>季線</span><span>點這裡看日、週、月 K 線</span></div></a></div>
  <div class="card row lvi" id="lvh" style="margin-top:12px" hidden></div>
  ${board}
  ${fresh ? `<section class="card" id="hi" style="margin-top:14px"><h3>第一次使用，三步就好</h3><ol class="steps"><li><b>先看上面的燈號。</b>紅燈和橘燈時不要急著買，綠燈才放比較多資金。</li><li><b>在搜尋框輸入你的股票。</b>按「加入自選」，之後這一頁就會顯示它的燈號。</li><li><b>把持股記到<a href="#hold">我的持股</a>。</b>每天自動檢查有沒有違反風控規則。這裡只做紀錄，不會下單。</li></ol><div class="row" style="gap:8px 12px"><span>想看多少資訊？</span>${modeSwitch()}<small>之後隨時可以切換</small></div><p style="margin-top:12px"><button id="ok" class="main">知道了</button></p></section>` : ''}
  ${al.length ? `<h2>提醒</h2>${warnBox(al.slice(0, 6).map(a => ['serious', by[a.id].name, `${alarms.now(a, by[a.id])}，達到你設定的「${alarms.say(a)}」`]), { serious: '到了' })}<p style="margin-top:8px"><a class="btn" href="#watch">管理提醒</a></p>` : ''}
  ${pos.length ? `<h2>我的持股</h2><div class="kpis"><a href="#hold"><small>持股市值</small><b class="num">${n(sum('value'))}</b></a><a href="#hold"><small>未實現損益</small><b class="num ${cls(sum('pnl'))}">${sum('pnl') > 0 ? '+' : ''}${n(sum('pnl'))}</b></a><a href="#hold"><small>最近一天</small><b class="num ${cls(sum('today'))}">${sum('today') > 0 ? '+' : ''}${n(sum('today'))}</b></a></div>${warnBox([...cuts.map(x => ['serious', `${by[x.id].name}${x.q > 1 ? '分割' : '減資'}了，1 股變 ${+x.q.toFixed(4)} 股`, '你的紀錄還是之前的股數，損益會不準。到「我的持股」按一下就會換算好。']), ...wrong.slice(0, 5).map(x => [x.lv, x.name, x.why])], { critical: '立刻處理', serious: '要處理', warning: '留意' }) || '<div class="alert"><b class="good">很好</b><span>目前沒有違反你的風控規則。</span></div>'}<p style="margin-top:8px"><a class="btn" href="#hold">看完整健檢</a></p>` : ''}
  <div class="head"><h2>今日速報</h2>${modeSwitch()}</div><div class="card"><ul class="brief">${m.brief.map(b => `<li>${esc(b)}</li>`).join('')}</ul></div>
  ${homeNews(NW, by, [...new Set([...pos.map(p => p.id), ...ids])])}
  ${ids.length ? `<div class="head"><h2>自選股</h2><a href="#watch">看全部</a></div><div class="card scroll"><table><thead><tr><th>股票</th><th>收盤</th><th>漲跌</th><th>燈號</th></tr></thead><tbody>${ids.slice(0, 8).map(id => { const r = by[id]; return r ? `<tr data-go="${go(id)}"><td><a href="${go(id)}"><b>${esc(r.name)}</b> ${flags(r.w)}<br><small>${esc(id)}</small></a></td><td class="num ${cls(r.chg)}">${px(r.c)}</td><td>${delta(r.chg)}</td><td>${act(r.act, 1)}</td></tr>` : ''; }).join('')}</tbody></table></div>` : ''}
  ${ev.length ? `<div class="head"><h2>接下來的重要日子</h2><a href="#cal">看行事曆</a></div><div class="card"><ul class="next">${ev.map(e => { const x = day(e[0]); return line(e, C, `<b class="num">${x.date}<small>${x.when}</small></b>`); }).join('')}</ul></div>` : ''}
  <div class="grid"><section><h2>台股接下來會怎樣</h2><div class="card">${probs(m.fc)}</div></section>
  <section class="pro"><h2>市場溫度怎麼來的</h2><div class="card blocks">${m.blocks.map(b => `<div title="${esc(b.tip)}"><span>${esc(b.name)}</span><div class="bar"><i style="width:${b.v ?? 0}%"></i></div><b class="num" style="text-align:right">${b.v == null ? '—' : n(b.v)}</b></div>`).join('')}<small>${m.blocks.map(b => `${esc(b.name)}：${esc(b.tip)}`).join('；')}。65 分以上綠燈、50 以上黃燈、35 以上橘燈；跌破季線或年線時會強制降級。</small></div>
  <h2>其他指數</h2><div class="card"><table class="fit"><tbody>${m.indices.filter(x => x.k !== 'TWII').map(g => `<tr data-go="#i-${g.k}"><td><a href="#i-${g.k}">${esc(g.name)}<br><small>${esc(g.date)}</small></a></td><td>${spark(g.spark, 80, 26)}</td><td class="num">${n(g.c, 2)}</td><td>${delta(g.chg)}</td></tr>`).join('')}</tbody></table></div></section></div>
  <div class="grid"><section><h2>大跌徵兆：亮了 ${risks.length} 個</h2><div class="sig">${risks.map(sigCard).join('') || '<div class="card">目前沒有任何下跌徵兆亮起。</div>'}</div><details class="pro"><summary>沒有亮的 ${sig('risk', false).length} 個</summary><div class="sig">${sig('risk', false).map(sigCard).join('')}</div></details></section>
  <section><h2>轉強徵兆：亮了 ${bulls.length} 個</h2><div class="sig">${bulls.map(sigCard).join('') || '<div class="card">目前沒有任何轉強徵兆亮起。</div>'}</div><details class="pro"><summary>沒有亮的 ${sig('bull', false).length} 個</summary><div class="sig">${sig('bull', false).map(sigCard).join('')}</div></details></section></div>
  ${easyNote('市場溫度的算法、其他國際指數和沒有亮的徵兆')}
  ${late || none ? `<p class="mute" style="margin-top:20px">${late ? `這次沒有更新成功，先沿用前一次的：${esc(late)}。` : ''}${none ? `這次沒有取得，相關欄位會空白：${esc(none)}。` : ''}</p>` : ''}`;
  $('#ok', box)?.addEventListener('click', () => { store.set('hi', 1); $('#hi', box).remove(); });
  mini($('#ix', box), m.index.bars, { h: 210, count: 90, label: '加權指數近 90 日 K 線' });
  box.addEventListener('click', e => { if (e.target.closest('tr[data-go^="#s-"]')) trail.set(ids); });
  let gone = false, unlive = null; const today = new Date(Date.now() + 288e5).toISOString().slice(0, 10), rest = m.nextOpen && today > m.asOf && today < m.nextOpen; if (!PACK && !rest && store.get('fg', '')) import('../live.js').then(async M => { if (gone || !M.hasKey() || M.session(Date.now(), (C?.events || []).filter(e => e[1] === 'hol').map(e => e[0])) !== 'open') return; const [T, O] = await Promise.all(['IX_TWII', 'IX_TPEX'].map(k => loadK(k).catch(() => null))); if (gone) return; $('#lvh', box).hidden = false; unlive = M.liveIndex($('#lvh', box), { TWII: T?.bars, TPEX: O?.bars }, '<a class="btn" href="#live">看持股盤中狀況</a>'); }).catch(() => {});
  return () => { gone = true; unlive?.(); };
}
