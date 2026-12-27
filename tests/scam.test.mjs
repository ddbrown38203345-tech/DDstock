import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostOf, matchSite, resultText } from '../web/core/scam.js';
import { collectScam, exampleScam, fetchScam, parseScam, resourceOf, validScam } from '../lib/scam.mjs';

const h = '民國年月,網域,網站性質,法律依據,聲請單位';
const sample = rows => '\ufeff' + h + '\r\n' + rows.map(([m, x]) => [m, '"' + x + '"', '"合併,分類"', '條文', '單位'].join(',')).join('\r\n') + '\r\n';
const data = sample([['11509', 'WWW.morepay.invalid/a#123'], ['11510', 'morepay.invalid'], ['11511', 'vip.trade.invalid'], ['11510', '股市.example']]);
const parsed = parseScam(data, '2026-12-27');
const groups = ['morepay.invalid', 'vip.trade.invalid', new URL('https://股市.example').hostname].sort();

test('按欄名解析民國年月，去重，只留網域和最新涵蓋月份，不能留下路徑或標題', () => {
  assert.deepEqual(parsed, { asOf: '2026-11', domains: groups });
  assert.equal(validScam(parsed, '2026-12-27'), true);
  for (const d of [[], ['not-a-domain'], ['ok.invalid/secret'], ['ok.invalid', 'ok.invalid'], ['ok.invalid', null], ['https://ok.invalid'], ['<b>.invalid']]) {
    assert.equal(validScam({ ...parsed, domains: d }, '2026-12-27'), false);
  }
  assert.equal(validScam({ ...parsed, asOf: '2026-13' }, '2026-12-27'), false);
  assert.equal(validScam({ ...parsed, asOf: '2027-01' }, '2026-12-27'), false);
});

test('舊站改版、欄名或年月錯誤、空回應、民國日期超前，都不能當成無詐騙', () => {
  for (const p of ['<html>忙碌</html>', h, data.replace('網域', '網址'), data.replace('11511', '11513'), data.replace('11509', '11602'), sample([['11501', '無網址']]), data.slice(0, -9)]) {
    assert.throws(() => parseScam(p, '2026-12-27'));
  }
});

test('只取警政署 176455 的授權 CSV，資源網址跟著平台更換，不接受任意轉址', () => {
  const base = 'https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/29E8E643-88ED-4952-B21E-BD42A3B7108C/resource/';
  const file = base + '27AAA000-ABCD-4300-9F01-574936054A00/download';
  const doc = { success: true, result: { datasetId: 176455, title: '165反詐騙諮詢專線_遭停止解析涉詐網站', license: '1',
    distribution: [{ resourceFormat: 'CSV', resourceDownloadUrl: file }] } };
  assert.equal(resourceOf(doc), file);
  for (const fields of [{ datasetId: 160055 }, { license: '2' }, { title: '新資料' }, { distribution: [] }]) {
    assert.throws(() => resourceOf({ ...doc, result: { ...doc.result, ...fields } }));
  }
  for (const url of [file + '?id=1', file.replace('moi.gov.tw', 'moi.gov.tw.example'), file.replace('https:', 'http:'), file.replace('29E8', '6666')]) {
    const mirror = structuredClone(doc); mirror.result.distribution[0].resourceDownloadUrl = url;
    assert.throws(() => resourceOf(mirror));
  }
});

test('每次只讀平台說明與該次指定的檔案，CSV 欄位調序仍能辨識，首次遇到殘缺檔不標成正常', async () => {
  const url = 'https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/29E8E643-88ED-4952-B21E-BD42A3B7108C/resource/27AAA000-ABCD-4300-9F01-574936054A00/download';
  const seen = [], json = async (src, o) => {
    assert.equal(o.tries, 1); seen.push(src);
    return { success: true, result: { datasetId: 176455, title: '165反詐騙諮詢專線_遭停止解析涉詐網站', license: '1',
      distribution: [{ resourceFormat: 'CSV', resourceDownloadUrl: url }] } };
  };
  const csv = '網域,民國年月\n' + Array.from({ length: 1100 }, (_, i) => 'test-' + i + '.invalid,11511').join('\n');
  const result = await fetchScam('2026-12-27', json, async (src, o) => { seen.push(src); assert.equal(o.tries, 1); return csv; });
  assert.deepEqual(seen, ['https://data.gov.tw/api/v2/rest/dataset/176455', url]);
  assert.equal(result.domains.length, 1100);
  await assert.rejects(fetchScam('2026-12-27', json, async () => data), /不完整/);
});

