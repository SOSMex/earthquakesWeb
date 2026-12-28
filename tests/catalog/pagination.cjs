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
    const retry = page.getByRole('button', { name: 'Reintentar' });
    const back = page.getByRole('button', { name: 'Volver a la página mostrada' });
    // Keep page 2 unavailable through a retry and the return to page 1.
    await Promise.all([
      page.waitForResponse(res => res.request().method() === 'POST' && res.url() === base + '/sismos'),
      retry.click(),
    ]);
    await alert.waitFor();
    await back.press('Enter');
    await alert.waitFor({ state: 'hidden' });
    await page.locator('button[aria-label="Página siguiente"]:enabled').waitFor();
    assert.equal(await status.innerText(), 'Página 1 de 2');
    assert(await status.evaluate(node => node === document.activeElement));
    assert(await first.isVisible());
    assert.equal(await back.count(), 0);
    console.log('PASS keyboard return to page 1 after persistent page 2 failure');

    await next.click();
    await alert.waitFor();
    setMode('uiRecovery');
    await retry.click();
    await page.locator('table a[href="/sismos/demo-2"]').waitFor();
    assert.equal(await status.innerText(), 'Página 2 de 2');
    assert.equal(await first.count(), 0);
    assert.equal(await alert.count(), 0);
    assert(await next.isDisabled());
    console.log('PASS pagination keeps page 1 on error and advances on successful retry');

    await page.getByRole('button', { name: 'Página anterior' }).click();
    await first.waitFor();
    await next.click();
    await page.locator('table a[href="/sismos/demo-2"]').waitFor();
    await page.getByText('Página 2 de 2', { exact: true }).waitFor();
    assert.equal(await alert.count(), 0);
    console.log('PASS healthy navigation in both directions after recovery');
  } finally {
    await browser.close();
  }
};
