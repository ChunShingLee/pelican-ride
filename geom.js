import * as THREE from './graphics.js';

export const { PI, sin, cos, min, max, abs, sqrt, atan2, acos, floor, ceil, exp, hypot, sign } = Math;
export const TAU = PI * 2;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - exp(-k * dt));
export const wrapA = a => a - TAU * floor((a + PI) / TAU);

let seed = 20260;
export function resetSeed(v = 20260) { seed = v; }
export function rnd(a = 1, b) {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return b === undefined ? r * a : a + r * (b - a);
}

export function hash2(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise(x, y, p = 0) {
  const X = floor(x), Y = floor(y), u = x - X, v = y - Y;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const w = p ? n => ((n % p) + p) % p : n => n;
  return lerp(
    lerp(hash2(w(X), w(Y)), hash2(w(X + 1), w(Y)), a),
    lerp(hash2(w(X), w(Y + 1)), hash2(w(X + 1), w(Y + 1)), a),
    b
  );
}

export function fbm(x, y, o = 4) {
  let s = 0, a = 0.5, n = 0;
  for (; o--;) { s += a * noise(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= 0.5; }
  return s / n;
}

const KEEP = ['position', 'normal', 'uv', 'color'];
export function flat(g) {
  g = g.index ? g.toNonIndexed() : g;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const n = g.attributes.position.count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  }
  for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
  return g;
}

export function tint(g, c, fn) {
  const col = new THREE.Color(c), p = g.attributes.position, a = new Float32Array(p.count * 3), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    t.copy(col);
    if (fn) fn(t, p.getX(i), p.getY(i), p.getZ(i), i);
    a[i * 3] = t.r; a[i * 3 + 1] = t.g; a[i * 3 + 2] = t.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

export function mergeGeometries(list) {
  if (!list.length) return new THREE.BufferGeometry();
  const geos = list.map(flat);
  let total = 0;
  let hasColor = false;
  for (const g of geos) {
    total += g.attributes.position.count;
    if (g.attributes.color) hasColor = true;
  }
  const pos = new Float32Array(total * 3);
  const nrm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = hasColor ? new Float32Array(total * 3) : null;
  let off = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color;
    const cnt = p.count;
    pos.set(p.array, off * 3);
    nrm.set(n.array, off * 3);
    uv.set(u.array, off * 2);
    if (col) {
      if (c) col.set(c.array, off * 3);
      else col.fill(1, off * 3, (off + cnt) * 3);
    }
    off += cnt;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

export class Kit {
  constructor() { this.parts = new Map(); }
  add(mat, geo, color) {
    if (mat.vertexColors && !geo.attributes.color) tint(geo, color ?? '#fff');
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(flat(geo));
    return this;
  }
  into(group, cast = true, receive = true) {
    for (const [mat, list] of this.parts) {
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      m.castShadow = cast; m.receiveShadow = receive; group.add(m);
    }
    return group;
  }
}

export function rod(a, b, r, r2 = r, seg = 12) {
  const d = b.clone().sub(a), l = max(1e-5, d.length());
  const g = new THREE.CylinderGeometry(r2, r, l, seg);
  g.translate(0, l / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate(a.x, a.y, a.z);
}

export const bend = (pts, r, seg = 32, rs = 8, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), seg, r, rs, closed);

export const ball = (p, r, sx = 1, sy = 1, sz = 1, seg = 16) =>
  new THREE.SphereGeometry(r, seg, max(6, (seg * 0.7) | 0)).scale(sx, sy, sz).translate(p.x, p.y, p.z);

export const box = (w, h, d, x = 0, y = 0, z = 0) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export function sealSeam(g, nu, nv) {
  const n = g.attributes.normal;
  for (let i = 0; i <= nu; i++) {
    const a = i * (nv + 1), b = a + nv;
    const t = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, t.x, t.y, t.z); n.setXYZ(b, t.x, t.y, t.z);
  }
}

export function surf(nu, nv, f, closed = false) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      pos.push(...f(i / nu, j / nv));
      uv.push(i / nu, j / nv);
    }
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + nv + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (closed) sealSeam(g, nu, nv);
  return g;
}

