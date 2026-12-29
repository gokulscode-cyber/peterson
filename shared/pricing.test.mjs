import test from "node:test";
import assert from "node:assert/strict";
import { quoteWindow, totalCost, meshes, priceKey, MESH_PRICING, unitPriceFor, containsSize, sameRange, resolvePrice } from "./pricing.mjs";
import { areaLabel, money, rangeInInches, pricedWindows } from "../frontend/src/measurementDisplay.mjs";

const door = { widthInches: 36, heightInches: 72, boxType: "Without Box", doorType: "Single Door" };

test("sales measurements automatically apply the only matching ₹1,000 range", () => {
  const rule = { meshType: "Window Door Type", doorType: "Single Door", boxType: "With Box",
    dimensionUnit: "in", minWidth: 16, minHeight: 25, maxWidth: 17, maxHeight: 30, price: 1000, code: "R-1" };
  const draft = { meshType: rule.meshType, quantity: 1 };
  for (const [widthInches, heightInches] of [["16","25"], ["16.5","27"], ["17","30"]]) {
    const input = { ...draft, widthInches, heightInches };
    const [result] = pricedWindows([input], {}, [rule]);
    assert.equal(result.boxType, "With Box");
    assert.equal(result.doorType, "Single Door");
    assert.equal(result.priceCode, rule.code);
    assert.equal(money.format(totalCost([result], MESH_PRICING)), "₹1,000.00");
    assert.equal(input.doorType, undefined);
  }
  const size = { widthInches: 16, heightInches: 25, quantity: 1 };
  const other = { ...rule, code: "R-2", doorType: "Double Door", price: 1500 };
  assert.equal(totalCost(pricedWindows([size], {}, [rule]), MESH_PRICING), 1000);
  assert.equal(totalCost(pricedWindows([size], {}, [rule, other]), MESH_PRICING), null);
  assert.equal(totalCost(pricedWindows([{ ...size, doorType: "Double Door" }], {}, [rule, other]), MESH_PRICING), 1500);
  assert.equal(totalCost(pricedWindows([{ ...size, boxType: "Without Box" }], {}, [rule]), MESH_PRICING), null);
  assert.equal(totalCost(pricedWindows([{ ...size, widthInches: 15 }], {}, [rule]), MESH_PRICING), null);
});

test("area previews and sales range prices use the same units and currency", () => {
  assert.equal(areaLabel("45", "45"), "45 in × 45 in = 14.0625 ft²");
  for (const dimensionUnit of ["ft", undefined]) {
    const saved = rangeInInches({ minWidth: 16, minHeight: 25, maxWidth: 17, maxHeight: 30, dimensionUnit });
    assert.equal(areaLabel(saved.minWidth, saved.minHeight), "192 in × 300 in = 400 ft²");
    assert.equal(areaLabel(saved.maxWidth, saved.maxHeight), "204 in × 360 in = 510 ft²");
    assert.deepEqual(rangeInInches(saved), saved);
  }
  assert.equal(areaLabel("", 30), "—");
  const product = { meshType: meshes[0], doorType: "Double Door", boxType: "With Box" };
  const rule = { ...product, minWidth: 16, minHeight: 25, maxWidth: 17, maxHeight: 30, price: 0.36, code: "WD-01" };
  for (const [width, height] of [[16,25], [16.5,28], [17,30]]) {
    const item = { ...product, widthInches: width * 12, heightInches: height * 12, quantity: 3 };
    const quote = resolvePrice(item, {}, [rule]);
    assert.equal(money.format(quote.unitPrice), "₹0.36");
    assert.equal(quote.priceCode, rule.code);
    assert.equal(totalCost([{ ...item, ...quote }], MESH_PRICING), 1.08);
  }
});

test("width and height decide the price, not the area", () => {
  const small = { meshType: meshes[0], doorType: "", boxType: "", dimensionUnit: "in", code: "A1", price: 1000,
    minWidth: 16, minHeight: 25, maxWidth: 17, maxHeight: 30 };
  const tall = { ...small, code: "A2", price: 2000, minHeight: 31, maxHeight: 36 };
  const cost = (widthInches, heightInches, quantity = 1) =>
    totalCost(pricedWindows([{ meshType: meshes[0], widthInches, heightInches, quantity }], {}, [small, tall]), MESH_PRICING);
  assert.equal(cost(16, 25), 1000);
  assert.equal(cost(17, 30), 1000);
  assert.equal(cost(16, 31), 2000); // Smaller area than 17 × 30, but taller.
  assert.equal(cost(17, 36, 3), 6000);
  assert.equal(cost(20, 20), null); // Same area as the first range, but too wide.
  assert.equal(cost(16, 30.5), null);
  assert.ok(!sameRange(small, tall));
  assert.ok(sameRange({ ...small, minWidth: 48, maxWidth: 60, minHeight: 48, maxHeight: 60 },
    { ...small, dimensionUnit: "ft", minWidth: 4, minHeight: 4, maxWidth: 5, maxHeight: 5 }));
});

