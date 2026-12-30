// Feed scene: STRICTLY single-tap only (no drag, swipe, hold, or double-tap).
// Tap CTA button -> enter detail; tap interactive seaside viewport -> live fish-toss + brass bell!
export function createFeed(game) {
  let press = null;

  function cancel() { press = null; }

  function mount() {
    cancel();
    game.feedDemo = true;
  }

  function label() {
    if (game.mode === 'lost') return '再来一局';
    if (game.mode === 'run' && game.d > 4) return '继续骑行';
    return '点击开骑';
  }

  function input(type, p, id, hit) {
    if (type === 'pointerdown') {
      if (!press && hit) press = { x: p.x, y: p.y, id, hit, time: performance.now() };
      return null;
    }
    if (!press || id !== press.id) return null;
    if (type === 'pointercancel' || !hit || Math.abs(press.x - p.x) > 0.05 || Math.abs(press.y - p.y) > 0.03) {
      cancel();
      return null;
    }
    if (type === 'pointerup') {
      const ok = performance.now() - press.time < 700;
      const target = press.hit;
      cancel();
      if (!ok) return null;
      if (target === 'button' && hit === 'button') return 'detail';
      if (target === 'play') {
        game.feedTapAction();
        return 'feed-tap';
      }
    }
    return null;
  }

  return { name: 'feed', mount, cancel, label, input };
}
