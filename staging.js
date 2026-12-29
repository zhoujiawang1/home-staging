import {
  BoxHelper,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  Vector3,
} from 'three';
import { AnchorTracker } from './anchors.js';
import { CATALOG, createFurniture } from './furniture.js';
import { roomName } from './houses.js';
import { Panel } from './panel.js';
import { alignment, apply, area, center, compose, contains, invert, longestWall, pointOnFloor, roomAt, showsPiece, wallSegments } from './plan.js';

const ROOM_TYPES = ['Living room', 'Bedroom', 'Kitchen', 'Dining room', 'Bathroom', 'Office', 'Hallway', 'Other'];
const TURN_SPEED = Math.PI / 2;
const WALL_HEIGHT = 2.7;
/** Hidden walls sit slightly behind the real ones, so small drift does not cut into furniture. */
const WALL_OFFSET = 0.05;
/** How long to wait for the headset to recognise the place before offering to line up by hand. */
const SEARCH_MS = 6000;
const UP = new Vector3(0, 1, 0);
const button = (id, label) => ({ id, label });

/** One visit to the headset view, from entering it to leaving it. */
export class Staging {
  scene = new Scene();
  camera = new PerspectiveCamera();
  raycaster = new Raycaster();
  objects = new Map();
  headMatrix = new Matrix4();
  page = 'home';
  message = '';
  /** Corners or door sides being marked, on the floor plan, or in the real world when lining up. */
  marks = [];
  selected = null;
  drag = null;
  hovered = null;
  room = null;
  roomSince = 0;
  outlineUntil = 0;
  scanWanted = false;
  scanStarted = false;
  /** Where the plan lies when no anchor says so: a new house, or one just lined up by hand. */
  manual = null;
  floorY = 0;
  time = 0;

  /** house is null to find out which saved house the person is standing in. */
  constructor({ renderer, session, space, floorSpace, houses, house, editable }) {
    Object.assign(this, { renderer, session, space, floorSpace, houses, house, editable });
    this.tracker = new AnchorTracker(session, space, houses);
    this.tracker.restore(house ? [house] : houses.list());

    const sun = new DirectionalLight(0xffffff, 1.8);
    sun.position.set(1, 3, 2);
    this.panel = new Panel();
    this.panel.visible = false;
    this.outline = new BoxHelper(this.panel, new Color(0x5fa08d));
    this.shell = new Group();
    this.markers = new Group();
    this.scene.add(new HemisphereLight(0xffffff, 0xb9aa97, 1.8), sun, this.shell, this.markers, this.outline, this.panel);
    this.listeners = new AbortController();
    this.pointers = [0, 1].map((i) => this.createPointer(i));
    if (house) this.open(this.houses.get(house.id));
  }

  open(house) {
    this.house = house;
    house.visited = Date.now();
    this.houses.save(house);
    this.rebuildShell();
  }

  save(message) {
    this.houses.save(this.house);
    this.message = message;
  }

  createPointer(index) {
    const controller = this.renderer.xr.getController(index);
    controller.clear();
    const line = new Line(
      new BufferGeometry().setFromPoints([new Vector3(), new Vector3(0, 0, -1)]),
      new LineBasicMaterial({ color: 0xffffff }),
    );
    controller.add(line);
    this.scene.add(controller);
    const on = (type, handler) => {
      controller.addEventListener(type, handler);
      this.listeners.signal.addEventListener('abort', () => controller.removeEventListener(type, handler));
    };
    on('selectstart', () => this.press(controller));
    on('selectend', () => this.release(controller));
    return { controller, line };
  }

  end() {
    this.listeners.abort();
  }

  // Positions

  head() {
    const position = new Vector3().setFromMatrixPosition(this.headMatrix);
    const forward = new Vector3(0, 0, -1).transformDirection(this.headMatrix).setY(0).normalize();
    return { position, forward };
  }

  frameAt(planPoint) {
    return this.tracker.frameAt(this.house.id, planPoint) ?? (this.manual && { y: this.floorY, ...this.manual });
  }

