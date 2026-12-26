// 抓新聞：大盤財經標題（RSS）、交易所新聞稿、公司重大訊息、成交熱門股的個股新聞。逐日累積，只留標題、時間、出處和連結，不存內文。
// 任何一個來源抓不到都不影響行情：沿用之前存的，並記下來。
import { getText, getJSON, failures } from './http.mjs';
import { finmind, rocDate } from './providers.mjs';
import { dedupe, glue, merge, parseRss, parseStockNews, plain, post, safe } from '../web/core/news.js';

// Yahoo 股市與中央社的 RSS 開放個人、非商業使用，條件是保留出處。[分類, 出處, 網址]
export const FEEDS = [
  ['tw', 'Yahoo股市', 'https://tw.stock.yahoo.com/rss?category=tw-market'],
  ['intl', 'Yahoo股市', 'https://tw.stock.yahoo.com/rss?category=intl-markets'],
  ['tw', '中央社', 'https://feeds.feedburner.com/rsscna/finance'],
];
export const KEEP = { mk: 4, co: 90, st: 9 }; // 各留幾天。公司公告官方只給當天，所以自己每天累積

// 證交所新聞稿（公開資料）：只有日期沒有時間。活動花絮和行情無關，不收
const PARTY = /競賽|圓滿|閉幕|落幕|開幕|頒獎|獲獎|榮獲|校園|講座|論壇|研討會|徵文|記者會|揭牌|參訪|簽署|春聯|紅包袋|志工|公益|馬拉松|園遊會|攜手|表揚|音樂會|體驗營|參觀/;
export const parseExchange = rows => (Array.isArray(rows) ? rows : []).map(r => [rocDate(r.Date) || '', plain(r.Title).slice(0, 140), '證交所', String(r.Url || '')]).filter(r => r[0] && r[1] && safe(r[3]) && !PARTY.test(r[1]));
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// old：上次存的；co：這次的公司公告 [[日期, 時間, 代號, 主旨], …]；top：要抓個股新聞的代號；fm：計次用的 FinMind 呼叫
export async function collect({ old = {}, co = [], top = [], today, now = Date.now(), fm, live = true, log = () => {}, text = getText, json = getJSON, stock = (id, d) => finmind('TaiwanStockNews', { data_id: id, start_date: d }) }) {
  const mk = { tw: [], intl: [], ex: [] }; let ok = 0, rss = 0;
  if (live) await Promise.all([
    ...FEEDS.map(async ([g, s, url]) => { try { const l = parseRss(await text(url, { xml: true, tries: 2, timeout: 20000 }), s); log(`  新聞 ${s}（${g}）：${l.length} 則${l[0] ? `，最新 ${l[0][0]}` : ''}`); if (l.length) { ok++; rss++; mk[g].push(...l); } } catch (e) { log(`  新聞 ${s}（${g}）沒有取得：${e.message}`); } }),
    (async () => { try { mk.ex = parseExchange(await json('https://openapi.twse.com.tw/v1/news/newsList', { tries: 2, timeout: 20000 })).slice(0, 40); if (mk.ex.length) ok++; log(`  新聞 證交所：${mk.ex.length} 則`); } catch (e) { log(`  新聞 證交所沒有取得：${e.message}`); } })(),
  ]);
  const out = { at: live && ok ? new Date(now).toISOString() : old.at || null, mk: {}, co: [], st: {} };
  for (const g of Object.keys(mk)) out.mk[g] = merge((old.mk?.[g] || []).filter(r => g !== 'ex' || !PARTY.test(r[1])), mk[g], { from: plus(today, -(g === 'ex' ? 7 : KEEP.mk)), max: g === 'ex' ? 30 : 90 });
  if (live && !rss) failures.push({ name: 'news', error: '財經新聞沒有取得', stale: old.at || null });
  // 公司公告：同一家、同一天、同一個主旨只留一筆（只差空白的算同一個）
  const m = new Map(); for (const r of [...(old.co || []), ...co]) if (r[0] >= plus(today, -KEEP.co)) m.set(r[0] + r[2] + r[3].replace(/\s+/g, ''), [r[0], r[1], r[2], glue(r[3])]); out.co = [...m.values()].sort((a, b) => { const p = a[0] + a[1], q = b[0] + b[1]; return p < q ? 1 : p > q ? -1 : 0; });
  // 個股新聞：一檔一天算一次，所以只抓成交最熱的幾檔；其他股票打開時由瀏覽器自己查。來源的一天是台灣早上 8 點到隔天早上 8 點
  let n = 0; if (live && fm) for (const id of top) { const r = await fm(() => stock(id, new Date(now).toISOString().slice(0, 10))); if (r === undefined) break; const l = parseStockNews(r); n += l.length; out.st[id] = l; }
  for (const [id, l] of Object.entries(old.st || {})) out.st[id] = [...(out.st[id] || []), ...l]; for (const [id, l] of Object.entries(out.st)) { const v = dedupe(l).filter(r => r[0] >= plus(today, -KEEP.st) && !post(r)).slice(0, 25); if (v.length) out.st[id] = v; else delete out.st[id]; }
  if (n) log(`  個股新聞：${Object.keys(out.st).length} 檔有資料，這次抓到 ${n} 則`); return out;
}
