const router = require("express").Router();
const makeToken = require("../utils/makeToken");
const SalesPerson = require("../models/SalesPerson");
const auth = require("../middleware/auth");

const publicPerson = (person) => ({
  id: person._id, active: person.active, permissions: person.permissions, fullName: person.fullName, userId: person.userId, phone: person.phone, protectedAdmin: person.protectedAdmin, role: person.role, roleTitle: person.roleTitle
});

const createAccount = require("../utils/createAccount");

const registrationOpen = async () => !(await SalesPerson.exists({ protectedAdmin: true, deletedAt: null }));

router.get("/registration", async (req, res, next) => {
  try {
    res.json({ open: await registrationOpen() });
  } catch (error) { next(error); }
});

router.post("/register", async (req, res, next) => {
  try {
    if (!(await registrationOpen())) {
      return res.status(403).json({ message: "Contact your Super Admin to create a login." });
    }
    const person = await createAccount(req.body, "sales");
    res.status(201).json({ token: makeToken(person), salesPerson: publicPerson(person) });
  } catch (error) { next(error); }
});

router.post("/login", async (req, res, next) => {
  try {
    const { userId, password } = req.body;
    if (!userId || typeof password !== "string" || !password) return res.status(400).json({ message: "Enter User ID and password." });
    const person = await SalesPerson.findOne({
      userId: String(userId).trim().toLowerCase(), deletedAt: null
    }).select("+passwordPlain +passwordHash");
    if (!person || !(await person.verifyPassword(password))) {
      return res.status(401).json({ message: "Invalid User ID or password." });
    }
    if (!person.active) return res.status(403).json({ message: "Account deactivated. Contact your Super Admin." });
    const update = { $currentDate: { lastLoginAt: true } };
    if (!person.passwordPlain) {
      update.$set = { passwordPlain: password };
      update.$unset = { passwordHash: "" };
    }
    const signedIn = await SalesPerson.findOneAndUpdate(
      { _id: person._id, ...person.passwordFilter(), active: { $ne: false } },
      update,
      { new: true }
    );
    if (!signedIn) return res.status(403).json({ message: "Account unavailable. Contact your Super Admin." });
    res.json({ token: makeToken(signedIn), salesPerson: publicPerson(signedIn) });
  } catch (error) { next(error); }
});

router.post("/logout", auth, async (req, res, next) => {
  try {
    await SalesPerson.updateOne(
      { _id: req.salesPerson._id, deletedAt: null },
      { $currentDate: { lastLogoutAt: true } }
    );
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/password", auth, async (req, res, next) => {
  try {
    const { _id, role, protectedAdmin } = req.salesPerson;
    if (role !== "admin" || !protectedAdmin) return res.status(403).json({ message: "Super Admin required." });
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== "string" || !currentPassword) {
      return res.status(400).json({ message: "Enter your current password." });
    }
    if (typeof newPassword !== "string" || !newPassword.trim() || newPassword.length < 5 || newPassword.length > 20) {
      return res.status(400).json({ message: "New password must contain 5 to 20 characters." });
    }
    const person = await SalesPerson.findById(_id).select("+passwordPlain +passwordHash sessionVersion");
    if (!person || person.sessionVersion !== req.salesPerson.sessionVersion) {
      return res.status(401).json({ message: "Please sign in again." });
    }
    if (!(await person.verifyPassword(currentPassword))) {
      return res.status(400).json({ message: "Current password is incorrect." });
    }
    if (currentPassword === newPassword) return res.status(400).json({ message: "Choose a different new password." });
    const updated = await SalesPerson.changePassword(
      { _id, role, protectedAdmin, active: { $ne: false }, ...person.passwordFilter() },
      newPassword
    );
    if (!updated) return res.status(409).json({ message: "Account changed. Please sign in again." });
    res.json({ token: makeToken(updated), salesPerson: publicPerson(updated) });
  } catch (error) { next(error); }
});

router.get("/me", auth, (req, res) => res.json({ salesPerson: publicPerson(req.salesPerson) }));

module.exports = router;
