import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { serve } from '../serve.js';

const ANCHOR_STORE = '@immersive-web-emulation-runtime/persistent-anchors';
const output = new URL('./output/', import.meta.url).pathname;
let server, browser, page;
const errors = [];

before(async () => {
  mkdirSync(output, { recursive: true });
  server = await serve(0);
  browser = await chromium.launch({ executablePath: process.env.CHROME ?? `${homedir()}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
  await page.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' });
  await page.addInitScript(() => {
    window.quest = new IWER.XRDevice(IWER.metaQuest3);
    window.quest.installRuntime({ forceInstall: true });
    window.quest.position.set(0, 1.6, 0);
  });
  await page.goto(process.env.SITE_URL ?? `http://127.0.0.1:${server.address().port}/`);
});

after(async () => {
  await browser?.close();
  server?.close();
});

const frames = (n = 5) =>
  page.evaluate(async (n) => {
    const { frame } = window.staging;
    while (window.staging.frame < frame + n) await new Promise((r) => setTimeout(r, 10));
  }, n);
const state = () => page.evaluate(() => window.staging.state());
const enter = async (button) => {
  await page.click(button);
  await page.waitForFunction(() => window.staging?.state().ready);
  await frames();
};
const stand = async (x, z) => {
  await page.evaluate(([x, z]) => window.quest.position.set(x, 1.6, z), [x, z]);
  await frames();
};
const aim = async (target) => {
  await page.evaluate(async (target) => {
    const { Matrix4, Vector3, Quaternion } = await import(new URL('vendor/three.module.js', location.href).href);
    const hand = window.quest.controllers.right;
    const head = window.quest.position;
    const from = new Vector3(head.x + 0.2, 1.3, head.z);
    const q = new Quaternion().setFromRotationMatrix(
      new Matrix4().lookAt(from, new Vector3(...target), new Vector3(0, 1, 0)),
    );
    hand.position.set(...from.toArray());
    hand.quaternion.set(q.x, q.y, q.z, q.w);
  }, target);
  await frames();
};
const trigger = async (value) => {
  await page.evaluate((v) => window.quest.controllers.right.updateButtonValue('trigger', v), value);
  await frames();
};
const press = async (button) => {
  await aim(await page.evaluate((b) => window.staging.buttonPosition(b), button));
  await trigger(1);
  await trigger(0);
};
const drag = async (index, to) => {
  const { position } = (await state()).pieces[index];
  await aim([position[0], 0.3, position[2]]);
  await trigger(1);
  await aim(to);
  await trigger(0);
  await page.waitForFunction(() => window.staging.state().pieces.every((p) => p.saved));
};
const distance = (a, b) => new Vector3(...a).distanceTo(new Vector3(...b));

let furnished;

test('setup furnishes two rooms and saves them', async () => {
  await enter('#setup');
  await press('sofa');
  await drag(0, [1.5, 0, -2.5]);
  const [sofa] = (await state()).pieces;
  assert.ok(sofa.position[0] > 0.8, `sofa moved to ${sofa.position}`);
  assert.ok(Math.abs(sofa.position[1]) < 1e-4, 'sofa stands on the floor');

  await stand(0, -7);
  await press('table');
  await drag(1, [-1, 0, -9]);
  await page.screenshot({ path: `${output}setup.png` });

  furnished = await state();
  assert.deepEqual(furnished.pieces.map((p) => p.furniture), ['sofa', 'table']);
  assert.equal(furnished.anchors, 2, 'each room has its own anchor');
});

test('the thumbstick rotates the selected piece', async () => {
  const before = (await state()).pieces[1].yaw;
  await page.evaluate(() => window.quest.controllers.right.updateAxes('thumbstick', 1, 0));
  await frames(20);
  await page.evaluate(() => window.quest.controllers.right.updateAxes('thumbstick', 0, 0));
  await frames();
  await page.waitForFunction(() => window.staging.state().pieces.every((p) => p.saved));
  furnished = await state();
  assert.ok(Math.abs(furnished.pieces[1].yaw - before) > 0.02);
});

test('after a restart with a new origin the tour shows every piece in place', async () => {
  // A restarted headset reports the same real-world anchors from a different origin.
  const shift = new Matrix4().compose(
    new Vector3(0.6, 0, -0.4),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.3),
    new Vector3(1, 1, 1),
  );
  const stored = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), ANCHOR_STORE));
  for (const id in stored) stored[id] = shift.clone().multiply(new Matrix4().fromArray(stored[id])).toArray();
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [ANCHOR_STORE, JSON.stringify(stored)]);
  await page.reload();
  await enter('#tour');

  const { pieces, missing } = await state();
  assert.equal(missing, 0);
  assert.equal(pieces.length, 2);
  pieces.forEach((piece, i) => {
    const expected = new Vector3(...furnished.pieces[i].position).applyMatrix4(shift).toArray();
    assert.ok(distance(piece.position, expected) < 0.001, `${piece.furniture} is ${distance(piece.position, expected)} m off`);
  });
  await page.screenshot({ path: `${output}tour.png` });
});

test('visitors cannot move furniture', async () => {
  const before = (await state()).pieces[0].position;
  await aim([before[0], 0.3, before[2]]);
  await trigger(1);
  await aim([-1.5, 0, -2]);
  await trigger(0);
  assert.ok(distance((await state()).pieces[0].position, before) < 1e-4);
});

test('a piece whose anchor is lost is reported and kept in the saved layout', async () => {
  await page.evaluate((k) => {
    const stored = JSON.parse(localStorage.getItem(k));
    delete stored[Object.keys(stored)[0]];
    localStorage.setItem(k, JSON.stringify(stored));
  }, ANCHOR_STORE);
  await page.reload();
  await enter('#setup');
  const { missing, pieces } = await state();
  assert.equal(missing, 1);
  const [x, , z] = pieces[0].position;
  await stand(x, z + 2.5);
  await aim([x, 0.6, z]);
  await trigger(1);
  await trigger(0);
  await press('rotate');
  await frames();
  await page.waitForFunction(() => window.staging.state().pieces.every((p) => p.saved));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('home-staging')).items.length), 2);
});

test('removing a piece deletes it and its anchor', async () => {
  await press('remove');
  const { pieces, anchors } = await state();
  assert.equal(pieces.length, 0);
  assert.equal(anchors, 0);
});

test('nothing logged an error', () => assert.deepEqual(errors, []));
