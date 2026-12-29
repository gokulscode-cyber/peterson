// Streets and places around Cuddalore and Puducherry, © OpenStreetMap contributors.
// Rows are [kind, latitude, longitude, address, title length, street points]; kind is s(treet), a(rea) or p(lace).
const area = require("../data/areaPlaces.json").map(([kind, latitude, longitude, address, length, points = [latitude, longitude]]) => ({
  kind, points, title: address.slice(0, length), detail: address.slice(length + 2), tokens: words(address)
}));

function words(text) {
  return text.toLowerCase().normalize("NFC").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}
const hasTerms = (terms, tokens) => terms.length > 0 && terms.every(term => tokens.some(token => token.startsWith(term)));
const matches = (input, address) => hasTerms(words(input), words(address));

// Distance to the closest mapped point, so a long road counts as near anywhere along it.
function kilometres({ latitude, longitude }, { points }) {
  const scale = Math.cos(latitude * Math.PI / 180);
  let best = Infinity;
  for (let i = 0; i < points.length; i += 2) {
    best = Math.min(best, Math.hypot(points[i] - latitude, (points[i + 1] - longitude) * scale));
  }
  return best * 111;
}

function closest(list, near, limit) {
  return list.map(item => ({ item, km: kilometres(near, item) })).filter(({ km }) => km <= limit)
    .sort((a, b) => a.km - b.km).map(({ item }) => item);
}
const suggestion = ({ title, detail }, door = "") => {
  const name = door ? door + ", " + title : title;
  return { title: name, detail, address: name + ", " + detail };
};

// "11" or "11 beach" becomes "11, Beach Road, ...": the typed door number on a real nearby street.
function areaSearch(input, near) {
  const [, door, rest = ""] = input.match(/^(\d{1,4}[a-z]?(?:[/-]\d{1,4}[a-z]?)?)(?:[\s,]+(.*))?$/i) || [];
  const terms = words(input), street = words(rest);
  const doors = !door ? [] : closest(area.filter(item => item.kind === "s" &&
    (!street.length || hasTerms(street, item.tokens))), near, 40).slice(0, 5).map(item => suggestion(item, door));
  const found = closest(area.filter(item => hasTerms(terms, item.tokens)), near, 80);
  // A name starting with the typed text beats a match elsewhere in the address.
  const starts = item => words(item.title)[0]?.startsWith(terms[0]);
  return [...doors, ...found.filter(starts), ...found.filter(item => !starts(item))].slice(0, 10)
    .map(item => item.address ? item : suggestion(item));
}

const nearbyStreets = near => closest(area.filter(item => item.kind === "s"), near, 40).slice(0, 5).map(item => suggestion(item));

// The public map service covers the rest of India, but may refuse hosted servers.
// After a failure, leave it alone for a while so typing stays fast.
const RETRY_AFTER = 10 * 60 * 1000;
let blockedUntil = 0;
async function photon(path, params) {
  if (Date.now() < blockedUntil) return [];
  try {
    const url = new URL("https://photon.komoot.io/" + path);
    url.search = new URLSearchParams({ lang: "en", ...params });
    const response = await fetch(url, {
      signal: AbortSignal.timeout(3000), headers: { "User-Agent": "PetersonCustomerPortal/1.0" }
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return ((await response.json()).features || []).map(({ properties: p }) => ({
      country: p.countrycode,
      parts: [...new Set([p.name, p.housenumber, p.street, p.locality, p.district,
        p.city || p.county, p.state, p.postcode, p.country].filter(Boolean))]
    }));
  } catch (error) {
    blockedUntil = Date.now() + RETRY_AFTER;
    console.warn("Online place search unavailable:", error.message, error.cause?.code || "");
    return [];
  }
}

async function placeSearch(input, near) {
  if (input.length > 120) return [];
  const found = (await photon("api/", { q: input, countrycode: "IN", limit: "10",
    lat: near.latitude, lon: near.longitude }))
    .filter(({ country, parts }) => country === "IN" && parts.length > 1)
    .map(({ parts }) => ({ title: parts[0], detail: parts.slice(1).join(", "), address: parts.join(", ") }))
    .filter(item => item.address.length <= 500);
  // The search tolerates spelling mistakes, so close results are better than none.
  const exact = found.filter(item => matches(input, item.address));
  return exact.length ? exact : found;
}

// Turns a GPS pin into a readable address: landmark, street, area, town and PIN code.
// Returns "" when nothing is mapped there.
async function reverseSearch(point) {
  const within = (kind, limit) => closest(area.filter(item => item.kind === kind), point, limit)[0];
  const landmark = within("p", 0.15);
  const place = within("s", 0.15) || within("a", 3);
  if (place) {
    const near = landmark && landmark.title !== place.title ? "Near " + landmark.title + ", " : "";
    return near + suggestion(place).address;
  }
  if (landmark) return "Near " + suggestion(landmark).address;
  const [online] = await photon("reverse", { lat: point.latitude, lon: point.longitude });
  return online ? online.parts.join(", ").slice(0, 500) : "";
}

module.exports = { areaSearch, nearbyStreets, placeSearch, reverseSearch };
