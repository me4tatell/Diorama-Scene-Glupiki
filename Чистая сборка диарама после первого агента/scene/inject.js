/* Глюпики — Round3: композиция из Blender, реквизит, персонажи, пикник.
   Модуль подключается после сборки сцены (window.__app). */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/* ---- Совместимость с рендерером scene.html (three r187) ----
   r187 вызывает object.intersectsFrustum(frustum) у самого объекта
   (проходы основного рендера и теней), а в three r164 этого метода нет —
   без патча падает «b.intersectsFrustum is not a function». */
THREE.Object3D.prototype.intersectsFrustum = function () { return true; };
if (THREE.Mesh) {
  THREE.Mesh.prototype.intersectsFrustum = function (frustum) {
    try {
      return frustum && typeof frustum.intersectsObject === 'function'
        ? frustum.intersectsObject(this)
        : true;
    } catch (e) { return true; }
  };
}
/* r187: renderBufferDirect зовёт matrixWorld.determinantAffine() (детерминант
   аффинной части) — в r164 метода нет; для аффинных матриц это = 3×3-минор. */
if (THREE.Matrix4 && !THREE.Matrix4.prototype.determinantAffine) {
  THREE.Matrix4.prototype.determinantAffine = function () {
    const e = this.elements;
    const t = e[0], n = e[4], s = e[8];
    const r = e[1], a = e[5], o = e[9];
    const l = e[2], c = e[6], h = e[10];
    return t * (a * h - o * c) - n * (r * h - o * l) + s * (r * c - a * l);
  };
}
/* Страховки: эти dispose появился в r164 позже/в других классах — глушим. */
if (THREE.Object3D && !THREE.Object3D.prototype.dispose) {
  THREE.Object3D.prototype.dispose = function () {};
}
if (THREE.BufferAttribute && !THREE.BufferAttribute.prototype.dispose) {
  THREE.BufferAttribute.prototype.dispose = function () {};
}

async function getApp() {
  const t0 = performance.now();
  while (!window.__app) {
    if (performance.now() - t0 > 30000) throw new Error('window.__app не появился за 30 с (boot не завершился?)');
    await new Promise(r => setTimeout(r, 40));
  }
  return window.__app;
}

/* видимая ошибка прямо на странице — без консоли */
function fatal(msg) {
  console.error('[inject]', msg);
  try {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:12px;bottom:70px;z-index:99;background:#7a1d1d;'
      + 'color:#fff;padding:10px 14px;border-radius:8px;font:12px/1.45 ui-monospace,monospace;'
      + 'max-width:74vw;white-space:pre-wrap;box-shadow:0 8px 24px rgba(0,0,0,.4)';
    d.textContent = 'inject error: ' + msg;
    document.body.appendChild(d);
  } catch (e) { /* ignore */ }
}
addEventListener('error', e => fatal((e.message || 'error') + (e.filename ? ' @ ' + e.filename + ':' + e.lineno : '')));
addEventListener('unhandledrejection', e => {
  const r = e.reason;
  fatal('rejection: ' + ((r && (r.stack || r.message)) || r));
});

let app;
try {
  app = await getApp();
} catch (e) {
  fatal(e.message || String(e));
  throw e;
}
console.log('[inject] __app ready');
if (!app) throw new Error('window.__app не готов — инъекция отменена');
const { scene, camera, renderer, toast, yr } = app;

/* ---------- камера из Blender + OrbitControls ---------- */
const CAM_POS = new THREE.Vector3(-0.2507, 1.499, 12.8158);
const CAM_LOOK = new THREE.Vector3(1.4645, 0.86, -7.1003);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(CAM_LOOK);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 5;
controls.maxDistance = 55;
controls.maxPolarAngle = Math.PI * 0.53;
controls.update();

document.getElementById('reset').addEventListener('click', () => {
  camera.position.copy(CAM_POS);
  controls.target.copy(CAM_LOOK);
  controls.update();
});

/* ---------- кнопка панели настроек (справа) ---------- */
const toggle = document.createElement('button');
toggle.id = 'panel-toggle';
toggle.type = 'button';
toggle.textContent = '⚙ Настройки';
toggle.title = 'Открыть или закрыть панель настроек';
document.body.appendChild(toggle);
toggle.addEventListener('click', () => document.body.classList.toggle('panel-open'));

/* ---------- материалы моделей ---------- */
const s2l = c => (c <= 0.04045 ? c * 0.0774 : Math.pow((c + 0.055) / 1.055, 2.4));
const near = (a, b) => Math.abs(a - b) < 0.09;

// Правило: [origR, origG, origB, targetHex] — orig в sRGB- или linear-значениях.
function colorRule(m, r) {
  const raw = near(m.color.r, r[0]) && near(m.color.g, r[1]) && near(m.color.b, r[2]);
  const lin = near(m.color.r, s2l(r[0])) && near(m.color.g, s2l(r[1])) && near(m.color.b, s2l(r[2]));
  if (raw || lin) { m.color.setHex(r[3], THREE.SRGBColorSpace); return true; }
  return false;
}
function applyRules(root, rules) {
  const seen = new Set();
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m || !m.color || seen.has(m)) continue;
      seen.add(m);
      for (const r of rules) if (colorRule(m, r)) break;
    }
  });
}
function applyGlaze(root, hex) {
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (m && m.name === 'glaze') {
        m.vertexColors = false;
        m.color.setHex(hex, THREE.SRGBColorSpace);
        m.needsUpdate = true;
      }
    }
  });
}
function tintTree(root) {
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const p = (o.parent && o.parent.name) || '';
    let hex = null;
    if (/Leaf1/.test(p)) hex = 0xaefe81;
    else if (/Leaf2/.test(p)) hex = 0x67ce5a;
    else if (/Trunk/.test(p)) hex = 0x81543d;
    if (hex !== null) {
      o.material = o.material.clone();
      o.material.color.setHex(hex, THREE.SRGBColorSpace);
    }
  });
}
/* r187 генерит мипмапы только при generateMipmaps && mipmapsAutoUpdate;
   у r164-текстур второго свойства нет → текстура с mipmap-фильтром чёрная. */
