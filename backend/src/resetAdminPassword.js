require("dotenv").config();
const { createInterface } = require("node:readline/promises");
const { Writable } = require("node:stream");
const mongoose = require("mongoose");
const SalesPerson = require("./models/SalesPerson");

async function reset() {
  const userId = process.argv[2]?.trim().toLowerCase();
  if (!userId || process.argv.length !== 3 || !process.stdin.isTTY) {
    throw new Error("Run npm run reset-admin-password -- USER_ID in an interactive terminal.");
  }
  // Discard terminal echo, including pasted text. Never accept a password in argv.
  const input = createInterface({
    input: process.stdin, terminal: true,
    output: new Writable({ write(chunk, encoding, done) { done(); } })
  });
  let password;
  try {
    console.log(`New password for Super Admin ${userId} (input hidden):`);
    password = await input.question("");
    if (!password.trim() || password.length < 5 || password.length > 20) {
      throw new Error("Use 5 to 20 characters.");
    }
    console.log("Confirm new password:");
    if (password !== await input.question("")) throw new Error("Passwords do not match.");
  } finally {
    input.close();
  }
  await mongoose.connect(process.env.MONGO_URI);
  const filter = { userId, role: "admin", protectedAdmin: true, deletedAt: null, active: { $ne: false } };
  const admin = await SalesPerson.findOne(filter);
  if (!admin) throw new Error("No active Super Admin found for that user ID.");
  admin.$where = filter;
  admin.password = password;
  admin.$inc("sessionVersion", 1);
  await admin.save();
  console.log("Password reset. Sign in again with your new password.");
}

reset().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
