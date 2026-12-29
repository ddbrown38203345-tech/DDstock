// 盤中一直顧到收盤，和收盤後等資料到齊：時間表、休市、只叫一次
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { END, NIGHT, OPEN, late, minOf, next, watch, watchUS } from '../scripts/watch.mjs'; import { HAND, SHIFTS, called, look, ready, relay, shiftOf } from '../scripts/ready.mjs';

const D = '2026-12-28', ms = (hm, d = D) => Date.parse(`${d}T${hm}:00+08:00`), clock = start => { let t = ms(start); return { now: () => t, rest: async w => { t += w; } }; };
test('時間表：開盤前等著，每 5 分鐘查停損、每 10 分鐘換快照，收盤後再換一次就結束', () => {
  assert.equal(minOf(ms('09:03')), OPEN); assert.deepEqual(next({ m: 500 }), { wait: 43 }); assert.deepEqual(next({ m: OPEN }).act, ['stop']); assert.deepEqual(next({ m: 566, stop: 543 }).act, ['stop', 'board']); assert.deepEqual(next({ m: 570, stop: 566, board: 566 }).act, []); assert.deepEqual(next({ m: 834, stop: 833, board: 830 }).act, ['board']);
  assert.ok(next({ m: END }).over); assert.ok(next({ m: 600, live: false }).over); assert.ok(!next({ m: 570, live: false }).over, '09:40 之前報價可能還沒到'); assert.ok(!next({ m: 700, live: null }).over, '查不到不當作休市');
});
test('從早上跑到收盤：查停損約 60 次、換快照約 28 次，最後一次在 13:54 以後', async () => {
  const c = clock('08:17'), did = [], n = await watch({ ...c, run: k => did.push([k, minOf(c.now())]), trading: async () => true, log() {} }), stop = did.filter(x => x[0] === 'stop'), board = did.filter(x => x[0] === 'board');
  assert.equal(stop[0][1], OPEN); assert.ok(n.stop >= 57 && n.stop <= 60, `${n.stop}`); assert.ok(n.board >= 27 && n.board <= 29, `${n.board}`); assert.ok(board.at(-1)[1] >= 834); assert.ok(minOf(c.now()) < END);
  for (let i = 1; i < stop.length; i++) assert.ok(stop[i][1] - stop[i - 1][1] <= 6);
});
test('休市就早早結束；太晚叫醒、週末都不做事', async () => {
  let c = clock('08:57'), n = await watch({ ...c, run() {}, trading: async () => false, log() {} }); assert.ok(minOf(c.now()) <= 581); assert.ok(n.stop < 10);
  c = clock('14:30'); n = await watch({ ...c, run: () => assert.fail('收盤了'), trading: async () => assert.fail('不用查'), log() {} }); assert.deepEqual(n, { stop: 0, board: 0 });
  c = { ...clock('10:00'), now: () => ms('10:00', '2026-12-27') }; assert.deepEqual(await watch({ ...c, run: () => assert.fail('週末'), trading: async () => true, log() {} }), { stop: 0, board: 0 });
});

test('晚上顧美股：開盤前等著，每 10 分鐘換一次，半夜 00:45 結束；休市的 23:20 就停', async () => {
  let c = clock('21:07'), did = [], n = await watchUS({ ...c, run: k => did.push([k, late(c.now())]), trading: async () => late(c.now()) >= 1355, log() {} }); assert.ok(did.every(x => x[0] === 'us')); assert.ok(did[0][1] >= 1355 && did[0][1] < 1366, `${did[0][1]}`); assert.equal(n, did.length); assert.ok(n >= 12 && n <= 14, `${n}`); assert.ok(late(c.now()) >= NIGHT.until);
  c = clock('22:10'); n = await watchUS({ ...c, run: () => assert.fail('休市'), trading: async () => false, log() {} }); assert.equal(n, 0); assert.ok(late(c.now()) <= NIGHT.know + 10);
  c = clock('01:00'); assert.equal(await watchUS({ ...c, run: () => assert.fail('太晚了'), trading: async () => true, log() {} }), 0);
});

