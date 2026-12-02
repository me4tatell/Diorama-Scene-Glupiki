/* Сквозной тест inject.js в node: DOM-заглушки + реальные three/GLTFLoader/GLB. */
const el = (tag = 'div') => ({
  tag, style: {}, dataset: {},
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  appendChild() {}, append() {}, addEventListener() {}, removeEventListener() {},
  setAttribute() {}, getAttribute: () => null, remove() {},
  textContent: '', innerHTML: '', onclick: null,
  getBoundingClientRect: () => ({ width: 1600, height: 900, top: 0, left: 0 }),
  clientWidth: 1600, clientHeight: 900, width: 0, height: 0,
  getContext: () => ({
    fillStyle: '', fillRect() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, stroke() {}, fill() {}, arc() {},
    setTransform() {}, clearRect() {}, save() {}, restore() {},
  }),
});

globalThis.window = globalThis;
globalThis.self = globalThis;
const appended = [];
const makeImage = () => {
  const img = {
    style: {}, naturalWidth: 64, naturalHeight: 64, width: 64, height: 64,
    onload: null, onerror: null, _src: '',
  };
  Object.defineProperty(img, 'src', {
    get() { return this._src; },
    set(v) {
      this._src = v;
      queueMicrotask(() => { if (this.onload) this.onload({ type: 'load', target: this }); });
    },
  });
  return img;
};
globalThis.document = {
  getElementById: id => el(id),
  createElement: tag => (tag === 'img' ? makeImage() : el(tag)),
  createElementNS: (ns, tag) => (tag === 'img' ? makeImage() : el(tag || 'div')),
  body: { ...el('body'), appendChild(c) { appended.push(c); } },
  addEventListener() {},
  querySelectorAll: () => [],
  dataset: {},
};
globalThis.Image = function Image() { return makeImage(); };
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1600;
globalThis.innerHeight = 900;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
if (typeof globalThis.ProgressEvent === 'undefined') {
  globalThis.ProgressEvent = class ProgressEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.lengthComputable = !!init.lengthComputable;
      this.loaded = init.loaded || 0;
      this.total = init.total || 0;
    }
  };
}
let rafCount = 0;
globalThis.requestAnimationFrame = cb => {
  if (++rafCount > 400) return 0;
  return setTimeout(() => cb(performance.now()), 16);
};
if (!globalThis.URL.createObjectURL) globalThis.URL.createObjectURL = () => 'blob:stub';

const realFetch = globalThis.fetch;
globalThis.fetch = (u, o) =>
  realFetch(typeof u === 'string' && u.startsWith('/') ? 'http://localhost:8765' + u : u, o);
const RealRequest = globalThis.Request;
globalThis.Request = class extends RealRequest {
  constructor(input, init) {
    if (typeof input === 'string' && input.startsWith('/')) input = 'http://localhost:8765' + input;
    super(input, init);
  }
};

/* ---- mock window.__app (как после boot $0) ---- */
const THREE = await import('three');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(39.728, 16 / 9, 0.1, 230);
camera.position.set(-0.2507, 1.499, 12.8158);
camera.lookAt(1.4645, 0.86, -7.1003);
camera.updateMatrixWorld(true);
const renderer = {
  domElement: {
    style: {}, addEventListener() {}, removeEventListener() {},
    setPointerCapture() {}, releasePointerCapture() {},
    clientWidth: 1600, clientHeight: 900, getBoundingClientRect: () => ({ width: 1600, height: 900, left: 0, top: 0 }),
    getRootNode: () => globalThis.document,
  },
  capabilities: { getMaxAnisotropy: () => 8, isWebGL2: true },
  getPixelRatio: () => 1, setPixelRatio() {},
  getSize: v => v.set(1600, 900),
};
const yo = x => 4.5 + 0.17 * Math.sin(x * 0.7) + 0.12 * Math.sin(x * 1.7 + 2) + 0.38 * Math.exp(-(((x + 5) / 3) ** 2));
const yr = (x, z) => yo(x) * 0.9 + 0.05 * Math.sin(z * 0.3);
globalThis.__app = {
  scene, camera, renderer, composer: null, settings: {},
  apply() {}, resize() {}, toast: m => console.log('[toast]', m),
  yo, yr, grassGroup: null, pond: null,
};

/* ---- run ---- */
console.log('[harness] importing inject.js ...');
await import('./scene/inject.js');
console.log('[harness] module executed, waiting for models ...');

const t0 = Date.now();
while (!globalThis.__injectReady && Date.now() - t0 < 25000) await new Promise(r => setTimeout(r, 100));
if (!globalThis.__injectReady) { console.error('FAIL: __injectReady never set'); process.exit(1); }

let groups = 0;
try {
  const placed = await Promise.race([
    globalThis.__injectReady,
    new Promise((_, rej) => setTimeout(() => rej(new Error('models timeout')), 25000)),
  ]);
  groups = placed.length;
} catch (e) {
  console.error('FAIL: ready rejected:', e.message || e);
  process.exit(1);
}

let meshes = 0, triangles = 0;
scene.traverse(o => {
  if (o.isMesh && o.geometry) {
    meshes++;
    const g = o.geometry;
    triangles += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3;
  }
});
const picnic = scene.children.find(c => c.type === 'Group' && Math.abs(c.position.x - 3.387) < 1e-6 && Math.abs(c.position.z - 3.55) < 1e-6);
const toggle = appended.find(c => c.id === 'panel-toggle');
console.log('groups placed :', groups, '(want 14)');
console.log('scene children:', scene.children.length);
console.log('meshes        :', meshes, ' tris:', Math.round(triangles));
console.log('picnic group  :', picnic ? 'OK' : 'MISSING', picnic ? ' children=' + picnic.children.length : '');
console.log('panel toggle  :', toggle ? 'OK' : 'MISSING');

const ok = groups === 14 && !!picnic && !!toggle && meshes > 20;
console.log(ok ? 'HARNESS_PASS' : 'HARNESS_FAIL');
process.exit(ok ? 0 : 1);
