// 策略筆記：我的風控規則、我的策略與它的成績、分析筆記
import { $, $$, esc, load, all, n, px, pc, cls, go, toast, store } from '../util.js';
import { mine, holdings } from '../book.js';
import { RULES, RULE_TEXT } from '../core/health.js';
import { isUS } from '../core/ledger.js';
import { subnav } from './parts.js';
import { noteForm } from './forms.js';

export default async function (box) {
  const [by, tt] = await Promise.all([all(), load('themes')]), R = mine.rules(); let dead = false;
  box.innerHTML = `${subnav('hold', 'plan')}<h1>策略筆記</h1><p class="mute" style="margin-top:6px">不一定能賺很多，但風險一定要控制好。把規則先寫下來，下跌時照著做就好，不用當場決定。</p>
  <h2>我的風控規則</h2><form class="card" id="rf"><div class="rules">${Object.entries(RULE_TEXT).map(([k, [t, u, a, b, why]]) => `<div><label for="r-${k}">${t}</label><span class="row" style="gap:6px;flex-wrap:nowrap"><input id="r-${k}" type="number" inputmode="decimal" min="${a}" max="${b}" step="any" value="${R[k]}"><span>${u}</span></span><small>${why}</small></div>`).join('')}</div><p class="row" style="margin-top:14px;gap:8px"><button class="main">存起來</button><button type="button" id="rd">恢復建議值</button></p><small>「我的持股」的健檢、「風控工具」的試算和策略範本，都會用這些數字。</small></form>
  <div class="head"><h2>我的策略</h2><button id="ns">新增策略</button></div><div id="sl"></div>
  <div class="head"><h2>分析筆記</h2><button id="nn">寫一則筆記</button></div><p class="mute">記下看盤心得、為什麼買賣、下次要注意什麼。也可以在個股頁直接寫，會一起出現在這裡。</p><div id="nl" style="margin-top:10px"></div><div id="ol"></div>`;
  $('#rf', box).onsubmit = e => { e.preventDefault(); const o = {}; for (const [k, [, , a, b]] of Object.entries(RULE_TEXT)) { const v = +$('#r-' + k, box).value; if (!(v >= a && v <= b)) return toast(`「${RULE_TEXT[k][0]}」請填 ${a} 到 ${b}`); o[k] = v; } toast(store.set('rules', o) ? '規則已存好' : '瀏覽器不允許儲存'); };
  $('#rd', box).onclick = () => { for (const k in RULES) $('#r-' + k, box).value = RULES[k]; toast('已填回建議值，按「存起來」才會生效'); };

  const edit = (k, o = {}) => noteForm(k, o, by, draw);
  $('#ns', box).onclick = () => edit('plan'); $('#nn', box).onclick = () => edit('note');

  async function draw() {
    const S = mine.notes('plan'), N = mine.notes('note'), H = await holdings(by, { themes: tt.themes }); if (dead) return;
    // 每個策略的成績：目前持股的損益加上已經賣掉的
    const perf = i => { const r = H.rows.filter(x => x.plan.s === i), c = H.closed.filter(x => mine.planOf(x).s === i).map(x => ({ ...x, pnl: x.pnl * (isUS(x.id) ? H.fx : 1) })); return { n: r.length, names: r, open: r.reduce((s, x) => s + x.pnl, 0), real: c.reduce((s, x) => s + x.pnl, 0), win: c.length ? c.filter(x => x.pnl > 0).length / c.length * 100 : null, c: c.length }; };
    $('#sl', box).innerHTML = S.map(s => { const p = perf(s.i); return `<article class="card"><div class="row between"><h3>${esc(s.t)}</h3><button data-s="${esc(s.i)}">改</button></div><p class="pre">${esc(s.b)}</p>${p.n || p.c ? `<p style="margin-top:8px"><small>目前 ${p.n} 檔${p.names.length ? `：${p.names.slice(0, 5).map(x => `<a href="${go(x.id)}">${esc(x.name)}</a>`).join('、')}` : ''}；未實現 <span class="${cls(p.open)}">${n(p.open)}</span>，已實現 <span class="${cls(p.real)}">${n(p.real)}</span>${p.win == null ? '' : `，賣出 ${p.c} 筆，勝率 ${n(p.win)}%`}</small></p>` : ''}</article>`; }).join('') || '<div class="card"><p>還沒有策略。先寫一個最簡單的：什麼時候買、什麼時候賣、最多放多少錢。有三個範本可以直接改。</p></div>';
    $('#nl', box).innerHTML = N.slice(0, 100).map(o => `<article class="card"><div class="row between"><div><h3>${esc(o.t)}</h3><small>${esc(o.d)}${o.id ? `・<a href="${go(o.id)}">${esc(by[o.id]?.name || o.id)}</a>` : ''}</small></div><button data-s="${esc(o.i)}">改</button></div><p class="pre">${esc(o.b)}</p></article>`).join('') || '<div class="card"><p class="mute">還沒有筆記。</p></div>';
    // 已經賣光的：當時寫的計畫，和最後賣在哪裡放在一起看，下次才知道要改什麼
    const old = H.closed.filter(c => c.end).map(c => [c, mine.planOf(c)]).filter(([c, p]) => p.i === c.i && (p.stop || p.why)).reverse().slice(0, 20);
    $('#ol', box).innerHTML = old.length ? `<h2>賣光的股票，計畫有沒有照做</h2>${old.map(([c, p]) => `<article class="card"><div class="row between"><div><h3><a href="${go(c.id)}">${esc(by[c.id]?.name || c.id)}</a></h3><small>${esc(c.d.replaceAll('-', '/'))} 賣光，抱了 ${n(c.days)} 天</small></div><b class="num gain ${cls(c.pnl)}">${pc(c.pct)}</b></div><p style="margin-top:6px">${p.stop ? `停損寫 ${px(p.stop)}，賣在 ${px(c.p)}。${c.pnl > 0 ? '這筆有賺到。' : c.p >= p.stop * 0.98 ? '<span class="good">有照計畫停損。</span>' : `<span class="serious">比停損價低 ${n((1 - c.p / p.stop) * 100, 1)}% 才賣。</span>`}` : `沒有寫停損，賣在 ${px(c.p)}。`}</p>${p.why ? `<p class="why">${esc(p.why.slice(0, 160))}${p.why.length > 160 ? '…' : ''}</p>` : ''}</article>`).join('')}` : '';
    $$('[data-s]', box).forEach(b => b.onclick = () => { const o = mine.notes().find(x => x.i === b.dataset.s); if (o) edit(o.k, o); });
  }
  await draw(); return () => { dead = true; };
}
