// AURORA POST — painting the night country.
//
// Art direction (per the Hydrogen review): no flat fills, no neon.
// Deep indigo sky, emerald-to-violet aurora curtains in 'screen'
// composite, warm amber lantern light as the only saturated accent,
// blue-grey silhouette ridges in three parallax planes, film grain
// over everything, and a brass-and-parchment postal UI. The plane is
// a layered biplane with a verlet scarf, blurred propeller, parcel
// sacks under the belly and rime frost that visibly grows on the
// wings — the mechanics must read in a still screenshot.

import { mulberry32, clamp, lerp, windAt } from './engine.js';

export const VIEW_W = 1280, VIEW_H = 720;
export const SCALE = 1.32; // px per metre

let grainCanvas = null;
function grain() {
  if (grainCanvas) return grainCanvas;
  grainCanvas = document.createElement('canvas');
  grainCanvas.width = grainCanvas.height = 256;
  const g = grainCanvas.getContext('2d');
  const img = g.createImageData(256, 256);
  const rng = mulberry32(777);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 118 + Math.floor(rng() * 90);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return grainCanvas;
}

export function worldToScreen(cam, x, y) {
  return [(x - cam.x) * SCALE + VIEW_W / 2, VIEW_H * 0.58 - (y - cam.y) * SCALE];
}

function ridgePath(ctx, cam, baseY, amp, freq, phase, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-40, VIEW_H + 40);
  for (let sx = -40; sx <= VIEW_W + 40; sx += 16) {
    const wx = cam.x + (sx - VIEW_W / 2) / SCALE;
    const y = baseY
      + Math.sin(wx * freq + phase) * amp
      + Math.sin(wx * freq * 2.7 + phase * 2) * amp * 0.42
      + Math.sin(wx * freq * 6.1 + phase) * amp * 0.16;
    ctx.lineTo(sx, VIEW_H * 0.58 - (y - cam.y) * SCALE);
  }
  ctx.lineTo(VIEW_W + 40, VIEW_H + 40);
  ctx.closePath();
  ctx.fill();
}

export function drawSky(ctx, world, cam, time) {
  const [top, mid, hor] = world.route.sky;
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, top);
  grad.addColorStop(0.55, mid);
  grad.addColorStop(1, hor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Stars, twinkling, fixed to the sky (slight parallax).
  for (const s of world.stars) {
    const sx = ((s.x * 1600 - cam.x * 0.02) % 1600 + 1600) % 1600 - 160;
    const sy = s.y * VIEW_H;
    const a = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(time * 1.7 + s.tw));
    ctx.fillStyle = `rgba(230,238,255,${a.toFixed(3)})`;
    ctx.beginPath(); ctx.arc(sx, sy, s.r, 0, 7); ctx.fill();
  }

  // Moon with a halo, upper right.
  const mx = VIEW_W - 205 - (cam.x * 0.01) % 60, my = 108;
  const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 130);
  halo.addColorStop(0, 'rgba(240,244,255,0.5)');
  halo.addColorStop(0.25, 'rgba(200,215,255,0.16)');
  halo.addColorStop(1, 'rgba(200,215,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - 140, my - 140, 280, 280);
  ctx.fillStyle = '#eef1f8';
  ctx.beginPath(); ctx.arc(mx, my, 30, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(180,190,215,0.5)';
  for (const [dx, dy, r] of [[-9, -6, 6], [8, 9, 4.5], [13, -11, 3.4], [-14, 11, 3]]) {
    ctx.beginPath(); ctx.arc(mx + dx, my + dy, r, 0, 7); ctx.fill();
  }

  // Aurora curtains: three drifting sine ribbons, each vertical
  // slice a gradient from emerald to violet, screened over the sky.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let band = 0; band < 3; band++) {
    const baseY = 66 + band * 54;
    const amp = 34 + band * 15;
    const drift = time * (0.05 + band * 0.02) + band * 2.1;
    for (let sx = -20; sx < VIEW_W + 20; sx += 5) {
      const wave = Math.sin(sx * 0.0035 + drift) * amp
        + Math.sin(sx * 0.009 - drift * 1.6) * amp * 0.35;
      const top = baseY + wave;
      const len = 150 + band * 46 + Math.sin(sx * 0.005 + drift * 2) * 42;
      const g = ctx.createLinearGradient(0, top, 0, top + len);
      const a = (0.13 - band * 0.028) * (0.72 + 0.28 * Math.sin(sx * 0.021 + drift * 3 + band));
      g.addColorStop(0, `rgba(62,242,176,0)`);
      g.addColorStop(0.22, `rgba(62,242,176,${a})`);
      g.addColorStop(0.62, `rgba(64,196,220,${a * 0.55})`);
      g.addColorStop(1, `rgba(127,90,240,0)`);
      ctx.fillStyle = g;
      ctx.fillRect(sx, top, 12, len);
    }
  }
  ctx.restore();
}

