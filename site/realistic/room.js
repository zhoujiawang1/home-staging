import {
  AgXToneMapping,
  EquirectangularReflectionMapping,
  LinearFilter,
  PerspectiveCamera,
  Scene,
  ShaderChunk,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { HDRLoader } from './vendor/HDRLoader.js';

// The baked light already holds everything that bounces around the room, so the panorama is only for reflections.
ShaderChunk.lights_fragment_maps = ShaderChunk.lights_fragment_maps.replace(/\w*rradiance \+= getIBLIrradiance\([^;]*;/, '');

const status = document.querySelector('#status');
const enter = document.querySelector('#enter');
const renderer = new WebGLRenderer({ antialias: true });
renderer.toneMapping = AgXToneMapping;
renderer.toneMappingExposure = 1.55;
renderer.xr.enabled = true;
renderer.xr.setFramebufferScaleFactor(1.2);
renderer.xr.setFoveation(0.5);
document.body.prepend(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(57.2, 1, 0.05, 60);
camera.position.set(0, 1.5, 1.65);
camera.rotation.x = (-3.5 * Math.PI) / 180;
const resize = () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
};
addEventListener('resize', resize);
resize();

const hdr = new HDRLoader();
const light = async (name) => {
  const texture = await hdr.loadAsync(`assets/${name}.hdr`);
  texture.flipY = false;
  texture.channel = 1;
  texture.minFilter = texture.magFilter = LinearFilter;
  return texture;
};
const panorama = async (name) => {
  const texture = await hdr.loadAsync(`assets/${name}.hdr`);
  texture.mapping = EquirectangularReflectionMapping;
  return texture;
};

const [{ scene: room }, reflections, sky] = await Promise.all([
  new GLTFLoader().loadAsync('assets/room.glb'),
  panorama('reflections'),
  panorama('sky'),
]);
scene.environment = reflections;
scene.background = sky;
scene.backgroundIntensity = 7;
const loads = [];
room.traverse((object) => {
  if (!object.isMesh) return;
  let node = object;
  while (node.parent !== room) node = node.parent;
  object.material = object.material.clone();
  loads.push([object.material, node.name]);
  if (object.material.map) object.material.map.anisotropy = 8;
  if (object.material.normalMap) object.material.normalMap.anisotropy = 4;
});
const lights = Object.fromEntries(
  await Promise.all([...new Set(loads.map(([, name]) => name))].map(async (name) => [name, await light(name)])),
);
for (const [material, name] of loads) {
  material.lightMap = lights[name];
  material.lightMapIntensity = Math.PI;
}
scene.add(room);

renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
  window.stats = { ...renderer.info.render, textures: renderer.info.memory.textures };
});
status.textContent = '';
if (await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false)) {
  enter.hidden = false;
  enter.addEventListener('click', async () => {
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
    await renderer.xr.setSession(session);
  });
}
