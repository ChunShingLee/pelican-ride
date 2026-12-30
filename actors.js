import * as THREE from './graphics.js';
import {
  PI, TAU, sin, cos, abs, max, min, lerp, smooth, V, UP,
  surf, tint, mergeGeometries, mesh, std, phys, U, fishGeometry
} from './geom.js';

// ============================================================================
// High-craft Procedural 3D Coastal Vehicles, Reflective Windshields,
// Microprismatic Roadwork Barriers & Sculpted Seabirds
// Local vehicle coordinates: +Z forward (facing oncoming rider), +Y up, ±X width
// ============================================================================

let sharedTreadTex = null;
function getTreadMap() {
  if (sharedTreadTex) return sharedTreadTex;
  const data = new Uint8Array(128 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      const u = (x - 64) / 53, a = abs(u);
      const slot = abs(a - 0.24) < 0.041 || abs(a - 0.48) < 0.035 || a < 0.046;
      const cut = (y + Math.floor(12 * a)) % 16 < 2;
      const dust = (x * 137 + y * 67 + x * y * 3) % 23;
      const grey = a > 0.84 ? 255 : slot ? 52 : (cut && a > 0.19 ? 102 : 218 + dust);
      data.set([grey, grey, grey, 255], 4 * (x + y * 128));
    }
  }
  const tex = new THREE.DataTexture(data, 128, 64, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  sharedTreadTex = tex;
  return tex;
}

let sharedPaintGrain = null;
function getPaintGrain() {
  if (sharedPaintGrain) return sharedPaintGrain;
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const n = ((x * 97 + y * 53 + x * y * 7) % 19) - 9;
      const v = Math.min(255, Math.max(232, 248 + n));
      data.set([v, v, v, 255], 4 * (x + y * 64));
    }
  }
  const tex = new THREE.DataTexture(data, 64, 64, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  sharedPaintGrain = tex;
  return tex;
}

// Live coastal-sky reflective curved windshield (reflects current sun/sky/clouds + interior headrests!)
function makeWindshield(type) {
  const truck = type === 2, suv = type === 1;
  const rows = truck
    ? [[0.985, 2.285, 2.525], [0.968, 3.115, 2.382]]
    : suv
      ? [[0.713, 1.074, 1.189], [0.585, 1.634, 0.509]]
      : [[0.679, 0.937, 1.159], [0.551, 1.379, 0.293]];

  const p = [], uv = [], index = [];
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i <= 12; i++) {
      const x = i / 6 - 1, [half, y, z] = rows[j];
      p.push(half * x, y, z + (1 - x * x) * 0.025);
      uv.push(i / 12, j);
      if (i && j) {
        const k = i + 13;
        index.push(k - 14, k - 13, k, k - 14, k, k - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: U.uSunDir,
      uSunCol: U.uSunCol,
      uZenith: U.uZenith,
      uHorizon: U.uHorizon,
      uCloudLit: U.uCloudLit
    },
    vertexShader: `precision highp float;
      varying vec3 vW, vN;
      varying vec2 vSt;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.);
        vW = w.xyz;
        vSt = uv;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `precision highp float;
      uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uCloudLit;
      varying vec3 vW, vN;
      varying vec2 vSt;
      void main() {
        vec2 u = vSt * 2. - 1.;
        vec3 n = normalize(vN + vec3(u.x * .16, .05 * u.y, 0.));
        vec3 view = normalize(cameraPosition - vW);
        vec3 ref = reflect(-view, n);
        float h = clamp(ref.y, 0., 1.);
        vec3 sky = mix(uHorizon, uZenith, 1. - exp(-h * 4.5));
        float sunSpec = pow(max(dot(ref, uSunDir), 0.), 64.) * 1.4;
        sky += uSunCol * sunSpec * .35 + uCloudLit * smoothstep(.2, .65, sin(ref.x * 5. + ref.z * 3.) * .5 + .5) * .12;
        // Subtle interior cabin seats & black ceramic frit border
        vec2 seat = abs(vec2(abs(u.x) - .52, u.y + .48));
        float inside = smoothstep(.0, .09, max(seat.x - .15, seat.y - .36));
        vec3 cabin = vec3(.025, .035, .048) * (.32 + .68 * inside);
        float fresnel = .18 + .82 * pow(1. - max(dot(n, view), 0.), 3.4);
        vec3 col = mix(cabin, sky, fresnel * .82);
        float frit = .28 + .72 * smoothstep(.0, .065, 1. - max(abs(u.x), abs(u.y)));
        col *= frit;
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`
  });
  return new THREE.Mesh(g, mat);
}

// Soft ground contact shadow under every vehicle
let sharedShadowMat = null;
function makeGroundShadow(w, l, zOff = 0) {
  if (!sharedShadowMat) {
    sharedShadowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `varying vec2 vSt; void main() { vSt = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `precision mediump float; varying vec2 vSt;
        void main() {
          vec2 f = 1. - smoothstep(vec2(.52, .62), vec2(1.), abs(vSt));
          float a = f.x * f.y * .56;
          gl_FragColor = vec4(.02, .03, .04, a);
        }`
    });
  }
  const g = new THREE.PlaneGeometry(w, l);
  g.rotateX(-PI / 2);
  const m = new THREE.Mesh(g, sharedShadowMat);
  m.position.set(0, 0.015, zOff);
  m.renderOrder = 2;
  return m;
}

