// 使用者自己調的選項：字級、深淺、內容多少、遮金額、漲跌顏色、清單疏密。左上角的選單和設定頁共用同一組按鈕
import { $$, settings, store, applySettings, toast } from './util.js';

export const LOOK = [
  ['size', '字的大小', [['s', '小'], ['m', '標準'], ['l', '大'], ['xl', '特大'], ['xx', '超大']]],
  ['theme', '背景', [['dark', '深色'], ['light', '淺色'], ['auto', '跟著手機']]],
  ['mode', '內容多少', [['easy', '簡易'], ['pro', '專業']], '簡易只留結論和該做什麼；專業顯示全部數據。'],
  ['veil', '我的金額', [['', '顯示'], ['1', '遮起來']], '在外面看盤時，持股的市值、損益、股數和成本會變成色塊，漲跌 % 還看得到。'],
  ['color', '漲跌顏色', [['tw', '紅漲綠跌'], ['us', '綠漲紅跌'], ['cb', '橘漲藍跌']], '分不清紅綠時選橘漲藍跌。'],
  ['pal', '小精靈', [['', '會動'], ['still', '不要動'], ['off', '不顯示']], '小K 說今天的市場情緒，小盾說你的股票危險還是沒事，第一次打開的頁面會帶路。'],
  ['tight', '清單疏密', [['', '寬鬆'], ['1', '緊密']], '緊密時，一個畫面看得到比較多列。'],
];
const now = (s, k, list) => String(s[k] ?? list[0][0]);
export const lookHTML = (keys = LOOK.map(x => x[0]), tips = true) => { const s = settings(); return LOOK.filter(x => keys.includes(x[0])).map(([k, t, list, tip]) => `<div class="lk"><b>${t}</b><span class="seg" role="group" aria-label="${t}">${list.map(([v, name]) => `<button type="button" data-look="${k}:${v}" aria-pressed="${now(s, k, list) === v}">${name}</button>`).join('')}</span>${tip && tips ? `<small>${tip}</small>` : ''}</div>`).join(''); };
// 只換樣式，不必重畫，捲到的位置也不會跑掉。圖表收到 dd:look 會自己換色
export function setLook(k, v) {
  if (!store.set('set', { ...settings(), [k]: v })) return toast('瀏覽器不允許儲存設定'); const root = document.documentElement, was = root.dataset.theme; applySettings();
  $$(`[data-look^="${k}:"]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.look === `${k}:${v}`)); if (was === root.dataset.theme) dispatchEvent(new Event('dd:look')); dispatchEvent(new Event('scroll'));
}
