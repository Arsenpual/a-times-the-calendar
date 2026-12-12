import assert from "node:assert/strict";
import {
  __resetGeocodeStateForTest,
  clampMapZoom,
  extractCoordsFromInput,
  geocodePlaceName,
  isLikelyOnlineOrNonGeographicLocation,
  latLngToWorldPixel,
  normalizeActivityLocationInput,
  osmTileUrl,
  parseActivityLocation,
  worldPixelToLatLng
} from "./activity-location.js";

// 1. Plain GPS coordinates
assert.deepEqual(extractCoordsFromInput("13.7563, 100.5018"), { lat: 13.7563, lng: 100.5018 });
assert.equal(normalizeActivityLocationInput("13.7563, 100.5018"), "13.75630, 100.50180");
assert.equal(
  normalizeActivityLocationInput("13.7563, 100.5018", "กรุงเทพฯ"),
  "กรุงเทพฯ (13.75630, 100.50180)"
);

// 2. Google Maps place URL with !3d...!4d... pin coordinates
const gmapsPlaceUrl = "https://www.google.com/maps/place/Siam+Paragon/@13.7460,100.5340,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d13.74663!4d100.53471";
assert.deepEqual(extractCoordsFromInput(gmapsPlaceUrl), { lat: 13.74663, lng: 100.53471 });
assert.equal(
  normalizeActivityLocationInput(gmapsPlaceUrl),
  "Siam Paragon (13.74663, 100.53471)"
);

// 3. Google Maps ?q=lat,lng URL
assert.deepEqual(
  extractCoordsFromInput("https://maps.google.com/?q=18.7883,98.9853"),
  { lat: 18.7883, lng: 98.9853 }
);

// 4. Out-of-range coordinates rejected
assert.equal(extractCoordsFromInput("95.123, 200.456"), null);

// 5. Parsing stored location into embed + external map URLs
const parsedLabeled = parseActivityLocation("สยามพารากอน (13.74663, 100.53471)");
assert.equal(parsedLabeled.label, "สยามพารากอน");
assert.deepEqual(parsedLabeled.coords, { lat: 13.74663, lng: 100.53471 });
assert.equal(
  parsedLabeled.embedUrl,
  "https://www.google.com/maps?q=13.74663%2C100.53471&z=15&output=embed"
);
assert.equal(
  parsedLabeled.externalUrl,
  "https://www.google.com/maps/search/?api=1&query=13.74663%2C100.53471"
);

const parsedNameOnly = parseActivityLocation("เซ็นทรัลเวิลด์ กรุงเทพ");
assert.equal(parsedNameOnly.label, "เซ็นทรัลเวิลด์ กรุงเทพ");
assert.equal(parsedNameOnly.coords, null);
assert.ok(parsedNameOnly.embedUrl.startsWith("https://www.google.com/maps?q="));
assert.ok(parsedNameOnly.embedUrl.endsWith("&z=15&output=embed"));

assert.equal(parseActivityLocation("   "), null);

// 6. Web Mercator projection round-trip, zoom clamp, and OSM tile URL wrapping
assert.equal(clampMapZoom(1), 3);
assert.equal(clampMapZoom(25), 18);
const px = latLngToWorldPixel(13.74663, 100.53471, 15);
const roundTrip = worldPixelToLatLng(px.x, px.y, 15);
assert.ok(Math.abs(roundTrip.lat - 13.74663) < 1e-6);
assert.ok(Math.abs(roundTrip.lng - 100.53471) < 1e-6);
assert.equal(osmTileUrl(2, -1, 1), "https://tile.openstreetmap.org/2/3/1.png");
assert.equal(osmTileUrl(2, 1, -1), null);

// 7. Non-geographic / online meeting filter
for (const skip of ["Zoom", "Google Meet", "ประชุมออนไลน์", "ห้องประชุม 2", "https://meet.google.com/abc-defg-hij", "WFH", "ออฟฟิศ"]) {
  assert.equal(isLikelyOnlineOrNonGeographicLocation(skip), true, `expected skip for ${skip}`);
}
for (const keep of ["สยามพารากอน", "CentralWorld Bangkok", "HomePro รัชดา", "Room 111 Cafe เชียงใหม่"]) {
  assert.equal(isLikelyOnlineOrNonGeographicLocation(keep), false, `expected geographic for ${keep}`);
}

// 8. Geocode cache, in-flight deduplication, serial throttling, abort, and 429 cooldown
__resetGeocodeStateForTest();
let fetchCount = 0;
const fetchTimestamps = [];
const mockFetch = async () => {
  fetchCount += 1;
  fetchTimestamps.push(Date.now());
  return {
    ok: true,
    status: 200,
    json: async () => [{ lat: "13.74663", lon: "100.53471", display_name: "Siam Paragon, Bangkok" }]
  };
};

// Background online location skips network completely
assert.equal(await geocodePlaceName("Zoom", { background: true, fetchImpl: mockFetch, minIntervalMs: 25 }), null);
assert.equal(fetchCount, 0);

// Concurrent requests for same place deduplicate to 1 fetch, subsequent request hits cache
const [firstRes, secondRes] = await Promise.all([
  geocodePlaceName("Siam Paragon", { background: true, fetchImpl: mockFetch, minIntervalMs: 25 }),
  geocodePlaceName("  siam   paragon ", { background: true, fetchImpl: mockFetch, minIntervalMs: 25 })
]);
assert.equal(firstRes?.displayName, "Siam Paragon");
assert.deepEqual(firstRes, secondRes);
assert.equal(fetchCount, 1);

const cachedRes = await geocodePlaceName("Siam Paragon", { background: true, fetchImpl: mockFetch, minIntervalMs: 25 });
assert.deepEqual(cachedRes, firstRes);
assert.equal(fetchCount, 1);

// Distinct queries are serialized with at least minIntervalMs spacing
await Promise.all([
  geocodePlaceName("CentralWorld", { background: true, fetchImpl: mockFetch, minIntervalMs: 30 }),
  geocodePlaceName("IconSiam", { background: true, fetchImpl: mockFetch, minIntervalMs: 30 })
]);
assert.equal(fetchCount, 3);
assert.ok(fetchTimestamps[2] - fetchTimestamps[1] >= 25, "distinct geocode calls must be serially spaced");

// Aborting before queued execution prevents network call
const ac = new AbortController();
ac.abort();
await assert.rejects(
  () => geocodePlaceName("Chatuchak Market", { background: true, signal: ac.signal, fetchImpl: mockFetch, minIntervalMs: 25 }),
  /Aborted/
);
assert.equal(fetchCount, 3);

// 429 triggers cooldown so subsequent background call skips fetch
__resetGeocodeStateForTest();
let rateLimitedFetches = 0;
const rateLimitedFetch = async () => {
  rateLimitedFetches += 1;
  return { ok: false, status: 429, json: async () => [] };
};
assert.equal(await geocodePlaceName("MBK Center", { background: true, fetchImpl: rateLimitedFetch, minIntervalMs: 10 }), null);
assert.equal(rateLimitedFetches, 1);
assert.equal(await geocodePlaceName("Asiatique", { background: true, fetchImpl: rateLimitedFetch, minIntervalMs: 10 }), null);
assert.equal(rateLimitedFetches, 1);
__resetGeocodeStateForTest();

console.log("PASS: Activity GPS location parser, map embed URL builder, and rate-limited geocoder");
