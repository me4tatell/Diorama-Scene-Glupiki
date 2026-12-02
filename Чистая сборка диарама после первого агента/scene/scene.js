// ============================================================
//  Глюпики — 3D-диорама (fixed frontal camera, telephoto look)
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Water } from 'three/addons/objects/Water.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------- utils ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- renderer ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap; // мягкие сглаженные тени
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

// ---------- scene / camera: fixed, frontal, telephoto ----------
const scene = new THREE.Scene();

// sky: #baefff at horizon, shaded toward top
function makeSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0.00, '#5fb7ec');   // shaded top
  gr.addColorStop(0.45, '#8ed4fa');
  gr.addColorStop(0.80, '#baefff');
  gr.addColorStop(1.00, '#d6f4ff');   // horizon glow
  g.fillStyle = gr; g.fillRect(0, 0, 8, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
scene.background = makeSkyTexture();
scene.fog = new THREE.Fog(0xcfeeff, 30, 95);

const camera = new THREE.PerspectiveCamera(26, innerWidth / innerHeight, 0.1, 200);
const CAM_POS = new THREE.Vector3(0, 1.38, 16);
const CAM_TARGET = new THREE.Vector3(0, 0.98, 0);
camera.position.copy(CAM_POS);
camera.lookAt(CAM_TARGET);

function updateCameraFov() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  camera.fov = aspect < 1.5 ? clamp(26 + (1.5 - aspect) * 18, 26, 46) : 26;
  camera.updateProjectionMatrix();
}
updateCameraFov();

// ---------- lights: warm, soft ----------
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.38;

const sun = new THREE.DirectionalLight(0xffdfad, 2.65); // warm golden sunlight
sun.position.set(5.5, 9.2, 6.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -11; sun.shadow.camera.right = 11;
sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -7;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0002;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 6;
sun.shadow.blurSamples = 12;
scene.add(sun, sun.target);

scene.add(new THREE.HemisphereLight(0xfff3df, 0x9ad278, 0.62));

// ============================================================
//  World
// ============================================================
const world = new THREE.Group();
scene.add(world);

// shoreline curve (shared by terrain & bank wall)
const shoreZ = (x) => 1.5 + Math.sin(x * 0.33) * 0.45;

// right-side picnic hill with a flat (planar, slightly raked) clearing top
const CLEAR = { x: 2.98, z: 0.12, y: 0.70, tilt: 0.052, rx: 1.68, rz: 1.26 };
const clearPlaneY = (z) => CLEAR.y - CLEAR.tilt * (z - CLEAR.z);

// ---------- terrain: single organic displaced mesh (no spheroid/cylinder pucks) ----------
function terrainH(x, z) {
  let h = 0;

  // 1) background / midground rolling hills
  if (z < -4.5) {
    const depth = clamp((-z - 4.5) / 35, 0, 1);
    let bg = 0;
    bg += Math.sin(x * 0.13 + 1.7) * Math.cos(z * 0.10 + 0.4) * 1.5;
    bg += Math.sin(x * 0.29 + z * 0.17 + 0.9) * 0.8;
    bg += Math.sin(x * 0.06 - z * 0.12 + 2.4) * 2.4;
    bg += Math.cos(x * 0.21 - z * 0.08) * 0.7;
    bg = bg * 0.5 + 1.6;
    bg *= 0.25 + depth * 1.75;
    bg -= 1.15;
    h += Math.max(0, bg) * sstep(-4.5, -11.5, z);
  }

  // 2) big organic right-side mushroom & picnic hill with planar clearing top
  const dx = (x - CLEAR.x) / CLEAR.rx;
  const dz = (z - CLEAR.z) / CLEAR.rz;
  const r = Math.hypot(dx, dz);
  let hillH = 0;
  if (r <= 1) {
    hillH = clearPlaneY(z);
  } else {
    const nx = dx / r, nz = dz / r;
    const skirt =
      1.48
      + 0.95 * Math.max(0, nx)
      + 0.85 * Math.max(0, -nz)
      - 1.08 * Math.max(0, nz)
      + 0.08 * Math.sin(nx * 3.1 + nz * 2.4);
    const u = clamp((r - 1) / Math.max(0.30, skirt), 0, 1);
    const edgeY = clearPlaneY(CLEAR.z + clamp(z - CLEAR.z, -CLEAR.rz, CLEAR.rz));
    hillH = edgeY * (1 - sstep(0, 1, u));
  }
  // soft secondary shoulder knoll extending the hill naturally to the right-back
  const sr = Math.hypot((x - 6.3) / 3.6, (z + 2.5) / 2.9);
  const shoulderH = 0.58 * (1 - sstep(0, 1, sr));

  // gentle meadow swell on the left under the ghosts & trees
  const lr = Math.hypot((x + 3.6) / 3.5, (z + 1.9) / 2.6);
  const leftSwell = 0.16 * (1 - sstep(0, 1, lr));

  // taper foreground undulations cleanly to 0 right at the shoreline bank
  const sz = shoreZ(x);
  const shoreFade = r <= 1 ? 1 : sstep(sz - 0.02, sz - 0.36, z);
  return h + Math.max(hillH, shoulderH * 0.9 + hillH * 0.25) * shoreFade + leftSwell * shoreFade;
}

function makeTerrain() {
  const SEGX = 320, SEGZ = 200;
  const geo = new THREE.PlaneGeometry(2, 2, SEGX, SEGZ);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color(0x7cc758);
  const cHigh = new THREE.Color(0x8fd468);
  const cWarm = new THREE.Color(0x9dde76);
  const tmp = new THREE.Color();

  // concentrate vertices in the camera view (x ∈ [-10,10], z near shore/hills) for silky smooth slopes
  const warpX = (u) => 55 * (0.34 * u + 0.66 * Math.pow(Math.abs(u), 2.1) * Math.sign(u));
  const warpZ = (v) => {
    // v ∈ [-1, 1]: -1 = shoreline front (+1.5), +1 = far back (-48.5) so normals face +Y
    const t = (1 + v) * 0.5;
    return 1.5 - 50 * (0.28 * t + 0.72 * t * t);
  };

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i); // [-1, 1]
    const vz = pos.getY(i); // [-1, 1] before rotation
    const x = warpX(ux);
    let z = warpZ(vz);
    const tShore = sstep(-5.5, 1.5, z);
    z += Math.sin(x * 0.33) * 0.45 * tShore;
    const h = terrainH(x, z);
    pos.setXYZ(i, x, h, z);

    const n = (Math.sin(x * 0.42 + 0.7) * Math.cos(z * 0.38 - 0.4) * 0.5 + 0.5);
    tmp.copy(cLow).lerp(cHigh, clamp(h / 1.4, 0, 1));
    tmp.lerp(cWarm, n * 0.18);
    const v = 0.98 + n * 0.04;
    colors[i * 3] = tmp.r * v; colors[i * 3 + 1] = tmp.g * v; colors[i * 3 + 2] = tmp.b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.castShadow = false; // prevent VSM row self-shadowing bands on flat meadow
  world.add(m);
  return m;
}
makeTerrain();

