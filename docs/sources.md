# 哪些免費資料可帶進 DDstock

查核日為台灣時間 2026-12-27，基準為 1.7.0。**先把已經使用的資料補上來源、資料日和最後成功檢查時間。** 下面分開看資料集授權、取得方式與可見範圍。家人指受邀登入者。公開僅說明來源授權，即使來源允許，專案仍維持訪客只看示意資料。

## 台灣的七個來源

逐列點開政府資料開放平臺的授權欄，均標示免費、政府資料開放授權條款第 1 版。每列的「可以」均限該列**明列的開放資料集**及符合條款的衍生物，須依文末 A 顯名。不能延伸到同機構其他網頁、新聞全文、行情串流或其他供應商的歷史庫。API 名稱查自公開規格，沒有擷取即時報價、測配額或申請金鑰。

| 官方資料與入口 | 內容與更新 | 歷史可得性 | 金鑰及次數 | 家人／公開與條款 |
|---|---|---|---|---|
| [證交所 OpenAPI 規格](https://openapi.twse.com.tw/v1/swagger.json) · [11549](https://data.gov.tw/dataset/11549) | `/exchangeReport/STOCK_DAY_ALL` 日開高低收、股數、金額、筆數。每日 | 日檔，不當作完整還原日 K 歷史。歷史長度沒有查到 | 規格未列此操作需金鑰。固定上限沒有查到 | 可以／可以。[A](https://data.gov.tw/license) |
| [櫃買 OpenAPI 規格](https://www.tpex.org.tw/openapi/swagger.json) · [11370](https://data.gov.tw/dataset/11370) | `/tpex_mainboard_daily_close_quotes` 上櫃收盤成交資訊。每日 | 日檔。歷史長度沒有查到，另留每日快照 | 規格未列此操作需金鑰。固定上限沒有查到 | 可以／可以。[A](https://data.gov.tw/license)，另見 B 的下載限制 |
| [集保結算所](https://www.tdcc.com.tw/portal/zh/smWeb/qryStock) · [11452](https://data.gov.tw/dataset/11452) | 分級人數、股數、比例。官網以每週最後營業日編製，資料目錄標每月。用檔內日期判斷，勿承諾每週一定拿到新檔 | 查詢頁明載歷史檔建於民國 97 年 7 月、保存一年。CSV 可取期間沒有查到 | 開放 CSV 列直接下載，未見金鑰。次數沒有查到 | 可以／可以。[A](https://data.gov.tw/license)，限開放檔。持股級距不能辨認買方 |
| [期交所 OpenAPI 規格](https://openapi.taifex.com.tw/swagger.json) · [11594](https://data.gov.tw/dataset/11594) | 三大法人區分期貨與選擇權，成交及部位，依日期，每日 | 規格另有依週別統計，起始日沒有查到。這份彙總不能代替特定契約部位 | 規格未列此操作需金鑰。上限沒有查到。使用主機名稱 | 可以／可以。[A](https://data.gov.tw/license)。一般查詢頁本次回 403，依開放資料集及規格核對 |
| [公開資訊觀測站公司申報](https://data.gov.tw/dataset/56510) · [櫃買規格](https://www.tpex.org.tw/openapi/swagger.json) | `/mopsfin_t187ap05_O` 上櫃公司月營收。每月，實際公開日另記。[上市](https://data.gov.tw/dataset/31613)與[上櫃](https://data.gov.tw/dataset/44112)經營權異動另有日檔 | 有當月和比較欄位，完整修訂歷史沒有查到。資料期、發布、取得三個日期分開留 | 規格未列此操作需金鑰。次數沒有查到 | 可以／可以。[A](https://data.gov.tw/license)，限這些資料集，不推定公司簡報和圖片可重發 |
| [中央銀行 6024](https://data.gov.tw/dataset/6024) | 貨幣總計數，日平均數及月底數，每月 | 月資料自 1987 年 5 月起，另有年度資料。原始發布版本範圍沒有查到 | 公開 CSV 未見金鑰，上限沒有查到 | 可以／可以。[A](https://data.gov.tw/license) |
| [主計總處 6799](https://data.gov.tw/dataset/6799) | 國民所得統計常用資料，GDP、經濟成長率等，每季 | XML 有期別欄，最早期別和修訂歷程沒有查到 | 公開 XML 未見金鑰，上限沒有查到 | 可以／可以。[A](https://data.gov.tw/license) |

### A　每列共同適用的原文

[政府資料開放授權條款第 1 版，第二、三條](https://data.gov.tw/license)

> 各機關所提供之開放資料，授權使用者不限目的、時間及地域、非專屬、不可撤回、免授權金進行利用，利用之方式包括重製、散布、公開傳輸、公開播送、公開口述、公開上映、公開演出、編輯、改作，包括但不限於開發各種產品或服務型態之衍生物。

> 使用者利用依本條款提供之開放資料，及後續之衍生物，應以符合附件所示「顯名聲明」要求之方式，明確標示原資料提供機關之相關聲明；未盡顯名標示義務者，視為自始未取得開放資料之授權。

在資料卡及下載檔列出原提供機關、資料集名與版本、資料日期、原始連結、條款連結和自行加工方式，依附件填顯名聲明。混合多來源時分開標示。

### B　取得方式也有限制

[櫃買中心免責聲明，第五項](https://www.tpex.org.tw/zh-tw/gtsm_disclaimer.html)

> 非依櫃檯買賣中心同意之方式或經櫃檯買賣中心所同意者，禁止透過包括但不限於自動化裝置、指令碼、自動程式、蜘蛛程式、爬蟲程式或擷取程式等方式下載本網站之軟體或資料。

使用明示提供的開放介面。沒有查到數字上限時，按更新頻率共用一份快取，遇限流停止。來源中斷保留舊日期，禁止把舊收盤標成今天。

## 海外兩個來源

### 8　美國證管會 SEC EDGAR

- [官方 API 說明](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)列出公司申報歷史、XBRL 公司財務事實、申報更新與每夜批次。公司間可用期數不一。免金鑰。data.sec.gov 不支援 CORS，宜在既有資料流程取回靜態摘要，送出可識別的 User-Agent。
- [使用及重用常見問題](https://www.sec.gov/about/webmaster-frequently-asked-questions)明示上限與範圍。家人與公開均可重用下句所列內容，不擴及示意圖片、個資或第三方報價。快取後提供申報日、原文與必要數字，排除個資。

> All Government-created content on sec.gov and EDGAR public filing content are free to access and reuse.

> Note that our current maximum access rate is 10 requests per second.

### 9　聖路易聯邦準備銀行 FRED／ALFRED

- [歷次公布日期](https://fred.stlouisfed.org/docs/api/fred/series_vintagedates.html)列新數值與修訂發生日期。要取得當時的值仍需取相應版本的觀測。依數列可能日、月或季更，最早版本各異。API 需金鑰，固定上限沒有查到，不把金鑰放到前端。
- 家人及公開均需逐一確認原始數列的再利用條件，權利不清先僅放官方連結。使用 API 須遵守[使用條款](https://fred.stlouisfed.org/docs/api/terms_of_use.html)及顯著聲明要求。

> Data series available through the FRED® API, may be owned by third parties and subject to copyright restrictions.

> Place the following notice prominently on your application: "This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis."

## 先做這五件

1. **上市、上櫃收盤互核**。既有日資料加上日期、股數單位、來源別與覆蓋率檢查。找不到當日成交資料時顯示缺值，避免把延用報價當新價。
2. **公司異動後重查簡介**。用經營權和重大業務變化觸發待查標記。只標示有事件，先不要自動改產業和貼負面標籤。
3. **集保資料顯示本期、前期及缺週**。相同資料日不重複累加，跨兩週的比較要說清楚實際間隔。
4. **期貨與選擇權按商品範圍核對**。現有外資期貨旁註契約範圍與資料日。全市場總額只檢查全市場，不和單一商品硬對。
5. **美股原始申報卡**。先做幾檔自選的最新申報和原文，再逐項納入營收及現金流。期間、單位、幣別或修訂版不一致就不比較。

總經資料放下一階段。先保存各次公布版本，回測不能在舊日期用到事後修訂值。以上為文件與規格查核，未驗證每個下載端在實際部署環境都能連通，沒有購買、接入行情或變更使用者權限。
