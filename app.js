import { WebGLRenderer } from 'three';
import { Houses } from './houses.js';
import { Staging } from './staging.js';

const $ = (selector) => document.querySelector(selector);
const houses = new Houses(localStorage);
const renderer = new WebGLRenderer({ antialias: true, alpha: true });
renderer.xr.enabled = true;
let supported = false;

async function start(options) {
  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['local-floor', 'anchors'],
    optionalFeatures: ['unbounded', 'hand-tracking', 'plane-detection'],
  });
  renderer.xr.setReferenceSpaceType('local-floor');
  await renderer.xr.setSession(session);
  const floorSpace = renderer.xr.getReferenceSpace();
  // Quest hides its boundary for unbounded sessions, which lets people walk between rooms.
  const space = await session.requestReferenceSpace('unbounded').catch(() => floorSpace);
  renderer.xr.setReferenceSpace(space);

  const staging = new Staging({ renderer, session, space, floorSpace, houses, ...options });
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

const say = (text) => ($('#status').textContent = text);
const launch = (options) =>
  start(options).catch((error) => {
    console.warn(error);
    say(`Could not start: ${error.message}`);
  });

function download(house) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([houses.export(house.id)], { type: 'application/json' }));
  link.download = `${house.name.replace(/[^\w-]+/g, '-')}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function card(house) {
  const element = $('#house').content.firstElementChild.cloneNode(true);
  const on = (action, handler) => element.querySelector(`[data-action=${action}]`).addEventListener('click', handler);
  const name = element.querySelector('input[type=text]');
  name.value = house.name;
  name.addEventListener('change', () => {
    houses.save({ ...houses.get(house.id), name: name.value.trim() || house.name });
    refresh();
  });
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  element.querySelector('p').textContent = [
    count(house.rooms.length, 'room'),
    count(house.pieces.length, 'piece'),
    ...(house.rooms.length && !house.anchors.length ? ['needs lining up'] : []),
  ].join(', ');
  const roomOnly = element.querySelector('input[type=checkbox]');
  roomOnly.checked = !!house.roomOnly;
  roomOnly.addEventListener('change', () => houses.save({ ...houses.get(house.id), roomOnly: roomOnly.checked }));
  on('tour', () => launch({ house, editable: false }));
  on('setup', () => launch({ house, editable: true }));
  on('export', () => download(house));
  on('delete', () => {
    if (!confirm(`Delete ${house.name} and its furniture?`)) return;
    houses.remove(house.id);
    refresh();
  });
  element.querySelector('[data-action=tour]').disabled = !supported || !house.rooms.length;
  element.querySelector('[data-action=setup]').disabled = !supported;
  return element;
}

function refresh() {
  const list = houses.list().sort((a, b) => b.visited - a.visited);
  $('#houses').replaceChildren(...list.map(card));
  $('#here').hidden = !list.some((house) => house.anchors.length);
  $('#here').disabled = !supported;
  if (!supported) say('Open this page in the browser on a Meta Quest headset to view houses.');
  else say(list.length ? '' : 'Add your first house to begin.');
}

$('#here').addEventListener('click', () => launch({ house: null, editable: false }));
$('#new').addEventListener('submit', (event) => {
  event.preventDefault();
  houses.create(event.target.elements.name.value.trim());
  event.target.reset();
  refresh();
});
$('#import').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  try {
    const house = houses.import(await file.text());
    refresh();
    say(`${house.name} imported.`);
  } catch (error) {
    say(error.message);
  }
});

supported = (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false;
refresh();
