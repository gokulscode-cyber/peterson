const SalesPerson = require("../models/SalesPerson");

function reject(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function readProfile(body, role, phoneOptional = false) {
  const { fullName, userId, phone = "" } = body || {};
  if (![fullName, userId].every(value => typeof value === "string" && value.trim()) ||
      typeof phone !== "string" || (!phoneOptional && !phone.trim())) {
    reject("All fields are required.");
  }
  if (!["sales", "admin"].includes(role)) reject("Choose Sales Person or Admin.");
  if (fullName.trim().length > 80 || phone.trim().length > 20) reject("Name or phone number is too long.");
  const normalizedId = userId.trim().toLowerCase();
  // Email IDs are expected; older short user IDs stay valid so those accounts can still be saved.
  const isEmail = normalizedId.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedId);
  if (!isEmail && !/^[a-z0-9._@-]{3,30}$/.test(normalizedId)) {
    reject("Enter a valid email ID.");
  }
  const { roleTitle } = body;
  if (roleTitle !== undefined && (typeof roleTitle !== "string" || roleTitle.trim().length > 40)) {
    reject("Role name must be 40 characters or fewer.");
  }
  return { fullName: fullName.trim(), phone: phone.trim(), userId: normalizedId, role,
    ...(roleTitle === undefined ? {} : { roleTitle: roleTitle.trim() }) };
}

module.exports = async function createAccount(body, role, access = {}) {
  const profile = readProfile(body, role);
  const { password } = body;
  if (typeof password !== "string" || !password.trim() || password.length < 5 || password.length > 20) {
    reject("Password must contain 5 to 20 characters.");
  }
  const duplicate = "This Email ID is already registered.";
  await SalesPerson.releaseDeletedUserId(profile.userId);
  if (await SalesPerson.exists({ userId: profile.userId })) reject(duplicate, 409);

  try {
    return await SalesPerson.create({
      ...profile, password, ...access
    });
  } catch (error) {
    if (error.code === 11000) reject(duplicate, 409);
    throw error;
  }
};
module.exports.readProfile = readProfile;
