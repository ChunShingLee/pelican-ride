import * as THREE from './graphics.js';
import {
  PI, TAU, sin, cos, min, max, abs, sqrt, atan2, floor, ceil, hypot, sign,
  V, UP, clamp, lerp, smooth, wrapA, rnd, noise, fbm,
  flat, tint, mergeGeometries, Kit, rod, bend, ball, box, surf, canvasTex, mesh, std, phys, patch, U, pelicanIcon
} from './geom.js';

export const BAY = 3.9, CAPE = 1.15, PORT = 5.45;
export const ROAD_HALF = 3.3;

export const hump = (th, c, w) => { const d = abs(wrapA(th - c)) / w; return d < 1 ? (1 - d * d) ** 2 : 0; };
export const roadR = t => 96 + 9 * sin(2 * t + 0.6) + 5 * sin(3 * t + 2.1) + 2.2 * sin(5 * t + 0.4);
export const roadY = t => 4 + 1.8 * sin(2 * t - 0.8) + 1 * sin(3 * t + 1.2);
export const inBay = t => smooth(0.02, 0.5, hump(t, BAY, 0.52));
export const coastR = t => roadR(t) + lerp(17 + 5 * sin(4 * t + 1) + 3 * sin(7 * t) + 26 * hump(t, CAPE, 0.42) + 5 * hump(t, 2.5, 0.8), -27, inBay(t));
const slope = t => { const e = 0.002; return (roadR(t + e) - roadR(t - e)) / (2 * e) / roadR(t); };

export function heightAt(x, z) {
  const r = hypot(x, z), t = atan2(z, x), R = roadR(t), off = (r - R) / sqrt(1 + slope(t) ** 2);
  const bay = inBay(t), d = coastR(t) - r + (noise(x * 0.11, z * 0.11) - 0.5) * 5;
  const n = fbm(x * 0.021 + 40, z * 0.021 + 40, 4);
  let h;
  if (d < 0) h = max(-15, d * 0.13 - 0.06 + (n - 0.5) * 0.5 * smooth(0, -12, d));
  else {
    h = 1.35 * smooth(-0.5, 11, d) + (fbm(x * 0.09, z * 0.09, 3) - 0.5) * 0.9 * smooth(6, 20, d);
    const ridge = 1 - abs(2 * fbm(x * 0.017 + 7, z * 0.017 + 3, 3) - 1);
    h += smooth(9, 66, -off) * (13 + 34 * ridge * ridge * n) * lerp(1, 0.55, hump(t, PORT, 0.8)) * smooth(0, 24, d);
    h += hump(t, CAPE, 0.36) * smooth(4, 16, off) * smooth(0, 9, d) * 5;
  }
  const on = (1 - smooth(3.7, off > 0 ? 9.5 : 11, abs(off))) * (1 - bay);
  return lerp(h, roadY(t) - 0.05, on);
}

export const ROAD = (() => {
  const N = 1200, th = [0], pts = []; let L = 0; const s = [0];
  for (let i = 0; i <= N; i++) {
    const t = i / N * TAU, r = roadR(t);
    pts.push(V(cos(t) * r, roadY(t), sin(t) * r)); th[i] = t;
    if (i) { L += pts[i].distanceTo(pts[i - 1]); s[i] = L; }
  }
  return {
    length: L,
    theta(d) {
      d = ((d % L) + L) % L; let a = 0, b = N;
      while (b - a > 1) { const m = (a + b) >> 1; s[m] <= d ? a = m : b = m; }
      return lerp(th[a], th[b], (d - s[a]) / (s[b] - s[a]));
    },
    dist(t) { const x = ((t % TAU + TAU) % TAU) / TAU * N, i = min(N - 1, floor(x)); return lerp(s[i], s[i + 1], x - i); }
  };
})();

export function roadFrame(t) {
  const e = 0.0015, p = q => { const r = roadR(q); return V(cos(q) * r, roadY(q), sin(q) * r); };
  const a = p(t - e), b = p(t + e), c = p(t);
  const T = b.clone().sub(a), ds = T.length(), R = V().crossVectors(T.normalize(), UP).normalize(), Up = V().crossVectors(R, T);
  const T0 = c.clone().sub(a).normalize(), T1 = b.clone().sub(c).normalize(), turn = T0.x * T1.z - T0.z * T1.x;
  return { p: c, T, U: Up, R, k: turn / (ds / 2) };
}

export const atRoad = (t, off, y = 0) => { const f = roadFrame(t); return f.p.addScaledVector(f.R, off).add(V(0, y, 0)); };

export const PLACES = [
  [0.55, '风车坡'],
  [1.62, '灯塔角'],
  [3.36, '椰子湾'],
  [4.44, '跨海桥'],
  [6.1, '石头渔村'],
  [TAU + 0.1, '风车坡']
];

export function placeAt(theta) {
  const th = ((theta % TAU) + TAU) % TAU;
  for (const [lim, name] of PLACES) if (th <= lim) return name;
  return '风车坡';
}

const SKY = /* glsl */`
uniform vec3 uSunDir, uZenith, uHorizon, uSunCol, uGlow, uCloudLit, uCloudDark, uGround;
uniform float uNight, uTime;
uniform sampler2D tNoise;
vec3 skyBase(vec3 d){
  float h = max(d.y, 0.); vec3 c = mix(uHorizon, uZenith, 1. - exp(-h * 5.2));
  float s = max(dot(d, uSunDir), 0.); c += uGlow * (pow(s, 5.) * .22 + pow(s, 40.) * .5) * (1. - .5 * h); return c;
}
float cloudD(vec2 p){
  return texture2D(tNoise, p * .045).r * .56 + texture2D(tNoise, p * .13 + .31).r * .25 + texture2D(tNoise, p * .37 + .7).g * .13 + texture2D(tNoise, p * .95).g * .06;
}
vec4 clouds(vec3 d){
  if (d.y < .012) return vec4(0.);
  vec2 p = d.xz / (d.y + .10) * 1.25 + uTime * .006; float n = cloudD(p), a = smoothstep(.50, .68, n);
  float l = cloudD(p + uSunDir.xz * .55), lit = clamp(.52 + (n - l) * 3.2 + (1. - a) * .25, 0., 1.);
  vec3 c = mix(uCloudDark, uCloudLit, lit); c += uGlow * pow(max(dot(d, uSunDir), 0.), 8.) * .35 * (1. - a * .5);
  return vec4(mix(c, uHorizon, exp(-d.y * 14.) * .8), a * smoothstep(.012, .11, d.y) * .94);
}
`;

export function buildSky(scene) {
  const make = env => new THREE.Mesh(new THREE.SphereGeometry(2800, 40, 26), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: 'precision highp float;\n' + SKY + `varying vec3 vD;
      float h31(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){ vec3 d = normalize(vD); vec3 c = skyBase(d);
        ${env ? '' : `
        if (uNight > .01) {
          vec3 g = d * 210., id = floor(g), f = fract(g) - .5; float r = h31(id);
          float st = step(.986, r) * smoothstep(.34, .0, length(f)) * (.35 + 2.2 * fract(r * 91.7));
          c += st * uNight * smoothstep(.02, .3, d.y) * (.7 + .3 * sin(uTime * 3. + r * 900.));
          vec3 m = normalize(-uSunDir); float md = dot(d, m); vec2 q = d.xy * 26.;
          float cr = .82 + .3 * texture2D(tNoise, q * .11).r;
          c += vec3(1.25, 1.2, 1.05) * smoothstep(.99955, .99968, md) * cr * 1.6 * uNight + vec3(.25, .3, .45) * pow(max(md, 0.), 160.) * .35 * uNight;
        }
        c += uSunCol * smoothstep(.99955, .99985, dot(d, uSunDir)) * 9. * smoothstep(-.03, .01, d.y);`}
        vec4 k = clouds(d); c = mix(c, k.rgb, k.a);
        c = mix(uGround, c, smoothstep(-.03, .0, d.y)); gl_FragColor = vec4(c, 1.); }`
  }));
  const dome = make(false); dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);
  const envScene = new THREE.Scene(); envScene.add(make(true));
  return { dome, envScene };
}

