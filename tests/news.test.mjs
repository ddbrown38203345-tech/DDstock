// 新聞：RSS 解析、標題整理、去重、公告關鍵字、逐日累積
import test from 'node:test'; import assert from 'node:assert/strict';
import { KINDS, dedupe, kind, mention, merge, parseRss, parseStockNews, plain, risk, safe, taipei, tidyTitle } from '../web/core/news.js';
import { FEEDS, collect, parseExchange } from '../lib/news.mjs';
import { parseNews } from '../lib/providers.mjs';
import { failures } from '../lib/http.mjs';

const rss = items => `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>頻道</title>${items.map(([t, l, d, s]) => `<item><title>${t}</title><link>${l}</link><pubDate>${d}</pubDate>${s ? `<source url="https://x.tw">${s}</source>` : ''}</item>`).join('')}</channel></rss>`;
test('RSS：解開 CDATA 與實體字元，換成台灣時間，只收安全的連結', () => {
  const r = parseRss(rss([['<![CDATA[台積電 &amp; 聯發科　大漲]]>', 'https://tw.stock.yahoo.com/news/a.html', 'Thu, 24 Dec 2026 05:30:00 GMT', '中央社'], ['不安全', 'http://a.tw/1', 'Thu, 24 Dec 2026 05:30:00 GMT'], ['也不行', 'javascript:alert(1)', 'Thu, 24 Dec 2026 05:30:00 GMT'], ['沒有時間', 'https://a.tw/2', ''], ['&lt;b&gt;外資&lt;/b&gt;賣超&#x3001;投信買超', 'https://a.tw/3', 'Thu, 24 Dec 2026 17:05:00 +0800']]), 'Yahoo股市');
  assert.deepEqual(r, [['2026-12-24 13:30', '台積電 & 聯發科 大漲', '中央社', 'https://tw.stock.yahoo.com/news/a.html'], ['2026-12-24 17:05', '外資 賣超、投信買超', 'Yahoo股市', 'https://a.tw/3']]);
  assert.deepEqual(parseRss('', 'x'), []); assert.deepEqual(parseRss('<html>擋住了</html>', 'x'), []); assert.equal(plain('<script>x</script>&#0;好'), 'x 好'); assert.equal(taipei('亂寫'), ''); assert.equal(safe('https://a.tw/"onclick="x'), false);
});
test('標題後面重複的出處拿掉，公司名稱裡的連字號留著', () => {
  assert.equal(tidyTitle('快訊／台積電漲45元至2110　台股漲719點 - ETtoday財經雲', 'ETtoday財經雲'), '快訊／台積電漲45元至2110 台股漲719點'); assert.equal(tidyTitle('鴻海拚量子運算 | udn 經濟日報', 'udn'), '鴻海拚量子運算'); assert.equal(tidyTitle('金萬林-創 2026-12-22 法說會', 'BigGo 財經'), '金萬林-創 2026-12-22 法說會'); assert.equal(tidyTitle('短 - Yahoo新聞', 'Yahoo新聞'), '短 - Yahoo新聞');
});
test('個股新聞：加 8 小時、論壇和社群貼文不收、同一則只留最早的', () => {
  const r = parseStockNews([{ date: '2026-12-24 01:06:52', title: '台股反彈！開盤漲189點 台積電漲45元 - PChome Online 新聞', source: 'PChome Online 新聞', link: 'https://a.tw/1' }, { date: '2026-12-24 01:20:16', title: '台股反彈！開盤漲189點 台積電漲45元 - Yahoo新聞', source: 'Yahoo新聞', link: 'https://b.tw/1' }, { date: '2026-12-24 01:32:54', title: '2330 台積電 - 盤後重點 - 股市爆料同學會 - CMoney', source: 'CMoney', link: 'https://www.cmoney.tw/forum/article/1' }, { date: '2026-12-24 02:00:00', title: '押寶了', source: 'Facebook', link: 'https://c.tw/1' }, { date: '2026-12-24 23:54:55', title: '台積電法說會倒數', source: 'udn', link: 'https://d.tw/1' }, { date: '2026-12-24 03:00:00', title: '沒有連結', source: 'x' }]);
  assert.deepEqual(r, [['2026-12-25 07:54', '台積電法說會倒數', 'udn', 'https://d.tw/1'], ['2026-12-24 09:06', '台股反彈！開盤漲189點 台積電漲45元', 'PChome Online 新聞', 'https://a.tw/1']]); assert.deepEqual(parseStockNews(null), []);
});
test('合併：新的在前、只留幾天內、不超過上限', () => { const R = (d, t) => [d, t, 's', 'https://a.tw/' + t]; assert.deepEqual(merge([R('2026-12-20', '舊'), R('2026-12-23', '甲')], [R('2026-12-24', '乙'), R('2026-12-24', '甲！')], { from: '2026-12-21', max: 5 }).map(r => r[1]), ['乙', '甲']); assert.equal(merge([], Array.from({ length: 9 }, (_, i) => R('2026-12-24', 'n' + i)), { from: '2026-12-21', max: 4 }).length, 4); assert.deepEqual(merge(undefined, undefined, { from: '' }), []); assert.equal(dedupe([R('1', '，。'), R('1', '正常')]).length, 1); });