// ---------- bank wall: solid shore thickness right along shoreZ(x) ----------
function makeBank() {
  const steps = 220;
  const verts = [];
  const idx = [];
  for (let i = 0; i <= steps; i++) {
    const x = -55 + (110 * i) / steps;
    const z = shoreZ(x);
    verts.push(x, 0.005, z);         // flush with terrain front edge
    verts.push(x, -0.58, z - 0.10);  // solid earth/turf bank going under water
    if (i < steps) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x5d8f47, roughness: 1, metalness: 0 });
  const wall = new THREE.Mesh(geo, mat);
  wall.receiveShadow = true;
  world.add(wall);
}
makeBank();

// ---------- distant hills silhouette (soft mounds behind terrain) ----------
function hill(x, z, sx, sy, sz, color) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 28),
    new THREE.MeshStandardMaterial({ color, roughness: 1 })
  );
  m.scale.set(sx, sy, sz);
  m.position.set(x, -sy * 0.35, z);
  m.receiveShadow = true;
  world.add(m);
  return m;
}
hill(-14, -34, 16, 7, 10, 0x86cc72);
hill(4, -38, 20, 9, 12, 0x7ec36a);
hill(18, -32, 14, 6.5, 9, 0x86cc72);

// ============================================================
//  Clouds (fluffy multi-sphere, low near horizon, no drift)
// ============================================================
const clouds = [];
const cloudGeo = new THREE.SphereGeometry(1, 28, 20);
function createCloud({ x, y, z, scale = 1, small = false }) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const puffs = small
    ? [
        { pos: [0, 0.15, 0], r: [0.95, 0.8, 0.8] },
        { pos: [-0.7, -0.05, 0.1], r: [0.65, 0.55, 0.55] },
        { pos: [0.75, -0.08, 0.05], r: [0.6, 0.5, 0.5] },
      ]
    : [
        { pos: [0, 0.7, -0.1], r: [1.5, 1.2, 1.2] },
        { pos: [-1.3, 0.22, 0.15], r: [1.2, 1.0, 1.0] },
        { pos: [1.3, 0.26, 0.1], r: [1.15, 0.95, 0.95] },
        { pos: [0.25, 0.12, 0.5], r: [1.1, 0.9, 0.9] },
        { pos: [-0.55, 0.08, 0.45], r: [0.95, 0.8, 0.8] },
        { pos: [-2.3, -0.18, 0], r: [0.8, 0.68, 0.7] },
        { pos: [2.3, -0.16, 0], r: [0.82, 0.68, 0.7] },
        { pos: [0, -0.22, 0], r: [2.2, 0.6, 1.0] },
      ];
  for (const p of puffs) {
    const m = new THREE.Mesh(cloudGeo, mat);
    m.position.set(...p.pos);
    m.scale.set(...p.r);
    m.castShadow = false;
    g.add(m);
  }
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  world.add(g);
  clouds.push({ mesh: g, baseY: y, phase: Math.random() * 6.28 });
  return g;
}
// low above the horizon
createCloud({ x: -8, y: 4.4, z: -24, scale: 1.6 });
createCloud({ x: 6.5, y: 3.6, z: -22, scale: 1.3 });
createCloud({ x: -16, y: 3.2, z: -20, scale: 1.1, small: true });
createCloud({ x: 14, y: 4.8, z: -26, scale: 1.5 });
createCloud({ x: 0.5, y: 5.4, z: -28, scale: 1.2, small: true });
createCloud({ x: -3, y: 2.9, z: -17, scale: 0.9, small: true });

// ============================================================
//  Trees (from user's test file, repainted to our green palette)
// ============================================================
const windables = [];
const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.8, 14);
const foliageGeo = new THREE.SphereGeometry(1, 28, 20);
const bumpDotGeo = new THREE.SphereGeometry(1, 8, 6);
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b6b4f, roughness: 1 });
const TREE_GREENS = [0x74b862, 0x8ecb74, 0x63a855, 0x7fc26b];

function createBumpySurface(rx, ry, rz, count, dotRadius, material) {
  const inst = new THREE.InstancedMesh(bumpDotGeo, material, count);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const phi = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 1.85;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = phi * i;
    const nx = Math.cos(theta) * radiusAtY;
    const nz = Math.sin(theta) * radiusAtY;
    const jitter = 0.85 + (Math.sin(i * 17.3) * 0.5 + 0.5) * 0.35;
    dummy.position.set(nx * rx * 0.96, y * ry * 0.96, nz * rz * 0.96);
    dummy.scale.setScalar(dotRadius * jitter);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  return inst;
}

