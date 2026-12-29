const router = require("express").Router();
const auth = require("../middleware/auth");
const Lead = require("../models/Lead");
const MeasurementSheet = require("../models/MeasurementSheet");
const archiveRecord = require("../utils/archiveRecord");

router.use(auth, auth.requireModule("leads"));
router.delete("/:id", archiveRecord(Lead));

router.get("/", async (req, res, next) => {
  try {
    // Archived leads still own their sheets and must not be recreated.
    const [sheets, existingLeads] = await Promise.all([
      MeasurementSheet.find({ salesPerson: req.salesPerson._id, deletedAt: null }).select("_id customer").lean(),
      Lead.find({ salesPerson: req.salesPerson._id }).select("measurementSheet").lean()
    ]);
    const linkedSheets = new Set(existingLeads.map(lead => String(lead.measurementSheet)));
    const missingLeads = sheets.filter(sheet => !linkedSheets.has(String(sheet._id))).map(sheet => ({
      salesPerson: req.salesPerson._id, customer: sheet.customer, measurementSheet: sheet._id
    }));
    if (missingLeads.length) await Lead.insertMany(missingLeads);
    const leads = await Lead.find({ salesPerson: req.salesPerson._id, deletedAt: null })
      .populate("customer", req.salesPerson.permissions.customers ? "name phone address location visitDate remarks" : "name")
      .populate("tokenCollectedBy", "fullName")
      .populate("measurementSheet", "totalAreaSqM totalAreaSqFt ratePerSqFt totalAmount")
      .sort({ createdAt: -1 });
    res.json({ leads });
  } catch (error) { next(error); }
});

module.exports = router;
