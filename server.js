const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { URL } = require("node:url");

const rootDir = __dirname;
const dataDir = path.join(rootDir, "data");
const sessionPath = path.join(dataDir, "zerodha-session.json");
const growwSessionPath = path.join(dataDir, "groww-session.json");
const env = loadEnv(path.join(rootDir, ".env"));
const port = Number(env.PORT || process.env.PORT || 8787);

const kite = {
  apiKey: env.ZERODHA_API_KEY || process.env.ZERODHA_API_KEY || "",
  apiSecret: env.ZERODHA_API_SECRET || process.env.ZERODHA_API_SECRET || "",
  redirectUrl: env.ZERODHA_REDIRECT_URL || process.env.ZERODHA_REDIRECT_URL || `http://localhost:${port}/auth/zerodha/callback`
};

const groww = {
  accessToken: env.GROWW_ACCESS_TOKEN || process.env.GROWW_ACCESS_TOKEN || "",
  apiKey: env.GROWW_API_KEY || process.env.GROWW_API_KEY || "",
  apiSecret: env.GROWW_API_SECRET || process.env.GROWW_API_SECRET || ""
};

fs.mkdirSync(dataDir, { recursive: true });

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === "/api/config/status") {
      return sendJson(res, {
        zerodha: {
          configured: Boolean(kite.apiKey && kite.apiSecret),
          connected: Boolean(readSession()?.access_token),
          redirectUrl: kite.redirectUrl,
          apiKeySuffix: kite.apiKey ? kite.apiKey.slice(-4) : null
        },
        groww: {
          configured: Boolean(groww.accessToken || (groww.apiKey && groww.apiSecret)),
          connected: Boolean(getGrowwAccessToken()),
          mode: groww.accessToken ? "access_token" : groww.apiKey && groww.apiSecret ? "api_key_secret" : null,
          tokenSuffix: getGrowwAccessToken() ? getGrowwAccessToken().slice(-4) : null,
          apiKeySuffix: groww.apiKey ? groww.apiKey.slice(-4) : null
        }
      });
    }

    if (url.pathname === "/auth/zerodha/start") {
      if (!kite.apiKey || !kite.apiSecret) {
        return sendJson(res, { error: "Zerodha API key and secret are not configured in .env" }, 400);
      }

      const loginUrl = new URL("https://kite.zerodha.com/connect/login");
      loginUrl.searchParams.set("v", "3");
      loginUrl.searchParams.set("api_key", kite.apiKey);
      res.writeHead(302, { Location: loginUrl.toString() });
      return res.end();
    }

    if (url.pathname === "/auth/zerodha/callback") {
      return handleZerodhaCallback(url, res);
    }

    if (url.pathname === "/api/zerodha/holdings") {
      return sendJson(res, await fetchZerodhaHoldings());
    }

    if (url.pathname === "/api/groww/token" && req.method === "POST") {
      return sendJson(res, await generateGrowwAccessToken());
    }

    if (url.pathname === "/api/groww/holdings") {
      return sendJson(res, await fetchGrowwHoldings());
    }

    if (url.pathname === "/api/zerodha/disconnect" && req.method === "POST") {
      if (fs.existsSync(sessionPath)) fs.unlinkSync(sessionPath);
      return sendJson(res, { ok: true });
    }

    return serveStatic(url.pathname, res);
  } catch (error) {
    console.error(error);
    return sendJson(res, { error: error.message || "Unexpected server error" }, 500);
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Portfolio Hub running at http://localhost:${port}`);
});

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return fs.readFileSync(filePath, "utf8").split(/\r?\n/).reduce((map, line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return map;
    const index = trimmed.indexOf("=");
    if (index === -1) return map;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, "");
    map[key] = value;
    return map;
  }, {});
}

