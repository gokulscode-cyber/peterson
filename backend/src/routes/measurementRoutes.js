const router = require("express").Router();
const mongoose = require("mongoose");
const archiveRecord = require("../utils/archiveRecord");
const auth = require("../middleware/auth");
const Customer = require("../models/Customer");
const MeasurementSheet = require("../models/MeasurementSheet");
const MeshPrice = require("../models/MeshPrice");
const RangeCatalog = require("../models/RangeCatalog");
const Lead = require("../models/Lead");
const { calculateArea } = require("../utils/measurement");
const { createOrder } = require("../utils/createOrder");

const SQUARE_FEET_PER_SQUARE_METER = 10.7639104167;
const pricing = import("../../../shared/pricing.mjs");

const invalidWindows = "Add at least one window with positive dimensions and a whole quantity from 1 to 1000.";

async function priceWindows(windows, ratePerSqFt = 0, version, original = []) {
  if (!Array.isArray(windows) || !windows.length || windows.some(w => !w)) return null;
  const cleanWindows = windows.map((w, index) => ({
    label: String(w.label || `Window ${index + 1}`).trim().slice(0, 60),
    meshType: w.meshType ?? "",
    boxType: w.boxType ?? "",
    doorType: w.doorType ?? "",
    widthInches: Number(w.widthInches),
    heightInches: Number(w.heightInches),
    quantity: Number(w.quantity ?? 1)
  }));
  const valid = cleanWindows.every(w =>
    Number.isFinite(w.widthInches) && w.widthInches >= 0.01 &&
    Number.isFinite(w.heightInches) && w.heightInches >= 0.01 &&
    Number.isInteger(w.quantity) && w.quantity > 0 && w.quantity <= 1000
  );
  if (!valid) return null;
  if (cleanWindows.some(w => !["", "With Box", "Without Box"].includes(w.boxType) ||
    !["", "Single Door", "Double Door"].includes(w.doorType))) {
    throw Object.assign(new Error("Invalid box or door selection."), { status: 400 });
  }

  const totalAreaSqM = calculateArea(cleanWindows);
  const totalAreaSqFt = totalAreaSqM * SQUARE_FEET_PER_SQUARE_METER;
  const { DOOR_PRICING, MESH_PRICING, meshes, retiredMesh, activePrices, resolvePrice, totalCost, quoteWindow } = await pricing;
  const previous = new Map(original.map(w => [String(w._id), w]));
  if (cleanWindows.some((w, i) => w.meshType !== "" && !meshes.includes(w.meshType) &&
      !(retiredMesh(w.meshType) && previous.get(windows[i]._id)?.meshType === w.meshType))) {
    throw Object.assign(new Error("Choose a window type from the list."), { status: 400 });
  }
  const [rows, ranges] = !version || version === MESH_PRICING
    ? await Promise.all([MeshPrice.find().lean(), RangeCatalog.readRanges()]) : [[], []];
  const prices = activePrices(Object.fromEntries(rows.map(row => [row._id, row.price])));
  const pricingVersion = version ?? (Object.keys(prices).length || ranges.length ? MESH_PRICING : DOOR_PRICING);
  if (!version && pricingVersion === DOOR_PRICING && windows.some(w => w.unitPrice != null || w.priceCode)) {
    throw Object.assign(new Error("Pricing changed. Refresh and review the new estimate."), { status: 409 });
  }
  if (pricingVersion === MESH_PRICING) {
    cleanWindows.forEach((w, index) => {
      const input = windows[index];
      const old = previous.get(input._id);
      previous.delete(input._id);
      Object.assign(w, resolvePrice(w, prices, ranges, old));
      if (!w.unitPrice || input.unitPrice !== w.unitPrice || input.priceCode !== w.priceCode ||
          input.fixedSqFt !== w.fixedSqFt || input.rangeRate !== w.rangeRate) {
        throw Object.assign(new Error("Pricing is missing or changed. Refresh and select a priced combination."), { status: 409 });
      }
    });
  }
  const totalAmount = ratePerSqFt
    ? Math.round(totalAreaSqFt * ratePerSqFt * 100) / 100
    : totalCost(cleanWindows, pricingVersion);
  if (totalAmount === null) {
    for (const window of cleanWindows) {
      const { message } = quoteWindow(window, pricingVersion);
      if (message) throw Object.assign(new Error(window.label + " — " + message), { status: 400 });
    }
    return null;
  }
  if (!Number.isSafeInteger(Math.round(totalAmount * 100))) return null;
  return { windows: cleanWindows, totalAreaSqM, totalAreaSqFt, ratePerSqFt, totalAmount, pricingVersion };
}

router.use(auth, auth.requireModule("measurements"));

router.get("/", async (req, res, next) => {
  try {
    const sheets = await MeasurementSheet.find({ salesPerson: req.salesPerson._id, deletedAt: null })
      .populate("customer", req.salesPerson.permissions.customers ? "name phone address location" : "name")
      .sort({ createdAt: -1 });
    res.json({ sheets });
  } catch (error) { next(error); }
});

// Measurement entry only needs a name and ID when customer management is disabled.
router.get("/choices", async (req, res, next) => {
  try {
    const customers = await Customer.find({ salesPerson: req.salesPerson._id, deletedAt: null }).select("name").sort({ name: 1 });
    res.json({ customers });
  } catch (error) { next(error); }
});

