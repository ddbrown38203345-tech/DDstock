// 關於，四個分頁：這個網站（宗旨）、資料（多久更新、哪些不會自動更新、來源與授權）、方法（出處）、隱私與聲明
import { $, esc, load, know, n, twDay, copy, PACK, VERSION } from '../util.js';
import { rowsTable, tabBar, panel, tabs } from './parts.js';
import { DEFAULT_RULES } from '../core/stock.js';
import { upkeepText } from '../ai.js';
import { GUEST, LOCKED, SAMPLE } from '../lock.js';
import { TIMES } from '../core/guide.js';
import { sourceNotes } from './economy-open.js';
const link = (t, h) => `<a href="${esc(h)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const SOURCES = [
  ['臺灣證券交易所 OpenAPI', 'https://openapi.twse.com.tw/', '上市股票收盤、本益比、營收、財報、公告、注意與處置股、除權息、董監持股、股東會、個股融資、新聞稿、ETF 的追蹤指數與規模、定期定額排行、現股當沖名單、各類股與前 20 名外資及陸資持股比率', '官方開放介接，標示採用政府資料開放授權條款'],
  ['證券櫃檯買賣中心 OpenAPI', 'https://www.tpex.org.tw/openapi/', '上櫃股票的同類資料，以及法人金額、券商與營業據點成交占比、熱門股券商買賣量、當沖、融資融券、借券、外資持有和交易限制', '官方開放介接。要公開散布時，限已列入政府資料開放平臺的項目'],
  ['FinMind', 'https://finmindtrade.com/', '整理好的官方歷史：個股逐日成交、除權息參考價、法人、融資、營收與財報，法人總額、外資期貨、大盤歷史、含股息的加權報酬指數；另有個股新聞', '教育與非商業用途'],
  ['Yahoo Finance', 'https://finance.yahoo.com/', '國際指數、匯率、美股；還沒換成官方資料的台股日 K', '個人使用'],
  ['Yahoo 股市新聞 RSS', 'https://tw.stock.yahoo.com/rss-index', '台股與國際的財經新聞標題，只放標題和連結，內文到原網站看', '個人、非商業使用，保留出處'],
  ['中央社 RSS', 'https://www.cna.com.tw/about/rss.aspx', '財經新聞標題，只放標題和連結，內文到原網站看', '個人、非商業使用，保留出處'],
  ['中央銀行', 'https://data.gov.tw/dataset/6024', 'M1A、M1B、M2 月年增率', '政府資料開放授權條款第 1 版'],
  ['行政院主計總處', 'https://data.gov.tw/dataset/6799', '台灣每季經濟成長率、名目 GDP、平均匯率', '政府資料開放授權條款第 1 版'],
  ['證期局及投信投顧公會', 'https://data.gov.tw/dataset/43476', '基金級別規模、實際月費用率、配息。明細附來源', '政府資料開放授權條款第 1 版'],
  ['美國證管會 SEC', 'https://www.sec.gov/edgar/sec-api-documentation', '蘋果、微軟、輝達的美元營收與申報日', 'EDGAR 公開申報，原件依申報人權利與網站規定使用'],
  ['集保結算所開放資料', 'https://www.tdcc.com.tw/', '每週大戶持股及人數、ETF 月底保管數與戶數', '政府開放資料'],
  ['富果行情 API（選用）', 'https://developer.fugle.tw/', '盤中看盤頁的即時價、五檔與分時走勢，用你自己申請的金鑰', '依富果的使用規範，只給自己看，不能轉傳給別人'],
];
const METHODS = [
  ['兩大條件（本益比不過高、不是轉型或虧損的公司）', '創站時訂下的條件', '', `本益比上限 ${DEFAULT_RULES.maxPE} 倍、營收與本業獲利的細項門檻是本站設定，可以在選股頁調整。`],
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
// 每種資料什麼時候自動更新（和 .github/workflows 的排程一致）
const WHEN = [
  ['台股盤中的價格和當天走勢（登入後）', '開盤日 09:22 到 14:00，每 10 分鐘，報價慢約 20 分鐘。接上自己的富果金鑰就是即時'],
  ['台股收盤價、三大法人、燈號、選股、策略訊號', `開盤日 14:30 起盯著。上櫃收盤約 16:00 公布，等三大法人也到齊就更新。${TIMES.close} 固定再更新一次。上市個股的三大法人要一檔一檔查，自選、持股和成交大的先補，其他當晚補齊`],
  ['融資融券', `開盤日 20:30 起盯著，一公布就更新。上市個股先補自選、持股和成交大的，其他隔天清晨補齊。${TIMES.margin} 固定再更新一次`],
  ['證交所官方的收盤、本益比、注意與處置股', `隔天清晨 05:25 起盯著，一換檔就更新。${TIMES.early} 固定再更新一次，都在開盤前`],
  ['美股盤中的價格（登入後）', '美股開盤日 21:35 到隔天 00:45，每 10 分鐘'],
  ['美股收盤與國際指數', '隔天清晨，和證交所的官方收盤一起'],
  ['財經新聞、公司公告', `上面每次更新都會抓，週一到週五 ${TIMES.news.join('、')}，週末 ${TIMES.weekend.join('、')} 再多抓一次`],
  ['碰到停損、到價的手機通知', '開盤日盤中每 5 分鐘檢查一次，要先打開推播'],
  ['營收、財報、除權息、行事曆', '公司公布後的下一次更新'],
  ['大戶持股', '集保每週公布一次，公布後的下一次更新'],
  ['補充的籌碼及市場統計', '每隔至少 6 小時，隨下一次完整更新查詢'],
  ['ETF 月報、台灣總經、SEC 營收', '每隔至少 24 小時，隨下一次完整更新查詢'],
  ['十年股價與籌碼歷史', '一天 17 次，一檔一檔換成官方資料'],
];
// 不會自動更新的內容（know/todo.json）。到期的標出來，並給一段任何 AI 都看得懂的指令，換誰來做都接得上
const site = () => { const m = /^([\w-]+)\.github\.io$/.exec(location.hostname), r = location.pathname.split('/')[1]; return m && r ? `https://github.com/${m[1]}/${r}` : ''; };
const out = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
export default async function (box, _, sub) {
  const [[m, S, T, U, H], K] = await Promise.all([Promise.all(['market', 'stocks', 'themes', 'us', 'health'].map(f => load(f).catch(() => null))), know('todo').catch(() => ({ rows: [] }))]), rows = S?.rows || [], N = f => n(rows.filter(f).length), ym = twDay().slice(0, 7), due = K.rows.filter(x => x.next <= ym), Y = v => v.replace('-', '/');
  // 報告是可選資料，讀取它不應拖住原本的表格、月份或維護按鈕。舊快照仍能照表核對。
  load('upkeep').catch(() => null).then(upkeep => {
    if (!box.isConnected) return;
    const h = [...box.querySelectorAll('thead th:last-child')].find(e => e.textContent === '下次該看');
    if (!h) return;
    const table = h.closest('table'), cells = table.tBodies[0].rows;
    if (cells.length !== K.rows.length) return;
    h.insertAdjacentHTML('afterend', '<th>程式看到的狀況</th>');
    const checks = upkeep && upkeep.asOf === m?.asOf && Array.isArray(upkeep.rows) ? upkeep.rows : [];
    K.rows.forEach((x, i) => {
      const td = cells[i].insertCell(), row = checks.find(r => r.k === x.k);
      if (!row) { td.textContent = '這次查不到，請照原本的日期核對。'; return; }
      const items = Array.isArray(row.items) ? row.items : [];
      const list = items.length ? '<ul>' + items.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '';
      td.innerHTML = `<details style="overflow-wrap:anywhere"><summary>${upkeep.demo ? '示意・' : ''}${esc(row.state)}${items.length ? '（' + items.length + '）' : ''}</summary><small>查核日 ${esc(upkeep.checked)}。${esc(row.why)}</small>${list}</details>`;
    });
  });
  const TABS = [['me', '這個網站'], ['data', '資料'], ['how', '方法'], ['law', '隱私與聲明']], start = TABS.some(x => x[0] === sub) ? sub : 'me', P = (k, h) => panel(k, start, h);
  box.innerHTML = `<h1>關於 DDstock</h1>${tabBar(TABS, start, '關於的分頁')}
  ${P('me', `<section class="card creed" style="margin-top:14px"><img src="icon.svg" alt="" width="64" height="64"><div><h2>不一定賺很多，但風險控制一定做好</h2><p>先想會賠多少，再想能賺多少。這裡只幫你看盤、選股和記錄，不連證券帳戶，也不能下單。</p></div></section>
  <h2>這句話怎麼做到</h2><div class="card"><ol class="steps" style="margin:0"><li><b>先看燈號，決定最多放多少錢。</b>${m ? m.levels.map(x => `${esc(x.name)} ${x.max}%`).join('、') : '燈號越差，上限越低'}。</li><li><b>先定停損，再算能買幾股。</b>預設每一筆最多賠總資金的 1%。</li><li><b>不把錢壓在同一個地方。</b>預設單一個股最多 20%，同一族群最多 40%。</li><li><b>先刷掉不該碰的公司。</b>本益比過高、虧損、沒有營收或還在轉型的，選股時預設排除。</li><li><b>買了以後每天檢查。</b>持股只要違反一條規則，封面和持股頁就會直接說出來。</li><li><b>做不到的就說做不到。</b>每條規則都用歷史檢驗，成績好壞都放在<a href="#check">這些判斷準不準</a>。</li></ol><p class="mute" style="margin-top:10px">這些規則能限制每次賠多少，不能保證不賠。遇到跳空或跌停，實際賣出的價格可能比停損價差很多。</p></div>
  <h2>使用的開放原始碼</h2><div class="card"><p>K 線圖使用 ${link('TradingView Lightweight Charts™', 'https://www.tradingview.com/')}，Copyright (с) 2025 TradingView, Inc.，以 Apache License 2.0 授權。<a href="vendor/lightweight-charts.LICENSE.txt" target="_blank" rel="noopener">授權全文</a></p><p style="margin-top:8px">最初的想法參考 ${link('wakin61043/tw-trading-dashboard', 'https://github.com/wakin61043/tw-trading-dashboard')}，程式碼為重新撰寫。</p></div><p class="mute" style="margin-top:16px">版本 ${VERSION}　<a href="#ver">更新紀錄</a></p>`)}
  ${P('data', `<h2 style="margin-top:14px">資料多久更新</h2><div class="card"><p>${PACK ? '<b>這是私人快照，不會自己更新</b>，要重新做一份才有新的資料。放到自己的網站後，會照下面的時間自動更新，' : '照下面的時間自動更新（台灣時間），'}更新完成後會先檢查資料。從公布到你看得到，約 10 到 30 分鐘。</p><table class="wrap" style="margin-top:8px"><tbody>${WHEN.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table><p style="margin-top:10px">「固定」的時間是 GitHub 的排程，2026 年 12 月底量了 8 次，都晚 27 到 60 分鐘才開始，忙的時候更久。上市股票當天的收盤價先用 Yahoo 的，證交所隔天清晨公布後換成官方的。${PACK ? '想看盤中的價格，按個股頁的「盤中即時價（證交所）」。' : '想看每秒跳動的即時價，可以在<a href="#live">盤中看盤</a>接上自己的富果金鑰，或按個股頁的「盤中即時價（證交所）」。'}${m ? `收盤資料日為 ${esc(m.asOf)}。${Number.isFinite(Date.parse(m.generatedAt)) ? `本次更新於台北時間 ${esc(new Date(m.generatedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }))} 開始。` : ''}` : ''}</p></div>
  <h2>資料錯了怎麼辦</h2><div class="card"><ul class="brief"><li><b>每次更新都先檢查。</b>${H ? `這次檢查了 ${H.n} 項，沒有不合格的。` : '收盤價、漲跌幅、還原股價、財報加總都會核對。'}有一項不合格就不發布，網站維持前一次的內容。</li><li><b>抓不到就再試。</b>更新失敗會隔 10 分鐘重跑，最多三遍；超過 30 小時沒有成功也會自己補跑。</li><li><b>股價歷史有異常，自己向官方重抓。</b>近一年有不合理的跳動、中間漏了交易日，或除權息對不起來的，排在最前面先修。</li><li><b>程式的錯不會自己改。</b>要有人修好、測試通過才會上線。會自己改程式的網站，風險比錯一天大。</li></ul>${H?.warn.length ? `<details style="margin-top:8px"><summary>這次有 ${H.warn.length} 項要留意</summary><ul class="brief">${H.warn.map(([a, b]) => `<li>${esc(a)}${b ? `：<span class="mute">${esc(b)}</span>` : ''}</li>`).join('')}</ul><small>這些不影響發布。有的是真的有特殊情況（例如現金增資那天的漲跌），有的要等來源補齊；對不起來的數字不會顯示。</small></details>` : ''}</div>
  <h2>哪些不會自動更新</h2><div class="card"><p><b>股價、籌碼、財報、新聞、行事曆和所有判斷，每天自己更新。</b>下面這些是查過才寫的，要有人定期看。晚一點更新，不會影響每天的股價和風控。</p><table class="wrap" style="margin-top:8px"><thead><tr><th>內容</th><th>沒更新會怎樣</th><th>下次該看</th></tr></thead><tbody>${K.rows.map(x => `<tr><td>${esc(x.t)}</td><td>${esc(x.lag)}${x.see.length ? `<br><small>到這裡查：${x.see.map(([k, u]) => out(u, k)).join('、')}</small>` : ''}</td><td>${x.next <= ym ? '<b class="serious">該看了</b>' : `${Y(x.next)} 再看`}<small>（上次 ${Y(x.last)}）</small></td></tr>`).join('')}</tbody></table>${H?.blank ? `<p style="margin-top:10px">目前有 ${H.blank} 家公司還沒有簡介，個股頁先放官方登記的基本資料。</p>` : ''}</div>
  ${GUEST ? '' : `<div class="card" style="margin-top:10px"><h3>${due.length ? `有 ${due.length} 項該更新了` : '之後要更新時'}</h3><p style="margin-top:4px">只複製專案網址、檢查項目、月份、來源與維護步驟，不含個人資料。${due.length ? '這次只列到期項目。' : K.rows.length ? '目前沒有到期，先列前四項供預查。' : '這次沒有資料，請先確認清單。'}</p><p style="margin-top:10px"><button id="ask" class="${due.length ? 'main' : ''}">複製給 AI 的指令</button></p></div>
  <div class="card" style="margin-top:10px"><h3>自己就做得到的</h3><ol class="brief" style="margin-top:6px"><li><b>看有沒有正常更新</b>：打開${site() ? out(`${site()}/actions/workflows/update.yml`, 'GitHub 的「更新看盤資料」') : ' GitHub 專案的 Actions →「更新看盤資料」'}，最上面一筆是綠色勾勾就是正常。</li><li><b>新聞或股價太久沒更新</b>：在同一頁按右邊的「Run workflow」，再按綠色的「Run workflow」。只要更新新聞，就先勾「只更新新聞和公司公告」。要先登入 GitHub。</li><li><b>平常不用做</b>：失敗會自己再試三遍，超過 30 小時沒更新會自己補跑。都不行才會通知，那多半是資料來源改了格式，要請人或 AI 改程式；在那之前，網站會維持前一次的內容，不會放錯的數字。</li></ol></div>`}
  ${rows.length && m ? `<h2>收了哪些股票</h2><div class="card">${rowsTable([['上市櫃股票', `${n(PACK ? rows.filter(r => !/^00/.test(r.id)).length : m.total)} 檔`], ['ETF', `${N(r => /^00/.test(r.id))} 檔`], ['優先整理的股票', `${N(r => r.core)} 檔`], ...(T ? [['族群裡的股票', `${n(new Set(T.themes.flatMap(x => x.members.map(s => s.id))).size)} 檔`]] : []), ...(U ? [['美股', `${n(U.stocks?.length ?? U.rows?.length ?? 0)} 檔`]] : [])])}<small>「優先整理的股票」是族群裡的股票，加上每天成交比較大的和通過兩大條件的。它們的籌碼和財報歷史最完整，也最先換成官方股價。${PACK ? `這份快照為了縮小檔案只收一部分，完整版有 ${n(m.total)} 檔股票。` : '其他股票的籌碼，打開個股頁時才由瀏覽器去查。'}</small></div>` : ''}
  ${m?.official?.all[1] && !m.demo ? `<h2>股價有多準</h2><div class="card"><p>每天的收盤價、最高最低和成交量，直接來自證交所與櫃買中心。十年歷史會一檔一檔換成官方逐日成交，除權息用官方參考價還原。目前換好的：</p>${rowsTable([['優先整理的股票', `${m.official.core[0].toLocaleString()}／${m.official.core[1].toLocaleString()} 檔`], ['全部有 K 線的股票與 ETF', `${m.official.all[0].toLocaleString()}／${m.official.all[1].toLocaleString()} 檔`]])}<small>還沒換的暫時用 Yahoo。隨機抽 60 檔和官方逐日比對：近一年的收盤價 99.6% 的日子相同，5 到 10 年前只有 78%；成交量近一年約四分之一的日子差 2% 以上。每檔的 K 線下方會寫是不是官方資料。現金增資那天照交易所公布的漲跌，不另外調整。剛上市櫃的股票，掛牌前在興櫃的那段沒有官方參考價，照 Yahoo 的配息還原，只適合看大方向。</small></div>` : ''}
  <h2>資料來源與授權</h2><p class="mute">公司介紹、題材、歷史事件與教學內容曾由 AI 協助整理，可能有錯漏。請以原始公告和現行規定為準。</p>${sourceNotes(m)}<div class="card scroll"><table class="wrap"><thead><tr><th>來源</th><th>用在哪裡</th><th>授權</th></tr></thead><tbody>${SOURCES.map(([a, h, d, l]) => `<tr><td>${link(a, h)}</td><td>${esc(d)}</td><td>${esc(l)}</td></tr>`).join('')}</tbody></table></div>
  <p class="mute" style="margin-top:8px">本站含有臺灣證券交易所、證券櫃檯買賣中心與集保結算所的開放資料，依${link('政府資料開放授權條款', 'https://data.gov.tw/license')}與各機關使用條款利用；各機關不為本站的計算結果背書。FinMind 與 Yahoo Finance 只開放個人或非商業使用，所以真實行情只有DD自己看得到，訪客看的是示意資料。要公開上架或收費，必須先換成有授權的資料來源，並確認投資顧問的相關法規。</p>`)}
  ${P('how', `<h2 style="margin-top:14px">判斷方法是哪來的</h2><p class="lead mute">燈號和風控試算採用固定規則。本站設定各項指標的權重和門檻，再用歷史資料檢驗，結果見<a href="#check">這些判斷準不準</a>。</p>
  <div class="card scroll" style="margin-top:10px"><table class="wrap"><thead><tr><th>方法</th><th>出處</th><th>本站怎麼用</th></tr></thead><tbody>${METHODS.map(([a, b, h, d]) => `<tr><td>${esc(a)}</td><td>${h ? link(b, h) : esc(b)}</td><td>${esc(d)}</td></tr>`).join('')}</tbody></table></div>`)}
  ${P('law', `<h2 style="margin-top:14px">隱私</h2><div class="card"><ul class="brief">${GUEST ? `<li>你現在是訪客：沒有建立帳號，${SAMPLE ? '看到的是示意資料' : '看的是真實行情'}。你按過、記過的東西不會存，關掉這一頁就清掉。</li>` : LOCKED ? '<li>真實行情全部加密，因為來源不准公開。只有專用連結和加進來的 Gmail 打得開，其他人看到的是示意資料。</li>' : ''}<li>沒有廣告、沒有追蹤程式、不使用 Cookie。</li><li>自選、持股、資金、策略、提醒和畫線預設只存在你的瀏覽器。打開同步，或按「我是DD的好朋友」加進來的，才會存一份到雲端，只有那個 Gmail 讀得到。</li>${globalThis.claude?.use ? '<li>這是私人快照版：上面這些紀錄會存一份到你的 Claude 帳號，只有你自己看得到，隨時可以在<a href="#acct">帳號與同步</a>刪除。按「請 Claude 分析」時，才會把那一頁的資料交給 Claude。</li>' : '<li>用 Google 登入只會用到你的信箱和頭貼：信箱用來認出是哪一個帳號，頭貼顯示在選單和帳號頁，照片直接從 Google 讀。Google 會一起給姓名，網站不顯示；這三樣會留在DD的 Firebase 登入紀錄。不會讀你的信件、聯絡人、相簿或雲端硬碟，也拿不到你的 Google 密碼。沒有加進來的帳號，選了當訪客就刪掉登入紀錄，不留下信箱；註冊到一半關掉的，下次打開時刪。</li><li>每個 Gmail 各有一份自己的紀錄。打開「同步」，才會存一份到DD的 Firebase 資料庫，讓別的裝置看得到。隨時可以在<a href="#acct">帳號與同步</a>停止和刪除。</li>'}<li>打開個股的籌碼、基本面、新聞，或按「查近 5 天的新聞」時，瀏覽器會把股票代號送到 FinMind。可以在<a href="#set/data">設定</a>關掉。</li><li>自己開啟盤中看盤時，瀏覽器會用你的金鑰直接連到富果，對方會知道你在看哪些股票。登入時貼的金鑰，上鎖後存在DD的 Firebase，給你的每個 Gmail 共用，GitHub 檢查停損時也會用它；沒登入的只存在這個瀏覽器。不會放進備份。</li><li>自己開啟手機推播時，要盯的提醒和停損會存一份到雲端，讓 GitHub 每次更新時讀來比對；通知內容會經過 ntfy.sh 的伺服器。</li><li>點外部連結（證交所、Yahoo、Goodinfo 等）會離開本站，適用對方的隱私政策。</li></ul></div>
  <h2>免責聲明</h2><div class="card"><p>本站不是證券投資顧問，內容是依固定規則整理公開資料的結果，僅供個人研究，不構成買賣建議，也不保證獲利或避免虧損。資料可能延遲、缺漏或有誤，下單前請以證交所、櫃買中心和券商公布的為準。投資盈虧由你自己負責。</p></div>`)}`;
  tabs(box, start, k => history.replaceState(history.state, '', `#about${k === 'me' ? '' : '/' + k}`)); if ($('#ask', box)) $('#ask', box).onclick = () => copy(upkeepText(due.length ? due : K.rows.slice(0, 4), site(), twDay(), !!due.length), '已複製，請先確認內容再送出');
}
