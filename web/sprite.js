// 小精靈：小K（一根 K 棒，說市場情緒）和小盾（風險控制，說危險還是沒事）。自己畫的，沒有用別人的角色
// 登入畫面兩邊各一隻；進來之後在速報、持股、個股、大盤、盤中看盤，還有第一次打開的頁面。說什麼由 core/guide.js 的規則決定
// 眼睛會跟著滑鼠；點一下會跳、說下一句。系統設定「減少動態」或設定選「不要動」時不動，選「不顯示」就整個收起來
import { $, $$, esc, settings } from './util.js';

const pen = (d, w = 3, c = '#17181c') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const EYES = `<g class="sp-eye"><circle cx="48" cy="74" r="8.5" fill="#fff"/><circle cx="72" cy="74" r="8.5" fill="#fff"/><g class="sp-pu"><circle cx="48" cy="75" r="4" fill="#17181c"/><circle cx="72" cy="75" r="4" fill="#17181c"/><circle cx="49.6" cy="73.4" r="1.4" fill="#fff"/><circle cx="73.6" cy="73.4" r="1.4" fill="#fff"/></g></g>`;
const CHEEK = '<ellipse cx="39" cy="87" rx="5" ry="3" fill="#fff" opacity=".35"/><ellipse cx="81" cy="87" rx="5" ry="3" fill="#fff" opacity=".35"/>';
// 表情：嘴巴、眉毛
const MOUTH = { smile: pen('M53 90q7 7 14 0'), grin: '<path d="M51 88h18q-1 11-9 11t-9-11z" fill="#17181c"/><path d="M55 96q5-3 10 0-2 3-5 3t-5-3z" fill="#ff8f93"/>', flat: pen('M54 93h12'), wave: pen('M50 93q3-4 6 0t6 0 6 0'), oh: '<ellipse cx="60" cy="94" rx="5" ry="6" fill="#17181c"/>' };
const BROW = { sad: pen('M40 62l11-4M80 62l-11-4'), mad: pen('M40 57l12 5M80 57l-12 5') };
// 小盾手上舉的牌子：危險是紅色八角，小心是黃色三角，沒事是打勾的停損單
const CARD = '<rect x="88" y="104" width="28" height="34" rx="4" fill="#fff" stroke="#17181c" stroke-width="2"/><path d="M93 113h18M93 120h12" stroke="#8b8f99" stroke-width="2.5" stroke-linecap="round"/><path d="M93 129l4 4 9-8" fill="none" stroke="#12762a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
const SIGN = { ok: CARD, care: `<g class="sp-sign">${pen('M104 104V84', 5, 'var(--ink)')}<path d="M104 46l19 34H85z" fill="#ffc53d" stroke="#17181c" stroke-width="3" stroke-linejoin="round"/>${pen('M104 58v10M104 74v.5', 4)}</g>`, stop: `<g class="sp-sign">${pen('M104 104V84', 5, 'var(--ink)')}<path d="M96 44h16l11 11v16l-11 11H96L85 71V55z" fill="#d62f37" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>${pen('M104 53v12M104 73v.5', 5, '#fff')}</g>` };
// 小K：上下影線當天線和小尾巴，手上拿放大鏡看線圖。熱的時候頭頂冒煙，冷的時候圍圍巾、發抖
const LOOKS = { '': [MOUTH.smile], hot: [MOUTH.grin, '', `<g class="sp-puff">${pen('M34 28q-6-6 0-12t0-12', 3.5, 'var(--mute)')}${pen('M88 28q-6-6 0-12t0-12', 3.5, 'var(--mute)')}</g>`], warm: [MOUTH.smile], cool: [MOUTH.flat, BROW.sad, '<path class="sp-drop" d="M88 50q7 9 0 13-7-4 0-13z" fill="#8cc3ff"/>'], cold: [MOUTH.wave, BROW.sad, `<g><rect x="24" y="104" width="72" height="13" rx="6.5" fill="var(--blue)"/><path d="M36 112v20q0 4 5 4h3q5 0 5-4v-20z" fill="var(--blue)"/>${pen('M39 124h8', 2, '#fff')}</g><g class="sp-snow" fill="var(--soft)"><circle cx="18" cy="44" r="3"/><circle cx="104" cy="30" r="3"/><circle cx="30" cy="18" r="2.4"/></g>`] };
const K = (pose = '') => { const [mouth, brow = '', more = ''] = LOOKS[pose] || LOOKS['']; return `<svg viewBox="0 0 120 170" aria-hidden="true"><ellipse class="sp-sh" cx="60" cy="160" rx="30" ry="5"/><g class="sp-body"><g class="sp-top"><path d="M60 42V14" stroke="var(--sp)" stroke-width="5" stroke-linecap="round"/><circle cx="60" cy="12" r="5" fill="var(--mark)"/></g><path d="M48 136v14M72 136v14" stroke="var(--sp)" stroke-width="6" stroke-linecap="round"/><rect class="sp-k" x="28" y="38" width="64" height="100" rx="12" fill="var(--sp)"/>${EYES}${CHEEK}${brow}${mouth}<path d="M30 104q-14 6-16 20" fill="none" stroke="var(--sp)" stroke-width="7" stroke-linecap="round"/><g class="sp-arm"><path d="M90 104q12-4 14-14" fill="none" stroke="var(--sp)" stroke-width="7" stroke-linecap="round"/><circle cx="106" cy="72" r="13" fill="#8cc3ff55" stroke="var(--ink)" stroke-width="4"/><path d="M104 86l-3 12" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/><path d="M98 76l5-5 4 3 6-7" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g>${more}</g></svg>`; };
// 小盾：抱著一張停損單；要警告的時候舉牌子
const D = (pose = '') => { const [mouth, brow] = { stop: [MOUTH.oh, BROW.mad], care: [MOUTH.flat, BROW.sad] }[pose] || [MOUTH.smile, '']; return `<svg viewBox="0 0 120 170" aria-hidden="true"><ellipse class="sp-sh" cx="60" cy="160" rx="30" ry="5"/><g class="sp-body"><path d="M48 132v18M72 132v18" stroke="var(--blue)" stroke-width="6" stroke-linecap="round"/><path d="M60 34c12 9 24 12 36 12v38c0 28-16 44-36 56-20-12-36-28-36-56V46c12 0 24-3 36-12z" fill="var(--blue)"/><path d="M60 44c9 6 18 9 27 10v31c0 22-12 34-27 44z" fill="#fff" opacity=".12"/>${EYES}${CHEEK}${brow}${mouth}<path d="M27 92q-12 4-14 18" fill="none" stroke="var(--blue)" stroke-width="7" stroke-linecap="round"/><g class="sp-arm"><path d="M93 92q12 2 12 14" fill="none" stroke="var(--blue)" stroke-width="7" stroke-linecap="round"/>${SIGN[pose] || CARD}</g></g></svg>`; };
const WHO = { k: ['小K', K], d: ['小盾', D] };
const SAY = {
  k: [['漲了！先別急著追', 1.12, 'up'], ['跌了，先看停損在哪', 0.8, 'dn'], ['我是小K，一根 K 棒就是一天', 1, 'up'], ['看一根不準，要看一整排', 1.05, 'up'], ['長長的影線，代表有人在搶', 0.9, 'dn']],
  d: ['我是小盾，先想會賠多少', '紅燈的時候，我也在休息', '一次不要買滿', '跌破停損就走，不要等', '看不懂的，先不要買'],
};

