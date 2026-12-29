// G39。只留分析用的公開欄位，日期、時分和排隊情況取自當時的紀錄。所有網路和快取都用替身。
import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, market, compare, project, details, collect, report } from '../tools/ontime.mjs';

const t = s => Date.parse('2026-' + s.replace(' ', 'T') + '+08:00');
const iso = s => new Date(t(s)).toISOString(), hm = stamp => new Date(stamp + 288e5).toISOString().slice(11, 16);
const end = t('12-29 18:44'), after = t('12-30 23:59');
const slots = (flow, day, at = after) => schedule(at).filter(s => s.flow === flow && s.day === '2026-' + day).map(s => hm(s.at));
const run = (id, flow, when, extra = {}) => ({
  id, event: 'schedule', head_branch: 'main', path: '.github/workflows/' + flow + '.yml',
  created_at: iso(when), run_started_at: iso(when), status: 'completed', conclusion: 'success', run_attempt: 1, ...extra,
});
const news = run(52461672172, 'update', '12-29 14:06:55');
const step = (name, s) => ({ name, conclusion: 'success', completed_at: iso(s) });
const job = (name, steps = []) => ({ name, run_id: news.id, run_attempt: 1, started_at: iso('12-29 14:07:06'), conclusion: 'success', steps });
const jobs = [job('data'), job('deploy', [step('Run actions/deploy-pages@v4', '12-29 14:09:48')]), job('host', [step('放到 Firebase', '12-29 14:15:06')])];
const batch = (workflow_runs, total_count = workflow_runs.length) => ({ total_count, workflow_runs });
const response = (body, status = 200, left = 60) => Response.json(body, { status, headers: { 'x-ratelimit-remaining': left } });
function fake(send) {
  const files = new Map(), calls = [];
  return { files, calls, now: () => end, read: async k => files.get(k), write: async (k, v) => files.set(k, structuredClone(v)),
    get: async (url, opt) => { const u = new URL(url); calls.push([u, opt]); return send(u, calls.length); } };
}

test('排程按進 main 的時間生效，1.9.0 切在當晚 18:42，不把新時段倒推到舊版', () => {
  assert.deepEqual(slots('update', '12-24'), []);
  assert.deepEqual(slots('update', '12-25'), ['17:43', '21:23']);
  assert.deepEqual(slots('update', '12-26'), ['06:47', '13:17']);
  assert.deepEqual(slots('update', '12-27'), ['13:17']);
  assert.deepEqual(slots('update', '12-28'), ['12:37', '17:43', '21:23']);
  assert.deepEqual(slots('care', '12-26'), []);
  assert.deepEqual(slots('care', '12-27'), ['10:41']);
  assert.deepEqual(slots('close', '12-28'), []);
  assert.equal(slots('watch', '12-28').length, 15);
  const old = schedule(end).filter(s => s.day === '2026-12-28' && s.flow === 'update');
  assert.deepEqual(old.map(s => s.modern), [false, false, true]);
  assert.deepEqual(slots('update', '12-29'), ['06:47', '12:37', '17:43', '21:23']);
  assert.deepEqual(slots('watch', '12-29'), ['08:17','08:37','08:57','09:27','10:07','10:47','11:37','12:37','13:37','20:37','21:07','21:37']);
  assert.deepEqual(slots('close', '12-29'), ['15:07','15:37','16:07','16:37','19:37','20:07','20:37']);
  assert.deepEqual(slots('close', '12-30'), ['04:37','05:07','05:37','13:37','14:07','14:37','15:07','15:37','16:07','19:37','20:07','20:37']);
});

test('台灣日界線含今天只取最近 14 天，UTC 週日晚上換成週一清晨，未到的時段不算', () => {
  const now = Date.parse('2027-01-18T06:46:59+08:00'), days = schedule(now);
  assert.equal(new Set(days.map(s => s.day)).size, 14);
  assert.equal(days[0].day, '2027-01-05');
  assert.ok(days.every(s => s.at <= now));
  const at = schedule(now + 1000).filter(s => s.day === '2027-01-18');
  assert.deepEqual(at.map(s => hm(s.at)), ['04:37','05:07','05:37','06:47']);
  assert.deepEqual(days.filter(s => s.day === '2027-01-17').map(s => hm(s.at)), ['10:41','13:17','20:17']);
  assert.deepEqual(days.filter(s => s.day === '2027-01-16').map(s => hm(s.at)), ['04:37','05:07','05:37','06:47','10:41','13:17','20:17']);
});

