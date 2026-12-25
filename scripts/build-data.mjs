// 抓資料 → 計算 → 輸出到 web/data/。用法：npm run data（真實資料）、npm run demo（示意資料）
// 其他參數：--core 只處理追蹤名單（約 900 檔，較快）；--fetch-only 只更新快取、不計算；--no-fetch 只用快取重算
// 環境變數：YAHOO_MIN 個股歷史最多抓幾分鐘；FINMIND_BUDGET 這次最多用幾次 FinMind；FINMIND_TOKEN 免費金鑰
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as P from '../lib/providers.mjs';
import { cached, readCache, writeCache, failures } from '../lib/http.mjs';
import { compose, qualify } from '../lib/compose.mjs';
import { tidy, withQuote, holes, patch, keepOld, applyEx, jumped, mergeRows, unsplit, still, suspect, rebuild, carry, fixDiv, etfDiv, oddDiv, toNow, addSp, trusted } from '../lib/series.mjs';
import { pack, unpack, later } from '../web/core/kbars.js';
import { THEMES, US } from '../lib/universe.mjs';
import { INDEX } from '../web/core/indices.js';

const OUT = process.env.OUT_DIR || 'web/data', CACHE = process.env.CACHE_DIR || 'cache', args = process.argv.slice(2), has = a => args.includes(a), log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const MAX_CORE = Number(process.env.MAX_DEEP || 950), YAHOO_MS = Number(process.env.YAHOO_MIN || 25) * 60e3, OFFLINE = has('--no-fetch');
// FinMind 免費額度：匿名每小時 300 次、有金鑰 600 次。留一點餘裕，被拒絕一次就停，避免被封鎖
let quota = OFFLINE ? 0 : Number(process.env.FINMIND_BUDGET || (process.env.FINMIND_TOKEN ? 560 : 280)), spare = Math.min(45, Math.floor(quota / 5)); quota -= spare; // spare：留給 K 線校正的次數
const fm = async (fn, own) => { if ((own ? spare : quota) <= 0) return undefined; own ? spare-- : quota--; try { return await fn(); } catch (e) { if (/HTTP 40[123]|upper limit/.test(e.message)) { quota = spare = 0; log('  FinMind 額度用完，剩下的下次再補'); failures.push({ name: 'finmind', error: e.message }); } return undefined; } };
const use = (name, hours, fn) => cached(name, OFFLINE ? 1e9 : hours, fn), addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

