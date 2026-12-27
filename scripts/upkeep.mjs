// 每次行情算好後跑 npm run upkeep。只用公開資料，不讀自選、持股或通知設定。
// web/data/upkeep.json 給網站和月初推播。比對用的舊資料留在原本的 cache 目錄。
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { THEMES, US } from '../lib/universe.mjs';
import { realDay } from '../lib/open-cache.mjs';
import { activeMember, basics, profiles, topics, members, secNames, trading, LAW, lawPath, allowLaw, lawSource, laws, lifecycle, stories } from '../lib/upkeep.mjs';

const WEEK = 7 * 86400000, majorNow = +process.versions.node.split('.')[0];
const taipei = now => new Date(now + 8 * 3600000).toISOString().slice(0, 10);
const read = file => { try { return JSON.parse(readFileSync(file + '.json', 'utf8')); } catch { return null; } };
function save(file, obj) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + '.tmp', JSON.stringify(obj));
  renameSync(file + '.tmp', file + '.json');
}

const lawHost = 'https://law.moj.gov.tw', lawURL = spec => lawHost + lawPath + '?pcode=' + spec.id;
const nodeURL = 'https://raw.githubusercontent.com/nodejs/Release/main/schedule.json';
const secURL = 'https://www.sec.gov/files/company_tickers_exchange.json';
async function get(url) {
  const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(3000), headers: { 'User-Agent': 'DDstock public filings (+https://github.com/ddbrown38203345-tech/DDstock/issues)' } });
  if (!r.ok || +r.headers.get('content-length') > 2e6) throw new Error('無法讀取公開資料');
  const text = await r.text();
  if (!text || text.length > 2e6) throw new Error('無法讀取公開資料');
  return text;
}
const tryRead = async job => { try { return await job(); } catch { return null; } };
const pause = ms => new Promise(done => setTimeout(done, ms));

// 只用 Actions 主機已安裝的下一版，從不下載或執行網頁提供的指令。沿用 npm test 的完整測試集合。
function trialOnRunner(major, deadline) {
  const root = process.env.RUNNER_TOOL_CACHE, none = { major, why: '主機未安裝這一版' };
  if (!root || !Number.isSafeInteger(major)) return none;
  try {
    const dir = join(root, 'node');
    const versions = readdirSync(dir).filter(s => /^\d+\.\d+\.\d+$/.test(s) && +s.split('.')[0] === major).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    const bin = versions.map(v => join(dir, v, process.arch, 'bin', 'node')).find(existsSync);
    if (!bin) return none;
    const version = execFileSync(bin, ['--version'], { encoding: 'utf8', timeout: 900 }).trim();
    if (+version.slice(1).split('.')[0] !== major) return none;
    const timeout = deadline - Date.now();
    if (timeout < 1000) return { major, why: '本輪時間不足' };
    const env = { ...process.env, PATH: dirname(bin) + delimiter + process.env.PATH };
    execFileSync(bin, ['--test', 'tests/*.test.mjs'], { env, timeout, stdio: 'ignore' });
    return { major, ok: true };
  } catch (err) {
    return err?.code === 'ETIMEDOUT' ? { major, why: '試跑超時，未確認' } : { major, ok: false };
  }
}

// 快取即使還能讀成 JSON，某個欄位也可能已壞。只捨棄無法核對的部分，保留本週嘗試時間。
const record = v => v && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && !!v.trim();
const company = v => record(v) && Number.isSafeInteger(v.cik) && v.cik > 0 && text(v.name) && text(v.exchange);
const validEntries = (obj, ok) => Object.fromEntries(Object.entries(record(obj) ? obj : {}).filter(([, v]) => ok(v)));
function savedLaws(rows) {
  if (!Array.isArray(rows) || rows.length !== LAW.length) return null;
  return LAW.map(({ name, articles }, i) => {
    const v = rows[i];
    return v?.name === name && realDay(v.date) && record(v.content) && articles.every(k => text(v.content[k])) ? v : null;
  });
}
function savedWeek(previous) {
  const w = { ...previous, laws: savedLaws(previous.laws) };
  if (!record(w.sec) || Object.keys(w.sec).length < US.length / 2 || !Object.values(w.sec).every(company)) w.sec = null;
  if (!record(w.calendar)) w.calendar = null;
  if (w.denied !== true) delete w.denied;
  if (!Number.isSafeInteger(w.trial?.major) || !(typeof w.trial.ok === 'boolean' || text(w.trial.why))) delete w.trial;
  return w;
}
function savedState(file) {
  const raw = read(file), state = record(raw) ? raw : {};
  state.reference = savedLaws(state.reference);
  state.latest = savedLaws(state.latest);
  state.sec = validEntries(state.sec, company);
  state.seen = validEntries(state.seen, v => record(v) && typeof v.full === 'string' && typeof v.industry === 'string');
  state.pending = validEntries(state.pending, text);
  state.aliases = validEntries(state.aliases, text);
  return state;
}