test('休市的平日照樣有排程，補班週六休市。沒有交易日曆的平日先分開', () => {
  assert.equal(market('2026-12-25'), '休市');
  assert.equal(market('2026-12-28'), '開盤');
  assert.equal(market('2027-01-01'), '休市');
  assert.equal(market('2027-02-06'), '休市');
  assert.equal(market('2027-02-08'), '待核');
  const cal = { trading: ['2027-02-03','2027-02-10','2027-02-11'], holidays: [['2027-02-08','假期',1],['2027-02-10','臨時休市',1]] };
  assert.equal(market('2027-02-08', cal), '休市');
  assert.equal(market('2027-02-10', cal), '休市');
  assert.equal(market('2027-02-11', cal), '開盤');
});

test('只收 main 的 schedule，每筆只配一次。盤中 4 次排程只有 10:00 一筆時不捏造對應', () => {
  const records = [run(1, 'watch', '12-29 10:00:17'), ...['push','workflow_dispatch','workflow_run'].map((event,i) => run(2+i,'watch','12-29 08:50',{ event })), run(5,'watch','12-29 09:30',{ head_branch: 'test' })];
  const rows = compare(t('12-29 16:40'), project(records, 'schedule'));
  const tw = rows.find(r => r.day === '2026-12-29' && r.flow === 'watch');
  assert.equal(tw.observed.length, 1);
  assert.equal(tw.missing, 8);
  assert.deepEqual(tw.observed[0].possible.map(hm), ['08:17','08:37','08:57','09:27']);
  assert.equal(tw.slots.length, 9);
  assert.equal(tw.pending, 0);
});

test('先後順序限制候選，太晚、額外一筆、未過等待期都不硬算成漏跑', () => {
  const close = ['15:08','15:38','16:11','16:54'].map((s,i) => run(i+1,'close','12-29 '+s));
  const row = list => compare(end, project(list,'schedule')).find(r => r.flow === 'close');
  assert.deepEqual(row(close).observed.map(r => r.possible.map(hm)), [['15:07'],['15:37'],['16:07'],['16:37']]);
  assert.equal(row(close.slice(2)).pending, 2);
  assert.equal(row(close.slice(2)).missing, 0);
  assert.equal(row([...close, run(5,'close','12-29 17:11')]).missing, null);
  const late = compare(end, project([run(6,'care','12-29 15:41')],'schedule')).find(r => r.day === '2026-12-29' && r.flow === 'care');
  assert.equal(late.missing, null);
  assert.ok(late.observed.length);
});

test('發布只計入兩個實際成功的部署步驟，取較晚者。略過、缺步驟、錯誤時序、重跑均不代填', () => {
  const [r] = project([news], 'schedule'), result = details(r, jobs);
  assert.equal(result.both, t('12-29 14:15:06'));
  assert.equal(result.first, t('12-29 14:07:06'));
  const later = structuredClone(jobs);
  later[1].steps[0].completed_at = iso('12-29 14:20:11');
  assert.equal(details(r, later).both, t('12-29 14:20:11'));
  for (const changes of [{ conclusion: 'skipped' }, { conclusion: 'failure' }, { completed_at: null }, { completed_at: iso('12-29 14:03') }]) {
    const copy = structuredClone(jobs); Object.assign(copy[2].steps[0], changes);
    assert.equal(details(r, copy).both, null);
  }
  assert.equal(details(r, jobs.slice(0, 2)).both, null);
  assert.equal(details(r, [jobs[0],jobs[1],job('host')]).both, null);
  assert.throws(() => details(r, [{ ...jobs[0], run_id: 2 }]));
  const [again] = project([{ ...news, run_attempt: 2, run_started_at: iso('12-29 17:00') }], 'schedule');
  assert.equal(again.started, null);
});