export function drawCountry(ctx, world, cam, time) {
  // Far and mid ridges (parallax via cam offsets baked into phase).
  ridgePath(ctx, { x: cam.x * 0.35, y: cam.y * 0.55 }, 210, 74, 0.0016, 1.7, '#1a2a44');
  ridgePath(ctx, { x: cam.x * 0.6, y: cam.y * 0.78 }, 150, 58, 0.0023, 4.2, '#16233a');

  // The near ridge: real terrain, snow-lit from above.
  const grad = ctx.createLinearGradient(0, VIEW_H * 0.4, 0, VIEW_H);
  grad.addColorStop(0, '#2c4266');
  grad.addColorStop(0.35, '#22334f');
  grad.addColorStop(1, '#131e31');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-40, VIEW_H + 40);
  for (let sx = -40; sx <= VIEW_W + 40; sx += 10) {
    const wx = cam.x + (sx - VIEW_W / 2) / SCALE;
    const [, sy] = worldToScreen(cam, wx, world.groundAt(wx));
    ctx.lineTo(sx, sy);
  }
  ctx.lineTo(VIEW_W + 40, VIEW_H + 40);
  ctx.closePath();
  ctx.fill();
  // Snow rim light along the crest.
  ctx.strokeStyle = 'rgba(196,220,248,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let sx = -40; sx <= VIEW_W + 40; sx += 10) {
    const wx = cam.x + (sx - VIEW_W / 2) / SCALE;
    const [, sy] = worldToScreen(cam, wx, world.groundAt(wx));
    if (sx === -40) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  }
  ctx.stroke();

  drawPines(ctx, world, cam);
  for (const l of world.landmarks || []) drawLandmark(ctx, world, cam, l, time);
  for (const v of world.villages) drawVillage(ctx, world, cam, v, time);
  for (const t of world.thermals) drawThermal(ctx, cam, t, time);
  for (const target of world.targets) if (!target.done) drawTarget(ctx, cam, target, time);
  for (const hook of world.hooks) drawHookLine(ctx, world, cam, hook, time);
  for (const dock of world.docks) drawDock(ctx, cam, dock, time);
  for (const s of world.storms) drawStorm(ctx, cam, s, time);
}

