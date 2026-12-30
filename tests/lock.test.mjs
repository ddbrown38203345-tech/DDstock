// 上鎖的網站：打得開、猜不到、改不得，而且不會漏出沒加密的資料
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROUNDS, bitsOf, entryLink, fits, fromB64, inEntry, inLink, isLink, keyOf, linkOf, makeEntry, makeLock, ownSalt, readLock, seal, sealed, toB64, toKey, unseal, unwrap, weak, wrap } from '../web/core/lock.js';
import { MADE, demo } from '../lib/demo.mjs';
import { topicOf } from '../web/core/push.js';
import { entryOf, lock, tour } from '../scripts/lock.mjs';

const salt = new Uint8Array(16).fill(7), PW = 'tango-river-47-maple', key = await keyOf(PW, salt, 1000), text = JSON.stringify({ asOf: '2026-12-24', name: '台積電', n: Array.from({ length: 500 }, (_, i) => i) });
test('鎖上再打開，內容一模一樣，而且有壓縮', async () => { const b = await seal(key, text, 'market'); assert.ok(sealed(b)); assert.ok(b.length < text.length); assert.equal(await unseal(key, b, 'market'), text); assert.equal(await unseal(key, b.buffer.slice(b.byteOffset, b.byteOffset + b.length), 'market'), text); });
test('同樣內容每次加密的結果都不同，看不出資料有沒有變', async () => { const [a, b] = [await seal(key, text, 'x'), await seal(key, text, 'x')]; assert.notDeepEqual(a, b); });
test('密碼不對、檔案被改過、檔名被調換，都打不開', async () => {
  const b = await seal(key, text, 'k/2330'); await assert.rejects(unseal(await keyOf(PW + '!', salt, 1000), b, 'k/2330'), /密碼不對/); await assert.rejects(unseal(key, b, 'k/2317'), /密碼不對/);
  const bad = b.slice(); bad[40] ^= 1; await assert.rejects(unseal(key, bad, 'k/2330'), /密碼不對/); await assert.rejects(unseal(key, new TextEncoder().encode(text), 'k/2330'), /不是上鎖/);
});
test('密碼前後的空白、全形半形不影響；金鑰不能匯出；次數照 OWASP 的建議', async () => { const k = await keyOf('  ＡＢＣ１２３ＤＥＦ４５６\n', salt, 1000); assert.equal(await unseal(k, await seal(await keyOf('ABC123DEF456', salt, 1000), 'x', 'a'), 'a'), 'x'); await assert.rejects(crypto.subtle.exportKey('raw', k)); assert.ok(ROUNDS >= 600000); });
test('密碼太短、打不出來或太好猜的，說清楚哪裡不行', () => { assert.equal(weak(PW), ''); assert.equal(weak('correct horse battery'), ''); assert.match(weak('abc123'), /太短/); assert.match(weak('   abc   123    '), /太短/); assert.match(weak(undefined), /太短/); assert.match(weak('我的密碼真的很長很長喔喔喔'), /打不出中文/); assert.match(weak('0912-345-678 1990'), /不能只有數字/); assert.match(weak('aaaaaaaaaaaaaaa1'), /重複/); });
test('鎖頭：放在網頁裡，可以核對密碼，換過密碼就不合', async () => { const L = readLock(await makeLock(key, salt, 1000)); assert.deepEqual([...L.salt], [...salt]); assert.equal(L.rounds, 1000); assert.equal(await fits(key, L), true); assert.equal(await fits(await keyOf('another long passphrase 9', salt, 1000), L), false); assert.equal(readLock(''), null); assert.equal(readLock(undefined), null); });

