import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';

const WIDTH = 512;
const HEIGHT = 640;
const METRES = 0.5;
const ROW = { x: 24, width: WIDTH - 48, height: 72 };
const rowY = (i) => 208 + i * 84;

/** A floating panel with a status message and, in setup, a column of buttons. */
export class Panel extends Mesh {
  constructor(buttons) {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    super(
      new PlaneGeometry(METRES, (METRES * HEIGHT) / WIDTH),
      new MeshBasicMaterial({ map: texture, transparent: true }),
    );
    this.buttons = buttons;
    this.context = canvas.getContext('2d');
    this.shown = '';
  }

  draw(lines, hovered) {
    const key = JSON.stringify([lines, hovered]);
    if (key === this.shown) return;
    this.shown = key;
    const c = this.context;
    c.clearRect(0, 0, WIDTH, HEIGHT);
    c.fillStyle = 'rgba(32, 36, 40, 0.94)';
    c.beginPath();
    c.roundRect(0, 0, WIDTH, this.buttons.length ? HEIGHT : 200, 28);
    c.fill();
    c.textBaseline = 'middle';
    c.fillStyle = '#fff';
    lines.forEach((line, i) => {
      c.font = `${i ? '' : 'bold '}26px system-ui, sans-serif`;
      c.fillText(line, ROW.x, 40 + i * 40, ROW.width);
    });
    this.buttons.forEach(({ id, label }, i) => {
      c.fillStyle = id === hovered ? '#5fa08d' : '#2f5d50';
      c.beginPath();
      c.roundRect(ROW.x, rowY(i), ROW.width, ROW.height, 16);
      c.fill();
      c.fillStyle = '#fff';
      c.font = '600 28px system-ui, sans-serif';
      c.fillText(label, ROW.x + 24, rowY(i) + ROW.height / 2);
    });
    this.material.map.needsUpdate = true;
  }

  buttonAt(uv) {
    const x = uv.x * WIDTH;
    const y = (1 - uv.y) * HEIGHT;
    if (x < ROW.x || x > ROW.x + ROW.width) return null;
    return this.buttons.find((_, i) => y >= rowY(i) && y <= rowY(i) + ROW.height)?.id ?? null;
  }

  buttonPosition(id) {
    const y = rowY(this.buttons.findIndex((b) => b.id === id)) + ROW.height / 2;
    const scale = METRES / WIDTH;
    return this.localToWorld(new Vector3(0, (HEIGHT / 2 - y) * scale, 0));
  }
}
