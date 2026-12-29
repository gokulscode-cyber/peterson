const jwt = require("jsonwebtoken");

module.exports = person => jwt.sign(
  { id: person._id, version: person.sessionVersion },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
);
