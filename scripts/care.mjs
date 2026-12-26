// 網站自己照顧自己：更新失敗就再試、太久沒更新就補跑一次、讓 GitHub 不要停掉排程。由 care.yml 執行，不使用 AI，也不會改程式。
// 用法：node scripts/care.mjs（加 --dry 只說要做什麼，不真的做）
import { fileURLToPath } from 'node:url';

export const TRIES = 3, LATE = 30; // 同一次更新最多跑 3 遍；超過 30 小時沒有成功就補跑（每天都有排程，週末也有）
// 程式或密碼的問題，再試幾次都一樣，要由人處理
const HOPELESS = /測試程式|上鎖/;
// runs：「更新看盤資料」在 main 最近幾次，新的在前。steps：最近一次失敗的步驟名稱。回傳要做什麼和原因
export function plan({ runs, steps = [], now = Date.now() }) {
  const busy = runs.some(r => r.status !== 'completed'), last = runs[0], good = runs.find(r => r.conclusion === 'success'), hours = good ? (now - Date.parse(good.updated_at)) / 36e5 : Infinity;
  if (busy) return { do: '', why: '正在更新，不用處理' }; if (!last) return { do: '', why: '還沒有更新過' };
  if (last.conclusion === 'failure') { const stop = steps.find(s => HOPELESS.test(s)); if (stop) return { do: '', why: `停在「${stop}」，再試也一樣，要由人處理` }; if (last.run_attempt < TRIES) return { do: 'rerun', id: last.id, why: `第 ${last.run_attempt} 遍失敗（${steps.join('、') || '原因不明'}），再試一次` }; }
  if (hours > LATE) return { do: 'start', why: good ? `已經 ${Math.round(hours)} 小時沒有成功更新，補跑一次` : '最近都沒有成功過，補跑一次' };
  return { do: '', why: last.conclusion === 'failure' ? `已經試了 ${last.run_attempt} 遍，等下一次排程` : `${Math.round(hours)} 小時前更新成功，不用處理` };
}
// 重新啟用會把 60 天的計時歸零。使用者自己停掉的（disabled_manually）不碰
export const wake = list => list.filter(w => w.state !== 'disabled_manually' && w.path.startsWith('.github/')).map(w => w.id);

export async function care({ repo, token, dry = false, get = fetch, log = console.log, now }) {
  const api = async (path, method = 'GET', body) => { const r = await get(`https://api.github.com/repos/${repo}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ddstock' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`GitHub 回應 ${r.status}（${method} ${path.split('?')[0]}）`); return r.status === 204 || r.status === 201 ? null : r.json(); };
  const runs = (await api('actions/workflows/update.yml/runs?branch=main&per_page=30')).workflow_runs, bad = runs[0]?.conclusion === 'failure' ? (await api(`actions/runs/${runs[0].id}/jobs`)).jobs : [], steps = bad.flatMap(j => (j.steps || []).filter(s => s.conclusion === 'failure').map(s => s.name));
  const p = plan({ runs, steps, now }), ids = wake((await api('actions/workflows?per_page=50')).workflows); log(`更新看盤資料：${p.why}`); if (dry) { log(`只是試跑，沒有真的做。會啟用 ${ids.length} 個流程${p.do ? `，還會${p.do === 'rerun' ? '再試一次' : '補跑一次'}` : ''}`); return p; }
  for (const id of ids) await api(`actions/workflows/${id}/enable`, 'PUT'); log(`${ids.length} 個自動流程都開著`);
  if (p.do === 'rerun') await api(`actions/runs/${p.id}/rerun-failed-jobs`, 'POST'); if (p.do === 'start') await api('actions/workflows/update.yml/dispatches', 'POST', { ref: 'main' }); return p;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) try { await care({ repo: process.env.GITHUB_REPOSITORY, token: process.env.GH_TOKEN, dry: process.argv.includes('--dry') }); } catch (e) { console.log(`::warning::${e.message}`); process.exitCode = 1; }
