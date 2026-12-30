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
  const short = await request("POST", "/customers/address-suggestions", { input: "50", near: { latitude: "bad" } });
  assert.equal(short.status, 200);
  assert.equal(short.body.items[0].address, customer.address);
  assert.equal((await request("POST", "/customers/address-suggestions", { input: "5" })).status, 400);
  const door = await request("POST", "/customers/address-suggestions", { input: "11 beach" });
  assert.match(door.body.items[0].address, /^11, .*Beach.*Cuddalore/);
  const pin = await request("POST", "/customers/reverse-address", { location: { latitude: 11.75, longitude: 79.765 } });
  assert.match(pin.body.address, /Cuddalore, Tamil Nadu 607001, India$/);
  const unknown = await request("POST", "/customers/address-suggestions", { input: "zzqqxx" });
  assert.equal(unknown.body.nearby, true);
  assert.equal(unknown.body.items.length, 5);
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

test("roles, plain-text passwords, sessions and reuse of a deleted email", async () => {
  const id = owner.salesPerson.id;
  await SalesPerson.updateOne({ _id: id }, { $set: { role: "admin", protectedAdmin: true } });
  const make = userId => request("POST", "/users", {
    fullName: "Staff", userId, phone: "1234567890", password: "staff-pass", role: "sales"
  });
  const created = await make("staff@example.com");
  assert.equal(created.status, 201);
  const staff = created.body.user._id;
  assert.equal(created.body.user.passwordPlain, undefined);
  const titled = await request("POST", "/users", {
    fullName: "Fitter", userId: "fitter@example.com", phone: "1234567890", password: "staff-pass", role: "sales", roleTitle: "Fitter"
  });
  assert.equal(titled.body.user.roleTitle, "Fitter");
  assert.equal(titled.body.user.role, "sales");
  const list = await request("GET", "/users?profiles=1");
  assert.ok(list.body.users.every(user => user.passwordPlain === undefined));
  const profile = await request("GET", `/users/${staff}/profile`);
  assert.equal(profile.body.password, "staff-pass");
  const signIn = password => request("POST", "/auth/login", { userId: "staff@example.com", password }, null);
  const session = (await signIn("staff-pass")).body.token;
  assert.equal((await request("GET", "/users", null, session)).status, 403);

  const access = { active: true, permissions: { customers: true, leads: false, orders: true, measurements: true } };
  assert.equal((await request("PATCH", `/users/${staff}/access`, access)).status, 200);
  assert.equal((await request("GET", "/leads", null, session)).status, 403);
  assert.equal((await request("GET", "/orders", null, session)).status, 200);
  // Without Leads access, a token is still recorded as an order.
  const theirs = await request("POST", "/customers", { name: "Walk In", phone: "1", address: "Street" }, session);
  const paid = await request("POST", "/measurements", { customerId: theirs.body.customer._id, tokenAmount: 10,
    windows: [{ widthInches: 36, heightInches: 60, boxType: "Without Box", doorType: "Single Door", quantity: 1 }] }, session);
  assert.equal(paid.status, 201);
  assert.ok(paid.body.orderId);

  const changed = await request("PATCH", `/users/${staff}/profile`, {
    fullName: "Staff", userId: "staff@example.com", phone: "1234567890", role: "sales", password: "new-pass"
  });
  assert.equal(changed.status, 200);
  assert.equal((await request("GET", "/auth/me", null, session)).status, 401);
  assert.equal((await signIn("staff-pass")).status, 401);
  assert.equal((await signIn("new-pass")).status, 200);
  assert.equal((await request("PATCH", `/users/${staff}/role`, { role: "admin" })).status, 200);
  assert.equal((await request("PATCH", `/users/${id}/role`, { role: "sales" })).status, 403);

  const mine = await request("POST", "/auth/password", { currentPassword: "demo-password", newPassword: "owner-pass" });
  assert.equal(mine.status, 200);
  owner.token = mine.body.token;
  assert.equal((await request("POST", "/auth/logout")).status, 204);

  assert.equal((await make("staff@example.com")).status, 409);
  assert.equal((await request("DELETE", `/users/${staff}`)).status, 204);
  assert.equal((await make("staff@example.com")).status, 201);
  // Restore the password the later tests sign in with.
  await SalesPerson.changePassword({ _id: id }, "demo-password");
  owner.token = (await request("POST", "/auth/login", { userId: "demo-owner", password: "demo-password" }, null)).body.token;
});

