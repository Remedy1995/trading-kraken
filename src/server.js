/**
 * Simple HTTP server that serves live trading data to the dashboard.
 */

const http = require("http");
const path = require("path");
const fs = require("fs");

class DashboardServer {
  constructor(agent, port = 3000) {
    this.agent = agent;
    this.port = port;
    this.server = http.createServer((req, res) => this.handle(req, res));
  }

  handle(req, res) {
    // CORS headers so dashboard can fetch data
    res.setHeader("Access-Control-Allow-Origin", "*");

    if (req.url === "/api/status") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({
        wallet: this.agent.onchain.address,
        agentId: require("./config").config.agentId,
        pair: require("./config").config.tradingPair,
        tradeCount: this.agent.tradeCount,
        trades: this.agent.tradeLog,
        lastSignal: this.agent.lastSignal,
        running: true,
      }));
    } else if (req.url === "/" || req.url === "/index.html") {
      const filePath = path.join(__dirname, "../dashboard/index.html");
      fs.readFile(filePath, (err, data) => {
        if (err) { res.writeHead(404); res.end("Not found"); return; }
        res.setHeader("Content-Type", "text/html");
        res.end(data);
      });
    } else {
      res.writeHead(404);
      res.end("Not found");
    }
  }

  start() {
    this.server.listen(this.port, () => {
      console.log(`[Dashboard] Running at http://localhost:${this.port}`);
    });
  }
}

module.exports = { DashboardServer };
