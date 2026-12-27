// 新聞：大盤財經標題、我的股票、公司公告。只列標題，點下去到原網站看
import { $, $$, esc, load, all, n, md, delta, go, store, settings, lists, newsLive, press, PACK } from '../util.js';
import { KINDS, dedupe, kind, mention, risk } from '../core/news.js';
import { mine } from '../book.js';
import { subnav } from './parts.js';

const MK = { tw: '台股', intl: '國際', hot: '熱門股', ex: '證交所' }, NONE = { ex: '最近沒有證交所的新聞稿。', hot: '這次沒有查到熱門股的新聞。' }, WD = '日一二三四五六', dayName = d => `${md(d)}（${WD[new Date(d.slice(0, 10) + 'T00:00:00Z').getUTCDay()]}）`;
const warn = t => t ? `<span class="tag warn">${esc(t)}</span> ` : '';
// 一則新聞；一則公告
export const item = ([d, t, s, h], extra = '', byDay = false) => `<li><a href="${esc(h)}" target="_blank" rel="noopener">${esc(t)}</a><small>${extra}${esc([byDay ? '' : dayName(d), d.slice(11)].filter(Boolean).join(' '))}${byDay && d.length < 11 ? '' : '　'}${esc(s)}</small></li>`;
export const notice = ([d, t, title, r]) => `<li>${warn(r)}${esc(title)}<small>${dayName(d)}${t ? ' ' + esc(t) : ''}　公司公告</small></li>`;
const byDay = (rows, f) => { const m = {}; for (const r of rows) (m[r[0].slice(0, 10)] ??= []).push(r); return Object.entries(m).map(([d, l]) => `<h2 class="h3 nd">${dayName(d)}</h2><ul class="news">${l.map(f).join('')}</ul>`).join(''); };

// 速報頁的新聞卡：先列和你的股票有關的公告，再列大盤標題
export function homeNews(N, by, ids) {
  if (!N) return ''; const own = new Set(ids), co = N.co.filter(r => own.has(r[2])).slice(0, 4), mk = [...N.mk.tw, ...N.mk.intl], l = (mk.length ? mk : [...N.mk.hot || [], ...N.mk.ex]).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 6 - Math.min(3, co.length));
  const more = i => i > 2 ? ' class="pro"' : ''; return !co.length && !l.length ? '' : `<div class="head"><h2>新聞</h2><a href="#news">看全部</a></div><div class="card"><ul class="news">${co.map(([d, t, id, title], i) => `<li${more(i)}>${warn(risk(title))}<a href="${go(id)}">${esc(by[id]?.name || id)}</a>：${esc(title)}<small>${dayName(d)}${t ? ' ' + esc(t) : ''}　你的股票的公告</small></li>`).join('')}${l.map((r, i) => item(r).replace('<li>', `<li${more(co.length + i)}>`)).join('')}</ul></div>`;
}
// 個股頁的新聞：公告和預先抓好的先顯示；網站版捲到這裡才查最新的
export function stockNews(el, { code, co, hl }) {
  const live = !PACK && settings().fm, L = r => `<ul class="news">${r.map(x => item(x)).join('')}</ul>`; let gone = false;
  const draw = (l, note) => { el.innerHTML = `${co.length ? `<h3>公司公告</h3><ul class="news">${co.slice(0, 5).map(notice).join('')}</ul>${co.length > 5 ? `<details><summary>再看 ${co.length - 5} 則公告</summary><ul class="news">${co.slice(5).map(notice).join('')}</ul></details>` : ''}` : ''}<h3${co.length ? ' style="margin-top:14px"' : ''}>近幾天的新聞</h3>${l.length ? L(l.slice(0, 8)) + (l.length > 8 ? `<details><summary>再看 ${l.length - 8} 則</summary>${L(l.slice(8))}</details>` : '') : ''}<small>${note}</small>`; }, TIP = '標題由 FinMind 彙整，內容以原網站為準。新聞常在漲完之後才出現，不要只因為好消息就買。', NONE = `沒有查到這檔最近的新聞${co.length ? '' : '和公告'}，可以用下面的 Yahoo 股市連結再看一次。`;
  if (!live) { draw(hl, hl.length ? TIP : PACK ? '這份快照沒有收這檔的新聞，可以用下面的 Yahoo 股市連結看。' : '在設定打開 FinMind 查詢，這裡就會自動列出新聞。'); return null; }
  draw(hl, hl.length ? TIP : '讀取新聞中…');
  const io = new IntersectionObserver(async e => { if (!e.some(x => x.isIntersecting)) return; io.disconnect(); try { const r = await newsLive(code); if (!gone) { const v = dedupe([...(r || []), ...hl]).slice(0, 30); draw(v, v.length ? TIP : NONE); } } catch { if (!gone) draw(hl, hl.length ? TIP : '這次查不到新聞，可能是 FinMind 的免費次數用完了，一小時後再試，或用下面的 Yahoo 股市連結。'); } }, { rootMargin: '300px' }); io.observe(el);
  return () => { gone = true; io.disconnect(); };
}

