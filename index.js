/**
 * Entry Point
 *
 * Usage:
 *   node index.js                     → run trading agent
 *   node index.js --action register   → register on ERC-8004
 *   node index.js --action claim-vault → claim hackathon vault capital
 *   node index.js --action status     → show paper trading status
 */

require("dotenv").config();
const { config, validate } = require("./src/config");

// Parse --action flag
const args = process.argv.slice(2);
const actionIdx = args.indexOf("--action");
const action = actionIdx !== -1 ? args[actionIdx + 1] : "trade";

async function main() {
  console.log("╔════════════════════════════════════════════════╗");
  console.log("║   AI Trading Agent — Kraken x ERC-8004 Hack   ║");
  console.log("╚════════════════════════════════════════════════╝");

  try {
    validate();
  } catch (err) {
    console.error(`[Config] ${err.message}`);
    console.error("Copy .env.example to .env and fill in your settings");
    process.exit(1);
  }

  if (action === "register") {
    await runRegister();
  } else if (action === "claim-vault") {
    await runClaimVault();
  } else if (action === "status") {
    await runStatus();
  } else {
    await runTrading();
  }
}

async function runRegister() {
  const { OnChainAgent } = require("./src/onchain");
  const agent = new OnChainAgent();

  console.log("\n[Register] Registering agent on ERC-8004 IdentityRegistry...");
  console.log("[Register] You need testnet ETH in your wallet for gas fees.");
  console.log("[Register] Get Sepolia ETH: https://sepoliafaucet.com/\n");

  const agentUri = config.agentUri || `https://example.com/agent-${Date.now()}.json`;
  const agentId = await agent.registerAgent(agentUri);

  console.log(`\n✓ Registration complete!`);
  console.log(`  Agent ID: ${agentId}`);
  console.log(`  Wallet:   ${agent.address}`);
  console.log(`\nNext steps:`);
  console.log(`  1. Add AGENT_ID=${agentId} to your .env file`);
  console.log(`  2. Ask @Steve | lablab.ai in Discord to whitelist your wallet`);
  console.log(`     for the ValidationRegistry`);
  console.log(`  3. Run: node index.js --action claim-vault`);
  console.log(`  4. Run: node index.js  (start trading)`);
}

async function runClaimVault() {
  const { OnChainAgent } = require("./src/onchain");
  const agent = new OnChainAgent();

  if (!config.agentId) {
    console.error("[ClaimVault] AGENT_ID not set — run --action register first");
    process.exit(1);
  }

  console.log(`\n[ClaimVault] Claiming vault capital for agent #${config.agentId}...`);
  const txHash = await agent.claimVaultCapital();
  console.log(`\n✓ Vault capital claimed! (+10 pts on leaderboard)`);
  console.log(`  Tx: https://sepolia.etherscan.io/tx/${txHash}`);
}

async function runStatus() {
  const { isCLIAvailable, getPaperStatus, getPaperHistory } = require("./src/krakenClient");
  const { OnChainAgent } = require("./src/onchain");

  if (isCLIAvailable()) {
    console.log("\n[Status] Kraken Paper Trading:");
    console.log(getPaperStatus());
  } else {
    console.log("[Status] Kraken CLI not installed");
  }

  const agent = new OnChainAgent();
  const ethBalance = await agent.getBalance();
  console.log(`\n[Status] Wallet: ${agent.address}`);
  console.log(`[Status] ETH balance: ${ethBalance} ETH`);
  console.log(`[Status] Agent ID: ${config.agentId || "Not registered yet"}`);
}

async function runTrading() {
  const { TradingAgent } = require("./src/agent");
  const { DashboardServer } = require("./src/server");

  const agent = new TradingAgent();

  // Start dashboard server
  const server = new DashboardServer(agent, 3000);
  server.start();

  // Run trading cycles
  await agent.run(config.maxTradesPerRun, config.tradeIntervalMs);
}

main().catch((err) => {
  console.error("[Fatal]", err.message);
  process.exit(1);
});