// 眼睛跟著滑鼠看，離開那一頁就停
function watch(wrap) {
  const look = e => { if (!wrap.isConnected) { removeEventListener('pointermove', look); return; } for (const b of $$('.sp', wrap)) { const r = b.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height * 0.44, d = Math.hypot(x, y) || 1, m = Math.min(4, d / 30); b.style.setProperty('--px', `${(x / d * m).toFixed(1)}px`); b.style.setProperty('--py', `${(y / d * m).toFixed(1)}px`); } };
  addEventListener('pointermove', look, { passive: true });
}
const hop = b => { b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop'); }, shown = () => settings().pal !== 'off';

// 一隻小精靈加一個對話框。G 是 core/guide.js 的結果；點牠或按「下一句」換一句。close：按 ✕ 收起來時要做的事，只有帶路的才有
export function pal(host, who, G, close = null) {
  if (!host) return null; if (!G || !shown()) { host.hidden = true; return null; }
  const [name, art] = WHO[who]; let i = 0; host.hidden = false; host.className = `pal ${G.tone || ''}`;
  host.innerHTML = `<button type="button" class="sp" data-pose="${esc(G.pose || '')}">${art(G.pose)}<small>${name}</small></button><div class="pal-b pal-t"></div>`;
  const b = $('.sp', host), t = $('.pal-t', host), fit = x => { b.style.setProperty('--sp', x.up == null ? 'var(--up)' : x.up ? 'var(--up)' : 'var(--dn)'); b.style.setProperty('--tall', x.tall ?? 1); };
  const draw = () => { const L = G.lines, x = L[i % L.length]; b.setAttribute('aria-label', L.length > 1 ? `${name}，點我說下一句` : `${name}，點我一下`); t.innerHTML = `<b>${G.tag ? `<span class="tag">${esc(G.tag)}</span> ` : ''}${esc(x.t)}</b>${x.d ? `<span>${esc(x.d)}</span>` : ''}${x.to || L.length > 1 ? `<span class="pal-a">${x.to ? `<a href="#${esc(x.to)}">${esc(x.go)}</a>` : ''}${L.length > 1 ? `<button type="button" class="text" data-nx>下一句 ${i % L.length + 1}／${L.length}</button>` : ''}</span>` : ''}${close ? '<button type="button" class="pal-x" data-ok aria-label="知道了，不用再說明這一頁">✕</button>' : ''}`; };
  const next = () => { i++; t.setAttribute('aria-live', 'polite'); draw(); hop(b); }; fit(G); draw(); if (!host.dataset.eyes) { host.dataset.eyes = 1; watch(host); }
  host.onclick = e => { if (e.target.closest('.sp')) next(); else if (e.target.closest('[data-nx]')) { next(); $('[data-nx]', t)?.focus({ preventScroll: true }); } else if (e.target.closest('[data-ok]')) close(); };
  // 有新的狀況：換第一句（盤中的指數、讀完 K 線後的健檢）
  return { put: (line, look = {}) => pal(host, who, { ...G, ...look, lines: [line, ...G.lines] }, close), set: x => pal(host, who, x, close) };
}
// 站在結論旁邊的一隻，沒有對話框；點一下說一句
export function perch(host, who, [pose, text]) {
  if (!host || !shown()) return; const [name, art] = WHO[who]; host.innerHTML = `<button type="button" class="sp" data-pose="${esc(pose)}" aria-label="${name}，點我一下">${art(pose)}</button>`; const b = $('.sp', host); watch(host); let off = 0;
  b.onclick = () => { $('.sp-say', b)?.remove(); clearTimeout(off); const s = document.createElement('span'); s.className = 'sp-say'; s.setAttribute('role', 'status'); s.textContent = text; b.append(s); hop(b); off = setTimeout(() => s.remove(), 4200); };
}

// 把 host 包成「小K｜卡片｜小盾」，回傳放卡片的那一格。busy(true) 是正在讀取：兩隻會一直跳
export function sprites(host) {
  host.innerHTML = `<div class="gw"><button type="button" class="sp sp-l" data-sp="k" aria-label="小K，點我一下">${K()}</button><div class="card gate"></div><button type="button" class="sp sp-r" data-sp="d" aria-label="小盾，點我一下">${D()}</button></div>`;
  const wrap = $('.gw', host), at = { k: 0, d: 0 };
  watch(wrap);
  for (const b of $$('.sp', wrap)) b.onclick = () => {
    const w = b.dataset.sp, i = at[w]++ % SAY[w].length, t = SAY[w][i]; $$('.sp-say', wrap).forEach(x => x.remove()); // 手機上兩句會疊在一起，一次只留一句
    if (w === 'k') { b.style.setProperty('--tall', t[1]); b.style.setProperty('--sp', `var(--${t[2]})`); }
    const s = document.createElement('span'); s.className = 'sp-say'; s.setAttribute('role', 'status'); s.textContent = w === 'k' ? t[0] : t; b.append(s); hop(b); clearTimeout(b.t); b.t = setTimeout(() => s.remove(), 3200);
  };
  return { card: $('.gate', wrap), busy: on => wrap.classList.toggle('busy', on), cheer: on => wrap.classList.toggle('cheer', on) };
}
