// 共用：格式化、資料讀取、本機儲存、自選清單
export const VERSION = '1.19.0';
import { unpack, alignChip } from './core/kbars.js';
import { GUEST, LOCKED, SAMPLE, open } from './lock.js';
import { ID, listLimit, MAX_ALARMS } from './core/backup.js';
import * as A from './core/alarm.js';
import { syncable } from './core/merge.js';
import { writeBatch } from './core/sync.js';
import { SHARED, prefix } from './core/space.js';
import { fmURL, parseInstStock, parseMarginHist, parseRevHist, parseFinHist, withRev, parsePER, parseCash, parseStockpile, parseShorts } from './core/finmind.js';
import { parseStockNews } from './core/news.js';
import { revenueSeries } from './core/open.js';
import { CHIP } from './core/stock.js';
import { dayWord } from './core/dates.js';

export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 帳號的圓形頭貼：Google 的照片蓋在第一個字上面。照片讀不到（沒有網路）就拿掉，露出底下的字（app.js）
export const face = (text, photo = '', big = false) => `<span class="av${big ? ' big' : ''}">${esc([...text][0] || '我')}${photo ? `<img src="${esc(photo)}" alt="" referrerpolicy="no-referrer">` : ''}</span>`;
export const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// ── 數字格式 ──
// 四捨五入之後是零的，不寫成 -0
const zero = s => s.replace(/^-(?=[0.]+$)/, '');
export const n = (v, d = 0) => v == null || !Number.isFinite(+v) ? '—' : zero((+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const px = v => v == null ? '—' : n(v, v >= 1000 ? 0 : v >= 100 ? 1 : 2);
export const pc = (v, d = 1) => v == null || !Number.isFinite(+v) ? '—' : `${+(+v).toFixed(d) > 0 ? '+' : ''}${zero((+v).toFixed(d))}%`;
export const cls = v => v > 0 ? 'up' : v < 0 ? 'dn' : '';
export const delta = (v, d = 2) => v == null ? '—' : `<span class="num ${cls(v)}">${v > 0 ? '▲' : v < 0 ? '▼' : ''} ${Math.abs(v).toFixed(d)}%</span>`;
export const money = (v, d = 1) => v == null ? '—' : `<span class="num ${cls(v)}">${v > 0 ? '+' : ''}${n(v, d)}</span>`;
// 大數字縮寫：12,345 → 1.2 萬
export const short = v => { if (v == null || !Number.isFinite(v)) return '—'; const a = Math.abs(v); return a >= 1e8 ? n(v / 1e8, a >= 1e10 ? 0 : 1) + '億' : a >= 1e5 ? n(v / 1e4, a >= 1e6 ? 0 : 1) + '萬' : n(v, a >= 1000 ? 0 : a >= 100 ? 0 : a >= 10 ? 1 : 2); };
// 台灣日期：早上 8 點以前，世界時還是前一天
export const twDay = (t = Date.now()) => new Date(t + 288e5).toISOString().slice(0, 10), twTime = (t = Date.now()) => new Date(t + 288e5).toISOString().slice(11, 16);
export const md = d => dayWord(d, twDay());
// 資料那一天的說法：真的是今天才寫「今天」；週末、休市、還沒更新時寫日期，才不會把上一個交易日的數字當成今天的
export const onDay = d => d && d !== twDay() ? ` ${md(d)} ` : '今天';
// 燈號：給還沒買的人看的說法。已經買的在持股頁，只用「續抱、減碼、出場」
export const ACT = { buy: '可分批', hold: '等回檔', watch: '觀察', hot: '別追', avoid: '避開' };
export const ACT_TIP = { buy: '條件不錯，可以分批買', hold: '趨勢向上，但離月線有段距離：想買等回檔，已經持有的續抱', watch: '還看不出方向，或有條件沒通過，先觀察', hot: '漲太急，不要追；已經持有的用移動停利保護', avoid: '趨勢向下或風險高，先不要買' };
export const RANK = { buy: 5, hold: 4, hot: 3, watch: 2, avoid: 1 };
export const act = a => ACT[a] ? `<span class="tag ${a}" title="${ACT_TIP[a]}">${ACT[a]}</span>` : '';
// 籌碼一句話：近 5 天外資加投信買賣超占成交量的比例
export const chipWord = v => v == null || !CHIP[v] ? '' : `<span class="${v > 0 ? 'up' : v < 0 ? 'dn' : ''}" title="近 5 天外資加投信的買賣超占成交量">${CHIP[v]}</span>`;
// 台積電 ADR 有完整的個股頁，指數那一頁就不重複
export const ixHref = k => k === 'TSM' ? '#s-us-TSM' : `#i-${k}`;
// 代號可能來自使用者還原的備份，不合格式就不做成連結
export const go = id => !ID.test(id) ? '#home' : /^\d/.test(id) ? `#s-${id}` : `#s-us-${id}`;
export const fileOf = id => (/^\d/.test(id) ? '' : 'US_') + id;
const FLAGS = { stop: '停止交易', alter: '全額交割', punish: '處置', near: '快被處置', notice: '注意', tv: '節目推介', fresh: '剛掛牌' };
export const flags = w => (w || '').split(' ').filter(Boolean).map(k => `<span class="tag ${['near', 'notice', 'tv', 'fresh'].includes(k) ? 'warn' : 'bad'}">${FLAGS[k] || esc(k)}</span>`).join(' ');

// ── 資料讀取 ──
const memo = {};
// 快照版（npm run snapshot）把個股資料合併成少數幾包，頁面上的 dd-pack 記錄包數，例如 s:48,k:120
const PK = Object.fromEntries((document.querySelector('meta[name="dd-pack"]')?.content || '').split(',').filter(Boolean).map(x => x.split(':')).map(([k, v]) => [k, +v]));
export const PACK = Object.keys(PK).length > 0;
// 讀一個資料檔；上鎖的網站會先解密。沒有鑰匙的訪客，讀的是另外一份示意資料，沒有上鎖
export const pull = async (f, init) => { const r = await fetch(`${SAMPLE ? 'tour' : 'data'}/${f}.json`, init); if (!r.ok) throw new Error(`讀不到 ${f}（${r.status}）`); return LOCKED && !SAMPLE ? open(await r.arrayBuffer(), f) : r.json(); };
const get = f => memo[f] ??= pull(f).catch(e => { delete memo[f]; throw e; });
export const packOf = (id, k) => [...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % k;
// 總表的欄名只寫一次，讀進來再展開成物件
const widen = t => t.cols ? { asOf: t.asOf, rows: t.rows.map(r => Object.fromEntries(t.cols.map((c, i) => [c, r[i]]))) } : t;
// 長期不變的內容（公司簡介、名詞、題庫、歷史大跌）：一般的靜態檔，不加密，也不跟著每天更新
const kept = {}; export const know = name => kept[name] ??= fetch(`know/${name}.json`).then(r => { if (!r.ok) throw new Error(`讀不到 ${name}（${r.status}）`); return r.json(); }).catch(e => { delete kept[name]; throw e; });
export const load = name => memo['=' + name] ??= (async () => { const [d, id] = name.split('/'); if (id && PK[d]) { const p = (await get(`${d}-${packOf(id, PK[d])}`))[id]; if (!p) throw new Error(`讀不到 ${name}`); return p; } return widen(await get(name)); })().catch(e => { delete memo['=' + name]; throw e; });
// K 線：解壓縮成 { bars, factor, chip, big }
export const loadK = async id => { const r = await load('k/' + id), { k, id: _, name, index, us, theme, big, sp, day, ...chip } = r; r.u ??= unpack(k); return { ...r.u, chip, big: big || null, sp: sp || [], day: day || null, name }; };
export const all = async () => { const [a, b] = await Promise.all([load('stocks'), load('us').catch(() => ({ rows: [] }))]); const by = Object.fromEntries([...a.rows, ...b.rows].map(r => [r.id, r])); refit(by); await loadLines(by, a.asOf); return by; };

// ── 只存在這個瀏覽器的資料 ──
// 訪客的紀錄用另一個字首，而且只放在這個分頁（sessionStorage）：重新整理還在，關掉就清掉。示意資料的分割和股價是編的，混在一起會改掉真的停損價
// 瀏覽器不給存的時候（例如某些無痕模式），先放在記憶體，關掉頁面就沒了；KEPT 會是 false，頁面上方會提醒
const LS = (() => { try { const s = GUEST ? sessionStorage : localStorage; s.setItem('dd._', '1'); s.removeItem('dd._'); return s; } catch { return null; } })(), mem = new Map();
export const KEPT = !!LS; const heard = new Set();
// 每個 Gmail 各一份（core/space.js）。NS 在打開網頁時決定，之後不變：換帳號一定重新載入，畫面上才不會混到兩個人的紀錄
const shared = k => { try { return JSON.parse(LS ? LS.getItem('dd.' + k) : mem.get('dd.' + k)); } catch { return null; } }, spot = () => GUEST ? 'ddv.' : prefix(shared('space'), shared('owner')), NS = spot(), at = k => (!GUEST && SHARED.has(k) ? 'dd.' : NS) + k;
export const store = {
  get(k, d) { try { return JSON.parse(LS ? LS.getItem(at(k)) : mem.get(at(k))) ?? d; } catch { return d; } },
  // raw：只寫入，不算使用者的修改（同步寫回時用）
  raw(k, v) { try { const s = JSON.stringify(v); if (LS) LS.setItem(at(k), s); else mem.set(at(k), s); return true; } catch { return false; } },
  // set：內容真的有變才寫，並記下修改時間，登入時會自動同步
  set(k, v) { const before = this.get(k, null); if (JSON.stringify(v) === JSON.stringify(before)) return true; if (!this.raw(k, v)) return false; if (syncable(k)) { this.raw('tm', { ...this.get('tm', {}), [k]: Date.now() }); for (const f of heard) f(k, before, v); } return true; },
  // 連修改時間都寫入後才通知同步與推播，失敗復原時不送出中間的資料。
  restore(data) {
    const entries = Object.entries(data).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(this.get(k, null)));
    const changed = entries.map(([k]) => k).filter(syncable);
    if (changed.length) {
      const tm = { ...this.get('tm', {}) };
      for (const k of changed) tm[k] = Date.now();
      entries.push(['tm', tm]);
    }
    writeBatch(this, entries, '瀏覽器不允許儲存，還原沒有完成');
    for (const k of changed) for (const f of heard) f(k);
  },
  del(k) { if (LS) try { LS.removeItem(at(k)); } catch { /* 無法存取時略過 */ } else mem.delete(at(k)); },
  keys() { return (LS ? Object.keys(LS) : [...mem.keys()]).filter(k => k.startsWith(NS)).map(k => k.slice(NS.length)).filter(k => !SHARED.has(k)); },
  // 換了帳號，畫面上還是前一個人的紀錄：要重新載入
  moved: () => spot() !== NS,
  // 使用者改了什麼就通知（雲端同步、手機推播用）
  on(f) { heard.add(f); return () => heard.delete(f); },
};
export const settings = () => ({ color: 'tw', fm: true, mode: 'pro', theme: 'dark', size: 'm', ...store.get('set', {}), ...(SAMPLE && { fm: false } /* 真的查詢結果不和示意資料混在一起 */) });
// 顏色、深淺、字級、簡易或專業都是換 <html> 上的標記，規則在 look.js
// 使用者自己的金額：包這一層，選「遮起來」時會變成色塊
export const amt = h => `<span class="amt">${h}</span>`;
// 已經做過 esc 的句子：把「多少元」包起來，遮金額時才蓋得住。不可以用在有屬性的標籤裡
export const veil = t => t.replace(/\d[\d,]*(?:\.\d+)?(?=(?: ?萬)? ?元)/g, m => amt(m));
export const applySettings = () => self.ddLook?.(settings());

// 復原只能覆寫剛才那一步的結果。別的分頁或同步改過清單時，保留新內容並更新畫面。
const failed = '瀏覽器不允許儲存';

// 每次存的是整張圖。舊分頁即使只改顏色，也不能把另一頁剛換過價格的線寫回去。
export function saveInk(key, past, change) {
  const name = 'ink.' + key, before = past.now;
  if (JSON.stringify(store.get(name, [])) !== JSON.stringify(before)) return '畫線已有變動，請重新整理再設定';
  const step = change === 'undo' || change === 'redo', next = step ? past[change]() : change;
  if (!store.set(name, next)) {
    if (step && next !== before) past[change === 'undo' ? 'redo' : 'undo']();
    return failed;
  }
  if (!step) past.set(next);
  return '';
}

function undo(name, next, read, restore, refresh) {
  const expected = JSON.stringify(next);
  return ['復原', () => {
    const t = JSON.stringify(read()) !== expected ? `${name}已有變動，無法復原` : restore() ? '已復原' : failed;
    refresh?.(); toast(t);
  }];
}

// 自選分成幾個群組。舊版只有一個清單，第一次寫入才存成群組
const writeLists = v => { if (!store.set('wls', { cur: 0, g: v.g })) return false; store.raw('wcur', v.cur || 0); return true; };
export const lists = {
  all() { const v = store.get('wls', null), cur = store.get('wcur', 0); if (v?.g?.length) return { cur: v.g[cur] ? cur : 0, g: v.g }; const old = store.get('wl', []); return { cur: 0, g: [{ n: '我的自選', ids: Array.isArray(old) ? old : [] }] }; },
  // 正在看哪一組是這台自己的事，不同步。舊版已超限的清單也能原樣復原。
  save(v) { return !listLimit({ wls: v }, this.all()) && writeLists(v); },
  ids() { return [...new Set(this.all().g.flatMap(g => g.ids))]; },
  has(id) { return this.ids().includes(id); },
  commit(v, message, refresh) {
    const old = this.all(), why = listLimit({ wls: v }, old);
    if (why) return [why + '，請先整理自選'];
    if (!writeLists(v)) return [failed];
    return [message, undo('自選', v, () => this.all(), () => writeLists(old), refresh)];
  },
  // 把一串股票收成一個群組，已經有同名的就併進去
  group(name, ids) {
    const W = this.all(), n = name.slice(0, 12), g = W.g.find(x => x.n === n);
    if (g) g.ids = [...new Set([...g.ids, ...ids])]; else W.g.push({ n, ids: [...new Set(ids)] });
    return this.commit(W, `已加入自選群組「${n}」`);
  },
  // 星號顯示的是先前狀態，別頁加過的股票不能因為按「加入」反而被移除
  star(id, done, shown) {
    const W = this.all();
    const where = v => v.g.filter(g => g.ids.includes(id)).map(g => g.n), names = where(W), n = names.length;
    if (shown && (JSON.stringify(where(shown)) !== JSON.stringify(names) || !n && shown.g[shown.cur].n !== W.g[W.cur].n)) return ['自選已有變動，請重新確認'];
    if (n) for (const g of W.g) g.ids = g.ids.filter(x => x !== id);
    else W.g[W.cur].ids.push(id);
    return this.commit(W, !n ? `已加入自選「${W.g[W.cur].n}」` : n > 1 ? `已從 ${n} 個自選群組移除` : '已從自選移除', done);
  },
};
// 提醒：{ id, op, p, at }，種類見 core/alarm.js。資料一天更新幾次，所以是打開網頁時用收盤資料檢查
// 只替有畫線提醒的個股取 K 線。缺資料時不能拿上次的線價配今天的報價。
const lineQuotes = new Map();
async function loadLines(by, day) {
  // 其他頁面也會讀總表，不必為了看 ETF、帳本或選股先下載每一檔的歷史。
  const page = location.hash.slice(1).split('/')[0];
  if (page && page !== 'home' && page !== 'watch') return;
  const ids = new Set(alarms.all().filter(A.isLine).map(a => a.id));
  await Promise.all([...ids].filter(id => ID.test(id) && by[id]?.id === id).map(async id => {
    const line = await loadK(fileOf(id)).catch(() => null);
    lineQuotes.set(id, { line, asOf: by[id].asOf || day });
  }));
}
const withLine = (a, r) => A.isLine(a) && r && !r.line ? { ...r, ...lineQuotes.get(a.id) } : r;
function sameAlarm(a, b) {
  if (a.id !== b.id) return false;
  if (!A.isLine(a)) return a.op === b.op && a.p === b.p;
  const x = A.readLine(a), y = A.readLine(b);
  return x && y && x.key === y.key && x.edge === y.edge && x.unit === y.unit;
}
const sameVersion = (a, b) => a.id === b?.id && a.op === b.op && a.p === b.p && a.at === b.at && a.s === b.s;

export const ALARMS = MAX_ALARMS;
export const alarms = {
  all: () => store.get('al', []), others(a) { return this.all().filter(x => !sameAlarm(a, x)); },
  // 畫線的端點日期不是作圖日。舊線沒有分割基準，不能拿未換算的價位覆蓋原提醒。
  lineWarning(id, key, K, shape, candidate) {
    if (!key) return '';
    // 舊頁在新提醒建立後才選線，也可能完全沒有分割資料。先比同週期、同側的資料日。
    if (candidate && this.all().some(a => a.at > candidate.at && sameAlarm(a, candidate))) return '這頁的行情較舊，請重新整理。原提醒已保留';
    if (!K?.sp?.length) return '';
    const last = K.bars?.at(-1)?.[0];
    if (!last) return '缺少交易資料，暫時不能設定提醒';
    const changed = at => K.sp.some(([d, f]) => f > 0 && f !== 1 && d > at && d <= last);
    // 三個點都有基準的通道，另一側或另一個週期仍可新增提醒。
    const dated = shape?.a?.at && shape.b?.at && (shape.t !== 'c' || shape.e?.at);
    if (dated && !candidate) return '';
    if (this.all().some(a => a.id === id && A.readLine(a)?.key === key && changed(a.at) && (!dated || sameAlarm(a, candidate)))) return '分割或減資後，請重畫再設提醒。原提醒已保留';
    if (shape && !dated && changed('')) return '舊線缺少分割前後的價格基準，請重畫再設提醒';
    return '';
  },
  // 回傳空字串＝存好了，不然就是存不進去的原因
  add(a, K, shown) {
    const warning = this.lineWarning(a.id, A.readLine(a)?.key, K, shown?.shape, a);
    if (warning) return warning;
    // 選到線和按下提醒之間，另一頁可能已經改過同一條線或同一側的提醒。
    if (shown && A.isLine(a)) {
      const { shape, alerts } = shown, current = store.get('ink.' + fileOf(a.id), []).find(x => x.id === shape.id);
      if (current?.t !== shape.t || ['a', 'b', 'e'].some(k => current[k]?.d !== shape[k]?.d || current[k]?.p !== shape[k]?.p || current[k]?.at !== shape[k]?.at)) return '畫線已有變動，請重新整理再設定';
      const before = alerts.filter(x => sameAlarm(a, x)), now = this.all().filter(x => sameAlarm(a, x));
      if (before.length !== now.length || before.some(x => !now.some(y => sameVersion(x, y)))) return '提醒已有變動，請重新確認';
    }
    const s = twDay(), L = this.others(a);
    if (L.length >= ALARMS) return `提醒最多 ${ALARMS} 個，已經滿了。請先到「自選」刪掉用不到的`;
    return store.set('al', [...L, s > a.at ? { ...a, s } : a]) ? '' : failed;
  },
  // 找畫面當時顯示的提醒，不能用它原本的位置去刪另一筆
  del(shown, refresh) {
    const old = this.all(), i = old.findIndex(x => sameVersion(x, shown));
    if (i < 0) return ['提醒已有變動，請重新確認'];
    const next = old.filter((_, k) => k !== i);
    if (!store.set('al', next)) return [failed];
    return ['已刪除提醒', undo('提醒', next, () => this.all(), () => store.set('al', old), refresh)];
  },
  unlinked(id, before, after) {
    const kept = new Set(after.map(x => x.id)), removed = new Set(before.filter(x => !kept.has(x.id)).map(x => x.id));
    return this.all().filter(a => a.id === id && removed.has(A.readLine(a)?.key));
  },
  removeLines(shown) {
    const old = this.all(), next = old.filter(a => !shown.some(b => sameVersion(a, b)));
    if (old.length - next.length !== shown.length) return '提醒已有變動，請到自選重新確認';
    return store.set('al', next) ? '' : failed;
  },
  hit: (a, r) => A.hit(a, withLine(a, r)),
  say: (a, r) => A.say(a, r || lineQuotes.get(a.id)),
  now: A.now, gap: (a, r) => A.gap(a, withLine(a, r)), OPS: A.OPS };
// 分割或減資之前設的停損、目標與提醒價位，換算成現在的股數。by：{ 代號: { name, sp, c } }
export function refit(by) {
  const hit = new Set(), al = alarms.all().map(a => { const p = A.isPrice(a) ? A.refit(a.p, a.at, by[a.id]) : a.p; if (p === a.p) return a; hit.add(a.id); return { ...a, p, at: by[a.id].sp.at(-1)[0] }; }), memo = store.get('memo', {});
  for (const [id, m] of Object.entries(memo)) { const x = A.refitMemo(m, by[id]); if (x !== m) { hit.add(id); memo[id] = x; } }
  if (!hit.size) return; store.set('al', [...new Map(al.map(a => [`${a.id}|${a.op}|${a.p}`, a])).values()]); store.set('memo', memo); toast(`${[...hit].map(id => by[id].name || id).join('、')}分割或減資過，你設的停損和提醒價位已經換算好`);
}
// 從哪一份清單點進來的，讓個股頁可以切換上一檔、下一檔
export const trail = { set(ids) { try { sessionStorage.setItem('dd.trail', JSON.stringify(ids.slice(0, 300))); } catch { /* 無法存取時略過 */ } }, get() { try { return JSON.parse(sessionStorage.getItem('dd.trail')) || []; } catch { return []; } } };

// ── FinMind：追蹤名單以外的股票，由這個瀏覽器直接查（免費，每個網路位址每小時約 300 次）。結果留一天 ──
async function fm(dataset, id, from) { const r = await fetch(fmURL(dataset, { data_id: id, start_date: from }), { signal: AbortSignal.timeout(20000), credentials: 'omit', referrerPolicy: 'no-referrer' }), b = await r.json(); if (b.status !== 200 || !Array.isArray(b.data)) throw new Error(b.msg || `HTTP ${r.status}`); return b.data; }
const ago = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10);
async function day(kind, id, asOf, fn) {
  const key = `fm.${kind}.${id}`, c = store.get(key, null); if (c?.d === asOf) return c.v; if (!settings().fm || PACK) return null;
  const v = await fn(); const old = store.keys().filter(k => k.startsWith('fm.')); if (old.length > 40) for (const k of old.slice(0, 20)) store.del(k); store.set(key, { d: asOf, v }); return v;
}
// 個股新聞：FinMind 一次給一天，所以查最近四天要分四次。三小時內不重查；查不到就先用上次的
export const newsLive = async id => {
  const now = new Date(), d = now.toISOString().slice(0, 10), old = store.get(`fm.n.${id}`, null);
  try { return await day('n', id, `${d} ${Math.floor(now.getUTCHours() / 3)}`, async () => { const r = await Promise.all([0, 1, 2, 3].map(k => fm('TaiwanStockNews', id, ago(d, k)).catch(() => null))); if (r.every(x => !x)) throw new Error('查不到'); return parseStockNews(r.flatMap(x => x || [])).slice(0, 25); }); }
  catch (e) { if (Array.isArray(old?.v?.[0])) return old.v; throw e; }
};
export const chipLive = async (id, bars, asOf, sp) => { const r = await day('c', id, asOf, async () => { const from = ago(asOf, 560), [a, b] = await Promise.all([fm('TaiwanStockInstitutionalInvestorsBuySell', id, from), fm('TaiwanStockMarginPurchaseShortSale', id, from)]); return { inst: parseInstStock(a), mg: parseMarginHist(b) }; }); if (!r?.inst?.length) return null; const i = alignChip(bars, r.inst, true, 3, sp), m = alignChip(bars, r.mg, false, 2, sp), lots = (a, k = 1000) => a.map(v => v == null ? null : Math.round(v / k)); return { last: r.inst.at(-1)[0], ...(i ? { f: lots(i[0]), t: lots(i[1]), d: lots(i[2]) } : {}), ...(m ? { m: lots(m[0], 1), sh: lots(m[1], 1) } : {}) }; };
export const finLive = (id, asOf) => day('f', id, asOf, async () => { const [a, b] = await Promise.all([fm('TaiwanStockMonthRevenue', id, ago(asOf, 1900)), fm('TaiwanStockFinancialStatements', id, ago(asOf, 2000))]), yi = v => v == null ? null : Math.round(v / 1e6) / 100; const rev = parseRevHist(a); return { rev: revenueSeries(rev), fin: withRev(parseFinHist(b), rev).map(r => [r[0], ...r.slice(1, 5).map(yi), r[5]]) }; });
// 個股頁的深入檢查，打開分頁才查：十年的本益比與淨值比、五年多的現金流和存貨、一年多的借券賣出、當沖和外資持股
export const valueLive = (id, asOf) => day('v', id, asOf, async () => parsePER(await fm('TaiwanStockPER', id, ago(asOf, 3660))));
export const cashLive = (id, asOf) => day('q', id, asOf, async () => { const [a, b] = await Promise.all([fm('TaiwanStockCashFlowsStatement', id, `${asOf.slice(0, 4) - 5}-01-01`), fm('TaiwanStockBalanceSheet', id, ago(asOf, 620))]), yi = l => l.map(r => [r[0], ...r.slice(1).map(v => v == null ? null : Math.round(v / 1e6) / 100)]); return { cash: yi(parseCash(a)), pile: yi(parseStockpile(b)) }; });
export const shortLive = (id, asOf) => day('s', id, asOf, async () => { const l = await Promise.allSettled(['TaiwanDailyShortSaleBalances', 'TaiwanStockDayTrading', 'TaiwanStockShareholding'].map(k => fm(k, id, ago(asOf, 400)))); if (l.every(x => x.status === 'rejected')) throw l[0].reason; return parseShorts(...l.map(x => x.value)); });

// ── 小工具 ──
// undo：[按鈕文字, 函式]，剛剛那一步可以復原
let timer; export const hush = () => { $('#toast')?.remove(); clearTimeout(timer); };
export function toast(t, undo = null) { hush(); const e = document.createElement('div'); e.id = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = undo[0]; b.onclick = () => { hush(); undo[1](); }; e.append(b); } document.body.append(e); timer = setTimeout(() => e.remove(), undo ? 6000 : 3200); }
export async function copy(t, ok = '已複製') { try { await navigator.clipboard.writeText(t); toast(ok); } catch { toast('瀏覽器不允許複製，請長按文字自行選取'); } }
// 存成檔案。一般網頁直接下載；放在私人連結裡時，要用平台的下載功能，會先問要不要存。ok：成功時的提示。沒存成會回傳原因
const DENY = { declined: '沒有存檔', rate_limited: '存檔的次數太多，等一下再試', host_unavailable: '這個 App 裡不能存檔，請改用電腦或瀏覽器打開' }, NOSAVE = '這裡不能存檔';
async function viaClaude(C, filename, data) {
  let t; const D = await Promise.race([Promise.resolve(C.use('downloads')).catch(() => null), new Promise(r => { t = setTimeout(r, 4000, null); })]); clearTimeout(t); if (!D) return NOSAVE;
  try { await D.save({ filename, data }); return ''; } catch (e) { return DENY[e?.code] || NOSAVE; }
}
export async function saveFile(name, text, type, ok = '已下載') {
  let why = ''; if (globalThis.claude?.use) why = await viaClaude(globalThis.claude, name, text); else { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type })); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 9000); }
  toast(why || ok); return why;
}
export const press = (g, b) => $$('button', g).forEach(x => x.setAttribute('aria-pressed', x === b));
