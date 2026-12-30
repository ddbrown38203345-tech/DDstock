// 全部功能：每一頁都列在這裡，不知道在哪裡的時候來這裡找。常用的設定和說明在左上角的選單
import { $, PACK } from '../util.js';
import { install } from '../pwa.js';
import { can } from '../push.js';
import { SUBS, GROUPS } from './parts.js';

const D = { home: '今天能不能買、自己的股票要不要處理', news: '財經新聞和公司公告', cal: '除權息、法說會、股東會、休市', msg: '停損、到價、警示、趨勢改變、公司公告，都記在這裡', watch: '自己挑的股票和到價提醒', live: '持股和自選今天的價格、離停損多遠', index: '大盤 K 線、紅綠燈怎麼算、大跌機率', flow: '錢現在往哪些族群跑', map: '整個市場一張圖看漲跌', tag: '概念股和供應鏈有哪些公司', inst: '外資、投信、自營商買賣了什麼，同時發生了什麼事', crowd: '籌碼往大戶集中還是往散戶分散', us: '美股清單和個股', macro: '利率、美元、VIX 對台股的影響', pick: '用條件挑股票，可以自己組', rank: '漲跌、成交量、法人買賣的排名', etf: '同類 ETF 比費用和報酬', vs: '兩檔以上放在一起比', trap: '處置、全額交割、董監質押這些要避開的', hold: '損益、停損和風控健檢', perf: '和買 0050 比、買賣習慣、股利', log: '每一筆買賣、匯出、手續費設定', plan: '風控規則、我的策略、分析筆記', risk: '算該買幾股、回頭看出場方法', buy: '定期定額、一次買、等大跌，用歷史比一次', learn: '常見的 K 線策略，用歷史重做一次的成績', draw: '六個步驟看懂趨勢，附練習和每種畫線工具的用法', shape: '每種型態長什麼樣子，歷史上準不準', myth: '網路上的口訣，用十年資料檢查', quiz: '看過去的 K 線，練習買賣和停損', exam: '120 題觀念題，答完告訴你為什麼', paper: '用假錢照真的行情買賣，和 0050 比', crash: '13 次大跌：跌多深、多久回來', gloss: '300 個名詞，附新手常錯在哪' };
const mine = () => [['set', '設定與備份', `字級、顏色、速報放什麼、${can() ? '手機通知、' : ''}備份`], ['acct', '帳號與同步', '登入、同步到別台'], ['check', '這些判斷準不準', '紅綠燈、徵兆和機率的歷史成績'], ['ver', '更新紀錄', '每一版新增、修改了什麼'], ['about', '關於', '宗旨、資料來源、方法、隱私、免責聲明']];
export default function (box) {
  const cards = l => `<div class="links all">${l.map(([k, t, d]) => `<a href="#${k}"><b>${t}</b><small>${d}</small></a>`).join('')}</div>`;
  box.innerHTML = `<h1>全部功能</h1><p class="mute" style="margin-top:6px">也可以直接在上面的搜尋框打功能的名字，例如「停損」「股利」。</p>${Object.entries(SUBS).map(([g, l]) => `<h2>${GROUPS[g]}</h2>${cards(l.filter(([k]) => !(PACK && k === 'live')).map(([k, t]) => [k, t, D[k]]))}`).join('')}<h2>設定與說明</h2>${cards(mine())}<div id="ins" style="margin-top:14px"></div>`;
  return install($('#ins', box));
}
