import { CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

const paint = (color, roughness = 0.9) => new MeshStandardMaterial({ color, roughness });
const fabric = paint(0x6f8f86);
const cushion = paint(0x86a59c);
const wood = paint(0x9a6b43, 0.6);
const white = paint(0xf3efe8);
const dark = paint(0x2e3136, 0.5);
const wool = paint(0xcbb79b, 1);

/** A box with its underside at height y. Sizes are in metres. */
function box(material, [w, h, d], [x, y, z], radius = 0.01) {
  const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material);
  mesh.position.set(x, y + h / 2, z);
  return mesh;
}

function cylinder(material, top, bottom, height, y) {
  const mesh = new Mesh(new CylinderGeometry(top, bottom, height, 24), material);
  mesh.position.y = y + height / 2;
  return mesh;
}

const legs = (w, h, d, thickness, material = wood) =>
  [-1, 1].flatMap((x) => [-1, 1].map((z) => box(material, [thickness, h, thickness], [(x * w) / 2, 0, (z * d) / 2])));

/** Every piece stands on the floor, centred, with its front towards +z. */
export const CATALOG = {
  sofa: {
    label: 'Sofa',
    parts: () => [
      ...legs(1.9, 0.12, 0.7, 0.05),
      box(fabric, [2.1, 0.2, 0.9], [0, 0.12, 0], 0.04),
      box(fabric, [2.1, 0.55, 0.22], [0, 0.25, -0.34], 0.08),
      box(fabric, [0.2, 0.42, 0.9], [-0.95, 0.2, 0], 0.07),
      box(fabric, [0.2, 0.42, 0.9], [0.95, 0.2, 0], 0.07),
      box(cushion, [0.83, 0.15, 0.66], [-0.42, 0.31, 0.1], 0.05),
      box(cushion, [0.83, 0.15, 0.66], [0.42, 0.31, 0.1], 0.05),
    ],
  },
  armchair: {
    label: 'Armchair',
    parts: () => [
      ...legs(0.7, 0.12, 0.65, 0.05),
      box(fabric, [0.85, 0.2, 0.85], [0, 0.12, 0], 0.04),
      box(fabric, [0.85, 0.6, 0.2], [0, 0.25, -0.32], 0.08),
      box(fabric, [0.15, 0.4, 0.85], [-0.35, 0.2, 0], 0.06),
      box(fabric, [0.15, 0.4, 0.85], [0.35, 0.2, 0], 0.06),
      box(cushion, [0.55, 0.14, 0.6], [0, 0.31, 0.1], 0.05),
    ],
  },
  coffeeTable: {
    label: 'Coffee table',
    parts: () => [...legs(0.95, 0.37, 0.45, 0.05), box(wood, [1.1, 0.04, 0.6], [0, 0.37, 0], 0.015)],
  },
  tvStand: {
    label: 'TV and stand',
    parts: () => [
      box(wood, [1.6, 0.4, 0.4], [0, 0.08, 0], 0.015),
      ...legs(1.4, 0.08, 0.3, 0.05),
      box(dark, [0.4, 0.06, 0.2], [0, 0.48, 0], 0.01),
      box(dark, [1.23, 0.71, 0.04], [0, 0.54, 0], 0.01),
    ],
  },
  diningTable: {
    label: 'Dining table',
    parts: () => [...legs(1.6, 0.71, 0.7, 0.07), box(wood, [1.8, 0.04, 0.9], [0, 0.71, 0], 0.015)],
  },
  chair: {
    label: 'Dining chair',
    parts: () => [
      ...legs(0.38, 0.43, 0.38, 0.035),
      box(cushion, [0.45, 0.05, 0.45], [0, 0.43, 0], 0.02),
      box(wood, [0.45, 0.42, 0.03], [0, 0.48, -0.2], 0.014),
    ],
  },
  bed: {
    label: 'Queen bed',
    parts: () => [
      box(wood, [1.6, 0.25, 2.08], [0, 0.05, 0], 0.02),
      box(wood, [1.6, 1.05, 0.06], [0, 0, -1.05], 0.02),
      box(white, [1.53, 0.25, 2.0], [0, 0.3, 0], 0.08),
      box(fabric, [1.57, 0.1, 1.35], [0, 0.48, 0.33], 0.045),
      box(white, [0.65, 0.13, 0.42], [-0.38, 0.54, -0.72], 0.06),
      box(white, [0.65, 0.13, 0.42], [0.38, 0.54, -0.72], 0.06),
    ],
  },
  nightstand: {
    label: 'Nightstand',
    parts: () => [
      ...legs(0.38, 0.12, 0.33, 0.04),
      box(wood, [0.45, 0.42, 0.4], [0, 0.12, 0], 0.015),
      box(white, [0.39, 0.16, 0.02], [0, 0.34, 0.2], 0.008),
      box(white, [0.39, 0.16, 0.02], [0, 0.15, 0.2], 0.008),
    ],
  },
  wardrobe: {
    label: 'Wardrobe',
    parts: () => [
      box(wood, [1.2, 2.0, 0.58], [0, 0, 0], 0.015),
      box(white, [0.57, 1.9, 0.02], [-0.295, 0.06, 0.29], 0.008),
      box(white, [0.57, 1.9, 0.02], [0.295, 0.06, 0.29], 0.008),
    ],
  },
  desk: {
    label: 'Desk',
    parts: () => [...legs(1.3, 0.71, 0.55, 0.05, dark), box(wood, [1.4, 0.03, 0.7], [0, 0.71, 0], 0.012)],
  },
  lamp: {
    label: 'Floor lamp',
    parts: () => [cylinder(dark, 0.14, 0.14, 0.03, 0), cylinder(dark, 0.012, 0.012, 1.3, 0.03), cylinder(white, 0.15, 0.21, 0.27, 1.28)],
  },
  rug: {
    label: 'Rug',
    parts: () => [box(wool, [2.3, 0.012, 1.6], [0, 0, 0], 0.005)],
  },
};

export const createFurniture = (name) => new Group().add(...CATALOG[name].parts());
