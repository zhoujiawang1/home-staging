import {
  BoxHelper,
  BufferGeometry,
  Color,
  DirectionalLight,
  Euler,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { createFurniture } from './furniture.js';
import { chooseAnchor, pointOnFloor, readLayout, toLocal, toWorld, writeLayout } from './layout.js';
import { Panel } from './panel.js';

const STORAGE_KEY = 'home-staging';
const TURN_SPEED = Math.PI / 2;
const UP = new Vector3(0, 1, 0);
const BUTTONS = [
  { id: 'sofa', label: 'Add sofa' },
  { id: 'table', label: 'Add table' },
  { id: 'rotate', label: 'Rotate' },
  { id: 'remove', label: 'Remove selected' },
];

const status = document.querySelector('#status');
const savedLayout = () => readLayout(localStorage.getItem(STORAGE_KEY));

const renderer = new WebGLRenderer({ antialias: true, alpha: true });
renderer.xr.enabled = true;

/** One visit to the headset view, from entering it to leaving it. */
class Staging {
  scene = new Scene();
  camera = new PerspectiveCamera();
  raycaster = new Raycaster();
  /** id -> { anchor, matrix }, where matrix is null until the headset has located it. */
  anchors = new Map();
  /** { furniture, object, anchor, local, dirty, saving } */
  pieces = [];
  /** Saved pieces whose anchor could not be restored. Kept so that saving never discards them. */
  lost = [];
  selected = null;
  drag = null;
  hovered = null;
  message = 'Loading layout...';
  ready = false;
  floorY = 0;
  lastTime = 0;

  constructor(session, space, floorSpace, editable) {
    this.session = session;
    this.space = space;
    this.floorSpace = floorSpace;
    this.editable = editable;

    const sun = new DirectionalLight(0xffffff, 1.8);
    sun.position.set(1, 3, 2);
    this.scene.add(new HemisphereLight(0xffffff, 0xb9aa97, 1.8), sun);

    this.panel = new Panel(editable ? BUTTONS : []);
    this.panel.visible = false;
    this.scene.add(this.panel);

    this.outline = new BoxHelper(this.panel, new Color(0x5fa08d));
    this.outline.visible = false;
    this.scene.add(this.outline);

    this.pointers = [0, 1].map((i) => this.createPointer(i));
    this.restore();
  }

  createPointer(index) {
    const controller = renderer.xr.getController(index);
    controller.clear();
    const line = new Line(
      new BufferGeometry().setFromPoints([new Vector3(), new Vector3(0, 0, -1)]),
      new LineBasicMaterial({ color: 0xffffff }),
    );
    line.visible = this.editable;
    controller.add(line);
    this.scene.add(controller);
    if (this.editable) {
      const { signal } = (this.listeners ??= new AbortController());
      const on = (type, handler) => {
        controller.addEventListener(type, handler);
        signal.addEventListener('abort', () => controller.removeEventListener(type, handler));
      };
      on('selectstart', () => this.press(controller));
      on('selectend', () => this.release(controller));
    }
    return { controller, line };
  }

  async restore() {
    const items = savedLayout();
    await Promise.all(
      [...new Set(items.map((item) => item.anchor))].map(async (id) => {
        try {
          this.anchors.set(id, { anchor: await this.session.restorePersistentAnchor(id), matrix: null });
        } catch (error) {
          console.warn(`Anchor ${id} could not be restored`, error);
        }
      }),
    );
    for (const item of items) {
      if (this.anchors.has(item.anchor)) this.spawn(item);
      else this.lost.push(item);
    }
    this.message = this.pieces.length ? 'Layout loaded.' : 'Add your first piece.';
    this.ready = true;
  }

  spawn({ furniture, anchor = null, local = null }) {
    const object = createFurniture(furniture);
    object.visible = false;
    this.scene.add(object);
    const piece = { furniture, object, anchor, local, dirty: false, saving: false };
    this.pieces.push(piece);
    return piece;
  }

  place(piece, matrix) {
    matrix.decompose(piece.object.position, piece.object.quaternion, piece.object.scale);
    piece.object.visible = true;
  }

  pointAt(controller) {
    controller.updateWorldMatrix(true, false);
    this.raycaster.setFromXRController(controller);
    const [panelHit] = this.panel.visible ? this.raycaster.intersectObject(this.panel) : [];
    const [hit] = this.raycaster.intersectObjects(
      this.pieces.filter((p) => p.object.visible).map((p) => p.object),
    );
    if (panelHit && !(hit && hit.distance < panelHit.distance)) {
      return { button: this.panel.buttonAt(panelHit.uv), distance: panelHit.distance };
    }
    if (!hit) return {};
    return {
      piece: this.pieces.find((p) => p.object === hit.object.parent),
      distance: hit.distance,
    };
  }

  floorPoint() {
    const { origin, direction } = this.raycaster.ray;
    return pointOnFloor(origin, direction, this.floorY);
  }

  press(controller) {
    if (!this.ready || this.drag) return;
    const { button, piece } = this.pointAt(controller);
    if (button) this.clicked(button);
    else if (piece) {
      this.selected = piece;
      this.drag = { controller, piece, offset: null };
    }
  }

  release(controller) {
    if (this.drag?.controller !== controller) return;
    if (this.drag.offset) this.drag.piece.dirty = true;
    this.drag = null;
  }

  clicked(button) {
    if (button === 'remove') return this.remove();
    if (button === 'rotate') return this.turn(Math.PI / 12);
    this.selected = this.spawn({ furniture: button });
    const { forward, position } = this.head();
    const spot = position.clone().addScaledVector(forward, 2).setY(this.floorY);
    const facing = new Quaternion().setFromAxisAngle(UP, Math.atan2(-forward.x, -forward.z));
    this.place(this.selected, new Matrix4().compose(spot, facing, new Vector3(1, 1, 1)));
    this.selected.dirty = true;
  }

  turn(angle) {
    if (!this.selected) return void (this.message = 'Point at a piece and select it first.');
    this.selected.object.rotateOnWorldAxis(UP, angle);
    this.selected.dirty = true;
  }

  remove() {
    const piece = this.selected;
    if (!piece) return void (this.message = 'Point at a piece and select it first.');
    this.pieces.splice(this.pieces.indexOf(piece), 1);
    this.scene.remove(piece.object);
    this.selected = null;
    this.save(`Removed ${piece.furniture}.`);
  }

  head() {
    const camera = renderer.xr.getCamera();
    const position = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const forward = new Vector3(0, 0, -1).transformDirection(camera.matrixWorld).setY(0).normalize();
    return { position, forward };
  }

  /** Attaches a moved piece to a real-world anchor, creating one if none is close enough. */
  async attach(piece, frame) {
    piece.dirty = false;
    piece.saving = true;
    piece.object.updateMatrix();
    const world = piece.object.matrix.clone();
    try {
      const located = [...this.anchors]
        .filter(([, { matrix }]) => matrix)
        .map(([id, { matrix }]) => ({ id, position: new Vector3().setFromMatrixPosition(matrix) }));
      const lostAnchors = new Set(this.lost.map((item) => item.anchor)).size;
      const unlocated = this.anchors.size - located.length;
      let id = chooseAnchor(piece.object.position, located, lostAnchors + unlocated);
      let matrix = id && this.anchors.get(id).matrix;
      if (!id) {
        const { x, y, z } = piece.object.position;
        const anchor = await frame.createAnchor(new XRRigidTransform({ x, y, z }), this.space);
        id = await anchor.requestPersistentHandle();
        matrix = new Matrix4().makeTranslation(x, y, z);
        this.anchors.set(id, { anchor, matrix });
      }
      piece.anchor = id;
      piece.local = toLocal(matrix, world);
      this.save(`Saved ${piece.furniture}.`);
    } catch (error) {
      console.warn('Saving failed', error);
      this.message = `Could not save ${piece.furniture}: ${error.message}`;
      piece.anchor = null;
    } finally {
      piece.saving = false;
    }
  }

  save(message) {
    const attached = this.pieces.filter((piece) => piece.anchor);
    localStorage.setItem(STORAGE_KEY, writeLayout([...attached, ...this.lost]));
    this.message = message;
    if (this.pieces.some((piece) => piece.saving && !piece.anchor)) return;
    const used = new Set(attached.map((piece) => piece.anchor));
    for (const id of this.anchors.keys()) {
      if (used.has(id)) continue;
      this.anchors.delete(id);
      this.session.deletePersistentAnchor(id).catch((error) => console.warn('Anchor cleanup failed', error));
    }
  }

  update(time, frame) {
    const seconds = Math.min((time - this.lastTime) / 1000, 0.1);
    this.lastTime = time;
    const floor = frame.getPose(this.floorSpace, this.space);
    if (floor) this.floorY = floor.transform.position.y;

    for (const entry of this.anchors.values()) {
      const pose = frame.getPose(entry.anchor.anchorSpace, this.space);
      if (pose) entry.matrix = new Matrix4().fromArray(pose.transform.matrix);
    }

    if (this.editable) this.edit(seconds);

    for (const piece of this.pieces) {
      if (this.drag?.piece === piece || piece.saving) continue;
      if (piece.dirty) {
        if (!this.turning) this.attach(piece, frame);
        continue;
      }
      const matrix = this.anchors.get(piece.anchor)?.matrix;
      if (matrix) this.place(piece, toWorld(matrix, piece.local));
    }
    this.updatePanel();
    this.outline.visible = this.editable && !!this.selected?.object.visible;
    if (this.outline.visible) this.outline.setFromObject(this.selected.object);
  }

  edit(seconds) {
    this.hovered = null;
    for (const { controller, line } of this.pointers) {
      const { button, distance = 5 } = this.pointAt(controller);
      this.hovered ??= button ?? null;
      line.scale.z = distance;
      if (this.drag?.controller !== controller) continue;
      const point = this.floorPoint();
      if (!point) continue;
      const { position } = this.drag.piece.object;
      this.drag.offset ??= position.clone().sub(point).setY(0);
      position.copy(point).add(this.drag.offset);
    }

    const stick = [...this.session.inputSources]
      .map((source) => source.gamepad?.axes[2] ?? 0)
      .find((x) => Math.abs(x) > 0.5);
    this.turning = !!stick && !!this.selected;
    if (this.turning) this.turn(-stick * TURN_SPEED * seconds);
  }

  updatePanel() {
    const { position, forward } = this.head();
    const notice = this.lost.length > 0 || (this.ready && !this.pieces.length);
    const show = this.editable || notice;
    // Stays put while in use, and comes along when the person walks away.
    if (show && (!this.panel.visible || this.panel.position.distanceTo(position) > 2)) {
      const side = new Vector3().crossVectors(forward, UP);
      this.panel.position.copy(position).addScaledVector(forward, 0.8).addScaledVector(side, -0.35);
      this.panel.position.y -= 0.15;
      this.panel.lookAt(position);
    }
    this.panel.visible = show;
    const lost = this.lost.length ? `${this.lost.length} saved pieces not found here` : '';
    this.panel.draw(
      this.editable
        ? [this.message, `Pieces: ${this.pieces.length}   Anchors: ${this.anchors.size} of 8`, lost, 'Hold trigger: move   Stick: rotate']
        : ['Home Staging', lost || 'No furniture is set up yet.'],
      this.hovered,
    );
  }

  state() {
    return {
      ready: this.ready,
      message: this.message,
      missing: this.lost.length,
      anchors: this.anchors.size,
      pieces: this.pieces.map(({ furniture, object, anchor, dirty, saving }) => ({
        furniture,
        position: object.position.toArray(),
        yaw: new Euler().setFromQuaternion(object.quaternion, 'YXZ').y,
        saved: !!anchor && !dirty && !saving,
      })),
    };
  }

  end() {
    this.listeners?.abort();
  }
}

async function start(editable) {
  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['local-floor', 'anchors'],
    optionalFeatures: ['unbounded', 'hand-tracking'],
  });
  renderer.xr.setReferenceSpaceType('local-floor');
  await renderer.xr.setSession(session);
  const floorSpace = renderer.xr.getReferenceSpace();
  // Quest hides its boundary for unbounded sessions, which lets people walk between rooms.
  const space = await session.requestReferenceSpace('unbounded').catch(() => floorSpace);
  renderer.xr.setReferenceSpace(space);

  const staging = new Staging(session, space, floorSpace, editable);
  // Read by the tests, and handy when inspecting the page from a computer.
  window.staging = {
    frame: 0,
    state: () => staging.state(),
    buttonPosition: (id) => staging.panel.buttonPosition(id).toArray(),
  };
  renderer.setAnimationLoop((time, frame) => {
    if (!frame) return;
    staging.update(time, frame);
    renderer.render(staging.scene, staging.camera);
    window.staging.frame += 1;
  });
  session.addEventListener('end', () => {
    renderer.setAnimationLoop(null);
    staging.end();
    refresh();
  });
}

function refresh() {
  const count = savedLayout().length;
  document.querySelector('#tour').disabled = !count;
  document.querySelector('#setup').disabled = false;
  status.textContent = count ? `${count} pieces saved on this headset.` : 'No furniture saved yet. Start with setup.';
}

for (const [id, editable] of [['tour', false], ['setup', true]]) {
  document.querySelector(`#${id}`).addEventListener('click', () =>
    start(editable).catch((error) => {
      console.warn(error);
      status.textContent = `Could not start: ${error.message}`;
    }),
  );
}

if (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) refresh();
else status.textContent = 'Open this page in the browser on a Meta Quest headset.';
