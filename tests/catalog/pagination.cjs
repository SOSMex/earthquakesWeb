const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

module.exports = async function checkPagination(base, setMode) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    headless: true,
  });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    await page.route('**/*', route => new URL(route.request().url()).origin === base
      ? route.continue() : route.abort());
    page.setDefaultTimeout(20000);
    setMode('uiFailure');
    await page.goto(base + '/sismos', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const next = page.getByRole('button', { name: 'Página siguiente' });
    const first = page.locator('table a[href="/sismos/demo-1"]');
    await first.waitFor();
    await next.click();
    const alert = page.getByRole('alert').filter({ hasText: 'No se pudo cargar la página 2.' });
    await alert.waitFor();
    assert.match(await alert.innerText(), /datos de la página 1/);
    assert(await first.isVisible());
    assert(await next.isDisabled());
    const status = next.locator('..').getByRole('status');
    assert.equal(await status.innerText(), 'Página 1 de 2');
    setMode('uiRecovery');
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await page.locator('table a[href="/sismos/demo-2"]').waitFor();
    assert.equal(await status.innerText(), 'Página 2 de 2');
    assert.equal(await first.count(), 0);
    assert.equal(await alert.count(), 0);
    assert(await next.isDisabled());
    console.log('PASS pagination keeps page 1 on error and advances on successful retry');
  } finally {
    await browser.close();
  }
};
