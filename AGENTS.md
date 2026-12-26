# DDstock

給 AI 的說明都在 [CLAUDE.md](CLAUDE.md)。動手之前先讀完它，再照裡面的順序讀其他文件。

## 給 Codex（GPT）

這個專案由兩個 AI 分工。**你的工作單在 [GPT分工.md](GPT分工.md)**：使用者會說「做 G1」這樣的編號，只做那一項。Claude 負責檢查、合併和發布。

和 CLAUDE.md 不同的地方，以這裡為準：

- **分支**：從最新的 `main` 開 `codex/編號-簡短英文`，例如 `codex/g1-flow`。不要推到 `main`，也不要動 `claude/` 開頭的分支。
- **PR**：使用者要你照工作單做，就是同意你開 PR。一項工作一個 PR，目標是 `main`，**不要合併**。內容照 `.github/pull_request_template.md`。
- **不要改這些，由 Claude 合併時處理**：版本號（`package.json` 的 `version`、`web/util.js` 的 `VERSION`、`web/sw.js` 的 `dd-app-`）、`web/know/ver.json`、`所有歷史紀錄修改.md`。兩邊都改一定會衝突。新增檔案時，`交接流程和維護.md` 第 18 節的檔案地圖要自己補，不然測試不會過。
- **只改工作單列出的檔案。** 發現別的問題，寫在 PR 的「發現的問題」，附上重現的方法，不要順手改。
- **資料**：用 `npm run demo` 的示意資料。不要呼叫 FinMind：免費次數是和正式網站分開算的另一個網路位址，拿來多抓等於繞過上限。工作單有寫的，才可以連官方 OpenAPI 或 Yahoo。
- **密碼和金鑰**：你不需要任何一個。不要請使用者提供，也不要寫進檔案或 PR。
- **做不到就說做不到。** 測試沒跑、瀏覽器裝不起來、來源查不到，照實寫在「沒有驗證的」。不要用「應該可以」帶過，也不要為了通過去改測試或放寬檢查。

交出去之前要全部通過，結果貼在 PR：

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run demo && npm run ui
```

沒有 Playwright 的話先裝，這兩個不會改到 `package.json`：

```bash
npm install --no-save playwright@1.63.0
```

```bash
npx playwright install --with-deps chromium
```

## Code Review Rules

檢查 PR 時，只指出會造成下面這些結果的問題，並說明什麼情況會發生：

- 金額、手續費、稅、股數、除權息或分割換算算錯。
- 缺資料時顯示了數字，或把猜的當成真的；資料日不是今天卻寫「今天」。
- 外面來的文字（新聞、公司名稱、使用者輸入、匯入的檔案）沒有用 `esc()` 就放進畫面。
- 信箱、持股、盈虧、密碼、金鑰、私人快照的網址進了檔案、執行紀錄或沒加密的輸出。
- 沒有設定 `SITE_PASSWORD` 也會發布，或資料沒加密就發布。
- 連到 `www.twse.com.tw`、`mis.twse.com.tw`，或繞過 FinMind 的次數上限。
- 使用者存的紀錄會遺失、被蓋掉，或備份、同步時漏掉。
- 加了第三方套件、框架或建置步驟；`web/core/` 用了 `document` 或 `localStorage`。
- 跳過、刪掉或放寬測試和 `scripts/verify-data.mjs` 的檢查。
- 文字保證賺錢、預測漲跌，或停損不是寫「碰到就賣」。

一行很長是這個專案的寫法，不用提。格式和沒用到的變數交給 `npm run lint`。
