// 手機推播（選用）：資料更新並檢查合格後，把今日燈號、你的提醒和停損送到手機的 ntfy App。
// 在自己網站的「設定」打開就好，不用另外設定密鑰：主題名稱和設定的加密，都用 SITE_PASSWORD 算出來。
// 執行紀錄是公開的，所以只印則數，不印主題、股票和價位；快取裡存的也是加密後的內容。
// 用法：node scripts/notify.mjs --pull   取回手機送來的設定（每次執行一開始）
//       node scripts/notify.mjs          更新完成後送出推播
//       node scripts/notify.mjs --fail   更新失敗時通知
// 舊的做法仍然可以用：GitHub Secrets 的 NTFY_TOPIC（主題名稱）和 DD_ALERTS（提醒內容）
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hit, say, now, refit, isPrice } from '../web/core/alarm.js';
import { box, pack, readBox, tidy, topicOf, unpack } from '../web/core/push.js';
import { keyOf, weak } from '../web/core/lock.js';
import { saltOf } from './lock.mjs';

const n = (v, d = 0) => (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
// 讀懂使用者貼進來的提醒；格式不對的略過
export function parseAlerts(text) { try { const o = tidy(JSON.parse(text || '{}')); return { al: o.al, st: o.st, bad: false }; } catch { return { al: [], st: [], bad: true }; } }

// 決定這次要送什麼。sent：上次送過的紀錄 { day, on: [還在發生的價位提醒] }
export function decide({ market: m, rows, al = [], st = [], sent = {} }) {
  // 設定之後才分割或減資的，價位先換算成現在的股數
  const by = Object.fromEntries(rows.map(r => [r.id, r])), fit = x => ({ ...x, p: refit(x.p, x.at, by[x.id]) }); al = al.map(a => isPrice(a) ? fit(a) : a); st = st.map(fit); const L = m.light, out = [], fresh = sent.day !== m.asOf, key = a => `${a.id}|${a.op}|${a.p}`, on = al.filter(a => hit(a, by[a.id]));
  if (fresh) { const risks = m.signals.filter(s => s.side === 'risk' && s.on); out.push({ pri: L.since === 1 || L.level === 0 && L.since <= 1 ? 4 : 3, text: `${L.since === 1 ? '燈號改變，現在是' : ''}${L.name}（${n(L.score)} 分）：股票最多放資金的 ${L.max}%\n${md(m.asOf)} 加權 ${n(m.index.close, 2)}（${m.index.chg > 0 ? '+' : ''}${n(m.index.chg, 2)}%）\n${risks.length ? `亮了 ${risks.length} 個下跌徵兆：${risks.slice(0, 5).map(s => s.name).join('、')}` : '沒有下跌徵兆'}` }); }
  // 價位與均線：剛發生才送；漲跌幅和爆量：每天算一次；停損：還沒處理就每天提醒
  const once = a => ['up', 'dn', 'ma'].includes(a.op), hits = on.filter(a => once(a) ? !(sent.on || []).includes(key(a)) : fresh); if (hits.length) out.push({ pri: 4, text: `你的提醒\n${hits.slice(0, 12).map(a => `${by[a.id].name}：${now(a, by[a.id])}，達到「${say(a)}」`).join('\n')}${hits.length > 12 ? `\n還有 ${hits.length - 12} 個，請打開網頁看` : ''}` });
  const cut = fresh ? st.filter(s => by[s.id]?.c != null && by[s.id].c <= s.p) : []; if (cut.length) out.push({ pri: 5, text: `跌破停損，下次開盤就照計畫賣出\n${cut.slice(0, 12).map(s => `${by[s.id].name}：收盤 ${n(by[s.id].c, 2)}，你設的停損是 ${n(s.p, 2)}`).join('\n')}` });
  return { out, sent: { day: m.asOf, on: on.filter(once).map(key) } };
}

export async function send(list, { topic, base = 'https://ntfy.sh', click = '', get = fetch }) {
  let ok = 0; for (const x of list) { const r = await get(`${base}/${topic}`, { method: 'POST', body: x.text, headers: { 'X-Title': 'DDstock', 'X-Priority': String(x.pri), ...(click ? { 'X-Click': click } : {}) }, signal: AbortSignal.timeout(20000) }); if (r.ok) ok++; else throw new Error(`ntfy 回應 ${r.status}`); } return ok;
}
// 去信箱看有沒有新的設定。old：快取裡那一份（加密的文字）。回傳 { text 要存的, data 內容, fresh 是不是新的, hello 是不是剛打開 }
export async function pull({ key, topic, base = 'https://ntfy.sh', old = '', get = fetch }) {
  const o = old ? await unpack(key, old) : null, was = o ? tidy(o) : null, r = await get(`${base}/${box(topic)}/json?poll=1&since=12h`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`ntfy 回應 ${r.status}`);
  const { cfg } = await readBox(key, await r.text()); if (!cfg || was && cfg.u <= was.u) return { text: was ? old : '', data: was, fresh: false, hello: false };
  // 回條：手機上的「設定」就看得到 GitHub 收到了
  await get(`${base}/${box(topic)}`, { method: 'POST', body: await pack(key, { ack: cfg.u, at: Date.now() }), headers: { 'X-Priority': '1' }, signal: AbortSignal.timeout(20000) });
  return { text: cfg.text, data: cfg.data, fresh: true, hello: cfg.data.on && !was?.on };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env, has = a => process.argv.includes(a), base = env.NTFY_URL || 'https://ntfy.sh', data = env.OUT_DIR || 'web/data', cache = env.CACHE_DIR || 'cache', read = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } }, FILE = `${cache}/push.json`, repo = env.GITHUB_REPOSITORY || '';
  const click = env.SITE_URL || (repo.includes('/') ? `https://${repo.split('/')[0].toLowerCase()}.github.io/${repo.split('/')[1]}/` : ''), pass = env.SITE_PASSWORD || '';
  try {
    let topic = env.NTFY_TOPIC || '', key = null, cfg = null; if (topic && !/^[\w-]{10,64}$/.test(topic)) { console.log('::warning::NTFY_TOPIC 要用 10 到 64 個英文、數字、底線或減號，而且別人猜不到'); topic = ''; }
    if (pass && !weak(pass)) { key = await keyOf(pass, saltOf(repo || undefined)); const o = await unpack(key, read(FILE, {}).t || ''); cfg = o ? tidy(o) : null; }
    if (has('--pull')) {
      if (!key) console.log('沒有設定 SITE_PASSWORD，略過手機推播的設定'); else {
        const own = await topicOf(key), r = await pull({ key, topic: own, base, old: read(FILE, {}).t || '' }); cfg = r.data;
        if (r.fresh) { mkdirSync(cache, { recursive: true }); writeFileSync(FILE, JSON.stringify({ t: r.text })); if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, 'changed=true\n'); }
        if (r.hello) await send([{ pri: 3, text: '推播接好了。之後每次資料更新，會送今天的燈號、你的提醒和跌破停損的持股。改了提醒或停損，會自動跟上。' }], { topic: own, base, click });
        // 自選和持股給補歷史的程式優先補。這份沒有加密，所以放在快取以外的地方，執行完就不見了
        if (env.FIRST_FILE) writeFileSync(env.FIRST_FILE, JSON.stringify(cfg?.on ? cfg.w : [])); console.log(r.fresh ? '收到新的推播設定' : cfg?.on ? '推播設定沒有改變' : '沒有打開手機推播');
      }
    } else {
      if (!topic && cfg?.on) topic = await topicOf(key);
      if (!topic) console.log('沒有打開手機推播');
      else if (has('--fail')) { await send([{ pri: 4, text: '這次資料更新失敗，網站維持前一次的內容。請到 GitHub 的 Actions 看原因。' }], { topic, base, click: env.RUN_URL || '' }); console.log('已送出失敗通知'); }
      else { const S = read(`${data}/stocks.json`), U = read(`${data}/us.json`, { rows: [] }), rows = [...S.rows.map(r => Object.fromEntries(S.cols.map((c, i) => [c, r[i]]))), ...U.rows], a = parseAlerts(env.DD_ALERTS), mix = { al: [...(cfg?.al || []), ...a.al], st: [...(cfg?.st || []), ...a.st] }, r = decide({ market: read(`${data}/market.json`), rows, ...mix, sent: read(`${cache}/notify.json`, {}) }); if (a.bad) console.log('::warning::DD_ALERTS 的內容不完整，請重新貼一次'); console.log(`已送出 ${await send(r.out, { topic, base, click })} 則推播`); mkdirSync(cache, { recursive: true }); writeFileSync(`${cache}/notify.json`, JSON.stringify(r.sent)); }
    }
  } catch (e) { console.log(`::warning::手機推播沒有送出：${e.message}`); } // 推播失敗不影響網站更新
}
