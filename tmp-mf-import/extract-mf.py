import csv
import json
from datetime import datetime, timezone
from pathlib import Path

from openpyxl import load_workbook


def normalize(value):
    return " ".join(str(value or "").strip().lower().replace("_", " ").split())


def text(value):
    return "" if value is None else str(value).strip()


def number(value):
    if value is None:
        return 0
    if isinstance(value, (int, float)):
        return float(value)
    cleaned = "".join(ch for ch in str(value) if ch.isdigit() or ch in ".-")
    return float(cleaned) if cleaned else 0


def rounded(value):
    return round(float(value), 6)


input_path = Path("/Users/soumit/Downloads/Mutual_Funds_7538286978_03-05-2026_03-05-2026.xlsx")
output_dir = Path("/Users/soumit/Documents/Projects/portfolio-hub/data")
output_json = output_dir / "mf-holdings.json"
output_csv = output_dir / "mf-holdings-import.csv"

wb = load_workbook(input_path, data_only=True, read_only=True)
ws = wb["Holdings"]

header_row = None
header_index = 0
headers = []
for row_index, row in enumerate(ws.iter_rows(values_only=True), start=1):
    normalized = [normalize(cell) for cell in row]
    if "scheme name" in normalized and "units" in normalized and "current value" in normalized:
        header_row = row
        header_index = row_index
        headers = normalized
        break

if not headers:
    raise RuntimeError("Could not find the mutual fund holdings header row.")

holdings = []
for row in ws.iter_rows(min_row=header_index + 1, values_only=True):
    item = dict(zip(headers, row))
    name = text(item.get("scheme name"))
    units = number(item.get("units"))
    invested_value = number(item.get("invested value"))
    current_value = number(item.get("current value"))
    if not name or not units or not current_value:
        continue

    holdings.append({
        "name": name,
        "source": "Groww",
        "type": "Mutual Fund",
        "units": units,
        "avgCost": rounded(invested_value / units),
        "price": rounded(current_value / units),
        "folio": text(item.get("folio no.")),
        "schemeCode": "",
        "category": text(item.get("category")),
        "subCategory": text(item.get("sub-category")),
        "amc": text(item.get("amc")),
        "sourceFile": "Groww MF statement",
        "priceSource": "statement_current_value"
    })

output_dir.mkdir(parents=True, exist_ok=True)
output_json.write_text(json.dumps({
    "sourceFile": input_path.name,
    "importedAt": datetime.now(timezone.utc).isoformat(),
    "holdings": holdings,
}, indent=2))

with output_csv.open("w", newline="") as file:
    writer = csv.writer(file)
    writer.writerow(["name", "units", "avgCost", "price", "folio", "schemeCode"])
    for item in holdings:
        writer.writerow([item["name"], item["units"], item["avgCost"], item["price"], item["folio"], item["schemeCode"]])

print(json.dumps({
    "count": len(holdings),
    "totalInvested": rounded(sum(item["units"] * item["avgCost"] for item in holdings)),
    "totalCurrent": rounded(sum(item["units"] * item["price"] for item in holdings)),
    "outputJson": str(output_json),
    "outputCsv": str(output_csv),
}, indent=2))
