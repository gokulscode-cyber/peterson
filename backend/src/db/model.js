// A deliberately small repository interface for the operations used by this app.
// Mongoose supplies casting/defaults/validation only in PostgreSQL mode; it never connects.
const { getPool } = require("./postgres");
const schemaColumns = require("./columns");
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
  const { schema } = MongoModel;
  const name = MongoModel.modelName;
  const table = tables[name];
  const columns = schemaColumns.columns(schema);
  const jsonColumns = new Set(columns.filter(key => schemaColumns.isJson(schema, key)));
  const hidden = new Set(schemaColumns.hidden(schema));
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
      if (value && typeof value === "object" && "$ne" in value) {
        if (value.$ne === null) return `${field} IS NOT NULL`;
        values.push(id(value.$ne));
        return `${field} IS DISTINCT FROM $${values.length}`;
      }
      values.push(id(value));
      return `${field} = $${values.length}`;
    });
    return clauses.length ? clauses.join(" AND ") : "TRUE";
  }
  async function validated(input) {
    const data = copy(input);
    // The password virtual must survive copying so the schema hook can store it.
    if (input.password !== undefined) data.password = input.password;
    // A populated reference must be stored as its ID, never as a JSON object.
    for (const key of columns) {
      if (schema.path(key)?.options.ref) data[key] = id(data[key]);
    }
    if (name === "SalesOrder") {
      data.payments = (data.payments || []).map(payment => ({ ...payment, collectedBy: id(payment.collectedBy) }));
    }
    const doc = new MongoModel(data);
    try { await doc.validate(); }
    catch (error) { error.status = 400; throw error; }
    return copy(doc.toObject({ versionKey: false, virtuals: false }));
  }
  // Same rules as Mongoose: "a b" includes, "-a" excludes, "+a" adds a hidden field.
  function selectFields(row, selection = "") {
    const tokens = selection.split(/\s+/).filter(Boolean);
    const added = tokens.filter(token => token[0] === "+").map(token => token.slice(1));
    const removed = tokens.filter(token => token[0] === "-").map(token => token.slice(1));
    const only = tokens.filter(token => !"+-".includes(token[0]));
    return Object.fromEntries(Object.entries(row).filter(([key]) => {
      if (removed.includes(key)) return false;
      if (added.includes(key)) return true;
      if (only.length) return key === "_id" || only.includes(key);
      return !hidden.has(key);
    }));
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
    const ref = schema.path(field)?.options.ref;
    if (!ref) throw new Error(`Unsupported population: ${name}.${field}`);
    document[field] = document[field] ? await registry.get(ref).findById(id(document[field])).select(selection) : null;
    return document;
  }
  function hydrate(row, selection) {
    if (!row) return null;
    const document = selectFields(row, selection);
    let stored = row;
    const partial = (selection || "").split(/\s+/).some(token => token && token[0] !== "+");
    const methods = Object.entries(schema.methods).map(([key, method]) => [key, { value: method }]);
    Object.defineProperties(document, {
      ...Object.fromEntries(methods),
      toObject: { value: () => copy(document) },
      populate: { value: (field, fields) => populate(document, field, fields) },
      save: { value: async () => {
        if (partial) throw new Error("Cannot save a partial record.");
        // Hidden fields are not on the document, so keep their stored values.
        const data = await validated({ ...stored, ...document });
        data.updatedAt = new Date(Math.max(Date.now(), new Date(stored.updatedAt).getTime() + 1));
        const keys = columns.filter(key => key !== "_id" && key !== "createdAt");
        const values = valuesFor(data, keys);
        const condition = where({ _id: stored._id, updatedAt: stored.updatedAt }, values);
        const result = await query(`UPDATE ${table} SET ${keys.map((key, i) => `${column(key)} = $${i + 1}`).join(", ")} WHERE ${condition} RETURNING *`, values);
        if (!result.rowCount) throw conflict();
        stored = result.rows[0];
        Object.assign(document, selectFields(stored, selection));
        return document;
      } }
    });
    return document;
  }
  async function firstRow(filter) {
    const values = [];
    const result = await query(`SELECT * FROM ${table} WHERE ${where(filter, values)} LIMIT 1`, values);
    return result.rows[0] || null;
  }
  // Applies $set, $unset, $inc and $currentDate to one matching row. The updatedAt
  // condition detects a concurrent write, in which case the row is read again.
  async function updateRow(filter, update) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const before = await firstRow(filter);
      if (!before) return null;
      const changes = { ...update.$set };
      for (const key of Object.keys(update.$unset || {})) changes[key] = null;
      for (const [key, amount] of Object.entries(update.$inc || {})) changes[key] = (before[key] || 0) + amount;
      for (const key of Object.keys(update.$currentDate || {})) changes[key] = new Date();
      const data = await validated({ ...before, ...changes });
      data.updatedAt = new Date(Math.max(Date.now(), new Date(before.updatedAt).getTime() + 1));
      const keys = [...new Set([...Object.keys(changes), "updatedAt"])];
      const values = valuesFor(data, keys);
      const assignments = keys.map((key, i) => `${column(key)} = $${i + 1}`).join(", ");
      const condition = where({ ...filter, _id: before._id, updatedAt: before.updatedAt }, values);
      const result = await query(`UPDATE ${table} SET ${assignments} WHERE ${condition} RETURNING *`, values);
      if (result.rowCount) return { before, after: result.rows[0] };
      // A caller that pinned updatedAt wants to be told about the conflict.
      if (filter.updatedAt !== undefined) return null;
    }
    throw conflict();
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
    const data = await validated({ ...input, createdAt: input.createdAt || now, updatedAt: input.updatedAt || now });
    const result = await query(`INSERT INTO ${table} (${columns.map(column).join(", ")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *`, valuesFor(data, columns), client);
    return hydrate(result.rows[0]);
  }
  const repository = {
    ...schema.statics,
    modelName: name,
    create: input => insert(input),
    find: (filter = {}) => new Query(filter),
    findOne: (filter = {}) => new Query(filter, true),
    findById: value => new Query({ _id: value }, true),
    async exists(filter) {
      const row = await firstRow(filter);
      return row ? { _id: row._id } : null;
    },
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
    // Awaitable like a Mongoose query, so callers can choose fields with select().
    findOneAndUpdate(filter, update, options = {}) {
      let selection;
      const run = async () => {
        const result = await updateRow(filter, update);
        return result && hydrate(options.new ? result.after : result.before, selection);
      };
      return {
        select(fields) { selection = fields; return this; },
        then: (resolve, reject) => run().then(resolve, reject)
      };
    },
    async updateOne(filter, update) {
      const count = await updateRow(filter, update) ? 1 : 0;
      return { matchedCount: count, modifiedCount: count };
    },
    async updateMany(filter, update) {
      const values = [];
      const result = await query(`SELECT "_id" FROM ${table} WHERE ${where(filter, values)}`, values);
      let count = 0;
      for (const row of result.rows) {
        if (await updateRow({ ...filter, _id: row._id }, update)) count++;
      }
      return { matchedCount: count, modifiedCount: count };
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