test('輸入只在本機比對，忽略大小寫、www、路徑、埠號、尾點、全形，不混淆主站與子網域', () => {
  const withUsername = (name, dest) => {
    const url = new URL('https://' + dest);
    url.username = name;
    return url;
  };
  for (const x of ['MorePay.Invalid', ' https://WWW.MorePay.invalid:443/entry/?a=1#cash ', 'http://m.vIp.trade.invalid/', 'ＭＯＲＥＰＡＹ。ＩＮＶＡＬＩＤ', 'ｍｏｒｅｐａｙ．ｉｎｖａｌｉｄ／ａ', 'morepay.invalid.', '//morepay.invalid/p', '股市.example', withUsername('example.org', 'morepay.invalid/login').href]) {
    assert.equal(matchSite(x, parsed).kind, 'listed', x);
  }
  for (const x of ['notmorepay.invalid', 'trade.invalid', 'morepay.invalid.example', withUsername('morepay.invalid', 'trust.example').href.slice(8, -1), 'https://trust.example/?url=morepay.invalid']) {
    assert.equal(matchSite(x, parsed).kind, 'miss', x);
  }
  assert.equal(hostOf('https://WWW.morepay.invalid/a?a=1'), 'morepay.invalid');
});

test('形似網域只報近似，網站名稱只提示名稱相符，不把近似當成官方指控', () => {
  for (const x of ['m０repay.invalid', 'm0repay.invalid', 'mоrepay.invalid', 'https://m.Μοrepay.invalid/a']) {
    const r = matchSite(x, parsed); assert.equal(r.kind, 'similar', x); assert.match(resultText(r), /近似|相似/);
  }
  assert.equal(matchSite('Morepay', parsed).kind, 'name');
  for (const label of ['Ｍ０ＲＥＰＡＹ', 'm0repay', 'mοrepay']) {
    const m = matchSite(label, parsed);
    assert.equal(m.kind, 'similar'); assert.match(resultText(m), /近似/);
  }
  assert.equal(matchSite('More', parsed).kind, 'noName');
  assert.equal(matchSite('家人投資網', parsed).kind, 'noName');
  assert.equal(matchSite('m0repay.invalid', { domains: ['morepay.invalid', 'm0repay.invalid'] }).kind, 'listed');
});

test('名單本身用外文字母時，反向核對近似網域和名稱，不能把近似當成列名', async () => {
  const c = cache(), name = 'mоrepay.invalid', encoded = hostOf(name);
  const doc = await c.run('2026-12-27', { fetch: async () => parseScam(sample([['11511', encoded]]), '2026-12-27') });
  for (const current of [doc, await c.run('2026-12-28', { offline: true })]) {
    for (const exact of [name, encoded, 'https://login.' + name]) assert.equal(matchSite(exact, current).kind, 'listed');
    for (const other of ['morepay.invalid', 'https://login.M０REPAY.invalid/a', 'morepay']) {
      assert.equal(matchSite(other, current).kind, 'similar', other);
    }
    assert.equal(matchSite('morepay.invalid.example', current).kind, 'miss');
    assert.equal(matchSite('clean.invalid', { ...current, idn: ['сlean.invalid'] }).kind, 'miss');
  }
});

test('瀏覽器複製的 xn-- 網域、子網域和網站名稱要和原本的近似字同樣提醒', () => {
  // 西里爾字母 о、希臘字母 ο 和同時混用多個近似字的情形。
  for (const name of ['m\u043erepay', 'm\u03bfrepay', '\u03bc\u043er\u0435\u0440\u0430y']) {
    const encoded = new URL('https://' + name + '.invalid').hostname;
    assert.match(encoded, /^xn--/);
    for (const x of [encoded, 'https://login.' + encoded + '/login', encoded.split('.')[0]]) {
      assert.equal(matchSite(x, parsed).kind, 'similar', x);
    }
    assert.equal(matchSite(encoded + '.example', parsed).kind, 'miss');
    assert.equal(matchSite(encoded, { domains: [...groups, encoded] }).kind, 'listed');
  }
});

