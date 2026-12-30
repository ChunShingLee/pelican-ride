import * as THREE from './graphics.js';
import {
  PI, TAU, sin, cos, min, max, abs, sqrt, atan2, exp,
  V, UP, clamp, lerp, smooth, damp, wrapA, rnd, resetSeed, mesh, phys, U, initNoiseTexture
} from './geom.js';
import {
  ROAD, roadFrame, heightAt, buildSky, skyState, buildSea, buildTerrain, buildRoad, buildPlants, buildVillage, buildLandmarks
} from './island.js';
import { buildBike } from './bike.js';
import { buildPelican, Plume } from './pelican.js';
import { buildActorPools } from './actors.js';
import { arrange, paintHud } from './hud.js';
import { isPointInteractive } from './safe-layout.js';

export function createView(canvas, game) {
  resetSeed(20260);
  initNoiseTexture();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 0.56, 0.1, 3200);
  scene.fog = new THREE.FogExp2('#a9dcf4', 0.00125);

  const sun = new THREE.DirectionalLight('#fff6e2', 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 140 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.024;
  const hemi = new THREE.HemisphereLight('#b6d4f0', '#8c8462', 0.92);
  scene.add(sun, sun.target, hemi);

  const streetL = [0, 1].map(() => {
    const l = new THREE.PointLight('#ffc27a', 0, 18, 1.5);
    scene.add(l);
    return l;
  });

  // Build full 3D coastal island world + independent bike & pelican rigid-body groups for crash physics!
  const rig = new THREE.Group();
  const bikeG = new THREE.Group();
  const pelG = new THREE.Group();
  scene.add(rig, bikeG, pelG);

  const bike = buildBike('sans-serif');
  bikeG.add(bike.root);
  const pel = buildPelican(bike);
  pelG.add(pel.bird, pel.legRoot);

  buildTerrain(scene);
  buildRoad(scene);
  const sky = buildSky(scene);
  buildSea(scene);
  const grass = buildPlants(scene);
  const village = buildVillage(scene, 'sans-serif');
  const marks = buildLandmarks(scene, 'sans-serif');
  const actors = buildActorPools(scene);

  // Fish inside rattan basket + Feed tossed fish + fluttering down feathers!
  const basketFish = [];
  for (let i = 0; i < 7; i++) {
    const f = mesh(actors.silverG, actors.silverM, false);
    f.scale.setScalar(rnd(0.95, 1.18));
    f.position.set(bike.basket.x + rnd(-0.05, 0.06), bike.basket.y + (i < 4 ? 0.115 : 0.155), rnd(-0.10, 0.10));
    f.rotation.set(rnd(-0.7, 0.7), rnd(TAU), i < 4 ? rnd(-0.35, 0.35) : -rnd(0.75, 1.2));
    bike.inner.add(f);
    basketFish.push(f);
  }
  const feedFlyFish = mesh(actors.silverG, actors.silverM, false);
  feedFlyFish.visible = false;
  feedFlyFish.scale.setScalar(1.65);
  pelG.add(feedFlyFish);

  // Dedicated spilled basket fish pool in world space (exact curved road grounding, zero reparenting!)
  const spillFish = Array.from({ length: 5 }, () => {
    const f = mesh(actors.silverG, actors.silverM, false);
    f.scale.setScalar(1.18);
    f.visible = false;
    scene.add(f);
    return f;
  });

  const downG = (() => {
    const p = new Plume(false), w = new THREE.Color('#fff');
    p.feather(V(-0.05, 0, 0), V(1, 0, 0), V(0, 1, 0), 0.11, 0.04, { lift: 0.1, curl: 0.7, c0: new THREE.Color('#cfd4de'), c1: w, rows: 2 });
    return p.geometry();
  })();
  const down = new THREE.InstancedMesh(downG, phys({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }), 36);
  down.frustumCulled = false;
  scene.add(down);
  const motes = Array.from({ length: 36 }, () => ({ p: V(0, -50, 0), v: V(), r: V(), life: 0 }));

  function shedFeathers(n, forwardDir, speed) {
    const c = pel.bird.localToWorld(V(-0.1, 1.0, 0));
    for (const m of motes) {
      if (n <= 0) break;
      if (m.life > 0) continue;
      n--;
      m.life = rnd(2.0, 4.2);
      m.p.copy(c).add(V(rnd(-0.4, 0.4), rnd(-0.15, 0.35), rnd(-0.4, 0.4)));
      m.v.set(rnd(-1.4, 1.4), rnd(0.5, 2.2), rnd(-1.4, 1.4)).addScaledVector(forwardDir, speed * 0.45);
      m.r.set(rnd(TAU), rnd(TAU), rnd(TAU));
    }
  }

  // Bake sky environment ONCE and dispose generator immediately (zero runtime PMREM stall!)
  let envRT = null;
  let lastAppliedHour = -99;
  let sunDir = V(0.5, 0.6, 0.5).normalize();
  let lampsOn = 0;
  let nightVal = 0;

  function applyHour(h, bakeEnv = false) {
    if (!bakeEnv && abs(h - lastAppliedHour) < 0.04) return;
    lastAppliedHour = h;
    const k = skyState(h);
    nightVal = k.night;
    U.uSunDir.value.copy(k.dir);
    U.uZenith.value.copy(k.zen);
    U.uHorizon.value.copy(k.hor);
    U.uGlow.value.copy(k.glow);
    U.uCloudLit.value.copy(k.lit);
    U.uCloudDark.value.copy(k.dark);
    U.uDeep.value.copy(k.deep);
    U.uShallow.value.copy(k.shal);
    U.uNight.value = k.night;
    U.uGround.value.copy(k.deep).lerp(k.hor, 0.35);
    U.uSunCol.value.copy(k.sun).multiplyScalar(k.i * (k.dir.y > -0.05 ? 1 : 0));
    sun.color.copy(k.sun);
    sunDir = k.dir.y > -0.02 ? k.dir.clone() : k.dir.clone().negate();
    sunDir.y = max(sunDir.y, 0.14);
    sunDir.normalize();
    sun.intensity = k.i * smooth(0, 0.05, abs(k.dir.y + 0.02));
    hemi.color.copy(k.hemi);
    hemi.groundColor.copy(k.g);
    hemi.intensity = k.hi;
    scene.fog.color.copy(k.hor);
    renderer.toneMappingExposure = k.ex;
    lampsOn = smooth(0.25, 0.8, k.dusk);
    bike.night(lampsOn);
    village.glass.emissiveIntensity = lampsOn * 2.6;
    if (bakeEnv) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      envRT = pmrem.fromScene(sky.envScene, 0, 0.1, 4000);
      scene.environment = envRT.texture;
      pmrem.dispose();
    }
  }
  applyHour(game.hour, true);

  // Offscreen 2D HUD Canvas + Ortho Overlay Scene
  const hudCanvas = document.createElement('canvas');
  const hudCtx = hudCanvas.getContext('2d');
  let hudTex = new THREE.CanvasTexture(hudCanvas);
  hudTex.colorSpace = THREE.SRGBColorSpace;
  hudTex.generateMipmaps = false;
  hudTex.minFilter = THREE.LinearFilter;
  const hudMat = new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, depthTest: false, depthWrite: false });
  const hudScene = new THREE.Scene();
  const hudCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
  hudCam.position.z = 1;
  hudScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), hudMat));

  let l = null;
  let font = 'sans-serif';
  let layoutRev = 0;
  let lastHudKey = '';
  let lost = false;
  let ratio = 1;
  let limit = 1.5;
  let slowFrames = 0;
  let slowSpan = 0;
  let prevLayoutArgs = null;
  let lastEatReq = 0;
  let lastBellReq = 0;
  let lastShedReq = 0;

  function resizeHud(w, h, dpr) {
    const W = max(2, Math.round(w * dpr));
    const H = max(2, Math.round(h * dpr));
    if (hudCanvas.width !== W || hudCanvas.height !== H) {
      hudTex.dispose();
      hudCanvas.width = W;
      hudCanvas.height = H;
      hudTex = new THREE.CanvasTexture(hudCanvas);
      hudTex.colorSpace = THREE.SRGBColorSpace;
      hudTex.generateMipmaps = false;
      hudTex.minFilter = THREE.LinearFilter;
      hudMat.map = hudTex;
      hudMat.needsUpdate = true;
    }
    hudCtx.setTransform(W / w, 0, 0, H / h, 0, 0);
  }

  function layout(snapshot, sceneName) {
    const w = max(1, window.innerWidth);
    const h = max(1, window.innerHeight);
    prevLayoutArgs = { snapshot, sceneName };
    ratio = min(window.devicePixelRatio || 1, limit);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    l = arrange(w, h, snapshot, sceneName);
    resizeHud(w, h, ratio);
    layoutRev++;
    lastHudKey = '';
  }

  // Smooth camera + 2nd-order physical trauma shake & suspension spring state
  const camState = {
    yaw: 0, initialized: false, wasFeed: null, wasCrash: false,
    pos: V(), look: V(), fov: 44,
    trauma: 0, shakeDir: 1, landDip: 0, landDipV: 0
  };
  const basisM = new THREE.Matrix4();
  const mm = new THREE.Matrix4(), mq = new THREE.Quaternion(), me = new THREE.Euler();
  const lx = V(), ly = V(), tossV = V(), pelW = V(), bikeW = V();

  function updateWorld(dt) {
    U.uTime.value += dt;
    const crash = !game.feedDemo ? game.crashPose : null;
    const activeD = game.feedDemo ? game.feedD : (crash ? crash.d0 : game.d);
    const th = ROAD.theta(game.roadOrigin + activeD);
    const fr = roadFrame(th);

    // Sync event counters + physical camera trauma / suspension impulse from race simulation
    if (game.eatRequest !== lastEatReq) { lastEatReq = game.eatRequest; pel.eat(); }
    if (game.bellRequest !== lastBellReq) { lastBellReq = game.bellRequest; bike.ringBell(); }
    if (game.shedRequest !== lastShedReq) {
      const count = game.shedRequest - lastShedReq;
      lastShedReq = game.shedRequest;
      shedFeathers(count, fr.T, game.v);
    }
    if (game.shakePulse > 0) {
      camState.trauma = min(1.0, max(camState.trauma, game.shakePulse));
      if (game.shakeDir) camState.shakeDir = game.shakeDir;
      game.shakePulse = 0;
    }
    if (game.landImpact > 0) {
      camState.landDipV -= game.landImpact * 2.4;
      game.landImpact = 0;
    }
    // Exponential trauma decay + 2nd-order damped suspension spring
    camState.trauma = max(0, camState.trauma - dt * 1.45);
    camState.landDipV += (-camState.landDip * 145 - camState.landDipV * 16) * dt;
    camState.landDip = clamp(camState.landDip + camState.landDipV * dt, -0.22, 0.12);

    // Exact road-surface world-space placement helper (eliminates curved-hill sinking or floating!)
    const placeOnRoad = (obj, dVal, latVal, yVal, rx, ry, rz) => {
      const f = roadFrame(ROAD.theta(game.roadOrigin + dVal));
      const pos = f.p.clone().addScaledVector(f.R, latVal);
      pos.y += 0.05 - abs(latVal) * 0.012 + yVal;
      obj.position.copy(pos);
      basisM.makeBasis(f.T, f.U, f.R);
      obj.quaternion.setFromRotationMatrix(basisM);
      if (ry) obj.rotateY(ry);
      if (rx) obj.rotateX(rx);
      if (rz) obj.rotateZ(rz);
      return pos;
    };

    // Place rig reference anchor on coastal rainbow road
    const activeLat = game.feedDemo ? game.feedLat : (crash ? crash.lat0 : game.lat);
    const p = fr.p.clone().addScaledVector(fr.R, activeLat);
    p.y += 0.05 - abs(activeLat) * 0.012 + (game.feedDemo || crash ? 0 : game.y);
    rig.position.copy(p);
    basisM.makeBasis(fr.T, fr.U, fr.R);
    rig.quaternion.setFromRotationMatrix(basisM);

    if (crash) {
      // Independent world-space multi-body crash poses sampled directly onto curved island road height!
      const w = 1 - crash.remount;
      const b = crash.bike, pl = crash.pel;
      const bRoll = b.roll * w;
      const bPitch = b.pitch * w;
      const bYaw = b.yaw * w;
      const safeTargetLat = clamp(crash.lat0 + pl.latOff * 0.5, -2.84, 2.84);
      const bD = crash.d0 + b.dOff * w;
      const bLat = lerp(safeTargetLat, crash.lat0 + b.latOff, w);
      // Exact analytical ground clearance for fallen 28-inch bicycle (tires + handlebars + pedals flush ON TOP of tarmac!)
      const bikeGroundClear = abs(sin(bRoll)) * 0.245 + abs(sin(bPitch)) * 0.80 + (w > 0.05 ? 0.03 : 0);
      placeOnRoad(bikeG, bD, bLat, b.y * w + bikeGroundClear, bRoll, bYaw, bPitch);

      const pD = crash.d0 + pl.dOff * w;
      const pLat = lerp(safeTargetLat, crash.lat0 + pl.latOff, w);
      const pelDetach = pl.detach * w;
      // Pelican feathered belly rests solidly on the asphalt (+0.07m) when seated!
      placeOnRoad(pelG, pD, pLat, pl.y * w - 0.68 * pelDetach, pl.roll * w, pl.yaw * w, pl.pitch * w);

      // Spill 5 rattan-basket silver fish directly onto exact curved asphalt elevation!
      for (let i = 0; i < 5; i++) {
        const fs = crash.fishSpill[i];
        const showSpill = w > 0.12;
        if (basketFish[i]) basketFish[i].visible = !showSpill;
        spillFish[i].visible = showSpill;
        if (showSpill) {
          const flop = fs.y <= 0.06 && sin(fs.flopPhase) > 0.72 ? (sin(fs.flopPhase) - 0.72) * 0.22 : 0;
          const fD = crash.d0 + fs.dOff * w;
          const fLat = clamp(crash.lat0 + fs.latOff * w, -3.1, 3.1);
          placeOnRoad(spillFish[i], fD, fLat, fs.y + flop + 0.02, fs.rx, fs.ry, fs.rz + flop * 4);
        }
      }
    } else {
      const yawRide = -atan2(game.latV, max(game.v, 2.2));
      const leanX = game.lean + game.balance + (game.draft || 0) * 0.08 + sin(U.uTime.value * 2.1) * 0.05 * game.fly;
      const pitchZ = game.y > 0 ? clamp(game.vy * 0.04, -0.1, 0.16) + 0.05 * game.fly : 0;
      const rideY = game.feedDemo ? 0 : game.y;
      placeOnRoad(bikeG, activeD, activeLat, rideY, leanX, yawRide, pitchZ);
      placeOnRoad(pelG, activeD, activeLat, rideY, leanX, yawRide, pitchZ);
      for (let i = 0; i < 5; i++) {
        if (basketFish[i]) basketFish[i].visible = true;
        spillFish[i].visible = false;
      }
    }

    bike.update(dt, game);
    bikeG.updateMatrixWorld(true);
    pelG.updateMatrixWorld(true);

    // Feed tossed fish parabola animation
    if (game.feedFishActive) {
      feedFlyFish.visible = true;
      const k = clamp(game.feedFishT, 0, 1);
      const a = V(3.4, -0.5, -2.6);
      const b = pelG.worldToLocal(pel.mouth.getWorldPosition(V()));
      const fp = a.clone().lerp(b, k);
      fp.y += 4 * 1.15 * k * (1 - k);
      const vel = tossV.copy(fp).sub(feedFlyFish.position).normalize();
      feedFlyFish.position.copy(fp);
      if (k > 0.02) feedFlyFish.quaternion.setFromUnitVectors(V(1, 0, 0), vel);
      feedFlyFish.rotateX(k * 9);
      game.fish = { x: fp.x - 0.3, y: fp.y - 1.71, z: fp.z };
      game.fishT = k;
    } else {
      feedFlyFish.visible = false;
    }

    pel.update(dt, game);

    // Dynamic Time-of-Day & Shadow Camera snapping
    applyHour(game.hour, false);
    lx.crossVectors(UP, sunDir).normalize();
    ly.crossVectors(sunDir, lx);
    const tx = 40 / 1024;
    const sa = Math.round(rig.position.dot(lx) / tx) * tx;
    const sb = Math.round(rig.position.dot(ly) / tx) * tx;
    const sd = rig.position.dot(sunDir);
    sun.target.position.set(0, 0, 0).addScaledVector(lx, sa).addScaledVector(ly, sb).addScaledVector(sunDir, sd);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 68);

    // Landmarks, boats, street lights, down feathers
    const tm = U.uTime.value;
    marks.update(dt, tm, rig.position.clone().addScaledVector(fr.R, -16).addScaledVector(fr.T, 6), lampsOn);
    for (const b of village.boats) {
      const a = tm * 0.9 + b.p.x;
      b.m.position.set(b.p.x + (b.drift ? sin(tm * 0.02 + b.r) * 30 : 0), sin(a) * 0.09 - (b.drift ? 0.1 : 0), b.p.z);
      b.m.rotation.set(sin(a * 0.83) * 0.05, b.r, sin(a * 0.61) * 0.03);
    }
    motes.forEach((m, i) => {
      if (m.life > 0) {
        m.life -= dt;
        m.v.multiplyScalar(exp(-1.5 * dt));
        m.v.y -= 1.2 * dt;
        m.v.x += sin(tm * 3 + i) * dt;
        m.p.addScaledVector(m.v, dt);
        const gy = heightAt(m.p.x, m.p.z) + 0.06;
        if (m.p.y < gy) m.p.y = gy;
        m.r.x += dt * 1.9; m.r.y += dt * 2.5;
      }
      const sc = clamp(m.life * 2, 0, 1);
      down.setMatrixAt(i, mm.compose(m.p, mq.setFromEuler(me.set(m.r.x, m.r.y, m.r.z)), V(sc, sc, sc)));
    });
    down.instanceMatrix.needsUpdate = true;

    if (lampsOn > 0.02) {
      const near = marks.lamps.map(lp => [lp.distanceToSquared(rig.position), lp]).sort((a, b) => a[0] - b[0]);
      streetL.forEach((lt, i) => {
        if (!near[i]) return;
        lt.position.copy(near[i][1]); lt.position.y -= 0.2;
        lt.intensity = lampsOn * 58 * (1 - smooth(18, 28, sqrt(near[i][0])));
      });
    } else {
      streetL.forEach(lt => lt.intensity = 0);
    }

    // Camera choreography: Feed Hero Seaside Angle | Detail Low Dynamic Chase | Impact Comedy Close-Up
    const headYaw = atan2(-fr.T.z, fr.T.x);
    if (!camState.initialized) {
      camState.yaw = headYaw;
      camState.initialized = true;
    } else {
      camState.yaw += wrapA(headYaw - camState.yaw) * (1 - exp(-6.5 * dt));
    }

    let targetPos, targetLook, targetFov;
    const isFeed = !l || !l.full;
    const isCrash = Boolean(crash);
    if (isFeed) {
      // Iconic glamorous front-3/4 seaside shot: entire pelican + orange beak + rattan fish basket framed cleanly inside safe area!
      const q = new THREE.Quaternion().setFromAxisAngle(UP, camState.yaw);
      const az = 0.62 + sin(tm * 0.28) * 0.07;
      const el = 0.14;
      const dist = 5.75;
      targetLook = V(0.42, 0.94, 0).applyQuaternion(q).add(rig.position);
      targetPos = V(sin(az) * cos(el), sin(el), cos(az) * cos(el)).multiplyScalar(dist).applyQuaternion(q).add(targetLook);
      targetFov = 41;
    } else if (isCrash) {
      // Wide grounded crash cinematography: full fallen 28-inch bicycle + scattered fish + sitting dazed pelican + braked vehicle!
      pelG.getWorldPosition(pelW);
      bikeG.getWorldPosition(bikeW);
      const midPt = pelW.clone().lerp(bikeW, 0.45);
      const endedShift = game.mode === 'lost' ? -0.30 : 0;
      targetLook = midPt.clone();
      targetLook.y = max(fr.p.y + 0.55, midPt.y + 0.52) + endedShift;
      const openSide = crash.dir;
      const slide = smooth(0, 1.0, crash.age);
      // Generous wide back-3/4 framing keeps full pelican beak, fallen bike wheels & braked car cleanly inside frame!
      const camBack = -4.85 - slide * 0.55;
      const camSide = openSide * (1.25 + slide * 0.35);
      targetPos = midPt.clone()
        .addScaledVector(fr.T, camBack)
        .addScaledVector(fr.R, camSide);
      targetPos.y = max(fr.p.y + 1.85 + slide * 0.25, heightAt(targetPos.x, targetPos.z) + 0.95);
      targetFov = 50;
    } else {
      // Thrilling low intimate chase camera behind the pelican (with suspension dip & wake feedback!)
      const flyLift = smooth(0, 2.8, game.y);
      const backDist = 4.15 + flyLift * 0.85;
      const camH = 2.02 + game.y * 0.62 + flyLift * 0.35 + camState.landDip;
      const camLat = lerp(game.lat, 0, 0.28);
      const lookFrame = roadFrame(ROAD.theta(game.roadOrigin + activeD + 13.5));
      targetPos = fr.p.clone()
        .addScaledVector(fr.T, -backDist)
        .addScaledVector(fr.R, camLat);
      targetPos.y = max(fr.p.y + camH, heightAt(targetPos.x, targetPos.z) + 0.9);
      targetLook = lookFrame.p.clone()
        .addScaledVector(lookFrame.R, game.lat * 0.52);
      targetLook.y += 1.05 + game.y * 0.38 + camState.landDip * 0.5;
      targetFov = 54 + game.sprint * 5 + flyLift * 6;
    }

    // Snap cleanly on initial frame, scene switch, or crash entry
    if (camState.pos.lengthSq() < 0.001 || isFeed !== camState.wasFeed || (isCrash && !camState.wasCrash)) {
      camState.pos.copy(targetPos);
      camState.look.copy(targetLook);
      camState.fov = targetFov;
      camState.wasFeed = isFeed;
      camState.wasCrash = isCrash;
    } else {
      camState.wasCrash = isCrash;
      const k = isCrash ? 7.5 : 9.5;
      camState.pos.lerp(targetPos, 1 - exp(-k * dt));
      camState.look.lerp(targetLook, 1 - exp(-10.5 * dt));
      camState.fov = damp(camState.fov, targetFov, 7, dt);
    }

    // NaN safety guard
    if (!Number.isFinite(camState.pos.x) || !Number.isFinite(camState.look.x)) {
      camState.pos.copy(targetPos);
      camState.look.copy(targetLook);
    }

    // Apply physical trauma jolt + aerodynamic passing-truck wake buffeting (zero drift!)
    const tr = camState.trauma * camState.trauma;
    const wake = isFeed || isCrash ? 0 : (game.wake || 0);
    const roadHum = !isFeed && !isCrash && game.y < 0.05 && game.v > 10 ? (game.v - 10) * 0.0016 : 0;
    const shakeX = (sin(tm * 47) * 0.14 + sin(tm * 29 + 1.3) * 0.09) * tr * camState.shakeDir + sin(tm * 34) * wake * 0.035;
    const shakeY = (cos(tm * 53) * 0.11 + sin(tm * 37) * 0.07) * tr + sin(tm * 42) * roadHum;
    camera.position.copy(camState.pos).addScaledVector(fr.R, shakeX);
    camera.position.y += shakeY;
    camera.lookAt(camState.look);
    const rollKick = (sin(tm * 24) * 0.075 * tr * camState.shakeDir) + (sin(tm * 22) * 0.022 * wake);
    if (abs(rollKick) > 1e-4) camera.rotateZ(rollKick);

    if (abs(camera.fov - camState.fov) > 0.05) {
      camera.fov = camState.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    U.uSunView.value.copy(U.uSunDir.value).transformDirection(camera.matrixWorldInverse);
    actors.update(game, ROAD, roadFrame, U.uTime.value, camera.position, isCrash ? targetLook : rig.position);
  }

  function render(dt, label, loadMsg = '') {
    if (!l || lost) return false;
    updateWorld(dt);

    // Gentle adaptive DPR guard only if sustained < 28fps during active run
    if (l.full && game.mode === 'run' && ratio > 1 && game.elapsed > 1.5 && dt > 0 && dt < 0.25) {
      slowFrames++;
      slowSpan += dt * 1000;
      if (slowSpan >= 1800) {
        if ((slowFrames * 1000) / slowSpan < 28) {
          limit = max(1, ratio - 0.25);
          if (prevLayoutArgs) layout(prevLayoutArgs.snapshot, prevLayoutArgs.sceneName);
        }
        slowFrames = 0; slowSpan = 0;
      }
    } else {
      slowFrames = 0; slowSpan = 0;
    }

    // Dirty-key HUD redraw (never skips safeArea layoutRev!)
    const radarBucket = l.full && game.mode === 'run' && !game.hit ? Math.floor(game.elapsed * 20) : 0;
    const guideBucket = l.full && game.guide > 0 ? Math.floor(game.elapsed * 20) : 0;
    const feedPopBucket = !l.full && game.feedPopup > 0 ? Math.ceil(game.feedPopup * 12) : 0;
    const key = [
      layoutRev, l.full ? 1 : 0, label, loadMsg, game.mode, game.hp, game.score, Math.floor(game.d),
      game.ate, Math.round(game.fuel), game.level, game.place, Math.floor(game.hour * 12),
      game.bonus > 0 ? game.bonusText : '', game.best, game.feedFishCount, feedPopBucket,
      radarBucket, guideBucket, game.airMode, Math.round(game.crosswind * 5), font
    ].join('|');

    if (key !== lastHudKey) {
      lastHudKey = key;
      paintHud(hudCtx, l, font, game, label, loadMsg);
      hudTex.needsUpdate = true;
    }

    renderer.setViewport(0, 0, l.w, l.h);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(hudScene, hudCam);
    return true;
  }

  function hit(uv) {
    if (!l || !uv) return false;
    const x = uv.x * l.w;
    const y = uv.y * l.h;
    const b = l.cta;
    if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) {
      if (!l.full || game.mode === 'lost') return 'button';
    }
    if (!isPointInteractive({ x, y }, l.regions)) return false;
    return 'play';
  }

  function setFont(f) {
    font = f;
    lastHudKey = '';
    bike.refreshFont(f);
    village.refreshFont(f);
    marks.refreshFont(f);
  }

  function onLoss(e) { e.preventDefault?.(); lost = true; }
  function onRestore() { lost = false; lastHudKey = ''; }
  canvas.addEventListener('webglcontextlost', onLoss);
  canvas.addEventListener('webglcontextrestored', onRestore);

  function dispose() {
    canvas.removeEventListener('webglcontextlost', onLoss);
    canvas.removeEventListener('webglcontextrestored', onRestore);
    envRT?.dispose();
    hudTex?.dispose();
    scene.traverse(n => {
      n.geometry?.dispose?.();
      if (Array.isArray(n.material)) n.material.forEach(m => { m.map?.dispose?.(); m.dispose?.(); });
      else if (n.material) { n.material.map?.dispose?.(); n.material.dispose?.(); }
      if (n.isInstancedMesh) n.dispose?.();
    });
    hudScene.traverse(n => {
      n.geometry?.dispose?.();
      n.material?.dispose?.();
    });
    renderer.dispose();
  }

  return { layout, render, hit, setFont, dispose, getLayout: () => l };
}
