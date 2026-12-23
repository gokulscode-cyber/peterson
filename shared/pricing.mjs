export const DOOR_PRICING = "main-door-v1";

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

export function quoteWindow({ widthInches, heightInches, quantity = 1, boxType, doorType }, version = DOOR_PRICING) {
  const count = Number(quantity);
  if (!(widthInches > 0 && heightInches > 0 && Number.isInteger(count) && count > 0 && count <= 1000)) {
    return { cost: null, message: "—" };
  }
  const area = widthInches * heightInches;
  if (version === "legacy") return { cost: previousSlabCost(area, count) };
  // Compare one door in square inches before applying quantity.
  const row = prices.find(([limit]) => area <= limit * 144 + 1e-9);
  if (!["With Box", "Without Box"].includes(boxType)) return { cost: null, message: "Select box option" };
  if (!["Single Door", "Double Door"].includes(doorType)) return { cost: null, message: "Select door type" };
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
  return total;
}
