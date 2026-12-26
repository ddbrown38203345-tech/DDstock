// 更多：學習、帳號、設定、說明，加上其他功能一覽
import { $, PACK } from '../util.js';
import { install } from '../pwa.js';
import { S as account } from '../cloud.js';
import { SUBS } from './parts.js';

const GROUP = { home: '速報', pick: '選股', flow: '族群', hold: '持股' }, LEARN = { learn: '常見的 K 線策略，用歷史重做一次的真實成績', shape: '每種型態長什麼樣子，歷史上準不準', myth: '網路上很紅的方法和口訣，用十年資料檢查準不準', crash: '2000 年到現在的 13 次大跌：跌多深、多久回來、跟著燈號會少賠多少', quiz: '看過去的 K 線，練習買賣和停損', exam: '120 題觀念題，答完馬上告訴你為什麼', paper: '用假錢照真的行情買賣，和 0050 比', gloss: '300 個名詞，附什麼時候看、新手常錯在哪' }, cards = l => `<div class="links">${l.map(([k, t, d]) => `<a href="#${k}"><b>${t}</b><small>${d}</small></a>`).join('')}</div>`;
export default function (box) {
  const mine = [['acct', '帳號與同步', PACK ? '紀錄跟著你的 Claude 帳號走，換裝置也看得到' : account.kind === 'off' ? '設定好之後，用 Google 帳號登入，換手機也看得到自選、持股和策略' : '用 Google 帳號登入，換手機也看得到自選、持股和策略'], ['set', '設定與備份', `字級、深淺色、簡易或專業、漲跌顏色${PACK ? '' : '、手機推播'}、備份還原`], ['check', '這些判斷準不準', '用二十多年歷史檢驗紅綠燈、徵兆和機率'], ['ver', '更新紀錄', '每一版新增、修改了什麼'], ['about', '關於', '宗旨、方法出處、資料來源、隱私、免責聲明']];
  box.innerHTML = `<h1>更多</h1><h2>學習：照這個順序走一遍</h2>${cards(SUBS.learn.map(([k, t], i) => [k, `${i + 1}. ${t}`, LEARN[k]]))}<h2>帳號、設定與說明</h2>${cards(mine)}
  <h2>其他功能</h2><div class="card map">${Object.entries(SUBS).filter(([g]) => GROUP[g]).map(([g, l]) => `<div><small>${GROUP[g]}</small><p>${l.filter(([k]) => !(PACK && k === 'live')).map(([k, t]) => `<a href="#${k}">${t}</a>`).join('')}</p></div>`).join('')}<div><small>行情</small><p><a href="#watch">自選</a><a href="#i-TWII">大盤 K 線</a><a href="#i-TWII/why">燈號怎麼算</a></p></div></div><div id="ins" style="margin-top:14px"></div>`;
  return install($('#ins', box));
}
