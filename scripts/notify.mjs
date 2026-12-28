// 手機推播（選用）：資料更新並檢查合格後，把今日燈號、你的提醒和停損送到手機的 ntfy App。
// 在自己網站的「設定」打開就好，不用另外設定密鑰：主題名稱和設定的加密，都用 SITE_PASSWORD 算出來。
// 執行紀錄和快取別人都可能看得到，所以只印則數，不印主題、股票和價位；快取裡的設定是加密的，送過哪些提醒只留認不出來的編號。
// 用法：node scripts/notify.mjs --pull   取回手機送來的設定（每次執行一開始）
//       node scripts/notify.mjs          更新完成後送出推播
//       node scripts/notify.mjs --live   盤中檢查停損和到價（watch.yml）
//       node scripts/notify.mjs --try    試試看抓不抓得到盤中報價，不送推播
//       node scripts/notify.mjs --fail   更新失敗時通知
// 登入 Google 的人，設定在他自己的雲端（Firestore 的 push），每個 Gmail 一份；讀得到要先設 FIREBASE_KEY。通知都送到同一個主題，前面寫是哪個帳號
// 舊的做法仍然可以用：GitHub Secrets 的 NTFY_TOPIC（主題名稱）和 DD_ALERTS（提醒內容）
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dayNo, dayStr } from '../web/core/kbars.js';
import { hit, say as describe, now, refit, isPrice, isLine, linePrice, touched } from '../web/core/alarm.js';
import { clock, dayOf, keyOk } from '../web/core/live.js';
import { quotes } from '../lib/quotes.mjs';
import { box, pack, readBox, tidy, topicOf, unpack } from '../web/core/push.js';
import { fromB64, keyOf, ownSalt, seal, toB64, unseal, weak } from '../web/core/lock.js';
import { firebase, readKey } from '../lib/firebase.mjs';
import { saltOf } from './lock.mjs';
import { TRIES } from './care.mjs';

