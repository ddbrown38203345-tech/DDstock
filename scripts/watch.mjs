// 開盤日從早上一直跑到收盤：每 5 分鐘檢查停損和到價，每 10 分鐘換一次全市場的快照。由 watch.yml 執行，不使用 AI。
// GitHub 的排程常常晚到或整次沒跑（2026/12/28 排了 17 次只跑了 6 次），所以不靠每 20 分鐘叫醒一次，而是叫醒一次就顧到收盤
// 晚上叫醒的話改顧美股：21:35 到 00:45 每 10 分鐘換一次美股快照。半夜之後不換，隔天早上的更新會放收盤價
// 用法：node scripts/watch.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getJSON, sleep } from '../lib/http.mjs';
import { dayOfAll } from '../lib/intraday.mjs';
import { dayOf } from '../web/core/live.js';
import { usOpen } from './board.mjs';

export const OPEN = 543, SNAP = 562, KNOW = 580, SHUT = 834, END = 850; // 09:03 開始檢查、09:22 才有快照（報價慢 20 分鐘）、09:40 還沒有今天的報價就是休市、13:54 有收盤價、14:10 結束
export const minOf = ms => { const d = new Date(ms + 288e5); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
// 現在該做什麼。m 現在是幾分；board、stop 上次做的時間；done 收盤後的快照放過了；live 有沒有今天的報價（null 還不知道）
export function next({ m, stop = -99, board = -99, done = false, live = null }) {
  if (m >= END || done || live === false && m >= KNOW) return { over: true }; if (m < OPEN) return { wait: OPEN - m };
  const last = m >= SHUT, act = []; if (m - stop >= 5) act.push('stop'); if (m >= SNAP && (m - board >= 10 || last)) act.push('board'); return { act, last, wait: 1 };
}
export async function watch({ now = Date.now, run, trading, rest = sleep, log = console.log }) {
  const s = { stop: -99, board: -99, done: false, live: null }, n = { stop: 0, board: 0 };
  for (;;) {
    const m = minOf(now()), w = new Date(now() + 288e5).getUTCDay(); if (w === 0 || w === 6) { log('週末不開盤'); return n; }
    if (m >= SNAP && s.live !== true && m < END) s.live = await trading().catch(() => null); // 連不上就當作不知道，照樣檢查
    const p = next({ m, ...s }); if (p.over) { log(s.live === false && m < END ? '今天沒有開盤' : `今天結束：檢查停損 ${n.stop} 次，換快照 ${n.board} 次`); return n; }
    for (const k of p.act || []) { run(k); s[k] = m; n[k]++; } if (p.last && p.act.includes('board')) s.done = true; await rest(Math.min(p.wait, 30) * 6e4);
  }
}

// 美股：夏天 21:30、冬天 22:30 開盤，所以每次先問現在有沒有交易；23:20 還沒有就是休市。過了半夜的分鐘接著往上加，00:30 是 1470
export const NIGHT = { from: 1295, know: 1400, until: 1485 }, late = ms => { const m = minOf(ms); return m < 360 ? m + 1440 : m; };
export async function watchUS({ now = Date.now, run, trading, rest = sleep, log = console.log }) {
  let n = 0; for (;;) {
    const m = late(now()); if (m >= NIGHT.until) { log(`今晚結束：換美股快照 ${n} 次`); return n; } if (m < NIGHT.from) { await rest(Math.min(NIGHT.from - m, 30) * 6e4); continue; }
    const on = await trading().catch(() => null); if (on) { run('us'); n++; } else if (on === false && m >= NIGHT.know) { log('美股今天沒有開盤'); return n; }
    await rest(6e5);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = { stop: ['scripts/notify.mjs', '--live'], board: ['scripts/board.mjs'], us: ['scripts/board.mjs', '--us'] };
  const run = k => { const r = spawnSync(process.execPath, file[k], { stdio: 'inherit', timeout: 24e4 }); if (r.error || r.status) console.log(`::warning::${k === 'stop' ? '檢查停損' : '換快照'}這次沒有完成，等下再試`); };
  if (late(Date.now()) >= 1200) await watchUS({ run, trading: async () => usOpen((await dayOfAll([['SPX', '^GSPC']], { get: getJSON }))['^GSPC'], Date.now()) });
  else await watch({
    run, trading: async () => { const q = await dayOfAll([['TWII', '^TWII'], ['2330', '2330.TW'], ['0050', '0050.TW']], { get: getJSON }), day = dayOf(Date.now()); return Object.values(q).some(x => x.day.d === day); },
  });
}
