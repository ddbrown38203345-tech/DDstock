// 個股比較：2 到 4 檔放在一起，看走勢、貴不貴、賺不賺錢、風險
import { $, $$, esc, all, load, loadK, n, px, pc, go, cls, store, lists, act, chipWord, fileOf } from '../util.js';
import { align, daily, best, parseIds, peers } from '../core/vs.js';
import { alike } from '../core/health.js';
import { adjust } from '../core/kbars.js';
import { qualify, rowFund } from '../core/stock.js';
import { GROUPS } from '../core/etf.js';
import { addDays } from '../core/dates.js';
import { line } from '../charts.js';
import { stockField, bindStock } from '../lookup.js';
import { subnav, say, how, tm, easyNote } from './parts.js';
import { mine } from '../book.js';

const MAX = 4, SPAN = [['3 個月', 91], ['半年', 182], ['1 年', 365], ['3 年', 1096], ['5 年', 1826]], big = v => v == null ? null : v >= 1e4 ? `${n(v / 1e4, v >= 1e5 ? 1 : 2)} 兆` : `${n(v, v < 10 ? 1 : 0)} 億`, p1 = (v, d = 1) => v == null ? null : `${n(v, d)}%`, bank = r => r.ind === '金融保險業';
// [名稱, 值, 顯示, 哪邊比較好（1 越大、-1 越小、0 不比）]；值是 null 就顯示「—」，整列都沒有值就不顯示
const TABLE = [
  ['現在能不能買', [['建議', r => r.act, r => act(r.act), 0], ['兩大條件', r => r.q?.list ? 1 : null, r => r.q.pass ? '<span class="good">通過</span>' : r.q.failed ? '<span class="serious">沒通過</span>' : '資料不齊', 0], ['風險分數', r => r.risk, r => n(r.risk), -1]]],
  ['貴不貴', [['本益比', r => r.pe, r => n(r.pe, 1), -1, r => r.etf || r.us ? '—' : '虧損／無'], ['淨值比', r => r.pb, r => n(r.pb, 2), -1], ['殖利率', r => r.yd, r => p1(r.yd), 1]]],
  ['賺不賺錢', [['營收成長', r => r.rc, r => pc(r.rc, 0), 1], ['毛利率', r => bank(r) ? null : r.gm, r => p1(r.gm, 0), 1], ['ROE', r => r.roe, r => p1(r.roe, 0), 1], ['負債比', r => bank(r) ? null : r.debt, r => p1(r.debt, 0), -1]]],
  ['ETF', [['種類', r => r.e?.g, r => GROUPS[r.e.g][0], 0], ['5 年每年賺', r => r.e?.r5, r => pc(r.e.r5), 1], ['最深跌', r => r.e?.dd, r => pc(r.e.dd, 0), 1], ['定期定額', r => r.e?.hot, r => `${n(r.e.hot / 1e4, r.e.hot < 1e5 ? 1 : 0)} 萬戶`, 0]]],
  ['誰在買（單位：億元）', [['籌碼', r => r.cv, r => chipWord(r.cv), 1], ['外資 5 日', r => r.f5, r => `<span class="${cls(r.f5)}">${r.f5 > 0 ? '+' : ''}${n(r.f5, 1)}</span>`, 0], ['投信 5 日', r => r.t5, r => `<span class="${cls(r.t5)}">${r.t5 > 0 ? '+' : ''}${n(r.t5, 1)}</span>`, 0]]],
  ['震得大不大', [['平常一天震', r => r.atr, r => p1(r.atr), -1], ['半年最深跌', r => r.mdd, r => pc(r.mdd, 0), 1], ['離季線', r => r.d60, r => pc(r.d60, 0), 0]]],
  ['大小', [['規模或市值', r => r.cap ?? r.e?.sz, r => big(r.cap ?? r.e?.sz), 0], ['一天成交', r => r.amt, r => big(r.amt), 0]]],
];
const MORE = new Set(['誰在買（單位：億元）', '震得大不大', '大小']); // 簡易版先收起來的
const TERM = { 建議: '個股燈號', 風險分數: '風險分數', 淨值比: '股價淨值比', 營收成長: '月營收年增', ROE: 'ROE（股東權益報酬率）', 平常一天震: 'ATR（日常震幅）', 半年最深跌: '最深跌幅', '5 年每年賺': '', 最深跌: '最深跌幅', '外資 5 日': '外資', '投信 5 日': '投信' };

