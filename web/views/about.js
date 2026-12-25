// 關於：這個網頁做什麼、資料來源與授權、方法出處、隱私、免責聲明
import { esc, load, VERSION } from '../util.js';
const link = (t, h) => `<a href="${esc(h)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const SOURCES = [
  ['臺灣證券交易所 OpenAPI', 'https://openapi.twse.com.tw/', '上市股票收盤、本益比、營收、財報、公告、注意與處置股、除權息、個股融資', '官方開放介接，標示採用政府資料開放授權條款'],
  ['證券櫃檯買賣中心 OpenAPI', 'https://www.tpex.org.tw/openapi/', '上櫃股票的同類資料，以及上櫃法人買賣超', '官方開放介接。要公開散布時，限已列入政府資料開放平臺的項目'],
  ['FinMind', 'https://finmindtrade.com/', '上市個股法人、融資與財報歷史，三大法人、外資期貨與大盤歷史', '教育與非商業用途'],
  ['Yahoo Finance', 'https://finance.yahoo.com/', '個股十年日 K、國際指數、匯率、美股', '個人使用'],
  ['集保結算所開放資料', 'https://www.tdcc.com.tw/', '每週大戶持股分級', '政府開放資料'],
];
const METHODS = [
  ['兩大條件（本益比不過高、不是轉型或虧損的公司）', '使用者自己訂的條件', '', '本益比上限 25 倍、營收與本業獲利的細項門檻是本站設定，可以在選股頁調整。'],
  ['用長期均線決定持股水位', 'Mebane Faber，2007 年論文', 'https://papers.ssrn.com/sol3/papers.cfm?abstract_id=962461', '原方法用 10 個月均線決定要不要持有。本站改用月線、季線、年線，和其他四項一起算成市場溫度。'],
  ['出貨日', "William O'Neil，Investor's Business Daily", 'https://www.luxalgo.com/library/concept/distribution-days/', '原定義是下跌 0.2% 以上且量增。本站用 0.5%，25 天內 5 次以上才算。'],
  ['RSI、ATR、DMI／ADX', 'J. Welles Wilder，1978 年著作', 'https://en.wikipedia.org/wiki/Relative_strength_index', '用原始的 14 期設定。'],
  ['MACD', 'Gerald Appel，1970 年代末', 'https://chartschool.stockcharts.com/table-of-contents/technical-indicators-and-overlays/technical-indicators/macd-moving-average-convergence-divergence-oscillator', '用標準的 12、26、9 期。'],
  ['KD', 'George C. Lane，1950 年代末', 'https://chartschool.stockcharts.com/table-of-contents/technical-indicators-and-overlays/technical-indicators/stochastic-oscillator-fast-slow-and-full', '用台灣常見的 9、3、3 期。'],
  ['移動停利（近 22 日高點減 3 倍 ATR）', 'Charles LeBeau 的 Chandelier Exit', 'https://chartschool.stockcharts.com/table-of-contents/technical-indicators-and-overlays/technical-overlays/chandelier-exit', '用原始設定。'],
  ['先決定賠多少，再反推能買幾股', 'Van Tharp 的固定風險比例法', 'https://www.mql5.com/en/blogs/post/207447', '每筆 1%、單一個股 20%、同族群 40% 是本站採用的保守值，可以自己改。'],
  ['強勢族群會延續', 'Moskowitz 與 Grinblatt，1999 年論文', 'https://ideas.repec.org/a/bla/jfinan/v54y1999i4p1249-1290.html', '論文看 6 個月，本站用 20 天和 5 天，並加上資金占比。效果另外用台股歷史檢驗。'],
  ['族群的領先、轉強、降溫、落後', 'Julius de Kempenaer 的 RRG 概念', 'https://chartschool.stockcharts.com/table-of-contents/chart-analysis/chart-types/relative-rotation-graphs-rrg-charts', '只借用四象限的想法，計算方式是本站自己的簡化版。'],
  ['大跌機率與可能範圍', 'Barone-Adesi 等人的過濾歷史模擬法', 'https://ideas.repec.org/a/wly/jfutmk/v19y1999i5p583-602.html', '原方法用 GARCH 模型調整波動，本站用較簡單的 20 日波動比例。'],
];
export default async function (box) {
  const m = await load('market').catch(() => null);
  box.innerHTML = `<h1>關於 DD 看盤</h1><p class="lead">把公開資料整理成「現在能不能進場、該買多少、錯了怎麼辦」。所有判斷都是固定規則，不使用 AI，也不會有人為的喊單。</p>
  <h2>判斷方法是哪來的</h2><p class="lead mute">都是公開多年的常見方法，不是哪位老師的明牌。把它們組合起來的權重和門檻是本站自己設定的，再用歷史資料檢驗，結果在<a href="#check">這些判斷準不準</a>。</p>
  <div class="card scroll" style="margin-top:10px"><table class="wrap"><thead><tr><th>方法</th><th>出處</th><th>本站怎麼用</th></tr></thead><tbody>${METHODS.map(([a, b, h, d]) => `<tr><td>${esc(a)}</td><td>${h ? link(b, h) : esc(b)}</td><td>${esc(d)}</td></tr>`).join('')}</tbody></table></div>
  <h2>資料來源與授權</h2><div class="card scroll"><table class="wrap"><thead><tr><th>來源</th><th>用在哪裡</th><th>授權</th></tr></thead><tbody>${SOURCES.map(([a, h, d, l]) => `<tr><td>${link(a, h)}</td><td>${esc(d)}</td><td>${esc(l)}</td></tr>`).join('')}</tbody></table></div>
  <p class="mute" style="margin-top:8px">本站含有臺灣證券交易所、證券櫃檯買賣中心與集保結算所的開放資料，依${link('政府資料開放授權條款', 'https://data.gov.tw/license')}與各機關使用條款利用；各機關不為本站的計算結果背書。FinMind 與 Yahoo Finance 只開放個人或非商業使用，所以本站只適合自己看。要公開上架或收費，必須先換成有授權的資料來源，並確認投資顧問的相關法規。</p>
  <h2>資料多久更新</h2><div class="card"><p>交易日收盤後更新一次，隔天早上再補美股。盤中不會跳動，即時價請按個股頁的「盤中即時價（證交所）」。${m ? `目前是 ${esc(m.asOf)} 收盤的資料，於 ${esc(new Date(m.generatedAt).toLocaleString('zh-TW', { hour12: false }))} 算好。` : ''}</p></div>
  <h2>隱私</h2><div class="card"><ul class="brief"><li>不用登入，沒有廣告、沒有追蹤程式、不使用 Cookie。</li><li>自選、持股、資金、提醒和畫線只存在你的瀏覽器，不會上傳。</li><li>看追蹤名單以外的股票時，瀏覽器會把股票代號送到 FinMind 查資料。可以在<a href="#set">設定</a>關掉。</li><li>點外部連結（證交所、Yahoo、Goodinfo 等）會離開本站，適用對方的隱私政策。</li></ul></div>
  <h2>免責聲明</h2><div class="card"><p>本站不是證券投資顧問，內容是依固定規則整理公開資料的結果，僅供個人研究，不構成買賣建議，也不保證獲利或避免虧損。資料可能延遲、缺漏或有誤，下單前請以證交所、櫃買中心和券商公布的為準。投資盈虧由你自己負責。</p></div>
  <h2>使用的開放原始碼</h2><div class="card"><p>K 線圖使用 ${link('TradingView Lightweight Charts™', 'https://www.tradingview.com/')}，Copyright (с) 2025 TradingView, Inc.，以 Apache License 2.0 授權。<a href="vendor/lightweight-charts.LICENSE.txt" target="_blank" rel="noopener">授權全文</a></p><p style="margin-top:8px">最初的想法參考 ${link('wakin61043/tw-trading-dashboard', 'https://github.com/wakin61043/tw-trading-dashboard')}，程式碼為重新撰寫。</p></div><p class="mute" style="margin-top:16px">版本 ${VERSION}</p>`;
}