const n = (v, d = 0) => (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
// 讀懂使用者貼進來的提醒；格式不對的略過
export function parseAlerts(text) { try { const o = tidy(JSON.parse(text || '{}')); return { al: o.al, st: o.st, bad: false }; } catch { return { al: [], st: [], bad: true }; } }

// 盤中只讀快取。對每檔都留壓縮後的交易日和還原係數，不留哪些股票有人設了線。
// 日期格式和 kbars.js 的 pack 相同，不需要把成交價與成交量再存一份。
export function lineCalendar(source) {
  const { k, sp } = source || {};
  if (!k?.d0 || typeof k.g !== 'string') return null;
  return { d0: k.d0, g: k.g, a: k.a || [], sp: sp || [] };
}
export function lineSeries(cal) {
  if (!cal?.d0) return cal?.bars ? cal : null;
  const bars = [], factor = [];
  let d = dayNo(cal.d0), j = 0, f = 1;
  for (let i = 0; i <= cal.g.length; i++) {
    if (i) d += cal.g.charCodeAt(i - 1) - 48;
    if (cal.a[j]?.[0] === i) f = cal.a[j++][1];
    bars.push([dayStr(d)]); factor.push(f);
  }
  return { bars, factor, sp: cal.sp };
}

// 判斷時借用既有「到價」的一次性提醒。價位每天會變，去重和顯示仍用原來的線。
function atClose(a, row) {
  if (!isLine(a)) return a;
  if (!Number.isFinite(row?.c) || row.c <= 0) return null;
  const p = linePrice(a, row);
  return p == null ? null : { ...a, op: a.op === 'lineDn' ? 'dn' : 'up', p, rule: a, row };
}
const say = a => describe(a.rule || a, a.row);
const tag = a => { const { id, op, p } = a.rule || a; return `${id}|${op}|${p}`; };

const some = (l, f) => l.slice(0, 12).map(f).join('\n') + (l.length > 12 ? `\n還有 ${l.length - 12} 個，請打開網頁看` : ''), px = v => (+v).toLocaleString('en-US', { maximumFractionDigits: 2 });
// 存進快取的編號：主題名稱只有自己知道，別人看到編號也推不回是哪一檔
export const marker = topic => s => createHash('sha256').update(`${topic}|${s}`).digest('hex').slice(0, 16);

// 收盤後要送什麼。sent：上次送過的紀錄 { day, on: [還在發生的價位提醒], did: { 編號: 說過的是哪一天的報價 } }；live：盤中送過的 { day, k: [] }，同一天不再送一次
// todo：web/know/todo.json，不會自動更新的內容。到期的每個月提醒一次
export function decide({ market: m, rows, al = [], st = [], sent = {}, live = {}, mark = s => s, todo = [], upkeep }) {
  // 當天的報告說「要看」就提醒，說「正常」就不吵。查不到的項目，和報告沒產生、不是當天的時候，照原本的日期提醒，不能當成正常
  if (upkeep?.asOf === m.asOf && Array.isArray(upkeep.rows)) {
    const state = Object.fromEntries(upkeep.rows.map(x => [x.k, x.state]));
    todo = todo.filter(x => state[x.k] !== '正常').map(x => state[x.k] === '要看' ? { ...x, next: m.asOf.slice(0, 7) } : x);
  }
  // 設定之後才分割或減資的，價位先換算成現在的股數
  const by = Object.fromEntries(rows.map(r => [r.id, r])), fit = x => ({ ...x, p: refit(x.p, x.at, by[x.id]) }); al = al.map(a => isPrice(a) ? fit(a) : atClose(a, by[a.id])).filter(Boolean); st = st.map(fit); const L = m.light, out = [], fresh = sent.day !== m.asOf, key = a => mark(tag(a)), on = al.filter(a => hit(a, by[a.id])), told = live.day === m.asOf ? live.k || [] : [];
  if (fresh) { const risks = m.signals.filter(s => s.side === 'risk' && s.on); out.push({ pri: L.since === 1 || L.level === 0 && L.since <= 1 ? 4 : 3, text: `${L.since === 1 ? '燈號改變，現在是' : ''}${L.name}（${n(L.score)} 分）：股票最多放資金的 ${L.max}%\n${md(m.asOf)} 加權 ${n(m.index.close, 2)}（${m.index.chg > 0 ? '+' : ''}${n(m.index.chg, 2)}%）\n${risks.length ? `亮了 ${risks.length} 個下跌徵兆：${risks.slice(0, 5).map(s => s.name).join('、')}` : '沒有下跌徵兆'}` }); }
  // 價位與均線：剛發生才送；漲跌幅和爆量：每天算一次；停損：還沒處理就每天提醒。
  // 「每天」看那一檔自己的報價日：美股隔天早上才收盤，上櫃也可能晚一點公布，不能因為大盤今天送過就不說；報價沒更新的不重複說
  const priceDay = id => by[id]?.asOf || m.asOf, stKey = s => mark(`${s.id}|st|${s.p}`), due1 = (k, id) => !((sent.did ? sent.did[k] : sent.day) >= priceDay(id));
  const once = a => ['up', 'dn', 'ma'].includes(a.op), hits = on.filter(a => !told.includes(key(a)) && (once(a) ? !(sent.on || []).includes(key(a)) : due1(key(a), a.id))); if (hits.length) out.push({ pri: 4, text: `你的提醒\n${some(hits, a => `${by[a.id].name}：${now(a, by[a.id])}，達到「${say(a)}」`)}` });
  const low = st.filter(s => by[s.id]?.c != null && by[s.id].c <= s.p), cut = low.filter(s => due1(stKey(s), s.id)); if (cut.length) out.push({ pri: 5, text: `跌破停損，下次開盤就照計畫賣出\n${some(cut, s => `${by[s.id].name}：收盤 ${px(by[s.id].c)}，你設的停損是 ${px(s.p)}`)}` });
  const due = sent.day && sent.day.slice(0, 7) !== m.asOf.slice(0, 7) ? todo.filter(x => x.next <= m.asOf.slice(0, 7)) : []; if (due.length) out.push({ pri: 2, text: `這幾項不會自動更新，該請人或 AI 看一下了\n${due.map(x => x.t).join('\n')}\n打開網站的「關於 → 資料」，按「複製給 AI 的指令」就好。沒處理也不影響每天的股價。` });
  // 來源沿用舊資料與整次更新失敗不同。用產製時間區分同一交易日的幾次更新，重跑同版不重複計數。
  const issues = {}, batch = m.generatedAt || m.asOf, dates = new Set(); let warn = 0;
  for (const { name, stale } of m.failures || []) {
    if (!name || name === 'finmind') continue; // 免費額度是預期行為，沒取得的表各自計算
    const id = mark('source|' + name);
    if (issues[id]) continue;
    const was = sent.issues?.[id];
    if (was?.batch === batch) { issues[id] = was; continue; }
    const n = (was?.n || 0) + 1;
    issues[id] = { batch, n };
    if (n !== 3) continue;
    warn++;
    if (Number.isFinite(Date.parse(stale))) dates.add(dayOf(Date.parse(stale)));
  }
  if (warn) out.push({ pri: 2, text: `有 ${warn} 項資料連續 3 次沒更新。${dates.size ? '沿用的資料取得日（台北）為 ' + [...dates].sort().slice(0, 3).join('、') + (dates.size > 3 ? ' 等。' : '。') : ''}沒有舊資料的欄位會留白，請看「關於 → 資料」。` });
  return { out, sent: { day: m.asOf, ...(Object.keys(issues).length ? { issues } : {}), on: on.filter(once).map(key), did: Object.fromEntries([...on.filter(a => !once(a)).map(a => [key(a), priceDay(a.id)]), ...low.map(s => [stKey(s), priceDay(s.id)])]) } };
}

// 好幾個帳號一起：燈號和提醒維護的只說一次，提醒和停損各說各的，前面寫是哪個帳號。編號加上帳號，兩個人設同一個價位也不會漏
export const own = (mark, id) => id ? s => mark(`${id}|${s}`) : mark;
const named = (who, l) => who ? l.map(x => ({ ...x, text: `【${who}】${x.text}` })) : l;
export function decideAll(o, people) {
  let first = null; const on = [], did = {}, out = [];
  for (const p of people) { const r = decide({ ...o, al: p.al, st: p.st, mark: own(o.mark || (s => s), p.id), ...(first && { sent: { did: {}, ...o.sent, day: o.market.asOf }, todo: [], market: { ...o.market, failures: [] } }) }), mine = first ? r.out : r.out.filter(x => /^(你的提醒|跌破停損)/.test(x.text)); out.push(...(first ? [] : r.out.filter(x => !mine.includes(x))), ...named(p.who, mine)); first ??= r.sent; on.push(...r.sent.on); Object.assign(did, r.sent.did); }
  return { out, sent: { ...first, on, did } };
}
export function watchAll(o, people) { let live = o.live; const out = []; for (const p of people) { const r = watch({ ...o, live, al: p.al, st: p.st, mark: own(o.mark || (s => s), p.id) }); live = r.live; out.push(...named(p.who, r.out)); } return { out, live }; }
// 雲端裡每個帳號的設定。關掉的、壞掉的略過。fresh：這次才收到的
// url：設定是從哪個網址送出來的，按通知就回到那裡
export async function cloudPush(F) { return (await F.list('push')).map(d => { let o = null, url = ''; try { const x = JSON.parse(d.d); o = tidy(x); if (/^https:\/\/[\w.-]+\/[\w/-]*$/.test(x.url)) url = x.url; } catch { return null; } return { id: d.id, url, who: String(d.n || '').replace(/[\n\r【】]/g, '').slice(0, 12), ...o, u: +d.u || 0, ack: +d.ack || 0 }; }).filter(Boolean); }

// 在盤中看盤貼過的富果金鑰（上了鎖，放在自己的雲端）：檢查停損就用即時價，不會慢 20 分鐘。沒有、打不開都回傳空字串，改用 Yahoo
export async function sharedKey(F, pass, repo, rounds) { if (!F) return ''; try { const r = await F.get('site/fg'), k = r?.d ? JSON.parse(await unseal(await keyOf(pass, saltOf(repo || undefined), rounds), fromB64(r.d), 'fg')) : ''; return keyOk(k) ? k : ''; } catch { return ''; } }

// 盤中要送什麼。q：報價；rows：上次更新時存的對照表 { 代號: [名稱, 是不是上櫃, 收盤, 分割紀錄, 下次除權息] }。
// 停損碰到就說，一天一次；到價只在剛碰到時說，昨天收盤就已經到的不算
export function watch({ q, rows = {}, lines = {}, al = [], st = [], sent = {}, live = {}, day, mark = s => s }) {
  const k = live.day === day ? [...live.k || []] : [], was = new Set([...k, ...(sent.on || [])]), name = id => rows[id]?.[0] || id, ex = id => rows[id]?.[4]?.[0] === day ? rows[id][4] : null, fit = x => isLine(x) || ['pu', 'pd'].includes(x.op) ? x : { ...x, p: refit(x.p, x.at, { c: rows[x.id]?.[2], sp: rows[x.id]?.[3] }, day) };
  // 一天最多漲跌一成，和昨天差到三成就是分割或減資：停損還是舊股數的價位，等收盤更新後換算，現在不判斷
  const odd = Object.keys(q).filter(id => rows[id]?.[2] > 0 && Math.abs(Math.log(q[id].c / rows[id][2])) > 0.26);
  // 除權息當天，漲跌幅要用除權息後的參考價算（富果給的已經是參考價）
  const Q = Object.fromEntries(Object.entries(q).filter(([id]) => !odd.includes(id)).map(([id, x]) => { const e = ex(id); return [id, e && x.late && x.pv ? { ...x, pv: (x.pv - (e[1] || 0)) / (1 + (e[2] > 5 ? e[2] / 1000 : e[2] || 0)) } : x]; }));
  // 除息當天，新一根 K 棒還沒發布。富果用正式參考價，延遲報價只算已知的現金股利。
  // 股票股利欄只有「有或無」，不能把 1 當成配 1 股。缺參考價時等收盤後再判斷。
  const tracked = new Set(al.filter(isLine).map(a => a.id));
  for (const [id, x] of Object.entries(Q)) {
    if (!tracked.has(id)) continue;
    const line = lineSeries(lines[id]);
    if (!line) continue;
    const e = ex(id), prev = rows[id]?.[2];
    let ratio = 1;
    if (e && day > line.bars.at(-1)[0]) {
      if (!(prev > 0)) ratio = 0;
      else if (!x.late && x.pv > 0) ratio = x.pv / prev;
      else ratio = !e[2] && e[1] > 0 ? (prev - e[1]) / prev : 0;
    }
    Q[id] = { ...x, asOf: day, live: true, line, ratio };
  }

  const pick = (l, op) => l.map(x => ({ ...fit(x), op: op || x.op })).map(a => ({ ...a, row: Q[a.id], v: touched(a, Q[a.id], day), t: mark(op ? `${a.id}|st|${a.p}` : tag(a)) })).filter(a => a.v != null && !was.has(a.t) && k.push(a.t));
  const at = a => `${name(a.id)}：${a.v === Q[a.id].c ? '' : `${['up', 'pu', 'lineUp'].includes(a.op) ? '最高' : '最低'} ${px(a.v)}，`}現在 ${px(Q[a.id].c)}`, tail = a => ex(a.id) && ['dn', 'pd'].includes(a.op) ? '（今天除權息，股價本來就會往下調）' : '', T = Math.max(0, ...Object.values(q).map(x => x.at || 0)), late = Object.values(q).some(x => x.late), foot = `\n${T ? `${clock(T).slice(0, 5)} 的報價${late ? '，慢約 20 分鐘' : ''}。` : ''}下單前先看券商的即時價`;
  const cut = pick(st, 'dn'), hits = pick(al), wait = odd.filter(id => !was.has(mark(`${id}|odd|${day}`)) && k.push(mark(`${id}|odd|${day}`))), out = [];
  if (cut.length) out.push({ pri: 5, text: `盤中碰到停損，照計畫賣出\n${some(cut, a => `${at(a)}，你設的停損是 ${px(a.p)}${tail(a)}`)}${foot}` });
  if (hits.length) out.push({ pri: 4, text: `盤中到價\n${some(hits, a => `${at(a)}，達到「${say(a)}」${tail(a)}`)}${foot}` });
  if (wait.length) out.push({ pri: 3, text: `${wait.map(name).join('、')}今天的價格和昨天差很多，可能是分割或減資。停損和提醒先不判斷，等收盤更新後會自動換算。` });
  return { out, live: { day, k } };
}

// 更新失敗：第一遍先說會自己再試，中間不吵，試完還是不行才請人看。程式或密碼的問題再試也沒用，直接說（care.yml）
export const failText = (n, stuck) => { const a = '資料更新失敗，網站維持前一次的內容。'; return stuck || n >= TRIES ? `${stuck ? '' : `試了 ${n} 遍，`}${a}請到 GitHub 的 Actions 看原因，或把畫面截圖給 Claude。` : n === 1 ? `${a}大約 10 分鐘後會自己再試，先不用處理。` : ''; };
export async function send(list, { topic, base = 'https://ntfy.sh', click = '', get = fetch }) {
  let ok = 0; for (const x of list) { const r = await get(`${base}/${topic}`, { method: 'POST', body: x.text, headers: { 'X-Title': 'DDstock', 'X-Priority': String(x.pri), ...(click ? { 'X-Click': click } : {}) }, signal: AbortSignal.timeout(20000) }); if (r.ok) ok++; else throw new Error(`ntfy 回應 ${r.status}`); } return ok;
}
// 去信箱看有沒有新的設定。old：快取裡那一份（加密的文字）。回傳 { text 要存的, data 內容, fresh 是不是新的, hello 是不是剛打開 }
export async function pull({ key, topic, base = 'https://ntfy.sh', old = '', ack = true, get = fetch }) {
  const o = old ? await unpack(key, old) : null, was = o ? tidy(o) : null, r = await get(`${base}/${box(topic)}/json?poll=1&since=12h`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`ntfy 回應 ${r.status}`);
  const { cfg } = await readBox(key, await r.text()); if (!cfg || was && cfg.u <= was.u) return { text: was ? old : '', data: was, fresh: false, hello: false };
  // 回條：手機上的「設定」就看得到 GitHub 收到了
  if (ack) await get(`${base}/${box(topic)}`, { method: 'POST', body: await pack(key, { ack: cfg.u, at: Date.now() }), headers: { 'X-Priority': '1' }, signal: AbortSignal.timeout(20000) });
  return { text: cfg.text, data: cfg.data, fresh: true, hello: cfg.data.on && !was?.on };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env, has = a => process.argv.includes(a), base = env.NTFY_URL || 'https://ntfy.sh', data = env.OUT_DIR || 'web/data', cache = env.CACHE_DIR || 'cache', read = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } }, save = (f, o) => { mkdirSync(cache, { recursive: true }); writeFileSync(`${cache}/${f}.json`, JSON.stringify(o)); }, tell = s => { if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${s}\n`); }, FILE = `${cache}/push.json`, repo = env.GITHUB_REPOSITORY || '';
  // 各帳號的設定。這次讀不到就用上次存的（加密後放在快取），不能因為雲端一時連不上就漏掉停損
  const NEAR = `${cache}/people.json`, people = async key => { const old = async () => { try { return JSON.parse(await unseal(key, fromB64(read(NEAR, {}).t || ''), 'people')); } catch { return []; } }; let F; try { const acc = readKey(env.FIREBASE_KEY); if (!acc || !key) return { F: null, all: [] }; F = firebase(acc); const all = await cloudPush(F); return { F, all }; } catch (e) { console.log(`::warning::讀不到雲端的手機通知設定，先用上次的：${e.message}`); return { F: null, all: key ? await old() : [] }; } };
  const back = l => env.SITE_URL || l.filter(p => p.url).sort((a, b) => b.u - a.u)[0]?.url || click, click = env.SITE_URL || (repo.includes('/') ? `https://${repo.split('/')[0].toLowerCase()}.github.io/${repo.split('/')[1]}/` : ''), pass = env.SITE_PASSWORD || '';
  try {
    let topic = env.NTFY_TOPIC || '', key = null, cfg = null; if (topic && !/^[\w-]{10,64}$/.test(topic)) { console.log('::warning::NTFY_TOPIC 要用 10 到 64 個英文、數字、底線或減號，而且別人猜不到'); topic = ''; }
    if (pass && !weak(pass)) { key = await keyOf(pass, await ownSalt(saltOf(repo || undefined))); const o = await unpack(key, read(FILE, {}).t || ''); cfg = o ? tidy(o) : null; }
    if (has('--try')) { const q = await quotes(['2330', '0050', '6488'], { otc: { 6488: true }, day: env.TRY_DAY || dayOf(Date.now()), key: env.FUGLE_KEY }); console.log(`抓到 ${Object.keys(q).length} 檔今天的盤中報價${Object.keys(q).length ? '' : '（還沒開盤或今天休市）'}`); }
    else if (has('--pull')) {
      if (!key) console.log('沒有設定 SITE_PASSWORD，略過手機推播的設定'); else {
        const own = await topicOf(key), r = await pull({ key, topic: own, base, old: read(FILE, {}).t || '' }); cfg = r.data;
        if (r.fresh) { save('push', { t: r.text }); tell('changed=true'); }
        if (r.hello) await send([{ pri: 3, text: '推播接好了。之後每次資料更新，會送今天的燈號、你的提醒和跌破停損的持股；開盤日盤中也會定時檢查停損和到價。改了提醒或停損，會自動跟上。' }], { topic: own, base, click });
        const { F, all } = await people(key); if (F) {
          save('people', { t: toB64(await seal(key, JSON.stringify(all), 'people')) });
          for (const p of all.filter(x => x.u > x.ack)) { if (p.on && !p.ack) await send([{ pri: 3, text: `${p.who ? `【${p.who}】` : ''}推播接好了。之後每次資料更新，會送今天的燈號、你的提醒和跌破停損的持股；開盤日盤中也會定時檢查停損和到價。改了提醒或停損，會自動跟上。` }], { topic: own, base, click: back([p]) }); await F.patch(`push/${p.id}`, { ack: p.u, got: Date.now() }); }
        }
        const live = all.filter(p => p.on); if (all.length) console.log(`登入的帳號有 ${live.length} 個打開手機推播`);
        // 自選和持股給補歷史的程式優先補。這份沒有加密，所以放在快取以外的地方，執行完就不見了
        if (env.FIRST_FILE) writeFileSync(env.FIRST_FILE, JSON.stringify([...new Set([...(cfg?.on ? cfg.w : []), ...live.flatMap(p => p.w)])])); console.log(r.fresh ? '收到新的推播設定' : cfg?.on ? '推播設定沒有改變' : '沒有打開手機推播');
      }
    } else {
      // 盤中：先看手機有沒有剛改過設定。這裡只讀不存，也不回條，留給下一次更新處理；連不上就用上次的
      if (has('--live') && key) cfg = (await pull({ key, topic: await topicOf(key), base, old: read(FILE, {}).t || '', ack: false }).catch(() => ({ data: cfg }))).data;
      const { F, all: everyone } = has('--fail') && read(NEAR, null) === null ? { F: null, all: [] } : await people(key), crowd = everyone.filter(p => p.on);
      if (!topic && (cfg?.on || crowd.length)) topic = await topicOf(key); const a = parseAlerts(env.DD_ALERTS), mix = { al: [...(cfg?.al || []), ...a.al], st: [...(cfg?.st || []), ...a.st], sent: read(`${cache}/notify.json`, {}), live: read(`${cache}/live.json`, {}), mark: marker(topic) }; if (a.bad) console.log('::warning::DD_ALERTS 的內容不完整，請重新貼一次');
      // 沒登入的那一份，加上每個登入的帳號
      const team = [{ id: '', who: '', al: mix.al, st: mix.st }, ...crowd], AL = team.flatMap(p => p.al), ST = team.flatMap(p => p.st);
      // 盤中檢查用的對照表：名稱、市場、收盤、分割、除權息。還沒打開推播也先存，打開的當天就用得到
      const S = !has('--live') && !has('--fail') && read(`${data}/stocks.json`), rows = S ? [...S.rows.map(r => Object.fromEntries(S.cols.map((c, i) => [c, r[i]]))), ...read(`${data}/us.json`, { rows: [] }).rows] : [];
      if (S) {
        const lines = {}, wanted = new Set(AL.filter(isLine).map(a => a.id));
        for (const r of rows) {
          const tw = /^\d/.test(r.id);
          if (!tw && !wanted.has(r.id)) continue;
          const cal = lineCalendar(read(`${data}/k/${tw ? '' : 'US_'}${r.id}.json`, {}));
          if (!cal) continue;
          if (tw) lines[r.id] = cal;
          if (wanted.has(r.id)) { r.line = lineSeries(cal); r.asOf ||= S.asOf; }
        }
        save('px', { day: S.asOf, lines, rows: Object.fromEntries(rows.filter(r => /^\d/.test(r.id)).map(r => [r.id, [r.name, r.mk === '上櫃' ? 1 : 0, r.c, r.sp || null, r.ex || null]])) });
      }
      if (!topic) console.log('沒有打開手機推播');
      else if (has('--fail')) { const text = failText(+env.TRY || 1, env.STUCK === 'true'); if (text) await send([{ pri: 4, text }], { topic, base, click: env.RUN_URL || '' }); console.log(text ? '已送出失敗通知' : '還會自己再試，先不通知'); }
      else if (has('--live')) {
        const day = dayOf(Date.now()), { rows = {}, lines = {} } = read(`${cache}/px.json`, {}), ids = [...new Set([...ST, ...AL.filter(x => isLine(x) || ['up', 'dn', 'pu', 'pd'].includes(x.op))].map(x => x.id))].filter(id => /^\d/.test(id)), q = ids.length ? await quotes(ids, { otc: Object.fromEntries(Object.entries(rows).map(([id, r]) => [id, !!r[1]])), day, key: env.FUGLE_KEY || await sharedKey(F, pass, repo) }) : {};
        const r = watchAll({ q, rows, lines, ...mix, day }, team), c = await send(r.out, { topic, base, click: back(crowd) }); if (c) { save('live', r.live); tell('changed=true'); } console.log(!ids.length ? '沒有設停損或到價提醒' : Object.keys(q).length ? `盤中檢查完成，送出 ${c} 則` : '今天還沒有報價（還沒開盤或今天休市）');
      }
      else { if (!S) throw new Error('找不到這次算好的資料'); const r = decideAll({ market: read(`${data}/market.json`), rows, ...mix, todo: read('web/know/todo.json', {}).rows || [], upkeep: read(`${data}/upkeep.json`, null) }, team); console.log(`已送出 ${await send(r.out, { topic, base, click: back(crowd) })} 則推播`); save('notify', r.sent); }
    }
  } catch (e) { console.log(`::warning::手機推播沒有送出：${e.message}`); } // 推播失敗不影響網站更新
}
