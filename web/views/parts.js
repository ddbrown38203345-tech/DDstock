// 幾個頁面共用的區塊
import { $, $$, esc, n, pc, act, go, flags, md, store } from '../util.js';
import { LABEL } from '../core/terms.js';

// ── 文字 ──
// 看不懂的詞：虛線底線，點了跳出解釋（內容在 core/terms.js，由 app.js 統一處理點擊）。沒有對應的名詞就是一般文字
export const tm = (t, key = LABEL[t]) => key ? `<button type="button" class="tm" data-tm="${esc(key)}" aria-haspopup="dialog">${esc(t)}</button>` : esc(t);
// 每張卡只放一句粗體結論，算法收在「怎麼算的」裡
export const say = (t, c = '') => `<p class="say ${c}">${t}</p>`;
export const how = (t, name = '怎麼算的') => `<details class="q"><summary>${name}</summary><p>${t}</p></details>`;

// ── 機率 ──
const lift = (p, b) => p >= b * 1.25 && p - b >= 0.03 ? ['serious', '比平常高'] : p <= b * 0.8 && b - p >= 0.03 ? ['good', '比平常低'] : ['mute', '和平常差不多'], MAIN = new Set([1, 5, 20, 120, 240]);
// 歷史上沒發生過，不代表不會發生：不寫 0% 和 100%
export const chance = v => v < 0.005 ? '不到 1%' : v > 0.995 ? '超過 99%' : (v * 100).toFixed(0) + '%';
// 一句話：未來一個月中途大跌的機率。封面、個股總覽和機率表都用同一個數字
export const oneMonth = fc => { const f = fc?.find(x => x.h === 20 && x.ok); if (!f) return null; const [c, t] = lift(f.ddP, f.ddBase); return { c, t, p: chance(f.ddP), base: chance(f.ddBase), dd: f.dd, text: `未來一個月，中途跌超過 ${f.dd}% 的機率是 ${chance(f.ddP)}，${t}${c === 'mute' ? '' : `（平常 ${chance(f.ddBase)}）`}` }; };
// 各天期的大跌機率、上漲機率與可能範圍。先列五個天期，3 天和 7 個交易日要看再展開
export function probs(fc, note = '') {
  if (!fc) return '<p class="mute">上市時間太短，歷史樣本不夠，不提供機率。</p>'; const R = (v, d) => v > 100 ? '翻倍以上' : pc(v, d), one = oneMonth(fc), more = fc.filter(f => !MAIN.has(f.h));
  return `<div data-fold>${one ? say(`${one.text}。`) : ''}<table class="prob"><thead><tr><th>多久<wbr>之後</th><th>${tm('中途大跌的機率')}</th><th>上漲<wbr>機率</th><th>${tm('可能範圍')}</th></tr></thead><tbody>${fc.map(f => { const x = MAIN.has(f.h) ? '' : ' hidden data-x'; if (!f.ok) return `<tr${x}><td>${esc(f.label)}</td><td colspan="3">歷史樣本不足</td></tr>`; const l = lift(f.ddP, f.ddBase), d = f.h <= 7 ? 1 : 0; return `<tr${x}><td>${esc(f.label)}</td><td><span class="row between"><small>跌逾 ${f.dd}%</small><b class="num">${chance(f.ddP)}</b></span><span class="track" role="img" aria-label="大跌機率 ${chance(f.ddP)}，平常 ${chance(f.ddBase)}"><i style="width:${f.ddP * 100}%"></i><u style="left:${f.ddBase * 100}%"></u></span><small class="${l[0]}">平常 ${chance(f.ddBase)}</small></td><td class="num">${chance(f.base)}</td><td class="num">${pc(f.p10, d)}<br>${R(f.p90, d)}</td></tr>`; }).join('')}</tbody></table>
  ${more.length ? `<p style="margin-top:6px"><button type="button" class="text" data-unfold>再看 ${more.map(f => f.label).join('和 ')}</button></p>` : ''}${how(`橘色長條是現在的大跌機率，直線是平常的機率，這一欄最有參考價值。「可能範圍」是十次大約有八次會落在的區間。「上漲機率」只是歷史平均，因為回測找不到能猜準漲跌方向的方法。半年和一年請只看範圍。${note}`, '這張表怎麼看')}</div>`;
}

