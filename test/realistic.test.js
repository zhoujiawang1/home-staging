import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { serve } from '../serve.js';

test('the realistic room opens in VR within the headset budget', async () => {
  const server = await serve(0);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME ?? `${homedir()}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
    args: ['--use-angle=metal', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' });
    await page.addInitScript(() => {
      window.quest = new IWER.XRDevice(IWER.metaQuest3);
      window.quest.installRuntime({ forceInstall: true });
    });
    await page.goto(process.env.SITE_URL ? `${process.env.SITE_URL}realistic/` : `http://127.0.0.1:${server.address().port}/realistic/`);
    await page.click('#enter', { timeout: 90000 });
    await page.waitForFunction(() => window.quest.activeSession && window.stats.frame > 0);
    await page.waitForTimeout(1500);
    const { calls, triangles } = await page.evaluate(() => window.stats);
    console.log({ calls, triangles });
    assert.ok(calls < 100 && triangles < 300000);
    await page.screenshot({ path: 'test/output/realistic.png' });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