  /** The plan's pose around the person, and where they are on the plan. */
  whereAmI() {
    if (!this.house) return null;
    const { position } = this.head();
    let frame = this.frameAt({ x: 0, z: 0 });
    if (!frame) return null;
    // The anchor closest to the person depends on where they are, so look again from there.
    frame = this.frameAt(apply(invert(frame), position));
    return { frame, person: apply(invert(frame), position) };
  }

  // Pointing

  pointAt(controller) {
    controller.updateWorldMatrix(true, false);
    this.raycaster.setFromXRController(controller);
    const [onPanel] = this.panel.visible ? this.raycaster.intersectObject(this.panel) : [];
    if (onPanel && this.panel.covers(onPanel.uv)) {
      return { panel: true, button: this.panel.buttonAt(onPanel.uv), distance: onPanel.distance };
    }
    const [hit] = this.raycaster.intersectObjects([...this.objects.values()].filter((object) => object.visible));
    if (!hit) return {};
    const id = [...this.objects].find(([, object]) => object === hit.object.parent)[0];
    return { piece: this.house.pieces.find((piece) => piece.id === id), distance: hit.distance };
  }

  floorPoint() {
    const { origin, direction } = this.raycaster.ray;
    return pointOnFloor(origin, direction, this.where?.frame.y ?? this.floorY);
  }

  press(controller) {
    if (this.drag) return;
    const target = this.pointAt(controller);
    if (target.panel) {
      if (target.button) this.clicked(target.button);
      return;
    }
    if (['map', 'door', 'align'].includes(this.page)) {
      const point = this.floorPoint();
      if (point) this.mark(point);
      else this.message = 'Point at the floor, a little closer to you.';
    } else if (this.editable && target.piece) {
      this.selected = target.piece;
      this.page = 'furnish';
      this.drag = { controller, piece: target.piece, offset: null };
    }
  }

  release(controller) {
    if (this.drag?.controller !== controller) return;
    const { piece, offset } = this.drag;
    this.drag = null;
    if (offset) this.save(`${CATALOG[piece.furniture].label} saved.`);
  }

  mark(real) {
    if (this.page === 'align') return this.markAlignment(real);
    if (!this.where) return;
    this.marks.push(apply(invert(this.where.frame), real));
    if (this.page === 'map') this.message = `${this.marks.length} corners marked.`;
    else if (this.marks.length === 2) {
      const [a, b] = this.marks;
      this.marks = [];
      this.house.doors.push({ a, b });
      this.save('Doorway saved. Mark another, or choose Done.');
      this.rebuildShell();
    }
  }

  // Lining up by hand

  /** The wall to line up with, left corner first as seen from inside the room. */
  alignmentWall() {
    const { corners } = this.house.rooms[this.alignRoom];
    const [a, b] = longestWall(corners);
    const middle = center(corners);
    const facing = { x: (a.x + b.x) / 2 - middle.x, z: (a.z + b.z) / 2 - middle.z };
    const leftToRight = (b.x - a.x) * -facing.z + (b.z - a.z) * facing.x > 0;
    return leftToRight ? [a, b] : [b, a];
  }

  startAlignment() {
    if (!this.house.rooms.length) return void (this.message = 'Map a room first.');
    this.page = 'align';
    this.marks = [];
    this.alignRoom = Math.max(0, this.house.rooms.indexOf(this.room));
    this.message = '';
  }

  markAlignment(real) {
    this.marks.push(real);
    if (this.marks.length < 2) return;
    const found = alignment(this.alignmentWall(), this.marks);
    this.marks = [];
    if (!found) return void (this.message = 'That wall has a different length. Try again.');
    this.tracker.release(this.house);
    this.manual = found;
    this.page = 'home';
    this.message = 'Lined up. Check that the lines follow the walls.';
    this.outlineUntil = this.time + 10000;
  }

  // Panel buttons

