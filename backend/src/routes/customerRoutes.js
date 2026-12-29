const router = require("express").Router();
const auth = require("../middleware/auth");
const Customer = require("../models/Customer");
const mongoose = require("mongoose");
const postalAddresses = require("../utils/postalAddresses");
const { placeSearch, doorSearch, streetSearch, directorySearch, reverseSearch } = require("../utils/placeSearch");

router.use(auth, auth.requireModule("customers"));

// Suggestions favour places near the customer or sales person, otherwise Cuddalore.
const HOME = { latitude: 11.75, longitude: 79.77 };
const MAX_SUGGESTIONS = 5;

function searchCentre(point) {
  let near;
  try { near = readLocation(point); } catch { /* An unusable point only loses the bias. */ }
  // About 1 km precision is enough to rank results without sharing the exact pin.
  const round = value => Math.round(value * 100) / 100;
  return near ? { latitude: round(near.latitude), longitude: round(near.longitude) } : HOME;
}

router.post("/address-suggestions", require("express-rate-limit")({
  windowMs: 60000, max: 60, keyGenerator: req => String(req.salesPerson._id)
}), async (req, res, next) => {
  const input = typeof req.body?.input === "string" ? req.body.input.trim() : "";
  res.set("Cache-Control", "no-store");
  if (input.length < 2 || input.length > 500) return res.status(400).json({ message: "Invalid address length." });
  const near = searchCentre(req.body.near);
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (key) {
    try {
      const response = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
        method: "POST", signal: AbortSignal.timeout(5000),
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
        body: JSON.stringify({ input, includedRegionCodes: ["in"],
          locationBias: { circle: { center: near, radius: 30000 } } })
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
    const unique = list => [...new Map(list.map(item => [item.address, item])).values()].slice(0, MAX_SUGGESTIONS);
    const local = unique([...items, ...postal]);
    if (local.length === MAX_SUGGESTIONS || process.env.PLACE_SEARCH === "off") {
      return res.json({ source: "local", items: local });
    }
    // One failed lookup should not hide the results of the other.
    const [doors, places] = await Promise.allSettled([doorSearch(input, near), placeSearch(input, near)]);
    const online = [...(doors.value || []), ...(places.value || [])];
    // Nearby streets and shops are more useful than post offices elsewhere in India.
    const found = unique([...items, ...online, ...postal]);
    if (found.length) return res.json({ source: online.length ? "osm" : "local", items: found });
    try {
      return res.json({ source: "osm", nearby: true, items: unique(await streetSearch(near)) });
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

router.post("/reverse-address", require("express-rate-limit")({
  windowMs: 60000, max: 20, keyGenerator: req => String(req.salesPerson._id)
}), async (req, res, next) => {
  let location;
  try { location = readLocation(req.body?.location); } catch (error) { return next(error); }
  if (!location) return res.status(400).json({ message: "Invalid customer location." });
  res.set("Cache-Control", "no-store");
  try {
    res.json({ address: await reverseSearch(location) });
  } catch {
    res.status(502).json({ message: "Address lookup is unavailable." });
  }
});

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
