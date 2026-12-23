export function customerKey(record) {
  const name = record.customer?.name?.trim().replace(/\s+/g, " ").toLowerCase();
  const phone = record.customer?.phone?.replace(/\D/g, "");
  return name && phone ? JSON.stringify([name, phone]) : record.customer?._id || record._id;
}

export function groupCustomers(records) {
  const groups = new Map();
  for (const item of records) {
    const key = customerKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

export function activeMeasurements(sheets, leads, orders) {
  // A converted lead alone must not bring back an archived order's sheet.
  const ids = new Set(orders.map(order => order.measurementSheet));
  for (const lead of leads) {
    if (lead.status === "pending" && lead.measurementSheet) ids.add(lead.measurementSheet._id);
  }
  return sheets.filter(sheet => ids.has(sheet._id));
}