// ── 徵兆、警示、檢查 ──
export const sigCard = g => `<article><h3><span class="dot" style="background:var(--${g.on ? (g.side === 'risk' ? 'crit' : 'good') : 'axis'})"></span>${esc(g.name)}${g.val ? `<span class="tag">${esc(g.val)}</span>` : ''}${g.on && g.since > 1 ? `<span class="tag">已 ${g.since} 天</span>` : ''}</h3><p>${esc(g.why)}</p>${g.st?.ok ? `<small>歷史上出現後 20 天內，${g.side === 'risk' ? '最深跌超過 5%' : '上漲且中途沒跌超過 5%'} 的機率 ${(g.st.p * 100).toFixed(0)}%，平常 ${(g.st.base * 100).toFixed(0)}%：${esc(g.st.grade)}（${g.st.ep} 段）</small>` : '<small>歷史樣本太少，無法檢驗</small>'}</article>`;
export const ALERT = { critical: '避開', serious: '注意', warning: '提醒', info: '知道一下' };
export const warnBox = (list, names = ALERT) => list.map(([k, t, d]) => `<div class="alert ${k}"><b class="${k}">${names[k]}</b><span><b>${esc(t)}</b>　${esc(d)}</span></div>`).join('');
// 直接用健檢回傳的每檔原因，按整列即能查看計畫或交易限制。多檔時保留第一屏的燈號。
export function priority(list, full = false) {
  const urgent = list.filter(x => x.ok === false && x.lv === 'critical' && x.items?.length);
  const rows = urgent.flatMap(x => x.items.map(item => {
    const hit = x.k === 'hit';
    return `<a href="${go(item.id)}/${hit ? 'my' : 'risk'}"><span><b>${esc(item.name)}</b>　${esc(item.reason)}</span><u>${hit ? '看計畫' : '看限制'} ›</u></a>`;
  }));
  if (!rows.length) return '';
  return `<aside class="priority" aria-label="持股急件"><div class="row between"><b>立刻處理</b>${full ? '' : '<a href="#hold">持股健檢</a>'}</div>${rows.slice(0, 2).join('')}${rows.length > 2 ? `<details><summary>還有 ${rows.length - 2} 則急件</summary>${rows.slice(2).join('')}</details>` : ''}${full ? urgent.map(x => `<small>${esc(x.todo)}</small>`).join('') : ''}</aside>`;
}
export const checks = r => `<ul class="checks">${r.map(([ok, t]) => `<li><span class="${ok ? 'good' : 'serious'}" aria-hidden="true">${ok ? '✓' : '✕'}</span><span>${esc(t)}</span><span></span></li>`).join('')}</ul>`;
export const rowsTable = rows => `<table class="rows"><tbody>${rows.map(([k, v]) => `<tr><td>${tm(k)}</td><td class="num">${v}</td></tr>`).join('')}</tbody></table>`;
export { act };
// 簡易版：清單只列前幾名，class="pro" 的區塊收起來。有收東西的頁面，底部都要用 easyNote 說收了什麼、怎麼看得到
export const EASY = 10;
// 成交值（億）：不到一千萬的寫成幾萬，不要出現「0.0 億」
export const yiWan = v => v < 0.1 ? `${n(v * 1e4)} 萬` : `${n(v, v < 10 ? 1 : 0)} 億`;
export const easyNote = t => `<p class="easy row" style="margin-top:24px;gap:8px 12px"><span class="mute">簡易版收起了${t}。</span><button type="button" data-look="mode:pro">切換到專業版</button></p>`;

// ── 一頁分成幾個分頁，一次只看一個 ──
// items：[[鍵, 名稱], …]，內容用 panel() 包起來
export const tabBar = (items, now, label = '這一頁的分頁') => `<span data-tabtop></span><div class="sub tabs" role="tablist" aria-label="${label}">${items.map(([k, t]) => `<button type="button" role="tab" id="tb-${k}" data-tab="${k}" aria-controls="tp-${k}" aria-selected="${k === now}" tabindex="${k === now ? 0 : -1}">${t}</button>`).join('')}</div>`;
export const panel = (k, now, html) => `<section role="tabpanel" id="tp-${k}" aria-labelledby="tb-${k}" ${k === now ? '' : 'hidden'}>${html}</section>`;
// onShow(鍵, 是不是第一次打開)。回傳切換用的函式
export function tabs(box, now, onShow = null) {
  const bar = $('.tabs', box), B = $$('[data-tab]', bar), done = new Set();
  const show = (k, by = true) => {
    const b = B.find(x => x.dataset.tab === k); if (!b) return; for (const x of B) { x.setAttribute('aria-selected', x === b); x.tabIndex = x === b ? 0 : -1; $('#tp-' + x.dataset.tab, box).hidden = x !== b; }
    bar.scrollTo({ left: b.offsetLeft - bar.clientWidth / 2 + b.offsetWidth / 2 }); const first = !done.has(k); done.add(k);
    // 已經往下捲的時候，換分頁要從那一頁的開頭看起
    if (by) { const y = $('[data-tabtop]', box).getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(bar).top) || 0); if (scrollY > y) scrollTo(0, y); } onShow?.(k, first);
  };
  bar.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
  bar.addEventListener('keydown', e => { const i = B.indexOf(document.activeElement), j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: B.length - 1 }[e.key]; if (i < 0 || j == null) return; e.preventDefault(); const b = B[(j + B.length) % B.length]; b.focus(); show(b.dataset.tab); });
  show(now, false); return show;
}

