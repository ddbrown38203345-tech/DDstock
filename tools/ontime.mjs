// node tools/ontime.mjs。只讀 DDstock 公開執行紀錄。算法和本次結果見 docs/ontime.md。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readCache, writeCache } from '../lib/http.mjs';

const MIN = 60000, DAY = 1440 * MIN, TW = 480 * MIN, WAIT = 180 * MIN;
const local = t => new Date(t + TW).toISOString(), date = t => local(t).slice(0, 10), hm = t => local(t).slice(11, 16);
const tw = (day, time = '00:00') => Date.parse(`${day}T${time}+08:00`);
const since = at => tw(date(at)) - 13 * DAY;
const version = s => tw('2026-12-' + s.split(' ')[0], s.split(' ')[1]);
const V1_1_2 = version('25 19:16'), V1_9_0 = version('28 18:42'), V1_10_0 = version('29 17:07'), HOST = version('28 03:27');
const FLOWS = ['update','close','watch','care'];

// 「所有歷史紀錄修改」的 main 合併時間。只記有改排程的版本，舊規則照當時流程檔的 UTC cron。
const OLD = {
  update: [
    [version('25 09:59'), V1_10_0, '43 9 * * 1-5','47 22 * * 1-5'],
    [V1_1_2, V1_10_0, '23 13 * * 1-5','17 5 * * 6,0'],
    [version('26 14:19'), V1_10_0, '37 4 * * 1-5'],
  ],
  watch: [
    [version('26 14:19'), V1_9_0, '47 0 * * 1-5','7,27,47 1-4 * * 1-5','7,27 5 * * 1-5'],
    [V1_9_0, V1_10_0, '17,37,57 0 * * 1-5','27 1 * * 1-5','7,47 2 * * 1-5','37 3,4,5 * * 1-5'],
  ],
  close: [[V1_9_0, V1_10_0, '7,37 7 * * 1-5','7,37 8 * * 1-5']],
};
// 只支援這四個流程用到的格式。格式變了就停下，避免產生「零次」。
function numbers(s, last) {
  if (s === '*') return Array.from({ length: last + 1 }, (_, i) => i);
  return s.split(',').flatMap(x => {
    const [a, b = a] = x.split('-').map(Number);
    if (!/^\d+(-\d+)?$/.test(x) || b > last || a > b) throw Error('排程格式變了，請先核對工作流程');
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });
}
function rules(flow) {
  const body = readFileSync(new URL(`../.github/workflows/${flow}.yml`, import.meta.url), 'utf8');
  const cron = [...body.matchAll(/^\s*-\s+cron:\s*['"]([^'"]+)['"]/gm)].map(m => m[1]);
  if (!cron.length || cron.length !== body.match(/-\s+cron:/g)?.length) throw Error(`${flow} 的排程讀不到`);
  const history = [...(OLD[flow] || []), [flow === 'care' ? version('27 04:35') : V1_10_0, Infinity, ...cron]];
  return history.flatMap(([from,to,...list]) => list.flatMap(c => {
    const [, m, h, w] = /^(\S+) (\S+) \* \* (\S+)$/.exec(c) || [];
    if (!w) throw Error(`${flow} 的排程格式變了`);
    return numbers(h, 23).flatMap(hour => numbers(m, 59).map(minute => ({
      from, to, offset: (hour * 60 + minute) * MIN, week: numbers(w, 6),
    })));
  }));
}
const TABLE = Object.fromEntries(FLOWS.map(flow => [flow, rules(flow)]));

export function market(day, { trading = [], holidays = [] } = {}) {
  if ([0,6].includes(new Date(day).getUTCDay()) || holidays.some(([d,,closed]) => closed && day === d)) return '休市';
  if (['2026-12-25','2027-01-01'].includes(day)) return '休市';
  if (trading.includes(day) || ['2026-12-28','2026-12-29'].includes(day)) return '開盤';
  return '待核'; // 交易日曆可能缺頁，空檔不一定是休市
}
function period(flow, at) {
  const time = hm(at);
  if (flow === 'watch') return time < '18:00' ? '台股' : '美股';
  if (flow === 'close') return time < '10:00' ? '清晨' : time < '19:00' ? '盤後' : '晚上';
  return time;
}
export function schedule(now, calendar, start = since(now)) {
  const out = [];
  for (let utc = Math.floor(start / DAY) * DAY; utc <= now; utc += DAY) {
    const w = new Date(utc).getUTCDay();
    for (const [flow, rows] of Object.entries(TABLE)) for (const r of rows) {
      const at = utc + r.offset;
      if (!r.week.includes(w) || at < start || at > now || at < r.from || at >= r.to) continue;
      out.push({ flow, at, day: date(at), market: market(date(at), calendar), modern: at >= V1_9_0, period: period(flow, at) });
    }
  }
  return out.sort((a,b) => a.at - b.at);
}

