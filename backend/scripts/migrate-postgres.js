require("dotenv").config();
const { migrate, close } = require("../src/db/postgres");

migrate().then(() => console.log("PostgreSQL schema is up to date."))
  .catch(error => { console.error("Migration failed:", error.message); process.exitCode = 1; })
  .finally(close);