  clicked(id) {
    const [action, value] = id.split(':');
    const actions = {
      go: () => this.go(value),
      undo: () => this.marks.pop(),
      scan: () => (this.scanWanted = true),
      finish: () => this.finishRoom(),
      type: () => this.addRoom(value),
      undoDoor: () => this.undoDoor(),
      deleteRoom: () => this.deleteRoom(),
      roomOnly: () => {
        this.house.roomOnly = !this.house.roomOnly;
        this.save(this.house.roomOnly ? 'Showing only the room you are in.' : 'Showing other rooms through doorways.');
      },
      align: () => this.startAlignment(),
      nextRoom: () => {
        this.alignRoom = (this.alignRoom + 1) % this.house.rooms.length;
        this.marks = [];
      },
      add: () => this.add(value),
      rotate: () => this.turn(Math.PI / 12, true),
      remove: () => this.remove(),
    };
    actions[action]();
  }

  go(page) {
    this.page = page;
    this.marks = [];
    this.message = '';
  }

  finishRoom() {
    if (this.marks.length < 3 || area(this.marks) < 0.5) return void (this.message = 'Mark every corner of the room first.');
    this.page = 'type';
    this.message = `${area(this.marks).toFixed(1)} m\u00b2`;
  }

  addRoom(type) {
    const { rooms } = this.house;
    const name = roomName(rooms, type);
    rooms.push({ id: crypto.randomUUID(), name, type, corners: this.marks });
    this.go('home');
    this.save(`${name} saved. Mark its doorways next.`);
    this.rebuildShell();
  }

  undoDoor() {
    if (this.marks.length) return void this.marks.pop();
    if (!this.house.doors.pop()) return;
    this.save('Last doorway removed.');
    this.rebuildShell();
  }

  deleteRoom() {
    const { name } = this.room;
    this.house.rooms = this.house.rooms.filter((room) => room !== this.room);
    this.go('home');
    this.save(`${name} deleted. Its furniture was kept.`);
    this.rebuildShell();
  }

  /** Takes the room's corners from the Quest's own room scan. */
  scan(frame) {
    this.scanWanted = false;
    const { position } = this.head();
    for (const plane of frame.detectedPlanes ?? []) {
      if (plane.semanticLabel !== 'floor') continue;
      const pose = frame.getPose(plane.planeSpace, this.space);
      if (!pose) continue;
      const m = pose.transform.matrix;
      const corners = plane.polygon.map(({ x, z }) => ({ x: m[0] * x + m[8] * z + m[12], z: m[2] * x + m[10] * z + m[14] }));
      const [first, last] = [corners[0], corners.at(-1)];
      if (Math.hypot(first.x - last.x, first.z - last.z) < 0.01) corners.pop();
      if (!contains(corners, position)) continue;
      const toPlan = invert(this.where.frame);
      this.marks = corners.map((corner) => apply(toPlan, corner));
      this.message = 'Using the room scan. Check the lines, then Finish.';
      return;
    }
    if (this.session.initiateRoomCapture && !this.scanStarted) {
      this.scanStarted = true;
      this.message = 'Scan the room, then choose Use room scan again.';
      this.session.initiateRoomCapture().catch((error) => {
        console.warn(error);
        this.message = 'The scan did not start. Mark the corners by hand.';
      });
    } else this.message = 'No scan of this room found. Mark the corners by hand.';
  }

  add(furniture) {
    if (!this.where) return;
    const { frame } = this.where;
    const { position, forward } = this.head();
    const spot = position.clone().addScaledVector(forward, 1.8);
    const yaw = Math.atan2(-forward.x, -forward.z) - frame.yaw;
    this.selected = { id: crypto.randomUUID(), furniture, ...apply(invert(frame), spot), yaw };
    this.house.pieces.push(this.selected);
    this.save(`${CATALOG[furniture].label} added.`);
  }

  turn(angle, save) {
    if (!this.selected) return void (this.message = 'Point at a piece and pull the trigger first.');
    this.selected.yaw += angle;
    if (save) this.save(`${CATALOG[this.selected.furniture].label} saved.`);
  }

  remove() {
    if (!this.selected) return void (this.message = 'Point at a piece and pull the trigger first.');
    this.house.pieces = this.house.pieces.filter((piece) => piece !== this.selected);
    this.save(`${CATALOG[this.selected.furniture].label} removed.`);
    this.selected = null;
  }

  // Every frame

