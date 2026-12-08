# AI trading dashboard

美股及日股收市後的個人工作台，用於瀏覽掃描候選及日線圖表。落盤由使用者在券商平台操作。

參考 [jp-us stock screen](https://nick-l-wh.github.io/jp-us-screener/)。沿用現有 Python 掃描流程、CSV 輸入及六個掃描器（ADX、Pullback、Squeeze On、Turtle Soup Plus One、Weak ADX、Young Trend）。

## 工作台

| 區域 | 功能 |
|---|---|
| 左側圖表 | 日 K、成交量、5／10／20／50 EMA、Keltner 上下軌與中線（20 EMA）、ADX／±DI、週線 MACD 及來源提供的 Entry／Stop／Target 水平線。 |
| 右上 Watch List | 按美股／日股、掃描策略、框架 A／B 及計劃狀態篩選。顯示各市場最近成功更新的交易日及資料狀態。 |
| 右中 Criteria | 顯示原掃描命中、A／B 檢核、實測值、門檻及形態手冊。框架 A 檢查 SMM、TI65、+DI(14) 及週線 MACD，框架 B 檢查 Trap 與均值回歸。 |

匯入結果按命中策略標示框架。ADX、Pullback、Weak ADX、Young Trend 為 A（順勢），Turtle Soup Plus One 為 B（反轉）。Squeeze On 的框架欄留空。

### Criteria 檢核

框架 A 核對 SMM、+DI(14)、TI65 及週線 MACD（3／10／16，EMA 算法），並顯示回調、前日高位和缺口參考。框架 B 顯示高潮與 Trap 確認項目、Turtle Soup 的 20 日低位和 Day 1／Day 2 觸及情況，以及 20 EMA／Keltner 中線和 10 EMA 參考。兩個框架的形態及離場規則都可展開閱讀。日線只反映價位有否觸及，盤中先後及形態品質需看圖確認。

如有外部 SMM 數據，可在 ZIP 根目錄加 `smm.csv`，欄位為 `market,date,quarter_up_25,quarter_down_25,daily_up_4,ten_day_ratio,t2108,phase`。`phase` 可填 `normal`、`range`、`late_stage`，缺值填空。連日過熱以兩個交易日判定，熊市確認要五個交易日的資料。TI65 可讀取掃描清單的 `ti65_ratio`，或用至少 65 根日線計算 `SMA(7) ÷ SMA(65)`。

## 實作階段

1. 用美股和日股各一個已知交易日核對六個現有掃描器的命中結果。從 Python 輸出 `signals.json` 和各股的 `charts/{market}/{ticker}.json`，並以同一快照版本綁定訊號和圖表。
2. 新增 A／B 檢核及來源已有的交易計劃標記。
3. 接上 React 工作台及 TradingView Lightweight Charts。在 GitHub Pages 驗證候選篩選、條件檢核和圖表。
4. 按美日股交易日分開更新看板。歷史回測沿用同一套 Python 規則，記錄資料覆蓋與成交假設。

工作台是候選查看入口，圖表使用收市行情。

## 互動初稿

直接在瀏覽器開啟 `index.html` 或 `preview.html` 可試用單檔版本。開發時可在此資料夾執行 `python3 -m http.server 4173 --bind 127.0.0.1`，再查看 [本機看板](http://127.0.0.1:4173/)。

初稿包含六隻示範股、180 根合成日線、市場和策略篩選及 A／B 條件。初稿以 Canvas 繪圖。正式版本的 Python 訊號及評估規則、TradingView 圖表整合和 Pages 部署屬下一階段。

### 匯入掃描 ZIP

在看板上方選「匯入 ZIP／JSON」。ZIP 內有 `scan_results_YYYY-MM-DD.csv` 和對應 `prices/us/*.csv`、`prices/jp/*.csv`。JSON 使用 `ai-trading-dashboard/v1` 封裝，包含原公布命中、個股行情和市寬資料。資料在瀏覽器本機讀取。同一股票命中多個策略時，候選合併為一列並保留各命中策略。

「策略總覽」按市場顯示六個策略的命中數及去重候選數。點策略進入「掃描結果」，可搜尋代號或名稱，按原排序、技術排名或成交量排序。點代號開啟「個股圖表」。2026-12-07 單檔版包含已公布的 `c7250321e1ee1f10` 快照和該批候選的日線。

圖表從各個股 CSV 讀取原始 OHLCV，依掃描交易日截止，以所有可用歷史計算顯示用指標，預覽最多顯示最近 180 根日 K。Criteria 逐項顯示匯入的策略命中和框架。一般匯入在重新整理後需重新選檔。

執行 `node build-preview.mjs` 可重建通用單檔預覽。若需要附帶一份 ZIP 的離線版本，可執行 `node build-preview.mjs <ZIP 路徑> <獨立本機 HTML 路徑>`，將生成的 HTML 保存在專案資料夾外。
