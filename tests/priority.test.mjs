import test from 'node:test';
import assert from 'node:assert/strict';
import { health, stance } from '../web/core/health.js';

const row = (id, w = '', price = 100) => ({ id, name: '示意' + id, price, known: true, w, value: 1000, stop: 95 });
const check = rows => health({ rows }).list.filter(x => x.lv === 'critical');

test('急件沿用健檢的停損點和交易限制，各檔各自連回詳情', () => {
  const alerts = check([row('1201', 'near', 95), row('1202', 'notice alter'), row('1203', 'stop punish', 90), row('1204', 'tv')]);
  assert.deepEqual(alerts.map(x => x.k), ['hit', 'flag']);
  assert.deepEqual(alerts[0].items.map(x => x.id), ['1201', '1203']);
  assert.deepEqual(alerts[1].items.map(x => [x.id, x.reason]), [['1202', '全額交割'], ['1203', '停止交易、處置']]);
  assert.match(alerts[1].why, /示意1202（全額交割）/);
  assert.doesNotMatch(alerts[1].why, /示意1204/);
  assert.equal(check([row('1201', 'notice near'), row('1202', 'fresh')]).length, 0);
});
test('沒有報價，不能拿成本代替收盤價觸發停損；有交易限制仍須提示', () => {
  const x = { ...row('1201', '', 94), known: false };
  assert.equal(check([x]).length, 0);
  assert.deepEqual(check([{ ...x, w: 'alter' }]).map(a => a.k), ['flag']);
  assert.equal(check([row('1203', '', null)]).length, 0);
  assert.equal(check([]).length, 0);
  for (const bad of [x, { ...x, known: true, row: { c: null } }, row('1203', '', null), row('1204', '', Infinity)]) {
    assert.equal(stance(bad).k, 'unknown');
    const h = health({ rows: [bad, row('1205')], capital: 10000 });
    assert.equal(h.open, null);
    assert.equal(h.openPct, null);
    assert.equal(h.list.find(a => a.k === 'all').ok, null);
    assert.equal(h.list.find(a => a.k === 'quote').ok, false);
  }
});
