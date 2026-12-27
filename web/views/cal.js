// 行事曆：先看接下來五週哪天有事，點日期看內容；可以一次加到手機的行事曆。除權息、法說會、股東會、處置、停止融券、期貨結算、公布期限、休市
import { $, esc, load, lists, store, go, twDay, toast, md, saveFile } from '../util.js';
import { WD, wd, addDays, alive, byDay, dayName, toICS, weeks, when } from '../core/dates.js';
import { mine } from '../book.js';
import { subnav, tm } from './parts.js';

const WHY = {
  ex: '除息當天股價會先扣掉股利，看起來下跌不是真的跌。想領股利要在前一天收盤前買進，但不要只為了領股利追高。', conf: '公司說明營運狀況，前後幾天波動常會變大。持股太多的話，先減到睡得著的數量。', meet: '股東臨時會多半有重要議案，改選董監事時股價可能波動。',
  punish: '處置期間可能改為分段撮合，買賣雙方的價格和數量合得來才會成交。公告迄日可能順延，請先確認交易條件。', halt: '借券賣出的人要先買回，股價可能短暫上漲。這種上漲跟公司好不好無關，不要追。', settle: '每月第三個星期三，大戶會調整期貨部位，尾盤容易突然拉高或殺低。', due: '每月 10 日前公布上月營收，季報有固定期限。最後幾天常有好壞消息一起出來。', hol: '休市期間國外還在交易，開盤可能一次補漲或補跌。連假前先把水位降到燈號上限以下。',
}, LABEL = { ex: '除權息', conf: '法說會', punish: '處置', halt: '停止融券' };

// 總覽、風險和行事曆共用同一份明細，日期各自保留。上櫃表的撮合循環沒有標單位。
export function tradingDetail(C, id, named = false) {
  const entry = C?.trading?.[id]; if (!entry) return '';
  const { mode, periods } = entry, name = named ? [id, C.names[id] !== id && C.names[id]].filter(Boolean).join(' ') : '上櫃';
  const title = [name, mode?.flags.join('、'), periods.length && periods.length + ' 筆處置公告'].filter(Boolean).join(' · ');
  const conditions = mode ? `<p><b>${esc(mode.date)} 交易條件</b><br>${esc(mode.flags.join('、'))}。${mode.frequency ? `撮合循環原值 ${esc(mode.frequency)}（原表未標單位）。` : ''}</p>` : '';
  const list = periods.map(p => `<section><b>${esc(p.date)} 公告</b><p>${esc(p.from)} 至 ${esc(p.to)}${p.min ? `，約每 ${esc(p.min)} 分鐘撮合一次` : ''}。</p>
    ${p.terms ? `<details class="fold"><summary>查看這次的處置條件</summary><p>${esc(p.terms)}</p></details>` : ''}</section>`).join('');
  return `<details class="fold"><summary>${esc(title)}</summary><div class="card" style="display:grid;gap:12px">
    ${conditions}${periods.length ? '<small>下列是公告期間。遇休市或暫停交易可能順延，請向櫃買中心確認實際迄日。</small>' : ''}${list}
    <small>撮合是把買單和賣單配對，不保證成交。交易前請先向券商核對。</small></div></details>`;
}

function allTrading(C) {
  const ids = Object.keys(C.trading || {}).sort();
  return ids.length ? `<details class="fold"><summary>上櫃交易條件與處置公告（全部 ${ids.length} 檔）</summary>
    <p class="mute">櫃買中心公布的交易條件和各期公告，包含未開始及可能已結束的紀錄。</p>
    ${ids.map(id => tradingDetail(C, id, true)).join('')}</details>` : '';
}

// 一個事件一行：[種類] 股票　說明
export const line = (e, C, name = true) => `<li><span class="tag ${e[1] === 'punish' ? 'bad' : e[1] === 'halt' ? 'warn' : ''}">${esc(C.kinds[e[1]])}</span> ${name && e[2] ? `<a href="${go(e[2])}"><b>${esc(C.names[e[2]] || e[2])}</b></a> <small>${esc(e[2])}</small>　` : ''}${esc(e[3])}</li>`;
// 自選與持股的事件，加上整個市場的事件（已經結束的不算）
export const own = (C, ids) => C.events.filter(e => alive(e, twDay()) && (!e[2] || ids.has(e[2])));