test('實際等到 runner 的時間和 GitHub 開始時間各自保留，失敗與取消也曾觸發', () => {
  const [r] = project([run(1,'watch','12-29 11:15:10',{ conclusion: 'failure' })], 'schedule');
  assert.equal(r.started, t('12-29 11:15:10'));
  assert.equal(details(r, [{ ...job('watch'), run_id: 1, started_at: iso('12-29 13:56:37') }]).first, t('12-29 13:56:37'));
  const cancelled = run(2, 'care', '12-29 12:46:20',{ run_started_at:null, conclusion:'cancelled' });
  const care = compare(end, project([cancelled], 'schedule')).find(r => r.day === '2026-12-29' && r.flow === 'care');
  assert.equal(care.observed.length, 1);
  assert.equal(care.missing, 0);
  assert.equal(care.observed[0].started, null);
});

test('完整翻頁、只讀公開網址、只快取需要的欄位，再跑不連網。另叫的更新分表', async () => {
  const filler = Array.from({ length: 99 }, (_, i) => run(i+1,'fill','12-28 09:17'));
  const api = fake(u => {
    if (u.pathname.endsWith('jobs')) return response({ total_count: jobs.length, jobs });
    if (u.searchParams.get('event') === 'workflow_dispatch') return response(batch([run(201,'watch','12-29 08:50',{ event:'workflow_dispatch' })]));
    return response(batch(u.searchParams.get('page') === '1' ? [{ ...news, actor:{ login:'NEVER_SAVE' } }, ...filler] : [run(200,'fill','12-28 13:44')],101));
  });
  const first = await collect(api), n = api.calls.length;
  const second = await collect(api);
  assert.equal(second.calls, 0);
  assert.equal(api.calls.length, n);
  assert.equal(first.runs.length, 101);
  assert.equal(second.dispatch.length, 1);
  assert.doesNotMatch(JSON.stringify([...api.files]), /NEVER_SAVE/);
  for (const [u,o] of api.calls) {
    assert.equal(u.origin,'https://api.github.com');
    assert.match(u.pathname,/^\/repos\/ddbrown38203345-tech\/DDstock\/actions\/runs/);
    assert.doesNotMatch(JSON.stringify(o.headers), /authorization/i);
  }
  const text = report(second);
  assert.match(text,/14:06:55/);
  assert.match(text,/14:15:06/);
  assert.match(text,/89\.9/);
  assert.match(text,/8\.2/);
  assert.match(text,/workflow_dispatch/);
  assert.match(text,/1\.9\.0 前/);
  assert.match(text,/休市/);
});

test('次數用完、網路錯誤、空殼回應、翻頁遺漏和重複都不能當成沒跑', async () => {
  for (const [send, expected] of [
    [() => response({},403,0), /額度/], [() => response({},429), /額度/],
    [() => response({},503), /503/], [() => { throw new Error('NEVER_SAVE'); }, /連線/],
    [() => response({}), /資料/], [() => response(batch([news],2)), /不完整/],
    [() => response(batch([news,news])), /重複/], [() => response(batch([{ ...news, created_at:null }])), /資料/],
  ]) await assert.rejects(collect(fake(send)), expected);
});

test('後續讀不到部署資訊仍保留確定的觸發，不冒充雙站成功，額度歸零後停止', async () => {
  const api = fake(() => response(batch([news]),200,0));
  const data = await collect(api);
  assert.equal(api.calls.length, 1);
  assert.equal(data.runs.length, 1);
  assert.match(report(data),/額度/);
  assert.equal(data.runs[0].both, undefined);
  await collect(api);
  assert.equal(api.calls.length, 1);
});

test('歷史版本的第一個工作叫 build，工作未完成時不拿別的步驟完成時間補', () => {
  const [r] = project([run(3,'update','12-25 18:27:06')], 'schedule');
  const first = { ...job('build'), run_id:3, started_at:iso('12-25 18:27:16') };
  assert.equal(details(r,[first]).first,t('12-25 18:27:16'));
  assert.equal(details(r,[first]).both,null);
  const bad = structuredClone(jobs);
  bad[2].started_at = iso('12-29 14:16:00');
  assert.equal(details(project([news],'schedule')[0],bad).both,null);
});

