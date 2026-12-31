// 每一頁最上面的大盤列，和右上角的通知鈴鐺。盤中每兩分鐘看一次快照有沒有換新的（慢約 20 分鐘），晚上換成美股
import { $, all, alarms, esc, go, lists, load, md, n, store, twDay, twTime, cls } from './util.js';
import { follow, usNow } from './board.js';
import { mine } from './book.js';
import { gather, merge, tidy, unread } from './core/inbox.js';
import { isRest, restDays } from './core/dates.js';
import { session } from './core/live.js';

export const box = () => tidy(store.get('msg', {}));
export const bell = () => { const e = $('#bell-n'), k = unread(box().list); if (!e) return; e.hidden = !k; e.textContent = k > 9 ? '9+' : k; $('#bell-a').setAttribute('aria-label', k ? `通知，${k} 則沒看過` : '通知'); };
export const readAll = () => { const b = box(); if (unread(b.list)) store.raw('msg', { ...b, list: b.list.map(x => ({ ...x, r: 1 })) }); bell(); };
// 把這次的收盤資料整理成訊息。同一天的資料再跑一次也不會重複
export async function collect() {
  const [m, by, C, N] = await Promise.all([load('market'), all(), load('cal').catch(() => null), load('news').catch(() => null)]), held = mine.calc().hold.filter(h => h.shares > 0).map(h => h.id), stops = Object.fromEntries(held.map(id => [id, mine.memo(id).stop]).filter(x => x[1] > 0)), b = box();
  const hits = alarms.all().filter(a => alarms.hit(a, by[a.id])).map(a => ({ id: a.id, key: `${a.op}|${a.p}`, text: alarms.say(a), now: alarms.now(a, by[a.id]) }));
  const r = gather({ asOf: m.asOf, today: twDay(), light: m.light, rows: by, held, ids: lists.ids(), stops, hits, events: C?.events, kinds: C?.kinds, news: N?.co, last: b.last, go }), next = { list: merge(b.list, r.list), last: r.last };
  if (JSON.stringify(next) !== JSON.stringify(b)) store.raw('msg', next); bell(); return next.list;
}

const one = (href, name, c, g, dp = 2, old = '') => c == null ? '' : `<a href="${href}"><span>${name}</span><b class="num ${cls(g)}">${n(c, dp)}</b><i class="num ${cls(g)}">${g > 0 ? '▲' : g < 0 ? '▼' : ''}${Math.abs(g).toFixed(2)}%</i>${old && `<small>${esc(old)}</small>`}</a>`;
// 現在是什麼時段。rest：休市日
export function phase(ms, asOf, rest, B) {
  const d = twDay(ms), hm = twTime(ms), off = isRest(d, rest); if (off && !(B?.day === d)) return ['休市', '']; const s = session(ms, [...rest]);
  return s === 'open' && hm < '13:30' ? ['盤中', 'on'] : s === 'pre' || hm < '09:00' && !off ? ['還沒開盤', ''] : ['已收盤', ''];
}
export async function start() {
  const el = $('#tape'); if (!el) return; const [m, C] = await Promise.all([load('market'), load('cal').catch(() => null)]), rest = restDays(C?.events), X = Object.fromEntries(m.indices.map(i => [i.k, i])); let B = null, U = null;
  const draw = () => {
    const [w, on] = phase(Date.now(), m.asOf, rest, B), q = (k, name, href, close, chg) => { const x = B?.ix?.[k]; return x ? one(href, name, x[0], (x[0] / x[1] - 1) * 100) : one(href, name, close, chg, 2, B ? `${md(m.asOf)} 收盤` : ''); }, us = (k, name) => { const u = U?.ix?.[k], i = X[k]; return u ? one(`#i-${k}`, name, u[0], (u[0] / u[1] - 1) * 100) : i ? one(k === 'TSM' ? '#s-us-TSM' : `#i-${k}`, name, i.c, i.chg) : ''; };
    const when = B ? `${B.when}${B.when >= '13:30' ? '' : '，慢 20 分'}` : w === '盤中' ? `${md(m.asOf)} 收盤的價` : `${md(m.asOf)} 收盤`;
    el.innerHTML = `<span class="tp-s${on ? ' on' : ''}"><b>${w}</b><small>${esc(when)}</small></span>${q('TWII', '加權', '#i-TWII', m.index.close, m.index.chg)}${q('TPEX', '櫃買', '#i-TPEX', X.TPEX?.c, X.TPEX?.chg)}<span class="tp-u">美股 ${U ? esc(U.when) : `${md(X.SPX?.date || m.asOf)} 收盤`}</span>${us('SOX', '費半')}${us('SPX', '標普')}${us('IXIC', '那斯達克')}${us('TSM', '台積電 ADR')}${us('VIX', 'VIX')}`; el.hidden = false;
  };
  draw(); follow(m.asOf, b => { B = b; draw(); }); if (X.SPX?.date) follow(X.SPX.date, b => { U = b; draw(); }, usNow); setInterval(() => { if (!document.hidden) draw(); }, 6e4);
}
