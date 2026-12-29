export const DOOR_PRICING = "main-door-v1";
export const MESH_PRICING = "mesh-v1";
export const meshes = [
  "Window Door Type", "Main Door Type", "Pleated Type", "SS Velcro Type", "Fibre Mesh"
];
export const retiredMesh = type => typeof type === "string" && /^Mesh [1-6]$/.test(type);
export function activePrices(prices) {
  return Object.fromEntries(Object.entries(prices).filter(([key]) => meshes.includes(key.split("|")[0])));
}
export const doors = ["Single Door", "Double Door"];
export const boxes = ["With Box", "Without Box"];
export function priceKey({ meshType, doorType = "", boxType = "" }) {
  return meshes.includes(meshType) && (doorType === "" || doors.includes(doorType)) && (boxType === "" || boxes.includes(boxType))
    ? [meshType, doorType, boxType].join("|") : null;
}

export function squareFeet(width, height, unit = "ft") {
  return width * height / (unit === "in" ? 144 : 1);
}

export function areaLimits(range) {
  return [squareFeet(range.minWidth, range.minHeight, range.dimensionUnit),
    squareFeet(range.maxWidth, range.maxHeight, range.dimensionUnit)];
}

// Both endpoints belong to the range. Compare before rounding for display.
export function containsSize(range, item) {
  const width = Number(item.widthInches), height = Number(item.heightInches);
  if (range.dimensionUnit) {
    const [min, max] = areaLimits(range);
    const actual = squareFeet(width, height, "in");
    return actual >= min - 1e-9 && actual <= max + 1e-9;
  }
  const inches = feet => Math.round(feet * 1200) / 100;
  return inches(range.minWidth) <= width && width <= inches(range.maxWidth) &&
    inches(range.minHeight) <= height && height <= inches(range.maxHeight);
}

const specificity = rule => Number(!!rule.doorType) + Number(!!rule.boxType);
const compatible = (a, b) => (!a.doorType || !b.doorType || a.doorType === b.doorType) &&
  (!a.boxType || !b.boxType || a.boxType === b.boxType);

export function matchingRange(item, ranges) {
  const candidates = ranges.filter(rule => (!item.meshType || rule.meshType === item.meshType) &&
    compatible(rule, item) && containsSize(rule, item));
  if (candidates.length === 1) return candidates[0];
  // Prefer rules that do not require guessing any missing selections.
  const direct = candidates.filter(rule => rule.meshType === item.meshType &&
    (!rule.doorType || item.doorType) && (!rule.boxType || item.boxType));
  const best = Math.max(...direct.map(specificity));
  const matches = direct.filter(rule => specificity(rule) === best);
  return matches.length === 1 ? matches[0] : undefined;
}

export function rangesOverlap(a, b) {
  if (a.meshType !== b.meshType || !compatible(a, b) || specificity(a) !== specificity(b)) return false;
  if (a.dimensionUnit || b.dimensionUnit) {
    const [lowA, highA] = areaLimits(a), [lowB, highB] = areaLimits(b);
    return lowA <= highB + 1e-9 && lowB <= highA + 1e-9;
  }
  return a.minWidth <= b.maxWidth && b.minWidth <= a.maxWidth &&
    a.minHeight <= b.maxHeight && b.minHeight <= a.maxHeight;
}

export function rangePrice(rule) {
  if (!rule.fixedSqFt) return rule.price;
  return Math.round(Math.round(rule.fixedSqFt * 100) * Math.round(rule.rate * 100) / 100) / 100;
}

export function resolvePrice(item, prices, ranges, old) {
  const base = priceKey(item);
  const sameProduct = base && old && priceKey(old) === base;
  const unchanged = sameProduct && Number(item.widthInches) === old.widthInches &&
    Number(item.heightInches) === old.heightInches;
  if (unchanged) {
    return { unitPrice: old.unitPrice, priceCode: old.priceCode, fixedSqFt: old.fixedSqFt, rangeRate: old.rangeRate };
  }
  const match = base && matchingRange(item, ranges);
  if (match) {
    return { unitPrice: match.price, priceCode: match.code, fixedSqFt: match.fixedSqFt, rangeRate: match.rate };
  }
  return { unitPrice: unitPriceFor(item, prices, old?.priceCode ? undefined : old),
    priceCode: undefined, fixedSqFt: undefined, rangeRate: undefined };
}

