/**
 * Helpers for parsing, normalizing, and rendering Activity GPS / location data.
 * Stored directly on Google Calendar's native `event.location` field and
 * intentionally never persisted into the Activity Archive or Link Vault.
 */

export const MAX_ACTIVITY_LOCATION_LENGTH = 500;

const COORD_PAIR_RE = /(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/;
const GOOGLE_MAPS_AT_RE = /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/;
const GOOGLE_MAPS_3D4D_RE = /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/;

export function isValidLatLng(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function formatCoords(lat, lng) {
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
}

/**
 * Extracts latitude/longitude from plain coordinates ("13.7563, 100.5018"),
 * labeled strings ("สยามพารากอน (13.74660, 100.53470)"), or Google Maps URLs.
 */
export function extractCoordsFromInput(rawInput) {
  const text = String(rawInput || "").trim();
  if (!text) return null;

  // 1. Google Maps !3d<lat>!4d<lng> (most accurate pin coordinate in place URLs)
  const pinMatch = text.match(GOOGLE_MAPS_3D4D_RE);
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 2. Google Maps /@<lat>,<lng>
  const atMatch = text.match(GOOGLE_MAPS_AT_RE);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 3. URL query params (?q=lat,lng or ?query=lat,lng or ?ll=lat,lng)
  if (/^https?:\/\//i.test(text)) {
    try {
      const parsed = new URL(text);
      for (const param of ["q", "query", "ll", "center", "destination"]) {
        const value = parsed.searchParams.get(param);
        if (!value) continue;
        const m = value.match(COORD_PAIR_RE);
        if (m) {
          const lat = Number(m[1]);
          const lng = Number(m[2]);
          if (isValidLatLng(lat, lng)) return { lat, lng };
        }
      }
    } catch {
      // Fall through to generic coordinate match.
    }
    return null;
  }

  // 4. Plain or parenthesized "lat, lng"
  const pairMatch = text.match(COORD_PAIR_RE);
  if (pairMatch) {
    const lat = Number(pairMatch[1]);
    const lng = Number(pairMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

/**
 * Extracts a human-readable place name from a Google Maps URL if present.
 */
function extractPlaceNameFromMapsUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const placeMatch = parsed.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (placeMatch?.[1]) {
      return decodeURIComponent(placeMatch[1].replace(/\+/g, " ")).trim();
    }
    const q = parsed.searchParams.get("q") || parsed.searchParams.get("query") || "";
    if (q && !COORD_PAIR_RE.test(q)) {
      return q.trim();
    }
  } catch {
    return "";
  }
  return "";
}

/**
 * Normalizes user input (GPS coordinates, Google Maps URL, or place text)
 * into a clean string suitable for Google Calendar `event.location`.
 */
export function normalizeActivityLocationInput(rawInput, customLabel = "") {
  const text = String(rawInput || "").trim().replace(/\s+/g, " ");
  const label = String(customLabel || "").trim().replace(/\s+/g, " ");
  if (!text && !label) return "";

  const coords = extractCoordsFromInput(text);
  const isUrl = /^https?:\/\//i.test(text);

  if (coords) {
    const coordStr = formatCoords(coords.lat, coords.lng);
    const resolvedLabel = label || (isUrl ? extractPlaceNameFromMapsUrl(text) : "");
    const combined = resolvedLabel ? `${resolvedLabel} (${coordStr})` : coordStr;
    return combined.slice(0, MAX_ACTIVITY_LOCATION_LENGTH);
  }

  if (isUrl) {
    const extracted = extractPlaceNameFromMapsUrl(text);
    const resolved = label || extracted;
    if (!resolved) return "";
    return resolved.slice(0, MAX_ACTIVITY_LOCATION_LENGTH);
  }

  const combined = label && label !== text ? `${label} · ${text}` : (text || label);
  return combined.slice(0, MAX_ACTIVITY_LOCATION_LENGTH);
}

/**
 * Parses a stored `event.location` string into structured display + map URLs.
 */
export function parseActivityLocation(rawLocation) {
  const raw = typeof rawLocation === "string" ? rawLocation.trim() : "";
  if (!raw) return null;

  const coords = extractCoordsFromInput(raw);
  const query = coords ? `${coords.lat},${coords.lng}` : raw;

  // Clean display label: strip trailing "(lat, lng)" if a name precedes it
  let label = raw;
  if (coords) {
    const withoutParenCoords = raw
      .replace(/\(\s*-?\d{1,2}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?\s*\)/g, "")
      .trim();
    label = withoutParenCoords || formatCoords(coords.lat, coords.lng);
  }

  const encodedQuery = encodeURIComponent(query);
  return {
    raw,
    label,
    coords,
    query,
    embedUrl: `https://www.google.com/maps?q=${encodedQuery}&z=15&output=embed`,
    externalUrl: `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`
  };
}

export const DEFAULT_MAP_CENTER = { lat: 13.7563, lng: 100.5018 };
export const MIN_MAP_ZOOM = 3;
export const MAX_MAP_ZOOM = 18;
export const DEFAULT_MAP_ZOOM = 15;
const TILE_SIZE = 256;

export function clampMapZoom(zoom) {
  const num = Number(zoom);
  if (!Number.isFinite(num)) return DEFAULT_MAP_ZOOM;
  return Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, Math.round(num)));
}

/** Converts (lat, lng) at zoom z into global Web Mercator pixel coordinates. */
export function latLngToWorldPixel(lat, lng, zoom) {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, Number(lat)));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const scale = TILE_SIZE * (2 ** zoom);
  const x = ((Number(lng) + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/** Converts global Web Mercator pixel coordinates at zoom z back to (lat, lng). */
export function worldPixelToLatLng(x, y, zoom) {
  const scale = TILE_SIZE * (2 ** zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    lat: Math.max(-85.05112878, Math.min(85.05112878, lat)),
    lng: ((lng + 540) % 360) - 180
  };
}

/** Builds the OSM tile URL for (z, x, y), wrapping x horizontally. */
export function osmTileUrl(z, x, y) {
  const maxIndex = 2 ** z;
  if (y < 0 || y >= maxIndex) return null;
  const wrappedX = ((x % maxIndex) + maxIndex) % maxIndex;
  return `https://tile.openstreetmap.org/${z}/${wrappedX}/${y}.png`;
}

/** Fallback Esri World Street Map tile URL (no API key required). */
export function fallbackTileUrl(z, x, y) {
  const maxIndex = 2 ** z;
  if (y < 0 || y >= maxIndex) return null;
  const wrappedX = ((x % maxIndex) + maxIndex) % maxIndex;
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${wrappedX}`;
}

const ONLINE_OR_GENERIC_LOCATION_PATTERNS = [
  /^https?:\/\//i,
  /\b(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|webex\.com|discord\.gg|line\.me)\b/i,
  /^(?:zoom|google\s*meet|gmeet|ms\s*teams|microsoft\s*teams|teams|webex|discord|skype|facetime|line(?:\s*(?:call|meeting|vdo))?|slack(?:\s*huddle)?|gather|online|virtual|remote|wfh|work\s*from\s*home|ออนไลน์|ประชุมออนไลน์|โทร|โทรศัพท์|บ้าน|ที่บ้าน|ออฟฟิศ|ที่ทำงาน|home|office)(?:\s*[\d#:\-./()]+)?$/i,
  /^(?:ห้อง(?:ประชุม|ทำงาน|เรียน|นอน)?|meeting\s*room|conference\s*room|room|ชั้น|floor|fl\.?)\s*[\wก-๙\-./#]*$/i
];

/**
 * Returns true for online meeting labels, URLs, or generic indoor rooms that
 * should not be auto-geocoded against OpenStreetMap Nominatim.
 */
export function isLikelyOnlineOrNonGeographicLocation(rawQuery) {
  const text = String(rawQuery || "").trim().replace(/\s+/g, " ");
  if (text.length < 2) return true;
  return ONLINE_OR_GENERIC_LOCATION_PATTERNS.some((pattern) => pattern.test(text));
}

const GEOCODE_CACHE_LIMIT = 200;
const NOMINATIM_MIN_INTERVAL_MS = 1100;
const NOMINATIM_RATE_LIMIT_COOLDOWN_MS = 60_000;

const geocodeCache = new Map();
const geocodeInFlight = new Map();
let geocodeQueueTail = Promise.resolve();
let lastNominatimRequestAt = 0;
let nominatimBlockedUntil = 0;

function normalizeGeocodeCacheKey(query) {
  return String(query || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function setGeocodeCacheEntry(key, value) {
  if (geocodeCache.has(key)) {
    geocodeCache.delete(key);
  } else if (geocodeCache.size >= GEOCODE_CACHE_LIMIT) {
    const oldestKey = geocodeCache.keys().next().value;
    if (oldestKey !== undefined) geocodeCache.delete(oldestKey);
  }
  geocodeCache.set(key, value);
}

function waitForDelay(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new Error("Aborted"));
    }
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

function enqueueNominatimTask(task, { minIntervalMs = NOMINATIM_MIN_INTERVAL_MS, signal } = {}) {
  const run = async () => {
    if (signal?.aborted) throw new Error("Aborted");
    const waitMs = Math.max(0, lastNominatimRequestAt + minIntervalMs - Date.now());
    if (waitMs > 0) {
      await waitForDelay(waitMs, signal);
    }
    if (signal?.aborted) throw new Error("Aborted");
    lastNominatimRequestAt = Date.now();
    return task();
  };

  const resultPromise = geocodeQueueTail.then(run, run);
  geocodeQueueTail = resultPromise.catch(() => {});
  return resultPromise;
}

export function __resetGeocodeStateForTest() {
  geocodeCache.clear();
  geocodeInFlight.clear();
  geocodeQueueTail = Promise.resolve();
  lastNominatimRequestAt = 0;
  nominatimBlockedUntil = 0;
}

function attachAbortSubscriber(entry, signal) {
  if (!signal) {
    entry.subscribers += 1;
    return entry.promise;
  }
  if (signal.aborted) return Promise.reject(new Error("Aborted"));

  entry.subscribers += 1;
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      entry.subscribers -= 1;
      if (entry.subscribers <= 0) {
        entry.internalController?.abort();
      }
      reject(new Error("Aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    entry.promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

/**
 * Resolves a free-text place name into coordinates via OpenStreetMap Nominatim,
 * with in-memory caching, in-flight deduplication, 1 req/s serial throttling,
 * abort support, and 429 cooldown protection.
 */
export async function geocodePlaceName(query, options = {}) {
  const text = String(query || "").trim().replace(/\s+/g, " ");
  if (!text) return null;

  const {
    background = false,
    signal,
    fetchImpl = fetch,
    minIntervalMs = NOMINATIM_MIN_INTERVAL_MS
  } = options;

  if (signal?.aborted) {
    throw new Error("Aborted");
  }

  if (background && isLikelyOnlineOrNonGeographicLocation(text)) {
    return null;
  }

  const cacheKey = normalizeGeocodeCacheKey(text);
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  if (Date.now() < nominatimBlockedUntil) {
    if (background) return null;
    throw new Error("Nominatim rate limited");
  }

  const existingEntry = geocodeInFlight.get(cacheKey);
  if (existingEntry) {
    return attachAbortSubscriber(existingEntry, signal);
  }

  const internalController = typeof AbortController !== "undefined" ? new AbortController() : null;
  const entry = {
    internalController,
    subscribers: 0,
    promise: null
  };

  entry.promise = enqueueNominatimTask(async () => {
    if (Date.now() < nominatimBlockedUntil) {
      if (background) return null;
      throw new Error("Nominatim rate limited");
    }

    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(text)}`;
    const res = await fetchImpl(url, {
      headers: { Accept: "application/json" },
      signal: internalController?.signal
    });

    if (res.status === 429 || res.status === 503) {
      nominatimBlockedUntil = Date.now() + NOMINATIM_RATE_LIMIT_COOLDOWN_MS;
      if (background) return null;
      throw new Error(`Nominatim HTTP ${res.status}`);
    }

    if (!res.ok) return null;
    const results = await res.json();
    const first = Array.isArray(results) ? results[0] : null;
    if (!first) {
      setGeocodeCacheEntry(cacheKey, null);
      return null;
    }
    const lat = Number(first.lat);
    const lng = Number(first.lon);
    if (!isValidLatLng(lat, lng)) {
      setGeocodeCacheEntry(cacheKey, null);
      return null;
    }
    const resolved = {
      lat,
      lng,
      displayName: typeof first.display_name === "string" ? first.display_name.split(",")[0].trim() : text
    };
    setGeocodeCacheEntry(cacheKey, resolved);
    return resolved;
  }, { minIntervalMs, signal: internalController?.signal }).finally(() => {
    if (geocodeInFlight.get(cacheKey) === entry) {
      geocodeInFlight.delete(cacheKey);
    }
  });

  geocodeInFlight.set(cacheKey, entry);
  return attachAbortSubscriber(entry, signal);
}
