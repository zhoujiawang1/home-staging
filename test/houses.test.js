import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Houses, roomName } from '../site/houses.js';

class MemoryStorage {
  data = new Map();
  getItem = (key) => this.data.get(key) ?? null;
  setItem = (key, value) => void this.data.set(key, value);
}
let storage, houses;
beforeEach(() => {
  storage = new MemoryStorage();
  houses = new Houses(storage);
});
const anchors = (n, prefix) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, x: i, z: 0, yaw: 0 }));

test('houses are still there after a reload', () => {
  const house = houses.create('12 Oak Street');
  house.rooms.push({ id: 'r', name: 'Bedroom', type: 'Bedroom', corners: [] });
  houses.save(house);
  const [loaded] = new Houses(storage).list();
  assert.equal(loaded.name, '12 Oak Street');
  assert.equal(loaded.rooms[0].name, 'Bedroom');
});

test('changing one house leaves the others alone', () => {
  const a = houses.create('A');
  const b = houses.create('B');
  b.name = 'B2';
  houses.save(b);
  assert.deepEqual(houses.list().map((h) => h.name).sort(), ['A', 'B2']);
  houses.remove(b.id);
  assert.deepEqual(houses.list().map((h) => h.id), [a.id]);
});

test('an exported house imports as a copy that needs lining up', () => {
  const house = houses.create('A');
  house.anchors = anchors(2, 'a');
  houses.save(house);
  const copy = houses.import(houses.export(house.id));
  assert.notEqual(copy.id, house.id);
  assert.equal(copy.name, 'A');
  assert.deepEqual(copy.anchors, []);
  assert.equal(houses.list().length, 2);
});

test('a file that is not a house is refused', () => {
  assert.throws(() => houses.import('{"hello":1}'), /not a home staging file/);
  assert.throws(() => houses.import('nonsense'), /not a home staging file/);
  assert.equal(houses.list().length, 0);
});

test('no house gives up its anchors while there is room for more', () => {
  const a = houses.create('A');
  a.anchors = anchors(7, 'a');
  houses.save(a);
  assert.equal(houses.anchorDonor(houses.create('B').id), null);
});

test('when all eight anchors are used the house visited longest ago gives its up', () => {
  const [old, recent, current] = ['old', 'recent', 'current'].map((name) => houses.create(name));
  old.anchors = anchors(4, 'o');
  recent.anchors = anchors(4, 'r');
  houses.save({ ...old, visited: 1 });
  houses.save({ ...recent, visited: 2 });
  assert.equal(houses.anchorDonor(current.id).id, old.id);
});

test('a house that holds all eight anchors itself has no donor', () => {
  const house = houses.create('big');
  house.anchors = anchors(8, 'b');
  houses.save(house);
  assert.equal(houses.anchorDonor(house.id), undefined);
});

test('rooms of the same type get numbered names', () => {
  assert.equal(roomName([], 'Bedroom'), 'Bedroom');
  assert.equal(roomName([{ name: 'Bedroom' }], 'Bedroom'), 'Bedroom 2');
  assert.equal(roomName([{ name: 'Bedroom 2' }], 'Bedroom'), 'Bedroom');
});

test('the current room only switch survives export and import', () => {
  const house = houses.create('A');
  houses.save({ ...house, roomOnly: true });
  assert.equal(houses.import(houses.export(house.id)).roomOnly, true);
});