test('逐列核對 README。依當天有效的 15:07 評估舊版，不用之後才上線的 14:30 算它遲到', () => {
  const runs = project([run(4,'close','12-29 16:11:29'),run(5,'watch','12-29 10:00:17'),run(6,'care','12-29 12:46:20')], 'schedule');
  const text = report({ at:end,runs });
  const table = text.split('## 對照時間表')[1].split('## 每個時段')[0];
  assert.equal(table.split('\n').filter(line => /^\| /.test(line)).length,12);
  assert.match(table,/14:30.+尚無.+15:07.+64\.5/);
  assert.match(table,/09:03.+57\.3/);
  assert.doesNotMatch(table,/101\.5/);
  assert.match(text,/12:46:20.+125\.3/);
  assert.match(text,/08:17～09:27.+33\.3～103\.3/);
});

test('清單中任一頁取不到、格式錯、錯時區都要停下，半份清單不能進快取', async () => {
  const many = Array.from({ length: 100 },(_,i) => run(i+1,'fill','12-28 13:02'));
  const api = fake((u,i) => i === 1 ? response(batch(many,101)) : response({},502));
  await assert.rejects(collect(api), /502/);
  assert.equal(api.files.has('ontime/schedule'),false);
  for (const row of [{ created_at:'2026-02-30T01:00:00Z' },{ run_started_at:'not-time' },{ run_attempt:0 }]) {
    await assert.rejects(collect(fake(() => response(batch([{ ...news,...row }])))),/資料/);
  }
});

test('新鮮快取少一筆也要發現。超時計算或網路中斷，不能把不完整的快取當作沒有觸發', async () => {
  const api = fake(u => u.searchParams.get('event') === 'schedule' ? response(batch([news])) :
    u.searchParams.get('event') ? response(batch([])) : response({ jobs, total_count:jobs.length }));
  await collect(api);
  api.files.get('ontime/schedule').runs.pop();
  api.get = async () => { throw new Error('no'); };
  await assert.rejects(collect(api),/連線|快取/);
});

test('每小時合計最多 55 次，連續重跑共用額度。工作細節缺漏時仍保留 59 筆排程', async () => {
  const many = Array.from({ length:59 },(_,i) => run(i+1,'watch','12-28 13:02'));
  const api = fake(u => {
    if (u.searchParams.has('event')) return response(batch(u.searchParams.get('event') === 'schedule' ? many : []));
    return response({ jobs:[{ ...job('watch'),run_id:+u.pathname.split('/').at(-2) }], total_count:1 });
  });
  const a = await collect(api);
  assert.equal(a.calls,55);
  assert.equal(a.runs.length,59);
  assert.match(a.warnings.join(''),/額度/);
  assert.equal((await collect(api)).calls,0);
  api.now = () => end + 11 * 60000;
  await assert.rejects(collect(api),/額度/);
  api.now = () => end + 61 * 60000;
  assert.equal((await collect(api)).calls,8);
});

test('一分鐘前主動收尾，讀不到細節的項目留空，不拿 workflow 完成時間代替', async () => {
  let clock = end;
  const api = fake(() => { clock += 53000; return response(batch([news])); });
  api.now = () => clock;
  const a = await collect(api);
  assert.equal(a.calls,1);
  assert.match(a.warnings.join(''), /時間上限/);
  assert.equal(a.runs[0].both,undefined);
});


test('分欄顯示開始、等執行器及排隊中。缺開始時間的觸發只有收到時間，不能補零分', () => {
  const runs = project([run(1,'watch','12-29 11:15:10'),run(2,'care','12-29 12:46:20',{ run_started_at:null, status:'queued' })],'schedule');
  runs[0].first=t('12-29 13:56:37');
  const text = report({ at:end,runs });
  assert.match(text,/11:15:10.+13:56:37.+161\.5/);
  assert.match(text,/12:46:20.+未完成/);
  assert.doesNotMatch(text,/12:46:20.+125\.3/);
});

