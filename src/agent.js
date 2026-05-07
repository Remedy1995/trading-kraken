/**
 * Trading Agent — Main Loop
 *
 * This is the brain of the bot. It:
 *   1. Fetches live Bitcoin price data from Kraken
 *   2. Runs RSI strategy to decide: BUY, SELL, or HOLD
 *   3. Executes paper trades via Kraken CLI
 *   4. Submits TradeIntents to the on-chain RiskRouter
 *   5. Posts attestations to ValidationRegistry (proof of work)
 */

const { config } = require("./config");
const { getSignal } = require("./strategy");
const {
  getClosePrices,
  getTicker,
  isCLIAvailable,
  initPaperTrading,
  executePaperTrade,
  getPaperStatus,
  usdToBtc,
} = require("./krakenClient");
const { OnChainAgent } = require("./onchain");

class TradingAgent {
  constructor() {
    this.onchain = new OnChainAgent();
    this.tradeCount = 0;
    this.pnl = 0;
    this.lastSignal = null;
    this.cliAvailable = false;
    this.tradeLog = [];
  }

  /**
   * Run a single trade cycle:
   *   fetch prices → compute signal → execute → attest
   */
  async runCycle() {
    console.log(`\n${"=".repeat(55)}`);
    console.log(`[Agent] Cycle #${this.tradeCount + 1} — ${new Date().toISOString()}`);
    console.log(`${"=".repeat(55)}`);

    // Step 1: Fetch market data
    const pair = config.tradingPair;
    const closes = await getClosePrices(pair, 60, 50); // hourly candles
    const ticker = await getTicker(pair);
    console.log(`[Agent] ${pair} price: $${ticker.last} (bid $${ticker.bid} / ask $${ticker.ask})`);

    // Step 2: Compute signal
    const signal = getSignal(closes, {
      rsiOversold: config.rsiOversold,
      rsiOverbought: config.rsiOverbought,
    });

    console.log(`[Agent] Signal: ${signal.signal} | RSI: ${signal.rsi} | Momentum: ${signal.momentum}`);
    console.log(`[Agent] Reason: ${signal.reason}`);

    this.lastSignal = { ...signal, price: ticker.last, timestamp: new Date().toISOString() };

    if (signal.signal === "HOLD") {
      console.log("[Agent] HOLD — no trade this cycle");
      return;
    }

    if (this.tradeCount >= config.maxTradesPerRun) {
      console.log(`[Agent] Max trades (${config.maxTradesPerRun}) reached — stopping`);
      return;
    }

    // Step 3: Execute paper trade via Kraken CLI
    const price = signal.signal === "BUY" ? ticker.ask : ticker.bid;
    const btcAmount = usdToBtc(config.tradeAmountUsd, price);

    let krakenTrade = null;
    if (this.cliAvailable) {
      try {
        krakenTrade = executePaperTrade(signal.signal.toLowerCase(), pair, btcAmount);
        console.log(`[Kraken CLI] Executed: ${signal.signal} ${btcAmount} BTC at ~$${price}`);
      } catch (err) {
        console.error(`[Kraken CLI] Error: ${err.message}`);
      }
    } else {
      console.log(`[Agent] Kraken CLI not available — simulating trade locally`);
      krakenTrade = {
        orderId: `SIM-${Date.now()}`,
        side: signal.signal,
        pair,
        amount: btcAmount,
        timestamp: Date.now(),
      };
    }

    // Step 4: Submit trade intent to RiskRouter (on-chain)
    let intentResult = { approved: true, txHash: null };
    try {
      intentResult = await this.onchain.submitTradeIntent({
        side: signal.signal,
        pair,
        amountUsd: config.tradeAmountUsd,
        price,
      });
    } catch (err) {
      console.warn(`[OnChain] TradeIntent skipped: ${err.message}`);
    }

    // Step 5: Post attestation (proof of work) to ValidationRegistry
    let attestTxHash = null;
    try {
      attestTxHash = await this.onchain.postAttestation(
        {
          side: signal.signal,
          pair,
          amountUsd: config.tradeAmountUsd,
          price,
          rsi: signal.rsi,
          reason: signal.reason,
          timestamp: Date.now(),
          txHash: intentResult.txHash,
        },
        90 // confidence score
      );
    } catch (err) {
      console.warn(`[OnChain] Attestation skipped: ${err.message}`);
    }

    // Log the trade
    const tradeRecord = {
      cycle: this.tradeCount + 1,
      timestamp: new Date().toISOString(),
      signal: signal.signal,
      pair,
      amountUsd: config.tradeAmountUsd,
      btcAmount,
      price,
      rsi: signal.rsi,
      momentum: signal.momentum,
      krakenOrderId: krakenTrade?.orderId,
      intentApproved: intentResult.approved,
      intentTxHash: intentResult.txHash,
      attestTxHash,
    };

    this.tradeLog.push(tradeRecord);
    this.tradeCount++;

    console.log(`[Agent] Trade #${this.tradeCount} complete`);
    if (intentResult.txHash) {
      console.log(`[Agent] RiskRouter tx: https://sepolia.etherscan.io/tx/${intentResult.txHash}`);
    }
    if (attestTxHash) {
      console.log(`[Agent] Attestation tx: https://sepolia.etherscan.io/tx/${attestTxHash}`);
    }

    return tradeRecord;
  }

