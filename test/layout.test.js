import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { chooseAnchor, pointOnFloor, readLayout, toLocal, toWorld, writeLayout } from '../site/layout.js';

const pose = (x, y, z, yaw = 0) =>
  new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw),
    new Vector3(1, 1, 1),
  );
const near = (a, b) => a.elements.forEach((v, i) => assert.ok(Math.abs(v - b.elements[i]) < 1e-5));

test('furniture returns to the same real spot after the headset origin changes', () => {
  const anchor = pose(1, 0, 3, 0.7);
  const sofa = pose(2.5, 0, 4, 1.5);
  const local = toLocal(anchor, sofa);
  const restart = pose(-4, 0.3, 1.5, 2.1);
  near(toWorld(restart.clone().multiply(anchor), local), restart.clone().multiply(sofa));
});

test('pointing down hits the floor in front', () => {
  const hit = pointOnFloor(new Vector3(0, 1, 0), new Vector3(0, -1, -1).normalize(), 0);
  assert.ok(hit.distanceTo(new Vector3(0, 0, -1)) < 1e-6);
});

test('pointing at or above the horizon hits nothing', () => {
  assert.equal(pointOnFloor(new Vector3(0, 1, 0), new Vector3(0, 0, -1), 0), null);
});

test('pointing near the horizon does not throw furniture across the house', () => {
  assert.equal(pointOnFloor(new Vector3(0, 1, 0), new Vector3(0, -0.01, -1), 0), null);
});

const at = (id, x) => ({ id, position: new Vector3(x, 0, 0) });

test('reuses the closest anchor within three metres', () => {
  assert.equal(chooseAnchor(new Vector3(0, 0, 0), [at('far', 2.5), at('close', 1)]), 'close');
});

test('asks for a new anchor when all are over three metres away', () => {
  assert.equal(chooseAnchor(new Vector3(0, 0, 0), [at('a', 3.5)]), null);
});

test('falls back to the closest anchor once all eight are used', () => {
  const eight = Array.from({ length: 8 }, (_, i) => at(`a${i}`, 10 - i * 0.5));
  assert.equal(chooseAnchor(new Vector3(0, 0, 0), eight), 'a7');
});

test('lost anchors count towards the limit of eight', () => {
  assert.equal(chooseAnchor(new Vector3(0, 0, 0), [at('a', 5)], 7), 'a');
});

test('a saved layout reads back unchanged', () => {
  const items = [{ furniture: 'sofa', anchor: 'abc', local: pose(1, 0, 2, 0.5) }];
  const [item] = readLayout(writeLayout(items));
  assert.equal(item.furniture, 'sofa');
  assert.equal(item.anchor, 'abc');
  near(item.local, items[0].local);
});

test('no saved layout reads as empty', () => {
  assert.deepEqual(readLayout(null), []);
});
