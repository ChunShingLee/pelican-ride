/// <reference path="./.dy/dy.d.ts" />
import { createFeed } from './scenes/feed.js';
import { createView } from './view.js';
import { createRace } from './race.js';
import { pointerToCanvasUV } from './pointer-coordinates.js';

const ready = dy.deferFeedReady();
dy.setPreferredFramesPerSecond?.(60);
const canvas = document.getElementById('game');

// Pre-allocated pooled MP3 audio player (zero runtime Web Audio / zero unpooled allocations!)
const SOUND_DEFS = {
  bgm:         { loop: true,  vol: 0.30, count: 1 },
  bell:        { loop: false, vol: 0.74, count: 2 },
  snap:        { loop: false, vol: 0.68, count: 2 },
  gulp:        { loop: false, vol: 0.66, count: 2 },
  wing:        { loop: false, vol: 0.72, count: 2 },
  land:        { loop: false, vol: 0.68, count: 2 },
  whoosh:      { loop: false, vol: 0.44, count: 2 },
  truck_rush:  { loop: false, vol: 0.56, count: 2 },
  near:        { loop: false, vol: 0.68, count: 2 },
  pass:        { loop: false, vol: 0.48, count: 2 },
  thread:      { loop: false, vol: 0.74, count: 2 },
  hit_car:     { loop: false, vol: 0.84, count: 1 },
  hit_barrier: { loop: false, vol: 0.80, count: 1 },
  bike_fall:   { loop: false, vol: 0.78, count: 1 },
  go:          { loop: false, vol: 0.66, count: 1 }
};
const audioPools = {};
let audioInitDone = false;
let lastHapticAt = 0;

function vibrate(kind) {
  if (paused || disposed) return;
  const now = performance.now();
  if (kind !== 'heavy' && now - lastHapticAt < 110) return;
  lastHapticAt = now;
  try {
    if (kind === 'heavy') dy.vibrateLong?.();
    else dy.vibrateShort?.();
  } catch (_) {}
}

function initAudioPools() {
  if (audioInitDone) return;
  audioInitDone = true;
  for (const [name, cfg] of Object.entries(SOUND_DEFS)) {
    const items = [];
    for (let i = 0; i < cfg.count; i++) {
      try {
        const ctx = dy.createInnerAudioContext?.();
        if (!ctx) continue;
        ctx.loop = cfg.loop;
        ctx.volume = cfg.vol;
        ctx.src = `audio/${name}.mp3`;
        items.push(ctx);
      } catch (_) {}
    }
    audioPools[name] = { items, cursor: 0 };
  }
}

function stopAllAudio() {
  for (const p of Object.values(audioPools)) {
    for (const c of p.items) {
      try { c.stop(); } catch (_) {}
    }
  }
}

function playSound(name) {
  if (paused || disposed) return;
  initAudioPools();
  if (name === 'quiet') {
    const bg = audioPools.bgm?.items[0];
    if (bg) try { bg.stop(); } catch (_) {}
    return;
  }
  // Physically graded haptics synchronized to real contact/aerodynamic events
  if (name === 'hit_car') vibrate('heavy');
  else if (name === 'hit_barrier' || name === 'bike_fall' || name === 'land' || name === 'near' || name === 'thread' || name === 'bell' || name === 'snap') {
    vibrate('short');
  }
  const pool = audioPools[name];
  if (!pool || !pool.items.length) return;
  const ctx = pool.items[pool.cursor % pool.items.length];
  pool.cursor = (pool.cursor + 1) % pool.items.length;
  try {
    ctx.stop();
    ctx.play();
  } catch (_) {}
}

// Safe debounced cloud archive (never overwrites existing high score before loadArchive ok!)
let archiveLoadedOk = false;
let archiveDirty = false;
let saveTimer = null;

function scheduleSave() {
  archiveDirty = true;
  if (!archiveLoadedOk || saveTimer !== null) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (!archiveLoadedOk || !archiveDirty) return;
    archiveDirty = false;
    dy.saveArchive?.(JSON.stringify({ best: game.best, bestDist: game.bestDist })).catch(() => {});
  }, 3000);
}

const game = createRace(playSound, () => scheduleSave());
const view = createView(canvas, game);
const feed = createFeed(game);

let detail = null;
let detailReq = null;
let activeScene = null;
let wanted = 'feed';
let snapshot = null;
let readySent = false;
let paused = true;
let frameId = null;
let clock = 0;
let last = performance.now();
let entering = false;
let disposed = false;

function fetchDetail() {
  if (!detailReq) {
    detailReq = import('./scenes/detail.js')
      .then(mod => { detail = mod.createDetail(game); })
      .catch(e => { detailReq = null; console.warn('[pelican-ride] 详情分包加载失败', e); });
  }
  return detailReq;
}

