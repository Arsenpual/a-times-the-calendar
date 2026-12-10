import { createServer } from "../../node_modules/vite/dist/node/index.js";
import react from "../../node_modules/@vitejs/plugin-react/dist/index.js";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../../", import.meta.url));
const devMockupsAlias = fileURLToPath(new URL("../../src/app/dev-mockups.production.jsx", import.meta.url));
const server = await createServer({ root, configFile: false, resolve: { alias: { "@dev-mockups": devMockupsAlias } }, plugins: [react()], server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {



  await page.goto(server.resolvedUrls.local[0] + "tests/fixtures/app-navigation.html");
  await page.waitForFunction(() => Boolean(window.fixture));
  await page.evaluate(() => {
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const run = fn => window.fixture.flushSync(fn);
    const f = () => window.fixture;
    const arrow = () => document.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight", bubbles:true}));
    check(f().app.mode === "activity" && !f().app.settingsOpen, "defaults");
    run(() => f().nav.selectWeek(new Date(2026, 8, 6)));
    const start = f().nav.cursorDate.getTime();
    run(arrow);
    check(f().nav.cursorDate.getDate() === 13, "activity arrow navigation");
    run(() => { f().app.setMode("reminder"); f().app.setSettingsOpen(true); });
    const parked = f().nav.cursorDate.getTime();
    run(arrow);
    check(f().nav.cursorDate.getTime() === parked, "no shortcuts in reminder");
    run(() => f().app.setMode("activity"));
    document.querySelector("input").focus();
    run(arrow);
    check(f().nav.cursorDate.getTime() === parked, "typing must not navigate");
    document.querySelector("input").blur();
    run(arrow);
    check(f().nav.cursorDate.getDate() === 20, "restored one keyboard listener");
    run(() => { f().preferences.setTheme("dark"); f().preferences.setReminderTimelineColors({nowIndicator:"#123456"}); });
    check(document.documentElement.dataset.theme === "dark", "theme applied");
    check(localStorage.getItem("theme") === "dark", "theme persisted");
    check(JSON.parse(localStorage.getItem("reminder-timeline-colors")).nowIndicator === "#123456", "color persisted");
    check(f().app.settingsOpen, "overlay state survives mode change");
    window.unmountFixture();
    arrow();
  });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.fixture));
  assert.deepEqual(await page.evaluate(() => ({
    theme: window.fixture.preferences.theme,
    color: window.fixture.preferences.reminderTimelineColors.nowIndicator,
    mode: window.fixture.app.mode,
    settings: window.fixture.app.settingsOpen
  })), {theme:"dark",color:"#123456",mode:"activity",settings:false});
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new Error("Storage disabled"); };
    Storage.prototype.setItem = () => { throw new Error("Storage disabled"); };
  });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.fixture));
  assert.deepEqual(errors, []);
  console.log("PASS: mode shortcuts, theme/color persistence and unavailable storage");

} finally {
  await browser.close();
  await server.close();
}
