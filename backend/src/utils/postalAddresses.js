const offices = require("india-pincode-lookup/pincodes.json");

function normalize(text) {
  return text.toLowerCase().replace(/[\s.,-]+/g, "");
}

const suffix = /\s+[BSH]\.O$/i;
const names = offices.map(o => normalize(o.officeName.replace(suffix, "")));

function postalAddresses(input) {
  const term = normalize(input);
  if (term.length < 3) return [];
  const byPin = /^\d+$/.test(term);
  const found = new Map();
  for (let i = 0; i < offices.length; i++) {
    const office = offices[i];
    const key = byPin ? String(office.pincode) : names[i];
    if (!key.startsWith(term)) continue;
    const title = office.officeName.replace(suffix, "");
    const state = office.stateName.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
    const detail = [office.districtName, state + " " + office.pincode, "India"].join(", ");
    const address = title + ", " + detail;
    const rank = (key === term ? 4 : 0) + (/\s[SH]\.O$/i.test(office.officeName) ? 2 : 0)
      + (office.stateName === "TAMIL NADU" ? 1 : 0);
    found.set(address, { title, detail, address, rank });
  }
  return [...found.values()].sort((a, b) => b.rank - a.rank || a.title.length - b.title.length)
    .slice(0, 5).map(({ title, detail, address }) => ({ title, detail, address }));
}

module.exports = postalAddresses;