  update(time, frame) {
    // The renderer's own camera is a frame behind, and at the origin when the session starts.
    const viewer = frame.getViewerPose(this.space);
    if (!viewer) return;
    this.headMatrix.fromArray(viewer.transform.matrix);
    const seconds = Math.min((time - this.time) / 1000, 0.1);
    this.startedAt ??= time;
    this.time = time;
    const floor = frame.getPose(this.floorSpace, this.space);
    if (floor) this.floorY = floor.transform.position.y;
    this.tracker.update(frame);

    if (!this.house) {
      const found = this.tracker.houseNear(this.head().position);
      if (found) this.open(this.houses.get(found));
    }
    if (this.house && !this.house.rooms.length && !this.manual && !this.house.anchors.length) {
      const { x, z } = this.head().position;
      this.manual = { x, z, yaw: 0 };
    }

    this.where = this.whereAmI();
    if (this.where) this.recogniseRoom(frame);
    if (this.scanWanted && this.where) this.scan(frame);
    this.updatePointers();
    this.updateStick(seconds);
    this.placePieces();
    this.placeShell();
    this.updateMarkers();
    this.updatePanel();
  }

  recogniseRoom(frame) {
    const { person, frame: planFrame } = this.where;
    // Doorways are in no room, so keep the last one until another is entered.
    const room = roomAt(this.house.rooms, person);
    if (room && room !== this.room) {
      this.room = room;
      this.roomSince = this.time;
    }
    if (!this.house.rooms.includes(this.room)) this.room = null;
    const inRoom = (r, point) => contains(r.corners, point);
    if (!room || this.page === 'align' || !this.tracker.wanted(this.house, room, inRoom, person)) return;
    if (this.time < (this.anchorRetryAt ?? 0)) return;
    this.tracker
      .add(frame, this.house, person, planFrame)
      .then((donor) => {
        if (donor) this.message = `${donor.name} will need lining up next time.`;
        if (donor === null) return;
        this.anchorRetryAt = donor === undefined ? this.time + 5000 : 0;
      })
      .catch((error) => {
        console.warn('Anchor not saved', error);
        this.anchorRetryAt = this.time + 10000;
        this.message = 'This room\'s position could not be saved.';
      });
  }

  updatePointers() {
    this.hovered = null;
    this.aim = null;
    for (const { controller, line } of this.pointers) {
      const { button: hovered, distance } = this.pointAt(controller);
      this.hovered ??= hovered ?? null;
      const point = distance ? null : this.floorPoint();
      if (point && controller.visible) this.aim ??= point;
      line.visible = this.panel.visible && this.panel.buttons.length > 0;
      line.scale.z = distance ?? (point ? controller.position.distanceTo(new Vector3(point.x, this.floorY, point.z)) : 4);
      if (this.drag?.controller !== controller) continue;
      const target = this.floorPoint();
      if (!target) continue;
      const { piece } = this.drag;
      const planFrame = this.frameAt(piece);
      const real = apply(planFrame, piece);
      this.drag.offset ??= { x: real.x - target.x, z: real.z - target.z };
      const moved = { x: target.x + this.drag.offset.x, z: target.z + this.drag.offset.z };
      Object.assign(piece, apply(invert(planFrame), moved));
    }
  }

  updateStick(seconds) {
    const stick = [...this.session.inputSources]
      .map((source) => source.gamepad?.axes[2] ?? 0)
      .find((x) => Math.abs(x) > 0.5);
    const turning = this.editable && !!stick && !!this.selected;
    if (turning) this.turn(-stick * TURN_SPEED * seconds, false);
    else if (this.turning) this.save(`${CATALOG[this.selected.furniture].label} saved.`);
    this.turning = turning;
  }