function fixTexture(tex) {
  if (!tex) return;
  tex.mipmapsAutoUpdate = true;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
}
function fixModelTextures(root) {
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m) continue;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap',
        'aoMap', 'emissiveMap', 'alphaMap', 'specularMap']) fixTexture(m[k]);
    }
  });
}
/* Кочка: поворот из image-4 (q W.987 X−.164) УЖЕ запечён в геометрию GLB —
   повторное применение наклоняло и топило остров. Сажаем плоскость шапки
   горизонтально ТОЛЬКО если наклон настоящий (>2.5°): замер сырого GLB — 1.2°,
   т.е. обычно это no-op. Траву-волоски отсекаем отсевом выбросов. */
function levelKochka(model) {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const topY = box.max.y;
  const hgt = Math.max(1e-6, box.max.y - box.min.y);
  const pts = [];
  const v = new THREE.Vector3(), nv = new THREE.Vector3();
  model.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.normal) return;
    const pos = o.geometry.attributes.position;
    const nrm = o.geometry.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (v.y <= topY - 0.2 * hgt) continue;
      nv.fromBufferAttribute(nrm, i);
      if (nv.y <= 0.5) continue;
      pts.push(v.clone());
    }
  });
  if (pts.length < 60) return;
  const ls = arr => {
    let Sx = 0, Sz = 0, Sy = 0, Sxx = 0, Szz = 0, Sxz = 0, Sxy = 0, Szy = 0, Sy1 = 0;
    for (const p of arr) {
      Sx += p.x; Sz += p.z; Sy += p.y;
      Sxx += p.x * p.x; Szz += p.z * p.z; Sxz += p.x * p.z;
      Sxy += p.x * p.y; Szy += p.z * p.y; Sy1 += p.y;
    }
    const m = arr.length;
    const A = [[Sxx, Sxz, Sx], [Sxz, Szz, Sz], [Sx, Sz, m]];
    const B = [Sxy, Szy, Sy1];
    for (let i = 0; i < 3; i++) {
      let p = i;
      for (let r = i + 1; r < 3; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]]; [B[i], B[p]] = [B[p], B[i]];
      if (Math.abs(A[i][i]) < 1e-12) return null;
      for (let r = i + 1; r < 3; r++) {
        const f = A[r][i] / A[i][i];
        for (let c = i; c < 3; c++) A[r][c] -= f * A[i][c];
        B[r] -= f * B[i];
      }
    }
    const sol = [0, 0, 0];
    for (let i = 2; i >= 0; i--) {
      let s = B[i];
      for (let c = i + 1; c < 3; c++) s -= A[i][c] * sol[c];
      sol[i] = s / A[i][i];
    }
    return sol;
  };
  let f = ls(pts), cur = pts;
  if (!f) return;
  for (let it = 0; it < 4; it++) {
    const keep = cur.filter(p => Math.abs(p.y - (f[0] * p.x + f[1] * p.z + f[2])) < 0.035);
    if (keep.length < 40 || keep.length === cur.length) break;
    cur = keep;
    f = ls(cur);
    if (!f) return;
  }
  const n = new THREE.Vector3(-f[0], 1, -f[1]).normalize();
  const cn = Math.max(-1, Math.min(1, n.y));
  const tilt = Math.acos(cn) * 180 / Math.PI;
  if (tilt < 2.5) return; // шапка уже горизонтально
  const axis = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0));
  if (!(axis.lengthSq() > 1e-8)) return;
  axis.normalize();
  model.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, Math.acos(cn)));
  console.log('[kochka] leveled ' + tilt.toFixed(1) + 'd');
}

/* Ночной свет глаз: гlint-глаза на unlit-материалах светятся в темноте.
   Гасим emissive и переводим basic → standard, чтобы ночью были тёмными. */
function dimEyes(model) {
  model.traverse(o => {
    if (!o.isMesh || !o.material) return;
    let chain = '', n = o;
    while (n) { chain += ' ' + (n.name || ''); n = n.parent; }
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const names = list.map(m => (m.name || '')).join(' ');
    if (!/eye|glint|pupil/i.test(chain + ' ' + names)) return;
    const out = list.map(m => {
      if (m.emissive) { m.emissive.setHex(0); m.emissiveIntensity = 0; }
      if (m.isMeshBasicMaterial) {
        return new THREE.MeshStandardMaterial({
          color: m.color.clone(), roughness: 0.35, metalness: 0,
        });
      }
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
}

/* Деформационный изгиб к мышке: вершины верха сдвигаются по квадратичной
   кривой на uBend (в локальных единицах модели). */
function addBend(model, y0, H) {
  const uBend = { value: new THREE.Vector2(0, 0) };
  const seen = new Set();
  model.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      m.onBeforeCompile = shader => {
        shader.uniforms.uBend = uBend;
        shader.vertexShader = 'uniform vec2 uBend;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n'
          + 'float bh = clamp((position.y - (' + y0.toFixed(4) + ')) / ' + H.toFixed(4) + ', 0.0, 1.0);\n'
          + 'float bk = bh * bh;\n'
          + 'transformed.x += uBend.x * bk;\n'
          + 'transformed.z += uBend.y * bk;');
      };
      m.customProgramCacheKey = () => 'bend1';
      m.needsUpdate = true;
    }
  });
  return uBend;
}

function tintBackpack(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    let m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || !m.name) return;
    const n = (o.geometry && o.geometry.attributes.position) ? o.geometry.attributes.position.count : 0;
    let hex = null;
    if (m.name === '_001') hex = n > 4000 ? 0x2f9e46 : (n > 2000 ? 0xff5c65 : 0x2f9e46);
    else if (m.name === 'lock') hex = 0xf4c83a;
    else if (m.name === 'paper') hex = 0xf4c83a;
    else if (m.name === 'b1') hex = 0xe94f5e;
    else if (m.name === 'b1_001') hex = 0x28b060;
    else if (m.name === 'b1_002') hex = 0x7fd02f;
    if (hex !== null) {
      const c = m.clone();
      c.color.setHex(hex, THREE.SRGBColorSpace);
      o.material = c;
    }
  });
}

