const WEATHER_API_BASE = "https://weather.googleapis.com/v1";
const GEOCODING_API_URL = "https://geocode.googleapis.com/v4/geocode/address";
const GEOCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;

const geocodeCache = new Map();
const weatherCache = new Map();

function readCache(cache, key, now = Date.now()) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache(cache, key, value, ttlMs, now = Date.now()) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of cache) {
      if (v.expiresAt <= now) cache.delete(k);
    }
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
  }
  cache.set(key, { value, expiresAt: now + ttlMs });
}

function clearGoogleWeatherCaches() {
  geocodeCache.clear();
  weatherCache.clear();
}

function weatherApiKey() {
  const key = String(process.env.GOOGLE_WEATHER_API_KEY || "").trim();
  if (!key) throw new Error("ยังไม่ได้ตั้งค่า GOOGLE_WEATHER_API_KEY ใน environment ของ backend");
  return key;
}

function googleErrorDetail(payload) {
  let detail = String(payload?.error_message || payload?.error?.message || "");
  const key = String(process.env.GOOGLE_WEATHER_API_KEY || "").trim();
  if (key) detail = detail.split(key).join("[redacted]");
  return detail.replace(/([?&]key=)[^\s&]+/gi, "$1[redacted]").replace(/\s+/g, " ").slice(0, 400);
}

async function googleJson(url, label, options = {}) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Error(`เชื่อมต่อ ${label} ไม่สำเร็จ กรุณาลองใหม่ภายหลัง`);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = googleErrorDetail(payload);
    throw new Error(`${label} ตอบ ${response.status}${detail ? `: ${detail}` : ""}`);
  }
  if (!payload || typeof payload !== "object") throw new Error(`${label} ส่งข้อมูลที่อ่านไม่ได้`);
  return payload;
}

function coordinates(latitude, longitude) {
  if (latitude == null || longitude == null || latitude === "" || longitude === "") throw new Error("ตำแหน่งที่ส่งมาไม่ถูกต้อง");
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Error("ตำแหน่งที่ส่งมาไม่ถูกต้อง");
  }
  return { latitude: lat, longitude: lng };
}

function isValidWeatherAddress(address) {
  if (typeof address !== "string") return false;
  if (!address || address.length > 200) return false;
  if (/[\x00-\x1f\x7f]/.test(address)) return false;
  if (address === "." || address === "..") return false;
  // Reject relative dot path segments (e.g. "..", "../foo", "foo/..") because
  // encodeURIComponent(".") === "." and encodeURIComponent("..") === "..".
  if (/(?:^|[\\/])\.{1,2}(?:[\\/]|$)/.test(address)) return false;
  return true;
}

async function findGoogleWeatherLocation(query, { bypassCache = false } = {}) {
  const address = String(query || "").trim();
  if (!address) throw new Error("ระบุสถานที่ที่ต้องการพยากรณ์อากาศก่อนครับ");
  if (!isValidWeatherAddress(address)) {
    throw new Error("รูปแบบชื่อสถานที่ไม่ถูกต้อง");
  }
  const cacheKey = address.toLowerCase();
  if (!bypassCache) {
    const cached = readCache(geocodeCache, cacheKey);
    if (cached) return { ...cached };
  }
  // Maps Demo Keys support v4, not the legacy /maps/api/geocode/json endpoint.
  const params = new URLSearchParams({ languageCode: "th" });
  const payload = await googleJson(`${GEOCODING_API_URL}/${encodeURIComponent(address)}?${params}`, "Google Geocoding API v4", {
    headers: { "X-Goog-Api-Key": weatherApiKey(), "X-Goog-FieldMask": "results.location,results.formattedAddress" }
  });
  const result = payload?.results?.[0];
  if (!result) throw new Error("ไม่พบสถานที่นี้จาก Google Maps");
  if (!result.location) throw new Error("Google Geocoding API v4 ส่งพิกัดที่อ่านไม่ได้");
  if (payload.results.length > 1) throw new Error("พบสถานที่ไม่ชัดเจน กรุณาระบุอำเภอ จังหวัด หรือส่งพิกัด");
  const resolved = {
    name: result.formattedAddress || address,
    ...coordinates(result.location.latitude, result.location.longitude)
  };
  writeCache(geocodeCache, cacheKey, resolved, GEOCODE_CACHE_TTL_MS);
  return { ...resolved };
}

async function lookupGoogleWeather(location, { days = 3, hours = 0, bypassCache = false } = {}) {
  const { latitude, longitude } = coordinates(location.latitude, location.longitude);
  const clampedDays = Math.max(1, Math.min(Number(days) || 3, 10));
  const clampedHours = Math.max(0, Math.min(Number(hours) || 0, 48));
  const cacheKey = `${latitude.toFixed(2)},${longitude.toFixed(2)}|${clampedDays}|${clampedHours}`;
  if (!bypassCache) {
    const cached = readCache(weatherCache, cacheKey);
    if (cached) return { ...cached, location: { ...location, latitude, longitude } };
  }
  const key = weatherApiKey();
  const query = { key, "location.latitude": String(latitude), "location.longitude": String(longitude), languageCode: "th", unitsSystem: "METRIC" };
  const currentParams = new URLSearchParams(query);
  const forecastParams = new URLSearchParams({ ...query, days: String(clampedDays) });
  const [current, daily] = await Promise.all([
    googleJson(`${WEATHER_API_BASE}/currentConditions:lookup?${currentParams}`, "Google Weather API"),
    googleJson(`${WEATHER_API_BASE}/forecast/days:lookup?${forecastParams}`, "Google Weather API")
  ]);
  const hourly = [];
  let pageToken;
  const seenTokens = new Set();
  if (clampedHours > 0) {
    do {
      const params = new URLSearchParams({ ...query, hours: String(clampedHours), pageSize: "24" });
      if (pageToken) params.set("pageToken", pageToken);
      const page = await googleJson(`${WEATHER_API_BASE}/forecast/hours:lookup?${params}`, "Google Weather API");
      hourly.push(...(page?.forecastHours || []));
      pageToken = page?.nextPageToken;
      if (pageToken && seenTokens.has(pageToken)) throw new Error("Google Weather API ส่งหน้าข้อมูลซ้ำ กรุณาลองใหม่ภายหลัง");
      if (pageToken) seenTokens.add(pageToken);
      if (seenTokens.size > 48) throw new Error("Google Weather API ส่งข้อมูลไม่ครบ กรุณาลองใหม่ภายหลัง");
    } while (pageToken && hourly.length < clampedHours);
  }
  const result = { location: { ...location, latitude, longitude }, current, daily: daily?.forecastDays || [], hourly, retrievedAt: new Date().toISOString() };
  writeCache(weatherCache, cacheKey, result, WEATHER_CACHE_TTL_MS);
  return result;
}

module.exports = { findGoogleWeatherLocation, lookupGoogleWeather, coordinates, clearGoogleWeatherCaches };