  placePieces() {
    const pieces = this.house?.pieces ?? [];
    for (const [id, object] of this.objects) {
      if (pieces.some((piece) => piece.id === id)) continue;
      this.scene.remove(object);
      this.objects.delete(id);
    }
    for (const piece of pieces) {
      let object = this.objects.get(piece.id);
      if (!object) {
        object = createFurniture(piece.furniture);
        this.objects.set(piece.id, object);
        this.scene.add(object);
      }
      const planFrame = this.frameAt(piece);
      // A piece stays in view while it is carried to another room.
      object.visible = !!planFrame && (piece === this.drag?.piece || showsPiece(this.house, this.room, piece));
      if (!planFrame) continue;
      const real = compose(planFrame, piece);
      object.position.set(real.x, planFrame.y, real.z);
      object.rotation.y = real.yaw;
    }
    const object = this.editable && this.objects.get(this.selected?.id);
    this.outline.visible = !!object?.visible;
    if (this.outline.visible) this.outline.setFromObject(object);
  }

  /** Invisible walls that hide furniture in other rooms, and lines on the floor for checking the map. */
  rebuildShell() {
    this.shell.traverse((child) => child.geometry?.dispose());
    this.shell.clear();
    const hidden = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
    const lines = [];
    for (const { corners } of this.house.rooms) {
      for (const { a, b } of wallSegments(corners, this.house.doors)) {
        lines.push(new Vector3(a.x, 0.01, a.z), new Vector3(b.x, 0.01, b.z));
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        let normal = { x: -(b.z - a.z) / length, z: (b.x - a.x) / length };
        if (contains(corners, { x: middle.x + normal.x * 0.02, z: middle.z + normal.z * 0.02 })) {
          normal = { x: -normal.x, z: -normal.z };
        }
        const wall = new Mesh(new PlaneGeometry(length, WALL_HEIGHT), hidden);
        wall.position.set(middle.x + normal.x * WALL_OFFSET, WALL_HEIGHT / 2, middle.z + normal.z * WALL_OFFSET);
        wall.rotation.y = Math.atan2(normal.x, normal.z);
        wall.renderOrder = -1;
        this.shell.add(wall);
      }
    }
    this.floorLines = new LineSegments(new BufferGeometry().setFromPoints(lines), new LineBasicMaterial({ color: 0xe8b04b }));
    this.shell.add(this.floorLines);
  }

  placeShell() {
    this.shell.visible = !!this.where;
    if (!this.where) return;
    const { frame } = this.where;
    this.shell.position.set(frame.x, frame.y, frame.z);
    this.shell.rotation.y = frame.yaw;
    this.floorLines.visible = this.editable || this.time < this.outlineUntil;
  }