/* ---------- взгляд персонажей за курсором (лёгкий) ---------- */
const gazeChars = [];
let shroomRef = null, lanternRef = null, kitRef = null, kochkaRef = null, frogRef = null;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function setupEyes(model) {
  const named = [];
  model.traverse(o => { if (o.name && /^eye_/i.test(o.name)) named.push(o); });
  if (named.length) {
    const groups = new Map();
    for (const o of named) {
      let p = o.parent, skip = false;
      while (p && p !== model) { if (named.includes(p)) { skip = true; break; } p = p.parent; }
      if (!skip) groups.set(o, true);
    }
    const pivots = [];
    const center = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
    for (const g of groups.keys()) {
      const pivot = new THREE.Group();
      pivot.userData.gaze = true;
      const wp = new THREE.Vector3();
      g.getWorldPosition(wp);
      // пивот должен жить в ЛОКАЛЬНЫХ координатах родителя, иначе глаза улетают
      pivot.position.copy(g.parent.worldToLocal(wp));
      g.parent.add(pivot);
      pivot.attach(g);
      pivot.userData.center = center.clone();
      // начальные углы пивота (иначе undefined → NaN → глаза исчезают)
      pivots.push({ pivot, side: pivot.position.x >= 0 ? 1 : -1, by: 0, bx: 0 });
    }
    return pivots;
  }
  // fallback: тёмные маленькие глаза-сетки (лапы исключаются по высоте)
  const smalls = [];
  model.traverse(o => {
    if (!o.isMesh || !o.geometry || o.geometry.attributes.position.count > 180) return;
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox;
    const h = b.max.y - b.min.y;
    if (h <= 0.16) smalls.push({ o, c: b.getCenter(new THREE.Vector3()) });
  });
  const box = new THREE.Box3().setFromObject(model);
  const cy = box.min.y + (box.max.y - box.min.y) * 0.55;
  const eyes = smalls
    .filter(s => s.c.y > cy && s.c.z > -0.05)
    .sort((a, b) => Math.abs(b.c.x) - Math.abs(a.c.x));
  const left = eyes.find(s => s.c.x < 0), right = eyes.find(s => s.c.x >= 0);
  if (left && right && Math.abs(right.c.x - left.c.x) > 0.12) {
    const center = new THREE.Vector3();
    model.getWorldPosition(center);
    return [left, right].map(s => {
      const pivot = new THREE.Group();
      pivot.userData.gaze = true;
      const wp = new THREE.Vector3();
      s.o.getWorldPosition(wp);
      pivot.position.copy(s.o.parent.worldToLocal(wp));
      s.o.parent.add(pivot);
      pivot.attach(s.o);
      pivot.userData.center = center;
      return { pivot, side: s.c.x >= 0 ? 1 : -1, by: 0, bx: 0 };
    });
  }
  return [];
}

/* ---------- пикник (ковёр и вещи — только из scene.js Round-2) ---------- */
const BCX = 3.387, BCZ = 3.55, BRX = 0.94, BRZ = 1.15;
const surf = (lx, lz) => yr(BCX + lx, BCZ + lz);
const surfY = (lx, lz) => surf(lx, lz) + 0.018;

const picnic = new THREE.Group();
picnic.position.set(BCX, 0, BCZ);
scene.add(picnic);

function buildBlanket() {
  const RINGS = 8, SEG = 56;
  const pos = [], uv = [], idx = [];
  const h0 = surf(0, 0) + 0.016;
  pos.push(0, h0, 0); uv.push(0.5, 0.5);
  for (let r = 1; r <= RINGS; r++) {
    const rr = r / RINGS;
    for (let s = 0; s < SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      const lx = Math.cos(a) * BRX * rr;
      const lz = Math.sin(a) * BRZ * rr;
      pos.push(lx, surf(lx, lz) + 0.016, lz);
      uv.push((lx / BRX) * 0.5 + 0.5, (lz / BRZ) * 0.5 + 0.5);
    }
  }
  for (let s = 0; s < SEG; s++) idx.push(0, 1 + ((s + 1) % SEG), 1 + s);
  for (let r = 1; r < RINGS; r++) {
    const a0 = 1 + (r - 1) * SEG, b0 = 1 + r * SEG;
    for (let s = 0; s < SEG; s++) {
      const s1 = (s + 1) % SEG;
      idx.push(a0 + s, a0 + s1, b0 + s, a0 + s1, b0 + s1, b0 + s);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (geo.attributes.normal.getY(0) < 0) {
    const ix = geo.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    geo.index.needsUpdate = true;
    geo.computeVertexNormals();
  }
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff8ec'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(222,72,56,.88)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(i * 64, 0, 32, 256);
    ctx.fillRect(0, i * 64, 256, 32);
  }
  ctx.fillStyle = 'rgba(180,40,30,.35)';
  for (let i = 0; i < 8; i++) { ctx.fillRect(i * 32, 0, 1, 256); ctx.fillRect(0, i * 32, 256, 1); }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.2, 3.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.mipmapsAutoUpdate = true;
  tex.generateMipmaps = true;
  const clothTopMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: tex, roughness: 0.96, metalness: 0, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, clothTopMat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

function buildPicnic() {
  const out = [];
  out.push(buildBlanket());

  // корзина + салфетка
  const basket = new THREE.Group();
  const wicker = new THREE.MeshStandardMaterial({ color: 0xc98a4b, roughness: 0.88 });
  const wickerDark = new THREE.MeshStandardMaterial({ color: 0xa76a35, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.3, 24, 1, false), wicker);
  body.position.y = 0.16; basket.add(body);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.022, 8, 28), wickerDark);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.31; basket.add(rim);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.018, 6, 24, Math.PI), wickerDark);
  handle.position.y = 0.31; basket.add(handle);
  const napkin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xf6ead8, roughness: 0.95 }));
  napkin.position.y = 0.315; basket.add(napkin);
  basket.position.set(-0.40, surfY(-0.40, -0.10), -0.10);
  basket.rotation.y = 0.25;
  out.push(basket);

  // тарелка с тортом, глазурью и вишней
  const px = 0.02, pz = 0.45, py = surfY(px, pz);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.03, 28),
    new THREE.MeshStandardMaterial({ color: 0xf3f4ef, roughness: 0.35 }));
  plate.position.set(px, py + 0.015, pz); out.push(plate);
  const cake = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 24),
    new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.75 }));
  cake.position.set(px, py + 0.1, pz); out.push(cake);
  const icing = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.05, 24),
    new THREE.MeshStandardMaterial({ color: 0xf6e3e5, roughness: 0.55 }));
  icing.position.set(px, py + 0.19, pz); out.push(icing);
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xd22f37, roughness: 0.3 }));
  cherry.position.set(px, py + 0.24, pz); out.push(cherry);

  // яблоки
  const apple = (x, z, col) => {
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.42 }));
    a.scale.y = 0.92;
    a.position.set(x, surfY(x, z) + 0.115 * 0.92, z);
    a.rotation.y = x * 5;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.06, 6),
      new THREE.MeshStandardMaterial({ color: 0x6a4326, roughness: 0.9 }));
    stem.position.set(x, surfY(x, z) + 0.115 * 0.92 + 0.11, z);
    out.push(a, stem);
  };
  apple(-0.52, 0.55, 0xe85b4a);
  apple(-0.28, 0.72, 0xf4b338);
  apple(0.42, 0.62, 0xe85b4a);

  // кружки
  const cup = (x, z, col) => {
    const c = new THREE.Group();
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.062, 0.13, 20),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.3 }));
    mug.position.y = 0.065; c.add(mug);
    const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.012, 18),
      new THREE.MeshStandardMaterial({ color: 0x4a2d1a, roughness: 0.6 }));
    coffee.position.y = 0.122; c.add(coffee);
    c.position.set(x, surfY(x, z), z);
    out.push(c);
  };
  cup(-0.62, 0.18, 0xffe082);
  cup(0.36, 0.24, 0xa8dff7);

  for (const o of out) {
    o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    picnic.add(o);
  }
}
buildPicnic();