const KEYS = [
  { h: 0, zen: '#0b183a', hor: '#2b4a7c', sun: '#a9c0f4', i: 1.15, hemi: '#7f98d8', g: '#2d3948', hi: 1.05, glow: '#000000', lit: '#4e6296', dark: '#1e2c52', deep: '#082c44', shal: '#1a6c7a', ex: 1.16 },
  { h: 5, zen: '#0e1f48', hor: '#425285', sun: '#8c9fdc', i: 0.6, hemi: '#6b82c2', g: '#242e3d', hi: 0.8, glow: '#1d1630', lit: '#606694', dark: '#273054', deep: '#07263c', shal: '#1a5f70', ex: 1.08 },
  { h: 6.4, zen: '#3b6fb0', hor: '#f7b78a', sun: '#ffb07a', i: 2.3, hemi: '#a9b8dc', g: '#6d5a4a', hi: 0.82, glow: '#ff8a4a', lit: '#ffd3b0', dark: '#a78aa0', deep: '#0c4660', shal: '#3f9f9c', ex: 1.0 },
  { h: 8.5, zen: '#0f62cf', hor: '#a9dcf4', sun: '#ffe6bf', i: 3.3, hemi: '#b6d4f0', g: '#8a8468', hi: 0.95, glow: '#ffd9a0', lit: '#ffffff', dark: '#a9bcd2', deep: '#08637f', shal: '#4fc7bd', ex: 0.94 },
  { h: 12, zen: '#0852c2', hor: '#9cd8f6', sun: '#fff6e6', i: 3.6, hemi: '#b9dcf6', g: '#94906c', hi: 0.98, glow: '#fff0cc', lit: '#ffffff', dark: '#b3c8dc', deep: '#076a8a', shal: '#55d3c6', ex: 0.90 },
  { h: 16, zen: '#0f5cc6', hor: '#b2dff0', sun: '#ffe9c2', i: 3.5, hemi: '#b4d2ee', g: '#94875f', hi: 0.92, glow: '#ffd694', lit: '#fffaf0', dark: '#a6b8ce', deep: '#07617f', shal: '#4cc6bb', ex: 0.94 },
  { h: 17.7, zen: '#1f5bb0', hor: '#ffc987', sun: '#ffbd74', i: 3.2, hemi: '#aebbdc', g: '#8a6a4c', hi: 0.84, glow: '#ff9d4d', lit: '#ffe2ba', dark: '#a78f9f', deep: '#0c4c69', shal: '#4aa9a0', ex: 1.0 },
  { h: 18.7, zen: '#2b3f7c', hor: '#f58a5c', sun: '#ff7e48', i: 1.85, hemi: '#a39bd0', g: '#6a4c4c', hi: 1.05, glow: '#ff5a30', lit: '#ff9f78', dark: '#6d5078', deep: '#123a58', shal: '#3c7c88', ex: 1.06 },
  { h: 19.7, zen: '#132456', hor: '#7f5b8f', sun: '#8898de', i: 0.75, hemi: '#8f96d4', g: '#3e3852', hi: 1.1, glow: '#3a1c38', lit: '#7a689c', dark: '#30365e', deep: '#0b3250', shal: '#266d84', ex: 1.12 },
  { h: 21, zen: '#0c1b40', hor: '#2f4e82', sun: '#a9c0f4', i: 1.15, hemi: '#7f98d8', g: '#2f3a48', hi: 1.05, glow: '#000000', lit: '#4e6296', dark: '#1e2c52', deep: '#092e46', shal: '#1b6d7a', ex: 1.16 },
  { h: 24, zen: '#0b183a', hor: '#2b4a7c', sun: '#a9c0f4', i: 1.15, hemi: '#7f98d8', g: '#2d3948', hi: 1.05, glow: '#000000', lit: '#4e6296', dark: '#1e2c52', deep: '#082c44', shal: '#1a6c7a', ex: 1.16 }
].map(k => Object.fromEntries(Object.entries(k).map(([n, v]) => [n, typeof v === 'string' ? new THREE.Color(v) : v])));

export function skyState(h) {
  h = ((h % 24) + 24) % 24;
  let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const a = KEYS[i], b = KEYS[i + 1], f = smooth(0, 1, (h - a.h) / (b.h - a.h)), o = {};
  for (const k in a) o[k] = typeof a[k] === 'number' ? lerp(a[k], b[k], f) : a[k].clone().lerp(b[k], f);
  const el = sin(PI * (h - 6) / 12.7) * 1.02, az = -1.75 + (h - 16.5) / 12.7 * PI;
  o.dir = V(cos(az) * cos(el), sin(el), sin(az) * cos(el));
  o.night = 1 - smooth(-0.2, 0.06, o.dir.y);
  o.dusk = 1 - smooth(-0.02, 0.16, o.dir.y);
  return o;
}

