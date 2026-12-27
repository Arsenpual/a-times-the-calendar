const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const {
  createActivityCategoriesRouter,
  extractGoogleSheetTitleFromHtml
} = require("../features/activity/activity-categories.routes.js");

function makeMemoryCollection(initialEntries = []) {
  const store = new Map(initialEntries);
  return {
    async get() {
      return {
        docs: [...store.entries()].map(([id, data]) => ({
          id,
          exists: true,
          data: () => data
        }))
      };
    },
    doc(id) {
      return {
        async get() {
          const exists = store.has(id);
          return { id, exists, data: () => store.get(id) };
        },
        async set(value) {
          store.set(id, value);
        },
        async delete() {
          store.delete(id);
        }
      };
    }
  };
}

async function withServer(router, fn) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = "user-1";
    next();
  });
  app.use("/api/activities", router);
  const server = app.listen(0);
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("GET/PUT /api/activities/sheets validates Google Sheets URLs, respects locks, and persists per activity", async () => {
  const sheetsCol = makeMemoryCollection();
  const locksCol = makeMemoryCollection([["locked-event", { locked: true }]]);
  const router = createActivityCategoriesRouter({
    categoriesCol: () => makeMemoryCollection(),
    activityCategoriesCol: () => makeMemoryCollection(),
    activityTagsCol: () => makeMemoryCollection(),
    activitySheetsCol: () => sheetsCol,
    lockedActivitiesCol: () => locksCol
  });

  await withServer(router, async (baseUrl) => {
    const putOk = await fetch(`${baseUrl}/api/activities/evt-1/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sheets: [
          { url: "https://docs.google.com/spreadsheets/d/abc123/edit#gid=0", title: "แผนงานรายวัน" },
          { url: "https://docs.google.com/spreadsheets/d/abc123/edit#gid=0", title: "ซ้ำ" }
        ]
      })
    });
    assert.equal(putOk.status, 200);
    const saved = await putOk.json();
    assert.deepEqual(saved, {
      activityId: "evt-1",
      sheets: [{ url: "https://docs.google.com/spreadsheets/d/abc123/edit#gid=0", title: "แผนงานรายวัน" }]
    });

    const getAll = await fetch(`${baseUrl}/api/activities/sheets`);
    assert.equal(getAll.status, 200);
    assert.deepEqual(await getAll.json(), {
      "evt-1": [{ url: "https://docs.google.com/spreadsheets/d/abc123/edit#gid=0", title: "แผนงานรายวัน" }]
    });

    const badUrl = await fetch(`${baseUrl}/api/activities/evt-1/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheets: [{ url: "http://169.254.169.254/latest/meta-data/", title: "Metadata" }] })
    });
    assert.equal(badUrl.status, 400);

    const jsUrl = await fetch(`${baseUrl}/api/activities/evt-1/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheets: [{ url: "javascript:alert(1)", title: "XSS" }] })
    });
    assert.equal(jsUrl.status, 400);

    const lockedRes = await fetch(`${baseUrl}/api/activities/locked-event/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheets: [{ url: "https://docs.google.com/spreadsheets/d/xyz/edit" }] })
    });
    assert.equal(lockedRes.status, 423);

    // Recurring occurrence id must stay scoped to THAT single occurrence only,
    // while still honoring locks stored on the base series id.
    const occurrenceId = "rec-series_20261223T030000Z";
    const putOccurrence = await fetch(`${baseUrl}/api/activities/${encodeURIComponent(occurrenceId)}/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheets: [{ url: "https://docs.google.com/spreadsheets/d/only-today/edit", title: "เฉพาะวันนี้" }] })
    });
    assert.equal(putOccurrence.status, 200);
    assert.deepEqual(await putOccurrence.json(), {
      activityId: occurrenceId,
      sheets: [{ url: "https://docs.google.com/spreadsheets/d/only-today/edit", title: "เฉพาะวันนี้" }]
    });
    const mapAfterOccurrence = await (await fetch(`${baseUrl}/api/activities/sheets`)).json();
    assert.deepEqual(mapAfterOccurrence[occurrenceId], [
      { url: "https://docs.google.com/spreadsheets/d/only-today/edit", title: "เฉพาะวันนี้" }
    ]);
    assert.equal(mapAfterOccurrence["rec-series"], undefined);
    assert.equal(mapAfterOccurrence["rec-series_20261230T030000Z"], undefined);

    const lockedOccurrenceRes = await fetch(`${baseUrl}/api/activities/${encodeURIComponent("locked-event_20261223T030000Z")}/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheets: [{ url: "https://docs.google.com/spreadsheets/d/xyz/edit" }] })
    });
    assert.equal(lockedOccurrenceRes.status, 423);

    const clearOccurrence = await fetch(`${baseUrl}/api/activities/${encodeURIComponent(occurrenceId)}/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheets: [] })
    });
    assert.equal(clearOccurrence.status, 200);

    const clearRes = await fetch(`${baseUrl}/api/activities/evt-1/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheets: [] })
    });
    assert.equal(clearRes.status, 200);
    const afterClear = await (await fetch(`${baseUrl}/api/activities/sheets`)).json();
    assert.deepEqual(afterClear, {});
  });
});

