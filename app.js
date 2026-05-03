const sampleHoldings = [
  { name: "Parag Parikh Flexi Cap", source: "Groww", type: "Mutual Fund", units: 128.42, avgCost: 62.4, price: 82.18 },
  { name: "Nifty 50 Index Fund", source: "Groww", type: "Mutual Fund", units: 311.8, avgCost: 178.6, price: 214.9 },
  { name: "HDFC Bank", source: "Groww", type: "Equity", units: 28, avgCost: 1472, price: 1684 },
  { name: "Tata Motors", source: "Groww", type: "Equity", units: 36, avgCost: 712, price: 928 },
  { name: "Smallcase - Quality Smart Beta", source: "Zerodha", type: "Equity", units: 1, avgCost: 86500, price: 101240 },
  { name: "Smallcase - Electric Mobility", source: "Zerodha", type: "Equity", units: 1, avgCost: 42400, price: 39580 },
  { name: "Apple", source: "IBKR", type: "International", units: 8, avgCost: 164, price: 188 },
  { name: "Vanguard S&P 500 ETF", source: "IBKR", type: "International", units: 5, avgCost: 422, price: 481 }
];

const seedHoldings = [];

const news = [
  {
    tag: "HDFC Bank",
    title: "Banking earnings and credit growth remain key watch items",
    body: "Surface bank-specific news beside your holdings so you can quickly separate company events from market noise."
  },
  {
    tag: "Mutual Funds",
    title: "NAV refresh pipeline planned through AMFI",
    body: "The app can use AMFI for scheme NAV updates after your Groww units are imported from statements or CAS files."
  },
  {
    tag: "IBKR",
    title: "International positions can start with statement imports",
    body: "Real-time quotes may need subscriptions, but portfolio tracking can begin with activity statements and delayed prices."
  }
];

const connections = [
  { name: "Groww", status: "Priority", body: "Manual statement/CAS import first; paid API optional later if you want automatic sync." },
  { name: "Zerodha", status: "API-ready", body: "Kite can fetch demat holdings. This prototype keeps smallcase grouping as a mapping layer." },
  { name: "IBKR", status: "Planned", body: "Activity statement import first. Client Portal API can be added for deeper automation." }
];

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});

const usdToInr = 83;
const apiBase = location.protocol === "file:" ? "http://localhost:8787" : "";
let holdings = loadHoldings();
const holdingSort = { key: "value", direction: "desc" };

function loadHoldings() {
  const stored = localStorage.getItem("portfolio-hub-holdings");
  return stored ? JSON.parse(stored) : cloneSeedHoldings();
}

function cloneSeedHoldings() {
  return seedHoldings.map(item => ({ ...item }));
}

function saveHoldings() {
  localStorage.setItem("portfolio-hub-holdings", JSON.stringify(holdings));
}

function valueOf(item) {
  const multiplier = item.source === "IBKR" ? usdToInr : 1;
  const price = currentPrice(item);
  return price === null ? 0 : item.units * price * multiplier;
}

function costOf(item) {
  const multiplier = item.source === "IBKR" ? usdToInr : 1;
  return item.units * item.avgCost * multiplier;
}

function formatMoney(value) {
  return currency.format(value);
}

function formatNumber(value, maximumFractionDigits = 3) {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits
  }).format(Number(value || 0));
}

function formatPrice(value, prefix) {
  return `${prefix}${formatNumber(value, 3)}`;
}

function currentPrice(item) {
  const price = Number(item.price);
  return Number.isFinite(price) && price > 0 ? price : null;
}

function render() {
  const total = holdings.reduce((sum, item) => sum + valueOf(item), 0);
  const cost = holdings.reduce((sum, item) => sum + costOf(item), 0);
  const gain = total - cost;
  const buckets = totalsBy("type");

  document.getElementById("totalValue").textContent = formatMoney(total);
  document.getElementById("totalGain").textContent = `${gain >= 0 ? "+" : ""}${formatMoney(gain)} all-time P&L`;
  document.getElementById("equityValue").textContent = formatMoney((buckets.Equity || 0));
  document.getElementById("mfValue").textContent = formatMoney((buckets["Mutual Fund"] || 0));
  document.getElementById("intlValue").textContent = formatMoney((buckets.International || 0));

  renderAllocation(total, buckets);
  renderConnections();
  renderFilterOptions();
  renderTables(total);
  renderNews();
  renderInsights(total);
  renderZerodhaStatus();
  renderGrowwStatus();
}

