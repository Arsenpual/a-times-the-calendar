import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const requestedPaths = [];
globalThis.__calendarTestApiRequest = async (path) => {
  requestedPaths.push(path);
  const url = new URL(path, "http://localhost");
  const pageToken = url.searchParams.get("pageToken");
  if (!pageToken) {
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        items: Array.from({ length: 250 }, (_, idx) => ({ id: `ev-${idx + 1}` })),
        nextPageToken: "page-2-token"
      })
    };
  }
  if (pageToken === "page-2-token") {
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        items: Array.from({ length: 60 }, (_, idx) => ({ id: `ev-${251 + idx}` }))
      })
    };
  }
  throw new Error(`Unexpected pageToken: ${pageToken}`);
};

const rawSource = readFileSync(new URL("../../src/shared/api/google-calendar.js", import.meta.url), "utf8")
  .replace('import { apiRequest } from "./client.js";', "const apiRequest = globalThis.__calendarTestApiRequest;");

const { fetchActivities } = await import(
  `data:text/javascript;base64,${Buffer.from(rawSource).toString("base64")}`
);

const result = await fetchActivities("token", new Date("2026-11-01T00:00:00.000Z"), new Date("2026-11-28T23:59:59.999Z"));

assert.equal(requestedPaths.length, 2, "Should request both pages when nextPageToken is returned");
assert.ok(!requestedPaths[0].includes("pageToken="), "First page must not send pageToken");
assert.ok(requestedPaths[1].includes("pageToken=page-2-token"), "Second page must send nextPageToken");
assert.equal(result.length, 310, "Should aggregate all 310 activities across pages");
assert.equal(result[0].id, "ev-1");
assert.equal(result[309].id, "ev-310");

console.log("PASS: fetchActivities paginates nextPageToken beyond 250 items");
