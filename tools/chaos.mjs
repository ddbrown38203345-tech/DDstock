// G21：只在示意資料副本一次弄壞一處，逐案對照原本的 verify 和 Chromium 畫面。
// node tools/chaos.mjs [案例編號 ...] [--strict]。--strict 會讓驗證器沒發現的案例回傳失敗。
import assert from 'node:assert/strict';
import { cpSync, lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verify } from '../scripts/verify-data.mjs';
import { pack, unpack } from '../web/core/kbars.js';
import { start, layout, STATE } from './browser.mjs';

const src = fileURLToPath(new URL('../web/data/', import.meta.url));
const path = (dir, name) => join(dir, name + '.json');
const read = (dir, name) => JSON.parse(readFileSync(path(dir, name), 'utf8'));
assert.equal(read(src, 'market').demo, true, '只測 npm run demo 產生的示意資料');
const cases = [];
function add(id, what, file, hash, field, change) {
  cases.push({ id, what, file, hash, field, change });
}

// 欄位從 Chromium 實際排版後的可見文字擷取。對照組找不到欄位就報錯，不能把測試跑不動當成資料被擋下。
const quote = /加權指數 \S+ 收盤 \S+/, light = /股票最多放資金的 \S+/, month = /中途跌超過 \S+ 的機率是 [^，。]+/;
const mk = (id, what, field, change) => add(id, what, 'market', 'home', field, change);
mk('M01', '來源回傳 HTML 登入頁', quote, () => '<html><title>Sign in</title></html>');
mk('M02', '大盤日期倒退 10 天', quote, m => { m.asOf = new Date(Date.parse(m.asOf) - 10 * 864e5).toISOString().slice(0, 10); });
mk('M03', '昨天收盤冒充今天', quote, m => { m.index.close = m.index.bars.at(-2)[4]; });
mk('M04', '加權指數收盤多一個零', quote, m => { m.index.close *= 10; });
mk('M05', '成交金額混用元與千元', /成交 \S+ 億/, m => { m.index.amount *= 1000; });
mk('M06', '指數單日跌 38%', /加權指數 \S+ 收盤 \S+ [▲▼] \S+/, m => { m.index.chg = -38; });
mk('M07', '燈號持股上限超過本金', light, m => { m.light.max = 180; });
mk('M08', '燈號分數超過滿分', light, m => { m.light.score = 300; });
mk('M09', '一個月下跌機率超過 100%', month, m => { m.fc.find(f => f.h === 20).ddP = 1.7; });
mk('M10', '市場徵兆缺一項', light, m => { m.signals[0].on = null; });
mk('M11', '市場徵兆整欄空白', light, m => { for (const t of m.signals) t.on = null; });
mk('M12', '上漲家數大於全部股票', /漲／跌家數 \S+/, m => { m.updown[0] = m.total * 2; });
mk('M13', '外資買賣超正負顛倒', /外資（億） \S+/, m => { m.flows.inst.at(-1)[1][0] *= -1; });
mk('M14', '法人涵蓋數歸零但留舊金額', /外資（億） \S+/, m => { m.instN = 0; });

const row = s => s.rows.find(r => r[s.cols.indexOf('id')] === '2330');
const price = /\S+ 2330 \S+ 持有 \S+/, move = /2330 \S+ 持有 \S+ [▲▼] \S+/, pe = /2330 .+? ([^ ]+) 鴻海/;
const stocks = (id, what, field, change) => add(id, what, 'stocks', 'watch', field, change);
stocks('S01', '總表只寫到一半', price, (_, raw) => raw.slice(0, Math.floor(raw.length / 2)));
stocks('S02', '隔一列漏一列，少一半股票', price, s => { s.rows = s.rows.filter((_, i) => i % 2); });
stocks('S03', '總表比大盤早一天', /\d+\/\d+ 收盤，台股/, s => { s.asOf = new Date(Date.parse(s.asOf) - 864e5).toISOString().slice(0, 10); });
stocks('S04', '2330 代號對錯公司', price, s => { row(s)[s.cols.indexOf('name')] = '示意乙公司'; });
stocks('S05', '2330 收盤多一個零', price, s => { row(s)[s.cols.indexOf('c')] *= 10; });
stocks('S06', '單檔收盤變成零', price, s => { row(s)[s.cols.indexOf('c')] = 0; });
stocks('S07', '單檔漲幅誤填為 87%', move, s => { row(s)[s.cols.indexOf('chg')] = 87; });
stocks('S08', '全市場漲跌幅達 87%', move, s => { for (const r of s.rows) r[s.cols.indexOf('chg')] = 87; });
stocks('S09', '本益比整欄空白', pe, s => { for (const r of s.rows) r[s.cols.indexOf('pe')] = null; });
stocks('S10', '總表重複代號，後一筆收盤不同', price, s => { const r = [...row(s)]; r[s.cols.indexOf('c')] = 12.34; s.rows.push(r); });
stocks('S11', '單檔風險分數為負', /2330 \S+ 持有 \S+ [▲▼] \S+ \S+ \S+ \S+ (\S+)/, s => { row(s)[s.cols.indexOf('risk')] = -50; });