function createTree({ x, z, scale = 1, colorIdx = 0, bumpy = true }) {
  const y = terrainH(x, z) - 0.06;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  const foliageMat = new THREE.MeshStandardMaterial({ color: TREE_GREENS[colorIdx % TREE_GREENS.length], roughness: 1 });

  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.7;
  trunk.castShadow = true;
  g.add(trunk);

  const bRx = 1.25, bRy = 0.82, bRz = 1.25;
  const bottom = new THREE.Mesh(foliageGeo, foliageMat);
  bottom.position.y = 1.75;
  bottom.scale.set(bRx, bRy, bRz);
  bottom.castShadow = true; bottom.receiveShadow = true;
  g.add(bottom);

  const tRx = 0.88, tRy = 0.68, tRz = 0.88;
  const top = new THREE.Mesh(foliageGeo, foliageMat);
  top.position.y = 2.75;
  top.scale.set(tRx, tRy, tRz);
  top.castShadow = true; top.receiveShadow = true;
  g.add(top);

  if (bumpy) {
    const b1 = createBumpySurface(bRx, bRy, bRz, 170, 0.15, foliageMat);
    b1.position.copy(bottom.position);
    g.add(b1);
    const b2 = createBumpySurface(tRx, tRy, tRz, 100, 0.14, foliageMat);
    b2.position.copy(top.position);
    g.add(b2);
  }
  world.add(g);
  windables.push({ obj: g, base: { x: 0, z: 0 }, amp: 0.018, spd: 1.3, phase: Math.random() * 6.28 });
  return g;
}
// along the mid/far ground
createTree({ x: -13.5, z: -12, scale: 1.1, colorIdx: 0, bumpy: true });
createTree({ x: -9.5, z: -8.5, scale: 0.9, colorIdx: 2, bumpy: false });
createTree({ x: -6.5, z: -15, scale: 1.25, colorIdx: 1, bumpy: true });
createTree({ x: -1.5, z: -11, scale: 0.85, colorIdx: 3, bumpy: false });
createTree({ x: 5.5, z: -14, scale: 1.15, colorIdx: 0, bumpy: true });
createTree({ x: 10.5, z: -9.5, scale: 0.95, colorIdx: 2, bumpy: false });
createTree({ x: 14.5, z: -15, scale: 1.2, colorIdx: 1, bumpy: true });
createTree({ x: -17, z: -18, scale: 1.3, colorIdx: 3, bumpy: true });
createTree({ x: 18, z: -20, scale: 1.35, colorIdx: 0, bumpy: false });

// ============================================================
//  Water (color #96d3f0, high-res reflection)
// ============================================================
function makeWaterNormals() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const img = g.createImageData(s, s);
  for (let i = 0; i < s * s; i++) {
    img.data[i * 4 + 0] = 118 + Math.random() * 20;
    img.data[i * 4 + 1] = 118 + Math.random() * 20;
    img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.filter = 'blur(5px)';
  g.drawImage(c, 0, 0);
  g.drawImage(c, 0, 0);
  g.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const waterGeo = new THREE.PlaneGeometry(110, 34);
const water = new Water(waterGeo, {
  textureWidth: 2048,
  textureHeight: 2048,
  waterNormals: makeWaterNormals(),
  sunDirection: sun.position.clone().normalize(),
  sunColor: 0xffffff,
  waterColor: 0x96d3f0,
  distortionScale: 2.4,
  fog: true,
});
water.rotation.x = -Math.PI / 2;
water.position.set(0, -0.3, 3.5); // spans z ≈ −13.5 … +20.5
world.add(water);
{
  const orig = water.onBeforeRender.bind(water);
  water.onBeforeRender = function (r, s, c, ...rest) {
    if (s.overrideMaterial) return;
    orig(r, s, c, ...rest);
  };
}

// ============================================================
//  Vegetation: bushes, flowers, grass
// ============================================================
const BUSH_GREENS = [0x57a34b, 0x68b758, 0x4e9a4a, 0x78c467];
function bush(x, z, s = 1, tone = 0) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: BUSH_GREENS[tone % 4], roughness: 1 });
  const parts = [[0, 0.24, 0, 0.36], [0.3, 0.17, 0.1, 0.26], [-0.27, 0.16, -0.06, 0.24], [0.06, 0.33, -0.2, 0.22], [-0.1, 0.28, 0.22, 0.2]];
  for (const [px, py, pz, ps] of parts) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(ps, 16, 12), mat);
    m.position.set(px, py, pz);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  g.position.set(x, terrainH(x, z), z);
  g.scale.setScalar(s);
  world.add(g);
  return g;
}
const BUSH_SPOTS = [
  [-5.2, -2.6, 1.15, 0], [-2.2, -4.4, 1.0, 1], [0.8, -5.2, 1.2, 2], [5.6, -3.6, 1.1, 3],
  [5.2, 0.3, 0.9, 1], [-5.6, 0.5, 1.0, 2], [2.2, -6.0, 1.3, 0], [-8.5, -5.5, 1.2, 3],
  [8.5, -5.8, 1.15, 1], [-11, -1.5, 1.0, 2], [11, -1.8, 1.05, 0], [-3.5, 0.9, 0.7, 1],
  [7.5, 1.0, 0.75, 3], [-9, 1.1, 0.7, 0],
];
BUSH_SPOTS.forEach(([x, z, s, t]) => bush(x, z, s, t));