export function sizeKey(item) {
  const base = priceKey(item);
  const { widthInches, heightInches } = item;
  if (widthInches === undefined && heightInches === undefined) return base;
  const valid = [widthInches, heightInches].every(n => Number.isFinite(n) && n > 0 &&
    Number.isSafeInteger(Math.round(n * 100)) && Math.round(n * 100) / 100 === n);
  return base && valid ? [base, widthInches, heightInches].join("|") : null;
}

export function unitPriceFor(item, prices, old) {
  if (retiredMesh(item.meshType) && old?.meshType === item.meshType &&
      old.doorType === item.doorType && old.boxType === item.boxType &&
      old.widthInches === Number(item.widthInches) && old.heightInches === Number(item.heightInches)) {
    return old.unitPrice;
  }
  const base = priceKey(item);
  if (!base) return undefined;
  const key = sizeKey({ ...item, widthInches: Number(item.widthInches), heightInches: Number(item.heightInches) });
  if (old && priceKey(old) === base) {
    const previous = sizeKey(old);
    if (previous === key || (!prices[previous] && !prices[key])) return old.unitPrice;
  }
  return prices[key] ?? prices[base];
}

// Maximum ft² | without box (single, double) | with box (single, double)
const prices = [
  [16, 4480, 5980, 5230, 6680],
  [18, 4480, 5980, 5230, 6680],
  [21, 5600, 7100, 7800, 7800],
  [24, 6384, 8100, 8880, 8880],
  [27, 7182, 9126, 9990, 9990],
  [30, 7980, 10140, 11100, 11100],
  [33, 8750, 11154, 12210, 12210],
  [36, 9576, 12100, 13300, 13300],
  [40, 10640, 13520, 14800, 14800]
];

function previousSlabCost(area, quantity) {
  const side = Math.sqrt(area) / 12;
  const slab = Math.max(3, Math.ceil(side - side * Number.EPSILON));
  return (300 + (slab - 3) * 450) * quantity;
}

export function quoteWindow(window, version = DOOR_PRICING) {
  const { widthInches, heightInches, quantity = 1, boxType, doorType, unitPrice } = window;
  const count = Number(quantity);
  if (!(widthInches > 0 && heightInches > 0 && Number.isInteger(count) && count > 0 && count <= 1000)) {
    return { cost: null, message: "—" };
  }
  const area = widthInches * heightInches;
  if (version === "legacy") return { cost: previousSlabCost(area, count) };
  // Compare one door in square inches before applying quantity.
  const row = prices.find(([limit]) => area <= limit * 144 + 1e-9);
  if (boxType && !boxes.includes(boxType)) return { cost: null, message: "Invalid box type" };
  if (doorType && !doors.includes(doorType)) return { cost: null, message: "Invalid door type" };
  if (version === MESH_PRICING) {
    if (!priceKey(window) && !(retiredMesh(window.meshType) && unitPrice > 0)) return { cost: null, message: "Select mesh type" };
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return { cost: null, message: "Price not set" };
    return { cost: Math.round(unitPrice * 100) * count / 100 };
  }
  const column = (boxType === "With Box" ? 3 : 1) + (doorType === "Double Door" ? 1 : 0);
  if (row) return { cost: row[column] * count };

  // Above 40 ft² round each door up to a whole ft² at the last row's unit rate.
  const last = prices[prices.length - 1];
  const squareFeet = Math.ceil((area - 1e-9) / 144);
  const cost = squareFeet * (last[column] / last[0]) * count;
  return Number.isSafeInteger(cost * 100) ? { cost } : { cost: null, message: "Check dimensions" };
}

export function totalCost(windows, version = DOOR_PRICING) {
  let total = 0;
  for (const window of windows) {
    const { cost } = quoteWindow(window, version);
    if (cost === null) return null;
    total += cost;
  }
  return version === MESH_PRICING ? Math.round(total * 100) / 100 : total;
}