async function real() {
  const raw = { generatedAt: new Date().toISOString() };
  log('大盤與國際指數'); const idx = {}, fin = (n, h, f) => use(n, h, async () => { const v = await fm(f); if (!v) throw new Error('這次沒有取得'); return v; });
  const world = (async () => { for (const { k, sym } of INDEX) if (sym) idx[k] = (await use(`index2/${k}`, 3, () => P.yahoo(sym, 27)))?.bars; })();
  const tw = (async () => {
    raw.taiex = [...await fin('taiex', 3, () => P.taiex('2000-01-01')) || [], ...await use('indexMonth', 2, P.indexMonth) || []]; raw.otc = await fin('otcIndex', 3, () => P.otcIndex('2005-01-01')) || [];
    raw.totalInst = await fin('totalInst', 3, () => P.totalInst('2004-01-01')); raw.margin = await fin('totalMargin', 3, () => P.totalMargin('2001-01-01')); raw.futOI = await fin('futures', 3, () => P.futures('2018-06-05'));
    raw.calendar = await fin('tradingDates', 24, P.tradingDates) || []; raw.splits = await fin('splits', 160, P.splits) || [];
  })();
  const all = (async () => {
    raw.quotes = await use('quotes', 2, P.quotes) || {}; raw.list = await use('listed', 72, P.list) || []; raw.val = await use('valuation', 2, P.valuation) || {}; raw.rev = await use('revenue', 12, P.revenue) || {}; raw.eps = await use('eps', 12, P.eps) || {}; const bul = await use('bulletin', 2, P.bulletin) || {}; raw.news = bul.news || {}; raw.confNew = bul.conf || [];
    raw.flags = await use('flags', 3, P.flags) || {}; raw.exdiv = await use('exdiv', 6, P.exDiv) || {}; raw.ratios = await use('ratios', 24, P.ratios) || {}; raw.balance = await use('balance', 24, P.balance) || {}; raw.pledge = await use('pledge', 72, P.pledge) || {}; raw.insider = await use('insider', 6, P.insider) || {};
    raw.meetings = await use('meetings', 24, P.meetings) || []; raw.halts = await use('halts', 6, P.halts) || []; raw.holidays = await use('holidays', 72, P.holidays) || []; raw.directors = await use('directors', 72, P.directors) || { rows: {} };
    raw.marginStock = await use('marginStock', 3, P.marginStock) || {}; raw.instOTC = await use('instOTC', 2, P.instOTC) || { rows: {} };
  })();
  await Promise.all([world, tw, all]);

  // 指數：Yahoo 長歷史為底，用 FinMind、證交所當月官方資料覆蓋同日數值；官方日曆涵蓋的期間只留有交易的日子
  const m = new Map((idx.TWII || []).map(b => [b[0], b])), off = raw.taiex.filter(r => r[1] > 0 && r[2] > 0 && r[3] > 0), days = new Set(off.map(r => r[0])), d0 = off.map(r => r[0]).sort()[0] || '9999', d1 = [...days].sort().at(-1) || '';
  for (const d of [...m.keys()]) if (d >= d0 && d <= d1 && !days.has(d)) m.delete(d); for (const r of off) m.set(r[0], [r[0], r[1], r[2], r[3], r[4], 0]);
  raw.twii = [...m.values()].sort((a, b) => a[0] < b[0] ? -1 : 1); if (raw.twii.length < 1500) throw new Error('大盤歷史資料不足，無法計算：' + failures.map(f => `${f.name} ${f.error}`).join('；')); delete idx.TWII;
  raw.us = idx; raw.amount = Object.fromEntries(raw.taiex.filter(r => r[5] > 0).map(r => [r[0], r[5]])); const cal = raw.twii.map(b => b[0]).filter(d => d >= d0), last = cal.at(-1); raw.nextOpen = raw.calendar.find(d => d > last) || null;
  log(`加權指數 ${raw.twii[0][0]} ～ ${last}，共 ${raw.twii.length} 日；櫃買指數 ${raw.otc.length} 日`);

  // 追蹤名單：族群股 ＋ 成交金額前段班 ＋ 通過兩大條件且有流動性者。法人與財報歷史優先補這些
  const mk = Object.fromEntries(raw.list.map(r => [r.id, r.market])), quoted = Object.keys(raw.quotes), inTheme = [...new Set(THEMES.flatMap(t => t.stocks.map(s => s.id)))].filter(id => raw.quotes[id] || !quoted.length);
  const pool = raw.list.filter(r => raw.quotes[r.id] && !inTheme.includes(r.id)).map(r => { const v = raw.val[r.id] || {}, e = raw.eps[r.id] || {}, s = raw.rev[r.id] || {}, q = raw.quotes[r.id]; return { id: r.id, amt: q.amt, pass: qualify({ industry: r.industry, pe: v.pe, epsTTM: v.pe > 0 ? q.c / v.pe : 0, opIncome: e.opIncome, preTax: e.preTax, netIncome: e.netIncome, rev: s.rev, revCumYoY: s.cumYoY }).pass }; }).sort((a, b) => b.amt - a.amt);
  const core = [...new Set([...inTheme, ...pool.slice(0, 80).map(p => p.id), ...pool.filter(p => p.pass && p.amt > 3e7).map(p => p.id)])].slice(0, MAX_CORE), rest = has('--core') ? [] : quoted.filter(id => !core.includes(id)).sort((a, b) => raw.quotes[b].amt - raw.quotes[a].amt);
  raw.core = new Set(core); const ids = [...core, ...rest];

  // 除權息日期會從官方預告表消失，所以自己累積，之後判斷哪些股票要重抓還原價
  const exAll = await readCache('exAll') || {}; for (const [id, l] of Object.entries(raw.exdiv)) { const m2 = new Map((exAll[id] || []).map(e => [e.date, e])); for (const e of l) m2.set(e.date, e); exAll[id] = [...m2.values()].filter(e => e.date > addDays(last, -400)); } if (!OFFLINE) await writeCache('exAll', exAll);
  // 法說會只會在公告當天出現，所以逐日累積；董監持股每月公布一次，留下歷史才能看增減
  const conf = new Map((await readCache('confAll') || []).concat(raw.confNew).map(c => [c[0] + c[1], c])); raw.conf = [...conf.values()].filter(c => c[1] >= addDays(last, -10)).sort((a, b) => a[1] < b[1] ? -1 : 1); const dirs = await readCache('dirHist') || {}; if (raw.directors.ym) dirs[raw.directors.ym] = Object.fromEntries(Object.entries(raw.directors.rows).map(([id, v]) => [id, v[0]])); raw.dirHist = dirs; for (const k of Object.keys(dirs).sort((a, b) => a - b).slice(0, -13)) delete dirs[k];
  if (!OFFLINE) { await writeCache('confAll', raw.conf); await writeCache('dirHist', dirs); }
  // 每天留一份全市場官方行情，漏跑一兩天時可以補
  const qd = {}; for (const id of quoted) { const q = raw.quotes[id]; if (q.date) (qd[q.date] ??= {})[id] = [q.o, q.h, q.l, q.c, q.v]; } if (!OFFLINE) for (const [d, rows] of Object.entries(qd)) if (Object.keys(rows).length > 300) await writeCache(`day/${d}`, rows);
  const dayRows = {}; const dayOf = async d => dayRows[d] ??= await readCache(`day/${d}`) || {};

  // ── 日 K：第一次抓 10 年，之後每天只接上官方收盤；遇到除權息、分割、漏跑或超過一個月才重抓 ──
  const toB = k => { const u = unpack(k); return { bars: u.bars, adj: u.bars.map((r, i) => r[4] * u.factor[i]) }; }, toK = b => pack(b.bars, { adj: b.adj, lot: 1000 });
  const price = async () => {
    log(`日 K：${ids.length} 檔（追蹤名單 ${core.length}）`); const t0 = Date.now(); let k = 0, got = 0, skip = 0, bad = 0;
    for (const id of ids) {
      if (++k % 500 === 0) log(`  日 K ${k}/${ids.length}，重抓 ${got}`);
      const q = raw.quotes[id], f = `k/${id}`, c = await readCache(f), ev = (exAll[id] || []).filter(e => e.date <= last), done = b => applyEx(withQuote(b, q), ev); let b = c?.k ? toB(c.k) : null, why = b ? '' : 'new';
      if (b) {
        // 漏跑的日子先用留存的官方行情補；那天整份都沒有才需要重抓
        for (const d of cal.filter(d => d > b.bars.at(-1)[0] && d < (q?.date || last))) { const day = await dayOf(d), r = day[id]; if (r) b = { bars: [...b.bars, [d, ...r]], adj: [...b.adj, r[3]] }; else if (!Object.keys(day).length) why = 'gap'; }
        if (ev.some(e => e.date >= c.at)) why = 'ex'; else if (c.at < addDays(today, -30 - hash(id) % 15)) why = 'old'; else if (jumped(withQuote(b, q), 1)) why = 'jump'; else if (!c.dv || !c.sp) why = 'div';
      }
      if (why && !OFFLINE && !(c?.none > addDays(today, -3))) {
        if (Date.now() - t0 > YAHOO_MS) skip++;
        else try {
          const y = await P.yahoo(id + ((q?.mk || mk[id]) === '上櫃' ? '.TWO' : '.TW'), 10); if (!y.bars.length) throw new Error('沒有資料');
          await writeCache(f, { at: today, patched: c?.patched, fm: c?.fm, sus: c?.sus, xr: c?.xr, xq: c?.xq, dv: y.div, sp: c?.fm ? addSp(c.sp, y.sp.filter(s => s[0] > c.fm)) : y.sp, k: toK(done(c?.fm && b ? carry(tidy(y, cal), b) : keepOld(tidy(y, cal), b))) }); got++; continue;
        } catch (e) { bad++; if (!b) { if (raw.core.has(id)) failures.push({ name: f, error: e.message }); await writeCache(f, { none: today }); continue; } }
      }
      if (b && !OFFLINE) await writeCache(f, { ...c, k: toK(done(b)) });
    }
    log(`  日 K 完成：重抓 ${got}、失敗 ${bad}${skip ? `、時間到還有 ${skip} 檔下次再抓` : ''}`);
  };

  // ── 法人與融資融券：每檔一個檔案，逐日累積 ──
  const chipDaily = async () => {
    const otc = raw.instOTC, prev = cal[cal.indexOf(otc.date) - 1];
    // 融資資料沒附日期：用 FinMind 的台積電餘額比對出是哪一天的
    const ref = await fm(() => P.marginHist('2330', addDays(last, -14))), bal = raw.marginStock['2330']?.bal, md = ref?.findLast(r => r[1] === bal)?.[0] || null;
    for (const id of ids) {
      const c = await readCache(`c/${id}`) || {}, r = otc.rows[id], g = raw.marginStock[id], e = c.inst?.at(-1)?.[0]; let w = false;
      // 已有完整歷史的，中間不能有缺口（有缺口就留給 FinMind 補）；其他的有一天算一天
      if (r && otc.date && (c.full ? e === prev : !(e >= otc.date))) { c.inst = mergeRows(c.inst, [[otc.date, ...r]]); w = true; }
      if (md && g?.bal != null && !(c.mg?.at(-1)?.[0] >= md)) { c.mg = mergeRows(c.mg, [[md, g.bal, g.short || 0]]); w = true; } if (w) await writeCache(`c/${id}`, c);
    }
  };
  // 上市股票（以及上櫃的歷史）逐檔向 FinMind 要，最舊的先補
  const chipFill = async list => {
    const need = []; for (const id of list) { const c = await readCache(`c/${id}`) || {}, e = c.full ? c.inst?.at(-1)?.[0] : null; if (!e || e < last) need.push([id, e]); } need.sort((a, b) => (a[1] || '') < (b[1] || '') ? -1 : 0); let n = 0;
    for (const [id, e] of need) { if (quota <= 0) break; const r = await fm(() => P.instStock(id, e ? addDays(e, 1) : addDays(last, -560))); if (!r) continue; const c = await readCache(`c/${id}`) || {}; c.inst = mergeRows(c.inst, r); c.full = true; await writeCache(`c/${id}`, c); n++; }
    log(`  法人：更新 ${n} 檔，還差 ${need.length - n} 檔；FinMind 額度剩 ${quota}`); return need.length - n;
  };
  // 月營收與季報歷史：每檔約一季補一次，中間靠每天的 OpenAPI 接續
  const finFill = async list => { let n = 0; for (const id of list) { if (quota < 2) break; if (!/^[1-9]\d{3}$/.test(id)) continue; const c = await readCache(`fin/${id}`); if (c && c.at > addDays(today, -100)) continue; const rev = await fm(() => P.revHist(id, addDays(last, -1900))), q = rev && await fm(() => P.finHist(id, addDays(last, -2000))); if (!q) break; await writeCache(`fin/${id}`, { at: today, rev, q }); n++; } if (n) log(`  財報歷史：補 ${n} 檔；FinMind 額度剩 ${quota}`); };
  const marginFill = async list => { let n = 0; for (const id of list) { if (quota <= 0) break; const c = await readCache(`c/${id}`) || {}; if (c.mgFull || /^00/.test(id)) continue; const r = await fm(() => P.marginHist(id, addDays(last, -560))); if (!r) break; c.mg = mergeRows(r, c.mg || []); c.mgFull = true; await writeCache(`c/${id}`, c); n++; } if (n) log(`  融資歷史：補 ${n} 檔；FinMind 額度剩 ${quota}`); };
  // Yahoo 的 ETF 偶爾漏天，用官方日成交補
  const holeFill = async list => {
    for (const id of list) { if (quota <= 0) return; const c = await readCache(`k/${id}`); if (!c?.k || c.patched >= addDays(last, -20)) continue; const b = toB(c.k), h = holes(b, cal, addDays(last, -400)); let k = c.k; if (h.length && h.length <= 40) { const r = await fm(() => P.priceStock(id, h[0])); if (!r) return; k = toK(patch(b, toNow(r.filter(x => cal.includes(x[0])), c.sp))); } await writeCache(`k/${id}`, { ...c, patched: last, k }); }
  };
  // K 線校正：還原後的漲跌超過漲跌停，代表來源漏天或還原錯誤，用 FinMind 整理的官方逐日成交重建十年歷史。all：沒有異常的也核對，額度有剩才做
  const onOf = Object.fromEntries(raw.list.map(r => [r.id, r.on])), opened = new Set(cal), since = id => onOf[id] ? addDays(onOf[id], 12) : '', recent = id => since(id) > addDays(last, -400) ? since(id) : addDays(last, -400);
  const fixBars = async (list, all) => {
    // 逐檔核對時，有異常跳動的、配息和還原價對不起來的、近三年有配股紀錄的先做：來源最常在這裡出錯
    if (all) { const hot = new Set(); for (const id of list) { const c = await readCache(`k/${id}`); if (c?.fm && !c.xr || c?.dv?.some(d => d[2] > 0 && d[0] > addDays(today, -1100)) || c?.k && (oddDiv(toB(c.k), c.dv).length || suspect(toB(c.k), since(id)))) hot.add(id); } list = [...list.filter(id => hot.has(id)), ...list.filter(id => !hot.has(id))]; }
    let n = 0; for (const id of list) {
      if ((all ? quota : spare) < 3) break; if (!/^[1-9]/.test(id)) continue; const c = await readCache(`k/${id}`); if (!c?.k || all && (c.xr || c.xq > addDays(today, -90))) continue;
      const u = toB(c.k), b = { bars: u.bars, adj: still(u.bars, u.adj) || u.adj }, bad = suspect(b, recent(id)); if (!all && (!bad || c.sus === bad)) continue;
      const rows = (await fm(() => P.priceStock(id, b.bars[0][0]), !all))?.filter(r => r[0] < cal[0] || opened.has(r[0])); if (!rows) break;
      const ex = await fm(() => P.exRef(id, b.bars[0][0]), !all); if (!ex) break; const known = raw.splits.filter(s => s[1] === id).map(s => [s[0], s[2]]), refs = { ...Object.fromEntries(known), ...ex };
      // 官方沒有逐日成交的不動；除權息表大半對不上的（例如一時給了空的表）只修價格，配息照來源的，一季後再核對
      const full = trusted(c.dv?.filter(d => d[0] >= (onOf[id] || '')), ex, b.bars); if (rows.length < 2) { await writeCache(`k/${id}`, { ...c, xq: today }); continue; }
      // 分割與減資以官方清單為準，前後半個月內官方沒有的才用來源的；減過資的再查官方的恢復交易參考價
      let r = rebuild(b, rows, refs, full, addSp(known, c.sp), onOf[id]);
      if (suspect(r, since(id)) || c.sp?.some(s => s[1] > 1 && !known.some(o => o[0] === s[0]))) { const cut = await fm(() => P.cutRef(id, b.bars[0][0]), !all); if (cut) r = rebuild(b, rows, { ...refs, ...cut }, full, addSp(addSp(known, Object.entries(cut)), c.sp), onOf[id]); }
      await writeCache(`k/${id}`, { ...c, fm: today, xq: today, xr: full ? ex : undefined, sp: r.sp, sus: suspect(r, recent(id)), k: toK(r) }); n++;
    }
    if (n) log(`  K 線：用官方逐日成交校正 ${n} 檔；FinMind 額度剩 ${quota + spare}`);
  };
  // ETF 的配息：來源偶爾同一次記兩天，或多出一筆，連還原價都跟著錯。官方除權息結果表一檔查一次就夠，約一季再核對一次。keep：用保留的額度
  const fixEtf = async (list, keep, max = 60) => {
    let n = 0; for (const id of list) {
      if ((keep ? spare : quota) < 1 || n >= max) break; const c = await readCache(`k/${id}`); if (!c?.k || c.xq > addDays(today, -90)) continue; const b = toB(c.k), ex = await fm(() => P.exRef(id, b.bars[0][0]), keep); if (!ex) break;
      const good = trusted(c.dv, ex, b.bars); await writeCache(`k/${id}`, { ...c, xq: today, ...(good ? { fm: today, xr: ex, k: toK({ bars: b.bars, adj: rebuild(b, b.bars, ex, true).adj }) } : {}) }); n++;
    }
    if (n) log(`  ETF 配息：用官方除權息結果核對 ${n} 檔；FinMind 額度剩 ${quota + spare}`);
  };
  const usa = async () => { raw.usBars = {}; for (const u of US) { const b = await use(`us/${u.id}`, 3, () => P.yahoo(u.id, 10)); if (b) raw.usBars[u.id] = { bars: b.bars, adj: b.adj, sp: b.sp }; } };
  // 集保大戶持股分級：每週公布一次，留存歷史
  const big = async () => { const t = await use('tdcc/latest', 20, P.tdcc); if (t?.date) await writeCache(`tdcc/${t.date}`, t.rows); const l = (await readCache('tdcc/dates') || []).concat(t?.date || []); raw.big = {}; const ds = [...new Set(l)].sort().slice(-110); if (!OFFLINE) await writeCache('tdcc/dates', ds); for (const d of ds) { const r = await readCache(`tdcc/${d}`); if (r) raw.big[d] = r; } };
  let left = 0; const etf = ids.filter(id => /^00/.test(id)), chips = async () => { await chipDaily(); left = await chipFill(core); await finFill(core); await marginFill(core); };
  if (OFFLINE) await Promise.all([usa(), big()]); else { await Promise.all([price().then(() => fixBars(ids)).then(() => fixEtf(etf.filter(id => raw.core.has(id)), true)).then(usa), chips(), big()]); await holeFill(etf); await fixEtf(etf); await chipFill(rest.filter(id => !/^00/.test(id))); await finFill(rest); await fixBars(core, true); await fixBars(rest, true); }

  // 計算時才逐檔讀進來，避免一次把全市場十年資料放進記憶體
  const read = f => { try { return JSON.parse(readFileSync(join(CACHE, f + '.json'), 'utf8')); } catch { return null; } };
  raw.ids = ids; raw.exAll = exAll; raw.bar = id => {
    const c = read(`k/${id}`); if (!c?.k?.d0) return null; const u = unpack(c.k), own = u.bars.map((r, i) => r[4] * u.factor[i]), flat = still(u.bars, own), cut = unsplit(u.bars, flat || own), bars = cut?.bars || u.bars, adj = cut?.adj || flat || own, sp = addSp(c.sp, cut?.sp).map(s => [raw.splits.find(o => o[1] === id && Math.abs(Date.parse(o[0]) - Date.parse(s[0])) < 15 * 864e5)?.[0] || s[0], s[1]]); // 日期以官方的恢復交易日為準
    // 配息的第五欄：分割過的股票，乘上它就是現在每股的金額
    const div = (/^00/.test(id) ? etfDiv : fixDiv)(c.dv, c.xr, u.bars, { from: onOf[id] || '', upto: c.fm, sp: c.sp })?.map(r => { const m = later(sp, r[0]); return m === 1 ? r : [...r.slice(0, 4), m]; }) || null;
    return { bars, adj, factor: adj.map((v, i) => v / bars[i][4]), k: cut || flat ? pack(bars, { adj, lot: 1000 }) : c.k, div, sp };
  }; raw.chip = id => read(`c/${id}`) || {}; raw.finHist = id => read(`fin/${id}`) || {};
  raw.instLeft = left; raw.failures = failures; return raw;
}

