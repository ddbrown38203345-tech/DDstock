// 搜尋：代號、名稱、俗名、英文都找得到，打錯時給最接近的
import test from 'node:test'; import assert from 'node:assert/strict';
import { finder, norm } from '../web/core/find.js';

const L = finder([
  { id: '2330', name: '台積電', amt: 900, kind: 'tw' }, { id: '2454', name: '聯發科', amt: 300, kind: 'tw' }, { id: '2303', name: '聯電', amt: 80, kind: 'tw' }, { id: '2317', name: '鴻海', amt: 200, kind: 'tw' }, { id: '2891', name: '中信金', amt: 20, kind: 'tw' },
  { id: '0050', name: '元大台灣50', amt: 60, kind: 'tw' }, { id: '00878', name: '國泰永續高股息', amt: 30, kind: 'tw' }, { id: '0056', name: '元大高股息', amt: 25, kind: 'tw' }, { id: 'TSM', name: '台積電 ADR', kind: 'us' }, { id: 'NVDA', name: '輝達', kind: 'us' },
  { id: 'TWII', name: '加權指數', kind: 'index', key: 'i-TWII' }, { id: 'mem', name: '記憶體', kind: 'theme', key: 't-mem' }, { id: 'risk', name: '風控工具', kind: 'page', more: '停損 股數' },
]), ids = (q, o) => L.search(q, o).hits.map(x => x.id);

test('寫法不同都看成一樣：臺和台、全形和半形、大小寫、.TW', () => { assert.equal(norm(' 臺積電 '), '台積電'); assert.equal(norm('２３３０．ＴＷ'), '2330'); assert.equal(norm('6488.two'), '6488'); assert.equal(norm(null), ''); });
test('代號、名稱、俗名、英文名都找得到，最像的排最前面', () => {
  for (const q of ['2330', '台積電', '臺積電', '2330.TW', '２３３０', '護國神山', 'tsmc']) assert.equal(ids(q)[0], '2330', q); assert.equal(ids('發哥')[0], '2454'); assert.equal(ids('nvidia')[0], 'NVDA'); assert.equal(ids('大盤')[0], 'TWII'); assert.equal(ids('DRAM')[0], 'mem'); assert.equal(ids('停損')[0], 'risk'); assert.equal(ids('2330 台積電')[0], '2330');
  assert.deepEqual(ids('聯'), ['2454', '2303'], '一樣像的照成交金額排'); assert.deepEqual(ids('高股息').slice(0, 2), ['0056', '00878'], '俗名完全相同的先'); assert.deepEqual(ids('台積', { kinds: ['us'] }), ['TSM']); assert.equal(ids('台', { limit: 1 }).length, 1); assert.deepEqual(L.search('   '), { hits: [], near: [] });
});
test('名稱開頭和另一檔一樣時，從清單選的「名稱 代號」還是認得回自己', () => {
  const E = [['0050', '元大台灣50'], ['00631L', '元大台灣50正2'], ['00632R', '元大台灣50反1'], ['00636', '國泰中國A50'], ['00636K', '國泰中國A50+U'], ['00655L', '國泰中國A50正2'], ['00668', '國泰美國道瓊'], ['00668K', '國泰美國道瓊+U'], ['00687B', '國泰20年美債'], ['00687C', '國泰20年美債+櫃U'], ['00984A', '主動安聯台灣高息'], ['0056', '元大高股息'], ['2330', '台積電'], ['TSM', '台積電 ADR']].map(([id, name], i) => ({ id, name, amt: 100 - i, kind: /^\d/.test(id) ? 'tw' : 'us' })), F = finder(E);
  for (const x of E) for (const q of [`${x.name} ${x.id}`, `${x.id} ${x.name}`, x.id, x.name, `${x.name}　${x.id.toLowerCase()}`]) assert.equal(F.pick(q)?.id, x.id, q);
  for (const q of ['元大台灣50反1 0050', '台積電 0056', '0050 元大高股息']) assert.equal(F.pick(q), null, `${q}：名稱和代號對不起來時不亂猜`);
});
test('打錯字時列出最接近的；差太多就不亂猜', () => { const r = L.search('台積店'); assert.deepEqual(r.hits, []); assert.equal(r.near[0].id, '2330'); assert.equal(L.search('2339').near[0].id, '2330'); assert.ok(r.near.length <= 3); assert.deepEqual(L.search('完全無關的字'), { hits: [], near: [] }); assert.deepEqual(L.search('99'), { hits: [], near: [] }); });
test('輸入框：完全相同或只剩一個可能才採用，不確定就讓使用者選', () => { assert.equal(L.pick('台積電').id, '2330'); assert.equal(L.pick('鴻').id, '2317', '只有一個可能'); assert.equal(L.pick('聯'), null); assert.equal(L.pick('大盤'), null, '指數不能拿來記買賣'); assert.equal(L.pick(''), null); assert.equal(L.pick('沒有這檔'), null); assert.equal(L.pick('nvda').id, 'NVDA'); });
test('奇怪的輸入不會出錯', () => { for (const q of ['(', '[', '\\', '*', '<script>', '😀', '　', 'constructor', '__proto__']) { assert.doesNotThrow(() => L.search(q)); assert.doesNotThrow(() => L.pick(q)); } });