// flowers (yellow like the ref, plus palette)
const FLOWER_COLORS = [0xffd23f, 0xff8fab, 0xfff1e0, 0xff9f68, 0xc9a0ff, 0xffe27a];
function flower(x, z, s = 1, ci = 0) {
  if (Math.hypot(x - CLEAR.x, z - CLEAR.z) < 1.58) return;
  const g = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x57a84a, roughness: 1 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.22, 8), stemMat);
  stem.position.y = 0.11;
  g.add(stem);
  const petalMat = new THREE.MeshStandardMaterial({ color: FLOWER_COLORS[ci % FLOWER_COLORS.length], roughness: 0.75 });
  const centerMat = new THREE.MeshStandardMaterial({ color: ci % 2 ? 0xffd23f : 0xff9f4a, roughness: 0.65 });
  const centerY = 0.23;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), petalMat);
    p.position.set(Math.cos(a) * 0.055, centerY, Math.sin(a) * 0.055);
    p.scale.y = 0.55;
    p.castShadow = true;
    g.add(p);
  }
  const ctr = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), centerMat);
  ctr.position.y = centerY + 0.012;
  g.add(ctr);
  g.position.set(x, terrainH(x, z), z);
  g.scale.setScalar(s);
  g.rotation.y = Math.random() * Math.PI;
  world.add(g);
  windables.push({ obj: g, base: { x: 0, z: 0 }, amp: 0.08 + Math.random() * 0.05, spd: 1.3 + Math.random() * 0.8, phase: Math.random() * 6.28 });
}
const FLOWER_SPOTS = [
  [-4.6, -1.4], [-3.7, -3.4], [-2.5, -0.7], [-1.1, -2.8], [-0.3, -1.0],
  [1.3, -3.6], [1.9, -0.6], [4.6, -2.0], [4.2, 0.75], [-5.8, -0.5],
  [0.4, -5.8], [-3.2, -5.2], [6.2, -4.8], [-6.5, -3.8], [2.8, -6.5], [6.5, -1.2],
  [-1.8, 0.85], [3.6, 0.95], [-7.5, -1.9], [8.2, -3.2], [-10, -4.5], [10, -4.8],
  [-0.8, -4.2], [5.0, -5.4], [-4.8, -5.9], [9, -0.8],
];
FLOWER_SPOTS.forEach(([x, z], i) => flower(x, z, 0.9 + (i % 4) * 0.2, i));

// grass clusters
function grassCluster(x, z, s = 1) {
  if (Math.hypot(x - CLEAR.x, z - CLEAR.z) < 1.58) return;
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x5fae4e, roughness: 1 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.random();
    const b = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.26 + Math.random() * 0.14, 6), mat);
    b.position.set(Math.cos(a) * 0.05, 0.13, Math.sin(a) * 0.05);
    b.rotation.z = (Math.random() - 0.5) * 0.55;
    b.rotation.x = (Math.random() - 0.5) * 0.55;
    g.add(b);
  }
  g.position.set(x, terrainH(x, z), z);
  g.scale.setScalar(s);
  world.add(g);
}
const GRASS_SPOTS = [
  [-3, 0.6], [-1.5, 1.0], [0.5, 0.9], [2.5, 0.8], [4.5, 0.6], [-5, 0.9],
  [-6.5, -0.4], [7, 0.4], [-8, 0.8], [9.5, 0.5], [-2, -1.5], [3, -1.8],
  [-4, -2.5], [6, -2.4], [0, -3.2], [-7, -3], [8, -4], [-10, -2.5],
];
GRASS_SPOTS.forEach(([x, z]) => grassCluster(x, z, 0.9 + Math.random() * 0.6));

// ============================================================
//  Frog tuft (bigger) + readable swimming mask
// ============================================================
const tuft = new THREE.Group();
{
  const mat = new THREE.MeshStandardMaterial({ color: 0x6cbf52, roughness: 1 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.78, 32, 20), mat);
  dome.scale.set(1, 0.45, 0.92);
  dome.castShadow = true; dome.receiveShadow = true;
  tuft.add(dome);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x57a844, roughness: 1 });
  const bladeMat2 = new THREE.MeshStandardMaterial({ color: 0x66b84f, roughness: 1 });
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 0.55;
    const b = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.26 + Math.random() * 0.16, 6), i % 2 ? bladeMat : bladeMat2);
    b.position.set(Math.cos(a) * r, 0.26 + Math.random() * 0.06, Math.sin(a) * r * 0.9);
    b.rotation.z = (Math.random() - 0.5) * 0.5;
    b.rotation.x = (Math.random() - 0.5) * 0.5;
    tuft.add(b);
  }
}
tuft.position.set(-1.35, -0.06, 2.65);
world.add(tuft);
const TUFT_TOP = 0.29;

// swimming mask — bright, on the front-right of the tuft, clearly visible
const mask = new THREE.Group();
{
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xff7a45, roughness: 0.5 });
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.038, 14, 36), frameMat);
  frame.scale.y = 0.75;
  frame.castShadow = true;
  mask.add(frame);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.135, 30),
    new THREE.MeshPhysicalMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.75, roughness: 0.15, metalness: 0 })
  );
  lens.scale.y = 0.75;
  lens.position.z = 0.006;
  mask.add(lens);
  // white highlight on lens
  const hl = new THREE.Mesh(
    new THREE.CircleGeometry(0.035, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
  );
  hl.position.set(-0.05, 0.04, 0.012);
  mask.add(hl);
  const strapMat = new THREE.MeshStandardMaterial({ color: 0xf26a3d, roughness: 0.6 });
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 8, 26, Math.PI * 1.15), strapMat);
  strap.rotation.z = Math.PI * 0.92;
  strap.position.z = -0.025;
  mask.add(strap);

  mask.position.set(0.4, 0.3, 0.3); // front-right on the tuft, local
  mask.rotation.set(-Math.PI / 2 + 0.3, 0.12, 0.45);
  mask.scale.setScalar(1.35);
  tuft.add(mask);
}