// GitHub 的 runs 不給觸發用的 cron。依建立時間先後、各配一次，兩方向求可行的最早和最晚。
function match(slots, observed) {
  function bounds(forward) {
    let i = forward ? 0 : slots.length - 1;
    for (const r of forward ? observed : [...observed].reverse()) {
      while (i >= 0 && i < slots.length && (forward ? slots[i] < r.created - WAIT : slots[i] > r.created)) i += forward ? 1 : -1;
      if (i < 0 || i >= slots.length || slots[i] > r.created || slots[i] < r.created - WAIT) return false;
      if (forward) r.possible = slots.slice(i);
      else r.possible = r.possible.filter(t => t <= slots[i]);
      i += forward ? 1 : -1;
    }
    return true;
  }
  return bounds(true) && bounds(false);
}
export function compare(now, runs, calendar) {
  const start = since(now), groups = new Map();
  // 多看窗前的三小時。第一天半夜收到昨天的排程，仍配給昨天，最後一起排除。
  for (const s of schedule(now,calendar,start - WAIT)) {
    const key = `${s.day}-${s.flow}-${s.period}-${s.modern}`;
    if (!groups.has(key)) groups.set(key, { ...s, slots: [], observed: [] });
    groups.get(key).slots.push(s.at);
  }
  const rows = [...groups.values()];
  function assign(r, choices) {
    if (!r.possible.length || choices.length !== 1) for (const g of choices) g.uncertain = true;
    if (choices.length === 1) choices[0].observed.push(r);
    else {
      const day = date(r.created);
      rows.push({ day, flow:r.flow, period:'未配對', at:r.created, modern:r.created >= V1_9_0,
        market:market(day,calendar), slots:[], observed:[r], uncertain:true });
    }
  }
  for (const flow of FLOWS) {
    const plans = rows.filter(g => g.flow === flow), batches = [];
    const seen = runs.filter(r => r.flow === flow && r.created >= start && r.created <= now).sort((a,b) => a.created - b.created);
    // 跨組的候選一起配。依時間排列，下一筆只可能和最後一批有交集。
    for (const r of seen) {
      const choices = plans.filter(g => g.slots.some(t => t <= r.created && r.created <= t + WAIT));
      if (!choices.length) {
        // 超出觀察窗，不能拿當天尚未到的時段補。
        assign({ ...r, possible:[] }, plans.filter(g => g.day === date(r.created) && g.at <= r.created));
        continue;
      }
      let batch = batches.at(-1);
      if (!batch?.plans.has(choices[0])) { batch = { plans:new Set(), observed:[] }; batches.push(batch); }
      for (const g of choices) batch.plans.add(g);
      batch.observed.push({ ...r });
    }
    for (const { plans, observed } of batches) {
      const owner = new Map();
      for (const g of plans) for (const slot of g.slots) owner.set(slot,g);
      const ok = match([...owner.keys()],observed);
      for (const r of observed) {
        if (!ok) r.possible = [];
        assign(r, ok ? [...new Set(r.possible.map(t => owner.get(t)))] : [...plans]);
      }
    }
  }
  for (const g of rows) {
    g.observed.sort((a,b) => a.created - b.created);
    if (g.uncertain) { g.missing = g.pending = null; continue; }
    const gap = g.slots.length - g.observed.length;
    g.pending = now < g.slots.at(-1) + WAIT ? gap : 0;
    g.missing = gap - g.pending;
  }
  return rows.filter(g => g.at >= start).sort((a,b) => a.at - b.at);
}