// Automotive lofted procedural vehicle builder (Sedan = 0, Coastal SUV = 1, Refrigerated Truck = 2)
function buildVehicle(type, paintHex) {
  const truck = type === 2, suv = type === 1;
  const black = 0x0d1014, trim = 0x24272c, alloy = 0xb4bac2;
  const glass = 0x36506b, white = 0xfff8e5, amber = 0xff942d;
  const group = new THREE.Group();
  // 4 PBR material batches: 0=Clearcoat Body Paint, 1=Chrome/Alloy/Glass, 2=Emissive Lamps, 3=Rubber/Trim/Tread
  const batches = [0, 1, 2, 3].map(() => ({ p: [], c: [], f: [] }));
  const col = new THREE.Color(), v = new THREE.Vector3();

  function add(b, x, y, z) {
    b.p.push(x, y, z);
    b.c.push(col.r, col.g, col.b);
  }

  function loft(rows, batch = 0, x = 0, y = 0, z = 0, rotation = null, steps = 2) {
    const b = batches[batch], start = b.p.length / 3, size = 4 * (steps + 1);
    for (const [h, w, back, front, r, color] of rows) {
      col.setHex(color);
      for (let k = 0; k < 4; k++) {
        const cx = (k === 0 || k === 3) ? w - r : r - w;
        const cz = k < 2 ? front - r : back + r;
        for (let j = 0; j <= steps; j++) {
          const a = (k + j / steps) * PI / 2;
          v.set(cx + r * cos(a), h, cz + r * sin(a));
          if (rotation) v.applyEuler(rotation);
          add(b, x + v.x, y + v.y, z + v.z);
        }
      }
    }
    for (let row = 1; row < rows.length; row++) {
      const base = start + (row - 1) * size;
      for (let k = 0; k < size; k++) {
        const i = base + k, j = base + (k + 1) % size;
        b.f.push(i, i + size, j, j, i + size, j + size);
      }
    }
    let bottom = start, end = start + (rows.length - 1) * size;
    if (steps > 1 || rows[0][1] > 0.88) {
      bottom = b.p.length / 3;
      for (const attr of [b.p, b.c]) {
        attr.push(...attr.slice(3 * start, 3 * (start + size)), ...attr.slice(3 * end, 3 * (end + size)));
      }
      end = bottom + size;
    }
    for (let j = 1; j < size - 1; j++) {
      b.f.push(bottom, bottom + j, bottom + j + 1, end, end + j + 1, end + j);
    }
  }

  function part(color, x, y, z, width, height, depth, round = 0.02, batch = 0, rx = 0, ry = 0, rz = 0) {
    const w = width / 2, h = height / 2, d = depth / 2;
    const r = min(w * 0.92, d * 0.92, round), bevel = min(h * 0.55, r * 0.64);
    const rows = [[-h + bevel, w, -d, d, r, color], [h - bevel, w, -d, d, r, color]];
    if (round > 0.012) {
      rows.unshift([-h, w - bevel, -d + bevel, d - bevel, r - bevel, color]);
      rows.push([h, w - bevel, -d + bevel, d - bevel, r - bevel, color]);
    }
    loft(rows, batch, x, y, z, (rx || ry || rz) ? new THREE.Euler(rx, ry, rz) : null, 1);
  }

  function panel(color, points, batch = 0, reverse = false) {
    const b = batches[batch], j = b.p.length / 3;
    col.setHex(color);
    for (const pt of points) add(b, ...pt);
    for (let k = 2; k < points.length; k++) {
      if (reverse) b.f.push(j, j + k, j + k - 1);
      else b.f.push(j, j + k - 1, j + k);
    }
  }

  function plate(color, x, y, z, w, h, batch = 1) {
    panel(color, [[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]], batch);
  }

  function disk(color, x, y, z, r, batch = 1, n = 12) {
    const pts = [];
    for (let i = 0; i < n; i++) { const a = i * TAU / n; pts.push([x + cos(a) * r, y + sin(a) * r, z]); }
    panel(color, pts, batch);
  }

  const treadUV = [];
  const hubs = [];
  function wheel(s, z, r, offset, width, arch) {
    const n = truck && !arch ? 13 : 16, edge = offset - width;
    const ring = (a, rate, x) => [s * x, r + cos(a) * r * rate, z + sin(a) * r * rate];
    function turn(rows, batch, a0 = 0, a1 = TAU, segments = n) {
      const b = batches[batch], start = b.p.length / 3;
      for (let i = 0; i < rows.length; i++) {
        const [x, rate, color] = rows[i];
        col.setHex(color);
        for (let k = 0; k <= segments; k++) {
          add(b, ...ring(a0 + (a1 - a0) * k / segments, rate, x));
          if (i && k) {
            const p = start + (i - 1) * (segments + 1) + k - 1, q = p + segments + 1;
            if (s > 0) b.f.push(p, p + 1, q, p + 1, q + 1, q);
            else b.f.push(p, q, p + 1, p + 1, q, q + 1);
          }
        }
      }
    }
    if (arch) {
      turn([[offset - 0.074, 1.18, trim], [offset - 0.015, 1.15, trim], [offset - 0.005, 1.087, black],
        [offset - 0.021, 1.04, black], [offset - 0.018, 0.02, black]], 3, -1.80, 1.8, 12);
    }
    const tread = [[edge, 0.03, black], [edge, 0.9, 0x17181a], [edge + 0.043, 1, 0x414249],
      [offset - 0.04, 1, 0x45454a], [offset, 0.93, 0x363638], [offset + 0.005, 0.81, trim], [offset, 0.654, black]];
    const first = batches[3].p.length / 3;
    turn(tread, 3);
    for (let i = 0; i < tread.length; i++) for (let k = 0; k <= n; k++) {
      const idx = (first + i * (n + 1) + k) * 2;
      treadUV[idx] = 0.09 + 0.82 * (tread[i][0] - edge) / width;
      treadUV[idx + 1] = k / n * 9;
    }
    turn([[offset, 0.69, 0xb8bdc6], [offset + 0.013, 0.63, 0xd8dce0],
      [offset - 0.025, 0.57, 0x20252a], [offset - 0.02, 0.23, 0x242830],
      [offset + 0.018, 0.19, alloy], [offset + 0.021, 0.001, 0x757f8c]], 1);
    hubs.push({ s, z, r, offset, ring });
  }

  function appendSpokes(hub) {
    const { s, ring, offset } = hub;
    hub.first = batches[1].p.length;
    const count = truck ? 8 : 7;
    for (let i = 0; i < count; i++) {
      const a = i * TAU / count;
      panel(truck ? 0xa9acac : 0xd6dae0, [
        ring(a - 0.18, 0.21, offset + 0.012), ring(a - 0.043, 0.63, offset + 0.005),
        ring(a + 0.15, 0.63, offset + 0.005), ring(a + 0.21, 0.21, offset + 0.012)
      ], 1, s < 0);
      panel(black, [
        ring(a - 0.08, 0.245, offset + 0.015), ring(a - 0.064, 0.335, offset + 0.015),
        ring(a + 0.073, 0.335, offset + 0.015), ring(a + 0.095, 0.245, offset + 0.015)
      ], 1, s < 0);
    }
    hub.end = batches[1].p.length;
  }

  function lamp(s, x, y, z, w, h) {
    const a = s * x;
    part(black, a, y, z - 0.067, w + 0.064, h + 0.054, 0.118, 0.04, 3, 0, s * 0.078);
    plate(0x9ba7b5, a, y, z - 0.003, w, h, 1);
    plate(0x131820, a, y, z - 0.002, w - 0.016, h - 0.017, 1);
    disk(0xc0d0d9, a, y, z - 0.001, h * 0.46, 1);
    disk(0xdfeaff, a, y, z + 0.002, h * 0.345, 2);
    disk(0xffffff, a, y, z + 0.003, h * 0.236, 2);
    plate(white, a, y + h * 0.376, z + 0.001, w * 0.94, 0.018, 2);
    for (let k = -1; k <= 1; k++) plate(amber, a + s * w * 0.426, y + h * k * 0.202, z + 0.002, 0.029, h * 0.145, 2);
    plate(0xced8e5, a, y - h * 0.41, z + 0.004, w * 0.89, 0.012, 2);
    disk(0xc5c9cb, a - s * w * 0.298, y, z + 0.001, h * 0.26, 1);
    disk(0xffffee, a - s * w * 0.298, y, z + 0.003, h * 0.189, 2);
  }

  function license(y, z) {
    plate(0x151920, 0, y, z, 0.487, 0.142, 3);
    plate(0x1a56a8, 0, y, z + 0.003, 0.456, 0.113, 1);
    plate(0xf6f6f2, 0, y, z + 0.005, 0.436, 0.095, 1);
    plate(0x1a56a8, 0, y, z + 0.006, 0.420, 0.082, 1);
    for (let i = 0; i < 6; i++) plate(0xf5f5ee, (i - 2.5) * 0.064, y, z + 0.008, 0.032, 0.056, 1);
  }

  if (!truck) {
    // Sculpted Sedan (type 0) & Coastal SUV (type 1)
    const f = suv ? 2.4 : 2.37, w = suv ? 0.953 : 0.919;
    const belt = suv ? 1.047 : 0.91, roof = suv ? 1.665 : 1.41;
    const light = suv ? 0.8 : 0.65, bottom = suv ? 0.275 : 0.185;
    const baseBack = suv ? -2.209 : -1.824, baseFront = suv ? 1.224 : 1.194;
    const topBack = suv ? -1.881 : -0.946, topFront = suv ? 0.506 : 0.29;
    const win = w - 0.048, rw = w - 0.179;

    part(0x15181b, 0, bottom - 0.024, -0.06, 1.407, 0.162, 3.85, 0.096, 3);
    loft([
      [bottom - 0.062, w - 0.139, -f + 0.116, f - 0.138, 0.283, black],
      [bottom, w - 0.035, -f + 0.062, f - 0.01, 0.289, trim],
      [bottom + 0.061, w - 0.02, -f + 0.025, f - 0.019, 0.277, trim]
    ], 3);
    loft([
      [bottom + 0.039, w - 0.028, -f + 0.079, f - 0.122, 0.264, trim],
      [bottom + 0.105, w - 0.009, -f + 0.02, f - 0.032, 0.27, paintHex],
      [light - 0.13, w, -f + 0.004, f - 0.04, 0.268, paintHex],
      [light - 0.072, w, -f + 0.005, f - 0.088, 0.256, paintHex],
      [light + 0.016, w, -f + 0.02, f - 0.11, 0.267, paintHex],
      [light + 0.107, w - 0.002, -f + 0.044, f - 0.201, 0.23, paintHex],
      [belt - 0.055, w - 0.017, -f + 0.102, f - 0.56, 0.224, paintHex],
      [belt, w - 0.05, baseBack - 0.064, baseFront + 0.1, 0.194, paintHex]
    ], 0, 0, 0, 0, null, 3);
    loft([
      [belt - 0.017, win, baseBack, baseFront, 0.194, 0x101318],
      [belt + 0.027, win - 0.006, baseBack + 0.018, baseFront - 0.038, 0.19, 0x18212b],
      [roof - 0.031, rw, topBack, topFront, 0.188, glass],
      [roof, rw - 0.045, topBack + 0.043, topFront - 0.038, 0.159, glass]
    ], 1, 0, 0, 0, null, 3);
    loft([
      [roof - 0.005, rw - 0.008, topBack - 0.057, topFront + 0.018, 0.19, paintHex],
      [roof + 0.029, rw - 0.057, topBack + 0.043, topFront - 0.031, 0.179, paintHex],
      [roof + 0.049, rw - 0.164, topBack + 0.135, topFront - 0.097, 0.157, paintHex]
    ], 0);

    // Coastal roof surfboard on SUV (vibrant sunset stripe + tail fin clearly visible from chase view!)
    if (suv) {
      for (const zBar of [-1.25, -0.15]) part(trim, 0, roof + 0.095, zBar, 1.38, 0.042, 0.075, 0.014, 3);
      loft([
        [roof + 0.125, 0.29, -1.85, 0.56, 0.24, 0xf8f0dc],
        [roof + 0.175, 0.30, -1.90, 0.62, 0.25, 0xe85a38],
        [roof + 0.215, 0.24, -1.72, 0.48, 0.19, 0xf6c343]
      ], 0, 0.14, 0, 0, null, 2);
      part(0x1f7f9e, 0.14, roof + 0.27, -1.48, 0.04, 0.15, 0.24, 0.012, 0);
    }

    const glY = light - 0.016, z = f - 0.041;
    const rims = [[0.55, 0.133], [0.418, -0.216]];
    function mask(d, color, at, batch) {
      const [[tw, ty], [bw, by]] = rims;
      panel(color, [[-bw + d, glY + by + d, at], [bw - d, glY + by + d, at], [tw - d, glY + ty - d, at], [-tw + d, glY + ty - d, at]], batch);
    }
    mask(0, alloy, z, 1); mask(0.027, black, z + 0.002, 3);
    for (let k = 0; k < 6; k++) plate(k === 4 ? alloy : 0x454951, 0, glY - 0.158 + 0.047 * k, z + 0.006, 0.789 + 0.038 * k, 0.012, 1);
    disk(0x9ba1a7, 0, glY, z + 0.008, 0.076, 1);
    disk(0x2b3037, 0, glY, z + 0.01, 0.053, 1);
    plate(black, 0, bottom + 0.099, f - 0.008, 1.104, 0.132, 3);
    for (let i = -8; i <= 8; i++) plate(0x4e525a, i * 0.058, bottom + 0.106, f - 0.005, 0.008, 0.114, 3);
    for (let i = -1; i <= 1; i += 2) {
      panel(black, [[i * 0.28 - 0.262, belt + 0.06, baseFront - 0.061], [i * 0.28 + 0.258, belt + 0.041, baseFront - 0.034],
        [i * 0.28 + 0.261, belt + 0.064, baseFront - 0.058], [i * 0.28 - 0.262, belt + 0.083, baseFront - 0.084]], 3);
      part(alloy, i * 0.491, light + 0.124, f - 0.153, 0.36, 0.019, 0.035, 0.007, 1, 0, i * 0.181);
    }
    plate(0x616573, 0, bottom + 0.058, f - 0.006, 1.042, 0.012, 1);
    license(bottom + 0.178, f - 0.007);

    for (const s of [-1, 1]) {
      lamp(s, 0.7, light, f - 0.06, 0.372, 0.159);
      part(black, s * 0.699, bottom + 0.163, f - 0.106, 0.28, 0.198, 0.089, 0.042, 3, 0, s * 0.13);
      plate(0x82878e, s * 0.699, bottom + 0.176, f - 0.046, 0.213, 0.018, 1);
      disk(0x989da1, s * 0.693, bottom + 0.145, f - 0.045, 0.035, 1);
      part(0xb81a24, s * 0.659, light + 0.021, -f + 0.078, 0.45, 0.161, 0.109, 0.054, 2, 0, -s * 0.136);
      for (const [bottomZ, topZ, d, color] of [
        [baseFront - 0.048, topFront - 0.012, 0.094, paintHex],
        [-0.185, -0.259, 0.113, black],
        [baseBack + 0.127, topBack + 0.122, suv ? 0.269 : 0.347, paintHex]
      ]) {
        panel(color, [[s * win, belt, bottomZ + d * 0.5], [s * win, belt, bottomZ - d * 0.5],
          [s * rw, roof, topZ - d * 0.5], [s * rw, roof, topZ + d * 0.5]], 0, s < 0);
      }
      part(trim, s * 0.902, belt + 0.046, 0.782, 0.207, 0.048, 0.078, 0.017, 3);
      part(paintHex, s * (suv ? 0.957 : 0.918), belt + 0.118, 0.805, 0.202, 0.147, 0.21, 0.063, 0, 0, s * 0.2);
      part(black, s * (suv ? 0.957 : 0.918), belt + 0.105, 0.714, 0.162, 0.107, 0.038, 0.016, 1);
      part(0x929ba5, s * (w - 0.028), belt - 0.018, -0.372, 0.022, 0.026, 2.867, 0.006, 1);
      for (const pos of [-1.074, -0.049]) part(paintHex, s * (w - 0.008), belt - 0.1, pos, 0.032, 0.046, 0.203, 0.015, 0);
      if (suv) part(trim, s * 0.651, 1.721, -0.673, 0.074, 0.038, 1.945, 0.017, 3);
      for (const p of [1.436, -1.453]) wheel(s, p, suv ? 0.381 : 0.34, w + 0.031, 0.273, true);
    }
    group.add(makeWindshield(type));
    group.add(makeGroundShadow(w * 2.35, f * 2.15, 0));
  } else {
    // Sculpted Cab-Over Coastal Refrigerated Seafood Truck (exact turkey-run cab craft + coastal box van!)
    part(trim, 0, 0.765, -1.65, 1.407, 0.44, 6.2, 0.091, 3);
    part(black, 0, 0.475, 1.355, 1.125, 0.452, 1.509, 0.14, 3);
    part(0x6a717c, 0, 0.615, -1.147, 2.025, 0.508, 1.591, 0.13, 1);
    loft([
      [0.255, 0.735, 1.929, 2.426, 0.11, black],
      [0.315, 1.051, 1.944, 2.546, 0.14, trim],
      [0.387, 1.166, 1.903, 2.632, 0.126, paintHex],
      [0.825, 1.175, 1.896, 2.610, 0.112, paintHex],
      [0.933, 1.149, 1.871, 2.591, 0.136, paintHex]
    ], 0);
    loft([
      [0.913, 1.086, 0.044, 2.495, 0.148, black],
      [1.027, 1.126, 0.044, 2.495, 0.148, trim],
      [1.14, 1.174, 0.032, 2.546, 0.181, paintHex],
      [2.173, 1.167, 0.021, 2.537, 0.183, paintHex],
      [2.264, 1.126, 0.023, 2.524, 0.172, paintHex]
    ], 0);
    loft([
      [2.208, 1.15, 0.055, 2.532, 0.15, black],
      [2.297, 1.15, 0.064, 2.524, 0.134, 0x142333],
      [3.122, 1.126, 0.078, 2.377, 0.138, glass],
      [3.197, 1.11, 0.087, 2.367, 0.126, black]
    ], 1);
    loft([
      [3.157, 1.16, 0.051, 2.466, 0.143, trim],
      [3.219, 1.16, 0.065, 2.463, 0.142, paintHex],
      [3.429, 1.152, 0.058, 2.327, 0.166, paintHex],
      [3.773, 1.14, 0.061, 1.787, 0.173, paintHex],
      [3.909, 1.119, 0.09, 0.693, 0.118, paintHex]
    ], 0);

    function grille(stops, batch) {
      for (let i = 1; i < stops.length; i++) {
        const [a, x, z] = stops[i - 1], [b, w, d, color] = stops[i];
        panel(color, [[-x, a, z], [x, a, z], [w, b, d], [-w, b, d]], batch);
      }
    }
    grille([[0.948, 0.693, 2.55], [1.055, 0.763, 2.553, 0x68727d], [1.771, 0.937, 2.548, alloy], [2.166, 0.932, 2.548, 0xa5abb0]], 1);
    grille([[0.975, 0.661, 2.558], [1.065, 0.73, 2.565, black], [1.776, 0.912, 2.562, 0x090b0e], [2.137, 0.903, 2.56, 0x191b1f]], 3);
    for (let i = -10; i <= 10; i++) {
      const bot = 1.02 + max(0, abs(i) - 8) * 0.273;
      plate(0x313338, i * 0.082, (bot + 2.05) / 2, 2.569, 0.011, 2.05 - bot, 3);
    }
    for (let k = 0; k < 5; k++) {
      const y = 1.05 + k * 0.177, w = 0.704 + 0.043 * k;
      grille([[y, w - 0.034, 2.58], [y + 0.025, w, 2.608, 0x282d33], [y + 0.094, w + 0.016, 2.605, 0x555d63], [y + 0.122, w + 0.016, 2.588, 0xb3bcc7]], 1);
      plate(0x939ea9, 0, y + 0.091, 2.609, 2 * w, 0.012, 1);
    }
    grille([[1.931, 0.895, 2.58], [1.953, 0.907, 2.604, 0x585a65], [2.093, 0.91, 2.604, 0x343d46], [2.134, 0.902, 2.573, 0xacb3bc]], 1);
    plate(0xc6cbd2, 0, 2.089, 2.607, 1.798, 0.016, 1);
    disk(0xd3d5d8, 0, 1.931, 2.611, 0.124, 1, 16);
    disk(0x171c25, 0, 1.931, 2.614, 0.098, 1, 16);
    panel(alloy, [[-0.065, 1.949, 2.617], [0, 1.862, 2.617], [0.065, 1.949, 2.617], [0, 1.98, 2.617]], 1);
    plate(black, 0, 0.656, 2.636, 1.36, 0.457, 3);
    for (let i = 0; i < 4; i++) plate(0x53575f, 0, 0.478 + i * 0.105, 2.64, 1.309, 0.026, 1);
    plate(0x8f959c, 0, 0.411, 2.641, 1.425, 0.033, 1);
    license(0.671, 2.643);
    for (let i = -1; i <= 1; i++) plate(amber, 0.238 * i, 3.29, 2.45, 0.094, 0.034, 2);
    plate(0x16191d, 0, 2.239, 2.547, 2.081, 0.088, 3);

    for (const s of [-1, 1]) {
      const a = s * 0.49;
      panel(black, [[a - 0.412, 2.305, 2.535], [a + 0.264, 2.352, 2.53], [a + 0.262, 2.379, 2.526], [a - 0.412, 2.335, 2.533]], 3);
      plate(black, s * 0.99, 1.666, 2.548, 0.118, 0.892, 3);
      for (let i = 0; i < 7; i++) plate(0x535863, s * 0.99, 1.297 + 0.112 * i, 2.551, 0.102, 0.019, 1);
      lamp(s, 0.923, 0.68, 2.635, 0.376, 0.233);
      plate(black, s * 0.912, 0.468, 2.64, 0.372, 0.123, 3);
      plate(white, s * 0.939, 0.459, 2.641, 0.245, 0.038, 2);
      plate(0xffb150, s * 1.013, 3.271, 2.45, 0.127, 0.033, 2);
      part(paintHex, s * 1.091, 2.694, 2.377, 0.125, 1, 0.145, 0.042, 0, -0.174);
      part(black, s * 1.148, 2.627, 2.505, 0.119, 0.612, 0.181, 0.04, 3);
      part(trim, s * 1.177, 2.621, 2.522, 0.095, 0.478, 0.19, 0.04, 3);
      part(trim, s * 1.124, 1.02, 0.384, 0.112, 0.667, 0.592, 0.042, 3);
      for (let i = 0; i < 3; i++) part(alloy, s * 1.156, 0.674 + 0.227 * i, 0.378, 0.113, 0.048, 0.536, 0.01, 1);
      wheel(s, 1.36, 0.50, 1.15, 0.34, true);
      wheel(s, -2.55, 0.50, 1.15, 0.34, false);
      wheel(s, -3.72, 0.50, 1.15, 0.34, false);
    }

    // Coastal Refrigerated Seafood Box Van behind the cab (glossy white enamel in batch 0 + brushed alloy trim in batch 1!)
    part(0xf7f9fb, 0, 2.55, -2.92, 2.38, 2.75, 5.45, 0.07, 0);
    // Coastal ocean-blue stripe & refrigeration cooling unit above cab
    part(0x1b6db2, 0, 2.22, -2.92, 2.41, 0.34, 5.47, 0.02, 0);
    part(0x0f4d84, 0, 1.98, -2.92, 2.405, 0.12, 5.46, 0.015, 0);
    part(0xdce2e8, 0, 3.36, -0.02, 1.28, 0.54, 0.46, 0.08, 1);
    plate(0x181c22, 0, 3.36, 0.215, 1.05, 0.32, 3);
    for (const s of [-1, 1]) {
      for (const y of [1.20, 3.90]) part(alloy, s * 1.19, y, -2.92, 0.048, 0.10, 5.48, 0.016, 1);
      part(alloy, s * 1.15, 0.72, -1.05, 0.068, 0.24, 2.2, 0.018, 1);
      part(black, s * 1.02, 0.62, -5.58, 0.38, 0.85, 0.08, 0.018, 3);
      part(0xc21e1a, s * 0.92, 1.08, -5.66, 0.42, 0.14, 0.06, 0.02, 2);
      for (let k = 0; k < 11; k++) {
        const z = -0.45 - 0.48 * k;
        panel(k % 2 ? 0x6c747d : 0xa5acb3, [[1.20 * s, 1.26, z + 0.012], [1.20 * s, 1.26, z - 0.012], [1.20 * s, 3.86, z - 0.012], [1.20 * s, 3.86, z + 0.012]], 1, s < 0);
        panel(k % 2 ? 0xc23322 : 0xd9dde0, [[1.21 * s, 1.19, z + 0.18], [1.21 * s, 1.19, z - 0.18], [1.21 * s, 1.235, z - 0.18], [1.21 * s, 1.235, z + 0.18]], 1, s < 0);
        if (k % 3 === 1) panel(0xff9a2e, [[1.215 * s, 1.16, z + 0.08], [1.215 * s, 1.16, z - 0.08], [1.215 * s, 1.21, z - 0.08], [1.215 * s, 1.21, z + 0.08]], 2, s < 0);
      }
    }
    group.add(makeWindshield(2));
    group.add(makeGroundShadow(2.75, 8.7, -1.5));
  }

  for (const hub of hubs) appendSpokes(hub);

  const materials = [
    phys({ vertexColors: true, roughness: 0.28, metalness: 0.28, clearcoat: 0.85, clearcoatRoughness: 0.12, envMapIntensity: 1.15, map: getPaintGrain() }),
    std({ vertexColors: true, roughness: 0.18, metalness: 0.52, envMapIntensity: 1.15 }),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
    std({ vertexColors: true, roughness: 0.72, metalness: 0.06, map: getTreadMap() })
  ];

  for (let i = 0; i < batches.length; i++) {
    const { p, c, f } = batches[i];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    if (i === 0) {
      const uv = new Float32Array(p.length / 3 * 2);
      for (let j = 0; j < p.length; j += 3) {
        uv[2 * j / 3] = (p[j] + p[j + 2]) / 3.2;
        uv[2 * j / 3 + 1] = p[j + 1] / 1.4;
      }
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    } else if (i === 3) {
      const uv = new Float32Array(p.length / 3 * 2);
      for (let k = 0; k < treadUV.length; k++) uv[k] = treadUV[k] ?? 0;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    }
    g.setIndex(f);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, materials[i]);
    m.castShadow = i === 0 || i === 1;
    m.receiveShadow = true;
    group.add(m);
  }

  // Per-instance wheel spoke rotation inside metal batch (zero extra draw calls!)
  const metalMesh = group.children[group.children.length - 3]; // batch 1
  const attrs = metalMesh.geometry.attributes;
  const first = hubs[0].first;
  const rest = attrs.position.array.slice(first);
  const normals = attrs.normal.array.slice(first);
  let lastDist = -1;
  group.userData.roll = function roll(distance) {
    if (lastDist === distance) return;
    lastDist = distance;
    const p = attrs.position.array, n = attrs.normal.array;
    for (const hub of hubs) {
      const a = distance / hub.r, c = cos(a), s = sin(a);
      for (let j = hub.first + 1; j < hub.end; j += 3) {
        const k = j - first, y = rest[k] - hub.r, z = rest[k + 1] - hub.z;
        p[j] = hub.r + y * c - z * s;
        p[j + 1] = hub.z + y * s + z * c;
        n[j] = normals[k] * c - normals[k + 1] * s;
        n[j + 1] = normals[k] * s + normals[k + 1] * c;
      }
    }
    attrs.position.needsUpdate = true;
    attrs.normal.needsUpdate = true;
  };

  // Scale cleanly to coastal island 6.6m rainbow highway proportions
  const sc = truck ? 0.68 : 0.74;
  group.scale.setScalar(sc);
  // Shift Z so front bumper aligns exactly with collision front c.at
  group.userData.zShift = truck ? -1.80 : (suv ? -1.78 : -1.75);
  return group;
}