// ============================================================
//  Mushroom & Picnic on the flat hill clearing (CLEAR defined with terrain)
// ============================================================
// ---------- mushroom: wide thin cap, thick stem (per ref, matte clay finish) ----------
const mushroom = new THREE.Group();
{
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xf6ecd9, roughness: 0.94, metalness: 0 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.39, 1.85, 32), stemMat);
  stem.position.y = 0.92;
  stem.castShadow = true; stem.receiveShadow = true;
  mushroom.add(stem);

  const capMat = new THREE.MeshStandardMaterial({ color: 0xe8a15c, roughness: 0.82, metalness: 0 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.95, 56, 30, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
  cap.scale.y = 0.39;
  cap.position.y = 1.82;
  cap.castShadow = true;
  mushroom.add(cap);

  const underMat = new THREE.MeshStandardMaterial({ color: 0xf3e2c8, roughness: 0.95, metalness: 0 });
  const under = new THREE.Mesh(new THREE.CircleGeometry(1.91, 48), underMat);
  under.rotation.x = Math.PI / 2;
  under.position.y = 1.83;
  mushroom.add(under);
}
mushroom.position.set(2.78, clearPlaneY(-0.58) - 0.03, -0.58);
world.add(mushroom);
windables.push({ obj: mushroom, base: { x: 0, z: 0 }, amp: 0.015, spd: 0.8, phase: 0.4 });

// ---------- picnic props (matte, flush on the planar clearing, clear sightlines) ----------
const picnic = new THREE.Group();
{
  // high-contrast red/cream gingham texture with full anisotropy so checks read at shallow angles
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff8ec'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(222,72,56,0.92)';
  for (let i = 0; i < 256; i += 64) { g.fillRect(i, 0, 30, 256); g.fillRect(0, i, 256, 30); }
  g.fillStyle = 'rgba(222,72,56,0.46)';
  for (let i = 32; i < 256; i += 64) { g.fillRect(i, 0, 16, 256); g.fillRect(0, i, 256, 16); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.2, 3.2);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const clothTopMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0 });
  const clothEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe45a49, roughness: 0.95, metalness: 0 });
  // cozy quilted pad sitting flush on y = 0 (zero floating gap)
  const blanket = new THREE.Mesh(
    new THREE.CylinderGeometry(1.34, 1.37, 0.028, 64),
    [clothEdgeMat, clothTopMat, clothEdgeMat]
  );
  blanket.position.y = 0.014;
  blanket.receiveShadow = true;
  blanket.castShadow = true;
  picnic.add(blanket);

  const blanketRim = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.022, 10, 64),
    clothEdgeMat
  );
  blanketRim.rotation.x = Math.PI / 2;
  blanketRim.position.y = 0.024;
  picnic.add(blanketRim);

  const BTOP = 0.028;

  // basket — placed right in front of mushroom stem between teal bird & lavender bird (blocks neither!)
  const basket = new THREE.Group();
  const wicker = new THREE.MeshStandardMaterial({ color: 0xc6894b, roughness: 0.96, metalness: 0 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.21, 0.32, 24), wicker);
  body.position.y = 0.16; body.castShadow = true;
  basket.add(body);
  const napkin = new THREE.Mesh(
    new THREE.SphereGeometry(0.23, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.96, metalness: 0 })
  );
  napkin.scale.set(1, 0.38, 0.9);
  napkin.position.y = 0.31;
  basket.add(napkin);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.032, 10, 28), wicker);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.32;
  basket.add(rim);
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.23, 0.026, 10, 24, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x8d5c30, roughness: 0.96, metalness: 0 })
  );
  handle.position.y = 0.35;
  basket.add(handle);
  basket.position.set(-0.42, BTOP, -0.04);
  basket.rotation.y = 0.25;
  picnic.add(basket);

  function apple(x, z, col, r = 0.115) {
    const a = new THREE.Mesh(
      new THREE.SphereGeometry(r, 18, 14),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.88, metalness: 0 })
    );
    a.position.set(x, BTOP + r * 0.92, z);
    a.castShadow = true;
    picnic.add(a);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.065, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.95, metalness: 0 })
    );
    stem.position.set(x, BTOP + r * 1.9, z);
    picnic.add(stem);
  }
  apple(-0.70, 0.72, 0xe85b4a);
  apple(-0.42, 0.92, 0xf4b338);
  apple(0.50, 0.78, 0xe85b4a);

  // cake on a little cream plate + cherry — front center
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.22, 0.026, 28),
    new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.92, metalness: 0 })
  );
  plate.position.set(-0.04, BTOP + 0.013, 0.78);
  plate.castShadow = true;
  picnic.add(plate);

  const cake = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.185, 0.14, 26),
    new THREE.MeshStandardMaterial({ color: 0xffe6c2, roughness: 0.94, metalness: 0 })
  );
  cake.position.set(-0.04, BTOP + 0.095, 0.78);
  cake.castShadow = true;
  picnic.add(cake);

  const icing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.186, 0.186, 0.038, 26),
    new THREE.MeshStandardMaterial({ color: 0xfff8f0, roughness: 0.9, metalness: 0 })
  );
  icing.position.set(-0.04, BTOP + 0.155, 0.78);
  picnic.add(icing);

  const cherry = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xe84d42, roughness: 0.75, metalness: 0 })
  );
  cherry.position.set(-0.04, BTOP + 0.205, 0.78);
  picnic.add(cherry);

  // two cozy matte ceramic cups
  function cup(x, z, col) {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.062, 0.13, 18),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.92, metalness: 0 })
    );
    m.position.set(x, BTOP + 0.065, z);
    m.castShadow = true;
    picnic.add(m);
  }
  cup(-0.92, 0.45, 0xffe082);
  cup(0.28, 0.88, 0xa8dff7);
}
picnic.position.set(CLEAR.x, CLEAR.y, CLEAR.z);
picnic.rotation.x = CLEAR.tilt;
world.add(picnic);

