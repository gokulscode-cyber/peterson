// A deliberately small repository interface for the operations used by this app.
// Mongoose supplies casting/defaults/validation only in PostgreSQL mode; it never connects.
const { getPool } = require("./postgres");
const registry = new Map();
const tables = { SalesPerson: "sales_people", Customer: "customers", MeasurementSheet: "measurement_sheets", Lead: "leads", SalesOrder: "sales_orders" };
const copy = value => JSON.parse(JSON.stringify(value));
const id = value => value && typeof value === "object" && value._id ? String(value._id) : value;
const conflict = () => Object.assign(new Error("This record changed. Refresh and try again."), { status: 409 });

function databaseError(error) {
  if (error.code === "23505") error.code = 11000; // Existing API conflict handling.
  if (["23503", "23514", "23502", "22001"].includes(error.code)) {
    return Object.assign(new Error("Check the record details and related records."), { status: 400 });
  }
  return error;
}

function model(MongoModel) {
  if (!process.env.DATABASE_URL) return MongoModel;
  const name = MongoModel.modelName;
  const table = tables[name];
  const columns = Object.keys(MongoModel.schema.paths).filter(key => key !== "__v");
  const jsonColumns = new Set(columns.filter(key => {
    const field = MongoModel.schema.path(key);
    return field.instance === "Array" || field.$isSingleNested;
  }));
  const column = key => {
    if (!columns.includes(key)) throw new Error(`Unsupported ${name} field: ${key}`);
    return `"${key}"`;
  };
  const valuesFor = (data, keys) => keys.map(key => {
    const value = data[key] ?? null;
    return jsonColumns.has(key) && value !== null ? JSON.stringify(value) : value;
  });
  const query = async (text, values, client = getPool()) => {
    try { return await client.query(text, values); }
    catch (error) { throw databaseError(error); }
  };
  function where(filter, values) {
    const clauses = Object.entries(filter).map(([key, value]) => {
      const field = column(key);
      if (value === null) return `${field} IS NULL`;
      values.push(id(value));
      return `${field} = $${values.length}`;
    });
    return clauses.length ? clauses.join(" AND ") : "TRUE";
  }
  function validated(input) {
    const data = copy(input);
    // A populated reference must be stored as its ID, never as a JSON object.
    for (const key of columns) {
      const field = MongoModel.schema.path(key);
      if (field.options.ref) data[key] = id(data[key]);
    }
    if (name === "SalesOrder") {
      data.payments = (data.payments || []).map(payment => ({ ...payment, collectedBy: id(payment.collectedBy) }));
    }
    const doc = new MongoModel(data);
    const error = doc.validateSync();
    if (error) { error.status = 400; throw error; }
    return copy(doc.toObject({ versionKey: false }));
  }
  function selectFields(data, selection) {
    if (!selection) return data;
    const fields = new Set(["_id", ...selection.split(/\s+/).filter(Boolean)]);
    return Object.fromEntries(Object.entries(data).filter(([key]) => fields.has(key)));
  }
  async function populate(document, field, selection) {
    const parts = field.split(".");
    if (parts.length === 2 && parts[0] === "payments" && parts[1] === "collectedBy") {
      for (const payment of document.payments || []) {
        payment.collectedBy = payment.collectedBy
          ? await registry.get("SalesPerson").findById(id(payment.collectedBy)).select(selection)
          : null;
      }
      return document;
    }
    const ref = MongoModel.schema.path(field)?.options.ref;
    if (!ref) throw new Error(`Unsupported population: ${name}.${field}`);
    document[field] = document[field] ? await registry.get(ref).findById(id(document[field])).select(selection) : null;
    return document;
  }
  function hydrate(row, selection) {
    if (!row) return null;
    const document = selectFields(row, selection);
    let originalUpdatedAt = row.updatedAt;
    Object.defineProperties(document, {
      toObject: { value: () => copy(document) },
      populate: { value: (field, fields) => populate(document, field, fields) },
      save: { value: async () => {
        if (selection) throw new Error("Cannot save a partial record.");
        const data = validated(document);
        data.updatedAt = new Date(Math.max(Date.now(), new Date(originalUpdatedAt).getTime() + 1));
        const keys = columns.filter(key => key !== "_id" && key !== "createdAt");
        const values = valuesFor(data, keys);
        const condition = where({ _id: document._id, updatedAt: originalUpdatedAt }, values);
        const result = await query(`UPDATE ${table} SET ${keys.map((key, i) => `${column(key)} = $${i + 1}`).join(", ")} WHERE ${condition} RETURNING *`, values);
        if (!result.rowCount) throw conflict();
        Object.assign(document, result.rows[0]);
        originalUpdatedAt = document.updatedAt;
        return document;
      } }
    });
    return document;
  }
  class Query {
    constructor(filter, single = false) { this.filter = filter; this.single = single; this.populations = []; }
    select(fields) { this.selection = fields; return this; }
    lean() { this.isLean = true; return this; }
    sort(order) { this.order = order; return this; }
    populate(field, fields) { this.populations.push([field, fields]); return this; }
    then(resolve, reject) { return this.exec().then(resolve, reject); }
    async exec() {
      const values = [];
      const condition = where(this.filter, values);
      const sort = this.order ? ` ORDER BY ${Object.entries(this.order).map(([key, direction]) => `${column(key)} ${direction < 0 ? "DESC" : "ASC"}`).join(", ")}` : "";
      const result = await query(`SELECT * FROM ${table} WHERE ${condition}${sort}${this.single ? " LIMIT 1" : ""}`, values);
      const records = [];
      for (const row of result.rows) {
        const document = hydrate(row, this.selection);
        for (const args of this.populations) await populate(document, ...args);
        records.push(this.isLean ? copy(document) : document);
      }
      return this.single ? records[0] || null : records;
    }
  }
  async function insert(input, client = getPool()) {
    const now = new Date();
    const data = validated({ ...input, createdAt: input.createdAt || now, updatedAt: input.updatedAt || now });
    const result = await query(`INSERT INTO ${table} (${columns.map(column).join(", ")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *`, valuesFor(data, columns), client);
    return hydrate(result.rows[0]);
  }
  const repository = {
    modelName: name,
    create: input => insert(input),
    find: (filter = {}) => new Query(filter),
    findOne: (filter = {}) => new Query(filter, true),
    findById: value => new Query({ _id: value }, true),
    async insertMany(inputs) {
      const client = await getPool().connect();
      try {
        await client.query("BEGIN");
        const records = [];
        for (const input of inputs) records.push(await insert(input, client));
        await client.query("COMMIT");
        return records;
      } catch (error) { await client.query("ROLLBACK"); throw error; }
      finally { client.release(); }
    },
    async findOneAndUpdate(filter, update, options = {}) {
      const before = await repository.findOne(filter);
      if (!before) return null;
      const data = validated({ ...before, ...update.$set });
      data.updatedAt = new Date(Math.max(Date.now(), new Date(before.updatedAt).getTime() + 1));
      const keys = columns.filter(key => key !== "_id" && key !== "createdAt");
      const values = valuesFor(data, keys);
      const condition = where({ ...filter, updatedAt: before.updatedAt }, values);
      const result = await query(`UPDATE ${table} SET ${keys.map((key, i) => `${column(key)} = $${i + 1}`).join(", ")} WHERE ${condition} RETURNING *`, values);
      return result.rowCount ? (options.new ? hydrate(result.rows[0]) : before) : null;
    },
    async addressSuggestions(owner, input) {
      if (name !== "Customer") throw new Error("Address lookup is only supported for customers.");
      const result = await query(`SELECT DISTINCT "address", "address" AS title FROM customers WHERE "salesPerson" = $1 AND "deletedAt" IS NULL AND strpos(lower("address"), lower($2)) > 0 ORDER BY "address" LIMIT 5`, [String(owner), input]);
      return result.rows;
    }
  };
  registry.set(name, repository);
  return repository;
}

module.exports = model;