// ── 同一個分頁底下的子頁：每頁有自己的網址，按上一頁才回得去 ──
export const SUBS = { home: [['home', '今日速報'], ['news', '新聞'], ['cal', '行事曆'], ['msg', '通知']], watch: [['watch', '自選股'], ['live', '盤中看盤']], market: [['index', '大盤'], ['flow', '族群輪動'], ['map', '資金地圖'], ['tag', '題材'], ['inst', '三大法人'], ['crowd', '大戶與散戶'], ['us', '美股'], ['macro', '總經']], pick: [['pick', '選股'], ['rank', '排行'], ['etf', 'ETF'], ['vs', '比較'], ['trap', '避雷']], hold: [['hold', '持股'], ['perf', '績效'], ['log', '交易紀錄'], ['plan', '筆記'], ['risk', '風控工具']], learn: [['buy', '買法比較'], ['learn', '策略教室'], ['draw', '學畫圖'], ['shape', 'K 線型態'], ['myth', '說法查證'], ['quiz', '看圖練習'], ['exam', '觀念測驗'], ['paper', '模擬帳戶'], ['crash', '歷史大跌'], ['gloss', '名詞解釋']] };
// 性質相近的幾頁收成一個分頁，點進去再用小按鈕切換，第一排就不會塞太多字。鍵是這一組的第一頁
export const NEST = { flow: ['族群', ['flow', 'map', 'tag']], inst: ['法人大戶', ['inst', 'crowd']], learn: ['策略', ['learn', 'draw', 'shape', 'myth']], quiz: ['練習', ['quiz', 'exam', 'paper']] };
export const GROUPS = { home: '速報', watch: '自選', market: '市場', pick: '選股', hold: '持股', learn: '學習' };
const nestOf = k => Object.keys(NEST).find(x => NEST[x][1].includes(k));
// 速報裡可以自己收起來、換順序的區塊。燈號、提醒和風控警告固定放最上面，不能關
export const HOMES = [['hold', '我的持股'], ['watch', '自選股'], ['us', '美股自選'], ['index', '加權指數的圖'], ['board', '盤面'], ['news', '新聞'], ['days', '接下來的日子'], ['world', '國際指數']];
// s：設定。seq 是使用者排的順序，off 是收起來的。之後新增的區塊會自動排在最後面
export const homeOrder = s => { const all = HOMES.map(x => x[0]), seq = (Array.isArray(s.seq) ? s.seq : []).filter(k => all.includes(k)), off = Array.isArray(s.off) ? s.off : []; return [...new Set([...seq, ...all])].map(k => [k, !off.includes(k)]); };
// 按住把手上下拉就換位置；用鍵盤時按上下鍵。done 拿到新的順序
export function sorter(ul, done) {
  let li = null; const mid = x => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }, save = () => done([...ul.children].map(x => x.dataset.id));
  const move = e => { const p = li.previousElementSibling, q = li.nextElementSibling; if (p && e.clientY < mid(p)) ul.insertBefore(li, p); else if (q && e.clientY > mid(q)) ul.insertBefore(q, li); }, end = () => { li.classList.remove('on'); li = null; for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) removeEventListener(k, f); save(); };
  ul.addEventListener('pointerdown', e => { const g = e.target.closest('[data-grip]'); if (!g || li) return; e.preventDefault(); li = g.closest('li'); li.classList.add('on'); addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end); });
  ul.addEventListener('keydown', e => { const g = e.target.closest('[data-grip]'), x = g?.closest('li'), up = e.key === 'ArrowUp'; if (!x || !up && e.key !== 'ArrowDown') return; e.preventDefault(); const y = up ? x.previousElementSibling : x.nextElementSibling; if (!y) return; if (up) ul.insertBefore(x, y); else ul.insertBefore(y, x); g.focus(); save(); });
}
const mid = (s, a) => { const r = a.getBoundingClientRect(), q = s.getBoundingClientRect(); s.scrollLeft += r.left - q.left - (q.width - r.width) / 2; };
// 可以左右滑的一排按鈕：目前選的那一個如果被切到，捲到中間
export const strips = box => box.querySelectorAll('.slide,.lst:not(.wide) thead tr').forEach(s => { const a = s.scrollWidth > s.clientWidth + 1 && s.querySelector('[aria-pressed=true],[aria-current],[aria-sort] button'); if (!a) return; const r = a.getBoundingClientRect(), q = s.getBoundingClientRect(); if (r.left < q.left || r.right > q.right - 30) mid(s, a); });
export const showTab = box => { const s = box.querySelector('nav.sub'), a = s?.querySelector('[aria-current]'); if (a) mid(s, a); strips(box); };
export const subnav = (group, now) => {
  const top = nestOf(now), name = Object.fromEntries(SUBS[group]), a = (k, t, on) => `<a href="#${k}" ${on ? 'aria-current="page"' : ''}>${t}</a>`;
  return `<nav class="sub" aria-label="${GROUPS[group]}的分頁">${SUBS[group].filter(([k]) => NEST[k] || !nestOf(k)).map(([k, t]) => a(k, NEST[k]?.[0] || t, k === (top || now))).join('')}</nav>${top ? `<nav class="seg kin" aria-label="${NEST[top][0]}">${NEST[top][1].map(k => a(k, name[k], k === now)).join('')}</nav>` : ''}`;
};

