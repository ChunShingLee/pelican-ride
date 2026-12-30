import * as THREE from './graphics.js';
import {
  PI, TAU, sin, cos, min, max, abs, sqrt, atan2, floor, ceil, exp, hypot, sign,
  V, UP, clamp, lerp, smooth, damp, rnd, flat, tint, mergeGeometries,
  bend, ball, surf, sealSeam, canvasTex, mesh, std, phys, patch, U
} from './geom.js';
import { BIKE } from './bike.js';

const SPINE = [
  [-0.52, 0.905, 0.016, 0.016, 0.03, 0], [-0.45, 0.905, 0.062, 0.06, 0.092, 0], [-0.35, 0.92, 0.112, 0.118, 0.15, 0], [-0.21, 0.957, 0.148, 0.168, 0.186, 0],
  [-0.05, 1.005, 0.158, 0.188, 0.194, 0], [0.085, 1.07, 0.142, 0.176, 0.172, 0.15], [0.18, 1.155, 0.112, 0.136, 0.13, 0.7], [0.235, 1.245, 0.082, 0.094, 0.092, 1.4],
  [0.248, 1.335, 0.062, 0.066, 0.067, 2.1], [0.222, 1.425, 0.052, 0.054, 0.055, 3], [0.184, 1.51, 0.047, 0.048, 0.049, 3.8], [0.172, 1.595, 0.047, 0.048, 0.049, 4.6],
  [0.205, 1.672, 0.053, 0.052, 0.053, 5.4], [0.272, 1.715, 0.06, 0.058, 0.058, 6], [0.345, 1.722, 0.053, 0.054, 0.05, 6], [0.415, 1.708, 0.034, 0.036, 0.036, 6]
];
const BONES = [[-0.15, 0.96], [0.205, 1.19], [0.25, 1.315], [0.225, 1.415], [0.187, 1.515], [0.18, 1.625], [0.262, 1.705]];
const JAW = V(0.392, 1.692), BILL = 0.53;

function spineAt(t) {
  const n = SPINE.length - 1, x = clamp(t, 0, 1) * n, i = min(n - 1, floor(x)), f = x - i;
  const p = [SPINE[max(0, i - 1)], SPINE[i], SPINE[i + 1], SPINE[min(n, i + 2)]];
  return p[1].map((_, k) => {
    const [a, b, c, d] = p.map(q => q[k]);
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
  });
}

function bodyAt(t, a) {
  const s = spineAt(t), e = 1e-3, p = spineAt(t - e), q = spineAt(t + e);
  let tx = q[0] - p[0], ty = q[1] - p[1]; const l = hypot(tx, ty) || 1; tx /= l; ty /= l;
  const c = cos(a), h = c > 0 ? s[2] : s[3];
  return { p: V(s[0] - ty * c * h, s[1] + tx * c * h, sin(a) * s[4]), t: V(tx, ty), b: clamp(s[5], 0, 6), circ: PI * (s[4] + (s[2] + s[3]) / 2) };
}

function bodyFrame(t, a) {
  const o = bodyAt(t, a);
  const du = bodyAt(min(1, t + 0.004), a).p.sub(bodyAt(max(0, t - 0.004), a).p);
  const dv = bodyAt(t, a + 0.02).p.sub(bodyAt(t, a - 0.02).p);
  o.n = V().crossVectors(dv, du).normalize();
  if (!isFinite(o.n.x) || o.n.lengthSq() < 0.5) o.n = o.t.clone();
  o.flow = du.normalize().negate();
  return o;
}

export class Plume {
  constructor(skin) {
    this.skin = skin; this.pos = []; this.nor = []; this.uv = []; this.col = [];
    this.si = []; this.sw = []; this.b = []; this.idx = []; this.n = 0;
  }
  vert(p, n, u, v, c, b, tail) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(c.r, c.g, c.b);
    if (this.skin) {
      const i = min(5, floor(b)), f = smooth(0, 1, b - i);
      if (tail) { this.si.push(7, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
      else { this.si.push(i, i + 1, 0, 0); this.sw.push(1 - f, f, 0, 0); }
      this.b.push(b);
    }
    return this.n++;
  }
  feather(base, dir, nrm, len, wid, { lift = 0.12, curl = 0, c0, c1, b = 0, tail = false, rows = 3, soft = 0.75, sway = 0 }) {
    const side = V().crossVectors(dir, nrm).normalize(), first = this.n, prof = [0.45, 0.96, 0.84, 0.16], col = new THREE.Color();
    let p = base.clone().addScaledVector(nrm, 0.0015), d = dir.clone();
    for (let j = 0; j <= rows; j++) {
      const y = j / rows, w = prof[min(3, Math.round(y * 3))] * wid * 0.5;
      const nn = nrm.clone().multiplyScalar(soft).addScaledVector(V().crossVectors(side, d).normalize(), 1 - soft);
      for (let i = -1; i <= 1; i++) {
        const q = p.clone().addScaledVector(side, i * w).addScaledVector(nrm, len * lift * y - abs(i) * w * 0.28);
        const n = nn.clone().addScaledVector(side, i * 0.38).normalize();
        col.copy(c0).lerp(c1, smooth(0.05, 0.7, y)); if (!i) col.multiplyScalar(0.965); if (y > 0.9) col.multiplyScalar(1.03);
        this.vert(q, n, i * 0.5 + 0.5, y, col, b, tail);
      }
      d.applyAxisAngle(side, curl / rows).addScaledVector(side, sway / rows).normalize();
      p = p.clone().addScaledVector(d, len / rows);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < 2; i++) {
      const a = first + j * 3 + i, e = a + 3; this.idx.push(a, a + 1, e, a + 1, e + 1, e);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
    g.setAttribute('position', new F(this.pos, 3)); g.setAttribute('normal', new F(this.nor, 3));
    g.setAttribute('uv', new F(this.uv, 2)); g.setAttribute('color', new F(this.col, 3));
    if (this.skin) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new F(this.sw, 4));
      g.setAttribute('aB', new F(this.b, 1));
    }
    g.setIndex(this.idx); return g;
  }
}

