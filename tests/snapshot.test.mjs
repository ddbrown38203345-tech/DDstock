// 私人快照的打包：只改網頁時不需要資料，清單一個不漏；示意資料不能蓋掉真的資料
import test from 'node:test'; import assert from 'node:assert/strict'; import { execFile } from 'node:child_process'; import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), pack = (args, env) => new Promise(r => execFile(process.execPath, ['--no-warnings', 'scripts/snapshot.mjs', ...args], { cwd: ROOT, env: { ...process.env, ...env }, timeout: 30000 }, (e, out, err) => r({ code: e ? e.code ?? 1 : 0, out, err })));
const inTemp = async fn => { const d = mkdtempSync(join(tmpdir(), 'dd-snap-')); try { await fn(d); } finally { rmSync(d, { recursive: true, force: true }); } };

test('只改了網頁：沒有資料也打包得出來，印出的清單就是全部的網頁檔', () => inTemp(async d => {
  const r = await pack(['--code'], { SNAP_DIR: join(d, 'out'), OUT_DIR: join(d, 'nodata') }); assert.equal(r.code, 0, r.err);
  const l = JSON.parse(r.out), web = readdirSync(join(ROOT, 'web'), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath, f.name).slice(join(ROOT, 'web/').length).replaceAll('\\', '/')).filter(f => !/^data|^sw\.js$|^manifest\.webmanifest$/.test(f));
  assert.deepEqual(l.map(x => x.as).sort(), web.sort()); for (const x of l) assert.ok(existsSync(x.path), x.path);
  const h = readFileSync(join(d, 'out/index.html'), 'utf8'); assert.doesNotMatch(h, /Content-Security-Policy|rel="manifest"|undefined|NaN/); assert.match(h, /name="dd-pack" content="s:\d+,k:\d+"/); assert.match(h, /name="claude:search" content="DDstock：/);
}));

test('示意資料不能放進快照：直接停下來，什麼都不寫', () => inTemp(async d => {
  writeFileSync(join(d, 'market.json'), '{"demo":true}'); const r = await pack([], { SNAP_DIR: join(d, 'out'), OUT_DIR: d }); assert.equal(r.code, 1); assert.match(r.err, /示意資料/); assert.ok(!existsSync(join(d, 'out')));
}));
