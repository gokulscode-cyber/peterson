const router = require("express").Router();
const auth = require("../middleware/auth");
const Customer = require("../models/Customer");
const mongoose = require("mongoose");
const postalAddresses = require("../utils/postalAddresses");
const { placeSearch, directorySearch } = require("../utils/placeSearch");

router.use(auth, auth.requireModule("customers"));

router.post("/address-suggestions", require("express-rate-limit")({
  windowMs: 60000, max: 60, keyGenerator: req => String(req.salesPerson._id)
}), async (req, res, next) => {
  const input = typeof req.body?.input === "string" ? req.body.input.trim() : "";
  res.set("Cache-Control", "no-store");
  if (input.length < 3 || input.length > 500) return res.status(400).json({ message: "Invalid address length." });
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (key) {
    try {
      const response = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
        method: "POST", signal: AbortSignal.timeout(5000),
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
        body: JSON.stringify({ input, includedRegionCodes: ["in"] })
      });
      if (response.ok) {
        const { suggestions = [] } = await response.json();
        const items = suggestions.flatMap(({ placePrediction: p }) => {
          const address = p?.text?.text;
          if (!address || address.length > 500) return [];
          return [{ address, title: p.structuredFormat?.mainText?.text || address,
            detail: p.structuredFormat?.secondaryText?.text || "" }];
        });
        if (items.length) return res.json({ source: "google", items });
      }
    } catch {
      // A timeout or unavailable provider should not block customer entry.
    }
  }
  const postal = [...directorySearch(input), ...postalAddresses(input)];
  try {
    const escaped = input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const items = process.env.DATABASE_URL
      ? await Customer.addressSuggestions(req.salesPerson._id, input)
      : await Customer.aggregate([
      { $match: { salesPerson: req.salesPerson._id, deletedAt: null, address: { $regex: escaped, $options: "i" } } },
      { $group: { _id: "$address" } }, { $sort: { _id: 1 } }, { $limit: 5 },
      { $project: { _id: 0, address: "$_id", title: "$_id" } }
    ]);
    const combined = [...items, ...postal.filter(p => !items.some(s => s.address === p.address))];
    if (combined.length || key || process.env.PLACE_SEARCH === "off") {
      return res.json({ source: "local", items: combined });
    }
    try {
      return res.json({ source: "osm", items: await placeSearch(input) });
    } catch {
      return res.json({ source: "local", items: [], offline: true });
    }
  } catch (error) {
    if (postal.length) return res.json({ source: "local", items: postal });
    next(error);
  }
});

function readLocation(point) {
  if (point == null) return point;
  const { latitude, longitude } = point;
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    throw Object.assign(new Error("Invalid customer location."), { status: 400 });
  }
  return { latitude, longitude };
}

router.get("/", async (req, res, next) => {
  try {
    const customers = await Customer.find({ salesPerson: req.salesPerson._id, deletedAt: null }).sort({ createdAt: -1 });
    res.json({ customers });
  } catch (error) { next(error); }
});

router.post("/", async (req, res, next) => {
  try {
    const { name, phone, address, visitDate, remarks } = req.body;
    if (![name, phone, address].every(v => typeof v === "string" && v.trim())) {
      return res.status(400).json({ message: "Customer name, phone and address are required." });
    }
    const customer = await Customer.create({
      salesPerson: req.salesPerson._id,
      location: readLocation(req.body.location),
      name: name.trim(), phone: phone.trim(), address: address.trim(),
      visitDate: visitDate || Date.now(), remarks: remarks || ""
    });
    res.status(201).json({ customer });
  } catch (error) { next(error); }
});

router.put("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: "Invalid customer ID." });
    const { name, phone, address, visitDate, remarks = "" } = req.body;
    if (![name, phone, address].every(v => typeof v === "string" && v.trim())) {
      return res.status(400).json({ message: "Customer name, phone and address are required." });
    }
    if (typeof remarks !== "string" || typeof visitDate !== "string" || !Number.isFinite(Date.parse(visitDate))) {
      return res.status(400).json({ message: "Check the visit date and remarks." });
    }
    const customer = await Customer.findOneAndUpdate(
      { _id: req.params.id, salesPerson: req.salesPerson._id },
      { $set: { name: name.trim(), phone: phone.trim(), address: address.trim(), location: readLocation(req.body.location), visitDate, remarks: remarks.trim() } },
      { new: true, runValidators: true }
    );
    if (!customer) return res.status(404).json({ message: "Customer not found." });
    res.json({ customer });
  } catch (error) {
    if (error.name === "ValidationError") return res.status(400).json({ message: "Check the customer details and try again." });
    next(error);
  }
});

// Use the explicit archive path in the UI so older servers cannot cascade-delete sheets.
router.delete(["/:id", "/:id/archive"], async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: "Invalid customer ID." });
    const customer = await Customer.findOneAndUpdate(
      { _id: req.params.id, salesPerson: req.salesPerson._id, deletedAt: null },
      { $set: { deletedAt: new Date() } }
    );
    if (!customer) return res.status(404).json({ message: "Customer not found." });
    res.json({ message: "Customer removed from My Customers." });
  } catch (error) { next(error); }
});

module.exports = router;
