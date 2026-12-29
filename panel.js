import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';
import { center } from './plan.js';

const WIDTH = 768;
const HEIGHT = 900;
const METRES = 0.62;
const PAD = 28;
const HEADER = 168;
const MAP = { x: PAD, y: HEADER, width: WIDTH - 2 * PAD, height: 250 };
const BUTTON = { width: (WIDTH - 2 * PAD - 16) / 2, height: 66 };

/** A floating panel: a title, up to three lines, an optional floor plan and two columns of buttons. */
export class Panel extends Mesh {
  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    super(
      new PlaneGeometry(METRES, (METRES * HEIGHT) / WIDTH),
      // Drawn last and over everything, so that furniture and walls never cover the controls.
      new MeshBasicMaterial({ map: texture, transparent: true, depthTest: false }),
    );
    this.renderOrder = 10;
    this.context = canvas.getContext('2d');
    this.buttons = [];
    this.shown = '';
  }

  /** map is { rooms, doors, pieces, person, currentRoom, marks } in floor plan coordinates. */
  draw({ title, lines = [], buttons = [], map = null, hovered = null }) {
    const key = JSON.stringify([title, lines, buttons, map, hovered]);
    if (key === this.shown) return;
    this.shown = key;
    const top = HEADER + (map ? MAP.height + 16 : 0);
    this.buttons = buttons.map(({ id, label }, i) => ({
      id,
      label,
      x: PAD + (i % 2) * (BUTTON.width + 16),
      y: top + Math.floor(i / 2) * (BUTTON.height + 10),
    }));
    this.bottom = top + Math.ceil(buttons.length / 2) * (BUTTON.height + 10) + 10;

    const c = this.context;
    c.clearRect(0, 0, WIDTH, HEIGHT);
    this.fill('rgba(32, 36, 40, 0.94)', 0, 0, WIDTH, this.bottom, 28);
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    [title, ...lines].forEach((line, i) => {
      c.fillStyle = i ? '#dfe3e6' : '#fff';
      c.font = i ? '26px system-ui, sans-serif' : 'bold 34px system-ui, sans-serif';
      c.fillText(line, PAD, 38 + i * 37, WIDTH - 2 * PAD);
    });
    if (map) this.drawMap(map);
    for (const { id, label, x, y } of this.buttons) {
      this.fill(id === hovered ? '#5fa08d' : '#2f5d50', x, y, BUTTON.width, BUTTON.height, 14);
      c.fillStyle = '#fff';
      c.font = '600 27px system-ui, sans-serif';
      c.fillText(label, x + 20, y + BUTTON.height / 2, BUTTON.width - 40);
    }
    this.material.map.needsUpdate = true;
  }

  fill(color, x, y, width, height, radius) {
    this.context.fillStyle = color;
    this.context.beginPath();
    this.context.roundRect(x, y, width, height, radius);
    this.context.fill();
  }

  drawMap({ rooms, doors, pieces, person, currentRoom, marks }) {
    const c = this.context;
    this.fill('#15181b', MAP.x, MAP.y, MAP.width, MAP.height, 14);
    const points = [...rooms.flatMap((room) => room.corners), ...marks, ...(person ? [person] : [])];
    if (!points.length) return;
    const [xs, zs] = [points.map((p) => p.x), points.map((p) => p.z)];
    const [left, right, back, front] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const scale = Math.min((MAP.width - 60) / Math.max(right - left, 2), (MAP.height - 50) / Math.max(front - back, 2));
    const at = (p) => [
      MAP.x + MAP.width / 2 + (p.x - (left + right) / 2) * scale,
      MAP.y + MAP.height / 2 + (p.z - (back + front) / 2) * scale,
    ];
    const line = (list, color, width, close) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      list.forEach((p) => c.lineTo(...at(p)));
      if (close) c.closePath();
      c.stroke();
    };
    const dot = (p, color, radius) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(...at(p), radius, 0, Math.PI * 2);
      c.fill();
    };
    for (const room of rooms) {
      line(room.corners, '#aeb6bb', 3, true);
      if (room.id === currentRoom) {
        c.fillStyle = 'rgba(95, 160, 141, 0.45)';
        c.fill();
      }
    }
    doors.forEach((door) => line([door.a, door.b], '#e8b04b', 6, false));
    pieces.forEach((piece) => dot(piece, '#86a59c', 4));
    c.textAlign = 'center';
    c.fillStyle = '#fff';
    c.font = '20px system-ui, sans-serif';
    rooms.forEach((room) => {
      const xs = room.corners.map((corner) => corner.x);
      const width = (Math.max(...xs) - Math.min(...xs)) * scale - 10;
      c.fillText(room.name, ...at(center(room.corners)), Math.max(width, 30));
    });
    c.textAlign = 'left';
    if (marks.length > 1) line(marks, '#e8b04b', 6, false);
    marks.forEach((mark) => dot(mark, '#e8b04b', 8));
    if (person) dot(person, '#ff6b5e', 8);
  }

  covers(uv) {
    return (1 - uv.y) * HEIGHT <= this.bottom;
  }

  buttonAt(uv) {
    const x = uv.x * WIDTH;
    const y = (1 - uv.y) * HEIGHT;
    const inside = (b) => x >= b.x && x <= b.x + BUTTON.width && y >= b.y && y <= b.y + BUTTON.height;
    return this.buttons.find(inside)?.id ?? null;
  }

  buttonPosition(id) {
    const { x, y } = this.buttons.find((button) => button.id === id);
    const scale = METRES / WIDTH;
    this.updateMatrixWorld();
    return this.localToWorld(
      new Vector3((x + BUTTON.width / 2 - WIDTH / 2) * scale, (HEIGHT / 2 - y - BUTTON.height / 2) * scale, 0),
    );
  }
}
