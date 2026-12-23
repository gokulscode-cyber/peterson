const directory = require("../data/places.json");

function words(text) {
  return text.toLowerCase().normalize("NFC").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}

function matches(input, address) {
  const terms = words(input);
  const tokens = words(address);
  return terms.length > 0 && terms.every(term => tokens.some(token => token.startsWith(term)));
}

function directorySearch(input) {
  return directory.map(({ title, detail }) => ({ title, detail, address: title + ", " + detail }))
    .filter(item => matches(input, item.address)).slice(0, 5);
}

// Occasional fallback for places missing from the local postal directory.
async function placeSearch(input) {
  if (!/\p{L}/u.test(input) || input.length > 120) return [];
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({ q: input, countrycode: "IN", lang: "en", limit: "6" });
  const response = await fetch(url, {
    signal: AbortSignal.timeout(4000),
    headers: { "User-Agent": "PetersonCustomerPortal/1.0" }
  });
  if (!response.ok) throw new Error("Place lookup unavailable");
  const { features } = await response.json();
  const results = new Map();
  for (const { properties: p } of features) {
    if (p.countrycode !== "IN") continue;
    const parts = [...new Set([p.name, p.housenumber, p.street, p.locality, p.district,
      p.city || p.county, p.state, p.postcode, p.country].filter(Boolean))];
    const address = parts.join(", ");
    if (parts.length < 2 || address.length > 500 || !matches(input, address)) continue;
    results.set(address, { address, title: parts[0], detail: parts.slice(1).join(", ") });
  }
  return [...results.values()];
}

module.exports = { placeSearch, directorySearch };
