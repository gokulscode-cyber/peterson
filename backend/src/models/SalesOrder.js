const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema({
  amount: { type: Number, required: true, min: 0.01 },
  method: { type: String, enum: ["cash", "upi", "bank-transfer", "card"], required: true },
  collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "SalesPerson", required: true },
  paidAt: { type: Date, default: Date.now }
}, { _id: true });

const salesOrderSchema = new mongoose.Schema({
  deletedAt: { type: Date, default: null },
  salesPerson: { type: mongoose.Schema.Types.ObjectId, ref: "SalesPerson", required: true, index: true },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", required: true, unique: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
  measurementSheet: { type: mongoose.Schema.Types.ObjectId, ref: "MeasurementSheet", required: true },
  totalAreaSqFt: { type: Number, required: true, min: 0 },
  ratePerSqFt: { type: Number, required: true, min: 0 },
  totalAmount: { type: Number, required: true, min: 0 },
  tokenAmount: { type: Number, required: true, min: 0 },
  tokenCollectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "SalesPerson" },
  tokenPaidAt: { type: Date },
  balanceAmount: { type: Number, required: true, min: 0 },
  payments: { type: [paymentSchema], default: [] },
  paymentStatus: { type: String, enum: ["unpaid", "token-paid", "part-paid", "paid"], required: true }
}, { timestamps: true });

module.exports = require("../db/model")(mongoose.model("SalesOrder", salesOrderSchema));