test("feet categories apply their fixed price, including where ranges overlap", () => {
  const three = { meshType: meshes[0], doorType: "", boxType: "", dimensionUnit: "in", code: "F3", feetCategory: 3, price: 1000,
    minWidth: 16, minHeight: 16, maxWidth: 17, maxHeight: 25 };
  const four = { ...three, code: "F4", feetCategory: 4, price: 2000, minHeight: 31, maxHeight: 36 };
  const quote = (heightInches, ranges, extra) => {
    const [w] = pricedWindows([{ meshType: meshes[0], widthInches: 16.5, heightInches, quantity: 2, ...extra }], {}, ranges);
    return [w.feetCategory, totalCost([w], MESH_PRICING)];
  };
  for (const height of [16, 20, 25]) assert.deepEqual(quote(height, [three, four]), [3, 2000]);
  for (const height of [31, 33.5, 36]) assert.deepEqual(quote(height, [three, four]), [4, 4000]);
  assert.deepEqual(quote(28, [three, four]), [undefined, null]);
  const wide = { ...four, minHeight: 20 };
  assert.deepEqual(quote(22, [wide, three]), [3, 2000]);
  assert.deepEqual(quote(22, [three, wide]), [3, 2000]);
  assert.deepEqual(quote(26, [three, wide]), [4, 4000]);
  const single = [wide, three].map(r => ({ ...r, doorType: "Single Door" }));
  assert.deepEqual(quote(22, single), [3, 2000]); // Door type left blank by sales staff.
});

test("a measurement must fit both inclusive dimensions of its product range", () => {
  const range = { ...door, meshType: meshes[0], minWidth: 16, minHeight: 25, maxWidth: 17, maxHeight: 30 };
  for (const [widthInches, heightInches] of [[16,25], [16.5,27], [17,30], [16,30]]) {
    assert.ok(containsSize(range, { widthInches: widthInches * 12, heightInches: heightInches * 12 }));
  }
  for (const [widthInches, heightInches] of [[15.99,28], [17.01,25], [17,24.99], [16,30.01], [25,16]]) {
    assert.ok(!containsSize(range, { widthInches: widthInches * 12, heightInches: heightInches * 12 }));
  }
  assert.ok(!sameRange(range, { ...range, minWidth: 17, maxWidth: 19 }));
  assert.ok(!sameRange(range, { ...range, meshType: meshes[1] }));
});

test("retired meshes keep saved quotes but are unavailable for new prices", () => {
  assert.deepEqual(meshes, ["Window Door Type", "Main Door Type", "Pleated Type", "SS Velcro Type", "Fibre Mesh"]);
  for (let n = 1; n <= 6; n++) {
    const old = { ...door, meshType: "Mesh " + n, unitPrice: 450 };
    assert.equal(priceKey(old), null);
    assert.equal(unitPriceFor(old, {}), undefined);
    assert.equal(unitPriceFor(old, {}, old), 450);
    assert.equal(totalCost([old], MESH_PRICING), 450);
  }
});

test("round up area per door, then multiply by quantity", () => {
  assert.equal(quoteWindow(door).cost, 4480);
  assert.equal(quoteWindow({ ...door, heightInches: 72.01 }).cost, 5600);
  assert.equal(quoteWindow({ ...door, doorType: "Double Door" }).cost, 5980);
  assert.equal(quoteWindow({ ...door, heightInches: 96, quantity: 2 }).cost, 12768);
  assert.equal(totalCost([door, { ...door, heightInches: 96, boxType: "With Box" }]), 13360);
});

test("blank options use the base door rate and invalid entries do not create partial bills", () => {
  assert.equal(quoteWindow({ ...door, boxType: "", doorType: "" }).cost, 4480);
  for (const changes of [{ boxType: "invalid" }, { doorType: "invalid" }, { quantity: 0 }]) {
    assert.equal(totalCost([door, { ...door, ...changes }]), null);
  }
  assert.equal(quoteWindow({ ...door, widthInches: 80, doorType: "Double Door" }).cost, 13520);
});

test("optional range fields match blank or selected values and narrower prices take priority", () => {
  const general = { meshType: meshes[0], minWidth: 16, minHeight: 25, maxWidth: 17, maxHeight: 30,
    dimensionUnit: "in", price: 1000, code: "ALL", doorType: "", boxType: "" };
  const double = { ...general, doorType: "Double Door", price: 1200, code: "DBL" };
  const boxed = { ...double, boxType: "With Box", price: 1400, code: "BOX" };
  const draft = { widthInches: 16, heightInches: 25, meshType: meshes[0], quantity: 1 };
  const cost = options => totalCost(pricedWindows([{ ...draft, ...options }], {}, [general, double, boxed]), MESH_PRICING);
  assert.equal(cost({}), 1000);
  assert.equal(cost({ doorType: "Single Door", boxType: "With Box" }), 1000);
  assert.equal(cost({ doorType: "Double Door" }), 1200);
  assert.equal(cost({ doorType: "Double Door", boxType: "With Box" }), 1400);
  const [cleared] = pricedWindows([{ ...draft, doorType: "", boxType: "" }], {}, [boxed]);
  assert.equal(cleared.doorType, "");
  assert.equal(cleared.boxType, "");
  assert.equal(cleared.unitPrice, 1400);
});

test("apply the 40 ft² unit rates only above the final slab", () => {
  const large = { ...door, widthInches: 85, heightInches: 85 };
  assert.equal(quoteWindow({ ...door, widthInches: 80.01 }).cost, 41 * 266);
  assert.equal(quoteWindow({ ...door, widthInches: 82 }).cost, 41 * 266);
  assert.equal(quoteWindow(large).cost, 51 * 266);
  assert.equal(quoteWindow({ ...large, doorType: "Double Door" }).cost, 51 * 338);
  const boxed = { ...large, boxType: "With Box" };
  assert.equal(quoteWindow(boxed).cost, 18870);
  assert.equal(quoteWindow({ ...boxed, doorType: "Double Door", quantity: 2 }).cost, 37740);
  assert.equal(totalCost([{ ...boxed, widthInches: 5, heightInches: 5 }, boxed]), 24100);
});

test("old sheets keep the previous slabs", () => {
  assert.equal(totalCost([door], "legacy"), 1200);
});
