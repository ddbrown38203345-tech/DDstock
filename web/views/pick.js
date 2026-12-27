// 選股：現成組合、自己組條件、存成我的選股。先看結果和燈號，再看條件與逐檔清單
import { $, esc, load, know, n, px, pc, delta, money, store, act, go, trail, lists, toast, twDay, RANK, chipWord } from '../util.js';
import { FIELDS, F, SETS, make, widen, run, say, cleanConds } from '../core/screen.js';
import { DEFAULT_RULES, marginLabel } from '../core/stock.js';
import { mine } from '../book.js';
import { modal } from './forms.js';
import { heatBox } from './heat.js';
import { sortRows, listTable, nameCell, wideBtn, turn, subnav, easyNote, EASY } from './parts.js';

const show = { mu: r => marginLabel(r.mu) ?? '—', act: r => act(r.act), c: r => px(r.c), chg: r => delta(r.chg), cv: r => chipWord(r.cv), pe: r => r.pe == null ? '虧損／無' : n(r.pe, 1), risk: r => r.risk == null ? '—' : (r.risk >= 65 ? '高 ' : r.risk >= 40 ? '中 ' : '低 ') + n(r.risk) }, HEAD = { act: '燈號', c: '收盤', chg: '漲跌', cv: '籌碼', score: '綜合', risk: '風險', rc: '營收年增', r20: '近 20 日', f5: '外資 5 日（億）', t5: '投信 5 日（億）' }, TONE = { c: 'a', chg: 'b', act: 'c', risk: 'c', cv: 'c' };
const cell = k => show[k] || (r => { const d = F[k], v = r[k]; if (v == null) return '—'; if (/^(f|t)[15]$/.test(k)) return money(v); if (/^(r\d|d\d|off|mdd)/.test(k)) return delta(v, 1); if (/^(rc|ry)$/.test(k)) return pc(v); if (/^(fs|ts)$/.test(k)) return v ? `<span class="${v > 0 ? 'up' : 'dn'}">${v > 0 ? '買' : '賣'} ${Math.abs(v)}</span>` : '—'; return n(v, d?.dp || 0) + (d?.unit === '%' ? '%' : ''); });
const BASE = ['c', 'chg', 'act', 'risk', 'cv', 'score', 'pe', 'rc', 'yd', 'r20', 'f5', 't5'], KEEP = ['c', 'chg', 'act', 'risk', 'cv', 'pe', 'rc'], LOW = ['risk', 'pe', 'pb', 'debt', 'vol', 'atr', 'mu', 'pl'], MAX = 100;

// 選股結果存成自選群組。同名的群組裡有這次沒選到的（多半是自己加的），先列出來讓他選，不直接蓋掉
function toList(name, selected) {
  const ids = selected.slice(0, MAX), W = lists.all(), g = W.g.find(x => x.n === name), gone = g ? g.ids.filter(x => !ids.includes(x)) : [], add = g ? ids.filter(x => !g.ids.includes(x)) : ids;
  if (!g && W.g.length >= 12) return toast('自選群組已經有 12 個，請先刪掉一個');
  if (!add.length && !gone.length) return toast(`自選群組「${name}」已經是這 ${ids.length} 檔`);
  // 詢問期間別的分頁也可能改過自選。合併以最新清單為準，取代必須和剛才確認的內容相同。
  const save = swap => {
    const latest = lists.all(), target = latest.g.find(x => x.n === name);
    if (g && !target || swap && JSON.stringify(target) !== JSON.stringify(g)) return toast('自選已有變動，請重新確認');
    const next = target && !swap ? [...new Set([...target.ids, ...ids])] : ids;
    if (target) target.ids = next; else latest.g.push({ n: name, ids: next });
    toast(...lists.commit(latest, `自選群組「${name}」現在有 ${next.length} 檔`));
  };
  if (!gone.length) return save(false);
  const total = selected.length > MAX ? `符合條件共 ${n(selected.length)} 檔，這次只存前 ${MAX} 檔` : `這次選到 ${ids.length} 檔`;
  modal('要怎麼存？', `<p style="margin-top:12px">自選群組「${esc(name)}」已經有 ${g.ids.length} 檔。${total}，${add.length ? `其中 ${add.length} 檔是新的` : '都已經在群組裡'}。原群組有 ${gone.length} 檔不在這次要存的清單裡。</p><p class="row" style="gap:8px;margin-top:14px"><button class="main" style="white-space:normal" value="keep">${add.length ? `保留原有，加 ${add.length} 檔` : '維持原樣'}</button><button style="white-space:normal" value="swap">只留這次，移除 ${gone.length} 檔</button></p>`, (_, b) => { if (b?.value === 'swap') save(true); else if (add.length) save(false); });
}