// ============================================================
//  Characters
// ============================================================
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const gazeChars = [];

function normalizeModel(model) {
  const box = new THREE.Box3().setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  model.position.x -= c.x;
  model.position.z -= c.z;
  model.position.y -= box.min.y;
  return box.getSize(new THREE.Vector3());
}

function setupEyes(model) {
  const eyes = [];
  const matched = new Set();
  const named = [];
  model.traverse(o => {
    if (o !== model && /^eye_/i.test(o.name || '')) {
      let p = o.parent, skip = false;
      while (p && p !== model) { if (matched.has(p)) { skip = true; break; } p = p.parent; }
      if (!skip) named.push(o);
    }
  });
  const headCenter = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
  model.updateWorldMatrix(true, false);

  function socketPivotFor(meshLike) {
    const bb = new THREE.Box3().setFromObject(meshLike);
    const ec = bb.getCenter(new THREE.Vector3());
    const socket = ec.clone().lerp(headCenter, 0.38);
    const pivot = new THREE.Group();
    model.add(pivot);
    pivot.position.copy(model.worldToLocal(socket.clone()));
    return pivot;
  }

  for (const node of named) {
    matched.add(node);
    if (node.isMesh) {
      const pivot = socketPivotFor(node);
      const side = /_l$/i.test(node.name) ? 'l' : /_r$/i.test(node.name) ? 'r' : null;
      const siblings = [];
      model.traverse(o => {
        if (o !== node && o.isMesh && /glint/i.test(o.name || '')) {
          if (side === 'l' && /_l$/i.test(o.name)) siblings.push(o);
          if (side === 'r' && /_r$/i.test(o.name)) siblings.push(o);
        }
      });
      pivot.attach(node);
      for (const s of siblings) { if (!matched.has(s)) { pivot.attach(s); matched.add(s); } }
      eyes.push({ pivot, bx: pivot.rotation.x, by: pivot.rotation.y });
    } else {
      eyes.push({ pivot: node, bx: node.rotation.x, by: node.rotation.y });
    }
  }

  if (eyes.length < 2) {
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    const c = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
    const cands = [];
    model.traverse(o => {
      if (!o.isMesh || matched.has(o)) return;
      const m = o.material;
      const col = m && m.color;
      if (!col) return;
      const lum = 0.299 * col.r + 0.587 * col.g + 0.114 * col.b;
      if (lum > 0.22) return;
      const bb = new THREE.Box3().setFromObject(o);
      const cc = bb.getCenter(new THREE.Vector3());
      const diag = bb.getSize(new THREE.Vector3()).length();
      if (diag > size.length() * 0.22) return;
      if (cc.y < c.y + size.y * 0.08) return;
      const off = cc.x - c.x;
      if (Math.abs(off) < size.x * 0.05) return;
      cands.push({ mesh: o, off, cc });
    });
    const left = cands.filter(c0 => c0.off < 0);
    const right = cands.filter(c0 => c0.off > 0);
    if (left.length && right.length) {
      for (const side of [left, right]) {
        const pivot = socketPivotFor(side[0].mesh);
        for (const cand of side) { pivot.attach(cand.mesh); matched.add(cand.mesh); }
        eyes.push({ pivot, bx: 0, by: 0 });
      }
    }
  }
  return eyes;
}

function makeChar(cfg) {
  return loader.loadAsync('/scene/models/' + cfg.file).then(({ scene: gltfScene }) => {
    const model = cfg.clone ? gltfScene.clone(true) : gltfScene;
    const size = normalizeModel(model);
    model.scale.setScalar(cfg.scale);

    // material tweaks
    model.traverse(o => {
      if (!o.isMesh) return;
      if (cfg.cloneMaterials) o.material = o.material.clone();
      if (cfg.tintBody && o.material && o.material.color) {
        const col = o.material.color;
        // teal-green body → lavender (leave white/pink/orange/dark untouched)
        if (col.b > 0.3 && col.g > 0.4 && col.r < 0.35) col.setHex(0xb9a6e6);
      }
      if (cfg.recolorName && o.material && o.material.name === cfg.recolorName) {
        o.material.color.setHex(cfg.recolor);
      }
      o.castShadow = true;
      o.receiveShadow = !cfg.noSelfShadow;
    });

    const root = new THREE.Group();
    const look = new THREE.Group();
    root.add(look);
    look.add(model);
    root.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    world.add(root);
    root.updateMatrixWorld(true);

    // compute unrotated bounds in look-space before applying yaw
    const bb0 = new THREE.Box3().setFromObject(model);
    const localMax0 = new THREE.Vector3(bb0.max.x - cfg.pos[0], bb0.max.y - cfg.pos[1], bb0.max.z - cfg.pos[2]);
    const headR = (bb0.max.z - bb0.min.z) * 0.5;

    root.rotation.y = cfg.yaw || 0;
    root.updateMatrixWorld(true);

    const eyes = setupEyes(model);

    // whale blowhole spout (instanced droplets right on the crown of the head)
    let spout = null;
    if (cfg.spout) {
      const origin = new THREE.Vector3(localMax0.x - headR * 0.82, localMax0.y - 0.02, 0);
      const N = 34;
      const dropGeo = new THREE.SphereGeometry(0.062, 10, 8);
      const dropMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0xe6f6ff, emissiveIntensity: 0.55, roughness: 0.5, metalness: 0, transparent: true, opacity: 0.95,
      });
      const inst = new THREE.InstancedMesh(dropGeo, dropMat, N);
      inst.frustumCulled = false;
      look.add(inst);
      const parts = Array.from({ length: N }, (_, i) => ({
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 2, life: 1, delay: (i / N) * 0.65,
      }));
      spout = { inst, parts, origin, active: false, next: 1.6, dummy: new THREE.Object3D() };
      spout.dummy.position.set(0, -10, 0);
      spout.dummy.scale.setScalar(0.0001);
      spout.dummy.updateMatrix();
      for (let i = 0; i < N; i++) spout.inst.setMatrixAt(i, spout.dummy.matrix);
      inst.instanceMatrix.needsUpdate = true;
    }

    gazeChars.push({
      id: cfg.id, root, look, eyes, spout,
      baseY: cfg.pos[1],
      headH: size.y * cfg.scale * 0.62,
      swayAmp: cfg.swayAmp, swaySpd: cfg.swaySpd,
      bobAmp: cfg.bobAmp, bobSpd: cfg.bobSpd,
      pitchInWater: cfg.pitchInWater || 0,
      phase: cfg.phase || Math.random() * 6.28,
      curYaw: 0, curPitch: 0,
    });
    return true;
  });
}

