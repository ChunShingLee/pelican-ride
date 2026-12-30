import * as THREE from './graphics.js';
import {
  PI, TAU, sin, cos, abs, sqrt, atan2, floor, max, lerp, smooth, V, UP,
  Kit, rod, bend, ball, box, surf, canvasTex, mesh, std, phys, mergeGeometries, flat, pelicanIcon
} from './geom.js';

export const BIKE = {
  rear: V(-0.5, 0.34), front: V(0.62, 0.34), bb: V(-0.05, 0.30), R: 0.34, base: 1.12,
  crank: 0.135, ring: 0.084, cog: 0.035, chainZ: 0.046,
  headLo: V(0.475, 0.60), headHi: V(0.415, 0.775), seat: V(-0.205, 0.715), pivot: V(-0.22, 0.78),
  grip: s => V(0.245, 0.965, 0.3 * s)
};
BIKE.ratio = BIKE.ring / BIKE.cog;

export function buildBike(fontFamily = 'sans-serif') {
  const M = {
    paint: phys({ color: '#0c3d30', roughness: 0.42, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }),
    chrome: std({ color: '#e4e8ea', roughness: 0.14, metalness: 1 }),
    steel: std({ color: '#8d9396', roughness: 0.34, metalness: 1 }),
    gold: std({ color: '#e0ad4c', roughness: 0.3, metalness: 0.95 }),
    rubber: std({ color: '#1b1c1e', roughness: 0.82 }),
    wall: std({ color: '#d9c9a3', roughness: 0.8 }),
    leather: phys({ color: '#7a3f1e', roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35, side: THREE.DoubleSide }),
    red: phys({ color: '#d2261c', roughness: 0.25, clearcoat: 1, emissive: '#ff2a12', emissiveIntensity: 0 })
  };
  const root = new THREE.Group(), kit = new Kit();
  const { rear, front, bb, headLo, headHi, seat } = BIKE;
  const z = (v, d) => V(v.x, v.y, d);
  const mix = (a, b, t) => a.clone().lerp(b, t);

  // Frame tubes with gold lug rings & pinstripes
  const topH = mix(headLo, headHi, 0.74), top2H = mix(headLo, headHi, 0.36), top2S = mix(bb, seat, 0.8);
  const tubes = [[bb, seat, 0.0145], [seat, topH, 0.0145], [top2S, top2H, 0.0115], [bb, mix(headLo, headHi, 0.1), 0.0165]];
  for (const [a, b, r] of tubes) {
    kit.add(M.paint, rod(a, b, r, r, 10));
    for (const t of [0.035, 0.965]) {
      const c = mix(a, b, t), d = b.clone().sub(a).normalize();
      kit.add(M.paint, rod(c.clone().addScaledVector(d, -0.024), c.clone().addScaledVector(d, 0.024), r + 0.0035, r + 0.0035, 10));
      for (const e of [-0.027, 0.027]) kit.add(M.gold, rod(c.clone().addScaledVector(d, e - 0.0016), c.clone().addScaledVector(d, e + 0.0016), r + 0.0042, r + 0.0042, 10));
    }
    for (const s of [-1, 1]) kit.add(M.gold, rod(z(mix(a, b, 0.14), s * (r + 0.0002)), z(mix(a, b, 0.86), s * (r + 0.0002)), 0.0011, 0.0011, 5));
  }
  kit.add(M.paint, rod(headLo, headHi, 0.021, 0.021, 12))
    .add(M.chrome, rod(mix(headLo, headHi, -0.06), mix(headLo, headHi, 0.05), 0.025, 0.025, 12))
    .add(M.chrome, rod(mix(headLo, headHi, 0.95), mix(headLo, headHi, 1.07), 0.025, 0.025, 12));
  kit.add(M.paint, rod(z(bb, -0.036), z(bb, 0.036), 0.024, 0.024, 12));
  for (const s of [-1, 1]) {
    kit.add(M.paint, bend([z(bb, 0.02 * s), V(-0.2, 0.312, 0.042 * s), z(rear, 0.056 * s)], 0.0095, 16, 7));
    kit.add(M.paint, rod(z(seat, 0.014 * s), z(rear, 0.056 * s), 0.0075, 0.0075, 8));
    kit.add(M.chrome, rod(z(rear, 0.05 * s), z(rear, 0.078 * s), 0.009, 0.009, 8));
  }

  // Leather spring saddle
  const down = seat.clone().sub(bb).normalize(), post = seat.clone().addScaledVector(down, 0.035);
  kit.add(M.chrome, rod(seat, post, 0.0125, 0.0125, 10));
  const saddle = surf(18, 14, (u, v) => {
    const x = lerp(-0.355, -0.075, u), a = (v - 0.5) * PI * 1.02;
    const w = lerp(0.098, 0.021, smooth(0.12, 0.78, u)) * sqrt(Math.min(1, Math.max(0.05, u / 0.06))) * sqrt(Math.min(1, Math.max(0.1, (1 - u) / 0.05)));
    const h = 0.775 + 0.012 * (1 - smooth(0, 0.3, u)) - 0.008 * sin(PI * u);
    return [x, h - (1 - cos(a)) * 0.046, sin(a) * w];
  });
  kit.add(M.leather, saddle);
  for (const s of [-1, 1]) {
    const helix = Array.from({ length: 45 }, (_, i) => V(-0.31 + cos(i / 44 * TAU * 4.5) * 0.017, 0.688 + i / 44 * 0.06, 0.055 * s + sin(i / 44 * TAU * 4.5) * 0.017));
    kit.add(M.chrome, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 72, 0.0032, 5));
    kit.add(M.chrome, bend([V(-0.31, 0.686, 0.055 * s), V(-0.25, 0.705, 0.03 * s), V(-0.12, 0.742, 0.012 * s)], 0.0045, 12, 6));
    kit.add(M.gold, ball(V(-0.338, 0.768, 0.06 * s), 0.006, 1, 1, 1, 8));
  }

  // Fenders + white tail tip + red reflector
  const fender = (c, a0, a1, w = 0.031) => surf(36, 8, (u, v) => {
    const a = lerp(a0, a1, u), t = (v - 0.5) * PI * 0.96, r = 0.372 - (1 - cos(t)) * 0.024;
    return [c.x + cos(a) * r, c.y + sin(a) * r, sin(t) * w];
  });
  const line = (c, a0, a1, s) => bend(Array.from({ length: 18 }, (_, i) => {
    const a = lerp(a0, a1, i / 17); return V(c.x + cos(a) * 0.3665, c.y + sin(a) * 0.3665, s * 0.0245);
  }), 0.0012, 36, 5);
  kit.add(M.paint, fender(rear, 0.02, 3.62)).add(M.gold, line(rear, 0.1, 3.3, 1)).add(M.gold, line(rear, 0.1, 3.3, -1));
  const tailMat = std({ color: '#f4f1e6', roughness: 0.4, side: THREE.DoubleSide });
  kit.add(tailMat, surf(8, 8, (u, v) => {
    const a = lerp(3.36, 3.63, u), t = (v - 0.5) * PI * 0.97, r = 0.3745 - (1 - cos(t)) * 0.024;
    return [rear.x + cos(a) * r, rear.y + sin(a) * r, sin(t) * 0.0325];
  }));
  const tailLamp = mesh(rod(V(-0.862, 0.455, 0), V(-0.885, 0.452, 0), 0.024, 0.02, 16), M.red);
  root.add(tailLamp);
  kit.add(M.chrome, rod(V(-0.858, 0.456, 0), V(-0.872, 0.454, 0), 0.027, 0.027, 14));
  for (const s of [-1, 1]) for (const a of [2.35, 3.3]) {
    kit.add(M.chrome, rod(z(rear, 0.066 * s), V(rear.x + cos(a) * 0.36, rear.y + sin(a) * 0.36, 0.031 * s), 0.0024, 0.0024, 5));
  }

  // Rear rack + license plate "鹈 0817"
  for (const s of [-1, 1]) {
    kit.add(M.steel, bend([V(-0.24, 0.706, 0.03 * s), V(-0.31, 0.722, 0.062 * s), V(-0.6, 0.724, 0.066 * s), V(-0.77, 0.724, 0.055 * s), V(-0.79, 0.724, 0)], 0.0055, 22, 6));
    kit.add(M.steel, rod(z(rear, 0.07 * s), V(-0.60, 0.722, 0.066 * s), 0.0048, 0.0048, 6))
      .add(M.steel, rod(z(rear, 0.07 * s), V(-0.70, 0.722, 0.062 * s), 0.0048, 0.0048, 6));
  }
  for (const x of [-0.36, -0.46, -0.56, -0.66, -0.75]) kit.add(M.steel, rod(V(x, 0.724, -0.064), V(x, 0.724, 0.064), 0.0042, 0.0042, 6));

  const drawPlate = (c, w, h, f) => {
    c.fillStyle = '#f7f3e4'; c.fillRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = '#1452a0'; c.lineWidth = 7; c.strokeRect(9, 9, w - 18, h - 18);
    c.textAlign = 'center'; c.font = '700 58px ' + f; c.fillText('鹈 0817', w / 2, 86);
  };
  const plateTex = canvasTex(256, 128, (c, w, h) => drawPlate(c, w, h, fontFamily));
  const pl = mesh(new THREE.PlaneGeometry(0.135, 0.068), std({ map: plateTex, roughness: 0.35 }));
  kit.add(M.steel, box(0.003, 0.07, 0.138, -0.794, 0.69, 0));
  pl.position.set(-0.798, 0.69, 0); pl.rotation.y = -PI / 2; root.add(pl);

  // Half chain guard + gold "鹈鹕牌" decal
  const g1 = V(-0.535, 0.398), g2 = V(-0.545, 0.366), cr = 0.118, shape = new THREE.Shape();
  shape.moveTo(g2.x, g2.y); shape.quadraticCurveTo(g1.x - 0.03, (g1.y + g2.y) / 2 + 0.004, g1.x, g1.y);
  shape.lineTo(bb.x - 0.02, bb.y + cr - 0.002);
  shape.absarc(bb.x, bb.y, cr, 1.72, -0.62, true);
  shape.absarc(bb.x, bb.y, 0.083, -0.62, 1.72, false);
  shape.lineTo(g2.x, g2.y);
  const guard = new THREE.ExtrudeGeometry(shape, { depth: 0.013, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 24 }).translate(0, 0, 0.057);
  kit.add(M.paint, guard);
  const drawGuardText = (c, w, h, f) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#edc163'; c.font = '700 62px ' + f; c.textBaseline = 'middle'; c.textAlign = 'center';
    c.fillText('鹈鹕牌', w * 0.44, h / 2 + 2);
    c.fillRect(16, h / 2 - 2, 110, 4); c.fillRect(320, h / 2 - 2, 170, 4);
  };
  const guardTex = canvasTex(512, 64, (c, w, h) => drawGuardText(c, w, h, fontFamily));
  const decal = mesh(new THREE.PlaneGeometry(0.40, 0.0375), std({ map: guardTex, transparent: true, metalness: 0.6, roughness: 0.35 }), false);
  decal.position.set(-0.292, 0.397, 0.0742); decal.rotation.z = atan2(bb.y + cr - g1.y, bb.x - g1.x) * 0.7; root.add(decal);

  // Kickstand (folded)
  kit.add(M.steel, rod(V(-0.4, 0.315, -0.07), V(-0.74, 0.27, -0.085), 0.006, 0.006, 6))
    .add(M.rubber, rod(V(-0.72, 0.272, -0.084), V(-0.75, 0.268, -0.086), 0.009, 0.009, 6));
  kit.into(root);

  // Spoked wheels with high-speed blur disc
  const wheel = (n, flange) => {
    const g = new THREE.Group(), k = new Kit(), thin = new Kit();
    k.add(M.rubber, new THREE.TorusGeometry(0.3225, 0.0175, 12, 48));
    for (const s of [-1, 1]) k.add(M.wall, new THREE.TorusGeometry(0.3165, 0.0062, 6, 48).translate(0, 0, 0.0125 * s));
    k.add(M.chrome, new THREE.TorusGeometry(0.3015, 0.0085, 8, 48).scale(1, 1, 1.6));
    k.add(M.chrome, rod(V(0, 0, -0.05), V(0, 0, 0.05), 0.013, 0.013, 12));
    for (const s of [-1, 1]) k.add(M.chrome, rod(V(0, 0, 0.03 * s), V(0, 0, 0.035 * s), flange, flange, 16));
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, s = i % 2 ? 1 : -1, h = a + (i % 4 < 2 ? 1 : -1) * 1.05;
      thin.add(M.chrome, rod(V(cos(h) * flange * 0.9, sin(h) * flange * 0.9, 0.032 * s), V(cos(a) * 0.3, sin(a) * 0.3, 0.004 * s), 0.0014, 0.0014, 4));
    }
    k.add(M.chrome, rod(V(0.296, 0, 0), V(0.262, 0, 0), 0.0032, 0.0032, 6));
    k.into(g); thin.into(g, false, false);
    const refl = mesh(box(0.012, 0.075, 0.012, 0.2, 0, 0), std({ color: '#ff8a1a', roughness: 0.25, emissive: '#ff6a00', emissiveIntensity: 0.3 }), false);
    g.add(refl);
    const blur = mesh(new THREE.RingGeometry(0.03, 0.296, 36), std({ color: '#cfd6da', transparent: true, opacity: 0, metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide, depthWrite: false }), false, false);
    g.add(blur); g.userData.blur = blur.material;
    return g;
  };
  function teeth(n, r1, r0) {
    const s = new THREE.Shape();
    for (let i = 0; i < n * 4; i++) {
      const a = i / (n * 4) * TAU, r = i % 4 < 2 ? r1 : r0;
      s[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r);
    }
    s.closePath(); return s;
  }
  const rearWheel = wheel(24, 0.028); rearWheel.position.copy(rear);
  const cogShape = teeth(16, BIKE.cog + 0.003, BIKE.cog - 0.002); cogShape.holes.push(new THREE.Path().absarc(0, 0, 0.014, 0, TAU));
  rearWheel.add(mesh(new THREE.ExtrudeGeometry(cogShape, { depth: 0.004, bevelEnabled: false }).translate(0, 0, BIKE.chainZ - 0.002), M.steel, false));
  root.add(rearWheel);

  // Crankset + pedals
  const crank = new THREE.Group(); crank.position.copy(bb); root.add(crank);
  const ringS = teeth(32, BIKE.ring + 0.003, BIKE.ring - 0.003);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + 0.3, h = new THREE.Path();
    h.absellipse(cos(a) * 0.049, sin(a) * 0.049, 0.021, 0.0165, 0, TAU, false, a); ringS.holes.push(h);
  }
  const ck = new Kit();
  ck.add(M.chrome, new THREE.ExtrudeGeometry(ringS, { depth: 0.004, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, BIKE.chainZ - 0.002));
  ck.add(M.chrome, rod(V(0, 0, -0.088), V(0, 0, 0.094), 0.0095, 0.0095, 8))
    .add(M.chrome, rod(V(0, 0, BIKE.chainZ), V(0, 0, 0.09), 0.017, 0.014, 8));
  for (const s of [-1, 1]) {
    const e = V(BIKE.crank * s, 0, 0.088 * s);
    ck.add(M.chrome, rod(V(0, 0, 0.086 * s), e, 0.0125, 0.009, 8))
      .add(M.chrome, ball(V(0, 0, 0.086 * s), 0.018, 1, 1, 0.8, 10))
      .add(M.chrome, ball(e, 0.0125, 1, 1, 0.8, 10));
  }
  ck.into(crank);
  const pedals = [1, -1].map(s => {
    const p = new THREE.Group(), k = new Kit();
    k.add(M.steel, rod(V(0, 0, -0.045 * s), V(0, 0, 0.05 * s), 0.006, 0.006, 6));
    for (const x of [-0.03, 0.03]) k.add(M.rubber, box(0.024, 0.022, 0.086, x, 0, 0.004 * s));
    for (const q of [-0.041, 0.048]) k.add(M.chrome, box(0.084, 0.012, 0.003, 0, 0, q * s));
    k.add(M.red, box(0.003, 0.012, 0.03, -0.0435, 0, 0.004 * s)).add(M.red, box(0.003, 0.012, 0.03, 0.0435, 0, 0.004 * s));
    k.into(p); root.add(p); return p;
  });

  // Moving roller chain (InstancedMesh)
  const C1 = bb, C2 = rear, r1 = BIKE.ring, r2 = BIKE.cog, D = C1.clone().sub(C2), L = D.length(), phi = atan2(D.y, D.x);
  const al = Math.acos(-(r1 - r2) / L), nT = phi + al, nB = phi - al, run = sqrt(L * L - (r1 - r2) ** 2);
  const arc1 = nT - nB, arc2 = TAU - arc1, total = 2 * run + arc1 * r1 + arc2 * r2;
  const links = floor(total / 2 / 0.016) * 2, pitch = total / links;
  const pt = (c, r, a) => [c.x + cos(a) * r, c.y + sin(a) * r];
  function chainAt(l) {
    l = ((l % total) + total) % total;
    if (l < run) { const a = pt(C2, r2, nT), b = pt(C1, r1, nT), t = l / run; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), nT - PI / 2]; }
    l -= run; if (l < arc1 * r1) { const a = nT - l / r1; return [...pt(C1, r1, a), a - PI / 2]; }
    l -= arc1 * r1; if (l < run) { const a = pt(C1, r1, nB), b = pt(C2, r2, nB), t = l / run; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), nB - PI / 2]; }
    l -= run; const a = nB - l / r2; return [...pt(C2, r2, a), a - PI / 2];
  }
  const linkG = mergeGeometries([
    flat(rod(V(-pitch / 2, 0, -0.0035), V(-pitch / 2, 0, 0.0035), 0.0034, 0.0034, 6)),
    flat(box(pitch * 1.25, 0.0062, 0.0012, 0, 0, 0.003)),
    flat(box(pitch * 1.25, 0.0062, 0.0012, 0, 0, -0.003))
  ]);
  const chain = new THREE.InstancedMesh(linkG, M.steel, links);
  chain.castShadow = false; chain.frustumCulled = false; root.add(chain);
  const m4 = new THREE.Matrix4();

  // Steering assembly: fork, handlebars, headlight, ringing bell, woven rattan basket
  const axis = headHi.clone().sub(headLo).normalize(), q0 = new THREE.Quaternion().setFromUnitVectors(UP, axis);
  const steer = new THREE.Group(); steer.position.copy(headLo); steer.quaternion.copy(q0); root.add(steer);
  const inner = new THREE.Group(); inner.quaternion.copy(q0).invert(); inner.position.copy(headLo).negate().applyQuaternion(inner.quaternion); steer.add(inner);
  const fk = new Kit(), crown = headLo.clone().addScaledVector(axis, -0.02);
  fk.add(M.chrome, box(0.045, 0.028, 0.104, crown.x, crown.y, 0));
  for (const s of [-1, 1]) {
    fk.add(M.paint, bend([z(crown, 0.046 * s), V(0.522, 0.5, 0.049 * s), V(0.56, 0.42, 0.05 * s), z(front, 0.052 * s)], 0.0105, 16, 8));
    fk.add(M.chrome, rod(z(front, 0.048 * s), z(front, 0.072 * s), 0.009, 0.009, 8));
    for (const a of [2.6, 3.2]) fk.add(M.chrome, rod(z(front, 0.06 * s), V(front.x + cos(a) * 0.36, front.y + sin(a) * 0.36, 0.031 * s), 0.0024, 0.0024, 5));
    const p = [V(0.395, 0.912, 0), V(0.425, 0.925, 0.07 * s), V(0.437, 0.95, 0.16 * s), V(0.40, 0.972, 0.25 * s), V(0.31, 0.975, 0.295 * s), V(0.19, 0.962, 0.302 * s)];
    fk.add(M.chrome, bend(p, 0.0105, 28, 8));
    fk.add(M.rubber, rod(V(0.315, 0.974, 0.295 * s), V(0.183, 0.961, 0.3025 * s), 0.0165, 0.0165, 10))
      .add(M.rubber, ball(V(0.183, 0.961, 0.3025 * s), 0.0195, 0.6, 1, 1, 10));
    fk.add(M.chrome, bend([V(0.40, 0.905, 0.06 * s), V(0.418, 0.915, 0.17 * s), V(0.375, 0.93, 0.25 * s), V(0.29, 0.935, 0.292 * s), V(0.20, 0.925, 0.30 * s)], 0.0048, 20, 6));
  }
  fk.add(M.chrome, rod(headHi, V(0.393, 0.9, 0), 0.0125, 0.0125, 10))
    .add(M.chrome, ball(V(0.394, 0.912, 0), 0.019, 1, 1, 1, 10))
    .add(M.chrome, rod(V(0.436, 0.9, 0.02), V(0.51, 0.63, 0.02), 0.0035, 0.0035, 6));
  fk.add(M.paint, fender(front, 0.62, 3.5)).add(M.gold, line(front, 0.7, 3.4, 1)).add(M.gold, line(front, 0.7, 3.4, -1));

  // Vintage chrome headlight
  const lampP = V(0.79, 0.775);
  fk.add(M.chrome, new THREE.LatheGeometry([[0, -0.055], [0.012, -0.053], [0.026, -0.04], [0.036, -0.018], [0.04, 0], [0.0425, 0.004], [0.04, 0.008]].map(p => new THREE.Vector2(...p)), 20).rotateZ(-PI / 2).translate(lampP.x, lampP.y, 0));
  fk.add(M.chrome, bend([V(0.62, 0.715, 0), V(0.68, 0.735, 0), V(0.755, 0.755, 0)], 0.006, 12, 6));
  const lamp = mesh(new THREE.SphereGeometry(0.038, 16, 10, 0, TAU, 0, 1.2).scale(1, 0.35, 1).rotateZ(-PI / 2).translate(lampP.x - 0.004, lampP.y, 0), std({ color: '#fff6dc', roughness: 0.12, emissive: '#ffe2a4', emissiveIntensity: 0 }), false);

  // Brass & chrome bicycle bell + acoustic visual wave ring!
  const bell = new THREE.Group(); bell.position.set(0.428, 0.972, 0.125); bell.rotation.z = 0.12;
  bell.add(
    mesh(new THREE.SphereGeometry(0.029, 18, 10, 0, TAU, 0, PI / 2).scale(1, 0.82, 1), M.chrome, false),
    mesh(rod(V(0, -0.012, 0), V(0, 0.003, 0), 0.031, 0.031, 16), M.chrome, false),
    mesh(ball(V(0, 0.024, 0), 0.006, 1, 1, 1, 8), M.gold, false)
  );
  const lever = mesh(bend([V(0.0, -0.008, 0.028), V(-0.016, -0.006, 0.046), V(-0.036, -0.002, 0.05)], 0.0036, 10, 6), M.chrome, false);
  bell.add(lever);

  const waveMat = new THREE.MeshBasicMaterial({ color: '#ffe07a', transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const bellWave = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 32), waveMat);
  bellWave.rotation.y = PI / 2;
  bellWave.position.set(0.65, 1.05, 0);
  bellWave.visible = false;
  inner.add(bellWave);

  // Woven rattan front basket
  const weave = canvasTex(128, 128, (c, w) => {
    c.clearRect(0, 0, w, w); const n = 8, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const over = (i + j) % 2, x = i * s, y = j * s;
      const g = over ? c.createLinearGradient(x, 0, x + s, 0) : c.createLinearGradient(0, y, 0, y + s);
      g.addColorStop(0, '#8a5a2b'); g.addColorStop(0.5, over ? '#e2b872' : '#cf9f5a'); g.addColorStop(1, '#7c4e22'); c.fillStyle = g;
      if (over) c.fillRect(x + 1, y + s * 0.1, s - 2, s * 0.8); else c.fillRect(x + s * 0.1, y + 1, s * 0.8, s - 2);
    }
  }, { repeat: true, mipmap: true });
  const cane = std({ map: weave, alphaTest: 0.5, roughness: 0.75, side: THREE.DoubleSide });
  const bx = 0.605, by = 0.752, bh = 0.165;
  const ringP = (u, k) => {
    const a = u * TAU, c = cos(a), s = sin(a), e = 0.55;
    return [Math.sign(c) * abs(c) ** e * 0.098 * k, Math.sign(s) * abs(s) ** e * 0.155 * k];
  };
  const wall = surf(8, 40, (u, v) => { const [x, zz] = ringP(v, lerp(0.84, 1.06, u)); return [bx + x + u * 0.012, by + u * bh, zz]; }, true);
  { const uv = wall.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 7, uv.getX(i) * 1.5); }
  fk.add(cane, wall).add(cane, surf(3, 24, (u, v) => { const [x, zz] = ringP(v, 0.84 * u); return [bx + x, by + 0.002, zz]; }));
  const rimM = std({ color: '#b98243', roughness: 0.7 });
  for (const [k, y, r] of [[1.07, bh, 0.0085], [0.85, 0, 0.007], [0.96, bh * 0.5, 0.005]]) {
    fk.add(rimM, bend(Array.from({ length: 32 }, (_, i) => { const [x, zz] = ringP(i / 32, k); return V(bx + x + y / bh * 0.012, by + y, zz); }), r, 56, 6, true));
  }
  fk.add(M.steel, rod(V(0.435, 0.905, 0.05), V(0.515, 0.905, 0.05), 0.004, 0.004, 6))
    .add(M.steel, rod(V(0.435, 0.905, -0.05), V(0.515, 0.905, -0.05), 0.004, 0.004, 6));
  fk.into(inner);

  // Head badge ("鹈鹕牌")
  const drawBadge = (c, w, h, f) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#e3b04f'; c.beginPath(); c.ellipse(w / 2, h / 2, 122, 154, 0, 0, TAU); c.fill();
    c.fillStyle = '#c7261b'; c.beginPath(); c.ellipse(w / 2, h / 2, 108, 140, 0, 0, TAU); c.fill();
    pelicanIcon(c, w / 2, 172, 122, '#fff6de');
    c.fillStyle = '#fff6de'; c.textAlign = 'center'; c.font = '700 42px ' + f; c.fillText('鹈鹕牌', w / 2, 276);
  };
  const badgeTex = canvasTex(256, 320, (c, w, h) => drawBadge(c, w, h, fontFamily));
  const bd = mesh(surf(6, 6, (u, v) => { const a = (v - 0.5) * 1.9; return [cos(a) * 0.0225, (u - 0.5) * 0.085, -sin(a) * 0.0225]; }), phys({ map: badgeTex, alphaTest: 0.5, clearcoat: 1, roughness: 0.3 }), false);
  { const uv = bd.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getY(i), uv.getX(i)); }
  bd.position.copy(mix(headLo, headHi, 0.5)); bd.quaternion.copy(q0); root.add(bd);

  const frontWheel = wheel(22, 0.02); frontWheel.position.copy(front);
  inner.add(frontWheel, lamp, bell);
  const beam = new THREE.SpotLight('#ffe3b0', 0, 38, 0.52, 0.88, 1.3);
  beam.position.copy(lampP); beam.target.position.set(7, -0.45, 0); inner.add(beam, beam.target);

  const gripL = [1, -1].map(s => { const o = new THREE.Object3D(); o.position.copy(BIKE.grip(s)); inner.add(o); return o; });
  let ring = 0;

  return {
    root, inner, crank, pedals, grips: gripL, basket: V(bx, by, 0), M,
    refreshFont(f) {
      drawPlate(plateTex.userData.ctx, 256, 128, f); plateTex.needsUpdate = true;
      drawGuardText(guardTex.userData.ctx, 512, 64, f); guardTex.needsUpdate = true;
      drawBadge(badgeTex.userData.ctx, 256, 320, f); badgeTex.needsUpdate = true;
    },
    ringBell() { ring = 1; },
    night(k) { lamp.material.emissiveIntensity = k * 9; beam.intensity = k * 52; M.red.emissiveIntensity = 0.25 + k * 2.2; },
    update(dt, s) {
      rearWheel.rotation.z = -s.wheel; frontWheel.rotation.z = -s.wheel; crank.rotation.z = -s.crank;
      for (const w of [rearWheel, frontWheel]) w.userData.blur.opacity = smooth(3, 11, abs(s.wheelV) * BIKE.R) * 0.22;
      pedals.forEach((p, i) => {
        const a = -s.crank + i * PI;
        p.position.set(bb.x + cos(a) * BIKE.crank, bb.y + sin(a) * BIKE.crank, i ? -0.14 : 0.14);
        p.rotation.z = s.pedalTilt[i];
      });
      steer.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(UP, s.steerAngle || 0));
      for (let i = 0; i < links; i++) {
        const [x, y, a] = chainAt(i * pitch + s.crank * r1);
        m4.makeRotationZ(a).setPosition(x, y, BIKE.chainZ);
        chain.setMatrixAt(i, m4);
      }
      chain.instanceMatrix.needsUpdate = true;
      ring = max(0, ring - dt * 1.6);
      lever.rotation.y = -abs(sin(ring * 24)) * ring * 0.72;
      bell.position.y = 0.972 + sin(ring * 90) * ring * 0.0028;
      if (ring > 0.02) {
        const p = 1 - ring;
        bellWave.visible = true;
        bellWave.scale.setScalar(1 + p * 7.5);
        bellWave.position.set(0.65 + p * 3.8, 1.05 + p * 0.5, 0);
        waveMat.opacity = ring * ring * 0.72;
      } else {
        bellWave.visible = false;
      }
    }
  };
}