// 同一份行情只展開一次。每隔 32 檔看時間，讓慢裝置有機會先處理操作。
const expanded = new WeakMap();
async function stocksFor(rows, box) {
  if (expanded.has(rows)) return expanded.get(rows);
  const out = [];
  let start = window.performance.now();
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].ind !== 'ETF') out.push(widen(rows[i]));
    if ((i + 1) % 32 === 0 && window.performance.now() - start >= 12) {
      if (window.scheduler?.yield) await window.scheduler.yield();
      else await new Promise(done => setTimeout(done, 0));
      if (!box.isConnected) return null;
      start = window.performance.now();
    }
  }
  expanded.set(rows, out);
  return out;
}

export default async function (box) {
  const [S, T, G] = await Promise.all([load('stocks'), load('themes'), know('tags').catch(() => ({ rows: [] }))]), groups = Object.fromEntries([...T.themes.map(t => [t.id, new Set(t.members.map(m => m.id))]), ...G.rows.map((x, i) => ['g:' + i, new Set(x.core)])]), any = new Set(T.themes.flatMap(t => t.members.map(m => m.id))), rows = await stocksFor(S.rows, box);
  if (!rows || !box.isConnected) return;
  const st = { set: 'safe', th: 'mkt', sort: 'risk', dir: 1, c: SETS[0][2], ...store.get('pick3', {}) }; st.c = cleanConds(st.c); let count = 50, edit = false, selected = [];
  const scope = [['mkt', '全市場'], ['all', '追蹤的族群'], ['watch', '我的自選'], ['hold', '我的持股'], ...[...T.themes].sort((a, b) => a.order - b.order).filter(t => t.id !== 'etf').map(t => [t.id, t.name]), ...G.rows.map((x, i) => ['g:' + i, x.n]), ...[...new Set(S.rows.map(r => r.ind))].filter(x => x && x !== 'ETF').sort((a, b) => a.localeCompare(b, 'zh-Hant')).map(x => ['i:' + x, x])], part = [['範圍', s => ['mkt', 'all', 'watch', 'hold'].includes(s)], ['族群', s => !!groups[s] && !s.startsWith('g:')], ['題材', s => s.startsWith('g:')], ['產業', s => s.startsWith('i:')]]; if (!scope.some(s => s[0] === st.th)) st.th = 'mkt';
  const saved = () => store.get('scr', []).filter(x => !x.x), put = o => { const l = store.get('scr', []), i = l.findIndex(x => x.i === o.i), v = { ...o, u: Date.now() }; if (i < 0) l.push(v); else l[i] = v; return store.set('scr', l); };
  // 自訂組合仍排最前面。內建的「成長」沿用原先的條件和排序。
  const first = s => ['safe', 'grow'].includes(s[0]), presets = [...SETS.filter(first), ...SETS.filter(s => !first(s))];
  box.innerHTML = `${subnav('pick', 'pick')}<div class="row between"><h1>選股</h1><button type="button" id="togo">用條件找股票 ↓</button></div><section id="heat"></section><h2 id="by">用條件找股票</h2><p class="mute">先選組合再改條件。另看<a href="#learn">策略教室</a>。</p><div id="sets"></div><div id="out"><div id="pick-result" aria-live="polite"></div><div id="tags"></div><div class="card pro" id="ed" style="margin-top:12px" hidden></div><div id="pick-list"></div></div>`;
  $('#togo', box).onclick = () => $('#by', box).scrollIntoView({ block: 'start' });
  heatBox($('#heat', box)).catch(e => console.warn('區塊圖畫不出來：', e.message));
  const change = keep => { st.set = saved().some(x => x.i === st.set) ? st.set : ''; count = 50; draw(keep); };
  const use = (id, c, sort, dir, th) => { Object.assign(st, { set: id, c: structuredClone(c), sort, dir, ...(th ? { th } : {}) }); count = 50; draw(); };

  function draw(keep = false) {
    store.set('pick3', st); const my = saved(), set = SETS.find(s => s[0] === st.set), own = my.find(x => x.i === st.set), W = new Set(lists.ids()), H = new Set(mine.calc().hold.map(h => h.id)), slide = $('#sets .slide', box)?.scrollLeft || 0;
    $('#sets', box).innerHTML = `<div class="chips slide" role="group" aria-label="選股組合" style="margin-top:14px">${my.map(x => `<button data-my="${esc(x.i)}" aria-pressed="${x.i === st.set}">★ ${esc(x.n)}</button>`).join('')}${presets.map(s => `<button data-set="${s[0]}" aria-pressed="${st.set === s[0]}">${s[0] === 'grow' ? '本益比＋' + s[1] : s[1]}</button>`).join('')}</div>${set ? `<p class="mute" style="margin-top:8px">${set[0] === 'grow' ? `本益比 ${DEFAULT_RULES.maxPE} 倍以下、累計營收年增至少 ${set[2].find(c => c.f === 'rc').v}%，也看毛利率和股東權益報酬率。` : set[5]}</p>` : own ? `<p class="row" style="gap:8px;margin-top:8px"><small>${esc((own.d || '').replaceAll('-', '/'))} 儲存</small><button class="text" data-up="1">用目前的條件更新</button><button class="text" data-del="1">刪除這組</button></p>` : ''}`; $('#sets .slide', box).scrollLeft = slide;
    const pool = rows.filter(r => st.th === 'mkt' || (st.th === 'all' ? any.has(r.id) : st.th === 'watch' ? W.has(r.id) : st.th === 'hold' ? H.has(r.id) : st.th.startsWith('i:') ? r.ind === st.th.slice(2) : groups[st.th]?.has(r.id))), R = run(pool, st.c);
    $('#tags', box).innerHTML = `<div class="tagrow">${st.th === 'mkt' ? '' : `<span class="tag">只找${esc(scope.find(s => s[0] === st.th)[1])}</span>`}${st.c.map(c => `<span class="tag">${esc(say(c))}</span>`).join('') || '<span class="tag">沒有條件，列出全部</span>'}<button type="button" id="edit" class="pro" aria-expanded="${edit}">${edit ? '收起條件' : '改條件'}</button></div>`;
    const ed = $('#ed', box); ed.hidden = !edit;
    if (edit && !keep) ed.innerHTML = `<div class="row between"><h3>條件</h3><label for="th" class="row" style="gap:8px;color:var(--mute)">從哪裡找<select id="th" style="width:auto;max-width:190px">${part.map(([g, f]) => `<optgroup label="${g}">${scope.filter(s => f(s[0])).map(([k, v]) => `<option value="${esc(k)}" ${k === st.th ? 'selected' : ''}>${esc(v)}</option>`).join('')}</optgroup>`).join('')}</select></label></div>${st.c.length ? `<ul class="conds">${st.c.map((c, i) => { const d = F[c.f]; return `<li><span class="cn"><b>${esc(d.name)}</b><small>${esc(d.how)}</small></span>${d.yes ? '<span class="cv"></span>' : `<span class="cv"><select data-op="${i}" aria-label="${esc(d.name)}的比較方式">${[['>=', '至少'], ['<=', '最多'], ['in', '介於']].map(([k, t]) => `<option value="${k}" ${c.op === k ? 'selected' : ''}>${t}</option>`).join('')}</select><input data-v="${i}" type="number" step="any" inputmode="decimal" value="${c.v}" aria-label="${esc(d.name)}的數值">${c.op === 'in' ? `<span>到</span><input data-w="${i}" type="number" step="any" inputmode="decimal" value="${c.w}" aria-label="${esc(d.name)}的上限">` : ''}<span>${esc(d.unit)}</span></span>`}<span class="cl num">剩 ${n(R.left[i])} 檔</span><button data-rm="${i}" aria-label="拿掉${esc(d.name)}">拿掉</button></li>`; }).join('')}</ul>` : '<p class="mute" style="margin-top:8px">還沒有條件，下面列出全部股票。</p>'}<p class="row" style="gap:8px;margin-top:12px"><button class="main" id="add">加條件</button><button id="save">存成我的選股</button><button class="text" id="zero">全部清掉</button></p>`;
    if (keep) ed.querySelectorAll('.conds .cl').forEach((el, i) => { el.textContent = `剩 ${n(R.left[i])} 檔`; });
    // 表格：固定欄位加上這次用到的欄位
    const extra = [...new Set(st.c.map(c => c.f))].filter(k => !F[k].yes && !BASE.includes(k)), cols = [...BASE, ...extra].map(k => [k, HEAD[k] || F[k]?.name + (/^[ft][15]$/.test(k) ? '（億）' : ''), cell(k), k === 'act' ? r => RANK[r.act] : null, (TONE[k] || 'pro') + (KEEP.includes(k) ? '' : extra.length && ['r20', 'f5', 't5'].includes(k) && !st.c.some(c => c.f === k) ? ' m l' : ' m')]); if (!cols.some(c => c[0] === st.sort)) st.sort = 'score';
    const v = sortRows(R.rows, cols, st), bad = v.filter(r => r.act === 'avoid').length, no = st.c.some(c => c.f === 'ok'); selected = v.map(r => r.id); trail.set(selected); const worst = st.c.length > 1 && !v.length ? st.c.map((c, i) => [say(c), run(pool, st.c.filter((_, k) => k !== i)).rows.length]).sort((a, b) => b[1] - a[1])[0] : null;
    const cover = pool.filter(r => r.ts != null).length, inst = pool.length && cover / pool.length < 0.95 && st.c.some(c => ['ts', 'fs', 't5', 'f5', 't1', 'f1', 'tp', 'fp', 'cv'].includes(c.f));
    $('#pick-result', box).innerHTML = `<div class="row between" style="margin-top:12px;gap:8px">
      <div><h2 style="margin:0 0 4px">找到 ${n(v.length)} 檔，<span style="white-space:nowrap">可分批 ${n(v.filter(r => r.act === 'buy').length)} 檔</span></h2><p class="mute">符合條件不代表現在就該買。</p></div>
      <span class="row" style="gap:8px">${v.length ? `${wideBtn()}<button id="wl">${v.length > MAX ? `前 ${MAX} 檔` : ''}加入自選</button>` : ''}</span></div>
    ${bad ? `<div class="alert"><b class="serious">先看燈號</b><span>其中 <b>${n(bad)} 檔現在是「避開」</b>，條件再好也先不要買。${bad < v.length ? '<button type="button" class="text" data-ok="1">排除這些</button>' : ''}</span></div>` : no && v.length ? '<p class="mute">已排除現在是「避開」的股票。<button type="button" class="text" data-ok="0">全部顯示</button></p>' : ''}
    `;
    $('#pick-list', box).innerHTML = `${v.length ? `<div style="margin-top:10px">${listTable({ first: r => nameCell(r, r.nocyc ? '' : ' <span class="tag">循環</span>'), cols, rows: v.slice(0, count), st, href: r => go(r.id), easy: EASY })}</div>${v.length > count ? `<p class="pro" style="margin-top:10px"><button id="more">再看 100 檔</button></p>` : ''}<small>按欄位名稱可以排序。沒有資料的股票一律算不符合。${inst ? `法人資料目前涵蓋 ${n(cover)}／${n(pool.length)} 檔，其餘還在分批補齊。` : ''}</small>` : `<div class="card"><p>沒有股票符合全部條件。${worst?.[1] ? `最嚴格的是「${esc(worst[0])}」，拿掉它就有 ${n(worst[1])} 檔。` : st.c.length > 1 ? '只拿掉其中一條也還是沒有。' : ''}</p><p class="mute">找不到也是一種答案：代表現在不是出手的時候。</p></div>`}
    <details class="fold"><summary>兩大條件怎麼判斷</summary><div class="card"><p>1. 本益比 ${DEFAULT_RULES.maxPE} 倍以下（證交所、櫃買公布，以近四季獲利計算）。想改倍數，就用「沒有虧損或轉型問題」加上「本益比」。<br>2. 近四季有賺錢、今年累計本業有賺錢、業外收入不超過獲利的一半、今年累計營收比去年成長、單月營收至少 1 億。</p><p class="mute" style="margin-top:8px">要小心的盲點：載板、記憶體、航運這類循環股，在景氣最高點時本益比反而最低。名稱旁有「循環」標記的就是這類股票。</p></div></details>${easyNote(`${v.length > EASY ? `第 ${EASY + 1} 檔以後的股票，和` : ''}自己改條件的功能`)}`;
  }
  // 事件都掛在外層，重畫後不用重綁
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.set) { const s = SETS.find(x => x[0] === d.set); use(s[0], s[2], s[3], s[4]); } else if (d.my) { const s = saved().find(x => x.i === d.my); if (s) use(s.i, cleanConds(s.c), s.s, s.r, s.th); }
    else if (d.rm) { st.c.splice(+d.rm, 1); change(); } else if (d.ok) { st.c = d.ok === '1' ? [...st.c, make('ok')] : st.c.filter(c => c.f !== 'ok'); count = 50; draw(); }
    else if (d.sort) { turn(st, d.sort, LOW.includes(d.sort) ? 1 : -1); draw(); $(`[data-sort="${d.sort}"]`, box)?.focus(); }
    else if (d.up) { const o = saved().find(x => x.i === st.set); if (o && put({ ...o, c: st.c, s: st.sort, r: st.dir, th: st.th })) toast('已更新'); draw(); }
    else if (d.del) { const o = saved().find(x => x.i === st.set); if (!o) return; put({ ...o, x: 1 }); st.set = ''; draw(); toast(`已刪除「${o.n}」`, ['復原', () => { const { x: _, ...back } = o; put(back); if (box.isConnected) { st.set = o.i; draw(); } }]); }
    else if (b.id === 'edit') { edit = !edit; draw(); $('#edit', box).focus(); } else if (b.id === 'add') adder(); else if (b.id === 'zero') { const old = st.c; st.c = []; change(); toast('已清掉全部條件', ['復原', () => { if (box.isConnected) { st.c = old; change(); } }]); } else if (b.id === 'more') { count += 100; draw(); }
    else if (b.id === 'save') modal('存成我的選股', `<label for="sn" style="margin-top:12px">幫這組條件取名字<input id="sn" maxlength="20" required placeholder="例如 投信連買＋站上月線"></label><p class="mute" style="margin-top:8px">${st.c.map(c => esc(say(c))).join('、') || '沒有條件'}</p><p style="margin-top:14px"><button class="main">存起來</button></p>`, x => { const name = $('#sn', x).value.trim(), L = saved(); if (!name) return false; if (L.some(o => o.n === name)) return '已經有同名的選股，換一個名字，或選那一組再按「用目前的條件更新」'; if (L.length >= 40) return '最多 40 組，請先刪掉一些'; const i = Date.now().toString(36).padStart(9, '0') + 's'; if (!put({ i, n: name, c: st.c, s: st.sort, r: st.dir, th: st.th, d: twDay() })) return '瀏覽器不允許儲存'; st.set = i; toast('已存好，下次在最前面就看得到'); draw(); });
    else if (b.id === 'wl') toList((SETS.find(s => s[0] === st.set)?.[1] || saved().find(x => x.i === st.set)?.n || '選股結果').slice(0, 12), selected);
  });
  // 改數字只更新清單和統計。若在失焦時換掉整個編輯區，第一次按「存成我的選股」就會按到已移除的按鈕。
  const editor = $('#ed', box);
  editor.addEventListener('input', e => {
    const t = e.target, d = t.dataset;
    if (d.v == null && d.w == null) return;
    const c = st.c[+(d.v ?? d.w)], v = t.valueAsNumber;
    if (!Number.isFinite(v)) { t.setAttribute('aria-invalid', 'true'); return; }
    t.removeAttribute('aria-invalid'); c[d.v != null ? 'v' : 'w'] = v;
    change(true);
  });
  editor.addEventListener('change', e => {
    const t = e.target, d = t.dataset; if (t.id === 'th') { st.th = t.value; count = 50; return draw(); }
    if (d.op != null) {
      const c = st.c[+d.op]; c.op = t.value; if (c.op === 'in') c.w ??= c.v; else delete c.w;
      change();
    } else if (d.v != null || d.w != null) {
      const i = +(d.v ?? d.w), c = st.c[i];
      if (!Number.isFinite(t.valueAsNumber)) { t.value = c[d.v != null ? 'v' : 'w']; t.removeAttribute('aria-invalid'); toast('請填數字，先保留剛才的條件'); return; }
      if (c.op === 'in' && c.w < c.v) {
        [c.v, c.w] = [c.w, c.v]; $(`[data-v="${i}"]`, editor).value = c.v; $(`[data-w="${i}"]`, editor).value = c.w;
        toast(`「${F[c.f].name}」的上下限填反了，已經幫你對調`); change(true);
      }
    }
  });
  function adder() {
    const d = modal('加條件', `<label for="fq" style="margin-top:12px">找條件<input id="fq" type="search" placeholder="例如 投信、殖利率、月線" autocomplete="off"></label><div id="fl"></div>`, () => {}), list = q => { $('#fl', d).innerHTML = Object.entries(FIELDS).map(([g, l]) => { const v = l.filter(x => !st.c.some(c => c.f === x[0]) && (!q || (x[1] + x[3] + g).toLowerCase().includes(q.toLowerCase()))); return v.length ? `<h3 style="margin-top:16px">${g}</h3><div class="pickf">${v.map(x => `<button type="button" data-f="${x[0]}"><b>${esc(x[1])}</b><small>${esc(x[3])}</small></button>`).join('')}</div>` : ''; }).join('') || '<p class="mute" style="margin-top:12px">找不到這個條件。</p>'; };
    list(''); $('#fq', d).oninput = e => list(e.target.value.trim()); $('#fl', d).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; st.c.push(make(b.dataset.f)); d.close(); change(); toast(`已加入「${F[b.dataset.f].name}」${F[b.dataset.f].yes ? '' : '，可以改數字'}`); };
  }
  draw();
}
