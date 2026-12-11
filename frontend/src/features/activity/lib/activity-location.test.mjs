import assert from "node:assert/strict";
import {
  clampMapZoom,
  extractCoordsFromInput,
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

console.log("PASS: Activity GPS location parser and map embed URL builder");
