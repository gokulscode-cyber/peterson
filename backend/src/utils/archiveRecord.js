const mongoose = require("mongoose");

module.exports = function archiveRecord(Model) {
  return async (req, res, next) => {
    try {
      if (!mongoose.isObjectIdOrHexString(req.params.id)) {
        return res.status(400).json({ message: "Invalid record ID." });
      }
      const record = await Model.findOneAndUpdate(
        { _id: req.params.id, salesPerson: req.salesPerson._id, deletedAt: null },
        { $set: { deletedAt: new Date() } }
      );
      if (!record) return res.status(404).json({ message: "Record not found." });
      res.sendStatus(204);
    } catch (error) { next(error); }
  };
};
