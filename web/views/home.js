// 速報：先看今天能不能買，再看自己的股票要不要處理，然後才是盤面、新聞和接下來的日子。燈號的算法和機率表在大盤頁
import { $, esc, load, loadK, PACK, n, px, pc, delta, money, store, act, go, all, lists, alarms, cls, trail, chipWord, ixHref, md, twDay, twTime, settings, amt, veil } from '../util.js';
import { mini, spark } from '../charts.js';
import { priority, warnBox, oneMonth, subnav, listTable, easyNote, homeOrder } from './parts.js';
import { canInstall, install } from '../pwa.js';
import { health } from '../core/health.js';
import { openWord, restDays, when } from '../core/dates.js';
import { mine as my, holdings } from '../book.js';
import { lookHTML } from '../prefs.js';
import { line, own } from './cal.js';
import { homeNews } from './news.js';
import { blink, follow, indexHTML, live, usNow } from '../board.js';
import { breadth, holdNow, nowRows } from '../core/day.js';
import { guard, mood, moodNow } from '../core/guide.js';
import { pal } from '../sprite.js';

// 資料來源的代號 → 看得懂的名稱
const SRC = { open: '公開補充資料（詳見關於）', etf: 'ETF 基本資料', news: '財經新聞', quotes: '收盤行情', company: '公司基本資料', bulletin: '公司公告', meetings: '股東會', halts: '停止融券', holidays: '休市日', directors: '董監持股', valuation: '本益比', revenue: '月營收', eps: '季報', flags: '注意與處置股', exdiv: '除權息', ratios: '毛利率', balance: '負債比', pledge: '董監質押', insider: '內部人轉讓', marginStock: '個股融資', instOTC: '上櫃法人', taiex: '大盤歷史', indexMonth: '大盤當月行情', otcIndex: '櫃買指數', totalInst: '三大法人', totalMargin: '融資餘額', futures: '外資期貨', tradingDates: '交易日曆', tdcc: '大戶持股分級', index2: '國際指數', us: '美股', k: '個股 K 線' };
const srcName = f => SRC[f.split('/')[0]];

