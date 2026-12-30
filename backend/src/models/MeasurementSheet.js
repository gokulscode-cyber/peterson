const mongoose = require("mongoose");

const windowSchema = new mongoose.Schema({
  meshType: String,
  unitPrice: Number,
  priceCode: String,
  fixedSqFt: Number,
  rangeRate: Number,
  feetCategory: Number,
  label: { type: String, trim: true, maxlength: 60, default: "" },
  boxType: { type: String, enum: ["", "With Box", "Without Box"] },
  doorType: { type: String, enum: ["", "Single Door", "Double Door"] },
  widthInches: { type: Number, required: true, min: 0.01 },
  heightInches: { type: Number, required: true, min: 0.01 },
  quantity: { type: Number, required: true, min: 1, max: 1000, default: 1 }
}, { _id: true });

const measurementSheetSchema = new mongoose.Schema({
  image: { type: String, select: false },
  hasImage: { type: Boolean, default: false },
  image2: { type: String, select: false },
  hasImage2: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null },
  salesPerson: { type: mongoose.Schema.Types.ObjectId, ref: "SalesPerson", required: true, index: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
  windows: {
    type: [windowSchema],
    validate: v => Array.isArray(v) && v.length > 0
  },
  totalAreaSqM: { type: Number, required: true, min: 0 },
  totalAreaSqFt: { type: Number, min: 0 },
  ratePerSqFt: { type: Number, min: 0 },
  pricingVersion: String,
  totalAmount: { type: Number, min: 0 },
  notes: { type: String, trim: true, maxlength: 1000, default: "" }
}, { timestamps: true });

module.exports = require("../db/model")(mongoose.model("MeasurementSheet", measurementSheetSchema));
