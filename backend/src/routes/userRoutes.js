const router = require("express").Router();
const { randomBytes } = require("node:crypto");
const SalesPerson = require("../models/SalesPerson");
const auth = require("../middleware/auth");
const createAccount = require("../utils/createAccount");
const makeToken = require("../utils/makeToken");
const fields = "_id fullName userId role roleTitle protectedAdmin active permissions createdAt lastLoginAt lastLogoutAt";

router.use(auth, (req, res, next) => {
  if (req.salesPerson.role !== "admin") {
    return res.status(403).json({ message: "Admin access required." });
  }
  next();
});

router.get("/", async (req, res, next) => {
  try {
    const profiles = req.salesPerson.protectedAdmin && req.query.profiles === "1";
    const users = await SalesPerson.find({ deletedAt: null }).select(profiles ? fields + " phone" : fields).sort({ fullName: 1, userId: 1 });
    if (profiles) {
      for (const user of users) {
        if (user.protectedAdmin && String(user._id) !== String(req.salesPerson._id)) user.phone = undefined;
      }
    }
    res.json({ users });
  } catch (error) { next(error); }
});

router.delete("/:id", async (req, res, next) => {
  const { id } = req.params;
  if (!req.salesPerson.protectedAdmin || String(req.salesPerson._id) === id) {
    return res.status(403).json({ message: "You cannot delete this account." });
  }
  if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(400).json({ message: "Invalid user ID." });
  try {
    const result = await SalesPerson.updateOne(
      { _id: id, protectedAdmin: { $ne: true }, deletedAt: null },
      { $set: { active: false, deletedAt: new Date() }, $inc: { sessionVersion: 1 } }
    );
    if (!result.matchedCount) return res.status(404).json({ message: "User unavailable for deletion." });
    res.status(204).end();
  } catch (error) { next(error); }
});

router.use("/:id/profile", (req, res, next) => {
  if (!req.salesPerson.protectedAdmin) return res.status(403).json({ message: "Super Admin required." });
  const { id } = req.params;
  if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(400).json({ message: "Invalid user ID." });
  req.editingSelf = String(req.salesPerson._id) === id;
  req.profileFilter = { _id: id, deletedAt: null, protectedAdmin: req.editingSelf ? true : { $ne: true } };
  next();
});

router.get("/:id/profile", async (req, res, next) => {
  try {
    const user = await SalesPerson.findOne(req.profileFilter).select(fields + " phone +passwordPlain");
    if (!user) return res.status(404).json({ message: "User unavailable for editing." });
    const { passwordPlain, ...profileData } = user.toObject();
    res.set("Cache-Control", "no-store");
    res.json({ user: profileData, password: passwordPlain || null });
  } catch (error) { next(error); }
});

router.patch("/:id/profile", async (req, res, next) => {
  try {
    if (req.editingSelf && req.body?.role && req.body.role !== "admin") {
      return res.status(403).json({ message: "Super Admin access is protected." });
    }
    const profile = createAccount.readProfile(req.body, req.editingSelf ? "admin" : req.body?.role, req.editingSelf);
    await SalesPerson.releaseDeletedUserId(profile.userId);
    let update = { $set: profile };
    const hasPassword = req.body &&
      Object.prototype.hasOwnProperty.call(req.body, "password") &&
      req.body.password !== "";
    if (hasPassword) {
      if (req.editingSelf) {
        const { currentPassword } = req.body;
        if (typeof currentPassword !== "string" || !currentPassword) {
          return res.status(400).json({ message: "Enter your current password." });
        }
        const owner = await SalesPerson.findOne(req.profileFilter).select("+passwordPlain +passwordHash sessionVersion");
        if (!owner || owner.sessionVersion !== req.salesPerson.sessionVersion) {
          return res.status(401).json({ message: "Please sign in again." });
        }
        if (!(await owner.verifyPassword(currentPassword))) {
          return res.status(400).json({ message: "Current password is incorrect." });
        }
        if (currentPassword === req.body.password) {
          return res.status(400).json({ message: "Choose a different new password." });
        }
        Object.assign(req.profileFilter, owner.passwordFilter());
      }
      if (typeof req.body.password !== "string" || !req.body.password.trim() ||
          req.body.password.length < 5 || req.body.password.length > 20) {
        return res.status(400).json({ message: "Password must contain 5 to 20 characters." });
      }
      update = await SalesPerson.passwordUpdate(req.body.password, profile);
    }
    if (!req.editingSelf && req.body.access !== undefined) {
      const access = readAccess(req.body.access);
      Object.assign(update.$set, access);
      if (!access.active) update.$inc = { ...update.$inc, sessionVersion: 1 };
    }
    const renewSession = req.editingSelf && hasPassword;
    const user = await SalesPerson.findOneAndUpdate(req.profileFilter, update,
      { new: true, runValidators: true }).select(fields + " phone" + (renewSession ? " sessionVersion" : ""));
    if (!user) return res.status(404).json({ message: "User unavailable for editing." });
    if (renewSession) {
      const { sessionVersion, ...profileData } = user.toObject();
      return res.json({ user: profileData, token: makeToken(user) });
    }
    res.json({ user });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This Email ID is already registered." });
    next(error);
  }
});

