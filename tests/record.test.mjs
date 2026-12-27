// 每月的資料檢查紀錄：一個月只記一段、最新的在上面、示意資料不記、公開的檔案不放行情
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HEAD, add, entry, has } from '../scripts/record.mjs';

const M = { asOf: '2027-01-29', official: { all: [1200, 2300] }, index: { close: 12345.67 } }, S = { cols: ['id', 'ind', 'c'], rows: [['1101', '水泥', 987.65], ['2330', '半導體', 1], ['0050', 'ETF', 2]] }, H = { at: '2027-01-31T17:00:00.000Z', n: 60, warn: [['有漏掉的日子', '2 檔：1101、\n<b>2330</b>'], ['沒有說明的', '']] };
test('月份用台灣時間算；寫得出幾項、幾檔、要留意什麼；不放行情', () => {
  const e = entry({ M, S, H, ver: '1.8.0' }); assert.equal(e.month, '2027-02'); assert.match(e.text, /^2027\/02\/01 01:00 檢查，版本 1\.8\.0，資料日 2027-01-29。/); assert.match(e.text, /檢查 60 項，沒有不合格，2 項要留意/); assert.match(e.text, /個股 2 檔、ETF 1 檔。十年股價換成官方資料的 1,200／2,300 檔/);
  assert.match(e.text, /要留意：有漏掉的日子（2 檔：1101、 b 2330 \/b）/); assert.match(e.text, /要留意：沒有說明的$/); assert.doesNotMatch(e.text, /987|12345|12,345/); assert.ok(!entry({ M: { ...M, official: undefined }, S, H, ver: '1' }).text.includes('十年股價'));
});
test('示意資料、少了檔案就不記；太長的切短', () => { assert.equal(entry({ M: { ...M, demo: true }, S, H }), null); assert.equal(entry({ M, S, H: null }), null); assert.ok(entry({ M, S, H: { ...H, warn: [['甲', '乙'.repeat(500)]] }, ver: '1' }).text.length < 300); });
test('一個月只有一段，新的加在上面，舊的一個字都不動', () => {
  const a = add(HEAD, { month: '2027-01', text: '第一段' }), b = add(a, { month: '2027-02', text: '第二段' }); assert.ok(a.startsWith(HEAD.trimEnd())); assert.equal(add(b, { month: '2027-01', text: '重複' }), null); assert.ok(has(b, '2027-02') && !has(b, '2027-12')); assert.ok(b.indexOf('2027 年 2 月') < b.indexOf('2027 年 1 月')); assert.ok(b.endsWith(a.slice(a.indexOf('\n## 2027 年 1 月')))); assert.throws(() => add(a, { month: 'x', text: 'y' }));
});
test('只有存紀錄的那一步能寫進專案；存不進去不算更新失敗', () => { const y = readFileSync(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8'), [before, job] = y.split('\n  record:\n'); assert.ok(job); assert.doesNotMatch(before, /contents: write/); assert.match(job, /continue-on-error: true/); assert.match(job, /contents: write/); assert.doesNotMatch(job, /secrets\./); assert.doesNotMatch(y, /run:.*\$\{\{ needs\.data\.outputs\.record/); });
