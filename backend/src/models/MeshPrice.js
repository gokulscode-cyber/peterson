const mongoose = require("mongoose");

// The combination itself is the unique key.
module.exports = mongoose.model("MeshPrice", new mongoose.Schema({
  _id: String,
  price: { type: Number, required: true, min: 0.01 }
}, { versionKey: false }));
