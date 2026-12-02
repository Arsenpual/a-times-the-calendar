import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeGoogleSheetUrl,
  normalizeGoogleSheetItem,
  mergeActivitySheets
} from "./google-sheet-links.js";

test("normalizeGoogleSheetUrl accepts valid Google Sheets URLs and rejects other URLs", () => {
  assert.equal(
    normalizeGoogleSheetUrl("https://docs.google.com/spreadsheets/d/abc123/edit#gid=0"),
    "https://docs.google.com/spreadsheets/d/abc123/edit#gid=0"
  );
  assert.equal(
    normalizeGoogleSheetUrl("docs.google.com/spreadsheets/d/abc123/edit"),
    "https://docs.google.com/spreadsheets/d/abc123/edit"
  );
  assert.equal(normalizeGoogleSheetUrl("http://docs.google.com/spreadsheets/d/abc123/edit"), null);
  assert.equal(normalizeGoogleSheetUrl("https://docs.google.com/document/d/abc123/edit"), null);
  assert.equal(normalizeGoogleSheetUrl("https://evil.example.com/spreadsheets/d/abc123"), null);
  assert.equal(normalizeGoogleSheetUrl("javascript:alert(1)"), null);
  assert.equal(normalizeGoogleSheetUrl(""), null);
});

test("normalizeGoogleSheetItem defaults empty title to Google Sheet", () => {
  assert.deepEqual(
    normalizeGoogleSheetItem({ url: "https://docs.google.com/spreadsheets/d/abc/edit", title: "  งบประมาณ Q4  " }),
    { url: "https://docs.google.com/spreadsheets/d/abc/edit", title: "งบประมาณ Q4" }
  );
  assert.deepEqual(
    normalizeGoogleSheetItem({ url: "https://docs.google.com/spreadsheets/d/abc/edit", title: "   " }),
    { url: "https://docs.google.com/spreadsheets/d/abc/edit", title: "Google Sheet" }
  );
  assert.equal(normalizeGoogleSheetItem({ url: "https://example.com" }), null);
});

test("mergeActivitySheets merges saved sheets with Google Calendar attachments without duplicates", () => {
  const merged = mergeActivitySheets(
    [{ url: "https://docs.google.com/spreadsheets/d/s1/edit", title: "Saved Sheet" }],
    {
      attachments: [
        { fileUrl: "https://docs.google.com/spreadsheets/d/s1/edit", title: "Duplicate" },
        { fileUrl: "https://docs.google.com/spreadsheets/d/s2/edit", title: "Calendar Sheet" },
        { fileUrl: "https://docs.google.com/document/d/doc1/edit", title: "Not a sheet" }
      ]
    }
  );
  assert.deepEqual(merged, [
    { url: "https://docs.google.com/spreadsheets/d/s1/edit", title: "Saved Sheet", readOnly: false },
    { url: "https://docs.google.com/spreadsheets/d/s2/edit", title: "Calendar Sheet", readOnly: true }
  ]);
});
