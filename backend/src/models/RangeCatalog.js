const mongoose = require("mongoose");

const rule = new mongoose.Schema({
  code: String, meshType: String, doorType: String, boxType: String,
  minWidth: Number, maxWidth: Number, minHeight: Number, maxHeight: Number,
  dimensionUnit: { type: String, enum: ["in", "ft"] },
  price: Number, feetCategory: Number, fixedSqFt: Number, rate: Number
}, { _id: false });

// A versioned catalog keeps conflicting ranges from being inserted concurrently.
const schema = new mongoose.Schema({ _id: String, ranges: [rule] }, { optimisticConcurrency: true });
schema.statics.readRanges = async function () {
  const catalog = await this.findById("global").lean();
  return catalog?.ranges || [];
};
// The editable catalog, or a new one if nothing has been saved yet.
schema.statics.load = async function () {
  return await this.findById("global") || new this({ _id: "global" });
};
const RangeCatalog = mongoose.model("RangeCatalog", schema);

const pool = () => require("../db/postgres").getPool();
const readRow = async () => (await pool().query('SELECT "ranges", "__v" FROM range_catalogs WHERE "_id" = $1', ["global"])).rows[0];

// PostgreSQL keeps the same versioned document so concurrent edits are rejected.
const postgres = {
  readRanges: async () => (await readRow())?.ranges || [],
  async load() {
    const row = await readRow();
    const catalog = new RangeCatalog({ _id: "global", ranges: row?.ranges || [] });
    catalog.save = async () => {
      await catalog.validate();
      const ranges = JSON.stringify(catalog.toObject().ranges);
      const result = row
        ? await pool().query('UPDATE range_catalogs SET "ranges" = $1, "__v" = "__v" + 1 WHERE "_id" = $2 AND "__v" = $3', [ranges, "global", row.__v])
        : await pool().query('INSERT INTO range_catalogs ("_id", "ranges") VALUES ($1, $2) ON CONFLICT DO NOTHING', ["global", ranges]);
      if (!result.rowCount) throw Object.assign(new Error("Pricing changed."), { name: "VersionError" });
    };
    return catalog;
  }
};

module.exports = process.env.DATABASE_URL ? postgres : RangeCatalog;
