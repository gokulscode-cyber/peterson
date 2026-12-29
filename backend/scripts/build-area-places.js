// Rebuilds src/data/areaPlaces.json from OpenStreetMap (ODbL, credit "OpenStreetMap contributors").
// Run rarely, when new streets are needed: node scripts/build-area-places.js
const { writeFileSync } = require("node:fs");
const path = require("node:path");

const AREA = "(around:40000,11.75,79.77)";
const others = scope => `nwr[place][name]${scope};nwr[amenity][name]${scope};nwr[shop][name]${scope};nwr[office][name]${scope};`;
const things = scope => `way[highway][name]${scope};${others(scope)}`;
const LOCAL = ["suburb", "village", "neighbourhood", "quarter", "locality", "hamlet"];

async function query(text) {
  const response = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST", signal: AbortSignal.timeout(90000),
    headers: { "User-Agent": "PetersonCustomerPortal/1.0" },
    body: new URLSearchParams({ data: `[out:json][timeout:60];${text}` })
  });
  if (!response.ok) throw new Error("Overpass returned HTTP " + response.status);
  const { elements, remark } = await response.json();
  if (remark || !elements.length) throw new Error(remark || "No places returned");
  return elements;
}

const distance = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * 0.98) * 111;
function nearest(point, list, limit) {
  let best, km = limit;
  for (const item of list) {
    const d = distance(point, item);
    if (d < km) { best = item; km = d; }
  }
  return best;
}

// Keep a point about every 60 m so a pin can be matched to the road beside it.
function sample(geometry) {
  const kept = [];
  geometry.forEach((point, i) => {
    const last = kept.at(-1);
    if (!last) return kept.push(point);
    const steps = Math.ceil(distance(geometry[i - 1], point) / 0.06);
    for (let s = 1; s <= steps; s++) {
      const from = geometry[i - 1];
      const next = { lat: from.lat + (point.lat - from.lat) * s / steps, lon: from.lon + (point.lon - from.lon) * s / steps };
      if (distance(kept.at(-1), next) >= 0.05) kept.push(next);
    }
  });
  return kept;
}

// Some mapped PIN codes are wrong, so take the most common of the nearest ones.
function commonPin(point, pins) {
  const counts = {};
  pins.map(pin => ({ pin, km: distance(point, pin) })).filter(({ km }) => km < 1.5)
    .sort((x, y) => x.km - y.km).slice(0, 7).forEach(({ pin }) => {
      const code = pin.tags["addr:postcode"].replace(" ", "");
      counts[code] = (counts[code] || 0) + 1;
    });
  return Object.entries(counts).sort((x, y) => y[1] - x[1])[0]?.[0];
}

async function build() {
  const all = await query(`way[highway][name]${AREA};out tags geom;(${others(AREA)});out tags center;`);
  const puducherry = new Set((await query(`area['ISO3166-2'='IN-PY']->.a;(${things("(area.a)" + AREA)});out ids;`))
    .map(e => e.type + e.id));
  const items = all.map(({ type, id, lat, lon, center, geometry, tags }) => ({
    name: (tags["name:en"] || tags.name).replace(/\s+/g, " ").trim(),
    ...(geometry ? geometry[geometry.length >> 1] : { lat: lat ?? center.lat, lon: lon ?? center.lon }),
    points: geometry && sample(geometry), tags,
    state: puducherry.has(type + id) ? "Puducherry" : "Tamil Nadu"
  })).filter(item => item.name.length > 1 && item.name.length <= 120);
  const towns = items.filter(i => ["city", "town"].includes(i.tags.place));
  const localities = items.filter(i => LOCAL.includes(i.tags.place));
  const pins = items.filter(i => /^\d{3} ?\d{3}$/.test(i.tags["addr:postcode"]));
  const rows = new Map();
  for (const item of items) {
    const locality = item.tags.place ? undefined : nearest(item, localities, 3)?.name;
    const town = nearest(item, towns.filter(t => t.state === item.state), 15)?.name;
    const pin = commonPin(item, pins);
    const parts = [...new Set([item.name, locality, town, pin ? item.state + " " + pin : item.state, "India"].filter(Boolean))];
    const kind = item.tags.highway ? "s" : item.tags.place ? "a" : "p";
    // Long streets are mapped in several pieces; one entry per locality is enough.
    const key = kind + [item.name, locality, town].join("|").toLowerCase();
    const points = (item.points || []).flatMap(p => [+p.lat.toFixed(4), +p.lon.toFixed(4)]);
    if (!rows.has(key)) rows.set(key, [kind, +item.lat.toFixed(4), +item.lon.toFixed(4), parts.join(", "), item.name.length, ...(item.points ? [points] : [])]);
    else if (item.points) rows.get(key)[5].push(...points);
  }
  writeFileSync(path.join(__dirname, "../src/data/areaPlaces.json"),
    "[\n" + [...rows.values()].map(row => JSON.stringify(row)).join(",\n") + "\n]\n");
  console.log(`Saved ${rows.size} places.`);
}

build().catch(error => { console.error(error.message); process.exitCode = 1; });