test('打包：資料全部加密、程式照抄、同一個專案的鹽不變；密碼太短或沒有資料就停下來', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'dd-lock-')), from = join(dir, 'web'), to = join(dir, 'site'); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(join(from, 'data/k'), { recursive: true }); mkdirSync(join(from, 'data-old')); mkdirSync(join(from, 'core'));
  writeFileSync(join(from, 'index.html'), '<title>DDstock</title>'); writeFileSync(join(from, 'core/a.js'), 'export {}'); writeFileSync(join(from, 'data/market.json'), text); writeFileSync(join(from, 'data/k/2330.json'), text); writeFileSync(join(from, 'data-old/x.json'), text);
  const o = { from, to, password: PW, repo: 'Me/DDstock', rounds: 1000 }; assert.equal((await lock(o)).files, 2); const names = readdirSync(to, { recursive: true }).sort(); assert.ok(names.includes('core/a.js') || names.includes('core\\a.js')); assert.ok(!names.some(f => /data-old/.test(f)));
  const L = readLock(/name="dd-lock" content="([^"]+)"/.exec(readFileSync(join(to, 'index.html'), 'utf8'))[1]), k = await keyOf(PW, L.salt, L.rounds); assert.equal(await fits(k, L), true);
  for (const f of ['market', 'k/2330']) { const b = readFileSync(join(to, `data/${f}.json`)); assert.ok(sealed(b)); assert.ok(!b.includes('台積電')); assert.equal(await unseal(k, b, f), text); }
  await lock({ ...o, repo: 'me/ddstock' }); assert.deepEqual([...readLock(/content="([^"]+)"/.exec(readFileSync(join(to, 'index.html'), 'utf8'))[1]).salt], [...L.salt]);
  await assert.rejects(lock({ ...o, password: '  short      ' }), /太短/); await assert.rejects(lock({ ...o, password: undefined }), /太短/); rmSync(join(from, 'data'), { recursive: true }); mkdirSync(join(from, 'data')); await assert.rejects(lock(o), /沒有資料/);
});
test('同一個密碼有兩把鑰匙：放在專用連結和雲端的那把打得開行情，解不開推播設定，也算不出推播的主題', async () => {
  const given = await toKey(fromB64(toB64(await bitsOf(PW, salt, 1000)))), own = await keyOf(PW, await ownSalt(salt), 1000), secret = await seal(own, '停損', 'push'); assert.equal(await unseal(given, await seal(key, text, 'market'), 'market'), text);
  await assert.rejects(unseal(given, secret, 'push'), /密碼不對/); assert.notEqual(await topicOf(given), await topicOf(own)); assert.notDeepEqual([...await ownSalt(salt)], [...salt]); await assert.rejects(crypto.subtle.exportKey('raw', given));
});
test('專用連結：從整條網址找回同一把鑰匙，打得開；少一個字、多一個字或別的頁面都不算；網址裡沒有會被切斷的符號', async () => {
  for (let i = 0; i < 40; i++) { const b = crypto.getRandomValues(new Uint8Array(32)), t = toB64(b), u = linkOf('https://dd.example/', t); assert.match(u, /^https:\/\/dd\.example\/#k=[\w-]{43}$/); assert.equal(inLink(u), t); assert.equal(inLink(new URL(u).hash), t); assert.equal(inLink(u.slice(0, -1)), ''); assert.equal(inLink(u + 'a'), ''); }
  const u = linkOf('https://dd.example/', toB64(await bitsOf(PW, salt, 1000))); assert.equal(await unseal(await toKey(fromB64(inLink(u))), await seal(key, text, 'market'), 'market'), text); for (const x of ['', undefined, '#home', '#k=', '#stock/2330']) assert.equal(inLink(x), '');
});
test('我的入口：只有那條連結拆得開；公開的那一半、別的連結都拆不開；網站裡只放包好的', async t => {
  const a = await makeEntry(), b = await makeEntry(), raw = toB64(await bitsOf(PW, salt, 1000)), box = await wrap(a.pub, raw), u = entryLink('https://dd.example/', a.secret);
  assert.match(u, /^https:\/\/dd\.example\/#f=[\w-]{43}$/); assert.equal(inEntry(u), a.secret); assert.equal(inLink(u), ''); assert.ok(isLink(u)); assert.equal(inEntry(u + 'a'), ''); assert.equal(await unwrap(inEntry(u), box), raw);
  assert.equal(await unwrap(b.secret, box), ''); assert.equal(await unwrap(a.pub.slice(0, 43), box), ''); assert.equal(await unwrap(a.secret, box.replace(a.pub, b.pub)), ''); assert.equal(await unwrap(a.secret, ''), ''); assert.ok(!box.includes(a.secret) && !box.includes(raw)); assert.notEqual(await wrap(a.pub, raw), box);
  // 專案裡的檔案只能有公開的那一半
  const f = await entryOf(); if (f) { assert.deepEqual(Object.keys(JSON.parse(readFileSync('firebase/entry.json', 'utf8'))), ['pub']); assert.equal(f.split('.').length, 2); } assert.equal(await entryOf('沒有這個檔案'), '');
  const dir = mkdtempSync(join(tmpdir(), 'dd-entry-')), from = join(dir, 'web'), to = join(dir, 'site'); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(join(from, 'data'), { recursive: true }); writeFileSync(join(from, 'index.html'), '<title>DDstock</title>'); writeFileSync(join(from, 'data/market.json'), text);
  const page = () => readFileSync(join(to, 'index.html'), 'utf8'), o = { from, to, password: PW, repo: 'me/ddstock', rounds: 1000 }; await lock({ ...o, entry: a.pub }); const L = readLock(/name="dd-lock" content="([^"]+)"/.exec(page())[1]), k = await unwrap(a.secret, /name="dd-entry" content="([^"]+)"/.exec(page())[1]); assert.ok(await fits(await toKey(fromB64(k)), L)); await lock(o); assert.ok(!page().includes('dd-entry'));
});
test('給訪客看的示意資料：標明是示意，真的公司沒有編出來的壞消息', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'dd-tour-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const o = { days: 700, stocks: 30, tour: true }, n = tour(dir, o), J = f => JSON.parse(readFileSync(join(dir, f + '.json'), 'utf8')), made = new Set(MADE.map(s => s.id)); assert.ok(n > 60); assert.equal(J('market').demo, true);
  const S = J('stocks'), at = k => S.cols.indexOf(k), raw = demo(undefined, o); assert.ok(J('trap').rows.length >= 5); for (const r of J('trap').rows) assert.ok(made.has(r.id), `${r.id} 是真的公司`); for (const r of S.rows) if (!made.has(r[at('id')])) assert.ok(!r[at('w')] && !r[at('tr')], r[at('id')]);
  for (const id of Object.keys(raw.eps)) if (!made.has(id)) assert.ok(raw.eps[id].netIncome > 0 && !raw.pledge[id], id); assert.ok(raw.feed.co.every(x => made.has(x[2])));
});
