import test from "node:test";
import assert from "node:assert/strict";
import { quoteWindow, totalCost } from "./pricing.mjs";

const door = { widthInches: 36, heightInches: 72, boxType: "Without Box", doorType: "Single Door" };

test("round up area per door, then multiply by quantity", () => {
  assert.equal(quoteWindow(door).cost, 4480);
  assert.equal(quoteWindow({ ...door, heightInches: 72.01 }).cost, 5600);
  assert.equal(quoteWindow({ ...door, doorType: "Double Door" }).cost, 5980);
  assert.equal(quoteWindow({ ...door, heightInches: 96, quantity: 2 }).cost, 12768);
  assert.equal(totalCost([door, { ...door, heightInches: 96, boxType: "With Box" }]), 13360);
});

test("incomplete doors do not create partial bills", () => {
  for (const changes of [{ boxType: "" }, { doorType: "" }, { quantity: 0 }]) {
    assert.equal(totalCost([door, { ...door, ...changes }]), null);
  }
  assert.equal(quoteWindow({ ...door, widthInches: 80, doorType: "Double Door" }).cost, 13520);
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
