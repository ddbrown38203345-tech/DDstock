// 用 FinMind 的免費次數，把法人、官方日 K、財報和融資的歷史一檔一檔補齊。
// 每一檔的每一項是一件工作，排成一條隊伍：重要的先做，次數用完就停，下次從還沒補的接著做。
import { addSp, climbs, holes, mergeRows, oddDiv, rebuild, still, suspect, trusted, unsplit } from './series.mjs';
import { pack, scaleOf, unpack } from '../web/core/kbars.js';

const HOUR = 36e5, MIN = 6e4;
export const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const isETF = id => /^00/.test(id), isCo = id => /^[1-9]\d{3}$/.test(id);
export const toB = k => { const u = unpack(k); return { bars: u.bars, adj: u.bars.map((r, i) => r[4] * u.factor[i]) }; };
export const toK = b => pack(b.bars, { adj: b.adj, lot: 1000, scale: scaleOf(b.bars) });
// 日 K 是不是已經換成官方逐日成交。早期的快取只記 fm，那時 ETF 只核對了配息，價格還沒換
export const official = (id, c) => !!(c?.off || c?.fm && !isETF(id));

// 第 1 版會把興櫃時期的收盤價雜訊當成股價調整，要重抓來源、整段重做的：掛牌前就有資料的，和還原係數往回變大的
export const VER = 2, redo = (id, c, b, listed) => !!(official(id, c) && !(c.v >= VER) && (listed[id] > b.bars[0][0] || climbs(b)));

// ── 免費次數的帳本 ──
// 記下最近一小時用了幾次。帳本存在快取裡，連續執行好幾次，加起來也不會超過上限。book：[[那一分鐘結束的時間, 次數], …]
export function makeMeter({ limit, book = [], clock = Date.now, onStop = () => {} }) {
  let log = book.filter(r => r[0] > clock() - HOUR), left = 0, refused = 0;
  const free = () => Math.max(0, limit - log.reduce((s, [t, n]) => t > clock() - HOUR ? s + n : s, 0)), refill = () => { log = log.filter(r => r[0] > clock() - HOUR); left = free(); };
  refill();
  return {
    get left() { return left; }, get book() { return log; }, refill,
    // 用一次。次數用完、被拒絕或對方出錯時回傳 undefined；被拒絕就全部停下來，避免被封鎖
    async call(fn) {
      if (left <= 0) return undefined; left--; const m = Math.ceil((clock() + 1) / MIN) * MIN; if (log.at(-1)?.[0] === m) log.at(-1)[1]++; else log.push([m, 1]);
      try { return await fn(); } catch (e) { if (/HTTP 40[123]|upper limit/.test(e.message)) { left = 0; refused = clock(); onStop(e.message); } return undefined; }
    },
    // 還要等多久（毫秒）才會空出 want 次。剛被拒絕過的，至少等 20 分鐘再試
    wait(want = 40) {
      const now = clock(); let used = limit - free(), at = now; for (const [t, n] of log) { if (limit - used >= Math.min(want, limit)) break; used -= n; at = Math.max(at, t + HOUR); }
      return Math.max(at - now, refused ? refused + 20 * MIN - now : 0, 0);
    },
    // 次數不夠時，等到恢復再繼續。要等到 end 之後的就不等，回傳 false
    async pause(end, sleep, log = () => {}) {
      const w = this.wait(); if (clock() + w >= end) return false;
      if (w) { log(`  等 ${Math.ceil(w / MIN)} 分鐘，免費次數恢復後再繼續`); await sleep(w + 1000); } refill(); return left > 0;
    },
  };
}

