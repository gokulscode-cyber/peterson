const mongoose = require("mongoose");

const rule = new mongoose.Schema({
  code: String, meshType: String, doorType: String, boxType: String,
  minWidth: Number, maxWidth: Number, minHeight: Number, maxHeight: Number,
  dimensionUnit: { type: String, enum: ["in", "ft"] },
  price: Number, fixedSqFt: Number, rate: Number
}, { _id: false });

// A versioned catalog keeps conflicting ranges from being inserted concurrently.
const schema = new mongoose.Schema({ _id: String, ranges: [rule] }, { optimisticConcurrency: true });
schema.statics.readRanges = async function () {
  const catalog = await this.findById("global").lean();
  return catalog?.ranges || [];
};
module.exports = mongoose.model("RangeCatalog", schema);
