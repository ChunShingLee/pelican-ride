import { resolveSafeRegions, centeredBand, placeCenteredHitbox, drawFittedText } from './safe-layout.js';
import { ROAD_HALF } from './island.js';
import { STAGE, RADIUS } from './race.js';

function grad(c, y, h, ...cols) {
  c.fillStyle = '#ffffff';
  const g = c.createLinearGradient(0, y, 0, y + h);
  cols.forEach((v, i) => g.addColorStop(i / Math.max(1, cols.length - 1), v));
  return g;
}

function rrect(c, x, y, w, h, r, fill, stroke, lw = 1) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.stroke(); }
}

function disk(c, x, y, r, col) {
  c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

function tri(c, fill, x1, y1, x2, y2, x3, y3) {
  c.fillStyle = fill; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.closePath(); c.fill();
}

function heart(c, x, y, u, full) {
  c.save(); c.translate(x, y); c.scale(u, u);
  c.beginPath();
  c.moveTo(0, 7.5);
  c.bezierCurveTo(-2, 5.5, -9.5, 0, -8.5, -4.8);
  c.bezierCurveTo(-7.5, -9.5, -2, -9.5, 0, -5.5);
  c.bezierCurveTo(3.8, -10.2, 9.5, -7.5, 8.5, -3.8);
  c.bezierCurveTo(8.5, 0, 4.8, 3.8, 0, 7.5);
  c.fillStyle = full ? '#ff5f45' : 'rgba(220,232,238,0.34)';
  c.fill();
  c.restore();
}

function drawText(c, font, str, x, y, size, col, align = 'center', shadow = true) {
  c.textAlign = align; c.textBaseline = 'middle';
  c.font = `800 ${Math.round(size)}px ${font}`;
  if (shadow) {
    c.fillStyle = 'rgba(6, 22, 26, 0.72)';
    c.fillText(str, x, y + Math.max(1.5, size * 0.08));
  }
  c.fillStyle = col;
  c.fillText(str, x, y);
}

function formatClock(hour) {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((((hour % 1) + 1) % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Custom chain-guard vintage lacquer primary CTA button!
function drawVintageCTA(c, box, label, font, u) {
  const { left: x, top: y, width: w, height: h } = box;
  const cx = x + w / 2, cy = y + h / 2, r = h * 0.46;
  // Drop shadow
  rrect(c, x, y + 4 * u, w, h, r, 'rgba(4, 20, 18, 0.56)');
  // Dark green metallic lacquer fill + gold pinstripe border
  rrect(c, x, y, w, h, r, grad(c, y, h, '#1d6552', '#0f3d31', '#08231c'), '#e8bd6a', 2.2 * u);
  rrect(c, x + 4.5 * u, y + 4.5 * u, w - 9 * u, h - 9 * u, Math.max(4, r - 4.5 * u), null, 'rgba(232, 189, 106, 0.48)', 1.1 * u);
  // Warm pouch-orange circular badge + play triangle
  const badgeR = h * 0.31;
  const bx = x + badgeR + 13 * u;
  disk(c, bx, cy, badgeR, '#f0592a');
  tri(c, '#fff6e0', bx - badgeR * 0.28, cy - badgeR * 0.44, bx - badgeR * 0.28, cy + badgeR * 0.44, bx + badgeR * 0.48, cy);
  // Fitted cream-gold label
  const textX = bx + badgeR + (x + w - (bx + badgeR) - 10 * u) * 0.5;
  const maxTextW = Math.max(40, x + w - (bx + badgeR) - 22 * u);
  c.fillStyle = '#fbf2d8';
  drawFittedText(c, label, textX, cy + 0.5 * u, maxTextW, h * 0.68, {
    fontFamily: font,
    fontWeight: '800',
    fontSize: Math.round(Math.min(23 * u, h * 0.44)),
    minFontSize: Math.round(13 * u),
    maxLines: 1
  });
}

export function arrange(w, h, snapshot, sceneName) {
  const vp = { left: 0, top: 0, right: w, bottom: h };
  const regions = resolveSafeRegions(vp, snapshot, sceneName);
  const safe = regions.safe;
  const mid = w * 0.5;
  const room = Math.max(200, safe.bottom - safe.top);
  const u = Math.min(w / 390, room / 540, 1.5);
  const full = sceneName === 'detail';

  const topY = safe.top + (full ? 6 : 10) * u;
  const headBand = centeredBand(topY, topY + 62 * u, regions, null, sceneName, { gap: 6 * u });
  const radarBand = centeredBand(topY + 86 * u, topY + 146 * u, regions, null, sceneName, { gap: 6 * u });
  const titleBand = centeredBand(topY, topY + 102 * u, regions, null, sceneName, { gap: 6 * u });

  const ctaH = Math.max(54 * u, 50);
  const bGap = (full ? 14 : 22) * u;
  const rawCta = placeCenteredHitbox({
    width: Math.min(236 * u, w * 0.61),
    height: ctaH,
    preferredY: safe.bottom - bGap - ctaH * 0.5,
    hardMinWidth: Math.max(148 * u, 96),
    avoidGap: 8 * u,
    bottomGap: bGap
  }, regions, null, sceneName);
  const ctaBox = {
    left: rawCta.x,
    top: rawCta.y,
    right: rawCta.x + rawCta.width,
    bottom: rawCta.y + rawCta.height,
    width: rawCta.width,
    height: rawCta.height,
    cx: rawCta.cx,
    cy: rawCta.cy
  };

  return {
    w, h, mid, u, full, regions, safe, topY,
    headBand,
    radarW: Math.min(174 * u, radarBand.width),
    titleBand,
    cta: ctaBox
  };
}

function paintRadar(c, l, g, y) {
  const { mid, u, radarW: w } = l;
  if (w < 104 * u) return;
  const h = 56 * u;
  const unit = (w - 14 * u) / (2 * ROAD_HALF);
  const px = mid + unit * g.lat;
  const here = y + 45 * u, top = y + 3 * u, bot = y + h - 3 * u;
  const depth = z => here - u * (z > 0 ? 74 * z / (36 + z) : 2.2 * z);

  rrect(c, mid - w / 2, y, w, h, 10 * u, 'rgba(6, 26, 30, 0.72)', 'rgba(220, 180, 105, 0.45)', 1.1 * u);
  c.fillStyle = 'rgba(247, 239, 217, 0.30)';
  c.fillRect(mid - w / 2 + 7 * u, here - 0.5 * u, w - 14 * u, u);

  let danger = false;
  for (const car of g.traffic) {
    if (car.crash || car.paid) continue;
    const front = car.at - g.d, rear = front + car.length;
    const nose = depth(front);
    if (rear < -0.4 || nose <= top) continue;
    const low = car.type === 3;
    const tail = depth(rear);
    const b = Math.min(bot, nose), t = Math.max(top, low ? Math.min(tail, nose - 4.2 * u) : tail);
    const left = mid + unit * (car.lat - car.width * 0.5);
    const cw = Math.max(4 * u, unit * car.width);
    const overlap = front < (g.speed + car.speed) * 0.95 && Math.abs(g.lat - car.lat) < car.width * 0.5 + RADIUS && g.y < car.height;
    danger = danger || overlap;
    const col = low ? '#ff943d' : overlap ? '#ff5c42' : car.type === 2 ? '#e6eff5' : '#85c3d6';
    rrect(c, left, t, cw, Math.max(3 * u, b - t), 2 * u, col);
    if (!low && nose <= bot && b - t > 4 * u) {
      for (const lx of [left + 1.2 * u, left + cw - 3.6 * u]) {
        rrect(c, lx, b - 1.8 * u, 2.4 * u, 1.4 * u, 0.5 * u, '#fff0b8');
      }
    }
  }

  // Fish & Golden Gull markers on radar
  for (const f of g.fishList) {
    if (f.eaten) continue;
    const dz = f.at - g.d;
    if (dz < -1 || dz > 76) continue;
    const fy = depth(dz);
    if (fy <= top + 2 * u || fy >= bot - 2 * u) continue;
    const fx = mid + unit * f.lat;
    disk(c, fx, fy, (f.kind === 'gold' ? 3.5 : 2.3) * u, f.kind === 'gold' ? '#ffd84c' : '#6cf0ff');
  }

  // Pelican dot (gold halo while soaring!)
  const pCol = g.y > 0.6 ? '#ffd854' : danger ? '#ff8b4d' : '#58f2c2';
  const pr = Math.max(3.6 * u, unit * RADIUS);
  disk(c, px, here, pr + 2.6 * u, 'rgba(255, 240, 190, 0.35)');
  disk(c, px, here, pr + u, '#07221c');
  disk(c, px, here, pr, pCol);
}

export function paintHud(c, l, font, g, label, loadMsg = '') {
  const { w, h, mid, u, topY, headBand, titleBand, cta, full } = l;
  c.clearRect(0, 0, w, h);

  if (loadMsg) {
    rrect(c, mid - 120 * u, h * 0.46, 240 * u, 50 * u, 14 * u, 'rgba(8, 36, 32, 0.85)', '#dcb469', 1.5 * u);
    drawText(c, font, loadMsg, mid, h * 0.46 + 25 * u, 18 * u, '#f7efd9');
    return;
  }

  if (!full) {
    // === FEED OVERLAY (100% fullscreen 3D bleed, zero picture-in-picture box!) ===
    c.fillStyle = grad(c, 0, topY + 112 * u, 'rgba(6, 30, 38, 0.62)', 'rgba(6, 30, 38, 0.22)', 'rgba(6, 30, 38, 0)');
    c.fillRect(0, 0, w, topY + 112 * u);

    c.fillStyle = grad(c, cta.top - 56 * u, h - (cta.top - 56 * u), 'rgba(6, 24, 28, 0)', 'rgba(6, 24, 28, 0.56)', 'rgba(6, 24, 28, 0.78)');
    c.fillRect(0, cta.top - 56 * u, w, h - (cta.top - 56 * u));

    // Title centered safely within top symmetric band
    const titleMaxW = Math.max(180 * u, titleBand.width - 12 * u);
    c.fillStyle = '#092e25';
    drawFittedText(c, '鹈鹕逆行飙单车', mid, topY + 29 * u, titleMaxW, 44 * u, {
      fontFamily: font, fontWeight: '900', fontSize: Math.round(34 * u), minFontSize: Math.round(20 * u), maxLines: 1
    });
    c.fillStyle = '#fff6de';
    drawFittedText(c, '鹈鹕逆行飙单车', mid, topY + 26 * u, titleMaxW, 44 * u, {
      fontFamily: font, fontWeight: '900', fontSize: Math.round(34 * u), minFontSize: Math.round(20 * u), maxLines: 1
    });

    // Vintage pill subtitle
    const subW = Math.min(224 * u, titleBand.width - 16 * u);
    const subY = topY + 56 * u;
    rrect(c, mid - subW / 2, subY, subW, 26 * u, 13 * u, 'rgba(12, 58, 46, 0.80)', 'rgba(220, 180, 105, 0.78)', 1.2 * u);
    c.fillStyle = '#f7efd9';
    drawFittedText(c, `${g.place} · 吃鱼展翅环岛飙`, mid, subY + 13 * u, subW - 18 * u, 20 * u, {
      fontFamily: font, fontWeight: '700', fontSize: Math.round(13.5 * u), minFontSize: Math.round(10 * u), maxLines: 1
    });

    // Live 1-tap fish-toss feedback badge in Feed
    if (g.feedPopup > 0 && g.feedPopupText) {
      const alpha = Math.min(1, g.feedPopup * 2.2);
      c.save();
      c.globalAlpha = alpha;
      const pw = Math.min(216 * u, titleBand.width - 16 * u);
      const py = subY + 34 * u;
      rrect(c, mid - pw / 2, py, pw, 30 * u, 15 * u, '#f0592a', '#fff0c8', 1.4 * u);
      c.fillStyle = '#ffffff';
      drawFittedText(c, g.feedPopupText, mid, py + 15 * u, pw - 20 * u, 22 * u, {
        fontFamily: font, fontWeight: '800', fontSize: Math.round(14.5 * u), minFontSize: Math.round(11 * u), maxLines: 1
      });
      c.restore();
    }

    // Subtle single-tap invitation right above CTA
    const hintY = cta.top - 16 * u;
    drawText(c, font, '轻点画面投喂按铃', mid, hintY, 13.5 * u, '#f7efd9');

    // Single unambiguous custom CTA button (enters Detail)
    drawVintageCTA(c, cta, label || '点击开骑', font, u);
    return;
  }

  // === DETAIL FULLSCREEN GAMEPLAY HUD ===
  const ended = g.mode === 'lost';
  c.fillStyle = grad(c, 0, topY + 156 * u, 'rgba(4, 18, 24, 0.84)', 'rgba(4, 18, 24, 0.44)', 'rgba(4, 18, 24, 0)');
  c.fillRect(0, 0, w, topY + 156 * u);

  const headW = Math.min(w - 28 * u, Math.max(248 * u, headBand.width));
  const scale = Math.min(u, headW / 292);
  const left = mid - headW / 2, right = mid + headW / 2;
  const row1Y = topY + 19 * u;

  // 3 Hearts (left)
  for (let i = 0; i < 3; i++) heart(c, left + (10 + 21 * i) * scale, row1Y, scale * 0.92, g.hp > i);

  // Distance odometer (center)
  const meters = String(Math.floor(g.d));
  drawText(c, font, meters, mid - 8 * scale, row1Y - 1 * u, Math.min(28, 128 / Math.max(1, meters.length)) * scale, '#ffffff');
  const mw = c.measureText(meters).width;
  drawText(c, font, 'M', mid + mw / 2 + 4 * scale, row1Y + 4 * u, 12.5 * scale, '#f2d38a');

  // Score (right)
  const scoreStr = String(g.score).padStart(3, '0');
  drawText(c, font, `得分 ${scoreStr}`, right, row1Y, Math.min(14.5, 112 / (scoreStr.length + 3)) * scale, '#ffffff', 'right');

  // Row 2: Level bar + Zone & Clock badge
  const row2Y = row1Y + 23 * u;
  const lvStr = `LV.${g.level}`;
  drawText(c, font, lvStr, left, row2Y, 12 * scale, '#ffd275', 'left');
  const zoneStr = `${g.place} ${formatClock(g.hour)}`;
  drawText(c, font, zoneStr, right, row2Y, 11.5 * scale, '#d9f0ee', 'right');
  const barL = left + 40 * scale;
  const barR = right - 92 * scale;
  if (barR - barL > 36 * scale) {
    const bw = barR - barL;
    rrect(c, barL, row2Y - 2.2 * u, bw, 4.4 * u, 2.2 * u, 'rgba(255, 255, 255, 0.24)');
    rrect(c, barL, row2Y - 2.2 * u, Math.max(6 * u, bw * ((g.d % STAGE) / STAGE)), 4.4 * u, 2.2 * u, '#ffbc47');
  }

  // Row 3: Fish-Fuel Wing Stamina Bar ("鱼油展翅")
  const row3Y = row2Y + 19 * u;
  const fuelReady = g.fuel >= 22;
  drawText(c, font, fuelReady ? '鱼油展翅' : '吃鱼充能', left, row3Y, 11.5 * scale, fuelReady ? '#ffe28a' : '#b7d6d8', 'left');
  const fBarL = left + 56 * scale;
  const fBarW = Math.max(60 * scale, right - fBarL - 44 * scale);
  rrect(c, fBarL, row3Y - 4 * u, fBarW, 8 * u, 4 * u, 'rgba(6, 26, 28, 0.72)', 'rgba(220, 180, 105, 0.5)', u);
  const pct = Math.max(0, Math.min(1, g.fuel / 100));
  if (pct > 0.02) {
    const fillCol = g.airMode === 'wing' ? '#ffe066' : fuelReady ? '#ff8b3d' : '#58bfd6';
    rrect(c, fBarL + u, row3Y - 3 * u, Math.max(5 * u, (fBarW - 2 * u) * pct), 6 * u, 3 * u, fillCol);
  }
  drawText(c, font, `鱼×${g.ate}`, right, row3Y, 11.5 * scale, '#ffe39b', 'right');

  // Row 4: Top-down traffic & fish radar
  if (g.mode === 'run' && !g.hit) {
    paintRadar(c, l, g, row3Y + 10 * u);
  }

  // Floating score/event callout
  if (!ended && g.bonus > 0 && g.bonusText) {
    const by = row3Y + 78 * u;
    const a = Math.min(1, g.bonus * 2.4);
    c.save(); c.globalAlpha = a;
    drawText(c, font, g.bonusText, mid, by, (g.bonusGold ? 20 : 17.5) * u, g.bonusGold ? '#ffdf6b' : '#b8f7ff');
    c.restore();
  }

  // Windmill crosswind subtle chip
  if (!ended && g.mode === 'run' && !g.hit && Math.abs(g.crosswind) > 0.34) {
    const cy = row3Y + 102 * u;
    drawText(c, font, g.crosswind > 0 ? '风车侧风 →' : '← 风车侧风', mid, cy, 12.5 * u, '#d9f6ff');
  }

  // Opening 2.6s crisp gesture guide (fades automatically!)
  if (g.mode === 'run' && g.guide > 0 && !g.hit) {
    const gy = topY + (l.safe.bottom - topY) * 0.68;
    const k = Math.min(u, headW / 270);
    c.save();
    c.globalAlpha = Math.min(1, g.guide / 0.35);
    c.fillStyle = grad(c, gy - 54 * k, 108 * k, 'rgba(6, 24, 28, 0)', 'rgba(6, 24, 28, 0.72)', 'rgba(6, 24, 28, 0)');
    c.fillRect(0, gy - 54 * k, w, 108 * k);
    const items = [
      [-86 * k, '横拖控把', 'steer'],
      [0, '上滑展翅', 'fly'],
      [86 * k, '轻点按铃', 'bell']
    ];
    const t = (g.elapsed * 1.45) % 1;
    for (const [ox, txt, kind] of items) {
      const ix = mid + ox;
      if (kind === 'steer') {
        rrect(c, ix - 22 * k, gy - 15 * k, 44 * k, 2.5 * k, k, 'rgba(255,244,210,0.65)');
        disk(c, ix + Math.sin(g.elapsed * 5.2) * 18 * k, gy - 14 * k, 6.5 * k, '#ff9c3d');
      } else if (kind === 'fly') {
        rrect(c, ix - 1.2 * k, gy - 32 * k, 2.4 * k, 30 * k, k, 'rgba(255,244,210,0.65)');
        disk(c, ix, gy - (4 + 26 * t) * k, 6.5 * k, '#ffd854');
      } else {
        const pulse = 8 * k + t * 10 * k;
        c.strokeStyle = `rgba(255, 224, 122, ${(1 - t) * 0.9})`;
        c.lineWidth = 2 * k;
        c.beginPath(); c.arc(ix, gy - 14 * k, pulse, 0, Math.PI * 2); c.stroke();
        disk(c, ix, gy - 14 * k, 6 * k, '#ff683b');
      }
      drawText(c, font, txt, ix, gy + 15 * k, 14 * k, '#fff8e8');
    }
    c.restore();
  }

  // End screen settlement card + "再来一局" CTA
  if (ended) {
    c.fillStyle = grad(c, cta.top - 154 * u, h - (cta.top - 154 * u), 'rgba(6, 22, 26, 0)', 'rgba(6, 22, 26, 0.72)', 'rgba(6, 22, 26, 0.88)');
    c.fillRect(0, cta.top - 154 * u, w, h - (cta.top - 154 * u));

    const cw = Math.min(276 * u, headW);
    const ch = Math.min(118 * u, h * 0.22);
    const cy = cta.top - 16 * u - ch;
    rrect(c, mid - cw / 2, cy, cw, ch, 18 * u, grad(c, cy, ch, 'rgba(15, 58, 47, 0.95)', 'rgba(8, 32, 26, 0.96)'), '#e4b866', 1.8 * u);

    const cs = Math.min(scale, ch / 112);
    drawText(c, font, g.record ? '新纪录！' : '骑行结束', mid, cy + ch * 0.24, 24 * cs, '#ffcf66');
    c.fillStyle = '#f7efd9';
    drawFittedText(c, `${Math.floor(g.d)} 米 · 吞鱼 ${g.ate} 条`, mid, cy + ch * 0.56, cw - 24 * u, 24 * cs, {
      fontFamily: font, fontWeight: '700', fontSize: Math.round(16 * cs), minFontSize: Math.round(12 * cs), maxLines: 1
    });
    c.fillStyle = '#b8e8df';
    drawFittedText(c, `本局 ${g.score} 分  /  最高 ${g.best} 分`, mid, cy + ch * 0.80, cw - 24 * u, 22 * cs, {
      fontFamily: font, fontWeight: '700', fontSize: Math.round(14 * cs), minFontSize: Math.round(11 * cs), maxLines: 1
    });

    drawVintageCTA(c, cta, label || '再来一局', font, u);
  }
}
