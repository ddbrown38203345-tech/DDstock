// 個股頁的深入檢查：本益比河流圖、現金流健檢、放空與當沖。打開分頁才由瀏覽器向 FinMind 查，一天查一次。算法在 core/value.js
import { $, n, pc, md, esc, cls, settings, press, valueLive, cashLive, shortLive, PACK } from '../util.js';
import { river, line } from '../charts.js';
import { band, prefer, cashCheck, shorts, TEST } from '../core/value.js';
import { say, how, rowsTable, warnBox, easyNote, tm } from './parts.js';

const BUSY = '這次查不到，可能是 FinMind 的免費次數用完了，一小時後再試。', yq = k => `${Math.floor(k / 10)} 年第 ${k % 10} 季`, yi = v => v == null ? '—' : n(v, Math.abs(v) < 100 ? 1 : 0);
// 查資料的共同流程：不能查就說為什麼；查不到也說清楚。live()：頁面還在不在
async function ask(el, live, fn, draw) {
  if (PACK || !settings().fm) { el.innerHTML = `<p class="mute">${PACK ? '這份快照沒有收這一項，完整版才看得到。' : '你在設定裡關掉了「自動向 FinMind 查更多資料」，打開才看得到。'}</p>`; return; }
  el.innerHTML = '<p class="loading">正在向 FinMind 查…</p>'; try { const r = await fn(); if (live()) draw(r); } catch { if (live()) el.innerHTML = `<p class="mute">${BUSY}</p>`; }
}

// 和自己的過去比，現在貴不貴
export const drawValue = (el, { id, asOf, bars, sp, cyc }, live) => ask(el, live, () => Promise.all([valueLive(id, asOf), cyc()]), ([rows, loop]) => {
  const B = [, band(rows || [], bars, 1, sp), band(rows || [], bars, 2, sp)]; let c = prefer(B[1], B[2], loop); if (!c) { el.innerHTML = '<p class="mute">掛牌還不到兩年，過去的資料太少，比不出來。</p>'; return; }
  const NAME = [, '本益比', '股價淨值比'], why = c === 2 && B[1] ? loop ? '這是景氣循環股，獲利最好的時候本益比最低，往往就是股價高點，所以先看淨值比。' : B[1].now == null ? '現在是虧損，沒有本益比，所以看淨值比。' : '過去常常虧損，本益比不完整，所以先看淨值比。' : '';
  const draw = () => {
    const b = B[c], high = c === 2 && b.rank >= 0.9;
    el.innerHTML = `${B[1] && B[2] ? `<div class="chips sm" role="group" aria-label="用哪一種比">${[1, 2].map(k => `<button type="button" data-c="${k}" aria-pressed="${k === c}">${NAME[k]}</button>`).join('')}</div>` : ''}<div style="margin-top:10px">${b.now == null ? say(`現在虧損，沒有${NAME[c]}`) : say(`和自己的過去比：${b.word}`, high ? 'serious' : '')}</div>
    <p>${b.now == null ? '' : `現在${NAME[c]} <b class="num">${n(b.now, c === 1 ? 1 : 2)}</b> 倍。過去 ${b.years} 年裡，有 ${n(b.rank * 100)}% 的時間比現在便宜。`}中間值是 ${n(b.q[2], c === 1 ? 1 : 2)} 倍。</p>${why ? `<p class="mute">${why}</p>` : ''}${b.fixed ? `<p class="mute">這檔分割或減資過，交易所公布的${NAME[c]}要到下次財報才會換算，這裡已經先換算好，所以和別的地方不同。</p>` : ''}
    ${high ? `<div style="margin-top:10px">${warnBox([['serious', '淨值比在自己過去最高的一成', `回測裡，這種時候買進，一年後跌掉兩成以上的有 ${TEST.top}%，其他時候是 ${TEST.rest}%。部位小一點，停損先設好。`]])}</div>` : ''}
    <div data-r style="margin-top:12px"></div><p class="legend"><span><i style="background:var(--ink)"></i>股價</span><span><i style="background:var(--blue);opacity:.3"></i>淺色：便宜</span><span><i style="background:var(--blue);opacity:.8"></i>深色：貴</span></p>
    ${how(`每一天的股價除以當天的${NAME[c]}，就是那時候每股的${c === 1 ? '獲利' : '淨值'}，再乘上這檔自己過去 ${b.years} 年的五個倍數，連成色帶。右邊的數字是那五個倍數：有一成、四分之一、一半、四分之三、九成的時間比它低。<br>便宜不等於會漲：抽 ${TEST.n} 檔、用 ${TEST.from} 到 ${TEST.to} 年回測，本益比在自己過去偏低的，之後一年沒有漲得比同一天的其他股票多。看得出差別的只有股價淨值比：在最高一成時，一年後跌掉兩成以上的有 ${TEST.top}%，其他時候是 ${TEST.rest}%。所以這張圖拿來避開太貴的，不要拿來搶便宜。`)}`;
    river($('[data-r]', el), b.pts, { q: b.q, name: NAME[c], dp: c === 1 ? 1 : 2, label: `${NAME[c]}河流圖` });
  };
  el.onclick = e => { const k = e.target.closest('[data-c]'); if (k) { c = +k.dataset.c; draw(); $(`[data-c="${c}"]`, el).focus({ preventScroll: true }); } }; draw();
});