  /**
   * Print a summary of all trades this session.
   */
  printSummary() {
    console.log(`\n${"=".repeat(55)}`);
    console.log("[Agent] Session Summary");
    console.log(`${"=".repeat(55)}`);
    console.log(`Total trades executed: ${this.tradeCount}`);
    console.log(`On-chain attestations: ${this.tradeLog.filter((t) => t.attestTxHash).length}`);

    const buys = this.tradeLog.filter((t) => t.signal === "BUY").length;
    const sells = this.tradeLog.filter((t) => t.signal === "SELL").length;
    console.log(`BUY: ${buys} | SELL: ${sells}`);

    if (this.tradeLog.length > 0) {
      console.log("\nTrade log:");
      this.tradeLog.forEach((t) => {
        console.log(
          `  [${t.timestamp}] ${t.signal} ${t.btcAmount} BTC @ $${t.price} | RSI: ${t.rsi} | ${t.intentApproved ? "✓" : "✗"} RiskRouter`
        );
      });
    }
  }

  /**
   * Run multiple trade cycles with a delay between each.
   * @param {number} cycles  - How many cycles to run (default: run until max trades)
   * @param {number} delayMs - Delay between cycles in ms
   */
  async run(cycles = Infinity, delayMs = config.tradeIntervalMs) {
    console.log(`[Agent] Starting trading agent`);
    console.log(`[Agent] Wallet: ${this.onchain.address}`);
    console.log(`[Agent] Pair: ${config.tradingPair}`);
    console.log(`[Agent] Max trades: ${config.maxTradesPerRun}`);

    // Check ETH balance
    const ethBalance = await this.onchain.getBalance();
    console.log(`[Agent] ETH balance: ${ethBalance} ETH (need testnet ETH for gas)`);

    // Check Kraken CLI
    this.cliAvailable = isCLIAvailable();
    console.log(`[Agent] Kraken CLI: ${this.cliAvailable ? "available" : "not found (using simulation)"}`);

    if (this.cliAvailable) {
      try {
        initPaperTrading();
      } catch (err) {
        console.warn(`[Agent] Paper init warning: ${err.message}`);
      }
    }

    let cyclesDone = 0;
    while (cyclesDone < cycles && this.tradeCount < config.maxTradesPerRun) {
      try {
        await this.runCycle();
      } catch (err) {
        console.error(`[Agent] Cycle error: ${err.message}`);
      }

      cyclesDone++;
      if (cyclesDone < cycles && this.tradeCount < config.maxTradesPerRun) {
        console.log(`[Agent] Waiting ${delayMs / 1000}s until next cycle...`);
        await sleep(delayMs);
      }
    }

    this.printSummary();
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { TradingAgent };