export function buildSea(scene) {
  // Pack seabed height [-15, 50] into 16-bit RG inside RGBA8 DataTexture (100% WebGL1/WebGL2 safe!)
  const N = 256, span = 400, d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const h = heightAt(((i + 0.5) / N - 0.5) * span, ((j + 0.5) / N - 0.5) * span);
    const norm = clamp((h + 15) / 65, 0, 1);
    const v16 = floor(norm * 65535);
    const idx = (j * N + i) * 4;
    d[idx] = (v16 >> 8) & 255;
    d[idx + 1] = v16 & 255;
    d[idx + 2] = 0;
    d[idx + 3] = 255;
  }
  const hTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  hTex.magFilter = hTex.minFilter = THREE.LinearFilter;
  hTex.generateMipmaps = false;
  hTex.needsUpdate = true;

  const g = surf(76, 128, (u, v) => {
    const r = u < 0.6 ? lerp(40, 215, u / 0.6) : 215 * Math.pow(14, (u - 0.6) / 0.4), a = -v * TAU;
    return [cos(a) * r, 0, sin(a) * r];
  });
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, tHeight: { value: hTex }, uSpan: { value: span } }, transparent: true,
    vertexShader: `uniform float uTime; varying vec3 vW; varying float vH;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec2 p = w.xz;
        float h = sin(dot(p, vec2(.21, .08)) + uTime * 1.05) * .5 + sin(dot(p, vec2(-.09, .27)) + uTime * 1.3) * .32 + sin(dot(p, vec2(.33, -.29)) + uTime * 1.8) * .18;
        float far = 1. - smoothstep(300., 900., length(p)); w.y += h * .15 * far; vH = h; vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: 'precision highp float;\n' + SKY + `uniform sampler2D tHeight; uniform float uSpan, uFog; uniform vec3 uDeep, uShallow; varying vec3 vW; varying float vH;
      void main(){
        vec2 p = vW.xz, uv = p / uSpan + .5; float inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
        vec2 enc = texture2D(tHeight, clamp(uv, 0., 1.)).rg;
        float bed = mix(-15., (enc.r + enc.g / 255.) * 65. - 15., inside), depth = max(vW.y - bed, 0.);
        vec3 E = cameraPosition - vW; float dist = length(E); vec3 V = E / dist;
        float nf = exp(-dist * .02), mf = exp(-dist * .006);
        vec2 n = (texture2D(tNoise, p * .011 + uTime * vec2(.005, .003)).ba - .5) * .55
          + (texture2D(tNoise, p * .034 - uTime * vec2(.006, -.009)).ba - .5) * .6
          + (texture2D(tNoise, p.yx * .097 + uTime * vec2(.017, .013)).ba - .5) * .7 * mf
          + (texture2D(tNoise, p * .27 - uTime * vec2(.03, .022)).ba - .5) * .7 * nf;
        float calm = mix(.32, 1., smoothstep(0., 3., depth)); vec3 N = normalize(vec3(-n.x * calm * .85, 1., -n.y * calm * .85));
        float F = .02 + .98 * pow(1. - clamp(dot(normalize(mix(N, vec3(0., 1., 0.), .5)), V), 0., 1.), 5.); F = min(F, .78);
        vec3 R = reflect(-V, N); R.y = abs(R.y) + .02; R = normalize(R); vec3 refl = skyBase(R); vec4 ck = clouds(R); refl = mix(refl, ck.rgb, ck.a * .6);
        vec3 body = mix(uDeep, uShallow, exp(-depth * .27)); body *= .86 + .22 * texture2D(tNoise, p * .004).r + vH * .05;
        body += uShallow * .18 * smoothstep(.2, 1., vH) * (1. - F);
        vec3 c = mix(body, refl, F);
        float sp = max(dot(R, uSunDir), 0.); c += uSunCol * (pow(sp, 360.) * 1.5 + pow(sp, 60.) * .06);
        vec3 moon = -uSunDir; c += vec3(.55, .62, .8) * pow(max(dot(R, moon), 0.), 240.) * uNight * .8;
        float fn = texture2D(tNoise, p * .085 + uTime * .012).g, fn2 = texture2D(tNoise, p * .31 - uTime * .02).g;
        float wave = sin(depth * 5.2 + uTime * 1.05 + fn * 5.);
        float foam = smoothstep(.45, 1., wave) * smoothstep(1.05, .12, depth) * smoothstep(.34, .62, fn2 + (.5 - depth) * .35);
        foam = max(foam, smoothstep(.16, .02, depth - fn * .10));
        foam = max(foam, smoothstep(.74, .86, fn * .55 + vH * .22 + fn2 * .28) * .42 * smoothstep(2., 6., depth));
        vec3 white = uCloudLit * .92 + .03; c = mix(c, white, clamp(foam, 0., 1.) * .9);
        float a = clamp(1. - exp(-depth * 1.5) + F * .5 + foam, 0., 1.);
        float fog = 1. - exp(-pow(dist * uFog, 2.)); vec3 hz = skyBase(normalize(vec3(-V.x, .004, -V.z))); c = mix(c, hz, fog);
        gl_FragColor = vec4(c, max(a, fog)); }`
  }));
  m.renderOrder = 1; scene.add(m); return m;
}

export function buildTerrain(scene) {
  const inward = [0, 3.2, 4, 6.2, 9.2, 13, 18.5, 26, 35.5, 47, 60];
  const outward = [3.2, 4, 6.2, 9, 12.4, 16.6, 21.6, 27.4, 35, 46, 62, 74];
  const rows = [
    ...[0.0001, 0.22, 0.44, 0.66, 0.84].map(k => t => (roadR(t) - 60) * k),
    ...inward.slice().reverse().map(o => t => roadR(t) - o),
    ...outward.map(o => t => roadR(t) + o)
  ];
  const NA = 360;
  const g = surf(rows.length - 1, NA, (u, v) => {
    const t = -v * TAU, r = rows[Math.round(u * (rows.length - 1))](t), x = cos(t) * r, z = sin(t) * r;
    return [x, heightAt(x, z), z];
  }, true);
  const mat = patch(std({ roughness: 0.95 }), {
    key: 'terrain_island',
    vertHead: 'varying vec3 vWp; varying vec3 vWn;\n', vert: 'vWp = position; vWn = normal;',
    fragHead: 'varying vec3 vWp; varying vec3 vWn; uniform sampler2D tNoise;\n',
    frag: `vec2 q = vWp.xz; float a1 = texture2D(tNoise, q * .012).r, a2 = texture2D(tNoise, q * .09).g, a3 = texture2D(tNoise, q * .7).g;
      vec3 sand = mix(vec3(.72, .56, .36), vec3(.88, .76, .55), a2) * (.86 + .22 * a3);
      sand = mix(sand * vec3(.52, .50, .48), sand, smoothstep(.02, .5, vWp.y + (a2 - .5) * .35));
      vec3 grass = mix(vec3(.13, .24, .045), vec3(.33, .42, .09), a1 * .75 + a2 * .4 - .1);
      grass = mix(grass, vec3(.52, .46, .17), smoothstep(.55, .8, a1) * .55) * (.62 + .6 * a3);
      vec3 rock = mix(vec3(.25, .22, .20), vec3(.55, .48, .41), texture2D(tNoise, vec2(q.x + q.y, vWp.y * 3.) * .05).r) * (.7 + .45 * a3);
      float gm = smoothstep(1.15, 1.9, vWp.y + (a2 - .5) * 1.1); vec3 col = mix(sand, grass, gm);
      float st = 1. - normalize(vWn).y; col = mix(col, rock, smoothstep(.20, .36, st + (a2 - .5) * .16) * smoothstep(.2, 1., vWp.y));
      diffuseColor.rgb = col;`
  });
  const m = mesh(g, mat, false, true); scene.add(m); return m;
}

function sweep(profile, t0, t1, step = 0.018, uvLen = 1) {
  const n = max(2, ceil((t1 - t0) / step)), s0 = ROAD.dist(t0);
  let prev = 0; const w = profile.map((p, i) => (i ? prev += hypot(p[0] - profile[i - 1][0], p[1] - profile[i - 1][1]) : 0));
  const g = surf(n, profile.length - 1, (u, v) => {
    const f = roadFrame(lerp(t0, t1, u)), q = profile[Math.round(v * (profile.length - 1))], p = f.p.addScaledVector(f.R, q[0]);
    return [p.x, p.y + q[1], p.z];
  });
  const uv = g.attributes.uv; let i = 0;
  for (let a = 0; a <= n; a++) {
    const t = lerp(t0, t1, a / n), s = (t1 - t0 > 6.28 && a === n) ? ROAD.length : ROAD.dist(t) - s0;
    for (let b = 0; b < profile.length; b++, i++) uv.setXY(i, w[b] / prev, s / uvLen);
  }
  return g;
}

export const bayEdge = (() => {
  let a = BAY - 0.52, b = BAY + 0.52;
  while (inBay(a) < 0.12) a += 0.004;
  while (inBay(b) < 0.12) b -= 0.004;
  return [a, b];
})();

export function buildRoad(scene) {
  const W = ROAD_HALF, rep = Math.round(ROAD.length / 9), uvLen = ROAD.length / rep;
  const paintRoad = rough => canvasTex(512, 768, (c, w, h) => {
    const px = w / (W * 2);
    c.fillStyle = rough ? '#e2e2e2' : '#565b61'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 14000; i++) {
      const v = rough ? rnd(170, 255) | 0 : rnd(56, 138) | 0;
      c.fillStyle = `rgba(${v},${v},${v + 3},${rnd(0.14, 0.45)})`;
      const s = rnd(1, 3); c.fillRect(rnd(w), rnd(h), s, s);
    }
    if (!rough) {
      for (const x of [0.22, 0.50, 0.78]) {
        const g = c.createLinearGradient((x - 0.06) * w, 0, (x + 0.06) * w, 0);
        g.addColorStop(0, 'rgba(30,32,36,0)'); g.addColorStop(0.5, 'rgba(30,32,36,.18)'); g.addColorStop(1, 'rgba(30,32,36,0)');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
      }
    }
    const stripe = (x, wd, col, y0 = 0, y1 = h) => { c.fillStyle = rough ? '#8d8d8d' : col; c.fillRect(x * px, y0, wd * px, y1 - y0); };
    // Iconic rainbow coastal lines on sea side + 3-lane subtle dashed dividers + crisp inner white edge
    stripe(0.24, 0.13, '#1d63c8'); stripe(0.38, 0.13, '#f6c224'); stripe(0.52, 0.13, '#dc3a2a');
    stripe(W * 2 - 0.38, 0.13, '#f0efe8');
    // Subtle 3-lane dashed markers for reading oncoming traffic lanes clearly!
    stripe(W - 1.08, 0.10, '#f3c63a', h * 0.1, h * 0.52);
    stripe(W + 0.98, 0.10, '#f3c63a', h * 0.1, h * 0.52);
  }, { srgb: !rough, repeat: true, mipmap: true });

  const map = paintRoad(false), bump = paintRoad(true);
  const deck = sweep([[W, 0], [W / 2, 0.035], [0, 0.05], [-W / 2, 0.035], [-W, 0]], 0, TAU, 0.010, uvLen);
  { const uv = deck.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
  scene.add(mesh(deck, std({ map, bumpMap: bump, bumpScale: 0.45, roughnessMap: bump, roughness: 1 }), false, true));

  const conc = std({ color: '#b9b5aa', roughness: 0.9, side: THREE.DoubleSide });
  const white = std({ color: '#f2f0e8', roughness: 0.5 });
  const blue = std({ color: '#2f78bd', roughness: 0.45, metalness: 0.1 });
  const k = new Kit();
  for (const s of [-1, 1]) k.add(conc, sweep([[s * W, 0], [s * W, 0.11], [s * (W + 0.22), 0.11], [s * (W + 0.22), -0.35]], 0, TAU, 0.02));

  // Cross-Sea Bridge
  const [b0, b1] = bayEdge, len = ROAD.dist(b1) - ROAD.dist(b0);
  k.add(conc, sweep([[-W - 0.22, 0.1], [-W - 0.25, -0.45], [-W + 0.7, -0.6], [-1.7, -1.3], [1.7, -1.3], [W - 0.7, -0.6], [W + 0.25, -0.45], [W + 0.22, 0.1]], b0 - 0.03, b1 + 0.03, 0.02));
  for (let i = 0, n = Math.round(len / 13); i <= n; i++) {
    const f = roadFrame(ROAD.theta(ROAD.dist(b0) + i / n * len)), top = f.p.clone().add(V(0, -1.2, 0));
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.R, UP, V().crossVectors(f.R, UP)));
    const cap = box(5, 0.5, 1.1); cap.applyQuaternion(q).translate(top.x, top.y - 0.25, top.z); k.add(conc, cap);
    for (const s of [-1, 1]) {
      const p = top.clone().addScaledVector(f.R, s * 1.5);
      k.add(conc, rod(V(p.x, -7, p.z), V(p.x, top.y - 0.3, p.z), 0.48, 0.42, 10));
      k.add(conc, rod(V(p.x, -1, p.z), V(p.x, 0.45, p.z), 0.8, 0.8, 10));
    }
  }
  for (const s of [-1, 1]) {
    for (const [y, r] of [[1.08, 0.045], [0.76, 0.022], [0.46, 0.022]]) {
      const x = s * (W + 0.11);
      k.add(y > 1 ? blue : white, sweep([0, 1, 2, 3, 4, 5].map(i => [x + cos(i / 5 * TAU) * r, y + sin(i / 5 * TAU) * r]), b0 - 0.02, b1 + 0.02, 0.015));
    }
    for (let i = 0, n = Math.round(len / 2.2); i <= n; i++) {
      const p = atRoad(ROAD.theta(ROAD.dist(b0) + i / n * len), s * (W + 0.11));
      k.add(white, box(0.07, 1.1, 0.07, p.x, p.y + 0.6, p.z));
    }
  }
  k.into(scene, false, true);

  // Red-white coastal safety bollards
  const g = mergeGeometries([[0, 0.22, '#f4f1e8'], [0.22, 0.46, '#d5311f'], [0.46, 0.66, '#f4f1e8']].map(([a, b, c]) =>
    tint(flat(rod(V(0, a - (a ? 0 : 0.1), 0), V(0, b, 0), 0.16 - a * 0.045, 0.16 - b * 0.045, 12)), c)
  ));
  const list = [];
  for (let d = 0; d < ROAD.length; d += 3.5) { const t = ROAD.theta(d); if (inBay(t) < 0.1) list.push(atRoad(t, -W - 0.52, 0)); }
  const posts = new THREE.InstancedMesh(g, std({ vertexColors: true, roughness: 0.55 }), list.length), m = new THREE.Matrix4();
  list.forEach((p, i) => posts.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  posts.castShadow = false; posts.receiveShadow = true; scene.add(posts);
}

const ground = p => p.setY(heightAt(p.x, p.z));
const windy = (mat, key, amp, base = 0) => patch(mat, {
  key, vertHead: 'uniform float uTime; uniform float uWind;\n',
  vert: `vec3 ip = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz; float hh = max(position.y - ${base.toFixed(2)}, 0.); float gw = sin(uTime * 1.7 + ip.x * .13 + ip.z * .09) * .5 + sin(uTime * 3.9 + ip.x * .6 + position.x * 1.7) * .28 + .45; transformed.xz += vec2(.8, .5) * gw * hh * ${amp} * uWind;`
});
function instanced(g, mat, list, cast = false) {
  const m = new THREE.InstancedMesh(g, mat, list.length), q = new THREE.Quaternion(), mm = new THREE.Matrix4();
  list.forEach(([p, r, s, c], i) => {
    q.setFromEuler(r.isEuler ? r : new THREE.Euler(0, r, 0));
    m.setMatrixAt(i, mm.compose(p, q, s.isVector3 ? s : V(s, s, s)));
    if (c) m.setColorAt(i, new THREE.Color(c));
  });
  m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); return m;
}

export function buildPlants(scene) {
  const blades = n => {
    const list = [], lo = new THREE.Color('#35591a'), hi = new THREE.Color('#a9c24a');
    for (let i = 0; i < n; i++) {
      const a = rnd(TAU), h = rnd(0.20, 0.48), w = rnd(0.015, 0.025), l = rnd(0.06, 0.22);
      const g = surf(2, 1, (u, v) => [(v - 0.5) * 2 * w * (1 - u * 0.92), u * h, l * u * u]);
      const nn = g.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setXYZ(k, 0, 1, 0.15);
      tint(g, '#fff', (t, x, y) => t.copy(lo).lerp(hi, y / 0.48));
      list.push(flat(g.rotateY(a).translate(rnd(-0.15, 0.15), 0, rnd(-0.15, 0.15))));
    }
    return mergeGeometries(list);
  };
  const tuft = blades(6), grassMat = windy(std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 'grass_w', '.55');
  const petal = (() => {
    const l = [];
    for (let i = 0; i < 5; i++) l.push(tint(flat(surf(2, 1, (u, v) => [(v - 0.5) * sin(PI * lerp(0.18, 0.92, u)) * 0.045, 0.30, u * 0.045]).rotateY(i / 5 * TAU)), '#fff'));
    l.push(tint(flat(ball(V(0, 0.308, 0), 0.01, 1, 0.7, 1, 6)), '#f7c531'));
    l.push(tint(flat(rod(V(), V(0, 0.30, 0), 0.003, 0.003, 4)), '#4c7a26'));
    return mergeGeometries(l);
  })();
  const flowerMat = windy(std({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), 'flower_w', '.5');

  const SEC = 24, grass = [];
  for (let s = 0; s < SEC; s++) {
    const gl = [], fl = [];
    for (let i = 0; i < 720; i++) {
      const t = (s + rnd()) / SEC * TAU, side = rnd() < 0.65 ? 1 : -1, off = side * (3.65 + Math.pow(rnd(), 1.65) * 12);
      if (inBay(t) > 0.04) continue;
      const p = ground(atRoad(t, off)); if (p.y < 1.5 + rnd(0.7)) continue;
      const n = noise(p.x * 0.16, p.z * 0.16);
      const col = new THREE.Color().setHSL(lerp(0.19, 0.27, n), lerp(0.32, 0.55, rnd()), lerp(0.62, 0.92, rnd()));
      gl.push([p.setY(p.y - 0.02), rnd(TAU), rnd(0.85, 1.65) * (0.78 + n * 0.55), col]);
      if (noise(p.x * 0.3 + 60, p.z * 0.3) > 0.65 && rnd() < 0.32) {
        fl.push([p.clone(), rnd(TAU), rnd(0.85, 1.45), ['#ffffff', '#ffd84a', '#c86bd8', '#ff8fa8'][floor(noise(p.x * 0.08, p.z * 0.08 + 30) * 3.99)]]);
      }
    }
    if (gl.length) { const m = instanced(tuft, grassMat, gl, false); scene.add(m); grass.push(m); }
    if (fl.length) scene.add(instanced(petal, flowerMat, fl, false));
  }

  // Broadleaf trees
  const leafTex = canvasTex(128, 128, (c, w) => {
    for (let i = 0; i < 36; i++) {
      c.save(); const a = rnd(TAU), r = sqrt(rnd()) * w * 0.38;
      c.translate(w / 2 + cos(a) * r, w / 2 + sin(a) * r); c.rotate(rnd(TAU));
      const v = rnd(155, 255) | 0; c.fillStyle = `rgb(${v},${v},${(v * 0.9) | 0})`;
      c.beginPath(); c.moveTo(0, -14); c.quadraticCurveTo(9, -2, 0, 14); c.quadraticCurveTo(-9, -2, 0, -14); c.fill(); c.restore();
    }
  }, { mipmap: true });
  const leafMat = windy(std({ map: leafTex, alphaTest: 0.45, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 'leaf_w', '.035', 1);
  const barkMat = std({ color: '#6c5846', roughness: 0.95 });
  const tree = lean => {
    const blobs = Array.from({ length: 6 }, (_, i) => {
      const a = i / 6 * TAU * 1.6, r = i ? rnd(0.7, 1.5) : 0;
      return [V(cos(a) * r + lean * 1.5, rnd(2.7, 4.1), sin(a) * r), rnd(0.9, 1.35)];
    });
    const cards = [], mid = V(lean * 1.2, 2.7, 0);
    for (const [c, r] of blobs) for (let i = 0; i < 24; i++) {
      const d = V(rnd(-1, 1), rnd(-0.75, 1), rnd(-1, 1)).normalize(), p = c.clone().addScaledVector(d, r * rnd(0.75, 1.02));
      const g = new THREE.PlaneGeometry(0.95, 0.95).rotateX(rnd(TAU)).rotateY(rnd(TAU)).translate(p.x, p.y, p.z);
      const n = p.clone().sub(mid).normalize(), nn = g.attributes.normal;
      for (let k = 0; k < 4; k++) nn.setXYZ(k, n.x, n.y, n.z);
      const sh = smooth(1.8, 4.6, p.y) * 0.6 + smooth(-1, 1, d.y) * 0.4;
      tint(g, '#fff', t => t.setHSL(lerp(0.30, 0.22, sh), 0.5, lerp(0.15, 0.36, sh)));
      cards.push(flat(g));
    }
    const wood = [flat(bend([V(), V(lean * 0.2, 1.1, 0.05), V(lean * 0.8, 2.2, 0), V(lean * 1.4, 3.4, 0)], 0.13, 12, 7))];
    for (const [c] of blobs.slice(1, 5)) wood.push(flat(bend([V(lean * 0.55, 1.7, 0), c.clone().lerp(V(lean, 1.9, 0), 0.45), c], 0.05, 8, 5)));
    return [mergeGeometries(cards), mergeGeometries(wood)];
  };
  const spots = [[], []];
  for (let i = 0; i < 600 && spots[0].length + spots[1].length < 130; i++) {
    const t = rnd(TAU), off = rnd(11, 58), p = ground(atRoad(t, off));
    if (p.y < 2.4 || inBay(t) > 0.02 || (hump(t, PORT, 0.72) > 0.05 && off < 48)) continue;
    if (abs(heightAt(p.x + 1.5, p.z) - p.y) > 1.5 || spots.some(l => l.some(q => q[0].distanceToSquared(p) < 13))) continue;
    spots[i % 2].push([p, rnd(-0.5, 0.5), rnd(0.85, 1.45), new THREE.Color().setHSL(rnd(0.17, 0.28), rnd(0.25, 0.5), rnd(0.72, 0.95))]);
  }
  spots.forEach((l, i) => {
    const [cards, wood] = tree(i ? 0.55 : 0.12);
    scene.add(instanced(cards, leafMat, l, false), instanced(wood, barkMat, l.map(q => q.slice(0, 3)), false));
  });

  // Coconut palms
  const frondTex = canvasTex(256, 64, (c, w, h) => {
    for (let x = 4; x < w - 2; x += 4) for (const s of [-1, 1]) {
      const l = h * 0.47 * sin(PI * clamp(x / w * 0.85 + 0.13)), v = rnd(175, 255) | 0;
      c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = 2.6;
      c.beginPath(); c.moveTo(x, h / 2); c.quadraticCurveTo(x + 6, h / 2 + s * l * 0.6, x + 15, h / 2 + s * l); c.stroke();
    }
    c.fillStyle = '#d8d2a0'; c.fillRect(0, h / 2 - 2, w, 4);
  }, { mipmap: true });
  const frondMat = windy(std({ map: frondTex, alphaTest: 0.4, vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), 'frond_w', '.022', 2);
  const palm = (() => {
    const top = V(1.15, 6.3, 0), fr = [];
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4, up = lerp(1.05, -0.35, i / 14), len = rnd(2.2, 2.75);
      const g = surf(7, 2, (u, v) => { const x = u * len, k = (v - 0.5) * 2; return [x * cos(up * (1 - u)) * (1 - 0.12 * u), x * sin(up) * (1 - u * 0.25) - u * u * 1.35 - abs(k) * 0.16, k * 0.5]; });
      tint(g, '#fff', (t, x) => t.setHSL(0.24 - i * 0.003, 0.5, lerp(0.22, 0.36, clamp(x / 2.4))));
      fr.push(flat(g.rotateY(a).translate(top.x, top.y, top.z)));
    }
    const trunk = [flat(bend([V(0, -0.3, 0), V(0.12, 1.6, 0), V(0.5, 3.9, 0), top], 0.13, 18, 7))];
    const nuts = [0, 1, 2, 3].map(i => flat(ball(V(top.x + cos(i * 1.5) * 0.2, top.y - 0.18, sin(i * 1.5) * 0.2), 0.13, 1, 1.15, 1, 8)));
    return [mergeGeometries(fr), mergeGeometries(trunk), mergeGeometries(nuts)];
  })();
  const pl = [];
  for (let i = 0; i < 320 && pl.length < 40; i++) {
    const t = rnd(1.55, 3.32), inl = rnd() < 0.24, p = ground(atRoad(t, inl ? rnd(8.5, 14) : -rnd(6.2, 15)));
    if (p.y < 1 || pl.some(q => q[0].distanceToSquared(p) < 12)) continue;
    pl.push([p, rnd(TAU), rnd(0.8, 1.18)]);
  }
  scene.add(instanced(palm[0], frondMat, pl), instanced(palm[1], std({ color: '#a08c72', roughness: 0.95 }), pl), instanced(palm[2], std({ color: '#7f9a34', roughness: 0.5 }), pl));

  // Coastal rocks
  const rockG = [0, 1].map(k => {
    const g = new THREE.IcosahedronGeometry(1, 3);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = V(p.getX(i), p.getY(i), p.getZ(i));
      const n = fbm(v.x * 1.7 + k * 9 + 20, v.y * 1.7 + v.z * 1.3 + 20, 3);
      v.multiplyScalar(0.65 + n * 0.62);
      p.setXYZ(i, v.x, v.y * 0.72, v.z);
    }
    g.computeVertexNormals(); return g;
  });
  const rockMat = patch(std({ color: '#8d8175', roughness: 0.92 }), {
    key: 'rock_coast', vertHead: 'varying vec3 vRp;\n', vert: 'vRp = (instanceMatrix * vec4(position, 1.)).xyz;',
    fragHead: 'varying vec3 vRp; uniform sampler2D tNoise;\n',
    frag: 'float rn = texture2D(tNoise, vRp.xz * .16 + vRp.y * .21).r, rs = texture2D(tNoise, vRp.xy * .7).g; diffuseColor.rgb *= .55 + .75 * rn + .25 * rs; diffuseColor.rgb = mix(diffuseColor.rgb * vec3(.34, .36, .33), diffuseColor.rgb, smoothstep(.1, .9, vRp.y + rs * .4));'
  });
  rockG.forEach(g => {
    const l = [];
    for (let i = 0; i < 85; i++) {
      const t = rnd(TAU), calm = hump(t, 2.5, 0.85), d = rnd(-5, 3); if (rnd() < calm * 0.92) continue;
      const r = coastR(t) - d, p = ground(V(cos(t) * r, 0, sin(t) * r)); if (p.y > 2 && inBay(t) < 0.5) continue;
      const s = Math.pow(rnd(), 2.3) * 1.5 + 0.4; l.push([p, new THREE.Euler(rnd(-0.4, 0.4), rnd(TAU), rnd(-0.4, 0.4)), V(s * rnd(0.8, 1.3), s * rnd(0.7, 1.15), s)]);
    }
    scene.add(instanced(g, rockMat, l));
  });
  return grass;
}

export function buildVillage(scene, fontFamily = 'sans-serif') {
  const stone = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#b8b0a0'; c.fillRect(0, 0, w, h); const rows = 6, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd(30);
      while (x < w) {
        const bw = rnd(34, 72), v = rnd(196, 246) | 0;
        c.fillStyle = `rgb(${v},${(v - 5 - rnd(8)) | 0},${(v - 16 - rnd(14)) | 0})`;
        c.fillRect(x + 2, r * rh + 2, bw - 4, rh - 4); x += bw;
      }
    }
  }, { repeat: true, mipmap: true });
  const tile = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#8c3a22'; c.fillRect(0, 0, w, h); const n = 6;
    for (let i = 0; i < n; i++) {
      const g = c.createLinearGradient(i * w / n, 0, (i + 1) * w / n, 0);
      g.addColorStop(0, '#6d2714'); g.addColorStop(0.4, '#e58a5c'); g.addColorStop(0.75, '#c25a34'); g.addColorStop(1, '#6d2714');
      c.fillStyle = g; c.fillRect(i * w / n, 0, w / n, h);
    }
    for (let j = 0; j < 6; j++) { c.fillStyle = 'rgba(60,18,8,.5)'; c.fillRect(0, j * h / 6, w, 3); }
  }, { repeat: true, mipmap: true });

  const wallM = std({ map: stone, vertexColors: true, roughness: 0.92 });
  const roofM = std({ map: tile, vertexColors: true, roughness: 0.8 });
  const trim = std({ vertexColors: true, roughness: 0.6 });
  const glass = phys({ color: '#27404e', roughness: 0.08, metalness: 0.3, emissive: '#ffb45a', emissiveIntensity: 0 });
  const metre = (g, s) => {
    g = flat(g); const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (abs(n.getX(i)) > 0.6 ? p.getZ(i) : p.getX(i)) * s, (abs(n.getY(i)) > 0.7 ? p.getZ(i) : p.getY(i)) * s);
    return g;
  };
  const kit = new Kit(), paint = ['#f6f2e6', '#e9e0cc', '#dfe7ea', '#f3d9b8', '#e8ddd0', '#cfdde0'], doors = ['#2b6aa8', '#c23a2a', '#2f7d66', '#e0a02e'];
  const house = (w, h, d, col, mat4, plain) => {
    const add = (m, g, c) => kit.add(m, (g.applyMatrix4(mat4), g), c), door = doors[floor(rnd(4))], roof = 1.15 + d * 0.10;
    add(wallM, metre(box(w, h + 4, d, 0, h / 2 - 2, 0), 0.28), col);
    const gable = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, roof)]);
    add(wallM, metre(new THREE.ExtrudeGeometry(gable, { depth: w - 0.1, bevelEnabled: false }).translate(0, 0, -(w - 0.1) / 2).rotateY(PI / 2).translate(0, h, 0), 0.28), col);
    for (const s of [-1, 1]) {
      const sl = hypot(d / 2 + 0.35, roof * (d / 2 + 0.35) / (d / 2)), g = metre(box(w + 0.55, 0.12, sl), 0.42);
      g.rotateX(s * atan2(roof, d / 2)); g.translate(0, h + roof / 2 - 0.04, s * (d / 4 + 0.17)); add(roofM, g, '#fff');
    }
    add(trim, box(w + 0.6, 0.16, 0.22, 0, h + roof + 0.05, 0), '#a8472a');
    const win = (x, y, z, ry) => {
      const f = box(1.0, 1.15, 0.1), g = box(0.8, 0.95, 0.13);
      const sh = mergeGeometries([flat(box(0.44, 1.1, 0.05, -0.74, 0, 0.04)), flat(box(0.44, 1.1, 0.05, 0.74, 0, 0.04))]);
      for (const q of [f, g, sh]) q.rotateY(ry).translate(x, y, z);
      add(trim, f, '#fbf8ef'); add(glass, g); add(trim, sh, door);
    };
    const floors = h > 4 ? [1.55, 4.15] : [1.6];
    if (!plain) for (const y of floors) for (let i = 0, n = floor(w / 2.3); i < n; i++) {
      const x = (i - (n - 1) / 2) * 2.3;
      if (y < 2 && i === (n >> 1)) { add(trim, box(1.15, 2.15, 0.12, x, 1.07, d / 2), '#fbf8ef'); add(trim, box(0.95, 2.0, 0.16, x, 1.0, d / 2), door); }
      else win(x, y, d / 2, 0);
    }
    for (const s of [-1, 1]) win(s * w / 2, floors[floors.length - 1], 0, s * PI / 2);
  };

  const slogans = ['鱼是最好的汽油', '嘴大能装 骑车稳当', '前方有风 请张翅膀'];
  const sloganTexes = [];
  const drawSlogan = (c, a, b, s, f) => {
    c.clearRect(0, 0, a, b);
    c.fillStyle = '#c62a1e'; c.font = '800 88px ' + f; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(s, a / 2, b / 2 + 4);
  };
  let si = 0;
  for (let row = 0; row < 2; row++) for (let i = 0; i < 8; i++) {
    const t = PORT - 0.48 + (i + row * 0.5) * 0.13 + rnd(-0.01, 0.01), off = [10.6, 21.5][row] + rnd(-0.8, 0.8);
    const f = roadFrame(t), p = f.p.clone().addScaledVector(f.R, off), plain = row === 0 && i % 3 === 1;
    const w = plain ? 8.2 : rnd(5.4, 7.6), h = plain ? 3.5 : rnd() < 0.5 ? 3.2 : 5.4, d = rnd(4.6, 5.8);
    p.y = heightAt(p.x, p.z) + 0.15;
    const zb = f.R.clone().setY(0).normalize().negate(), m = new THREE.Matrix4().makeBasis(V().crossVectors(UP, zb), UP, zb).setPosition(p);
    house(w, h, d, plain ? '#fbf7ec' : paint[floor(rnd(6))], m, plain);
    if (plain) {
      const str = slogans[si++ % 3];
      const tx = canvasTex(512, 128, (c, a, b) => drawSlogan(c, a, b, str, fontFamily));
      sloganTexes.push({ tx, str });
      const q = mesh(new THREE.PlaneGeometry(7.4, 1.85).translate(0, 1.9, d / 2 + 0.03).applyMatrix4(m), std({ map: tx, transparent: true, roughness: 0.9 }), false);
      scene.add(q);
    }
  }
  kit.into(scene, false, true);

  // Wooden Pier
  const wood = std({ color: '#9a7a56', roughness: 0.9 }), pk = new Kit();
  const f = roadFrame(PORT + 0.06), out = f.R.clone().setY(0).normalize().negate(), along = V().crossVectors(UP, out);
  const start = coastR(PORT + 0.06) - roadR(PORT + 0.06) - 6;
  const M4 = new THREE.Matrix4().makeBasis(along, UP, out).setPosition(f.p.clone().setY(0)), L = 32;
  for (let i = 0; i < L * 2; i++) pk.add(wood, box(2.5, 0.07, 0.42, 0, 1.05, start + i * 0.5).applyMatrix4(M4));
  for (let i = 0; i <= L / 4; i++) for (const s of [-1, 1]) pk.add(wood, rod(V(1.12 * s, -5, start + i * 4), V(1.12 * s, 1.6, start + i * 4), 0.11, 0.1, 8).applyMatrix4(M4));
  for (const s of [-1, 1]) pk.add(wood, box(0.12, 0.2, L, 0.95 * s, 0.92, start + L / 2).applyMatrix4(M4));
  pk.into(scene, false, true);

  // Fishing boats & junks
  const boatM = std({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
  const hull = (() => {
    const w = u => 1.05 * Math.pow(sin(PI * lerp(0.13, 1, u)), 0.62);
    const g = surf(16, 10, (u, v) => {
      const a = (v - 0.5) * PI, sheer = 0.95 + 0.55 * (2 * u - 1) ** 2 + 0.25 * (1 - u);
      return [(0.5 - u) * 6.6 * (1 + 0.06 * cos(a)), -0.55 + (1 - Math.pow(cos(a), 0.55)) * (sheer + 0.55), sin(a) * w(u) * 0.98];
    });
    tint(g, '#fff', (t, x, y) => t.set(y < 0.05 ? '#b8352a' : y < 0.17 ? '#f4efe2' : '#1f6fae'));
    const l = [flat(g), tint(flat(surf(10, 2, (u, v) => [(0.5 - u) * 6.0, 0.62, (v - 0.5) * 2 * w(u) * 0.9])), '#a5835a')];
    const bx = (c, ...a) => l.push(tint(flat(box(...a)), c));
    bx('#f7f3e8', 1.7, 1.25, 1.15, -1.3, 1.2, 0); bx('#2a7a6a', 2.0, 0.1, 1.45, -1.3, 1.87, 0); bx('#22333e', 1.74, 0.42, 0.9, -1.3, 1.45, 0);
    l.push(tint(flat(rod(V(0.5, 0.6, 0), V(0.5, 3.6, 0), 0.05, 0.035, 8)), '#d9cdb4'));
    l.push(tint(flat(new THREE.ShapeGeometry(new THREE.Shape([[0.5, 3.55], [-0.35, 3.38], [0.5, 3.15]].map(p => new THREE.Vector2(...p))))), '#e0342a'));
    for (const s of [-1, 1]) { l.push(tint(flat(ball(V(2.52, 0.72, 0.50 * s), 0.13, 1, 1, 0.45, 8)), '#fbf8ee')); l.push(tint(flat(ball(V(2.57, 0.72, 0.535 * s), 0.065, 1, 1, 0.5, 8)), '#111')); }
    return mergeGeometries(l);
  })();
  const boats = [];
  const moor = (x, z, r, s = 1) => { const p = V(x, 0, z).applyMatrix4(M4); boats.push({ p: p.setY(0), r, s, m: null }); };
  moor(-3.4, start + 15, 1.45); moor(3.5, start + 20, -1.6, 0.9); moor(-3.6, start + 27, 1.7, 1.1); moor(11, start + 28, 0.7);
  for (let i = 0; i < 4; i++) { const t = [2.1, 2.8, 3.8, 4.1][i], r = coastR(t) + [34, 52, 74, 66][i]; boats.push({ p: V(cos(t) * r, 0, sin(t) * r), r: rnd(TAU), s: 1.15 }); }
  for (const b of boats) { b.m = mesh(hull, boatM, false, false); b.m.scale.setScalar(b.s); b.m.position.copy(b.p); scene.add(b.m); }

  const sail = (() => {
    const l = [flat(hull.clone().scale(1.5, 1.2, 1.5))];
    for (const [x, h, w] of [[-2.6, 5, 2.2], [0.2, 7.6, 3.4], [3, 5.4, 2.4]]) {
      l.push(tint(flat(rod(V(x, 0.5, 0), V(x, h + 1.4, 0), 0.07, 0.05, 6)), '#6e553c'));
      const g = surf(6, 4, (u, v) => [x - w * 0.36 + v * w * (1 - 0.28 * u) + u * 0.25, 1.7 + u * (h - 1) + v * 0.55 * u, sin(v * PI) * 0.28]);
      tint(g, '#c4552d'); l.push(flat(g));
    }
    return mergeGeometries(l);
  })();
  for (const [t, r, s] of [[1.75, 250, 1.6], [2.35, 330, 1.7], [3.5, 270, 1.6], [0.4, 300, 1.6]]) {
    const m = mesh(sail, boatM, false, false); m.scale.setScalar(s);
    const b = { p: V(cos(t) * r, 0, sin(t) * r), r: rnd(TAU), s, m, drift: 1.1 }; m.position.copy(b.p); boats.push(b); scene.add(m);
  }
  return {
    boats, glass,
    refreshFont(font) {
      for (const item of sloganTexes) { drawSlogan(item.tx.userData.ctx, 512, 128, item.str, font); item.tx.needsUpdate = true; }
    }
  };
}

export function buildLandmarks(scene, fontFamily = 'sans-serif') {
  // Lighthouse Cape
  const t = CAPE, r = coastR(t) - 11, p = ground(V(cos(t) * r, 0, sin(t) * r)), k = new Kit();
  const white = std({ vertexColors: true, roughness: 0.55 }), iron = std({ color: '#2a3136', roughness: 0.5, metalness: 0.6 });
  const tower = new THREE.LatheGeometry([[2.5, -2], [2.5, 0.4], [2.15, 0.5], [1.9, 3], [1.62, 7], [1.42, 11], [1.38, 12.4], [1.95, 12.7], [1.95, 12.95], [0, 12.95]].map(q => new THREE.Vector2(...q)), 24);
  const fine = surf(24, 24, (u, v) => { const y = u * 11.9 + 0.5, rr = lerp(2.15, 1.38, Math.pow(u, 0.75)) + 0.004, a = -v * TAU; return [sin(a) * rr, y, cos(a) * rr]; }, true);
  k.add(white, tint(tower, '#e9e4d8')).add(white, tint(fine, '#fbf9f2', (c, x, y) => { if (floor((y - 0.5) / 2.38) % 2) c.set('#d5311f'); }));
  k.add(iron, new THREE.CylinderGeometry(0.95, 0.95, 0.3, 16).translate(0, 13.1, 0))
    .add(iron, new THREE.ConeGeometry(1.25, 1.1, 16).translate(0, 15.4, 0))
    .add(iron, ball(V(0, 16.05, 0), 0.17, 1, 1, 1, 8));
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU;
    k.add(iron, rod(V(cos(a) * 1.85, 12.9, sin(a) * 1.85), V(cos(a) * 1.85, 13.8, sin(a) * 1.85), 0.025, 0.025, 5));
  }
  k.add(iron, new THREE.TorusGeometry(1.85, 0.035, 6, 24).rotateX(PI / 2).translate(0, 13.8, 0))
    .add(white, tint(box(3.6, 2.6, 3.0, -3.3, 0.8, 0), '#f6f2e8'))
    .add(white, tint(new THREE.ConeGeometry(2.9, 1.3, 4).rotateY(PI / 4).translate(-3.3, 2.75, 0), '#b84a2c'));
  const lh = new THREE.Group(); lh.position.copy(p); k.into(lh, false, true); scene.add(lh);
  const lens = mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.4, 14), std({ color: '#fff3cf', emissive: '#ffe2a0', emissiveIntensity: 0.2, roughness: 0.1 }), false);
  lens.position.y = 14; lh.add(lens);
  const beamM = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 vU; varying vec3 vN, vV; void main(){ vU = uv; vec4 m = modelViewMatrix * vec4(position,1.); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'precision highp float; varying vec2 vU; varying vec3 vN, vV; uniform float k; void main(){ float e = pow(clamp(abs(dot(vN, vV)) / max(length(vN) * length(vV), 1e-4), 0., 1.), 1.6); gl_FragColor = vec4(vec3(1., .86, .58) * k * e * pow(clamp(1. - vU.x, 0., 1.), 1.8) * .26, 1.); }'
  });
  const beams = new THREE.Group(); beams.position.y = 14;
  for (const s of [0, PI]) {
    const b = new THREE.Mesh(surf(14, 16, (u, v) => { const a = v * TAU, rr = lerp(0.35, 9, u); return [u * 150, cos(a) * rr - u * 5, sin(a) * rr]; }, true), beamM);
    b.rotation.y = s; b.frustumCulled = false; beams.add(b);
  }
  lh.add(beams);

  // Wind turbines (hillside + offshore)
  const steel = std({ color: '#f4f5f4', roughness: 0.45 }), towers = new Kit(), hubs = [];
  const blade = mergeGeometries([0, 1, 2].map(i => flat(surf(8, 6, (u, v) => {
    const a = v * TAU, ch = lerp(0.5, 0.12, u) * smooth(-0.12, 0.1, u) * (1 + 0.9 * Math.exp(-(((u - 0.18) / 0.12) ** 2)));
    return [sin(a) * 0.10 * (1 - u * 0.7), 0.3 + u * 10.5, cos(a) * ch + 0.15 * ch];
  }, true).rotateX(i / 3 * TAU))));
  const rotorG = mergeGeometries([blade, flat(ball(V(0.1, 0, 0), 0.55, 1.2, 1, 1, 10))]);
  const mill = (x, z, s, y) => {
    const base = V(x, y, z); towers.add(steel, rod(base.clone().setY(y - 6), base.clone().setY(y + 17 * s), 0.55 * s, 0.3 * s, 12));
    const ang = -0.5; towers.add(steel, box(2.4 * s, 0.95 * s, 0.95 * s).rotateY(ang).translate(x, y + 17.4 * s, z));
    hubs.push({ p: V(x + cos(-ang) * 1.45 * s, y + 17.4 * s, z + sin(-ang) * 1.45 * s), ang, s, ph: rnd(TAU), w: rnd(1.2, 1.65) / sqrt(s) });
  };
  for (const [a, rr] of [[0.35, 38], [-0.35, 30], [1.2, 20]]) { const x = cos(a) * rr, z = sin(a) * rr; mill(x, z, 1.05, heightAt(x, z)); }
  for (let i = 0; i < 6; i++) mill(cos(1.35 + i * 0.18) * (540 + i * 14), sin(1.35 + i * 0.18) * (540 + i * 14), 2.5, 0);
  for (let i = 0; i < 5; i++) mill(cos(3.55 + i * 0.18) * 600, sin(3.55 + i * 0.18) * 600, 2.6, 0);
  towers.into(scene, false, false);
  const rotors = new THREE.InstancedMesh(rotorG, steel, hubs.length); rotors.frustumCulled = false; scene.add(rotors);

  // Distant silhouettes of outer islands
  const isleM = std({ color: '#4f7058', roughness: 1 });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + rnd(-0.2, 0.2), rr = rnd(850, 1400), w = rnd(90, 220), h = rnd(28, 90);
    const g = surf(12, 24, (u, v) => {
      const b = -v * TAU, q = u * w * (0.75 + 0.5 * noise(cos(b) * 2 + i * 7 + 20, sin(b) * 2 + 20));
      const n = fbm(cos(b) * u * 3 + i * 5 + 30, sin(b) * u * 3 + 30, 3);
      return [cos(b) * q * 1.8, Math.pow(1 - u, 1.25) * h * (0.45 + n) - 2, sin(b) * q];
    }, true);
    const m = mesh(g, isleM, false, false); m.position.set(cos(a) * rr, 0, sin(a) * rr); m.rotation.y = -a + PI / 2; scene.add(m);
  }

  // Utility poles & street lamps
  const pole = new Kit(), wood = std({ color: '#7b6a58', roughness: 0.9 }), wire = std({ color: '#1c2226', roughness: 0.7 });
  const lampM = std({ color: '#fff4d8', emissive: '#ffd08a', emissiveIntensity: 0 }), lamps = [], pts = [];
  const n = Math.round(ROAD.length / 29);
  for (let i = 0; i < n; i++) {
    const th = ROAD.theta(i / n * ROAD.length), f = roadFrame(th); if (inBay(th) > 0.1) { pts.push(null); continue; }
    const q = f.p.clone().addScaledVector(f.R, -5.1); q.y = heightAt(q.x, q.z) - 0.3;
    const top = max(q.y + 6.6, f.p.y + 6.2), L = o => f.R.clone().multiplyScalar(o);
    pole.add(wood, rod(q, V(q.x, top, q.z), 0.11, 0.08, 8));
    const arm = [-0.75, 0, 0.75].map(o => V(q.x, top - 0.45, q.z).add(L(o)));
    pole.add(wood, rod(arm[0].clone().add(L(-0.15)), arm[2].clone().add(L(0.15)), 0.05, 0.05, 6));
    const lp = V(q.x, top - 1.35, q.z).add(L(1.55));
    pole.add(wire, bend([V(q.x, top - 1.7, q.z), V(q.x, top - 1.2, q.z).add(L(0.6)), lp.clone().setY(lp.y + 0.1)], 0.03, 10, 5))
      .add(wire, new THREE.ConeGeometry(0.24, 0.17, 12, 1, true).translate(lp.x, lp.y + 0.06, lp.z))
      .add(lampM, ball(lp, 0.11, 1, 0.8, 1, 8));
    lamps.push(lp); pts.push(arm.map(a => a.setY(a.y + 0.17)));
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (a && b) for (let w = 0; w < 2; w++) {
      pole.add(wire, bend([0, 0.5, 1].map(u => a[w * 2].clone().lerp(b[w * 2], u).add(V(0, -0.75 * 4 * u * (1 - u), 0))), 0.012, 8, 4));
    }
  }
  pole.into(scene, false, false);

  // "注意鹈鹕" warning road signs
  const signT = canvasTex(256, 230, (c, w, h) => {
    const tri = (q, col) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(w / 2, 7 + q * 0.95); c.lineTo(w - 6 - q * 0.85, h - 8 - q * 0.5); c.lineTo(6 + q * 0.85, h - 8 - q * 0.5);
      c.closePath(); c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = col; c.fill(); c.stroke();
    };
    tri(2, '#16171a'); tri(13, '#f8c81c'); pelicanIcon(c, w / 2 - 4, 163, 64, '#16171a');
  });
  const drawSignPlate = (c, w, h, f) => {
    c.fillStyle = '#f8c81c'; c.fillRect(0, 0, w, h); c.strokeStyle = c.fillStyle = '#16171a'; c.lineWidth = 6; c.strokeRect(5, 5, w - 10, h - 10);
    c.font = '800 50px ' + f; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('注意鹈鹕', w / 2, h / 2 + 2);
  };
  const plateT = canvasTex(256, 80, (c, w, h) => drawSignPlate(c, w, h, fontFamily));
  const sk = new Kit();
  for (const th of [1.72, 3.18, 4.62, 0.25]) {
    const f = roadFrame(th), q = f.p.clone().addScaledVector(f.R, 4.35); q.y = heightAt(q.x, q.z);
    sk.add(iron, rod(q.clone().setY(q.y - 0.3), q.clone().setY(q.y + 2.95), 0.035, 0.035, 8));
    const g = new THREE.Group(); g.position.copy(q); g.rotation.y = atan2(-f.T.x, -f.T.z); scene.add(g);
    const a = mesh(new THREE.PlaneGeometry(1.0, 0.9), std({ map: signT, alphaTest: 0.5, roughness: 0.4, side: THREE.DoubleSide }), false); a.position.set(0, 2.5, 0.05);
    const b = mesh(new THREE.PlaneGeometry(0.92, 0.29), std({ map: plateT, roughness: 0.4, side: THREE.DoubleSide }), false); b.position.set(0, 1.86, 0.05);
    g.add(a, b);
  }
  sk.into(scene, false, false);

  // Beach umbrellas
  const um = new Kit(), umM = std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  for (let i = 0; i < 14; i++) {
    const th = lerp(1.95, 3.05, (i + rnd(0.8)) / 14), rr = coastR(th) - rnd(4, 9), q = ground(V(cos(th) * rr, 0, sin(th) * rr));
    const c = new THREE.Color(['#e2432c', '#f6bd2f', '#2a83c4', '#f08a3c'][i % 4]);
    const g = new THREE.ConeGeometry(1.35, 0.55, 12, 1, true).toNonIndexed();
    const wv = new THREE.Color('#fbf6ea'); tint(g, '#fff', (t, x, y, zz, idx) => t.copy(floor(idx / 6) % 2 ? c : wv));
    um.add(umM, g.rotateZ(rnd(-0.16, 0.16)).translate(q.x, q.y + 2.05, q.z)).add(umM, rod(q, q.clone().setY(q.y + 2.25), 0.03, 0.03, 6), '#efe7d4');
  }
  um.into(scene, false, false);

  // Circling ambient seagulls
  const gullG = (() => {
    const w = s => tint(flat(surf(6, 2, (u, v) => [(0.5 - v) * lerp(0.2, 0.06, u) - 0.12 * u * u, 0, s * u * 0.62])), '#f6f7f8', (t, x, y, zz) => { if (abs(zz) > 0.5) t.set('#33383f'); });
    return mergeGeometries([w(1), w(-1), tint(flat(ball(V(0, 0, 0), 0.06, 2.6, 0.8, 0.9, 8)), '#fff'), tint(flat(ball(V(0.17, 0.02, 0), 0.02, 1.6, 0.6, 0.6, 6)), '#f0a020')]);
  })();
  const gullM = patch(std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), {
    key: 'gull_flap', vertHead: 'uniform float uTime;\n',
    vert: 'float gp = instanceMatrix[3].x * .7 + float(gl_InstanceID) * 1.7; float fl = sin(uTime * 7.5 + gp) * smoothstep(-.3, .6, sin(uTime * .6 + gp)); transformed.y += abs(position.z) * (.22 + fl * .75) - position.z * position.z * .35;'
  });
  const gulls = new THREE.InstancedMesh(gullG, gullM, 20); gulls.frustumCulled = false; scene.add(gulls);
  const seeds = Array.from({ length: 20 }, (_, i) => ({ r: rnd(7, 22), h: rnd(6, 15), w: rnd(0.18, 0.34) * (i % 3 ? 1 : -1), a: rnd(TAU), c: i < 10 ? 0 : i < 15 ? 1 : 2 }));

  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  return {
    lamps, lampM, lens, beamM, lightP: p.clone().setY(p.y + 14),
    refreshFont(font) { drawSignPlate(plateT.userData.ctx, 256, 80, font); plateT.needsUpdate = true; },
    update(dt, tm, near, night) {
      hubs.forEach((h, i) => {
        e.set(h.ph + tm * h.w, h.ang, 0, 'YXZ');
        rotors.setMatrixAt(i, mm.compose(h.p, q.setFromEuler(e), V(h.s, h.s, h.s)));
      });
      rotors.instanceMatrix.needsUpdate = true;
      const homes = [near, V(cos(PORT) * (coastR(PORT) + 12), 0, sin(PORT) * (coastR(PORT) + 12)), V(p.x, 8, p.z)];
      seeds.forEach((s, i) => {
        const a = s.a + tm * s.w, c = homes[s.c];
        e.set(sign(s.w) * 0.35, -a - PI / 2 * sign(s.w), 0, 'YXZ');
        gulls.setMatrixAt(i, mm.compose(V(c.x + cos(a) * s.r, c.y + s.h + sin(tm * 0.5 + s.a) * 1.2, c.z + sin(a) * s.r), q.setFromEuler(e), V(1.25, 1.25, 1.25)));
      });
      gulls.instanceMatrix.needsUpdate = true;
      beams.rotation.y = tm * 0.55; beams.visible = night > 0.02; beamM.uniforms.k.value = night;
      lens.material.emissiveIntensity = 0.2 + night * 7; lampM.emissiveIntensity = night * 7;
    }
  };
}
