// Connects command-line scripts to whichever database backend/.env selects.
const mongoose = require("mongoose");

async function connect() {
  if (process.env.DATABASE_URL) return require("./postgres").migrate();
  await mongoose.connect(process.env.MONGO_URI);
}

async function disconnect() {
  if (process.env.DATABASE_URL) return require("./postgres").close();
  await mongoose.disconnect();
}

module.exports = { connect, disconnect };