function totalsBy(key) {
  return holdings.reduce((map, item) => {
    map[item[key]] = (map[item[key]] || 0) + valueOf(item);
    return map;
  }, {});
}

function renderAllocation(total, buckets) {
  const colors = {
    Equity: "var(--green)",
    "Mutual Fund": "var(--teal)",
    International: "var(--blue)"
  };
  const entries = Object.entries(buckets);
  let cursor = 0;
  const gradient = entries.map(([type, value]) => {
    const start = cursor;
    const size = total ? (value / total) * 100 : 0;
    cursor += size;
    return `${colors[type] || "var(--gold)"} ${start}% ${cursor}%`;
  }).join(", ");

  document.getElementById("allocationDonut").style.background = `conic-gradient(${gradient})`;
  document.getElementById("allocationLegend").innerHTML = entries.map(([type, value]) => {
    const weight = total ? Math.round((value / total) * 100) : 0;
    return `
      <div class="legend-row">
        <span class="swatch" style="background:${colors[type] || "var(--gold)"}"></span>
        <strong>${type}</strong>
        <span>${weight}%</span>
      </div>
    `;
  }).join("");

  const maxWeight = Math.max(...entries.map(([, value]) => total ? value / total : 0));
  document.getElementById("allocationStatus").textContent = maxWeight > 0.65 ? "Concentrated" : "Balanced";
}

function compareHoldings(a, b, total) {
  const direction = holdingSort.direction === "asc" ? 1 : -1;
  const aValue = sortKeyValue(a, holdingSort.key, total);
  const bValue = sortKeyValue(b, holdingSort.key, total);

  if (aValue === bValue) return 0;
  return aValue < bValue ? -1 * direction : 1 * direction;
}

function sortKeyValue(item, key, total) {
  if (key === "name" || key === "source" || key === "type") {
    return String(item[key] || "").toLowerCase();
  }

  if (key === "units") {
    return Number(item.units || 0);
  }

  if (key === "avgCost") {
    return Number(item.avgCost || 0);
  }

  if (key === "price") {
    return currentPrice(item) ?? -Infinity;
  }

  if (key === "value") {
    return valueOf(item);
  }

  if (key === "gain") {
    const gain = currentPrice(item) === null ? -Infinity : valueOf(item) - costOf(item);
    return gain;
  }

  if (key === "weight") {
    return total ? valueOf(item) / total : 0;
  }

  return 0;
}

function renderHoldingSummary(filtered, total) {
  const invested = filtered.reduce((sum, item) => sum + costOf(item), 0);
  const current = total;
  const returns = current - invested;
  const returnsPct = invested ? (returns / invested) * 100 : 0;
  const xirr = calculatePortfolioXirr(filtered);

  document.getElementById("holdingInvested").textContent = formatMoney(invested);
  document.getElementById("holdingCurrentValue").textContent = formatMoney(current);
  document.getElementById("holdingReturns").textContent = `${returns >= 0 ? "+" : ""}${formatMoney(returns)} (${returnsPct >= 0 ? "+" : ""}${formatPercent(returnsPct)})`;
  document.getElementById("holdingXirr").textContent = xirr === null ? "N/A" : formatPercent(xirr);
}

function calculatePortfolioXirr(items) {
  const weighted = items
    .map(item => ({
      xirr: normalizeXirr(item.xirr),
      weight: valueOf(item)
    }))
    .filter(item => Number.isFinite(item.xirr) && item.weight > 0);

  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
  if (!totalWeight) return null;
  return weighted.reduce((sum, item) => sum + item.xirr * item.weight, 0) / totalWeight;
}

function normalizeXirr(value) {
  if (value == null || value === "") return NaN;
  if (typeof value === "number") return value;
  const normalized = String(value).replaceAll("%", "").trim();
  return Number(normalized) / 100;
}

