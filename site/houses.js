const STORAGE_KEY = 'home-staging-houses';

/** Quest Browser allows this many saved anchors for the whole site, shared by all houses. */
export const MAX_ANCHORS = 8;

/**
 * Houses saved in this browser. Everything in a house is positioned on its own floor plan:
 *   rooms:   { id, name, type, corners: [{ x, z }] }
 *   doors:   { a: { x, z }, b: { x, z } }
 *   pieces:  { id, furniture, x, z, yaw }
 *   roomOnly: true to show only the furniture in the person's current room
 *   anchors: { id, x, z, yaw }, the real-world anchors that tie the plan to the building
 */
export class Houses {
  constructor(storage) {
    this.storage = storage;
  }

  list() {
    return JSON.parse(this.storage.getItem(STORAGE_KEY) ?? '[]');
  }

  get(id) {
    return this.list().find((house) => house.id === id);
  }

  create(name) {
    const house = { id: crypto.randomUUID(), name, visited: Date.now(), rooms: [], doors: [], pieces: [], anchors: [] };
    this.write([...this.list(), house]);
    return house;
  }

  save(house) {
    this.write(this.list().map((other) => (other.id === house.id ? house : other)));
  }

  remove(id) {
    this.write(this.list().filter((house) => house.id !== id));
  }

  export(id) {
    const { name, rooms, doors, pieces, roomOnly } = this.get(id);
    return JSON.stringify({ format: 'home-staging', version: 1, name, rooms, doors, pieces, roomOnly }, null, 2);
  }

  import(text) {
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      file = null;
    }
    if (file?.format !== 'home-staging') throw new Error('This is not a home staging file.');
    const { name, rooms, doors, pieces, roomOnly } = file;
    const house = { ...this.create(name), rooms, doors, pieces, roomOnly };
    this.save(house);
    return house;
  }

  /**
   * The house that should give up its anchors so that this one can add another: null if none needs
   * to, undefined if this house already holds them all.
   */
  anchorDonor(id) {
    const houses = this.list();
    if (houses.reduce((sum, house) => sum + house.anchors.length, 0) < MAX_ANCHORS) return null;
    return houses
      .filter((house) => house.id !== id && house.anchors.length)
      .sort((a, b) => a.visited - b.visited)[0];
  }

  write(houses) {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(houses));
  }
}

export function roomName(rooms, type) {
  const taken = new Set(rooms.map((room) => room.name));
  let name = type;
  for (let n = 2; taken.has(name); n += 1) name = `${type} ${n}`;
  return name;
}
