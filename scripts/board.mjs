// 盤中快照（選用）：把全市場現在的漲跌、成交金額和當天走勢，上鎖後放到自己的 Firebase，網頁的區塊圖和 K 線牆就不用等到傍晚更新。
// 由 watch.yml 在開盤日執行，不使用 AI。價格來自 Yahoo，慢約 20 分鐘；沒有設 FIREBASE_KEY 就略過。執行紀錄是公開的，只印檔數
// 用法：node scripts/board.mjs         抓、上鎖、放上去
//       node scripts/board.mjs --us    美股和美國指數，晚上開盤時放
//       node scripts/board.mjs --try   只抓幾檔，確認來源沒有改格式
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dayOfAll, symOf } from '../lib/intraday.mjs';
import { firebase, readKey } from '../lib/firebase.mjs';
import { packBoard } from '../web/core/day.js';
import { dayOf } from '../web/core/live.js';
import { INDEX as WORLD } from '../web/core/indices.js';
import { US } from '../lib/universe.mjs';
import { keyOf, seal, toB64, weak } from '../web/core/lock.js';
import { saltOf } from './lock.mjs';

// 櫃買指數：Yahoo 的 ^TWOII 查不到了（404），改用 IX0043.TWO，2026/12/31 核對過昨收和櫃買中心的一樣
const INDEX = [['TWII', '^TWII'], ['TPEX', 'IX0043.TWO']], plain = s => s.replace(/\.TWO?$/, '');
// 除權息當天，漲跌要和除權息後的參考價比。配股有沒有換算好不確定的，那天先不放
export function base(row, x, day) {
  const e = row?.[4], ex = e?.[0] === day ? e : null; if (!ex) return x; if (ex[2]) return null;
  const pv = x.pv - (ex[1] || 0); return pv > 0 ? { ...x, pv } : null;
}
// rows：上次更新時存的對照表 { 代號: [名稱, 是不是上櫃, 收盤, 分割紀錄, 下次除權息] }
export async function board(rows, { day, get } = {}) {
  const q = await dayOfAll([...INDEX.map(([k, s]) => [k, s]), ...Object.entries(rows).map(([id, r]) => [id, symOf(id, r[1])])], { get }), out = {}, ix = {}; let at = 0;
  for (const [k, s] of INDEX) { const x = q[plain(s)]; if (x?.day.d === day && x.pv > 0) ix[k] = [+x.c.toFixed(2), +x.pv.toFixed(2)]; delete q[plain(s)]; } // 大盤：[現在, 昨收]
  for (const [id, x] of Object.entries(q)) { if (x.day.d !== day || !(x.pv > 0)) continue; const y = base(rows[id], x, day); if (!y) continue; out[id] = y; at = Math.max(at, x.at); }
  return { n: Object.keys(out).length, at, ix, ...packBoard(out) };
}
export async function put(F, key, b, day) {
  for (const k of ['tick', 'live']) await F.patch('site/' + k, { d: toB64(await seal(key, JSON.stringify({ day, at: b.at, rows: b[k], ...(k === 'live' && { ix: b.ix }) }), k)), at: Math.floor(b.at / 1e3) });
}

// 美股：追蹤的個股和美國的指數放在同一份。標普 500 最近 40 分鐘有成交才算開盤中，不然回傳 null（還沒開盤、休市、已經收盤）
const SPX = '^GSPC';
export async function boardUS({ now = Date.now(), get, list = US } = {}) {
  const ix = WORLD.filter(x => x.group === '美國'), q = await dayOfAll([...ix.map(x => [x.k, x.sym]), ...list.map(u => [u.id, u.id])], { get }), s = q[SPX]; if (!usOpen(s, now)) return null;
  const day = s.day.d, out = {}, X = {}; let at = 0; for (const [id, x] of Object.entries(q)) { if (x.day.d !== day || !(x.pv > 0)) continue; const i = ix.find(o => o.sym === id); if (i) X[i.k] = [+x.c.toFixed(2), +x.pv.toFixed(2)]; if (id[0] !== '^') { out[id] = x; at = Math.max(at, x.at); } }
  return { day, at, n: Object.keys(out).length, ix: X, ...packBoard(out) };
}
export const usOpen = (spx, now) => !!spx && now - spx.at < 24e5;
export const putUS = async (F, key, b) => F.patch('site/us', { d: toB64(await seal(key, JSON.stringify({ day: b.day, at: b.at, ix: b.ix, rows: b.live, tick: b.tick }), 'us')), at: Math.floor(b.at / 1e3) });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env, day = env.TRY_DAY || dayOf(Date.now());
  try {
    if (process.argv.includes('--try')) { const q = await dayOfAll([['2330', '2330.TW'], ['6488', '6488.TWO'], ['0050', '0050.TW'], ['NVDA', 'NVDA'], ...INDEX]), lost = INDEX.filter(([, s]) => !q[plain(s)]).map(([k]) => k); console.log(`抓到 ${Object.keys(q).length} 檔的走勢，各 ${Object.values(q).map(x => x.day.p.length).join('、')} 點`); if (lost.length) console.log(`::warning::盤中查不到大盤指數：${lost.join('、')}，來源可能改了代號`); if (!Object.keys(q).length || lost.length) process.exitCode = 1; }
    else {
      const acc = readKey(env.FIREBASE_KEY), pass = env.SITE_PASSWORD || ''; if (!acc || weak(pass)) console.log('沒有設定 FIREBASE_KEY 或網站密碼，略過'); else if (process.argv.includes('--us')) {
        const b = await boardUS(); if (!b) console.log('美股現在沒有交易，不換快照'); else { await putUS(firebase(acc), await keyOf(pass, saltOf(env.GITHUB_REPOSITORY || 'ddstock')), b); console.log(`美股快照放好了：${b.n} 檔`); }
      } else {
        let rows = {}; try { rows = JSON.parse(readFileSync(`${env.CACHE_DIR || 'cache'}/px.json`, 'utf8')).rows || {}; } catch { /* 還沒有更新過 */ }
        const b = await board(rows, { day }); if (b.n < 300) console.log(`今天只有 ${b.n} 檔有報價（還沒開盤或休市），不換快照`); else { await put(firebase(acc), await keyOf(pass, saltOf(env.GITHUB_REPOSITORY || 'ddstock')), b, day); const lost = INDEX.filter(([k]) => !b.ix[k]).map(([k]) => k); console.log(`${lost.length ? `::warning::盤中快照少了大盤指數 ${lost.join('、')}，來源可能改了代號。` : ''}盤中快照放好了：${b.n} 檔`); }
      }
    }
  } catch (e) { console.log(`::warning::盤中快照這次沒有更新：${e.message}`); } // 放不上去不影響停損檢查，網頁會用上一次的
}
