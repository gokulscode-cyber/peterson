const jwt = require("jsonwebtoken");
const SalesPerson = require("../models/SalesPerson");

module.exports = async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: "Please log in to continue." });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const person = await SalesPerson.findById(decoded.id).select("_id fullName userId phone");
    if (!person) return res.status(401).json({ message: "Account not found. Please log in again." });
    req.salesPerson = person;
    next();
  } catch (_error) {
    return res.status(401).json({ message: "Session expired. Please log in again." });
  }
};