// Microprismatic Industrial Reflective Roadwork Barrier (matching turkey-run/barriers.js!)
let sharedBarrierGeo = null;
let sharedBarrierMat = null;
function buildRoadBarrier() {
  if (!sharedBarrierGeo) {
    const positions = [], uv = [], colors = [], indices = [], tintC = new THREE.Color();
    function face(points, color, kind = 0) {
      const start = positions.length / 3;
      tintC.setHex(color);
      for (const [x, y, z] of points) {
        positions.push(x, y, z);
        colors.push(tintC.r, tintC.g, tintC.b);
        if (kind === 1) uv.push(0.02 + 0.96 * (x + 0.5), 0.03 + (y - 0.095) * 2.75);
        else uv.push(0.5 + 0.93 * x, kind === 2 ? 0.925 : 0.764 + 0.048 * y);
      }
      for (let j = 2; j < points.length; j++) indices.push(start, start + j - 1, start + j);
    }
    function beam(left, right, profile, endColor) {
      for (let i = 0; i < profile.length; i++) {
        const [y, z, color, kind] = profile[i], [v, w] = profile[(i + 1) % profile.length];
        face([[left, y, z], [right, y, z], [right, v, w], [left, v, w]], color, kind);
      }
      const cap = profile.map(([y, z]) => [left, y, z]);
      face(cap, endColor);
      face(cap.slice().reverse().map(([, y, z]) => [right, y, z]), endColor);
    }
    const black = 0x181a1d, shade = 0x9a250d;
    beam(-0.498, 0.498, [
      [0, -0.01, black], [0.038, 0, 0x3b3d42], [0.063, -0.018, 0x282c31],
      [0.074, -0.047, 0x393e43], [0.074, -0.333, black], [0.048, -0.38, black], [0, -0.373, black]
    ], 0x28292b);
    beam(-0.493, 0.493, [
      [0.067, -0.036, shade], [0.086, -0.036, 0xff6525], [0.098, -0.049, 0xe44416],
      [0.304, -0.085, 0xfd5e26], [0.318, -0.105, 0xff712f], [0.325, -0.122, 0xf26624],
      [0.325, -0.258, shade], [0.303, -0.295, 0xc73913], [0.067, -0.344, shade]
    ], 0xd84413);
    face([[-0.476, 0.104, -0.048], [0.476, 0.104, -0.048], [0.476, 0.293, -0.081], [-0.476, 0.293, -0.081]], 0xffffff, 1);
    for (const s of [-1, 1]) {
      const x = s * 0.382;
      beam(x - 0.078, x + 0.078, [[0.323, -0.102, black], [0.34, -0.102, 0x3f3a31], [0.352, -0.122, black], [0.352, -0.247, black], [0.323, -0.263, black]], black);
      beam(x - 0.061, x + 0.061, [[0.331, -0.099, 0xffb02a, 2], [0.351, -0.099, 0xffdb65, 2], [0.36, -0.122, 0xff9722, 2], [0.36, -0.165, shade], [0.331, -0.165, shade]], 0xff7811);
      const a = s * 0.484;
      face([[a - 0.008, 0.097, -0.044], [a + 0.008, 0.097, -0.044], [a + 0.008, 0.30, -0.080], [a - 0.008, 0.30, -0.080]], 0x3c3737);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    sharedBarrierGeo = geo;

    const w = 256, h = 64, paint = new Uint8Array(w * h * 4), emit = new Uint8Array(w * h * 4);
    let seed = 719;
    const rn = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
    for (let x = 0; x < w; x++) {
      const drip = rn() ** 8;
      for (let y = 0; y < h; y++) {
        const i = 4 * (x + y * w), u = x / w, v = y / h, tape = v < 0.655, lamp = v > 0.86;
        const white = tape && ((u * 5.15 - v * 1.36 + 2) % 1 < 0.435);
        const stain = (0.12 + 0.42 * max(0, 1 - v * 2.5)) * rn() ** 3;
        const val = 1 - stain - 0.12 * drip;
        const base = !tape ? 255 : white ? 248 : 253;
        paint[i] = val * base;
        paint[i + 1] = val * (!tape ? 255 : white ? 244 : 58);
        paint[i + 2] = val * (!tape ? 255 : white ? 224 : 8);
        paint[i + 3] = emit[i + 3] = 255;
        if (tape || lamp) {
          emit[i] = val * (lamp ? 255 : white ? 55 : 95);
          emit[i + 1] = val * (lamp ? 115 : white ? 50 : 12);
          emit[i + 2] = val * (lamp ? 8 : white ? 40 : 0);
        }
      }
    }
    const mkTex = bytes => {
      const t = new THREE.DataTexture(bytes, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
      return t;
    };
    const cMap = mkTex(paint); cMap.colorSpace = THREE.SRGBColorSpace;
    sharedBarrierMat = std({ vertexColors: true, map: cMap, roughness: 0.34, metalness: 0.16, emissive: 0xffffff, emissiveMap: mkTex(emit), emissiveIntensity: 0.85 });
  }
  const g = new THREE.Group();
  const m = mesh(sharedBarrierGeo, sharedBarrierMat, true, true);
  m.scale.set(1.15, 1.18, 1.15);
  // Chevron face normal already points toward +Z (oncoming rider in placeAuto!)
  g.add(m, makeGroundShadow(1.38, 0.72, -0.22));
  return g;
}

// Sculpted Parametric Seabird Thief Seagull (smooth cambered airfoil wings, zero boxes!)
function buildThiefGullProto(goldFishG, goldFishM) {
  const g = new THREE.Group();
  const bodyG = surf(16, 12, (u, v) => {
    const a = v * TAU;
    const r = Math.pow(sin(PI * Math.pow(u, 0.78)), 0.72) * 0.115 + 0.015 * (1 - u);
    const yOff = 0.035 * sin(PI * u) + 0.04 * smooth(0.7, 1.0, u);
    return [sin(a) * r * 0.88, cos(a) * r * 0.82 + yOff, (u - 0.45) * 0.68];
  }, true);
  tint(bodyG, '#f6f7f8', (t, x, y, z) => { if (z < -0.18 && y > 0.01) t.set('#cad2dc'); });

  const tailG = surf(5, 6, (u, v) => {
    const x = (v - 0.5) * lerp(0.06, 0.22, u);
    return [x, 0.02 + u * 0.02, -0.28 - u * 0.20];
  });
  tint(tailG, '#f6f7f8');

  const beakG = surf(8, 8, (u, v) => {
    const a = v * TAU, r = lerp(0.024, 0.004, u);
    const hook = -0.02 * u * u;
    return [sin(a) * r * 0.75, 0.04 + cos(a) * r + hook, 0.34 + u * 0.15];
  }, true);
  tint(beakG, '#f4b024', (t, x, y, z) => { if (z > 0.44 && y < 0.04) t.set('#d93420'); });

  const featherMat = phys({ vertexColors: true, roughness: 0.65, sheen: 0.4, side: THREE.DoubleSide });
  g.add(mesh(mergeGeometries([bodyG, tailG, beakG]), featherMat, true, false));

  // Cambered parametric seagull wings (articulated at shoulder)
  const wingGeo = s => {
    const wg = surf(14, 6, (u, v) => {
      const span = u * 0.86 * s;
      const chord = lerp(0.24, 0.055, Math.pow(u, 1.35)) * (1 - 0.12 * sin(PI * u));
      const sweep = -0.08 * u - 0.18 * u * u + 0.06 * sin(PI * u);
      const z = (0.4 - v) * chord + sweep;
      const camber = sin(PI * v) * 0.032 * (1 - u * 0.6) - 0.08 * u * u + 0.11 * sin(PI * u * 0.85);
      return [span, camber, z];
    });
    tint(wg, '#eef1f5', (t, x, y, z) => {
      const ax = abs(x);
      if (ax > 0.56) t.set('#282e36');
      else if (ax > 0.25 && z < -0.02) t.set('#b9c3d0');
    });
    return wg;
  };
  const wings = [1, -1].map(s => {
    const wg = new THREE.Group();
    wg.position.set(0.06 * s, 0.06, 0.02);
    wg.add(mesh(wingGeo(s), featherMat, false, false));
    g.add(wg);
    return { wg, s };
  });

  // Gleaming golden fish dangling from its beak!
  const heldFish = mesh(goldFishG, goldFishM, false);
  heldFish.scale.setScalar(2.4);
  heldFish.position.set(0, -0.10, 0.44);
  heldFish.rotation.y = PI / 2;
  heldFish.rotation.z = -0.35;
  g.add(heldFish);

  // Subtle sunlit golden star sparkle (no ugly thick donut ring!)
  const glint = new THREE.Mesh(
    new THREE.PlaneGeometry(0.65, 0.65),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'precision mediump float; varying vec2 vU; void main(){ float r = length(vU); float star = exp(-r * 4.5) + exp(-abs(vU.x)*14.)*exp(-abs(vU.y)*2.8)*.55 + exp(-abs(vU.y)*14.)*exp(-abs(vU.x)*2.8)*.55; gl_FragColor = vec4(1., .86, .38, clamp(star * .85, 0., 1.)); }'
    })
  );
  glint.position.set(0, -0.10, 0.48);
  g.add(glint);

  g.userData.wings = wings;
  g.userData.heldFish = heldFish;
  g.userData.glint = glint;
  return g;
}