function numeric(t) {
  if (typeof t !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(t)) return null;
  const ms = Date.parse(t);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,19) === t.slice(0,19) ? ms : null;
}
function check(ok) { if (!ok) throw Error('GitHub 回傳資料格式有誤'); }
// 僅保存下列欄位，不記提交名稱、作者、輸入或執行日誌。
export function project(records, event) {
  const out = [];
  for (const r of records) {
    check(r && typeof r.event === 'string' && typeof r.head_branch === 'string' && typeof r.path === 'string');
    if (r.event !== event || r.head_branch !== 'main') continue;
    const flow = /^\.github\/workflows\/(close|watch|update|care|fill)\.yml$/.exec(r.path)?.[1];
    if (!flow) continue;
    const created = numeric(r.created_at), rerun = r.run_attempt > 1, started = rerun ? null : numeric(r.run_started_at);
    check(created && Number.isSafeInteger(r.id) && r.id > 0 && Number.isInteger(r.run_attempt) && r.run_attempt >= 1 && (rerun || r.run_started_at == null || started >= created));
    const state = rerun ? '曾重跑' : r.status !== 'completed' ? '未完成' : r.conclusion === 'success' ? '成功' : r.conclusion === 'cancelled' ? '取消' : '未成功';
    out.push({ id: r.id, flow, created, started, state, rerun });
  }
  return out;
}
export function details(r, jobs) {
  check(jobs.every(j => j.run_id === r.id && j.run_attempt === 1));
  const data = r.created < V1_1_2 ? 'build' : 'data';
  const primary = jobs.find(j => j.name === (r.flow === 'update' ? data : r.flow));
  const clock = numeric(primary?.started_at), first = clock >= (r.started ?? r.created) ? clock : null;
  function done(name, pattern) {
    const j = jobs.find(j => j.name === name), s = j?.steps?.find(x => pattern.test(x.name));
    const t = numeric(s?.completed_at), start = numeric(j?.started_at), finish = numeric(j?.completed_at);
    return j?.conclusion === 'success' && s?.conclusion === 'success' && t >= (first ?? r.started ?? r.created) && t >= start && (!finish || t <= finish) ? t : null;
  }
  const pages = done(data === 'build' ? 'build' : 'deploy', /^Run actions\/deploy-pages@v\d+$/), host = done('host', /^放到 Firebase$/);
  return { first, pages, host, both: pages && host ? Math.max(pages,host) : null };
}