test('要留意的公告：真的標題要標對，例行公事不標', () => {
  for (const [t, k] of [['本公司線上學習系統發生資安事件', '資安事件'], ['代子公司新創環保科技股份有限公司公告火災事件說明', '營運中斷'], ['公告本公司董事會決議115年第三次私募普通股定價相關事宜', '增資或減資'], ['代子公司凱基人壽公告受金管會裁罰案', '官司或裁罰'], ['本公司有價證券近期多次達公布注意交易資訊標準，故公告相關訊息，以利投資人區別暸解', '交易異常'], ['本公司公告董事會決議通過大陸子公司百宏光學科技(蘇州)有限公司停止營運及解散清算', '解散或清算'], ['公告本公司總經理異動', '高層或會計師換人'], ['公告本公司存款不足遭退票', '財務危機'], ['公告本公司普通股股票終止上櫃', '可能不能買賣'], ['更正本公司115年第3季財務報告', '更正數字'], ['公告本公司提列存貨跌價損失', '認列損失']]) assert.equal(risk(t), k, t);
  for (const t of ['公告本公司設置資安主管', '代中國信託銀行公告其投資之Yanagi Japan Consumer Fund I LP 擬進行清算', '代子公司台新期貨公告總經理異動', '公告本公司配合勤業眾信聯合會計師事務所內部職務調整更換簽證會計師', '公告本公司收回註銷限制員工權利新股辦理減資', '公告本公司辦理庫藏股註銷股本變更登記完成', '代子公司元大投資公告取得私募基金', '本公司受邀參加法人說明會', '公告本公司處分不動產', '公告本公司董事會決議股利分派']) assert.equal(risk(t), '', t);
});
test('公告分類：每一類都有名字，沒有把握就不分', () => { assert.deepEqual(['公告本公司召開線上法人說明會', '公告本公司董事會決議股利分派', '公告本公司115年11月營收', '本公司訂購機器設備公告', '公告本公司現金增資發行新股'].map(kind), ['conf', 'div', 'fin', '', 'risk']); const K = new Set(KINDS.map(k => k[0])); assert.ok(['conf', 'div', 'fin', '', 'risk'].every(k => K.has(k))); });
test('公司重大訊息：時間補零，中文字中間的空白拿掉', () => { const r = parseNews([{ 發言日期: '1151224', 發言時間: '5500', 公司代號: '6645', '主旨 ': '公告本公司 功能性委員會\r\n委員異動' }, { 發言日期: '1151224', 發言時間: '170534', SecuritiesCompanyCode: '6474', 主旨: 'ABC Corp. 更名' }, { 發言日期: '', 公司代號: '1101', 主旨: 'x' }, { 發言日期: '1151224', 公司代號: '020001', 主旨: 'x' }]); assert.deepEqual(r, [['2026-12-24', '00:55', '6645', '公告本公司功能性委員會委員異動'], ['2026-12-24', '17:05', '6474', 'ABC Corp. 更名']]); });
test('標題提到我的股票：名字被更長的公司名稱包住的不算', () => {
  const by = Object.fromEntries([['2603', '長榮'], ['2618', '長榮航'], ['1303', '南亞'], ['2408', '南亞科'], ['2330', '台積電']].map(([id, name]) => [id, { id, name }])), my = ['2603', '1303', '2330'].map(id => by[id]), hit = t => mention(t, my, by).map(r => r.id);
  assert.deepEqual(hit('外資回補【2618 長榮航】'), []); assert.deepEqual(hit('長榮航、長榮同步走高'), ['2603']); assert.deepEqual(hit('南亞科毛利率創高'), []); assert.deepEqual(hit('東南亞出口回溫'), []); assert.deepEqual(hit('南亞與台積電法說會'), ['1303', '2330']); assert.deepEqual(hit('2330 目標價上調'), ['2330']); assert.deepEqual(hit('大漲12330點'), []);
});
test('以前存下來的社群貼文，下次更新時也會清掉', async () => { const o = await collect({ old: { st: { 2330: [['2026-12-24 11:12', '女股神加碼台積電', 'Facebook', 'https://www.facebook.com/x/1'], ['2026-12-24 12:00', '台積電法說會倒數', 'udn', 'https://d.tw/1']], 2317: [['2026-12-24 11:12', '鴻海', 'PTT', 'https://www.ptt.cc/x']] } }, today: '2026-12-25', live: false }); assert.deepEqual(o.st, { 2330: [['2026-12-24 12:00', '台積電法說會倒數', 'udn', 'https://d.tw/1']] }); });
test('證交所新聞稿：民國日期、只收安全連結', () => { assert.deepEqual(parseExchange([{ Title: '本週加權指數', Url: 'https://www.twse.com.tw/a', Date: '1151224' }, { Title: 'x', Url: 'http://x', Date: '1151224' }]), [['2026-12-24', '本週加權指數', '證交所', 'https://www.twse.com.tw/a']]); assert.deepEqual(parseExchange(null), []); });
test('證交所新聞稿：競賽、春聯、講座這類活動不收', () => { const r = t => ({ Title: t, Url: 'https://www.twse.com.tw/a', Date: '1151224' }); assert.deepEqual(parseExchange(['2026校園證券投資智慧王競賽活動圓滿閉幕', '限量紅包袋及春聯開放領取', '永續投資論壇下週登場', '處置新制下週一上路', '外資本週買超前十名'].map(r)).map(x => x[1]), ['處置新制下週一上路', '外資本週買超前十名']); });
test('以前存下來的活動花絮，下次更新時也會清掉', async () => { const o = await collect({ old: { mk: { tw: [['2026-12-24 09:00', '頒獎典禮帶動概念股', 'Yahoo股市', 'https://a.tw/1']], ex: [['2026-12-24', '證券知識競賽圓滿落幕', '證交所', 'https://www.twse.com.tw/1'], ['2026-12-23', '處置新制上路', '證交所', 'https://www.twse.com.tw/2']] } }, today: '2026-12-24', live: false }); assert.deepEqual(o.mk.ex.map(r => r[1]), ['處置新制上路']); assert.equal(o.mk.tw.length, 1, '只管證交所新聞稿'); });

