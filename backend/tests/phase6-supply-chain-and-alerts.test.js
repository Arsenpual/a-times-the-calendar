const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  resolveQuotaAlertThreshold,
  createQuotaAlertNotifier
} = require("../shared/db/quota-alerts.js");

const REPO_ROOT = path.resolve(__dirname, "../..");

function makeAlertDb() {
  const docs = new Map();
  let reads = 0;
  let writes = 0;
  const db = {
    collection(colName) {
      return {
        doc(docId) {
          const key = `${colName}/${docId}`;
          return {
            __key: key,
            async get() {
              reads += 1;
              const data = docs.get(key);
              return { exists: data !== undefined, data: () => (data ? { ...data } : undefined) };
            }
          };
        }
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) { return ref.get(); },
        set(ref, data) {
          writes += 1;
          docs.set(ref.__key, { ...data });
        }
      };
      return fn(tx);
    }
  };
  return { db, docs, counts: () => ({ reads, writes }) };
}

test("Phase 6: proactive Telegram admin quota alerts fire once per day per threshold (80% and 100%) without spamming", async () => {
  assert.equal(resolveQuotaAlertThreshold(79, 100), null);
  assert.equal(resolveQuotaAlertThreshold(80, 100), 80);
  assert.equal(resolveQuotaAlertThreshold(95, 100), 80);
  assert.equal(resolveQuotaAlertThreshold(100, 100), 100);
  assert.equal(resolveQuotaAlertThreshold(120, 100), 100);

  const { db, counts } = makeAlertDb();
  const sentMessages = [];
  const env = {
    TELEGRAM_BOT_TOKEN: "test-bot-token",
    TELEGRAM_ANNOUNCEMENT_ADMIN_CHAT_IDS: "111, 222"
  };

  const makeNotifier = () =>
    createQuotaAlertNotifier({
      db,
      env,
      logger: { error() {} },
      fetchImpl: async (url, init) => {
        const body = JSON.parse(init.body);
        sentMessages.push({ url, chatId: body.chat_id, text: body.text });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
    });

  const notifier1 = makeNotifier();

  // 1) Below 80% -> silent no-op, zero Firestore reads/writes
  const r79 = await notifier1.notifyGlobalQuotaThreshold({
    service: "gemini-chat",
    used: 79,
    limit: 100,
    dayKey: "2026-12-01"
  });
  assert.equal(r79.sent, false);
  assert.equal(sentMessages.length, 0);
  assert.deepEqual(counts(), { reads: 0, writes: 0 });

  // 2) Crosses 80% -> sends once to both admins (2 Telegram messages total)
  const r80 = await notifier1.notifyGlobalQuotaThreshold({
    service: "gemini-chat",
    used: 80,
    limit: 100,
    dayKey: "2026-12-01"
  });
  assert.equal(r80.sent, true);
  assert.equal(r80.level, 80);
  assert.equal(r80.delivered, 2);
  assert.equal(sentMessages.length, 2);
  assert.match(sentMessages[0].text, /80%/);
  assert.match(sentMessages[0].text, /80\/100/);

  // 3) Repeated calls at 81%..99% in same process do NOT spam or re-read Firestore
  const readsAfter80 = counts().reads;
  for (const used of [81, 85, 95, 99]) {
    const res = await notifier1.notifyGlobalQuotaThreshold({
      service: "gemini-chat",
      used,
      limit: 100,
      dayKey: "2026-12-01"
    });
    assert.equal(res.sent, false);
    assert.equal(res.reason, "already-sent-memory");
  }
  assert.equal(sentMessages.length, 2);
  assert.equal(counts().reads, readsAfter80);

  // 4) Fresh notifier instance (simulating server restart / second instance) ALSO does not resend 80%
  const notifier2 = makeNotifier();
  const r90Restart = await notifier2.notifyGlobalQuotaThreshold({
    service: "gemini-chat",
    used: 90,
    limit: 100,
    dayKey: "2026-12-01"
  });
  assert.equal(r90Restart.sent, false);
  assert.equal(r90Restart.reason, "already-sent-firestore");
  assert.equal(sentMessages.length, 2);

  // 5) Hitting 100% fires the 100% alert once (2 more messages = 4 total)
  const r100 = await notifier2.notifyGlobalQuotaThreshold({
    service: "gemini-chat",
    used: 100,
    limit: 100,
    dayKey: "2026-12-01"
  });
  assert.equal(r100.sent, true);
  assert.equal(r100.level, 100);
  assert.equal(sentMessages.length, 4);
  assert.match(sentMessages[2].text, /100%/);

  // 6) Repeated 100% hits do NOT spam
  const r100Again = await notifier2.notifyGlobalQuotaThreshold({
    service: "gemini-chat",
    used: 100,
    limit: 100,
    dayKey: "2026-12-01"
  });
  assert.equal(r100Again.sent, false);
  assert.equal(sentMessages.length, 4);

  // 7) Next day resets cleanly and fires once for 80%
  const rNextDay = await notifier2.notifyGlobalQuotaThreshold({
    service: "google-weather",
    used: 120,
    limit: 150,
    dayKey: "2026-12-02"
  });
  assert.equal(rNextDay.sent, true);
  assert.equal(rNextDay.level, 80);
  assert.equal(sentMessages.length, 6);

  // 8) Unconfigured bot/admin silently skips
  const unconfigured = createQuotaAlertNotifier({ db, env: {} });
  const rSkip = await unconfigured.notifyGlobalQuotaThreshold({
    service: "gemini-chat",
    used: 100,
    limit: 100,
    dayKey: "2026-12-03"
  });
  assert.equal(rSkip.sent, false);
  assert.equal(rSkip.reason, "not-configured");
});

test("Phase 6 / SEC-21: GitHub Actions workflows pin every action to a 40-char commit SHA, scope permissions, and run functions tests + npm audit", () => {
  const deployYml = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/deploy-frontend.yml"), "utf8");
  const backendYml = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/backend-ci.yml"), "utf8");

  for (const [name, content] of [["deploy-frontend.yml", deployYml], ["backend-ci.yml", backendYml]]) {
    const usesMatches = [...content.matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1]);
    assert.ok(usesMatches.length > 0, `${name} should contain actions`);
    for (const ref of usesMatches) {
      assert.match(ref, /@[0-9a-f]{40}$/, `${name}: action ${ref} must be pinned to a 40-char commit SHA`);
    }
    assert.match(content, /node --test functions\/domain\.test\.cjs functions\/worker-schema\.test\.cjs/, `${name} must run functions tests`);
    assert.match(content, /npm audit --audit-level=high/, `${name} must run npm audit`);
  }

  // deploy-frontend.yml top-level permissions must be strictly `contents: read` only
  const topPermissionsSection = deployYml.slice(
    deployYml.indexOf("permissions:"),
    deployYml.indexOf("concurrency:")
  );
  assert.match(topPermissionsSection, /contents:\s*read/);
  assert.equal(topPermissionsSection.includes("pages: write"), false, "pages: write must not be top-level");
  assert.equal(topPermissionsSection.includes("id-token: write"), false, "id-token: write must not be top-level");

  // deploy job scopes pages: write and id-token: write
  const deployJobSection = deployYml.slice(deployYml.indexOf("\n  deploy:"));
  assert.match(deployJobSection, /pages:\s*write/);
  assert.match(deployJobSection, /id-token:\s*write/);
});

test("Phase 6 / SEC-20 & SEC-21: Vite dev server defaults to localhost, firebase.json ignores test/secret files, functions targets Node 22, and unused google-auth-library is removed", () => {
  const viteConfig = fs.readFileSync(path.join(REPO_ROOT, "frontend/vite.config.js"), "utf8");
  assert.equal(/host:\s*"0\.0\.0\.0"\s*,/.test(viteConfig), false, "Vite dev server must not unconditionally bind 0.0.0.0");
  assert.match(viteConfig, /"localhost"/);

  const firebaseJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "firebase.json"), "utf8"));
  const ignore = firebaseJson.functions?.ignore || [];
  assert.ok(ignore.includes("*.test.cjs"));
  assert.ok(ignore.includes(".env.*"));
  assert.ok(ignore.includes("secrets/**"));

  const functionsPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "functions/package.json"), "utf8"));
  assert.equal(functionsPkg.engines?.node, "22");

  const backendPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "backend/package.json"), "utf8"));
  assert.equal(Object.hasOwn(backendPkg.dependencies || {}, "google-auth-library"), false);
});