test("old bcrypt accounts are converted at sign-in", async () => {
  const hash = await require("bcryptjs").hash("demo-password", 4);
  const id = outsider.salesPerson.id;
  await db.getPool().query('UPDATE sales_people SET "passwordHash" = $1, "passwordPlain" = NULL WHERE "_id" = $2', [hash, id]);
  const login = await request("POST", "/auth/login", { userId: "other-owner", password: "demo-password" }, null);
  assert.equal(login.status, 200);
  const stored = await SalesPerson.findById(id).select("+passwordPlain +passwordHash");
  assert.equal(stored.passwordPlain, "demo-password");
  assert.equal(stored.passwordHash, null);
});

test("pricing, ranges and measurement photos", async () => {
  const { meshes, doors, boxes } = await import("../../shared/pricing.mjs");
  const product = { meshType: meshes[0], doorType: doors[0], boxType: boxes[0] };
  const range = { ...product, code: "A1", dimensionUnit: "in", minWidth: 1, minHeight: 1, maxWidth: 100, maxHeight: 100, price: 250 };
  const added = await request("POST", "/pricing/ranges", range);
  assert.equal(added.status, 200, JSON.stringify(added.body));
  assert.equal((await request("POST", "/pricing/ranges", range)).status, 409);
  assert.equal((await request("PUT", "/pricing/ranges/A1", { ...range, price: 300 })).status, 200);
  const tall = { ...range, code: "A2", minHeight: 101, maxHeight: 120, price: 900 };
  assert.equal((await request("POST", "/pricing/ranges", tall)).status, 200);
  assert.equal((await request("POST", "/pricing/ranges", { ...tall, code: "A3" })).status, 409);
  assert.equal((await request("POST", "/pricing/ranges", { ...tall, code: "A3", minHeight: 100, feetCategory: -1 })).status, 400);
  const overlapping = await request("POST", "/pricing/ranges", { ...tall, code: "A3", minHeight: 100, feetCategory: 4 });
  assert.equal(overlapping.status, 200);
  assert.equal(overlapping.body.ranges.find(r => r.code === "A3").feetCategory, 4);
  assert.equal((await request("DELETE", "/pricing/ranges/A3")).status, 200);
  assert.equal((await request("DELETE", "/pricing/ranges/A2")).status, 200);
  const prices = await request("GET", "/pricing");
  assert.equal(prices.body.ranges[0].price, 300);
  assert.equal((await request("DELETE", "/pricing/ranges/A1")).status, 200);
  const MeshPrice = require("../src/models/MeshPrice");
  await MeshPrice.updateOne({ _id: "k" }, { $set: { price: 10 } });
  await MeshPrice.updateOne({ _id: "k" }, { $set: { price: 12 } });
  assert.deepEqual(await MeshPrice.find().lean(), [{ _id: "k", price: 12 }]);

  const image = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, ...Array(40).fill(0), 0xff, 0xd9]).toString("base64");
  const made = await MeasurementSheet.create({ salesPerson: owner.salesPerson.id, customer: customer._id,
    windows: [{ widthInches: 12, heightInches: 12 }], totalAreaSqM: 0.1, image, hasImage: true });
  assert.equal(made.image, undefined);
  const loaded = await MeasurementSheet.findById(made._id);
  loaded.notes = "kept";
  await loaded.save();
  const photo = await request("GET", `/measurements/${made._id}/image`);
  assert.equal(photo.body.image, image);

  // A second photo is saved, kept and removed independently of the first.
  const jpeg = size => "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(size, 7), Buffer.from([0xff, 0xd9])]).toString("base64");
  const [one, two] = [jpeg(590000), jpeg(589997)]; // Close to the size limit of each photo.
  const windows = [{ widthInches: 36, heightInches: 72, quantity: 1 }];
  const buyer = await Customer.create({ salesPerson: owner.salesPerson.id, name: "Photo customer", phone: "9000000001", address: "Test street" });
  await db.getPool().query("TRUNCATE mesh_prices");
  const posted = await request("POST", "/measurements", { customerId: buyer._id, windows, image: one, image2: two });
  assert.equal(posted.status, 201, JSON.stringify(posted.body));
  const path = "/measurements/" + posted.body.sheet._id;
  assert.equal(posted.body.sheet.image2, undefined);
  assert.equal(posted.body.sheet.hasImage2, true);
  assert.deepEqual((await request("GET", path + "/image")).body, { image: one, image2: two });
  const removed = await request("PUT", path, { windows, image: null });
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.equal(removed.body.sheet.hasImage, false);
  assert.equal(removed.body.sheet.hasImage2, true);
  assert.deepEqual((await request("GET", path + "/image")).body, { image: null, image2: two });
  assert.equal((await request("PUT", path, { windows, image2: "bad" })).status, 400);
  assert.equal((await request("PUT", path, { windows, image2: null })).status, 200);
  assert.equal((await request("GET", path + "/image")).status, 404);
});