/* ---------- персонажи ---------- */
const CHARS = [
  // posy пересчитан по истИнНЫМ bbox (ymin≈0): дно на траве, не в воздухе
  { file: 'sobaka.glb', pos: [-2.406, 0.161, -1.853], s: 0.85, yaw: 1.15,
    rules: [[0.939, 0.896, 0.815, 0xfcfcfb], [0.366, 0.184, 0.107, 0xeb2d32]], gaze: 1 },
  { file: 'sobaka.glb', pos: [5.404, 0.446, 2.026], s: 0.64, yaw: -0.85,
    rules: [[0.939, 0.896, 0.815, 0xfcfcfb], [0.366, 0.184, 0.107, 0xef7d22]], gaze: 1 },
  // глюпики: равномерный масштаб, +5% к прошлому раунду
  { file: 'ptica.glb', pos: [3.582, 0.441, -0.352], s: [0.65, 0.65, 0.65], yaw: 0.16,
    rules: [[0.223, 0.468, 0.397, 0xe4688e], [1.0, 0.947, 0.863, 0xfcfcfb]], gaze: 1 },
  { file: 'ptica.glb', pos: [4.899, 0.455, 0.253], s: [0.65, 0.65, 0.65], yaw: -0.05,
    rules: [[0.223, 0.468, 0.397, 0x5c59c2], [1.0, 0.947, 0.863, 0xfcfcfb]], gaze: 1 },
  // вода y=0.028: кит и осминог — дно ниже поверхности; лягушка +5%.
  // posy лягушки уточняется в ready() по плоской зелёной части кочки (без травинок)
  { file: 'lyagushka.glb', pos: [-0.47, 0.12, 6.85], s: 0.368, yaw: 0,
    glaze: 0x6cb953, gaze: 1 },
  { file: 'osminog.glb', pos: [-1.76, -0.06, 6.63], s: 0.848, yaw: 0.355,
    glaze: 0xe2687c, gaze: 1 },
  { file: 'kit.glb', pos: [0.85, -0.12, 6.64], s: 0.43, yaw: -Math.PI * 0.72,
    rules: [[0.283, 0.485, 0.451, 0x82acee]], gaze: 1 },
];

/* ---------- статичный реквизит ---------- */
const PROPS = [
  // «деревья сплюснуты по вертикали» → равномерный масштаб (дно ymin=0 не двигаем)
  { file: 'cute_tree.glb', pos: [-5.062, 2.051, -18.283], s: [1.54, 1.54, 1.54], yaw: 0, tree: 1 },
  { file: 'curly_tree.glb', pos: [1.432, 5.661, -29.209], s: [7.36, 7.36, 7.36], yaw: 0 },
  { file: 'cute_tree.glb', pos: [21.079, 1.39, -25.839], s: [0.61, 0.61, 0.61], yaw: 0, tree: 1 },
  { file: 'shroom.glb', pos: [5.253, -0.03, -0.728], s: 0.938, yaw: 0 },
  // фонарик: верх конструкции входит в край шляпки («палкой воткнут в гриб»)
  { file: 'lantern.glb', pos: [2.5, 2.4, 0.95], s: 1.25, yaw: -Math.PI / 2 },
  { file: 'backpack.glb', pos: [5.815, 0.473, 2.685], s: 0.92, yaw: -0.35, backpack: 1 },
  // НОВАЯ кочка: плоская зелёная часть y=0.140, травинки до 0.403, дно −0.415.
  // +10% к прошлому (0.82→0.90) и выше: плоскость на 0.13 над водой (0.028)
  { file: 'kochka.glb', pos: [-0.471, 0.004, 6.869], s: 0.90, yaw: 0, kochka: 1 },
];

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

