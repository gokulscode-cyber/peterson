const mongoose = require("mongoose");

const leadSchema = new mongoose.Schema({
  deletedAt: { type: Date, default: null },
  salesPerson: { type: mongoose.Schema.Types.ObjectId, ref: "SalesPerson", required: true, index: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
  measurementSheet: { type: mongoose.Schema.Types.ObjectId, ref: "MeasurementSheet", required: true, unique: true },
  tokenAmount: { type: Number, min: 0, default: 0 },
  tokenCollectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "SalesPerson" },
  tokenPaidAt: { type: Date },
  status: { type: String, enum: ["pending", "converted"], default: "pending", index: true }
}, { timestamps: true });

module.exports = require("../db/model")(mongoose.model("Lead", leadSchema));
