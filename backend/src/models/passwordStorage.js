const bcrypt = require("bcryptjs");
const bcryptHash = /^\$2[aby]\$\d{2}\$/;

// Passwords are stored as plain text so the Super Admin can view them.
// passwordHash only remains on accounts saved before this change: a bcrypt hash
// cannot be reversed, so it is replaced at the next sign-in or password change.
module.exports = function passwordStorage(schema) {
  schema.add({
    passwordPlain: { type: String, select: false, required() { return !this.passwordHash; } },
    passwordHash: { type: String, select: false }
  });

  schema.virtual("password")
    .get(function () { return this._password; })
    .set(function (password) { this._password = password; });

  schema.pre("validate", function () {
    if (this._password === undefined) return;
    if (typeof this._password !== "string" || this._password.length < 5 || this._password.length > 20) {
      this.invalidate("password", "Password must contain 5 to 20 characters.");
      return;
    }
    this.passwordPlain = this._password;
    this.passwordHash = undefined;
    this._password = undefined;
  });

  schema.methods.verifyPassword = async function (password) {
    if (this.passwordPlain) return password === this.passwordPlain;
    return this.passwordHash ? bcrypt.compare(password, this.passwordHash) : false;
  };

  // Matches the account only while its stored password is unchanged.
  schema.methods.passwordFilter = function () {
    return this.passwordPlain
      ? { passwordPlain: this.passwordPlain }
      : { passwordHash: this.passwordHash };
  };

  schema.statics.passwordUpdate = async function (password, profile = {}) {
    return {
      $set: { ...profile, passwordPlain: password },
      $unset: { passwordHash: "" },
      $inc: { sessionVersion: 1 }
    };
  };

  schema.statics.changePassword = async function (filter, password) {
    return this.findOneAndUpdate(
      filter,
      await this.passwordUpdate(password),
      { new: true }
    );
  };

  schema.statics.migrateLegacyPasswords = async function () {
    const legacyUsers = await this.collection.find(
      { password: { $type: "string" } },
      { projection: { _id: 1, password: 1 } }
    ).toArray();
    let migrated = 0;

    for (const user of legacyUsers) {
      const field = bcryptHash.test(user.password) ? "passwordHash" : "passwordPlain";
      const result = await this.collection.updateOne(
        { _id: user._id, password: user.password },
        {
          $set: { [field]: user.password },
          $unset: { password: "" },
          $inc: { sessionVersion: 1 }
        }
      );
      migrated += result.modifiedCount;
    }
    return migrated;
  };
};
