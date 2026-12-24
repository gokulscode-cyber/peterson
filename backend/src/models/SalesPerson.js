const mongoose = require("mongoose");

const salesPersonSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 80 },
  userId: { type: String, required: true, unique: true, trim: true, lowercase: true, minlength: 3, maxlength: 30 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  passwordHash: { type: String, required: true }
}, { timestamps: true });

module.exports = require("../db/model")(mongoose.model("SalesPerson", salesPersonSchema));