// 現金流健檢：賺的是不是真的錢。fin()：每一季的損益（追蹤名單外的要另外查），用不到就不查
export const drawCash = (el, { id, asOf, industry, fin }, live) => {
  if (industry === '金融保險業') { el.innerHTML = '<p>金融業的現金流是存款、放款和保費在進出，和一般公司的意思不一樣，所以不做這個檢查。</p>'; return; }
  return ask(el, live, async () => { const [a, f] = await Promise.all([cashLive(id, asOf), fin().catch(() => null)]); return cashCheck({ ...a, fin: f || [], industry }); }, r => {
    if (!r) { el.innerHTML = '<p class="mute">查得到的季數不夠，還不能檢查。</p>'; return; }
    const bad = r.list.filter(x => x.ok === false), [e, o, x] = r.ttm;
    el.innerHTML = `${say(bad.length ? bad.map(x => x.name).join('；') : r.list.some(x => x.id === 'cash') ? '賺的是真的錢' : '查得到的項目沒有問題', bad.length ? 'serious' : 'good')}<ul class="checks cf">${r.list.map(c => `<li><span class="${c.ok ? 'good' : c.ok == null ? 'mute' : 'serious'}" aria-hidden="true">${c.ok ? '✓' : c.ok == null ? '?' : '✕'}</span><span><b>${esc(c.name)}</b><br><small>${esc(c.why)}</small></span></li>`).join('')}</ul>
    ${r.years.length ? `<div class="scroll" style="margin-top:12px"><table class="fit"><thead><tr><th>億元</th><th>稅後淨利</th><th>${tm('營業現金')}</th><th>${tm('扣掉廠房設備')}</th></tr></thead><tbody>${[['近四季', e, o, x], ...r.years].map(([t, ...v]) => `<tr><td>${t}${typeof t === 'number' ? ' 年' : ''}</td>${v.map(z => `<td class="num${z < 0 ? ' serious' : ''}">${yi(z)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    ${how(`用到 ${yq(r.k)}為止的財報。營業現金是做生意真的收進來的錢，淨利裡有些還沒收到。近四季的營業現金不到淨利的八成，就算沒通過；存貨和帳款換算成幾天份，比去年同一季多兩成而且多 10 天以上，也算沒通過。這幾個門檻是本站訂的，用來提醒你去看財報，不是買賣訊號，也沒有回測過。`)}`;
  });
};

// 放空、當沖、外資持股
export const drawShort = (el, { id, asOf, bars, sp, cap }, live) => ask(el, live, () => shortLive(id, asOf), rows => {
  const r = rows && shorts(rows, bars, sp, cap); if (!r) { el.innerHTML = '<p class="mute">這檔沒有這些資料。</p>'; return; } const { sbl: s, day: d, fr: f, L } = r, diff = (v, u, dp = 0) => v == null ? '' : `${v > 0 ? '多' : '少'} ${n(Math.abs(v), dp)}${u}`;
  const K = [...(f ? [['fr', '外資持股', 3, '%', 1]] : []), ...(s ? [['sbl', '借券賣出', 1, ' 張', 0]] : []), ...(d ? [['day', '當沖比', 2, '%', 0]] : [])]; let k = K[0][0]; const up = s && s.pct >= 1 && s.d20 > 0 && s.d20 > (s.v - s.d20) * 0.2, hot = d?.a5 >= 50;
  el.innerHTML = `${say(up ? '借券賣出的人變多了' : hot ? '一半以上是當天買、當天賣' : '沒有特別的狀況', up || hot ? 'serious' : '')}${up || hot ? `<p>${[up ? `有人借股票來賣，近 20 天多了 ${n(s.d20)} 張，占股本 ${n(s.pct, 1)}%。可能是看跌，也可能是套利或避險，先查有沒有壞消息。` : '', hot ? `近 5 天平均有 ${n(d.a5)}% 的量是當沖。短線的人多，股價跳得快，停損要放寬一點、買少一點。` : ''].filter(Boolean).join('</p><p>')}</p>` : ''}
  ${rowsTable([...(f ? [['外資持股比例', `${n(f.v, 1)}%<br><small>${[f.d20 == null ? '' : `比一個月前${diff(f.d20, '%', 1)}`, f.d240 == null ? '' : `比一年前${diff(f.d240, '%', 1)}`].filter(Boolean).join('、')}</small>`]] : []), ...(s ? [['借券賣出餘額', `${n(s.v)} 張${s.pct == null ? '' : `，占股本 ${n(s.pct, s.pct < 1 ? 2 : 1)}%`}<br><small>${[s.d20 == null ? '' : `比一個月前${diff(s.d20, ' 張')}`, s.days == null ? '' : `全部買回來約要 ${n(s.days, 1)} 天的量`].filter(Boolean).join('，')}</small>`]] : []), ...(d ? [['當沖占成交量', `${n(d.a5 ?? d.v)}%<br><small>近 5 天平均${d.a60 == null ? '' : `，近 60 天是 ${n(d.a60)}%`}</small>`]] : [])])}
  <div class="pro" style="margin-top:14px"><div class="chips sm" role="group" aria-label="看哪一種走勢">${K.map(([i, t]) => `<button type="button" data-k="${i}" aria-pressed="${i === k}">${t}</button>`).join('')}</div><div data-l></div></div>
  ${how('借券賣出：大戶或外資借股票來賣，之後要買回來還。占股本 1% 以上，而且一個月增加兩成以上，才會特別提醒。當沖：同一天買進又賣出的量，除以那天的成交量。外資持股比例：外資手上的股票占全部的多少。這三個數字都沒有回測過，只用來了解現在是誰在買賣，不是買賣訊號。')}<small>資料到 ${md([f?.d, s?.d, d?.d].filter(Boolean).sort().at(-1))}。</small>${easyNote('這三個數字的走勢圖')}`;
  const draw = () => { const [, t, i, u, dp] = K.find(x => x[0] === k), e = document.createElement('div'); e.dataset.l = ''; e.style.marginTop = '10px'; $('[data-l]', el).replaceWith(e); line(e, L.filter(x => x[i] != null).map(x => [x[0].replaceAll('-', '/'), x[i]]), { unit: u, d: dp, h: 170, label: `${t}走勢折線圖`, series: [{ k: 1, name: t }] }); };
  el.onclick = e => { const b = e.target.closest('[data-k]'); if (b) { k = b.dataset.k; press(b.parentNode, b); draw(); } }; draw();
});
