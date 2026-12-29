const router = require("express").Router();
const { randomUUID } = require("node:crypto");
const auth = require("../middleware/auth");
const MeshPrice = require("../models/MeshPrice");
const RangeCatalog = require("../models/RangeCatalog");
const pricing = import("../../../shared/pricing.mjs");

router.use(auth);
const owner = person => person.role === "admin" && person.protectedAdmin;

router.get("/", async (req, res, next) => {
  if (!owner(req.salesPerson) && !req.salesPerson.permissions.measurements) {
    return res.status(403).json({ message: "Pricing access denied." });
  }
  try {
    const rows = await MeshPrice.find().lean();
    const { activePrices } = await pricing;
    res.json({ supportsSizes: true, supportsAreaRanges: true, ranges: await RangeCatalog.readRanges(),
      prices: activePrices(Object.fromEntries(rows.map(row => [row._id, row.price]))) });
  } catch (error) { next(error); }
});

router.put("/", async (req, res, next) => {
  if (!owner(req.salesPerson)) return res.status(403).json({ message: "Super Admin required." });
  try {
    const { price } = req.body || {};
    const { sizeKey } = await pricing;
    const key = sizeKey(req.body || {});
    if (!key || !Number.isFinite(price) || price <= 0 || Math.round(price * 100) / 100 !== price ||
        !Number.isSafeInteger(Math.round(price * 100) * 1000)) {
      return res.status(400).json({ message: "Choose a valid combination and enter a positive price with up to two decimal places." });
    }
    await MeshPrice.updateOne({ _id: key }, { $set: { price } }, { upsert: true, runValidators: true });
    res.json({ key, price });
  } catch (error) { next(error); }
});

const positive = n => Number.isFinite(n) && n > 0 && Number.isSafeInteger(Math.round(n * 100)) &&
  Math.round(n * 100) / 100 === n;

async function changeRange(req, res, next, bulk = false) {
  if (!owner(req.salesPerson)) return res.status(403).json({ message: "Super Admin required." });
  try {
    const { priceKey, sameRange, rangePrice, rangeLabel, validLimits } = await pricing;
    const catalog = await RangeCatalog.load();
    const original = req.params.code;
    const index = catalog.ranges.findIndex(row => row.code === original);
    if (original && index < 0) return res.status(404).json({ message: "Range no longer exists. Refresh the page." });
    if (bulk) {
      const { reviewRows } = await import("../../../shared/rangeImport.mjs");
      const results = reviewRows(req.body?.rows, catalog.ranges);
      const errors = results.filter(result => result.error);
      if (errors.length) return res.status(400).json({ message: "Correct the highlighted rows. No ranges were added.", errors });
      for (const { rule } of results) {
        let code;
        do { code = "R-" + randomUUID().slice(0, 8).toUpperCase(); }
        while (catalog.ranges.some(rule => rule.code === code));
        catalog.ranges.push({ ...rule, code });
      }
    } else if (req.method === "DELETE") {
      catalog.ranges.splice(index, 1);
    } else {
      const { code, meshType, doorType = "", boxType = "", minWidth, minHeight, maxWidth, maxHeight, price, feetCategory, fixedSqFt, rate } = req.body || {};
      if (typeof code !== "string" || !/^[a-z0-9][a-z0-9._-]{0,39}$/i.test(code.trim()) || !priceKey(req.body)) {
        return res.status(400).json({ message: "Select a product and enter a code of up to 40 letters, numbers, dots, underscores or hyphens." });
      }
      const { dimensionUnit } = req.body;
      if (dimensionUnit !== undefined && !["ft", "in"].includes(dimensionUnit)) {
        return res.status(400).json({ message: "Choose inches or feet." });
      }
      if (![minWidth, minHeight, maxWidth, maxHeight].every(positive)) {
        return res.status(400).json({ message: "Enter positive dimensions with up to two decimal places." });
      }
      const rule = { code: code.trim().toUpperCase(), meshType, doorType, boxType, minWidth, minHeight, maxWidth, maxHeight, price, dimensionUnit };
      if (!validLimits(rule)) {
        return res.status(400).json({ message: "The maximum width and height must be at least the minimum." });
      }
      if (feetCategory !== undefined) {
        if (!positive(feetCategory)) return res.status(400).json({ message: "Enter a positive feet category, such as 3 or 4." });
        rule.feetCategory = feetCategory;
      }
      if (fixedSqFt !== undefined || rate !== undefined) {
        if (!positive(fixedSqFt) || !positive(rate) || !Number.isSafeInteger(Math.round(fixedSqFt * 100) * Math.round(rate * 100))) {
          return res.status(400).json({ message: "Enter valid fixed square feet and rate." });
        }
        Object.assign(rule, { fixedSqFt, rate });
        rule.price = rangePrice(rule);
      }
      if (!positive(rule.price) || !Number.isSafeInteger(Math.round(rule.price * 100) * 1000)) {
        return res.status(400).json({ message: "Enter a positive price with up to two decimal places." });
      }
      const others = catalog.ranges.filter((r, i) => i !== index);
      if (others.some(r => r.code === rule.code)) return res.status(409).json({ message: "That code is already in use." });
      if (others.some(r => sameRange(r, rule))) {
        return res.status(409).json({ message: "The range " + rangeLabel(rule) + " is already saved for this product. Edit that range instead." });
      }
      if (original) catalog.ranges.splice(index, 1, rule);
      else catalog.ranges.push(rule);
    }
    await catalog.save();
    res.json({ ranges: catalog.ranges });
  } catch (error) {
    if (error.code === 11000 || error.name === "VersionError") {
      return res.status(409).json({ message: "Pricing changed. Refresh before trying again." });
    }
    next(error);
  }
}
router.post("/ranges", changeRange);
router.post("/ranges/bulk", (req, res, next) => changeRange(req, res, next, true));
router.put("/ranges/:code", changeRange);
router.delete("/ranges/:code", changeRange);

module.exports = router;
