// 八項維護的判斷。只接收資料，網路和快取由 scripts/upkeep.mjs 處理。
import { tick } from '../web/core/risk.js';

const OK = '正常', LOOK = '要看', MISS = '這次查不到', DAY = 86400000;
const num = Number.isFinite, str = v => typeof v === 'string' ? v.trim() : '';
const list = v => Array.isArray(v) && v.length > 0;
const date = v => /^\d{4}-\d\d-\d\d$/.test(v) && num(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const gap = (end, start) => (Date.parse(end) - Date.parse(start)) / DAY;
const missing = why => ({ state: MISS, why, items: [] });
const result = (items, why, partial = false) => ({ state: items.length ? LOOK : partial ? MISS : OK, why, items });
const label = s => s.id + ' ' + s.name;

// 公司名單和報價同時存在才能入列。ETF 不在上市櫃公司基本資料表，另用其報價判斷。
// 整份名單缺席時，不能把所有公司都當成下市。資料是否完整仍交給發布前的檢查。
export const activeMember = (id, meta, quotes, hasList) => !!quotes?.[id] && (!hasList || !!meta[id] || /^00/.test(id));

export function basics(listed, one) {
  if (!list(listed) || !one) return missing('缺公司名單或簡介檔');
  const blank = listed.filter(x => !str(one[x.id])).sort((a, b) => (b.amt ?? -1) - (a.amt ?? -1) || a.id.localeCompare(b.id));
  const items = blank.map(x => label(x) + (num(x.amt) ? '，成交 ' + x.amt + ' 億元' : '，缺成交額'));
  return result(items, listed.length + ' 家有 ' + blank.length + ' 家缺簡介，按成交額排列');
}

// 美國證券交易委員會的代號對照表。只保留程式追蹤的代號，不把整份名單放到網站。
export function secNames(table, us) {
  if (!list(table?.fields) || !list(table.data)) return null;
  const cols = ['cik', 'name', 'ticker', 'exchange'].map(k => table.fields.indexOf(k));
  if (cols.includes(-1)) return null;
  const want = new Set(us.map(x => x.id)), found = {};
  for (const row of table.data) {
    if (!Array.isArray(row)) continue;
    const [cik, name, symbol, exchange] = cols.map(i => row[i]);
    const id = str(symbol).replace('.', '-');
    if (want.has(id) && Number.isSafeInteger(cik) && cik > 0 && str(name) && str(exchange)) {
      if (found[id] && found[id].cik !== cik) return null;
      found[id] = { cik, name: str(name), exchange: str(exchange) };
    }
  }
  return Object.keys(found).length ? found : null;
}

export function members({ listed, registry, us, observed, sec, previous = {}, aliases = {} }) {
  const out = { aliases: { ...aliases }, retired: [] };
  if (!list(listed) || !list(registry) || !list(us) || !Array.isArray(observed)) return { ...missing('缺少公司、族群或美股名單'), ...out };
  const names = new Map(listed.map(r => [r.id, r.name])), checked = new Set(), items = [];
  for (const stock of registry) {
    const id = stock.id;
    if (checked.has(id) || /^00/.test(id)) continue;
    checked.add(id);
    if (!names.has(id)) items.push(label(stock) + ' 不在官方公司名單，暫不計入族群');
    else if (stock.name !== names.get(id)) items.push(label(stock) + ' 已按官方簡稱顯示為 ' + names.get(id));
  }
  const top = listed.filter(x => num(x.cap) && x.cap > 0).sort((a, b) => b.cap - a.cap).slice(0, 200);
  const candidates = top.filter(x => !checked.has(x.id));
  for (const x of candidates) items.push(label(x) + ' 市值 ' + x.cap + ' 億元，尚未列入族群');
  const quoted = new Set(observed.map(s => s.id));
  for (const { id } of us) {
    const old = previous[id], now = sec?.[id];
    if (old && now && old.cik !== now.cik) {
      delete out.aliases[id]; items.push(id + ' 的公司識別碼有變，請確認代號');
    } else if (old && now && old.name !== now.name) {
      out.aliases[id] = now.name; items.push(id + ' 已按美國官方名稱顯示為 ' + now.name);
    } else if (!quoted.has(id)) {
      // 缺報價不一定是下市。只有之前確實在官方名單、這次名單也查不到才交叉標記。
      if (old && sec && !now) out.retired.push(id);
      items.push(id + (old && sec && !now ? ' 名單和行情都查不到，暫不列在族群' : ' 缺少行情，請確認交易狀態'));
    }
  }
  const checkedUS = us.filter(u => sec?.[u.id]).length;
  const detail = sec ? '美股 ' + observed.length + ' 檔有行情，官方名單可比 ' + checkedUS + '／' + us.length + ' 檔' : '這次查不到美國官方名單';
  return { ...result(items, '市值前 ' + top.length + ' 家有 ' + candidates.length + ' 家待分類。' + detail, checkedUS !== us.length || !top.length), ...out };
}

// 從上個月往前檢查，允許最近一個月尚未公告。不拿缺月前的資料補足六次。
const monthNo = p => {
  const m = /^(\d{3,4})-?(0[1-9]|1[0-2])$/.exec(String(p));
  return m ? (+m[1] + (m[1].length === 3 ? 1911 : 0)) * 12 + +m[2] : null;
};
function sixMonths(rows, day) {
  if (!list(rows)) return null;
  const last = monthNo(day.slice(0, 7)) - 1, series = new Map();
  for (const [p, v] of rows) if (num(v) && monthNo(p) <= last) series.set(monthNo(p), v);
  const end = series.has(last) ? last : last - 1;
  let changed = true;
  for (let i = 0; i < 6; i++) {
    const old = series.get(end - 12 - i), now = series.get(end - i);
    if (!(old > 0) || !num(now)) return null;
    if (Math.abs(now - old) < 0.5 * old) changed = false;
  }
  return changed;
}

export function profiles({ listed, one, day, reports, traps, previous = {} }) {
  const seen = {}, items = [];
  if (!list(listed) || !date(day) || !one) return { ...missing('缺公司名單、簡介或查核日'), seen };
  const flags = new Map((traps || []).map(x => [x.id, new Set(x.l.map(e => e.k))]));
  let comparable = 0, covered = 0, known = 0;
  for (const x of listed) {
    const id = x.id, old = previous[id], full = str(x.full), industry = str(x.industry), why = [];
    seen[id] = { full: full || old?.full || '', industry: industry || old?.industry || '' };
    if (!str(one[id])) continue;
    covered++;
    if (old?.full && full && old?.industry && industry) known++;
    if (old?.full && full && old.full !== full) why.push('公司全名改變');
    if (old?.industry && industry && old.industry !== industry) why.push('產業改變');
    if (flags.get(id)?.has('own')) why.push('經營權換人');
    if (flags.get(id)?.has('biz')) why.push('本業大改');
    const changed = sixMonths(reports?.[id], day);
    if (changed != null) comparable++;
    if (changed) why.push('連續 6 個月營收與去年同期相差至少一半');
    if (why.length) items.push(label(x) + '，' + why.join('、'));
  }
  const why = '可能過時 ' + items.length + ' 家。' + covered + ' 家有簡介，' + known + ' 家可比全名和產業，' + comparable + ' 家可比半年營收' + (!traps ? '，缺異動資料' : '');
  return { ...result(items, why, !comparable || !known || !traps), seen };
}

// 只列候選，不改題材清單。避免把公告套語、同家公司重複發文當成新產業。
const common = /公告|說明|董事|股東|本公司|子公司|關係人|委員會|監察人|總經理|股份|普通股|公司債|交易|召開|決議|重大|更正|轉投資|補充|取得|處分|資產|報告|申報|發行|財務|代子|營業|營收|異動|年度|第一|第二|第三|第四|資金|股利|分派|貸與|新台幣|有限公司|證券|公開|申請|更新|截止|投資人|非屬/i;
const stopWord = /^(?:期間|年|月|日|於|與|及|本|第|或|暨|案|對|由|已|為|有|之|配合|該|通過|盈餘|每股|主管|發生|召集|會議|以上|股東會|集中|市場|內容|主要|國內|國外|新任|代理|董事長|事宜|股份有限公司|說明會|法人|符合|財報|自結|委託|更換|申購|股票|股款|請求|增資|現金|減資|發布|新股|參加|簽訂|宣告|公司|投入|宣布|推出|布局|研發|訂單|專案|合作|業務|技術|產品|決定|相關|事項|申請|永續報告書|採用|第.*季)$/u;
export function topics(day, co, existing) {
  if (!date(day) || !list(co) || !Array.isArray(existing)) return missing('缺少公告或既有題材');
  const words = new Map(), segment = new Intl.Segmenter('zh-Hant', { granularity: 'word' }), norm = v => str(v).normalize('NFKC').toUpperCase();
  const have = existing.map(norm);
  let used = 0;
  for (const [d, , id, title] of co) {
    if (!date(d) || gap(day, d) < 0 || gap(day, d) >= 90 || !/^\d{4}$/.test(id) || !str(title)) continue;
    used++;
    const add = word => {
      if (!words.has(word)) words.set(word, new Set());
      words.get(word).add(id);
    };
    const parts = [];
    for (const { segment: raw, isWordLike } of segment.segment(title.slice(0, 250))) {
      const w = norm(raw);
      if (isWordLike && /^[A-Z][A-Z0-9]{1,19}$/.test(w)) add(w);
      if (!isWordLike || !/^\p{Script=Han}+$/u.test(w) || common.test(w) || stopWord.test(w)) { parts.length = 0; continue; }
      // 中文斷詞可能把「矽光子」切成「矽」和「光子」。相鄰三段以內一起比對。
      parts.push(w); if (parts.length > 3) parts.shift();
      for (let n = 1; n <= parts.length; n++) {
        const candidate = parts.slice(-n).join('');
        if (candidate.length >= 2 && candidate.length <= 9 && !common.test(candidate)) add(candidate);
      }
    }
  }
  if (!used) return missing('最近 90 天缺少公告');
  const hot = [...words].filter(([w, set]) => set.size >= 3 && !have.some(k => k.includes(w)))
    .sort((a, b) => b[1].size - a[1].size || b[0].length - a[0].length || a[0].localeCompare(b[0]));
  const out = [], contained = new Set();
  for (const [w, set] of hot) {
    if (contained.has(set.size + '/' + w)) continue;
    out.push(w + '，' + set.size + ' 家，例 ' + [...set].slice(0, 3).join('、'));
    // 同樣多家公司提到時保留完整詞，省去重複的片段。
    for (let i = 0; i < w.length; i++) for (let j = i + 2; j <= w.length; j++) contained.add(set.size + '/' + w.slice(i, j));
    if (out.length === 30) break;
  }
  return result(out, '近 90 天 ' + used + ' 則公告，至少 3 家提到的候選詞列出 ' + out.length + ' 個，最多列 30 個');
}

// 只檢查有成交的同一天原始價格，不用還原權息後的 K 棒。ETF 並非都受 10% 限制，只驗升降單位。
export function trading(day, rows) {
  if (!date(day) || !list(rows)) return missing('缺少當日行情');
  const seen = new Set(), grid = new Set(), limit = new Set();
  let compared = 0, missingBase = 0;
  for (const r of rows) {
    if (r.date !== day || !(r.v > 0) || !num(r.c) || r.c <= 0 || !r.id) continue;
    const prices = [r.o, r.h, r.l, r.c].filter(p => num(p) && p > 0);
    seen.add(r.id);
    if (prices.some(p => Math.abs(p - Math.round(p / tick(p, r.etf)) * tick(p, r.etf)) > 1e-7)) grid.add(r.id);
    if (r.fresh || r.ex || r.split || r.etf) continue;
    if (!num(r.previous) || !(r.previous > 0)) { missingBase++; continue; }
    compared++;
    if (prices.some(p => Math.abs(p / r.previous - 1) > 0.1 + 1e-9)) limit.add(r.id);
  }
  if (!seen.size) return missing('沒有同一天的成交價');
  const ids = [...new Set([...grid, ...limit])];
  return {
    state: ids.length > 20 ? LOOK : missingBase && !compared ? MISS : OK,
    why: '升降單位 ' + grid.size + '／' + seen.size + ' 檔異常，漲跌逾一成 ' + limit.size + '／' + compared + ' 檔，' + missingBase + ' 檔缺比價基準。合計 ' + ids.length + ' 檔，超過 20 檔才提醒',
    items: ids.map(id => id + (grid.has(id) ? ' 升降單位' : '') + (limit.has(id) ? ' 漲跌幅' : '')),
  };
}

// 只讀全國法規資料庫明確開放的法規全文路徑。條號來自固定名單，不跟隨網頁裡的連結。
export const LAW = [
  { id: 'G0400001', name: '證券交易法', articles: ['85'] },
  { id: 'G0340078', name: '證券交易稅條例', articles: ['2', '2-1', '2-2', '2-3'] },
  { id: 'L0060001', name: '全民健康保險法', articles: ['31', '32'] },
];
export const lawPath = '/LawClass/LawAll.aspx';
export function allowLaw(text) {
  let all = false, permitted = false;
  for (const raw of str(text).split(/\r?\n/)) {
    const rule = /^(User-agent|Allow|Disallow)\s*:\s*(.*)$/i.exec(raw.split('#')[0].trim());
    if (!rule) continue;
    const key = rule[1].toLowerCase(), value = rule[2].trim();
    if (key === 'user-agent') all = value === '*';
    else if (all && key === 'allow' && value === lawPath) permitted = true;
    else if (all && key === 'disallow' && (value.startsWith(lawPath) || value.includes('*') && value !== '/*')) return false;
  }
  return permitted;
}
const clean = v => str(v).replace(/<[^>]*>/g, '').replace(/\s|&nbsp;/g, '');
export function lawSource(html, spec) {
  if (!str(html)) return null;
  const title = clean(/id="hlLawName"[^>]*>([^<]+)</.exec(html)?.[1]);
  const stamp = /民國(\d{2,3})年(\d{1,2})月(\d{1,2})日/.exec(clean(/id="trLNNDate"[^>]*>([\s\S]*?)<\/tr>/.exec(html)?.[1]));
  if (title !== spec.name || !stamp) return null;
  const d = (1911 + +stamp[1]) + '-' + stamp[2].padStart(2, '0') + '-' + stamp[3].padStart(2, '0');
  if (!date(d)) return null;
  const content = {};
  for (const row of html.split('<div class="row">')) {
    const no = /name="([\d-]+)"/.exec(row)?.[1];
    if (!spec.articles.includes(no)) continue;
    const lines = [...row.matchAll(/<div class="line-\d+[^"]*">([\s\S]*?)<\/div>/g)].map(m => clean(m[1]));
    if (!lines.length || !row.includes('class="law-article"') || content[no]) return null;
    content[no] = lines.join('');
  }
  return spec.articles.every(n => content[n]) ? { name: title, date: d, content } : null;
}

export function laws(current, previous, annual = false) {
  const items = annual ? ['年度人工覆核到期，另確認券商約定費率、交易所規則及健保署公告'] : [];
  const known = (current || []).filter(Boolean), checked = [];
  for (const [i, rule] of (current || []).entries()) {
    const old = previous?.[i];
    if (!rule || !old || old.name !== rule.name) continue;
    checked.push(rule.name);
    if (old.date !== rule.date || JSON.stringify(old.content) !== JSON.stringify(rule.content)) {
      const dates = old.date === rule.date ? rule.date + ' 同日條文改變' : old.date + ' → ' + rule.date;
      items.push(rule.name + ' ' + dates + '，請核對原文');
    }
  }
  const notes = known.map(x => x.name + ' ' + x.date).join('、');
  return result(items, '可比較 ' + checked.length + '／' + LAW.length + ' 部法規。' + (notes || '本週缺少法規原文') + '。只提醒，不改費率', checked.length !== LAW.length);
}

export function lifecycle(day, major, calendar, trial) {
  const end = calendar?.['v' + major]?.end;
  if (!date(day) || !date(end)) return missing('缺少 Node ' + major + ' 的官方支援期限');
  const days = gap(end, day), base = 'Node ' + major + ' 於 ' + end + (days <= 0 ? ' 已停止支援' : ' 結束支援，還有 ' + days + ' 天');
  if (days >= 120) return result([], base);
  const next = Object.entries(calendar).filter(([k, v]) => /^v\d+$/.test(k) && +k.slice(1) > major && date(v?.lts) && v.lts <= day && date(v.end) && v.end > day)
    .map(([k]) => +k.slice(1)).sort((a, b) => a - b)[0];
  const tried = trial?.major === next && typeof trial?.ok === 'boolean';
  const msg = !next ? '查不到下一個長期支援版' : 'Node ' + next + (tried ? trial.ok ? ' 測試通過，請再人工確認' : ' 測試沒通過，暫不換版' : ' 還沒試' + (trial?.why ? '，' + trial.why : ''));
  return { ...result([msg], base + '。' + msg), next };
}

export function stories(drops, rows) {
  if (!list(drops) || !rows) return missing('缺少大跌紀錄或故事檔');
  const usable = drops.filter(x => x.id && date(x.top?.[0]) && num(x.fall) && x.fall < 0);
  const items = usable.filter(x => !str(rows[x.id]?.one) || !str(rows[x.id]?.why)).map(x => x.top[0] + ' 跌幅 ' + x.fall + '%，待補經過');
  return result(items, '有 ' + usable.length + ' 筆大跌，' + items.length + ' 筆缺故事', usable.length !== drops.length);
}
