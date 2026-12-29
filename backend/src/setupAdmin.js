require("dotenv").config();
const mongoose = require("mongoose");
const SalesPerson = require("./models/SalesPerson");

async function setup() {
  const userId = process.argv[2]?.trim().toLowerCase();
  if (!userId) throw new Error("Usage: npm run setup-admin -- USER_ID");
  await mongoose.connect(process.env.MONGO_URI);
  const target = await SalesPerson.findOne({ userId, deletedAt: null });
  if (!target) throw new Error("User ID not found. Create the account first.");
  if (!target.active) throw new Error("The account is inactive. Activate it before promoting it.");

  const promotion = { $set: { role: "admin", protectedAdmin: true } };
  if (!target.protectedAdmin) promotion.$inc = { sessionVersion: 1 };
  const person = await SalesPerson.findOneAndUpdate(
    { _id: target._id, deletedAt: null }, promotion, { new: true }
  );
  if (!person) throw new Error("Account unavailable. Retry the promotion.");

  const demoted = await SalesPerson.updateMany(
    { _id: { $ne: person._id }, protectedAdmin: true },
    { $set: { role: "admin", protectedAdmin: false }, $inc: { sessionVersion: 1 } }
  );
  console.log(`Super Admin enabled for ${userId}. Demoted ${demoted.modifiedCount} previous Super Admin account(s) to Admin.`);
}

setup().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
