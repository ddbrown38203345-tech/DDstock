// 登入畫面兩邊的小精靈：小K（一根 K 棒）和小盾（風險控制）。自己畫的，沒有用別人的角色
// 眼睛會跟著滑鼠；點一下會跳、說一句話，小K 還會變長變短、換紅換綠。系統設定「減少動態」時不跳
import { $, $$ } from './util.js';

const EYES = '<g class="sp-eye"><circle cx="48" cy="74" r="8.5" fill="#fff"/><circle cx="72" cy="74" r="8.5" fill="#fff"/><g class="sp-pu"><circle cx="48" cy="75" r="4" fill="#17181c"/><circle cx="72" cy="75" r="4" fill="#17181c"/><circle cx="49.6" cy="73.4" r="1.4" fill="#fff"/><circle cx="73.6" cy="73.4" r="1.4" fill="#fff"/></g></g><g class="sp-lid"><path d="M40 75q8 6 16 0M64 75q8 6 16 0" fill="none" stroke="#17181c" stroke-width="3" stroke-linecap="round"/></g>';
const CHEEK = '<ellipse cx="39" cy="87" rx="5" ry="3" fill="#fff" opacity=".35"/><ellipse cx="81" cy="87" rx="5" ry="3" fill="#fff" opacity=".35"/>';
// 小K：上下影線當天線和小尾巴，手上拿放大鏡看線圖
const K = `<svg viewBox="0 0 120 170" aria-hidden="true"><ellipse class="sp-sh" cx="60" cy="160" rx="30" ry="5"/><g class="sp-body"><path d="M60 40V14" stroke="var(--sp)" stroke-width="5" stroke-linecap="round"/><circle cx="60" cy="12" r="5" fill="var(--mark)"/><path d="M48 136v14M72 136v14" stroke="var(--sp)" stroke-width="6" stroke-linecap="round"/><rect class="sp-k" x="28" y="38" width="64" height="100" rx="12" fill="var(--sp)"/>${EYES}${CHEEK}<path class="sp-mo" d="M53 90q7 7 14 0" fill="none" stroke="#17181c" stroke-width="3" stroke-linecap="round"/><path d="M30 104q-14 6-16 20" fill="none" stroke="var(--sp)" stroke-width="7" stroke-linecap="round"/><g class="sp-arm"><path d="M90 104q12-4 14-14" fill="none" stroke="var(--sp)" stroke-width="7" stroke-linecap="round"/><circle cx="106" cy="72" r="13" fill="#8cc3ff55" stroke="var(--ink)" stroke-width="4"/><path d="M104 86l-3 12" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/><path d="M98 76l5-5 4 3 6-7" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g></g></svg>`;
// 小盾：抱著一張停損單
const D = `<svg viewBox="0 0 120 170" aria-hidden="true"><ellipse class="sp-sh" cx="60" cy="160" rx="30" ry="5"/><g class="sp-body"><path d="M48 132v18M72 132v18" stroke="var(--blue)" stroke-width="6" stroke-linecap="round"/><path d="M60 34c12 9 24 12 36 12v38c0 28-16 44-36 56-20-12-36-28-36-56V46c12 0 24-3 36-12z" fill="var(--blue)"/><path d="M60 44c9 6 18 9 27 10v31c0 22-12 34-27 44z" fill="#fff" opacity=".12"/>${EYES}${CHEEK}<path class="sp-mo" d="M53 89q7 6 14 0" fill="none" stroke="#17181c" stroke-width="3" stroke-linecap="round"/><path d="M27 92q-12 4-14 18" fill="none" stroke="var(--blue)" stroke-width="7" stroke-linecap="round"/><g class="sp-arm"><path d="M93 92q12 2 12 14" fill="none" stroke="var(--blue)" stroke-width="7" stroke-linecap="round"/><rect x="88" y="104" width="28" height="34" rx="4" fill="#fff" stroke="#17181c" stroke-width="2"/><path d="M93 113h18M93 120h12" stroke="#8b8f99" stroke-width="2.5" stroke-linecap="round"/><path d="M93 129l4 4 9-8" fill="none" stroke="#12762a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g></g></svg>`;
const SAY = {
  k: [['漲了！先別急著追', 1.12, 'up'], ['跌了，先看停損在哪', 0.8, 'dn'], ['我是小K，一根 K 棒就是一天', 1, 'up'], ['看一根不準，要看一整排', 1.05, 'up'], ['長長的影線，代表有人在搶', 0.9, 'dn']],
  d: ['我是小盾，先想會賠多少', '紅燈的時候，我也在休息', '一次不要買滿', '跌破停損就走，不要等', '看不懂的，先不要買'],
};

// 把 host 包成「小K｜卡片｜小盾」，回傳放卡片的那一格。busy(true) 是正在讀取：兩隻會一直跳
export function sprites(host) {
  host.innerHTML = `<div class="gw"><button type="button" class="sp sp-l" data-sp="k" aria-label="小K，點我一下">${K}</button><div class="card gate"></div><button type="button" class="sp sp-r" data-sp="d" aria-label="小盾，點我一下">${D}</button></div>`;
  const wrap = $('.gw', host), at = { k: 0, d: 0 };
  const look = e => { if (!wrap.isConnected) { removeEventListener('pointermove', look); return; } for (const b of $$('.sp', wrap)) { const r = b.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height * 0.44, d = Math.hypot(x, y) || 1, m = Math.min(4, d / 30); b.style.setProperty('--px', `${(x / d * m).toFixed(1)}px`); b.style.setProperty('--py', `${(y / d * m).toFixed(1)}px`); } };
  addEventListener('pointermove', look, { passive: true });
  for (const b of $$('.sp', wrap)) b.onclick = () => {
    const w = b.dataset.sp, i = at[w]++ % SAY[w].length, t = SAY[w][i]; $$('.sp-say', wrap).forEach(x => x.remove()); // 手機上兩句會疊在一起，一次只留一句
    if (w === 'k') { b.style.setProperty('--tall', t[1]); b.style.setProperty('--sp', `var(--${t[2]})`); }
    const s = document.createElement('span'); s.className = 'sp-say'; s.setAttribute('role', 'status'); s.textContent = w === 'k' ? t[0] : t; b.append(s); b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop'); clearTimeout(b.t); b.t = setTimeout(() => s.remove(), 3200);
  };
  return { card: $('.gate', wrap), busy: on => wrap.classList.toggle('busy', on), cheer: on => wrap.classList.toggle('cheer', on) };
}