export default async function (box) {
  const [m, tt, by, C, NW] = await Promise.all([load('market'), load('themes'), all(), load('cal').catch(() => null), load('news').catch(() => null)]), L = m.light, T = twDay(), lit = s => m.signals.filter(g => g.side === s && g.on).length, phone = matchMedia('(max-width:760px)').matches;
  const H = await holdings(by, { themes: tt.themes }), pos = H.rows, ids = lists.ids(), al = alarms.all().filter(a => alarms.hit(a, by[a.id])), cap = my.cap(), wrong = health({ rows: pos, capital: cap, rules: my.rules(), light: L }).list.filter(x => x.ok === false), sum = k => pos.reduce((s, r) => s + r[k], 0);
  const ev = C ? own(C, new Set([...ids, ...pos.map(p => p.id)])).slice(0, 4) : [], one = oneMonth(m.fc), paid = sum('paid'), pnl = sum('pnl'), next = openWord(m.asOf, m.nextOpen, T, twTime());
  const X = Object.fromEntries(m.indices.map(i => [i.k, i])), nite = X.SOX && X.SOX.date >= m.asOf ? `<a class="nite" href="#us"><span>美股 ${md(X.SOX.date)} 收盤，台股還沒反映</span><b class="num">${[['SOX', '費半'], ['TSM', '台積電 ADR']].filter(([k]) => X[k]).map(([k, t]) => `<i>${t} ${delta(X[k].chg)}</i>`).join('')}</b></a>` : '';
  // 矮手機把燈號的結論放在圓點前面，先看完文字，不刪持股急件。
  const short = phone && matchMedia('(max-height:860px)').matches;
  const dots = `<div class="lamps" aria-hidden="true">${[0, 1, 2, 3].map(i => `<i class="${i === L.level ? 'on' : ''}"></i>`).join('')}</div>`;
  const lamp = `<section class="lamp l${L.level} pal-lamp">${short ? '' : dots}<h1>${esc(L.name)}：${esc(L.title)}</h1><p>${esc(L.act)}</p>${short ? dots : ''}<div><p>股票最多放資金的 <b>${L.max}%</b></p><div class="meter"><i style="width:${L.max}%"></i></div></div>${one ? `<p class="fcst">${one.text}。</p>` : ''}<p class="row between"><small>這個燈號已經 ${L.since} 個交易日${next ? `，${next}` : ''}</small><a href="#i-TWII/why">為什麼是${esc(L.name)}</a></p>${nite}<p class="motto">不一定賺很多，但風險控制一定做好</p></section>`;
  const index = `<a class="card tile" href="#i-TWII" style="text-decoration:none"><div class="row between"><div><small>加權指數　${md(m.asOf)} 收盤</small><div class="price num">${n(m.index.close, 2)}</div></div><div class="ixr">${delta(m.index.chg)}<br><small>成交 ${n(m.index.amount)} 億</small></div></div><div id="ix" style="margin-top:8px"></div><div class="legend"><span><i style="background:var(--m20)"></i>月線</span><span><i style="background:var(--m60)"></i>季線</span><span>點這裡看大張 K 線</span></div></a>`;
  // 健檢分兩段：不用等的先畫，讀完每一檔的 K 線再補上，件數才會和持股頁一樣
  const todo = (issues, done) => { const list = issues.filter(x => !x.items?.length), k = list.length, all = [...H.cuts.map(x => ['serious', `${by[x.id].name}${x.q > 1 ? '分割' : '減資'}了，1 股變 ${+x.q.toFixed(4)} 股`, '你的紀錄還是之前的股數，這裡先照新的股數算。到「我的持股」按一下就會記好。']), ...list.slice(0, 4).map(x => [x.lv, x.name, x.why])]; return `${veil(warnBox(all, { critical: '立刻處理', serious: '要處理', warning: '留意' })) || (!done ? '<p class="mute" style="margin-top:10px">正在檢查有沒有違反你的風控規則…</p>' : cap && !issues.length ? '<div class="alert"><b class="good">很好</b><span>目前沒有違反你的風控規則。</span></div>' : '')}${k > 4 ? `<p style="margin-top:8px"><a href="#hold">一共 ${issues.length} 件事要處理，還有 ${k - 4} 件沒列出來</a></p>` : ''}`; };
  const holds = !pos.length ? '' : `<section><div class="head"><h2>我的持股</h2><a href="#hold">看每一檔</a></div><div class="kpis k3"><a href="#hold"><small>市值</small><b class="num amt">${n(sum('value'))}</b></a><a href="#hold"><small>未實現損益</small><b class="num amt ${cls(pnl)}">${pnl > 0 ? '+' : ''}${n(pnl)}</b><small>${pc(paid ? pnl / paid * 100 : 0)}</small></a><a href="#hold"><small>${md(m.asOf)} 損益</small><b class="num amt ${cls(H.day)}">${H.day > 0 ? '+' : ''}${n(H.day)}</b></a></div><div id="hw">${todo(wrong, false)}</div>${cap ? '' : '<div class="alert"><b class="warning">還差一步</b><span>填了總資金，才知道有沒有買太多。<a href="#hold">去填</a></span></div>'}</section>`;
  const hits = !al.length ? '' : `<section><div class="head"><h2>到了你設的提醒</h2><a href="#watch/al">管理</a></div>${warnBox(al.slice(0, 6).map(a => ['serious', by[a.id].name, `${alarms.now(a, by[a.id])}，達到你設定的「${alarms.say(a)}」`]), { serious: '到了' })}</section>`;
  // 自選：漲跌最大的放最上面，才看得到今天誰有變化
  const [W, WU] = [0, 1].map(u => ids.filter(id => !/^\d/.test(id) === !!u).map(id => by[id]).filter(Boolean).sort((a, b) => Math.abs(b.chg ?? 0) - Math.abs(a.chg ?? 0))), chip = W.filter(r => r.cv === -2).map(r => r.name), watchUS = !WU.length ? '' : `<section><div class="head"><h2>美股自選</h2><a href="#us/mine">看全部 ${WU.length} 檔</a></div><div id="wu" style="margin-top:8px">${listTable({ cols: [['c', '收盤', r => px(r.c), null, 'x a'], ['chg', '漲跌', r => delta(r.chg), null, 'x b'], ['act', '燈號', r => act(r.act), null, 'x c'], ['r20', '20 日', r => delta(r.r20, 1), null, 'x c']], rows: WU.slice(0, 4), href: r => go(r.id), easy: 3 })}</div><small>${md(WU[0].asOf)} 美國收盤，價格是美元。</small></section>`, watch = !W.length ? '' : `<section><div class="head"><h2>自選股</h2><a href="#watch">看全部 ${W.length} 檔</a></div>${chip.length ? `<div class="alert"><b class="serious">注意</b><span>${esc(chip.slice(0, 4).join('、'))}${chip.length > 4 ? `等 ${chip.length} 檔` : ''}近 5 天被外資和投信大賣，過去出現這種情形，之後一個月的表現比平常差。</span></div>` : ''}<div id="wt" style="margin-top:8px">${listTable({ cols: [['c', '收盤', r => px(r.c), null, 'x a'], ['chg', '漲跌', r => delta(r.chg), null, 'x b'], ['act', '燈號', r => act(r.act), null, 'x c'], ['cv', '籌碼', r => chipWord(r.cv), null, 'x c']], rows: W.slice(0, 6), href: r => go(r.id), easy: 3 })}</div><small>漲跌最多的排在最上面。</small></section>`;
  const fresh = store.get('hi', 0) || ids.length || pos.length ? '' : `<section class="card" id="hi"><h3>第一次使用，三步就好</h3><ol class="steps"><li><b>先看上面的燈號。</b>紅燈和橘燈時不要急著買，綠燈才放比較多資金。</li><li><b>在搜尋框輸入你的股票。</b>按「☆ 自選」，之後這一頁就會列出它的變化。</li><li><b>把持股記到<a href="#hold">我的持股</a>。</b>每天自動檢查有沒有違反風控規則。這裡只做紀錄，不會下單。</li></ol><div class="rules" style="margin-top:12px">${lookHTML(['size', 'theme', 'mode'])}</div><p class="row" style="margin-top:14px"><button id="ok" class="main">知道了</button><small>之後按左上角的三條線隨時可以改。</small></p></section>`;
  // 盤面：一眼看完漲跌家數、法人與美股
  const inst = m.flows.inst.at(-1)?.[1] || [], fut = m.flows.fut.at(-1)?.[1], [up, dn] = m.updown || [], tile = (h, t, v, d = '', c = '') => `<a href="${h}" class="${c}"><small>${t}</small><b class="num">${v}</b><span class="num">${d}</span></a>`, idx = (k, c) => X[k] ? tile(ixHref(k), esc(X[k].name), n(X[k].c, 2), delta(X[k].chg), c) : '', two = (a, b) => `<span class="up">${n(a)}</span>/<span class="dn">${n(b)}</span>`, ud = (a, b) => { const s = a / (a + b || 1) * 100; return `<i class="ud" role="img" aria-label="上漲的占 ${n(s)}%"><i style="width:${s}%"></i></i>`; }, TW = Object.values(by).filter(r => /^\d/.test(r.id)), BD = breadth(TW);
  const board = `<section><h2>${md(m.asOf)} 盤面</h2><div class="board pro">${tile('#rank/top', '漲停／跌停', two(BD.top, BD.bot), '<small>只算股票</small>', 'pro lm')}${up == null ? '' : tile('#map', '漲／跌家數', two(up, dn), ud(up, dn), 'bd')}${tile('#inst', '外資（億）', money(inst[0], 0), fut == null ? '' : `<small>期貨 ${n(fut)} 口</small>`)}${tile('#inst', '投信（億）', money(inst[1], 0), `<small>自營商 ${inst[2] > 0 ? '+' : ''}${n(inst[2])}</small>`, 'pro')}${idx('SOX')}${idx('TSM', 'pro')}</div>
    <div class="card" style="margin-top:8px"><ul class="brief">${m.brief.map(b => `<li>${esc(b)}</li>`).join('')}<li>現在亮著 <b>${lit('risk')}</b> 個下跌徵兆、<b>${lit('bull')}</b> 個轉強徵兆。<a href="#i-TWII/why">看是哪些</a></li>${m.macro ? `<li>國外大環境：<b>${esc(m.macro.name)}</b>${m.macro.now && m.macro.band === 'b' ? `，過去這種時候，台股一個月內中途跌超過 5% 的機率是 ${n(m.macro.now[2])}%（平常 ${n(m.macro.base[2])}%）` : ''}。<a href="#macro">看總經風向</a></li>` : ''}</ul></div><small class="pro">漲跌家數是上市加上櫃，和只算上市的新聞數字不同。</small></section>`;
  const days = !ev.length ? '' : `<section><div class="head"><h2>接下來的日子</h2><a href="#cal">行事曆</a></div><div class="card"><ul class="next">${ev.map((e, i) => { const x = when(e, T); return `<li${i > 1 ? ' class="pro"' : ''}><b>${x.date}<small>${x.on ? '進行中' : x.when}</small></b><ul class="evs">${line(e, C)}</ul></li>`; }).join('')}</ul></div></section>`;
  const world = `<details class="fold pro"><summary>國際指數 <small>${m.indices.filter(x => !['TWII', 'TPEX'].includes(x.k)).length} 個</small></summary><div class="card"><table class="fit"><tbody>${m.indices.filter(x => !['TWII', 'TPEX'].includes(x.k)).map(g => `<tr data-go="${ixHref(g.k)}"><td><a href="${ixHref(g.k)}">${esc(g.name)}<br><small>${esc(g.date)}</small></a></td><td>${spark(g.spark, 80, 26, 'var(--mute)')}</td><td class="num">${n(g.c, 2)}</td><td>${delta(g.chg)}</td></tr>`).join('')}</tbody></table></div></details>`;
  const miss = old => [...new Set(m.failures.filter(f => !!f.stale === old).map(f => srcName(f.name)).filter(Boolean))].join('、'), late = miss(true), none = miss(false), mineAll = [...new Set([...pos.map(p => p.id), ...ids])], news = homeNews(NW, by, mineAll);
  // 照使用者排的順序放；預設是手機一路往下、寬螢幕把加權指數放在燈號旁邊。兩塊都是半寬的排在一起時就左右並排
  const PART = { hold: holds, watch, us: watchUS, index: phone ? `<section style="margin-top:14px">${index}</section>` : '', board, news: news ? `<section>${news}</section>` : '', days, world }, HALF = { hold: 'two', watch: 'two', news: 'grid', days: 'grid' }, order = homeOrder(settings()), shows = k => order.some(x => x[0] === k && x[1]), keys = order.filter(([k, on]) => on && PART[k]).map(x => x[0]), hero = !phone && shows('index');
  let body = ''; for (let i = 0; i < keys.length; i++) { const [a, b] = [keys[i], keys[i + 1]]; if (HALF[a] && HALF[b]) { body += `<div class="${HALF[a] === HALF[b] ? HALF[a] : 'grid'}">${PART[a]}${PART[b]}</div>`; i++; } else body += PART[a]; }
  // 螢幕矮時先留給停損與燈號，市場情緒接在燈號後面。
  const k = '<div id="pal-k"></div>';
  box.innerHTML = `${subnav('home', 'home')}${priority(wrong)}<div class="pals">${short ? '' : k}<div id="pal-d"></div></div><div class="hero${hero || phone ? '' : ' solo'}">${lamp}${hero ? index : ''}</div>${short ? k : ''}<div class="card row lvi" id="lvh" style="margin-top:12px" hidden></div>
  ${fresh}<div id="put"></div>${hits}${body}
  ${late || none ? `<p class="mute" style="margin-top:20px">${late ? `這次沒有更新成功，先沿用前一次的：${esc(late)}。` : ''}${none ? `這次沒有取得，相關欄位會空白：${esc(none)}。` : ''}</p>` : ''}${m.early?.date === m.asOf ? `<p class="mute" style="margin-top:20px">${esc(m.early.mk || '上市')}股票 ${md(m.asOf)} 的收盤價先用 Yahoo 的，官方資料一到就會自動換掉（證交所是隔天清晨）。</p>` : ''}${easyNote('盤面的數字方塊、國際指數，和比較後面的自選股、新聞、日子')}`;
  // 小K 說市場情緒，小盾說持股危險還是沒事。都用這一頁已經有的數字，讀完每一檔的 K 線再更新一次
  const say = (list, busy) => guard(list, { count: pos.length, rows: pos, asOf: m.asOf, cap, light: L, busy }), K = pal($('#pal-k', box), 'k', mood(m, T, restDays(C?.events))), D = pal($('#pal-d', box), 'd', say(wrong, !!pos.length));
  // 放到主畫面的教學：第二次以後打開才出現，說不用就不再提
  const unput = phone && !fresh && !store.get('noput', 0) && canInstall() ? install($('#put', box), () => store.raw('noput', 1)) : null;
  $('#ok', box)?.addEventListener('click', () => { store.set('hi', 1); $('#hi', box).remove(); });
  // 寬螢幕：圖的高度配合左邊的燈號，卡片底下才不會空一塊
  const ix = $('#ix', box), tall = !ix ? 0 : phone ? 130 : Math.max(210, Math.min(420, Math.floor(ix.parentElement.getBoundingClientRect().bottom - parseFloat(getComputedStyle(ix.parentElement).paddingBottom) - ix.nextElementSibling.getBoundingClientRect().bottom) - 1));
  if (ix) mini(ix, m.index.bars, { h: tall, count: phone ? 60 : 90, label: '加權指數近幾個月的 K 線' });
  box.addEventListener('click', e => { if (e.target.closest('#wt tr[data-go]')) trail.set(W.map(r => r.id)); });
  let gone = false, unlive = null, streamed = false; const full = list => { const node = $('#hw', box); if (!gone && node) { node.innerHTML = todo(list, true); D?.set(say(list, false)); } };
  if (pos.length) import('../checkup.js').then(M => M.checkup(by, { themes: tt.themes, light: L })).then(x => full(x.C.list.filter(c => c.ok === false)), () => full(wrong));
  const rest = m.nextOpen && T > m.asOf && T < m.nextOpen; if (!PACK && !rest) import('../live.js').then(async M => { if (M.session(Date.now(), [...restDays(C?.events)]) !== 'open' || !await M.ready() || gone) return; const [A, O] = await Promise.all(['IX_TWII', 'IX_TPEX'].map(k => loadK(k).catch(() => null))); if (gone) return; $('#lvh', box).hidden = false; unlive = M.liveIndex($('#lvh', box), { TWII: A?.bars, TPEX: O?.bars }, '<a class="btn" href="#live">看持股盤中狀況</a>', {
    onIndex(chg, at) {
      const day = twDay(at), hm = twTime(at), now = moodNow(`${md(day)} ${hm} 的報價`, chg, day, twDay(), hm);
      if (now && !gone) { streamed = true; K?.put(now.line, now); }
    },
  }); }).catch(() => {});
  // 今天的收盤資料還沒到：先放今天盤中的（慢約 20 分鐘）。燈號和風控還是照最近一次收盤算
  const paint = (t, L, B) => L.forEach((r, i) => { const x = B.rows[r.id], c = $('tbody', t)?.rows[i]?.cells; if (!x || !c) return; blink(c[1], px(x[0])); c[2].innerHTML = delta(x[1]); });
  const unfollow = follow(m.asOf, B => {
    if (gone) return; const e = $('#lvh', box), d = holdNow(H.hold, B.rows); if (!unlive) { e.hidden = false; e.innerHTML = indexHTML(B, {}, `${d ? `<span><small>持股今天</small> <b class="num amt ${cls(d.day)}">${d.day > 0 ? '+' : ''}${n(d.day)}</b></span>` : ''}<small>${B.word}</small><a class="btn" href="#live">看持股盤中狀況</a>`); }
    const now = moodNow(B.word.replace('今天', md(B.day)), B.ix?.TWII ? (B.ix.TWII[0] / B.ix.TWII[1] - 1) * 100 : null, B.day, twDay()); if (now && !streamed) K?.put(now.line, now);
    const b = breadth(nowRows(TW, B.rows)), at = `<small>${B.when} ${B.when >= '13:30' ? '收盤' : '的報價'}</small>`; if (b.n >= TW.length / 2 && b.n > 0) for (const [q, u, d, tail] of [['.lm', b.top, b.bot, at], ['.bd', b.up, b.dn, ud(b.up, b.dn)]]) { const e = $('.board ' + q, box); if (e) { $('b', e).innerHTML = two(u, d); e.lastElementChild.innerHTML = tail; } }
    const t = $('#wt', box); if (!t) return; paint(t, W.slice(0, 6), B); t.nextElementSibling.textContent = `價格是${B.word}；燈號用 ${md(m.asOf)} 收盤算。`;
  });
  // 美股晚上開盤時，先放現在的價格
  if (WU.length) usNow(WU[0].asOf).then(B => { const t = $('#wu', box); if (!B || gone || !t) return; paint(t, WU.slice(0, 4), B); t.nextElementSibling.textContent = `價格是${B.word}，美元；燈號用 ${md(WU[0].asOf)} 收盤算。`; });
  return () => { gone = true; unfollow(); unlive?.(); unput?.(); };
}
