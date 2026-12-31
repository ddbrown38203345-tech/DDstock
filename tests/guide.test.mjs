// 小精靈說的話：照數字說，不猜漲跌；危險的先講
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ASKS, TIPS, TIMES, helpOf, guard, liveGuard, mood, moodNow, stand, tall, daily as quizDay, scene as mode, nextUpdate } from '../web/core/guide.js';
import { health } from '../web/core/health.js';
import { TERMS } from '../web/core/terms.js';
import { addDays } from '../web/core/dates.js';

const M = (score, o = {}) => ({ asOf: '2026-12-28', light: { score, level: 1, hist: [60, 1, 2, 3, 4, score].map((s, i) => ['2026-12-2' + i, 1, s]) }, updown: [500, 500], index: { chg: 0.1 }, indices: [], signals: [], ...o });
test('市場情緒：分界和市場溫度一樣，說得出和五天前差多少', () => {
  assert.deepEqual([70, 65, 64.9, 50, 49.9, 35, 34.9, 0].map(s => mood(M(s), '').pose), ['hot', 'hot', 'warm', 'warm', 'cool', 'cool', 'cold', 'cold']);
  const a = mood(M(40.3), '2026-12-28'); assert.equal(a.lines[0].t, '今天的市場情緒：偏冷'); assert.match(a.lines[0].d, /市場溫度 40 分（0 冷、100 熱），比 5 個交易日前低 20 分。漲 500 檔、跌 500 檔。/); assert.equal(mood(M(40), '2026-12-29').lines[0].t, '12/28 的市場情緒：偏冷');
  assert.equal(mood({ ...M(1), light: {} }, ''), null, '沒有溫度就不說'); assert.doesNotMatch(mood(M(40, { light: { score: 40 }, updown: null, index: null, signals: null }), '').lines[0].d, /NaN|undefined|null|交易日前/, '缺資料的那一段不寫');
});
test('市場情緒：指數和多數股票走不同方向、一面倒、VIX 偏高，才多說一句', () => {
  const second = o => mood(M(55, o), '').lines.map(x => x.t); assert.equal(second({ updown: [300, 700], index: { chg: 0.8 } })[1], '指數漲，跌的股票卻比較多'); assert.equal(second({ updown: [700, 300], index: { chg: -0.8 } })[1], '指數跌，漲的股票卻比較多');
  assert.equal(second({ updown: [800, 200], index: { chg: 2 } })[1], '四檔裡有三檔以上在漲'); assert.equal(second({ updown: [200, 800], index: { chg: -2 } })[1], '四檔裡有三檔以上在跌'); assert.equal(second({}).length, 2); assert.equal(second({ indices: [{ k: 'VIX', c: 25 }] }).length, 2); assert.equal(second({ indices: [{ k: 'VIX', c: 27.3 }] })[1], '國外也在緊張：VIX 27.3');
  const s = mood(M(55, { signals: [{ side: 'risk', on: true, name: '甲' }, { side: 'bull', on: true, name: '乙' }, { side: 'risk', on: false, name: '丙' }] }), '').lines.at(-1); assert.deepEqual([s.t, s.d], ['亮著 1 個下跌徵兆、1 個轉強徵兆', '甲、乙。']);
  assert.deepEqual([tall(null), tall(0), tall(1), tall(9), tall(-9)], [1, 1, 1.06, 1.16, 0.8]); assert.equal(moodNow('今天 10:20 的報價', null), null); assert.match(moodNow('今天 10:20 的報價，慢約 20 分鐘', -0.84).line.t, /現在加權指數 −0\.8%/);
});
const bad = (lv, k = 'x', items) => ({ k, ok: false, lv, name: `${lv}的事`, why: '原因', todo: '要做的事', items });
test('小盾：最嚴重的先講；沒事也不保證不會跌', () => {
  const o = { count: 2, cap: 1e6, light: { level: 2, name: '黃燈', max: 60, act: '看' } }, a = guard([bad('warning'), bad('serious'), bad('critical', 'hit', [{ id: '2330', name: '台積電' }])], o);
  assert.deepEqual([a.pose, a.tag, a.tone, a.lines[0].t, a.lines[0].to, a.lines.length], ['stop', '危險', 'critical', 'critical的事', 's-2330/my', 2]); assert.equal(a.lines[0].d, '台積電。要做的事');
  assert.deepEqual([guard([bad('serious')], o).pose, guard([bad('warning')], o).pose, guard([], { ...o, cap: null }).tag], ['care', 'ok', '還差一步']); const fine = guard([], o); assert.equal(fine.tag, '目前沒事'); assert.match(fine.lines[0].d, /不代表不會跌/); assert.equal(fine.lines[1].t, '黃燈：股票最多放資金的 60%'); assert.match(guard([], { ...o, busy: true }).lines[0].d, /正在檢查/);
  assert.equal(guard([bad('critical', 'risk', [{ id: 'NVDA', name: '輝達' }])], o).lines[0].to, 's-us-NVDA/risk'); assert.equal(guard([bad('critical', 'risk', [{ id: '1', name: 'a' }, { id: '2', name: 'b' }])], o).lines[0].to, 'hold');
  assert.deepEqual([0, 1, 2, 3].map(level => guard([], { light: { level, name: '燈', max: 1, act: 'x' } }).pose), ['stop', 'care', 'ok', 'ok']); assert.equal(guard([], {}).lines.length, 1);
});
test('個股旁邊的表情：碰到停損、避開、有嚴重警示的都要舉紅牌，缺報價不能說沒事', () => {
  assert.deepEqual([{ held: { k: 'out' } }, { held: { k: 'cut' } }, { held: { k: 'unknown' } }, { held: { k: 'keep' }, shut: true }, { held: { k: 'keep' } }, { act: 'avoid' }, { act: 'buy', shut: true }, { act: 'hot' }, { act: 'buy' }, { act: 'watch', fail: true }, { act: 'hold' }, {}].map(x => stand(x)[0]), ['stop', 'care', 'care', 'care', 'ok', 'stop', 'stop', 'care', 'ok', 'care', 'care', 'care']);
});
test('盤中：低於停損 > 快碰到 > 沒設停損 > 還沒碰到；沒有價格的不算', () => {
  const r = (name, p, stop) => ({ name, p, stop }); assert.equal(liveGuard([]), null); assert.equal(liveGuard([r('甲', null, 90)]), null, '缺報價不能說沒事');
  const a = liveGuard([r('甲', 89, 90), r('乙', 100, 99), r('丙', 100, null)]); assert.deepEqual([a.pose, a.lines[0].t, a.lines[1].t], ['stop', '1 檔低於停損價', '1 檔還沒設停損']); assert.equal(liveGuard([r('乙', 100, 98.5)]).lines[0].d, '乙再跌 1.5% 就到，停損碰到就賣。'); assert.equal(liveGuard([r('乙', 100, 90), r('丙', 1, 0)]).pose, 'care'); assert.equal(liveGuard([r('乙', 100, 90)]).pose, 'ok');
});
test('帶路：每一頁都存在，說的話不保證賺錢、不預測', () => {
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8'), all = readFileSync(new URL('../web/core/guide.js', import.meta.url), 'utf8');
  for (const [k, [who, t, d]] of Object.entries(TIPS)) { assert.ok(k === 'i' || new RegExp(`\\b${k}: \\(\\) => import`).test(app), `沒有 ${k} 這一頁`); assert.ok('kd'.includes(who) && t.length <= 24 && d.length <= 60, `${k} 的話太長`); }
  // 按「?」才說的頁：不和會自動帶路的重複，每一頁 1 到 3 句
  for (const [k, [who, ...L]] of Object.entries(ASKS)) { assert.ok(!TIPS[k] && 'kd'.includes(who) && L.length >= 1 && L.length <= 3, k); assert.ok(k === 's' || new RegExp(`\\b${k}: \\(\\) => import`).test(app), `沒有 ${k} 這一頁`); for (const [t, d] of L) assert.ok([...t].length <= 16 && d.length <= 60, `${k} 的話太長`); }
  assert.deepEqual([helpOf('buy')[1].length, helpOf('home')[1].length, helpOf('沒有這頁'), helpOf(), helpOf('constructor')], [1, 3, null, null, null]);
  assert.doesNotMatch(all.replace(/^\s*\/\/.*$/gm, ''), /一定會漲|穩賺|保證(?!會漲)|必漲|明天會|安全/);
});

