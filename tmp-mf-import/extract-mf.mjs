import fs from "node:fs/promises";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const inputPath = "/Users/soumit/Downloads/Mutual_Funds_7538286978_03-05-2026_03-05-2026.xlsx";
const outputJson = "/Users/soumit/Documents/Projects/portfolio-hub/data/mf-holdings.json";
const outputCsv = "/Users/soumit/Documents/Projects/portfolio-hub/data/mf-holdings-import.csv";

const input = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(input);

const inspected = await workbook.inspect({
  kind: "table",
  range: "Holdings!A21:K200",
  include: "values",
  tableMaxRows: 180,
  tableMaxCols: 11
});

const payload = JSON.parse(inspected.ndjson);
const rows = payload.values;
console.log(JSON.stringify(rows.slice(0, 6), null, 2));
const headers = rows[0].map(normalize);

const holdings = rows.slice(2)
  .map(cells => rowToHolding(headers, cells))
  .filter(Boolean);

await fs.mkdir("/Users/soumit/Documents/Projects/portfolio-hub/data", { recursive: true });
await fs.writeFile(outputJson, JSON.stringify({
  sourceFile: "Mutual_Funds_7538286978_03-05-2026_03-05-2026.xlsx",
  importedAt: new Date().toISOString(),
  holdings
}, null, 2));

const csvRows = [
  ["name", "units", "avgCost", "price", "folio", "schemeCode"],
  ...holdings.map(item => [item.name, item.units, item.avgCost, item.price, item.folio || "", item.schemeCode || ""])
];
await fs.writeFile(outputCsv, csvRows.map(row => row.map(csvCell).join(",")).join("\n"));

console.log(JSON.stringify({
  count: holdings.length,
  totalInvested: round(holdings.reduce((sum, item) => sum + item.units * item.avgCost, 0)),
  totalCurrent: round(holdings.reduce((sum, item) => sum + item.units * item.price, 0)),
  outputJson,
  outputCsv
}, null, 2));

function rowToHolding(headers, cells) {
  const row = Object.fromEntries(headers.map((header, index) => [header, cells[index]]));
  const name = text(row["scheme name"]);
  const units = number(row.units);
  const investedValue = number(row["invested value"]);
  const currentValue = number(row["current value"]);

  if (!name || !units || !currentValue) return null;

  return {
    name,
    source: "Groww",
    type: "Mutual Fund",
    units,
    avgCost: round(investedValue / units),
    price: round(currentValue / units),
    folio: text(row["folio no."]),
    category: text(row.category),
    subCategory: text(row["sub-category"]),
    amc: text(row.amc),
    sourceFile: "Groww MF statement",
    priceSource: "statement_current_value"
  };
}

function normalize(value) {
  return String(value || "").trim().toLowerCase().replaceAll("_", " ").replace(/\s+/g, " ");
}

function text(value) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function number(value) {
  const parsed = Number(String(value ?? "").replaceAll(",", "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function round(value) {
  return Math.round(value * 1000000) / 1000000;
}

function csvCell(value) {
  const textValue = String(value ?? "");
  if (/[",\n\r]/.test(textValue)) return `"${textValue.replaceAll('"', '""')}"`;
  return textValue;
}