test("MongoDB import preserves all records and refuses a nonempty destination", async () => {
  const { importData } = require("../scripts/import-mongodb");
  const entries = [
    ["SalesPerson", SalesPerson], ["Customer", Customer], ["MeasurementSheet", MeasurementSheet],
    ["Lead", Lead], ["SalesOrder", SalesOrder]
  ];
  const snapshot = {};
  const extra = { SalesPerson: "+passwordPlain +passwordHash", MeasurementSheet: "+image +image2" };
  const read = (name, Model) => Model.find().select(extra[name] || "").lean();
  for (const [name, Model] of entries) snapshot[name] = await read(name, Model);
  await assert.rejects(importData(name => snapshot[name] || []), /empty PostgreSQL destination/);
  await db.getPool().query("TRUNCATE sales_orders, leads, measurement_sheets, customers, sales_people, mesh_prices, range_catalogs");
  const counts = await importData(name => snapshot[name] || []);
  assert.equal(counts.sales_people, snapshot.SalesPerson.length);
  assert.equal(counts.sales_orders, snapshot.SalesOrder.length);
  for (const [name, Model] of entries) {
    const restored = await read(name, Model);
    assert.deepEqual(restored.sort((a, b) => a._id.localeCompare(b._id)), snapshot[name].sort((a, b) => a._id.localeCompare(b._id)));
  }
  const login = await request("POST", "/auth/login", { userId: "demo-owner", password: "demo-password" }, null);
  assert.equal(login.status, 200);
  assert.equal(login.body.salesPerson.id, owner.salesPerson.id);
});

test("an invalid imported reference rolls back all imported data", async () => {
  const { importData } = require("../scripts/import-mongodb");
  const person = (await SalesPerson.findById(owner.salesPerson.id).select("+passwordPlain")).toObject();
  const customer = (await Customer.findOne()).toObject();
  await db.getPool().query("TRUNCATE sales_orders, leads, measurement_sheets, customers, sales_people");
  const source = {
    SalesPerson: [person], Customer: [{ ...customer, salesPerson: "000000000000000000000000" }]
  };
  await assert.rejects(importData(name => source[name] || []), error => error.code === "23503");
  assert.deepEqual(await SalesPerson.find(), []);
  assert.deepEqual(await Customer.find(), []);
});
