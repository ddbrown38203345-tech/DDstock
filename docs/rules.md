# 台股費用與交易規定核對表

原表查核日為台灣時間 2026-12-27，對照 DDstock 1.7.0。第十輪另核對 1.8.0 的[存託憑證與複委託](#存託憑證和複委託的零頭)及[家庭使用授權](sources.md#上鎖後只給家人看)。表內金額用新台幣，交易時間用台灣時間。再查日是維護建議，主管機關或交易所提早公告異動就提早查。個別商品、券商費用和處置措施仍要看適用的公告或契約。

**跨年先看債券 ETF。** 全國法規資料庫這次讀到的版本整編至 2026-12-18。財政部 12 月 22 日說明修正案已三讀，原條文和三讀內容分開列。**2027-07-05 再看上市股票的升降單位和零股撮合間隔**，交易所已列出新條文和實施日。

程式位置從專案根目錄起算。以下把 `web/core/` 簡寫成 `core/`、`web/views/` 簡寫成 `views/`、`web/know/` 簡寫成 `know/`。題號按 `quiz.json` 的 `rows` 從 1 起算。

## 手續費、證交稅和股利

| 規定 | 官方數字及適用條件 | App 現況與位置 | 官方來源 | 查核日 | 再查日 |
|---|---|---|---|---|---|
| 手續費上限 | 上市證券由券商自訂費率。超過成交額 **0.1425%**，原則上須在委託前通知並留紀錄。這是通知門檻，該條未訂統一上限。 | `core/ledger.js:6,15–17` 預設 0.1425%。`views/log.js:13–15` 可設 0.01 至 1 倍，無法自動套用更高費率。單筆可在 `views/forms.js:30–48` 修改。 | [營業細則第 94 條][tw] | 2026-12-27 | 2027-06-30 |
| 最低手續費 | 券商可另訂每筆最低費和折讓，條文未指定一律 20 元。 | `core/ledger.js:6,17` 預設每筆最低 20 元，`views/log.js:13` 可填 0 至 100 元。`core/risk.js:12–18` 股數試算、`core/perf.js:10–24` 及 `core/paper.js:20–55` 的 0050 基準只按比例計費。 | [營業細則第 94 條][tw] | 2026-12-27 | 2027-06-30 或換券商時 |
| 股票一般賣出 | 向賣方按成交額課 **0.3%**。 | `core/ledger.js:10–17`、`core/risk.js:4`、`know/terms.json`「交易成本」一致。`core/strategy.js:6–8`、`views/learn.js:38` 預設買入 0.1425%、賣出含稅 0.4425%。`core/quiz.js:11` 用兩邊費率加稅率估交易成本。 | [證交稅條例第 2 條][tax]、[財政部 6206][stock] | 2026-12-27 | 2027-06-30 |
| 現股當沖減半 | 至 **2027-12-31**，同一券商、帳戶、營業日，符合當沖規定的上市櫃股票，現款買進與現券賣出相抵的數量按 **0.15%**，超出的賣股仍為 0.3%。ETF、零股、鉅額買賣及處置或變更交易方法股票不適用此優惠。 | `know/quiz.json` 第 48 題算對。`core/ledger.js:11,15–17` 只看單筆股票種類，對符合資格的相抵部分仍估 0.3%。 | [證交稅條例第 2-2 條][tax]、[當日沖銷交易作業辦法第 1 條][day] | 2026-12-27 | 2027-12-01，屆期前再查 |
| 一般 ETF 賣出 | 受益憑證按 **0.1%**，另有停徵規定的除外。 | `core/ledger.js:11`、`core/perf.js:5`、`core/paper.js:10` 按 0.1%。`core/strategy.js:8` ETF 賣出含手續費為 0.2425%。`views/risk.js:49` 的回放走 `core/risk.js:50`，固定套 0.3% 股票稅。 | [財政部 6208][etf]、[證交稅條例第 2 條][tax] | 2026-12-27 | 2027-06-30 |
| 被動式債券 ETF | 查得的第 2-1 條對符合標的限制的上市櫃債券指數 ETF 自 **2017-01-01 至 2026-12-31** 停徵，排除槓桿和反向型。財政部公布的三讀內容延長至 **2036-12-31**，須核對公布條文。 | `core/ledger.js:11` 對 00 開頭、B 結尾一律算 0，沒有起訖日。`views/log.js:13` 泛稱債券 ETF 免稅。`views/etf.js:52` 傳給 `core/etf.js:41–46` 的稅率對所有 00 開頭商品都是 0.1%，停徵期間仍扣。 | [證交稅條例第 2-1 條][tax]、[財政部 12 月 22 日三讀說明][bill] | 2026-12-27 | 2026-12-31、2027-01-01 並追蹤公布 |
| 主動式債券 ETF | 2026 年仍按一般受益憑證課稅。三讀內容自 **2027-01-01 至 2036-12-31** 納入停徵，須核對公布條文。 | `core/ledger.js:11` 的 D 結尾從 2027 年起算 0，無截止日。`value` 第 50 行傳入 `9999`，使 2026 年估值提早免稅。`views/risk.js:30`、`views/paper.js:60,72` 查稅率沒帶日期，會一直以 0.1% 試算。 | [財政部 6208][etf]、[財政部三讀說明][bill]、[條例原文][tax] | 2026-12-27 | 2026-12-31、2027-01-01 並追蹤公布 |
| 股利補充保費 | 一般非雇主或自營業主的被保險人，單次股利所得達 **20,000 元**即按全額 **2.11%** 計算，單次計費上限 **1,000 萬元**。雇主、自營業主要先扣已計入投保金額的部分，特定身分另有免扣規定。 | `core/perf.js:35–39`、`views/perf.js:28–29` 門檻與費率相符，但以整筆配息估算，缺上限、身分與所得組成判斷。另扣 10 元是 App 假設的匯費。 | [健保署補充保險費計算公式及附註][nhi] | 2026-12-27 | 2027-01-01 |

## 存託憑證和複委託的零頭

本節各頁均查於 **2026-12-27（台灣時間）**。稅率和股數分開看。

### 賣出 9105 應扣多少稅

[財政部稅務入口網 6210](https://www.etax.nat.gov.tw/etwmain/tax-info/understanding/tax-q-and-a/national/securities-transaction-tax/filing/LeJ1WWV) 原文「轉讓臺灣存託憑證的證券交易稅稅率是千分之1。」依據是財政部 81.11.19 台財稅第 811672688 號函。頁面標示更新日期民國 107 年 6 月 25 日。

賣出 9105 共 1,000 股，每股 10 元，成交 10,000 元，證交稅為 **10 元**。同額普通股票一般賣出是 30 元。買進不扣這筆稅。這裡沒有計入手續費。手動輸入的稅額仍以原紀錄為準。

`web/core/ledger.js` 的 `taxRate` 以百分比回傳，按本專案的台股代號慣例將 91 開頭的 4 到 6 位數字代號辨識為臺灣存託憑證，回傳 0.1。財政部這一則說明的是商品稅率。代號只是程式的辨識方式，新增商品仍應確認商品類別。這次沒有擴充報價清單。`tests/money.test.mjs` 另用已知的存託憑證代號、整數金額分別算買賣費用。

本次也比對 [上市融資融券表 11680](https://data.gov.tw/dataset/11680) 的股票代號和名稱。當次表中 91 開頭的 7 個代號均標示 DR，包含 9103、910322、9105、910861、911868、912000、9136。此表只用來交叉核對代號，不能取代稅法或當成完整歷史名冊。

### 美股反分割後不足一股怎麼辦

**不能一概判成折現或保留。** 台灣券商分別說明了反分割作業日、買入及保管碎股，但以下資料沒有給出同一條反分割尾數處理規則。

| 查閱的券商與原文 | 可以確定的範圍 |
|---|---|
| [元大證券，美股交易說明第 7 頁](https://www.yuanta.com.tw/eyuanta/webfile/resourcesFile/3c103956-6ef4-49e2-b2b6-6ef507420344.pdf) 表列「股票代號變更、股票反分割(股數變少)」，對應「T日(生效日)執行作業，客戶T日可買賣」。 | 確認處理日，沒有寫不足一股的部分怎麼入帳。 |
| [國泰證券，定期定額](https://istockapp.cathaysec.com.tw/Marketing/DCA/)「美股定期定額可以買進碎股，股數最小單位為0.00001股，我們會盡可能在您的申購金額內買到最多的股數。」[美股交易說明](https://www.cathaysec.com.tw/CathaysecUS/us_transaction_info.aspx)另列「保管機構為 VIEWTRADE（含零碎股）」。 | 購買及保管可以有小數股，未找到反分割新產生零頭的處理方式。 |
| [富邦證券，美股定期定額](https://www.fbs.com.tw/OverseasStocks/US_StocksRegularQuota)「美股定期定額為券商透過「碎股」的方式，定期幫客戶買進固定金額的股票或ETF標的。」 | 未找到反分割後一律折現或保留的規定。另查[玉山海外常見問題](https://www.esunsec.com.tw/faq/all-faq?tab=oversea)與[凱基複委託](https://www.kgi.com.tw/zh-tw/product-overview/stock-trading/foreign-stock)，可讀內容也未查到。 |

美國直接開戶的說明可以用來理解差異，不能直接套到台灣複委託。[Fidelity](https://www.fidelity.com/trading/fractional-shares) 提到反分割後寫道 “Different treatment may apply to any fractional share amounts that cannot be split.” 無法再細分的股數可能有不同處理。[Schwab](https://www.schwab.com/fractional-shares) 在股票分割問答寫 “The value of any additional fractional shares resulting from the split will be paid to you in cash.” 這句限於該券商說明的股票分割情境，未明列所有反分割都折現。

例如 10 股併為 1 股，原有 15 股按比例算是 1.5 股。現有帳本對原本整股的部位取 1 股，未自動記入其餘 0.5 股的現金，原先已有小數股時則保留小數。這是估算方式，本輪不改。實際股數與代付現金請查公司行動通知及對帳單。可直接問券商「這次反分割，整股複委託與定期定額原有碎股是否分開計算？新產生不足一股的部分是保留、進位還是折現？若折現，請提供計價方式、費用與入帳日。」

## 價格與交易時間

| 規定 | 官方數字及適用條件 | App 現況與位置 | 官方來源 | 查核日 | 再查日 |
|---|---|---|---|---|---|
| 股票升降單位 | 以股價區間下限 **0、10、50、100、500、1,000 元** 分段，每檔依序跳 **0.01、0.05、0.1、0.5、1、5 元**。上市股票自 2027-07-05 起，500 元以上都跳 1 元。 | `core/risk.js:5–7`、`views/risk.js:41` 符合現行級距。千元以上固定跳 5 元，沒有切換日期。 | [現行第 62 條][ticks]、[修正條文及實施日][tw]、[櫃買中心級距表][tpe] | 2026-12-27 | 2027-07-01，7 月 5 日再驗 |
| ETF 升降單位 | 指數股票型及主動式 ETF 每單位未滿 50 元跳 **0.01 元**，50 元起跳 **0.05 元**。 | `core/risk.js:6–7` 的 ETF 分支相符，`views/risk.js:41` 以代號 00 開頭判斷。 | [受益憑證買賣辦法第 7 條][fund]、[櫃買中心級距表][tpe] | 2026-12-27 | 2027-07-01 |
| 股票漲跌幅 | 一般為當日開盤競價基準上下 **10%**，受升降單位約束。除權息須調整基準。初次上市普通股首 **5 個交易日**無一般限制，最低 0.01 元，上櫃轉上市不適用。上櫃也有首五日及轉板例外。 | `core/terms.js:4` 為簡述，`know/terms.json`「新上市股票沒有漲跌幅」、`know/quiz.json` 第 41、50、57 題列例外。`core/strategy.js:131–142`、`core/paper.js:16`、`core/risk.js:38`、`lib/lab.mjs:36` 以約 **9.5%** 判斷交易限制，與正式限價有差。 | [營業細則第 63、67、58-8 條][tw]、[櫃買中心升降幅度][tpe] | 2026-12-27 | 2027-07-01 |
| ETF 漲跌幅 | 一般國內成分 ETF 為 **10%**。純國內成分槓桿反向 ETF 按 10% 乘倍數絕對值。國外成分、境外及追蹤國外期貨指數等指定類型無升降幅度限制。 | `core/strategy.js:7–8,131–142` 的 ETF 亦用預設 9.5%。`core/paper.js:16` 以單一價格和昨收比判斷鎖死，未分上述類型。`core/live.js:28` 即時價採來源旗標。 | [受益憑證買賣辦法第 8 條][fund]、[櫃買中心升降幅度][tpe] | 2026-12-27 | 2027-06-30 |
| 普通交易與試撮 | **08:30** 起申報及試撮，**09:00–13:30** 交易，**13:25** 轉收盤集合競價。適用暫緩者可延至 09:02 開盤或 13:33 收盤。市價當日有效單的未成交部分進入集合競價會撤銷。 | `core/dates.js:20`、`web/charts.js:97`、`know/quiz.json` 第 52、53 題使用一般時段。`core/live.js:14–16` 開盤狀態到 **13:35 前**，`views/live.js:28,35` 沿用。`core/terms.js:4` 把持續揭露的試撮寫成「一次」。 | [營業細則第 3、58、58-3、58-8 條][tw]、[櫃買中心開收盤措施][opening]、[交易系統][tpe] | 2026-12-27 | 2027-01-01 |
| 瞬間價格穩定 | 逐筆交易期間，適用的限價當日有效申報試算成交價超逾參考價 **±3.5%**，啟動延緩撮合 **2 分鐘**。其他委託類型可能取消，另有初次上市無漲跌幅期間等例外。 | `know/terms.json`「熔斷機制」列出 3.5% 和 2 分鐘，屬條件摘要。 | [營業細則第 58-3 條][tw]、[櫃買中心逐筆交易][continuous] | 2026-12-27 | 2027-06-30 |
| 整股、盤中及盤後零股 | 一般股票一張 **1,000 股**，零股 1 至 999 股。盤中零股 08:30–13:30 申報，09:00 起通常每 **5 秒**撮合。盤後零股 13:40–14:30 另行申報，只撮合一次。上市盤中零股自 **2027-07-05** 改每 **1 秒**。 | `core/terms.js:4`、`core/risk.js:18`、`know/terms.json`「盤中零股」、`know/quiz.json` 第 45 題符合目前一般規則，名詞卡須留意新制。 | [營業細則第 60 條][tw]、[零股辦法現行第 2、3、8 條][odd]、[修正及實施日][oddnext]、[櫃買中心零股][tpeodd] | 2026-12-27 | 2027-07-01，7 月 5 日再驗 |
| 盤後定價及交割 | 盤後定價 **14:00–14:30** 申報，14:30 按當日收盤價撮合。普通交割在成交日後第 **2 個營業日**辦理。 | `know/terms.json`「盤後定價交易」、`know/quiz.json` 第 46 題相符。 | [盤後定價交易買賣辦法第 3、5 條][after]、[營業細則第 57 條][tw] | 2026-12-27 | 2027-06-30 |

## 注意、處置與融資

| 規定 | 官方數字及適用條件 | App 現況與位置 | 官方來源 | 查核日 | 再查日 |
|---|---|---|---|---|---|
| 注意股 | 收盤後依漲跌、成交量、週轉率等多種條件公告。例如第 1 款一般檢查近 **6 個營業日**累積收盤價漲跌超過 **35%**，且與全體及同類平均差幅都達 **30 個百分點**，另有排除條件。注意公告本身不改撮合。 | `lib/providers.mjs:235–251` 讀公告名單，`core/stock.js:72–74`、`core/terms.js:5`、`know/quiz.json` 第 54 題顯示提醒。程式未自行計算公告門檻。 | [注意處置要點第 4 條][watch]、[詳細數據第 2 條][detail]、[櫃買中心 12 月修正重點第 4 頁][dec] | 2026-12-27 | 2027-03-31，個股逐日看公告 |
| 何時可能處置 | 第 1 款連續 **3 日**，或第 1 至 8 款連續 **5 日**、最近 **10 日有 6 日**、最近 **30 日有 12 日**，以營業日計。另有不列入計次的情形，經決議可暫停發布、終止或調整措施。 | `lib/providers.mjs:242,249–251` 讀接近處置名單。`core/stock.js:73`「再符合一次異常標準就會被處置」少了次一營業日、適用款次與例外。 | [注意處置要點第 6 條][watch]、[櫃買中心說明][warning]、[12 月修正重點第 6 頁][dec] | 2026-12-27 | 2027-03-31，個股逐日看公告 |
| 處置期間、撮合與預收 | 一般自次一營業日起 **5 個營業日**、普通交易約每 **2 分鐘**撮合。指定連續達標且計算期間有第 13 款當沖異常者延為 **7 日**。近 30 個營業日首次處置，單筆達 **10** 或累計達 **30** 交易單位須預收當日已委託款券，達標後續單亦預收。再次處置原則上每筆預收，特殊交易方式與排除條件另見公告。 | `core/terms.js:5` 的 5 日、2 分鐘及 `know/quiz.json` 第 55 題的 10／30 相符。`core/stock.js:72` 與名詞簡述把撮合寫成成交，`know/terms.json`「處置股」已提醒可能無人成交。 | [注意處置要點第 6、7 條][watch]、[櫃買中心 8 月修正重點第 2 頁][aug]、[個別處置公告][dispose] | 2026-12-27 | 2027-03-31，個股逐日看公告 |
| 融資融券整戶擔保維持率 | 第 54 條保留 **130%** 並授權公告調整。依臺證交字第 1150207048 號，自 **2026-11-24** 改為 **120%**。收盤後整戶低於門檻，對個別也不足者通知補繳，通知送達日起 **2 個營業日**內補差額。逾期仍不足，原則上自次一營業日起處分。 | `know/terms.json`「信用交易」「融資維持率」「追繳保證金」「斷頭」符合調整公告。金管會另訂最高融資比率 60%、最低融券保證金成數 150%，用途不同。 | [操作辦法第 53–55 條][margin]、[120% 調整公告][call]、[金管證券字第 1150385693 號][fsc] | 2026-12-27 | 2027-01-01 或調整公告當日 |

[tw]: https://twse-regulation.twse.com.tw/TW/law/DAT0201.aspx?FLCODE=FL007304
[tax]: https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=G0340078
[stock]: https://www.etax.nat.gov.tw/etwmain/tax-info/understanding/tax-q-and-a/national/securities-transaction-tax/filing/mM8n39b
[day]: https://twse-regulation.twse.com.tw/TW/law/DAT0201.aspx?FLCODE=FL071871
[etf]: https://www.etax.nat.gov.tw/etwmain/tax-info/understanding/tax-q-and-a/national/securities-transaction-tax/filing/KJZD0QV
[bill]: https://www.mof.gov.tw/singlehtml/384fb3077bb349ea973e7fc6f13b6974?cntId=1f51a60c163e4da1962593911ad4405e
[nhi]: https://www.nhi.gov.tw/ch/cp-4516-74b0f-2613-1.html
[ticks]: https://twse-regulation.twse.com.tw/TW/law/DAT06.aspx?FLCODE=FL007304&FLDATE=20261117&LSER=001
[tpe]: https://www.tpex.org.tw/zh-tw/mainboard/trading/rules/system.html
[fund]: https://twse-regulation.twse.com.tw/TW/law/DAT0201.aspx?FLCODE=FL007114
[opening]: https://www.tpex.org.tw/zh-tw/mainboard/trading/rules/opening-closing.html
[continuous]: https://www.tpex.org.tw/zh-tw/mainboard/trading/rules/continuous.html
[odd]: https://twse-regulation.twse.com.tw/TW/law/DAT06.aspx?FLCODE=FL007115&FLDATE=20260820&LSER=001
[oddnext]: https://twse-regulation.twse.com.tw/TW/law/DAT0201.aspx?FLCODE=FL007115
[tpeodd]: https://www.tpex.org.tw/zh-tw/mainboard/trading/rules/odd-lot.html
[after]: https://twse-regulation.twse.com.tw/TW/law/DAT0201.aspx?FLCODE=FL007093
[watch]: https://twse-regulation.twse.com.tw/TW/law/DAT0201.aspx?FLCODE=FL007225
[detail]: https://twse-regulation.twse.com.tw/TW/law/DAT0201.aspx?FLCODE=FL007226
[dec]: https://www.tpex.org.tw/storage/about_otc_news/2026/12/%E5%85%AC%E5%B8%83%E6%B3%A8%E6%84%8F%E8%99%95%E7%BD%AE%E6%96%B0%E8%A6%8F%E5%AE%9A%E4%BF%AE%E6%AD%A3%E9%87%8D%E9%BB%9E.pdf?t=20261217
[warning]: https://www.tpex.org.tw/zh-tw/announcement/mainboard/warning.html
[aug]: https://www.tpex.org.tw/storage/about_otc_news/2026/08/%E5%85%AC%E5%B8%83%E6%B3%A8%E6%84%8F%E8%99%95%E7%BD%AE%E6%96%B0%E8%A6%8F%E5%AE%9A%E4%BF%AE%E6%AD%A3%E9%87%8D%E9%BB%9E.pdf?t=20260803
[dispose]: https://www.tpex.org.tw/zh-tw/announcement/mainboard/disposal.html
[margin]: https://twse-regulation.twse.com.tw/TW/law/DAT0201.aspx?FLCODE=FL007121
[call]: https://twse-regulation.twse.com.tw/TW/int/DAT01.aspx?FLCODE=FE402064
[fsc]: https://twse-regulation.twse.com.tw/TW/int/DAT01.aspx?FLCODE=FE401939
