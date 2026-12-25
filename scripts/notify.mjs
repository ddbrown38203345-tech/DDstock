// 手機推播（選用）：資料更新並檢查合格後，把今日燈號、你的提醒和停損送到手機的 ntfy App。
// 需要自己設定 GitHub Secrets：NTFY_TOPIC（別人猜不到的主題名稱）；DD_ALERTS（在網頁「設定」複製的提醒內容，可以不設）。
// 沒有設定 NTFY_TOPIC 就什麼都不做。執行紀錄是公開的，所以只印則數，不印內容。
// 用法：node scripts/notify.mjs，或 node scripts/notify.mjs --fail（更新失敗時）
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hit, say, now, clean, refit, isPrice } from '../web/core/alarm.js';
import { ID } from '../web/core/backup.js';

const n = (v, d = 0) => (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
// 讀懂使用者貼進來的提醒；格式不對的略過
export function parseAlerts(text) { let o; try { o = JSON.parse(text || '{}'); } catch { return { al: [], st: [], bad: true }; } const day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || ''); return { al: (Array.isArray(o.al) ? o.al : []).slice(0, 100).map(a => clean(a, ID, day)).filter(Boolean), st: (Array.isArray(o.st) ? o.st : []).slice(0, 200).filter(s => ID.test(s?.id || '') && +s.p > 0).map(s => ({ id: s.id, p: +s.p, at: day(s.at) ? s.at : '' })), bad: false }; }

// 決定這次要送什麼。sent：上次送過的紀錄 { day, on: [還在發生的價位提醒] }
export function decide({ market: m, rows, al = [], st = [], sent = {} }) {
  // 設定之後才分割或減資的，價位先換算成現在的股數
  const by = Object.fromEntries(rows.map(r => [r.id, r])), fit = x => ({ ...x, p: refit(x.p, x.at, by[x.id]) }); al = al.map(a => isPrice(a) ? fit(a) : a); st = st.map(fit); const L = m.light, out = [], fresh = sent.day !== m.asOf, key = a => `${a.id}|${a.op}|${a.p}`, on = al.filter(a => hit(a, by[a.id]));
  if (fresh) { const risks = m.signals.filter(s => s.side === 'risk' && s.on); out.push({ pri: L.since === 1 || L.level === 0 && L.since <= 1 ? 4 : 3, text: `${L.since === 1 ? '燈號改變，現在是' : ''}${L.name}（${n(L.score)} 分）：股票最多放資金的 ${L.max}%\n${md(m.asOf)} 加權 ${n(m.index.close, 2)}（${m.index.chg > 0 ? '+' : ''}${n(m.index.chg, 2)}%）\n${risks.length ? `亮了 ${risks.length} 個下跌徵兆：${risks.slice(0, 5).map(s => s.name).join('、')}` : '沒有下跌徵兆'}` }); }
  // 價位與均線：剛發生才送；漲跌幅和爆量：每天算一次；停損：還沒處理就每天提醒
  const once = a => ['up', 'dn', 'ma'].includes(a.op), hits = on.filter(a => once(a) ? !(sent.on || []).includes(key(a)) : fresh); if (hits.length) out.push({ pri: 4, text: `你的提醒\n${hits.slice(0, 12).map(a => `${by[a.id].name}：${now(a, by[a.id])}，達到「${say(a)}」`).join('\n')}${hits.length > 12 ? `\n還有 ${hits.length - 12} 個，請打開網頁看` : ''}` });
  const cut = fresh ? st.filter(s => by[s.id]?.c != null && by[s.id].c <= s.p) : []; if (cut.length) out.push({ pri: 5, text: `跌破停損，照計畫出場\n${cut.slice(0, 12).map(s => `${by[s.id].name}：收盤 ${n(by[s.id].c, 2)}，你設的停損是 ${n(s.p, 2)}`).join('\n')}` });
  return { out, sent: { day: m.asOf, on: on.filter(once).map(key) } };
}

export async function send(list, { topic, base = 'https://ntfy.sh', click = '', get = fetch }) {
  let ok = 0; for (const x of list) { const r = await get(`${base}/${topic}`, { method: 'POST', body: x.text, headers: { 'X-Title': 'DDstock', 'X-Priority': String(x.pri), ...(click ? { 'X-Click': click } : {}) }, signal: AbortSignal.timeout(20000) }); if (r.ok) ok++; else throw new Error(`ntfy 回應 ${r.status}`); } return ok;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const topic = process.env.NTFY_TOPIC || '', base = process.env.NTFY_URL || 'https://ntfy.sh', click = process.env.SITE_URL || '', data = process.env.OUT_DIR || 'web/data', cache = process.env.CACHE_DIR || 'cache', read = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };
  if (!topic) console.log('沒有設定 NTFY_TOPIC，不送手機推播'); else if (!/^[\w-]{10,64}$/.test(topic)) { console.log('::warning::NTFY_TOPIC 要用 10 到 64 個英文、數字、底線或減號，而且別人猜不到'); } else try {
    if (process.argv.includes('--fail')) { await send([{ pri: 4, text: '這次資料更新失敗，網站維持前一次的內容。請到 GitHub 的 Actions 看原因。' }], { topic, base, click: process.env.RUN_URL || '' }); console.log('已送出失敗通知'); }
    else { const S = read(`${data}/stocks.json`), U = read(`${data}/us.json`, { rows: [] }), rows = [...S.rows.map(r => Object.fromEntries(S.cols.map((c, i) => [c, r[i]]))), ...U.rows], a = parseAlerts(process.env.DD_ALERTS), r = decide({ market: read(`${data}/market.json`), rows, ...a, sent: read(`${cache}/notify.json`, {}) }); if (a.bad) console.log('::warning::DD_ALERTS 的內容不完整，請回網頁重新複製一次'); console.log(`已送出 ${await send(r.out, { topic, base, click })} 則推播`); mkdirSync(cache, { recursive: true }); writeFileSync(`${cache}/notify.json`, JSON.stringify(r.sent)); }
  } catch (e) { console.log(`::warning::手機推播沒有送出：${e.message}`); } // 推播失敗不影響網站更新
}