const run = (o = {}) => ({ event: 'workflow_dispatch', conclusion: null, created_at: new Date(ms('15:50')).toISOString(), ...o });
test('今天收盤後叫過了沒：只算手動叫的、今天 14:30 以後的、沒有失敗的', () => { assert.ok(called([run()], D)); assert.ok(!called([run({ event: 'schedule' })], D)); assert.ok(!called([run({ conclusion: 'failure' })], D)); assert.ok(!called([run({ created_at: new Date(ms('09:00')).toISOString() })], D)); assert.ok(!called([], D)); });
test('資料到齊才叫更新，只叫一次；到 18:00 還沒齊就交給固定的那一次', async () => {
  const go = async (start, see, runs = []) => { const c = clock(start), sent = [], r = await ready({ repo: 'a/b', token: 't', ...c, see: async () => see(minOf(c.now())), log() {}, get: async (u, o) => { if (o.method === 'POST') { sent.push([u.split('/workflows/')[1], o.body]); return new Response(null, { status: 204 }); } return Response.json({ workflow_runs: runs }); } }); return [r, sent, minOf(c.now())]; };
  assert.deepEqual(await go('15:10', m => ({ open: true, otc: m >= 930, inst: m >= 950 })), ['start', [['update.yml/dispatches', '{"ref":"main"}']], 950]);
  const [r, sent, m] = await go('15:10', () => ({ open: true, otc: true, inst: false })); assert.equal(r, ''); assert.equal(sent.length, 0); assert.ok(m <= 1080 && m > 1060);
  assert.deepEqual((await go('15:10', () => ({ open: false }))).slice(0, 2), ['', []], '今天休市'); assert.deepEqual((await go('16:10', () => ({ open: true, otc: true, inst: true }), [run()])).slice(0, 2), ['', []], '已經叫過');
});
test('一天三段：清晨等證交所、收盤後等法人、晚上等融資；星期六只看清晨，星期日不用', async () => {
  const at = (hm, d) => shiftOf(ms(hm, d)); assert.equal(at('04:37'), 'dawn'); assert.equal(at('05:50', '2026-12-26'), 'dawn'); assert.equal(at('15:07'), 'close'); assert.equal(at('16:07', '2026-12-26'), null); assert.equal(at('20:07'), 'night'); assert.equal(at('05:50', '2026-12-27'), null); assert.equal(at('12:00'), null); assert.equal(at('08:25'), null, '太晚了，交給固定的那一次');
  for (const s of Object.values(SHIFTS)) assert.ok(s.until > s.from && /^\d\d:\d\d$/.test(s.next));
  assert.ok(called([run({ created_at: new Date(ms('06:10')).toISOString() })], D, 'dawn')); assert.ok(!called([run({ created_at: new Date(ms('15:50')).toISOString() })], D, 'night'));
  const c = clock('04:40'), sent = [], r = await ready({ repo: 'a/b', token: 't', ...c, see: async (d, { shift }) => ({ open: null, tse: shift === 'dawn' && minOf(c.now()) >= 340 }), log() {}, get: async (u, o) => o.method === 'POST' ? (sent.push(minOf(c.now())), new Response(null, { status: 204 })) : Response.json({ workflow_runs: [] }) }); assert.equal(r, 'start'); assert.equal(sent.length, 2); assert.ok(sent[0] >= 340 && sent[0] <= 350, `${sent[0]}`);
  assert.equal(minOf(c.now()), HAND, '留到 08:50 才叫盤中那支');
});
test('清晨那支順手叫盤中那支：等到 08:50；已經有一個在等就不叫；週末不叫；證交所連不上也照叫', async () => {
  const go = async (start, runs, d = D) => { let t = ms(start, d); const sent = [], r = await relay({ now: () => t, rest: async w => { t += w; }, log() {}, api: async (p, m, b) => { if (m === 'POST') sent.push([p, b.ref]); return { workflow_runs: runs }; } }); return [r, sent, minOf(t)]; }, w = (status, hm, d = D) => ({ status, created_at: new Date(ms(hm, d)).toISOString() });
  assert.deepEqual(await go('06:10', []), ['watch', [['watch.yml/dispatches', 'main']], HAND]); assert.deepEqual((await go('06:10', [w('in_progress', '08:20')])).slice(0, 2), ['', []]); assert.deepEqual((await go('06:10', [w('queued', '08:40')])).slice(0, 2), ['', []]);
  assert.equal((await go('06:10', [w('completed', '08:20'), w('in_progress', '21:37', '2026-12-27')]))[0], 'watch', '昨天的、做完的不算'); assert.deepEqual(await go('06:10', [], '2026-12-26'), ['', [], 370]);
  const c = clock('05:30'), sent = [], r = await ready({ repo: 'a/b', token: 't', ...c, see: async () => { throw new Error('斷線'); }, log() {}, get: async (u, o) => o.method === 'POST' ? (sent.push(u.split('/workflows/')[1]), new Response(null, { status: 204 })) : Response.json({ workflow_runs: [] }) }); assert.equal(r, ''); assert.deepEqual(sent, ['watch.yml/dispatches']);
});
test('看資料到了沒：日期對得上才算；上櫃還沒到就不用三大法人的次數；連不上當作還沒', async () => {
  const spark = { spark: { result: [{ symbol: '^TWII', response: [{ meta: { gmtoffset: 28800, regularMarketPrice: 10, regularMarketTime: ms('13:30') / 1e3, previousClose: 9 }, timestamp: [ms('09:00') / 1e3, ms('13:30') / 1e3], indicators: { quote: [{ close: [9, 10] }] } }] }] } }, get = date => async u => u.includes('spark') ? spark : [{ Date: date }];
  assert.deepEqual(await look(D, { get: get('1151228'), inst: async () => ({ [D]: {} }) }), { open: true, otc: true, inst: true }); assert.deepEqual(await look(D, { get: get('1151224'), inst: () => assert.fail('先不用查') }), { open: true, otc: false, inst: false });
  assert.deepEqual(await look('2026-12-25', { get: get('1151224') }), { open: false, otc: false, inst: false });
  assert.deepEqual(await look('2026-12-29', { shift: 'dawn', get: get('1151228') }), { open: null, tse: true }); assert.deepEqual(await look('2026-12-29', { shift: 'dawn', get: get('1151224') }), { open: null, tse: false }, '證交所還沒換成前一個交易日的'); let k = 0; assert.deepEqual(await look('2026-12-29', { shift: 'dawn', get: async u => u.includes('spark') ? spark : [{ Date: ++k === 9 ? '1151224' : '1151228' }] }), { open: null, tse: false }, '有一台伺服器還是舊檔，就再等'); assert.deepEqual(await look(D, { shift: 'night', get: get('1151228'), margin: async () => ({ [D]: 1 }) }), { open: true, margin: true }); assert.deepEqual(await look(D, { shift: 'night', get: get('1151228'), margin: async () => ({ '2026-12-24': 1 }) }), { open: true, margin: false }); assert.deepEqual(await look(D, { get: async () => { throw new Error('斷線'); } }), { open: null, otc: false, inst: false });
});
test('流程檔：盤中那支顧得到收盤、一次只跑一個；收盤後那支叫得動更新', () => {
  const w = readFileSync(new URL('../.github/workflows/watch.yml', import.meta.url), 'utf8'), c = readFileSync(new URL('../.github/workflows/close.yml', import.meta.url), 'utf8');
  assert.match(w, /run: node scripts\/watch\.mjs/); assert.ok(+w.match(/timeout-minutes: (\d+)/)[1] >= END - (8 * 60 + 17)); assert.match(w, /cancel-in-progress: false/); assert.match(w, /always\(\) && steps\.check/); assert.match(c, /actions: write/); assert.doesNotMatch(c, /secrets\./, '不需要任何密鑰'); assert.match(c, /ready\.mjs/); assert.ok(+c.match(/timeout-minutes: (\d+)/)[1] >= HAND - SHIFTS.dawn.from + 60);
  // 每一段的排程，早到最多等一小時、晚到一個半小時也還來得及
  const slots = [...c.matchAll(/- cron: '([\d,]+) ([\d,]+) /g)].flatMap(x => x[2].split(',').flatMap(h => x[1].split(',').map(m => (+h + 8) % 24 * 60 + +m))); for (const [k, s] of Object.entries(SHIFTS)) assert.ok(slots.filter(t => t >= s.from - 60 && t + 90 <= s.until).length >= 3, k);
});