const LINK = 'https://github.com/ddbrown38203345-tech/DDstock/actions/runs';
const API = LINK.replace('github.com/', 'api.github.com/repos/');
const TTL = 10 * MIN, CAP = 55, BUDGET = 'ontime/budget';
// GitHub 不帶金鑰每小時 60 次，留 5 次餘裕。把同一快取最近一小時的請求合計，過慢也停止。
export async function collect({ now = Date.now, get = fetch, read = readCache, write = writeCache } = {}) {
  const start = now(), end = start + 52000, warnings = new Set();
  const prior = await read(BUDGET), used = (prior?.used || []).filter(t => t > start - 60 * MIN);
  let calls = 0, until = prior?.until || 0;
  const save = () => write(BUDGET, { used, until });
  async function ask(path) {
    const time = now();
    if (time >= end) throw Error('已到時間上限，尚有資料未查');
    if (used.length >= CAP || until > time) throw Error('GitHub 額度不足，請稍後再試');
    used.push(time); calls++;
    await save();
    let resp;
    try {
      resp = await get(API + path, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DDstock-ontime' },
        redirect: 'error', signal: AbortSignal.timeout(Math.min(12000, end - time)),
      });
    } catch { throw Error('GitHub 連線失敗或逾時'); }
    if (resp.headers.get('x-ratelimit-remaining') === '0' || [403,429].includes(resp.status)) {
      const reset = Number(resp.headers.get('x-ratelimit-reset')) * 1000;
      until = reset > time ? reset : time + (Number(resp.headers.get('retry-after')) || 3600) * 1000;
      await save();
    }
    if (!resp.ok) throw Error(`GitHub HTTP ${resp.status}${until > time ? '，額度不足或存取受限' : ''}`);
    try { return await resp.json(); } catch { throw Error('GitHub 回傳資料無法讀取'); }
  }
  async function list(event) {
    const key = `ontime/${event}`, old = await read(key);
    if (old && start >= old.at && start - old.at < TTL && date(start) === date(old.at) &&
      Array.isArray(old.runs) && old.runs.length === old.size && new Set(old.runs.map(r => r?.id)).size === old.size &&
      old.runs.every(r => Number.isSafeInteger(r?.id) && [...FLOWS,'fill'].includes(r.flow) && r.created >= since(start) && r.created <= old.at)) return old;
    const ids = new Set(), runs = [], from = new Date(since(start)).toISOString(), to = new Date(start).toISOString();
    let total;
    for (let page = 1; ; page++) {
      const query = new URLSearchParams({ event, branch: 'main', created: from + '..' + to, per_page: 100, page });
      const { total_count: count, workflow_runs: rows } = await ask('?' + query);
      check(Number.isInteger(count) && count >= 0 && Array.isArray(rows));
      total ??= count;
      if (count !== total || total > 1000 || rows.length !== Math.min(100,total - ids.size)) throw Error('GitHub 清單不完整，請稍後再查');
      for (const r of rows) {
        check(Number.isSafeInteger(r?.id));
        if (ids.has(r.id)) throw Error('GitHub 分頁有重複紀錄，請稍後再查');
        ids.add(r.id);
      }
      runs.push(...project(rows, event));
      if (ids.size === total) break;
    }
    const v = { at: start, runs: runs.filter(r => r.created >= since(start) && r.created <= start) };
    v.size = v.runs.length;
    await write(key, v);
    return v;
  }
  async function job(r) {
    const key = `ontime/jobs/${r.id}`, old = await read(key);
    if (old && (old.done || r.state === '未完成' && start >= old.at && start - old.at < TTL)) return old.data;
    const { total_count, jobs } = await ask(`/${r.id}${r.rerun ? '/attempts/1' : ''}/jobs?per_page=100`);
    check(Array.isArray(jobs) && jobs.length === total_count);
    const data = details(r,jobs);
    await write(key, { at: start, data, done: r.state !== '未完成' && jobs.length > 0 });
    return data;
  }
  const { at, runs } = await list('schedule');
  let dispatch = [];
  try { dispatch = (await list('workflow_dispatch')).runs.filter(r => ['update','watch'].includes(r.flow) && r.created <= at); }
  catch (e) { warnings.add('另叫的流程讀不到，' + e.message); }
  // 如果有幾百次，先核對發布，再查其他工作的排隊時間。缺工作細節不影響已查到的排程。
  const recent = list => list.sort((a,b) => b.created - a.created);
  const publish = r => r.flow === 'update' && r.created >= HOST;
  const rest = runs.filter(r => r.flow !== 'fill' && !publish(r));
  for (const r of [...recent(runs.filter(publish)), ...recent(dispatch.filter(publish)), ...recent(rest)]) {
    try { Object.assign(r, await job(r)); }
    catch (e) { warnings.add('部分工作細節讀不到，' + e.message); }
  }
  const trading = (await read('tradingDates'))?.data, holidays = (await read('holidays'))?.data;
  const calendar = { trading: Array.isArray(trading) ? trading.filter(d => /^\d{4}-\d\d-\d\d$/.test(d)) : [],
    holidays: Array.isArray(holidays) ? holidays.filter(Array.isArray) : [] };
  return { at, runs, dispatch, calendar, calls, warnings: [...warnings] };
}

const minutes = ms => (Math.round(ms * 10 / MIN) / 10).toFixed(1);
const range = values => values.length ? [...new Set([Math.min(...values),Math.max(...values)].map(minutes))].join('～') : '—';
const clock = (stamp, day) => stamp ? (date(stamp) === day ? '' : date(stamp).slice(5) + ' ') + local(stamp).slice(11,19) : '—';
const link = (r, day) => `[${r.started ? clock(r.started,day) : '收到 ' + clock(r.created,day)}](${LINK}/${r.id})`;
const add = (groups, k) => groups.some(g => g[k] === null) ? '待核' : groups.reduce((n,g) => n + g[k],0);
const counts = groups => [groups.flatMap(g => g.slots).length, groups.flatMap(g => g.observed).length, add(groups,'missing'), add(groups,'pending')];

