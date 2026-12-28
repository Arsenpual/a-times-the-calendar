const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const {
  createActivitySharesRouter,
  createPublicSharedActivityRouter,
  createSharePreviewPageRouter
} = require("../features/activity/activity-shares.routes.js");

function createInMemoryCollection(store) {
  return {
    doc(id) {
      return {
        async get() {
          const exists = store.has(id);
          return {
            exists,
            id,
            data: () => (exists ? store.get(id) : undefined)
          };
        },
        async set(data) {
          store.set(id, { ...data });
        },
        async delete() {
          store.delete(id);
        }
      };
    }
  };
}

function createTestServer() {
  const publicStore = new Map();
  const userStores = new Map();
  const sharesColFn = (userId) => {
    if (!userStores.has(userId)) userStores.set(userId, new Map());
    return createInMemoryCollection(userStores.get(userId));
  };
  const publicColFn = () => createInMemoryCollection(publicStore);

  const app = express();
  app.use(express.json());
  app.use("/api/shared-activities", createPublicSharedActivityRouter({ publicColFn }));
  app.use("/share", createSharePreviewPageRouter({ publicColFn, frontendOrigin: "https://timesapp.online" }));
  app.use(
    "/api/activity-shares",
    (req, _res, next) => {
      req.userId = req.headers["x-test-user"] || "alice";
      next();
    },
    createActivitySharesRouter({ sharesColFn, publicColFn })
  );

  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

test("Activity share links can be created, read publicly without ownerId, updated idempotently, and revoked by owner only", async () => {
  const srv = await createTestServer();
  try {
    // 1. Create share link as alice
    const createRes = await fetch(`${srv.baseUrl}/api/activity-shares`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-user": "alice" },
      body: JSON.stringify({
        activityId: "evt_dinner_1",
        summary: "นัดทานข้าวเย็นกับเพื่อน",
        description: "เจอกันชั้น 3 หน้าลิฟต์",
        location: "Central World, Bangkok",
        isAllDay: false,
        startDateTime: "2026-12-25T11:30:00.000Z",
        endDateTime: "2026-12-25T13:30:00.000Z",
        timeZone: "Asia/Bangkok"
      })
    });
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.equal(created.ok, true);
    assert.match(created.shareId, /^[A-Za-z0-9_-]{8,32}$/);
    assert.equal(created.share.summary, "นัดทานข้าวเย็นกับเพื่อน");
    assert.equal("ownerId" in created.share, false);
    assert.equal("activityId" in created.share, false);

    // 2. Friend (no auth header) reads public share link
    const publicRes = await fetch(`${srv.baseUrl}/api/shared-activities/${created.shareId}`);
    assert.equal(publicRes.status, 200);
    const pub = await publicRes.json();
    assert.equal(pub.ok, true);
    assert.equal(pub.share.summary, "นัดทานข้าวเย็นกับเพื่อน");
    assert.equal(pub.share.location, "Central World, Bangkok");
    assert.equal(pub.share.description, "เจอกันชั้น 3 หน้าลิฟต์");
    assert.equal("ownerId" in pub.share, false);
    assert.equal("activityId" in pub.share, false);

    // 3. Re-sharing same activityId updates payload and keeps same shareId
    const updateRes = await fetch(`${srv.baseUrl}/api/activity-shares`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-user": "alice" },
      body: JSON.stringify({
        activityId: "evt_dinner_1",
        summary: "นัดทานข้าวเย็นกับเพื่อน (เลื่อนเวลา)",
        location: "Siam Paragon",
        isAllDay: false,
        startDateTime: "2026-12-25T12:00:00.000Z",
        endDateTime: "2026-12-25T14:00:00.000Z",
        timeZone: "Asia/Bangkok"
      })
    });
    assert.equal(updateRes.status, 200);
    const updated = await updateRes.json();
    assert.equal(updated.shareId, created.shareId);
    assert.equal(updated.share.location, "Siam Paragon");

    // 4. Another user (bob) CANNOT revoke alice's share link
    const bobRevoke = await fetch(`${srv.baseUrl}/api/activity-shares/${created.shareId}`, {
      method: "DELETE",
      headers: { "x-test-user": "bob" }
    });
    assert.equal(bobRevoke.status, 403);

    // 5. Alice revokes her own share link -> public endpoint now returns 404
    const aliceRevoke = await fetch(`${srv.baseUrl}/api/activity-shares/${created.shareId}`, {
      method: "DELETE",
      headers: { "x-test-user": "alice" }
    });
    assert.equal(aliceRevoke.status, 200);

    const afterRevoke = await fetch(`${srv.baseUrl}/api/shared-activities/${created.shareId}`);
    assert.equal(afterRevoke.status, 404);
  } finally {
    await srv.close();
  }
});