function formatPercent(value) {
  return `${formatNumber(Math.abs(value) * 100, 2)}%`;
}

function updateSortIndicators() {
  document.querySelectorAll("#holdings th.sortable").forEach(th => {
    const indicator = th.querySelector(".sort-indicator");
    if (!indicator) return;
    if (th.dataset.sortKey === holdingSort.key) {
      indicator.textContent = holdingSort.direction === "asc" ? "▲" : "▼";
    } else {
      indicator.textContent = "";
    }
  });
}

function initHoldingSortHeaders() {
  document.querySelectorAll("#holdings th.sortable").forEach(th => {
    th.addEventListener("click", () => {
      const key = th.dataset.sortKey;
      if (!key) return;
      if (holdingSort.key === key) {
        holdingSort.direction = holdingSort.direction === "asc" ? "desc" : "asc";
      } else {
        holdingSort.key = key;
        holdingSort.direction = "desc";
      }
      render();
    });
  });
}

function renderConnections() {
  document.getElementById("connectList").innerHTML = connections.map(item => `
    <div class="connect-item">
      <strong>${item.name} <span class="badge">${item.status}</span></strong>
      <p>${item.body}</p>
    </div>
  `).join("");
}

function renderTables(total) {
  const sourceFilter = document.getElementById("sourceFilter")?.value || "all";
  const typeFilter = document.getElementById("typeFilter")?.value || "all";
  const filtered = holdings.filter(item => {
    return (sourceFilter === "all" || item.source === sourceFilter) &&
      (typeFilter === "all" || item.type === typeFilter);
  });

  const filteredTotal = filtered.reduce((sum, item) => sum + valueOf(item), 0);
  const sorted = [...filtered].sort((a, b) => compareHoldings(a, b, filteredTotal));

  document.getElementById("watchlistRows").innerHTML = holdings.length
    ? [...holdings].sort((a, b) => valueOf(b) - valueOf(a)).map(row => tableSummaryRow(row, total)).join("")
    : emptyRow("No holdings synced yet", 6);
  document.getElementById("holdingRows").innerHTML = filtered.length
    ? sorted.map(row => tableDetailRow(row, filteredTotal)).join("")
    : emptyRow("No holdings match this filter", 9);

  renderHoldingSummary(filtered, filteredTotal);
  updateSortIndicators();
  renderHoldingsCount(filtered.length, holdings.length, sourceFilter, typeFilter);
}

function emptyRow(message, colspan) {
  return `<tr><td colspan="${colspan}" class="empty-cell">${message}</td></tr>`;
}

function renderFilterOptions() {
  const sourceFilter = document.getElementById("sourceFilter");
  const typeFilter = document.getElementById("typeFilter");
  if (!sourceFilter || !typeFilter) return;

  const selectedSource = sourceFilter.value;
  const selectedType = typeFilter.value;
  const sources = countBy("source");
  const types = countBy("type");

  sourceFilter.innerHTML = [
    optionHtml("all", `All sources (${holdings.length})`),
    ...Object.entries(sources).sort(([a], [b]) => a.localeCompare(b)).map(([source, count]) => optionHtml(source, `${source} (${count})`))
  ].join("");

  typeFilter.innerHTML = [
    optionHtml("all", `All assets (${holdings.length})`),
    ...Object.entries(types).sort(([a], [b]) => a.localeCompare(b)).map(([type, count]) => optionHtml(type, `${type} (${count})`))
  ].join("");

  sourceFilter.value = sourceFilter.querySelector(`option[value="${cssEscape(selectedSource)}"]`) ? selectedSource : "all";
  typeFilter.value = typeFilter.querySelector(`option[value="${cssEscape(selectedType)}"]`) ? selectedType : "all";
}

function renderHoldingsCount(visible, total, sourceFilter, typeFilter) {
  const count = document.getElementById("holdingsCount");
  if (!count) return;

  const sourceText = sourceFilter === "all" ? "all sources" : sourceFilter;
  const typeText = typeFilter === "all" ? "all assets" : typeFilter;
  count.textContent = `Showing ${visible} of ${total} holdings - ${sourceText}, ${typeText}`;
}