function applyLayout() {
  activeScene?.cancel?.();
  if (wanted) view.layout(snapshot, wanted);
}

function syncScene() {
  const next = wanted === 'feed' ? feed : detail;
  if (!next) {
    fetchDetail().then(() => { if (detail && wanted === 'detail') syncScene(); });
    return;
  }
  if (next !== activeScene) {
    activeScene?.cancel?.();
    if (next === feed) {
      stopAllAudio();
    }
    activeScene = next;
    activeScene.mount?.();
    if (next === detail && game.mode === 'run') playSound('bgm');
  }
}

function scheduleFrame() {
  if (!paused && !disposed && frameId === null) {
    frameId = requestAnimationFrame(frame);
  }
}

function frame(now) {
  frameId = null;
  if (paused || disposed) return;
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  clock += dt;

  const isTargetReady = activeScene && activeScene.name === wanted;
  if (isTargetReady) {
    game.update(clock, dt);
  }
  const drawn = view.render(dt, isTargetReady ? activeScene.label() : '', isTargetReady ? '' : '正在加载');

  if (drawn && isTargetReady && !readySent) {
    readySent = true;
    ready();
    setTimeout(() => {
      initAudioPools();
      if (wanted === 'feed') {
        fetchDetail();
        playSound('bgm');
      }
      dy.loadArchive?.().then(res => {
        if (!res || !res.ok) return;
        archiveLoadedOk = true;
        if (res.exist && typeof res.archive === 'string' && res.archive) {
          try {
            const data = JSON.parse(res.archive);
            game.best = Math.max(game.best, Number(data?.best) || 0);
            game.bestDist = Math.max(game.bestDist, Number(data?.bestDist) || 0);
          } catch (_) {}
        }
        if (archiveDirty) scheduleSave();
      }).catch(() => {});
    }, 0);
  }
  scheduleFrame();
}

const safeSub = dy.watchSafeArea(snap => {
  snapshot = snap;
  applyLayout();
});

dy.onLifecycleChange(state => {
  const wasPaused = paused;
  paused = !state.visible;
  wanted = state.scene || 'feed';
  activeScene?.cancel?.();
  if (paused) {
    if (frameId !== null) { cancelAnimationFrame(frameId); frameId = null; }
    stopAllAudio();
    return;
  }
  if (wasPaused) last = performance.now();
  applyLayout();
  syncScene();
  if (activeScene === detail && wanted === 'detail' && game.mode === 'run') playSound('bgm');
  else if (activeScene === feed && wanted === 'feed' && readySent) playSound('bgm');
  scheduleFrame();
});

window.addEventListener('resize', () => {
  if (!safeSub?.supportsChanges) snapshot = dy.refreshSafeArea();
  applyLayout();
});

for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
  canvas.addEventListener(type, e => {
    if (paused || disposed || entering) return;
    if (!activeScene || activeScene.name !== wanted) {
      if (type === 'pointerup') syncScene();
      return;
    }
    const uv = pointerToCanvasUV(e, canvas);
    if (!uv || type === 'pointercancel') {
      activeScene.cancel();
      return;
    }
    const action = activeScene.input(type, uv, e.pointerId, view.hit(uv), window.innerWidth, window.innerHeight);
    if (action === 'detail') {
      entering = true;
      dy.enterDetail().catch(() => { activeScene?.cancel?.(); }).finally(() => { entering = false; });
    }
  });
}

async function loadFont() {
  const path = 'fonts/NotoSansSC-Subset.ttf';
  let family = dy.loadFont?.(path);
  if (!family && typeof FontFace === 'function' && document.fonts) {
    const face = await new FontFace('PelicanUI', 'url(' + path + ')').load();
    document.fonts.add(face);
    family = face.family;
  }
  if (family) view.setFont(JSON.stringify(family) + ', sans-serif');
}
loadFont().catch(() => {});

function cleanup() {
  if (disposed) return;
  disposed = true;
  if (frameId !== null) { cancelAnimationFrame(frameId); frameId = null; }
  if (saveTimer !== null) { clearTimeout(saveTimer); saveTimer = null; }
  paused = true;
  safeSub?.unsubscribe?.();
  activeScene?.cancel?.();
  view.dispose();
  for (const p of Object.values(audioPools)) {
    for (const c of p.items) try { c.destroy(); } catch (_) {}
  }
}

window.addEventListener('pagehide', e => {
  if (e && e.persisted) return;
  cleanup();
});
window.addEventListener('pageshow', e => {
  if (!e || !e.persisted || disposed) return;
  paused = false;
  last = performance.now();
  applyLayout();
  scheduleFrame();
});
