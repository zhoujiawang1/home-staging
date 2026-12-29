/**
 * Floor plan geometry. Points are { x, z } in metres. Poses are { x, z, yaw }, a turn about the
 * vertical axis followed by a move, matching three.js and WebXR axes.
 */

const POINTER_REACH = 6;
/** How far from a wall a marked doorway may be and still belong to it. Covers wall thickness. */
const DOOR_TO_WALL = 0.5;
const ALIGN_TOLERANCE = 0.3;

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
const edges = (corners) => corners.map((a, i) => [a, corners[(i + 1) % corners.length]]);

export function apply(pose, { x, z }) {
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  return { x: pose.x + x * c + z * s, z: pose.z - x * s + z * c };
}

export const compose = (a, b) => ({ ...apply(a, b), yaw: a.yaw + b.yaw });

export const invert = (pose) => ({
  ...apply({ x: 0, z: 0, yaw: -pose.yaw }, { x: -pose.x, z: -pose.z }),
  yaw: -pose.yaw,
});

/** The pose that carries two plan points onto two real ones, or null if they cannot match. */
export function alignment([a, b], [realA, realB]) {
  if (Math.abs(distance(a, b) - distance(realA, realB)) > ALIGN_TOLERANCE) return null;
  const heading = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
  const yaw = heading(realA, realB) - heading(a, b);
  const middle = apply({ x: 0, z: 0, yaw }, mix(a, b, 0.5));
  const realMiddle = mix(realA, realB, 0.5);
  return { x: realMiddle.x - middle.x, z: realMiddle.z - middle.z, yaw };
}

export function contains(corners, { x, z }) {
  let inside = false;
  for (const [a, b] of edges(corners)) {
    if (a.z > z !== b.z > z && x < a.x + ((z - a.z) * (b.x - a.x)) / (b.z - a.z)) inside = !inside;
  }
  return inside;
}

export const roomAt = (rooms, point) => rooms.find((room) => contains(room.corners, point)) ?? null;

/** Whether a piece is shown to a person in this room, which is null until one is recognised. */
export function showsPiece({ rooms, roomOnly }, room, piece) {
  return !roomOnly || !room || contains(room.corners, piece) || !roomAt(rooms, piece);
}

export const area = (corners) =>
  Math.abs(edges(corners).reduce((sum, [a, b]) => sum + a.x * b.z - b.x * a.z, 0)) / 2;

export const center = (corners) => ({
  x: corners.reduce((sum, c) => sum + c.x, 0) / corners.length,
  z: corners.reduce((sum, c) => sum + c.z, 0) / corners.length,
});

export const longestWall = (corners) =>
  edges(corners).reduce((best, edge) => (distance(...edge) > distance(...best) ? edge : best));

/** The solid stretches of a room's walls, as { a, b } pairs, leaving gaps at doors { a, b }. */
export function wallSegments(corners, doors) {
  return edges(corners).flatMap(([a, b]) => {
    const length = distance(a, b);
    const along = (p) => ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / length ** 2;
    const gaps = doors
      .filter((door) => [door.a, door.b].every((p) => distance(p, mix(a, b, along(p))) < DOOR_TO_WALL))
      .map((door) => [along(door.a), along(door.b)].sort((s, t) => s - t))
      // A door near a corner is also close to the next wall, but runs across it.
      .filter(([s, t]) => (t - s) * length > 0.6 && t > 0 && s < 1)
      .sort(([s], [t]) => s - t);
    const segments = [];
    let from = 0;
    for (const [s, t] of gaps) {
      if (s > from) segments.push({ a: mix(a, b, from), b: mix(a, b, s) });
      from = Math.max(from, t);
    }
    if (from < 1) segments.push({ a: mix(a, b, from), b });
    return segments;
  });
}

/** Where a pointer ray meets the floor, or null if it misses or lands out of reach. */
export function pointOnFloor(origin, direction, floorY) {
  if (direction.y >= 0 || origin.y <= floorY) return null;
  const t = (floorY - origin.y) / direction.y;
  const reach = t * Math.hypot(direction.x, direction.y, direction.z);
  return reach > POINTER_REACH ? null : { x: origin.x + direction.x * t, z: origin.z + direction.z * t };
}
