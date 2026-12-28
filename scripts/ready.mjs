// 收盤後盯著官方資料，一出來就叫「更新看盤資料」馬上跑，不用等固定的時間。由 close.yml 執行，不使用 AI。
// 用法：node scripts/ready.mjs（加 --dry 只看現在到了沒，不叫更新）
import { fileURLToPath } from 'node:url';
import { getJSON, sleep } from '../lib/http.mjs';
import { dayOfAll } from '../lib/intraday.mjs';
import { totalInst } from '../lib/providers.mjs';
import { dayOf } from '../web/core/live.js';
import { minOf } from './watch.mjs';

export const UNTIL = 1050, EVERY = 10; // 17:30 還沒齊就交給 17:43 固定那一次
const OTC = 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes', roc = d => `${+d.slice(0, 4) - 1911}${d.slice(5, 7)}${d.slice(8, 10)}`;
// 現在有哪些：open 今天有沒有開盤、otc 上櫃收盤行情、inst 三大法人。查不到就當作還沒有
export async function look(day, { get = getJSON, inst = totalInst } = {}) {
  const has = p => p.then(Boolean, () => false), o = { open: await dayOfAll([['TWII', '^TWII'], ['2330', '2330.TW']], { get }).then(q => Object.values(q).some(x => x.day.d === day), () => null) };
  o.otc = await has(get(OTC, { tries: 2, timeout: 150000 }).then(l => Array.isArray(l) && l.some(r => String(r.Date) === roc(day)))); o.inst = o.otc && await has(inst(day).then(r => r?.[day])); return o; // 上櫃還沒到，就先不用 FinMind 的次數
}
// 今天收盤後是不是已經叫過了：同一天可能有好幾個排程在等
export const called = (runs, day) => runs.some(r => r.event === 'workflow_dispatch' && r.conclusion !== 'failure' && Date.parse(r.created_at) >= Date.parse(`${day}T14:30:00+08:00`) && dayOf(Date.parse(r.created_at)) === day);
export async function ready({ repo, token, now = Date.now, dry = false, get = fetch, see = look, rest = sleep, log = console.log }) {
  const api = async (path, method = 'GET', body) => { const r = await get(`https://api.github.com/repos/${repo}/actions/workflows/update.yml/${path}`, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ddstock' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`GitHub 回應 ${r.status}`); return r.status === 200 ? r.json() : null; };
  const day = dayOf(now()), w = new Date(now() + 288e5).getUTCDay(); if (!dry && (w === 0 || w === 6)) { log('週末不開盤'); return ''; }
  for (let i = 0; ; i++) {
    const o = await see(day), word = [['otc', '上櫃收盤'], ['inst', '三大法人']].map(([k, t]) => `${t}${o[k] ? '到了' : '還沒'}`).join('、'); log(`${new Date(now() + 288e5).toISOString().slice(11, 16)} ${o.open === false ? '今天沒有開盤' : word}`); if (dry) return o;
    if (o.open === false) return ''; if (called((await api('runs?branch=main&per_page=30')).workflow_runs, day)) { log('今天收盤後已經叫過更新'); return ''; }
    if (o.otc && o.inst) { await api('dispatches', 'POST', { ref: 'main' }); log('資料到齊，開始更新'); return 'start'; }
    if (minOf(now()) + EVERY > UNTIL) { log('先等到這裡，17:43 固定會更新一次'); return ''; } await rest(EVERY * 6e4);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) try { await ready({ repo: process.env.GITHUB_REPOSITORY, token: process.env.GH_TOKEN, dry: process.argv.includes('--dry') }); } catch (e) { console.log(`::warning::${e.message}`); process.exitCode = process.argv.includes('--dry') ? 0 : 1; }
