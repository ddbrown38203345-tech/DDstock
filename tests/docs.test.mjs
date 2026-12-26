// 文件不能過時：提到的檔案、指令、名稱都要真的存在，寫死的數量和門檻要和程式一致；專案是公開的，不能有信箱、金鑰、私人快照的網址
import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';
import { THEMES } from '../lib/universe.mjs'; import { INDEX } from '../web/core/indices.js'; import { FIELDS, SETS } from '../web/core/screen.js'; import { PANELS } from '../web/core/panels.js'; import { PATTERNS, RULES } from '../web/core/strategy.js'; import { OPS } from '../web/core/alarm.js'; import { LEVELS } from '../web/core/market.js'; import { DEFAULT_RULES } from '../web/core/stock.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), text = f => readFileSync(join(ROOT, f), 'utf8'), HAND = '交接流程和維護.md', LOG = '所有歷史紀錄修改.md', NOW = ['README.md', 'CLAUDE.md', 'AGENTS.md', HAND], pkg = JSON.parse(text('package.json'));
const OUT = /^(\.git|node_modules|cache.*|dist.*|site|shots|web\/data.*|web\/vendor)$/, walk = (dir = '') => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(f => { const p = dir ? `${dir}/${f.name}` : f.name; return OUT.test(p) ? [] : f.isDirectory() ? walk(p) : f.isFile() ? [p] : []; }), files = walk();
// 歷史文件不檢查檔名：以後刪掉的檔案，歷史裡還是會提到
const each = (list, re, fn) => { for (const d of list) for (const m of text(d).matchAll(re)) fn(d, ...m.slice(1)); }, plain = p => !/^web\/data|[\u4e00-\u9fff]|newpage/.test(p);

