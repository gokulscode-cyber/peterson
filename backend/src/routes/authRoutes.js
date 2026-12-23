const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const SalesPerson = require("../models/SalesPerson");
const auth = require("../middleware/auth");

const makeToken = (person) => jwt.sign({ id: person._id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "7d" });
const publicPerson = (person) => ({
  id: person._id, fullName: person.fullName, userId: person.userId, phone: person.phone
});

router.post("/register", async (req, res, next) => {
  try {
    const { fullName, userId, phone, password } = req.body;
    if (![fullName, userId, phone, password].every(v => typeof v === "string" && v.trim())) {
      return res.status(400).json({ message: "All fields are required." });
    }
    if (password.length < 8) return res.status(400).json({ message: "Password must contain at least 8 characters." });
    const normalizedId = userId.trim().toLowerCase();
    if (!/^[a-z0-9._@-]{3,30}$/.test(normalizedId)) {
      return res.status(400).json({ message: "User ID must be 3–30 characters: letters, numbers, @, dot, underscore or hyphen." });
    }
    const exists = await SalesPerson.findOne({ userId: normalizedId });
    if (exists) return res.status(409).json({ message: "This User ID is already registered." });
    const passwordHash = await bcrypt.hash(password, 12);
    const person = await SalesPerson.create({ fullName: fullName.trim(), userId: normalizedId, phone: phone.trim(), passwordHash });
    return res.status(201).json({ token: makeToken(person), salesPerson: publicPerson(person) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This User ID is already registered." });
    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const { userId, password } = req.body;
    if (!userId || !password) return res.status(400).json({ message: "Enter User ID and password." });
    const person = await SalesPerson.findOne({ userId: String(userId).trim().toLowerCase() });
    if (!person || !(await bcrypt.compare(password, person.passwordHash))) {
      return res.status(401).json({ message: "Invalid User ID or password." });
    }
    res.json({ token: makeToken(person), salesPerson: publicPerson(person) });
  } catch (error) { next(error); }
});

router.get("/me", auth, (req, res) => res.json({ salesPerson: publicPerson(req.salesPerson) }));

module.exports = router;