async function handleZerodhaCallback(url, res) {
  const requestToken = url.searchParams.get("request_token");
  const status = url.searchParams.get("status");

  if (status === "error") {
    return serveMessage(res, "Zerodha login failed", "Zerodha returned an error. Please go back and try connecting again.");
  }

  if (!requestToken) {
    return serveMessage(res, "Waiting for Zerodha", "This callback URL is correct. After you click Connect Zerodha and log in, Zerodha will return here with a request token.");
  }

  if (!kite.apiKey || !kite.apiSecret) {
    return serveMessage(res, "Missing API credentials", "Add ZERODHA_API_KEY and ZERODHA_API_SECRET to portfolio-hub/.env, restart the server, then connect again.");
  }

  const checksum = crypto
    .createHash("sha256")
    .update(`${kite.apiKey}${requestToken}${kite.apiSecret}`)
    .digest("hex");

  const body = new URLSearchParams({
    api_key: kite.apiKey,
    request_token: requestToken,
    checksum
  });

  const response = await fetch("https://api.kite.trade/session/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Kite-Version": "3"
    },
    body
  });

  const payload = await response.json();
  if (!response.ok || payload.status !== "success") {
    throw new Error(payload.message || payload.error_type || "Could not exchange Zerodha request token");
  }

  writeSession({
    access_token: payload.data.access_token,
    public_token: payload.data.public_token,
    user_id: payload.data.user_id,
    user_name: payload.data.user_name,
    login_time: payload.data.login_time,
    created_at: new Date().toISOString()
  });

  return serveMessage(res, "Zerodha connected", "Portfolio Hub can now fetch your Zerodha holdings for today. You can close this page or return to the dashboard.");
}

async function fetchZerodhaHoldings() {
  if (!kite.apiKey || !kite.apiSecret) {
    return { configured: false, connected: false, holdings: [], message: "Zerodha credentials are missing in .env" };
  }

  const session = readSession();
  if (!session?.access_token) {
    return { configured: true, connected: false, holdings: [], message: "Connect Zerodha to fetch holdings" };
  }

  const response = await fetch("https://api.kite.trade/portfolio/holdings", {
    headers: {
      "X-Kite-Version": "3",
      Authorization: `token ${kite.apiKey}:${session.access_token}`
    }
  });

  const payload = await response.json();
  if (!response.ok || payload.status !== "success") {
    return {
      configured: true,
      connected: false,
      holdings: [],
      message: payload.message || "Zerodha session expired. Connect again."
    };
  }

  return {
    configured: true,
    connected: true,
    syncedAt: new Date().toISOString(),
    user: {
      id: session.user_id,
      name: session.user_name,
      loginTime: session.login_time
    },
    holdings: payload.data.map(item => ({
      name: item.tradingsymbol,
      source: "Zerodha",
      type: "Equity",
      units: Number(item.quantity || 0),
      avgCost: Number(item.average_price || 0),
      price: Number(item.last_price || 0),
      exchange: item.exchange,
      isin: item.isin,
      pnl: Number(item.pnl || 0)
    }))
  };
}

async function generateGrowwAccessToken() {
  if (!groww.apiKey || !groww.apiSecret) {
    return {
      configured: Boolean(groww.accessToken),
      connected: Boolean(groww.accessToken),
      message: groww.accessToken
        ? "Groww access token is already configured in .env"
        : "Add GROWW_ACCESS_TOKEN, or add GROWW_API_KEY and GROWW_API_SECRET to .env"
    };
  }

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const checksum = crypto
    .createHash("sha256")
    .update(`${groww.apiSecret}${timestamp}`)
    .digest("hex");

  const response = await fetch("https://api.groww.in/v1/token/api/access", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${groww.apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-API-VERSION": "1.0"
    },
    body: JSON.stringify({
      key_type: "approval",
      checksum,
      timestamp
    })
  });

  const payload = await response.json();
  if (!response.ok || payload.status === "FAILURE" || !payload.token) {
    return {
      configured: true,
      connected: false,
      message: growwErrorMessage(payload, "Could not generate Groww access token. Approve the API key in Groww Cloud and try again.")
    };
  }

  fs.writeFileSync(growwSessionPath, JSON.stringify({
    access_token: payload.token,
    token_ref_id: payload.tokenRefId,
    session_name: payload.sessionName,
    expiry: payload.expiry,
    created_at: new Date().toISOString()
  }, null, 2));

  return {
    configured: true,
    connected: true,
    expiry: payload.expiry,
    message: "Groww access token generated."
  };
}

