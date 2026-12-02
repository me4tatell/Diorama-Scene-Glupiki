/* Дамп истинных bbox/узлов/материалов моделей (загрузка как в сцене). */
const el = (tag = 'div') => ({
  tag, style: {}, dataset: {},
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  appendChild() {}, append() {}, addEventListener() {}, removeEventListener() {},
  setAttribute() {}, getAttribute: () => null, remove() {},
  textContent: '', innerHTML: '', onclick: null,
  getBoundingClientRect: () => ({ width: 1600, height: 900, top: 0, left: 0 }),
  clientWidth: 1600, clientHeight: 900, width: 0, height: 0,
  getContext: () => ({ fillStyle: '', fillRect() {}, save() {}, restore() {} }),
});
globalThis.window = globalThis;
globalThis.self = globalThis;
const makeImage = () => {
  const img = { style: {}, naturalWidth: 64, naturalHeight: 64, onload: null, onerror: null, _src: '' };
  Object.defineProperty(img, 'src', {
    get() { return this._src; },
    set(v) { this._src = v; queueMicrotask(() => this.onload && this.onload({ type: 'load' })); },
  });
  return img;
};
globalThis.document = {
  getElementById: id => el(id),
  createElement: t => (t === 'img' ? makeImage() : el(t)),
  createElementNS: (ns, t) => (t === 'img' ? makeImage() : el(t || 'div')),
  body: el('body'), addEventListener() {}, querySelectorAll: () => [],
};
globalThis.Image = function () { return makeImage(); };
globalThis.addEventListener = () => {};
globalThis.innerWidth = 1600; globalThis.innerHeight = 900;
globalThis.ResizeObserver = class { observe() {} };
globalThis.ProgressEvent = class { constructor(t, i = {}) { Object.assign(this, i); } };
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
globalThis.requestAnimationFrame = () => 0;

const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const files = ['sobaka', 'ptica', 'lyagushka', 'osminog', 'kit',
  'cute_tree', 'curly_tree', 'shroom', 'lantern', 'backpack', 'kochka'];

function fmt(v) { return (Math.round(v * 1000) / 1000); }

for (const f of files) {
  const gltf = await loader.loadAsync('/scene/models/' + f + '.glb');
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  console.log('=== ' + f + ' ===');
  console.log('  local bbox: x[' + fmt(box.min.x) + ',' + fmt(box.max.x) + '] y['
    + fmt(box.min.y) + ',' + fmt(box.max.y) + '] z[' + fmt(box.min.z) + ',' + fmt(box.max.z) + ']');
  console.log('  size: ' + fmt(box.max.x - box.min.x) + ' × ' + fmt(box.max.y - box.min.y)
    + ' × ' + fmt(box.max.z - box.min.z));
  // node TRS (non-identity only) for tilt diagnosis
  root.traverse(o => {
    const p = o.position, r = o.rotation, s = o.scale;
    const hasT = Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) > 1e-6;
    const hasR = Math.abs(r.x) + Math.abs(r.y) + Math.abs(r.z) > 1e-6;
    const hasS = Math.abs(s.x - 1) + Math.abs(s.y - 1) + Math.abs(s.z - 1) > 1e-6;
    if (hasT || hasR || hasS) {
      console.log('  node "' + o.name + '" type=' + o.type
        + ' pos=(' + fmt(p.x) + ',' + fmt(p.y) + ',' + fmt(p.z) + ')'
        + ' rot=(' + fmt(r.x) + ',' + fmt(r.y) + ',' + fmt(r.z) + ')'
        + ' scale=(' + fmt(s.x) + ',' + fmt(s.y) + ',' + fmt(s.z) + ')');
    }
  });
  // materials: map?, vertexColors, color
  root.traverse(o => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m) continue;
      const col = m.color ? '#' + m.color.getHexString() : '-';
      console.log('  mesh "' + o.name + '" mat="' + m.name + '" color=' + col
        + ' map=' + (m.map ? 'Y' : 'n') + ' vertexColors=' + m.vertexColors
        + ' minFilter=' + (m.map ? m.map.minFilter : '-')
        + ' genMips=' + (m.map ? m.map.generateMipmaps : '-')
        + ' mipsAuto=' + (m.map ? String(m.map.mipmapsAutoUpdate) : '-'));
    }
  });
}
console.log('DUMP_DONE');