function countBy(key) {
  return holdings.reduce((map, item) => {
    map[item[key]] = (map[item[key]] || 0) + 1;
    return map;
  }, {});
}

function optionHtml(value, label) {
  return `<option value="${escapeAttribute(value)}">${label}</option>`;
}

function escapeAttribute(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

function cssEscape(value) {
  return String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function tableSummaryRow(item, total) {
  const value = valueOf(item);
  const gain = currentPrice(item) === null ? null : value - costOf(item);
  return `
    <tr>
      <td><strong>${item.name}</strong></td>
      <td>${item.source}</td>
      <td>${item.type}</td>
      <td>${currentPrice(item) === null ? "--" : formatMoney(value)}</td>
      <td class="${gain === null ? "" : gain >= 0 ? "positive" : "negative"}">${gain === null ? "Price unavailable" : `${gain >= 0 ? "+" : ""}${formatMoney(gain)}`}</td>
      <td>${total ? Math.round((value / total) * 100) : 0}%</td>
    </tr>
  `;
}

function tableDetailRow(item, filteredTotal) {
  const value = valueOf(item);
  const gain = currentPrice(item) === null ? null : value - costOf(item);
  const quotePrefix = item.source === "IBKR" ? "$" : "Rs ";
  const price = currentPrice(item);
  const weight = filteredTotal ? Math.round((value / filteredTotal) * 100) : 0;
  return `
    <tr>
      <td><strong>${item.name}</strong></td>
      <td>${item.source}</td>
      <td>${item.type}</td>
      <td>${formatNumber(item.units, item.type === "Mutual Fund" ? 3 : 0)}</td>
      <td>${formatPrice(item.avgCost, quotePrefix)}</td>
      <td>${price === null ? "--" : formatPrice(price, quotePrefix)}</td>
      <td>${price === null ? "--" : formatMoney(value)}</td>
      <td class="${gain === null ? "" : gain >= 0 ? "positive" : "negative"}">${gain === null ? "Price unavailable" : `${gain >= 0 ? "+" : ""}${formatMoney(gain)}`}</td>
      <td>${price === null ? "--" : `${weight}%`}</td>
    </tr>
  `;
}

function renderNews() {
  document.getElementById("newsList").innerHTML = news.map(item => `
    <article class="news-item">
      <strong>${item.title}</strong>
      <span class="badge">${item.tag}</span>
      <p>${item.body}</p>
    </article>
  `).join("");
}

function renderInsights(total) {
  if (!holdings.length) {
    document.getElementById("insightList").innerHTML = `
      <article class="insight-item">
        <strong>No holdings synced yet</strong>
        <span class="badge">Setup</span>
        <p>Connect Zerodha or Groww from Imports to start seeing portfolio checks.</p>
      </article>
    `;
    return;
  }

  const bySource = totalsBy("source");
  const byType = totalsBy("type");
  const topHolding = [...holdings].sort((a, b) => valueOf(b) - valueOf(a))[0];
  const insights = [
    {
      title: "Groww is your primary data source",
      tag: "Build order",
      body: `Groww currently represents ${total ? Math.round(((bySource.Groww || 0) / total) * 100) : 0}% of the priced portfolio. Mutual funds still need CAS or statement import.`
    },
    {
      title: "Smallcase needs a grouping layer",
      tag: "Zerodha",
      body: "Zerodha can show securities, but the app should preserve your basket context so you can review each smallcase as a strategy."
    },
    {
      title: "International allocation is visible",
      tag: "IBKR",
      body: `The prototype converts IBKR positions at Rs ${usdToInr}/USD. Later we can store daily FX rates and show INR and USD views.`
    },
    {
      title: "Concentration check",
      tag: "Risk",
      body: `${topHolding.name} is the largest priced holding at ${total ? Math.round((valueOf(topHolding) / total) * 100) : 0}% of the portfolio. The final app can alert you when any holding or fund crosses your chosen limit.`
    },
    {
      title: "Mutual fund pricing source",
      tag: "AMFI",
      body: `Mutual funds are ${total ? Math.round(((byType["Mutual Fund"] || 0) / total) * 100) : 0}% of the priced portfolio. AMFI is useful for latest NAV, while Groww/CAS gives your actual units.`
    }
  ];

  document.getElementById("insightList").innerHTML = insights.map(item => `
    <article class="insight-item">
      <strong>${item.title}</strong>
      <span class="badge">${item.tag}</span>
      <p>${item.body}</p>
    </article>
  `).join("");
}

document.querySelectorAll(".nav button, [data-view-jump]").forEach(button => {
  button.addEventListener("click", () => {
    const target = button.dataset.view || button.dataset.viewJump;
    showView(target);
  });
});

document.getElementById("holdingForm").addEventListener("submit", event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target).entries());
  holdings.push({
    name: data.name,
    source: data.source,
    type: data.type,
    units: Number(data.units),
    avgCost: Number(data.avgCost),
    price: Number(data.price)
  });
  saveHoldings();
  event.target.reset();
  render();
});

