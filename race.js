import { ROAD, roadFrame, placeAt, inBay, hump, PORT, ROAD_HALF } from './island.js';
import { clamp, lerp, smooth, damp, sin, cos, abs, max, min, exp, sign } from './geom.js';
import { BIKE } from './bike.js';

export const STAGE = 200;
export const IMPACT_TIME = 1.55;
export const RADIUS = 0.25;
export const LIMIT = 2.84;
export const LANES = [-2.22, 0.0, 2.22];
// [width, length, height] matched to sculpted 0.74/0.68-scale automotive models on 6.6m coastal road!
export const SIZES = [
  [1.36, 3.52, 1.12], // 0: 环岛海岸轿车
  [1.41, 3.56, 1.36], // 1: 海岸越野 SUV（带冲浪板）
  [1.62, 5.65, 2.65], // 2: 海鲜冷链重卡
  [1.15, 0.45, 0.44]  // 3: 工业反光路障警示墩
];

export const speedAt = d => 8.2 + 7.4 * (1 - exp(-d / 520));

export function createRace(sound, onRecord, random = Math.random) {
  const s = {
    best: 0,
    bestDist: 0,
    clock: 0,
    roadOrigin: ROAD.dist(1.93), // Starts approaching 椰子湾 -> 跨海桥 -> 石头渔村
    feedDemo: true,
    feedD: 0,
    feedLat: 0.85,
    feedFishCount: 0,
    feedPopup: 0,
    feedPopupText: ''
  };

  let nextId = 1;
  const queues = LANES.map(() => []);
  let nextFishAt = 24;
  let nextBarrierAt = 48;
  let lastPassSound = -1;
  let lastWhooshSound = -1;

  function spawnVehicle(laneIdx, type, at, cruise) {
    const [width, length, height] = SIZES[type];
    const jitter = type === 2 ? (random() - 0.5) * 0.10 : (random() - 0.5) * 0.24;
    const lat = clamp(LANES[laneIdx] + jitter, -LIMIT + width * 0.42, LIMIT - width * 0.42);
    const c = {
      id: nextId++, lane: laneIdx, type, at, lat, homeLat: lat,
      width, length, height, cruise, speed: cruise, travel: 0,
      following: 1.25 + random() * 0.4, paid: false, crash: false,
      near: false, close: false, vault: false, failed: false, pair: null
    };
    queues[laneIdx].push(c);
    s.traffic.push(c);
    return c;
  }

  // Guarantee zero impassable walls across all 3 lanes in the next 92 meters
  function isCrowded(car) {
    const closing = car.speed + s.speed;
    for (let depth = 0; depth <= 90; depth += 8) {
      const t = (car.at - s.d - depth) / max(1, closing);
      if (t < 0) break;
      let busy = 0;
      for (const other of s.traffic) {
        if (other.type === 3 || other.lane === car.lane || other.crash) continue;
        const delta = (other.at - car.at) + (car.speed - other.speed) * t;
        if (delta < car.length + 5.5 && delta > -other.length - 5.5) busy++;
      }
      if (busy >= 2) return true;
    }
    return false;
  }

  function fillTraffic() {
    const mix = 1 - exp(-s.d / 480);
    for (let li = 0; li < LANES.length; li++) {
      const q = queues[li];
      while (q.length === 0 || q[q.length - 1].at < s.d + 108) {
        const lead = q.length ? q[q.length - 1] : null;
        const r = random();
        const type = r < (0.16 + 0.14 * mix) ? 2 : r < 0.52 ? 1 : 0;
        const cruise = type === 2 ? (7.8 + random() * 2.2 + 2.5 * mix)
          : type === 1 ? (8.8 + random() * 2.5 + 3.0 * mix)
            : (7.2 + random() * 2.4 + 2.8 * mix);
        const sec = 2.45 - 0.92 * mix + random() * (2.05 - 0.85 * mix);
        const gap = max(24, sec * cruise + 8);
        const at = lead ? lead.at + lead.length + gap : s.d + 36 + li * 16;
        const c = spawnVehicle(li, type, at, cruise);
        for (let tries = 0; tries < 8; tries++) {
          if (lead) {
            const headroom = c.at - lead.at - lead.length;
            c.speed = min(cruise, lead.speed + max(0, headroom - 5 - lead.speed * c.following) / 4.2);
          }
          if (!isCrowded(c)) break;
          c.at += 10 + random() * 8;
        }
      }
    }

    // Spawn industrial reflective roadwork barriers cleanly in open gaps (never overlapping vehicles or sealing 3 lanes!)
    while (nextBarrierAt < s.d + 104) {
      const startLane = Math.floor(random() * LANES.length);
      let chosenLane = -1;
      for (let k = 0; k < LANES.length; k++) {
        const li = (startLane + k) % LANES.length;
        const blocked = s.traffic.some(o =>
          !o.crash && o.lane === li && o.at < nextBarrierAt + 18 && o.at + o.length > nextBarrierAt - 10
        );
        if (!blocked) { chosenLane = li; break; }
      }
      if (chosenLane >= 0) {
        const lat = LANES[chosenLane] + (random() - 0.5) * 0.35;
        const [width, length, height] = SIZES[3];
        s.traffic.push({
          id: nextId++, lane: chosenLane, type: 3, at: nextBarrierAt, lat, homeLat: lat,
          width, length, height, cruise: 0, speed: 0, travel: 0,
          paid: false, crash: false, near: false, close: false, vault: false, failed: false, pair: null
        });
      }
      nextBarrierAt += 54 - 14 * mix + random() * 26;
    }

    // Spawn delicious Silver Fish & Thief Seagull Golden Fish!
    while (nextFishAt < s.d + 98) {
      const th = ROAD.theta(s.roadOrigin + nextFishAt);
      const inVillage = hump(th, PORT, 0.55) > 0.25;
      const onBridge = inBay(th) > 0.3;
      const roll = random();
      const laneLat = LANES[Math.floor(random() * LANES.length)] + (random() - 0.5) * 0.5;

      if (roll < 0.27) {
        // Swooping Thief Seagull carrying a high Golden Fish (ring bell to drop OR fly to snatch!)
        s.fishList.push({
          id: nextId++, kind: 'gold', at: nextFishAt, lat: laneLat,
          y: 2.85, baseY: 2.85, vy: 0, dropped: false, gullY: 2.95, fleeDir: laneLat > 0 ? -1 : 1,
          eaten: false
        });
        nextFishAt += 34 + random() * 16;
      } else if (roll < 0.52 || onBridge) {
        // High-altitude ribbon of 3 silver fish rewarding Wing-Flight!
        const arcLat = clamp(laneLat, -2.1, 2.1);
        for (let k = 0; k < 3; k++) {
          s.fishList.push({
            id: nextId++, kind: 'silver', at: nextFishAt + k * 4.5, lat: arcLat,
            y: 2.55 + (k === 1 ? 0.35 : 0), baseY: 2.55, vy: 0, dropped: false, eaten: false
          });
        }
        nextFishAt += 26 + random() * 12;
      } else {
        // Road-level leaping coastal silver fish (extra generous in Stone Fishing Village!)
        const count = inVillage ? 2 : 1;
        for (let k = 0; k < count; k++) {
          s.fishList.push({
            id: nextId++, kind: 'silver', at: nextFishAt + k * 5.2,
            lat: clamp(laneLat + k * (random() - 0.5) * 0.6, -2.2, 2.2),
            y: 1.15, baseY: 1.15, vy: 0, dropped: false, eaten: false
          });
        }
        nextFishAt += (inVillage ? 15 : 20) + random() * 10;
      }
    }
  }

  function reset() {
    for (const q of queues) q.length = 0;
    nextId = 1;
    lastPassSound = -1;
    lastWhooshSound = -1;
    Object.assign(s, {
      mode: 'ready',
      d: 0,
      lat: 0.0,
      latT: 0.0,
      latV: 0,
      v: speedAt(0),
      speed: speedAt(0),
      boost: 0,
      steerAngle: 0,
      lean: 0,
      balance: 0,
      crank: 0.6,
      crankV: 0,
      wheel: 0,
      wheelV: 0,
      coast: false,
      y: 0,
      vy: 0,
      accY: 0,
      fly: 0,
      airMode: 'none', // 'none' | 'hop' | 'wing'
      airTimer: 0,
      flap: 0,
      flapY: 0,
      ph: 0,
      bump: 0,
      effort: 0.6,
      sprint: 0,
      pant: 0,
      wind: 0,
      crosswind: 0,
      draft: 0,
      wake: 0,
      hitAnim: 0,
      shock: 0,
      invuln: 0,
      pedalTilt: [0, 0],
      pov: false,
      // Gameplay states
      hp: 3,
      score: 0,
      ate: 0,
      fuel: 56, // Starts > half so player can test wing-flight immediately!
      level: 1,
      lap: 1,
      hour: 16.35, // Golden seaside afternoon
      place: '椰子湾',
      elapsed: 0,
      guide: 0,
      bonus: 0,
      bonusText: '',
      bonusGold: false,
      finish: 0,
      record: false,
      bellCd: 0,
      bellFlash: 0,
      hit: null,
      crashPose: null,
      shakePulse: 0,
      shakeDir: 0,
      landImpact: 0,
      traffic: [],
      fishList: [],
      // Pelican visual helpers
      fish: null,
      fishT: 0,
      feedFishActive: false,
      feedFishT: 0,
      shedRequest: 0,
      eatRequest: 0,
      bellRequest: 0,
      threads: 0
    });

    // Opening scenic oncoming traffic (clear center runway for ~3.0s, all 3 sculpted vehicle classes visible immediately!)
    spawnVehicle(2, 1, 26, 7.6);
    spawnVehicle(0, 0, 35, 7.2);
    spawnVehicle(1, 2, 52, 7.8);
    nextBarrierAt = 46;
    nextFishAt = 24;
    // Opening silver fish right ahead for immediate dopamine!
    s.fishList.push({ id: nextId++, kind: 'silver', at: 16, lat: 0.0, y: 1.15, baseY: 1.15, vy: 0, dropped: false, eaten: false });
    s.fishList.push({ id: nextId++, kind: 'gold', at: 36, lat: -1.35, y: 2.85, baseY: 2.85, vy: 0, dropped: false, gullY: 2.95, fleeDir: 1, eaten: false });
    fillTraffic();
  }

  function start() {
    reset();
    s.mode = 'run';
    s.guide = 2.6;
    s.feedDemo = false;
    sound('go');
    sound('bgm');
  }

  function pushBonus(points, text, isGold = false, soundName = null) {
    s.score += points;
    if (s.bonus < 0.35 || isGold || points >= 30) {
      s.bonusText = text;
      s.bonusGold = isGold;
      s.bonus = 0.95;
    }
    if (soundName) {
      sound(soundName);
    } else if (isGold) {
      sound('thread');
    } else if (s.elapsed - lastPassSound > 0.32) {
      lastPassSound = s.elapsed;
      sound('pass');
    }
  }

  // Feed 1-tap instant fish-toss + bell delight!
  function feedTapAction() {
    s.bellRequest++;
    s.boost = 2.2;
    s.feedFishActive = true;
    s.feedFishT = 0;
    s.feedFishCount++;
    s.feedPopup = 1.65;
    s.feedPopupText = `叮铃铃 · 投喂第 ${s.feedFishCount} 条鱼`;
    sound('bell');
  }

  function steer(deltaLat) {
    if (s.mode !== 'run' || !s.hp || !Number.isFinite(deltaLat) || !deltaLat) return false;
    if (s.hit) {
      if (s.hit.age > IMPACT_TIME - 0.35) s.hit.pending = clamp(s.hit.pending + deltaLat, -LIMIT * 2, LIMIT * 2);
      return false;
    }
    s.latT = clamp(s.latT + deltaLat, -LIMIT, LIMIT);
    s.guide = min(s.guide, 0.25);
    return true;
  }

  function leap() {
    if (s.mode !== 'run' || !s.hp) return false;
    if (s.hit) {
      if (s.hit.age > IMPACT_TIME - 0.35) s.hit.jump = true;
      return false;
    }
    // Allow re-flapping near ground or when grounded
    if (s.y > 0.25 && s.airTimer > 0.15) return false;

    const th = ROAD.theta(s.roadOrigin + s.d);
    const onBridge = inBay(th) > 0.35;
    if (s.fuel >= 22) {
      // Full Pelican Wing-Flight lifting the entire 28-inch bicycle!
      s.fuel = max(0, s.fuel - (onBridge ? 20 : 26));
      s.airMode = 'wing';
      s.airTimer = onBridge ? 2.25 : 1.90;
      s.vy = 5.4;
      s.shedRequest += 5;
      s.guide = min(s.guide, 0.25);
      if (onBridge) {
        s.bonusText = '海风展翅！';
        s.bonusGold = true;
        s.bonus = 0.85;
      }
      sound('wing');
      return true;
    }
    // Fallback nimble short hop (clears crabs/barriers even at 0 fuel!)
    s.airMode = 'hop';
    s.airTimer = 0.72;
    s.vy = 4.65;
    s.guide = min(s.guide, 0.25);
    sound('wing');
    return true;
  }

  function ringBell() {
    if (s.mode !== 'run' || !s.hp || s.hit || s.bellCd > 0) return false;
    s.bellCd = 0.42;
    s.bellFlash = 0.65;
    s.bellRequest++;
    s.guide = min(s.guide, 0.25);
    sound('bell');

    // Startle thief seagulls ahead to drop their Golden Fish into reachable height!
    let startledGull = false;
    for (const f of s.fishList) {
      if (f.eaten || f.kind !== 'gold' || f.dropped) continue;
      const dz = f.at - s.d;
      if (dz > 2 && dz < 48) {
        f.dropped = true;
        f.vy = -1.2;
        startledGull = true;
      }
    }
    if (startledGull) {
      s.bonusText = '叮铃惊鸥 · 金鱼掉落!';
      s.bonusGold = true;
      s.bonus = 0.95;
    }
    return true;
  }

  function impact(c) {
    for (const other of s.traffic) {
      if (other.at - s.d < 1.2 && !other.paid) other.failed = true;
      if (other.pair && !other.pair.cleared) other.pair.failed = true;
    }
    s.hp--;
    s.bonus = 0;
    s.guide = 0;
    s.boost = 0;
    s.draft = 0;
    s.wake = 0;
    s.airMode = 'none';
    s.airTimer = 0;
    s.shock = 1;
    s.shedRequest += 16;

    const isBarrier = c.type === 3;
    const isTruck = c.type === 2;
    const zRel = s.d - c.at;
    const sideStrike = !isBarrier && zRel > 0.35 && abs(s.lat) < 2.25;
    // Choose open knockback side away from both the struck vehicle and road curb
    let dir = sign(s.lat - c.lat) || sign(s.latV) || 1;
    if (abs(s.lat) > 2.2) dir = -sign(s.lat);
    const closingV = s.v + (c.speed || 0);
    const y0 = s.y;

    // Obstacle physical response: vehicles slam emergency brakes & nose-dive; barriers get kicked tumbling!
    if (isBarrier) {
      c.knocked = {
        dOff: 0, latOff: 0, y: 0,
        vd: s.v * 0.68 + 2.6, vlat: -dir * 2.1, vy: 2.85,
        rx: 0, ry: 0, vrx: 10.5, vry: -dir * 7.4
      };
    } else {
      c.braking = true;
      c.brakeT = 0;
      c.noseDive = 0;
    }

    // Independent rigid-body knockdown states: heavy 28-inch bike drops & slides closer; lighter pelican tumbles cleanly clear!
    const bike = {
      dOff: 0, latOff: 0, y: y0,
      vd: isBarrier ? 1.45 : -clamp(1.8 + closingV * 0.11, 1.8, 3.8),
      vlat: dir * (isBarrier ? 0.95 : 1.55),
      vy: (isBarrier ? 1.85 : 1.45) + y0 * 0.15,
      roll: s.lean, vRoll: dir * (isBarrier ? 5.2 : 6.2),
      pitch: 0, vPitch: isBarrier ? -3.4 : 1.1,
      yaw: 0, vYaw: dir * (isBarrier ? 1.8 : 2.6),
      steer: s.steerAngle || 0, vSteer: -dir * 12.5,
      wheelV: max(12, s.wheelV * 0.92),
      fell: false, bounced: false
    };

    const pel = {
      dOff: 0, latOff: 0, y: y0,
      vd: isBarrier ? 2.35 : -clamp(0.45 + closingV * 0.04, 0.4, 1.4),
      vlat: dir * (isBarrier ? 2.35 : (sideStrike ? 3.55 : 2.95)),
      vy: (isBarrier ? 2.85 : 3.05) + y0 * 0.12,
      roll: 0, vRoll: dir * 1.9,
      pitch: 0, vPitch: isBarrier ? -2.2 : 1.4,
      yaw: 0, vYaw: -dir * 2.4,
      landed: false, detach: 0
    };

    // 5 silver fish pop out of the front rattan basket and scatter onto the asphalt!
    const fishSpill = Array.from({ length: 5 }, (_, i) => {
      const ang = (i - 2) * 0.55 + (random() - 0.5) * 0.35;
      const spd = 1.4 + random() * 1.9;
      return {
        dOff: 0.55, latOff: 0, y: y0 + 0.85,
        vd: bike.vd * 0.45 + cos(ang) * spd + (isBarrier ? 1.8 : 0.2),
        vlat: bike.vlat * 0.45 + sin(ang) * spd + dir * 0.45,
        vy: 2.1 + random() * 1.6,
        rx: random() * 6, ry: random() * 6, rz: random() * 6,
        flopPhase: random() * 6.28
      };
    });

    const pose = {
      age: 0, hitStop: 0.045,
      d0: s.d, lat0: s.lat, y0,
      obstacle: c, isBarrier, isTruck, sideStrike, dir,
      bike, pel, fishSpill, remount: 0,
      pending: 0, jump: false
    };
    s.hit = pose;
    s.crashPose = pose;
    s.shakePulse = isTruck ? 1.0 : isBarrier ? 0.68 : 0.88;
    s.shakeDir = dir;
    sound(isBarrier ? 'hit_barrier' : 'hit_car');
    if (!s.hp) sound('quiet');
  }

  function stepCrashPhysics(h, dt) {
    // 45ms tactile freeze-frame right at physical contact
    if (h.hitStop > 0) {
      h.hitStop = max(0, h.hitStop - dt);
      return;
    }

    // 1. Update struck obstacle physics (braking car nose-dive OR tumbling barrier)
    const obs = h.obstacle;
    if (obs && obs.braking) {
      obs.brakeT += dt;
      obs.speed = max(0, obs.speed - 21.0 * dt);
      obs.at -= obs.speed * dt;
      obs.travel += obs.speed * dt;
      // Front suspension nose-dive during hard braking, rebounding cleanly on full stop!
      const diveT = obs.speed > 0.4 ? 0.052 : 0;
      obs.noseDive = damp(obs.noseDive || 0, diveT, obs.speed > 0.4 ? 14 : 7, dt);
    }
    if (obs && obs.knocked) {
      const k = obs.knocked;
      k.vy -= 15.8 * dt;
      k.dOff += k.vd * dt;
      k.latOff += k.vlat * dt;
      k.y += k.vy * dt;
      k.rx += k.vrx * dt;
      k.ry += k.vry * dt;
      if (k.y <= 0) {
        k.y = 0;
        if (abs(k.vy) > 0.6) {
          k.vy = -k.vy * 0.34;
          k.vd *= 0.68;
          k.vlat *= 0.68;
          k.vrx *= 0.62;
          k.vry *= 0.62;
        } else {
          k.vy = 0;
          k.vd *= exp(-8.5 * dt);
          k.vlat *= exp(-8.5 * dt);
          k.vrx *= exp(-9 * dt);
          k.vry *= exp(-9 * dt);
        }
      }
    }

    // 2. Bicycle rigid-body tip-over, bounce, asphalt slide & free-spinning inertia wheel
    const b = h.bike;
    b.vy -= 15.8 * dt;
    b.dOff += b.vd * dt;
    b.latOff += b.vlat * dt;
    const minLatOff = -(ROAD_HALF - 0.38) - h.lat0;
    const maxLatOff = (ROAD_HALF - 0.38) - h.lat0;
    if (b.latOff < minLatOff) { b.latOff = minLatOff; b.vlat = abs(b.vlat) * 0.3; }
    if (b.latOff > maxLatOff) { b.latOff = maxLatOff; b.vlat = -abs(b.vlat) * 0.3; }
    b.y += b.vy * dt;

    // Roll onto side (~83 deg = 1.44 rad) with realistic metallic rebound on pavement!
    const targetRoll = h.dir * 1.44;
    b.vRoll += (targetRoll - b.roll) * 28 * dt;
    b.vRoll *= exp(-2.6 * dt);
    b.roll += b.vRoll * dt;
    if (h.dir > 0 && b.roll > 1.44) { b.roll = 1.44; b.vRoll = -abs(b.vRoll) * 0.28; }
    if (h.dir < 0 && b.roll < -1.44) { b.roll = -1.44; b.vRoll = abs(b.vRoll) * 0.28; }

    b.pitch += b.vPitch * dt;
    b.vPitch += -b.pitch * 26 * dt;
    b.vPitch *= exp(-6.5 * dt);
    b.yaw += b.vYaw * dt;
    b.vYaw *= exp(-4.8 * dt);

    // Handlebar slams to mechanical steering stop & rebounds
    const stopSteer = -h.dir * 0.92;
    b.vSteer += (stopSteer - b.steer) * 42 * dt;
    b.vSteer *= exp(-5.2 * dt);
    b.steer = clamp(b.steer + b.vSteer * dt, -1.05, 1.05);

    if (b.y <= 0) {
      b.y = 0;
      if (!b.fell) {
        b.fell = true;
        s.shakePulse = max(s.shakePulse, 0.58);
        s.shakeDir = -h.dir;
        sound('bike_fall');
      }
      if (abs(b.vy) > 0.75) {
        b.vy = -b.vy * 0.25;
        b.vd *= 0.72;
        b.vlat *= 0.72;
      } else {
        b.vy = 0;
        // Asphalt sliding friction
        b.vd *= exp(-5.8 * dt);
        b.vlat *= exp(-5.8 * dt);
      }
    }
    // Fallen rear/front wheels keep spinning from inertia, slowing gently by hub bearing drag
    b.wheelV *= exp(-1.45 * dt);
    s.wheel += b.wheelV * dt;
    s.wheelV = b.wheelV;
    s.steerAngle = b.steer;

    // 3. Pelican independent ejection, panic wing-flap, asphalt bounce & dazed sit-down
    const p = h.pel;
    p.detach = min(1, p.detach + dt * 5.2);
    p.vy -= 15.2 * dt;
    p.dOff += p.vd * dt;
    p.latOff += p.vlat * dt;
    if (p.latOff < minLatOff) { p.latOff = minLatOff; p.vlat = abs(p.vlat) * 0.25; }
    if (p.latOff > maxLatOff) { p.latOff = maxLatOff; p.vlat = -abs(p.vlat) * 0.25; }
    p.y += p.vy * dt;

    if (p.y > 0.04) {
      // Airborne panic wing flailing
      s.fly = damp(s.fly, 1.0, 14, dt);
      s.ph += 20.0 * dt;
      s.flap = sin(s.ph) * 0.96;
      s.flapY = -cos(s.ph);
      p.roll = clamp(p.roll + p.vRoll * dt, -0.62, 0.62);
      p.pitch = clamp(p.pitch + p.vPitch * dt, -0.42, 0.52);
      p.yaw += p.vYaw * dt;
    } else {
      p.y = 0;
      if (!p.landed) {
        p.landed = true;
        s.shedRequest += 8;
        s.shakePulse = max(s.shakePulse, 0.34);
        sound('land');
      }
      if (abs(p.vy) > 0.9) {
        p.vy = -p.vy * 0.22;
        p.vd *= 0.62;
        p.vlat *= 0.62;
      } else {
        p.vy = 0;
        p.vd *= exp(-7.2 * dt);
        p.vlat *= exp(-7.2 * dt);
      }
      // Settle sitting dazed on the asphalt with splayed wings catching breath!
      s.fly = damp(s.fly, 0.42, 6, dt);
      s.flap = damp(s.flap, -0.32, 7, dt);
      p.roll = damp(p.roll, h.dir * 0.24, 8, dt);
      p.pitch = damp(p.pitch, 0.14, 8, dt);
      p.yaw = damp(p.yaw, -h.dir * 0.72, 6, dt);
    }

    // 4. Spilled rattan-basket silver fish bouncing & flopping on the asphalt!
    for (const f of h.fishSpill) {
      f.vy -= 15.0 * dt;
      f.dOff += f.vd * dt;
      f.latOff += f.vlat * dt;
      f.y += f.vy * dt;
      if (f.y <= 0.05) {
        f.y = 0.05;
        if (abs(f.vy) > 0.6) {
          f.vy = -f.vy * 0.38;
          f.vd *= 0.65;
          f.vlat *= 0.65;
        } else {
          f.vy = 0;
          f.vd *= exp(-7.0 * dt);
          f.vlat *= exp(-7.0 * dt);
          // Occasional lively fish flop on tarmac!
          f.flopPhase += dt * 7.5;
        }
      } else {
        f.rx += dt * 8.0;
        f.rz += dt * 6.5;
      }
    }
  }

  function recover(dt) {
    const h = s.hit;
    h.age += dt;
    s.shock = max(0, 1 - h.age / IMPACT_TIME);
    stepCrashPhysics(h, dt);

    // Smooth stand-up & bike righting phase only when hp > 0
    if (s.hp > 0 && h.age > 1.08) {
      h.remount = smooth(1.08, IMPACT_TIME, h.age);
      s.fly = damp(s.fly, 0, 10, dt);
    }

    if (h.age < IMPACT_TIME) return;
    if (!s.hp) {
      s.mode = 'lost';
      s.finish = 0;
      s.hit = null; // Keep s.crashPose active so fallen bike & dazed pelican STAY on the road!
      if (s.score > s.best || Math.floor(s.d) > s.bestDist) {
        s.record = true;
        s.best = max(s.best, s.score);
        s.bestDist = max(s.bestDist, Math.floor(s.d));
        onRecord?.(s.best, s.bestDist);
      }
      return;
    }
    // Resume riding cleanly from resting spot with brief invulnerability & natural re-acceleration
    const safeLat = clamp(h.lat0 + h.pel.latOff * 0.5, -LIMIT, LIMIT);
    s.lat = s.latT = safeLat;
    s.y = 0;
    s.vy = 0;
    s.fly = 0;
    s.v = speedAt(s.d) * 0.62;
    s.invuln = 1.15;
    h.obstacle.crash = true;
    s.hit = null;
    s.crashPose = null;
    s.shock = 0;
    if (h.jump) leap();
    if (h.pending) steer(h.pending);
  }

  function updateFeedCruise(dt) {
    s.clock += dt;
    s.feedPopup = max(0, s.feedPopup - dt);
    s.boost = max(0, s.boost - dt);
    const targetV = 7.4 + (s.boost > 0 ? 3.5 : 0);
    s.v = damp(s.v, targetV, 2.2, dt);
    s.speed = s.v;
    s.feedD += s.v * dt;
    const th = ROAD.theta(s.roadOrigin + s.feedD);
    const fr = roadFrame(th);
    s.place = placeAt(th);
    // Cruise cleanly on inland lane without disturbing Detail run state!
    const fLatT = 0.85 + sin(s.clock * 0.42) * 0.25;
    s.feedLat = damp(s.feedLat, fLatT, 3.0, dt);
    s.latV = (fLatT - s.feedLat) * 2.0;
    s.wheelV = s.v / BIKE.R;
    s.crankV = s.wheelV / BIKE.ratio;
    s.wheel += s.wheelV * dt;
    s.crank += s.crankV * dt;
    s.effort = 0.65;
    s.sprint = damp(s.sprint, s.boost > 0 ? 0.6 : 0, 3, dt);
    s.lean = damp(s.lean, Math.atan(s.v * s.v * fr.k / 9.8), 4, dt);
    s.steerAngle = damp(s.steerAngle, clamp(-fr.k * 1.6, -0.4, 0.4), 6, dt);
    s.balance = sin(s.crank) * 0.018;
    s.wind = s.v;
    s.pedalTilt = [0.10 + 0.20 * sin(-s.crank + 0.6), 0.10 + 0.20 * sin(-s.crank + Math.PI + 0.6)];

    // Handle tossed fish arc in Feed!
    if (s.feedFishActive) {
      s.feedFishT += dt / 0.85;
      if (s.feedFishT >= 1) {
        s.feedFishActive = false;
        s.fish = null;
        s.eatRequest++;
        sound('snap');
        sound('gulp');
      }
    }
  }

  function stepRun(dt) {
    s.elapsed += dt;
    s.bonus = max(0, s.bonus - dt);
    s.guide = max(0, s.guide - dt);
    s.bellCd = max(0, s.bellCd - dt);
    s.bellFlash = max(0, s.bellFlash - dt);
    s.boost = max(0, s.boost - dt);
    s.invuln = max(0, s.invuln - dt);
    s.draft = 0;
    s.wake = 0;

    const th = ROAD.theta(s.roadOrigin + s.d);
    const fr = roadFrame(th);
    s.place = placeAt(th);

    // Subtle Windmill Hill crosswind (gentle enough to be fun, never unfair!)
    const inWindmill = s.place === '风车坡';
    const windForce = inWindmill ? sin(s.elapsed * 1.35) * 0.55 : 0;
    s.crosswind = damp(s.crosswind, windForce, 3.0, dt);
    if (inWindmill && s.y < 0.2) {
      s.latT = clamp(s.latT + s.crosswind * 0.55 * dt, -LIMIT, LIMIT);
    }

    // Speed & progression
    const baseV = speedAt(s.d);
    const targetV = baseV + (s.boost > 0 ? 3.4 : 0) + (s.airMode === 'wing' ? 1.4 : 0);
    s.v = damp(s.v, targetV, targetV > s.v ? 2.8 : 1.4, dt);
    s.speed = s.v;
    s.d += s.v * dt;
    s.level = 1 + Math.floor(s.d / STAGE);
    s.lap = 1 + Math.floor(s.d / ROAD.length);
    // Smooth 24-hour coastal cycle (~1.8 hours per 600m lap)
    s.hour = (16.35 + (s.d / ROAD.length) * 2.15) % 24;

    // Responsive continuous lateral steering
    const maxLatV = s.y > 0.15 ? 7.4 : 10.4;
    const prevLatV = s.latV;
    const stepLat = clamp(s.latT - s.lat, -maxLatV * dt, maxLatV * dt);
    s.lat = clamp(s.lat + stepLat, -LIMIT, LIMIT);
    s.latV = dt > 1e-4 ? stepLat / dt : 0;
    const latA = clamp((s.latV - prevLatV) / max(dt, 0.005), -18, 18);

    // Bike kinematics
    const airborne = s.y > 0.04;
    s.sprint = damp(s.sprint, smooth(11, 16.5, s.v) + (s.boost > 0 ? 0.45 : 0), 3.5, dt);
    s.effort = damp(s.effort, airborne ? 0.35 : clamp(0.45 + s.v * 0.06, 0, 1.15), 3.5, dt);
    s.pant = damp(s.pant, smooth(11.5, 16, s.v), 1.0, dt);
    s.wheelV = s.v / BIKE.R;
    s.crankV = damp(s.crankV, s.wheelV / BIKE.ratio * (airborne ? 0.45 : 1), 7, dt);
    s.wheel += s.wheelV * dt;
    s.crank += s.crankV * dt;
    s.lean = damp(s.lean, clamp(Math.atan(s.v * s.v * fr.k / 9.8) + clamp(s.latV * 0.065 + latA * 0.025, -0.34, 0.34), -0.42, 0.42), 7.5, dt);
    s.balance = sin(s.crank) * 0.018 * s.effort;
    s.steerAngle = damp(s.steerAngle, clamp(-fr.k * 1.4 - s.latV * 0.065, -0.52, 0.52), 10, dt);
    s.pedalTilt = [0.10 + 0.20 * sin(-s.crank + 0.6), 0.10 + 0.20 * sin(-s.crank + Math.PI + 0.6)];

    // Wing-Flight / Hop vertical physics
    const v0 = s.vy;
    if (s.airTimer > 0) {
      s.airTimer = max(0, s.airTimer - dt);
      if (s.airMode === 'wing') {
        s.fly = damp(s.fly, 1, 9, dt);
        const cruiseY = 3.12;
        s.ph += 11.5 * dt;
        s.flap = sin(s.ph) * 0.94;
        s.flapY = -cos(s.ph) * s.fly;
        if (s.airTimer > 0.35) {
          s.vy += ((cruiseY - s.y) * 9.5 - s.vy * 4.2 - cos(s.ph) * 2.2) * dt;
        } else {
          s.vy -= 9.5 * dt;
        }
      } else {
        // Short hop
        s.fly = damp(s.fly, 0.65, 9, dt);
        s.ph += 13 * dt;
        s.flap = sin(s.ph) * 0.72;
        s.flapY = -cos(s.ph) * s.fly;
        s.vy -= 12.8 * dt;
      }
    } else {
      s.fly = damp(s.fly, s.y > 0.3 ? 0.6 : 0, 6.5, dt);
      s.ph += 5 * dt * smooth(0.05, 0.5, s.fly);
      s.flap = sin(s.ph) * 0.32 + 0.12;
      s.flapY = -cos(s.ph) * s.fly;
      if (s.y > 0) s.vy = max(s.vy - 11.5 * dt, -6.5);
    }

    s.y += s.vy * dt;
    if (s.y <= 0) {
      if (s.vy < -1.8) {
        const dropForce = clamp((-s.vy - 1.5) / 5.0, 0.25, 1.0);
        s.hitAnim = dropForce;
        s.landImpact = max(s.landImpact, dropForce);
        s.shakePulse = max(s.shakePulse, dropForce * 0.34);
        s.shedRequest += Math.round(3 + dropForce * 4);
        sound('land');
      }
      s.y = 0; s.vy = 0;
      if (s.airTimer <= 0) s.airMode = 'none';
    }
    s.hitAnim = s.hitAnim * exp(-dt * 8);
    s.bump = -s.hitAnim * 0.04;
    s.accY = damp(s.accY, (s.vy - v0) / max(dt, 0.005) + sin(s.crank * 2) * 4 * s.effort, 18, dt);
    s.wind = s.v * (1 + s.fly * 0.35);

    // Passive tiny fuel regen over distance so gameplay flows warmly
    s.fuel = min(100, s.fuel + dt * 1.4);

    // Update independent oncoming traffic queues
    for (const q of queues) {
      let lead = null;
      for (const c of q) {
        let target = c.cruise;
        if (lead && !lead.crash) {
          const gap = c.at - lead.at - lead.length - lead.speed * dt;
          const spare = gap - 5 - c.speed * c.following;
          target = min(target, lead.speed + spare * 0.42);
        }
        c.speed += clamp((target - c.speed) * 1.8 * dt, -4.0 * dt, 2.0 * dt);
        c.at -= c.speed * dt;
        c.travel += c.speed * dt;
        lead = c;
      }
      while (q.length && q[0].at + q[0].length < s.d - 16) q.shift();
    }

    // Prune old traffic cleanly
    for (let i = s.traffic.length - 1; i >= 0; i--) {
      const c = s.traffic[i];
      if (c.at + c.length < s.d - 16) s.traffic.splice(i, 1);
    }

    // Update fish & thief seagulls + check delicious catches!
    let nearestFish = null;
    let nearestDz = 99;
    for (let i = s.fishList.length - 1; i >= 0; i--) {
      const f = s.fishList[i];
      if (f.eaten) { s.fishList.splice(i, 1); continue; }
      if (f.kind === 'gold') {
        // Seagull flies gently toward pelican; if startled by bell, gull climbs away & fish drops to lane!
        if (!f.dropped) {
          f.at -= 4.2 * dt;
        } else {
          f.gullY += 6.5 * dt;
          f.vy -= 11.5 * dt;
          f.y = max(1.18, f.y + f.vy * dt);
        }
      }
      const dz = f.at - s.d;
      if (dz < -10) { s.fishList.splice(i, 1); continue; }
      if (dz > -0.5 && dz < 14 && dz < nearestDz && abs(f.lat - s.lat) < 2.2) {
        nearestDz = dz; nearestFish = f;
      }
      // Generous fish catch hitbox around pelican's big mouth!
      const mouthY = s.y + 1.38;
      if (abs(dz) < 1.85 && abs(f.lat - s.lat) < 0.98 && abs(f.y - mouthY) < 1.18) {
        f.eaten = true;
        s.ate++;
        s.eatRequest++;
        sound('snap');
        sound('gulp');
        if (f.kind === 'gold') {
          s.fuel = min(100, s.fuel + 58);
          s.boost = max(s.boost, 2.3);
          pushBonus(60, f.dropped ? '截胡金鱼 +60' : '空中抢金鱼 +60', true);
        } else {
          s.fuel = min(100, s.fuel + 34);
          s.boost = max(s.boost, 1.55);
          pushBonus(25, '吞鱼充能 +25', false);
        }
      }
    }
    if (nearestFish) {
      s.fish = { x: max(0.3, nearestDz), y: nearestFish.y - (s.y + 1.5), z: nearestFish.lat - s.lat };
      s.fishT = clamp(1 - nearestDz / 14, 0, 1);
    } else {
      s.fish = null;
    }

    // Collision + Aerodynamic Slipstream Draft/Wake + Doppler Whoosh + Near-Miss/Vault/Thread scoring
    let leftCar = null, rightCar = null, L = Infinity, R = Infinity;
    for (const c of s.traffic) {
      if (c.crash) continue;
      // Update any previously knocked roadwork barriers flying/tumbling
      if (c.knocked) {
        const k = c.knocked;
        k.vy -= 15.8 * dt; k.dOff += k.vd * dt; k.latOff += k.vlat * dt; k.y += k.vy * dt;
        k.rx += k.vrx * dt; k.ry += k.vry * dt;
        if (k.y <= 0) { k.y = 0; k.vy = abs(k.vy) > 0.6 ? -k.vy * 0.34 : 0; k.vd *= exp(-7 * dt); k.vlat *= exp(-7 * dt); k.vrx *= exp(-8 * dt); k.vry *= exp(-8 * dt); }
        continue;
      }
      const z = s.d - c.at; // positive once pelican passes front bumper
      // Doppler oncoming vehicle roar + realistic aerodynamic slipstream bow-wave / wake!
      if (c.type !== 3 && z > -24 && z < 20) {
        const latGap = abs(s.lat - c.lat) - c.width * 0.5;
        const side = sign(c.lat - s.lat) || 1;
        const isTruck = c.type === 2;
        if (!c.heard && z >= -0.62 * (s.speed + c.speed) && z < 0.5 && latGap < 2.2) {
          c.heard = true;
          if (s.elapsed - lastWhooshSound > 0.34) {
            lastWhooshSound = s.elapsed;
            sound(isTruck ? 'truck_rush' : 'whoosh');
          }
        }
        if (s.y < c.height + 1.1) {
          const sideWind = exp(-max(0, latGap - 0.35) * 1.45);
          const frontWave = exp(-0.14 * (z - 0.6) * (z - 0.6));
          const rearWake = exp(-0.12 * (z - (c.length + 0.8)) ** 2);
          s.draft += -side * sideWind * (isTruck ? 1.15 : 0.72) * (frontWave * 0.9 + rearWake * 0.45);
          s.wake = max(s.wake, sideWind * (isTruck ? 1.0 : 0.65) * max(frontWave, rearWake));
        }
      }

      if (c.paid) continue;
      if (z < -20) continue;
      if (z > c.length + 0.35) {
        c.paid = true;
        if (c.pair) {
          if (++c.pair.tails === 2 && !c.pair.failed) {
            c.pair.cleared = true;
            s.threads++;
            s.shakePulse = max(s.shakePulse, 0.28);
            pushBonus(50, '双车穿缝 +50', true, 'thread');
          }
        } else if (!c.failed) {
          if (c.vault) pushBonus(20, c.type === 3 ? '飞跃路障 +20' : '展翅飞越 +20', c.type !== 3);
          else if (c.near) {
            s.shakePulse = max(s.shakePulse, 0.24);
            pushBonus(30, '极限擦肩 +30', true, 'near');
          } else if (c.close) pushBonus(10, '错车 +10', false);
        }
        continue;
      }

      if (z < -(c.type === 3 ? 0.35 : 0.65)) continue;
      const clear = abs(s.lat - c.lat) - c.width * 0.5;
      if (clear < RADIUS - 0.01) {
        const clearanceY = c.type === 3 ? c.height : c.height - 0.15;
        if (s.y < clearanceY) {
          if (s.invuln <= 0) {
            impact(c);
            return;
          }
        } else if (z >= -0.2 && z <= c.length) {
          c.vault = true;
        }
      }
      if (c.type === 3 || z < 0 || z > c.length || c.failed) continue;
      if (clear < RADIUS + 0.28) c.near = true;
      if (clear < RADIUS + 1.15) c.close = true;
      if (s.lat > c.lat && clear < L) { L = clear; leftCar = c; }
      if (s.lat < c.lat && clear < R) { R = clear; rightCar = c; }
    }
    // Apply subtle aerodynamic push from passing vehicles (felt in lean & scarf!)
    if (abs(s.draft) > 0.05 && s.y < 1.2) {
      s.lat = clamp(s.lat + s.draft * 0.42 * dt, -LIMIT, LIMIT);
    }
    if (L + R < 1.35 && leftCar && rightCar && !leftCar.pair && !rightCar.pair) {
      leftCar.pair = rightCar.pair = { tails: 0, failed: false, cleared: false };
    }

    fillTraffic();
  }

  function update(clock, dt) {
    s.clock = clock;
    if (s.feedDemo) {
      updateFeedCruise(dt);
      return;
    }
    if (s.mode !== 'run') {
      s.finish += dt;
      // Keep fallen bike wheel coasting & scattered fish flopping naturally on settlement screen!
      if (s.crashPose) stepCrashPhysics(s.crashPose, dt);
      return;
    }
    if (s.hit) {
      recover(dt);
      return;
    }
    const steps = max(1, Math.min(4, Math.ceil(dt * 90)));
    for (let i = 0; i < steps && !s.hit; i++) stepRun(dt / steps);
  }

  reset();
  return Object.assign(s, { update, start, reset, steer, leap, ringBell, feedTapAction });
}
