const router = require("express").Router();
const mongoose = require("mongoose");
const auth = require("../middleware/auth");
const Lead = require("../models/Lead");
const SalesOrder = require("../models/SalesOrder");

const { createOrder } = require("../utils/createOrder");
const archiveRecord = require("../utils/archiveRecord");

router.use(auth, auth.requireModule("orders"));
router.delete("/:id", archiveRecord(SalesOrder));

router.get("/", async (req, res, next) => {
  try {
    const query = SalesOrder.find({ salesPerson: req.salesPerson._id, deletedAt: null })
      .populate("customer", req.salesPerson.permissions.customers ? "name phone address location visitDate remarks" : "name")
      .populate("tokenCollectedBy", "fullName userId")
      .populate("payments.collectedBy", "fullName userId")
      .sort({ createdAt: -1 });
    if (req.salesPerson.permissions.leads) query.populate("lead", "status");
    else query.select("-lead");
    res.json({ orders: await query });
  } catch (error) { next(error); }
});

router.post("/:id/payments", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid order ID." });
    const amount = Number(req.body.amount);
    const method = String(req.body.method || "");
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: "Enter a payment amount greater than zero." });
    if (!["cash", "upi", "bank-transfer", "card"].includes(method)) return res.status(400).json({ message: "Choose a valid payment method." });

    const order = await SalesOrder.findOne({ _id: req.params.id, salesPerson: req.salesPerson._id, deletedAt: null });
    if (!order) return res.status(404).json({ message: "Order not found." });
    const amountCents = Math.round(amount * 100);
    const balanceCents = Math.round(order.balanceAmount * 100);
    if (amountCents > balanceCents) return res.status(400).json({ message: "Payment cannot exceed the remaining balance." });

    order.payments.push({ amount: amountCents / 100, method, collectedBy: req.salesPerson._id, paidAt: new Date() });
    order.balanceAmount = (balanceCents - amountCents) / 100;
    order.paymentStatus = order.balanceAmount === 0 ? "paid" : "part-paid";
    await order.save();
    await order.populate("customer", req.salesPerson.permissions.customers ? "name phone address location visitDate remarks" : "name");
    await order.populate("tokenCollectedBy", "fullName userId");
    await order.populate("payments.collectedBy", "fullName userId");
    res.status(201).json({ order });
  } catch (error) { next(error); }
});

router.post("/", auth.requireModule("leads"), async (req, res, next) => {
  try {
    const { leadId, tokenAmount } = req.body;
    if (!mongoose.isValidObjectId(leadId)) return res.status(400).json({ message: "Select a valid lead." });
    const requestedToken = Number(tokenAmount);
    if (!Number.isFinite(requestedToken) || requestedToken <= 0 || Math.round(requestedToken * 100) / 100 !== requestedToken) return res.status(400).json({ message: "Enter a positive token amount with up to two decimal places." });

    const lead = await Lead.findOne({ _id: leadId, salesPerson: req.salesPerson._id, deletedAt: null }).populate("measurementSheet");
    if (!lead) return res.status(404).json({ message: "Lead not found." });
    if (lead.status !== "pending") return res.status(409).json({ message: "This lead has already been converted to an order." });
    const sheet = lead.measurementSheet;
    if (!sheet) return res.status(404).json({ message: "Lead measurement sheet not found." });

    const order = await createOrder(lead, sheet, requestedToken);
    res.status(201).json({ order });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This lead already has an order." });
    next(error);
  }
});

module.exports = router;
