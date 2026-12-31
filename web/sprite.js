// 小精靈：小K（一根 K 棒，說市場情緒）和小盾（風險控制，說危險還是沒事）。自己畫的，沒有用別人的角色
// 登入畫面兩邊各一隻；進來之後在速報、持股、個股、大盤、盤中看盤，還有第一次打開的頁面。說什麼由 core/guide.js 的規則決定
// 眼睛會跟著滑鼠；點一下會跳、說下一句。系統設定「減少動態」或設定選「不要動」時不動，選「不顯示」就整個收起來
import { $, $$, esc, settings, know, md, twDay, twTime, PACK } from './util.js';
import { daily, nextUpdate, scene } from './core/guide.js';

const pen = (d, w = 3, c = '#17181c') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const EYES = `<g class="sp-eye"><circle cx="48" cy="74" r="8.5" fill="#fff"/><circle cx="72" cy="74" r="8.5" fill="#fff"/><g class="sp-pu"><circle cx="48" cy="75" r="4" fill="#17181c"/><circle cx="72" cy="75" r="4" fill="#17181c"/><circle cx="49.6" cy="73.4" r="1.4" fill="#fff"/><circle cx="73.6" cy="73.4" r="1.4" fill="#fff"/></g></g>`;
const CHEEK = '<ellipse cx="39" cy="87" rx="5" ry="3" fill="#fff" opacity=".35"/><ellipse cx="81" cy="87" rx="5" ry="3" fill="#fff" opacity=".35"/>';
// 表情：嘴巴、眉毛
const MOUTH = { smile: pen('M53 90q7 7 14 0'), flat: pen('M54 93h12'), wave: pen('M50 93q3-4 6 0t6 0 6 0'), oh: '<ellipse cx="60" cy="94" rx="5" ry="6" fill="#17181c"/>' };
const BROW = { sad: pen('M40 62l11-4M80 62l-11-4'), mad: pen('M40 57l12 5M80 57l-12 5') };
// 小K 的左手拿時鐘，右手依時段換道具。兩隻一起出場時，合拿中間那一件。
const ink = '#17181c', paper = '#fff', sun = '#ffcb50', sky = '#90d9ff', sea = '#38c7ac';
const fill = (d, c, w = 2.6) => `<path d="${d}" fill="${c}" stroke="${ink}" stroke-width="${w}" stroke-linejoin="round"/>`;
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const glass = sign => `${pen('M101 84l-5 20', 8)}${pen('M101 84l-5 20', 3, sun)}${dot(105, 66, 21, ink)}${dot(105, 66, 18, sky)}${dot(105, 66, 14, '#e7f7ff')}${pen(sign ? 'M105 57v10m0 7v.1' : 'M94 71l7-7 6 5 9-10', 4)}`;
const clock = `${dot(15, 111, 21, ink)}${dot(15, 111, 18, sun)}${dot(15, 111, 14, paper)}${pen('M15 102v9l7 4', 3.6)}`;
const arms = (d, k = true) => pen(d, 8, k ? 'var(--sp)' : 'var(--blue)');
const eyes = shut => !shut ? EYES : pen('M40 73q7 8 14 0m12 0q7 8 14 0', 4);
const frame = (h, pair = false) => `<svg viewBox="-8 -7 ${pair ? 292 : 140} 177" aria-hidden="true">${h}</svg>`;
const feet = c => `<ellipse class="sp-sh" cx="60" cy="160" rx="30" ry="5"/><g class="sp-body">${pen('M48 132v18h-4m28-18v18h4', 7, c)}`;
const KITEM = {
  stretch: arms('M30 101Q4 87 4 48M90 101q27-16 27-53') + pen('M21 13l8 11M6 25l10 5M101 13l-8 11M116 25l-10 5', 5, 'var(--mark)'),
  lens: glass(false),
  tea: pen('M105 92h9a9 9 0 1 1 0 18h-9', 7) + pen('M105 92h9a9 9 0 1 1 0 18h-9', 3, paper) +
    fill('M75 87h37v15q0 16-18 16t-19-16z', '#dbfaf2') + pen('M77 91h33', 4, '#be8041') + pen('M86 97v9h7v-5h-7', 3, '#14766f') +
    `<g class="sp-puff">${pen('M89 79c-9-8 8-12 0-21m14 20c-8-8 7-12 0-21', 4, 'var(--mute)')}</g>`,
  sleep: fill('M8 24q-2-18 18-23C4 24 32 36 42 20Q36 41 18 37Z', sun) + pen('M90 38h12L90 51h12m5-39h17l-17 18h17', 4, 'var(--ink)') + arms('M92 104q-4 19-21 14'),
  wipe: arms('M91 100q26-15 4-56') + fill('M69 23l34 7-8 28-32-9z', paper) + pen('M69 43l24 7m-22-12 7 2', 3, sea) +
    `<g class="sp-drop">${fill('M15 47q-15 19 0 20 13-1 0-20zM119 29q-11 15 0 16 10-1 0-16z', sky, 2)}</g>`,
  rain: pen('M104 23v93a8 8 0 1 1-16 0', 5, 'var(--ink)') + fill('M0 47Q8 3 66 3t65 44q-15-12-30 0-35-13-70 0Q16 35 0 47Z', '#ff855c') +
    fill('M31 47Q38 2 66 3t35 44q-35-13-70 0Z', sun) + pen('M66 2v-5', 5) + pen('M9 63l-5 13m19 4-4 10m106-28-5 13m6 16-4 11', 4, '#45a7f4'),
};
function candle(pose, scene, time) {
  const sleep = scene === 'sleep', stretch = scene === 'stretch', joint = scene === 'pair';
  const mouth = sleep || stretch ? MOUTH.oh : scene === 'wipe' || scene === 'rain' ? MOUTH.flat : pose === 'cold' ? MOUTH.wave : pose === 'cool' ? MOUTH.flat : MOUTH.smile;
  return `${feet('var(--sp)')}<g class="sp-top">${pen('M60 42V14', 5, 'var(--sp)')}${dot(60, 12, 5, 'var(--mark)')}</g>
    <g class="sp-k"><rect x="28" y="38" width="64" height="100" rx="12" fill="var(--sp)"/>${pen('M36 55q0-9 9-9h8', 4, '#fff6')}</g>
    ${eyes(sleep || stretch)}${CHEEK}${['cold', 'cool'].includes(pose) ? BROW.sad : ''}${mouth}
    ${stretch ? '' : arms('M31 101q-16 6-16 20')}${time ? `<g data-item transform="translate(0 ${stretch ? -65 : 0})">${clock}</g>` : ''}
    ${joint ? arms('M90 104l20-10') : `<g class="sp-arm" data-item>${['lens', 'rain', 'tea'].includes(scene) ? arms('M90 108q14 4 14-14') : ''}${KITEM[scene]}</g>`}</g>`;
}
// 小盾的頭盔、停牌、核對清單和查證用的放大鏡
const CARD = fill('M81 86h36q5 0 5 5v43q0 5-5 5H81q-5 0-5-5V91q0-5 5-5z', paper) +
  fill('M90 92v-9h18v9Z', sun) + pen('M84 103l3 3 6-7m-9 17 3 3 6-7m-9 17 3 3 6-7', 3.5, '#087458') + pen('M99 103h14m-14 13h14m-14 13h9', 3, '#5f728b');