export default async function (box) {
  const [N, by] = await Promise.all([load('news'), all()]), ids = [...new Set([...mine.calc().hold.map(h => h.id), ...lists.ids()])].filter(id => /^\d/.test(id) && by[id]), M = ids.map(id => by[id]), own = new Set(ids), st = { tab: 'mk', g: 'tw', k: 'risk', ...store.get('news', {}) }; let count = 60, gone = false, io = null, q = '';
  const at = N.at ? new Date(Date.parse(N.at) + 288e5).toISOString() : '';
  box.innerHTML = `${subnav('home', 'news')}<h1>新聞</h1><p class="mute">${at ? `更新到 ${dayName(at)} ${at.slice(11, 16)}。` : ''}新聞常在漲完之後才出現，不要只因為好消息就買；壞消息先看有沒有打到你的停損。</p>
  <div class="row" style="margin-top:12px"><span class="seg" id="tb" role="group" aria-label="看哪一種新聞">${[['mk', '大盤'], ['my', `我的股票${ids.length ? ` ${ids.length}` : ''}`], ['co', '公司公告']].map(([k, t]) => `<button data-t="${k}" aria-pressed="${st.tab === k}">${t}</button>`).join('')}</span></div><div id="out" style="margin-top:12px" aria-live="polite"></div>`;
  const keep = () => store.set('news', st), out = $('#out', box);
  function market() {
    // 選的那一類沒有內容時，先看有內容的那一類
    const has = k => N.mk[k]?.length, g = has(st.g) ? st.g : Object.keys(MK).find(has) || st.g, l = N.mk[g] || [], miss = ['tw', 'intl'].filter(k => !has(k)).map(k => MK[k]).join('和'); out.innerHTML = `<div class="chips" role="group" aria-label="範圍">${Object.entries(MK).map(([k, t]) => `<button data-g="${k}" aria-pressed="${g === k}" ${has(k) ? '' : 'disabled'}>${t}</button>`).join('')}</div>${miss ? `<p class="mute" style="margin-top:10px">${miss}的財經新聞，${PACK ? '這份快照沒有收。放到自己的網站後，每次更新都會自動抓' : '這次沒有抓到，下次更新會再試'}。</p>` : ''}${g === 'hot' ? '<p class="mute" style="margin-top:10px">成交最熱的幾十檔股票，最近幾天的新聞。</p>' : ''}<div class="card" style="margin-top:12px">${l.length ? byDay(l, r => item(r, mention(r[1], M, by).map(s => `<a class="tag" href="${go(s.id)}">${esc(s.name)}</a> `).join(''), true)) : `<p>${NONE[g] || '這次沒有抓到新聞標題，下次更新會再試。'}</p>`}</div>`;
  }
  function my() {
    if (!ids.length) { out.innerHTML = '<div class="card"><p>還沒有自選或持股。加入之後，這裡會列出它們的公告和新聞。</p><p style="margin-top:10px"><a class="btn" href="#watch">去加自選</a></p></div>'; return; }
    const near = dedupe([...N.mk.tw, ...N.mk.hot || []]), co = Object.groupBy ? Object.groupBy(N.co.filter(r => own.has(r[2])), r => r[2]) : N.co.filter(r => own.has(r[2])).reduce((m, r) => ((m[r[2]] ??= []).push(r), m), {});
    out.innerHTML = `<div class="grid">${ids.slice(0, 40).map(id => `<section class="card" data-id="${esc(id)}"><div class="row between"><h2 class="h3"><a href="${go(id)}">${esc(by[id].name)}</a> <small>${esc(id)}</small></h2>${delta(by[id].chg)}</div><ul class="news">${(co[id] || []).slice(0, 5).map(([d, t, , title]) => notice([d, t, title, risk(title)])).join('')}${near.filter(r => mention(r[1], [by[id]], by).length).slice(0, 3).map(r => item(r)).join('')}</ul><div data-live><small>${PACK || !settings().fm ? `<a href="https://tw.stock.yahoo.com/quote/${esc(id)}/news" target="_blank" rel="noopener">到 Yahoo 股市看這檔的新聞</a>` : '讀取新聞中…'}</small></div></section>`).join('')}</div>${ids.length > 40 ? '<small>只列前 40 檔。</small>' : ''}<small>標了顏色的是公告裡有要留意的字眼，用關鍵字判斷，可能會漏掉或多標，內容以公告原文為準。</small>`;
    if (PACK || !settings().fm) return;
    // 捲到哪一檔才查哪一檔，免費次數才夠用
    io = new IntersectionObserver(es => es.filter(e => e.isIntersecting).forEach(async e => { io.unobserve(e.target); const el = $('[data-live]', e.target); try { const l = await newsLive(e.target.dataset.id); if (gone || !el.isConnected) return; el.innerHTML = l?.length ? `<ul class="news">${l.slice(0, 5).map(r => item(r)).join('')}</ul>` : '<small>近幾天沒有新聞</small>'; } catch { if (!gone) el.innerHTML = '<small>這次查不到新聞，可能是免費次數用完了，一小時後再試。</small>'; } }), { rootMargin: '200px' }); $$('[data-id]', out).forEach(x => io.observe(x));
  }
  function company() {
    const v = N.co.filter(r => (!st.k || kind(r[3]) === st.k) && (!q || r[2].startsWith(q) || (by[r[2]]?.name || '').toUpperCase().includes(q)));
    out.innerHTML = `<div class="chips" role="group" aria-label="公告種類">${KINDS.map(([k, t]) => `<button data-k="${k}" aria-pressed="${st.k === k}">${t}</button>`).join('')}</div><label for="nq" class="sr">找公司</label><input id="nq" type="search" placeholder="輸入代號或公司名稱" value="${esc(q)}" autocomplete="off" style="margin-top:10px;max-width:340px"><div class="card" style="margin-top:12px">${v.length ? byDay(v.slice(0, count), ([d, t, id, title]) => `<li>${warn(risk(title))}${esc(title)}<small><a href="${go(id)}">${esc(by[id]?.name || id)}</a> ${esc(id)}　${esc(t)}${own.has(id) ? '　<b class="info">你的股票</b>' : ''}</small></li>`) : '<p>沒有符合的公告。</p>'}</div>${v.length > count ? `<p style="margin-top:10px"><button data-more="1">再看 100 則（共 ${n(v.length)} 則）</button></p>` : ''}<small>近兩週上市與上櫃公司的重大訊息，來自公開資訊觀測站；從 12/24 開始每天累積，個股頁的「新聞」可以看到近 90 天。「要留意」是用標題的關鍵字挑的，可能會漏掉或多標。</small>`;
  }
  const draw = () => { io?.disconnect(); ({ mk: market, my, co: company })[st.tab](); };
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.t) { st.tab = d.t; press(b.parentNode, b); count = 60; keep(); draw(); } else if (d.g) { st.g = d.g; keep(); draw(); } else if (d.k != null) { st.k = d.k; count = 60; keep(); draw(); } else if (d.more) { count += 100; draw(); } });
  // 注音還在組字的時候不能重畫，不然會變成「ㄊㄊㄞ台」
  const find = e => { if (e.target.id !== 'nq' || e.isComposing) return; q = e.target.value.trim().toUpperCase(); count = 60; const p = e.target.selectionStart; draw(); const i = $('#nq', box); i.focus(); try { i.setSelectionRange(p, p); } catch { /* 有些瀏覽器的搜尋框不支援 */ } }; box.addEventListener('input', find); box.addEventListener('compositionend', find);
  if (!({ mk: 1, my: 1, co: 1 })[st.tab]) st.tab = 'mk'; draw(); return () => { gone = true; io?.disconnect(); };
}
