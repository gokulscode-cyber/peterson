require("dotenv").config();
const mongoose = require("mongoose");
const { getPool, migrate, close } = require("../src/db/postgres");

const collections = [
  ["SalesPerson", "sales_people"], ["Customer", "customers"],
  ["MeasurementSheet", "measurement_sheets"], ["Lead", "leads"], ["SalesOrder", "sales_orders"]
];

async function run() {
  if (!process.env.DATABASE_URL || !process.env.MONGO_URI) {
    throw new Error("Set both DATABASE_URL (destination) and MONGO_URI (read-only source).");
  }
  for (const [name] of collections) require(`../src/models/${name}`);
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
  await migrate();
  const counts = await importData();
  console.log("Import committed. IDs, password hashes, timestamps and archived records preserved:", counts);
}

// Accept a record iterator so the exact import transaction can be tested without a source server.
async function importData(readRecords = name => mongoose.model(name).find().lean().cursor()) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    // Block concurrent writes while checking the destination and importing.
    await client.query(`LOCK TABLE ${collections.map(([, table]) => table).join(", ")} IN ACCESS EXCLUSIVE MODE`);
    for (const [, table] of collections) {
      const result = await client.query(`SELECT 1 FROM ${table} LIMIT 1`);
      if (result.rowCount) throw new Error("Import requires an empty PostgreSQL destination. Existing data was not changed.");
    }
    const counts = {};
    for (const [name, table] of collections) {
      const Model = mongoose.model(name);
      const keys = Object.keys(Model.schema.paths).filter(key => key !== "__v");
      let count = 0;
      for await (const source of readRecords(name)) {
        const document = new Model(source);
        const error = document.validateSync();
        if (error) throw new Error(`${name} ${source._id} failed validation: ${error.message}`);
        const data = JSON.parse(JSON.stringify(document.toObject({ versionKey: false })));
        if (!data.createdAt || !data.updatedAt) throw new Error(`${name} ${source._id} is missing timestamps.`);
        const values = keys.map(key => {
          const value = data[key] ?? null;
          const field = Model.schema.path(key);
          return value !== null && (field.instance === "Array" || field.$isSingleNested) ? JSON.stringify(value) : value;
        });
        await client.query(`INSERT INTO ${table} (${keys.map(key => `"${key}"`).join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")})`, values);
        count++;
      }
      counts[table] = count;
    }
    await client.query("COMMIT");
    return counts;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

if (require.main === module) {
  run().catch(error => { console.error("Import failed:", error.message); process.exitCode = 1; })
    .finally(async () => { await mongoose.disconnect(); await close(); });
}

module.exports = { importData };
