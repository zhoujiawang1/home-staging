import { Group, Mesh, MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

const fabric = new MeshStandardMaterial({ color: 0x6f8f86, roughness: 0.95 });
const cushion = new MeshStandardMaterial({ color: 0x86a59c, roughness: 0.95 });
const wood = new MeshStandardMaterial({ color: 0x9a6b43, roughness: 0.6 });

/** A box standing with its underside at height y. Sizes are in metres. */
function box(material, [w, h, d], [x, y, z], radius = 0.01) {
  const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material);
  mesh.position.set(x, y + h / 2, z);
  return mesh;
}

const legs = (w, h, d, thickness) =>
  [-1, 1].flatMap((x) => [-1, 1].map((z) => box(wood, [thickness, h, thickness], [(x * w) / 2, 0, (z * d) / 2])));

/** Pieces face +z, which is turned towards the person placing them. */
const CATALOG = {
  sofa: () => [
    ...legs(1.9, 0.12, 0.7, 0.05),
    box(fabric, [2.1, 0.2, 0.9], [0, 0.12, 0], 0.04),
    box(fabric, [2.1, 0.55, 0.22], [0, 0.25, -0.34], 0.08),
    box(fabric, [0.2, 0.42, 0.9], [-0.95, 0.2, 0], 0.07),
    box(fabric, [0.2, 0.42, 0.9], [0.95, 0.2, 0], 0.07),
    box(cushion, [0.83, 0.15, 0.66], [-0.42, 0.31, 0.1], 0.05),
    box(cushion, [0.83, 0.15, 0.66], [0.42, 0.31, 0.1], 0.05),
  ],
  table: () => [...legs(1.6, 0.71, 0.7, 0.07), box(wood, [1.8, 0.04, 0.9], [0, 0.71, 0], 0.015)],
};

export const createFurniture = (name) => new Group().add(...CATALOG[name]());