// 請求前先寫嘗試時間，失敗同樣等一週。舊資料只能當比較基準，不冒充本週的新結果。
export async function weekly({ previous, now, major, offline = false, save, request = get, wait = pause, trial = trialOnRunner, deadline = Date.now() + 26000 }) {
  const fresh = Number.isSafeInteger(previous?.at) && previous.at > 0 && now >= previous.at && now - previous.at < WEEK;
  const current = fresh ? savedWeek(previous) : { at: now, calendar: null, laws: null, sec: null };
  if (offline) return current;
  if (!fresh) {
    await save(current);
    const law = async () => {
      if (!allowLaw(await request(lawHost + '/robots.txt'))) { current.denied = true; return null; }
      const items = [];
      for (const spec of LAW) {
        await wait(500);
        items.push(await tryRead(async () => lawSource(await request(lawURL(spec)), spec)));
      }
      return items;
    };
    const names = async () => {
      const data = JSON.parse(await request(secURL));
      if (!Array.isArray(data?.data) || data.data.length < 3000) return null;
      const names = secNames(data, US);
      return names && Object.keys(names).length >= US.length / 2 ? names : null;
    };
    [current.laws, current.calendar, current.sec] = await Promise.all([tryRead(law), tryRead(async () => JSON.parse(await request(nodeURL))), tryRead(names)]);
  }
  const stage = lifecycle(taipei(now), major, current.calendar);
  if (stage.next && current.trial?.major !== stage.next) {
    current.trial = await tryRead(() => trial(stage.next, deadline)) || { major: stage.next, why: '沒有取得試跑結果' };
    await save(current);
  } else if (!fresh) await save(current);
  return current;
}

function tables(dir, cache, m) {
  const failed = new Set((m.failures || []).map(x => x.name));
  const stock = read(join(dir, 'stocks')), backup = name => failed.has(name) ? null : read(join(cache, name)), demo = m.demo;
  const publicRows = stock?.asOf === m.asOf && Array.isArray(stock?.cols) && Array.isArray(stock?.rows)
    ? stock.rows.map(r => Object.fromEntries(stock.cols.map((key, i) => [key, r[i]]))) : [];
  const rows = publicRows.filter(x => /^\d{4,6}[A-Z]?$/.test(x.id));
  const by = new Map(rows.map(x => [x.id, x]));
  const reports = {}, who = {};
  for (const x of rows) {
    if (/^00/.test(x.id)) continue;
    const s = read(join(dir, 's', x.id));
    if (s?.rev) reports[x.id] = s.rev;
    if (s?.who) who[x.id] = s.who;
  }
  const source = demo ? rows.filter(r => !/^00/.test(r.id)).map(x => ({ id: x.id, name: x.name, industry: x.ind, full: who[x.id]?.[0], on: who[x.id]?.[2] })) : backup('listed')?.data;
  const listed = Array.isArray(source) && rows.length ? source.map(r => ({ ...r, amt: by.get(r.id)?.amt, cap: by.get(r.id)?.cap })) : [];
  const listing = Object.fromEntries(listed.map(r => [r.id, r]));
  const old = demo ? {} : backup('exAll') || {}, quote = demo ? {} : backup('quotes')?.data;
  const prices = [];
  for (const row of rows) {
    const id = row.id, q = quote?.[id], etf = /^00/.test(id);
    if (!demo && (!q || !activeMember(id, listing, quote, listed.length))) continue;
    const first = listing[id]?.on, since = m.lastDays?.at(-5);
    const fresh = !!(first && since && first >= since), ex = old[id]?.some(e => e.date === m.asOf);
    const split = Array.isArray(row.sp) && row.sp.some(x => x[0] === m.asOf);
    prices.push({ id, etf, fresh, ex, split, previous: row.pv, date: row.asOf || m.asOf, c: row.c, v: row.amt > 0 ? 1 : 0, ...q });
  }
  const observed = read(join(dir, 'us'))?.rows?.filter(u => !u.asOf || Date.parse(m.asOf) - Date.parse(u.asOf) <= 14 * 86400000);
  const co = failed.has('bulletin2') ? null : demo ? read(join(dir, 'news'))?.co : backup('newsAll')?.co;
  const traps = failed.has('traps') ? null : read(join(dir, 'trap'))?.rows;
  return { listed, reports: failed.has('revenue') ? null : reports, prices, observed, co, traps };
}

