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

async function photon(path, params, timeout = 4000) {
  const url = new URL("https://photon.komoot.io/" + path);
  url.search = new URLSearchParams({ lang: "en", ...params });
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: { "User-Agent": "PetersonCustomerPortal/1.0" }
  });
  if (!response.ok) throw new Error("Place lookup unavailable");
  return ((await response.json()).features || []).map(feature => feature.properties);
}

const addressParts = p => [...new Set([p.name, p.housenumber, p.street, p.locality, p.district,
  p.city || p.county, p.state, p.postcode, p.country].filter(Boolean))];

function suggestion(parts) {
  return { address: parts.join(", "), title: parts[0], detail: parts.slice(1).join(", ") };
}

// Fills in places missing from saved addresses and the local postal directory.
async function placeSearch(input, near) {
  if (input.length > 120) return [];
  const found = (await photon("api/", { q: input, countrycode: "IN", limit: "10",
    lat: near.latitude, lon: near.longitude }))
    .filter(p => p.countrycode === "IN").map(addressParts)
    .filter(parts => parts.length > 1).map(suggestion).filter(item => item.address.length <= 500);
  // The search tolerates spelling mistakes, so close results are better than none.
  const exact = found.filter(item => matches(input, item.address));
  return exact.length ? exact : found;
}

// Streets around a point change rarely, and every keystroke would ask for the same list.
const streetCache = new Map();
async function nearbyStreets(near) {
  const key = near.latitude + "," + near.longitude;
  if (!streetCache.has(key)) {
    const streets = (await photon("reverse", { lat: near.latitude, lon: near.longitude,
      radius: "5", limit: "50", osm_tag: "highway" }))
      .filter(p => p.countrycode === "IN" && p.type === "street" && p.name).map(addressParts);
    if (streetCache.size >= 100) streetCache.delete(streetCache.keys().next().value);
    streetCache.set(key, streets);
  }
  return streetCache.get(key);
}

// "11" or "11 beach" becomes "11, Beach Road, ...": the typed door number on a real nearby street.
async function doorSearch(input, near) {
  const [, door, street] = input.match(/^(\d{1,4}[a-z]?(?:[/-]\d{1,4}[a-z]?)?)(?:[\s,]+(.*))?$/i) || [];
  if (!door) return [];
  return (await nearbyStreets(near)).filter(parts => !street || matches(street, parts.join(", ")))
    .map(([name, ...area]) => suggestion([door + ", " + name, ...area]));
}

const streetSearch = async near => (await nearbyStreets(near)).map(suggestion);

// Turns a GPS pin into a readable address. Returns "" when nothing is mapped there.
async function reverseSearch({ latitude, longitude }) {
  const [place] = await photon("reverse", { lat: latitude, lon: longitude }, 5000);
  return place ? addressParts(place).join(", ").slice(0, 500) : "";
}

module.exports = { placeSearch, doorSearch, streetSearch, directorySearch, reverseSearch };