const raw = has('--demo') ? (await import('../lib/demo.mjs')).demo() : await real();
if (has('--fetch-only')) { log('只更新快取，不計算'); process.exit(0); }
// 先寫到暫存資料夾，全部算完才換掉舊的：中途失敗時，原本能用的資料還在
log('計算指標、機率與回測'); const TMP = OUT + '.new', OLD = OUT + '.old', made = new Set(); let bytes = 0, files = 0; for (const d of [TMP, OLD]) rmSync(d, { recursive: true, force: true });
const emit = (name, data) => { const f = join(TMP, name + '.json'), d = dirname(f), t = JSON.stringify(data); if (!made.has(d)) { mkdirSync(d, { recursive: true }); made.add(d); } writeFileSync(f, t); bytes += Buffer.byteLength(t); files++; };
const out = compose(raw, emit); if (existsSync(OUT)) renameSync(OUT, OLD); renameSync(TMP, OUT); rmSync(OLD, { recursive: true, force: true });
log(`完成：${files} 個檔案，${(bytes / 1e6).toFixed(1)} MB，資料日期 ${out.market.asOf}`);
if (failures.length) { log(`有 ${failures.length} 項沒有取得最新資料：`); for (const f of failures.slice(0, 20)) console.log('  -', f.name, f.error, f.stale ? `（沿用 ${f.stale}）` : ''); }
