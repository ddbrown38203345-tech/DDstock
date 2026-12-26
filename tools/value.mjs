// 回測：本益比、淨值比在自己過去的高低，對之後的漲跌有沒有幫助。結論寫在 web/core/value.js 的 TEST，畫面上的數字就是這裡算的
// 用法：node tools/value.mjs [檔數]。先跑過 npm run data（要有 web/data）。第一次會用掉「檔數」那麼多次 FinMind 額度，查過的存在 cache/per，不會重查；額度用完就停，用已經有的算
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { unpack } from '../web/core/kbars.js';
import { fmURL } from '../web/core/finmind.js';
import { restate } from '../web/core/value.js';
import { rng } from '../lib/demo.mjs';

const DIR = process.env.PER_DIR || 'cache/per', K = 'web/data/k', J = f => JSON.parse(readFileSync(f, 'utf8')), N = Number(process.argv[2]) || 200, mean = a => a.reduce((s, x) => s + x, 0) / a.length, WIN = 1220, NEED = 600, STEP = 20; mkdirSync(DIR, { recursive: true });
// 隨機抽有九年以上日 K 的股票；每次抽到的都一樣
const r = rng(7), pool = readdirSync(K).map(f => f.slice(0, -5)).filter(id => /^[1-9]\d{3}$/.test(id)).map(id => [r(), id]).sort((a, b) => a[0] - b[0]).map(x => x[1]), has = id => existsSync(`${DIR}/${id}.json`); let n = pool.filter(has).length;
for (const id of pool) {
  if (n >= N) break; if (has(id) || unpack(J(`${K}/${id}.json`).k).bars.length < 2200) continue; const x = await fetch(fmURL('TaiwanStockPER', { data_id: id, start_date: '2014-01-01' })), b = await x.json(); if (x.status !== 200) { console.log(`FinMind 停在 ${n} 檔：${x.status} ${b.msg}`); break; }
  writeFileSync(`${DIR}/${id}.json`, JSON.stringify(b.data.map(q => [q.date, q.PER, q.PBR]))); n++;
}
const grid = new Set(unpack(J(`${K}/IX_TWII.json`).k).bars.map(b => b[0]).filter((_, i) => i % STEP === 0)), obs = []; let used = 0;
for (const id of readdirSync(DIR).map(f => f.slice(0, -5))) {
  if (!existsSync(`${K}/${id}.json`)) continue; const f = J(`${K}/${id}.json`), k = unpack(f.k), at = new Map(k.bars.map((b, i) => [b[0], i])), adj = k.bars.map((b, i) => b[4] * k.factor[i]), rows = J(`${DIR}/${id}.json`); used++;
  for (const c of [1, 2]) { const v = restate(rows.map(q => { const p = k.bars[at.get(q[0])]?.[4]; return [q[0], p, p && q[c] > 0 ? p / q[c] : null, q[c] > 0 ? q[c] : null]; }), f.sp); v.forEach((q, j) => { const i = at.get(q[0]); if (!grid.has(q[0]) || i == null || !q[3] || i + 240 >= adj.length) return; const w = v.slice(Math.max(0, j - WIN), j).map(x => x[3]).filter(Boolean); if (w.length >= NEED) obs.push({ id, d: q[0], c, p: w.filter(x => x < q[3]).length / w.length, y: (adj[i + 240] / adj[i] - 1) * 100 }); }); }
}
const days = obs.map(o => o.d).sort(); console.log(`${used} 檔，${days[0]} 到 ${days.at(-1)}，每 ${STEP} 個交易日看一次，再看 240 個交易日後（含息）。「比同一天」是減掉那天全部樣本的平均，± 是一個標準誤`);
for (const c of [1, 2]) {
  const o = obs.filter(x => x.c === c), day = {}, bad = x => x.y <= -20 ? 100 : 0; for (const x of o) (day[x.d] ??= []).push(x); const My = {}, Mb = {}; for (const [d, l] of Object.entries(day)) { My[d] = mean(l.map(x => x.y)); Mb[d] = mean(l.map(bad)); }
  console.log(`\n${c === 1 ? '本益比' : '淨值比'}  全部：平均 ${mean(o.map(x => x.y)).toFixed(1)}%，跌掉兩成以上 ${mean(o.map(bad)).toFixed(1)}%`);
  for (const [a, z, t] of [[0, 0.1, '最低一成'], [0.1, 0.25, '一成到四分之一'], [0.25, 0.75, '中間'], [0.75, 0.9, '四分之三到九成'], [0.9, 2, '最高一成'], [0, 0.9, '最高一成以外']]) {
    const g = o.filter(x => x.p >= a && x.p < z), by = {}, yr = {}; for (const x of g) { (by[x.d] ??= []).push([x.y - My[x.d], bad(x) - Mb[x.d]]); (yr[x.d.slice(0, 4)] ??= []).push(bad(x) - Mb[x.d]); }
    const S = [0, 1].map(i => { const l = Object.values(by).map(q => mean(q.map(e => e[i]))), m = mean(l), e = Math.sqrt(mean(l.map(q => (q - m) ** 2)) / Math.max(1, l.length / (240 / STEP))); return `${m > 0 ? '+' : ''}${m.toFixed(1)}±${e.toFixed(1)}`; });
    console.log(`  ${t}：${g.length} 次，平均 ${mean(g.map(x => x.y)).toFixed(1)}%（比同一天 ${S[0]}），跌掉兩成以上 ${mean(g.map(bad)).toFixed(1)}%（比同一天 ${S[1]}）；逐年 ${Object.entries(yr).sort().map(([y, l]) => `${y.slice(2)}:${mean(l).toFixed(0)}`).join(' ')}`);
  }
}
