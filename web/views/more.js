// 更多：帳號、設定、說明，加上全部功能一覽
import { $, PACK } from '../util.js';
import { install } from '../pwa.js';
import { S as account } from '../cloud.js';
import { SUBS } from './parts.js';

const GROUP = { home: '速報', pick: '選股', flow: '族群', hold: '持股' };
export default function (box) {
  const mine = [['acct', '帳號與同步', PACK ? '紀錄跟著你的 Claude 帳號走，換裝置也看得到' : account.kind === 'off' ? '設定好之後，用 Google 帳號登入，換手機也看得到自選、持股和策略' : '用 Google 帳號登入，換手機也看得到自選、持股和策略'], ['set', '設定與備份', `字級、深淺色、簡易或專業、漲跌顏色${PACK ? '' : '、手機推播'}、備份還原`], ['check', '這些判斷準不準', '用二十多年歷史檢驗紅綠燈、徵兆和機率'], ['gloss', '名詞解釋', 'KD、乖離率、融資、移動停利等，用白話說明'], ['about', '關於', '宗旨、方法出處、資料來源、隱私、免責聲明']];
  box.innerHTML = `<h1>更多</h1><div class="links" style="margin-top:14px">${mine.map(([k, t, d]) => `<a href="#${k}"><b>${t}</b><small>${d}</small></a>`).join('')}</div>
  <h2>全部功能</h2><div class="card map">${Object.entries(SUBS).map(([g, l]) => `<div><small>${GROUP[g]}</small><p>${l.filter(([k]) => !(PACK && k === 'live')).map(([k, t]) => `<a href="#${k}">${t}</a>`).join('')}</p></div>`).join('')}<div><small>其他</small><p><a href="#watch">自選</a><a href="#i-TWII">大盤 K 線</a><a href="#i-TWII/why">燈號怎麼算</a></p></div></div><div id="ins" style="margin-top:14px"></div>`;
  return install($('#ins', box));
}
