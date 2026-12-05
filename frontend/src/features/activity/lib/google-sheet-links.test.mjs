import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeGoogleSheetUrl,
  normalizeGoogleSheetItem,
  detectAttachmentLinkType,
  defaultAttachmentLinkTitle,
  supportsAutoTitleResolve,
  mergeActivitySheets
} from "./google-sheet-links.js";

test("normalizeGoogleSheetUrl accepts safe public web URLs and rejects unsafe schemes or local hosts", () => {
  assert.equal(
    normalizeGoogleSheetUrl("https://docs.google.com/spreadsheets/d/abc123/edit#gid=0"),
    "https://docs.google.com/spreadsheets/d/abc123/edit#gid=0"
  );
  assert.equal(
    normalizeGoogleSheetUrl("docs.google.com/spreadsheets/d/abc123/edit"),
    "https://docs.google.com/spreadsheets/d/abc123/edit"
  );
  assert.equal(
    normalizeGoogleSheetUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
  );
  assert.equal(
    normalizeGoogleSheetUrl("youtu.be/dQw4w9WgXcQ?t=42"),
    "https://youtu.be/dQw4w9WgXcQ?t=42"
  );
  assert.equal(
    normalizeGoogleSheetUrl("https://www.facebook.com/groups/example/posts/123"),
    "https://www.facebook.com/groups/example/posts/123"
  );
  assert.equal(
    normalizeGoogleSheetUrl("tiktok.com/@creator/video/7123456789"),
    "https://tiktok.com/@creator/video/7123456789"
  );
  assert.equal(
    normalizeGoogleSheetUrl("https://notion.so/my-notes"),
    "https://notion.so/my-notes"
  );

  // Reject unsafe schemes, credentials, and private/local hosts
  assert.equal(normalizeGoogleSheetUrl("javascript:alert(1)"), null);
  assert.equal(normalizeGoogleSheetUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(normalizeGoogleSheetUrl("file:///etc/passwd"), null);
  assert.equal(normalizeGoogleSheetUrl("https://user:pass@example.com/secret"), null);
  assert.equal(normalizeGoogleSheetUrl("http://localhost:3000/admin"), null);
  assert.equal(normalizeGoogleSheetUrl("http://127.0.0.1/internal"), null);
  assert.equal(normalizeGoogleSheetUrl("http://169.254.169.254/latest/meta-data/"), null);
  assert.equal(normalizeGoogleSheetUrl("http://192.168.1.1/router"), null);
  assert.equal(normalizeGoogleSheetUrl("http://[::1]/"), null);
  assert.equal(normalizeGoogleSheetUrl("not a url"), null);
  assert.equal(normalizeGoogleSheetUrl(""), null);
});

test("detectAttachmentLinkType, defaultAttachmentLinkTitle, and supportsAutoTitleResolve identify platforms accurately", () => {
  assert.equal(detectAttachmentLinkType("https://docs.google.com/spreadsheets/d/abc/edit"), "sheet");
  assert.equal(detectAttachmentLinkType("https://youtu.be/dQw4w9WgXcQ"), "youtube");
  assert.equal(detectAttachmentLinkType("https://www.facebook.com/watch/?v=123"), "facebook");
  assert.equal(detectAttachmentLinkType("https://vt.tiktok.com/ZSNabc123/"), "tiktok");
  assert.equal(detectAttachmentLinkType("https://www.instagram.com/reel/abc/"), "instagram");
  assert.equal(detectAttachmentLinkType("https://x.com/user/status/123"), "x");
  assert.equal(detectAttachmentLinkType("https://line.me/R/ti/p/@shop"), "line");
  assert.equal(detectAttachmentLinkType("https://docs.google.com/document/d/abc/edit"), "google-doc");
  assert.equal(detectAttachmentLinkType("https://www.canva.com/design/abc"), "web");
  assert.equal(detectAttachmentLinkType("javascript:alert(1)"), null);

  assert.equal(defaultAttachmentLinkTitle("https://docs.google.com/spreadsheets/d/abc/edit"), "Google Sheet");
  assert.equal(defaultAttachmentLinkTitle("https://youtu.be/dQw4w9WgXcQ"), "YouTube");
  assert.equal(defaultAttachmentLinkTitle("https://www.facebook.com/page"), "Facebook");
  assert.equal(defaultAttachmentLinkTitle("https://www.tiktok.com/@u/video/1"), "TikTok");
  assert.equal(defaultAttachmentLinkTitle("https://www.canva.com/design/abc"), "canva.com");

  assert.equal(supportsAutoTitleResolve("https://docs.google.com/spreadsheets/d/abc/edit"), true);
  assert.equal(supportsAutoTitleResolve("https://youtu.be/dQw4w9WgXcQ"), true);
  assert.equal(supportsAutoTitleResolve("https://www.tiktok.com/@u/video/1"), true);
  assert.equal(supportsAutoTitleResolve("https://www.facebook.com/page"), false);
  assert.equal(supportsAutoTitleResolve("https://example.com/article"), false);
});

test("normalizeGoogleSheetItem defaults empty title by link type or hostname", () => {
  assert.deepEqual(
    normalizeGoogleSheetItem({ url: "https://docs.google.com/spreadsheets/d/abc/edit", title: "  งบประมาณ Q4  " }),
    { url: "https://docs.google.com/spreadsheets/d/abc/edit", title: "งบประมาณ Q4" }
  );
  assert.deepEqual(
    normalizeGoogleSheetItem({ url: "https://www.facebook.com/post/1", title: "   " }),
    { url: "https://www.facebook.com/post/1", title: "Facebook" }
  );
  assert.deepEqual(
    normalizeGoogleSheetItem({ url: "https://www.tiktok.com/@u/video/1", title: "คลิปออกกำลังกาย" }),
    { url: "https://www.tiktok.com/@u/video/1", title: "คลิปออกกำลังกาย" }
  );
  assert.deepEqual(
    normalizeGoogleSheetItem({ url: "https://www.notion.so/plan", title: "" }),
    { url: "https://www.notion.so/plan", title: "notion.so" }
  );
  assert.equal(normalizeGoogleSheetItem({ url: "javascript:alert(1)" }), null);
});

test("mergeActivitySheets merges saved links with Google Calendar attachments without duplicates", () => {
  const merged = mergeActivitySheets(
    [{ url: "https://docs.google.com/spreadsheets/d/s1/edit", title: "Saved Sheet" }],
    {
      attachments: [
        { fileUrl: "https://docs.google.com/spreadsheets/d/s1/edit", title: "Duplicate" },
        { fileUrl: "https://docs.google.com/document/d/doc1/edit", title: "Meeting Notes" },
        { fileUrl: "javascript:alert(1)", title: "Unsafe link" }
      ]
    }
  );
  assert.deepEqual(merged, [
    { url: "https://docs.google.com/spreadsheets/d/s1/edit", title: "Saved Sheet", readOnly: false },
    { url: "https://docs.google.com/document/d/doc1/edit", title: "Meeting Notes", readOnly: true }
  ]);
});
