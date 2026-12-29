// OpenStreetMap lookups through Photon. The backend runs these first; the browser
// repeats them when the hosting provider's address cannot reach the service.
export const MAX_SUGGESTIONS = 5;

function words(text) {
  return text.toLowerCase().normalize("NFC").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}

export function matches(input, address) {
  const terms = words(input);
  const tokens = words(address);
  return terms.length > 0 && terms.every(term => tokens.some(token => token.startsWith(term)));
}

export const unique = list =>
  [...new Map(list.map(item => [item.address, item])).values()].slice(0, MAX_SUGGESTIONS);

async function photon(path, params, timeout = 4000) {
  const url = new URL("https://photon.komoot.io/" + path);
  url.search = new URLSearchParams({ lang: "en", ...params });
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    // Browsers identify themselves; a custom header there would only add a preflight.
    ...(typeof window === "undefined" ? { headers: { "User-Agent": "PetersonCustomerPortal/1.0" } } : {})
  });
  if (!response.ok) throw new Error("Place lookup returned HTTP " + response.status);
  return ((await response.json()).features || []).map(feature => feature.properties);
}

const addressParts = p => [...new Set([p.name, p.housenumber, p.street, p.locality, p.district,
  p.city || p.county, p.state, p.postcode, p.country].filter(Boolean))];

function suggestion(parts) {
  return { address: parts.join(", "), title: parts[0], detail: parts.slice(1).join(", ") };
}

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

// Throws only when the service cannot be reached.
export async function searchOnline(input, near, { saved = [], postal = [] } = {}) {
  const [doors, places] = await Promise.allSettled([doorSearch(input, near), placeSearch(input, near)]);
  if (places.status === "rejected" && !doors.value?.length) throw places.reason;
  const online = [...(doors.value || []), ...(places.value || [])];
  // Nearby streets and shops are more useful than post offices elsewhere in India.
  const items = unique([...saved, ...online, ...postal]);
  if (items.length) return { source: online.length ? "osm" : "local", items };
  return { source: "osm", nearby: true, items: unique((await nearbyStreets(near)).map(suggestion)) };
}

// Turns a GPS pin into a readable address. Returns "" when nothing is mapped there.
export async function reverseSearch({ latitude, longitude }) {
  const [place] = await photon("reverse", { lat: latitude, lon: longitude }, 5000);
  return place ? addressParts(place).join(", ").slice(0, 500) : "";
}