const CHAR_CFG = [
  { id: 'frog', file: 'lyagushka.glb', pos: [-1.35, TUFT_TOP, 2.62], scale: 0.6, yaw: 0.05, noSelfShadow: true,
    swayAmp: 0.035, swaySpd: 1.0, bobAmp: 0.012, bobSpd: 0.9, phase: 0.2 },
  { id: 'whale', file: 'kit.glb', pos: [0.85, -0.48, 4.3], scale: 0.52, yaw: -Math.PI * 0.58, spout: true, noSelfShadow: true,
    swayAmp: 0.02, swaySpd: 0.5, bobAmp: 0.04, bobSpd: 0.55, pitchInWater: 0.03, phase: 1.4 },
  { id: 'octopus', file: 'osminog.glb', pos: [-2.75, -0.42, 3.5], scale: 0.55, yaw: 0.22, noSelfShadow: true,
    recolorName: 'glaze', recolor: 0xeea29e,
    swayAmp: 0.04, swaySpd: 0.8, bobAmp: 0.03, bobSpd: 0.7, phase: 2.6 },
  { id: 'ghostBig', file: 'prividenie.glb', pos: [-3.9, terrainH(-3.9, -1.7) + 0.04, -1.7], scale: 0.75, yaw: 0.95, noSelfShadow: true,
    swayAmp: 0.05, swaySpd: 0.7, bobAmp: 0.035, bobSpd: 0.75, phase: 3.4 },
  { id: 'ghostSmall', file: 'prividenie.glb', pos: [-2.9, terrainH(-2.9, -1.15) + 0.04, -1.15], scale: 0.52, yaw: 0.88, clone: true, noSelfShadow: true,
    swayAmp: 0.055, swaySpd: 0.85, bobAmp: 0.04, bobSpd: 0.9, phase: 4.6 },
  { id: 'bird1', file: 'ptica.glb', pos: [1.98, clearPlaneY(0.22) + 0.026, 0.22], scale: 0.56, yaw: 0.42, noSelfShadow: true,
    swayAmp: 0.03, swaySpd: 1.1, bobAmp: 0.014, bobSpd: 1.0, phase: 5.2 },
  { id: 'bird2', file: 'ptica.glb', pos: [3.28, clearPlaneY(0.16) + 0.026, 0.16], scale: 0.53, yaw: -0.22, clone: true, noSelfShadow: true,
    cloneMaterials: true, tintBody: true,
    swayAmp: 0.032, swaySpd: 1.2, bobAmp: 0.015, bobSpd: 1.1, phase: 0.9 },
  { id: 'dog', file: 'sobaka.glb', pos: [3.98, clearPlaneY(0.48) + 0.018, 0.48], scale: 0.66, yaw: -0.95, noSelfShadow: true,
    swayAmp: 0.026, swaySpd: 1.0, bobAmp: 0.012, bobSpd: 0.95, phase: 2.1 },
];

// ============================================================
//  Wind particles (more visible)
// ============================================================
const P_COUNT = 170;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(P_COUNT * 3);
const pSeed = new Float32Array(P_COUNT * 3);
for (let i = 0; i < P_COUNT; i++) {
  pPos[i * 3 + 0] = (Math.random() - 0.5) * 18;
  pPos[i * 3 + 1] = 0.3 + Math.random() * 5.2;
  pPos[i * 3 + 2] = -6 + Math.random() * 12;
  pSeed[i * 3 + 0] = 0.12 + Math.random() * 0.2;
  pSeed[i * 3 + 1] = Math.random() * 6.28;
  pSeed[i * 3 + 2] = 0.18 + Math.random() * 0.35;
}
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.5, 'rgba(255,248,234,0.6)');
  gr.addColorStop(1, 'rgba(255,248,234,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const pMat = new THREE.PointsMaterial({
  size: 0.085, map: softDot(), transparent: true, depthWrite: false,
  opacity: 0.9, color: 0xfff8ea, sizeAttenuation: true,
});
const particles = new THREE.Points(pGeo, pMat);
world.add(particles);

// ============================================================
//  Postprocessing: gentle telephoto DoF + MSAA
// ============================================================
const composer = new EffectComposer(renderer);
composer.renderTarget1.samples = 4;
composer.renderTarget2.samples = 4;
composer.setPixelRatio(Math.min(devicePixelRatio, 2));
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, {
  focus: 15.6,
  aperture: 0.00012,
  maxblur: 0.007,
});
composer.addPass(bokeh);
composer.addPass(new OutputPass());

// ============================================================
//  Input
// ============================================================
const mouse = { x: 0, y: 0, active: 0, targetActive: 0 };
addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / innerHeight) * 2 + 1;
  mouse.targetActive = 1;
}, { passive: true });
document.addEventListener('pointerleave', () => { mouse.targetActive = 0; });
addEventListener('blur', () => { mouse.targetActive = 0; });

