// 行事曆：除權息、法說會、股東會、處置、停止融券、期貨結算、公布期限、休市
import { $, esc, load, lists, store, go, md } from '../util.js';
import { mine } from '../book.js';
import { today } from './forms.js';

const WHY = {
  ex: '除息當天股價會先扣掉股利，看起來下跌不是真的跌。想領股利要在前一天收盤前買進，但不要只為了領股利追高。', conf: '公司說明營運狀況，前後幾天波動常會變大。持股太多的話，先減到睡得著的數量。', meet: '股東臨時會多半有重要議案，改選董監事時股價可能波動。',
  punish: '被處置的股票要隔幾分鐘才撮合一次，想賣不一定賣得掉。處置結束前先不要買。', halt: '借券賣出的人要先買回，股價可能短暫上漲。這種上漲跟公司好不好無關，不要追。', settle: '每月第三個星期三，大戶會調整期貨部位，尾盤容易突然拉高或殺低。', due: '每月 10 日前公布上月營收，季報有固定期限。最後幾天常有好壞消息一起出來。', hol: '休市期間國外還在交易，開盤可能一次補漲或補跌。連假前先把水位降到燈號上限以下。',
};
export const day = d => { const k = Math.round((Date.parse(d) - Date.parse(today())) / 864e5), w = '日一二三四五六'[new Date(d + 'T00:00:00Z').getUTCDay()]; return { date: `${md(d)}（${w}）`, when: k === 0 ? '今天' : k === 1 ? '明天' : k > 1 ? `${k} 天後` : `${-k} 天前` }; };
export const line = ([, k, id, t], C, head = '') => `<li>${head}<span><span class="tag ${k === 'punish' ? 'bad' : k === 'halt' ? 'warn' : ''}">${esc(C.kinds[k])}</span> ${id ? `<a href="${go(id)}"><b>${esc(C.names[id] || id)}</b></a> <small>${esc(id)}</small>　` : ''}${esc(t)}</span></li>`;
// 自選與持股的事件，加上整個市場的事件
export const own = (C, ids) => C.events.filter(e => e[0] >= today() && (!e[2] || ids.has(e[2])));

export default async function (box) {
  const C = await load('cal'), ids = new Set([...lists.ids(), ...mine.calc().hold.map(h => h.id)]), st = { scope: ids.size ? 'mine' : 'all', off: [], ...store.get('cal', {}) }, live = C.events.filter(e => e[0] >= today());
  box.innerHTML = `<h1>行事曆</h1><p class="lead mute">先知道哪幾天容易波動，就不會被突然的漲跌嚇到。</p>
  <div class="row" style="margin-top:12px"><span class="seg" id="sc" role="group" aria-label="看哪些股票">${[['mine', '自選與持股'], ['all', '全部'], ['mk', '只看大盤']].map(([k, t]) => `<button data-s="${k}">${t}</button>`).join('')}</span></div><div class="chips" id="kd" style="margin-top:10px" role="group" aria-label="事件種類"></div>
  <div id="out" aria-live="polite"></div>
  <h2>這些日子為什麼重要</h2><div class="card"><dl class="kv2">${Object.entries(C.kinds).map(([k, t]) => `<dt>${esc(t)}</dt><dd>${WHY[k]}</dd>`).join('')}</dl></div>
  <h2>新股申購抽籤</h2><div class="card"><p>抽籤日期沒有可以自動取得的開放資料，請直接看證交所的公告。</p><p style="margin-top:10px"><a class="btn" href="https://www.twse.com.tw/zh/announcement/public.html" target="_blank" rel="noopener">看證交所申購公告</a></p></div>
  <p class="mute" style="margin-top:14px">除權息、股東會、停止融券和處置來自證交所與櫃買的公開資料。法說會從每天的重大訊息整理，只收得到公司有公告的場次，可能不完整。以公司公告為準。</p>`;
  function draw() {
    const base = live.filter(e => st.scope === 'all' || !e[2] || (st.scope === 'mine' && ids.has(e[2]))), v = base.filter(e => !st.off.includes(e[1])), far = new Date(Date.parse(today()) + 45 * 864e5).toISOString().slice(0, 10), soon = v.filter(e => e[0] <= far), late = v.filter(e => e[0] > far);
    const grid = a => { const by = {}; for (const e of a) (by[e[0]] ??= []).push(e); return `<h2 class="sr">日期</h2><div class="days">${Object.entries(by).map(([d, l]) => { const x = day(d); return `<section class="card"><h3>${x.date}<small>${x.when}</small></h3><ul>${l.map(e => line(e, C)).join('')}</ul></section>`; }).join('')}</div>`; };
    for (const b of $('#sc', box).children) b.setAttribute('aria-pressed', b.dataset.s === st.scope); $('#kd', box).innerHTML = Object.entries(C.kinds).map(([k, t]) => { const c = base.filter(e => e[1] === k).length; return `<button data-k="${k}" aria-pressed="${!st.off.includes(k)}" ${c ? '' : 'disabled'}>${esc(t)} ${c}</button>`; }).join('');
    $('#out', box).innerHTML = `${st.scope === 'mine' && !ids.size ? '<div class="card" style="margin-top:14px"><p>還沒有自選或持股，下面先列出大盤的重要日子。加入股票後，它們的除權息和法說會就會出現在這裡。</p></div>' : ''}${soon.length ? grid(soon) : '<p class="card" style="margin-top:14px">這個條件下，45 天內沒有事件。</p>'}${late.length ? `<details><summary>45 天之後還有 ${late.length} 件</summary>${grid(late)}</details>` : ''}`;
  }
  // 按過才存：光是打開這頁就存，會用預設值蓋掉別台設好的
  const keep = () => { store.set('cal', st); draw(); };
  $('#sc', box).onclick = e => { const s = e.target.dataset?.s; if (s) { st.scope = s; keep(); } }; $('#kd', box).onclick = e => { const k = e.target.closest('button')?.dataset.k; if (k) { st.off = st.off.includes(k) ? st.off.filter(x => x !== k) : [...st.off, k]; keep(); $(`[data-k="${k}"]`, box)?.focus(); } };
  draw();
}