// ── 清單 ──
// 寬螢幕是表格；手機第一行放名稱、價格、漲跌，第二行放兩三個重點，按「全部欄位」才變成可以左右滑的表格
// cols：[[鍵, 欄名, 顯示(r), 排序值(r) 或 null, 樣式], …]。樣式：a 價格、b 漲跌、c 第二行、pro 只有專業版、x 不能排序、m 平板先收起來、l 筆電也先收起來（正在用來排序的那一欄不收）
export const nameCell = (r, extra = '') => `<a class="nm" href="${go(r.id)}"><b>${esc(r.name)}</b> ${flags(r.w)} <small>${esc(r.id)}${r.ind ? ` <i class="ind">${esc(r.ind)}</i>` : ''}${r.asOf && /^\d/.test(r.id) ? `　${md(r.asOf)} 的價格` : ''}${extra}</small></a>`;
export const isWide = () => !!store.get('wide', 0), wideBtn = () => `<button type="button" class="fullbtn" data-wide aria-pressed="${isWide()}">全部欄位</button>`;
export function listTable({ head = '股票', first = r => nameCell(r), cols, rows, st = {}, end = null, href = null, easy = 0 }) {
  const has = (c, k) => c.split(' ').includes(k), wd = (k, c) => st.sort === k ? c.split(' ').filter(x => x !== 'm' && x !== 'l').join(' ') : c, tone = ([k, , , , c = '']) => wd(k, c) + (st.sort === k && !['a', 'b', 'c'].some(x => has(c, x)) ? ' c' : '');
  const th = ([k, t, , , c = '']) => has(c, 'x') ? `<th class="${c}">${t}</th>` : `<th class="s ${wd(k, c)}" ${st.sort === k ? `aria-sort="${st.dir < 0 ? 'descending' : 'ascending'}"` : ''}><button type="button" data-sort="${k}">${t}${st.sort === k ? (st.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
  return `<div class="card scroll lst${isWide() ? ' wide' : ''}"><table><thead><tr><th>${head}</th>${cols.map(th).join('')}${end ? '<th><span class="sr">操作</span></th>' : ''}</tr></thead><tbody>${rows.map((r, i) => `<tr${href ? ` data-go="${href(r)}"` : ''}${easy && i >= easy ? ' class="pro"' : ''}><td>${first(r, i)}</td>${cols.map(c => { const v = c[2](r); return `<td class="num ${tone(c)}${v ? '' : ' nil'}" data-l="${c[1]}">${v || '—'}</td>`; }).join('')}${end ? `<td class="z">${end(r, i)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}
export function sortRows(rows, cols, st) { const c = cols.find(x => x[0] === st.sort); if (!c) return rows; const f = c[3] || (r => r[c[0]]), v = r => { const x = f(r); return x == null || x === '' ? null : x; }; return [...rows].sort((a, b) => { const x = v(a), y = v(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x < y ? -1 : x > y ? 1 : 0) * st.dir; }); }
export const turn = (st, k, first = -1) => { if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = first; } };
