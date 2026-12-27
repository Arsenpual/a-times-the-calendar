const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createLinkVaultRouter } = require("../features/activity/link-vault.routes.js");

function makeMemoryCollection(initialEntries = []) {
  const store = new Map(initialEntries);
  return {
    orderBy(field, direction = "asc") {
      return {
        async get() {
          const entries = [...store.entries()].sort(([, a], [, b]) => {
            const av = String(a?.[field] || "");
            const bv = String(b?.[field] || "");
            return direction === "desc" ? bv.localeCompare(av) : av.localeCompare(bv);
          });
          return {
            docs: entries.map(([id, data]) => ({
              id,
              exists: true,
              data: () => data
            }))
          };
        }
      };
    },
    doc(id) {
      return {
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
    req.userId = req.headers["x-test-user"] || "user-1";
    next();
  });
  app.use("/api/link-vault", router);
  const server = app.listen(0);
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("GET/PUT/DELETE /api/link-vault persists valid multi-platform links per user", async () => {
  const perUserCols = new Map();
  const getCol = (userId) => {
    if (!perUserCols.has(userId)) perUserCols.set(userId, makeMemoryCollection());
    return perUserCols.get(userId);
  };
  const router = createLinkVaultRouter({ activityLinkVaultCol: getCol });

  await withServer(router, async (baseUrl) => {
    const putYt = await fetch(`${baseUrl}/api/link-vault/lnk_yt1`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-test-user": "alice" },
      body: JSON.stringify({
        linkId: "lnk_yt1",
        url: "https://youtu.be/dQw4w9WgXcQ",
        title: "",
        note: "ดูทีหลัง",
        createdAt: "2026-06-01T10:00:00.000Z"
      })
    });
    assert.equal(putYt.status, 200);
    const savedYt = await putYt.json();
    assert.equal(savedYt.title, "YouTube");
    assert.equal(savedYt.note, "ดูทีหลัง");

    const putFb = await fetch(`${baseUrl}/api/link-vault/lnk_fb1`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-test-user": "alice" },
      body: JSON.stringify({
        linkId: "lnk_fb1",
        url: "https://www.facebook.com/groups/study/posts/1",
        title: "โพสต์สรุป",
        createdAt: "2026-06-02T10:00:00.000Z"
      })
    });
    assert.equal(putFb.status, 200);

    const putTt = await fetch(`${baseUrl}/api/link-vault/lnk_tt1`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-test-user": "bob" },
      body: JSON.stringify({
        linkId: "lnk_tt1",
        url: "https://www.tiktok.com/@coach/video/7123456",
        title: "",
        createdAt: "2026-06-03T10:00:00.000Z"
      })
    });
    assert.equal(putTt.status, 200);

    // Alice only sees Alice's links in descending createdAt order
    const aliceList = await (await fetch(`${baseUrl}/api/link-vault`, {
      headers: { "x-test-user": "alice" }
    })).json();
    assert.equal(aliceList.length, 2);
    assert.equal(aliceList[0].linkId, "lnk_fb1");
    assert.equal(aliceList[1].linkId, "lnk_yt1");

    // Bob only sees Bob's link
    const bobList = await (await fetch(`${baseUrl}/api/link-vault`, {
      headers: { "x-test-user": "bob" }
    })).json();
    assert.equal(bobList.length, 1);
    assert.equal(bobList[0].title, "TikTok");

    // Delete works for Alice
    const delRes = await fetch(`${baseUrl}/api/link-vault/lnk_yt1`, {
      method: "DELETE",
      headers: { "x-test-user": "alice" }
    });
    assert.equal(delRes.status, 204);

    const afterDelete = await (await fetch(`${baseUrl}/api/link-vault`, {
      headers: { "x-test-user": "alice" }
    })).json();
    assert.equal(afterDelete.length, 1);
    assert.equal(afterDelete[0].linkId, "lnk_fb1");
  });
});

test("PUT /api/link-vault rejects unsafe schemes, internal hosts, and mismatched linkId", async () => {
  const router = createLinkVaultRouter({
    activityLinkVaultCol: () => makeMemoryCollection()
  });

  await withServer(router, async (baseUrl) => {
    const unsafeUrls = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "http://169.254.169.254/latest/meta-data/",
      "http://127.0.0.1:8080/admin",
      "http://localhost:3000/secret",
      "https://user:pass@example.com/private"
    ];

    for (const url of unsafeUrls) {
      const res = await fetch(`${baseUrl}/api/link-vault/lnk_bad`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ linkId: "lnk_bad", url, title: "Bad" })
      });
      assert.equal(res.status, 400, `Expected 400 for ${url}`);
    }

    const mismatchRes = await fetch(`${baseUrl}/api/link-vault/lnk_a`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        linkId: "lnk_b",
        url: "https://example.com",
        title: "Mismatch"
      })
    });
    assert.equal(mismatchRes.status, 400);
  });
});