const HELMET = fill('M20 50q2-34 40-34t40 34h4q7 0 4 9H12q-3-9 4-9Z', sun) +
  fill('M52 44l-2-28q9-6 20 0l-2 28', '#ffad23') + pen('M19 50h82M39 28q-8 5-9 14', 3);
const SIGN = {
  care: `${HELMET}${fill('M100 73l24 42H76z', sun)}${pen('M100 87v10m0 9v.5', 5)}`,
  stop: `<g class="sp-sign">${pen('M104 108V70', 6, 'var(--ink)')}<path d="M94 27h20l14 14v20l-14 14H94L80 61V41Z" fill="#cf243a" stroke="#fff" stroke-width="4"/>${pen('M91 51h26', 8, paper)}</g>`,
  scam: glass(true),
};
function shield(pose) {
  const [mouth, brow] = { stop: [MOUTH.oh, BROW.mad], care: [MOUTH.flat, BROW.sad], scam: [MOUTH.flat, BROW.mad] }[pose] || [MOUTH.smile, ''];
  return `${feet('var(--blue)')}<path d="M60 34c12 9 24 12 36 12v38c0 28-16 44-36 56-20-12-36-28-36-56V46c12 0 24-3 36-12z" fill="var(--blue)"/><path d="M60 44c9 6 18 9 27 10v31c0 22-12 34-27 44z" fill="#fff" opacity=".12"/>${EYES}${CHEEK}${brow}${mouth}
    ${arms(pose === 'pair' ? 'M27 98L9 90M93 92q12 2 12 14' : 'M27 92q-12 4-14 18M93 92q12 2 12 14', false)}
    ${pose === 'pair' ? '' : `<g data-item>${SIGN[pose] || CARD}</g>`}</g>`;
}
const WHO = { k: ['小K', (pose, mode = 'lens', time) => frame(candle(pose, mode, time))], d: ['小盾', pose => frame(shield(pose))] };
const PAIR = {
  wait: fill('M114 55h46q0 23-18 31 18 8 18 31h-46q0-23 18-31-18-8-18-31Z', '#e5f6ff') + fill('M112 50h50v8h-50zM112 114h50v8h-50z', sun) + pen('M124 70h26l-13 11v14m-13 13 13-9 13 9z', 4, '#d48719'),
  offline: pen('M104 69q34-31 68 0m-55 15q21-19 42 0m-30 15q9-9 18 0', 8, 'var(--ink)') + dot(138, 112, 5, 'var(--ink)') + pen('M108 51l61 68', 10, 'var(--card)') + pen('M108 51l61 68', 6, '#f45b60'),
  lost: pen('M151 99l20 22', 12, 'var(--ink)') + dot(135, 79, 31, ink) + dot(135, 79, 27, sky) + pen('M125 72c0-16 28-12 18 2l-8 8v3m0 10v.1', 6),
  watch: fill('M138 45l12 24 26 4-19 19 5 26-24-12-24 12 5-26-19-19 26-4z', sun, 4) + pen('M125 76l7-1 6-12', 4, paper),
  hold: fill('M108 53h60v66h-60z', '#f9e6b4', 4) + fill('M108 53h13v66h-13z', '#ef9863') + pen('M132 73h23m-23 10h10', 4) + dot(156, 107, 17, '#087458') + pen('M147 107h18m-9-9v18', 4, paper),
};
export function pair(kind) {
  if (!shown()) return '';
  const sad = kind === 'lost' || kind === 'offline';
  return `<span aria-hidden="true" class="sp sp-pair" data-scene="${kind}">${frame(candle(sad ? 'cool' : '', 'pair') + `<g transform="translate(154 0)">${shield('pair')}</g>` + PAIR[kind], true)}</span>`;
}
const SAY = {
  k: [['漲了也先別急著追', 1.12, 'up'], ['跌了，先看停損在哪', 0.8, 'dn'], ['我是小K，一根 K 棒就是一天', 1, 'up'], ['看一根不準，要看一整排', 1.05, 'up'], ['長長的影線，代表有人在搶', 0.9, 'dn']],
  d: ['我是小盾，先想會賠多少', '紅燈的時候，我也在休息', '一次不要買滿', '停損碰到就賣', '看不懂的，先不要買'],
};

