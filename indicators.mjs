function weekStart(date) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}

export function addIndicators(bars) {
  let atr = 0;
  let positive = 0;
  let negative = 0;
  let adx = 0;
  let afterWeek;
  let fast;
  let slow;
  let signal;
  let completedWeeks = 0;
  const periods = [5, 10, 20, 50];
  const ema = Object.fromEntries(periods.map((period) => [period, bars[0].close]));
  return bars.map((bar, index) => {
    const prior = bars[Math.max(0, index - 1)];
    const range = Math.max(bar.high - bar.low, Math.abs(bar.high - prior.close), Math.abs(bar.low - prior.close));
    const up = bar.high - prior.high;
    const down = prior.low - bar.low;
    const priorAtr = atr;
    atr += (range - atr) / 14;
    positive += ((up > Math.max(down, 0) ? up : 0) - positive) / 14;
    negative += ((down > Math.max(up, 0) ? down : 0) - negative) / 14;
    const plus = atr ? 100 * positive / atr : 0;
    const minus = atr ? 100 * negative / atr : 0;
    adx += ((plus + minus ? 100 * Math.abs(plus - minus) / (plus + minus) : 0) - adx) / 14;
    for (const period of periods) ema[period] += (bar.close - ema[period]) * 2 / (period + 1);
    const next = bars[index + 1];
    const completesWeek = new Date(bar.date).getUTCDay() === 5 || (next && weekStart(next.date) !== weekStart(bar.date));
    if (completesWeek) {
      fast = fast === undefined ? bar.close : fast + (bar.close - fast) * 2 / 4;
      slow = slow === undefined ? bar.close : slow + (bar.close - slow) * 2 / 11;
      const macd = fast - slow;
      const lastSignal = signal;
      signal = signal === undefined ? macd : signal + (macd - signal) * 2 / 17;
      afterWeek = {
        macd, signal, histogram: macd - signal, slope: lastSignal === undefined ? null : signal - lastSignal,
        previousHistogram: afterWeek?.histogram ?? null, date: bar.date, samples: ++completedWeeks,
      };
    }
    return {
      ...bar, ema5: ema[5], ema10: ema[10], ema20: ema[20], ema50: ema[50],
      upper: ema[20] + 2.5 * atr, lower: ema[20] - 2.5 * atr,
      plus, minus, adx, week: afterWeek, rangeRatio: priorAtr ? range / priorAtr : null,
    };
  });
}