test('近似字只比對網域，埠號、路徑、參數都不得干擾', () => {
  for (const url of ['https://mоrepay.invalid:8080/a', 'http://login.mοrepay.invalid:1010/?q=0', 'https://m%D0%BErepay.invalid:8100/']) {
    assert.equal(matchSite(url, parsed).kind, 'similar', url);
  }
  assert.equal(matchSite('https://trust.example:8080/mоrepay.invalid', parsed).kind, 'miss');
  assert.equal(matchSite('https://morepay.invalid:8080/a', parsed).kind, 'listed');
});

test('舊版僅有網域和新版另附文字都可雙向比對，非形似字、損壞編碼不能誤報', () => {
  const text = 'mоrepay.invalid', encoded = new URL('https://' + text).hostname;
  for (const data of [{ domains: [encoded] }, { domains: [encoded], idn: [text] }]) {
    assert.equal(matchSite('morepay.invalid', data).kind, 'similar');
    assert.equal(matchSite('morepay', data).kind, 'similar');
    assert.equal(matchSite('https://mοrepay.invalid:8080', data).kind, 'similar');
    assert.equal(matchSite(text, data).kind, 'listed');
    assert.equal(matchSite('股市.example', data).kind, 'miss');
  }
  for (const d of ['xn--9999999999999999.invalid', 'xn--' + 'z'.repeat(59) + '.invalid']) {
    assert.equal(matchSite('morepay.invalid', { domains: [d] }).kind, 'miss');
  }
});

test('常見拉丁、西里爾、希臘形似字雙向核對，網址和名稱都只報近似', () => {
  // ɡ 是 U+0261，西里爾字母 і 是 U+0456，和 i 形似，不能當成 l。
  for (const [plain, other] of [
    ['growth', 'ɡrowth'], ['digital', 'dіgital'], ['signal', 'ѕіɡnal'], ['login', 'ӏοgin'],
    ['pay', 'рɑу'], ['trade', 'traԁе'], ['fund', 'ƒυnd'], ['invest', 'ιnνest'],
    ['help', 'һelp'], ['exchange', 'eхchange'], ['join', 'јoin'], ['web', 'ԝeb'],
    ['台灣growth', '台灣ɡrowth'], ['more', 'мorε'], ['gold', 'g01d'],
  ]) {
    for (const [listed, query] of [[plain, other], [other, plain]]) {
      const entry = new URL('https://' + listed + '.invalid').hostname;
      const host = new URL('https://' + query + '.invalid').hostname;
      const data = { domains: [entry] };
      assert.notEqual(entry, host);
      for (const x of [query, query + '.invalid', 'https://login.' + host + ':8080/a']) {
        assert.equal(matchSite(x, data).kind, 'similar', x);
      }
      assert.equal(matchSite(listed + '.invalid', data).kind, 'listed');
      assert.equal(matchSite(host, { domains: [entry, host] }).kind, 'listed');
    }
  }
});

test('網址轉小寫也保留常見大寫字形的近似提示，不能當作列名', () => {
  for (const [name, other] of [['stock', 'stσck'], ['stock', 'SТOCK'], ['stock', 'SΤOСK'], ['bank', 'BANΚ'], ['bank', 'ВАNК'], ['box', 'ΒΟΧ'], ['home', 'ΗΟME'], ['home', 'НOME'], ['zone', 'ΖONE']]) {
    const plain = name + '.invalid', text = other + '.invalid', encoded = hostOf(text);
    assert.ok(encoded.startsWith('xn--'));
    for (const q of [text, encoded, 'https://login.' + encoded + ':8080/pay']) {
      assert.equal(matchSite(q, { domains: [plain] }).kind, 'similar', q);
    }
    assert.equal(matchSite(plain, { domains: [encoded] }).kind, 'similar');
    assert.equal(matchSite(text, { domains: [encoded] }).kind, 'listed');
    assert.equal(matchSite('test.' + name + '.example', { domains: [encoded] }).kind, 'miss');
  }
});

test('網址照瀏覽器的網域規則轉換，字尾的大寫 Σ 不當成另一個網域', () => {
  const domain = 'xn--g-invest-0eg.invalid';
  const name = 'GΣ-INVEST', raw = name + '.invalid';
  const plain = { domains: ['go-invest.invalid'] }, encoded = { domains: [domain] };
  for (const query of [raw, 'https://' + raw + '/', 'HTTPS://' + raw + ':443/q', 'http://Gσ-invest.invalid', domain]) {
    assert.equal(hostOf(query), domain, query);
    assert.equal(matchSite(query, encoded).kind, 'listed', query);
    assert.equal(matchSite(query, plain).kind, 'similar', query);
  }
  assert.equal(matchSite(name, encoded).kind, 'name');
  assert.equal(matchSite('go-invest.invalid', encoded).kind, 'similar');
  assert.notEqual(hostOf('gς-invest.invalid'), domain);
  assert.deepEqual(parseScam(sample([['11511', raw], ['11511', domain]]), '2026-12-27').domains, [domain]);
});

