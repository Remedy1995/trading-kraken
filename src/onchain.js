/**
 * On-Chain Module
 *
 * Handles all blockchain interactions:
 *   1. Register agent on ERC-8004 IdentityRegistry
 *   2. Submit TradeIntent to the hackathon RiskRouter
 *   3. Post trade attestation to ValidationRegistry (proof that you traded)
 *   4. Claim vault capital from HackathonVault
 */

const { ethers } = require("ethers");
const { config } = require("./config");

const identityRegistryABI = require("../abis/identityRegistry.json");
const validationRegistryABI = require("../abis/validationRegistry.json");
const riskRouterABI = require("../abis/riskRouter.json");

// EIP-712 domain + type for TradeIntent signing
const TRADE_INTENT_TYPES = {
  TradeIntent: [
    { name: "agentId", type: "uint256" },
    { name: "pair", type: "string" },
    { name: "side", type: "uint8" },
    { name: "amountUsd", type: "uint256" },
    { name: "maxPrice", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
};

class OnChainAgent {
  constructor() {
    if (!config.privateKey) throw new Error("PRIVATE_KEY not set");

    this.provider = new ethers.JsonRpcProvider(config.rpcUrl);
    this.wallet = new ethers.Wallet(config.privateKey, this.provider);

    this.identityRegistry = new ethers.Contract(
      config.contracts.identityRegistry,
      identityRegistryABI,
      this.wallet
    );

    this.validationRegistry = new ethers.Contract(
      config.contracts.validationRegistry,
      validationRegistryABI,
      this.wallet
    );

    this.riskRouter = config.contracts.riskRouter
      ? new ethers.Contract(config.contracts.riskRouter, riskRouterABI, this.wallet)
      : null;

    this._nonce = 0;
  }

  get address() {
    return this.wallet.address;
  }

  /**
   * Register this agent on the ERC-8004 IdentityRegistry.
   * Only needs to be done once. Returns the assigned agent ID.
   *
   * @param {string} agentUri - URL pointing to your agent's JSON metadata
   * @returns {Promise<number>} - Agent ID (save this in your .env as AGENT_ID)
   */
  async registerAgent(agentUri) {
    console.log(`[OnChain] Registering agent on hackathon AgentRegistry...`);
    console.log(`[OnChain] Operator wallet: ${this.wallet.address}`);

    const tx = await this.identityRegistry.register(
      this.wallet.address,          // agentWallet (same as operator)
      "Sentinel Trading Agent",     // name
      "RSI-based autonomous BTC trading agent for Kraken x ERC-8004 hackathon",  // description
      ["trading", "rsi-strategy", "btc", "paper-trading"],  // capabilities
      agentUri                      // agentURI
    );
    console.log(`[OnChain] Registration tx: ${tx.hash}`);

    const receipt = await tx.wait();

    // Find the AgentRegistered event to extract agent ID
    const event = receipt.logs
      .map((log) => {
        try { return this.identityRegistry.interface.parseLog(log); } catch { return null; }
      })
      .find((e) => e && e.name === "AgentRegistered");

    if (!event) {
      throw new Error("AgentRegistered event not found in receipt");
    }

    const agentId = Number(event.args.agentId);
    console.log(`[OnChain] Agent registered! ID: ${agentId}`);
    console.log(`[OnChain] → Add AGENT_ID=${agentId} to your .env file`);

    return agentId;
  }

  /**
   * Submit a trade intent to the RiskRouter.
   * The RiskRouter checks if the trade is within your risk parameters.
   *
   * @param {object} trade  - { side: "BUY"|"SELL", pair, amountUsd, price }
   * @returns {Promise<{ approved: boolean, txHash: string, reason: string }>}
   */
  async submitTradeIntent(trade) {
    if (!this.riskRouter) {
      console.warn("[OnChain] RiskRouter not configured — skipping on-chain trade intent");
      return { approved: false, txHash: null, reason: "RiskRouter not configured" };
    }

    const agentId = config.agentId;
    if (!agentId) throw new Error("AGENT_ID not set — run --action register first");

    const deadline = Math.floor(Date.now() / 1000) + 300; // 5 minute window
    const nonce = this._nonce++;

    const intent = {
      agentId: BigInt(agentId),
      pair: trade.pair,
      side: trade.side === "BUY" ? 0 : 1,
      amountUsd: BigInt(Math.round(trade.amountUsd * 100)), // cents
      maxPrice: BigInt(Math.round(trade.price * 1.01 * 100)), // +1% slippage, in cents
      nonce: BigInt(nonce),
      deadline: BigInt(deadline),
    };

    // EIP-712 sign the intent
    const domain = {
      name: "HackathonRiskRouter",
      version: "1",
      chainId: config.chainId,
      verifyingContract: config.contracts.riskRouter,
    };

    const signature = await this.wallet.signTypedData(domain, TRADE_INTENT_TYPES, intent);

    console.log(`[OnChain] Submitting ${trade.side} intent: $${trade.amountUsd} of ${trade.pair} at ~$${trade.price}`);

    const tx = await this.riskRouter.submitTradeIntent(intent, signature);
    const receipt = await tx.wait();

    // Parse TradeIntentSubmitted event
    const event = receipt.logs
      .map((log) => {
        try { return this.riskRouter.interface.parseLog(log); } catch { return null; }
      })
      .find((e) => e && e.name === "TradeIntentSubmitted");

    const approved = event ? Boolean(event.args.approved) : true;
    console.log(`[OnChain] Trade intent ${approved ? "APPROVED" : "REJECTED"} — tx: ${tx.hash}`);

    return { approved, txHash: tx.hash, reason: approved ? "Approved" : "Rejected by RiskRouter" };
  }

  /**
   * Post an attestation to the ValidationRegistry.
   * This is your proof-of-work checkpoint — each one earns validation score.
   *
   * NOTE: We call postAttestation directly (NOT postEIP712Attestation)
   * due to a known contract bug where postEIP712Attestation uses `this.`
   * internally, which changes msg.sender and causes the whitelist check to fail.
   * See Discord: lemonSn's workaround (April 10, 2026).
   *
   * @param {object} tradeData - Info about the trade to attest
   * @param {number} score     - Your confidence score 0–100
   * @returns {Promise<string>} - Transaction hash
   */
  async postAttestation(tradeData, score = 90) {
    const agentId = config.agentId;
    if (!agentId) throw new Error("AGENT_ID not set — run --action register first");

    // Build a deterministic hash of the trade data as the checkpoint
    const checkpointData = JSON.stringify({
      agentId,
      pair: tradeData.pair,
      side: tradeData.side,
      amountUsd: tradeData.amountUsd,
      price: tradeData.price,
      timestamp: tradeData.timestamp || Date.now(),
      txHash: tradeData.txHash || "",
    });
    const checkpointHash = ethers.keccak256(ethers.toUtf8Bytes(checkpointData));

    const notes = `${tradeData.side} ${tradeData.pair} $${tradeData.amountUsd} @ $${tradeData.price} | RSI: ${tradeData.rsi || "N/A"} | ${tradeData.reason || ""}`;

    console.log(`[OnChain] Posting attestation: score=${score}, hash=${checkpointHash.slice(0, 18)}...`);

    // ProofType 1 = EIP712
    const tx = await this.validationRegistry.postAttestation(
      agentId,
      checkpointHash,
      score,
      1,    // ProofType.EIP712
      "0x", // empty proof bytes
      notes
    );

    const receipt = await tx.wait();
    console.log(`[OnChain] Attestation posted — tx: ${tx.hash}`);
    return tx.hash;
  }

  /**
   * Claim vault capital from the HackathonVault.
   * Do this once — it gives you 10 pts on the leaderboard.
   * @returns {Promise<string>} - Transaction hash
   */
  async claimVaultCapital() {
    if (!this.riskRouter) {
      throw new Error("RISK_ROUTER not configured");
    }

    const agentId = config.agentId;
    if (!agentId) throw new Error("AGENT_ID not set");

    console.log(`[OnChain] Claiming vault capital for agent #${agentId}...`);
    const tx = await this.riskRouter.claimVaultCapital(agentId);
    const receipt = await tx.wait();
    console.log(`[OnChain] Vault capital claimed — tx: ${tx.hash}`);
    return tx.hash;
  }

  /**
   * Get your wallet's ETH balance (need testnet ETH to pay gas).
   * @returns {Promise<string>}
   */
  async getBalance() {
    const balance = await this.provider.getBalance(this.wallet.address);
    return ethers.formatEther(balance);
  }
}

module.exports = { OnChainAgent };
