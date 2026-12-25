// 幾個頁面共用的區塊
import { $, $$, esc, n, pc, act, settings } from '../util.js';

const lift = (p, b) => p >= b * 1.25 && p - b >= 0.03 ? ['serious', '偏高'] : p <= b * 0.8 && b - p >= 0.03 ? ['good', '偏低'] : ['mute', '正常'];
// 各天期的大跌機率、上漲機率與可能範圍
export function probs(fc, note = '') {
  if (!fc) return '<p class="mute">上市時間太短，歷史樣本不夠，不提供機率。</p>';
  // 歷史上沒發生過，不代表不會發生：不寫 0% 和 100%
  const P = v => v < 0.005 ? '不到 1%' : v > 0.995 ? '超過 99%' : (v * 100).toFixed(0) + '%', R = (v, d) => v > 100 ? '翻倍以上' : pc(v, d);
  return `<table class="prob"><thead><tr><th>多久之後</th><th>中途大跌的機率</th><th>上漲機率</th><th>可能範圍</th></tr></thead><tbody>${fc.map(f => { if (!f.ok) return `<tr><td>${esc(f.label)}</td><td colspan="3">歷史樣本不足</td></tr>`; const l = lift(f.ddP, f.ddBase), d = f.h <= 7 ? 1 : 0; return `<tr><td>${esc(f.label)}</td><td><span class="row between"><small>跌逾 ${f.dd}%</small><b class="num">${P(f.ddP)}</b></span><span class="track" role="img" aria-label="大跌機率 ${P(f.ddP)}，平常 ${P(f.ddBase)}"><i style="width:${f.ddP * 100}%"></i><u style="left:${f.ddBase * 100}%"></u></span><small class="${l[0]}">${l[1]}，平常 ${P(f.ddBase)}</small></td><td class="num">${P(f.base)}</td><td class="num">${pc(f.p10, d)}<br>${R(f.p90, d)}</td></tr>`; }).join('')}</tbody></table>
  <small>橘色長條是現在的大跌機率，白線是平常的機率，這一欄最有參考價值。「可能範圍」是十次大約有八次會落在的區間。「上漲機率」只是歷史平均，因為回測找不到能猜準漲跌方向的方法。半年和一年請只看範圍。</small>${note}`;
}
export const sigCard = g => `<article><h3><span class="dot" style="background:${g.on ? (g.side === 'risk' ? 'var(--crit)' : 'var(--good)') : '#555'}"></span>${esc(g.name)}${g.val ? `<span class="tag">${esc(g.val)}</span>` : ''}${g.on && g.since > 1 ? `<span class="tag">已 ${g.since} 天</span>` : ''}</h3><p>${esc(g.why)}</p>${g.st?.ok ? `<small>歷史上出現後 20 天內，${g.side === 'risk' ? '最深跌超過 5%' : '上漲且中途沒跌超過 5%'}的機率 ${(g.st.p * 100).toFixed(0)}%，平常 ${(g.st.base * 100).toFixed(0)}%：${esc(g.st.grade)}（${g.st.ep} 段）</small>` : '<small>歷史樣本太少，無法檢驗</small>'}</article>`;
export const ALERT = { critical: '避開', serious: '注意', warning: '提醒', info: '知道一下' };
export const warnBox = (list, names = ALERT) => list.map(([k, t, d]) => `<div class="alert ${k}"><b class="${k}">${names[k]}</b><span><b>${esc(t)}</b>　${esc(d)}</span></div>`).join('');
export const checks = r => `<ul class="checks">${r.map(([ok, t]) => `<li><span class="${ok ? 'good' : 'serious'}" aria-hidden="true">${ok ? '✓' : '✕'}</span><span>${esc(t)}</span><span></span></li>`).join('')}</ul>`;
export const scores = (a, rows) => `<div class="blocks">${rows.map(([k, v]) => `<div><span>${k}</span><div class="bar"><i style="width:${v ?? 0}%"></i></div><b class="num" style="text-align:right">${v == null ? '—' : n(v)}</b></div>`).join('')}</div>`;
export const rowsTable = rows => `<table><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v}</td></tr>`).join('')}</tbody></table>`;
export { act };
// 簡易版只留結論和該做什麼；專業版看全部數據。標了 .pro 的區塊在簡易版收起來，.easy 相反
export const modeSwitch = () => `<span class="seg" role="group" aria-label="顯示內容">${[['easy', '簡易'], ['pro', '專業']].map(([k, t]) => `<button type="button" data-set-mode="${k}" aria-pressed="${settings().mode === k}">${t}</button>`).join('')}</span>`;
export const easyNote = t => `<div class="easy card" style="margin-top:24px"><p>簡易版收起了${t}。</p><p style="margin-top:10px"><button type="button" data-set-mode="pro">切換到專業版，看全部</button></p></div>`;
// 長頁面的分區選單：點了捲到那一區，捲動時標出現在看到哪裡
export const jumpBar = items => `<nav class="sub jump" aria-label="這一頁的分區">${items.map(([k, t, c]) => `<button type="button" data-to="${k}"${c ? ` class="${c}"` : ''}>${t}</button>`).join('')}</nav>`;
export function jump(box) {
  const nav = $('.jump', box), B = $$('[data-to]', nav), at = b => $(`[data-sec="${b.dataset.to}"]`, box); let raf = 0, held = null;
  const mark = b => { if (!b || b.getAttribute('aria-current')) return; B.forEach(x => x === b ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current')); nav.scrollTo({ left: b.offsetLeft - nav.clientWidth / 2 + b.offsetWidth / 2 }); };
  const look = () => { raf = 0; if (held) return; const line = nav.getBoundingClientRect().bottom + 40; let cur = B[0], best = -Infinity; for (const b of B) { const e = at(b); if (!e?.offsetParent) continue; const t = e.getBoundingClientRect().top; if (t <= line && t > best) { best = t; cur = b; } } mark(cur); };
  const on = () => { raf ||= requestAnimationFrame(look); };
  nav.addEventListener('click', e => { const b = e.target.closest('[data-to]'), s = b && at(b); if (!s) return; mark(b); clearTimeout(held); held = setTimeout(() => { held = null; }, 900); s.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); s.tabIndex = -1; s.focus({ preventScroll: true }); });
  addEventListener('scroll', on, { passive: true }); on(); return () => { removeEventListener('scroll', on); clearTimeout(held); };
}
// 同一個分頁底下的子頁：每頁有自己的網址，按上一頁才回得去
export const SUBS = { home: [['home', '今日速報'], ['news', '新聞'], ['cal', '行事曆'], ['us', '美股']], pick: [['pick', '選股'], ['learn', '策略教室'], ['shape', 'K 線型態']], flow: [['flow', '族群輪動'], ['inst', '大戶買賣'], ['map', '資金地圖']], hold: [['hold', '我的持股'], ['log', '交易紀錄'], ['plan', '策略筆記'], ['risk', '風控工具'], ['live', '盤中看盤']] };
export const showTab = box => { const s = box.querySelector('nav.sub:not(.jump)'), a = s?.querySelector('[aria-current]'); if (a) { const r = a.getBoundingClientRect(), q = s.getBoundingClientRect(); s.scrollLeft += r.left - q.left - (q.width - r.width) / 2; } };
export const subnav = (group, now) => `<nav class="sub" aria-label="分頁">${SUBS[group].map(([k, t]) => `<a href="#${k}" ${k === now ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
// 可以點欄名排序的表格。cols：[[鍵, 欄名, 顯示函式, 排序值函式?], …]；st：{ sort, dir }
export function sortRows(rows, cols, st) { const c = cols.find(x => x[0] === st.sort); if (!c) return rows; const f = c[3] || (r => r[c[0]]), v = r => { const x = f(r); return x == null || x === '' ? null : x; }; return [...rows].sort((a, b) => { const x = v(a), y = v(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x < y ? -1 : x > y ? 1 : 0) * st.dir; }); }
export const headCells = (cols, st) => cols.map(([k, t, , , c]) => `<th ${c ? `class="${c}" ` : ''}${st.sort === k ? `aria-sort="${st.dir < 0 ? 'descending' : 'ascending'}"` : ''}><button data-sort="${k}">${t}${st.sort === k ? (st.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('');
export const turn = (st, k, first = -1) => { if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = first; } };
