/**
 * Trading Strategy — RSI + Momentum
 *
 * RSI (Relative Strength Index) measures if a coin is
 * "overbought" (price went up too fast) or "oversold" (price fell too fast).
 *
 * Rules:
 *   RSI < 30  → price is oversold → BUY signal
 *   RSI > 70  → price is overbought → SELL signal
 *   30–70     → neutral → HOLD
 */

/**
 * Calculate RSI for an array of closing prices.
 * @param {number[]} closes - Array of close prices (oldest first)
 * @param {number} period   - RSI period (default 14)
 * @returns {number|null}   - RSI value 0–100, or null if not enough data
 */
function calculateRSI(closes, period = 14) {
  if (closes.length < period + 1) return null;

  const recent = closes.slice(-(period + 1));
  let gains = 0;
  let losses = 0;

  for (let i = 1; i < recent.length; i++) {
    const change = recent[i] - recent[i - 1];
    if (change > 0) gains += change;
    else losses += Math.abs(change);
  }

  const avgGain = gains / period;
  const avgLoss = losses / period;

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return parseFloat((100 - 100 / (1 + rs)).toFixed(2));
}

/**
 * Calculate simple moving average.
 * @param {number[]} values
 * @param {number} period
 * @returns {number|null}
 */
function calculateSMA(values, period) {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

/**
 * Check momentum: is price trending up or down?
 * Compares short-term SMA vs long-term SMA.
 * @param {number[]} closes
 * @returns {"bullish"|"bearish"|"neutral"}
 */
function getMomentum(closes) {
  const shortSMA = calculateSMA(closes, 5);
  const longSMA = calculateSMA(closes, 20);
  if (!shortSMA || !longSMA) return "neutral";
  if (shortSMA > longSMA * 1.001) return "bullish";
  if (shortSMA < longSMA * 0.999) return "bearish";
  return "neutral";
}

/**
 * Get the trading signal based on RSI and momentum.
 *
 * @param {number[]} closes - OHLC close prices (oldest first)
 * @param {object}   opts   - { rsiOversold, rsiOverbought }
 * @returns {{ signal: "BUY"|"SELL"|"HOLD", rsi: number, momentum: string, reason: string }}
 */
function getSignal(closes, opts = {}) {
  const rsiOversold = opts.rsiOversold || 30;
  const rsiOverbought = opts.rsiOverbought || 70;

  const rsi = calculateRSI(closes);
  const momentum = getMomentum(closes);

  if (rsi === null) {
    return { signal: "HOLD", rsi: null, momentum, reason: "Not enough price data yet" };
  }

  // Strong buy: RSI is oversold (buy regardless of momentum)
  if (rsi < rsiOversold) {
    return { signal: "BUY", rsi, momentum, reason: `RSI ${rsi} is oversold (<${rsiOversold})` };
  }

  // Strong sell: RSI is overbought (sell regardless of momentum)
  if (rsi > rsiOverbought) {
    return { signal: "SELL", rsi, momentum, reason: `RSI ${rsi} is overbought (>${rsiOverbought})` };
  }

  // Momentum crossover: bullish with neutral RSI
  if (momentum === "bullish" && rsi < 55) {
    return { signal: "BUY", rsi, momentum, reason: `Bullish momentum with RSI ${rsi}` };
  }

  if (momentum === "bearish" && rsi > 45) {
    return { signal: "SELL", rsi, momentum, reason: `Bearish momentum with RSI ${rsi}` };
  }

  return { signal: "HOLD", rsi, momentum, reason: `RSI ${rsi} is neutral (${rsiOversold}–${rsiOverbought})` };
}

module.exports = { calculateRSI, calculateSMA, getMomentum, getSignal };