test('一般英文字母、地區名稱、重音與不同網域不合併', () => {
  const names = ['bill', 'modern', 'cafe', 'manana', 'munchen', '台灣投資', '東京取引所', 'growth'];
  const data = { domains: names.map(x => hostOf(x + '.invalid')) };
  for (const query of ['blll', 'bііl', 'modem', 'café', 'mañana', 'münchen', '台南投資', '大阪取引所', 'growthfund']) {
    assert.equal(matchSite(query + '.invalid', data).kind, 'miss', query);
    assert.equal(matchSite(query, data).kind, 'noName', query);
  }
  for (const query of ['growth.example', 'growth.invalid.example', 'https://trust.example/?q=ɡrowth.invalid']) {
    assert.equal(matchSite(query, data).kind, 'miss', query);
  }
});

test('不在名單上同時警示並附查證方法，無來源或輸入有誤時不能報沒列名', () => {
  for (const q of ['', 'http://', 'javascript:alert(1)', 'file:///tmp/foo', 'a..example', '.example', 'http://a b.example', '<a>危險</a>', 'ftp://morepay.invalid', 'a'.repeat(4200)]) {
    assert.equal(matchSite(q, parsed).kind, 'invalid', q.slice(0, 20));
  }
  for (const missing of [null, {}, { domains: [] }]) assert.equal(matchSite('morepay.invalid', missing).kind, 'unavailable');
  for (const domains of [['https://not-a-domain.invalid'], ['<tag>'], [null]]) assert.equal(matchSite('test.invalid', { domains }).kind, 'unavailable');
  for (const q of ['trust.example', 'a.example', 'morepay.invalid', 'm0repay.invalid', 'Morepay', '家人投資網']) {
    const txt = resultText(matchSite(q, parsed));
    assert.match(txt, /「不在名單上」不等於安全/); assert.match(txt, /165/); assert.match(txt, /券商/); assert.match(txt, /投顧/);
    assert.doesNotMatch(txt, /[✔✓✅]|<a |https?:/);
  }
  assert.match(resultText(matchSite('trust.example', parsed)), /^不在名單上/);
  assert.match(resultText(matchSite('morepay.invalid', parsed)), /^在名單上/);
});

test('國別的共用尾碼不能被當成整個名單的母網域', () => {
  assert.equal(hostOf('https://www.com.tw/'), 'www.com.tw');
  assert.equal(hostOf('com.tw'), '');
  assert.equal(matchSite('another.com.tw', { domains: ['www.com.tw'] }).kind, 'miss');
  assert.equal(matchSite('https://shop.www.com.tw', { domains: ['www.com.tw'] }).kind, 'listed');
});

test('示意名單只有三筆保留網域，實際來源無法讀取時絕不改用示意資料', async () => {
  const demo = exampleScam('2026-12-24'); assert.equal(demo.demo, true); assert.equal(demo.domains.length, 3);
  for (const d of demo.domains) { assert.match(d, /\.invalid$/); assert.equal(matchSite(d, demo).kind, 'listed'); }
  const empty = await collectScam({ today: '2026-12-27', read: async () => null, write: async () => {}, fetch: async () => { throw new Error('離線'); } });
  assert.equal(matchSite('x.invalid', empty).kind, 'unavailable'); assert.ok(!empty?.demo);
});

function cache() {
  const saved = new Map(); let count = 0;
  const read = async k => structuredClone(saved.get(k)), write = async (k, v) => { saved.set(k, structuredClone(v)); };
  const run = (today, extra = {}) => collectScam({ today, read, write, fetch: async () => { count++; return structuredClone(parsed); }, ...extra });
  return { run, count: () => count };
}