export default async function (box, _, sub) {
  const [by, E] = await Promise.all([all(), load('etf').catch(() => null)]), ef = Object.fromEntries((E?.rows || []).map(r => [r.id, r])), known = id => !!by[id], tw = Object.values(by).filter(r => /^\d/.test(r.id)); let dead = false, seq = 0, span = store.get('vspan', 365);
  let ids = parseIds(sub, known, MAX); if (!sub) ids = parseIds((store.get('vs', []) || []).join(','), known, MAX);
  const name = id => esc(by[id].name), wl = lists.ids().filter(known).slice(0, MAX), hd = mine.calc().hold.map(h => h.id).filter(known).slice(0, MAX), sets = [...(wl.length > 1 ? [['我的自選', wl]] : []), ...(hd.length > 1 ? [['我的持股', hd]] : []), ['台積電、聯發科、鴻海', ['2330', '2454', '2317']], ['0050、0056、00878', ['0050', '0056', '00878']]].filter(([, l]) => l.every(known));
  box.innerHTML = `${subnav('pick', 'vs')}<h1>個股比較</h1><p class="lead">把 2 到 4 檔放在一起，看誰比較便宜、誰在賺錢、誰震得比較大。</p><div id="ch" class="chips" style="margin-top:12px"></div><div id="ad" style="margin-top:10px;max-width:420px">${stockField('va', '加一檔來比')}</div><div id="qs"></div><div id="out"></div>`;
  const inp = $('#va', box), put = l => { ids = l.slice(0, MAX); store.raw('vs', ids); history.replaceState(history.state, '', '#vs' + (ids.length ? '/' + ids.join(',') : '')); draw(); };
  await bindStock(inp, { onTake: r => { inp.value = ''; inp.setStock(''); if (!ids.includes(r.id)) put([...ids, r.id]); } }); if (dead) return;

  async function draw() {
    const me = ++seq, out = $('#out', box), like = ids.length === 1 ? peers(by[ids[0]], tw, 3) : [];
    $('#ch', box).innerHTML = ids.map((id, i) => `<button type="button" data-rm="${id}" aria-label="拿掉${name(id)}"><i class="dot" style="background:var(--c${i + 1})"></i>${name(id)} ✕</button>`).join(''); $('#ad', box).hidden = ids.length >= MAX;
    $('#qs', box).innerHTML = ids.length > 1 ? '' : `${like.length ? `<h2>和${name(ids[0])}同類的</h2><div class="chips">${like.map(id => `<button type="button" data-add="${id}">＋ ${name(id)}</button>`).join('')}<button type="button" data-set="${[ids[0], ...like].slice(0, MAX).join(',')}">全部加進來</button></div>` : ''}<h2>常見的比較</h2><div class="chips">${sets.map(([t, l]) => `<button type="button" data-set="${l.join(',')}">${t}</button>`).join('')}</div>`;
    if (ids.length < 2) { out.innerHTML = ids.length ? '<p class="mute" style="margin-top:12px">再加一檔就可以比了。</p>' : ''; return; }
    const R = ids.map(id => { const r = by[id], us = !/^\d/.test(id), etf = /^00/.test(id); return { ...r, us, etf, e: ef[id] || null, yd: r.yd ?? ef[id]?.yd ?? null, q: us || etf ? null : qualify(rowFund(r)) }; }), buy = R.filter(r => r.act === 'buy'), keep = R.filter(r => r.act === 'hold'), nm = l => l.map(r => esc(r.name)).join('、');
    const head = buy.length ? `現在條件比較好的是${nm(buy)}` : keep.length ? `${nm(keep)}趨勢還在，想買等回檔；${R.length > keep.length ? '其他先不要買' : '先不要追'}` : `這 ${R.length} 檔現在都先不要急著買`;
    const cell = (row, r, win) => { const v = row[1](r); return `<td class="${win ? 'win' : ''}">${v == null || v === '' ? (row[4]?.(r) ?? '—') : row[2](r)}</td>`; };
    out.innerHTML = `<section class="card" style="margin-top:14px">${say(head)}<p id="s1"></p></section>
    <h2>漲跌放在一起看</h2><section class="card"><div class="chips sm" id="sp" role="group" aria-label="看多久">${SPAN.map(([t, d]) => `<button type="button" data-d="${d}" aria-pressed="${d === span}">${t}</button>`).join('')}</div><div id="lg" class="vsl"></div><div id="cv" style="min-height:230px"></div>${how('全部從同一天、同一個起點 0% 開始算，配息都算再投入。線在 0 以上就是賺，越高漲越多。')}</section>
    <h2>一項一項比</h2><section class="card"><table class="cmp"><thead><tr><td></td>${R.map((r, i) => `<th scope="col"><a href="${go(r.id)}"><i class="dot" style="background:var(--c${i + 1})"></i>${esc(r.name)}</a><small>${r.id}</small><b class="num">${px(r.c)}</b>${r.chg == null ? '' : `<small class="num ${cls(r.chg)}">${pc(r.chg, 2)}</small>`}</th>`).join('')}</tr></thead>
    ${TABLE.map(([g, rows]) => { const L = rows.filter(row => R.some(r => { const v = row[1](r); return v != null && v !== ''; })); return L.length ? `<tbody${MORE.has(g) ? ' class="pro"' : ''}><tr class="g"><th scope="colgroup" colspan="${R.length + 1}">${g}</th></tr>${L.map(row => { const w = best(R.map(row[1]), row[3]); return `<tr><th scope="row">${tm(row[0], TERM[row[0]])}</th>${R.map((r, i) => cell(row, r, w[i])).join('')}</tr>`; }).join('')}</tbody>` : ''; }).join('')}</table><p class="mute" style="margin-top:10px"><span class="win" style="padding:1px 8px">有底色</span> 是那一項比較好的。數字好看不代表會漲，便宜也可能是大家不看好；銀行和保險不比毛利率和負債比。</p></section>${easyNote('法人買賣、震得大不大和規模這幾項')}`;
    const K = await Promise.all(ids.map(id => loadK(fileOf(id)).then(k => ({ id, bars: adjust(k.bars, k.factor) })).catch(() => null))); if (dead || me !== seq) return; const have = K.filter(Boolean), lost = ids.filter((_, i) => !K[i]);
    const chart = () => {
      const A = have.length ? align(have, addDays(have[0].bars.at(-1)[0], -span)) : null, el = $('#cv', box), lg = $('#lg', box); if (!A) { el.innerHTML = '<p class="mute">這份快照沒有收這幾檔的歷史股價。</p>'; return; }
      const at = id => A.stat.find(s => s.id === id); lg.innerHTML = ids.map((id, i) => { const s = at(id); return `<div><i style="background:var(--c${i + 1})"></i><span>${name(id)}</span><b class="num ${s ? cls(s.ret) : ''}">${s ? pc(s.ret) : '沒有資料'}</b><small>${s ? `最深跌 ${pc(s.dd, 0)}${s.late ? `，${s.late.slice(0, 7).replace('-', '/')} 才上市` : ''}` : ''}</small></div>`; }).join('');
      line(el, A.rows.map(r => [r[0].replaceAll('-', '/'), ...r.slice(1)]), { h: 230, d: 0, unit: '%', zero: true, series: have.map((k, i) => ({ k: i + 1, color: `var(--c${ids.indexOf(k.id) + 1})`, name: by[k.id].name })), label: `${have.map(k => by[k.id].name).join('、')}的漲跌比較` });
    };
    chart(); $('#sp', box).onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; span = +b.dataset.d; store.raw('vspan', span); $$('#sp button', box).forEach(x => x.setAttribute('aria-pressed', x === b)); chart(); };
    // 走勢太像的兩檔一起買，等於把錢壓在同一件事上。台股和美股的交易時間不同，不放在一起算
    const same = have.filter(k => /^\d/.test(k.id) && k.bars.length > 130), a = same.length > 1 ? alike(daily(same.map(k => k.bars)), same.map(() => 1)) : null, two = a?.best ? [same[a.best.i], same[a.best.j]].map(k => name(k.id)).join('和') : '', y = have.length > 1 ? align(have, addDays(have[0].bars.at(-1)[0], -365)) : null, up = y && [...y.stat].sort((p, q) => q.ret - p.ret)[0], dn = y && [...y.stat].sort((p, q) => p.dd - q.dd)[0];
    $('#s1', box).innerHTML = `${up ? `近一年${name(up.id)}漲最多（${pc(up.ret, 0)}）${dn.id === up.id ? `，但中途也跌得最深（${pc(dn.dd, 0)}）` : `；${name(dn.id)}中途跌得最深（${pc(dn.dd, 0)}）`}。` : ''}${a ? a.best.r > 0.6 ? `${two}的走勢很像，兩檔一起買並沒有分散風險。` : a.best.r < 0.35 ? '這幾檔的走勢差很多，一起買可以分散一些風險。' : '' : ''}${lost.length ? `${lost.map(name).join('、')}沒有歷史股價，走勢圖不列。` : ''}`;
  }
  box.addEventListener('click', e => { const b = e.target.closest('[data-rm],[data-add],[data-set]'); if (!b) return; const d = b.dataset; if (d.rm) { put(ids.filter(x => x !== d.rm)); (ids.length ? $('#ch button', box) : inp)?.focus(); } else if (d.add) put([...ids, d.add]); else put(d.set.split(',')); });
  if (ids.length && !sub) history.replaceState(history.state, '', '#vs/' + ids.join(',')); await draw();
  return () => { dead = true; };
}