async function fetchGrowwHoldings() {
  const token = getGrowwAccessToken();
  if (!token) {
    return {
      configured: Boolean(groww.accessToken || (groww.apiKey && groww.apiSecret)),
      connected: false,
      holdings: [],
      message: "Add a Groww access token, or generate one from API key and secret first."
    };
  }

  const holdingsResponse = await growwGet("https://api.groww.in/v1/holdings/user", token);
  if (!holdingsResponse.ok || holdingsResponse.payload.status === "FAILURE") {
    return {
      configured: true,
      connected: false,
      holdings: [],
      message: growwErrorMessage(holdingsResponse.payload, "Could not fetch Groww holdings. Check subscription and token.")
    };
  }

  const rawHoldings = holdingsResponse.payload.payload?.holdings || [];
  const ltpMap = await fetchGrowwLtp(rawHoldings, token);

  return {
    configured: true,
    connected: true,
    syncedAt: new Date().toISOString(),
    holdings: rawHoldings.map(item => {
      const exchange = item.exchange || "NSE";
      const symbol = item.trading_symbol;
      const ltp = ltpMap[`${exchange}_${symbol}`] ?? ltpMap[`NSE_${symbol}`] ?? ltpMap[`BSE_${symbol}`] ?? null;
      return {
        name: symbol,
        source: "Groww",
        type: "Equity",
        units: Number(item.quantity || 0),
        avgCost: Number(item.average_price || 0),
        price: ltp === null ? null : Number(ltp),
        exchange,
        isin: item.isin,
        priceSource: ltp === null ? "unavailable" : "groww_ltp"
      };
    })
  };
}

async function fetchGrowwLtp(rawHoldings, token) {
  const symbols = rawHoldings
    .map(item => `${item.exchange || "NSE"}_${item.trading_symbol}`)
    .filter(Boolean);
  const result = {};

  for (let index = 0; index < symbols.length; index += 50) {
    const batch = symbols.slice(index, index + 50);
    const url = new URL("https://api.groww.in/v1/live-data/ltp");
    url.searchParams.set("segment", "CASH");
    url.searchParams.set("exchange_symbols", batch.join(","));
    const response = await growwGet(url.toString(), token);
    if (response.ok && response.payload.status !== "FAILURE") {
      Object.assign(result, response.payload.payload || {});
    }
  }

  return result;
}

async function growwGet(url, token) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "X-API-VERSION": "1.0"
    }
  });
  return { ok: response.ok, payload: await response.json() };
}

function getGrowwAccessToken() {
  if (groww.accessToken) return groww.accessToken;
  if (!fs.existsSync(growwSessionPath)) return "";
  return JSON.parse(fs.readFileSync(growwSessionPath, "utf8")).access_token || "";
}

function growwErrorMessage(payload, fallback) {
  return payload?.error?.message || payload?.message || fallback;
}

function readSession() {
  if (!fs.existsSync(sessionPath)) return null;
  return JSON.parse(fs.readFileSync(sessionPath, "utf8"));
}

function writeSession(session) {
  fs.writeFileSync(sessionPath, JSON.stringify(session, null, 2));
}

function serveStatic(pathname, res) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(rootDir, safePath));
  if (!filePath.startsWith(rootDir)) return sendText(res, "Not found", 404);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return sendText(res, "Not found", 404);

  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8"
  };
  res.writeHead(200, { "Content-Type": types[path.extname(filePath)] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
}

function serveMessage(res, title, message) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${escapeHtml(title)}</title>
        <link rel="stylesheet" href="/styles.css" />
      </head>
      <body class="auth-page">
        <main class="auth-card">
          <h1>${escapeHtml(title)}</h1>
          <p>${escapeHtml(message)}</p>
          <a href="/">Back to Portfolio Hub</a>
        </main>
      </body>
    </html>`);
}

function sendJson(res, payload, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function sendText(res, payload, status = 200) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(payload);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
