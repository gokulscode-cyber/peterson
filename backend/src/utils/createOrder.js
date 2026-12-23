const SalesOrder = require("../models/SalesOrder");

const SQUARE_FEET_PER_SQUARE_METER = 10.7639104167;
const PRICE_PER_SQ_FT = 300;

async function createOrder(lead, sheet, requestedToken) {
  const totalAreaSqFt = Number(sheet.totalAreaSqFt ?? (sheet.totalAreaSqM * SQUARE_FEET_PER_SQUARE_METER));
  const ratePerSqFt = Number(sheet.ratePerSqFt ?? PRICE_PER_SQ_FT);
  const totalAmount = Number(sheet.totalAmount ?? (totalAreaSqFt * ratePerSqFt));
  const previousToken = Number(lead.tokenAmount || 0);
  if (previousToken > 0 && requestedToken !== previousToken) throw Object.assign(new Error("The token already recorded on this lead cannot be changed here."), { status: 400 });
  const token = previousToken > 0 ? previousToken : requestedToken;
  if (token > totalAmount) throw Object.assign(new Error("Token amount cannot exceed the order total."), { status: 400 });

  const fields = {
    salesPerson: lead.salesPerson,
    lead: lead._id,
    customer: lead.customer,
    measurementSheet: sheet._id,
    totalAreaSqFt,
    ratePerSqFt,
    totalAmount,
    tokenAmount: token,
    tokenCollectedBy: token > 0 ? (lead.tokenCollectedBy || lead.salesPerson) : undefined,
    tokenPaidAt: token > 0 ? (lead.tokenPaidAt || new Date()) : undefined,
    balanceAmount: Math.round((totalAmount - token) * 100) / 100,
    paymentStatus: token === 0 ? "unpaid" : token >= totalAmount ? "paid" : "token-paid"
  };
  let order;
  try {
    order = await SalesOrder.create(fields);
  } catch (error) {
    if (error.code !== 11000) throw error;
    order = await SalesOrder.findOne({ lead: lead._id, salesPerson: lead.salesPerson });
    if (!order || order.tokenAmount !== token) throw error;
  }
  lead.status = "converted";
  await lead.save();
  return order;
}

module.exports = { createOrder };