const kk = (id, what, field, change) => add(id, what, 'k/2330', 's-2330/k', field, change);
const date = /\d{4}\/\d+\/\d+（.）/, close = /收 \S+ [▲▼] \S+/, volume = /量 \S+ 張/;
kk('K01', '最後兩根 K 棒日期重複', date, d => { d.k.g = d.k.g.slice(0, -1) + '0'; });
kk('K02', '最後一根 K 棒日期倒退', date, d => { d.k.g = d.k.g.slice(0, -1) + '/'; });
kk('K03', '股數被當張數', volume, d => { d.k.u *= 1000; });
kk('K04', '成交量為負', volume, d => { d.k.v[d.k.v.length - 1] = -500; });
kk('K05', '最高價低於收盤', /高 \S+/, d => { d.k.p[d.k.p.length - 2] = -100000; });
kk('K06', '價格小數點縮放錯十倍', close, d => { d.k.s /= 10; });
kk('K07', '單檔漏掉最後一天', date, d => { d.k.v.pop(); d.k.p.splice(-4); d.k.g = d.k.g.slice(0, -1); });
kk('K08', '還原係數隨時間反向變動', close, d => { d.k.a = [[0, 1.05], [d.k.v.length - 1, 1]]; });
kk('K09', '一拆二，分割前的價格沒還原', close, d => {
  const { bars, factor } = unpack(d.k);
  d.sp = [[bars.at(-1)[0], 0.5]];
  for (const b of bars.slice(0, -1)) for (let j = 1; j <= 4; j++) b[j] *= 2;
  d.k = pack(bars, { adj: bars.map((b, i) => b[4] * factor[i]), lot: d.k.u, scale: d.k.s });
});
add('K10', '外資買賣張數誤用股數', 'k/2330', 's-2330/chip', /外資 \S+ \S+ \S+ 投信/, d => { d.f = d.f.map(v => v * 1000); });

const detail = (id, what, field, change, tab = '') => add(id, what, 's/2330', 's-2330' + tab, field, change);
detail('D01', '個股標題的公司名稱錯置', /\S+ 2330/, d => { d.name = '示意甲公司'; });
detail('D02', '個股收盤沿用錯誤報價', /晶圓代工 (\S+)/, d => { d.a.close = 12.34; });
detail('D03', '個股殖利率把百分比再乘百', /殖利率 \S+/, d => { d.fund.yield *= 100; });
detail('D04', '市值單位弄錯一萬倍', /市值 \S+ [億兆]/, d => { d.cap *= 10000; });
detail('D05', '營收的千元被當成元', /月營收 \S+ 億/, d => { d.fund.rev /= 1000; }, '/fund');
detail('D06', '稅後淨利正負顛倒', /季稅後淨利 \S+ 億/, d => { d.fund.netIncome *= -1; }, '/fund');
detail('D07', '股價淨值比小數點錯位', /股價淨值比 \S+/, d => { d.fund.pb *= 100; }, '/fund');
detail('D08', '負債比出現負值', /負債比 \S+/, d => { d.fund.debt = -15; }, '/fund');
detail('D09', '股東權益報酬率小數直接當百分比', /股東權益報酬率（推算） \S+/, d => { d.fund.roe /= 100; }, '/fund');
detail('D10', '董監持股超過全部股份', /董監事持股 \S+/, d => { d.dir.pct = 135; }, '/chip');

const dollar = /美元指數 \S+ \S+/;
add('X01', '總經指標缺少美元指數', 'macro', 'macro', dollar, d => { d.items = d.items.filter(x => x.id !== 'usd'); d.score = d.items.reduce((v, x) => v + x.s, 0); });
add('X02', '美元指數出現負值', 'macro', 'macro', dollar, d => { d.items.find(x => x.id === 'usd').v = -9; });
add('X03', '美股輝達報價乘錯換匯倍數', 'us', 'home', /NVDA 半導體 \S+/, d => { d.rows.find(r => r.id === 'NVDA').c *= 32; });
add('X04', '美股名單只剩一檔', 'us', 'home', /NVDA 半導體 \S+/, d => { d.rows = d.rows.filter(r => r.id === 'NVDA'); });
add('X05', 'ETF 最大跌幅為正值', 'etf', 'etf', /0050 \S+ [▲▼] \S+ \S+ \S+ (\S+)/, d => { d.rows.find(r => r.id === '0050').dd = 45; });
add('X06', '新聞更新時間倒退一週', 'news', 'news', /更新到 \S+ [\d:]+/, d => { d.at = new Date(Date.parse(d.at) - 7 * 864e5).toISOString(); });
add('X07', '策略勝率高於百分之百', 'lab', 'learn', /勝率 \S+/, d => { for (const r of d.rules) r.win = 125; });