function place(cfg) {
  return loader.loadAsync('/scene/models/' + cfg.file).then(gltf => {
    const model = gltf.scene;
    model.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    if (cfg.rules) applyRules(model, cfg.rules);
    if (cfg.glaze) applyGlaze(model, cfg.glaze);
    if (cfg.tree) tintTree(model);
    if (cfg.backpack) tintBackpack(model);
    if (cfg.kochka) levelKochka(model);
    fixModelTextures(model);
    const sc = cfg.s;
    if (Array.isArray(sc)) model.scale.set(sc[0], sc[1], sc[2]);
    else model.scale.setScalar(sc);
    const group = new THREE.Group();
    const look = new THREE.Group();
    group.add(look);
    look.add(model);
    group.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    group.rotation.y = cfg.yaw || 0;
    scene.add(group);
    if (cfg.file === 'shroom.glb') shroomRef = model;
    else if (cfg.file === 'lantern.glb') lanternRef = group;
    else if (cfg.file === 'kit.glb') kitRef = group;
    else if (cfg.file === 'kochka.glb') kochkaRef = model;
    else if (cfg.file === 'lyagushka.glb') frogRef = group;
    group.updateMatrixWorld(true);
    if (cfg.gaze) {
      dimEyes(model);
      const eyes = setupEyes(model);
      const box = new THREE.Box3().setFromObject(model);
      const h = box.max.y - box.min.y;
      const sc = Array.isArray(cfg.s) ? cfg.s[1] : cfg.s;
      const y0l = (box.min.y - cfg.pos[1]) / sc;
      const Hl = h / sc;
      const bend = addBend(model, y0l, Hl);
      gazeChars.push({
        look, eyes, bend, H: Hl,
        yaw: cfg.yaw || 0,
        water: (cfg.file === 'osminog.glb' || cfg.file === 'kit.glb') ? 1 : 0,
        x: cfg.pos[0], z: cfg.pos[2],
        headY: box.max.y - h * 0.15,
        cy: 0, cp: 0, jt: -1, wob: 0, wobA: 0,
        eyx: 0, eyy: 0, ux: 0, uy: -0.7,
        iT: 2 + Math.random() * 3, iTgt: 0, iYaw: 0, ph: Math.random() * 9,
      });
    }
    return group;
  });
}

/* Фонарик вставляем ПОСЛЕ загрузки гриба: лучом находим край шляпки
   и середину её оболочки на z=0.95, верх «палки» — внутрь оболочки. */
function adjustLantern() {
  try {
    if (!shroomRef || !lanternRef) return;
    const z = lanternRef.position.z;
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0);
    let edgeX = null;
    for (let x = 2.0; x <= 3.6; x += 0.04) {
      ray.set(new THREE.Vector3(x, 10, z), down);
      if (ray.intersectObject(shroomRef, true).length) { edgeX = x; break; }
    }
    if (edgeX === null) { console.warn('[lantern] cap edge not found'); return; }
    const xt = edgeX + 0.22;
    ray.set(new THREE.Vector3(xt, 10, z), down);
    const topHit = ray.intersectObject(shroomRef, true)[0];
    ray.set(new THREE.Vector3(xt, -4, z), up);
    const botHit = ray.intersectObject(shroomRef, true)[0];
    if (!topHit) return;
    const topY = topHit.point.y;
    const botY = (botHit && botHit.point.y < topY - 0.02) ? botHit.point.y : topY - 0.35;
    const mid = (topY + botY) / 2;
    lanternRef.position.x = xt - 0.595;   // вылет «палки» 0.476×1.25 по +x
    lanternRef.position.y = mid - 0.665 * 1.25;
    lanternRef.position.z = z;
    console.log('[lantern] edge=' + edgeX.toFixed(2) +
      ' shell=[' + botY.toFixed(2) + ',' + topY.toFixed(2) + ']' +
      ' pos=' + lanternRef.position.toArray().map(n => n.toFixed(2)).join(','));
  } catch (e) { console.warn('[lantern] adjust failed', e); }
}

/* Лягушка — на ПЛОСКУЮ зелёную часть кочки: сетка лучей вокруг её xz,
   мода высот (верхний регион) — травинки тонкие и в моду не попадают. */
function settleFrog() {
  try {
    if (!frogRef || !kochkaRef) return;
    const x = frogRef.position.x, z = frogRef.position.z;
    const ray = new THREE.Raycaster();
    const ys = [];
    for (let ix = -2; ix <= 2; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        ray.set(new THREE.Vector3(x + ix * 0.05, 10, z + iz * 0.05), new THREE.Vector3(0, -1, 0));
        for (const h of ray.intersectObject(kochkaRef, true)) {
          const y = Math.round(h.point.y * 100) / 100;
          if (y > 0.03 && y < 0.35) ys.push(y); // только верхний ярус (плоскость/травинки)
        }
      }
    }
    if (ys.length < 5) return;
    const cnt = new Map();
    for (const y of ys) cnt.set(y, (cnt.get(y) || 0) + 1);
    let bestY = null, bestC = 0;
    for (const [y, c] of cnt) if (c > bestC) { bestC = c; bestY = y; }
    if (bestY == null) return;
    frogRef.position.y = bestY - 0.01;
    console.log('[frog] settled on flat green y=' + bestY.toFixed(3) + ' (hits=' + ys.length + ')');
  } catch (e) { console.warn('[frog] settle failed', e); }
}

console.log('[inject] picnic built');
const ready = Promise.all([...CHARS, ...PROPS].map(place))
  .then(groups => {
    console.log('[inject] models placed:', groups.length);
    adjustLantern();
    settleFrog();
    toast('Готово: реквизит, персонажи и пикник расставлены');
    return groups;
  });
window.__injectReady = ready;
ready
  .catch(err => { console.error(err); fatal('Ошибка загрузки моделей: ' + (err && err.message || err)); toast('Ошибка загрузки моделей: ' + (err && err.message || err)); });

/* ---------- теплота света, Bloom, блюр отражений ---------- */
const lightBase = [];
try {
  scene.traverse(o => { if (o.isLight && o.color) lightBase.push({ light: o, color: o.color.clone() }); });
} catch (e) { console.warn('[inject] lights not found', e); }
const warmState = { k: 0.35 };
/* База «нейтральных» цветов сама обновляется: если свет перекрасило
   приложение (время суток, север), мы это видим и греем уже его свежий цвет. */
function applyWarmth(k) {
  warmState.k = k;
  const m = k >= 0 ? [1.10, 0.97, 0.80] : [0.82, 0.91, 1.12];
  const f = Math.min(1, Math.abs(k)) * 0.85;
  const t = new THREE.Color();
  for (const b of lightBase) {
    const cur = b.light.color;
    if (!(b.applied && cur.getHex() === b.applied.getHex())) b.color.copy(cur);
    t.setRGB(b.color.r * m[0], b.color.g * m[1], b.color.b * m[2]);
    cur.copy(b.color).lerp(t, f);
    b.applied = cur.clone();
  }
}
function lightsDrifted() {
  for (const b of lightBase) {
    if (!(b.applied && b.light.color.getHex() === b.applied.getHex())) return true;
  }
  return false;
}

