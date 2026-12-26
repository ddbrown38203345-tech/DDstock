// 頁面上有虛線底線的詞：點一下，在旁邊跳出一兩句解釋（手機從底部升起）
import { $, esc, know } from './util.js';
import { TERMS } from './core/terms.js';

let now = null;
export function shut() { if (!now) return; now.el.remove(); now.from.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', out, true); removeEventListener('hashchange', shut); now = null; }
const out = e => { if (now && !now.el.contains(e.target) && !now.from.contains(e.target)) shut(); };
// 寬螢幕貼在那個詞旁邊，手機由樣式固定在底部
function place(el, from) { if (innerWidth <= 640) return; const r = from.getBoundingClientRect(), h = el.offsetHeight; el.style.left = Math.max(12, Math.min(innerWidth - el.offsetWidth - 12, r.left)) + 'px'; el.style.top = (r.bottom + h + 16 < innerHeight ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px'; }
export function explain(from) {
  if (now?.from === from) return shut(); shut(); const t = from.dataset.tm, d = TERMS.get(t); if (!d) return;
  const el = document.createElement('div'); el.id = 'tmc'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t); el.innerHTML = `<div class="row between"><b>${esc(t)}</b><button type="button" class="text">關閉</button></div><p>${esc(d)}</p><a href="#gloss">看所有名詞</a>`;
  document.body.append(el); from.setAttribute('aria-expanded', 'true'); now = { el, from };
  // 新手常錯：另外一份靜態檔，讀到了才補上去
  know('terms').then(K => { const x = K.rows.find(r => r.t === t)?.x; if (!x || now?.el !== el) return; const p = document.createElement('p'); p.innerHTML = `<b>新手常錯：</b>${esc(x)}`; $('p', el).after(p); place(el, from); }, () => { /* 讀不到就只看說明 */ });
  place(el, from); if (innerWidth > 640) addEventListener('scroll', shut, { once: true, passive: true });
  document.addEventListener('pointerdown', out, true); addEventListener('hashchange', shut);
  $('button', el).onclick = () => { shut(); from.focus({ preventScroll: true }); }; el.addEventListener('keydown', e => { if (e.key === 'Escape') { shut(); from.focus({ preventScroll: true }); } }); $('button', el).focus({ preventScroll: true });
}
