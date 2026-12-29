import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignment, apply, area, compose, contains, invert, longestWall, pointOnFloor, roomAt, showsPiece, wallSegments } from '../site/plan.js';

const close = (a, b, tolerance = 1e-6) => {
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < tolerance, `${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
};
const square = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }];
const lShape = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 2 }, { x: 2, z: 2 }, { x: 2, z: 4 }, { x: 0, z: 4 }];

test('a pose undone by its inverse leaves a point where it was', () => {
  const pose = { x: 2, z: -1, yaw: 0.8 };
  close(apply(invert(pose), apply(pose, { x: 3, z: 5 })), { x: 3, z: 5 });
});

test('composing poses equals applying them in turn', () => {
  const a = { x: 2, z: -1, yaw: 0.8 };
  const b = { x: -3, z: 0.5, yaw: -2 };
  close(apply(compose(a, b), { x: 1, z: 1 }), apply(a, apply(b, { x: 1, z: 1 })));
});

test('two known corners line the whole house up', () => {
  const real = { x: -2, z: 6, yaw: 2.4 };
  const [a, b] = square;
  const found = alignment([a, b], [apply(real, a), apply(real, b)]);
  close(apply(found, { x: 9, z: 9 }), apply(real, { x: 9, z: 9 }));
});

test('lining up refuses corners that are the wrong distance apart', () => {
  const [a, b] = square;
  assert.equal(alignment([a, b], [a, { x: 3, z: 0 }]), null);
});

test('the notch of an L-shaped room is outside it', () => {
  assert.equal(contains(lShape, { x: 1, z: 3 }), true);
  assert.equal(contains(lShape, { x: 3, z: 3 }), false);
});

test('recognises the room a person stands in', () => {
  const rooms = [{ id: 'a', corners: square }, { id: 'b', corners: square.map((c) => ({ x: c.x + 5, z: c.z })) }];
  assert.equal(roomAt(rooms, { x: 6, z: 1 }).id, 'b');
  assert.equal(roomAt(rooms, { x: 4.5, z: 1 }), null);
});

test('area works whichever way round the corners were marked', () => {
  assert.equal(area(square), 12);
  assert.equal(area([...square].reverse()), 12);
  assert.equal(area(lShape), 12);
});

test('the longest wall is used for lining up', () => {
  assert.deepEqual(longestWall([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 5 }, { x: 0, z: 4 }]), [{ x: 1, z: 0 }, { x: 1, z: 5 }]);
});

test('walls without doors are solid', () => {
  assert.equal(wallSegments(square, []).length, 4);
});

test('a door opens a gap only in the wall it is on', () => {
  const segments = wallSegments(square, [{ a: { x: 1, z: 0.1 }, b: { x: 2, z: 0.1 } }]);
  assert.equal(segments.length, 5);
  close(segments[0].b, { x: 1, z: 0 });
  close(segments[1].a, { x: 2, z: 0 });
});

test('a door in a shared wall opens the walls of both rooms', () => {
  const door = { a: { x: 4.1, z: 1 }, b: { x: 4.1, z: 2 } };
  const next = [{ x: 4.2, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 3 }, { x: 4.2, z: 3 }];
  assert.equal(wallSegments(square, [door]).length, 5);
  assert.equal(wallSegments(next, [door]).length, 5);
});

test('a door beside a corner does not open the other wall', () => {
  assert.equal(wallSegments(square, [{ a: { x: 0.1, z: 0 }, b: { x: 0.9, z: 0 } }]).length, 5);
});

test('pointing down hits the floor, and pointing at the horizon does not', () => {
  close(pointOnFloor({ x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: -1 }, 0), { x: 0, z: -1 });
  assert.equal(pointOnFloor({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, 0), null);
  assert.equal(pointOnFloor({ x: 0, y: 1, z: 0 }, { x: 0, y: -0.01, z: -1 }, 0), null);
});

const pair = [{ id: 'a', corners: square }, { id: 'b', corners: square.map((c) => ({ x: c.x + 5, z: c.z })) }];

test('other rooms are shown unless the house shows the current room only', () => {
  const inB = { x: 6, z: 1 };
  assert.equal(showsPiece({ rooms: pair }, pair[0], inB), true);
  assert.equal(showsPiece({ rooms: pair, roomOnly: true }, pair[0], inB), false);
  assert.equal(showsPiece({ rooms: pair, roomOnly: true }, pair[1], inB), true);
});

test('showing the current room only never hides pieces that are in no room', () => {
  assert.equal(showsPiece({ rooms: pair, roomOnly: true }, pair[0], { x: 4.5, z: 1 }), true);
});

test('everything is shown until a room is recognised', () => {
  assert.equal(showsPiece({ rooms: pair, roomOnly: true }, null, { x: 6, z: 1 }), true);
});
