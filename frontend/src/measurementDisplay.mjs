import { squareFeet as calculateArea, matchingRange, resolvePrice } from "../../shared/pricing.mjs";
export const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const inches = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 6 });
const squareFeet = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 4 });

// Derive automatic choices from the current dimensions without locking them into the draft.
export function pricedWindows(windows, prices, ranges, original = []) {
  if (!prices) return windows;
  const previous = new Map(original.map(w => [w._id, w]));
  return windows.map(draft => {
    const match = matchingRange(draft, ranges || []);
    const item = { ...draft };
    if (match) {
      item.meshType ||= match.meshType;
      item.doorType ??= match.doorType || "";
      item.boxType ??= match.boxType || "";
    }
    return { ...item, ...resolvePrice(item, prices, ranges || [], previous.get(item._id)) };
  });
}

// Older ranges stored dimensions in feet, sometimes without a unit marker.
export function rangeInInches(rule) {
  if (rule.dimensionUnit === "in") return rule;
  const converted = { ...rule, dimensionUnit: "in" };
  for (const key of ["minWidth", "minHeight", "maxWidth", "maxHeight"]) {
    converted[key] = Math.round(rule[key] * 1200) / 100;
  }
  return converted;
}

export function areaValue(width, height) {
  if (!(width > 0 && height > 0 && Number.isFinite(width * height))) return "—";
  const area = calculateArea(width, height, "in");
  return (area < 0.0001 ? "<0.0001" : squareFeet.format(area)) + " ft²";
}

export function areaLabel(width, height) {
  const area = areaValue(width, height);
  return area === "—" ? area : inches.format(width) + " in × " + inches.format(height) + " in = " + area;
}
