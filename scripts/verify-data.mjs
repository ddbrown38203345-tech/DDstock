// 發布前的資料檢查：有一項「不合格」就結束並回傳錯誤，讓自動更新停下來，網站維持前一次的正確內容。
// 用法：npm run verify（檢查 web/data）。黃色提醒不會擋發布，只記下來。
import { appendFileSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openFiles, verifyOpen } from '../lib/verify-open.mjs';
import { unpack, later } from '../web/core/kbars.js';
import { climbs, ghosts, holes, oddDiv, suspect } from '../lib/series.mjs';
import { INDEX } from '../web/core/indices.js';
import { PATTERNS, RULES, SAYINGS } from '../web/core/strategy.js';
import { CASES } from '../web/core/macro.js';
import { safe } from '../web/core/news.js';
import { GROUPS } from '../web/core/etf.js';
import { etfKind } from '../web/core/stock.js';
import { TRAP } from '../web/core/trap.js';
import { marketErrors, quoteErrors, pairedErrors, investmentErrors, quarterlyCheck } from '../lib/integrity.mjs';
import { validNotice } from '../lib/market-notices.mjs';
import { THEMES } from '../lib/universe.mjs';

export function verify(dir, { cache = null, now = Date.now() } = {}) {
  const out = [], add = (lv, name, note = '') => out.push({ lv, name, note }), must = (ok, name, note) => add(ok ? 'ok' : 'bad', name, note), hope = (ok, name, note) => add(ok ? 'ok' : 'warn', name, note);
  const { read, readBig, collect } = openFiles((f, root = dir) => { try { return JSON.parse(readFileSync(`${root}/${f}.json`, 'utf8')); } catch { return null; } }), near = (a, b, r) => a != null && b != null && Math.abs(a - b) <= Math.abs(b) * r, isNum = Number.isFinite;
  const M = read('market'), S = read('stocks'), T = read('themes'), U = read('us'), C = read('check'), E = read('cal'); must(M && S && T && U && C && E, '主要檔案都讀得到'); if (!M || !S || !T || !U || !C || !E) return out;
  const validRows = Array.isArray(S.cols) && Array.isArray(S.rows) && S.rows.every(Array.isArray)
    && ['id', 'name', 'ind', 'c', 'pv', 'chg'].every(k => S.cols.includes(k)) && new Set(S.cols).size === S.cols.length;
  must(validRows, '總表格式和欄位名稱正確'); if (!validRows) return out;
  must(!M.demo, '是真實資料，不是示意資料');

  // 新鮮度：用交易日曆算落後幾個交易日（連假不算落後）
  const today = new Date(now + 8 * 3600e3).toISOString().slice(0, 10), hour = new Date(now + 8 * 3600e3).getUTCHours(), cal = (cache && read('tradingDates', cache)?.data) || [];
  if (cal.some(d => d > M.asOf)) { const late = cal.filter(d => d > M.asOf && (d < today || d === today && hour >= 17)).length; must(late <= 1, '大盤資料是最近的交易日', `資料日 ${M.asOf}，落後 ${late} 個交易日`); } else hope((now - Date.parse(M.asOf)) / 864e5 < 6, '大盤資料是最近幾天的', `資料日 ${M.asOf}（沒有交易日曆可以核對）`);
  hope(S.asOf === M.asOf, '個股和大盤是同一天', `${S.asOf} / ${M.asOf}`);
  // 上市和上櫃分開更新。有一邊還停在前一個交易日，族群漲跌和排行會把兩天混在一起
  const at = S.cols.indexOf('asOf'), fresh = S.rows.filter(r => (r[at] || S.asOf) === M.asOf).length; must(fresh >= S.rows.length * 0.85, '大多數個股都是最新一天', `${fresh}/${S.rows.length} 檔是 ${M.asOf}`);

  // 大盤：和證交所公布的收盤核對
  const twii = read('k/IX_TWII'), b = twii ? unpack(twii.k).bars : []; must(b.length > 1500 && b.at(-1)[0] === M.asOf, '加權指數歷史完整', `${b.length} 天`); must(isNum(M.index?.close) && Math.abs(M.index.chg) <= 10.01, '加權指數漲跌在漲跌幅限制內', `${M.index?.close}（${M.index?.chg?.toFixed(2)}%）`);
  const off = cache && read('indexMonth', cache)?.data?.find(r => r[0] === M.asOf); if (off) must(near(M.index.close, off[4], 1e-5), '加權指數和證交所公布的收盤相同', `${M.index.close} / ${off[4]}`);
  must(M.light?.level >= 0 && M.light.level <= 3 && M.light.score >= 0 && M.light.score <= 100, '紅綠燈有結果', `${M.light?.score?.toFixed(0)} 分`); const live = (M.signals || []).filter(s => s.on != null).length; must(live >= 12, '市場徵兆大多有資料', `${live}/${M.signals?.length}`); hope(live === M.signals?.length, '市場徵兆全部有資料', `${live}/${M.signals?.length}`);
  must((M.fc || []).filter(f => f.ok).length >= 5 && M.fc.every(f => !f.ok || (f.ddP >= 0 && f.ddP <= 1 && f.p10 < f.p50 && f.p50 < f.p90)), '各天期的機率與範圍合理');

  // 個股總表
  const col = Object.fromEntries(S.cols.map((c, i) => [c, i])), rows = S.rows, g = (r, k) => r[col[k]], stk = rows.filter(r => g(r, 'ind') !== 'ETF'); must(stk.length > 1500, '個股數量足夠', `${stk.length} 檔`); must(rows.every(r => r.length === S.cols.length && g(r, 'c') > 0), '每一檔都有收盤價');
  const wild = stk.filter(r => Math.abs(g(r, 'chg') || 0) > 10.5); must(wild.length < stk.length * 0.01, '個股漲跌在漲跌幅限制內', wild.length ? `例外 ${wild.length} 檔（多為新上市或減資）：${wild.slice(0, 5).map(r => g(r, 'id')).join('、')}` : '');
  const rate = k => stk.filter(r => g(r, k) != null).length / stk.length; must(rate('pe') > 0.5, '本益比大多有資料', `${(rate('pe') * 100).toFixed(0)}%`); must(rate('ni') > 0.8, '獲利大多有資料', `${(rate('ni') * 100).toFixed(0)}%`); hope(M.instN / M.total > 0.5, '三大法人涵蓋過半', `${M.instN}/${M.total}`);

  // 全表先核對相同資料，包含原本沒有抽到的股票，再做下方歷史檢查。
  const files = path => { try { return new Set(readdirSync(`${dir}/${path}`)); } catch { return new Set(); } };
  const seen = new Set(), mismatches = [], names = files('k'), details = files('s');
  if (!names.size || !details.size) { must(false, '讀得到 K 線與個股明細目錄'); return out; }
  const counts = { up: 0, down: 0, inst: 0 }, unpaired = [], early = cache && read('early', cache), quotes = cache && { ...read('quotes', cache)?.data }; // 證交所還沒換成當天的，那天先用 Yahoo 的收盤
  if (early?.date === M.asOf && M.early) for (const [id, q] of Object.entries(early.rows)) if (quotes[id] && !(quotes[id].date >= q.date)) quotes[id] = q;
  for (const row of rows) {
    const r = Object.fromEntries(S.cols.map((c, i) => [c, row[i]])), id = r.id;
    if (typeof id !== 'string' || !/^\d[0-9A-Z]{3,9}$/.test(id)) { mismatches.push('代號格式'); continue; }
    if (seen.has(id)) mismatches.push(id + ' 重複'); seen.add(id);
    if (r.ind !== 'ETF') { if (r.chg > 0) counts.up++; if (r.chg < 0) counts.down++; }
    if (r.f1 != null || r.t1 != null) counts.inst++;
    const errors = quoteErrors(r);
    if (names.has(id + '.json') || details.has(id + '.json') || r.days != null) {
      // 上市、上櫃可能分開更新。總表只標第一檔的日期，有同一筆行情快取時依各自日期核對。
      const q = quotes?.[id], date = q?.date && q.c === r.c && q.mk === r.mk ? q.date : S.asOf, missing = [];
      if (r.asOf && r.asOf !== date) errors.push('個股報價日');
      errors.push(...pairedErrors(r, read('s/' + id), read('k/' + id), date, M.asOf, missing));
      if (missing.length) unpaired.push(id + ' ' + missing.join('、'));
    }
    if (errors.length) mismatches.push(id + ' ' + errors.join('、'));
  }
  must(!mismatches.length && M.total === stk.length, '個股總表、明細、K 線及基本面單位一致', mismatches.length ? `${mismatches.length} 筆，${mismatches.slice(0, 10).join('，')}` : `${stk.length} 檔股票，大盤記載 ${M.total} 檔`);
  const indexBad = marketErrors(M, twii, b, counts, unpaired);
  must(!indexBad.length, '大盤和指數 K 線、法人及燈號互相符合', indexBad.join('、'));
  hope(!unpaired.length, '行情、法人與股本的資料期間可互相核對', unpaired.length ? `${unpaired.length} 筆需另查，${unpaired.slice(0, 8).join('，')}` : '');

  // K 線：追蹤名單每一檔、其他抽查
  const ids = new Set([...names].map(f => f.slice(0, -5))), core = rows.filter(r => g(r, 'core')), has = core.filter(r => ids.has(g(r, 'id'))); must(core.length >= 200 && has.length >= core.length * 0.95, '追蹤名單都有 K 線', `${has.length}/${core.length}`); hope(ids.size > 1800, '全市場都有 K 線', `${ids.size} 檔`);
  const pick = [...has, ...rows.filter(r => !g(r, 'core') && ids.has(g(r, 'id'))).filter((_, i) => i % 8 === 0)], bad = { shape: [], last: [], gap: [], jump: [], climb: [], big: [], div: [], fin: [], hole: [], fake: [] }, cum = (cache && read('eps', cache)?.data) || {}; let bigN = 0, divN = 0, finN = 0;
  const onOf = Object.fromEntries(((cache && read('listed', cache)?.data) || []).map(r => [r.id, r.on])), plus = (d, k) => new Date(Date.parse(d) + k * 864e5).toISOString().slice(0, 10), year = plus(M.asOf, -400), partial = [];
  for (const r of pick) {
    const id = g(r, 'id'), k = read(`k/${id}`), { bars, factor } = unpack(k?.k), e = bars.at(-1); if (!e || !bars.every((x, i) => x[3] > 0 && x[2] >= Math.max(x[1], x[4]) && x[3] <= Math.min(x[1], x[4]) && x[5] >= 0 && (!i || x[0] > bars[i - 1][0]))) { bad.shape.push(id); continue; }
    if (ghosts(bars, b.map(r => r[0]))) bad.fake.push(id);
    if (e[0] === S.asOf && !near(e[4], g(r, 'c'), 6e-4)) bad.last.push(id); if (e[0] < S.asOf) bad.gap.push(id);
    if (k.big?.length) { bigN++; const last = Array.isArray(k.big) && k.big.at(-1), [, a4, a10] = Array.isArray(last) ? last : []; if (!(a4 >= a10 && a10 >= 0 && a4 <= 100)) bad.big.push(id); }
    const from = onOf[id] ? plus(onOf[id], 12) : ''; if (/^[1-9]/.test(id) && suspect({ bars, adj: bars.map((x, i) => x[4] * factor[i]) }, from > year ? from : year)) bad.jump.push(id);
    const up = climbs({ bars, adj: bars.map((x, i) => x[4] * factor[i]) }); if (up) bad.climb.push(`${id}（${up}）`);
    const s = read(`s/${id}`), dv = s?.div || []; if (!s?.off && holes({ bars }, cal.filter(d => d < e[0]).slice(-20), '').length) bad.hole.push(id); divN += dv.length; bad.div.push(...oddDiv({ bars, adj: bars.map((x, i) => x[4] * factor[i]) }, dv).map(d => `${id} ${d}`));
    // 財報歷史：今年各季加起來要等於官方公布的累計（季底之後才分割或減資的，官方累計還是舊股數，不比）
    const t = cum[id], y = t?.year ? (t.year + 1911) * 10 : 0, q = y && s?.histOk ? (s.fin || []).filter(x => x[0] > y && x[0] <= y + t.q) : [];
    if (y && s?.histOk && later(k.sp, `${y / 10}-${String(t.q * 3).padStart(2, '0')}-31`) === 1) {
      const result = quarterlyCheck(t, q, read(`fin/${id}`, cache));
      if (result.checked) finN++;
      if (result.bad.length) bad.fin.push(`${id}（${result.bad.join('、')}）`);
      if (result.missing.length) partial.push(`${id}（${result.missing.join('、')}）`);
    }
  }
  const N = pick.length, list = a => a.length ? `${a.length} 檔：${a.slice(0, 8).join('、')}` : ''; must(N > 200, 'K 線抽查的檔數足夠', `${N} 檔`); must(!bad.shape.length, 'K 棒的高低與日期順序正確', list(bad.shape)); hope(!bad.fake.length, '沒有停市日的假 K 棒', list(bad.fake)); must(bad.last.length <= N * 0.01, '最後一根 K 棒和官方收盤相同', list(bad.last)); must(bad.gap.length <= N * 0.08, 'K 線都更新到最新一天', list(bad.gap)); if (M.big) { const series = readBig('2330'), t = Array.isArray(series) && series.at(-1); must(bigN > N * 0.8 && !bad.big.length, '集保大戶持股大多有資料', `${bigN}/${N}，${M.big} 公布${t ? `；台積電 400 張以上 ${t[1]}%、1000 張以上 ${t[2]}%` : ''}`); }
  must(bad.jump.length <= N * 0.02, '還原後的漲跌幾乎都在漲跌停內', list(bad.jump)); hope(!bad.jump.length, '近一年沒有超過漲跌停的異常跳動', list(bad.jump));
  hope(!bad.hole.length, '近 20 個交易日中間沒有漏掉的日子', list(bad.hole));
  must(bad.climb.length <= N * 0.03, '還原係數沒有整批算錯', list(bad.climb)); hope(!bad.climb.length, '每一檔的還原係數，越早的都不會比較大', list(bad.climb));
  if (partial.length) hope(false, '季報期別、數值或獨立來源不齊，部分欄位無法加總核對', list(partial));
  if (finN) { must(bad.fin.length <= Math.max(3, finN * 0.05), '財報歷史沒有整批算錯', list(bad.fin)); hope(!bad.fin.length, '有完整單季資料的營收及每股盈餘，加總符合官方累計', `比對 ${finN} 檔${bad.fin.length ? `，差異 ${bad.fin.length} 檔，${bad.fin.join('、')}` : ''}`); }

  // 歷年配息：近一年發的現金與配股（配股一股算 10 元）除以現價，要和交易所公布的殖利率差不多。兩邊計算的期間不完全一樣，所以只看整體
  const paid = []; for (const r of pick) { const y = g(r, 'yd'), c = g(r, 'c'), d = y > 0 && g(r, 'ind') !== 'ETF' ? (read(`s/${g(r, 'id')}`)?.div || []).filter(d => d[0] > plus(M.asOf, -365)) : []; if (d.length) paid.push(d.reduce((a, d) => a + (d[1] + d[2] * 10) * (d[4] ?? 1), 0) / c * 100 / y); }
  const okay = paid.filter(v => Math.abs(v - 1) < 0.1).length / paid.length; if (!M.demo) { hope(paid.length > N * 0.3 && okay > 0.85, '歷年配息和交易所公布的殖利率相符', `${paid.length} 檔裡有 ${(okay * 100).toFixed(0)}% 差距在一成以內`); must(!(paid.length > 100 && okay < 0.6), '配息資料沒有整批算錯');
    // 每一次配息，還原價的變化要等於那次的現金加配股；對不上，代表金額或還原價有一個是錯的
    must(bad.div.length <= divN * 0.02, '配息金額和還原價互相對得上', `${divN} 筆裡有 ${bad.div.length} 筆對不上${bad.div.length ? '：' + bad.div.slice(0, 5).join('、') : ''}`); }

  // 族群名單是人工整理的：有沒有下市、停止交易或改名的（名稱以官方清單為準）
  const nameOf = new Map(rows.map(r => [g(r, 'id'), g(r, 'name')])), mine = [...new Map(THEMES.flatMap(t => t.stocks.map(s => [s.id, s.name])))], moved = mine.filter(([id, n]) => nameOf.get(id) !== n); hope(!moved.length, '族群名單和官方名單一致', moved.slice(0, 8).map(([id, n]) => nameOf.has(id) ? `${id} ${n} 改名為 ${nameOf.get(id)}` : `${id} ${n} 沒有行情（停止交易或下市）`).join('、') + (moved.length > 8 ? ` 等 ${moved.length} 檔` : ''));

  // 指數、族群、美股、檔案大小
  const miss = INDEX.filter(x => !ids.has('IX_' + x.k)).map(x => x.name); must(miss.length <= 3, '國際指數大多有資料', miss.join('、')); hope(U.rows?.length >= 25, '美股有資料', `${U.rows?.length} 檔`);
  // 族群：每一個都有詳細檔與 K 線，漲跌要等於成分股平均
  const chg = Object.fromEntries(rows.map(r => [g(r, 'id'), g(r, 'chg')])), wrong = [], lost = []; for (const t of T.themes) { const s = read(`s/T_${t.id}`), k = ids.has(`T_${t.id}`) ? unpack(read(`k/T_${t.id}`).k).bars : []; if (!s || k.length < 200 || k.at(-1)[0] !== M.asOf) { lost.push(t.name); continue; } const v = t.members.map(m => chg[m.id]).filter(x => x != null && Math.abs(x) < 25), avg = v.reduce((a, x) => a + x, 0) / v.length; if (Math.abs((k.at(-1)[4] / k.at(-2)[4] - 1) * 100 - avg) > 0.35) wrong.push(`${t.name} ${avg.toFixed(2)}%`); }
  must(T.themes.length >= 50 && T.themes.filter(t => t.score != null).length >= T.themes.length * 0.9, '族群輪動有結果', `${T.themes.length} 個`); must(!lost.length, '每個族群都有詳細資料與 K 線', lost.join('、')); hope(!wrong.length, '族群漲跌等於成分股平均', wrong.slice(0, 5).join('、'));
  // 11396 公告日以台北核對日為限。行情可能較早，處置起迄和 11736 交易條件日期可在未來。
  if (E.trading != null) must(typeof E.trading === 'object' && !Array.isArray(E.trading) && Object.entries(E.trading).every(([id, v]) =>
    /^(?:[1-9]\d{3}|00\d{2,4}[A-Z]?)$/.test(id) && validNotice(v) && v.periods.every(p => p.date <= today &&
      (p.to < M.asOf || Date.parse(p.to) - Date.parse(M.asOf) > 150 * 864e5 ||
        E.events.some(e => e[1] === 'punish' && e[2] === id && e[0] === p.to)))), '上櫃交易條件、處置公告和行事曆的日期相符');
  must(E.events.every(e => e[0] >= M.asOf && Object.hasOwn(E.kinds, e[1])), '行事曆日期與種類正確', `${E.events.length} 件`); hope(E.events.length >= 15, '行事曆有內容', `${E.events.length} 件`);
  // 策略成績單：規則與型態一個不少、數字合理，成績單說的今天訊號和總表一致
  const L = read('lab'), pct = v => isNum(v) && v >= 0 && v <= 100; must(L?.rules?.length === RULES.length && L.pats?.length === PATTERNS.length && L.asOf === M.asOf, '每種策略和型態都有成績', `${L?.rules?.length ?? 0} 種策略、${L?.pats?.length ?? 0} 種型態`);
  if (L) { const odd = L.rules.filter(r => !(pct(r.win) && r.up > 0 && r.dn < 0 && r.worst <= r.p5 && r.p5 <= 0 && r.port?.mdd <= 0)).map(r => r.id); must(!odd.length && L.ways?.length >= 4 && L.long?.length, '策略成績的數字合理', odd.join('、')); hope(L.rules.every(r => r.n >= 300 && r.eg.every(Boolean)), '每種策略的次數夠多，也有真實例子', L.rules.filter(r => r.n < 300 || !r.eg.every(Boolean)).map(r => r.id).join('、'));
    const sg = col.sg, off = sg == null ? L.rules : L.rules.filter(r => { const a = new Set(r.now); return rows.some(x => (x[sg] || '').split(' ').includes(r.id) !== a.has(g(x, 'id')) && g(x, 'ind') !== 'ETF'); }); must(!off.length, '今天出現訊號的股票，總表和成績單一致', off.map(r => r.id).join('、')); }
  // 短中長期的歷史成績：三段都要有，百分比在 0 到 100，次數夠多
  must(['s', 'm', 'l'].every(k => ['up', 'side', 'dn'].every(w => { const v = L?.spans?.[k]?.[w]; return v?.length === 8 && [2, 3, 4, 5].every(i => pct(v[i])) && Math.abs(v[0]) < 100 && Math.abs(v[1]) < 100 && v[6] > 300; })), '短中長期都有歷史成績', ''); must(col.hz != null && rows.filter(r => /^[uhd-]/.test(g(r, 'hz') || '')).length >= rows.length * 0.7, '大多數股票看得出短期趨勢', '');
  must(L?.says?.length === SAYINGS.length && L.says.every(p => ['d5', 'd10', 'd20'].every(k => pct(p[k]?.[0]) && pct(p[k][1]) && Math.abs(p[k][2]) < 50 && Math.abs(p[k][3]) < 50)), '每句口訣都有成績', `${L?.says?.length ?? 0} 句`);
  // 買法比較：含股息的指數抓不到只提醒；有的話，每種買法的數字都要合理
  const Bu = L?.buy || [], span = w => isNum(w.mid) && w.low <= w.mid && w.mid <= w.high && w.hurt <= 0 && w.hurt >= -100 && (w.top == null || pct(w.top)) && (w.beat == null || pct(w.beat)); hope(Bu.length === 3, '買法比較的三個市場都有', Bu.map(x => x.name).join('、')); must(Bu.every(x => x.n >= 24 && x.from < x.to && x.to <= M.asOf && x.once.length >= 4 && x.dca.length >= 6 && [...x.once, ...x.dca].every(span) && x.dca.find(w => w.id === 'lo').mid >= x.dca.find(w => w.id === 'hi').mid), '買法比較的數字合理', Bu.map(x => `${x.name} ${x.n} 次`).join('、'));
  // 總經風向：國際資料抓不到只提醒；有的話數字要合理。歷史大跌一定要有
  const X = read('macro'), mc = X?.items || []; hope(mc.length === 5, '總經風向五項都有資料', `${mc.length} 項`); must(X && mc.every(x => isNum(x.v) && [1, 0, -1].includes(x.s) && x.at <= new Date(now).toISOString().slice(0, 10)) && (!mc.length || X.score === mc.reduce((a, x) => a + x.s, 0)) && X.cases?.length === CASES.length, '總經風向的數字合理');
  const foreign = investmentErrors(mc, U.rows || [], read); must(!foreign.length, '美元、波動指數與美股報價正確', foreign.join('、'));
  must(X?.drops?.length >= 10 && X.drops.every(d => d.fall < -10 && d.fall > -90 && d.top[0] < d.low[0] && (!d.back || d.back[0] > d.low[0]) && (d.rule == null || d.rule > -90 && d.rule < 20)) && X.breaks?.n > X.breaks?.big, '歷史大跌的數字合理', `${X?.drops?.length ?? 0} 次`);
  // 排行的歷史成績：每個榜都有、樣本夠多、機率合理
  const rk = Object.entries(L?.ranks || {}); must(rk.length >= 8 && rk.every(([, r]) => ['d1', 'd5', 'd20'].every(k => r[k]?.length === 6 && pct(r[k][2]) && pct(r[k][3])) && r.n > 1000), '排行的歷史成績合理', `${rk.length} 個榜`);
  // ETF：分類認得、數字合理，而且和總表是同一批；槓桿和反向一律是高風險，不會叫人買
  const Q = read('etf'), inS = new Set(rows.filter(r => g(r, 'ind') === 'ETF').map(r => g(r, 'id'))), odd = (Q?.rows || []).filter(r => !Object.hasOwn(GROUPS, r.g) || r.dd > 0 || r.dd < -100 || r.r5 > 150 || r.r5 < -90 || r.yd > 60 || !inS.has(r.id)).map(r => r.id); must(Q?.asOf === M.asOf && Q.rows.length >= Math.min(200, inS.size * 0.8) && Q.groups.length >= 5 && !odd.length, 'ETF 專區的數字合理', `${Q?.rows?.length ?? 0} 檔${odd.length ? '，有問題：' + odd.slice(0, 5).join('、') : ''}`); hope(Q?.top?.length > 0, '有定期定額排行', `${Q?.top?.length ?? 0} 檔`);
  const soft = rows.filter(r => ['lev', 'inv'].includes(etfKind(g(r, 'id'))) && (g(r, 'risk') < 65 || !['avoid', null, undefined, ''].includes(g(r, 'act')))).map(r => g(r, 'id')); must(!soft.length, '槓桿和反向 ETF 都標成高風險', soft.slice(0, 5).join('、'));
  const activity = M?.activity ? read('activity') : null;
  const openBad = verifyOpen({ market: M, macro: X, activity, etfs: Q?.rows, ...collect(ids, U?.rows || []), now });
  must(!openBad.length, '公開資料來源、公司、籌碼、集保、ETF、美元營收與總經的日期和數值合理', openBad.length ? `${openBad.length} 項，${openBad.slice(0, 10).join('、')}` : '');
  // 新聞：連結安全、時間合理。抓不到只提醒，不擋發布
  const W = read('news'), wl = W ? [...Object.values(W.mk).flat()] : []; must(W && wl.every(r => r.length === 4 && safe(r[3]) && r[1]) && W.co.every(r => /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && r[3]), '新聞與公告的格式正確'); if (W) { hope(W.at && now - Date.parse(W.at) < 864e5, '新聞在一天內更新過', W.at || '還沒抓過'); hope(W.mk.tw.length >= 5, '有台股財經新聞', `台股 ${W.mk.tw.length}、國際 ${W.mk.intl.length}、證交所 ${W.mk.ex.length} 則`); hope(W.co.length > 0, '有公司公告', `${W.co.length} 則`); }
  // 避雷名單：種類認得、日期合理，而且和總表說的一樣。抓不到只提醒
  const Z = read('trap'), zb = (Z?.rows || []).filter(r => !r.l.length || r.l.some(x => !Object.hasOwn(TRAP, x.k) || !/^\d{4}-\d{2}-\d{2}$/.test(x.d) || x.d > new Date(now + 864e5).toISOString().slice(0, 10) && x.k !== 'biz' || !x.t)).map(r => r.id), zs = rows.filter(r => g(r, 'tr')).length; must(Z && !zb.length && zs <= Z.rows.length, '避雷名單的格式正確', zb.slice(0, 5).join('、')); hope(Z?.rows.length > 20, '有避雷名單', `${Z?.rows.length ?? 0} 家`);
  const big = ['market', 'stocks', 'themes', 'us', 'check', 'cal', 'lab', 'news', 'etf', 'macro', 'trap', ...(activity ? ['activity'] : [])].map(f => [f, statSync(`${dir}/${f}.json`).size]).filter(([, s]) => s > 2.5e6); must(!big.length, '檔案大小正常', big.map(([f, s]) => `${f} ${(s / 1e6).toFixed(1)}MB`).join('、'));
  for (const f of M.failures || []) add('warn', `${f.name} 這次沒有更新`, f.stale ? `沿用 ${f.stale.slice(0, 16)}` : '相關欄位會空白'); return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.env.OUT_DIR || 'web/data', r = verify(dir, { cache: process.env.CACHE_DIR || 'cache' }), bad = r.filter(x => x.lv === 'bad'), warn = r.filter(x => x.lv === 'warn'), mark = { ok: '✔', warn: '△', bad: '✘' };
  for (const x of r) console.log(`${mark[x.lv]} ${x.name}${x.note ? `：${x.note}` : ''}`); const sum = bad.length ? `不合格 ${bad.length} 項，這次不發布` : `資料檢查通過${warn.length ? `，另有 ${warn.length} 項提醒` : ''}`; console.log(`\n${sum}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${sum}\n\n${r.map(x => `- ${mark[x.lv]} ${x.name}${x.note ? `：${x.note}` : ''}`).join('\n')}\n`); if (bad.length) process.exit(1);
  // 結果也放進網站，使用者在「關於 → 資料」看得到這次檢查了幾項、哪些要留意、幾家公司還沒有簡介
  const S = JSON.parse(readFileSync(`${dir}/stocks.json`, 'utf8')), at = S.cols.indexOf('id'), kind = S.cols.indexOf('ind'), CO = JSON.parse(readFileSync(new URL('../web/know/one.json', import.meta.url), 'utf8')).rows, blank = S.rows.filter(x => x[kind] !== 'ETF' && !CO[x[at]]).length;
  writeFileSync(`${dir}/health.json`, JSON.stringify({ at: new Date().toISOString(), n: r.length, blank, warn: warn.map(x => [x.name, x.note || '']) }));
}
