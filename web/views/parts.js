// 幾個頁面共用的區塊
import { esc, n, pc, act } from '../util.js';

const lift = (p, b) => p >= b * 1.25 && p - b >= 0.03 ? ['serious', '偏高'] : p <= b * 0.8 && b - p >= 0.03 ? ['good', '偏低'] : ['mute', '正常'];
// 各天期的大跌機率、上漲機率與可能範圍
export function probs(fc, note = '') {
  if (!fc) return '<p class="mute">上市時間太短，歷史樣本不夠，不提供機率。</p>';
  const P = v => (v * 100).toFixed(0) + '%', R = (v, d) => v > 100 ? '翻倍以上' : pc(v, d);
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
// 同一個分頁底下的子頁：每頁有自己的網址，按上一頁才回得去
export const SUBS = { flow: [['flow', '族群輪動'], ['inst', '大戶買賣'], ['map', '資金地圖']], hold: [['hold', '我的持股'], ['log', '交易紀錄'], ['plan', '策略筆記'], ['risk', '風控工具']] };
export const subnav = (group, now) => `<nav class="sub" aria-label="分頁">${SUBS[group].map(([k, t]) => `<a href="#${k}" ${k === now ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
// 可以點欄名排序的表格。cols：[[鍵, 欄名, 顯示函式, 排序值函式?], …]；st：{ sort, dir }
export function sortRows(rows, cols, st) { const c = cols.find(x => x[0] === st.sort); if (!c) return rows; const f = c[3] || (r => r[c[0]]), v = r => { const x = f(r); return x == null || x === '' ? null : x; }; return [...rows].sort((a, b) => { const x = v(a), y = v(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x < y ? -1 : x > y ? 1 : 0) * st.dir; }); }
export const headCells = (cols, st) => cols.map(([k, t]) => `<th ${st.sort === k ? `aria-sort="${st.dir < 0 ? 'descending' : 'ascending'}"` : ''}><button data-sort="${k}">${t}${st.sort === k ? (st.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('');
export const turn = (st, k, first = -1) => { if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = first; } };