test('文件提到的檔案、連結和指令都存在', () => {
  each(NOW, /`((?:lib|web|scripts|tests|tools|firebase|\.github)\/[^`\s]*)`/g, (d, p) => { if (plain(p)) assert.ok(existsSync(join(ROOT, p)), `${d} 提到 ${p}，但是沒有這個檔案`); });
  each([...NOW, LOG], /\]\((?!https?:|#)([^)]+)\)/g, (d, p) => assert.ok(existsSync(join(ROOT, p)), `${d} 連到 ${p}，但是沒有這個檔案`)); each([...NOW, LOG], /npm run (?:-s )?([a-z]+)/g, (d, c) => assert.ok(pkg.scripts[c], `${d} 提到 npm run ${c}，但是沒有這個指令`));
});
test('「某個檔案的某個名稱」：名稱真的在那個檔案裡', () => { let n = 0; each(NOW, /`((?:lib|web|scripts|tests|tools|\.github)\/[^`\s]+|package\.json)` 的 `([\w.-]+)`/g, (d, p, k) => { n++; const s = text(p); assert.ok(/^\w+$/.test(k) ? new RegExp(`(?<![\\w$])${k}(?![\\w$])`).test(s) : s.includes(k), `${d} 說 ${p} 裡有 ${k}，但是找不到`); }); assert.ok(n > 25, `只找到 ${n} 處，寫法改了就要改這個測試`); });
// 公司簡介照代號分成很多包，地圖只列資料夾
test('每個程式檔都寫在交接文件的檔案地圖裡', () => { const at = f => f.startsWith('web/know/co/') ? 'web/know/co/' : f, map = text(HAND).split('## 18 ')[1] || text(HAND).split('## 18. ')[1]; assert.ok(map, '找不到第 18 節'); for (const f of files) if (/^(lib|scripts|web|tools|firebase|\.github\/workflows)\/|^[^/]+\.(mjs|json)$/.test(f)) assert.ok(map.includes('`' + at(f) + '`'), `${f} 沒有寫在檔案地圖`); });
test('歷史文件最上面的版本，就是現在的版本', () => { const s = text(LOG).split('## 一、')[1] || ''; assert.equal(/^\| (\d+\.\d+\.\d+) \|/m.exec(s)?.[1], pkg.version, '版本表'); assert.equal(/^### (\d+\.\d+\.\d+)/m.exec(s)?.[1], pkg.version, '最上面的一段'); });
test('網頁上的「更新紀錄」和歷史文件是同一批版本，最上面是現在這一版', () => { const V = JSON.parse(text('web/know/ver.json')).rows, t = [...text(LOG).split('## 二、')[0].matchAll(/^\| (\d+\.\d+\.\d+) \|/gm)].map(m => m[1]); assert.deepEqual(V.map(r => r.v), t); assert.equal(V[0].v, pkg.version); for (const r of V) assert.ok(r.add.length + r.fix.length, `${r.v} 沒有寫改了什麼`); });
test('開新對話會先讀的檔案，帶得到交接文件和歷史文件', () => { const c = text('CLAUDE.md'); for (const f of [HAND, LOG]) assert.ok(c.includes(`](${f})`), f); assert.match(text('AGENTS.md'), /\]\(CLAUDE\.md\)/); assert.ok(text('README.md').includes(`](${HAND})`) && text('README.md').includes(`](${LOG})`), 'README 沒有連到兩份文件'); });

test('README 寫的數量和程式一致', () => {
  const R = text('README.md'), num = '零一二三四五六七八九十'; for (const [re, n] of [[/(\d+) 個族群的輪動/, THEMES.length], [/等 (\d+) 個指數/, INDEX.length], [/(\d+) 組現成組合/, SETS.length], [/(\d+) 種條件/, Object.values(FIELDS).flat().length], [/(\d+) 種副圖/, PANELS.length], [/(\d+) 種常見 K 線策略/, RULES.length], [/(\d+) 種策略用歷史/, RULES.length], [/(\d+) 種 K 線型態/, PATTERNS.length], [/(.)種提醒/, Object.keys(OPS).length]]) { const m = re.exec(R)?.[1]; assert.ok(m, `README 找不到「${re.source}」`); assert.equal(num.indexOf(m) > 0 ? num.indexOf(m) : +m, n, `README 的「${re.source}」`); }
});
test('燈號和兩大條件的門檻：說明文字和程式一致', () => {
  const [, g, y, o] = /r\.score >= (\d+) \? 3 : r\.score >= (\d+) \? 2 : r\.score >= (\d+) \? 1 : 0/.exec(text('web/core/market.js')) || assert.fail('燈號門檻的寫法改了，請一起改這個測試'), [r1, o1, y1, g1] = LEVELS.map(l => l.max);
  const say = (f, s) => assert.ok(text(f).includes(s), `${f} 應該寫「${s}」`); say('README.md', `${g} 分以上綠燈（持股上限 ${g1}%）、${y} 以上黃燈（${y1}%）、${o} 以上橘燈（${o1}%）、其餘紅燈（${r1}%）`); say('web/core/terms.js', `${g} 分以上綠燈、${y} 以上黃燈、${o} 以上橘燈`); say('web/views/learn.js', `紅燈只留 ${r1}%、橘燈 ${o1}%、黃燈 ${y1}%、綠燈 ${g1}%`);
  say('README.md', `本益比 ${DEFAULT_RULES.maxPE} 倍以下`); say('README.md', `單月營收至少 ${DEFAULT_RULES.minMonthRev / 1e8} 億`);
});
test('自動更新的時間：README 的時間表和流程檔一致', () => {
  const R = text('README.md'), cron = f => [...text(`.github/workflows/${f}.yml`).matchAll(/- cron: '([^']+)'/g)].map(m => m[1].split(' ')), clock = (h, m) => `${String((+h + 8) % 24).padStart(2, '0')}:${m.padStart(2, '0')}`; for (const [m, h] of cron('update')) assert.ok(R.includes(clock(h, m)), `README 沒有寫 ${clock(h, m)}`);
  const hours = cron('fill')[0][1].split(',').reduce((n, x) => { const [a, b = a] = x.split('-'); return n + (b - a) + 1; }, 0); for (const f of ['README.md', HAND]) assert.ok(text(f).includes(`一天 ${hours} 次`), `${f} 應該寫一天 ${hours} 次`);
});

test('公開的專案裡沒有信箱、金鑰、私人快照的網址', () => {
  for (const f of files) { if (/\.(png|ico|woff2?)$/.test(f) || statSync(join(ROOT, f)).size > 3e6) continue; const s = text(f);
    for (const [m] of s.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi)) assert.match(m, /@example\.|^noreply@/, `${f} 裡有信箱`);
    for (const [m] of s.matchAll(/\bghp_\w{20,}|github_pat_\w{20,}|sk-ant-[\w-]{10,}|AIza[\w-]{30,}|claude\.ai\/(?:artifact|public)\/[\w-]+/g)) assert.ok(/TEST/.test(m) || f === 'web/config.js' && m.startsWith('AIza'), `${f} 裡有金鑰或私人快照的網址`); }
});
