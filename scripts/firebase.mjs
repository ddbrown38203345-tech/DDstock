// 每次更新時，替網站把 Firebase 設定好（選用，GitHub Secrets 有 FIREBASE_KEY 才會做）。由 update.yml 執行
// 用法：node scripts/firebase.mjs --config   上鎖之後：把登入要用的三個公開識別碼放進 site/config.js，手機才能登入
//       node scripts/firebase.mjs --host     發布到 HOST_NAME 開頭的 Firebase 網址，並更新規則、放好鑰匙。專用連結和免密碼登入靠這一步。有設 MY_GMAILS 的，名單上的 Gmail 一登入就看得到真實行情
// 執行紀錄是公開的：不印金鑰、信箱、鑰匙和專用連結
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { firebase, readKey } from '../lib/firebase.mjs';
import { mailsIn, ready } from '../web/core/google.js';
import { bitsOf, keyOf, ownSalt, toB64, weak } from '../web/core/lock.js';
import { topicOf } from '../web/core/push.js';
import { saltOf } from './lock.mjs';

const ROLE = '到 Google Cloud 的「IAM 與管理」，找到 firebase-adminsdk 開頭的服務帳戶，加上「Firebase 管理員」（Firebase Admin）這個角色，再重新執行一次';
export async function config(F, file) { const c = await F.config(); if (!ready(c)) throw new Error('Firebase 的登入設定不完整，請確認已經開啟 Google 登入'); writeFileSync(file, `export const CLOUD = ${JSON.stringify(c)};\n`); }
// 順序不能換：網站先放上去，規則和鑰匙才換成新的
// mine：使用者自己的 Gmail 名單。沒設就完全不動。inside：現在進得來的有幾個。執行紀錄是公開的，兩個都只回報幾個，不帶出是哪些
export async function host(F, { dir, want, password, repo, rules, rounds, mine = '' }) {
  const bad = weak(password); if (bad) throw new Error(`SITE_PASSWORD ${bad}`); const s = await F.site(want), r = await F.deploy(dir, s.id), salt = saltOf(repo), changed = await F.rules(rules);
  await F.patch('site/key', { k: toB64(await bitsOf(password, salt, rounds)), v: 1, t: await topicOf(await keyOf(password, await ownSalt(salt), rounds)), url: s.url }); const { all, odd } = mailsIn(mine);
  return { ...s, ...r, changed, odd: odd.length, mails: all.length ? await F.members(all, !odd.length) : null, inside: await F.list('members').then(l => l.length, () => null) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env, say = t => { console.log(t); if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, t.replace(/^::\w+::/, '') + '\n\n'); };
  try {
    const acc = readKey(env.FIREBASE_KEY); if (!acc) console.log('沒有設定 FIREBASE_KEY，略過'); else {
      const F = firebase(acc);
      if (process.argv.includes('--config')) { await config(F, 'site/config.js'); console.log('登入設定放好了'); }
      else {
        const r = await host(F, { dir: 'site', want: env.HOST_NAME || acc.project, password: env.SITE_PASSWORD || '', repo: env.GITHUB_REPOSITORY, rules: readFileSync('firebase/firestore.rules', 'utf8'), mine: env.MY_GMAILS });
        say(`網站放到 ${r.url}（${r.files} 個檔案，新傳 ${r.sent} 個）${r.changed ? '，雲端規則也更新了' : ''}`); if (r.fresh) say(`::notice::新的網址第一次用，請到 Google Cloud 的憑證頁，把 ${r.url} 加進「已授權的重新導向 URI」，才能在新網址用 Google 登入`);
        if (r.inside !== null) say(`進得來的 Gmail 目前有 ${r.inside} 個。是哪些：Firebase 主控台 → Firestore Database → members`);
        if (r.mails) say(`名單上的 Gmail 有 ${r.mails[0]} 個，這次新加 ${r.mails[1]} 個、移除 ${r.mails[2]} 個`); if (r.odd) say(`::warning::MY_GMAILS 有 ${r.odd} 個不像信箱，已略過。一行一個，要寫完整（有 @）`);
      }
    }
  } catch (e) {
    // 要改設定的（權限不夠、金鑰貼錯）再試也沒用，只提醒；原本的網址照常更新。連線問題才算失敗，讓 care.yml 再試
    say(`::warning::Firebase 這一步沒有完成：${e.message}${e.status === 403 ? `。${ROLE}` : ''}`); if (process.argv.includes('--host') && !e.fixed && !/^(FIREBASE_KEY|SITE_PASSWORD|Firebase )/.test(e.message)) process.exitCode = 1;
  }
}