export function buildActorPools(scene) {
  const sedanColors = [0xe8ecee, 0x5c94ab, 0xc74b38, 0xd8c39b, 0x2c4257];
  const suvColors = [0x3d7c8e, 0xede6d6, 0xc95a38, 0x4b6e5e, 0x869ba8];
  const truckColors = [0xc23523, 0x24588a, 0xd47d24];

  // Build prototypes once per color and pool cleanly (zero runtime allocations!)
  const trafficPools = [
    Array.from({ length: 6 }, (_, i) => { const m = buildVehicle(0, sedanColors[i % sedanColors.length]); m.visible = false; scene.add(m); return m; }),
    Array.from({ length: 6 }, (_, i) => { const m = buildVehicle(1, suvColors[i % suvColors.length]); m.visible = false; scene.add(m); return m; }),
    Array.from({ length: 5 }, (_, i) => { const m = buildVehicle(2, truckColors[i % truckColors.length]); m.visible = false; scene.add(m); return m; }),
    Array.from({ length: 6 }, () => { const m = buildRoadBarrier(); m.visible = false; scene.add(m); return m; })
  ];

  const silverG = fishGeometry(false);
  const goldG = fishGeometry(true);
  const silverM = phys({ vertexColors: true, roughness: 0.16, metalness: 0.55, clearcoat: 1, iridescence: 0.65, emissive: '#6ad2f0', emissiveIntensity: 0.25 });
  const goldM = phys({ vertexColors: true, roughness: 0.14, metalness: 0.72, clearcoat: 1, iridescence: 0.75, emissive: '#ffb82e', emissiveIntensity: 0.65 });

  // Soft sunlit specular shimmer star for collectibles (replaces clunky donut rings!)
  const glintMatSilver = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'precision mediump float; varying vec2 vU; void main(){ float r = length(vU); float s = exp(-r * 4.2) * .7 + exp(-abs(vU.x)*15.)*exp(-abs(vU.y)*3.2)*.45 + exp(-abs(vU.y)*15.)*exp(-abs(vU.x)*3.2)*.45; gl_FragColor = vec4(.65, .94, 1., clamp(s * .78, 0., 1.)); }'
  });
  const glintMatGold = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'precision mediump float; varying vec2 vU; void main(){ float r = length(vU); float s = exp(-r * 3.8) * .85 + exp(-abs(vU.x)*13.)*exp(-abs(vU.y)*2.8)*.55 + exp(-abs(vU.y)*13.)*exp(-abs(vU.x)*2.8)*.55; gl_FragColor = vec4(1., .86, .35, clamp(s * .9, 0., 1.)); }'
  });
  const glintGeo = new THREE.PlaneGeometry(0.62, 0.62);

  const fishPool = Array.from({ length: 18 }, () => {
    const grp = new THREE.Group();
    const sm = mesh(silverG, silverM, false); sm.scale.setScalar(2.65);
    const gm = mesh(goldG, goldM, false); gm.scale.setScalar(3.15); gm.visible = false;
    const glint = new THREE.Mesh(glintGeo, glintMatSilver);
    glint.position.set(0, 0.02, 0);
    grp.add(sm, gm, glint);
    grp.visible = false;
    scene.add(grp);
    return { grp, sm, gm, glint };
  });

  const gullPool = Array.from({ length: 5 }, () => {
    const m = buildThiefGullProto(goldG, goldM);
    m.visible = false;
    scene.add(m);
    return m;
  });

  const basis = new THREE.Matrix4();
  const negT = V();
  const segAB = V(), segAP = V();

  // Right-handed automotive basis: +Z = -frame.T (facing rider), +Y = frame.U, +X = +frame.R
  function placeAuto(obj, frame, lat, yOff, zShift = 0, extraYaw = 0, roll = 0, pitch = 0) {
    negT.copy(frame.T).negate();
    const p = frame.p.clone().addScaledVector(frame.R, lat).addScaledVector(negT, zShift);
    p.y += 0.05 - abs(lat) * 0.012 + yOff;
    obj.position.copy(p);
    basis.makeBasis(frame.R, frame.U, negT);
    obj.quaternion.setFromRotationMatrix(basis);
    if (extraYaw) obj.rotateY(extraYaw);
    if (roll) obj.rotateZ(roll);
    if (pitch) obj.rotateX(pitch);
  }

  // Fish local axis is +X forward
  function placeFish(obj, frame, lat, yOff, extraYaw = 0) {
    const p = frame.p.clone().addScaledVector(frame.R, lat);
    p.y += 0.05 - abs(lat) * 0.012 + yOff;
    obj.position.copy(p);
    basis.makeBasis(frame.T, frame.U, frame.R);
    obj.quaternion.setFromRotationMatrix(basis);
    if (extraYaw) obj.rotateY(extraYaw);
  }

  function occludesLine(camPos, rigPos, objPos, rad) {
    if (!camPos || !rigPos) return false;
    if (objPos.distanceTo(camPos) < rad + 1.8) return true;
    segAB.copy(rigPos).sub(camPos);
    const lenSq = segAB.lengthSq();
    if (lenSq < 1e-4) return false;
    segAP.copy(objPos).sub(camPos);
    const t = Math.max(0, Math.min(1, segAP.dot(segAB) / lenSq));
    segAP.copy(camPos).addScaledVector(segAB, t);
    return segAP.distanceTo(objPos) < rad + 0.9;
  }

  return {
    silverG, silverM, goldG, goldM,
    update(game, road, roadFrameFn, tm, camPos, rigPos) {
      for (const pool of trafficPools) for (const m of pool) m.visible = false;
      for (const f of fishPool) f.grp.visible = false;
      for (const g of gullPool) g.visible = false;

      if (game.feedDemo) {
        // Scenic distant coastal cars on opposite lane in Feed (never blocking pelican!)
        const feedD = game.feedD || 0;
        const scenic = [
          { type: 0, dz: 22 + (32 - ((tm * 9.5) % 48)), lat: -1.92 },
          { type: 1, dz: 48 + (24 - ((tm * 10.5 + 18) % 54)), lat: -1.95 }
        ];
        const counts = [0, 0, 0, 0];
        for (const sc of scenic) {
          if (sc.dz < 14 || sc.dz > 86) continue;
          const pool = trafficPools[sc.type];
          const m = pool[counts[sc.type]];
          const th = road.theta(game.roadOrigin + feedD + sc.dz);
          const f = roadFrameFn(th);
          placeAuto(m, f, sc.lat, 0.0, m.userData.zShift || 0);
          if (occludesLine(camPos, rigPos, m.position, 2.8)) continue;
          counts[sc.type]++;
          m.visible = true;
          m.userData.roll?.(tm * 10);
        }
        return;
      }

      const counts = [0, 0, 0, 0];
      const crashObs = game.crashPose?.obstacle || null;
      for (const c of game.traffic) {
        if (c.crash) continue;
        const dz = c.at - game.d;
        if (dz < -16 || dz > 96) continue;
        const pool = trafficPools[c.type];
        if (counts[c.type] >= pool.length) continue;
        const m = pool[counts[c.type]];
        if (c.knocked) {
          const k = c.knocked;
          const th = road.theta(game.roadOrigin + c.at + k.dOff);
          const f = roadFrameFn(th);
          placeAuto(m, f, c.lat + k.latOff, k.y, 0, k.ry, 0, k.rx);
        } else {
          const th = road.theta(game.roadOrigin + c.at);
          const f = roadFrameFn(th);
          placeAuto(m, f, c.lat, 0.0, m.userData.zShift || 0, 0, 0, c.noseDive || 0);
        }
        // Keep the struck vehicle visible in the crash background unless it literally blocks the lens!
        if ((game.hit || game.crashPose) && occludesLine(camPos, rigPos, m.position, c === crashObs ? 0.55 : c.length * 0.52 + 0.85)) continue;
        counts[c.type]++;
        m.visible = true;
        m.userData.roll?.(c.travel);
      }

      let fi = 0, gi = 0;
      for (const item of game.fishList) {
        if (item.eaten) continue;
        const dz = item.at - game.d;
        if (dz < -8 || dz > 86) continue;
        const th = road.theta(game.roadOrigin + item.at);
        const f = roadFrameFn(th);

        if (item.kind === 'gold' && gi < gullPool.length) {
          const gm = gullPool[gi++];
          gm.visible = true;
          const gullY = item.dropped ? item.gullY : item.y + 0.18;
          const gullLat = item.dropped ? item.lat + item.fleeDir * (item.gullY - item.y) * 0.72 : item.lat;
          placeAuto(gm, f, gullLat, gullY, 0, item.dropped ? item.fleeDir * 0.55 : 0, item.dropped ? 0.28 * item.fleeDir : sin(tm * 3 + item.id) * 0.09);
          const fl = sin(tm * (item.dropped ? 19 : 9.2) + item.id * 1.7) * 0.48;
          for (const w of gm.userData.wings) w.wg.rotation.z = fl * w.s;
          gm.userData.heldFish.visible = !item.dropped;
          gm.userData.glint.visible = !item.dropped;
          if (camPos && !item.dropped) gm.userData.glint.lookAt(camPos);
          if (!item.dropped) continue;
        }

        if (fi >= fishPool.length) continue;
        const fp = fishPool[fi++];
        fp.grp.visible = true;
        const isGold = item.kind === 'gold';
        fp.sm.visible = !isGold;
        fp.gm.visible = isGold;
        fp.glint.material = isGold ? glintMatGold : glintMatSilver;
        const bob = sin(tm * 5.2 + item.id) * 0.14;
        placeFish(fp.grp, f, item.lat, item.y + bob, sin(tm * 3 + item.id) * 0.22);
        const activeMesh = isGold ? fp.gm : fp.sm;
        activeMesh.rotation.x = tm * 3.8 + item.id;
        if (camPos) fp.glint.lookAt(camPos);
        fp.glint.scale.setScalar(0.88 + sin(tm * 7 + item.id) * 0.18);
      }
    }
  };
}