let bloomPass = null;
try {
  bloomPass = ((app.composer && app.composer.passes) || [])
    .find(p => p && p.compositeMaterial && p.compositeMaterial.uniforms &&
      p.compositeMaterial.uniforms.bloomStrength && typeof p.strength === 'number') || null;
} catch (e) { /* нет composer — нет ползунка */ }
if (!bloomPass) console.warn('[inject] bloom pass not found');
if (bloomPass) {
  // «матовое свечение в воздух»: низкий порог (светящиеся поверхности, а не
  // только кромки), широкий радиус, мягкий переход
  bloomPass.threshold = 0.75;
  bloomPass.radius = 0.9;
  bloomPass.strength = 0.05; // по умолчанию — 0.05 (по запросу)
  if (bloomPass.highPassUniforms) {
    bloomPass.highPassUniforms.luminosityThreshold.value = 0.75;
    bloomPass.highPassUniforms.smoothWidth.value = 0.35;
  }
}

let waterUniforms = null;
function patchWater() {
  try {
    const pond = app.pond;
    if (!pond || !pond.parent || !pond.parent.children) return;
    const water = pond.parent.children.find(c =>
      c !== pond && c.material && c.material.uniforms &&
      c.material.uniforms.rippleStrength && typeof c.material.fragmentShader === 'string');
    if (!water) return;
    const mat = water.material;
    if (mat.fragmentShader.indexOf('reflBlur') >= 0) { waterUniforms = mat.uniforms; return; }
    const decl = 'uniform float rippleStrength;';
    if (mat.fragmentShader.indexOf(decl) < 0) return;
    // Размытие отражения ПРОПОРЦИОНАЛЬНО производной uv (fwidth): у горизонта
    // (дальние объекты) footprint большой → blur большой, ближний — почти без
    // blur. Никаких фиксированных сдвигов — иначе «каша» и полосы.
    mat.fragmentShader = mat.fragmentShader
      .replace(decl, decl + 'uniform float reflBlur;')
      .replace('vec3 reflected=texture2D(tDiffuse,uv).rgb;',
        'vec2 bpx=fwidth(uv)*(0.8+2.2*reflBlur);'
        + 'vec3 reflected=texture2D(tDiffuse,uv).rgb*.28'
        + '+texture2D(tDiffuse,uv+vec2(bpx.x,0.)).rgb*.18'
        + '+texture2D(tDiffuse,uv-vec2(bpx.x,0.)).rgb*.18'
        + '+texture2D(tDiffuse,uv+vec2(0.,bpx.y)).rgb*.18'
        + '+texture2D(tDiffuse,uv-vec2(0.,bpx.y)).rgb*.18;')
      .replace('float sheen=pow(max(0.0,sin(p.x*4.0+p.y*17.0-time*.45)),34.0)*.065;',
        'float sheen=pow(max(0.0,sin(p.x*4.0+p.y*17.0-time*.45)),34.0)*.004;');
    mat.uniforms.reflBlur = { value: 1.0 };
    mat.needsUpdate = true;
    waterUniforms = mat.uniforms;
    console.log('[inject] water reflection blur patched');
  } catch (e) { console.warn('[inject] water patch skipped', e); }
}
patchWater();

function addSliderRow(afterId, id, title, min, max, step, val) {
  try {
    const ref = document.getElementById(afterId);
    if (!ref || typeof ref.closest !== 'function') return null;
    const lab = ref.closest('label');
    if (!lab || !lab.parentNode || !document.createElement) return null;
    const row = document.createElement('label');
    row.innerHTML = title + ' <output id="' + id + '-value"></output>'
      + '<input id="' + id + '" type="range" min="' + min + '" max="' + max
      + '" step="' + step + '" value="' + val + '">';
    lab.parentNode.insertBefore(row, lab.nextSibling);
    return document.getElementById(id);
  } catch (e) { return null; }
}

const warmIn = addSliderRow('saturation', 'warmth', 'Теплота света', -100, 100, 1, 35);
if (warmIn) {
  const out = document.getElementById('warmth-value');
  const sync = () => {
    const k = (+warmIn.value) / 100;
    if (out) out.textContent = (k >= 0 ? '+' : '') + Math.round(k * 100);
    applyWarmth(k);
  };
  warmIn.addEventListener('input', sync);
  sync();
}
if (bloomPass) {
  const bIn = addSliderRow('bloom', 'bloomStrength', 'Сила свечения', 0, 3, 0.05, bloomPass.strength);
  if (bIn) {
    const out = document.getElementById('bloomStrength-value');
    const sync = () => {
      bloomPass.strength = (+bIn.value);
      if (out) out.textContent = (+bIn.value).toFixed(2);
    };
    bIn.addEventListener('input', sync);
    sync();
  }
}

/* ---------- цикл: обзор + взгляд ---------- */
const mouse = { x: 0, y: 0, act: 0, tgt: 0 };
addEventListener('pointermove', e => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = -((e.clientY / innerHeight) * 2 - 1);
  mouse.tgt = 1;
}, { passive: true });
document.addEventListener('pointerleave', () => { mouse.tgt = 0; });
addEventListener('blur', () => { mouse.tgt = 0; });

/* ---------- подпрыгивание по клику (короткий тап, не вращение камеры) ---------- */
let downXY = null;
addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; });
addEventListener('pointerup', e => {
  if (!downXY) return;
  const moved = Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]);
  downXY = null;
  if (moved > 6) return;
  if (e.target && typeof e.target.closest === 'function' &&
      e.target.closest('#panel, header, #panel-toggle, button, input, label, a')) return;
  const nx = (e.clientX / innerWidth) * 2 - 1;
  const ny = -((e.clientY / innerHeight) * 2 - 1);
  let best = null, bestD = 0.45;
  const aspect = innerWidth / innerHeight;
  for (const g of gazeChars) {
    _v.set(g.x, g.headY, g.z).project(camera);
    const d = Math.hypot((_v.x - nx) * aspect, _v.y - ny);
    if (d < bestD) { bestD = d; best = g; }
  }
  if (!best) return;
  if (best.water) best.wob = 0.0001;          // водные — упругое покачивание
  else if (best.jt < 0) best.jt = 0;          // суша и лягушка — прыжок
});

