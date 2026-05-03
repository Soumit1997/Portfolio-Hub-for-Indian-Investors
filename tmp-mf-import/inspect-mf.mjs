import fs from "node:fs/promises";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const inputPath = "/Users/soumit/Downloads/Mutual_Funds_7538286978_03-05-2026_03-05-2026.xlsx";
const input = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(input);

const sheets = workbook.worksheets.items.map(sheet => ({
  id: sheet.id,
  name: sheet.name,
  usedRange: sheet.usedRange?.address
}));

const previews = [];
for (const sheet of workbook.worksheets.items) {
  const range = `${sheet.name}!A1:O30`;
  const inspected = await workbook.inspect({
    kind: "table",
    range,
    include: "values",
    tableMaxRows: 30,
    tableMaxCols: 15
  });
  previews.push({ sheet: sheet.name, ndjson: inspected.ndjson });
}

await fs.writeFile("workbook-preview.json", JSON.stringify({ sheets, previews }, null, 2));
console.log(JSON.stringify(sheets, null, 2));