// 按 README 時間表的順序核對。密集備援只看每天第一個啟動點，不把每個排程當一批新行情。
function compareReadme(groups, at, runs) {
  const out = [], pick = (flow, name) => groups.filter(g => g.flow === flow && g.period === name);
  function fixed(name) {
    const rows = pick('update', name);
    if (!rows.length) return name + ' 尚無到期時段';
    if (rows.some(g => g.missing === null)) return name + ' 排程配對待核';
    const delays = rows.flatMap(g => g.observed.filter(r => r.started && r.possible.length === 1).map(r => r.started - g.at));
    return `${name} 收到 ${counts(rows)[1]}/${rows.length}，晚 ${range(delays)} 分`;
  }
  function shift(flow, name, from, since = V1_9_0, until = Infinity) {
    const groups = pick(flow, name).filter(g => g.at >= since && g.at < until);
    if (!groups.length) return '新時段尚無到期樣本';
    function assess(field) {
      // 首筆缺工作資料，後一筆的排隊時間不能冒充第一筆的開跑時間。
      const starts = groups.flatMap(g => {
        const r = g.observed[0];
        return r?.[field] && r.possible.length ? [r[field] - tw(g.day,from)] : [];
      });
      if (!starts.length) return '無法確認';
      const late = starts.filter(n => n > 0);
      return `可核對 ${starts.length}/${groups.length} 天，${late.length} 天比起點晚${late.length ? ' ' + range(late) + ' 分' : ''}`;
    }
    return '工作開跑時間' + assess('first') + '。GitHub 開始時間' + assess('started');
  }
  const fill = [];
  for (let t = Math.max(since(at),tw('2026-12-27')); date(t) < date(at); t += DAY) {
    const n = runs.filter(r => r.flow === 'fill' && date(r.created) === date(t)).length;
    fill.push(`${date(t).slice(5)} 收到 ${n} 次`);
  }
  out.push('| README 自動更新 | 當時有排才列入 | 使用時要留意 |','|---|---|---|');
  const line = (name, value, why) => out.push(`| ${name} | ${value} | ${why} |`);
  line('新聞 09:37、12:37',fixed('09:37') + '，' + fixed('12:37'),'屬於排程時間，還要等抓取與發布');
  line('台股 09:03～14:10',shift('watch','台股','09:03'),'程式開始後才能定期檢查。另叫的流程見下表');
  line('收盤 14:30～18:00',shift('close','盤後','14:30',V1_10_0) + (pick('close','盤後').some(g => g.at < V1_10_0) ? '。舊表 15:07 起，' + shift('close','盤後','15:07',V1_9_0,V1_10_0) : ''),'要先等程式工作、來源備齊，還有另叫的更新');
  line('收盤 17:43',fixed('17:43'),'雙站完成時間另列');
  line('融資 20:30～23:00',shift('close','晚上','20:30'),'沒有官方公布時刻，無法驗證公布到上線的時間');
  line('融資 21:23',fixed('21:23'),'觸發成功也無法證明資料已齊');
  line('美股 21:35～次日 00:45',shift('watch','美股','21:35'),'依台灣起始日分組，無法驗證每 10 分鐘的快照');
  line('清晨 05:25～08:30',shift('close','清晨','05:25'),'來源換檔、叫更新和發布各有等待時間');
  line('清晨 06:47',fixed('06:47'),'1.10.0 以前週一沒有這一筆');
  line('週末 13:17、20:17',fixed('13:17') + '，' + fixed('20:17'),'新聞與歷史整理都需要處理時間');
  line('補歷史每天 17 次',fill.join('，') || '尚無完整日','補充統計 fill，按收到紀錄的台灣日計，跨日會偏移');
  return out;
}

