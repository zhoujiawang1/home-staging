import { MAX_ANCHORS } from './houses.js';
import { compose, invert } from './plan.js';

/** An anchor keeps content steady up to about this far away, according to Meta. */
const REACH = 3;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const nearest = (list, point, key) =>
  list.reduce((best, item) => (!best || distance(item[key], point) < distance(best[key], point) ? item : best), null);

/** The headset's saved anchors, and the poses they give a house's floor plan in the real world. */
export class AnchorTracker {
  /** { id, houseId, anchor, plan, real, y }, where real is null until the headset recognises the place. */
  entries = [];
  busy = false;

  constructor(session, space, houses) {
    this.session = session;
    this.space = space;
    this.houses = houses;
  }

  async restore(houses) {
    const saved = this.session.persistentAnchors && [...this.session.persistentAnchors];
    if (saved) {
      const all = this.houses.list();
      const used = new Set(all.flatMap((house) => house.anchors.map((anchor) => anchor.id)));
      saved.filter((id) => !used.has(id)).forEach((id) => this.forget(id));
      for (const house of all) {
        const kept = house.anchors.filter((anchor) => saved.includes(anchor.id));
        if (kept.length === house.anchors.length) continue;
        this.houses.save({ ...house, anchors: kept });
      }
    }
    for (const { id: houseId } of houses) {
      for (const { id, x, z, yaw } of this.houses.get(houseId).anchors) {
        this.session
          .restorePersistentAnchor(id)
          .then((anchor) => this.entries.push({ id, houseId, anchor, plan: { x, z, yaw }, real: null, y: 0 }))
          .catch((error) => console.warn(`Anchor ${id} is not available`, error));
      }
    }
  }

  update(frame) {
    for (const entry of this.entries) {
      const pose = frame.getPose(entry.anchor.anchorSpace, this.space);
      if (!pose) continue;
      const m = pose.transform.matrix;
      entry.real = { x: m[12], z: m[14], yaw: Math.atan2(m[8], m[10]) };
      entry.y = m[13];
    }
  }

  located(houseId) {
    return this.entries.filter((entry) => entry.real && (!houseId || entry.houseId === houseId));
  }

  /** The house whose anchor is closest to a real-world point, or null if none is recognised yet. */
  houseNear(point) {
    return nearest(this.located(), point, 'real')?.houseId ?? null;
  }

  /** Where the floor plan lies in the real world, judged by the anchor closest to a plan point. */
  frameAt(houseId, planPoint) {
    const entry = nearest(this.located(houseId), planPoint, 'plan');
    return entry && { ...compose(entry.real, invert(entry.plan)), y: entry.y };
  }

  /** Whether a person at this plan point, in this room, should leave an anchor behind. */
  wanted(house, room, inRoom, planPoint) {
    if (this.busy) return false;
    const has = (r) => house.anchors.some((anchor) => inRoom(r, anchor));
    if (!has(room)) return true;
    const spare = MAX_ANCHORS - this.houses.list().reduce((sum, h) => sum + h.anchors.length, 0);
    const reserved = house.rooms.filter((r) => !has(r)).length;
    return spare > reserved && house.anchors.every((anchor) => distance(anchor, planPoint) > REACH);
  }

  /** Saves an anchor at a plan point. Must be called during an XR frame. */
  async add(frame, house, planPoint, planFrame) {
    const donor = this.houses.anchorDonor(house.id);
    if (donor === undefined) return null;
    this.busy = true;
    try {
      const real = compose(planFrame, { ...planPoint, yaw: -planFrame.yaw });
      const created = frame.createAnchor(new XRRigidTransform({ x: real.x, y: planFrame.y, z: real.z }), this.space);
      if (donor) await this.release(donor);
      const anchor = await created;
      const id = await anchor.requestPersistentHandle();
      const plan = { x: planPoint.x, z: planPoint.z, yaw: -planFrame.yaw };
      this.entries.push({ id, houseId: house.id, anchor, plan, real: { x: real.x, z: real.z, yaw: 0 }, y: planFrame.y });
      house.anchors.push({ id, ...plan });
      this.houses.save(house);
      return donor;
    } finally {
      this.busy = false;
    }
  }

  /** Gives up a house's anchors. It has to be lined up by hand at the next visit. */
  async release(house) {
    const ids = house.anchors.map((anchor) => anchor.id);
    house.anchors = [];
    this.houses.save(house);
    this.entries = this.entries.filter((entry) => !ids.includes(entry.id));
    await Promise.all(ids.map((id) => this.forget(id)));
  }

  forget(id) {
    return this.session.deletePersistentAnchor(id).catch((error) => console.warn('Anchor cleanup failed', error));
  }
}