/* ---------- редкие частички по ветру (пыльца) ---------- */
const motes = { list: [], inited: false };
function respawnMote(p, initial) {
  p.x = -14 + Math.random() * 30;
  p.y = 0.4 + Math.random() * 4.2;
  p.z = -10 + Math.random() * 24;
  p.life = initial ? Math.random() * p.dur : 0;
  p.dur = 7 + Math.random() * 10;
}
function ensureMotes() {
  if (motes.inited) return;
  motes.inited = true;
  const geo = new THREE.SphereGeometry(1, 6, 5);
  for (let i = 0; i < 30; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff2cf, transparent: true, opacity: 0, depthWrite: true,
    });
    const m = new THREE.Mesh(geo, mat);
    m.scale.setScalar(0.014 + Math.random() * 0.026);
    m.visible = false;
    scene.add(m);
    const p = { m, x: 0, y: 0, z: 0, ph: Math.random() * 99, life: 0, dur: 10 };
    respawnMote(p, true);
    motes.list.push(p);
  }
}
function motesUpdate(dt, t) {
  ensureMotes();
  const wind = 0.4 + 0.9 * ((app.settings && app.settings.wind) || 0.5);
  const tod = (app.settings && app.settings.timeOfDay);
  const dayF = (tod === undefined || tod >= 7 && tod <= 19) ? 1 : 0.2;
  for (const p of motes.list) {
    p.life += dt;
    if (p.life > p.dur) respawnMote(p, false);
    const k = p.life / p.dur;
    const fade = k < 0.2 ? k / 0.2 : (k > 0.75 ? (1 - k) / 0.25 : 1);
    p.x += (0.55 * wind + Math.sin(t * 0.7 + p.ph) * 0.12) * dt;
    p.z += (0.22 * wind + Math.cos(t * 0.55 + p.ph * 1.7) * 0.14) * dt;
    p.y += Math.sin(t * 0.9 + p.ph * 2.3) * 0.1 * dt + 0.035 * dt;
    if (p.x > 17) p.x = -14;
    if (p.z > 15) p.z = -11;
    if (p.y > 5) p.y = 0.4;
    p.m.position.set(p.x, p.y, p.z);
    p.m.material.opacity = 0.38 * dayF * Math.max(0, fade);
    p.m.visible = p.m.material.opacity > 0.01;
  }
}

/* ---------- солнце на небе ---------- */
const sunDisc = new THREE.Mesh(
  new THREE.SphereGeometry(6, 24, 16),
  new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false, toneMapped: false }));
sunDisc.visible = false;
sunDisc.frustumCulled = false;
scene.add(sunDisc);
const _sunP = new THREE.Vector3(), _sunT = new THREE.Vector3(), _sunF = new THREE.Vector3();
function updateSunDisc() {
  let sun = null, best = -1;
  for (const b of lightBase) {
    const l = b.light;
    if (l.isDirectionalLight && l.intensity > best) { best = l.intensity; sun = l; }
  }
  if (!sun) return;
  sun.getWorldPosition(_sunP);
  (sun.target || sun).getWorldPosition(_sunT);
  _sunP.sub(_sunT);
  if (_sunP.lengthSq() < 1e-6) return;
  _sunP.normalize();
  // Свет у нас «за спиной камеры» (позиция −11,18,9 при взгляде в −z) —
  // физический диск был бы вне кадра. Держим истинную высоту солнца,
  // но азимут зажимаем в ±22° от взгляда камеры, высоту — до 14°,
  // чтобы диск всегда был виден в кадре.
  camera.getWorldDirection(_sunF);
  _sunF.y = 0;
  if (_sunF.lengthSq() < 1e-6) return;
  _sunF.normalize();
  const elev = Math.max(-0.02, Math.min(0.242, _sunP.y)); // ≤ ~14°
  let aS = Math.atan2(_sunP.z, _sunP.x);
  const aF = Math.atan2(_sunF.z, _sunF.x);
  let da = aS - aF;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  const maxA = 22 * Math.PI / 180;
  if (Math.abs(da) > maxA) aS = aF + Math.sign(da) * maxA;
  const hComp = Math.sqrt(Math.max(0, 1 - elev * elev));
  _sunP.set(Math.cos(aS) * hComp, elev, Math.sin(aS) * hComp);
  _sunP.multiplyScalar(260).add(_sunT);
  sunDisc.position.copy(_sunP);
  sunDisc.visible = _sunP.y > 6; // ночью прячем
}

/* ---------- фонтан у кита (изредка) ---------- */
const spout = { next: 4, t: -1, parts: [], group: null };
function ensureSpout() {
  if (spout.group || !kitRef) return;
  const g = new THREE.Group();
  g.position.set(0, 0.56, 0); // верх спины: bbox кита 1.379 × масштаб 0.41
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.028 + Math.random() * 0.035, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false;
    g.add(m);
    spout.parts.push({ m, v: new THREE.Vector3() });
  }
  kitRef.add(g);
  spout.group = g;
}
function spoutTrigger() {
  ensureSpout();
  if (!spout.group) return;
  spout.t = 0;
  for (const p of spout.parts) {
    p.v.set((Math.random() - 0.5) * 0.5, 1.2 + Math.random() * 0.9, (Math.random() - 0.5) * 0.5);
    p.m.position.set(0, 0, 0);
    p.m.visible = true;
  }
}
function spoutUpdate(dt) {
  if (!spout.group) { ensureSpout(); if (!spout.group) return; }
  spout.next -= dt;
  if (spout.t < 0 && spout.next <= 0) { spoutTrigger(); spout.next = 6 + Math.random() * 7; }
  if (spout.t < 0) return;
  spout.t += dt;
  const DUR = 1.5;
  if (spout.t >= DUR) {
    spout.t = -1;
    for (const p of spout.parts) { p.m.visible = false; p.m.material.opacity = 0; }
    return;
  }
  const t = spout.t;
  const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / (DUR - 0.15);
  for (const p of spout.parts) {
    p.m.position.set(p.v.x * t, p.v.y * t - 1.2 * t * t, p.v.z * t);
    p.m.material.opacity = 0.85 * Math.max(0, fade);
  }
}

