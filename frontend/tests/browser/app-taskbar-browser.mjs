import { createServer } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { port: 0 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(server.resolvedUrls.local[0] + 'tests/fixtures/app-taskbar.html');
  await page.locator('#app-navigation-toggle').waitFor();
  const toggle = page.locator('#app-navigation-toggle');
  const nav = page.getByRole('navigation', { name: 'ฟีเจอร์หลัก' });

  for (const theme of ['light', 'dark']) {
    await page.evaluate((nextTheme) => { document.documentElement.dataset.theme = nextTheme; }, theme);
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const expanded of [false, true]) {
        if ((await toggle.getAttribute('aria-expanded') === 'true') !== expanded) await toggle.click();
        assert.equal(await nav.isVisible(), expanded);
        if (expanded && width > 760) {
          const [taskbarWidth, mainWidth] = await Promise.all([
            nav.evaluate((element) => element.getBoundingClientRect().width),
            page.locator('.app-workspace > .app-main').evaluate((element) => element.getBoundingClientRect().width),
          ]);
          assert.ok(Math.abs(taskbarWidth / (taskbarWidth + mainWidth) - 0.25) < 0.01, `${theme}/${width} taskbar is 25%`);
        }
        if (!expanded && width > 760) {
          const [workspaceWidth, mainWidth] = await Promise.all([
            page.locator('.app-workspace').evaluate((element) => element.getBoundingClientRect().width),
            page.locator('.app-workspace > .app-main').evaluate((element) => element.getBoundingClientRect().width),
          ]);
          assert.ok(Math.abs(workspaceWidth - mainWidth) < 1, `${theme}/${width} main fills closed taskbar space`);
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${theme}/${width}/${expanded} overflow`);
      }
    }
  }

  await nav.getByRole('button', { name: 'Reminder', exact: true }).click();
  assert.equal(await page.getByTestId('mode').textContent(), 'reminder');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle.evaluate((el) => el === document.activeElement), true);

  await toggle.click();
  assert.equal(await nav.getByRole('button', { name: 'Reminder', exact: true }).getAttribute('aria-current'), 'page');
  await nav.getByRole('button', { name: 'Activity', exact: true }).click();
  assert.equal(await page.getByTestId('mode').textContent(), 'activity');

  await toggle.click();
  assert.equal(await nav.getByRole('button', { name: /AI Mode/ }).count(), 0, 'Standalone AI Mode button must be removed');
  const cozyBtn = nav.getByRole('button', { name: /Cozy Desk/ });
  assert.equal(await cozyBtn.getByText('3', { exact: true }).isVisible(), true, 'Cozy Desk button displays Telegram unread badge');
  await cozyBtn.click();
  assert.equal(await page.getByTestId('mode').textContent(), 'cozy');

  assert.equal(await page.locator('.telegram-chat-launcher.is-in-header').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS: AppTaskbar switches Activity/Reminder/Cozy Desk cleanly with no standalone AI Mode');
} finally {
  await browser.close();
  await server.close();
}
