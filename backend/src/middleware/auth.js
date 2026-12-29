const jwt = require("jsonwebtoken");
const SalesPerson = require("../models/SalesPerson");

module.exports = async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: "Please log in to continue." });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const person = await SalesPerson.findById(decoded.id).select("_id fullName userId phone role roleTitle protectedAdmin active permissions sessionVersion");
    if (!person) return res.status(401).json({ message: "Account not found. Please log in again." });
    if (!person.active || (decoded.version ?? 0) !== person.sessionVersion) {
      return res.status(401).json({ message: "Session revoked. Please sign in again." });
    }
    req.salesPerson = person;
    next();
  } catch (_error) {
    return res.status(401).json({ message: "Session expired. Please log in again." });
  }
};

module.exports.requireModule = key => (req, res, next) => {
  if (!req.salesPerson.permissions[key]) return res.status(403).json({ message: "Access disabled for " + key + "." });
  next();
};