export function buildPelican(bike) {
  const C = h => new THREE.Color(h);
  const bird = new THREE.Group();
  const uni = { uGulp: { value: 9 }, uGulpA: { value: 0 } };

  const barbTex = canvasTex(64, 256, (c, w, h) => {
    c.fillStyle = '#fbfbfa'; c.fillRect(0, 0, w, h);
    for (let y = -40; y < h + 40; y += 3) for (const s of [-1, 1]) {
      c.strokeStyle = `rgba(70,74,88,${rnd(0.04, 0.16)})`; c.lineWidth = rnd(0.8, 1.6);
      c.beginPath(); c.moveTo(w / 2, y); c.quadraticCurveTo(w / 2 + s * w * 0.25, y - 14, w / 2 + s * w * 0.52, y - 34 + rnd(-2, 2)); c.stroke();
    }
    const g = c.createLinearGradient(w / 2 - 3, 0, w / 2 + 3, 0);
    g.addColorStop(0, 'rgba(120,112,104,0)'); g.addColorStop(0.5, 'rgba(120,112,104,.55)'); g.addColorStop(1, 'rgba(120,112,104,0)');
    c.fillStyle = g; c.fillRect(w / 2 - 3, 0, 6, h);
  }, { mipmap: true });

  const plumeMat = phys({ vertexColors: true, map: barbTex, roughness: 0.72, sheen: 0.55, sheenRoughness: 0.5, sheenColor: C('#ffffff'), side: THREE.DoubleSide });
  plumeMat.userData.uniforms = uni;
  patch(plumeMat, {
    key: 'plume_gulp',
    vertHead: 'attribute float aB; uniform float uGulp; uniform float uGulpA;\n',
    vert: 'float gb = (aB - uGulp) * 1.35; transformed += objectNormal * uGulpA * exp(-gb * gb);'
  });

  // Lofted body surface + overlapping shingled feathers (tuned for lush look + mobile speed)
  const P = new Plume(true), NU = 56, NV = 22, under = C('#d4d7dd');
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
    const f = bodyFrame(i / NU, j / NV * TAU);
    if (i === NU) f.p.set(0.428, 1.704, 0);
    P.vert(f.p.addScaledVector(f.n, i === NU ? 0 : -0.003), f.n, 0.2, 0.3, i > NU * 0.8 ? C('#f6ddcc') : under, f.b);
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * (NV + 1) + j, b = a + NV + 1;
    P.idx.push(a, a + 1, b, b, a + 1, b + 1);
  }

  const white = C('#f6f5f0'), silver = C('#e3e6ec'), grey = C('#a9aebb'), straw = C('#f6dfa6'), blush = C('#fbeee2');
  let row = 0;
  for (let t = 0.015; t < 0.96;) {
    const s = bodyAt(t, 0);
    const s0 = spineAt(t), s1 = spineAt(min(1, t + 0.002));
    const ds = max(1e-5, hypot(s1[0] - s0[0], s1[1] - s0[1]) / 0.002);
    const size = lerp(lerp(0.11, 0.044, smooth(0.42, 0.62, t)), 0.025, smooth(0.76, 0.88, t));
    const n = max(7, ceil(s.circ / (size * 0.56)));
    for (let k = 0; k < n; k++) {
      const a = (k + (row % 2) * 0.5 + rnd(-0.18, 0.18)) / n * TAU;
      const f = bodyFrame(clamp(t + rnd(-0.22, 0.22) * size * 0.42 / ds), a), top = cos(a);
      const tip = white.clone().lerp(silver, rnd(0.7) * smooth(-0.2, 0.8, top) * (1 - smooth(0.4, 0.6, t)));
      tip.lerp(straw, smooth(0.36, 0.5, t) * (1 - smooth(0.56, 0.66, t)) * smooth(0.2, -0.8, top) * 0.65);
      tip.lerp(blush, smooth(0.72, 0.86, t) * 0.35);
      const dir = f.flow.clone().addScaledVector(V().crossVectors(f.n, f.flow), rnd(-0.16, 0.16)).normalize();
      P.feather(f.p, dir, f.n, size * rnd(0.95, 1.18), size * rnd(0.58, 0.72), { lift: rnd(0.05, 0.11), curl: -0.12, c0: tip.clone().lerp(grey, 0.48), c1: tip, b: f.b, rows: 2 });
    }
    t += size * 0.48 / ds; row++;
  }
  // Nape curly crest
  for (let i = 0; i < 64; i++) {
    const t = rnd(0.755, 0.90), a = rnd(-1, 1) * rnd(0.3, 1.05), f = bodyFrame(t, a), len = lerp(0.055, 0.12, rnd()) * (1 - abs(a) * 0.3);
    const dir = f.flow.clone().multiplyScalar(0.75).addScaledVector(f.n, rnd(0.35, 0.95)).add(V(-0.25, rnd(-0.1, 0.3), rnd(-0.3, 0.3))).normalize();
    P.feather(f.p, dir, f.n, len, 0.011, { lift: 0, curl: rnd(-2.2, -0.6), sway: rnd(-0.8, 0.8), c0: white, c1: white, b: f.b, soft: 0.92, rows: 3 });
  }
  // Tail fan feathers
  for (let k = 0; k < 2; k++) for (let i = 0; i < 11; i++) {
    const a = (i / 10 - 0.5) * 1.5, dir = V(-cos(a), 0.20 - abs(a) * 0.12, sin(a)).normalize();
    const nrm = V(0.2, 1, sin(a) * 0.35).normalize(); nrm.addScaledVector(dir, -nrm.dot(dir)).normalize();
    P.feather(V(-0.44 + abs(a) * 0.03, 0.915 + k * 0.016 - abs(a) * 0.012, sin(a) * 0.05), dir, nrm, k ? 0.135 : 0.22 - abs(a) * 0.04, k ? 0.055 : 0.064, { lift: 0.02, curl: 0.15, c0: grey, c1: k ? white : silver, tail: true, b: 0, rows: 3 });
  }

  const bones = BONES.map(([x, y], i) => { const b = new THREE.Bone(); const p = i ? BONES[i - 1] : [0, 0]; b.position.set(x - p[0], y - p[1], 0); return b; });
  bones.forEach((b, i) => { if (i) bones[i - 1].add(b); });
  const tail = new THREE.Bone(); tail.position.set(-0.44 + 0.15, 0.905 - 0.96, 0); bones[0].add(tail); bones.push(tail);
  const body = new THREE.SkinnedMesh(P.geometry(), plumeMat);
  body.castShadow = body.receiveShadow = true; body.frustumCulled = false;
  body.add(bones[0]); body.updateMatrixWorld(true); body.bind(new THREE.Skeleton(bones)); bird.add(body);
  const onBone = (i, ...objs) => { const g = new THREE.Group(); g.position.set(-BONES[i][0], -BONES[i][1], 0); g.add(...objs); bones[i].add(g); return g; };

  // Head: upper bill, articulated lower jaw + backlit spring-pendulum throat pouch, blinking eyes
  const head = new THREE.Group(); onBone(6, head);
  const billMat = phys({ vertexColors: true, roughness: 0.48, clearcoat: 0.22, clearcoatRoughness: 0.4 });
  const billTilt = new THREE.Group(); billTilt.position.copy(JAW); billTilt.rotation.z = -0.2; head.add(billTilt);
  const upper = surf(42, 18, (u, v) => {
    const a = v * TAU;
    const w = (lerp(0.041, 0.0175, smooth(-0.05, 0.45, u)) + 0.006 * exp(-(((u - 0.84) / 0.12) ** 2))) * sqrt(clamp((1 - u) / 0.10));
    const ht = lerp(0.054, 0.0085, Math.pow(u, 0.40)) * lerp(0.25, 1, smooth(0, 0.11, u));
    const hb = lerp(0.02, 0.006, smooth(0, 0.12, u));
    const c = cos(a), hook = -0.024 * clamp((u - 0.86) / 0.14) ** 2.4, sag = -0.013 * sin(PI * u);
    return [u * (BILL + 0.035) - 0.047, 0.013 + sag + hook + (c > 0 ? ht * c ** 1.4 : -hb * abs(c)) * sqrt(clamp((1 - u) / 0.07)), sin(a) * w];
  }, true);
  const base = C('#f0b795'), midC = C('#f6c75c'), ridge = C('#9fa3ab'), nail = C('#e8481f');
  tint(upper, '#fff', (t, x, y, zz) => {
    const u = x / BILL;
    t.copy(base).lerp(midC, smooth(0.05, 0.6, u));
    t.lerp(ridge, (1 - smooth(0.004, 0.013, abs(zz))) * 0.5 * smooth(0.02, 0.2, u) * (1 - smooth(0.8, 0.92, u)));
    t.lerp(nail, smooth(0.83, 0.90, u));
  });
  billTilt.add(mesh(upper, billMat));
  for (const s of [-1, 1]) billTilt.add(mesh(ball(V(0.07, 0.028, 0.0205 * s), 0.0045, 2.4, 0.7, 0.6, 8), std({ color: '#5b4038', roughness: 0.8 }), false));

  // Throat pouch with vein texture + backlight subsurface glow
  const skinTex = canvasTex(512, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f7a03c'); g.addColorStop(0.2, '#f0652b'); g.addColorStop(0.5, '#e2411f'); g.addColorStop(0.8, '#f0652b'); g.addColorStop(1, '#f7a03c');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const branch = (x, y, a, l, wd) => {
      if (l < 6) return; c.lineWidth = wd; c.beginPath(); c.moveTo(x, y);
      const mx = x + cos(a) * l * 0.5 + rnd(-4, 4), my = y + sin(a) * l * 0.5 + rnd(-4, 4);
      const ex = x + cos(a) * l, ey = y + sin(a) * l;
      c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
      branch(ex, ey, a + rnd(0.15, 0.6), l * rnd(0.6, 0.82), wd * 0.7);
      branch(ex, ey, a - rnd(0.15, 0.6), l * rnd(0.6, 0.82), wd * 0.7);
    };
    c.strokeStyle = 'rgba(140,16,14,.30)';
    for (let i = 0; i < 14; i++) {
      branch(rnd(20, w - 30), 0, PI / 2 + rnd(-0.4, 0.4), rnd(28, 48), 2.8);
      branch(rnd(20, w - 30), h, -PI / 2 + rnd(-0.4, 0.4), rnd(28, 48), 2.8);
    }
    for (let i = 0; i < 55; i++) {
      c.strokeStyle = `rgba(${rnd() > 0.5 ? '255,196,130' : '120,20,12'},${rnd(0.05, 0.12)})`;
      c.lineWidth = rnd(1, 3); const y = rnd(h);
      c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + rnd(-12, 12), w * 0.7, y + rnd(-12, 12), w, h / 2 + (y - h / 2) * 0.6); c.stroke();
    }
  }, { mipmap: true });
  const pouchMat = phys({ map: skinTex, roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  patch(pouchMat, {
    key: 'pouch_sss',
    at: '#include <opaque_fragment>',
    fragHead: 'uniform vec3 uSunView; uniform vec3 uSunCol;\n',
    frag: 'float back = max(0., dot(-normal, uSunView)) * .5 + pow(max(0., dot(-normalize(vViewPosition), uSunView)), 3.) * .6; gl_FragColor.rgb += diffuseColor.rgb * vec3(1., .45, .3) * uSunCol * back * .22;'
  });

  const PU = 24, PV = 14, pouchG = surf(PU, PV, (u, v) => [u, v, 0]), RU = 20, RV = 6;
  const ramiG = [1, -1].map(() => tint(surf(RU, RV, (u, v) => [u, v, 0], true), '#fff', (t, x) => t.copy(base).lerp(midC, smooth(0.05, 0.5, x)).lerp(nail, smooth(0.9, 1, x))));
  const pouch = mesh(pouchG, pouchMat); pouch.frustumCulled = false; billTilt.add(pouch);
  const ramiM = ramiG.map(g => { const m = mesh(g, billMat); m.frustumCulled = false; billTilt.add(m); return m; });

  function ramus(u, s, o, fat) {
    const a = o * (0.75 + 0.5 * u), x = u * BILL * 0.985;
    const w = 0.0335 * Math.pow(clamp(1 - u), 0.5) * lerp(1, 0.8, u) + 0.003 + o * 0.075 * Math.pow(sin(PI * clamp(u)), 0.8) + fat * 0.12 * sin(PI * clamp(u));
    return u < 0 ? [x, x * 0.55 + 0.001, s * lerp(0.034, 0.02, clamp(-u / 0.2))] : [x * cos(a) - 0.004, 0.001 - x * sin(a) - 0.012 * sin(PI * u) * (1 - min(1, o * 3)), s * w];
  }
  function shapePouch(o, sag, gx, gy, gz, lump, lumpU) {
    const p = pouchG.attributes.position;
    for (let i = 0; i <= PU; i++) {
      const u = lerp(-0.2, 0.99, i / PU), k = (u + 0.2) / 1.19, bump = lump * exp(-(((u - lumpU) / 0.15) ** 2));
      const A = ramus(u, 1, o, sag * 0.6), depth = sag * Math.pow(sin(PI * Math.pow(k, 0.78)), 0.85) + bump * 0.075, wide = 1 + bump * 0.52 + sag * 1.3 * sin(PI * k);
      for (let j = 0; j <= PV; j++) {
        const f = j / PV * PI, d = Math.pow(sin(f), 0.8) * depth, wr = sin(f * 9 + u * 7) * 0.0011 * (1 - min(1, sag * 6)) * sin(f);
        p.setXYZ(i * (PV + 1) + j, A[0] + gx * d, A[1] + gy * d + wr, A[2] * cos(f) * lerp(1, wide, sin(f)) + gz * d);
      }
    }
    p.needsUpdate = true; pouchG.computeVertexNormals();
    ramiG.forEach((g, q) => {
      const s = q ? -1 : 1, rp = g.attributes.position;
      for (let i = 0; i <= RU; i++) {
        const u = i / RU, c = ramus(u, s, o, sag * 0.6), r = lerp(0.0085, 0.0045, u) * (u > 0.97 ? 0.7 : 1);
        for (let j = 0; j <= RV; j++) { const a = j / RV * TAU * s; rp.setXYZ(i * (RV + 1) + j, c[0], c[1] + cos(a) * r * 1.25, c[2] + sin(a) * r); }
      }
      rp.needsUpdate = true; g.computeVertexNormals(); sealSeam(g, RU, RV);
    });
  }

  // Eyes + blinking eyelids
  const irisTex = canvasTex(128, 128, (c, w) => {
    c.fillStyle = '#f2e6c4'; c.fillRect(0, 0, w, w); c.translate(w / 2, w / 2);
    const g = c.createRadialGradient(0, 0, 20, 0, 0, 56);
    g.addColorStop(0, '#fff0b0'); g.addColorStop(0.6, '#f3c95a'); g.addColorStop(0.92, '#c98d2c'); g.addColorStop(1, '#4a2c12');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, 56, 0, TAU); c.fill();
    c.fillStyle = '#07080a'; c.beginPath(); c.arc(0, 0, 27, 0, TAU); c.fill();
  });
  const eyeMat = phys({ map: irisTex, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 });
  const bare = phys({ vertexColors: true, roughness: 0.5, clearcoat: 0.25, side: THREE.DoubleSide });
  const lidMat = phys({ color: '#ee9a72', roughness: 0.6, side: THREE.DoubleSide });
  const eyes = [1, -1].map(s => {
    const g = new THREE.Group(), R = 0.0215, at = bodyFrame(0.912, 1.02 * s);
    const mask = surf(8, 24, (u, v) => {
      const f = v * TAU, c = cos(f), t = 0.925 + u * c * (c > 0 ? 0.072 : 0.048), a = s * (1.12 + u * sin(f) * (0.50 + 0.16 * c));
      const o = bodyFrame(min(0.996, t), a); o.p.addScaledVector(o.n, lerp(0.0062, -0.0015, u ** 3)); return [o.p.x, o.p.y, o.p.z];
    }, true);
    { const uv = mask.attributes.uv; let i = -1; tint(mask, '#f4a883', t => { i++; t.lerp(C('#fbd9c2'), uv.getX(i) ** 2 * 0.8); t.lerp(C('#e98a5c'), (1 - smooth(0.25, 0.6, uv.getX(i))) * 0.5); }); }
    head.add(mesh(mask, bare, false));
    g.position.copy(at.p).addScaledVector(at.n, -0.0075);
    const nz = at.n.clone().add(V(0.22, -0.10, 0)).normalize(), nx = V().crossVectors(UP, nz).normalize();
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(nx, V().crossVectors(nz, nx), nz));
    const ballG = surf(12, 16, (u, v) => { const t = u * 1.5, a = v * TAU; return [sin(t) * cos(a) * R, sin(t) * sin(a) * R, cos(t) * R]; }, true);
    { const uv = ballG.attributes.uv; let i = 0; for (let q = 0; q <= 12; q++) for (let j = 0; j <= 16; j++, i++) { const r = q / 12 * 0.66, a = j / 16 * TAU; uv.setXY(i, 0.5 + cos(a) * r, 0.5 + sin(a) * r); } }
    const eye = mesh(ballG, eyeMat, false);
    const spark = mesh(new THREE.SphereGeometry(0.0034, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff' }), false, false);
    spark.position.set(s * 0.006, 0.0085, 0.0186);
    const lidG = new THREE.SphereGeometry(R * 1.08, 14, 8, 0, TAU, 0, PI / 2), up = mesh(lidG, lidMat, false), low = mesh(lidG, lidMat, false);
    g.add(eye, spark, up, low); head.add(g);
    return { g, eye, up, low };
  });

  // Sailor striped scarf with Verlet cloth tails
  const stripe = canvasTex(32, 128, (c, w, h) => {
    c.fillStyle = '#f7f4ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#1f5fae';
    for (let i = 0; i < 6; i++) c.fillRect(0, i * h / 6, w, h / 12);
  }, { repeat: true, mipmap: true });
  const scarfMat = std({ map: stripe, roughness: 0.9, side: THREE.DoubleSide });
  const wrapS = (tc, r, tilt, ph) => {
    const g = surf(36, 10, (u, v) => {
      const a = u * TAU, b = v * TAU, f = bodyFrame(tc + sin(a + ph) * tilt, a), k = r * (1 + 0.10 * sin(a * 3 + ph) + 0.05 * sin(a * 11 + b * 2));
      f.p.addScaledVector(f.n, r * 0.35 + cos(b) * k * 0.72).addScaledVector(f.flow, sin(b) * k * 1.25); return [f.p.x, f.p.y, f.p.z];
    }, true);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * 2.6); return g;
  };
  onBone(1, mesh(wrapS(0.478, 0.030, 0.010, 0.4), scarfMat), mesh(wrapS(0.515, 0.027, 0.012, 2.6), scarfMat));
  const knotF = bodyFrame(0.497, 0.95), knot = knotF.p.clone().addScaledVector(knotF.n, 0.034);
  const knotM = mesh(ball(V(0, 0, 0), 0.027, 0.9, 1.1, 0.75, 10), scarfMat); knotM.position.copy(knot); bird.add(knotM);
  const SN = 10, tails = [0, 1].map(k => {
    const g = surf(SN, 2, (u, v) => [u, v, 0]);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * 1.7);
    const m = mesh(g, scarfMat); m.frustumCulled = false; bird.add(m);
    return { g, len: (k ? 0.42 : 0.56) / SN, p: Array.from({ length: SN + 1 }, (_, i) => knot.clone().add(V(-0.03 * i, -0.01 * i, 0.01 * i * (k ? 1 : 0.4)))), q: null, k };
  });
  tails.forEach(t => t.q = t.p.map(v => v.clone()));

  // Articulated 3-bone wings + instanced flight feathers (grip <-> soaring flight blend!)
  const featherG = (tint0, tint1, edge) => {
    const g = surf(6, 3, (u, v) => {
      const x = (v - 0.5) * 2, w = (0.5 + 0.5 * smooth(0, 0.25, u)) * sqrt(clamp((1 - u) / 0.16)) * (u > 0.84 ? 0.98 : 1);
      return [x * w * 0.5, u, -0.10 * x * x * w - 0.05 * u * u + 0.03 * u];
    });
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
    const a = C(tint0), b = C(tint1), e = C(edge);
    tint(g, '#fff', (t, x, y) => { t.copy(a).lerp(b, smooth(0.1, 0.75, y)); t.lerp(e, smooth(0.36, 0.5, abs(x)) * 0.35); });
    return g;
  };
  const spec = { dark: [], pale: [] }, L1 = 0.27, L2 = 0.345, L3 = 0.17;
  for (let i = 0; i < 10; i++) { const p = i / 9; spec.dark.push({ bone: 2, p, len: lerp(0.40, 0.52, sin(p * 2.1)), wid: 0.074, off: 0, lay: i * 0.0008, fan: lerp(0.12, 1.32, p ** 1.25), r: [-1, -0.20 - p * 0.10, 0.03 - p * 0.03] }); }
  for (let i = 0; i < 3; i++) spec.dark.push({ bone: 2, p: 0.1 + i * 0.12, len: 0.12 - i * 0.012, wid: 0.036, off: 0, lay: 0.022, fan: 1.0 + i * 0.1, r: [-0.25 + i * 0.3, -1, -0.55], grip: 1 });
  for (let i = 0; i < 13; i++) { const p = i / 12; spec.pale.push({ bone: 1, p, len: lerp(0.34, 0.38, p), wid: 0.082, off: 0, lay: 0.006 + i * 0.0006, fan: lerp(-0.12, 0.14, p), r: [-1, -0.34 + p * 0.1, 0.05], c: i > 3 ? '#b9bfca' : '#d5d9e0' }); }
  for (let i = 0; i < 7; i++) { const p = i / 6; spec.pale.push({ bone: 0, p, len: lerp(0.24, 0.33, p), wid: 0.092, off: 0, lay: 0.008 + i * 0.0006, fan: -0.1, r: [-1, -0.22 - p * 0.1, 0.04], c: '#d5d9e0' }); }
  const cover = (n, len, wid, off, lay, c) => {
    for (let i = 0; i < n; i++) {
      const q = (i + 0.5) / n * 2.35, bone = min(2, floor(q)), p = q - bone;
      spec.pale.push({ bone, p, len: len * rnd(0.92, 1.08), wid, off: off + rnd(-0.006, 0.006), lay: lay + i * 0.0002, fan: bone === 2 ? lerp(0.1, 0.75, p) : lerp(-0.06, 0.1, p), r: [-1, -0.28 + rnd(-0.05, 0.05), 0.06], c });
    }
  };
  cover(16, 0.21, 0.072, 0.012, 0.014, '#e6e8ed');
  cover(18, 0.145, 0.06, 0.02, 0.021, '#f1f2f4');
  cover(22, 0.105, 0.05, 0.022, 0.026, '#fbfaf7');

  const wingMat = phys({ vertexColors: true, map: barbTex, roughness: 0.62, sheen: 0.4, sheenRoughness: 0.5, side: THREE.DoubleSide });
  const flock = Object.entries({ dark: featherG('#8d919d', '#30323b', '#6a6e7a'), pale: featherG('#c9cdd6', '#ffffff', '#ffffff') }).map(([k, g]) => {
    const m = new THREE.InstancedMesh(g, wingMat, spec[k].length * 2);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    spec[k].forEach((f, i) => { const c = C(f.c || '#fff').multiplyScalar(rnd(0.95, 1.02)); m.setColorAt(i * 2, c); m.setColorAt(i * 2 + 1, c); });
    bird.add(m); return { m, list: spec[k] };
  });

  const legPlumeMat = phys({ vertexColors: true, map: barbTex, roughness: 0.72, sheen: 0.55, sheenRoughness: 0.5, side: THREE.DoubleSide });
  const armG = (len, r0, r1, sd, back) => {
    const A = new Plume(false), r = u => lerp(r0, r1, smooth(0, 1, u)) * sqrt(clamp((1.05 - u) / 0.12)) * sqrt(clamp((u + 0.06) / 0.14));
    const at = (u, a) => V(sin(a) * r(u) * 1.25, u * len, cos(a) * r(u) * 0.8), nAt = a => V(sin(a) * 0.8, 0, cos(a) * 1.25).normalize();
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 12; j++) { const a = j / 12 * TAU; A.vert(at(i / 10, a), nAt(a), 0.2, 0.3, C('#eef0f3'), 0); }
    for (let i = 0; i < 10; i++) for (let j = 0; j < 12; j++) { const a = i * 13 + j, b = a + 13; A.idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const nr = max(5, ceil(len / 0.032));
    for (let i = 0; i <= nr; i++) {
      const u = back ? 1 - i / nr : i / nr, n = max(5, ceil(TAU * r(u) / 0.03) + 2);
      for (let j = 0; j < n; j++) {
        const a = (j + (i % 2) * 0.5 + rnd(-0.2, 0.2)) / n * TAU, nn = nAt(a), d = V(back ? 0.55 * sd : 0.06 * sd, back ? -1 : 1, 0);
        d.addScaledVector(nn, -d.dot(nn)).normalize();
        A.feather(at(u, a), d, nn, rnd(0.052, 0.068), rnd(0.032, 0.042), { lift: rnd(0.05, 0.1), curl: -0.12, c0: grey.clone().lerp(white, 0.45), c1: white, rows: 2 });
      }
    }
    return A.geometry();
  };
  const arms = [1, -1].map(sd => [[L1, 0.062, 0.040, false], [L2, 0.036, 0.029, true], [L3, 0.029, 0.018, false]].map(([l, a, b, back]) => { const m = mesh(armG(l, a, b, sd, back), legPlumeMat); bird.add(m); return m; }));

  const vX = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), mm = new THREE.Matrix4(), bas = new THREE.Matrix4();
  const quatOf = (q, y, n) => { n.addScaledVector(y, -n.dot(y)).normalize(); vX.crossVectors(y, n); return q.setFromRotationMatrix(bas.makeBasis(vX, y, n)); };
  let flapVel = 0;

  function poseWing(s, grip, k, flap, lag, air) {
    const S = V(0.075, 1.135, 0.148 * s), side = s > 0 ? 0 : 1;
    const D = grip.clone().sub(S), dl = min(D.length(), L1 + L2 - 0.002), dn = D.clone().normalize(), along = (dl * dl + L1 * L1 - L2 * L2) / (2 * dl);
    const pole = V(-1, 0.12, 0.62 * s); pole.addScaledVector(dn, -pole.dot(dn)).normalize();
    const E = S.clone().addScaledVector(dn, along).addScaledVector(pole, sqrt(max(0, L1 * L1 - along * along)));
    const a0 = E.clone().sub(S).normalize(), b0 = S.clone().addScaledVector(dn, dl).sub(E).normalize(), c0 = V(-0.93, -0.30, 0.06 * s).normalize();
    const f1 = flap * 0.62 + 0.2, f2 = flap * 0.85 - 0.02, f3 = lag * 1.15 - 0.06;
    const a1 = V(0.05, sin(f1), cos(f1) * s).normalize(), b1 = V(0.26, sin(f2), cos(f2) * s).normalize(), c1 = V(-0.2, sin(f3), cos(f3) * s).normalize();
    const dir = [a0.lerp(a1, k).normalize(), b0.lerp(b1, k).normalize(), c0.lerp(c1, k).normalize()], len = [L1, L2, L3];
    const J = [S]; dir.forEach((d, i) => J.push(J[i].clone().addScaledVector(d, len[i])));
    const frames = dir.map(d => { const c = V(-1, 0, 0); c.addScaledVector(d, -c.dot(d)).normalize(); return { c, n: V().crossVectors(c, d).multiplyScalar(s) }; });
    dir.forEach((d, i) => { const m = arms[side][i]; m.position.copy(J[i]); quatOf(m.quaternion, d, V(0.05, 0.30, s).lerp(frames[i].n, k)); });
    for (const { m, list } of flock) {
      list.forEach((f, i) => {
        const fr = frames[f.bone], d = dir[f.bone], baseP = J[f.bone].clone().lerp(J[f.bone + 1], f.p);
        const rd = V(f.r[0], f.r[1], f.r[2] * s).normalize(), rn = f.grip ? V(0.9, -0.1, 0.6 * s) : V(0.05, 0.30, s);
        const sd = fr.c.clone().multiplyScalar(cos(f.fan)).addScaledVector(d, sin(f.fan)), sn = fr.n.clone();
        sd.addScaledVector(fr.n, (f.len > 0.2 ? -flapVel * 0.10 : 0) + sin(U.uTime.value * 31 + i * 1.7) * 0.012 * air);
        if (k < 0.3 && !f.grip) rd.addScaledVector(rn, sin(U.uTime.value * 17 + i * 2.3 + s) * 0.018 * air).normalize();
        quatOf(q1, rd, rn); quatOf(q2, sd.normalize(), sn); q1.slerp(q2, k);
        const nrm = V(0, 0, 1).applyQuaternion(q1), y = V(0, 1, 0).applyQuaternion(q1);
        baseP.addScaledVector(nrm, f.lay + 0.004).addScaledVector(y, -f.off);
        mm.compose(baseP, q1, vX.set(f.wid, f.len, f.len * 0.55)); m.setMatrixAt(i * 2 + side, mm);
      });
      m.instanceMatrix.needsUpdate = true;
    }
  }

  // 2-bone IK legs + feathered thighs + webbed orange feet
  const T1 = 0.33, T2 = 0.315;
  const legSkin = phys({ color: '#f08a3c', roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  const webMat = phys({ color: '#f59a48', roughness: 0.5, clearcoat: 0.3, side: THREE.DoubleSide });
  const legPlume = (() => {
    const L = new Plume(false), r = u => lerp(0.088, 0.021, smooth(0, 0.86, u)) * sqrt(clamp((u + 0.05) / 0.1));
    const at = (u, a) => V(cos(a) * r(u) * 1.12, u * T1 * 0.93, sin(a) * r(u) * 0.86);
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const a = j / 12 * TAU; L.vert(at(i / 12, a), V(cos(a), 0.2, sin(a)).normalize(), 0.2, 0.3, C('#eef0f3'), 0); }
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const a = i * 13 + j, b = a + 13; L.idx.push(a, b, a + 1, b, b + 1, a + 1); }
    for (let i = 0; i < 10; i++) {
      const u = lerp(0.0, 0.92, i / 9), n = max(6, ceil(lerp(12, 6, u)));
      for (let j = 0; j < n; j++) {
        const a = (j + (i % 2) * 0.5 + rnd(-0.2, 0.2)) / n * TAU, nn = V(cos(a), 0.22, sin(a)).normalize(), d = V(0, 1, 0).addScaledVector(nn, -nn.y).normalize();
        L.feather(at(u, a), d, nn, lerp(0.068, 0.042, u), lerp(0.042, 0.024, u), { lift: rnd(0.04, 0.1), curl: -0.1, c0: grey.clone().lerp(white, 0.4), c1: white, rows: 2 });
      }
    }
    return L.geometry();
  })();
  const shankG = (() => {
    const g = [flat(surf(10, 8, (u, v) => { const a = v * TAU, r = lerp(0.0145, 0.0115, sin(PI * u)); return [cos(a) * r * 1.1, u * T2, sin(a) * r]; }, true)), flat(ball(V(0, 0, 0), 0.0185, 1.05, 1, 0.95, 8))];
    return mergeGeometries(g);
  })();
  const TOES = [[0.155, -0.035], [0.172, 0.012], [0.142, 0.062], [-0.03, 0.055]];
  const footG = s => {
    const pts = TOES.map(([x, zz]) => V(x, 0, zz * -s)), web = [];
    for (let k = 0; k < 3; k++) web.push(flat(surf(6, 6, (u, v) => {
      const a = pts[k].clone().lerp(pts[k + 1], v), sc = u * (1 - 0.2 * sin(PI * v));
      return [a.x * sc - 0.008, -0.004 * sin(PI * v) * u - 0.03 * smooth(0.62, 1, u) * (k < 2 ? 1 : 0.4), a.z * sc];
    })));
    const toe = pts.map(p => { const e = p.clone(); return flat(bend([V(-0.008, 0.006, 0), e.clone().multiplyScalar(0.45).setY(0.007), e.clone().multiplyScalar(0.78).setY(-0.004), e.clone().multiplyScalar(1.02).setY(-0.026)], 0.0062, 10, 6)); });
    const claw = pts.map(p => flat(ball(p.clone().multiplyScalar(1.035).setY(-0.03), 0.0058, 1.5, 0.8, 0.8, 8)));
    return { web: mergeGeometries(web), toe: mergeGeometries(toe), claw: mergeGeometries(claw) };
  };
  const clawMat = std({ color: '#4c3a30', roughness: 0.5 });
  const legs = [1, -1].map(s => {
    const thigh = mesh(legPlume, legPlumeMat), shank = mesh(shankG, legSkin), foot = new THREE.Group(), f = footG(s);
    foot.add(mesh(f.web, webMat), mesh(f.toe, legSkin), mesh(f.claw, clawMat)); return { thigh, shank, foot };
  });
  const legRoot = new THREE.Group(); legs.forEach(l => legRoot.add(l.thigh, l.shank, l.foot));

  const st = { jaw: 0, sag: 0.05, sagV: 0, sway: 0, swayV: 0, lump: 0, lumpU: 0.5, yaw: 0, pitch: 0, blink: 0, nextBlink: 2, lookT: 0, nextLook: 3, gulp: -1, k: 0, lagF: 0, prevFlap: 0 };
  const eul = new THREE.Euler(), qb = new THREE.Quaternion(), qh = new THREE.Quaternion(), tv = V();
  const mouth = new THREE.Object3D(); mouth.position.set(BILL * 0.46, -0.03, 0); billTilt.add(mouth);
  const eyePoint = new THREE.Object3D(); eyePoint.position.set(0.40, 1.80, 0); head.add(eyePoint);

  function legIK(leg, s, hip, foot, tilt) {
    const D = foot.clone().sub(hip), dl = min(D.length(), T1 + T2 - 0.001), dn = D.normalize(), along = (dl * dl + T1 * T1 - T2 * T2) / (2 * dl);
    const pole = V(-1, 0.25, 0.18 * s); pole.addScaledVector(dn, -pole.dot(dn)).normalize();
    const hock = hip.clone().addScaledVector(dn, along).addScaledVector(pole, sqrt(max(0, T1 * T1 - along * along)));
    const orient = (m, from, to) => {
      const y = to.clone().sub(from).normalize(), z0 = V(0, 0, 1), x = V().crossVectors(y, z0).normalize(), z = V().crossVectors(x, y);
      m.position.copy(from); m.quaternion.setFromRotationMatrix(bas.makeBasis(x, y, z));
    };
    orient(leg.thigh, hip, hock); orient(leg.shank, hock, foot);
    leg.foot.position.copy(foot); leg.foot.rotation.set(0, -0.10 * s, tilt);
  }

  return {
    bird, legRoot, st, mouth, eyePoint, head, body,
    pedalTilt: a => 0.10 + 0.20 * sin(a + 0.6),
    eat() { st.lump = 1; st.lumpU = 0.5; st.sagV += 1.9; st.gulp = 0; },
    update(dt, s) {
      const t = U.uTime.value, k = st.k = damp(st.k, s.fly, 6.5, dt), up = smooth(0, 1, k);
      const beat = s.crank, eff = s.effort, crouch = s.sprint * 0.14;
      const shock = s.shock || 0;
      const crash = s.crashPose;
      const detach = crash ? crash.pel.detach * (1 - crash.remount) : 0;
      const dazed = Boolean(crash && crash.pel.landed && detach > 0.25);
      eul.set(
        (sin(beat) * 0.045 * eff + s.balance * 0.5) * (1 - detach) + (dazed ? sin(t * 4.2) * 0.06 : sin(t * 20) * shock * 0.12),
        sin(beat) * 0.03 * eff * (1 - detach),
        (-crouch + up * 0.04 + sin(beat * 2 + 0.5) * 0.012 * eff) * (1 - detach) + (dazed ? -0.08 + sin(t * 3.1) * 0.04 : shock * 0.14)
      );
      qb.setFromEuler(eul);
      const bob = (abs(sin(beat)) * 0.009 * eff + s.bump * 0.5) * (1 - detach);
      bird.quaternion.copy(qb);
      bird.position.copy(BIKE.pivot).sub(tv.copy(BIKE.pivot).applyQuaternion(qb));
      bird.position.y += bob + sin(t * 1.7) * 0.0025 + up * s.flapY * 0.035;

      // Head tracking: nearby fish > gulp > dazed crash wobble > shock > natural look
      st.nextLook -= dt; if (st.nextLook < 0) { st.lookT = rnd() < 0.55 ? 0 : rnd(-0.65, 0.65); st.nextLook = rnd(1.5, 4.0); }
      let yawT = s.pov ? 0 : st.lookT, pitchT = sin(t * 0.9) * 0.02 - s.sprint * 0.05 + up * 0.08;
      let jawT = s.pant * (0.05 + 0.035 * sin(t * 9)) + shock * 0.55;
      if (dazed) {
        yawT = sin(t * 4.2) * 0.48;
        pitchT = -0.14 + sin(t * 2.8) * 0.10;
        jawT = 0.24 + abs(sin(t * 6.5)) * 0.22;
      } else if (detach > 0.1) {
        yawT = -crash.dir * 0.45;
        pitchT = 0.28;
        jawT = 0.62;
      }
      if (s.fish) {
        const d = s.fish;
        yawT = clamp(atan2(-d.z, d.x), -1.15, 1.15);
        pitchT = clamp(atan2(d.y, hypot(d.x, d.z)) + 0.25, -0.4, 0.85);
        jawT = max(jawT, smooth(1.0, 0.45, s.fishT) * 0.68);
      }
      if (st.gulp >= 0) {
        st.gulp += dt; const g = st.gulp;
        pitchT = smooth(0.12, 0.45, g) * (1 - smooth(1.1, 1.6, g)) * 0.78; yawT = 0; jawT = g < 0.12 ? 0.38 : 0;
        st.lumpU = lerp(0.5, -0.12, smooth(0.4, 1.0, g)); st.lump = 1 - smooth(0.85, 1.12, g);
        uni.uGulp.value = lerp(6.2, 0.4, smooth(0.85, 1.85, g));
        uni.uGulpA.value = 0.024 * smooth(0.85, 1.02, g) * (1 - smooth(1.6, 1.92, g));
        if (g > 2.05) { st.gulp = -1; uni.uGulpA.value = 0; }
      }
      const quick = s.fish || st.gulp >= 0 || shock > 0.1 ? 10 : 3.5;
      st.yaw = damp(st.yaw, yawT, quick, dt); st.pitch = damp(st.pitch, pitchT, quick, dt); st.jaw = damp(st.jaw, jawT, 16, dt);
      const sa = s.steerAngle || 0;
      const yaw = st.yaw - eul.y - sa * -0.35, pit = st.pitch - eul.z, roll = -eul.x - s.lean * 0.55;
      const w = [0, 0.06, 0.12, 0.16, 0.2, 0.22, 0.24], stretch = up * 0.16 + crouch * 0.8;
      for (let i = 1; i <= 6; i++) {
        bones[i].rotation.set(roll * w[i], yaw * w[i], pit * w[i] + [0, -0.5, -0.45, 0.1, 0.35, 0.35, 0.15][i] * stretch * 1.4 + sin(beat * 2 + i * 0.8) * 0.008 * eff);
      }
      tail.rotation.set(0, sin(beat) * 0.07 * eff + sa * 0.4, up * -0.1 + sin(t * 2.1) * 0.03);

      // Pouch spring pendulum
      const sagT = 0.045 + st.lump * 0.12 + st.jaw * 0.17 + s.pant * 0.012;
      st.sagV += ((sagT - st.sag) * 150 - st.sagV * 9 - s.accY * 0.035) * dt;
      st.sag = clamp(st.sag + st.sagV * dt, 0.012, 0.27);
      st.swayV += ((-eul.x * 1.4 - s.lean * 0.5 - st.sway) * 90 - st.swayV * 5 + sa * 5) * dt;
      st.sway += st.swayV * dt;
      billTilt.getWorldQuaternion(qh).invert();
      tv.set(0, -1, 0).applyQuaternion(qh);
      tv.x -= s.wind * 0.014 * (0.4 + st.sag * 2);
      tv.z += st.sway * 0.7 + sin(t * 13) * 0.02 * s.wind * 0.1;
      tv.normalize();
      shapePouch(st.jaw, st.sag, tv.x, min(-0.2, tv.y), tv.z, st.lump, st.lumpU);

      // Eyes (rapid dazed blinks on crash landing; wide open in initial shock)
      st.nextBlink -= dt; if (st.nextBlink < 0) { st.blink = 1; st.nextBlink = dazed ? rnd(0.35, 0.85) : rnd(1.4, 4.8); }
      st.blink = max(0, st.blink - dt * (dazed ? 7.5 : 5.5));
      const lid = (shock > 0.35 && !dazed) ? 0 : max(sin(PI * st.blink), st.gulp > 0.35 && st.gulp < 1.35 ? 0.75 : 0, (dazed ? 0.28 : 0.05) + s.sprint * 0.25);
      for (const e of eyes) {
        e.up.rotation.set(lerp(-0.72, 1.0, lid), 0, 0);
        e.low.rotation.set(PI + lerp(0.62, -0.42, lid), 0, 0);
        e.eye.rotation.set(clamp(-st.pitch * 0.2, -0.2, 0.2), clamp((yawT - st.yaw) * 0.35, -0.3, 0.3), 0);
      }

      // Legs IK (detach smoothly from fallen bike pedals during crash -> flail airborne -> splay sitting on asphalt!)
      legs.forEach((l, i) => {
        const sd = i ? -1 : 1, hip = V(-0.105, 0.845, 0.098 * sd).applyQuaternion(qb).add(bird.position);
        const p = bike.pedals[i], tl = p.rotation.z;
        const pedalFoot = V(p.position.x - sin(tl) * 0.024 - 0.012, p.position.y + cos(tl) * 0.024, p.position.z - 0.008 * sd);
        if (detach > 0.01) {
          const freeFoot = dazed
            ? V(0.35 + (i ? 0.04 : -0.03), 0.73, 0.21 * sd)
            : V(0.06 + sin(t * 22 + i * PI) * 0.14, 0.42 + cos(t * 22 + i * PI) * 0.11, 0.18 * sd);
          const freeTilt = dazed ? -0.38 : sin(t * 20 + i * PI) * 0.45;
          pedalFoot.lerp(freeFoot, detach);
          legIK(l, sd, hip, pedalFoot, lerp(tl, freeTilt, detach));
        } else {
          legIK(l, sd, hip, pedalFoot, tl);
        }
      });

      // Wings IK + flight feather posing (detach smoothly from fallen handlebars during crash!)
      const flap = s.flap;
      flapVel = clamp((flap - st.prevFlap) / max(dt, 0.001) / 6, -1.4, 1.4) * up;
      st.prevFlap = flap; st.lagF = damp(st.lagF, flap, 14, dt);
      bird.updateWorldMatrix(true, false);
      [1, -1].forEach((sd, i) => {
        const g = bike.grips[i].getWorldPosition(V()); bird.worldToLocal(g); g.y += 0.022;
        if (detach > 0.01) {
          const propGrip = V(0.18, 0.80, 0.42 * sd);
          g.lerp(propGrip, detach);
        }
        poseWing(sd, g, up, flap, st.lagF, clamp(s.wind / 9));
      });

      // Verlet sailor scarf (feels crosswind + passing vehicle slipstream draft!)
      knotM.position.copy(knot);
      const h = min(dt, 1 / 40), wind = (dazed ? 1.2 : 0.9 + s.wind), cw = ((s.crosswind || 0) + (s.draft || 0) * 1.4) * 3.8;
      for (const tl of tails) {
        for (let i = 1; i <= SN; i++) {
          const p = tl.p[i], q = tl.q[i], vx = (p.x - q.x) * 0.962, vy = (p.y - q.y) * 0.962, vz = (p.z - q.z) * 0.962; q.copy(p);
          const gust = sin(t * 7.3 + i * 0.55 + tl.k * 2) * 0.5 + sin(t * 12.7 + i * 0.9) * 0.35;
          p.x += vx - wind * 2.7 * h * h;
          p.y += vy + (-8.2 + wind * 0.55 + gust * wind * 2.6) * h * h;
          p.z += vz + (sin(t * 5.1 + i * 0.6 + tl.k) * wind * 1.7 + 1.6 + tl.k + cw) * h * h;
        }
        for (let it = 0; it < 4; it++) {
          tl.p[0].copy(knot);
          for (let i = 1; i <= SN; i++) {
            const a = tl.p[i - 1], b = tl.p[i], d = tv.copy(b).sub(a), e = d.length() || 1e-5, f = (e - tl.len) / e;
            if (i > 1) { a.addScaledVector(d, f * 0.5); b.addScaledVector(d, -f * 0.5); } else b.addScaledVector(d, -f);
          }
          for (let i = 1; i <= SN; i++) {
            const p = tl.p[i], ex = (p.x + 0.13) / 0.46, ey = (p.y - 1.0) / 0.245, ez = p.z / 0.265, r = sqrt(ex * ex + ey * ey + ez * ez);
            if (r < 1 && r > 0.01) { p.y += (1 - r) * 0.2; p.z += (1 - r) * 0.06 * sign(p.z || 1); }
          }
        }
        const pos = tl.g.attributes.position;
        for (let i = 0; i <= SN; i++) {
          const a = tl.p[max(0, i - 1)], b = tl.p[min(SN, i + 1)], d = tv.copy(b).sub(a).normalize();
          const wv = V(d.y * 0.35, 0.75, 0.65 + sin(t * 5 + i * 0.7) * 0.3); wv.addScaledVector(d, -wv.dot(d)).normalize();
          const hw = lerp(0.02, 0.036, smooth(0, 0.3, i / SN));
          for (let j = 0; j <= 2; j++) {
            const o = (j / 2 - 0.5) * 2 * hw;
            pos.setXYZ(i * 3 + j, tl.p[i].x + wv.x * o, tl.p[i].y + wv.y * o, tl.p[i].z + wv.z * o);
          }
        }
        pos.needsUpdate = true; tl.g.computeVertexNormals();
      }
    }
  };
}
