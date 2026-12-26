// 看現況：main 在哪一版、有沒有還沒合併的分支、自動流程有沒有失敗、最近一次資料檢查的提醒、補歷史還剩多少
// 用法：npm run status。只看不改。需要已經登入的 gh（GitHub 的指令工具），claude.ai 的雲端環境裡本來就有
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile), sh = async (cmd, ...a) => (await run(cmd, a, { maxBuffer: 64e6 })).stdout.trim(), git = (...a) => sh('git', ...a), quiet = p => p.catch(() => '');
const REPO = /([^/:]+\/[^/]+?)(?:\.git)?$/.exec(await git('remote', 'get-url', 'origin'))[1], api = async path => { const s = await sh('gh', 'api', `repos/${REPO}/${path}`); try { return JSON.parse(s); } catch { return s; } };
const tw = t => new Date(Date.parse(t) + 8 * 36e5).toISOString().slice(5, 16).replace('T', ' ').replace('-', '/'), ver = async ref => JSON.parse(await git('show', `${ref}:package.json`)).version, ahead = async (a, b) => +await git('rev-list', '--count', `${a}..${b}`);

console.log('── 程式 ──'); await git('fetch', '-q', '--prune', 'origin', '+refs/heads/*:refs/remotes/origin/*'); const M = 'origin/main';
console.log(`main：${await ver(M)}，${await git('log', '-1', '--format=%h %s', M)}（${tw(await git('log', '-1', '--format=%cI', M))}）`);
const dirty = (await git('status', '--short')).split('\n').filter(Boolean).length; console.log(`這裡：${await ver('HEAD')}，比 main 多 ${await ahead(M, 'HEAD')} 個提交、少 ${await ahead('HEAD', M)} 個${dirty ? `，另外有 ${dirty} 個檔案還沒提交` : ''}`);
for (const b of (await git('for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', 'refs/remotes/origin')).split('\n').filter(b => b.includes('/') && b !== M && !/\/HEAD$/.test(b)).slice(0, 8)) { const n = await ahead(M, b); if (n) console.log(`還沒合併：${b.replace('origin/', '')} 多 ${n} 個提交，最後是「${await git('log', '-1', '--format=%s', b)}」（${tw(await git('log', '-1', '--format=%cI', b))}）`); }

// 還開著的 PR：多半是 GPT（Codex）照 GPT分工.md 做的，看自動檢查過了沒有
const say = { success: '自動檢查通過', failure: '自動檢查沒過', cancelled: '自動檢查取消了' }; for (const p of await quiet(api('pulls?state=open&per_page=20')) || []) { const c = (await quiet(api(`commits/${p.head.sha}/check-runs`)))?.check_runs || [], bad = c.find(r => r.conclusion && r.conclusion !== 'success' && r.conclusion !== 'skipped'); console.log(`等檢查的 PR：第 ${p.number} 號「${p.title}」（${p.head.ref}），${!c.length ? '還沒有自動檢查' : c.some(r => !r.conclusion) ? '自動檢查還在跑' : say[bad ? bad.conclusion : 'success'] || '自動檢查有問題'}`); }

console.log('\n── 自動流程（main）──'); let l; try { l = (await api('actions/runs?branch=main&per_page=100')).workflow_runs; } catch (e) { console.log(`讀不到 GitHub 的執行紀錄：${e.code === 'ENOENT' ? '這台沒有 gh' : (e.stderr || e.message).trim().split('\n')[0]}。直接看 https://github.com/${REPO}/actions`); process.exit(1); }
// 一次執行的完整紀錄，去掉每行前面的時間
const log = async r => { if (!r) return []; const j = (await api(`actions/runs/${r.id}/jobs`)).jobs[0]; return String(await api(`actions/jobs/${j.id}/logs`)).split('\n').map(s => s.replace(/^\S+Z /, '').trim()); }, tell = (L, re, max = 40) => { for (const s of L.filter(s => re.test(s)).slice(0, max)) console.log('  ' + s.replace(/^\d\d:\d\d:\d\d /, '').replace(/^##\[\w+\]/, '')); };
const last = {}; for (const name of [...new Set(l.map(r => r.name))]) {
  const a = l.filter(r => r.name === name), done = a.filter(r => r.conclusion), bad = done.filter(r => !['success', 'cancelled', 'skipped'].includes(r.conclusion)), x = done[0]; last[name] = done.find(r => r.conclusion === 'success');
  console.log(`${name}：${x ? `最近一次 ${tw(x.run_started_at)} ${{ success: '成功', failure: '失敗', cancelled: '取消' }[x.conclusion] || x.conclusion}，${Math.round((Date.parse(x.updated_at) - Date.parse(x.run_started_at)) / 1e3)} 秒` : '還沒跑完'}；近 ${done.length} 次失敗 ${bad.length} 次${a.length > done.length ? `；${a.length - done.length} 個正在跑或排隊` : ''}`); for (const r of bad.slice(0, 3)) console.log(`  失敗：${tw(r.run_started_at)} ${r.html_url}`);
  if (bad[0]) tell(await quiet(log(bad[0])) || [], /^✘ |^not ok |^##\[error\]/, 6);
}
const [U, F] = await Promise.all(['更新看盤資料', '補歷史資料'].map(k => log(last[k]).catch(() => ['##[notice]讀不到這次的紀錄'])));
console.log('\n── 最近一次成功更新的內容 ──'); tell(U, /^\d\d:\d\d:\d\d 完成：|^[△✘] |^  - |^資料檢查|^##\[notice\]|^沒有打開手機推播/); console.log('\n── 補歷史 ──'); tell(F, /件沒補|歷史都補齊|^##\[notice\]/);
// 不會自動更新的內容，到期的列出來
const todo = JSON.parse(readFileSync(new URL('../web/know/todo.json', import.meta.url), 'utf8')).rows, ym = new Date(Date.now() + 288e5).toISOString().slice(0, 7), due = todo.filter(x => x.next <= ym);
console.log(`\n── 不會自動更新的內容 ──\n${due.length ? due.map(x => `該看了：${x.t}（上次 ${x.last}）。${x.how}`).join('\n') : `都還沒到期，下一次是 ${todo.map(x => x.next).sort()[0]}`}`);
