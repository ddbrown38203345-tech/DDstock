// 更多：其他頁面的入口
import { $ } from '../util.js';
import { install } from '../pwa.js';
export default function (box) {
  box.innerHTML = `<h1>更多</h1><div class="links" style="margin-top:14px">${[['acct', '帳號與同步', '用 Google 帳號登入，換手機也看得到自選、持股和策略'], ['live', '盤中看盤', '開盤時看即時價、五檔和離停損多遠，要用自己的富果金鑰'], ['cal', '行事曆', '除權息、法說會、股東會、處置、期貨結算與休市'], ['us', '美股', '國際指數、追蹤的美股和技術燈號'], ['check', '這些判斷準不準', '用二十多年歷史檢驗紅綠燈、徵兆和機率'], ['gloss', '名詞解釋', 'KD、乖離率、融資、移動停利等，用白話說明'], ['set', '設定與備份', '簡易或專業畫面、漲跌顏色、手機推播、備份還原、清除資料'], ['about', '關於', '這個 App 的宗旨、方法出處、資料來源、隱私、免責聲明']].map(([k, t, d]) => `<a href="#${k}"><b>${t}</b><small>${d}</small></a>`).join('')}</div><div id="ins" style="margin-top:14px"></div>`;
  return install($('#ins', box));
}
