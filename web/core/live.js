// 盤中即時行情的規則與連線流程（不碰畫面，Node 也能測試）。
// 使用者用自己的富果金鑰，由瀏覽器直接連到富果，本站不經手也不轉傳行情。
// 訊息格式與錯誤代碼依官方文件：https://developer.fugle.tw/docs/data/websocket-api/getting-started
export const WS = 'wss://api.fugle.tw/marketdata/v1.0/stock/streaming', LIMIT = 5;
export const SYM = { TWII: 'IX0001', TPEX: 'IX0043' };
export const keyOk = k => /^[\w+/=.-]{20,400}$/.test(k || '');

const num = v => (typeof v === 'number' || typeof v === 'string' && v.trim()) && Number.isFinite(+v) ? +v : null, pos = v => { const x = num(v); return x > 0 ? x : null; }, TW = 288e5;
// 時間可能是微秒、毫秒或秒，一律換成毫秒
export const when = t => { const x = pos(t); return x == null ? null : x > 1e14 ? x / 1e3 : x > 1e11 ? x : x * 1e3; };
export const clock = ms => new Date(ms + TW).toISOString().slice(11, 19), dayOf = ms => new Date(ms + TW).toISOString().slice(0, 10);

// 現在是不是交易時間：open 盤中、pre 開盤前試撮、shut 收盤或休市。off 是休市日清單
export function session(ms = Date.now(), off = []) {
  const d = new Date(ms + TW), w = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes(); if (w === 0 || w === 6 || off.includes(dayOf(ms))) return 'shut';
  return m >= 510 && m < 540 ? 'pre' : m >= 540 && m < 815 ? 'open' : 'shut';
}

// 一則報價（aggregates）→ 畫面用的格式；看不懂就回傳 null，寧可不顯示也不顯示錯的
export function quote(d) {
  if (!d || typeof d !== 'object' || !/^\w{2,12}$/.test(d.symbol || '')) return null;
  // closePrice 是最後成交價；lastPrice 可能是開盤前的試撮價，不能當成交價用。漲跌以今天的參考價計算，除權息當天才不會算錯
  const p = pos(d.closePrice) ?? pos(d.lastTrade?.price) ?? (d.isTrial ? null : pos(d.lastPrice)), trial = d.isTrial ? pos(d.lastTrial?.price) ?? pos(d.lastPrice) : null, ref = pos(d.referencePrice) ?? pos(d.previousClose), T = d.total || {}, avg = pos(d.avgPrice), v = pos(T.tradeVolume), val = pos(T.tradeValue);
  if (p == null && trial == null) return null;
  // 量的單位：金額 ÷ 均價 ÷ 量大約是 1000 就是「張」，大約是 1 就是「股」
  const lot = v && val && (avg ?? p) && val / (avg ?? p) / v < 30 ? 1 / 1000 : 1, side = a => (Array.isArray(a) ? a : []).slice(0, 5).map(x => [num(x?.price), (pos(x?.size) ?? 0) * lot]).filter(x => x[0] != null && x[0] >= 0);
  const at = when(d.lastUpdated) ?? when(d.lastTrade?.time) ?? when(T.time) ?? when(d.time);
  return { id: d.symbol, p, trial, ref, chg: p && ref ? (p / ref - 1) * 100 : null, o: pos(d.openPrice), h: pos(d.highPrice), l: pos(d.lowPrice), avg, vol: v == null ? null : v * lot, val, bids: side(d.bids), asks: side(d.asks), at, day: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : at ? dayOf(at) : null, up: d.isLimitUpPrice === true, dn: d.isLimitDownPrice === true, halt: d.tradingHalt?.isHalted === true };
}
// 指數（indices）
export const indexOf = d => { const p = pos(d?.index); return p == null ? null : { id: d.symbol, p, at: when(d.time) }; };

// 一分鐘 K 線 → [從零點算起第幾分鐘, 收, 均價, 量, 高, 低]。收到整天或單根都用同一個函式併進去
const minute = r => { const s = String(r?.date || ''), t = /T\d\d:\d\d/.test(s) ? Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + '+08:00') : when(r?.time); if (!Number.isFinite(t) || !t) return null; const c = clock(t); return +c.slice(0, 2) * 60 + +c.slice(3, 5); };
export function candles(list, d) {
  const M = new Map(list.map(x => [x[0], x])); for (const r of Array.isArray(d?.data) ? d.data : [d]) { const m = minute(r), c = pos(r?.close); if (m != null && c != null) M.set(m, [m, c, pos(r.average), pos(r.volume) ?? 0, pos(r.high) ?? c, pos(r.low) ?? c]); }
  return [...M.values()].sort((a, b) => a[0] - b[0]);
}

// 盤中要不要提醒：只看價位和漲跌幅；均線和爆量要等收盤才算得準。回傳要說的話
export function crossed(q, { stop = null, target = null, alarms = [], hit = () => false, say = () => '' } = {}) {
  if (!q?.p) return []; const r = { c: q.p, chg: q.chg }, out = []; if (stop && q.p <= stop) out.push(['stop', `已低於停損價 ${stop}`]); if (target && q.p >= target) out.push(['target', `已到目標價 ${target}`]);
  for (const a of alarms) if (['up', 'dn', 'pu', 'pd'].includes(a.op) && hit(a, r)) out.push([`${a.op}${a.p}`, `到了你設的提醒：${say(a)}`]); return out;
}