document.getElementById("sourceFilter").addEventListener("change", render);
document.getElementById("typeFilter").addEventListener("change", render);
initHoldingSortHeaders();

document.getElementById("seedDataBtn").addEventListener("click", () => {
  holdings = sampleHoldings.map(item => ({ ...item }));
  saveHoldings();
  render();
});

document.getElementById("clearDataBtn").addEventListener("click", () => {
  holdings = [];
  saveHoldings();
  render();
});

document.getElementById("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ holdings }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "portfolio-hub-data.json";
  link.click();
  URL.revokeObjectURL(url);
});

document.getElementById("connectZerodhaBtn").addEventListener("click", () => {
  location.href = `${apiBase}/auth/zerodha/start`;
});

document.getElementById("syncZerodhaBtn").addEventListener("click", async () => {
  await syncZerodhaHoldings();
});

document.getElementById("connectGrowwBtn").addEventListener("click", async () => {
  await generateGrowwToken();
});

document.getElementById("syncGrowwBtn").addEventListener("click", async () => {
  await syncGrowwHoldings();
});

document.getElementById("downloadMfTemplateBtn").addEventListener("click", () => {
  downloadMfTemplate();
});

document.getElementById("syncMfStatementBtn").addEventListener("click", async () => {
  await syncMutualFundStatement();
});

document.getElementById("importMfBtn").addEventListener("click", () => {
  document.getElementById("mfCsvInput").click();
});

document.getElementById("mfCsvInput").addEventListener("change", async event => {
  await importMutualFundCsv(event.target.files[0]);
  event.target.value = "";
});

async function renderZerodhaStatus() {
  const statusCard = document.getElementById("zerodhaStatus");
  if (!statusCard) return;

  try {
    const response = await fetch(`${apiBase}/api/config/status`);
    const payload = await response.json();
    const zerodha = payload.zerodha;
    const description = zerodha.configured
      ? zerodha.connected
        ? `Connected for today. API key ends with ${zerodha.apiKeySuffix}.`
        : `Configured. Redirect URL: ${zerodha.redirectUrl}`
      : "Backend is running, but .env does not have your Zerodha API key and secret yet.";

    statusCard.querySelector("p").textContent = description;
    document.getElementById("connectZerodhaBtn").disabled = !zerodha.configured;
    document.getElementById("syncZerodhaBtn").disabled = !zerodha.connected;
  } catch {
    statusCard.querySelector("p").textContent = "Start the local backend with: node server.js";
    document.getElementById("connectZerodhaBtn").disabled = true;
    document.getElementById("syncZerodhaBtn").disabled = true;
  }
}