test('沒有工作細節時不會把無法驗證的發布寫成零次上線', async () => {
  const api = fake(u => u.searchParams.has('event') ? response(batch(u.searchParams.get('event') === 'schedule' ? [news] : [])) : response({},503));
  const data = await collect(api);
  assert.equal(data.runs.length,1);
  const text = report(data);
  assert.match(text,/部分工作細節讀不到.+503/);
  assert.match(text,/14:06:55.+發布待核/);
});


test('清晨和早報的三小時區間重疊，不能把 09:42 一筆斷定成早報', () => {
  const records = [run(1,'update','12-30 09:42')], runs = project(records,'schedule');
  const pair = compare(after,runs).filter(r => r.day === '2026-12-30' && ['06:47','09:37'].includes(r.period));
  assert.ok(pair.every(r => r.missing === null));
  assert.match(report({ at:after,runs }),/09:37 .+待核/);
  const certain = compare(after,project([run(2,'update','12-30 07:22'),...records],'schedule')).filter(r => r.day === '2026-12-30' && ['06:47','09:37'].includes(r.period));
  assert.deepEqual(certain.map(g => g.observed[0].possible.map(hm)),[['06:47'],['09:37']]);
});

test('跨台灣日重新抓到已完成狀態，就不能沿用上一輪尚未部署的快取', async () => {
  let done = false;
  const api = fake(u => {
    if (u.searchParams.get('event') === 'workflow_dispatch') return response(batch([]));
    if (u.searchParams.get('event') === 'schedule') return response(batch([{ ...news, status:done ? 'completed' : 'in_progress' }]));
    return response({ total_count:done ? 3 : 2, jobs:done ? jobs : jobs.slice(0,2) });
  });
  api.now = () => t(done ? '12-30 00:01' : '12-29 23:59');
  assert.equal((await collect(api)).runs[0].both,null);
  done = true;
  assert.equal((await collect(api)).runs[0].both,t('12-29 14:15:06'));
});

test('工作細節額度不足時，先查排程發布，再查另外叫的更新', async () => {
  const api = fake((u,i) => {
    if (u.searchParams.get('event') === 'schedule') return response(batch([news]));
    if (u.searchParams.get('event') === 'workflow_dispatch') return response(batch([run(8,'update','12-29 16:11',{ event:'workflow_dispatch' })]));
    return response({ jobs,total_count:3 },200,0);
  });
  const data = await collect(api);
  assert.equal(data.runs[0].both,t('12-29 14:15:06'));
  assert.equal(data.dispatch[0].both,undefined);
  assert.equal(data.calls,3);
});


test('交易日曆只列出前後兩筆，缺日不能判定休市。只有明確的休市紀錄才能確認', () => {
  const trading = ['2027-04-12','2027-04-14'];
  assert.equal(market('2027-04-13',{ trading }), '待核');
  assert.equal(market('2027-04-13',{ trading, holidays:[['2027-04-13','暫停交易',1]] }), '休市');
});

test('對照 README 分清 GitHub 開始和主要工作開跑，首筆缺工作資料時不能用第二筆取代', () => {
  const runs = project([run(1,'watch','12-29 09:01'), run(2,'watch','12-29 10:20')],'schedule');
  runs[0].first = t('12-29 10:15');
  runs[1].first = t('12-29 11:05');
  const line = () => report({ at:end,runs }).split('\n').find(s => s.includes('台股 09:03'));
  assert.match(line(),/工作開跑.+晚 72\.0 分/);
  assert.match(line(),/GitHub 開始.+0 天比起點晚/);
  delete runs[0].first;
  assert.match(line(),/工作開跑.+無法確認/);
  assert.doesNotMatch(line(),/晚 122\.0 分/);
});

