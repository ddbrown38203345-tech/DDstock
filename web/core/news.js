// 新聞的共用規則：清理標題、去掉重複和論壇貼文、標出要留意的公告、換成台灣時間。純函式，伺服器和瀏覽器共用。
// 一則新聞：[台灣時間 'YYYY-MM-DD HH:MM', 標題, 出處, 連結]；公告：[日期, 時間, 代號, 主旨]
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', middot: '·', ldquo: '“', rdquo: '”' };
const char = k => { const c = k[0] === '#' ? (/^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1)) : 0; return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ENT[k.toLowerCase()] ?? ''; };
export const plain = s => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ').replace(/&(#x?[\da-f]+|[a-z]+);/gi, (_, k) => char(k)).replace(/<[^>]*>/g, ' ').replace(/[\s\u3000\u200b]+/g, ' ').trim();
export const taipei = t => { const v = typeof t === 'number' ? t : Date.parse(t); return Number.isFinite(v) ? new Date(v + 288e5).toISOString().slice(0, 16).replace('T', ' ') : ''; };
// 公告的主旨在原始檔裡會換行，換行變成空白後，同一則會有「公司 公告」和「公司公告」兩種寫法：中文字之間的空白拿掉
export const glue = t => t.replace(/([\u3000-\u9fff\uff00-\uffef]) +(?=[\u3000-\u9fff\uff00-\uffef])/g, '$1');
export const safe = h => /^https:\/\/[^\s"'<>]+$/.test(h || '');

// RSS → [[時間, 標題, 出處, 連結], …]。沒有時間、標題或安全連結的不收
export function parseRss(xml, source = '') {
  const tag = (s, t) => plain((new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i').exec(s) || [])[1]);
  return [...String(xml ?? '').matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([s]) => [taipei(tag(s, 'pubDate') || tag(s, 'dc:date')), tag(s, 'title').slice(0, 140), (tag(s, 'source') || source).slice(0, 30), tag(s, 'link') || tag(s, 'guid')]).filter(r => r[0] && r[1] && safe(r[3]));
}
// 論壇貼文不是新聞；標題後面常重複一次出處，拿掉比較好讀
const FORUM = /爆料同學會|cmoney\.tw\/forum|討論區|\bPTT\b|dcard|mobile01|facebook|instagram|threads\.net|youtube/i;
export const post = r => FORUM.test(r.join(' '));
export const tidyTitle = (t, s = '') => { let v = plain(t); for (let i = 0; i < 2; i++) { const m = /^(.{6,}?)\s*[-–—|｜]\s*([^-–—|｜]{2,24})$/.exec(v); if (m && (s && (m[2].includes(s) || s.includes(m[2])) || /新聞|財經|日報|時報|投資網誌|鉅亨|yahoo|udn|cmoney|ettoday|證券$/i.test(m[2]))) v = m[1].trim(); else break; } return v.slice(0, 140); };
// FinMind 的個股新聞，時間是世界標準時間，要加 8 小時
export const parseStockNews = rows => dedupe((rows || []).filter(r => r.title && safe(r.link) && !post([r.title, r.source, r.link])).map(r => [taipei(String(r.date).trim().replace(' ', 'T') + 'Z'), tidyTitle(r.title, r.source), String(r.source || '').slice(0, 30), r.link]).filter(r => r[0] && r[1]));

// 同一則新聞常被很多網站轉載：標題去掉標點後一樣的只留最早那則
export const same = t => t.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase().slice(0, 28);
export function dedupe(rows) { const m = new Map(); for (const r of [...rows].sort((a, b) => a[0] < b[0] ? -1 : 1)) { const k = same(r[1]); if (k && !m.has(k)) m.set(k, r); } return [...m.values()].reverse(); }
// 把這次抓到的併進之前存的，只留最近幾天、最多幾則
export const merge = (old, add, { from, max = 200 }) => dedupe([...(old || []), ...(add || [])]).filter(r => r[0] >= from).slice(0, max);

// 新聞標題裡有沒有提到我的股票。名字短的要避開「東南亞」和「長榮航」這類剛好包含的字：先把更長的公司名稱拿掉再找
const longer = new WeakMap(), others = (by, r) => { let m = longer.get(by); if (!m) longer.set(by, m = {}); return m[r.id] ??= Object.values(by).map(o => o.name).filter(s => s.length > r.name.length && s.includes(r.name)).sort((a, b) => b.length - a.length); };
export const mention = (title, mineRows, by = Object.fromEntries(mineRows.map(r => [r.id, r]))) => mineRows.filter(r => new RegExp(`(^|[^0-9A-Z])${r.id}([^0-9A-Z]|$)`).test(title) || ['東南亞', ...others(by, r)].reduce((t, s) => t.replaceAll(s, ''), title).includes(r.name));

// ── 公司公告 ──
// 看到就要停下來想一下的字眼。只看標題的關鍵字，會有漏掉或多標的
// [字眼, 說明, 出現這些就不算]：例行的事不標，免得真正重要的被淹沒
const RISK = [
  [/退票|跳票|違約|無法(如期)?(償還|支付)|債務協商|重整|破產|存款不足/, '財務危機', /違約金/], [/終止(上市|上櫃|買賣|其?有價證券)|停止買賣|變更交易|全額交割|下市|下櫃/, '可能不能買賣', /換發|換股|公司債|認購權證/], [/注意交易|處置|公布注意/, '交易異常', /處置.{0,6}(資產|不動產|設備|土地|股權|股份)/],
  [/停工|停產|減產|火災|爆炸|災害|罷工|工安|氣爆|震損|水災/, '營運中斷'], [/資安(事件|事故)|駭客|網路攻擊|勒索|遭.{0,6}入侵/, '資安事件'], [/訴訟|判決|起訴|搜索|檢調|裁罰|罰鍰|罰款|仲裁|假扣押|違反.{0,12}法/, '官司或裁罰'],
  [/解散|清算|停業|歇業/, '解散或清算', /基金|Fund/i], [/現金增資|私募|轉換公司債|減資|海外存託憑證|減少.{0,4}資本/, '增資或減資', /限制員工權利|庫藏股|轉換(為|成)?普通股|變更登記|私募(股權)?(投資)?基金|Fund|存儲專戶|代收/i],
  [/減損|跌價|提列.{0,12}損失|虧損|營收.{0,8}衰退/, '認列損失'], [/重編|更正.{0,16}(財務|財報|營收|自結)|(財務|財報|營收).{0,12}更正/, '更正數字'],
  [/(董事長|總經理|財務主管|會計主管|會計師|執行長).{0,14}(異動|辭任|辭職|解任|更換|變動|變更|新任)|(更換|變更|改聘).{0,10}會計師/, '高層或會計師換人', /^\W*(\(更正\)|（更正）)?代|內部.{0,6}(調整|輪調|輪替)/],
];
export const risk = t => RISK.find(([re, , not]) => re.test(t) && !not?.test(t))?.[1] || '';
export const KINDS = [['', '全部'], ['risk', '要留意'], ['conf', '法說會'], ['fin', '營收與財報'], ['div', '股利與庫藏股']];
export const kind = t => risk(t) ? 'risk' : /法人說明會|法說會|業績發表會|投資論壇|線上說明會/.test(t) ? 'conf' : /股利|配息|除息|除權|庫藏股|買回/.test(t) ? 'div' : /財務報告|財務報表|營業收入|營業額|營收|自結|每股盈餘|損益/.test(t) ? 'fin' : '';