// 眼睛跟著滑鼠看，離開那一頁就停
const quiet = () => document.documentElement.dataset.pal === 'still' || matchMedia('(prefers-reduced-motion: reduce)').matches;
function watch(wrap) {
  const look = e => { if (!wrap.isConnected) { removeEventListener('pointermove', look); return; } if (quiet()) return; for (const b of $$('.sp', wrap)) { const r = b.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height * 0.44, d = Math.hypot(x, y) || 1, m = Math.min(4, d / 30); b.style.setProperty('--px', `${(x / d * m).toFixed(1)}px`); b.style.setProperty('--py', `${(y / d * m).toFixed(1)}px`); } };
  addEventListener('pointermove', look, { passive: true });
}
const hop = b => { if (quiet()) return; b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop'); b.onanimationend = e => { if (e.animationName === 'hop') b.classList.remove('hop'); }; }, shown = () => settings().pal !== 'off';

const MODE = { stretch: '盤前伸懶腰', lens: '盤中看盤', tea: '收盤喝茶', sleep: '休市休息', wipe: '指數大漲，擦汗', rain: '指數大跌，撐傘', stop: '舉停止牌', care: '戴頭盔', ok: '核對清單', scam: '查證網站' };
// 手上的東西＝時鐘或練習，頭＝解釋，肚子＝下一句。鍵盤也能用對話框的按鈕做到。
const part = (e, b) => e.target.closest('[data-item]') ? 'item' : e.detail && e.clientY < b.getBoundingClientRect().top + b.offsetHeight * .44 ? 'head' : 'body';
const link = x => x.to ? `<a href="#${esc(x.to)}">${esc(x.go)}</a>` : '';
export function pal(host, who, G, close = null) {
  if (!host) return null; if (!G || !shown()) { host.hidden = true; return null; }
  const [name, art] = WHO[who], k = who === 'k', base = G.lines;
  let i = 0, mode = '', action = '', previous = '', day, q, answer;
  host.hidden = false;
  host.innerHTML = `<button type="button" class="sp"></button><div class="pal-b pal-t">
    <button type="button" class="pal-open" aria-expanded="false"><b></b></button>
    <div class="sp-meter" role="img" hidden><i></i></div>
    ${close ? '<button type="button" class="pal-x" data-ok aria-label="知道了，不用再說明這一頁">✕</button>' :
      `<div class="pal-tools"><small></small><button type="button" class="text" data-tool aria-expanded="false">${k ? '下次更新' : '今天一題'}</button></div>`}
    <div class="pal-detail" aria-live="polite" aria-atomic="true"></div></div>`;
  const b = $('.sp', host), title = $('.pal-open', host), tools = $('[data-tool]', host), detail = $('.pal-detail', host), meter = $('.sp-meter', host);
  const draw = () => {
    host.className = `pal ${G.tone || ''}`;
    const m = G.meter, time = k && !close, pose = time ? scene(twDay(), twTime(), G) : G.pose || '', next = G.lines.length > 1;
    if (!b.firstChild || mode !== pose || b.dataset.pose !== G.pose) {
      mode = pose; b.dataset.pose = G.pose; b.dataset.scene = pose;
      b.innerHTML = art(G.pose, time ? pose : undefined, time);
    }
    b.setAttribute('aria-label', [name, MODE[pose], next ? '下一句' : '看說明'].filter(Boolean).join('，'));
    if (time) {
      b.style.setProperty('--sp', G.up == null ? 'var(--mute)' : G.up ? 'var(--up)' : 'var(--dn)');
      b.style.setProperty('--tall', G.tall ?? 1);
    }
    // 別讓另一檔「快碰到」的提示蓋住更重要的交易限制。
    const line = G.lines[k ? i : 0], urgent = m?.hit || m?.close && G.pose !== 'stop';
    const distance = urgent ? m.label : m && G.tag === '目前沒事' && m.short.length <= 16 ? m.short : '';
    const label = distance || line.short || line.t;
    const tag = G.tag ? `<span class="tag">${esc(G.tag)}</span> ` : '';
    const split = G.pose === 'stop' && line.short && !distance && m;
    $('b', title).innerHTML = (close || split ? tag : '') + esc(label);
    meter.hidden = !m;
    if (m) {
      meter.dataset.level = m.hit ? 'stop' : m.close ? 'care' : 'ok';
      $('i', meter).style.left = m.at + '%';
      meter.setAttribute('aria-label', `${m.label}。左端碰到停損，右端相距一成以上。`);
    }
    if (tools) {
      const caption = m ? [m.day && md(m.day), !distance && m.label].filter(Boolean).join(' ') : line.day ? md(line.day) + ' 收盤' : '';
      $('small', host).innerHTML = (split ? '' : tag) + esc(caption);
    }
  };
  function show(a) {
    action = a;
    title.setAttribute('aria-expanded', a === 'info');
    tools?.setAttribute('aria-expanded', a === 'tool');
    if (a !== 'info') { previous = ''; i = 0; draw(); }
    if (!a) { detail.replaceChildren(); return; }
    if (a === 'tool' && !k) return ask();
    const more = a === 'info' && G.lines.length > 1;
    const now = Date.now(), day = twDay(now), hm = twTime(now);
    const x = a === 'info' ? G.lines[i] : PACK ? { t: '這份快照不會自動更新。' } : nextUpdate(day, hm, scene(day, hm, G) === 'sleep');
    if (a === 'tool' && !PACK && G.demo) x.d = '示意資料僅展示正式版的時間。' + x.d;
    const html = `${a === 'tool' || !k && (i || G.meter) ? `<strong>${esc(x.t)}</strong>` : ''}${x.d ? `<p>${esc(x.d)}</p>` : ''}
      <div class="pal-a">${link(x)}${more ? `<button type="button" class="text" data-nx>下一句 ${i + 1}／${G.lines.length}</button>` : ''}</div>`;
    if (previous === html) return;
    previous = html;
    const focused = detail.contains(document.activeElement), selector = document.activeElement.matches('[data-nx]') ? '[data-nx]' : 'a';
    detail.innerHTML = html;
    if (focused) ($(selector, detail) || title).focus({ preventScroll: true });
  }
  // 點了才讀題庫。沒有存答題紀錄，換頁或換帳號不會帶走回答。
  async function ask() {
    if (!q || day !== twDay()) {
      detail.textContent = '讀題中…';
      try {
        const { rows } = await know('quiz-risk');
        if (!host.isConnected || action !== 'tool') return;
        day = twDay(); q = daily(rows, day); answer = null;
      } catch { if (action === 'tool') detail.textContent = '題目讀不到，連線後再試。'; return; }
    }
    detail.innerHTML = `<strong>${esc(q.q)}</strong>${answer == null ?
      '<div class="pal-a"><button type="button" data-ans="yes">是</button><button type="button" data-ans="no">否</button></div>' :
      `<p tabindex="-1">${answer === q.ok ? '答對了' : '答案是「' + (q.ok ? '是' : '否') + '」'}，${esc(q.why)}</p><button type="button" class="text" data-tm="${esc(q.ref)}">依據 · ${esc(q.ref)}</button>`}`;
  }
  const toggle = a => show(action === a ? '' : a);
  const next = () => { i = (i + 1) % G.lines.length; draw(); show('info'); };
  draw(); watch(host); if (G.open) show('info');
  host.onclick = e => {
    const x = e.target.closest('button'); if (!x) return;
    if (x === b) {
      const pos = part(e, b);
      if (pos === 'item' && tools) toggle('tool');
      else if (pos === 'body' && G.lines.length > 1) next();
      else toggle('info');
      hop(b);
    } else if (x === title) toggle('info');
    else if (x === tools) toggle('tool');
    else if ('nx' in x.dataset) { next(); $('[data-nx]', host)?.focus({ preventScroll: true }); }
    else if ('ans' in x.dataset && q) { answer = x.dataset.ans === 'yes'; ask(); $('p', detail)?.focus(); }
    else if ('ok' in x.dataset) close();
  };
  // 保留使用中的時鐘、答題和鍵盤位置，數字真的改了才跳一下。
  const set = g => {
    const changed = k && G.chg !== g.chg;
    G = g; i = Math.min(i, G.lines.length - 1); draw();
    if (changed) hop(b);
    if (action === 'info') show(action);
  };
  return { put: (line, look) => set({ ...G, ...look, lines: [line, ...base] }), set };
}
// 站在結論旁邊的一隻，沒有對話框；點一下說一句
export function perch(host, who, [pose, text]) {
  if (!host || !shown()) return; const [name, art] = WHO[who]; host.innerHTML = `<button type="button" class="sp" data-pose="${esc(pose)}" aria-label="${name}，點我一下">${art(pose)}</button>`; const b = $('.sp', host); watch(host); let off = 0;
  b.onclick = () => { $('.sp-say', b)?.remove(); clearTimeout(off); const s = document.createElement('span'); s.className = 'sp-say'; s.setAttribute('role', 'status'); s.textContent = text; b.append(s); hop(b); off = setTimeout(() => s.remove(), 4200); };
}

// 把 host 包成「小K｜卡片｜小盾」，回傳放卡片的那一格。busy(true) 是正在讀取：兩隻會一直跳
export function sprites(host) {
  if (!shown()) { host.innerHTML = '<div class="card gate"></div>'; return { card: $('.gate', host), busy() {}, cheer() {} }; }
  host.innerHTML = `<div class="gw"><button type="button" class="sp sp-l" data-sp="k" aria-label="小K，點我一下">${WHO.k[1]()}</button><div class="card gate"></div><button type="button" class="sp sp-r" data-sp="d" aria-label="小盾，點我一下">${WHO.d[1]()}</button></div>`;
  const wrap = $('.gw', host), at = { k: 0, d: 0 };
  watch(wrap);
  for (const b of $$('.sp', wrap)) b.onclick = e => {
    const w = b.dataset.sp, zone = part(e, b), i = zone === 'head' ? w === 'k' ? 2 : 0 : zone === 'item' ? 3 : at[w]++ % SAY[w].length, t = SAY[w][i]; $$('.sp-say', wrap).forEach(x => x.remove()); // 手機上兩句會疊在一起，一次只留一句
    if (w === 'k') { b.style.setProperty('--tall', t[1]); b.style.setProperty('--sp', `var(--${t[2]})`); }
    const s = document.createElement('span'); s.className = 'sp-say'; s.setAttribute('role', 'status'); s.textContent = w === 'k' ? t[0] : t; b.append(s); hop(b); clearTimeout(b.t); b.t = setTimeout(() => s.remove(), 3200);
  };
  return { card: $('.gate', wrap), busy: on => wrap.classList.toggle('busy', on), cheer: on => wrap.classList.toggle('cheer', on) };
}