export default async function (box) {
  const C = await load('cal'), T = twDay(), ids = new Set([...lists.ids(), ...mine.calc().hold.map(h => h.id)]), st = { scope: ids.size ? 'mine' : 'mk', off: [], ...store.get('cal', {}) }, live = C.events.filter(e => alive(e, T)), first = weeks(T, 1)[0], end = live.reduce((s, e) => e[0] > s ? e[0] : s, T), SPAN = 35; if (st.scope === 'mine' && !ids.size) st.scope = 'mk';
  let from = first, day = T, far = 20;
  box.innerHTML = `${subnav('home', 'cal')}<h1>行事曆</h1><p class="mute" style="margin-top:6px">先知道哪幾天容易波動，就不會被突然的漲跌嚇到。</p>
  <div class="row between" style="margin-top:12px"><span class="seg" id="sc" role="group" aria-label="看哪些事件">${[['mine', '我的股票'], ['mk', '只看大盤'], ['all', '全部公司']].map(([k, t]) => `<button data-s="${k}">${t}</button>`).join('')}</span><button id="ics">加到手機行事曆</button></div>
  <div class="calg"><section class="card" id="mon"></section><section class="card" id="dl" aria-live="polite"></section></div>
  ${allTrading(C)}
  <h2>接下來</h2><div id="out"></div>
  <details class="fold"><summary>只看某幾種事件</summary><div class="chips" id="kd" role="group" aria-label="事件種類"></div></details>
  <details class="fold"><summary>這些日子為什麼重要</summary><div class="card"><dl class="kv2">${Object.entries(C.kinds).map(([k, t]) => `<dt>${LABEL[k] ? tm(LABEL[k]) : esc(t)}</dt><dd>${WHY[k]}</dd>`).join('')}</dl></div></details>
  <details class="fold"><summary>新股申購抽籤</summary><div class="card"><p>抽籤日期沒有可以自動取得的開放資料，請直接看證交所的公告。</p><p style="margin-top:10px"><a class="btn" href="https://www.twse.com.tw/zh/announcement/public.html" target="_blank" rel="noopener">看證交所申購公告</a></p></div></details>
  <p class="mute" style="margin-top:14px">除權息、股東會、停止融券和處置來自證交所與櫃買的公開資料。法說會從每天的重大訊息整理，只收得到公司有公告的場次，可能不完整。以公司公告為準。</p>`;
  const picked = () => live.filter(e => (st.scope === 'all' || !e[2] || st.scope === 'mine' && ids.has(e[2])) && !st.off.includes(e[1]));
  function month(m) {
    const g = weeks(from); $('#mon', box).innerHTML = `<div class="row between"><button data-mv="-1" aria-label="往前五週" ${from > first ? '' : 'disabled'}>‹</button><h3 aria-live="polite">${md(g[0])} – ${md(g.at(-1))}</h3><button data-mv="1" aria-label="往後五週" ${g.at(-1) < end ? '' : 'disabled'}>›</button></div>
    <div class="mon">${[...WD].map((w, k) => `<b class="${k % 6 ? '' : 'mute'}">${w}</b>`).join('')}${g.map((d, i) => { const l = m[d] || [], hol = l.some(e => e[1] === 'hol'), o = l.filter(e => e[2]).length, k = l.length - o - (hol ? 1 : 0); return `<button type="button" data-d="${d}" class="${d < T ? 'past' : ''}${hol || wd(d) % 6 === 0 ? ' rest' : ''}${d === T ? ' now' : ''}" aria-pressed="${d === day}" aria-label="${dayName(d)}${d === T ? '，今天' : ''}，${l.length ? `${l.length} 件事` : '沒有事'}">${!i || d.endsWith('-01') ? `<em>${+d.slice(5, 7)} 月</em>` : ''}${+d.slice(8)}<small>${hol ? '休' : `${o ? `<i class="o">${o > 3 ? o : ''}</i>` : ''}${k ? '<i></i>' : ''}`}</small></button>`; }).join('')}</div><p class="legend"><span><i class="dt o"></i>${st.scope === 'mine' ? '我的股票' : '個股'}</span><span><i class="dt"></i>大盤</span></p>`;
  }
  const one = m => { const l = m[day] || []; $('#dl', box).innerHTML = `<h3>${dayName(day)}${day === T ? ' <small>今天</small>' : ''}</h3>${l.length ? `<ul class="evs">${l.slice(0, 30).map(e => line(e, C)).join('')}</ul>${l.length > 30 ? `<small>還有 ${l.length - 30} 件，切到「我的股票」比較好找。</small>` : ''}` : `<p class="mute" style="margin-top:6px">${wd(day) % 6 ? '這天沒有排定的事件。' : '週末不開盤。'}</p>`}`; };
  // 照日期排。今天和還沒結束的事件，上面那張卡片已經列出來了，多的時候先收起來
  function next(l) {
    const on = l.filter(e => e[0] <= T), g = {}; for (const e of l) if (e[0] > T) (g[e[0]] ??= []).push(e); const D = Object.entries(g), evs = a => `<ul class="evs">${a.slice(0, 12).map(e => line(e, C)).join('')}${a.length > 12 ? `<li><small>還有 ${a.length - 12} 件</small></li>` : ''}</ul>`, row = (h, s, a, fold) => `<li><b>${h}<small>${s}</small></b>${fold ? `<details><summary>${a.length} 件事，點開看</summary>${evs(a)}</details>` : evs(a)}</li>`;
    $('#out', box).innerHTML = !l.length ? '<p class="card">這個條件下，接下來沒有事件。</p>' : `<div class="card"><ul class="next">${on.length ? row('今天', on.some(e => e[0] < T) ? '含進行中' : '', on, on.length > 3) : ''}${D.slice(0, far).map(([d, a]) => row(dayName(d), when([d], T).when, a)).join('')}</ul>${D.length > far ? `<p style="margin-top:8px"><button data-far="1">再看後面 ${D.length - far} 天</button></p>` : ''}</div>`;
  }
  function draw() {
    const l = picked(), m = byDay(l); for (const b of $('#sc', box).children) b.setAttribute('aria-pressed', b.dataset.s === st.scope); month(m); one(m); next(l);
    $('#kd', box).innerHTML = Object.entries(C.kinds).map(([k, t]) => { const c = live.filter(e => e[1] === k && (st.scope === 'all' || !e[2] || st.scope === 'mine' && ids.has(e[2]))).length; return `<button data-k="${k}" aria-pressed="${!st.off.includes(k)}" ${c ? '' : 'disabled'}>${esc(t)} ${c}</button>`; }).join('');
  }
  // 按過才存：光是打開這頁就存，會用預設值蓋掉別台設好的
  const keep = () => { store.set('cal', st); draw(); };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.s) { if (d.s === 'mine' && !ids.size) return toast('還沒有自選或持股，先加入幾檔就會列出來'); st.scope = d.s; far = 20; keep(); } else if (d.k) { st.off = st.off.includes(d.k) ? st.off.filter(x => x !== d.k) : [...st.off, d.k]; keep(); $(`[data-k="${d.k}"]`, box)?.focus(); }
    else if (d.mv) { from = addDays(from, SPAN * d.mv); day = from === first ? T : from; draw(); ($(`[data-mv="${d.mv}"]:not(:disabled)`, box) || $('[data-mv]:not(:disabled)', box))?.focus({ preventScroll: true }); }
    else if (d.d) { day = d.d; const m = byDay(picked()); month(m); one(m); $(`[data-d="${day}"]`, box).focus({ preventScroll: true }); } else if (d.far) { far = 400; next(picked()); }
  });
  // 只放接下來 120 天、和自己有關的事件，手機行事曆才不會被塞滿
  $('#ics', box).onclick = () => {
    const l = own(C, st.scope === 'mk' ? new Set() : ids).filter(e => !st.off.includes(e[1]) && e[0] >= T && e[0] <= addDays(T, 120)); if (!l.length) return toast('接下來沒有可以加入的事件');
    const s = toICS(l.map(e => ({ uid: `${e[1]}-${e[2] || 'mk'}-${e[0]}`, d: e[0], to: e[4], time: e[1] === 'conf' ? e[3].slice(0, 5) : '', title: `${e[2] ? `${C.names[e[2]] || e[2]} ` : ''}${C.kinds[e[1]]}`, note: `${e[3]}。${WHY[e[1]]}` }))); saveFile(`DDstock-行事曆-${T}.ics`, s, 'text/calendar;charset=utf-8', `已下載 ${l.length} 件事，打開檔案後按「加入」，前一天晚上 8 點會提醒你`);
  };
  draw();
}
