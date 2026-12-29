import ExcelJS from "exceljs";
import { choices, fields, headers, requiredColumns, rowLimit } from "../../shared/rangeImport.mjs";

// Pass saved ranges (in inches) to export them in the same layout as the template.
export async function createTemplate(ranges = []) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Pricing", { views: [{ state: "frozen", ySplit: 1 }] });
  const help = book.addWorksheet("Instructions");
  sheet.addRow(headers);
  for (const rule of ranges) sheet.addRow(fields.map(name => rule[name] ?? ""));
  help.addRow(headers);
  help.addRow(["Window Door Type", "Single Door", "With Box", 16, 16, 17, 25, 1000, 3]);
  help.addRow(["Fibre Mesh", "", "", 30, 40, 36, 48, 2500, ""]);
  for (const tab of [sheet, help]) {
    tab.getRow(1).height = 28;
    tab.getRow(1).eachCell((cell, i) => {
      tab.getColumn(i).width = i === 1 ? 26 : 21;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF811B1E" } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
    });
    tab.getColumn(8).numFmt = '"₹"#,##0.00';
  }
  const notes = [
    "The two rows above are examples. Only the Pricing sheet is imported.",
    "Enter up to " + rowLimit + " ranges below the headers on Pricing. Keep the column order unchanged.",
    "Choose a mesh from the dropdown. Leave Door Type or Box Type blank to cover any type.",
    "Use inches for all four dimensions. A window matches when its width and height are both within the range, including both endpoints.",
    "Enter positive numbers with up to two decimal places. Enter prices in rupees without formulas.",
    "Feet Category is optional, for example 3 for 3 Feet. If ranges overlap, the smaller feet category is used.",
    "Each row creates a new range. The same product and size cannot be entered twice."
  ];
  notes.forEach((note, i) => {
    help.mergeCells("A" + (i + 5) + ":I" + (i + 5));
    help.getCell(i + 5, 1).value = note;
    help.getRow(i + 5).height = 22;
  });
  choices.forEach((list, i) => {
    const col = "ABC"[i];
    sheet.dataValidations.add(col + "2:" + col + (rowLimit + 1), {
      type: "list", allowBlank: i !== 0, formulae: ['"' + list.join(",") + '"'],
      showErrorMessage: true, errorTitle: "Invalid choice", error: "Choose a value from the list."
    });
  });
  return book.xlsx.writeBuffer();
}

export async function readWorkbook(buffer) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new Error("Unable to open this workbook. Use an unprotected .xlsx file.");
  }
  const sheet = workbook.getWorksheet("Pricing") || workbook.worksheets[0];
  const matches = (name, i) => {
    const text = sheet.getCell(1, i + 1).text.trim().toLowerCase();
    return text === name.toLowerCase() || (i >= requiredColumns && !text);
  };
  if (!sheet || !headers.every(matches)) {
    throw new Error("Column headers do not match. Use the downloaded Excel template.");
  }
  const rows = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    if (row.cellCount > headers.length) {
      row.eachCell((cell, col) => {
        if (col > headers.length && cell.text.trim()) throw new Error("Unexpected extra column in row " + index + ".");
      });
    }
    const cells = headers.map((_, i) => {
      const cell = row.getCell(i + 1);
      if (cell.value == null) return "";
      if (typeof cell.value === "number" || typeof cell.value === "string") return cell.value;
      throw new Error("Use plain text or numbers in " + cell.address + ". Remove formulas and other cell types.");
    });
    if (cells.some(c => String(c).trim())) rows.push({ row: index, cells });
    if (rows.length > rowLimit) throw new Error("Upload at most " + rowLimit + " ranges per file.");
  });
  return rows;
}