function readAccess(body) {
  const { active, permissions } = body || {};
  if (typeof active !== "boolean" || !permissions || Array.isArray(permissions) ||
      Object.keys(permissions).length !== SalesPerson.modules.length ||
      !SalesPerson.modules.every(key => typeof permissions[key] === "boolean")) {
    throw Object.assign(new Error("Provide account status and all four permissions."), { status: 400 });
  }
  return { active, permissions };
}

router.patch("/:id/access", async (req, res, next) => {
  if (!req.salesPerson.protectedAdmin) return res.status(403).json({ message: "Super Admin required." });
  try {
    const { id } = req.params;
    if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(400).json({ message: "Invalid user ID." });
    const access = readAccess(req.body);
    const update = { $set: access };
    if (!access.active) update.$inc = { sessionVersion: 1 };
    const user = await SalesPerson.findOneAndUpdate(
      { _id: id, deletedAt: null, protectedAdmin: { $ne: true } }, update, { new: true, runValidators: true }
    ).select(fields);
    if (!user) {
      const exists = await SalesPerson.exists({ _id: id, deletedAt: null });
      return res.status(exists ? 403 : 404).json({ message: exists ? "Super Admin access is protected." : "User not found." });
    }
    res.json({ user });
  } catch (error) { next(error); }
});

router.post("/", async (req, res, next) => {
  if (!req.salesPerson.protectedAdmin) {
    return res.status(403).json({ message: "Only a Super Admin can create logins." });
  }
  try {
    const body = req.body || {};
    const access = body.active === undefined && body.permissions === undefined ? {} : readAccess(body);
    const hasUserId = Object.prototype.hasOwnProperty.call(body, "userId");
    const person = hasUserId
      ? await createAccount(body, body.role, access)
      : await createAccountWithGeneratedUserId(body, access);
    const { _id, fullName, userId, role, roleTitle, protectedAdmin, active, permissions, createdAt, lastLoginAt, lastLogoutAt } = person;
    res.status(201).json({ user: { _id, fullName, userId, phone: person.phone, role, roleTitle, protectedAdmin, active, permissions, createdAt, lastLoginAt, lastLogoutAt } });
  } catch (error) { next(error); }
});

async function createAccountWithGeneratedUserId(body, access) {
  const name = typeof body.fullName === "string" ? body.fullName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 21) : "";
  const prefix = name || "user";
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await createAccount({
        ...body, userId: `${prefix}-${randomBytes(4).toString("hex")}`
      }, body.role, access);
    } catch (error) {
      if (error.status !== 409 || attempt === 4) throw error;
    }
  }
  throw new Error("Unable to generate a unique User ID.");
}

router.patch("/:id/role", async (req, res, next) => {
  try {
    const { id } = req.params;
    const role = req.body?.role;
    if (!/^[a-f\d]{24}$/i.test(id) || !["admin", "sales"].includes(role)) {
      return res.status(400).json({ message: "Invalid user or role." });
    }
    if (String(req.salesPerson._id) === id) {
      return res.status(403).json({ message: "You cannot change your own role." });
    }
    const user = await SalesPerson.findOneAndUpdate(
      { _id: id, deletedAt: null, protectedAdmin: { $ne: true } },
      { $set: { role, roleTitle: "" } }, { new: true, runValidators: true }
    ).select(fields);
    if (!user) {
      const exists = await SalesPerson.exists({ _id: id, deletedAt: null });
      return res.status(exists ? 403 : 404).json({
        message: exists ? "Protected admins cannot be changed here." : "User not found."
      });
    }
    res.json({ user });
  } catch (error) { next(error); }
});

module.exports = router;
