import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "../..");

function extractCsp(html) {
  const match = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  return match ? match[1] : null;
}

function parseDirectives(csp) {
  const map = new Map();
  for (const part of csp.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...values] = trimmed.split(/\s+/);
    map.set(name.toLowerCase(), values);
  }
  return map;
}

const sourceHtml = fs.readFileSync(path.join(frontendRoot, "index.html"), "utf8");
const csp = extractCsp(sourceHtml);
assert.ok(csp, "frontend/index.html must define a Content-Security-Policy meta tag");

const directives = parseDirectives(csp);
assert.deepEqual(directives.get("default-src"), ["'self'"]);
assert.deepEqual(directives.get("base-uri"), ["'self'"]);
assert.deepEqual(directives.get("object-src"), ["'none'"]);

const scriptSrc = directives.get("script-src") || [];
assert.ok(scriptSrc.includes("'self'"));
assert.ok(scriptSrc.includes("https://apis.google.com"));
assert.equal(scriptSrc.includes("'unsafe-inline'"), false, "production script-src must not allow unsafe-inline");
assert.equal(scriptSrc.includes("'unsafe-eval'"), false, "production script-src must not allow unsafe-eval");

const connectSrc = directives.get("connect-src") || [];
assert.ok(connectSrc.includes("'self'"));
assert.ok(connectSrc.includes("https://times-the-calendar-backend.onrender.com"));
assert.ok(connectSrc.includes("https://times-the-calendar-backend-us.onrender.com"));
assert.ok(connectSrc.includes("https://*.googleapis.com"));
assert.equal(
  connectSrc.some((v) => v.startsWith("http://localhost")),
  false,
  "production connect-src must not hardcode http://localhost"
);

const frameSrc = directives.get("frame-src") || [];
assert.ok(frameSrc.includes("https://www.youtube-nocookie.com"));
assert.ok(frameSrc.includes("https://*.firebaseapp.com"));

const fontSrc = directives.get("font-src") || [];
assert.ok(fontSrc.includes("https://fonts.gstatic.com"));

console.log("PASS: Phase 5 CSP meta policy covers required app origins strictly without unsafe-inline/unsafe-eval scripts");
