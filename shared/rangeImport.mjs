import { meshes, doors, boxes, validLimits, rangeLabel, sameRange } from "./pricing.mjs";

export const rowLimit = 500;
export const headers = ["Mesh Type", "Door Type", "Box Type", "Min Width (in)", "Min Height (in)",
  "Max Width (in)", "Max Height (in)", "Total Price (₹)", "Feet Category"];
export const requiredColumns = 8; // Older templates have no Feet Category column.
export const choices = [meshes, doors, boxes];
export const fields = ["meshType", "doorType", "boxType", "minWidth", "minHeight", "maxWidth", "maxHeight", "price", "feetCategory"];

// Both the preview and the API consume the original cell values. Never trust a client-supplied price code.
export function reviewRows(rows, saved) {
  if (!Array.isArray(rows) || !rows.length || rows.length > rowLimit) {
    throw Object.assign(new Error("Provide 1 to " + rowLimit + " pricing rows."), { status: 400 });
  }
  const accepted = [];
  return rows.map((entry, index) => {
    const { row, cells } = entry || {};
    if (!Number.isInteger(row) || row < 2 || !Array.isArray(cells) || cells.length < requiredColumns || cells.length > headers.length) {
      return { row: index + 2, error: "Invalid row format." };
    }
    const rule = { dimensionUnit: "in" };
    for (const [i, value] of cells.entries()) {
      const text = typeof value === "string" ? value.trim() : value;
      if (i < choices.length) {
        const option = typeof text === "string" && choices[i].find(o => o.toLowerCase() === text.toLowerCase());
        if (!option && !(i > 0 && (text === "" || text == null))) {
          return { row, error: "Check " + headers[i] + ". Use a choice from the template." };
        }
        rule[fields[i]] = option || "";
      } else if (i < requiredColumns || (text !== "" && text != null)) {
        const n = typeof text === "number" ? text : typeof text === "string" && /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
        if (!(n > 0) || Math.round(n * 100) / 100 !== n || !Number.isSafeInteger(Math.round(n * 100) * 1000)) {
          return { row, error: headers[i] + " must be positive with up to two decimal places." };
        }
        rule[fields[i]] = n;
      }
    }
    if (!validLimits(rule)) return { row, error: "Maximum width and height must be at least the minimum." };
    if (saved.some(r => sameRange(r, rule))) return { row, error: "Already saved: " + rangeLabel(rule) + ". Edit that range instead." };
    const other = accepted.find(r => sameRange(r.rule, rule));
    if (other) return { row, error: "Same product and size as row " + other.row + "." };
    const result = { row, rule };
    accepted.push(result);
    return result;
  });
}
