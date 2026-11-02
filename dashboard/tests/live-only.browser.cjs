// Browser-only fixtures verify that connection failures cannot display stale mock data.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  try {
    for (const mode of ['unconfigured', 'failed', 'empty']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => localStorage.setItem('olivesoft-dashboard-demo-v1', JSON.stringify({
        leads: [{ id: 'OS-2026-041', title: 'STALE MOCK OPPORTUNITY' }],
        jobs: [{ id: 'JOB-MOCK', stage: 'STALE MOCK JOB' }],
      })));
      await page.route('**/api/**', route => {
        if (route.request().url().endsWith('/api/knowledge/status')) {
          if (mode === 'failed') return route.fulfill({ status: 503, json: { error: 'Unavailable' } });
          return route.fulfill({ json: { configured: mode === 'empty' } });
        }
        return route.fulfill({ json: { leads: [], jobs: [], items: [] } });
      });
      await page.goto((process.env.BASE_URL || 'http://127.0.0.1:3211') + '/workspace');
      if (mode === 'empty') {
        await page.getByLabel('Team password').fill('fixture-password');
        await page.getByRole('button', { name: 'Open workspace' }).click();
        for (const name of ['Overview', 'Opportunities', 'Pipeline', 'Knowledge base', 'Proposals', 'Activity']) {
          await page.locator('.main-nav').getByRole('button', { name: new RegExp(name) }).click();
          assert.doesNotMatch(await page.locator('body').innerText(), /STALE MOCK|DEMO MODE|MetroLink|Helios|Ministry of Digital Affairs/);
        }
      } else {
        await page.getByRole('heading', { name: 'Live workspace unavailable.' }).waitFor();
        assert.equal(await page.locator('.main-nav').count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Try again' }).count(), 1);
      }
      assert.doesNotMatch(await page.locator('body').innerText(), /STALE MOCK|DEMO MODE/);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Passed: unconfigured, connection failure, stale demo cache ignored, and all six empty live views.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
