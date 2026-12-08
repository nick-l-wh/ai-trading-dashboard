import { addIndicators } from './indicators.mjs';

export const snapshotDate = { US: '2026-11-27', JP: '2026-11-30' };
export const evaluationTime = Date.parse('2026-11-30T08:00:00Z');
export const strategies = ['ADX', 'Pullback', 'Squeeze On', 'Turtle Soup Plus One', 'Weak ADX', 'Young Trend'];

function candidate(symbol, name, market, scan, frame, close, previous, entry, stop, target, seed, options = {}) {
  const jp = market === 'JP';
  return {
    symbol, name, market, strategies: scan, frame, close, previous, seed,
    exchange: jp ? 'TSE' : 'NASDAQ', currency: jp ? 'JPY' : 'USD',
    date: snapshotDate[market],
    plan: {
      entry, stop, target,
      expiresAt: options.expiresAt ?? (jp ? '2026-12-01T06:30:00Z' : '2026-12-01T21:00:00Z'),
    },
  };
}

export const candidates = [
  candidate('NVDA', 'NVIDIA', 'US', ['Pullback', 'ADX'], 'A', 142.18, 139.87, 143.5, 137.8, 157.75, 442),
  candidate('7203.T', 'Toyota Motor', 'JP', ['Young Trend'], 'A', 2934, 2908, 2940, 2850, 3156, 81),
  candidate('AMD', 'Advanced Micro Devices', 'US', ['Squeeze On'], 'A', 176.43, 173.10, 177, 169.5, 193.5, 905),
  candidate('6758.T', 'Sony Group', 'JP', ['Turtle Soup Plus One'], 'B', 4052, 4085, 4070, 3950, 4406, 145),
  candidate('MSFT', 'Microsoft', 'US', ['Weak ADX'], 'B', 474.82, 478.38, 475.5, 462.5, 501.5, 621, { expiresAt: '2026-11-27T18:00:00Z' }),
  candidate('9984.T', 'SoftBank Group', 'JP', ['ADX'], 'A', 4386, 4311, 4400, 4200, 4860, 291),
];

export function makeDemoHistory(stock) {
  let seed = stock.seed;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const dates = [];
  for (let date = new Date(stock.date); dates.length < 180; date.setUTCDate(date.getUTCDate() - 1)) {
    if (date.getUTCDay() % 6) dates.unshift(date.toISOString().slice(0, 10));
  }

  const scale = stock.close;
  let drift = 0;
  let lastClose = scale * 0.66;
  const bars = dates.map((date, index) => {
    const t = index / (dates.length - 1);
    drift = (drift + (random() - 0.5) * 0.026) * 0.88;
    const wave = 0.044 * Math.sin(index / 6) + 0.035 * Math.cos(index / 12);
    const anchor = 0.65 + 0.35 * t;
    const close = index === dates.length - 1 ? stock.close
      : index === dates.length - 2 ? stock.previous : scale * (anchor + (wave + drift) * (1 - t ** 9));
    const open = lastClose + scale * (random() - 0.51) * 0.013;
    const high = Math.max(open, close) + scale * (0.002 + random() * 0.012);
    const low = Math.min(open, close) - scale * (0.002 + random() * 0.012);
    const volume = Math.round(stock.market === 'JP' ? 3e6 + random() * 13e6 : 16e6 + random() * 75e6);
    lastClose = close;
    const decimals = stock.market === 'JP' ? 0 : 2;
    const round = (value) => Number(value.toFixed(decimals));
    return { date, open: round(open), high: round(high), low: round(low), close: round(close), volume };
  });

  return addIndicators(bars);
}