const args = process.argv.slice(2), strict = args.includes('--strict'), ids = args.filter(s => s !== '--strict');
const selected = cases.filter(c => !ids.length || ids.includes(c.id));
assert.equal(new Set(cases.map(c => c.id)).size, cases.length, '案例編號重複');
assert(cases.length >= 40);
for (const id of ids) assert(cases.some(c => c.id === id), '找不到案例 ' + id);

function probe(text, c, control) {
  const hit = c.field.exec(text);
  if (hit) return hit[1] ?? hit[0];
  assert(!control, c.id + ' 對照頁找不到對應欄位');
  return text.includes('這一頁讀不到') ? '這一頁讀不到' : '未見原欄位';
}

// 瀏覽器和驗證器用同一份副本。每次新開隔離環境，沒有上一次的快取或私人設定。
async function screen(browser, dir, now, hash, file) {
  const ctx = await browser.open(layout('1280'), { state: { ...STATE, set: { fm: false } } });
  try {
    const p = await ctx.newPage(), seen = new Set();
    await p.clock.setFixedTime(new Date(now));
    const data = new URL('data/', browser.base).href;
    await p.route(url => url.href.startsWith(data), route => {
      const name = route.request().url().slice(data.length);
      if (!/^[\w-]+(\/[\w-]+)?\.json$/.test(name)) return route.abort();
      seen.add(name);
      return route.fulfill({ path: join(dir, name), contentType: 'application/json' });
    });
    assert(!await browser.visit(p, hash), '#' + hash + ' 等不到畫面');
    if (file) assert(seen.has(file + '.json'), '#' + hash + ' 沒有請求 ' + file);
    return (await p.locator('#view').innerText()).replace(/\s+/g, ' ').trim();
  } finally { await ctx.close(); }
}

// 示意資料本身就會被拒絕。只看同名檢查從正常變成提醒或不合格，以及從提醒升到不合格。
// 同一條原本就不合格，只有說明文字改變，不算新攔截。驗證器本身拋出例外也不算成功。
function compare(before, after) {
  const rank = { ok: 0, warn: 1, bad: 2 };
  const worse = after.filter(r => rank[r.lv] > rank[before.find(b => b.name === r.name)?.lv ?? 'ok']);
  const bad = worse.filter(r => r.lv === 'bad');
  const label = bad.length ? '擋下來了' : worse.length ? '只提醒' : '沒發現';
  return { label, reason: (bad.length ? bad : worse).map(r => r.name).join('、') || '—' };
}

async function run(dir, browser) {
  const market = read(dir, 'market'), now = Date.parse(market.generatedAt);
  assert.equal(market.demo, true); assert(Number.isFinite(now));
  const check = () => verify(dir, { now }), before = check(), controls = new Map();
  const count = { 擋下來了: 0, 只提醒: 0, 沒發現: 0 };
  console.log('示意資料日 ' + market.asOf + '，產生時間 ' + market.generatedAt);
  for (const lv of ['bad', 'warn']) console.log(lv + ' ' + before.filter(x => x.lv === lv).map(x => x.name).join('、'));
  for (const c of selected) {
    if (!controls.has(c.hash)) controls.set(c.hash, await screen(browser, dir, now, c.hash));
    probe(controls.get(c.hash), c, true);
  }
  console.log('| 編號 | 改壞的地方 | 驗證器 | 新增的主要檢查結果 | 頁面 | 原本 → 改壞後 |');
  console.log('|---|---|---|---|---|---|');
  for (const c of selected) {
    const f = path(dir, c.file), raw = readFileSync(f, 'utf8'), d = JSON.parse(raw);
    const result = c.change(d, raw), broken = typeof result === 'string' ? result : JSON.stringify(d);
    assert.notEqual(broken, JSON.stringify(JSON.parse(raw)), c.id + ' 沒改到資料');
    try {
      writeFileSync(f, broken);
      const { label, reason } = compare(before, check());
      const from = probe(controls.get(c.hash), c, true);
      const to = probe(await screen(browser, dir, now, c.hash, c.file), c, false);
      count[label]++;
      console.log('| ' + [c.id, c.what, label, reason, '#' + c.hash, from + ' → ' + (to === from ? '相同' : to)].join(' | ') + ' |');
    } finally { writeFileSync(f, raw); }
  }
  assert.deepEqual(check(), before, '全部還原後，基準結果不一致');
  console.log('\n共 ' + selected.length + ' 種，' + Object.entries(count).map(([k, n]) => k + ' ' + n).join('，'));
  if (strict && count.沒發現) process.exitCode = 1;
}

const dir = mkdtempSync(join(tmpdir(), 'ddstock-chaos-'));
try {
  cpSync(src, dir, { recursive: true, filter: f => {
    assert(!lstatSync(f).isSymbolicLink(), '示意資料夾不能用連結檔');
    return true;
  } });
  const browser = await start();
  try { await run(dir, browser); } finally { await browser.stop(); }
} finally { rmSync(dir, { recursive: true, force: true }); }
