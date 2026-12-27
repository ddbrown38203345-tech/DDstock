// 對外請求：每個網站各自排隊、控制間隔、失敗重試、磁碟快取。
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';

// 美國證管會要求程式附上聯絡信箱，沒附的可能回 403。信箱只從 GitHub 的密鑰讀，不寫進檔案和紀錄；沒設就用專案網址
export const secHeaders = (mail = process.env.SEC_CONTACT) => ({ 'User-Agent': 'DDstock public filings ' + (/^[\w.+-]{1,64}@[\w-]+(\.[\w-]+)+$/.test(mail?.trim() || '') ? mail.trim() : '(+https://github.com/ddbrown38203345-tech/DDstock/issues)') });
const GAP = { 'data.sec.gov': 500, 'www.sitca.org.tw': 1500, 'openapi.twse.com.tw': 1200, 'www.tpex.org.tw': 2500, 'api.finmindtrade.com': 900, 'query1.finance.yahoo.com': 250, 'opendata.tdcc.com.tw': 2000, 'api.fugle.tw': 1100 };
// 使用條款禁止用程式下載的網站，擋在最底層，避免之後有人不小心加回來
const DENY = /^(www|mis)\.twse\.com\.tw$/;
const tail = {}, last = {};
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const failures = [];

export const getJSON = (url, opt) => getText(url, { ...opt, parse: JSON.parse });
export async function getText(url, { tries = 3, timeout = 40000, headers = {}, xml = false, manual = false, parse = t => t } = {}) {
  const { host, hostname } = new URL(url);
  if (DENY.test(hostname)) throw new Error(`${hostname}：網站條款不允許程式下載`);
  const prev = tail[host] || Promise.resolve(); let free; tail[host] = new Promise(r => { free = r; });
  await prev;
  try {
    // 補歷史和正常更新共用冷卻時間。同一輪排隊的請求也必須再看一次。
    const fm = host === 'api.finmindtrade.com';
    if (fm && (await readCache('fm-wait'))?.until > Date.now()) throw new Error('FinMind upper limit，先等額度恢復');
    for (let k = 1; ; k++) {
      const wait = (last[host] || 0) + (GAP[host] ?? 500) - Date.now(); if (wait > 0) await sleep(wait);
      last[host] = Date.now();
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; stock-research)', Accept: xml ? 'application/rss+xml, application/xml, text/xml' : 'application/json', ...headers }, signal: AbortSignal.timeout(timeout), redirect: xml && !manual ? 'follow' : 'manual' });
        // 被轉址到安全性頁面代表網站暫時拒絕：退避一次，仍被拒就放棄，不硬闖
        if (r.status >= 300 && r.status < 400) { const e = new Error(`被網站暫時拒絕（HTTP ${r.status}）`); e.blocked = true; throw e; }
        if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
        const t = await r.text(); if (xml ? !/^\s*(<\?xml|<rss)/i.test(t.replace(/^\uFEFF/, '')) : /^\s*</.test(t)) throw new Error('回傳的是網頁，不是資料');
        const value = parse(t);
        if (fm && ([402, 403, 429].includes(+value?.status) || /upper limit/i.test(value?.msg))) throw new Error('upper limit');
        return value;
      } catch (e) {
        if (fm && ([402, 403, 429].includes(e.status) || e.message === 'upper limit')) {
          // 與 makeMeter 的退避相同。只存到期時間，不存回應內容。寫入失敗仍須通知計數器停下來。
          await writeCache('fm-wait', { until: Date.now() + 20 * 60000 }).catch(() => {});
          throw new Error(`FinMind upper limit` + (e.status ? `（HTTP ${e.status}）` : ''));
        }
        // FinMind 每次請求都要由計數器扣一次，不能在 HTTP 層額外重試。
        // 排隊仍按站點和埠號區分。錯誤訊息只帶站名，避免把隨機埠號當成 HTTP 狀態碼。
        if (fm || k >= tries || (e.blocked && k >= 2) || [400, 401, 402, 403, 404].includes(e.status)) throw new Error(`${hostname}：${e.cause?.code || e.message}`);
        await sleep(e.blocked ? 20000 : 2500 * k);
      }
    }
  } finally { free(); }
}

const ROOT = process.env.CACHE_DIR || 'cache';
export async function readCache(name) { try { return JSON.parse(await readFile(join(ROOT, name + '.json'), 'utf8')); } catch { return null; } }
export async function writeCache(name, data) {
  const f = join(ROOT, name + '.json'), tmp = f + '.' + randomUUID() + '.tmp';
  await mkdir(dirname(f), { recursive: true });
  try { await writeFile(tmp, JSON.stringify(data)); await rename(tmp, f); return data; }
  catch (e) { await rm(tmp, { force: true }); throw e; }
}
// 取得失敗時改用上一次成功的資料，並記下來讓畫面顯示「這項不是最新」
export async function cached(name, hours, fn) {
  const c = await readCache(name); if (c && Date.now() - c.at < hours * 3600e3) return c.data;
  try { const data = await fn(c?.data); await writeCache(name, { at: Date.now(), data }); return data; }
  catch (e) { failures.push({ name, error: e.message, stale: c ? new Date(c.at).toISOString() : null }); if (c) return c.data; return null; }
}