export function canvasTex(w, h, draw, { srgb = true, repeat = false, mipmap = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.userData = { ctx, w, h };
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = mipmap;
  t.minFilter = mipmap ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  if (mipmap) t.anisotropy = 4;
  return t;
}

export const mesh = (g, m, cast = true, receive = true) => {
  const o = new THREE.Mesh(g, m);
  o.castShadow = cast; o.receiveShadow = receive;
  return o;
};
export const std = o => new THREE.MeshStandardMaterial({ envMapIntensity: 0.55, ...o });
export const phys = o => new THREE.MeshPhysicalMaterial({ envMapIntensity: 0.55, ...o });

// Shared world shader uniforms
export const U = {
  uTime: { value: 0 }, uSunDir: { value: V(0, 1, 0) }, uSunView: { value: V(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
  uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
  uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() }, uNight: { value: 0 }, uFoam: { value: 1 },
  uWind: { value: 1 }, uFog: { value: 0.00125 }, tNoise: { value: null }
};

export function initNoiseTexture() {
  if (U.tNoise.value) return U.tNoise.value;
  const N = 128, h = new Float32Array(N * N), h2 = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
  const f = (x, y, p, o) => {
    let s = 0, a = 0.5, n = 0;
    for (; o--;) { s += a * noise(x * p / N + o * 31, y * p / N + o * 57, p); n += a; a *= 0.52; p *= 2; }
    return s / n;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    h[y * N + x] = f(x, y, 4, 5);
    h2[y * N + x] = f(x + 9, y + 5, 8, 4);
  }
  const at = (x, y) => h2[((y + N) % N) * N + (x + N) % N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    d[i] = clamp((h[y * N + x] - 0.5) * 1.7 + 0.5) * 255;
    d[i + 1] = clamp((h2[y * N + x] - 0.5) * 1.7 + 0.5) * 255;
    d[i + 2] = clamp((at(x + 1, y) - at(x - 1, y)) * 5 + 0.5) * 255;
    d[i + 3] = clamp((at(x, y + 1) - at(x, y - 1)) * 5 + 0.5) * 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  U.tNoise.value = t;
  return t;
}

export function patch(mat, { vertHead = '', vert = '', fragHead = '', frag = '', at = '#include <color_fragment>', key }) {
  mat.name = key || 'patched_mat';
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, mat.userData.uniforms);
    if (vertHead || vert) {
      s.vertexShader = vertHead + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert);
    }
    if (fragHead || frag) {
      s.fragmentShader = fragHead + s.fragmentShader.replace(at, at + '\n' + frag);
    }
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

export function pelicanIcon(c, x, y, s, ink) {
  c.save(); c.translate(x, y); c.scale(s, s); c.strokeStyle = c.fillStyle = ink; c.lineCap = c.lineJoin = 'round';
  c.lineWidth = 0.06;
  for (const wx of [-0.42, 0.42]) { c.beginPath(); c.arc(wx, 0.38, 0.24, 0, TAU); c.stroke(); }
  c.beginPath();
  c.moveTo(-0.42, 0.38); c.lineTo(-0.2, 0.05); c.lineTo(0.28, 0.02); c.lineTo(-0.02, 0.38); c.lineTo(-0.2, 0.05);
  c.moveTo(0.42, 0.38); c.lineTo(0.26, -0.1); c.lineTo(0.16, -0.12); c.stroke();
  c.beginPath();
  c.moveTo(-0.56, -0.04); c.bezierCurveTo(-0.4, -0.3, -0.12, -0.34, 0, -0.36);
  c.bezierCurveTo(0.12, -0.42, -0.02, -0.56, 0.02, -0.7);
  c.bezierCurveTo(0.06, -0.86, 0.22, -0.84, 0.27, -0.74); c.lineTo(0.74, -0.6);
  c.bezierCurveTo(0.6, -0.42, 0.3, -0.44, 0.2, -0.6);
  c.bezierCurveTo(0.12, -0.52, 0.26, -0.4, 0.2, -0.22);
  c.bezierCurveTo(0.1, 0, -0.2, 0.06, -0.56, -0.04); c.fill();
  c.restore();
}

export function fishGeometry(gold = false) {
  const body = surf(16, 12, (u, v) => {
    const a = v * TAU, r = Math.pow(sin(PI * Math.pow(u, 0.72)), 0.8) * 0.03 + 0.0035 * (1 - u);
    return [(0.5 - u) * 0.19, cos(a) * r * 1.25, sin(a) * r * 0.55];
  }, true);
  const back = new THREE.Color(gold ? '#d97810' : '#2f5f7d');
  const belly = new THREE.Color(gold ? '#fff3a8' : '#eef4f5');
  tint(body, '#fff', (t, x, y) => t.copy(belly).lerp(back, smooth(-0.004, 0.02, y)));
  const finCol = gold ? '#f7b628' : '#4d7d96';
  const fin = pts => {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
    return tint(new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: false }).translate(0, 0, -0.001), finCol);
  };
  const eye = s => tint(ball(V(0.071, 0.006, 0.0105 * s), 0.0052, 1, 1, 1, 8), '#0b0d10');
  return mergeGeometries([
    body,
    fin([[-0.082, 0], [-0.135, 0.042], [-0.118, 0], [-0.135, -0.042]]),
    fin([[0.02, 0.034], [-0.02, 0.058], [-0.035, 0.028]]),
    fin([[0.0, -0.034], [-0.03, -0.052], [-0.035, -0.024]]),
    eye(1), eye(-1)
  ]);
}
