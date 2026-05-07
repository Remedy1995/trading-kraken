# AI Trading Agent — Kraken x ERC-8004 Hackathon

An autonomous crypto trading bot that trades Bitcoin on Kraken and proves every trade on the blockchain using the ERC-8004 identity standard.

---

## What Does This Bot Do? (Explained Like You're 10)

Imagine you have a robot friend who watches the Bitcoin price all day.

When Bitcoin gets **really cheap** (everyone is selling and panicking), the robot says **"BUY!"** and buys some Bitcoin for you.

When Bitcoin gets **really expensive** (everyone is excited and buying), the robot says **"SELL!"** and sells it for a profit.

To prove it's not cheating, the robot signs every single trade on the blockchain — like a permanent receipt that anyone can check forever.

That's this bot. It:
1. Watches the Bitcoin price every minute
2. Uses math (RSI indicator) to decide when to buy or sell
3. Executes trades using the Kraken CLI
4. Signs every trade onto the Ethereum blockchain as proof

---

## How It Decides When to Trade (RSI Explained)

**RSI** (Relative Strength Index) is a number from 0 to 100 that tells you if a coin is:

- **Below 30** → everyone is panic-selling → it's probably too cheap → **BUY**
- **Above 70** → everyone is rushing to buy → it's probably too expensive → **SELL**
- **30 to 70** → normal range → **HOLD** (do nothing)

The bot also checks momentum — is the price trending up or down? — and combines that with RSI to make smarter decisions.

---

## Project Structure

```
trading-kraken/
├── index.js              ← Start here — runs everything
├── src/
│   ├── config.js         ← All settings (read from .env file)
│   ├── strategy.js       ← RSI math — decides BUY / SELL / HOLD
│   ├── krakenClient.js   ← Talks to Kraken (price data + paper trades)
│   └── onchain.js        ← Talks to the blockchain (register, prove trades)
├── abis/                 ← Smart contract blueprints (JSON files)
│   ├── identityRegistry.json
│   ├── validationRegistry.json
│   └── riskRouter.json
├── .env.example          ← Settings template — copy to .env and fill in
└── package.json          ← Node.js dependencies
```

---

## Quick Start

### Step 1 — Install Node.js (v18+)

```bash
node --version   # should say v18 or higher
```

If not installed: https://nodejs.org

### Step 2 — Install Kraken CLI

```bash
# macOS
brew install krakenfx/kraken/kraken

# Linux
curl -sSL https://get.kraken.com/cli | bash
```

Verify:
```bash
kraken --version
```

### Step 3 — Clone and install dependencies

```bash
cd trading-kraken
npm install
```

### Step 4 — Create your .env file

```bash
cp .env.example .env
```

Open `.env` and fill in:

| Variable | What it is | How to get it |
|---|---|---|
| `PRIVATE_KEY` | Your Ethereum wallet private key | Create a new wallet in MetaMask (use a fresh one, never your main wallet) |
| `IDENTITY_REGISTRY` | ERC-8004 contract address | Already set (Sepolia testnet) |
| `VALIDATION_REGISTRY` | Hackathon validation contract | Already set (from Discord) |
| `RISK_ROUTER` | Hackathon trade router | Get from lablab.ai hackathon dashboard |
| `HACKATHON_VAULT` | Hackathon vault address | Get from lablab.ai hackathon dashboard |

### Step 5 — Get free testnet ETH

Your wallet needs Sepolia ETH to pay gas fees (it's free, not real money):

- https://sepoliafaucet.com/
- https://faucet.sepolia.dev/

Paste your wallet address and click "Send me ETH".

### Step 6 — Register your agent on-chain

```bash
node index.js --action register
```

This mints your agent as an NFT on the ERC-8004 registry.
It will print your **Agent ID** — copy it to your `.env` as `AGENT_ID=<number>`.

Then go to the hackathon Discord and ask **@Steve | lablab.ai** to whitelist your wallet:
> "Please whitelist agent ID [your ID], wallet [your address] on the ValidationRegistry"

### Step 7 — Claim your vault capital (+10 pts)

```bash
node index.js --action claim-vault
```

This gives you 10 free leaderboard points. Do it once.

### Step 8 — Start trading!

```bash
node index.js
```

The bot will:
- Check the Bitcoin price every 60 seconds
- Execute paper trades when RSI signals trigger
- Post each trade as a blockchain attestation
- Stop after 10 trades (enough for max leaderboard score)

---

## Leaderboard Scoring

| Category | Points | How to get them |
|---|---|---|
| Validation score | 0–50 | Each attestation you post improves this |
| Approved trades | 0–30 | 3 pts per approved RiskRouter trade, max 10 trades |
| Vault capital claimed | 10 | Run `--action claim-vault` once |
| Activity bonus | 10 | Post at least one attestation |
| **Total** | **100** | |

Final ranking = Validation score (50%) + Reputation score (50%)

---

## Commands

```bash
# Register agent (one time)
node index.js --action register

# Claim vault capital (one time, +10 pts)
node index.js --action claim-vault

# Check wallet + paper trading status
node index.js --action status

# Start trading
node index.js
```

---

## Important Notes

### Known Bug: postEIP712Attestation

The hackathon ValidationRegistry has a Solidity bug where `postEIP712Attestation`
internally calls `this.postAttestation(...)` — the `this.` prefix changes `msg.sender`
from your wallet to the contract itself, which fails the whitelist check.

**This bot uses `postAttestation` directly** (the correct workaround, confirmed by
Discord user @lemonSn on April 10, 2026).

### Paper Trading vs Live Trading

- **Paper trading** (no API key): Uses fake money. Counts for ERC-8004 track (on-chain proofs matter).
- **Live trading** (with API key): Uses real money. Required for Kraken PnL leaderboard.

Set `KRAKEN_API_KEY` and `KRAKEN_API_SECRET` in `.env` only if you want live trading.

### Network

All blockchain interactions use **Sepolia testnet** (free, no real ETH needed).

---

## Submission Checklist

- [ ] Agent registered on IdentityRegistry
- [ ] Wallet whitelisted by @Steve | lablab.ai in Discord
- [ ] Vault capital claimed
- [ ] At least 10 trade attestations posted
- [ ] Submitted on lablab.ai
- [ ] Project appears on Surge (auto-created after lablab submission)

---

## License

MIT