const T = '2026-12-25', NOW = Date.parse('2026-12-25T10:00:00Z');
test('每個來源各自失敗都不影響其他的；全部失敗就沿用之前存的', async () => {
  const old = { at: '2026-12-24T10:00:00Z', mk: { tw: [['2026-12-24 09:00', '昨天的', 'a', 'https://a.tw/0'], ['2026-12-10 09:00', '太舊', 'a', 'https://a.tw/9']] }, co: [['2026-12-24', '10:00', '2330', '甲'], ['2026-09-01', '10:00', '2330', '太舊']], st: { 2330: [['2026-12-24 08:00', '舊聞', 's', 'https://s.tw/1']], 1101: [['2026-12-01 08:00', '過期', 's', 'https://s.tw/2']] } };
  const text = async url => { if (url === FEEDS[0][2]) return rss([['今天的', 'https://a.tw/1', 'Fri, 25 Dec 2026 01:00:00 GMT']]); throw new Error('連不到'); }, json = async () => { throw new Error('壞了'); };
  const a = await collect({ old, co: [['2026-12-25', '11:00', '2454', '乙'], ['2026-12-24', '10:00', '2330', '甲']], today: T, now: NOW, text, json }); assert.deepEqual(a.mk.tw.map(r => r[1]), ['今天的', '昨天的']); assert.deepEqual(a.co.map(r => r[3]), ['乙', '甲'], '同一則公告不重複，太舊的拿掉');
  const two = await collect({ old: { co: [['2026-12-24', '19:49', '8942', '代子公司新創環保科技股份有限公司 公告火災事件說明'], ['2026-12-24', '15:00', '5356', '代子公司SIRFA (BVI) CO., LTD.公告 處分股權']] }, co: [['2026-12-24', '19:49', '8942', '代子公司新創環保科技股份有限公司公告火災事件說明'], ['2026-12-24', '18:22', '4958', '代子公司禮鼎公告取得機器設備'], ['2026-12-24', '18:22', '4958', '代子公司慶鼎公告取得機器設備']], today: T, now: NOW, live: false }); assert.deepEqual(two.co.map(r => r[3]), ['代子公司新創環保科技股份有限公司公告火災事件說明', '代子公司禮鼎公告取得機器設備', '代子公司慶鼎公告取得機器設備', '代子公司SIRFA (BVI) CO., LTD.公告處分股權'], '只差換行空白的算同一則，內容不同的都留'); assert.deepEqual(Object.keys(a.st), ['2330']); assert.equal(a.at, '2026-12-25T10:00:00.000Z');
  const n0 = failures.length, b = await collect({ old: a, today: T, now: NOW + 36e5, text: json, json }); assert.deepEqual([b.mk.tw.length, b.at], [2, a.at]); assert.equal(failures.length, n0 + 1); assert.equal(failures.at(-1).name, 'news'); failures.length = n0;
  const c = await collect({ old: a, today: T, now: NOW, live: false, text: () => assert.fail('不該上網'), json: () => assert.fail('不該上網') }); assert.deepEqual(c.mk.tw, a.mk.tw);
});
test('個股新聞照成交順序抓，次數用完就停，之前的還在', async () => {
  const asked = [], stock = async (id, d) => { asked.push([id, d]); return [{ date: '2026-12-25 02:00:00', title: `${id} 的新聞`, source: 'udn', link: 'https://u.tw/' + id }]; }; let left = 2; const fm = async f => left-- > 0 ? f() : undefined;
  const r = await collect({ old: { st: { 2454: [['2026-12-24 08:00', '舊聞', 's', 'https://s.tw/1']] } }, top: ['2330', '2317', '2454'], today: T, now: NOW, fm, stock, text: async () => rss([['x', 'https://a.tw/1', 'Fri, 25 Dec 2026 01:00:00 GMT']]), json: async () => [] });
  assert.deepEqual(asked, [['2330', '2026-12-25'], ['2317', '2026-12-25']]); assert.deepEqual([r.st[2330][0][0], r.st[2454].length], ['2026-12-25 10:00', 1]);
});
