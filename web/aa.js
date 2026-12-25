// 「Aa」：看不清楚時，隨時可以調字級、深淺、簡易或專業。設定頁也用同一組按鈕
import { $, $$, settings, store, applySettings, toast } from './util.js';

export const LOOK = [
  ['size', '字的大小', [['m', '標準'], ['l', '大'], ['xl', '特大']]],
  ['theme', '背景', [['dark', '深色'], ['light', '淺色'], ['auto', '跟著手機']]],
  ['mode', '內容多少', [['easy', '簡易'], ['pro', '專業']], '簡易只留結論和該做什麼；專業顯示全部數據。'],
  ['color', '漲跌顏色', [['tw', '紅漲綠跌'], ['us', '綠漲紅跌'], ['cb', '橘漲藍跌']], '分不清紅綠時選橘漲藍跌。'],
];
export const lookHTML = (keys = LOOK.map(x => x[0])) => { const s = settings(); return LOOK.filter(x => keys.includes(x[0])).map(([k, t, list, tip]) => `<div class="lk"><b>${t}</b><span class="seg" role="group" aria-label="${t}">${list.map(([v, name]) => `<button type="button" data-look="${k}:${v}" aria-pressed="${(s[k] || list[0][0]) === v}">${name}</button>`).join('')}</span>${tip ? `<small>${tip}</small>` : ''}</div>`).join(''); };
// 只換樣式，不必重畫，捲到的位置也不會跑掉。圖表收到 dd:look 會自己換色
export function setLook(k, v) {
  if (!store.set('set', { ...settings(), [k]: v })) return toast('瀏覽器不允許儲存設定'); const root = document.documentElement, was = root.dataset.theme; applySettings();
  $$(`[data-look^="${k}:"]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.look === `${k}:${v}`)); if (was === root.dataset.theme) dispatchEvent(new Event('dd:look')); dispatchEvent(new Event('scroll'));
}
export function openLook(anchor) {
  if ($('#look')) return shutLook(); const d = document.createElement('div'); d.id = 'look'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', '畫面設定');
  d.innerHTML = `${lookHTML(['size', 'theme', 'mode'])}<p class="row between"><a href="#set">更多設定</a><button type="button" class="main" data-shut>完成</button></p>`; document.body.append(d); anchor.setAttribute('aria-expanded', 'true'); open = { d, anchor };
  document.addEventListener('pointerdown', out); addEventListener('hashchange', shutLook); d.addEventListener('keydown', e => { if (e.key === 'Escape') { shutLook(); anchor.focus(); } }); $('[data-shut]', d).onclick = () => { shutLook(); anchor.focus(); }; $('[aria-pressed=true]', d)?.focus({ preventScroll: true });
}
let open = null; const out = e => { if (open && !open.d.contains(e.target) && !open.anchor.contains(e.target)) shutLook(); };
export function shutLook() { if (!open) return; open.d.remove(); open.anchor.setAttribute('aria-expanded', 'false'); open = null; document.removeEventListener('pointerdown', out); removeEventListener('hashchange', shutLook); }
