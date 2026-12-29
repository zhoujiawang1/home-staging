import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { serve } from '../serve.js';
import { apply } from '../site/plan.js';

const ANCHOR_STORE = '@immersive-web-emulation-runtime/persistent-anchors';
const output = new URL('./output/', import.meta.url).pathname;
const LIVING = [[-2, -5], [2, -5], [2, 1], [-2, 1]];
const BEDROOM = [[-2, -9.2], [2, -9.2], [2, -5.2], [-2, -5.2]];
let server, browser, page;
const errors = [];

before(async () => {
  mkdirSync(output, { recursive: true });
  server = await serve(0);
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? `${homedir()}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GL Driver Message|Multiple instances of Three/.test(m.text()) && errors.push(m.text()));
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

const frames = (n = 4) =>
  page.evaluate(async (n) => {
    const { frame } = window.staging;
    while (window.staging.frame < frame + n) await new Promise((r) => setTimeout(r, 5));
  }, n);
const state = () => page.evaluate(() => window.staging.state());
const until = (check, arg) => page.waitForFunction(check, arg);
const stand = async (x, z) => {
  await page.evaluate(([x, z]) => window.quest.position.set(x, 1.6, z), [x, z]);
  await frames();
  await until(() => !window.staging.state().savingAnchor);
};
/** Points the right controller at a target from a point in the air, given relative to it. */
const aim = async (target, from = [0.3, 0.9, 0.3]) => {
  await page.evaluate(async ([target, from]) => {
    const { Matrix4, Vector3, Quaternion } = await import(new URL('vendor/three.module.js', location.href).href);
    const to = new Vector3(...target);
    const start = to.clone().add(new Vector3(...from));
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(start, to, new Vector3(0, 1, 0)));
    const hand = window.quest.controllers.right;
    hand.position.set(start.x, start.y, start.z);
    hand.quaternion.set(q.x, q.y, q.z, q.w);
  }, [target, from]);
  await frames();
};
const trigger = async (value) => {
  await page.evaluate((v) => window.quest.controllers.right.updateButtonValue('trigger', v), value);
  await frames();
};
const pull = async (target) => {
  await aim(target);
  await trigger(1);
  await trigger(0);
};
const press = async (button) => {
  const position = await page.evaluate((b) => window.staging.buttonPosition(b), button);
  const head = await page.evaluate(() => [window.quest.position.x, window.quest.position.y, window.quest.position.z]);
  await aim(position, position.map((p, i) => (head[i] - p) * 0.5));
  await trigger(1);
  await trigger(0);
};
const enter = async (button) => {
  await button.click();
  await until(() => window.staging?.frame > 5);
};
const card = (name) => page.locator('article').filter({ has: page.locator(`input[aria-label="House name"]`) }).nth(name);
const mapRoom = async (corners, type) => {
  await press('go:map');
  for (const [x, z] of corners) await pull([x, 0, z]);
  await press('finish');
  await press(`type:${type}`);
};
const drag = async (index, to) => {
  const { position } = (await state()).pieces[index];
  await aim([position[0], 0.35, position[2]]);
  await trigger(1);
  await aim([to[0], 0, to[1]]);
  await trigger(0);
};
const apart = (a, b) => Math.hypot(a[0] - b.x, a[2] - b.z);
/** Restarts the headset with a new origin: its real-world anchors are the same, seen from elsewhere. */
const restart = async (pose) => {
  await page.evaluate(([key, { x, z, yaw }]) => {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const stored = JSON.parse(localStorage.getItem(key));
    for (const m of Object.values(stored)) {
      for (const i of [0, 4, 8, 12]) [m[i], m[i + 2]] = [m[i] * c + m[i + 2] * s, -m[i] * s + m[i + 2] * c];
      m[12] += x;
      m[14] += z;
    }
    localStorage.setItem(key, JSON.stringify(stored));
  }, [ANCHOR_STORE, pose]);
  await page.reload();
};
const SHIFT = { x: 0.6, z: -0.4, yaw: 0.3 };
let furnished;

test('a new house is mapped room by room', async () => {
  await page.fill('#new input', '12 Oak Street');
  await page.click('#new button');
  await enter(card(0).locator('[data-action=setup]'));
  const [x, y, z] = (await state()).panel;
  assert.ok(Math.abs(y - 1.45) < 0.1 && Math.hypot(x, z) < 1.2, `the menu opens at eye level in front, not at ${[x, y, z]}`);
  await mapRoom(LIVING, 'Living room');
  assert.equal((await state()).room, 'Living room');
  await stand(0, -7);
  assert.equal((await state()).room, 'Living room', 'an unmapped room keeps the last known one');
  await mapRoom(BEDROOM, 'Bedroom');
  await stand(0, -7);
  const { room, anchors } = await state();
  assert.equal(room, 'Bedroom');
  assert.equal(anchors, 2, 'one anchor in each room');
});

test('a doorway is marked between the rooms', async () => {
  await press('go:door');
  await pull([-0.5, 0, -5.1]);
  await pull([0.5, 0, -5.1]);
  assert.match((await state()).message, /Doorway saved/);
  await press('go:home');
  await page.screenshot({ path: `${output}map.png` });
});

test('both rooms are furnished', async () => {
  await press('go:furnish');
  await page.screenshot({ path: `${output}furniture.png` });
  await press('add:bed');
  await drag(0, [-1, -8]);
  await press('add:wardrobe');
  await drag(1, [1.3, -5.6]);
  await stand(0, 0);
  await press('add:sofa');
  await drag(2, [0.5, -2.5]);
  await press('rotate');
  furnished = (await state()).pieces;
  assert.deepEqual(furnished.map((p) => p.furniture), ['bed', 'wardrobe', 'sofa']);
  assert.ok(apart(furnished[0].position, { x: -1, z: -8 }) < 0.5);
  await page.evaluate(() => window.quest.controllers.right.updateAxes('thumbstick', 1, 0));
  await frames(15);
  await page.evaluate(() => window.quest.controllers.right.updateAxes('thumbstick', 0, 0));
  await frames();
  const turned = (await state()).pieces[2].yaw;
  assert.ok(Math.abs(turned - furnished[2].yaw) > 0.02, 'the stick rotates the selected piece');
  furnished = (await state()).pieces;
});

test('after a restart the headset finds the house, the room and every piece', async () => {
  await restart(SHIFT);
  await enter(page.locator('#here'));
  await until(() => window.staging.state().room);
  const { house, room, pieces } = await state();
  assert.equal(house, '12 Oak Street');
  assert.equal(room, 'Living room');
  pieces.forEach((piece, i) => {
    const { position } = furnished[i];
    const off = apart(piece.position, apply(SHIFT, { x: position[0], z: position[2] }));
    assert.ok(off < 0.001, `${piece.furniture} is ${off} m off`);
  });
  assert.equal((await state()).pointers, false, 'visitors see no pointer lines');
  await page.screenshot({ path: `${output}tour.png` });
  const bedroom = apply(SHIFT, { x: 0, z: -7 });
  await stand(bedroom.x, bedroom.z);
  assert.equal((await state()).room, 'Bedroom');
});

test('a house can show only the room the person is in', async () => {
  const visible = async () => (await state()).pieces.filter((p) => p.visible).map((p) => p.furniture);
  assert.deepEqual(await visible(), ['bed', 'wardrobe', 'sofa'], 'by default the next room shows through the door');
  await page.reload();
  const box = card(0).getByLabel('Show only the room you are in');
  assert.equal(await box.isChecked(), false);
  await box.check();
  await page.screenshot({ path: `${output}card.png` });
  await enter(card(0).locator('[data-action=tour]'));
  await until(() => window.staging.state().room);
  const [living, bedroom] = [{ x: 0, z: 0 }, { x: 0, z: -7 }].map((point) => apply(SHIFT, point));
  await stand(bedroom.x, bedroom.z);
  assert.deepEqual(await visible(), ['bed', 'wardrobe']);
  await stand(living.x, living.z);
  assert.deepEqual(await visible(), ['sofa']);

  await page.reload();
  await enter(card(0).locator('[data-action=setup]'));
  await until(() => window.staging.state().room);
  assert.deepEqual(await visible(), ['sofa']);
  await page.screenshot({ path: `${output}switch.png` });
  await press('roomOnly');
  assert.deepEqual(await visible(), ['bed', 'wardrobe', 'sofa'], 'the switch in the headset turns it off again');
  await page.reload();
  assert.equal(await card(0).getByLabel('Show only the room you are in').isChecked(), false);
  await enter(card(0).locator('[data-action=tour]'));
  await until(() => window.staging.state().room);
});

test('visitors cannot move furniture', async () => {
  const [bed] = (await state()).pieces;
  await aim([bed.position[0], 0.35, bed.position[2]]);
  await trigger(1);
  await aim([bed.position[0] + 1, 0, bed.position[2]]);
  await trigger(0);
  assert.ok(apart((await state()).pieces[0].position, { x: bed.position[0], z: bed.position[2] }) < 1e-4);
});

test('a house whose anchors are lost can be lined up with two corners', async () => {
  await page.evaluate((key) => localStorage.setItem(key, '{}'), ANCHOR_STORE);
  await page.reload();
  await enter(card(0).locator('[data-action=setup]'));
  assert.equal((await state()).located, false);
  assert.equal((await state()).pieces[0].visible, false, 'nothing is shown in the wrong place');
  await press('align');
  // The living room's right wall is the first of its two longest. Seen from inside, z = -5 is on its left.
  const real = { x: 1, z: 0.5, yaw: -0.4 };
  for (const corner of [{ x: 2, z: -5 }, { x: 2, z: 1 }]) {
    const { x, z } = apply(real, corner);
    await pull([x, 0, z]);
  }
  const { pieces, located, message } = await state();
  assert.equal(located, true, message);
  pieces.forEach((piece, i) => {
    const { position } = furnished[i];
    const off = apart(piece.position, apply(real, { x: position[0], z: position[2] }));
    assert.ok(off < 0.01, `${piece.furniture} is ${off} m off`);
  });
  const { x, z } = apply(real, { x: 0, z: 0 });
  await stand(x, z);
  await until(() => window.staging.state().anchors === 1);
});

test('a second house is kept apart and maps a room from the headset scan', async () => {
  await page.reload();
  await page.fill('#new input', 'Lake cabin');
  await page.click('#new button');
  assert.equal(await page.locator('article').count(), 2);
  await page.addScriptTag({ path: 'node_modules/@iwer/sem/build/iwer-sem.min.js' });
  await page.evaluate((scene) => {
    window.quest.installSEM(IWER_SEM.SyntheticEnvironmentModule);
    window.quest.sem.loadEnvironment(scene);
  }, JSON.parse(readFileSync('node_modules/@iwer/sem/captures/living_room.json', 'utf8')));
  await enter(card(0).locator('[data-action=setup]'));
  assert.equal((await state()).house, 'Lake cabin');
  assert.equal((await state()).pieces.length, 0);
  await press('go:map');
  await press('scan');
  await frames();
  const { marks, message } = await state();
  assert.ok(marks >= 4, message);
  await press('finish');
  await press('type:Living room');
  assert.equal((await state()).room, 'Living room');
  await press('go:furnish');
  await press('add:sofa');
  await press('go:home');
  await until(() => !window.staging.state().savingAnchor);
  await page.screenshot({ path: `${output}scanned.png` });
});

test('nothing logged an error', () => assert.deepEqual(errors, []));