  /** Rings on the floor at marked points and where the pointer is aimed. */
  updateMarkers() {
    const marking = ['map', 'door', 'align'].includes(this.page);
    const placed = this.page === 'align' ? this.marks : this.where ? this.marks.map((m) => apply(this.where.frame, m)) : [];
    const points = marking || this.page === 'type' ? [...placed, ...(marking && this.aim ? [this.aim] : [])] : [];
    while (this.markers.children.length < points.length) {
      const ring = new Mesh(new RingGeometry(0.03, 0.05, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xe8b04b }));
      this.markers.add(ring);
    }
    this.markers.children.forEach((ring, i) => {
      ring.visible = i < points.length;
      if (ring.visible) ring.position.set(points[i].x, (this.where?.frame.y ?? this.floorY) + 0.012, points[i].z);
    });
  }

  updatePanel() {
    const content = this.content();
    const { position, forward } = this.head();
    // Stays put while in use, and comes along when the person walks away.
    if (content && (!this.panel.visible || this.panel.position.distanceTo(position) > 2)) {
      const side = new Vector3().crossVectors(forward, UP);
      this.panel.position.copy(position).addScaledVector(forward, 0.85).addScaledVector(side, -0.4);
      this.panel.position.y -= 0.15;
      this.panel.lookAt(position);
    }
    this.panel.visible = !!content;
    if (content) this.panel.draw({ ...content, hovered: this.hovered });
  }

  content() {
    if (!this.house) return { title: 'Looking for a mapped house...', lines: ['Walk slowly through a room you have mapped.'] };
    const { rooms, doors, pieces, anchors, name } = this.house;
    const map = (marks) => ({
      rooms,
      doors,
      pieces: pieces.map(({ x, z }) => ({ x, z })),
      person: this.where && { x: Number(this.where.person.x.toFixed(1)), z: Number(this.where.person.z.toFixed(1)) },
      currentRoom: this.room?.id,
      marks,
    });
    const back = button('go:home', 'Back');

    if (this.page === 'align') {
      return {
        title: `Line up: ${this.house.rooms[this.alignRoom].name}`,
        lines: ['Go to this room and face the marked wall.', `Mark its ${this.marks.length ? 'RIGHT' : 'LEFT'} corner on the floor.`, this.message],
        map: { ...map(this.alignmentWall()), person: null, currentRoom: rooms[this.alignRoom].id },
        buttons: [button('nextRoom', 'Use another room'), back],
      };
    }
    if (!this.where) {
      const waited = this.time - this.startedAt > SEARCH_MS || !anchors.length;
      return {
        title: name,
        lines: waited
          ? ['The headset does not recognise this place yet.', 'Walk through a mapped room, or line up by hand.']
          : ['Looking around...'],
        buttons: waited ? [button('align', 'Line up by hand')] : [],
      };
    }
    if (!this.editable) {
      if (this.message && this.time < this.outlineUntil) return { title: name, lines: [this.message], buttons: [button('align', 'Line up again')] };
      return this.room && this.time - this.roomSince < 3000 ? { title: this.room.name, lines: [name] } : null;
    }
    const here = this.room ? `You are in: ${this.room.name}` : 'You are not in a mapped room.';
    return {
      home: () => ({
        title: name,
        lines: [here, this.message],
        map: map([]),
        buttons: [
          button('go:map', 'Map a room'),
          button('go:door', 'Mark doorways'),
          button('go:furnish', 'Furniture'),
          button('align', 'Line up by hand'),
          button('roomOnly', this.house.roomOnly ? 'Showing: this room' : 'Showing: all rooms'),
          ...(this.room ? [button('go:delete', `Delete ${this.room.name}`)] : []),
        ],
      }),
      map: () => ({
        title: 'Map a room',
        lines: ['Go round the room and mark each corner in order:', 'point at the floor and pull the trigger.', this.message],
        map: map(this.marks),
        buttons: [button('finish', 'Finish room'), button('undo', 'Undo corner'), button('scan', 'Use room scan'), back],
      }),
      type: () => ({
        title: 'What kind of room is it?',
        lines: [this.message],
        buttons: [...ROOM_TYPES.map((type) => button(`type:${type}`, type)), button('go:home', 'Discard')],
      }),
      door: () => ({
        title: 'Mark doorways',
        lines: ['Mark the floor at one side of the opening,', 'then at the other side.', this.message],
        map: map(this.marks),
        buttons: [button('go:home', 'Done'), button('undoDoor', 'Undo')],
      }),
      delete: () => ({
        title: `Delete ${this.room?.name}?`,
        lines: ['Its furniture is kept.'],
        buttons: [button('deleteRoom', 'Delete room'), back],
      }),
      furnish: () => ({
        title: 'Furniture',
        lines: [here, 'Hold trigger: move   Stick: rotate', this.message],
        buttons: [
          ...Object.entries(CATALOG).map(([id, { label }]) => button(`add:${id}`, label)),
          button('rotate', 'Rotate'),
          button('remove', 'Remove'),
          back,
        ],
      }),
    }[this.page]();
  }

  /** A snapshot for the tests and for inspecting the page from a computer. */
  state() {
    return {
      house: this.house?.name ?? null,
      page: this.page,
      message: this.message,
      located: !!this.where,
      room: this.room?.name ?? null,
      anchors: this.house?.anchors.length ?? 0,
      savingAnchor: this.tracker.busy,
      panel: this.panel.visible ? this.panel.position.toArray() : null,
      pointers: this.pointers.some(({ line }) => line.visible),
      buttons: this.panel.visible ? this.panel.buttons.map(({ id }) => id) : [],
      marks: this.marks.length,
      pieces: (this.house?.pieces ?? []).map((piece) => {
        const object = this.objects.get(piece.id);
        return { furniture: piece.furniture, position: object?.position.toArray(), yaw: object?.rotation.y, visible: !!object?.visible };
      }),
    };
  }
}