const _v = new THREE.Vector3();
let last = performance.now();
function tick() {
  requestAnimationFrame(tick);
  controls.update();
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  try {
    // свет перекрасило приложение (время/север) — теплота наносится заново
    if (lightBase.length && lightsDrifted()) applyWarmth(warmState.k);
    // отражение в воде: радиус задаётся в пикселях (fwidth), следим за DoF
    if (waterUniforms && waterUniforms.reflBlur) {
      waterUniforms.reflBlur.value = 0.5 + 1.5 * ((app.settings && app.settings.farBlur) || 0);
    }
    spoutUpdate(dt);
    motesUpdate(dt, now * 0.001);
    updateSunDisc();
  } catch (e) { /* не даём уронить взгляд и анимации */ }
  mouse.act += (mouse.tgt - mouse.act) * (1 - Math.exp(-dt * 2));
  const tSec = now * 0.001;
  for (const g of gazeChars) {
    _v.set(g.x, g.headY, g.z).project(camera);
    const dx = mouse.x - _v.x;
    const dy = mouse.y - _v.y;
    // СИЛА — гауссово поле вокруг курсора (σ≈90px): максимум, когда курсор
    // на персонаже, затухает к ~250px, у краёв кадра ≈0.
    const px = dx * innerWidth * 0.5, py = dy * innerHeight * 0.5;
    const dpx = Math.hypot(px, py);
    const field = mouse.act * Math.exp(-(dpx * dpx) / 8100);
    // НАПРАВЛЕНИЕ к мышке — гладко запаздывает; при наезде курсора на
    // персонажа сохраняется последнее (сила от этого max, направление не дёргается)
    if (dpx > 26) {
      const kd = 1 - Math.exp(-dt * 4);
      g.ux += (px / dpx - g.ux) * kd;
      g.uy += (py / dpx - g.uy) * kd;
    }
    const rate = 1 - Math.exp(-dt * 2.4); // одно мягкое запаздывание, без переключений
    const tYaw = clamp(g.ux, -1, 1) * field * 0.45;
    const tPitch = clamp(-g.uy, -1, 1) * field * 0.35;
    g.cy += (tYaw - g.cy) * rate;
    g.cp += (tPitch - g.cp) * rate;
    g.eyx += (clamp(g.ux, -1, 1) * field * 0.5 - g.eyx) * rate;
    g.eyy += (clamp(-g.uy, -1, 1) * field * 0.4 - g.eyy) * rate;
    // без мышки — своё случайное ворочание и слабое покачивание
    g.iT -= dt;
    if (g.iT <= 0) { g.iT = 2.5 + Math.random() * 3.5; g.iTgt = (Math.random() - 0.5) * 0.26; }
    g.iYaw += (g.iTgt - g.iYaw) * (1 - Math.exp(-dt * 0.7));
    const idle = 1 - Math.min(1, field * 1.6);
    const sway = Math.sin(tSec * (0.7 + (g.ph % 0.6)) + g.ph) * 0.035 * idle;
    // деформация: тело гнётся к мышке (направление сглажено, сила — поле)
    if (g.bend) {
      const e = camera.matrixWorld.elements;
      let rx = e[0], rz = e[2];
      const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const wx = rx * g.ux * field * 0.24;
      const wz = rz * g.ux * field * 0.24;
      const c = Math.cos(g.yaw + g.cy), s = Math.sin(g.yaw + g.cy);
      const tx = (c * wx - s * wz) * g.H;
      const tz = (s * wx + c * wz) * g.H;
      const kk = 1 - Math.exp(-dt * 2.4);
      g.bend.value.x += (tx - g.bend.value.x) * kk;
      g.bend.value.y += (tz - g.bend.value.y) * kk;
    }
    g.look.rotation.y = g.cy + g.iYaw * idle;
    g.look.rotation.x = g.cp + sway * 0.6;
    g.look.rotation.z = g.wobA + sway;
    // клик: сушие/лягушка — упругий цикл (сжатие → прыжок → приземление →
    // сжатие → норма), 0.36 с; водные — затухающее покачивание посильнее
    if (g.water) {
      if (g.wob > 0) {
        g.wob += dt;
        if (g.wob > 2.4) { g.wob = 0; g.wobA = 0; }
        else g.wobA = 0.18 * Math.exp(-2.0 * g.wob) * Math.sin(9 * g.wob);
      } else g.wobA = 0;
    } else if (g.jt >= 0) {
      g.jt += dt;
      const t = g.jt;
      let jy = 0, sy = 1, sxz = 1;
      const sm = p => p * p * (3 - 2 * p);       // ease-in-out
      const ein = p => p * p;                    // ускорение
      const eout = p => 1 - (1 - p) * (1 - p);   // замедление
      if (t < 0.10) {                            // заминка: глубокое сжатие (ease-in)
        const e = ein(t / 0.10); sy = 1 - 0.20 * e; sxz = 1 + 0.10 * e;
      } else if (t < 0.28) {                     // толчок: рывок, к пику замедляемся
        const e = eout((t - 0.10) / 0.18);
        jy = 0.34 * e; sy = 0.80 + 0.45 * e; sxz = 1.10 - 0.20 * e;
      } else if (t < 0.46) {                     // падение: разгоняемся (ease-in)
        const p = (t - 0.28) / 0.18;
        jy = 0.34 * (1 - p * p); sy = 1.25 - 0.25 * p; sxz = 0.90 + 0.10 * p;
      } else if (t < 0.56) {                     // приземление: глубокое сжатие
        const e = eout((t - 0.46) / 0.10); sy = 1 - 0.22 * e; sxz = 1 + 0.12 * e;
      } else if (t < 0.66) {                     // пружина: отскок + подпрыг
        const p = (t - 0.56) / 0.10;
        jy = 0.07 * Math.sin(Math.PI * p);
        const e = sm(p); sy = 0.78 + 0.30 * e; sxz = 1.12 - 0.16 * e;
      } else if (t < 0.78) {                     // осадка в норму (ease-out)
        const e = sm((t - 0.66) / 0.12); sy = 1.08 - 0.08 * e; sxz = 0.96 + 0.04 * e;
      } else { g.jt = -1; }
      g.look.position.y = jy;
      g.look.scale.set(sxz, sy, sxz);
    } else {
      g.look.position.y = 0;
      g.look.scale.set(1, 1, 1);
    }
    for (const e of g.eyes) {
      e.pivot.rotation.y = e.by + g.eyx;
      e.pivot.rotation.x = e.bx + g.eyy;
    }
  }
}
tick();
