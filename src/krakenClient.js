/**
 * Kraken Client
 *
 * Two responsibilities:
 *   1. Fetch live market data from Kraken's public REST API (no key needed)
 *   2. Execute paper trades via the Kraken CLI (`kraken paper ...`)
 */

const axios = require("axios");
const { execSync, spawnSync } = require("child_process");

const KRAKEN_API = "https://api.kraken.com/0/public";

/**
 * Fetch OHLC (Open/High/Low/Close) candles for a pair.
 * Returns an array of close prices (oldest first).
 *
 * @param {string} pair     - e.g. "XBTUSD"
 * @param {number} interval - candle interval in minutes (1, 5, 15, 60, 240, 1440)
 * @param {number} count    - number of candles to return
 * @returns {Promise<number[]>}
 */
async function getClosePrices(pair = "XBTUSD", interval = 60, count = 50) {
  const url = `${KRAKEN_API}/OHLC?pair=${pair}&interval=${interval}`;
  const res = await axios.get(url, { timeout: 10000 });

  if (res.data.error && res.data.error.length > 0) {
    throw new Error(`Kraken API error: ${res.data.error.join(", ")}`);
  }

  const resultKey = Object.keys(res.data.result).find((k) => k !== "last");
  const candles = res.data.result[resultKey];

  // Each candle: [time, open, high, low, close, vwap, volume, count]
  const closes = candles.slice(-count).map((c) => parseFloat(c[4]));
  return closes;
}

/**
 * Get the current ticker price for a pair.
 * @param {string} pair
 * @returns {Promise<{ bid: number, ask: number, last: number }>}
 */
async function getTicker(pair = "XBTUSD") {
  const url = `${KRAKEN_API}/Ticker?pair=${pair}`;
  const res = await axios.get(url, { timeout: 10000 });

  if (res.data.error && res.data.error.length > 0) {
    throw new Error(`Kraken API error: ${res.data.error.join(", ")}`);
  }

  const resultKey = Object.keys(res.data.result)[0];
  const ticker = res.data.result[resultKey];

  return {
    bid: parseFloat(ticker.b[0]),
    ask: parseFloat(ticker.a[0]),
    last: parseFloat(ticker.c[0]),
  };
}

/**
 * Check if the Kraken CLI is installed.
 * @returns {boolean}
 */
function isCLIAvailable() {
  try {
    const result = spawnSync("kraken", ["--version"], { encoding: "utf8" });
    return result.status === 0;
  } catch {
    return false;
  }
}

/**
 * Run a Kraken CLI paper trading command.
 * Returns the raw stdout as a string.
 *
 * @param {string[]} args - CLI arguments after "kraken paper"
 * @returns {string}
 */
function runKrakenCLI(args) {
  const result = spawnSync("kraken", ["paper", ...args], {
    encoding: "utf8",
    timeout: 30000,
  });

  if (result.error) {
    throw new Error(`Kraken CLI not found: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`Kraken CLI error: ${result.stderr || result.stdout}`);
  }

  return result.stdout.trim();
}

/**
 * Initialize paper trading with a starting balance.
 * Only call this once. Safe to call again — it will warn if already initialized.
 *
 * @param {number} balance - Starting USD balance
 */
function initPaperTrading(balance = 10000) {
  try {
    const out = runKrakenCLI(["init", "--balance", String(balance)]);
    console.log(`[Kraken] Paper trading initialized: ${out}`);
  } catch (err) {
    if (err.message.includes("already")) {
      console.log("[Kraken] Paper trading already initialized");
    } else {
      throw err;
    }
  }
}

/**
 * Execute a paper trade.
 *
 * @param {"buy"|"sell"} side
 * @param {string}       pair    - e.g. "XBTUSD"
 * @param {number}       amount  - Amount in base currency (BTC for XBTUSD)
 * @returns {{ orderId: string, side: string, pair: string, amount: number, price: number }}
 */
function executePaperTrade(side, pair, amount) {
  // Kraken CLI uses BTCUSD format, not XBTUSD
  const cliPair = pair.replace("XBT", "BTC");
  const args = [side, cliPair, String(amount)];

  const output = runKrakenCLI(args);
  console.log(`[Kraken] Trade executed: ${output}`);

  // Parse order ID from output (format varies, extract number or hash)
  const idMatch = output.match(/[A-Z0-9]{6,}/);
  const orderId = idMatch ? idMatch[0] : `PAPER-${Date.now()}`;

  return {
    orderId,
    side,
    pair,
    amount,
    output,
    timestamp: Date.now(),
  };
}

/**
 * Get paper trading portfolio status (balance + P&L).
 * @returns {string}
 */
function getPaperStatus() {
  return runKrakenCLI(["status"]);
}

/**
 * Get paper trading history as JSON.
 * @returns {object[]}
 */
function getPaperHistory() {
  try {
    const out = runKrakenCLI(["history", "-o", "json"]);
    return JSON.parse(out);
  } catch {
    const out = runKrakenCLI(["history"]);
    return [{ raw: out }];
  }
}

/**
 * Convert USD amount to BTC quantity at current price.
 * @param {number} usdAmount
 * @param {number} btcPrice
 * @returns {number} BTC amount rounded to 5 decimal places
 */
function usdToBtc(usdAmount, btcPrice) {
  return parseFloat((usdAmount / btcPrice).toFixed(5));
}

module.exports = {
  getClosePrices,
  getTicker,
  isCLIAvailable,
  initPaperTrading,
  executePaperTrade,
  getPaperStatus,
  getPaperHistory,
  usdToBtc,
};
