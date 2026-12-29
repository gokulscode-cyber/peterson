const mongoose = require("mongoose");

const modules = ["customers", "leads", "orders", "measurements"];
const salesPersonSchema = new mongoose.Schema({
  deletedAt: { type: Date, default: null },
  previousUserId: { type: String },
  lastLoginAt: { type: Date, default: null },
  lastLogoutAt: { type: Date, default: null },
  active: { type: Boolean, default: true },
  sessionVersion: { type: Number, default: 0 },
  permissions: Object.fromEntries(modules.map(key => [key, { type: Boolean, default: true }])),
  role: { type: String, enum: ["sales", "admin"], default: "sales" },
  protectedAdmin: { type: Boolean, default: false },
  // A display name only. Access is always decided by `role`.
  roleTitle: { type: String, trim: true, maxlength: 40, default: "" },
  fullName: { type: String, required: true, trim: true, maxlength: 80 },
  userId: { type: String, required: true, unique: true, trim: true, lowercase: true, minlength: 3, maxlength: 254 },
  phone: {
    type: String, trim: true, maxlength: 20,
    required() {
      // Update validators receive a query, while save validators receive a document.
      return (this.getFilter ? this.getFilter().protectedAdmin : this.protectedAdmin) !== true;
    }
  }
}, { timestamps: true });

salesPersonSchema.plugin(require("./passwordStorage"));

salesPersonSchema.statics.modules = modules;
// A deleted account keeps its records, but gives up its email ID when someone else needs it.
salesPersonSchema.statics.releaseDeletedUserId = async function (userId) {
  const holder = await this.findOne({ userId });
  if (holder?.deletedAt) {
    await this.updateOne(
      { _id: holder._id, userId },
      { $set: { userId: `deleted-${holder._id}`, previousUserId: userId } }
    );
  }
};
module.exports = require("../db/model")(mongoose.model("SalesPerson", salesPersonSchema));
