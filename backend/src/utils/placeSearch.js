const directory = require("../data/places.json");
const lookup = import("../../../shared/placeLookup.mjs");

async function directorySearch(input) {
  const { matches } = await lookup;
  return directory.map(({ title, detail }) => ({ title, detail, address: title + ", " + detail }))
    .filter(item => matches(input, item.address)).slice(0, 5);
}

// If the map service refuses this server, stop asking for a while so the browser
// can take over at once instead of waiting for another failure.
const RETRY_AFTER = 10 * 60 * 1000;
let blockedUntil = 0;
async function online(name, ...args) {
  if (Date.now() < blockedUntil) throw new Error("Place lookup unavailable");
  try {
    return await (await lookup)[name](...args);
  } catch (error) {
    blockedUntil = Date.now() + RETRY_AFTER;
    console.warn("Place lookup failed, browsers will search directly:", error.message, error.cause?.code || "");
    throw error;
  }
}

module.exports = {
  directorySearch,
  searchOnline: (...args) => online("searchOnline", ...args),
  reverseSearch: location => online("reverseSearch", location)
};
