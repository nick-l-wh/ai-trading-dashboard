# AI trading dashboard

美股及日股收市後的個人交易工作台，用於選股、看圖、評估交易計劃及試算單筆股數。落盤由使用者在券商平台操作。

參考 [jp-us stock screen](https://nick-l-wh.github.io/jp-us-screener/)。沿用現有 Python 掃描流程、CSV 輸入及六個掃描器（ADX、Pullback、Squeeze On、Turtle Soup Plus One、Weak ADX、Young Trend）。

## 工作台

| 區域 | 功能 |
|---|---|
| 左側圖表 | 日 K、成交量、EMA10／20／50、Keltner、ADX／±DI、週線 MACD 及 Entry／Stop／Target 水平線。 |
| 右上 Watch List | 按美股／日股、掃描策略、框架 A／B 及計劃狀態篩選。顯示各市場最近成功更新的交易日及資料狀態。 |
| 右中 Criteria | 顯示順勢／反轉條件、實測值、門檻及結果，包括 WRR、TI65、+DI(14) 和週線 MACD 慢線方向。 |
| 右下 Action | 顯示計劃有效期及入場價帶。輸入券商報價後，重新評估計劃狀態和 R:R，並按總資金及單筆風險率 0.25%–1% 試算股數。 |

## 實作階段

1. 用美股和日股各一個已知交易日核對六個現有掃描器的命中結果。從 Python 輸出 `signals.json` 和各股的 `charts/{market}/{ticker}.json`，並以同一快照版本綁定訊號和圖表。
2. 新增 A／B 檢核和交易計劃評估。以交易所實際交易日判定有效期，測試等待觸發、跳空後 R:R 不足和計劃過期。
3. 接上 React 工作台及 TradingView Lightweight Charts。在 GitHub Pages 驗證候選篩選、圖表、手動報價評估和單筆倉位試算。
4. 按美日股交易日分開更新看板。歷史回測沿用同一套 Python 規則，記錄資料覆蓋與成交假設。

工作台是唯一的候選查看入口。首版以收市行情及手動輸入的券商報價支援決策，只計算單筆交易風險。
