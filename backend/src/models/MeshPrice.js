const mongoose = require("mongoose");

// The combination itself is the unique key.
const MeshPrice = mongoose.model("MeshPrice", new mongoose.Schema({
  _id: String,
  price: { type: Number, required: true, min: 0.01 }
}, { versionKey: false }));

// PostgreSQL mode supports the two operations the app uses.
const postgres = {
  find: () => ({
    lean: async () => (await require("../db/postgres").getPool().query('SELECT "_id", "price" FROM mesh_prices')).rows
  }),
  updateOne: (filter, update) => require("../db/postgres").getPool().query(
    'INSERT INTO mesh_prices ("_id", "price") VALUES ($1, $2) ON CONFLICT ("_id") DO UPDATE SET "price" = EXCLUDED."price"',
    [filter._id, update.$set.price]
  )
};

module.exports = process.env.DATABASE_URL ? postgres : MeshPrice;
