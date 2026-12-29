/**
 * Renders a furnished demo house through the real app on a simulated Quest 3, into demo/output/.
 * A headset shows the real room behind the furniture. Here, plain walls and floors stand in for it.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium } from 'playwright-core';
import { serve } from '../serve.js';

const output = new URL('./output/', import.meta.url).pathname;
mkdirSync(output, { recursive: true });

const rect = (x1, z1, x2, z2) => [{ x: x1, z: z1 }, { x: x2, z: z1 }, { x: x2, z: z2 }, { x: x1, z: z2 }];
const room = (type, corners) => ({ id: type, name: type, type, corners });
const door = (x1, z1, x2, z2) => ({ a: { x: x1, z: z1 }, b: { x: x2, z: z2 } });
const quarter = Math.PI / 2;
const pieces = [
  ['rug', 2.4, 2.5, 0], ['sofa', 2.4, 4.0, 2], ['coffeeTable', 2.4, 2.6, 0], ['tvStand', 2.4, 0.35, 0],
  ['armchair', 0.8, 2.4, 1], ['lamp', 0.45, 4.1, 0],
  ['diningTable', 7.0, 2.3, 0], ['chair', 6.5, 1.65, 0], ['chair', 7.5, 1.65, 0], ['chair', 6.5, 2.95, 2], ['chair', 7.5, 2.95, 2],
  ['bed', 2.4, 8.35, 2], ['nightstand', 1.25, 9.15, 2], ['nightstand', 3.55, 9.15, 2], ['wardrobe', 0.4, 6.0, 1],
  ['desk', 7.0, 9.0, 2], ['chair', 7.0, 8.4, 0], ['armchair', 8.4, 5.4, 3], ['lamp', 8.7, 9.1, 0],
].map(([furniture, x, z, turns], i) => ({ id: `p${i}`, furniture, x, z, yaw: turns * quarter }));
const anchor = { id: '00000000-0000-4000-8000-000000000001', x: 0, z: 0, yaw: 0 };
const house = {
  id: 'demo', name: '12 Oak Street', visited: 1, pieces, anchors: [anchor],
  rooms: [
    room('Living room', rect(0, 0, 4.8, 4.5)), room('Dining room', rect(4.92, 0, 9.1, 4.5)),
    room('Bedroom', rect(0, 4.62, 4.8, 9.5)), room('Office', rect(4.92, 4.62, 9.1, 9.5)),
  ],
  doors: [door(4.86, 1.6, 4.86, 3.0), door(3.6, 4.56, 4.5, 4.56), door(5.3, 4.56, 6.2, 4.56)],
};

const server = await serve(0);
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? `${homedir()}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
page.on('pageerror', (error) => console.log('ERROR', error.message));

const swap = (source, from, to) => {
  if (!source.includes(from)) throw new Error(`staging.js changed: ${from}`);
  return source.replace(from, to);
};
let staging = readFileSync(new URL('../site/staging.js', import.meta.url), 'utf8');
staging = swap(staging, 'new MeshBasicMaterial({ colorWrite: false, side: DoubleSide })', 'new DEMO.MeshStandardMaterial({ color: 0xe9e4da, emissive: 0x57534c, side: DoubleSide })');
staging = swap(staging, 'this.floorLines = new', `for (const { corners } of this.house.rooms) {
      const floor = new Mesh(
        new DEMO.ShapeGeometry(new DEMO.Shape(corners.map((c) => new DEMO.Vector2(c.x, -c.z)))).rotateX(-Math.PI / 2),
        new DEMO.MeshStandardMaterial({ color: 0xc8ad8a, side: DoubleSide }),
      );
      floor.position.y = -0.002;
      this.shell.add(floor);
    }
    this.floorLines = new`);
staging = swap(staging, 'WALL_OFFSET = 0.05', 'WALL_OFFSET = 0');
await page.route('**/staging.js', (route) => route.fulfill({ contentType: 'text/javascript', body: `import * as DEMO from 'three';\n${staging}` }));

await page.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' });
await page.addInitScript(([house, anchorId]) => {
  localStorage.setItem('home-staging-houses', JSON.stringify([house]));
  localStorage.setItem('@immersive-web-emulation-runtime/persistent-anchors', JSON.stringify({ [anchorId]: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }));
  window.quest = new IWER.XRDevice(IWER.metaQuest3);
  window.quest.installRuntime({ forceInstall: true });
  for (const hand of ['left', 'right']) window.quest.controllers[hand].position.set(0, -5, 0);
}, [house, anchor.id]);

const enter = async (action, [x, z, yaw, pitch = -8, y = 1.6]) => {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await look([x, z, yaw, pitch, y]);
  await page.click(`[data-action=${action}]`);
  await page.waitForFunction(() => window.staging?.state().located);
  await page.addStyleTag({ content: 'main { visibility: hidden } body { background: #cfdde6 }' });
};
const look = ([x, z, yaw, pitch = -8, y = 1.6]) =>
  page.evaluate(([x, y, z, yaw, pitch]) => {
    window.quest.position.set(x, y, z);
    const [a, b] = [(yaw * Math.PI) / 360, (pitch * Math.PI) / 360];
    window.quest.quaternion.set(Math.cos(a) * Math.sin(b), Math.sin(a) * Math.cos(b), -Math.sin(a) * Math.sin(b), Math.cos(a) * Math.cos(b));
  }, [x, y, z, yaw, pitch]);
const shoot = async (name, wait = 600) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${output}${name}.png` });
};

// Angles are in degrees: 0 looks towards -z, 90 towards -x.
await enter('tour', [4.4, 0.5, 137]);
await shoot('1-living-room', 4000);
for (const [name, view] of [
  ['2-through-the-doorway', [1.2, 2.9, -88]],
  ['3-dining-room', [8.7, 4.1, 48]],
  ['4-bedroom', [4.4, 5.0, 142]],
  ['5-office', [5.3, 5.0, -142]],
  ['6-whole-house', [4.55, 8.6, 0, -70, 9]],
]) {
  await look(view);
  await shoot(name, 4000);
}
await enter('setup', [2.4, 1.2, 180]);
await shoot('7-setup', 1500);
await browser.close();
server.close();