test('台北每個月成功一次就好；失敗當天不重抓、隔天再試；離線不消耗機會，重試成功解掉沿用狀態', async () => {
  const c = cache(), now = await c.run('2026-12-01');
  assert.deepEqual(now.domains, groups); assert.equal(now.checked, '2026-12-01'); assert.equal(now.stale, false);
  assert.deepEqual(await c.run('2026-12-31'), now); assert.equal(c.count(), 1);
  const off = await c.run('2027-01-01', { offline: true });
  assert.equal(off.checked, now.checked); assert.equal(c.count(), 1);
  let bad = 0;
  const stale = await c.run('2027-01-02', { fetch: async () => { bad++; throw Error('查不到'); } });
  assert.equal(bad, 1); assert.deepEqual(stale.domains, groups); assert.equal(stale.stale, true);
  assert.equal(stale.asOf, '2026-11'); assert.equal(stale.checked, '2026-12-01');
  assert.deepEqual(await c.run('2027-01-02'), stale); assert.equal(c.count(), 1);
  const back = await c.run('2027-01-03');
  assert.equal(back.stale, false); assert.equal(back.checked, '2027-01-03'); assert.equal(c.count(), 2);
  assert.deepEqual(await c.run('2027-01-31'), back); assert.equal(c.count(), 2, '這個月已經拿到就不再抓');
  const first = cache(); await first.run('2027-01-02', { fetch: async () => { throw Error('查不到'); } });
  assert.deepEqual((await first.run('2027-01-03')).domains, groups, '第一次就斷線，隔天要補得回來');
});

test('網路或儲存壞掉不影響主流程，退回很舊月份或突然少一半都保留完整資料', async () => {
  const c = cache(), ok = await c.run('2026-12-01');
  for (const [i, changed] of [{ ...parsed, asOf: '2026-10' }, { ...parsed, domains: [groups[0]] }, null, { ...parsed, domains: ['<b>'] }].entries()) {
    const old = await c.run('2027-0' + (i + 1) + '-01', { fetch: async () => changed });
    assert.equal(old.checked, ok.checked); assert.equal(old.stale, true); assert.deepEqual(old.domains, groups);
  }
  const fail = async () => { throw Error('磁碟無法讀寫'); };
  const x = await c.run('2027-09-01', { read: fail, write: fail });
  assert.deepEqual(x.domains, groups);
});

test('離線清單只預載 165 比對程式，不預載整份網域名單', () => {
  const sw = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8');
  const shell = /const SHELL = (\[[^\]]+\])/.exec(sw)[1];
  assert.match(shell, /'core\/scam\.js'/);
  assert.doesNotMatch(shell, /scam\.json/);
});

test('私人快照附上 165 名單和近似字資料，缺檔的舊版仍能打包', () => {
  const root = mkdtempSync(join(tmpdir(), 'dd-165-')), dir = join(root, 'data'), out = join(root, 'out');
  const put = (name, v) => writeFileSync(join(dir, name + '.json'), JSON.stringify(v));
  const script = fileURLToPath(new URL('../scripts/snapshot.mjs', import.meta.url));
  const pack = () => execFileSync(process.execPath, [script], { cwd: root, env: { OUT_DIR: dir, SNAP_DIR: out }, timeout: 30000 });
  try {
    // 只在暫存目錄建空的行情表和虛構網域，沒有讀取或更新使用者的快照。
    mkdirSync(join(root, 'web')); writeFileSync(join(root, 'web/index.html'), '<title>快照測試</title>');
    for (const d of ['s', 'k']) mkdirSync(join(dir, d), { recursive: true });
    put('market', { asOf: '2026-12-27', industries: [] }); put('stocks', { rows: [], cols: [] }); put('lab', { rules: [], pats: [] });
    for (const f of ['themes', 'us', 'check', 'cal', 'news', 'etf', 'macro', 'trap']) put(f, {});
    const path = join(out, 'data/scam.json');
    pack();
    assert.ok(existsSync(join(out, 'data/trap.json')));
    assert.equal(existsSync(path), false, '舊版缺檔不能拿示意名單代替');
    const idn = ['mоrepay.invalid'], list = { asOf: '2026-11', checked: '2026-12-27', domains: idn.map(hostOf), idn, stale: false };
    put('scam', list); pack();
    assert.ok(existsSync(path), '有名單時必須一起打包');
    const saved = JSON.parse(readFileSync(path, 'utf8'));
    assert.deepEqual(saved, list);
    assert.equal(matchSite('morepay.invalid', saved).kind, 'similar');
    assert.equal(matchSite(idn[0], saved).kind, 'listed');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
