import { Matrix4, Vector3 } from 'three';

/** Quest Browser allows this many saved anchors per site. */
export const MAX_ANCHORS = 8;
/** Meta advises keeping content within this distance of its anchor to avoid drift. */
const ANCHOR_REACH = 3;
const POINTER_REACH = 6;

export const toLocal = (anchor, world) => anchor.clone().invert().multiply(world);

export const toWorld = (anchor, local) => anchor.clone().multiply(local);

/** Where a pointer ray meets the floor, or null if it misses or lands out of reach. */
export function pointOnFloor(origin, direction, floorY) {
  if (direction.y >= 0 || origin.y <= floorY) return null;
  const distance = (floorY - origin.y) / direction.y;
  return distance > POINTER_REACH ? null : new Vector3().copy(origin).addScaledVector(direction, distance);
}

/** The anchor a piece should hang from, or null when it needs a new one. */
export function chooseAnchor(point, anchors, lostCount = 0) {
  const [closest] = anchors
    .map(({ id, position }) => ({ id, distance: position.distanceTo(point) }))
    .sort((a, b) => a.distance - b.distance);
  if (!closest) return null;
  const full = anchors.length + lostCount >= MAX_ANCHORS;
  return full || closest.distance <= ANCHOR_REACH ? closest.id : null;
}

export const writeLayout = (items) =>
  JSON.stringify({
    version: 1,
    items: items.map(({ furniture, anchor, local }) => ({ furniture, anchor, local: local.toArray() })),
  });

export const readLayout = (json) =>
  json
    ? JSON.parse(json).items.map((item) => ({ ...item, local: new Matrix4().fromArray(item.local) }))
    : [];