// ── 補資料 ──
// first：最優先的（使用者的自選和持股）；P：資料來源；read／write：快取；cal：交易日曆；last：最近一個交易日；listed：{ 代號: 掛牌日 }；splits：[[日期, 代號, 倍數], …]；exAll：{ 代號: [除權息預告] }
export function makeFill({ first = [], P, read, write, log, meter, cal, last, today, listed = {}, splits = [], exAll = {} }) {
  const lead = new Set(first), opened = new Set(cal), call = fn => meter.call(fn), COST = { bars: 3, fin: 2 }, NAME = { chips: '法人', bars: '官方日 K', fin: '財報', margin: '融資', mg: '當天融資' };
  const since = id => listed[id] ? plus(listed[id], 12) : '', recent = id => since(id) > plus(last, -400) ? since(id) : plus(last, -400); // 上市前五天沒有漲跌幅限制，不檢查

  // 要不要（再）核對日 K：還沒換成官方的；換了之後有幾天沒更新到、先用來源補的（gap）；除權息表當時對不上、過了一季的；核對之後又除權息過的
  const barsDue = (id, c) => {
    if (!c?.k) return false; if (!official(id, c)) return !(c.no > plus(today, -90));
    return !!c.gap || (exAll[id] || []).some(e => e.date <= last && e.date > (c.xq || '')) || !c.xr && !(c.xq > plus(today, -90));
  };
  // 來源最常出錯的先做：有異常跳動的、配息和還原價對不起來的、近三年有配股紀錄的
  const barsHot = (id, c) => { const b = toB(c.k); return !!(unsplit(b.bars, b.adj) || c.dv?.some(d => d[2] > 0 && d[0] > plus(today, -1100)) || oddDiv(b, c.dv).length || suspect(b, since(id))); };
  // 法人那天沒有買賣的，官方就沒有那一天的資料。問過兩次都沒有就不再問，等下一個交易日（小型股有一百多檔，每小時重問會把免費次數用掉）
  let upto = last; const chipDue = (c, ready) => { const e = c?.full ? c.inst?.at(-1)?.[0] : null; return !(c?.full && c.ask?.[0] === ready && c.ask[1] >= 2) && (!e || e < ready); };

  const job = {
    async chips(id) {
      const c = await read(`c/${id}`) || {}, e = c.full ? c.inst?.at(-1)?.[0] : null, r = await call(() => P.instStock(id, e ? plus(e, 1) : plus(last, -560))); if (!r) return false;
      const now = await read(`c/${id}`) || {}, inst = mergeRows(now.inst, r); await write(`c/${id}`, { ...now, inst, full: true, ask: inst.at(-1)?.[0] >= upto ? undefined : [upto, now.ask?.[0] === upto ? now.ask[1] + 1 : 1] }); return true;
    },
    // 官方逐日成交換掉來源的價格與成交量，除權息用官方參考價還原。src：重新抓的來源，要整段重做時才給
    async bars(id, src) {
      const c = await read(`k/${id}`); if (!c?.k) return true; const u = src || toB(c.k), cuts = src?.sp || c.sp, b = { bars: u.bars, adj: still(u.bars, u.adj) || u.adj }, from = b.bars[0][0], on = listed[id] || '', etf = isETF(id);
      const got = await call(() => P.priceStock(id, from)); if (!got) return false; const rows = got.filter(r => r[0] < cal[0] || opened.has(r[0])); if (rows.length < 2) { await write(`k/${id}`, { ...c, no: today, sus: etf ? undefined : suspect(b, recent(id)) }); return true; } // 官方沒有逐日成交的不動，異常也記下來，不用每次都查
      const ex = await call(() => P.exRef(id, from)); if (!ex) return false;
      // 除權息表大半對不上的（例如一時給了空的表）只換價格，配息照來源的，一季後再核對
      const known = splits.filter(s => s[1] === id).map(s => [s[0], s[2]]), refs = { ...Object.fromEntries(known), ...ex }, full = trusted(c.dv?.filter(d => d[0] >= on), ex, b.bars);
      // 分割與減資以官方清單為準，前後半個月內官方沒有的才用來源的；減過資的再查官方的恢復交易參考價
      let r = rebuild(b, rows, refs, full, addSp(known, cuts), on);
      if (!etf && (suspect(r, since(id)) || cuts?.some(s => s[1] > 1 && !known.some(o => o[0] === s[0])))) { const cut = await call(() => P.cutRef(id, from)); if (cut) r = rebuild(b, rows, { ...refs, ...cut }, full, addSp(addSp(known, Object.entries(cut)), cuts), on); }
      // fm、xq：官方價格與除權息核對到哪一天。剛除權息、官方結果還沒出來的，下次再核對一次。v：用哪一版的方法從來源換過來的
      const wait = (exAll[id] || []).find(e => e.date <= last && e.date > plus(last, -10) && !Object.keys(ex).some(d => Math.abs(Date.parse(d) - Date.parse(e.date)) <= 5 * 864e5));
      await write(`k/${id}`, { ...c, no: undefined, gap: undefined, ey: rows.at(-1)[0] >= c.ey ? undefined : c.ey /* 官方那天到了，就不是先補的 */, off: today, fm: last, v: src || !official(id, c) ? VER : c.v, xq: wait ? plus(wait.date, -1) : last, xr: full ? ex : undefined, sp: r.sp, sus: etf ? undefined : suspect(r, recent(id)), k: toK(r) }); return true;
    },
    // 月營收與季報歷史：每檔約一季補一次，中間靠每天的 OpenAPI 接續
    async fin(id) { const rev = await call(() => P.revHist(id, plus(last, -1900))), q = rev && await call(() => P.finHist(id, plus(last, -2000))); if (!q) return false; await write(`fin/${id}`, { at: today, rev, q }); return true; },
    async margin(id) { const r = await call(() => P.marginHist(id, plus(last, -560))); if (!r) return false; const c = await read(`c/${id}`) || {}; await write(`c/${id}`, { ...c, mg: mergeRows(r, c.mg || []), mgFull: true }); return true; },
    // 只補最近幾天的融資：證交所的檔案隔天清晨才換，當晚先問這裡。同一天的以這裡為準，隔天的官方檔案不會蓋掉
    async mg(id) { const at = (await read(`c/${id}`))?.mg?.at(-1)?.[0], r = await call(() => P.marginHist(id, at ? plus(at, 1) : plus(last, -14))); if (!r) return false; const c = await read(`c/${id}`) || {}; await write(`c/${id}`, { ...c, mg: mergeRows(c.mg || [], r) }); return true; },
  };

  // FinMind 的法人資料比收盤價晚出來：先問台積電出到哪一天，還沒出來就把次數留給別的歷史
  const ready = async () => { const d = (await call(() => P.instStock('2330', plus(last, -14))))?.at(-1)?.[0]; if (d && d < last) log(`  FinMind 的法人資料目前到 ${d}`); return upto = d || last; };
  // 排隊。top：重要的（追蹤名單，已照成交金額排好）；rest：其他
  const chips = async (list, upto) => { const need = []; for (const id of list) { const c = await read(`c/${id}`); if (chipDue(c, upto)) need.push(['chips', id, c?.full ? c.inst?.at(-1)?.[0] || '' : '']); } return need.sort((a, b) => lead.has(b[1]) - lead.has(a[1]) || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)).map(t => t.slice(0, 2)); };
  // 當天融資：已經公布（at 是那一天）、自己還沒有的才排。自選和持股先，其他照原本的順序
  const margins = async (list, at) => { if (at !== last) return []; const need = []; for (const id of list) if (!isETF(id)) { const m = (await read(`c/${id}`))?.mg?.at(-1)?.[0]; if (m && m < at) need.push(['mg', id]); } return need.sort((a, b) => lead.has(b[1]) - lead.has(a[1])); };
  const history = async (top, rest = []) => {
    const urgent = [], mine = [], hot = [], main = [], margin = [], odd = [], more = [], last3 = [];
    for (const [list, core] of [[top, true], [rest, false]]) for (const id of list) {
      const at = l => lead.has(id) ? mine : l, c = await read(`k/${id}`), due = barsDue(id, c), f = isCo(id) ? await read(`fin/${id}`) : null, fin = isCo(id) && !(f?.at > plus(today, -100));
      // 近一年有沒看過的異常、或最近兩個月中間漏了交易日（近 5 日漲跌會算錯），不管是不是追蹤名單，都最先修。那天之後已經問過官方的，代表那天真的沒有成交
      const b = c?.k && toB(c.k), bad = b && isCo(id) ? suspect(b, recent(id)) : null, gap = b && !(c.no > plus(today, -90)) && holes(b, cal, cal.at(-41) || cal[0]).some(d => d < b.bars.at(-1)[0] && !(c.off > d));
      if (bad && c.sus !== bad || gap) urgent.push(['bars', id]); else if (due) at(barsHot(id, c) ? core ? hot : odd : core ? main : more).push(['bars', id]);
      if (fin) at(core ? main : last3).push(['fin', id]); if (core && !isETF(id) && !(await read(`c/${id}`))?.mgFull) at(margin).push(['margin', id]);
    }
    return { urgent, top: [...mine, ...hot, ...main, ...margin], rest: [...odd, ...more, ...last3] };
  };
  // 照順序做，直到做完或次數剩 keep 次；做好的從隊伍拿掉。抓不到或處理失敗的跳過，不影響其他檔，下次排隊時還會在
  const run = async (tasks, keep = 0) => {
    const n = {}; let i = 0; for (; i < tasks.length; i++) { const [k, id] = tasks[i]; if (meter.left - keep < (COST[k] || 1)) break; let ok = false; try { ok = await job[k](id); } catch (e) { log(`  ${lead.has(id) ? '其中一檔' : id} 的${NAME[k]}處理失敗：${e.message}`); } if (ok) n[k] = (n[k] || 0) + 1; else if (meter.left <= 0) break; }
    tasks.splice(0, i); if (i) log(`  FinMind：${Object.entries(n).map(([k, v]) => `${NAME[k]} ${v} 檔`).join('、') || '這次沒有補到'}；還排 ${tasks.length} 件，次數剩 ${meter.left}`); return n;
  };
  return { job, ready, chips, margins, history, run, barsDue };
}