async function renderGrowwStatus() {
  const statusCard = document.getElementById("growwStatus");
  if (!statusCard) return;

  try {
    const response = await fetch(`${apiBase}/api/config/status`);
    const payload = await response.json();
    const groww = payload.groww;
    const description = groww.configured
      ? groww.connected
        ? `Connected. Token ends with ${groww.tokenSuffix}.`
        : groww.mode === "api_key_secret"
          ? `API key configured. Generate a daily token after approval in Groww.`
          : "Configured, but token is not active."
      : "Add GROWW_ACCESS_TOKEN to .env, or add GROWW_API_KEY and GROWW_API_SECRET.";

    statusCard.querySelector("p").textContent = description;
    document.getElementById("connectGrowwBtn").disabled = !(groww.mode === "api_key_secret");
    document.getElementById("syncGrowwBtn").disabled = !groww.connected;
  } catch {
    statusCard.querySelector("p").textContent = "Start the local backend with: node server.js";
    document.getElementById("connectGrowwBtn").disabled = true;
    document.getElementById("syncGrowwBtn").disabled = true;
  }
}

async function generateGrowwToken() {
  const statusCard = document.getElementById("growwStatus");
  statusCard.querySelector("p").textContent = "Generating Groww token...";

  try {
    const response = await fetch(`${apiBase}/api/groww/token`, { method: "POST" });
    const payload = await response.json();
    statusCard.querySelector("p").textContent = payload.message || (payload.connected ? "Groww connected." : "Groww token generation failed.");
    await renderGrowwStatus();
  } catch {
    statusCard.querySelector("p").textContent = "Could not generate Groww token. Check that the backend is running.";
  }
}

async function syncGrowwHoldings() {
  const statusCard = document.getElementById("growwStatus");
  statusCard.querySelector("p").textContent = "Syncing Groww stock holdings...";

  try {
    const response = await fetch(`${apiBase}/api/groww/holdings`);
    const payload = await response.json();
    if (!payload.connected) {
      statusCard.querySelector("p").textContent = payload.message || "Connect Groww first.";
      return;
    }

    holdings = [
      ...holdings.filter(item => item.source !== "Groww"),
      ...payload.holdings
    ];
    saveHoldings();
    render();
    showView("holdings");
    statusCard.querySelector("p").textContent = `Synced ${payload.holdings.length} Groww stock holdings.`;
  } catch {
    statusCard.querySelector("p").textContent = "Could not sync Groww. Check subscription, token, and backend.";
  }
}

async function syncZerodhaHoldings() {
  const statusCard = document.getElementById("zerodhaStatus");
  statusCard.querySelector("p").textContent = "Syncing Zerodha holdings...";

  try {
    const response = await fetch(`${apiBase}/api/zerodha/holdings`);
    const payload = await response.json();
    if (!payload.connected) {
      statusCard.querySelector("p").textContent = payload.message || "Connect Zerodha first.";
      return;
    }

    holdings = [
      ...holdings.filter(item => item.source !== "Zerodha"),
      ...payload.holdings
    ];
    saveHoldings();
    render();
    showView("holdings");
    statusCard.querySelector("p").textContent = `Synced ${payload.holdings.length} Zerodha holdings.`;
  } catch {
    statusCard.querySelector("p").textContent = "Could not sync Zerodha. Check that the backend is running.";
  }
}

function showView(target) {
  document.querySelectorAll(".view").forEach(view => view.classList.toggle("active", view.id === target));
  document.querySelectorAll(".nav button").forEach(nav => nav.classList.toggle("active", nav.dataset.view === target));
}

function downloadMfTemplate() {
  const csv = [
    "name,units,avgCost,price,folio,schemeCode",
    "Example Direct Growth Fund,100.25,42.10,51.35,123456,123456"
  ].join("\n");
  downloadText("portfolio-hub-mf-template.csv", csv, "text/csv");
}

async function syncMutualFundStatement() {
  const status = document.getElementById("mfImportStatus");
  status.textContent = "Loading converted MF statement...";

  try {
    const response = await fetch(`${apiBase}/data/mf-holdings.json`);
    if (!response.ok) {
      status.textContent = "Converted MF statement not found.";
      return;
    }

    const payload = await response.json();
    const imported = mergeMutualFundHoldings(payload.holdings || []);
    holdings = [
      ...holdings.filter(item => !(item.source === "Groww" && item.type === "Mutual Fund")),
      ...imported
    ];
    saveHoldings();
    render();
    showView("holdings");
    status.textContent = `Synced ${imported.length} mutual fund holdings from statement.`;
  } catch {
    status.textContent = "Could not load converted MF statement.";
  }
}

