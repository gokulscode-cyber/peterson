const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const net = require("node:net");

let database, directory, server, base, db;
let Customer, Lead, MeasurementSheet, SalesOrder, SalesPerson;
let owner, outsider, customer, sheet, order;

async function freePort() {
  const socket = net.createServer();
  await new Promise(resolve => socket.listen(0, "127.0.0.1", resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function request(method, route, body, token = owner?.token) {
  const response = await fetch(base + route, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}

before(async () => {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  directory = await mkdtemp(path.join(tmpdir(), "peterson-postgres-test-"));
  const port = await freePort();
  database = new EmbeddedPostgres({ databaseDir: path.join(directory, "data"), port,
    user: "postgres", password: "test-only-password", persistent: false, onLog() {}, onError() {} });
  await database.initialise();
  await database.start();
  process.env.DATABASE_URL = `postgresql://postgres:test-only-password@127.0.0.1:${port}/postgres`;
  process.env.PGSSL = "false";
  process.env.JWT_SECRET = "test-only-jwt-secret-that-is-never-deployed";
  process.env.PLACE_SEARCH = "off";
  delete process.env.GOOGLE_PLACES_API_KEY;
  db = require("../src/db/postgres");
  await db.migrate();
  const app = require("../server");
  Customer = require("../src/models/Customer");
  Lead = require("../src/models/Lead");
  MeasurementSheet = require("../src/models/MeasurementSheet");
  SalesOrder = require("../src/models/SalesOrder");
  SalesPerson = require("../src/models/SalesPerson");
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (db) await db.close();
  if (database) await database.stop();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test("migrations are repeatable and registration/login use PostgreSQL", async () => {
  await db.migrate();
  const register = await request("POST", "/auth/register", {
    fullName: "Demo Owner", userId: "demo-owner", phone: "1234567890", password: "demo-password"
  }, null);
  assert.equal(register.status, 201);
  owner = register.body;
  const second = await request("POST", "/auth/register", {
    fullName: "Other Owner", userId: "other-owner", phone: "9876543210", password: "demo-password"
  }, null);
  assert.equal(second.status, 201);
  outsider = second.body;
  const duplicate = await request("POST", "/auth/register", {
    fullName: "Duplicate", userId: "DEMO-OWNER", phone: "1234567890", password: "demo-password"
  }, null);
  assert.equal(duplicate.status, 409);
  const login = await request("POST", "/auth/login", { userId: "demo-owner", password: "demo-password" }, null);
  assert.equal(login.status, 200);
  assert.equal(login.body.salesPerson.id, owner.salesPerson.id);
  const me = await request("GET", "/auth/me");
  assert.equal(me.body.salesPerson.fullName, "Demo Owner");
  assert.equal(me.body.salesPerson.passwordHash, undefined);
  assert.equal((await request("GET", "/customers", null, null)).status, 401);
});

test("customer creation, validation, literal address search and ownership", async () => {
  const created = await request("POST", "/customers", {
    name: "Demo Customer", phone: "1234567890", address: "50% Demo_Street O'Brien",
    location: { latitude: 13.08, longitude: 80.27 }
  });
  assert.equal(created.status, 201);
  customer = created.body.customer;
  assert.match(customer._id, /^[a-f0-9]{24}$/);
  assert.equal(customer.location.latitude, 13.08);
  const own = await request("GET", "/customers");
  assert.equal(own.body.customers.length, 1);
  const other = await request("GET", "/customers", null, outsider.token);
  assert.deepEqual(other.body.customers, []);
  const found = await Customer.addressSuggestions(owner.salesPerson.id, "% Demo_");
  assert.equal(found[0].address, customer.address);
  assert.deepEqual(await Customer.addressSuggestions(owner.salesPerson.id, "' OR 1=1 --"), []);
  const suggestions = await request("POST", "/customers/address-suggestions", { input: "O'Brien" });
  assert.equal(suggestions.status, 200);
  assert.equal(suggestions.body.items[0].address, customer.address);
  const invalid = await request("POST", "/customers", { name: "X".repeat(101), phone: "1", address: "Somewhere" });
  assert.equal(invalid.status, 400);
  const edited = await request("PUT", `/customers/${customer._id}`, {
    name: "Edited Customer", phone: customer.phone, address: customer.address,
    visitDate: "2026-12-24", remarks: "Demo remark", location: customer.location
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.customer.name, "Edited Customer");
});

test("measurements create leads and orders, including nested population and payments", async () => {
  const created = await request("POST", "/measurements", {
    customerId: customer._id, windows: [{ widthInches: 36, heightInches: 60,
      boxType: "Without Box", doorType: "Single Door", quantity: 1 }], tokenAmount: 100
  });
  assert.equal(created.status, 201);
  sheet = created.body.sheet;
  assert.equal(created.body.confirmationFailed, undefined);
  const sheets = await request("GET", "/measurements");
  assert.equal(sheets.body.sheets[0].customer.name, "Edited Customer");
  const leads = await request("GET", "/leads");
  assert.equal(leads.status, 200);
  assert.equal(leads.body.leads[0].status, "converted");
  assert.equal(leads.body.leads[0].tokenCollectedBy.fullName, "Demo Owner");
  const orders = await request("GET", "/orders");
  order = orders.body.orders[0];
  assert.equal(order.tokenAmount, 100);
  assert.equal(order.lead.status, "converted");
  const paid = await request("POST", `/orders/${order._id}/payments`, { amount: 25, method: "upi" });
  assert.equal(paid.status, 201);
  assert.equal(paid.body.order.balanceAmount, order.balanceAmount - 25);
  assert.equal(paid.body.order.payments[0].collectedBy.fullName, "Demo Owner");
  assert.match(paid.body.order.payments[0]._id, /^[a-f0-9]{24}$/);
  const tooMuch = await request("POST", `/orders/${order._id}/payments`, { amount: order.totalAmount + 1, method: "cash" });
  assert.equal(tooMuch.status, 400);
  assert.equal((await request("GET", `/measurements/${sheet._id}`, null, outsider.token)).status, 404);
  assert.equal((await request("GET", "/orders", null, outsider.token)).body.orders.length, 0);
});

test("optimistic saves prevent lost concurrent payments and edits", async () => {
  const first = await SalesOrder.findById(order._id);
  const stale = await SalesOrder.findById(order._id);
  first.balanceAmount -= 1;
  await first.save();
  stale.balanceAmount -= 2;
  await assert.rejects(stale.save(), error => error.status === 409);
  const before = await MeasurementSheet.findById(sheet._id);
  const changed = await MeasurementSheet.findOneAndUpdate({ _id: sheet._id, updatedAt: before.updatedAt }, { $set: { notes: "First edit" } }, { new: true });
  assert.equal(changed.notes, "First edit");
  assert.equal(await MeasurementSheet.findOneAndUpdate({ _id: sheet._id, updatedAt: before.updatedAt }, { $set: { notes: "Stale edit" } }, { new: true }), null);
  await assert.rejects(SalesOrder.create({ ...first.toObject(), _id: undefined }), error => error.code === 11000);
});

test("pending lead conversion, backfill and soft archives retain linked records", async () => {
  const created = await request("POST", "/measurements", {
    customerId: customer._id, windows: [{ widthInches: 36, heightInches: 60,
      boxType: "With Box", doorType: "Double Door", quantity: 1 }]
  });
  assert.equal(created.status, 201);
  const converted = await request("POST", "/orders", { leadId: created.body.leadId, tokenAmount: 20 });
  assert.equal(converted.status, 201);
  const rawSheet = await MeasurementSheet.create({
    salesPerson: owner.salesPerson.id, customer: customer._id,
    windows: [{ widthInches: 12, heightInches: 12 }], totalAreaSqM: 0.09290304
  });
  assert.equal((await request("GET", "/leads")).status, 200);
  const lead = await Lead.findOne({ measurementSheet: rawSheet._id });
  assert.ok(lead);
  assert.equal((await request("DELETE", `/leads/${lead._id}`)).status, 204);
  assert.equal((await request("GET", "/leads")).status, 200);
  assert.equal((await Lead.find({ measurementSheet: rawSheet._id })).length, 1);
  assert.equal((await request("DELETE", `/customers/${customer._id}/archive`)).status, 200);
  assert.equal((await request("GET", "/customers")).body.customers.length, 0);
  const detail = await request("GET", `/measurements/${sheet._id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.sheet.customer._id, customer._id);
  assert.equal((await request("DELETE", `/measurements/${sheet._id}/archive`)).status, 204);
  assert.equal((await request("GET", `/measurements/${sheet._id}`)).status, 404);
  assert.ok(await SalesOrder.findById(order._id));
});

test("MongoDB import preserves all records and refuses a nonempty destination", async () => {
  const { importData } = require("../scripts/import-mongodb");
  const entries = [
    ["SalesPerson", SalesPerson], ["Customer", Customer], ["MeasurementSheet", MeasurementSheet],
    ["Lead", Lead], ["SalesOrder", SalesOrder]
  ];
  const snapshot = {};
  for (const [name, Model] of entries) snapshot[name] = await Model.find().lean();
  await assert.rejects(importData(name => snapshot[name]), /empty PostgreSQL destination/);
  await db.getPool().query("TRUNCATE sales_orders, leads, measurement_sheets, customers, sales_people");
  const counts = await importData(name => snapshot[name]);
  assert.equal(counts.sales_people, snapshot.SalesPerson.length);
  assert.equal(counts.sales_orders, snapshot.SalesOrder.length);
  for (const [name, Model] of entries) {
    const restored = await Model.find().lean();
    assert.deepEqual(restored.sort((a, b) => a._id.localeCompare(b._id)), snapshot[name].sort((a, b) => a._id.localeCompare(b._id)));
  }
  const login = await request("POST", "/auth/login", { userId: "demo-owner", password: "demo-password" }, null);
  assert.equal(login.status, 200);
  assert.equal(login.body.salesPerson.id, owner.salesPerson.id);
});

test("an invalid imported reference rolls back all imported data", async () => {
  const { importData } = require("../scripts/import-mongodb");
  const person = (await SalesPerson.findById(owner.salesPerson.id)).toObject();
  const customer = (await Customer.findOne()).toObject();
  await db.getPool().query("TRUNCATE sales_orders, leads, measurement_sheets, customers, sales_people");
  const source = {
    SalesPerson: [person], Customer: [{ ...customer, salesPerson: "000000000000000000000000" }]
  };
  await assert.rejects(importData(name => source[name] || []), error => error.code === "23503");
  assert.deepEqual(await SalesPerson.find(), []);
  assert.deepEqual(await Customer.find(), []);
});
