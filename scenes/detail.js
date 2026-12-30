// Detail scene: full interactive coastal cycling!
// - Continuous relative 1-finger horizontal drag (steer handlebars smoothly across full road)
// - Upward swipe (wing-flight lifting whole bicycle when fish-fuel >= 22, or nimble hop)
// - Short single tap (ring brass bell "叮铃铃!" -> startles thief seagulls to drop golden fish & scatters crabs!)
export const DRAG_SPAN = 6.6;

export function createDetail(game) {
  let press = null;

  function cancel() { press = null; }

  function mount() {
    cancel();
    game.feedDemo = false;
    if (game.mode !== 'run') game.start();
  }

  function label() {
    return game.mode === 'lost' ? '再来一局' : '';
  }

  function input(type, p, id, hit, width, height) {
    if (type === 'pointerdown') {
      if (!hit || press) return null;
      press = {
        x: p.x, y: p.y, prevX: p.x, highY: p.y, pivotX: p.x,
        id, mode: game.mode, button: hit === 'button', drag: false, moved: false,
        time: performance.now()
      };
      return null;
    }
    if (!press || id !== press.id) return null;
    if (type === 'pointercancel' || !hit || press.mode !== game.mode) {
      cancel();
      return null;
    }

    const up = type === 'pointerup';
    const dx = (p.x - press.x) * width;
    const dy = (p.y - press.y) * height;
    if (Math.hypot(dx, dy) > 10) press.moved = true;

    if (game.mode === 'lost') {
      if (Math.hypot(dx, dy) >= 18) press.button = false;
      if (up) {
        if (game.finish > 0.2 && press.button && hit === 'button') game.start();
        cancel();
      }
      return null;
    }

    const threshold = Math.min(9, Math.max(4.5, width * 0.015));
    if (!press.drag) {
      // Crisp upward swipe -> Wing Flight / Hop!
      if (Math.abs(dy) > Math.abs(dx) * 1.1 && dy <= -threshold * 2.4) {
        game.leap();
        cancel();
        return null;
      }
      if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.05) {
        press.drag = true;
        press.highY = p.y;
        press.pivotX = p.x;
      }
    }

    if (press.drag) {
      // Even mid-drag, an intentional upward flick launches wing-flight!
      const rise = (press.highY - p.y) * height;
      if (rise >= Math.max(26, width * 0.075) && rise > Math.abs(p.x - press.pivotX) * width * 1.45) {
        game.leap();
        cancel();
        return null;
      }
      if (p.y >= press.highY || Math.abs(p.x - press.pivotX) * width > Math.max(15, rise)) {
        press.highY = p.y;
        press.pivotX = p.x;
      }
      const delta = p.x - press.prevX;
      if (delta) game.steer(delta * DRAG_SPAN);
      press.prevX = p.x;
    }

    if (up) {
      // Quick clean tap (without drag/swipe) -> Ring vintage brass bell!
      if (!press.drag && !press.moved && performance.now() - press.time < 320) {
        game.ringBell();
      }
      cancel();
    }
    return null;
  }

  return { name: 'detail', mount, cancel, label, input };
}
