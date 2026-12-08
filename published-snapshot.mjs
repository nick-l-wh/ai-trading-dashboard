import { addIndicators } from './indicators.mjs';
import { scanFrame } from './scan-import.mjs';

export function loadPublishedSnapshot(data) {
  if (data?.schema !== 'ai-trading-dashboard/v1' || !data.id || !data.market || !data.scan || !Array.isArray(data.signals) || !data.charts) {
    throw new Error('JSON 須為看板用的已公布掃描快照，並附有個股日線。');
  }
  const dates = Object.fromEntries(Object.entries(data.market).map(([market, entry]) => [market, entry.date]));
  const breadth = { US: {}, JP: {} };
  const stocks = data.signals.map((item) => {
    const { market, ticker, date } = item;
    if (!['US', 'JP'].includes(market) || typeof ticker !== 'string' || dates[market] !== date || !Array.isArray(item.scans)) throw new Error('快照的股票或交易日有誤。');
    const chart = data.charts[`${market}-${ticker}`];
    if (!chart?.bars || !Array.isArray(chart.bars) || chart.bars.length < 2 || chart.bars.at(-1)[0] !== date) throw new Error(`快照缺少 ${ticker} 的完整當日日線。`);
    const bars = chart.bars.map(([date, open, high, low, close, volume], index) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (index && date <= chart.bars[index - 1][0])
        || ![open, high, low, close, volume].every(Number.isFinite) || low <= 0 || volume < 0
        || high < Math.max(open, close) || low > Math.min(open, close)) throw new Error(`${ticker} 有無效日線。`);
      return { date, open, high, low, close, volume };
    });
    Object.assign(breadth[market], chart.breadth);
    let direction;
    const hits = item.scans.map((id) => {
      const scan = data.scan[id];
      const row = scan?.markets?.[market]?.rows?.find((r) => r.symbol === ticker);
      if (!row) throw new Error(`${ticker} 缺少已公布的策略命中。`);
      if (Number.isFinite(row.plus) && Number.isFinite(row.minus)) direction ??= { plus: row.plus, minus: row.minus };
      const name = scan.name.replace(/\s+-\s+buy$/i, '');
      return { scan: name, scanId: id, frame: scanFrame(name), rank: row.rank, status: row.status, clauses: row.clauses };
    });
    return {
      symbol: ticker, name: item.name, market, date, priceDate: date, close: bars.at(-1).close, previous: bars.at(-2).close,
      volume: bars.at(-1).volume, history: addIndicators(bars).slice(-180), exchange: market, currency: market === 'JP' ? 'JPY' : 'USD',
      priceFile: '已公布日線', strategies: hits.map((hit) => hit.scan), frame: null, hits, direction,
    };
  });
  if (!stocks.length) throw new Error('快照沒有候選股票。');
  return { stocks, dates, breadth, hitCount: stocks.reduce((sum, stock) => sum + stock.hits.length, 0), publication: { id: data.id, markets: data.market, scans: data.scan } };
}