test("Activity share validation rejects empty summary or invalid time range and supports all-day events", async () => {
  const srv = await createTestServer();
  try {
    const badRes = await fetch(`${srv.baseUrl}/api/activity-shares`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-user": "alice" },
      body: JSON.stringify({
        summary: "   ",
        startDateTime: "2026-12-25T12:00:00.000Z",
        endDateTime: "2026-12-25T13:00:00.000Z"
      })
    });
    assert.equal(badRes.status, 400);

    const allDayRes = await fetch(`${srv.baseUrl}/api/activity-shares`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-user": "alice" },
      body: JSON.stringify({
        summary: "ทริปเชียงใหม่",
        isAllDay: true,
        startDate: "2026-12-28",
        endDate: "2026-12-30",
        location: "Chiang Mai"
      })
    });
    assert.equal(allDayRes.status, 200);
    const allDay = await allDayRes.json();
    assert.equal(allDay.share.isAllDay, true);
    assert.equal(allDay.share.startDate, "2026-12-28");
    assert.equal(allDay.share.endDate, "2026-12-30");

    // Recurring event preserves sanitized RRULE/RDATE lines and drops invalid lines
    const recRes = await fetch(`${srv.baseUrl}/api/activity-shares`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-user": "alice" },
      body: JSON.stringify({
        summary: "ออกกำลังกาย",
        isAllDay: false,
        startDateTime: "2026-12-21T11:00:00.000Z",
        endDateTime: "2026-12-21T12:00:00.000Z",
        location: "สวนลุมพินี",
        category: { name: "สุขภาพ", color: "#237b4b" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6", "INVALID:DROP_ME"],
        links: [
          { url: "https://docs.google.com/spreadsheets/d/workout-log", title: "ตารางออกกำลังกาย" },
          { url: "javascript:alert(1)", title: "bad" },
          { url: "http://127.0.0.1:4000/secret", title: "local" }
        ]
      })
    });
    assert.equal(recRes.status, 200);
    const recData = await recRes.json();
    assert.deepEqual(recData.share.recurrence, ["RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6"]);
    assert.equal(recData.share.location, "สวนลุมพินี");
    assert.deepEqual(recData.share.category, { name: "สุขภาพ", color: "#237b4b" });
    assert.deepEqual(recData.share.links, [
      { url: "https://docs.google.com/spreadsheets/d/workout-log", title: "ตารางออกกำลังกาย" }
    ]);

    // Social crawler receives dynamic Open Graph HTML with escaped activity details
    const botRes = await fetch(`${srv.baseUrl}/share/${recData.shareId}`, {
      headers: { "user-agent": "facebookexternalhit/1.1" }
    });
    assert.equal(botRes.status, 200);
    assert.match(botRes.headers.get("content-type") || "", /text\/html/i);
    const botHtml = await botRes.text();
    assert.match(botHtml, /property="og:title" content="ออกกำลังกาย — T\.i\.M\.E\.S\."/);
    assert.match(botHtml, /property="og:description" content="[^"]*🏷️ สุขภาพ[^"]*🔁 ทำซ้ำ[^"]*📍 สวนลุมพินี[^"]*🔗 1 ลิงก์แนบ[^"]*"/);
    assert.match(botHtml, new RegExp(`property="og:image" content="http://127\\.0\\.0\\.1:\\d+/share/${recData.shareId}/og\\.png`));

    // Dynamic OG PNG endpoint stamps activity details onto share-card-template.png
    const pngRes = await fetch(`${srv.baseUrl}/share/${recData.shareId}/og.png`);
    assert.equal(pngRes.status, 200);
    assert.match(pngRes.headers.get("content-type") || "", /image\/png/i);
    const pngBytes = Buffer.from(await pngRes.arrayBuffer());
    assert.equal(pngBytes.subarray(0, 4).toString("hex"), "89504e47");
    assert.ok(pngBytes.length > 5000, "rendered PNG should contain full 1200x630 card");

    // Human browser gets an immediate 302 redirect to the frontend Guest Mode share URL
    const humanRes = await fetch(`${srv.baseUrl}/share/${recData.shareId}`, {
      redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0" }
    });
    assert.equal(humanRes.status, 302);
    assert.equal(humanRes.headers.get("location"), `https://timesapp.online/?share=${recData.shareId}`);

    // Guest mode can create, update, and revoke its own share link using revokeToken
    const guestCreateRes = await fetch(`${srv.baseUrl}/api/shared-activities`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: "นัดกินข้าว (Guest)",
        location: "สยาม",
        category: { name: "ส่วนตัว", color: "#237b4b" },
        isAllDay: false,
        startDateTime: "2026-12-29T05:00:00.000Z",
        endDateTime: "2026-12-29T06:00:00.000Z",
        links: [{ url: "https://example.com/menu", title: "เมนูอาหาร" }]
      })
    });
    assert.equal(guestCreateRes.status, 200);
    const guestCreated = await guestCreateRes.json();
    assert.ok(guestCreated.shareId);
    assert.ok(guestCreated.revokeToken);
    assert.equal(guestCreated.share.summary, "นัดกินข้าว (Guest)");
    assert.deepEqual(guestCreated.share.category, { name: "ส่วนตัว", color: "#237b4b" });
    assert.equal("revokeTokenHash" in guestCreated.share, false);

    // Wrong revoke token is rejected with 403
    const badRevokeRes = await fetch(`${srv.baseUrl}/api/shared-activities/${guestCreated.shareId}`, {
      method: "DELETE",
      headers: { "x-share-revoke-token": "wrong-token" }
    });
    assert.equal(badRevokeRes.status, 403);

    // Matching revoke token revokes the guest share link
    const goodRevokeRes = await fetch(`${srv.baseUrl}/api/shared-activities/${guestCreated.shareId}`, {
      method: "DELETE",
      headers: { "x-share-revoke-token": guestCreated.revokeToken }
    });
    assert.equal(goodRevokeRes.status, 200);
    const afterGuestRevoke = await fetch(`${srv.baseUrl}/api/shared-activities/${guestCreated.shareId}`);
    assert.equal(afterGuestRevoke.status, 404);
  } finally {
    await srv.close();
  }
});
