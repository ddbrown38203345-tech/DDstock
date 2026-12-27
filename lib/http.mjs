// 對外請求：每個網站各自排隊、控制間隔、失敗重試、磁碟快取。
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const GAP = { 'data.sec.gov': 500, 'www.sitca.org.tw': 1500, 'openapi.twse.com.tw': 1200, 'www.tpex.org.tw': 2500, 'api.finmindtrade.com': 900, 'query1.finance.yahoo.com': 250, 'opendata.tdcc.com.tw': 2000, 'api.fugle.tw': 1100 };
// 使用條款禁止用程式下載的網站，擋在最底層，避免之後有人不小心加回來
const DENY = /^(www|mis)\.twse\.com\.tw$/;
const tail = {}, last = {};
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const failures = [];

export const getJSON = (url, opt) => getText(url, { ...opt, parse: JSON.parse });
export async function getText(url, { tries = 3, timeout = 40000, headers = {}, xml = false, manual = false, parse = t => t } = {}) {
  const host = new URL(url).host; if (DENY.test(host)) throw new Error(`${host}：網站條款不允許程式下載`);
  const prev = tail[host] || Promise.resolve(); let free; tail[host] = new Promise(r => { free = r; });
  await prev;
  try {
    for (let k = 1; ; k++) {
      const wait = (last[host] || 0) + (GAP[host] ?? 500) - Date.now(); if (wait > 0) await sleep(wait);
      last[host] = Date.now();
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; stock-research)', Accept: xml ? 'application/rss+xml, application/xml, text/xml' : 'application/json', ...headers }, signal: AbortSignal.timeout(timeout), redirect: xml && !manual ? 'follow' : 'manual' });
        // 被轉址到安全性頁面代表網站暫時拒絕：退避一次，仍被拒就放棄，不硬闖
        if (r.status >= 300 && r.status < 400) { const e = new Error(`被網站暫時拒絕（HTTP ${r.status}）`); e.blocked = true; throw e; }
        if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
        const t = await r.text(); if (xml ? !/^\s*(<\?xml|<rss)/i.test(t.replace(/^\uFEFF/, '')) : /^\s*</.test(t)) throw new Error('回傳的是網頁，不是資料'); return parse(t);
      } catch (e) {
        if (k >= tries || (e.blocked && k >= 2) || [400, 401, 402, 403, 404].includes(e.status)) throw new Error(`${host}：${e.cause?.code || e.message}`);
        await sleep(e.blocked ? 20000 : 2500 * k);
      }
    }
  } finally { free(); }
}

const ROOT = process.env.CACHE_DIR || 'cache';
export async function readCache(name) { try { return JSON.parse(await readFile(join(ROOT, name + '.json'), 'utf8')); } catch { return null; } }
export async function writeCache(name, data) { const f = join(ROOT, name + '.json'); await mkdir(dirname(f), { recursive: true }); await writeFile(f + '.tmp', JSON.stringify(data)); await rename(f + '.tmp', f); return data; }
// 取得失敗時改用上一次成功的資料，並記下來讓畫面顯示「這項不是最新」
export async function cached(name, hours, fn) {
  const c = await readCache(name); if (c && Date.now() - c.at < hours * 3600e3) return c.data;
  try { const data = await fn(); await writeCache(name, { at: Date.now(), data }); return data; }
  catch (e) { failures.push({ name, error: e.message, stale: c ? new Date(c.at).toISOString() : null }); if (c) return c.data; return null; }
}