// 連線：驗證 → 訂閱 → 收資料；斷線會隔一段時間再連，連不上幾次就停，不會一直打擾對方伺服器
// state：off 沒連、link 連線中、on 已連線、retry 等待重連、bad 金鑰被拒、busy 金鑰正在別處連線、gone 放棄重連
export class Feed {
  constructor({ Socket, key, limit = LIMIT, say = () => {}, delays = [1e3, 2e3, 5e3, 1e4, 2e4, 3e4], quiet = 45e3 }) { Object.assign(this, { Socket, key, limit, say, delays, quiet, state: 'off', why: '', tries: 0, ws: null, wish: new Map(), sent: new Map() }); }
  set(state, why = '') { this.state = state; this.why = why; this.say(this); }
  open() {
    clearTimeout(this.again); if (this.ws) return; this.set('link'); let ws; try { ws = new this.Socket(WS); } catch (e) { return this.set('gone', String(e?.message || e)); } this.ws = ws; this.beat();
    ws.onopen = () => this.send({ event: 'auth', data: { apikey: this.key } });
    ws.onmessage = e => { if (this.ws !== ws) return; this.beat(); let m = null; try { m = JSON.parse(e.data); } catch { return; } this.take(m || {}); };
    ws.onclose = () => { if (this.ws === ws) this.lost(); }; ws.onerror = () => {};
  }
  close(state = 'off', why = '') { clearTimeout(this.again); clearTimeout(this.idle); const ws = this.ws; this.ws = null; this.sent.clear(); this.tries = 0; try { ws?.close(); } catch { /* 已經關了 */ } this.set(state, why); }
  // 伺服器每 30 秒會送一次心跳，太久沒聲音就當作斷線
  beat() { clearTimeout(this.idle); this.idle = setTimeout(() => { const ws = this.ws; this.lost(); try { ws?.close(); } catch { /* 已經關了 */ } }, this.quiet); }
  lost() { clearTimeout(this.idle); this.ws = null; this.sent.clear(); if (this.tries >= this.delays.length) return this.set('gone', '連了幾次都沒有成功'); const t = this.delays[this.tries++]; this.set('retry'); this.again = setTimeout(() => this.open(), t); }
  send(o) { try { this.ws?.send(JSON.stringify(o)); } catch { /* 正在關閉，onclose 會處理 */ } }
  take(m) {
    if (m.event === 'authenticated') { this.tries = 0; this.set('on'); this.sync(); }
    else if (m.event === 'error') {
      // 連線數滿了、金鑰無效、方案不支援：照原樣重試也沒有用，直接停下來。伺服器暫時異常會自己斷線，交給重連處理
      const t = String(m.data?.message ?? m.message ?? '').slice(0, 200); if (/number of connections/i.test(t)) this.close('busy'); else if (/does not support/i.test(t)) this.close('bad', '這個方案不包含台股即時行情'); else if (/credentials/i.test(t)) this.close('bad'); else if (/unavailable|internal server/i.test(t)) this.why = t; else if (this.state === 'link') this.close('bad', t); else { this.why = t; this.say(this); }
    }
    else if (m.event === 'subscribed') { for (const x of [].concat(m.data ?? m)) { const k = `${x?.channel}:${x?.symbol}`; if (x?.id && this.sent.has(k)) this.sent.set(k, x.id); } this.sync(); }
    else if (m.event === 'snapshot' || m.event === 'data') for (const f of this.wish.get(`${m.channel}:${m.data?.symbol}`) || []) f(m.data);
  }
  // 要某個頻道的某些代號；回傳取消函式。超過可訂閱的數量時，後面的先等
  want(channel, symbols, fn) { const K = [].concat(symbols).map(s => `${channel}:${s}`); for (const k of K) { if (!this.wish.has(k)) this.wish.set(k, new Set()); this.wish.get(k).add(fn); } this.sync(); let on = true; return () => { if (!on) return; on = false; for (const k of K) { const s = this.wish.get(k); s?.delete(fn); if (s && !s.size) this.wish.delete(k); } this.sync(); }; }
  // 讓伺服器上的訂閱和想要的一致。還沒收到編號的先不能取消，等編號到了會再跑一次
  sync() {
    if (this.state !== 'on') return; const drop = [...this.sent].filter(([k, id]) => id && !this.wish.has(k)); if (drop.length) { this.send({ event: 'unsubscribe', data: drop.length > 1 ? { ids: drop.map(x => x[1]) } : { id: drop[0][1] } }); for (const [k] of drop) this.sent.delete(k); }
    const add = {}; for (const k of this.wish.keys()) { if (this.sent.has(k) || this.sent.size >= this.limit) continue; this.sent.set(k, ''); const [c, s] = k.split(':'); (add[c] ??= []).push(s); }
    for (const [channel, s] of Object.entries(add)) this.send({ event: 'subscribe', data: s.length > 1 ? { channel, symbols: s } : { channel, symbol: s[0] } });
  }
}

// 名單比可以訂閱的數量多時，分批各要一次最新報價
export async function sweep(feed, symbols, fn, { size = LIMIT, wait = 4000, stop = () => false } = {}) {
  let n = 0; for (let i = 0; i < symbols.length && !stop() && feed.state === 'on'; i += size) { const part = symbols.slice(i, i + size), got = new Set(); await new Promise(done => { let off = null, over = false; const end = () => { if (over) return; over = true; clearTimeout(t); off?.(); done(); }, t = setTimeout(end, wait); off = feed.want('aggregates', part, d => { const q = quote(d); if (!q || over) return; fn(q); got.add(q.id); if (got.size >= part.length) end(); }); if (over) off(); }); n += got.size; } return n;
}
