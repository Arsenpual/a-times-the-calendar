const { XMLParser } = require("fast-xml-parser");

const GOOGLE_NEWS_RSS = "https://news.google.com/rss/search";
const GOOGLE_NEWS_TIMEOUT_MS = 10_000;
const GOOGLE_NEWS_MAX_RESULTS = 10;
const MAX_GOOGLE_NEWS_XML_BYTES = 1024 * 1024; // 1 MiB cap on RSS responses

function textValue(value) {
  if (typeof value === "string") return value.trim();
  if (value && typeof value === "object") return String(value["#text"] || "").trim();
  return "";
}

function normalizeNewsItem(item) {
  const title = textValue(item?.title);
  const url = textValue(item?.link);
  if (!title || !/^https:\/\//i.test(url)) return null;
  const source = textValue(item?.source);
  const publishedAt = Date.parse(textValue(item?.pubDate));
  return {
    title,
    url,
    source,
    publishedAt: Number.isFinite(publishedAt) ? publishedAt : null
  };
}

async function readBoundedResponseText(response, maxBytes = MAX_GOOGLE_NEWS_XML_BYTES) {
  const contentLengthHeader = response.headers?.get?.("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      throw new Error("Google News ส่งข้อมูลมีขนาดใหญ่เกินกำหนด");
    }
  }
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let totalBytes = 0;
    let text = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunkBytes = value ? value.byteLength : 0;
        totalBytes += chunkBytes;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error("Google News ส่งข้อมูลมีขนาดใหญ่เกินกำหนด");
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
      return text;
    } finally {
      reader.releaseLock?.();
    }
  }
  const fallbackText = await response.text();
  if (Buffer.byteLength(fallbackText, "utf8") > maxBytes) {
    throw new Error("Google News ส่งข้อมูลมีขนาดใหญ่เกินกำหนด");
  }
  return fallbackText;
}

function parseGoogleNewsRss(xml, cappedLimit) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    trimValues: true,
    processEntities: false
  });
  const parsed = parser.parse(xml);
  const rawItems = parsed?.rss?.channel?.item;
  const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
  return items.map(normalizeNewsItem).filter(Boolean).slice(0, cappedLimit);
}

async function searchGoogleNews(topic, { limit = 5, period = "1d", fetchImpl = fetch } = {}) {
  const normalizedTopic = String(topic || "").trim();
  if (!normalizedTopic) return [];
  const cappedLimit = Math.max(1, Math.min(Number(limit) || 5, GOOGLE_NEWS_MAX_RESULTS));
  const query = new URLSearchParams({
    q: `${normalizedTopic} when:${period}`,
    hl: "th",
    gl: "TH",
    ceid: "TH:th"
  });
  const response = await fetchImpl(`${GOOGLE_NEWS_RSS}?${query}`, {
    headers: { "User-Agent": "T.i.M.E.S. Telegram news reader/1.0" },
    signal: AbortSignal.timeout(GOOGLE_NEWS_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`Google News ตอบกลับ ${response.status}`);
  const xml = await readBoundedResponseText(response);
  return parseGoogleNewsRss(xml, cappedLimit);
}

async function getGoogleNewsTopStories({ limit = 10, fetchImpl = fetch } = {}) {
  const cappedLimit = Math.max(1, Math.min(Number(limit) || 10, GOOGLE_NEWS_MAX_RESULTS));
  const query = new URLSearchParams({ hl: "th", gl: "TH", ceid: "TH:th" });
  const response = await fetchImpl(`https://news.google.com/rss?${query}`, {
    headers: { "User-Agent": "T.i.M.E.S. Telegram news reader/1.0" },
    signal: AbortSignal.timeout(GOOGLE_NEWS_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`Google News ตอบกลับ ${response.status}`);
  const xml = await readBoundedResponseText(response);
  return parseGoogleNewsRss(xml, cappedLimit);
}

module.exports = {
  searchGoogleNews,
  getGoogleNewsTopStories,
  parseGoogleNewsRss,
  readBoundedResponseText,
  MAX_GOOGLE_NEWS_XML_BYTES
};