export function report({ at, runs, dispatch = [], calendar, warnings = [], calls = 0 }) {
  const rows = compare(at,runs,calendar), out = ['# 自動更新實際幾點跑','',
    `台灣時間 ${date(since(at))} 起至 ${local(at).slice(0,19).replace('T',' ')}。本次讀取 GitHub ${calls} 次，清單快取 10 分鐘。`,''];
  for (const w of warnings) out.push('> ' + w,'');
  out.push('## 近 14 天排程','',
    '只計 main 的 schedule。收到包括失敗、取消和排隊。差額等最後一個時段滿 3 小時才列「未見」，有跨組疑義就列「待核」。','',
    '| 版本 | 台股 | 流程 | 應排 | 收到 | 未見 | 待觀察 | 已確認雙站發布次數 |','|---|---|---|---:|---:|---:|---:|---:|');
  for (const [key, list] of Object.entries(Object.groupBy(rows, g => `${g.modern ? '1.9.0 起' : '1.9.0 前'} | ${g.market} | ${g.flow}`))) {
    const dual = list.flatMap(g => g.observed).filter(r => r.flow === 'update' && r.created >= HOST);
    const sites = dual.length ? dual.filter(r => r.both).length + (dual.some(r => !r.both) ? '，有待核' : '') : '—';
    out.push(`| ${key} | ${counts(list).join(' | ')} | ${sites} |`);
  }
  out.push('', '## 對照時間表', '', ...compareReadme(rows,at,runs), '',
    '## 每個時段', '', '時間表按當時已進 main 的版本計算。密集排程只知道整組差幾次。', '',
    '| 日期 | 流程 | 當天應排的台灣時間 | 收到 | 未見 | 待觀察 |',
    '|---|---|---|---:|---:|---:|');
  for (const g of rows) {
    const stats = counts([g]).slice(1);
    if (g.uncertain && g.slots.length) stats[0] = '待核';
    out.push(`| ${g.day.slice(5)} | ${g.flow} | ${g.slots.map(hm).join('、') || '待核'} | ${stats.join(' | ')} |`);
  }
  out.push('','## 每次執行','',
    '排程未提供原始 cron。依建立順序一筆配一次，只列三小時內可配到的最早與最晚時刻。晚幾分按 GitHub 開始時間計，工作真正排到執行器的時間另列。只標「收到」時沒有可靠的首次開始時間。點時間可看原始紀錄。','',
    '| 日期 | 流程 | 可能排程 | GitHub 開始 | 晚幾分 | 工作開跑 | 再等幾分 | 結果 |','|---|---|---|---|---:|---|---:|---|');
  for (const g of rows) for (const r of g.observed) {
    const candidates = r.possible.map(hm), span = candidates.length > 1 ? candidates[0] + '～' + candidates.at(-1) : candidates[0];
    const when = g.period === '未配對' && span ? `待核（${span}）` : span || '待核';
    const delay = r.started ? range(r.possible.map(t => r.started - t)) : '—';
    out.push(`| ${g.day.slice(5)} | ${g.flow} | ${when} | ${link(r,g.day)} | ${delay} | ${clock(r.first,g.day)} | ${r.first && r.started ? minutes(r.first-r.started) : '—'} | ${r.state} |`);
  }
  out.push('', '## 兩個網址的發布步驟', '',
    '只有 update 負責發布。兩個部署步驟都成功，才從 GitHub 開始算到較晚的完成時間。缺值用「—」。這裡無法核實手機何時拿到新版。','');
  function releases(list) {
    out.push('| 日期 | 流程 | 開始 | Pages 完成 | Firebase 完成 | 雙站共幾分 | 結果 |','|---|---|---|---|---|---:|---|');
    for (const r of list.sort((a,b) => a.created - b.created)) {
      const day = date(r.created), info = r.state + (r.flow !== 'update' ? '' : r.created < HOST ? '，未設雙站' : !r.both ? '，發布待核' : '');
      out.push(`| ${day.slice(5)} | ${r.flow} | ${link(r,day)} | ${clock(r.pages,day)} | ${clock(r.host,day)} | ${r.both && r.started ? minutes(r.both-r.started) : '—'} | ${info} |`);
    }
  }
  releases(rows.filter(g => g.flow === 'update').flatMap(g => g.observed));
  out.push('','### 另叫的流程（workflow_dispatch）','',
    '包含手動或其他程式叫醒的 update 和 watch。執行紀錄無法單憑時間證明是誰叫的。這些都不計入上方排程。','');
  releases([...dispatch]);
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { console.log(report(await collect())); }
  catch (e) { console.error('無法核對排程，' + e.message + '。不計缺次。'); process.exitCode = 1; }
}
