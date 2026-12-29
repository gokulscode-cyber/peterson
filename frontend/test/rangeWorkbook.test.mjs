import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { createTemplate, readWorkbook } from "../src/rangeWorkbook.mjs";
import { reviewRows } from "../../shared/rangeImport.mjs";

test("saved ranges export in the layout that can be imported again", async () => {
  const saved = [
    { code: "A", meshType: "Main Door Type", doorType: "", boxType: "", dimensionUnit: "in", minWidth: 16, minHeight: 44, maxWidth: 17, maxHeight: 48, price: 4000 },
    { code: "B", meshType: "Fibre Mesh", doorType: "Single Door", boxType: "With Box", dimensionUnit: "in", minWidth: 16, minHeight: 16, maxWidth: 17, maxHeight: 25, price: 1000.5, feetCategory: 3 }
  ];
  const rows = reviewRows(await readWorkbook(await createTemplate(saved)), []);
  assert.deepEqual(rows.map(r => ({ ...r.rule })), saved.map(({ code, ...rule }) => rule));
});

test("Excel range template imports only the pricing sheet, retaining row numbers", async () => {
  const book = new ExcelJS.Workbook();
  const bytes = await createTemplate();
  assert.deepEqual(await readWorkbook(bytes), []);
  await book.xlsx.load(bytes);
  const sheet = book.getWorksheet("Pricing");
  assert.equal(sheet.getCell("A2").dataValidation.type, "list");
  sheet.getRow(2).values = ["Fibre Mesh", "", "", 16, 25, 17, 30, 1000];
  sheet.getRow(5).values = ["pleated type", "Single Door", "", 45, 45, 48, 48, 1250.55, 4];
  const rows = await readWorkbook(await book.xlsx.writeBuffer());
  const results = reviewRows(rows, []);
  assert.deepEqual(results.map(r => r.row), [2, 5]);
  assert.equal(results[0].rule.boxType, "");
  assert.equal(results[1].rule.meshType, "Pleated Type");
  assert.equal(results[1].rule.price, 1250.55);
  assert.equal(results[0].rule.feetCategory, undefined);
  assert.equal(results[1].rule.feetCategory, 4);
  const overlap = { row: 6, cells: ["Pleated Type", "Single Door", "", 46, 46, 50, 50, 1500] };
  assert.ok(!reviewRows([rows[1], overlap], []).some(r => r.error));
  assert.match(reviewRows([rows[1], { ...rows[1], row: 7 }], [])[1].error, /row 5/);
  assert.match(reviewRows([rows[1]], [results[1].rule])[0].error, /Already saved/);
  sheet.getCell("I1").value = null;
  sheet.getCell("I5").value = null;
  assert.equal(reviewRows(await readWorkbook(await book.xlsx.writeBuffer()), [])[1].rule.price, 1250.55);
  sheet.getCell("H5").value = { formula: "1+1", result: 2 };
  await assert.rejects(readWorkbook(await book.xlsx.writeBuffer()), /H5/);
  sheet.getCell("A1").value = "wrong header";
  await assert.rejects(readWorkbook(await book.xlsx.writeBuffer()), /headers/);
});
