import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

import {
  pushDisabledKeyForUser,
  pushTokenKeyForUser,
  readPushDisabled,
  unregisterPushTokenForUser,
  LEGACY_PUSH_DISABLED_KEY,
  LEGACY_PUSH_TOKEN_KEY
} from "../../src/features/notifications/lib/push-storage.js";
import {
  registerSignOutCleanup,
  runSignOutCleanups,
  revokeGoogleAccessTokenBestEffort
} from "../../src/shared/lib/session-cleanup.js";
import {
  isSafeHttpsUrl,
  isSafeTelegramUrl,
  sanitizeHttpsUrl
} from "../../src/shared/lib/safe-url.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "../..");

function readFrontendFile(relPath) {
  return fs.readFileSync(path.join(frontendRoot, relPath), "utf8");
}

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    has(k) { return map.has(k); }
  };
}

// 1. SEC-20: CSV Formula Injection neutralization in driveExport.ts
{
  const tsSource = readFrontendFile("src/features/cozy-desk/lib/driveExport.ts");
  const { code } = transformSync(tsSource, { loader: "ts", format: "esm" });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`);
  const { rowsToUtf8Csv } = mod;

  const csv = rowsToUtf8Csv([
    ["Title", "Payload"],
    ["Safe", "งานประจำวัน 2026-12-01"],
    ["Hyperlink", '=HYPERLINK("https://evil.example","Click")'],
    ["Plus", "+1+1"],
    ["Minus", "-2+3"],
    ["At", "@SUM(A1:A2)"],
    ["Tab", "\t=cmd|' /C calc'!A0"],
    ["LeadingSpace", "  =1+1"],
    ["Number", "12345"]
  ]);

  assert.ok(csv.startsWith("\uFEFF"), "CSV retains UTF-8 BOM for Thai compatibility");
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines[1], "Safe,งานประจำวัน 2026-12-01");
  assert.equal(lines[2], 'Hyperlink,"\'=HYPERLINK(""https://evil.example"",""Click"")"');
  assert.equal(lines[3], "Plus,'+1+1");
  assert.equal(lines[4], "Minus,'-2+3");
  assert.equal(lines[5], "At,'@SUM(A1:A2)");
  assert.equal(lines[6], "Tab,'\t=cmd|' /C calc'!A0");
  assert.equal(lines[7], "LeadingSpace,'  =1+1");
  assert.equal(lines[8], "Number,12345");
}

// 2. SEC-16: Shared-device FCM push token UID scoping & logout unregistration
{
  assert.equal(pushTokenKeyForUser("uid-a"), "times-the-calendar:push-token:uid-a");
  assert.equal(pushTokenKeyForUser("uid-b"), "times-the-calendar:push-token:uid-b");
  assert.notEqual(pushTokenKeyForUser("uid-a"), pushTokenKeyForUser("uid-b"));
  assert.equal(pushDisabledKeyForUser("uid-a"), "times-the-calendar:push-disabled:uid-a");

  const storage = makeMemoryStorage({
    [pushTokenKeyForUser("uid-a")]: "fcm-token-user-a",
    [pushTokenKeyForUser("uid-b")]: "fcm-token-user-b",
    [pushDisabledKeyForUser("uid-b")]: "true",
    [LEGACY_PUSH_TOKEN_KEY]: "legacy-token",
    [LEGACY_PUSH_DISABLED_KEY]: "true"
  });

  assert.equal(readPushDisabled("uid-a", storage), false);
  assert.equal(readPushDisabled("uid-b", storage), true);

  const unregistered = [];
  const removed = await unregisterPushTokenForUser({
    uid: "uid-a",
    fcmToken: null,
    unregisterToken: async (tok) => { unregistered.push(tok); },
    storage
  });

  assert.equal(removed, "fcm-token-user-a");
  assert.deepEqual(unregistered, ["fcm-token-user-a"]);
  assert.equal(storage.has(pushTokenKeyForUser("uid-a")), false);
  assert.equal(storage.has(LEGACY_PUSH_TOKEN_KEY), false);
  assert.equal(storage.has(LEGACY_PUSH_DISABLED_KEY), false);
  // User B's scoped keys remain completely untouched
  assert.equal(storage.getItem(pushTokenKeyForUser("uid-b")), "fcm-token-user-b");
  assert.equal(storage.getItem(pushDisabledKeyForUser("uid-b")), "true");

  // account-app.jsx must call unregisterPushOnLogout() BEFORE authHandleLogout()
  const accountAppSrc = readFrontendFile("src/app/account-app.jsx");
  const unregisterPos = accountAppSrc.indexOf("await unregisterPushOnLogout()");
  const authLogoutPos = accountAppSrc.indexOf("await authHandleLogout()");
  assert.ok(unregisterPos > 0 && authLogoutPos > unregisterPos, "unregisterPushOnLogout must run before authHandleLogout");

  // firebase-messaging-sw.js matches installed Firebase SDK v12 version
  const pkg = JSON.parse(readFrontendFile("package.json"));
  const expectedMajor = String(pkg.dependencies.firebase).replace(/^[^0-9]*/, "").split(".")[0];
  const swSrc = readFrontendFile("public/firebase-messaging-sw.js");
  assert.match(swSrc, new RegExp(`gstatic\\.com/firebasejs/${expectedMajor}\\.\\d+\\.\\d+/firebase-app-compat\\.js`));
  assert.match(swSrc, new RegExp(`gstatic\\.com/firebasejs/${expectedMajor}\\.\\d+\\.\\d+/firebase-messaging-compat\\.js`));
}

// 3. SEC-09: Cozy Desk OAuth least-privilege scope, data minimization, and sign-out revocation
{
  const cleanupCalls = [];
  const unsub = registerSignOutCleanup(async () => { cleanupCalls.push("cozy-cleared"); });
  await runSignOutCleanups();
  unsub();
  assert.deepEqual(cleanupCalls, ["cozy-cleared"]);

  const originalFetch = globalThis.fetch;
  const revokedBodies = [];
  globalThis.fetch = async (url, init) => {
    revokedBodies.push({ url, body: init?.body, method: init?.method });
    return new Response("", { status: 200 });
  };
  try {
    await revokeGoogleAccessTokenBestEffort("secret-access-token");
    assert.equal(revokedBodies.length, 1);
    assert.equal(revokedBodies[0].url, "https://oauth2.googleapis.com/revoke");
    assert.equal(revokedBodies[0].method, "POST");
    assert.equal(revokedBodies[0].body, "token=secret-access-token");
  } finally {
    globalThis.fetch = originalFetch;
  }

  const ytAuthSrc = readFrontendFile("src/features/cozy-desk/api/youtubeAuth.ts");
  assert.match(ytAuthSrc, /https:\/\/www\.googleapis\.com\/auth\/drive\.file/);
  assert.equal(
    /addScope\(['"]https:\/\/www\.googleapis\.com\/auth\/drive['"]\)/.test(ytAuthSrc),
    false,
    "must not request full auth/drive scope"
  );
  const driveWriteFnStart = ytAuthSrc.indexOf("export const requestGoogleDriveWriteAccess");
  const driveWriteFnEnd = ytAuthSrc.indexOf("export const getGoogleDriveWriteAccessToken", driveWriteFnStart);
  assert.ok(driveWriteFnStart > 0 && driveWriteFnEnd > driveWriteFnStart, "requestGoogleDriveWriteAccess function must exist");
  const driveWriteFnBody = ytAuthSrc.slice(driveWriteFnStart, driveWriteFnEnd);
  assert.equal(
    driveWriteFnBody.includes("SCOPES") || driveWriteFnBody.includes("youtube.readonly"),
    false,
    "requestGoogleDriveWriteAccess must not combine youtube.readonly with drive.file"
  );
  assert.match(ytAuthSrc, /registerSignOutCleanup\(signOutGoogle\)/);

  const streamingSrc = readFrontendFile("src/features/cozy-desk/hooks/useCozyAssistantStreaming.ts");
  assert.equal(streamingSrc.includes("X-Google-Access-Token"), false, "must not send X-Google-Access-Token");
  assert.equal(streamingSrc.includes("fetchGmailMessages"), false, "must not import unused fetchGmailMessages");

  const schedulerSrc = readFrontendFile("src/features/cozy-desk/hooks/useCozyTaskDeliveryAndScheduler.ts");
  assert.equal(schedulerSrc.includes("gmailContext"), false, "must not send unused gmailContext");
  assert.equal(schedulerSrc.includes("fetchGmailMessages"), false, "must not fetch Gmail messages for backend execute-task");

  const googleAuthSrc = readFrontendFile("src/features/auth/api/google-auth.js");
  assert.match(googleAuthSrc, /runSignOutCleanups\(/);
  assert.match(googleAuthSrc, /revokeGoogleAccessTokenBestEffort\(/);
}

// 4. SEC-20: Client DOM, URL scheme validation & index.html cleanup
{
  assert.equal(isSafeHttpsUrl("https://calendar.google.com/event?eid=123"), true);
  assert.equal(isSafeHttpsUrl("https://drive.google.com/file/d/abc/view"), true);
  assert.equal(isSafeHttpsUrl("http://calendar.google.com"), false);
  assert.equal(isSafeHttpsUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpsUrl("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(sanitizeHttpsUrl("javascript:alert(1)"), undefined);

  assert.equal(isSafeTelegramUrl("tg://resolve?domain=TimesBot&start=abc123"), true);
  assert.equal(isSafeTelegramUrl("https://t.me/TimesBot?start=abc123"), true);
  assert.equal(isSafeTelegramUrl("https://evil.example/t.me"), false);
  assert.equal(isSafeTelegramUrl("javascript:alert(1)"), false);

  const telegramHookSrc = readFrontendFile("src/features/notifications/hooks/use-telegram-connection.js");
  assert.match(telegramHookSrc, /telegramDesktopWindow\.opener\s*=\s*null/);
  assert.match(telegramHookSrc, /isSafeTelegramUrl\(/);

  const indexHtml = readFrontendFile("index.html");
  assert.equal(indexHtml.includes("accounts.google.com/gsi/client"), false, "unused gsi/client script must be removed");

  const privacyHtml = readFrontendFile("public/privacy.html");
  assert.match(privacyHtml, /drive\.file/);
  assert.match(privacyHtml, /Cozy Desk/);
}

console.log("PASS: Phase 4 client security — CSV formula neutralization, shared-device push cleanup, SW v12, Cozy OAuth minimization, and URL/DOM guards");