// ============================================================
//  Loading
// ============================================================
const loadEl = document.getElementById('load');
const pctEl = document.getElementById('pct');
let loaded = 0;
const total = CHAR_CFG.length;

Promise.all(CHAR_CFG.map(cfg =>
  makeChar(cfg).then(() => { loaded++; pctEl.textContent = Math.round(loaded / total * 100) + '%'; })
)).then(() => {
  loadEl.classList.add('hide');
  const hint = document.getElementById('hint');
  hint.classList.add('show');
  setTimeout(() => hint.classList.remove('show'), 6000);
}).catch(err => {
  loadEl.textContent = 'Ошибка загрузки: ' + (err.message || err);
  console.error(err);
});

// ============================================================
//  Animation
// ============================================================
const clock = new THREE.Clock();
const _v = new THREE.Vector3();

function updateSpout(sp, dt, t) {
  if (!sp) return;
  if (!sp.active && t > sp.next) {
    sp.active = true;
    sp.burstStart = t;
    for (let i = 0; i < sp.parts.length; i++) {
      const p = sp.parts[i];
      const ang = (i / sp.parts.length) * Math.PI * 2 + Math.random() * 0.5;
      const spread = 0.28 + Math.random() * 0.36;
      p.pos.copy(sp.origin);
      p.vel.set(Math.cos(ang) * spread, 1.95 + Math.random() * 0.85, Math.sin(ang) * spread);
      p.age = -p.delay;
      p.life = 0.78 + Math.random() * 0.32;
    }
  }
  if (sp.active && t - sp.burstStart > 1.85) {
    sp.active = false;
    sp.next = t + 2.8 + Math.random() * 2.2;
  }
  for (let i = 0; i < sp.parts.length; i++) {
    const p = sp.parts[i];
    p.age += dt;
    if (p.age >= 0 && p.age < p.life) {
      p.vel.y -= 3.5 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const u = p.age / p.life;
      const s = 0.95 * Math.sin(u * Math.PI) * (1 - 0.35 * u);
      sp.dummy.position.copy(p.pos);
      sp.dummy.scale.setScalar(Math.max(0.001, s));
    } else {
      sp.dummy.position.set(0, -10, 0);
      sp.dummy.scale.setScalar(0.0001);
    }
    sp.dummy.updateMatrix();
    sp.inst.setMatrixAt(i, sp.dummy.matrix);
  }
  sp.inst.instanceMatrix.needsUpdate = true;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  water.material.uniforms['time'].value += dt * 0.55;
  water.material.uniforms['sunDirection'].value.copy(sun.position).normalize();

  // clouds: only a gentle bob, no horizontal drift
  for (const c of clouds) {
    c.mesh.position.y = c.baseY + Math.sin(t * 0.3 + c.phase) * 0.05;
  }

  // wind: trees, flowers, mushroom
  for (const w of windables) {
    w.obj.rotation.z = w.base.z + Math.sin(t * w.spd + w.phase) * w.amp;
    w.obj.rotation.x = w.base.x + Math.sin(t * w.spd * 0.7 + w.phase * 1.3) * w.amp * 0.55;
  }

  // particles
  const pa = pGeo.attributes.position.array;
  for (let i = 0; i < P_COUNT; i++) {
    const sp = pSeed[i * 3], ph = pSeed[i * 3 + 1], ya = pSeed[i * 3 + 2];
    pa[i * 3 + 0] += sp * dt;
    pa[i * 3 + 1] += Math.sin(t * 0.8 + ph) * ya * dt;
    pa[i * 3 + 2] += Math.cos(t * 0.5 + ph) * 0.05 * dt;
    if (pa[i * 3 + 0] > 9) pa[i * 3 + 0] = -9;
    if (pa[i * 3 + 1] > 5.6) pa[i * 3 + 1] = 0.3;
    if (pa[i * 3 + 1] < 0.2) pa[i * 3 + 1] = 5.4;
  }
  pGeo.attributes.position.needsUpdate = true;

  mouse.active += (mouse.targetActive - mouse.active) * (1 - Math.exp(-dt * 5));

  // characters: sway + gaze
  const aspect = innerWidth / innerHeight;
  for (const g of gazeChars) {
    g.root.rotation.z = Math.sin(t * g.swaySpd + g.phase) * g.swayAmp;
    g.root.position.y = g.baseY + Math.sin(t * g.bobSpd + g.phase) * g.bobAmp;
    if (g.pitchInWater) g.root.rotation.x = Math.sin(t * 0.5 + g.phase) * g.pitchInWater;

    updateSpout(g.spout, dt, t);

    _v.set(g.root.position.x, g.root.position.y + g.headH, g.root.position.z).project(camera);
    const dx = mouse.x - _v.x;
    const dy = mouse.y - _v.y;
    const d = Math.hypot(dx * aspect, dy);
    const infl = (1 - sstep(0.16, 0.6, d)) * mouse.active;
    const tYaw = clamp(dx * 1.7, -0.38, 0.38) * infl;
    const tPitch = clamp(-dy * 1.1, -0.2, 0.2) * infl;

    g.curYaw += (tYaw - g.curYaw) * (1 - Math.exp(-dt * 6));
    g.curPitch += (tPitch - g.curPitch) * (1 - Math.exp(-dt * 6));

    g.look.rotation.y = g.curYaw;
    g.look.rotation.x = g.curPitch;
    for (const e of g.eyes) {
      e.pivot.rotation.y = e.by + g.curYaw * 0.55;
      e.pivot.rotation.x = e.bx + g.curPitch * 0.55;
    }
  }

  composer.render();
}
animate();

// ---------- resize ----------
addEventListener('resize', () => {
  updateCameraFov();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});
