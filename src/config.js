require("dotenv").config();

const config = {
  // Wallet
  privateKey: process.env.PRIVATE_KEY,

  // Network
  rpcUrl: process.env.RPC_URL || "https://rpc.sepolia.org",
  chainId: parseInt(process.env.CHAIN_ID || "11155111"),

  // Contract addresses
  contracts: {
    identityRegistry: process.env.IDENTITY_REGISTRY || "0x8004A818BFB912233c491871b3d84c89A494BD9e",
    reputationRegistry: process.env.REPUTATION_REGISTRY || "0x8004B663056A597Dffe9eCcC1965A193B7388713",
    validationRegistry: process.env.VALIDATION_REGISTRY || "0x92bF63E5C7Ac6980f237a7164Ab413BE226187F1",
    riskRouter: process.env.RISK_ROUTER,
    hackathonVault: process.env.HACKATHON_VAULT,
  },

  // Agent
  agentId: process.env.AGENT_ID ? parseInt(process.env.AGENT_ID) : null,
  agentUri: process.env.AGENT_URI || "",

  // Kraken
  krakenApiKey: process.env.KRAKEN_API_KEY || "",
  krakenApiSecret: process.env.KRAKEN_API_SECRET || "",

  // Trading
  tradingPair: process.env.TRADING_PAIR || "XBTUSD",
  tradeAmountUsd: parseFloat(process.env.TRADE_AMOUNT_USD || "50"),
  maxTradesPerRun: parseInt(process.env.MAX_TRADES_PER_RUN || "10"),
  rsiOversold: parseFloat(process.env.RSI_OVERSOLD || "30"),
  rsiOverbought: parseFloat(process.env.RSI_OVERBOUGHT || "70"),
  tradeIntervalMs: parseInt(process.env.TRADE_INTERVAL_MS || "60000"),
};

function validate() {
  if (!config.privateKey || config.privateKey === "0xyour_private_key_here") {
    throw new Error("PRIVATE_KEY is not set in .env");
  }
  if (!config.contracts.riskRouter || config.contracts.riskRouter === "FILL_IN_FROM_TUTORIAL") {
    console.warn("[WARN] RISK_ROUTER not set — on-chain trade submission disabled");
  }
  if (!config.contracts.hackathonVault || config.contracts.hackathonVault === "FILL_IN_FROM_TUTORIAL") {
    console.warn("[WARN] HACKATHON_VAULT not set — vault capital claim disabled");
  }
}

module.exports = { config, validate };