// 第二輪：收起補充也看得到離停損多遠，日期一律由台灣時鐘傳入
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
test('盤中剛好剩 2% 也要提醒，不能因浮點數多一點點就漏掉', () => {
  const near = stop => liveGuard([{ name: '甲', p: 100, stop }]);
  assert.equal(near(98).pose, 'care');
  assert.equal(near(97.99).pose, 'ok');
  assert.equal(near(100).pose, 'stop');
  assert.equal(near(100).lines[0].t, '1 檔碰到停損價');
  const exact = liveGuard([{ name: '甲', p: 90, stop: 90 }, { name: '乙', p: 100, stop: 99 }, { name: '丙', p: 100, stop: null }]);
  assert.deepEqual([exact.pose, ...exact.lines.map(x => x.t)], ['stop', '1 檔碰到停損價', '1 檔還沒設停損']);
  assert.equal(liveGuard([{ name: '甲', p: Infinity, stop: 1 }]), null);
});
test('帶路包含新版哪種買法，第一句都在 16 字以內', () => {
  assert.ok(TIPS.buy && Object.keys(TIPS).length >= 21);
  for (const [k, [, t]] of Object.entries(TIPS)) assert.ok(t && [...t].length <= 16, k);
  assert.ok(guard([], { count: 1 }).lines[0].t.length <= 16);
});
test('離停損量尺：以百分比比較不同幣別，缺報價、拿成本暫估和沒有停損的都不算', () => {
  const row = (name, price, stop) => ({ name, price, stop });
  const rows = [row('甲', 50, 47), row('乙', 400, 396), row('丙', 80, null), { ...row('丁', 100, 101), known: false }, { ...row('戊', 80, 100), row: { c: null } }];
  const g = rows => guard([], { rows, count: rows.length, cap: 5000 });
  assert.equal(g(rows).pose, 'care'); assert.match(g(rows).meter.label, /乙.*1\.0%/);
  assert.equal(g(rows.slice(2)).meter, null);
  const hit = g([...rows, row('己', 90, 100)]);
  assert.equal(hit.pose, 'stop'); assert.match(hit.meter.label, /己.*低於.*10\.0%/);
  const range = stop => liveGuard([{ name: '甲', p: 100, stop }]).meter;
  assert.match(range(100).label, /碰到/); assert.match(range(99.99).label, /<0\.1%/);
  assert.deepEqual([101, 100, 98, 94, 25].map(stop => range(stop).at), [0, 0, 20, 60, 100]);
  assert.equal(range(99).label, g(rows.slice(1, 2).map(r => ({ ...r, name: '甲' }))).meter.label);
});
test('小K 的六種動作按台灣時段、開市日和當天指數選，舊資料不演成今天大漲', () => {
  const d = '2026-12-28', scene = (hm, chg, options = {}) => mode(d, hm, { asOf: d, chg, ...options });
  assert.deepEqual(['08:59', '09:00', '13:29', '13:30'].map(t => scene(t, 0)), ['stretch', 'lens', 'lens', 'tea']);
  assert.equal(scene('11:00', 2), 'wipe'); assert.equal(scene('14:00', -2), 'rain');
  assert.equal(scene('11:00', 5, { asOf: '2026-12-25' }), 'lens');
  assert.equal(scene('11:00', 5, { asOf: '2026-12-25', nextOpen: '2026-12-29' }), 'sleep');
  assert.equal(mode('2026-12-26', '11:00', {}), 'sleep');
});
test('小時鐘：用關於頁相同的時間對照工作流程，週六清晨、週末、連假與跨年不報已過的時間', () => {
  const update = read('.github/workflows/update.yml'), about = read('web/views/about.js');
  const slots = [...update.matchAll(/- cron: '(\d+) (\d+) /g)].map(([, min, h]) => String((+h + 8) % 24).padStart(2, '0') + ':' + min);
  assert.deepEqual(Object.values(TIMES).flat().sort(), slots.sort());
  assert.match(about, /TIMES/); for (const t of slots) assert.ok(!about.includes(t), t + ' 不可再抄一份');
  const next = (day, time, rest) => nextUpdate(day, time, rest).t;
  assert.match(next('2026-12-27', '22:00'), /12\/28.*06:47.*新聞/);
  assert.match(next('2026-12-28', '09:37'), /12:37/);
  assert.match(next('2026-12-28', '13:30'), /17:43/);
  assert.match(next('2026-12-28', '13:30', true), /12\/29.*06:47/);
  assert.match(next('2026-12-25', '22:00'), /12\/26.*06:47/);
  assert.match(next('2026-12-26', '22:00'), /12\/27.*13:17/);
  assert.match(next('2026-12-27', '14:00'), /20:17/);
  assert.match(next('2026-12-31', '23:59'), /1\/1.*06:47/);
});
test('今天一題：30 題以上、每題有名詞依據與一句解釋，跨年每天一題，重開不換題', () => {
  const { rows } = JSON.parse(read('web/know/quiz-risk.json'));
  assert.ok(rows.length >= 30); assert.equal(new Set(rows.map(r => r.q)).size, rows.length);
  for (const { q, ok, why, ref } of rows) {
    assert.ok([...q].length <= 16, q); assert.equal(typeof ok, 'boolean'); assert.match(why, /^[^。！？]+。$/); assert.ok(TERMS.has(ref), q);
    assert.doesNotMatch(q + why, /必漲|明天會|穩賺|安全/);
  }
  const daily = n => quizDay(rows, addDays('2026-12-26', n));
  assert.equal(new Set(rows.map((_, i) => daily(i))).size, rows.length);
  assert.equal(daily(0), daily(rows.length)); assert.equal(daily(2), quizDay(rows, '2026-12-28'));
});

test('小盾第一眼指出真正受限的股票，量尺仍標出另一檔的停損距離', () => {
  const rows = [{ id: '1234', name: '甲', w: 'punish', price: 100, stop: 85, value: 1000 }, { id: '1235', name: '乙', price: 100, stop: 99, value: 1000 }];
  const { list } = health({ rows, capital: 1e6 });
  const g = guard(list.filter(x => x.ok === false), { rows, count: 2, cap: 1e6 });
  assert.equal(g.pose, 'stop'); assert.equal(g.meter.label, '乙再跌1.0%到停損');
  const first = g.lines[0]; assert.match(first.short || first.t, /甲.*交易限制/);
  assert.equal(first.to, 's-1234/risk');
});

test('小K 報價直接寫台灣時間，避免把稍早收到的值當成現在', () => {
  const day = '2026-12-30', say = (word, asOf = day) => moodNow(word, 3, asOf, day, '10:04').line.t;
  assert.equal(say('12/30 10:04 的報價'), '10:04 加權 +3.0%');
  assert.match(say('慢約 20 分鐘'), /^延遲/);
  assert.match(say('前日', '2026-12-29'), /^12\/29/);
});