test('14 天第一日凌晨收到昨天的排程，不能塞進今天晚上的班，發布表也不收', () => {
  const at = Date.parse('2027-01-18T06:47:00+08:00'); // 1/5 是第一天，1/4 週一
  const record = (id,flow,time) => {
    const created = Date.parse('2027-01-05T' + time + '+08:00');
    return { id, flow, created, started:created, state:'成功' };
  };
  const runs = [record(801,'update','00:23'),record(802,'watch','00:10'),record(803,'update','07:10'),record(804,'watch','09:01')];
  const rows = compare(at,runs).filter(g => g.day === '2027-01-05');
  assert.deepEqual(rows.flatMap(g => g.observed.map(r => r.id)),[803,804]);
  assert.ok(rows.every(g => g.missing !== null));
  assert.equal(rows.find(g => g.period === '21:23').missing,1);
  assert.equal(rows.find(g => g.period === '美股').missing,3);
  assert.doesNotMatch(report({ at,runs }),/runs\/80[12]\)/);
  // 視窗內的跨日延遲，仍要回到前一日的排程。
  const delayed = project([run(805,'update','12-30 00:23')],'schedule');
  const kept = compare(after,delayed).filter(g => g.observed.length);
  assert.deepEqual(kept.map(g => [g.day,g.period,g.missing]),[['2026-12-29','21:23',0]]);
  assert.match(report({ at:after,runs:delayed }),/12-29 .+ 21:23 .+12-30 00:23:00.+180\.0/);
});

test('第一天逢 1.9.0 改版，跨過 18:42 才開始的更新仍以原時段分版', () => {
  const at = Date.parse('2027-01-10T12:00:00+08:00');
  const runs = project([run(1,'update','12-28 19:10'),run(2,'update','12-28 21:59')],'schedule');
  const rows = compare(at,runs).filter(g => g.day === '2026-12-28' && g.observed.length);
  assert.deepEqual(rows.map(g => [g.period,g.modern,g.observed[0].id]),[['17:43',false,1],['21:23',true,2]]);
});

test('後一筆只能是早報，反推 09:42 第一筆必為清晨，不可把兩筆都塞進早報', () => {
  const runs = project([run(2,'update','12-30 10:12'),run(1,'update','12-30 09:42')],'schedule');
  const pair = compare(after,runs).filter(g => g.day === '2026-12-30' && ['06:47','09:37'].includes(g.period));
  assert.deepEqual(pair.map(g => [g.missing,g.observed.map(r => r.id)]),[[0,[1]],[0,[2]]]);
  assert.deepEqual(pair.map(g => g.observed[0].possible.map(hm)),[['06:47'],['09:37']]);
  const chain = project([run(1,'update','12-30 09:42'),run(2,'update','12-30 12:37'),run(3,'update','12-30 12:45')],'schedule');
  const bound = compare(after,chain).filter(g => g.observed.length);
  assert.deepEqual(bound.map(g => [g.period,g.observed.map(r => r.id)]),[['06:47',[1]],['09:37',[2]],['12:37',[3]]]);
});

test('仍有歧義或完全未配對時，分開列出收到的紀錄，不假定某一班有跑或沒跑', () => {
  const runs = project([run(1,'update','12-30 09:42'),run(2,'update','12-30 12:59')],'schedule');
  const rows = compare(after,runs).filter(g => g.day === '2026-12-30');
  const morning = rows.filter(g => ['06:47','09:37'].includes(g.period));
  assert.ok(morning.every(g => g.missing === null && !g.observed.length));
  assert.deepEqual(rows.flatMap(g => g.observed.map(r => r.id)).sort(),[1,2]);
  assert.equal(rows.find(g => g.period === '12:37').missing,0);
  const text = report({ at:after,runs });
  for (const name of ['06:47','09:37']) assert.ok(text.includes('| 12-30 | update | ' + name + ' | 待核 | 待核 |'));
  assert.match(text,/\| 12-30 \| update \| 待核.*09:42:00/);
  const early = compare(after,project([run(3,'update','12-30 00:24')],'schedule')).filter(g => g.day === '2026-12-30');
  assert.equal(early.find(g => g.period === '未配對')?.observed[0].id,3);
  assert.equal(early.find(g => g.period === '21:23').observed.length,0);
});