test("extractGoogleSheetTitleFromHtml extracts sheet name and ignores generic Google titles", () => {
  assert.equal(
    extractGoogleSheetTitleFromHtml("<html><head><title>แผนงบประมาณ 2026 - Google Sheets</title></head></html>"),
    "แผนงบประมาณ 2026"
  );
  assert.equal(
    extractGoogleSheetTitleFromHtml('<html><head><meta property="og:title" content="Q4 &amp; KPI - Google ชีต"></head></html>'),
    "Q4 & KPI"
  );
  assert.equal(
    extractGoogleSheetTitleFromHtml("<html><head><title>Google Sheets: Sign-in</title></head></html>"),
    null
  );
});

test("POST /api/activities/sheets/resolve-title resolves valid URLs and rejects unsafe or internal URLs", async () => {
  const router = createActivityCategoriesRouter({
    categoriesCol: () => makeMemoryCollection(),
    activityCategoriesCol: () => makeMemoryCollection(),
    activityTagsCol: () => makeMemoryCollection(),
    activitySheetsCol: () => makeMemoryCollection(),
    lockedActivitiesCol: () => makeMemoryCollection(),
    resolveGoogleSheetTitle: async (url) => (
      url.includes("budget")
        ? { title: "งบประมาณประจำเดือน", needsDrivePermission: false }
        : { title: null, needsDrivePermission: true }
    )
  });

  await withServer(router, async (baseUrl) => {
    const okRes = await fetch(`${baseUrl}/api/activities/sheets/resolve-title`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://docs.google.com/spreadsheets/d/budget-123/edit" })
    });
    assert.equal(okRes.status, 200);
    assert.deepEqual(await okRes.json(), {
      url: "https://docs.google.com/spreadsheets/d/budget-123/edit",
      title: "งบประมาณประจำเดือน",
      resolved: true,
      needsDrivePermission: false
    });

    const privateRes = await fetch(`${baseUrl}/api/activities/sheets/resolve-title`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://docs.google.com/spreadsheets/d/private-456/edit" })
    });
    assert.equal(privateRes.status, 200);
    assert.deepEqual(await privateRes.json(), {
      url: "https://docs.google.com/spreadsheets/d/private-456/edit",
      title: null,
      resolved: false,
      needsDrivePermission: true
    });

    const badRes = await fetch(`${baseUrl}/api/activities/sheets/resolve-title`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "http://127.0.0.1:8080/internal" })
    });
    assert.equal(badRes.status, 400);
  });
});

test("GET/PUT /api/activities/sheets accepts YouTube, Facebook, TikTok, and general web links safely", async () => {
  const sheetsCol = makeMemoryCollection();
  const router = createActivityCategoriesRouter({
    categoriesCol: () => makeMemoryCollection(),
    activityCategoriesCol: () => makeMemoryCollection(),
    activityTagsCol: () => makeMemoryCollection(),
    activitySheetsCol: () => sheetsCol,
    lockedActivitiesCol: () => makeMemoryCollection()
  });

  await withServer(router, async (baseUrl) => {
    const putMulti = await fetch(`${baseUrl}/api/activities/evt-multi/sheets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sheets: [
          { url: "https://youtu.be/dQw4w9WgXcQ", title: "" },
          { url: "https://www.facebook.com/groups/study/posts/1", title: "โพสต์สรุปบทเรียน" },
          { url: "https://www.tiktok.com/@coach/video/7123456", title: "" },
          { url: "https://www.canva.com/design/abc", title: "" }
        ]
      })
    });
    assert.equal(putMulti.status, 200);
    assert.deepEqual(await putMulti.json(), {
      activityId: "evt-multi",
      sheets: [
        { url: "https://youtu.be/dQw4w9WgXcQ", title: "YouTube" },
        { url: "https://www.facebook.com/groups/study/posts/1", title: "โพสต์สรุปบทเรียน" },
        { url: "https://www.tiktok.com/@coach/video/7123456", title: "TikTok" },
        { url: "https://www.canva.com/design/abc", title: "canva.com" }
      ]
    });

    // Non-allowlisted valid web URL does NOT trigger outbound fetch — cleanly returns unresolved
    const resolveFb = await fetch(`${baseUrl}/api/activities/sheets/resolve-title`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://www.facebook.com/groups/study/posts/1" })
    });
    assert.equal(resolveFb.status, 200);
    assert.deepEqual(await resolveFb.json(), {
      url: "https://www.facebook.com/groups/study/posts/1",
      title: null,
      resolved: false,
      needsDrivePermission: false
    });
  });
});
