const fs = require("node:fs");
const path = require("node:path");
const { Resvg } = require("@resvg/resvg-js");

const TEMPLATE_PATH = path.resolve(__dirname, "../../assets/share-card-template.png");
const FONT_REGULAR_PATH = path.resolve(__dirname, "../../assets/fonts/Sarabun-Regular.ttf");
const FONT_BOLD_PATH = path.resolve(__dirname, "../../assets/fonts/Sarabun-Bold.ttf");

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CACHE_ENTRIES = 80;
const pngCache = new Map();

let cachedTemplateDataUri = null;
let cachedFontFiles = null;

function getTemplateDataUri() {
  if (cachedTemplateDataUri !== null) return cachedTemplateDataUri;
  const buf = fs.readFileSync(TEMPLATE_PATH);
  cachedTemplateDataUri = `data:image/png;base64,${buf.toString("base64")}`;
  return cachedTemplateDataUri;
}

function getFontFiles() {
  if (cachedFontFiles !== null) return cachedFontFiles;
  cachedFontFiles = [FONT_REGULAR_PATH, FONT_BOLD_PATH].filter((p) => fs.existsSync(p));
  return cachedFontFiles;
}

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripUnsupportedEmoji(value) {
  return String(value ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isValidTimeZone(tz) {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

function formatThaiIsoDate(isoDate) {
  if (!ISO_DATE_RE.test(String(isoDate || ""))) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("th-TH", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(dt);
}

function formatScheduleLine(share) {
  const tz = isValidTimeZone(share?.timeZone) ? share.timeZone : "Asia/Bangkok";
  if (share?.isAllDay) {
    const startLabel = formatThaiIsoDate(share.startDate);
    if (!startLabel) return "ทั้งวัน";
    if (share.endDate && ISO_DATE_RE.test(share.endDate) && share.endDate > share.startDate) {
      const endLabel = formatThaiIsoDate(share.endDate);
      return `${startLabel} – ${endLabel} · ทั้งวัน`;
    }
    return `${startLabel} · ทั้งวัน`;
  }
  if (share?.startDateTime && share?.endDateTime) {
    const startDt = new Date(share.startDateTime);
    const endDt = new Date(share.endDateTime);
    if (!Number.isNaN(startDt.getTime()) && !Number.isNaN(endDt.getTime())) {
      const dateStr = new Intl.DateTimeFormat("th-TH", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: tz
      }).format(startDt);
      const timeFmt = new Intl.DateTimeFormat("th-TH", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: tz
      });
      return `${dateStr}  ·  ${timeFmt.format(startDt)} – ${timeFmt.format(endDt)}`;
    }
  }
  return "";
}

/**
 * Splits text into at most `maxLines` lines, approximating character width
 * (Thai combining marks take 0 visual width so we count base characters).
 */
function wrapTextLines(text, maxCharsPerLine, maxLines = 2) {
  const clean = stripUnsupportedEmoji(text);
  if (!clean) return [];

  const visualLen = (str) => str.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "").length;
  const words = clean.split(" ");
  const lines = [];
  let current = "";

  const pushWrappedChunk = (chunk) => {
    let rest = chunk;
    while (visualLen(rest) > maxCharsPerLine && lines.length < maxLines) {
      let cut = 0;
      let count = 0;
      for (const ch of rest) {
        if (!/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(ch)) count += 1;
        if (count > maxCharsPerLine) break;
        cut += ch.length;
      }
      if (cut <= 0) break;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    return rest;
  };

  for (const word of words) {
    if (lines.length >= maxLines) break;
    const candidate = current ? `${current} ${word}` : word;
    if (visualLen(candidate) <= maxCharsPerLine) {
      current = candidate;
    } else if (current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        current = "";
        break;
      }
      current = pushWrappedChunk(word);
    } else {
      current = pushWrappedChunk(word);
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Ellipsize last line if original text was truncated
  const joinedLen = visualLen(lines.join(" "));
  if (joinedLen < visualLen(clean) && lines.length > 0) {
    const last = lines[lines.length - 1];
    let cut = last.length;
    while (cut > 1 && visualLen(last.slice(0, cut)) > maxCharsPerLine - 1) {
      cut -= 1;
    }
    lines[lines.length - 1] = `${last.slice(0, cut).trimEnd()}…`;
  }

  return lines.slice(0, maxLines);
}

function buildShareCardSvg(share) {
  const templateUri = getTemplateDataUri();
  const rawTitle = stripUnsupportedEmoji(share?.summary) || "กิจกรรมที่แชร์";
  const titleVisualLen = rawTitle.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "").length;
  const titleFontSize = titleVisualLen > 34 ? 46 : 54;
  const maxTitleChars = titleVisualLen > 34 ? 32 : 27;
  const titleLines = wrapTextLines(rawTitle, maxTitleChars, 2);

  const scheduleLine = formatScheduleLine(share);
  const categoryName = wrapTextLines(share?.category?.name || "", 18, 1)[0] || "";
  const categoryColor = /^#[0-9a-fA-F]{6}$/.test(String(share?.category?.color || ""))
    ? share.category.color
    : "#2f5bd8";
  const hasRecurrence = Array.isArray(share?.recurrence) && share.recurrence.length > 0;
  const rawLinks = Array.isArray(share?.links) ? share.links : share?.sheets;
  const hasLinks = Array.isArray(rawLinks) && rawLinks.length > 0;
  const hasLocation = Boolean(typeof share?.location === "string" && share.location.trim());
  const descLine = wrapTextLines(share?.description || "", 58, 1)[0] || "";

  const titleStartY = titleLines.length > 1 ? 236 : 262;
  const titleLineHeight = titleFontSize + 14;
  const afterTitleY = titleStartY + (titleLines.length - 1) * titleLineHeight;

  const scheduleY = afterTitleY + 62;
  const metaRowY = scheduleY + 48;
  const hasMetaRow = Boolean(categoryName || hasRecurrence || hasLinks || hasLocation);
  const descY = hasMetaRow ? metaRowY + 42 : scheduleY + 46;

  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="108" y="${titleStartY + idx * titleLineHeight}" font-family="Sarabun" font-size="${titleFontSize}" font-weight="700" fill="#F7F6F2">${escapeXml(line)}</text>`
    )
    .join("\n  ");

  const scheduleSvg = scheduleLine
    ? `
  <g transform="translate(108, ${scheduleY - 22})">
    <rect x="0" y="2" width="24" height="22" rx="5" fill="none" stroke="#D85A30" stroke-width="2.4"/>
    <line x1="6" y1="0" x2="6" y2="6" stroke="#D85A30" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="18" y1="0" x2="18" y2="6" stroke="#D85A30" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="0" y1="10" x2="24" y2="10" stroke="#D85A30" stroke-width="2"/>
  </g>
  <text x="146" y="${scheduleY}" font-family="Sarabun" font-size="27" font-weight="700" fill="#F2CFC2">${escapeXml(scheduleLine)}</text>`
    : "";

  let metaSvg = "";
  let metaCursorX = 108;
  if (categoryName) {
    const catVisualLen = categoryName.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "").length;
    const catWidth = Math.max(96, Math.min(240, catVisualLen * 11 + 52));
    metaSvg += `
  <rect x="${metaCursorX}" y="${metaRowY - 26}" width="${catWidth}" height="34" rx="17" fill="rgba(255, 255, 255, 0.08)" stroke="${escapeXml(categoryColor)}" stroke-width="1.5"/>
  <circle cx="${metaCursorX + 18}" cy="${metaRowY - 9}" r="5.5" fill="${escapeXml(categoryColor)}"/>
  <text x="${metaCursorX + 32}" y="${metaRowY - 3}" font-family="Sarabun" font-size="18" font-weight="700" fill="#F2F1EC">${escapeXml(categoryName)}</text>`;
    metaCursorX += catWidth + 14;
  }
  if (hasRecurrence) {
    metaSvg += `
  <rect x="${metaCursorX}" y="${metaRowY - 26}" width="128" height="34" rx="17" fill="rgba(47, 91, 216, 0.22)" stroke="rgba(138, 180, 248, 0.45)" stroke-width="1.2"/>
  <text x="${metaCursorX + 64}" y="${metaRowY - 3}" text-anchor="middle" font-family="Sarabun" font-size="18" font-weight="700" fill="#A8C7FA">กิจกรรมทำซ้ำ</text>`;
    metaCursorX += 142;
  }
  if (hasLinks) {
    metaSvg += `
  <rect x="${metaCursorX}" y="${metaRowY - 26}" width="108" height="34" rx="17" fill="rgba(216, 90, 48, 0.18)" stroke="rgba(216, 90, 48, 0.48)" stroke-width="1.2"/>
  <text x="${metaCursorX + 54}" y="${metaRowY - 3}" text-anchor="middle" font-family="Sarabun" font-size="18" font-weight="700" fill="#F3A68C">แนบลิ้งค์</text>`;
    metaCursorX += 122;
  }
  if (hasLocation) {
    metaSvg += `
  <rect x="${metaCursorX}" y="${metaRowY - 26}" width="128" height="34" rx="17" fill="rgba(35, 123, 75, 0.22)" stroke="rgba(110, 207, 151, 0.45)" stroke-width="1.2"/>
  <text x="${metaCursorX + 64}" y="${metaRowY - 3}" text-anchor="middle" font-family="Sarabun" font-size="18" font-weight="700" fill="#8BE0B0">แนบโลเคชั่น</text>`;
    metaCursorX += 142;
  }

  const showDesc = Boolean(descLine) && descY <= 488;
  const descSvg = showDesc
    ? `<text x="108" y="${descY}" font-family="Sarabun" font-size="21" font-weight="400" fill="#9B9A94">${escapeXml(descLine)}</text>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <image href="${templateUri}" x="0" y="0" width="1200" height="630"/>
  ${titleSvg}
  ${scheduleSvg}
  ${metaSvg}
  ${descSvg}
</svg>`;
}

function renderShareCardPng(share) {
  const linkCount = Array.isArray(share?.links)
    ? share.links.length
    : Array.isArray(share?.sheets)
      ? share.sheets.length
      : 0;
  const recCount = Array.isArray(share?.recurrence) ? share.recurrence.length : 0;
  const cacheKey = [
    share?.shareId || "anon",
    share?.updatedAt || share?.createdAt || "",
    share?.summary || "",
    share?.startDateTime || share?.startDate || "",
    share?.endDateTime || share?.endDate || "",
    share?.location || "",
    String(linkCount),
    String(recCount),
    share?.category?.name || "",
    share?.category?.color || "",
    share?.description || ""
  ].join("|");
  if (pngCache.has(cacheKey)) {
    return pngCache.get(cacheKey);
  }

  const svg = buildShareCardSvg(share);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: {
      fontFiles: getFontFiles(),
      loadSystemFonts: false,
      defaultFontFamily: "Sarabun"
    }
  });
  const pngBuffer = resvg.render().asPng();

  if (pngCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = pngCache.keys().next().value;
    pngCache.delete(oldestKey);
  }
  pngCache.set(cacheKey, pngBuffer);
  return pngBuffer;
}

module.exports = {
  renderShareCardPng,
  buildShareCardSvg,
  TEMPLATE_PATH
};
