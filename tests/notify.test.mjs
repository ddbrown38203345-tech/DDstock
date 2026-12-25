// 提醒與手機推播：判斷、只送一次、紀錄裡不洩漏內容
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { hit, say, now, clean, gap, refit, refitMemo } from '../web/core/alarm.js';
import { merge } from '../web/core/merge.js';
import { ID } from '../web/core/backup.js';
import { decide, parseAlerts } from '../scripts/notify.mjs';

const r = { id: '2330', name: '台積電', c: 100, chg: -6, vr: 2.5, d20: 1, d60: -2, d240: null }, day = v => /^\d{4}-/.test(v || '');
test('提醒種類：價位、漲跌幅、爆量、跌破均線；沒有資料不算發生', () => { const h = (op, p) => hit({ op, p }, r); assert.deepEqual([h('up', 100), h('up', 101), h('dn', 100), h('dn', 99), h('pd', 5), h('pd', 7), h('pu', 1), h('vol', 2), h('vol', 3), h('ma', 60), h('ma', 20), h('ma', 240)], [true, false, true, false, true, false, false, true, false, true, false, false]); assert.equal(hit({ op: 'constructor', p: 1 }, r), false); assert.equal(hit({ op: 'up', p: 1 }, undefined), false); });
test('提醒的說法', () => { assert.equal(say({ op: 'pd', p: 5 }), '單日跌 5% 以上'); assert.equal(say({ op: 'ma', p: 60 }), '跌破季線'); assert.equal(now({ op: 'ma', p: 60 }, r), '收盤低於季線 2%'); assert.equal(gap({ op: 'up', p: 110 }, r), '還差 10.0%'); });
test('存檔格式檢查', () => { assert.deepEqual(clean({ id: '2330', op: 'ma', p: 60, at: '2026-01-02' }, ID, day), { id: '2330', op: 'ma', p: 60, at: '2026-01-02' }); assert.equal(clean({ id: '2330', op: 'ma', p: 33 }, ID, day), null); assert.equal(clean({ id: '<x>', op: 'up', p: 1 }, ID, day), null); assert.equal(clean({ id: '2330', op: 'toString', p: 1 }, ID, day), null); assert.equal(parseAlerts('{').bad, true); });
const M = (o = {}) => ({ asOf: '2026-12-24', light: { name: '紅燈', level: 0, score: 22, max: 10, since: 44, ...o }, index: { close: 38040.02, chg: 2.06 }, signals: [{ side: 'risk', on: true, name: '跌破季線' }] });
test('同一天只送一次摘要；價位提醒剛發生才送；停損每天提醒', () => {
  const a = { al: [{ id: '2330', op: 'dn', p: 105 }, { id: '2330', op: 'pd', p: 5 }], st: [{ id: '2330', p: 101 }] }, x = decide({ market: M(), rows: [r], ...a }); assert.equal(x.out.length, 3); assert.match(x.out[0].text, /紅燈（22 分）：股票最多放資金的 10%/); assert.match(x.out[1].text, /跌到 105[\s\S]*單日跌 5% 以上/); assert.equal(x.out[2].pri, 5);
  assert.equal(decide({ market: M(), rows: [r], ...a, sent: x.sent }).out.length, 0); const y = decide({ market: { ...M(), asOf: '2026-12-25' }, rows: [r], ...a, sent: x.sent }); assert.equal(y.out.length, 3); assert.doesNotMatch(y.out[1].text, /跌到 105/); assert.match(decide({ market: M({ since: 1 }), rows: [r] }).out[0].text, /燈號改變/);
});
test('實際送出：內容到得了，公開紀錄裡看不到股票與主題；沒設定就不送', async () => {
  const got = [], s = createServer((q, a) => { let b = ''; q.on('data', c => b += c).on('end', () => { got.push([q.method, q.url, q.headers['x-title'], b]); a.end('{}'); }); }).listen(0, '127.0.0.1'); await new Promise(f => s.once('listening', f)); const d = mkdtempSync(tmpdir() + '/dd-'); writeFileSync(d + '/market.json', JSON.stringify(M())); writeFileSync(d + '/us.json', '{"rows":[]}'); writeFileSync(d + '/stocks.json', JSON.stringify({ cols: Object.keys(r), rows: [Object.values(r)] }));
  const run = env => new Promise(f => { const p = spawn(process.execPath, ['scripts/notify.mjs'], { env: { ...process.env, OUT_DIR: d, CACHE_DIR: d, NTFY_URL: `http://127.0.0.1:${s.address().port}`, NTFY_TOPIC: '', ...env } }); let o = ''; p.stdout.on('data', c => o += c); p.on('close', () => f(o)); });
  assert.match(await run({}), /不送手機推播/); assert.match(await run({ NTFY_TOPIC: 'short' }), /10 到 64/); assert.equal(got.length, 0);
  const o = await run({ NTFY_TOPIC: 'dd-abcdefgh1234', DD_ALERTS: JSON.stringify({ al: [{ id: '2330', op: 'dn', p: 105 }] }) }); assert.match(o, /已送出 2 則/); assert.doesNotMatch(o, /台積電|2330|abcdefgh/); assert.equal(got[1][1], '/dd-abcdefgh1234'); assert.match(got[1][3], /台積電/); assert.deepEqual(JSON.parse(readFileSync(d + '/notify.json', 'utf8')), { day: '2026-12-24', on: ['2330|dn|105'] }); s.close();
});

