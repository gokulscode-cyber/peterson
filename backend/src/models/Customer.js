const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema({
  deletedAt: { type: Date, default: null },
  salesPerson: { type: mongoose.Schema.Types.ObjectId, ref: "SalesPerson", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  address: { type: String, required: true, trim: true, maxlength: 500 },
  location: new mongoose.Schema({
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 }
  }, { _id: false }),
  visitDate: { type: Date, default: Date.now },
  remarks: { type: String, trim: true, maxlength: 1000, default: "" }
}, { timestamps: true });

module.exports = require("../db/model")(mongoose.model("Customer", customerSchema));
