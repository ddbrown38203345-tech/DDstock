// 抓資料 → 計算 → 輸出到 web/data/。用法：npm run data（真實資料）、npm run demo（示意資料）
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as P from '../lib/providers.mjs';
import { cached, readCache, writeCache, failures } from '../lib/http.mjs';
import { compose, qualify } from '../lib/compose.mjs';
import { THEMES, US } from '../lib/universe.mjs';

const OUT = process.env.OUT_DIR || 'web/data', args = process.argv.slice(2), log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const INST_DAYS = Number(process.env.INST_DAYS || 60), MAX_DEEP = Number(process.env.MAX_DEEP || 420);

async function real() {
  const raw = { generatedAt: new Date().toISOString() };
  log('大盤與國際指數'); const idx = {};
  for (const [k, sym, y] of [['TWII', '^TWII', 27], ['SOX', '^SOX', 27], ['VIX', '^VIX', 27], ['TWD', 'TWD=X', 27], ['SPX', '^GSPC', 27], ['IXIC', '^IXIC', 5], ['TSM', 'TSM', 5], ['TNX', '^TNX', 5], ['N225', '^N225', 5], ['KS11', '^KS11', 5]]) idx[k] = (await cached(`index/${k}`, 3, () => P.yahoo(sym, y)))?.bars;
  const tx = [...await cached('taiex', 3, () => P.taiex('2000-01-01')) || [], ...await cached('indexMonth', 2, P.indexMonth) || []];
  // 指數以 Yahoo 長歷史為底，依序用 FinMind、證交所當月官方資料覆蓋同日數值並補上最新交易日
  const m = new Map((idx.TWII || []).map(b => [b[0], b])); for (const r of tx) if (r[1] > 0 && r[2] > 0 && r[3] > 0) m.set(r[0], [r[0], r[1], r[2], r[3], r[4], 0]);
  raw.twii = [...m.values()].sort((a, b) => a[0] < b[0] ? -1 : 1); if (raw.twii.length < 1500) throw new Error('大盤歷史資料不足，無法計算：' + failures.map(f => `${f.name} ${f.error}`).join('；')); delete idx.TWII;
  raw.us = idx; raw.amount = Object.fromEntries(tx.filter(r => r[5] > 0).map(r => [r[0], r[5]]));
  log(`加權指數 ${raw.twii[0][0]} ～ ${raw.twii.at(-1)[0]}，共 ${raw.twii.length} 日`);
  raw.totalInst = await cached('totalInst', 3, () => P.totalInst('2004-01-01')); raw.margin = await cached('totalMargin', 3, () => P.totalMargin('2001-01-01')); raw.futOI = await cached('futures', 3, () => P.futures('2018-06-05'));
  log('全市場報價、本益比、營收、獲利'); raw.list = await cached('list', 72, P.list) || []; raw.quotes = await cached('quotes', 2, P.quotes) || {}; raw.val = await cached('valuation', 2, P.valuation) || {}; raw.rev = await cached('revenue', 12, P.revenue) || {}; raw.eps = await cached('eps', 12, P.eps) || {}; raw.marginStock = await cached('marginStock', 3, P.marginStock) || {}; raw.news = await cached('news', 2, P.news) || {};
  const last = raw.twii.at(-1)[0]; raw.nextOpen = (await cached('tradingDates', 24, P.tradingDates) || []).find(d => d > last) || null;

  // 要做完整分析的股票：追蹤族群 ＋ 通過兩大條件且有流動性者 ＋ 成交金額前段班
  const mk = Object.fromEntries(raw.list.map(r => [r.id, r.market])), inTheme = [...new Set(THEMES.flatMap(t => t.stocks.map(s => s.id)))].filter(id => raw.quotes[id] || !Object.keys(raw.quotes).length), pool = raw.list.filter(r => raw.quotes[r.id] && !inTheme.includes(r.id)).map(r => { const v = raw.val[r.id] || {}, e = raw.eps[r.id] || {}, s = raw.rev[r.id] || {}, q = raw.quotes[r.id]; return { id: r.id, amt: q.amt, pass: qualify({ industry: r.industry, pe: v.pe, epsTTM: v.pe > 0 ? q.c / v.pe : 0, opIncome: e.opIncome, preTax: e.preTax, netIncome: e.netIncome, rev: s.rev, revCumYoY: s.cumYoY }).pass }; }).sort((a, b) => b.amt - a.amt);
  const ids = [...new Set([...inTheme, ...pool.slice(0, 80).map(p => p.id), ...pool.filter(p => p.pass && p.amt > 3e7).map(p => p.id)])].slice(0, MAX_DEEP);
  raw.bars = {}; raw.usBars = {}; raw.inst = {};
  const price = async () => {
    log(`個股日 K：${ids.length} 檔`); let k = 0;
    for (const id of ids) {
      const q = raw.quotes[id], sfx = (q?.mk || mk[id]) === '上櫃' ? '.TWO' : '.TW', b = await cached(`bars/${id}`, 10, () => P.yahoo(id + sfx, 10)); if (++k % 100 === 0) log(`  日 K ${k}/${ids.length}`); if (!b?.bars?.length) continue;
      // Yahoo 有時慢一天，以證交所／櫃買的官方收盤補上或更正最後一根
      if (q?.date) { const l = b.bars.at(-1), row = [q.date, q.o, q.h, q.l, q.c, q.v]; if (q.date > l[0]) { b.bars.push(row); b.adj.push(q.c); } else if (q.date === l[0]) { b.bars[b.bars.length - 1] = row; b.adj[b.adj.length - 1] = q.c; } }
      raw.bars[id] = b;
    }
    for (const u of US) { const b = await cached(`us/${u.id}`, 3, () => P.yahoo(u.id, 10)); if (b) raw.usBars[u.id] = b; }
  };
  const inst = async () => {
    const days = raw.twii.slice(-INST_DAYS).map(b => b[0]).reverse(); log(`三大法人個股買賣超：${days.length} 日`); let miss = 0, got = 0;
    for (const d of days) { let r = await readCache(`inst/${d}`); if (!r && miss < 3) { try { r = await P.inst(d); if (r && Object.keys(r).length > 500) await writeCache(`inst/${d}`, r); else { r = null; failures.push({ name: `inst/${d}`, error: '尚未公布或沒有資料' }); } } catch (e) { miss++; failures.push({ name: `inst/${d}`, error: e.message }); } if (r && ++got % 20 === 0) log(`  法人 ${got}/${days.length}`); } if (r) raw.inst[d] = r; }
    // 備援：官方逐日資料拿不到時，用 FinMind 補追蹤族群（免費額度有限，被拒就停）
    const need = days.slice(0, 20).filter(d => !raw.inst[d]); if (need.length < 3) return; log(`官方缺 ${need.length} 日，改用 FinMind 補追蹤族群`); const from = need.at(-1); raw.instPartial = true;
    for (const id of inTheme) { try { const m = await P.instStock(id, from); for (const d of need) if (m[d]) (raw.inst[d] ??= {})[id] = m[d]; } catch (e) { failures.push({ name: 'inst/finmind', error: e.message }); break; } }
  };
  await Promise.all([price(), inst()]);
  raw.failures = failures; return raw;
}

const raw = args.includes('--demo') ? (await import('../lib/demo.mjs')).demo() : await real();
log('計算指標、機率與回測'); const out = compose(raw);
await rm(OUT, { recursive: true, force: true }); let bytes = 0;
for (const [name, data] of Object.entries(out)) { const f = join(OUT, name + '.json'), t = JSON.stringify(data); bytes += t.length; await mkdir(dirname(f), { recursive: true }); await writeFile(f, t); }
log(`完成：${Object.keys(out).length} 個檔案，${(bytes / 1e6).toFixed(1)} MB，資料日期 ${out.market.asOf}`);
if (failures.length) { log(`有 ${failures.length} 項沒有取得最新資料：`); for (const f of failures.slice(0, 20)) console.log('  -', f.name, f.error, f.stale ? `（沿用 ${f.stale}）` : ''); }