test('設好停損之後股票才分割或減資：價位換算成現在的股數，不會誤報跌破停損', () => {
  const r = { id: '0050', name: '元大台灣50', c: 50, sp: [['2026-06-18', 0.25]] }, on = '2026-12-24';
  assert.equal(refit(160, '2026-01-05', r, on), 40); assert.equal(refit(300, '2026-01-05', r, on), 75, '目標價'); assert.equal(refit(40, '2026-06-18', r, on), 40, '分割之後設的'); assert.equal(refit(160, '', r, on), 160, '不知道哪天設的就不動'); assert.equal(refit(null, '2026-01-05', r, on), null); assert.equal(refit(160, '2026-01-05', null, on), 160);
  assert.equal(refit(40, '2026-06-10', r, on), 40, '停止交易那幾天設的，已經填新價位'); assert.equal(refit(160, '2026-06-10', r, on), 40, '停止交易那幾天設的，填的是舊價位');
  assert.equal(refit(160, '2026-01-05', r, '2026-06-17'), 160, '分割日還沒到'); assert.equal(refit(8, '2026-01-05', { c: 18.4, sp: [['2026-11-05', 1.8449]] }, on), 14.76, '減資');
  const m = { asOf: on, light: { level: 2, name: '黃燈', title: '', max: 60, since: 5, score: 50 }, signals: [], index: { close: 1, chg: 0 } }, st = [{ id: '0050', p: 160, at: '2026-01-05' }], al = [{ id: '0050', op: 'dn', p: 160, at: '2026-01-05' }, { id: '0050', op: 'pd', p: 5, at: '2026-01-05' }];
  assert.equal(decide({ market: m, rows: [r], st, al }).out.length, 1, '只有每天的燈號'); assert.equal(decide({ market: m, rows: [{ ...r, c: 39 }], st, al }).out.length, 3); assert.equal(parseAlerts(JSON.stringify({ st: [{ id: '0050', p: 160, at: '2026-01-05' }] })).st[0].at, '2026-01-05');
});
test('分割後自動換算的停損，不會蓋掉使用者在別台較晚改的', () => {
  const r = { c: 40, sp: [['2026-06-18', 0.25]] }, on = '2026-12-25', at = d => Date.parse(d + 'T10:00:00+08:00'), old = { stop: 160, target: 300, why: '看好', u: at('2026-01-05') }, auto = refitMemo(old, r, on), S = (m, t) => ({ data: { memo: { 2327: m } }, t: { memo: t } });
  assert.deepEqual([auto.stop, auto.target, auto.why], [40, 75, '看好']); assert.equal(refitMemo(auto, r, on), auto, '不會再換算第二次'); assert.equal(refitMemo(old, r, '2026-06-01'), old, '分割日還沒到');
  const edit = { stop: 45, target: 90, why: '改過', u: at('2026-07-01') }; assert.equal(merge(S(auto, at(on)), S(edit, at('2026-07-01'))).out.data.memo[2327].stop, 45, '分割後改的算新'); assert.equal(merge(S(auto, at(on)), S(old, at('2026-01-05'))).out.data.memo[2327].stop, 40, '別台還是舊的就一起換算');
});
