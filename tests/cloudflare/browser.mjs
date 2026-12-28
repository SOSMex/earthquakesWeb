import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const local = 'http://127.0.0.1:46125';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [agent, target] of [
    ['Mozilla/5.0 (Linux; Android 14) Mobile', 'play.google.com'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'apps.apple.com'],
    [undefined, null],
  ]) {
    const page = await browser.newPage({ userAgent: agent, serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== local) return route.abort();
      if (url.pathname.startsWith('/_vercel/')) return route.fulfill({ contentType: 'application/javascript', body: '' });
      return route.continue();
    });
    const events = [];
    await page.exposeFunction('recordEvent', data => events.push(data));
    await page.addInitScript(() => {
      window.va = (type, data) => {
        if (type === 'event') window.recordEvent(data);
      };
    });
    if (target) {
      const nav = page.waitForRequest(r => r.isNavigationRequest() && new URL(r.url()).hostname === target, { timeout: 12000 });
      await page.goto(local + '/descargar?utm_source=prueba&code=private', { waitUntil: 'commit' });
      const url = new URL((await nav).url());
      assert(!url.href.includes('private'));
      assert((url.searchParams.get('referrer') || url.search).includes('utm_source=prueba'));
      assert(events.some(event => event.name === 'store_redirect' && event.data.utm_source === 'prueba'));
      assert(!JSON.stringify(events).includes('private'));
    } else {
      await page.goto(local + '/descargar');
      assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
      assert.equal(await page.locator('a[href^="https://play.google.com"],a[href^="https://apps.apple.com"]').count(), 2);
      await page.goto(local + '/promo?platform=android&source=push');
      await page.locator('main').waitFor();
      assert.equal(await page.evaluate(() => document.referrer), '');
    }
    assert.deepEqual(errors, []);
    console.log('PASS Chromium', target || 'desktop');
    await page.close();
  }
} finally {
  await browser.close();
}
