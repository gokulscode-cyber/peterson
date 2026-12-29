import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { createTemplate, readWorkbook } from "../src/rangeWorkbook.mjs";
import { reviewRows } from "../../shared/rangeImport.mjs";

test("Excel range template imports only the pricing sheet, retaining row numbers", async () => {
  const book = new ExcelJS.Workbook();
  const bytes = await createTemplate();
  assert.deepEqual(await readWorkbook(bytes), []);
  await book.xlsx.load(bytes);
  const sheet = book.getWorksheet("Pricing");
  assert.equal(sheet.getCell("A2").dataValidation.type, "list");
  sheet.getRow(2).values = ["Fibre Mesh", "", "", 16, 25, 17, 30, 1000];
  sheet.getRow(5).values = ["pleated type", "Single Door", "", 45, 45, 48, 48, 1250.55];
  const rows = await readWorkbook(await book.xlsx.writeBuffer());
  const results = reviewRows(rows, []);
  assert.deepEqual(results.map(r => r.row), [2, 5]);
  assert.equal(results[0].rule.boxType, "");
  assert.equal(results[1].rule.meshType, "Pleated Type");
  assert.equal(results[1].rule.price, 1250.55);
  sheet.getCell("H5").value = { formula: "1+1", result: 2 };
  await assert.rejects(readWorkbook(await book.xlsx.writeBuffer()), /H5/);
  sheet.getCell("A1").value = "wrong header";
  await assert.rejects(readWorkbook(await book.xlsx.writeBuffer()), /headers/);
});