// 首次只存基準。正式更新與示意資料用不同的檔案；同一週不能把同一份條文拿來跟自己比較。
export async function run({ dir = process.env.OUT_DIR || 'web/data', cache = process.env.CACHE_DIR || 'cache', offline = false, now = Date.now(), request, wait, trial } = {}) {
  const start = Date.now(), m = read(join(dir, 'market')) || {}, day = m.asOf;
  const base = join(cache, m.demo ? 'upkeep-demo' : 'upkeep'), state = savedState(base);
  const one = read('web/know/one')?.rows, tags = read('web/know/tags')?.rows, crash = read('web/know/crash')?.rows;
  const reviewed = Object.fromEntries(read('web/know/todo').rows.map(r => [r.k, r]));
  const { listed, reports, prices, observed, co, traps } = tables(dir, cache, m);
  // 週末和早上的公告日會比最後交易日新，用今天的日期算，不能當成未來的丟掉
  const topic = topics(m.demo || !day ? day : taipei(now), co, tags?.map(t => t.n).concat(THEMES.map(t => t.name)));
  const profile = profiles({ day, listed, one, previous: state.seen, reports, traps });
  const off = offline || !!m.demo || !day;
  const week = await weekly({ previous: state.week, now, major: majorNow, offline: off, request, wait, trial, deadline: start + 26000, save: w => save(base, { ...state, week: w }) });
  const registry = THEMES.flatMap(t => t.stocks);
  const group = members({ listed, registry, us: US, observed, previous: state.sec, aliases: state.aliases, sec: week.sec });
  // 同一天可能更新三次。全名或產業一旦改變，不能因第二次重算就漏掉月底要查的公司。
  const pending = state.profilesAt === reviewed.profiles.last ? state.pending || {} : {};
  const active = new Set(listed.map(x => x.id));
  for (const item of profile.items) if (/公司全名改變|產業改變/.test(item)) pending[item.split(' ')[0]] = item;
  const additional = Object.entries(pending).filter(([id, note]) => active.has(id) && !profile.items.includes(note));
  if (additional.length) {
    profile.state = '要看';
    profile.items.push(...additional.map(([, note]) => '前次待核對 ' + note));
    profile.why = '另有 ' + additional.length + ' 家全名或產業曾改變。本次' + profile.why;
  }
  const reference = LAW.map((_, i) => {
    if (state.reviewed === reviewed.laws.last && state.reference?.[i]) return state.reference[i];
    return state.lastWeek !== week.at ? state.latest?.[i] || null : null;
  });
  const annual = (week.denied || week.laws?.every(Boolean)) && reviewed.laws.next <= taipei(now).slice(0, 7);
  const tax = laws(week.laws, reference, annual);
  const checks = {
    laws: tax, ticks: trading(day, prices), basics: basics(listed, one),
    topics: topic,
    node: lifecycle(taipei(now), majorNow, week.calendar, week.trial), members: group, profiles: profile,
    stories: stories(read(join(dir, 'macro'))?.drops, crash),
  };
  const rows = Object.entries(checks).map(([k, { state, why, items }]) => ({ k, state, why, items }));
  const report = {
    asOf: day || null, checked: taipei(now), demo: !!m.demo, rows,
    names: { aliases: group.aliases, retired: group.retired },
    sources: { laws: LAW.map((r, i) => ({ name: r.name, url: lawURL(r), articles: r.articles, date: week.laws?.[i]?.date || null })), node: nodeURL, names: secURL },
  };
  save(join(dir, 'upkeep'), report);
  const latest = LAW.map((_, i) => week.laws?.[i] || state.latest?.[i] || null);
  save(base, {
    week: off ? state.week : week, sec: { ...state.sec, ...week.sec }, aliases: group.aliases,
    seen: { ...state.seen, ...profile.seen }, pending, profilesAt: reviewed.profiles.last, reviewed: reviewed.laws.last, reference, latest, lastWeek: week.at,
  });
  return report;
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const start = Date.now();
  const r = await run({ offline: process.argv.includes('--offline') });
  const counts = ['正常', '要看', '這次查不到'].map(k => k + ' ' + r.rows.filter(x => x.state === k).length);
  console.log((r.demo ? '示意資料，' : '') + r.rows.length + ' 項檢查。' + counts.join('，') + '。耗時 ' + (Date.now() - start) + ' 毫秒。');
}