function drawPines(ctx, world, cam) {
  ctx.fillStyle = '#101a2c';
  const x0 = cam.x - VIEW_W / SCALE, x1 = cam.x + VIEW_W / SCALE;
  for (const p of world.pines) {
    if (p.x < x0 || p.x > x1) continue;
    const gy = world.groundAt(p.x);
    const [sx, sy] = worldToScreen(cam, p.x, gy);
    const h = 34 * p.s, w = 13 * p.s;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(p.lean);
    for (let tier = 0; tier < 3; tier++) {
      const tw = w * (1 - tier * 0.26), ty = -h * (0.32 + tier * 0.3);
      ctx.beginPath();
      ctx.moveTo(-tw, ty); ctx.lineTo(0, ty - h * 0.42); ctx.lineTo(tw, ty);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillRect(-1.6, -4, 3.2, 5);
    // Snow dusting on the top tier.
    ctx.fillStyle = 'rgba(205,225,250,0.35)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.3, -h * 0.86); ctx.lineTo(0, -h * 1.02); ctx.lineTo(w * 0.3, -h * 0.86);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#101a2c';
    ctx.restore();
  }
}

function lanternGlow(ctx, x, y, r, alpha) {
  const g = ctx.createRadialGradient(x, y, 1, x, y, r);
  g.addColorStop(0, `rgba(255,196,110,${alpha})`);
  g.addColorStop(0.4, `rgba(255,170,80,${alpha * 0.38})`);
  g.addColorStop(1, 'rgba(255,160,70,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function drawVillage(ctx, world, cam, v, time) {
  const [vx] = worldToScreen(cam, v.x, v.y);
  if (vx < -260 || vx > VIEW_W + 260) return;
  const rng = mulberry32(v.seed);
  for (let i = 0; i < v.houses; i++) {
    const hx = v.x + (i - v.houses / 2) * 34 + (rng() - 0.5) * 12;
    const gy = world.groundAt(hx);
    const [sx, sy] = worldToScreen(cam, hx, gy);
    const w = 30 + rng() * 14, h = 20 + rng() * 13;
    ctx.fillStyle = '#1b2740';
    ctx.fillRect(sx - w / 2, sy - h, w, h);
    // Snowy pitched roof.
    ctx.fillStyle = '#31486e';
    ctx.beginPath();
    ctx.moveTo(sx - w / 2 - 4, sy - h);
    ctx.lineTo(sx, sy - h - 13);
    ctx.lineTo(sx + w / 2 + 4, sy - h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(210,228,252,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx - w / 2 - 4, sy - h); ctx.lineTo(sx, sy - h - 13); ctx.lineTo(sx + w / 2 + 4, sy - h);
    ctx.stroke();
    // Lit windows.
    const wins = 2 + Math.floor(rng() * 3);
    for (let k = 0; k < wins; k++) {
      const wxp = sx - w / 2 + 6 + rng() * (w - 12);
      const wyp = sy - h + 6 + rng() * (h - 12);
      const flicker = 0.75 + 0.25 * Math.sin(time * 3 + rng() * 20);
      ctx.fillStyle = `rgba(255,190,100,${flicker})`;
      ctx.fillRect(wxp, wyp, 4.5, 6);
    }
    // Chimney with drifting smoke.
    if (i % 2 === 0) {
      const cx = sx + w * 0.28, cy = sy - h - 10;
      ctx.fillStyle = '#141f33';
      ctx.fillRect(cx - 3, cy, 6, 12);
      for (let s = 0; s < 5; s++) {
        const t = (time * 0.24 + s / 5 + rng() * 0.02) % 1;
        const px = cx + t * 34 + Math.sin(t * 9 + i) * 4;
        const py = cy - t * 46;
        ctx.fillStyle = `rgba(200,212,232,${0.20 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(px, py, 4 + t * 11, 0, 7); ctx.fill();
      }
    }
  }
  lanternGlow(ctx, vx, worldToScreen(cam, v.x, v.y + 16)[1], 120, 0.20);
}

function drawThermal(ctx, cam, t, time) {
  const [sx, syBase] = worldToScreen(cam, t.x, 0);
  if (sx < -160 || sx > VIEW_W + 160) return;
  const [, syTop] = worldToScreen(cam, t.x, t.top);
  // Warm shimmer column, soft-edged sideways.
  const w = t.r * SCALE;
  const g = ctx.createLinearGradient(sx - w, 0, sx + w, 0);
  g.addColorStop(0, 'rgba(255,170,80,0)');
  g.addColorStop(0.5, 'rgba(255,175,85,0.10)');
  g.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(sx - w, syTop, w * 2, VIEW_H - syTop);
  // Rising ember motes.
  const rng = mulberry32(Math.floor(t.x));
  for (let i = 0; i < 26; i++) {
    const phase = (time * (0.10 + rng() * 0.08) + rng()) % 1;
    const px = sx + Math.sin(phase * 12 + i * 2.4) * w * 0.55 + (rng() - 0.5) * w;
    const py = lerp(syBase, syTop, phase);
    ctx.fillStyle = `rgba(255,${190 + Math.floor(rng() * 40)},110,${0.55 * (1 - phase)})`;
    ctx.beginPath(); ctx.arc(px, py, 1.8 + rng() * 1.6, 0, 7); ctx.fill();
  }
}

function drawTarget(ctx, cam, target, time) {
  const [sx, sy] = worldToScreen(cam, target.x, target.y);
  if (sx < -200 || sx > VIEW_W + 200) return;
  // Light pillar so the mailbox reads from altitude.
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
  const g = ctx.createLinearGradient(0, sy - 300, 0, sy);
  g.addColorStop(0, 'rgba(255,196,110,0)');
  g.addColorStop(1, `rgba(255,196,110,${0.13 + pulse * 0.07})`);
  ctx.fillStyle = g;
  ctx.fillRect(sx - 13, sy - 300, 26, 300);
  // Target ring on the snow.
  ctx.strokeStyle = `rgba(255,205,130,${0.65 + pulse * 0.3})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(sx, sy - 2, target.r * SCALE, target.r * SCALE * 0.24, 0, 0, 7);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(sx, sy - 2, target.r * SCALE * 0.38, target.r * SCALE * 0.1, 0, 0, 7);
  ctx.stroke();
  // The mailbox itself: post, red box, little flag up.
  ctx.fillStyle = '#2a1c12';
  ctx.fillRect(sx - 2, sy - 26, 4, 26);
  ctx.fillStyle = '#b23a2e';
  ctx.beginPath();
  ctx.roundRect(sx - 13, sy - 44, 26, 19, 6);
  ctx.fill();
  ctx.fillStyle = '#8e2b21';
  ctx.fillRect(sx - 13, sy - 31, 26, 3);
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(sx + 11, sy - 52, 3, 12);
  ctx.beginPath();
  ctx.moveTo(sx + 14, sy - 52); ctx.lineTo(sx + 26, sy - 48); ctx.lineTo(sx + 14, sy - 44);
  ctx.closePath(); ctx.fill();
  lanternGlow(ctx, sx, sy - 34, 56, 0.4);
}

function drawHookLine(ctx, world, cam, hook, time) {
  const [sx, sy] = worldToScreen(cam, hook.x, hook.y);
  if (sx < -340 || sx > VIEW_W + 340) return;
  const span = hook.span * SCALE;
  // Rock spires either side.
  for (const side of [-1, 1]) {
    const px = sx + side * span;
    const gy = worldToScreen(cam, hook.x + side * hook.span, world.groundAt(hook.x + side * hook.span))[1];
    ctx.fillStyle = '#1c2a44';
    ctx.beginPath();
    ctx.moveTo(px - 26, gy);
    ctx.lineTo(px - 7, sy - 6);
    ctx.lineTo(px + 9, sy - 2);
    ctx.lineTo(px + 30, gy);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(205,225,250,0.4)';
    ctx.beginPath();
    ctx.moveTo(px - 7, sy - 6); ctx.lineTo(px + 9, sy - 2); ctx.lineTo(px + 2, sy + 12);
    ctx.closePath(); ctx.fill();
    // Lantern pole.
    ctx.strokeStyle = '#0f1728';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px, sy + 14); ctx.lineTo(px, sy - 16); ctx.stroke();
    lanternGlow(ctx, px, sy - 18, 44, 0.5);
    ctx.fillStyle = '#ffcf8a';
    ctx.beginPath(); ctx.arc(px, sy - 18, 4, 0, 7); ctx.fill();
  }
  // Sagging cable (catenary-ish quadratic).
  const sway = Math.sin(time * 0.9 + hook.x) * 3;
  ctx.strokeStyle = 'rgba(220,228,245,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx - span, sy - 16);
  ctx.quadraticCurveTo(sx, sy + 26 + sway, sx + span, sy - 16);
  ctx.stroke();
  if (!hook.taken) {
    // The glowing satchel hanging at the low point.
    const by = sy + 5 + sway;
    ctx.strokeStyle = 'rgba(220,228,245,0.8)';
    ctx.beginPath(); ctx.moveTo(sx, by); ctx.lineTo(sx, by + 13); ctx.stroke();
    lanternGlow(ctx, sx, by + 24, 52, 0.55);
    ctx.fillStyle = '#7a4a22';
    ctx.beginPath(); ctx.roundRect(sx - 13, by + 13, 26, 21, 5); ctx.fill();
    ctx.fillStyle = '#96602e';
    ctx.beginPath(); ctx.roundRect(sx - 13, by + 13, 26, 9, 5); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(sx - 4, by + 20, 8, 6);
  }
}

function drawDock(ctx, cam, dock, time) {
  const [sx, sy] = worldToScreen(cam, dock.x, dock.y);
  if (sx < -380 || sx > VIEW_W + 380) return;
  const half = dock.half * SCALE;
  const bob = Math.sin(time * 0.6 + dock.x * 0.01) * 3;
  const y = sy + bob;
  // Gasbag above, striped canvas.
  const bagY = y - 108;
  const bagGrad = ctx.createLinearGradient(sx, bagY - 42, sx, bagY + 42);
  bagGrad.addColorStop(0, '#8a4a3a');
  bagGrad.addColorStop(0.5, '#a85f45');
  bagGrad.addColorStop(1, '#6e382c');
  ctx.fillStyle = bagGrad;
  ctx.beginPath(); ctx.ellipse(sx, bagY, 118, 40, 0, 0, 7); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.ellipse(sx, bagY, 118, 40, 0, 0, 7); ctx.clip();
  ctx.fillStyle = 'rgba(237,226,200,0.30)';
  for (let i = -3; i <= 3; i += 2) ctx.fillRect(sx + i * 30 - 8, bagY - 42, 16, 84);
  ctx.fillStyle = 'rgba(255,220,180,0.20)';
  ctx.beginPath(); ctx.ellipse(sx - 30, bagY - 18, 70, 16, -0.15, 0, 7); ctx.fill();
  ctx.restore();
  // Rigging ropes.
  ctx.strokeStyle = 'rgba(16,22,38,0.85)';
  ctx.lineWidth = 1.6;
  for (const fx of [-0.85, -0.45, 0, 0.45, 0.85]) {
    ctx.beginPath();
    ctx.moveTo(sx + fx * 105, bagY + 30);
    ctx.lineTo(sx + fx * half, y - 4);
    ctx.stroke();
  }
  // Wooden deck with edge lanterns.
  ctx.fillStyle = '#4a3421';
  ctx.beginPath(); ctx.roundRect(sx - half, y, half * 2, 13, 4); ctx.fill();
  ctx.fillStyle = '#5f4429';
  ctx.fillRect(sx - half, y, half * 2, 4);
  ctx.strokeStyle = 'rgba(20,14,8,0.5)';
  ctx.lineWidth = 1;
  for (let px = -half + 14; px < half; px += 22) {
    ctx.beginPath(); ctx.moveTo(sx + px, y + 1); ctx.lineTo(sx + px, y + 12); ctx.stroke();
  }
  // Landing chevrons painted on the deck.
  ctx.fillStyle = 'rgba(255,217,138,0.85)';
  for (const fx of [-0.55, 0, 0.55]) {
    ctx.beginPath();
    ctx.moveTo(sx + fx * half - 12, y + 10);
    ctx.lineTo(sx + fx * half, y + 3);
    ctx.lineTo(sx + fx * half + 12, y + 10);
    ctx.lineTo(sx + fx * half + 6, y + 10);
    ctx.lineTo(sx + fx * half, y + 6.5);
    ctx.lineTo(sx + fx * half - 6, y + 10);
    ctx.closePath(); ctx.fill();
  }
  for (const side of [-1, 1]) {
    const lx = sx + side * (half - 8);
    ctx.fillStyle = '#0f1728';
    ctx.fillRect(lx - 2, y - 24, 4, 24);
    lanternGlow(ctx, lx, y - 28, 52, 0.55);
    ctx.fillStyle = '#ffcf8a';
    ctx.beginPath(); ctx.arc(lx, y - 28, 4.5, 0, 7); ctx.fill();
  }
  // Little post hut at one end.
  const hx = sx - half + 30;
  ctx.fillStyle = '#2c2118';
  ctx.fillRect(hx - 17, y - 30, 34, 30);
  ctx.fillStyle = '#3d2c1e';
  ctx.beginPath();
  ctx.moveTo(hx - 21, y - 30); ctx.lineTo(hx, y - 44); ctx.lineTo(hx + 21, y - 30);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,190,100,0.95)';
  ctx.fillRect(hx - 6, y - 22, 11, 13);
  // Name board.
  ctx.font = '600 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(237,226,200,0.92)';
  ctx.fillText(dock.name.toUpperCase(), sx, y + 34);
}

function drawStorm(ctx, cam, s, time) {
  const [sx, sy] = worldToScreen(cam, s.x, s.y);
  if (sx < -700 || sx > VIEW_W + 700) return;
  const rng = mulberry32(s.seed);
  // Banked cloud puffs, dark bellies.
  for (let i = 0; i < 22; i++) {
    const px = sx + (rng() - 0.5) * s.r * SCALE * 1.7;
    const py = sy + (rng() - 0.5) * 130;
    const r = 46 + rng() * 84;
    const g = ctx.createRadialGradient(px, py - r * 0.3, 4, px, py, r);
    g.addColorStop(0, 'rgba(58,72,102,0.55)');
    g.addColorStop(0.7, 'rgba(34,44,68,0.5)');
    g.addColorStop(1, 'rgba(30,40,62,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill();
  }
  // Diagonal sleet streaks under the cell.
  ctx.strokeStyle = 'rgba(190,210,240,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 60; i++) {
    const px = sx + (rng() - 0.5) * s.r * SCALE * 1.6;
    const py = sy + 30 + ((rng() * 320 + time * 260) % 320);
    ctx.moveTo(px, py);
    ctx.lineTo(px - 7, py + 17);
  }
  ctx.stroke();
}

// --- Landmarks -------------------------------------------------------
// The places pilots steer by. Each is painted from primitives in
// the same lantern-lit palette as the villages, with one animated
// tell: the lighthouse beam sweeps, the windmill turns with the
// ridge wind, the observatory slit glows, the bell tower lamp
// swings, the frozen lake mirrors the aurora, the post stones
// carry a lantern each. Passing one is announced by the game; the
// painting just has to be recognisable in a still frame.
function drawLandmark(ctx, world, cam, l, time) {
  const [sx, sy] = worldToScreen(cam, l.x, l.y);
  if (sx < -420 || sx > VIEW_W + 420) return;
  const rng = mulberry32(l.seed);
  const stone = '#22334f', stoneDark = '#16233a', snow = 'rgba(210,228,252,0.75)';

  if (l.kind === 'lighthouse') {
    const h = l.tall * SCALE * 0.82;
    // Tapered tower with postal-red bands.
    for (let i = 0; i < 5; i++) {
      const t0 = i / 5, t1 = (i + 1) / 5;
      const w0 = 30 - t0 * 13, w1 = 30 - t1 * 13;
      ctx.fillStyle = i % 2 ? '#b23a2e' : '#e6dcc4';
      ctx.beginPath();
      ctx.moveTo(sx - w0 / 2, sy - h * t0);
      ctx.lineTo(sx + w0 / 2, sy - h * t0);
      ctx.lineTo(sx + w1 / 2, sy - h * t1);
      ctx.lineTo(sx - w1 / 2, sy - h * t1);
      ctx.closePath(); ctx.fill();
    }
    // Lamp room + sweeping beam.
    const ly = sy - h - 12;
    ctx.fillStyle = stoneDark;
    ctx.fillRect(sx - 13, ly - 4, 26, 16);
    ctx.beginPath();
    ctx.moveTo(sx - 16, ly - 4); ctx.lineTo(sx, ly - 22); ctx.lineTo(sx + 16, ly - 4);
    ctx.closePath(); ctx.fill();
    const sweep = Math.sin(time * 0.55 + l.x * 0.001);
    const beamLen = 340;
    const beam = ctx.createLinearGradient(sx, ly + 4, sx + sweep * beamLen, ly + 26);
    beam.addColorStop(0, 'rgba(255,230,170,0.34)');
    beam.addColorStop(1, 'rgba(255,230,170,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(sx, ly + 4);
    ctx.lineTo(sx + sweep * beamLen, ly - 14);
    ctx.lineTo(sx + sweep * beamLen, ly + 62);
    ctx.closePath(); ctx.fill();
    lanternGlow(ctx, sx, ly + 4, 58, 0.65);
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath(); ctx.arc(sx, ly + 4, 6, 0, 7); ctx.fill();
    // Keeper's cottage at the foot.
    ctx.fillStyle = stoneDark;
    ctx.fillRect(sx + 22, sy - 26, 38, 26);
    ctx.fillStyle = '#31486e';
    ctx.beginPath();
    ctx.moveTo(sx + 18, sy - 26); ctx.lineTo(sx + 41, sy - 40); ctx.lineTo(sx + 64, sy - 26);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,100,0.95)';
    ctx.fillRect(sx + 36, sy - 19, 8, 10);
  } else if (l.kind === 'windmill') {
    const h = l.tall * SCALE * 0.8;
    ctx.fillStyle = stone;
    ctx.beginPath();
    ctx.moveTo(sx - 26, sy); ctx.lineTo(sx - 13, sy - h);
    ctx.lineTo(sx + 13, sy - h); ctx.lineTo(sx + 26, sy);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = snow; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx - 13, sy - h); ctx.lineTo(sx + 13, sy - h); ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,100,0.95)';
    ctx.fillRect(sx - 5, sy - h * 0.55, 10, 13);
    ctx.fillRect(sx - 4, sy - 22, 9, 22);
    // Four lattice sails, turning with the ridge wind's mood.
    const hubY = sy - h - 8;
    const angle = time * (0.5 + Math.abs(world.route.wind[1]) * 0.06) + l.x * 0.002;
    ctx.save();
    ctx.translate(sx, hubY);
    ctx.rotate(angle);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.strokeStyle = 'rgba(230,220,196,0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -62); ctx.stroke();
      ctx.fillStyle = 'rgba(230,220,196,0.34)';
      ctx.fillRect(2, -62, 17, 46);
      ctx.strokeStyle = 'rgba(230,220,196,0.55)';
      ctx.lineWidth = 1.1;
      for (let r = 0; r < 4; r++) {
        ctx.beginPath(); ctx.moveTo(2, -62 + r * 12); ctx.lineTo(19, -62 + r * 12); ctx.stroke();
      }
    }
    ctx.restore();
    ctx.fillStyle = '#c89b4f';
    ctx.beginPath(); ctx.arc(sx, hubY, 5, 0, 7); ctx.fill();
    lanternGlow(ctx, sx, sy - 30, 46, 0.35);
  } else if (l.kind === 'observatory') {
    const h = l.tall * SCALE * 0.62;
    ctx.fillStyle = stone;
    ctx.fillRect(sx - 44, sy - h, 88, h);
    ctx.fillStyle = stoneDark;
    ctx.fillRect(sx - 44, sy - h, 88, 7);
    // Dome with an open slit and a telescope silhouette.
    const domeY = sy - h;
    const dome = ctx.createLinearGradient(sx - 46, domeY, sx + 46, domeY);
    dome.addColorStop(0, '#3d5a80'); dome.addColorStop(0.5, '#5a7ca6'); dome.addColorStop(1, '#2c4266');
    ctx.fillStyle = dome;
    ctx.beginPath(); ctx.arc(sx, domeY, 46, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = snow; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, domeY, 46, Math.PI * 1.12, Math.PI * 1.55); ctx.stroke();
    ctx.fillStyle = '#0a1020';
    ctx.save();
    ctx.translate(sx, domeY);
    ctx.rotate(-0.5);
    ctx.fillRect(-7, -48, 14, 48);
    ctx.restore();
    ctx.strokeStyle = '#c89b4f'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx + 4, domeY - 6);
    ctx.lineTo(sx + 34, domeY - 40);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,100,0.95)';
    for (let i = 0; i < 3; i++) ctx.fillRect(sx - 32 + i * 26, sy - h + 16, 9, 12);
    lanternGlow(ctx, sx, sy - 14, 60, 0.3);
  } else if (l.kind === 'belltower') {
    const h = l.tall * SCALE * 0.84;
    ctx.fillStyle = stone;
    ctx.fillRect(sx - 17, sy - h, 34, h);
    ctx.fillStyle = stoneDark;
    for (let i = 0; i < 6; i++) ctx.fillRect(sx - 17, sy - h + 12 + i * (h / 6), 34, 2);
    // Belfry arch with the bell and a swinging lamp.
    const by = sy - h + 8;
    ctx.fillStyle = '#0d1526';
    ctx.beginPath();
    ctx.moveTo(sx - 12, by + 34); ctx.lineTo(sx - 12, by + 10);
    ctx.quadraticCurveTo(sx, by - 4, sx + 12, by + 10);
    ctx.lineTo(sx + 12, by + 34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c89b4f';
    ctx.beginPath();
    ctx.moveTo(sx - 8, by + 26);
    ctx.quadraticCurveTo(sx, by + 4, sx + 8, by + 26);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(sx - 9, by + 26, 18, 3.4);
    // Spire.
    ctx.fillStyle = '#31486e';
    ctx.beginPath();
    ctx.moveTo(sx - 22, by - 2); ctx.lineTo(sx, by - 44); ctx.lineTo(sx + 22, by - 2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = snow; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(sx - 22, by - 2); ctx.lineTo(sx, by - 44); ctx.stroke();
    const swing = Math.sin(time * 1.4 + l.x * 0.003) * 7;
    lanternGlow(ctx, sx + swing, sy - 34, 44, 0.5);
    ctx.fillStyle = '#ffcf8a';
    ctx.beginPath(); ctx.arc(sx + swing, sy - 34, 4, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,100,0.9)';
    ctx.fillRect(sx - 5, sy - h * 0.45, 10, 15);
  } else if (l.kind === 'frozenlake') {
    // A sheet of glass ice in a hollow, mirroring the aurora.
    const w = 300 + rng() * 120;
    const ice = ctx.createLinearGradient(sx - w / 2, sy, sx + w / 2, sy);
    ice.addColorStop(0, 'rgba(120,170,220,0.10)');
    ice.addColorStop(0.5, 'rgba(170,220,240,0.34)');
    ice.addColorStop(1, 'rgba(120,170,220,0.10)');
    ctx.fillStyle = ice;
    ctx.beginPath(); ctx.ellipse(sx, sy - 3, w / 2, 17, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(205,232,252,0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(sx, sy - 3, w / 2, 17, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    // Aurora reflection streaks, shimmering.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 7; i++) {
      const rx = sx - w / 2 + (i + 0.5) * (w / 7) + Math.sin(time * 1.3 + i * 2.1) * 9;
      const rl = 34 + rng() * 60;
      const g = ctx.createLinearGradient(rx, sy - 12, rx, sy + 12);
      g.addColorStop(0, 'rgba(62,242,176,0)');
      g.addColorStop(0.5, `rgba(62,242,176,${0.10 + 0.06 * Math.sin(time * 2 + i)})`);
      g.addColorStop(1, 'rgba(127,90,240,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx - 3, sy - 12, 6, 24);
      void rl;
    }
    ctx.restore();
    // Cracks in the ice.
    ctx.strokeStyle = 'rgba(230,244,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const cx0 = sx + (rng() - 0.5) * w * 0.7;
      ctx.beginPath();
      ctx.moveTo(cx0, sy - 8 + rng() * 12);
      ctx.lineTo(cx0 + (rng() - 0.5) * 70, sy - 6 + rng() * 12);
      ctx.lineTo(cx0 + (rng() - 0.5) * 110, sy - 4 + rng() * 10);
      ctx.stroke();
    }
  } else if (l.kind === 'standingstones') {
    // A ring of post stones, each hung with a lantern — the old
    // pilots' waymarks from before the docks were built.
    for (let i = 0; i < 6; i++) {
      const px = sx + (i - 2.5) * 44 + (rng() - 0.5) * 10;
      const gy = worldToScreen(cam, l.x + (i - 2.5) * 33, world.groundAt(l.x + (i - 2.5) * 33))[1];
      const sh = (30 + rng() * 26) * (i === 2 || i === 3 ? 1.35 : 1);
      ctx.fillStyle = stone;
      ctx.beginPath();
      ctx.moveTo(px - 11, gy);
      ctx.lineTo(px - 8, gy - sh);
      ctx.quadraticCurveTo(px, gy - sh - 7, px + 8, gy - sh);
      ctx.lineTo(px + 11, gy);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = snow; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px - 8, gy - sh);
      ctx.quadraticCurveTo(px, gy - sh - 7, px + 8, gy - sh);
      ctx.stroke();
      const flicker = 0.4 + 0.18 * Math.sin(time * 2.6 + i * 1.7);
      lanternGlow(ctx, px, gy - sh * 0.55, 34, flicker);
      ctx.fillStyle = '#ffcf8a';
      ctx.beginPath(); ctx.arc(px, gy - sh * 0.55, 3.2, 0, 7); ctx.fill();
    }
    void rng;
  }
  // Name plaque for tall landmarks, small and brass like the docks.
  if (l.tall > 0) {
    ctx.font = '600 11.5px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(237,226,200,0.66)';
    ctx.fillText(l.label.toUpperCase(), sx, sy + 24);
  }
}

export function drawWindRibbons(ctx, route, cam, time) {
  // Flowing ink ribbons in each wind band, direction and speed true
  // to the layer — the aiming information, drawn as weather.
  ctx.save();
  for (const [bandY, band] of [[95, 0], [235, 1], [400, 2]]) {
    const w = route.wind[band];
    const [, sy] = worldToScreen(cam, cam.x, bandY);
    if (sy < -30 || sy > VIEW_H + 30) continue;
    ctx.strokeStyle = 'rgba(190,220,245,0.16)';
    ctx.lineWidth = 1.6;
    for (let row = 0; row < 3; row++) {
      ctx.beginPath();
      for (let sx = -20; sx <= VIEW_W + 20; sx += 26) {
        const flow = (sx + time * w * 26) * 0.012 + row * 2.2 + band * 5;
        const yy = sy + row * 17 + Math.sin(flow) * 6;
        if (sx === -20) ctx.moveTo(sx, yy); else ctx.lineTo(sx, yy);
      }
      ctx.stroke();
    }
    // Arrowheads showing direction.
    ctx.fillStyle = 'rgba(190,220,245,0.30)';
    const dir = Math.sign(w) || 1;
    for (let i = 0; i < 5; i++) {
      const ax = ((i * 290 + time * w * 26) % (VIEW_W + 200) + VIEW_W + 200) % (VIEW_W + 200) - 100;
      const ay = sy + 17 + Math.sin((ax + time * w * 26) * 0.012 + 2.2 + band * 5) * 6;
      ctx.beginPath();
      ctx.moveTo(ax + dir * 9, ay);
      ctx.lineTo(ax - dir * 6, ay - 4.5);
      ctx.lineTo(ax - dir * 6, ay + 4.5);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

export function drawDropArc(ctx, cam, prediction, time) {
  if (!prediction) return;
  ctx.save();
  ctx.fillStyle = 'rgba(255,217,138,0.92)';
  let lastDrawn = null;
  prediction.points.forEach((p, i) => {
    const [sx, sy] = worldToScreen(cam, p.x, p.y);
    if (lastDrawn && Math.hypot(sx - lastDrawn[0], sy - lastDrawn[1]) < 30) return;
    lastDrawn = [sx, sy];
    const r = 2.3 + Math.sin(time * 6 - i * 0.7) * 0.7;
    ctx.beginPath(); ctx.arc(sx, sy, Math.max(1.2, r), 0, 7); ctx.fill();
  });
  // Landing marker: a stamped ring where the parcel will come down.
  const [lx, ly] = worldToScreen(cam, prediction.landingX, prediction.landingY);
  const pulse = 1 + Math.sin(time * 5) * 0.12;
  ctx.strokeStyle = 'rgba(255,217,138,0.95)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.ellipse(lx, ly - 2, 20 * pulse, 6 * pulse, 0, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(lx, ly - 26); ctx.lineTo(lx, ly - 10);
  ctx.stroke();
  ctx.restore();
}

export function drawParcel(ctx, cam, p, time) {
  const [sx, sy] = worldToScreen(cam, p.x, p.y);
  if (p.age > 0.5 && !p.landed) {
    // Canopy, swaying.
    const sway = Math.sin(time * 2.4 + p.x * 0.05) * 0.14;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(sway);
    ctx.fillStyle = '#c8452f';
    ctx.beginPath();
    ctx.arc(0, -13, 17, Math.PI, 0);
    ctx.quadraticCurveTo(8, -8, 0, -10);
    ctx.quadraticCurveTo(-8, -8, -17, -13);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(237,226,200,0.85)';
    ctx.beginPath(); ctx.arc(0, -13, 17, Math.PI * 1.32, Math.PI * 1.68); ctx.lineTo(0, -10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(230,225,210,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-15, -12); ctx.lineTo(-4, 2);
    ctx.moveTo(15, -12); ctx.lineTo(4, 2);
    ctx.moveTo(0, -11); ctx.lineTo(0, 2);
    ctx.stroke();
    ctx.restore();
  }
  // The parcel box with its string and stamp.
  ctx.fillStyle = '#a97c46';
  ctx.beginPath(); ctx.roundRect(sx - 7, sy + 1, 14, 11, 2); ctx.fill();
  ctx.strokeStyle = 'rgba(70,45,20,0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(sx - 7, sy + 6.5); ctx.lineTo(sx + 7, sy + 6.5);
  ctx.moveTo(sx, sy + 1); ctx.lineTo(sx, sy + 12);
  ctx.stroke();
  ctx.fillStyle = '#b23a2e';
  ctx.fillRect(sx + 2, sy + 2.5, 4, 4);
}

export function drawPlane(ctx, cam, plane, scarf, time) {
  const [sx, sy] = worldToScreen(cam, plane.x, plane.y);
  // Headlight cone ahead of the nose.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-plane.pitch);
  const beam = ctx.createLinearGradient(30, 0, 260, 0);
  beam.addColorStop(0, 'rgba(255,224,160,0.20)');
  beam.addColorStop(1, 'rgba(255,224,160,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(30, -2); ctx.lineTo(260, -46); ctx.lineTo(260, 52); ctx.lineTo(30, 4);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  // Scarf: verlet ribbon behind the pilot, drawn under the fuselage.
  if (scarf && scarf.length > 1) {
    ctx.strokeStyle = '#d94e41';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    scarf.forEach((p, i) => {
      const [px, py] = worldToScreen(cam, p.x, p.y);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,170,140,0.6)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-plane.pitch);
  const shake = plane.stalled ? Math.sin(time * 47) * 1.6 : 0;
  ctx.translate(0, shake);

  // Tail fin + rudder.
  ctx.fillStyle = '#7e3b2c';
  ctx.beginPath();
  ctx.moveTo(-26, -2); ctx.lineTo(-38, -17); ctx.lineTo(-30, -18); ctx.lineTo(-20, -5);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#96602e';
  ctx.beginPath();
  ctx.moveTo(-24, 2); ctx.lineTo(-40, 7); ctx.lineTo(-38, 11); ctx.lineTo(-22, 7);
  ctx.closePath(); ctx.fill();

  // Fuselage: warm varnished wood, specular top edge.
  const body = ctx.createLinearGradient(0, -11, 0, 11);
  body.addColorStop(0, '#c07a44');
  body.addColorStop(0.45, '#9a5c30');
  body.addColorStop(1, '#6e3f20');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-30, -3);
  ctx.quadraticCurveTo(-12, -11, 12, -10);
  ctx.quadraticCurveTo(30, -8, 34, -1);
  ctx.quadraticCurveTo(30, 7, 10, 9);
  ctx.quadraticCurveTo(-16, 10, -30, 4);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,170,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-26, -5); ctx.quadraticCurveTo(-4, -11, 24, -7);
  ctx.stroke();
  // Postal stripe + roundel.
  ctx.fillStyle = '#b23a2e';
  ctx.fillRect(-18, 1, 34, 4);
  ctx.fillStyle = '#ede2c8';
  ctx.beginPath(); ctx.arc(-8, -3, 5.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#b23a2e';
  ctx.beginPath(); ctx.arc(-8, -3, 3.2, 0, 7); ctx.fill();

  // Parcel sacks under the belly — one per parcel still aboard.
  for (let i = 0; i < Math.min(plane.parcels, 6); i++) {
    const px = -12 + i * 7;
    ctx.fillStyle = i % 2 ? '#8a6134' : '#a97c46';
    ctx.beginPath(); ctx.roundRect(px, 8, 6.5, 7, 2); ctx.fill();
  }
  // Sky-hook trailing below the tail when deployed.
  if (plane.hookOut) {
    ctx.strokeStyle = '#c89b4f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-24, 6); ctx.quadraticCurveTo(-34, 20, -27, 27);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(-25, 25, 4.5, 0.4, 4.6); ctx.stroke();
  }

  // Lower wing, struts, upper wing.
  ctx.fillStyle = '#8a4a34';
  ctx.beginPath(); ctx.roundRect(-6, 7, 30, 5, 2.5); ctx.fill();
  ctx.strokeStyle = '#3a2818';
  ctx.lineWidth = 2;
  for (const fx of [0, 12]) {
    ctx.beginPath();
    ctx.moveTo(fx, 8); ctx.lineTo(fx + 3, -14);
    ctx.moveTo(fx + 12, 8); ctx.lineTo(fx + 3, -14);
    ctx.stroke();
  }
  const wing = ctx.createLinearGradient(0, -20, 0, -12);
  wing.addColorStop(0, '#b4663f');
  wing.addColorStop(1, '#7e4530');
  ctx.fillStyle = wing;
  ctx.beginPath(); ctx.roundRect(-10, -19, 40, 6.5, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,170,0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-8, -18.4); ctx.lineTo(28, -18.4); ctx.stroke();

  // Rime ice creeping over the wings.
  if (plane.ice > 0.03) {
    ctx.fillStyle = `rgba(214,236,255,${0.25 + plane.ice * 0.65})`;
    const rng = mulberry32(42);
    for (let i = 0; i < 26 * plane.ice; i++) {
      const px = -10 + rng() * 40;
      const py = -19 + rng() * 6;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + 2.5, py - 3 - rng() * 4 * plane.ice);
      ctx.lineTo(px + 5, py);
      ctx.closePath(); ctx.fill();
    }
    ctx.beginPath(); ctx.roundRect(-10, -20.5, 40, 3.4, 1.7); ctx.fill();
  }

  // Cockpit + pilot with goggles.
  ctx.fillStyle = '#241708';
  ctx.beginPath(); ctx.ellipse(2, -10, 9, 4.6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(3, -15, 5.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#5a3a20';
  ctx.beginPath(); ctx.arc(3, -17.5, 5.6, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#1c2739';
  ctx.fillRect(3, -17, 6.5, 3.4);
  ctx.strokeStyle = '#c89b4f';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(4.5, -16.6, 4.4, 2.8);

  // Engine cowling + blurred propeller.
  ctx.fillStyle = '#4c3423';
  ctx.beginPath(); ctx.roundRect(28, -8, 9, 15, 3); ctx.fill();
  const blur = 0.25 + plane.throttle * 0.5;
  ctx.fillStyle = `rgba(220,225,235,${blur})`;
  ctx.beginPath(); ctx.ellipse(39, 0, 3.2, 21, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(60,44,28,0.85)';
  const bladeA = time * (14 + plane.throttle * 40);
  for (const off of [0, Math.PI]) {
    ctx.save();
    ctx.translate(39, 0);
    ctx.rotate(bladeA + off);
    ctx.beginPath(); ctx.roundRect(-1.6, -20, 3.2, 19, 1.6); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#c89b4f';
  ctx.beginPath(); ctx.arc(39, 0, 3.4, 0, 7); ctx.fill();

  // Landing skis.
  ctx.strokeStyle = '#3a2818';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-2, 10); ctx.lineTo(-4, 17);
  ctx.moveTo(14, 10); ctx.lineTo(16, 17);
  ctx.stroke();
  ctx.strokeStyle = '#6e4a28';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-14, 18); ctx.quadraticCurveTo(18, 19, 26, 14);
  ctx.stroke();

  // Lantern on the tail.
  lanternGlow(ctx, -34, -14, 30, 0.5);
  ctx.fillStyle = '#ffcf8a';
  ctx.beginPath(); ctx.arc(-34, -14, 3, 0, 7); ctx.fill();

  ctx.restore();
}

export function drawParticles(ctx, cam, particles) {
  for (const p of particles) {
    const [sx, sy] = worldToScreen(cam, p.x, p.y);
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color.replace('A', (a * (p.alpha ?? 1)).toFixed(3));
    ctx.beginPath(); ctx.arc(sx, sy, p.r * (p.grow ? (2 - a) : 1), 0, 7); ctx.fill();
  }
}

export function drawGrainAndVignette(ctx, time) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.16;
  const pat = ctx.createPattern(grain(), 'repeat');
  ctx.translate((time * 37) % 256, (time * 53) % 256);
  ctx.fillStyle = pat;
  ctx.fillRect(-256, -256, VIEW_W + 512, VIEW_H + 512);
  ctx.restore();
  const v = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  v.addColorStop(0, 'rgba(4,6,14,0)');
  v.addColorStop(1, 'rgba(4,6,14,0.42)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

export { lanternGlow };
