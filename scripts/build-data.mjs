// 抓資料 → 計算 → 輸出到 web/data/。用法：npm run data（真實資料）、npm run demo（示意資料）
// 其他參數：--core 只處理追蹤名單（約 900 檔，較快）；--fetch-only 只更新快取、不計算；--no-fetch 只用快取重算
//           --news 只更新新聞和公司公告，其他沿用快取（很快，盤中用）
//           --fill 只補歷史、不計算（npm run fill）；--fill=3 連續補 3 小時，免費次數用完就等下一輪
// 環境變數：FIRST_FILE 想優先補的股票（自己的自選和持股，由 notify.mjs --pull 寫好）；YAHOO_MIN 個股歷史最多抓幾分鐘；FINMIND_BUDGET 每小時最多用幾次 FinMind；FINMIND_TOKEN 免費金鑰
import { appendFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as P from '../lib/providers.mjs';
import { cached, readCache, writeCache, failures, sleep } from '../lib/http.mjs';
import { collectOpen, guardTable } from '../lib/open-data.mjs';
import { realDay } from '../lib/open-cache.mjs';
import { dailyMargin } from '../lib/chips-open.mjs';
import { marketReports } from '../lib/company-open.mjs';
import { compose as composeMarket, qualify } from '../lib/compose.mjs';
import { collectScam, exampleScam } from '../lib/scam.mjs';
import { tidy, withQuote, keepOld, applyEx, mergeEx, jumped, mergeRows, unsplit, still, carry, fixDiv, etfDiv, addSp, lately, ghosts } from '../lib/series.mjs';
import { makeFill, makeMeter, official, redo, toB, toK } from '../lib/fill.mjs';
import { collect } from '../lib/news.mjs';
import { unpack, later } from '../web/core/kbars.js';
import { collectFilings } from '../lib/sec-filings.mjs';
import { dayOfAll, symOf } from '../lib/intraday.mjs';
import { early, lagging, mergeEarly, settled } from '../lib/early.mjs';
import { THEMES, US } from '../lib/universe.mjs';
import { INDEX } from '../web/core/indices.js';
import { mergeTraps } from '../web/core/trap.js';

const OUT = process.env.OUT_DIR || 'web/data', CACHE = process.env.CACHE_DIR || 'cache', args = process.argv.slice(2), has = a => args.includes(a), log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const MAX_CORE = Number(process.env.MAX_DEEP || 950), YAHOO_MS = Number(process.env.YAHOO_MIN || 25) * 60e3, FILL = args.find(a => /^--fill(=[\d.]+)?$/.test(a)), NEWS = has('--news') && !has('--no-fetch'), OFFLINE = has('--no-fetch') || NEWS || !!FILL;
// FinMind 免費額度：匿名每小時 300 次、有金鑰 600 次。留一點餘裕；用過的次數記在快取裡，一小時內重跑也不會超過
// 每次都留 30 次，給緊接在後面的更新查大盤、法人總額和融資。只補歷史的直接少用 30 次，一般更新在逐檔查的時候停在 KEEP
const KEEP = FILL ? 0 : 30;
const LIMIT = Number(process.env.FINMIND_BUDGET || (process.env.FINMIND_TOKEN ? 560 : 280)), meter = makeMeter({ limit: has('--no-fetch') || has('--demo') ? 0 : FILL ? Math.max(0, LIMIT - 30) : LIMIT, book: await readCache('fm-used') || [], onStop: error => { log('  FinMind 額度用完，剩下的下次再補'); failures.push({ name: 'finmind', error }); } }), fm = fn => meter.call(fn);
// 快取還沒有內容時，離線重算也不發送請求。新聞快更只例外更新既有的新聞與公司公告。
// 解析器可能把空白成交量轉成 0。比對兩市各自的基本欄位和筆數，單一公司真的為 0 仍可保留。
function dailyTable(name, data, old) {
  const check = (rows, prev, ok) => {
    if (!rows.length || rows.length < prev.length * 0.65 || !rows.every(ok)) throw new Error('整份資料的欄位或筆數異常');
  };
  const date = (d, before) => realDay(d) && (!realDay(before) || d >= before);
  if (name === 'quotes' || name === 'revenue') {
    for (const mk of ['上市', '上櫃']) {
      const group = o => Object.values(o || {}).filter(r => (name === 'quotes' ? r.mk : r.market) === mk);
      const rows = group(data), prev = group(old);
      if (name === 'quotes') {
        const from = prev.map(r => r.date).sort().at(-1);
        check(rows, prev, q => q.c > 0 && date(q.date, from));
        if (!rows.some(q => q.v > 0) || !rows.some(q => q.amt > 0)) throw new Error('整個市場缺少成交量或成交金額');
      } else if (!rows.some(r => Number.isFinite(r.rev) && r.rev !== 0)) throw new Error('整個市場缺少營收或全為零');
    }
  } else if (name === 'instOTC') {
    const rows = Object.values(data?.rows || {});
    check(rows, Object.values(old?.rows || {}), r => r.length === 3 && r.every(Number.isFinite));
    if (!date(data.date, old?.date) || !rows.some(r => r.some(v => v !== 0))) throw new Error('上櫃法人日期倒退或整份為零');
  }
  return data;
}
export const use = async (name, hours, fn, off = OFFLINE) => off ? (await readCache(name))?.data ?? null : cached(name, hours, async old => dailyTable(name, await fn(), old));
// 剛才沒抓到的，過幾分鐘再試一次。2026/12/29 16:12 櫃買的網站很慢，上櫃三大法人逾時，那次更新只好沿用前一天的；四十分鐘後再問就有了
const forget = ok => { for (let i = failures.length; i--;) if (ok(failures[i].name)) failures.splice(i, 1); }; // 再試之前先劃掉，清單上只留最後的結果
export const again = async (name, fn, now, off = OFFLINE) => { if (off || !failures.some(f => f.name === name)) return now; forget(n => n === name); return await use(name, 0, fn, off) || now; };
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
// 同一個網址只抓一次。檔案不完整時沿用成功版本，交給原本的失敗清單提醒。
const report = (name, hours, fetch) => use(name, hours, async () => guardTable(name, await fetch(), (await readCache(name))?.data));
// 自己的自選和持股：一定放進追蹤名單，歷史也最先補。執行紀錄是公開的，所以不印代號
const FIRST = (() => { try { return JSON.parse(readFileSync(process.env.FIRST_FILE, 'utf8')); } catch { return []; } })();
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// 165 約十萬筆，獨立輸出，打開首頁和原本的避雷名單都不用載入這份檔案。
function compose(raw, emit) {
  const result = composeMarket(raw, emit);
  emit('scam', raw.demo ? exampleScam(result.market.asOf) : raw.scam || { domains: [], stale: true });
  return result;
}

// 只拿來算總經風向的：3 個月國庫券利率、高收益債和美國公債 ETF，不做成指數頁
const EXTRA = { IRX: '^IRX', HYG: 'HYG', IEF: 'IEF' };
async function real() {
  const raw = { generatedAt: new Date().toISOString() };
  log('大盤與國際指數'); const idx = {}, fin = (n, h, f) => use(n, h, async () => { const v = await fm(f); if (!v) throw new Error('這次沒有取得'); return v; });
  const world = (async () => { for (const { k, sym } of INDEX) if (sym) idx[k] = (await use(`index2/${k}`, 3, () => P.yahoo(sym, 27)))?.bars; raw.extra = {}; for (const [k, sym] of Object.entries(EXTRA)) raw.extra[k] = (await use(`index2/${k}`, 3, () => P.yahoo(sym, 27)))?.bars; raw.usTotal = (await use('index2/SPXTR', 20, () => P.yahoo('^SP500TR', 27)))?.bars || []; })();
  const tw = (async () => {
    raw.taiex = [...await fin('taiex', 3, () => P.taiex('2000-01-01')) || [], ...await use('indexMonth', 2, P.indexMonth) || []]; raw.otc = await fin('otcIndex', 3, () => P.otcIndex('2005-01-01')) || [];
    raw.totalInst = await fin('totalInst', 3, () => P.totalInst('2004-01-01')); raw.margin = await fin('totalMargin', 1, /* 融資晚上才公布，傍晚抓過的不能一直沿用 */ () => P.totalMargin('2001-01-01')); raw.futOI = await fin('futures', 3, () => P.futures('2018-06-05'));
    raw.calendar = await fin('tradingDates', 24, P.tradingDates) || []; raw.splits = await fin('splits', 160, P.splits) || []; raw.twTotal = await fin('taiexTotal', 20, P.taiexTotal) || [];
  })();
  const all = (async () => {
    /* 證交所換檔那段時間可能拿到舊檔，這三種最多沿用一小時 */ raw.quotes = await use('quotes', 1, P.quotes) || {}; raw.list = await report('listed', 72, P.list) || []; raw.val = await report('valuation', 1, P.valuation) || {}; raw.rev = await report('revenue', 12, P.revenue) || {}; raw.eps = await report('eps', 12, P.eps) || {}; const bul = await use('bulletin2', NEWS ? 1 : 2, P.bulletin, OFFLINE && !NEWS) || {}; raw.co = bul.news || []; raw.confNew = bul.conf || [];
    raw.flags = await use('flags', 1, P.flags) || {}; raw.exdiv = await use('exdiv', 6, P.exDiv) || {}; raw.ratios = await report('ratios', 24, P.ratios) || {}; raw.balance = await report('balance', 24, P.balance) || {}; raw.pledge = await use('pledge', 72, P.pledge) || {}; raw.insider = await use('insider', 6, P.insider) || {}; raw.traps = await use('traps', 12, P.traps) || {};
    raw.meetings = await use('meetings', 24, P.meetings) || []; raw.halts = await P.halts(use, {
      old: (await readCache('halts'))?.data || [], market: Object.fromEntries(raw.list.map(r => [r.id, r.market])),
    }); raw.holidays = await use('holidays', 72, P.holidays) || []; raw.etf = await report('etf', 72, P.etf) || {}; raw.directors = await report('directors', 72, P.directors) || { rows: {} };
    raw.marginStock = await use('marginStock', 1, P.marginStock) || {}; raw.instOTC = await use('instOTC', 2, P.instOTC) || { rows: {} };
  })();
  await Promise.all([world, tw, all]); raw.quotes = await again('quotes', P.quotes, raw.quotes);

  const { twii, cal, last, nextOpen } = indexTape(raw, idx); raw.twii = twii; raw.nextOpen = nextOpen; delete idx.TWII;
  raw.us = idx; raw.amount = Object.fromEntries(raw.taiex.filter(r => r[5] > 0).map(r => [r[0], r[5]]));
  log(`加權指數 ${raw.twii[0][0]} ～ ${last}，共 ${raw.twii.length} 日；櫃買指數 ${raw.otc.length} 日`);

  // 證交所的公開資料隔天清晨才換成當天的，櫃買中心的網站偶爾連不上。大盤已經有今天、個股還沒有時，先用 Yahoo 當天的收盤，官方的到了就換回來
  let E = await readCache('early'); const exNow = await readCache('exAll') || {}, exOn = id => [...raw.exdiv[id] || [], ...exNow[id] || []].some(e => e.date === last) || raw.splits.some(s => s[1] === id && s[0] === last);
  const have = settled(E, last) ? E : null, late = lagging(raw.quotes, last).filter(id => !have?.rows[id]); if (!OFFLINE && late.length) {
    log(`官方還沒換成當天的，${late.length} 檔先用 Yahoo 的收盤`); const t0 = Date.now(); E = await early({ quotes: raw.quotes, last, prev: cal.at(-2), have, ex: exOn, stop: () => Date.now() - t0 > 15 * 60e3 }); const n = Object.keys(E.rows).length; log(`  一共補好 ${n} 檔，${E.bad} 檔沒有`);
    if (E.bad > n) failures.push({ name: 'early', error: `當天收盤只補到 ${n} 檔`, stale: null }); await writeCache('early', E);
  }
  if (E?.date === last) Object.assign(raw, mergeEarly(raw, E)); const got = E?.date === last ? E.days : {};

  // 當天每 5 分鐘的走勢，給自選的 K 線牆用。全市場約一百次查詢，不到一分鐘。抓不到就沒有這張小圖，不影響其他
  raw.day = { ...await use('intraday', 2, () => dayOfAll([...Object.entries(raw.quotes).filter(([id]) => !got[id]).map(([id, q]) => [id, symOf(id, q.mk === '上櫃')]), ...US.map(u => [u.id, u.id])])), ...got };

  // 追蹤名單：族群股 ＋ 成交金額前段班 ＋ 通過兩大條件且有流動性者。法人與財報歷史優先補這些
  const mk = Object.fromEntries(raw.list.map(r => [r.id, r.market])), quoted = Object.keys(raw.quotes), inTheme = [...new Set(THEMES.flatMap(t => t.stocks.map(s => s.id)))].filter(id => raw.quotes[id] || !quoted.length);
  const reports = marketReports(raw);
  const pool = raw.list.filter(r => raw.quotes[r.id] && !inTheme.includes(r.id)).map(r => { const v = reports.val[r.id] || {}, e = reports.eps[r.id] || {}, s = reports.rev[r.id] || {}, q = raw.quotes[r.id]; return { id: r.id, amt: q.amt, pass: qualify({ industry: r.industry, pe: v.pe, epsTTM: v.pe > 0 ? q.c / v.pe : 0, opIncome: e.opIncome, preTax: e.preTax, netIncome: e.netIncome, rev: s.rev, revCumYoY: s.cumYoY }).pass }; }).sort((a, b) => b.amt - a.amt);
  const first = FIRST.filter(id => raw.quotes[id]), core = [...new Set([...first, ...inTheme, ...pool.slice(0, 80).map(p => p.id), ...pool.filter(p => p.pass && p.amt > 3e7).map(p => p.id)])].slice(0, MAX_CORE), rest = has('--core') ? [] : quoted.filter(id => !core.includes(id)).sort((a, b) => raw.quotes[b].amt - raw.quotes[a].amt);
  raw.core = new Set(core); const ids = [...core, ...rest];

  // 新聞：每次更新都抓、逐日累積。成交最熱的幾檔連個股新聞一起抓，用掉的次數不超過剩下的四分之一
  const live = !has('--no-fetch') && !FILL; raw.feed = await collect({ old: await readCache('newsAll') || {}, co: raw.co, today, fm, live, log, top: quoted.filter(id => /^[1-9]/.test(id)).sort((a, b) => raw.quotes[b].amt - raw.quotes[a].amt).slice(0, Math.min(40, Math.floor(meter.left / 4))) }); if (live) await writeCache('newsAll', raw.feed);

  // 除權息日期會從官方預告表消失，所以自己累積，之後判斷哪些股票要重抓還原價
  const exAll = await readCache('exAll') || {}; for (const [id, l] of Object.entries(raw.exdiv)) { exAll[id] = mergeEx(exAll[id], l, last).filter(e => e.date > addDays(last, -400)); } if (!OFFLINE) await writeCache('exAll', exAll);
  // 法說會只會在公告當天出現，所以逐日累積；董監持股每月公布一次，留下歷史才能看增減
  const conf = new Map((await readCache('confAll') || []).concat(raw.confNew).map(c => [c[0] + c[1], c])); raw.conf = [...conf.values()].filter(c => c[1] >= addDays(last, -10)).sort((a, b) => a[1] < b[1] ? -1 : 1); const dirs = await readCache('dirHist') || {}; for (const [id, v] of Object.entries(raw.directors.rows)) { const ym = raw.directors.months?.[id] ?? raw.directors.ym; if (/^\d{4,6}$/.test(ym)) (dirs[ym] ??= {})[id] = v[0]; } raw.dirHist = dirs; for (const k of Object.keys(dirs).sort((a, b) => a - b).slice(0, -13)) delete dirs[k];
  if (!OFFLINE || NEWS) { await writeCache('confAll', raw.conf); await writeCache('dirHist', dirs); }
  // 裁罰、經營權異動這些名單會換年度，所以自己留一年
  raw.traps = mergeTraps(await readCache('trapAll'), raw.traps, today); if (!OFFLINE) await writeCache('trapAll', raw.traps);
  if (!FILL) {
    let why = ''; raw.scam = await collectScam({ today, offline: OFFLINE, warn: x => { why = x; } });
    log(`  165 名單：${raw.scam ? `${raw.scam.domains.length} 個網域，資料到 ${raw.scam.asOf}` : '還沒有'}${why ? `，這次沒抓到（${why}）` : ''}`);
  }
  // 每天留一份全市場官方行情，漏跑一兩天時可以補
  const qd = {}; for (const id of quoted) { const q = raw.quotes[id]; if (q.date && !q.est) (qd[q.date] ??= {})[id] = [q.o, q.h, q.l, q.c, q.v]; } if (!OFFLINE) for (const [d, rows] of Object.entries(qd)) if (Object.keys(rows).length > 300) await writeCache(`day/${d}`, rows);
  const dayRows = {}; const dayOf = async d => dayRows[d] ??= await readCache(`day/${d}`) || {};

  // ── 日 K：第一次抓 10 年，之後每天只接上官方收盤；遇到除權息、分割、漏跑或超過一個月才重抓 ──
  const solid = b => { const keep = ghosts(b.bars, cal); return keep ? { bars: b.bars.filter((_, i) => keep[i]), adj: b.adj.filter((_, i) => keep[i]) } : b; };
  // 上一次先用 Yahoo 當天收盤的那一根（ey）拿掉，換成官方的。官方那天漏抓的話，會走下面補缺口的路
  const undo = (b, ey) => { const i = ey ? b.bars.findIndex(r => r[0] >= ey) : -1; return i < 1 ? b : { bars: b.bars.slice(0, i), adj: b.adj.slice(0, i) }; }, ey = q => q?.est ? q.date : undefined;
  const price = async () => {
    log(`日 K：${ids.length} 檔（追蹤名單 ${core.length}）`); const t0 = Date.now(); let k = 0, got = 0, skip = 0, bad = 0, anew = 0;
    for (const id of ids) {
      if (++k % 500 === 0) log(`  日 K ${k}/${ids.length}，重抓 ${got}`);
      const q = raw.quotes[id], f = `k/${id}`, c = await readCache(f), ev = (exAll[id] || []).filter(e => e.date <= last), done = b => applyEx(withQuote(b, q), ev); let b = c?.k ? solid(undo(toB(c.k), c.ey)) : null, why = b ? '' : 'new', lost = false;
      if (b) {
        // 漏跑的日子先用留存的官方行情補；那天整份都沒有才需要重抓
        for (const d of cal.filter(d => d > b.bars.at(-1)[0] && d < (q?.date || last))) { const day = await dayOf(d), r = day[id]; if (r) b = { bars: [...b.bars, [d, ...r]], adj: [...b.adj, r[3]] }; else if (!Object.keys(day).length) { why = 'gap'; lost = official(id, c); } }
        if (ev.some(e => e.date >= c.at)) why = 'ex'; else if (c.at < addDays(today, -30 - hash(id) % 15)) why = 'old'; else if (jumped(withQuote(b, q), 1)) why = 'jump'; else if (!c.dv || !c.sp) why = 'div';
      }
      const again = b && redo(id, c, b, listed) && meter.left >= KEEP + 3; if (again) why ||= 'redo'; // 用舊方法換過的，重抓來源再換一次
      if (why && !OFFLINE && !(c?.none > addDays(today, -3))) {
        if (Date.now() - t0 > YAHOO_MS) skip++;
        else try {
          const y = await P.yahoo(id + ((q?.mk || mk[id]) === '上櫃' ? '.TWO' : '.TW'), 10); if (!y.bars.length) throw new Error('沒有資料');
          await writeCache(f, { ...c, none: undefined, ey: ey(q), at: today, ...(lost ? { gap: today } : {}), /* 先用來源補的那幾天，之後再換成官方的 */ dv: y.div, sp: c?.fm ? addSp(c.sp, y.sp.filter(s => s[0] > c.fm)) : y.sp, k: toK(done(c?.fm && b ? carry(tidy(y, cal), b) : keepOld(tidy(y, cal), b))) }); got++; if (again && await F.job.bars(id, { ...done(tidy(y, cal)), sp: y.sp })) anew++; continue;
        } catch (e) { bad++; if (!b) { if (raw.core.has(id)) failures.push({ name: f, error: e.message }); await writeCache(f, { none: today }); continue; } }
      }
      if (b && !OFFLINE) await writeCache(f, { ...c, ey: ey(q), k: toK(done(b)) });
    }
    log(`  日 K 完成：重抓 ${got}、失敗 ${bad}${anew ? `、用新方法重換 ${anew}` : ''}${skip ? `、時間到還有 ${skip} 檔下次再抓` : ''}`);
  };

  // ── 法人與融資融券：每檔一個檔案，逐日累積 ──
  let mgAt = null; // FinMind 的個股融資出到哪一天
  const chipDaily = async () => {
    raw.instOTC = await again('instOTC', P.instOTC, raw.instOTC); const otc = raw.instOTC, prev = cal[cal.indexOf(otc.date) - 1];
    // 上市融資表沒附日期，用既有的台積電餘額比對。上櫃另外採用櫃買中心資料日。
    const tradingDays = new Set(cal);
    const ref = await fm(() => P.marginHist('2330', addDays(last, -14))), bal = raw.marginStock['2330']?.bal, md = ref?.findLast(r => r[1] === bal)?.[0] || null; mgAt = ref?.at(-1)?.[0] || null;
    for (const id of ids) {
      const c = await readCache(`c/${id}`) || {}, r = otc.rows[id], g = reports.marginStock[id], e = c.inst?.at(-1)?.[0]; let w = false;
      // 已有完整歷史的，中間不能有缺口（有缺口就留給 FinMind 補）；其他的有一天算一天
      if (r && otc.date && (c.full ? e === prev : !(e >= otc.date))) { c.inst = mergeRows(c.inst, [[otc.date, ...r]]); w = true; }
      const row = dailyMargin(g, raw.quotes[id]?.mk || mk[id], md, tradingDays, c.mg?.at(-1));
      if (row) { c.mg = mergeRows(c.mg, [row]); w = true; }
      if (w) await writeCache(`c/${id}`, c);
    }
  };
  const listed = Object.fromEntries(raw.list.map(r => [r.id, r.on]));
  const usa = async () => { raw.usBars = {}; for (const u of US) { const b = await use(`us/${u.id}`, 3, () => P.yahoo(u.id, 10)); if (b) raw.usBars[u.id] = { bars: b.bars, adj: b.adj, sp: b.sp }; } };
  // 集保大戶持股分級：每週公布一次，留存歷史
  const big = async () => { const t = await report('tdcc/latest', 20, P.tdcc); if (t?.date && !OFFLINE) await writeCache(`tdcc/${t.date}`, t.rows); const l = (await readCache('tdcc/dates') || []).concat(t?.date || []); raw.big = {}; const ds = [...new Set(l)].sort().slice(-110); if (!OFFLINE) await writeCache('tdcc/dates', ds); for (const d of ds) { const r = await readCache(`tdcc/${d}`); if (r) raw.big[d] = r; } };
  // 歷史一檔一檔補，成交金額大的先補；法人先於其他。補的時候只用 FinMind，所以要等 Yahoo 的日 K 抓完，才換成官方的
  const amt = id => raw.quotes[id]?.amt || 0, top = [...new Set([...first, ...[...core].sort((a, b) => amt(b) - amt(a))])], F = makeFill({ first, P, read: readCache, write: writeCache, log, meter, cal, last, today, listed, splits: raw.splits, exAll });
  if (has('--no-fetch') || NEWS) { await Promise.all([usa(), big()]); if (NEWS) await writeCache('fm-used', meter.book); }
  else {
    // 平常：法人和 Yahoo 的日 K 同時抓，並留一些次數給有異常的日 K。只補歷史（--fill）時，這些都不用做
    const daily = async () => { await chipDaily(); const upto = await F.ready(), T = await F.chips(top, upto); await F.run(T, Math.max(KEEP, Math.min(45, Math.floor(meter.left / 5)))); return [upto, T]; };
    // 兩輪靠得太近時，免費次數還沒恢復：先等，才問得到法人資料出到哪一天。--fill 後面沒有寫小時的不等
    const end = Date.now() + Number(FILL?.split('=')[1] || 0) * 36e5, pause = () => meter.pause(end, sleep, log); if (FILL) await pause();
    const [upto, T] = FILL ? [await F.ready()] : (await Promise.all([daily(), price().then(usa), big()]))[0], H = await F.history(top, rest);
    const queue = [...H.urgent, ...(T || await F.chips(top, upto)), ...await F.margins(top.filter(id => (raw.quotes[id]?.mk || mk[id]) !== '上櫃'), mgAt), ...H.top, ...await F.chips(rest.filter(id => !/^00/.test(id)), upto), ...H.rest], n0 = queue.length;
    do { await F.run(queue, KEEP); await writeCache('fm-used', meter.book); } while (queue.length && await pause());
    // 給 GitHub 的流程判斷：什麼都沒補到就不用再存一份快取
    if (FILL) { log(queue.length ? `還有 ${queue.length} 件沒補，下次接著補` : '歷史都補齊了'); if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${queue.length < n0}\n`); return null; }
  }

  // 計算時才逐檔讀進來，避免一次把全市場十年資料放進記憶體
  const read = f => { try { return JSON.parse(readFileSync(join(CACHE, f + '.json'), 'utf8')); } catch { return null; } };
  raw.ids = ids; raw.exAll = exAll; raw.bar = id => {
    const c = read(`k/${id}`); if (!c?.k?.d0) return null; const off = official(id, c), raw0 = unpack(c.k), keep = ghosts(raw0.bars, cal), all = keep ? { bars: raw0.bars.filter((_, i) => keep[i]), factor: raw0.factor.filter((_, i) => keep[i]) } : raw0, a = lately(all.bars), u = a ? { bars: all.bars.slice(a), factor: all.factor.slice(a) } : all, own = u.bars.map((r, i) => r[4] * u.factor[i]), flat = off ? null : still(u.bars, own), cut = off ? null : unsplit(u.bars, flat || own, listed[id] || ''), /* 官方資料已經照官方的分割與減資換算過，不再猜 */ bars = cut?.bars || u.bars, adj = cut?.adj || flat || own, sp = addSp(c.sp, cut?.sp).map(s => [raw.splits.find(o => o[1] === id && Math.abs(Date.parse(o[0]) - Date.parse(s[0])) < 15 * 864e5)?.[0] || s[0], s[1]]); // 日期以官方的恢復交易日為準
    // 配息的第五欄：分割過的股票，乘上它就是現在每股的金額
    const div = (/^00/.test(id) ? etfDiv : fixDiv)(c.dv, c.xr, u.bars, { from: listed[id] || '', upto: c.fm, sp: c.sp })?.map(r => { const m = later(sp, r[0]); return m === 1 ? r : [...r.slice(0, 4), m]; }) || null;
    return { bars, adj, factor: adj.map((v, i) => v / bars[i][4]), k: cut || flat || a || keep ? toK({ bars, adj }) : c.k, div, sp, off };
  }; raw.chip = id => read(`c/${id}`) || {}; raw.finHist = id => read(`fin/${id}`) || {};
  // 和現有公開資料同一輪，各自失敗時仍保留其他來源。SEC 的間隔由 http.mjs 一起控管。
  const secWhy = {};
  [raw.open, raw.sec] = await Promise.all([
    collectOpen(raw, { offline: OFFLINE, warnings: failures }),
    collectFilings({ ids: US.map(u => u.id), today, offline: OFFLINE, warn: x => { secWhy[x] = (secWhy[x] || 0) + 1; } })
      .catch(() => Object.fromEntries(US.map(u => [u.id, { unavailable: true }]))),
  ]);
  // 櫃買的籌碼統計也一樣：有沒抓到的，等一分鐘再試一次。抓到的那幾項還在有效時間內，不會重抓
  const lost = () => failures.filter(f => /^open\/(chips|market)-/.test(f.name)).length; if (!OFFLINE && lost()) {
    const n = lost(); await sleep(6e4); forget(x => x.startsWith('open/'));
    raw.open = await collectOpen(raw, { offline: OFFLINE, warnings: failures }); log(`  籌碼統計再試一次：${n} 項裡補到 ${n - lost()} 項`);
  }
  const sec = Object.values(raw.sec);
  log(`  美股重要申報：${sec.filter(x => !x.unavailable).length} 檔查到，${sec.filter(x => x.unavailable).length} 檔查不到${Object.entries(secWhy).map(([k, v]) => `，${k} ${v} 次`).join('')}`);
  raw.failures = failures; return raw;
}

export function indexTape(raw, idx) {
  // 指數：Yahoo 長歷史為底，用 FinMind、證交所當月官方資料覆蓋同日數值；官方日曆涵蓋的期間只留有交易的日子
  const m = new Map((idx.TWII || []).map(b => [b[0], b])), off = raw.taiex.filter(r => r[1] > 0 && r[2] > 0 && r[3] > 0), days = new Set(off.map(r => r[0])), d0 = off.map(r => r[0]).sort()[0] || '9999', d1 = [...days].sort().at(-1) || '';
  const closed = new Set((raw.holidays || []).filter(h => h[2]).map(h => h[0]));
  const trading = [...new Set(raw.calendar.filter(d => realDay(d) && !closed.has(d)))].sort();
  const sessions = new Set(trading);
  for (const d of m.keys()) {
    // 交易日曆可能只涵蓋最近一個月，不能順手丟掉更早的 Yahoo 歷史。已公布的實際成交在下一步優先採用。
    if (d >= d0 && d <= d1 && !days.has(d) || closed.has(d) ||
      d >= trading[0] && d <= trading.at(-1) && !sessions.has(d)) m.delete(d);
  }
  for (const r of off) m.set(r[0], [r[0], r[1], r[2], r[3], r[4], 0]);
  const twii = [...m.values()].sort((a, b) => a[0] < b[0] ? -1 : 1); if (twii.length < 1500) throw new Error('大盤歷史資料不足，無法計算：' + failures.map(f => `${f.name} ${f.error}`).join('；'));
  const cal = twii.map(b => b[0]).filter(d => d >= d0), last = twii.at(-1)[0], nextOpen = trading.find(d => d > last) || null;
  return { twii, cal, last, nextOpen };
}

// 先復原再抓資料。重算會用到的快取不一定還在，不能等計算成功才救回上一版。
function reserve(OUT) {
  const OLD = OUT + '.old', lock = OUT + '.lock', release = () => rmSync(lock, { force: true });
  // 完整寫好程序編號再取得唯一的鎖，避免建立空檔後中斷，留下無法辨識的鎖。
  const tmp = lock + '.' + randomUUID();
  function acquire(file) {
    try { linkSync(tmp, file); return; }
    catch (err) { if (err.code !== 'EEXIST') throw err; }
    const owner = readFileSync(file, 'utf8'), pid = Number(owner);
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('資料正在更新中，請核對寫入程序');
    try { process.kill(pid, 0); throw new Error('資料正在更新中'); }
    catch (e) { if (e.code !== 'ESRCH') throw e; }
    // 兩個程序可能都看過同一把舊鎖。一次只讓一方接手，再確認原主未變。
    // 若連接手時也被中止，下一次用相同方式處理留下的接手鎖。
    const guard = file + '.take';
    acquire(guard);
    try {
      if (!existsSync(file) || readFileSync(file, 'utf8') !== owner) throw new Error('資料正在更新中');
      rmSync(file); linkSync(tmp, file);
    } finally { rmSync(guard, { force: true }); }
  }
  mkdirSync(dirname(OUT), { recursive: true });
  try { writeFileSync(tmp, String(process.pid), { flag: 'wx' }); acquire(lock); }
  finally { rmSync(tmp, { force: true }); }
  try {
    if (existsSync(join(OLD, 'market.json')) && existsSync(OUT) && !existsSync(join(OUT, 'market.json'))) {
      // 中斷後單跑維護可能只留下報告。只有能重新產生的檔案才移除，遇到其他內容兩邊都保留。
      const names = readdirSync(OUT);
      if (names.some(n => n !== 'upkeep.json' && n !== 'upkeep.tmp')) throw new Error('行情目錄不完整，請先核對新舊目錄');
      for (const name of names) rmSync(join(OUT, name));
      rmdirSync(OUT);
    }
    if (!existsSync(OUT) && existsSync(OLD)) renameSync(OLD, OUT);
    return release;
  } catch (e) { release(); throw e; }
}

export function stage(OUT, build) {
  const release = reserve(OUT);
  try { return commitOutput(OUT, build); } finally { release(); }
}

function commitOutput(OUT, build) {
  const TMP = OUT + '.new', OLD = OUT + '.old', made = new Set();
  for (const d of [TMP, OLD]) rmSync(d, { recursive: true, force: true });
  let bytes = 0, files = 0;
  const emit = (name, data) => { const f = join(TMP, name + '.json'), d = dirname(f), t = JSON.stringify(data); if (!made.has(d)) { mkdirSync(d, { recursive: true }); made.add(d); } writeFileSync(f, t); bytes += Buffer.byteLength(t); files++; };
  const out = build(emit, TMP);
  if (existsSync(OUT)) renameSync(OUT, OLD);
  try { renameSync(TMP, OUT); }
  catch (e) { if (existsSync(OLD)) renameSync(OLD, OUT); throw e; }
  rmSync(OLD, { recursive: true, force: true });
  return { out, files, bytes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cacheOnly = has('--fetch-only') || !!FILL && !has('--demo');
  const release = cacheOnly ? null : reserve(OUT);
  try {
    const raw = has('--demo') ? (await import('../lib/demo.mjs')).demo() : await real();
    if (!raw || cacheOnly) log('只更新快取，不計算');
    else {
      log('計算指標、機率與回測'); const { out, files, bytes } = commitOutput(OUT, emit => compose(raw, emit));
      log(`完成：${files} 個檔案，${(bytes / 1e6).toFixed(1)} MB，資料日期 ${out.market.asOf}`);
      if (failures.length) { log(`有 ${failures.length} 項沒有取得最新資料：`); for (const f of failures.slice(0, 20)) console.log('  -', f.name, f.error, f.stale ? `（沿用 ${f.stale}）` : ''); }
    }
  } finally { release?.(); }
}