async function importMutualFundCsv(file) {
  const status = document.getElementById("mfImportStatus");
  if (!file) return;

  try {
    const text = await file.text();
    const rows = parseCsv(text);
    if (!rows.length) {
      status.textContent = "No rows found in CSV.";
      return;
    }

    const imported = mergeMutualFundHoldings(rows.map(rowToMutualFundHolding).filter(Boolean));
    if (!imported.length) {
      status.textContent = "No valid MF rows found. Use the template columns.";
      return;
    }

    holdings = [
      ...holdings.filter(item => !(item.source === "Groww" && item.type === "Mutual Fund")),
      ...imported
    ];
    saveHoldings();
    render();
    showView("holdings");
    status.textContent = `Imported ${imported.length} mutual fund holdings.`;
  } catch (error) {
    status.textContent = "Could not import CSV. Check the file format.";
  }
}

function rowToMutualFundHolding(row) {
  const name = firstValue(row, ["name", "scheme", "scheme name", "fund", "fund name"]);
  const units = parseNumber(firstValue(row, ["units", "unit", "balance units", "closing units"]));
  const avgCost = parseNumber(firstValue(row, ["avgcost", "avg cost", "average cost", "average nav", "purchase nav"]));
  const price = parseNumber(firstValue(row, ["price", "nav", "current nav", "latest nav"]));
  const investedValue = parseNumber(firstValue(row, ["invested", "invested value", "cost value", "amount invested"]));
  const currentValue = parseNumber(firstValue(row, ["current value", "market value", "value"]));

  if (!name || !units) return null;

  return {
    name,
    source: "Groww",
    type: "Mutual Fund",
    units,
    avgCost: avgCost || (investedValue ? investedValue / units : 0),
    price: price || (currentValue ? currentValue / units : null),
    folio: firstValue(row, ["folio", "folio number"]),
    schemeCode: firstValue(row, ["schemecode", "scheme code", "amfi code"]),
    priceSource: price ? "csv_nav" : currentValue ? "csv_current_value" : "missing"
  };
}

function parseCsv(text) {
  const rows = csvRows(text).filter(row => row.some(cell => cell.trim()));
  if (rows.length < 2) return [];
  const headers = rows[0].map(normalizeHeader);

  return rows.slice(1).map(cells => {
    return headers.reduce((row, header, index) => {
      row[header] = cells[index]?.trim() || "";
      return row;
    }, {});
  });
}

function csvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  row.push(cell);
  rows.push(row);
  return rows;
}

function normalizeHeader(value) {
  return value.trim().toLowerCase().replaceAll("_", " ").replace(/\s+/g, " ");
}

function firstValue(row, keys) {
  for (const key of keys) {
    const normalized = normalizeHeader(key);
    if (row[normalized]) return row[normalized];
  }
  return "";
}

function parseNumber(value) {
  const number = Number(String(value || "").replaceAll(",", "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function mergeMutualFundHoldings(holdings) {
  const grouped = new Map();

  for (const item of holdings) {
    if (item.source !== "Groww" || item.type !== "Mutual Fund") {
      grouped.set(Symbol(), item);
      continue;
    }

    const key = `${normalizeHeader(item.name)}|${item.source}|${item.type}`;
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, { ...item });
      continue;
    }

    const totalUnits = existing.units + item.units;
    const totalCost = (existing.avgCost || 0) * existing.units + (item.avgCost || 0) * item.units;
    const avgCost = totalUnits ? totalCost / totalUnits : existing.avgCost || item.avgCost;
    const price = currentPrice(item) !== null ? item.price : existing.price;
    const priceSource = existing.priceSource || item.priceSource;

    grouped.set(key, {
      ...existing,
      units: totalUnits,
      avgCost,
      price,
      schemeCode: existing.schemeCode || item.schemeCode,
      folio: existing.folio || item.folio,
      priceSource
    });
  }

  return [...grouped.values()];
}

function downloadText(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

render();
