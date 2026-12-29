// 盯著官方資料，一出來就叫「更新看盤資料」馬上跑，不用等固定的時間。由 close.yml 執行，不使用 AI。一天三段：
// 清晨等證交所把收盤檔換成前一個交易日的、收盤後等上櫃收盤和三大法人、晚上等融資融券。清晨那段做完再等到 08:50，把盤中那支叫起來
// 用法：node scripts/ready.mjs（加 --dry 只看現在到了沒，不叫更新）
import { fileURLToPath } from 'node:url';
import { getJSON, sleep } from '../lib/http.mjs';
import { dayOfAll } from '../lib/intraday.mjs';
import { totalInst, totalMargin } from '../lib/providers.mjs';
import { dayOf } from '../web/core/live.js';
import { minOf } from './watch.mjs';

export const EVERY = 10, HAND = 530; // 每 10 分鐘看一次；08:50 叫盤中那支
// 盤中那支自己也有排程，但 2026/12/29 從 08:17 排起，10:00 才真的開始，第一個小時沒有人看。所以清晨這支順手叫它。已經有一個在等或在跑就不叫
export async function relay({ now = Date.now, rest = sleep, api, log = console.log }) {
  const w = new Date(now() + 288e5).getUTCDay(); if (w === 0 || w === 6) return ''; const early = HAND - minOf(now()); if (early > 0) { log(`等 ${early} 分鐘，08:50 叫盤中那支`); await rest(early * 6e4); }
  const day = dayOf(now()), { workflow_runs: runs } = await api('watch.yml/runs?branch=main&per_page=10'); if (runs.some(r => r.status !== 'completed' && dayOf(Date.parse(r.created_at)) === day)) { log('盤中那支已經在等開盤了'); return ''; }
  await api('watch.yml/dispatches', 'POST', { ref: 'main' }); log('叫了盤中那支'); return 'watch';
}
// from、until：幾分到幾分（證交所的檔案 05:20 換）。want：等哪些；next：還沒齊的話，交給哪一次固定的更新
export const SHIFTS = {
  dawn: { from: 325, until: 510, want: [['tse', '證交所的官方收盤']], next: '06:47' },
  close: { from: 870, until: 1080, want: [['otc', '上櫃收盤'], ['inst', '三大法人']], next: '17:43' },
  night: { from: 1230, until: 1380, want: [['margin', '融資融券']], next: '21:23' },
};
// 現在該盯哪一段：GitHub 早到一小時以內就先等著，晚到只要那一段還沒過就照樣盯。星期六早上還要看星期五的，週末其他時間不用
export function shiftOf(ms) {
  const m = minOf(ms), w = new Date(ms + 288e5).getUTCDay(); if (w === 0) return null;
  return Object.keys(SHIFTS).find(k => (w < 6 || k === 'dawn') && m >= SHIFTS[k].from - 60 && m + EVERY <= SHIFTS[k].until) || null;
}
const OTC = 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes', TSE = ['STOCK_DAY_ALL', 'BWIBBU_ALL'].map(f => 'https://openapi.twse.com.tw/v1/exchangeReport/' + f), ASK = 6, roc = d => `${+d.slice(0, 4) - 1911}${d.slice(5, 7)}${d.slice(8, 10)}`;
// 現在有哪些：open 今天有沒有開盤（清晨還沒開盤，不看這個），其他照那一段要等的。查不到就當作還沒有
export async function look(day, { shift = 'close', get = getJSON, inst = totalInst, margin = totalMargin } = {}) {
  const has = p => p.then(Boolean, () => false), last = await dayOfAll([['TWII', '^TWII'], ['2330', '2330.TW']], { get }).then(q => Object.values(q).map(x => x.day.d).sort().at(-1) || null, () => null), file = (url, d) => has(get(url, { tries: 2, timeout: 150000 }).then(l => Array.isArray(l) && l.some(r => String(r.Date) >= roc(d))));
  // 證交所有好幾台伺服器，不是同時換檔（2026/12/29 05:20 換檔，05:27 問六次還有三次是舊的）。收盤和本益比各連問六次都是新的才算，不然更新時會拿到舊檔
  const all = async () => { for (const u of TSE) for (let i = 0; i < ASK; i++) if (!await file(u, last)) return false; return true; };
  if (shift === 'dawn') return { open: null, tse: !!last && await all() }; const o = { open: last && last === day };
  if (shift === 'night') return { ...o, margin: o.open !== false && await has(margin(day).then(r => r?.[day])) };
  o.otc = await file(OTC, day); o.inst = o.otc && await has(inst(day).then(r => r?.[day])); return o; // 上櫃還沒到，就先不用 FinMind 的次數
}
// 這一段是不是已經叫過了：同一段可能有好幾個排程在等
export const called = (runs, day, shift = 'close') => runs.some(r => r.event === 'workflow_dispatch' && r.conclusion !== 'failure' && dayOf(Date.parse(r.created_at)) === day && minOf(Date.parse(r.created_at)) >= SHIFTS[shift].from);
export async function ready({ repo, token, now = Date.now, dry = false, get = fetch, see = look, rest = sleep, log = console.log }) {
  const api = async (path, method = 'GET', body) => { const r = await get(`https://api.github.com/repos/${repo}/actions/workflows/${path}`, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ddstock' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`GitHub 回應 ${r.status}`); return r.status === 200 ? r.json() : null; };
  const day = dayOf(now()), clock = () => new Date(now() + 288e5).toISOString().slice(11, 16), tell = (o, want) => log(`${clock()} ${o.open === false ? '今天沒有開盤' : want.map(([k, t]) => `${t}${o[k] ? '到了' : '還沒'}`).join('、')}`);
  if (dry) { const all = {}; for (const [k, s] of Object.entries(SHIFTS)) tell(all[k] = await see(day, { shift: k }), s.want); return all; }
  const shift = shiftOf(now()); if (!shift) { log('現在沒有要等的資料'); return ''; } const { from, until, want, next } = SHIFTS[shift];
  const early = from - minOf(now()); if (early > 0) { log(`先等 ${early} 分鐘`); await rest(early * 6e4); }
  const poll = async () => { for (;;) {
    if (called((await api('update.yml/runs?branch=main&per_page=30')).workflow_runs, day, shift)) { log('這一段已經叫過更新'); return ''; }
    const o = await see(day, { shift }); tell(o, want); if (o.open === false) return '';
    if (want.every(([k]) => o[k])) { await api('update.yml/dispatches', 'POST', { ref: 'main' }); log('資料到齊，開始更新'); return 'start'; }
    if (minOf(now()) + EVERY > until) { log(`先等到這裡，${next} 那一次會更新`); return ''; } await rest(EVERY * 6e4);
  } };
  if (shift !== 'dawn') return poll(); const r = await poll().catch(e => { log(`::warning::${e.message}`); return ''; }); await relay({ now, rest, api, log }); return r; // 清晨那段就算出錯，也要叫盤中那支
}

if (process.argv[1] === fileURLToPath(import.meta.url)) try { await ready({ repo: process.env.GITHUB_REPOSITORY, token: process.env.GH_TOKEN, dry: process.argv.includes('--dry') }); } catch (e) { console.log(`::warning::${e.message}`); process.exitCode = process.argv.includes('--dry') ? 0 : 1; }