router.get("/:id/image", async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: "Invalid measurement ID." });
    const sheet = await MeasurementSheet.findOne({
      _id: req.params.id, salesPerson: req.salesPerson._id, deletedAt: null
    }).select("image image2");
    if (!sheet?.image && !sheet?.image2) return res.status(404).json({ message: "Measurement image not found." });
    res.set("Cache-Control", "private, no-store").json({ image: sheet.image, image2: sheet.image2 });
  } catch (error) { next(error); }
});

// Each measurement holds up to two photos. An omitted photo is kept, and null removes it.
function photoFields(body) {
  const first = imageFields(body.image, "image", "hasImage");
  const second = imageFields(body.image2, "image2", "hasImage2");
  return first && second && { ...first, ...second };
}

function imageFields(image, name, flag) {
  if (image === undefined) return {};
  if (image === null) return { [name]: null, [flag]: false };
  const prefix = "data:image/jpeg;base64,";
  if (typeof image !== "string" || image.length > 800000 || !image.startsWith(prefix)) return null;
  const data = image.slice(prefix.length);
  const bytes = Buffer.from(data, "base64");
  if (bytes.length < 32 || bytes.toString("base64") !== data ||
      bytes.readUIntBE(0, 3) !== 0xffd8ff || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return null;
  return { [name]: image, [flag]: true };
}

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid measurement ID." });
    const sheet = await MeasurementSheet.findOne({ _id: req.params.id, salesPerson: req.salesPerson._id, deletedAt: null })
      .populate("customer", req.salesPerson.permissions.customers ? "name phone address location visitDate remarks" : "name");
    if (!sheet) return res.status(404).json({ message: "Measurement sheet not found." });
    res.json({ sheet });
  } catch (error) { next(error); }
});

router.post("/", async (req, res, next) => {
  try {
    const { customerId, windows, notes, tokenAmount = 0 } = req.body;
    const photo = photoFields(req.body);
    if (!photo) return res.status(400).json({ message: "Invalid or oversized measurement image." });
    // Anyone who can measure can collect a token; Leads access only controls who can browse them.
    const { leads } = req.salesPerson.permissions;
    if (!mongoose.isValidObjectId(customerId)) return res.status(400).json({ message: "Select a valid customer." });
    if (!Array.isArray(windows) || windows.length === 0) return res.status(400).json({ message: "Add at least one window." });
    const customer = await Customer.findOne({ _id: customerId, salesPerson: req.salesPerson._id, deletedAt: null });
    if (!customer) return res.status(404).json({ message: "Customer not found." });

    const measurement = await priceWindows(windows);
    if (!measurement) return res.status(400).json({ message: invalidWindows });
    if (!Number.isFinite(tokenAmount) || tokenAmount < 0 || Math.round(tokenAmount * 100) / 100 !== tokenAmount) {
      return res.status(400).json({ message: "Enter a non-negative token amount with up to two decimal places." });
    }
    if (tokenAmount > measurement.totalAmount) return res.status(400).json({ message: "Token amount cannot exceed the estimated total." });
    const sheet = await MeasurementSheet.create({
      salesPerson: req.salesPerson._id, customer: customer._id,
      ...measurement, ...photo, notes: notes || ""
    });
    // A collected token must always be recorded, so it gets a lead and an order.
    if (!leads && tokenAmount === 0) return res.status(201).json({ sheet });
    const lead = await Lead.create({
      salesPerson: req.salesPerson._id, customer: customer._id, measurementSheet: sheet._id,
      tokenAmount,
      tokenCollectedBy: tokenAmount > 0 ? req.salesPerson._id : undefined,
      tokenPaidAt: tokenAmount > 0 ? new Date() : undefined
    });
    const result = { sheet, tokenAmount: lead.tokenAmount, leadId: lead._id };
    if (tokenAmount > 0) {
      try {
        const order = await createOrder(lead, sheet, tokenAmount);
        result.orderId = order._id;
      } catch (error) {
        // Keep the saved payment so confirmation can be retried without resubmitting.
        console.error("Order confirmation failed for lead", lead._id, error.message);
        result.confirmationFailed = true;
      }
    }
    res.status(201).json(result);
  } catch (error) { next(error); }
});

router.put("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: "Invalid measurement ID." });
    const filter = { _id: req.params.id, salesPerson: req.salesPerson._id, deletedAt: null };
    const sheet = await MeasurementSheet.findOne(filter);
    if (!sheet) return res.status(404).json({ message: "Measurement not found." });
    const measurement = await priceWindows(req.body.windows, sheet.ratePerSqFt ?? 300, sheet.pricingVersion ?? "legacy", sheet.windows);
    if (!measurement) return res.status(400).json({ message: invalidWindows });
    const notes = req.body.notes ?? sheet.notes;
    const photo = photoFields(req.body);
    if (!photo) return res.status(400).json({ message: "Invalid or oversized measurement image." });
    if (typeof notes !== "string" || notes.length > 1000) return res.status(400).json({ message: "Notes must be at most 1000 characters." });
    const pending = await Lead.findOne({ salesPerson: req.salesPerson._id, measurementSheet: sheet._id, status: "pending", deletedAt: null });
    if (pending?.tokenAmount > measurement.totalAmount) {
      return res.status(400).json({ message: "The estimate cannot be lower than the token on this pending lead." });
    }
    // Confirmed orders retain their original totals, balances and payments.
    const updated = await MeasurementSheet.findOneAndUpdate(
      { ...filter, updatedAt: sheet.updatedAt },
      { $set: { ...measurement, ...photo, notes } },
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(409).json({ message: "This measurement changed. Refresh and try again." });
    res.json({ sheet: updated });
  } catch (error) { next(error); }
});

router.delete(["/:id", "/:id/archive"], archiveRecord(MeasurementSheet));

module.exports = router;
