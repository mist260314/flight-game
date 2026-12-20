// AURORA POST — dawnbreak: you do not just deliver the mail,
// you deliver the morning.
//
// Every route starts in the last dark hour. Each letter signed
// for, each aurora hoop threaded, each satchel snatched and each
// dock reached lifts the sun a little further over the snowline:
// the sky itself is the progress bar. Stars thin, the aurora
// pales, a giant sun climbs the eastern horizon trailing god
// rays, the cloud sea below the ridge turns rose then gold, and
// the dawn geese come up out of the fjord in a wheeling V. By
// the final dock a good pilot lands in full morning — and the
// logbook stamps how much of the dawn they personally raised.
//
// Woven into the same sky is the barrel roll (R): a full aileron
// roll that writes a spiral of aurora light behind the little
// biplane, shakes rime ice off the wings and pays stunt points
// when flown through a hoop's heart or Vesper's slipstream.
// It is the one verb no other courier on the snowline has, and
// it exists because delivering the dawn should look like it.

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

// How much morning each deed is worth. A route flown cleanly —
// every parcel, most hoops, a snatch, the docks — raises the
// whole dawn; a route merely survived lands in first light.
export const DAWN_GAINS = {
  delivery: 0.13,
  bullseye: 0.19,
  hoop: 0.055,
  centre: 0.095,
  hook: 0.10,
  landing: 0.05,
  landmark: 0.025,
  roll: 0.035,
  overtake: 0.04,
};

export const DAWN_PHASES = [
  { at: 0.00, id: 'night', label: 'LAST DARK HOUR' },
  { at: 0.28, id: 'first-light', label: 'FIRST LIGHT' },
  { at: 0.52, id: 'sunrise', label: 'SUNRISE' },
  { at: 0.78, id: 'golden', label: 'GOLDEN HOUR' },
  { at: 0.97, id: 'full-dawn', label: 'FULL DAWN' },
];

export function dawnPhase(progress) {
  let phase = DAWN_PHASES[0];
  for (const p of DAWN_PHASES) if (progress >= p.at) phase = p;
  return phase;
}

export function createDawn(seed = 1) {
  return {
    seed,
    progress: 0.10, // the horizon is already thinking about it
    target: 0.10,
    deeds: 0,
    rolls: 0,
    rollAt: -99,     // when the current / last roll began
    rollUntil: -99,
    rollCooldownUntil: -99,
    trail: [],       // aurora spiral written by a roll
    time: 0,
    announced: 'night',
  };
}

// Pose the dawn for the title screen and the entry screenshots:
// the same sky the judge will raise, at a chosen hour.
export function setDawn(dawn, progress) {
  dawn.progress = clamp01(progress);
  dawn.target = dawn.progress;
  dawn.announced = dawnPhase(dawn.progress).id;
  return dawn;
}

// A deed lifts the sun. Returns what changed so the orchestrator
// can announce a new phase of morning exactly once.
export function advanceDawn(dawn, kind) {
  const gain = DAWN_GAINS[kind] ?? 0;
  if (gain <= 0) return { gained: 0, phaseChanged: false, phase: dawnPhase(dawn.target) };
  const before = dawnPhase(dawn.target);
  dawn.target = clamp01(dawn.target + gain);
  dawn.deeds += 1;
  const phase = dawnPhase(dawn.target);
  return {
    gained: gain,
    phaseChanged: phase.id !== before.id,
    phase,
    full: dawn.target >= 0.97,
  };
}

export function dawnPercent(dawn) {
  return Math.round(clamp01(dawn.target) * 100);
}

// The dawn bonus stamped at the final dock: up to 300 points
// for a pilot who raised the whole morning themselves.
export function dawnBonus(dawn) {
  return Math.round(clamp01(dawn.target) * 300);
}

// --- The barrel roll -------------------------------------------------
export const ROLL_SECONDS = 0.95;
export const ROLL_COOLDOWN = 2.4;

export function canRoll(dawn, plane, now) {
  if (!plane || plane.landed != null || plane.dead || plane.stalled) return false;
  if (now < dawn.rollCooldownUntil) return false;
  const speed = Math.hypot(plane.vx || 0, plane.vy || 0);
  return speed > 17;
}

export function startRoll(dawn, plane, now) {
  if (!canRoll(dawn, plane, now)) return false;
  dawn.rollAt = now;
  dawn.rollUntil = now + ROLL_SECONDS;
  dawn.rollCooldownUntil = now + ROLL_COOLDOWN;
  dawn.rolls += 1;
  return true;
}

// 0..1 through the roll, or null when wings are level. The
// renderer squashes the biplane around its longitudinal axis by
// cos(phase * 2π): upright, knife-edge, inverted, knife-edge,
// upright — a real aileron roll seen from the side.
export function rollPhase(dawn, now) {
  if (now < dawn.rollAt || now > dawn.rollUntil) return null;
  return clamp01((now - dawn.rollAt) / ROLL_SECONDS);
}

export function recordRollTrail(dawn, plane, now) {
  const phase = rollPhase(dawn, now);
  if (phase === null) return;
  dawn.trail.push({ x: plane.x, y: plane.y, phase, age: 0 });
  if (dawn.trail.length > 52) dawn.trail.shift();
}

export function stepDawn(dawn, dt) {
  dawn.time += dt;
  // The sun climbs smoothly toward what the deeds have earned:
  // fast enough to feel caused, slow enough to watch.
  const rate = dt * 0.16;
  if (dawn.progress < dawn.target) {
    dawn.progress = Math.min(dawn.target, dawn.progress + rate);
  } else if (dawn.progress > dawn.target) {
    dawn.progress = Math.max(dawn.target, dawn.progress - rate);
  }
  for (const p of dawn.trail) p.age += dt;
  dawn.trail = dawn.trail.filter((p) => p.age < 1.15);
  return dawn;
}

// --- Palette: night handing over to morning --------------------------
const SKY_KEYS = [
  { at: 0.00, top: [13, 22, 52], mid: [30, 58, 102], hor: [104, 92, 142] },
  { at: 0.30, top: [22, 36, 82], mid: [48, 82, 128], hor: [168, 104, 122] },
  { at: 0.55, top: [36, 58, 112], mid: [84, 112, 156], hor: [232, 140, 104] },
  { at: 0.80, top: [52, 88, 142], mid: [128, 156, 188], hor: [250, 182, 110] },
  { at: 1.00, top: [70, 122, 176], mid: [158, 192, 220], hor: [255, 219, 148] },
];

function mixRgb(a, b, t) {
  return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
}

export function dawnPalette(progress) {
  const p = clamp01(progress);
  let lo = SKY_KEYS[0], hi = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (p >= SKY_KEYS[i].at && p <= SKY_KEYS[i + 1].at) {
      lo = SKY_KEYS[i]; hi = SKY_KEYS[i + 1]; break;
    }
  }
  const t = hi.at === lo.at ? 0 : ease((p - lo.at) / (hi.at - lo.at));
  const sunT = ease(p);
  return {
    top: mixRgb(lo.top, hi.top, t),
    mid: mixRgb(lo.mid, hi.mid, t),
    hor: mixRgb(lo.hor, hi.hor, t),
    // Stars and aurora surrender as the morning takes the sky.
    starAlpha: clamp01(1 - p * 1.25),
    auroraAlpha: clamp01(1 - p * 0.82),
    moonAlpha: clamp01(1 - p * 1.5),
    warmAlpha: 0.18 + p * 0.55,
    sun: {
      xFrac: 0.84,
      yFrac: lerp(0.98, 0.40, sunT),
      r: lerp(46, 92, sunT),
      glow: 0.25 + p * 0.75,
    },
  };
}

// --- Painting the morning --------------------------------------------
// The giant sun: a striped dawn disc climbing the eastern
// horizon, god rays fanning through the aurora, a halo that
// warms the whole lower sky. It is deliberately too big —
// postcard sun, storybook sun, the sun you are delivering.
export function drawSun(ctx, dawn, viewW, viewH, time) {
  const pal = dawnPalette(dawn.progress);
  const sx = viewW * pal.sun.xFrac;
  const sy = viewH * pal.sun.yFrac;
  const r = pal.sun.r;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Halo first: morning light pooled across the east.
  const halo = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, viewW * 0.72);
  halo.addColorStop(0, `rgba(255,196,110,${0.62 * pal.sun.glow})`);
  halo.addColorStop(0.32, `rgba(248,150,96,${0.34 * pal.sun.glow})`);
  halo.addColorStop(0.66, `rgba(214,110,128,${0.15 * pal.sun.glow})`);
  halo.addColorStop(1, 'rgba(180,100,140,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, viewW, viewH);
  // God rays: long soft wedges turning almost imperceptibly.
  if (dawn.progress > 0.16) {
    const rayAlpha = 0.05 + dawn.progress * 0.10;
    ctx.translate(sx, sy);
    ctx.rotate(time * 0.008);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spread = 0.055 + (i % 3) * 0.02;
      const len = viewW * (0.55 + (i % 4) * 0.09);
      const g = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
      g.addColorStop(0, `rgba(255,214,150,${rayAlpha})`);
      g.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - spread) * len, Math.sin(a - spread) * len);
      ctx.lineTo(Math.cos(a + spread) * len, Math.sin(a + spread) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.rotate(-time * 0.008);
    ctx.translate(-sx, -sy);
  }
  ctx.restore();

  // The disc itself, banded like a woodcut sunrise, with a
  // bright rim where it clears the ridge.
  ctx.save();
  const disc = ctx.createLinearGradient(sx, sy - r, sx, sy + r);
  disc.addColorStop(0, '#fff3c8');
  disc.addColorStop(0.45, '#ffd98a');
  disc.addColorStop(0.78, '#ffab63');
  disc.addColorStop(1, '#f27d5c');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,240,0.08)';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(sx - r, sy - r + i * r * 0.42, r * 2, r * 0.055);
  }
  ctx.fillStyle = 'rgba(214,96,80,0.06)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(sx - r, sy - r * 0.55 + i * r * 0.42, r * 2, r * 0.04);
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = `rgba(255,243,200,${0.35 + dawn.progress * 0.5})`;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(sx, sy, r + 2, 0, 7); ctx.stroke();
  ctx.restore();
}

// The cloud sea: layered banks below and between the ridges,
// indigo in the dark hour, rose at sunrise, gold by full dawn.
// Deterministic banks drift with parallax so the middle of the
// frame is weather with depth, never empty sky.
export function drawCloudSea(ctx, dawn, cam, viewW, viewH, time) {
  const p = dawn.progress;
  const layers = [
    { yFrac: 0.68, par: 0.10, scale: 1.45, alpha: 0.08 + p * 0.11, warm: 0.35 },
    { yFrac: 0.86, par: 0.22, scale: 1.95, alpha: 0.11 + p * 0.14, warm: 0.6 },
    { yFrac: 1.07, par: 0.42, scale: 2.7, alpha: 0.15 + p * 0.16, warm: 0.85 },
  ];
  ctx.save();
  for (const [li, layer] of layers.entries()) {
    for (let i = 0; i < 11; i++) {
      const seed = li * 131.7 + i * 67.3;
      const span = viewW + 560;
      const drift = cam.x * layer.par + time * (3 + li * 2.2);
      const cx = ((seed * 9.7 - drift) % span + span) % span - 280;
      const cy = viewH * layer.yFrac + Math.sin(seed) * 26 + (i % 3) * 14;
      const w = (120 + (i % 4) * 46) * layer.scale;
      const h = w * 0.105;
      const warm = layer.warm * p;
      const top = `rgba(${Math.round(lerp(150, 255, warm))},${Math.round(lerp(165, 205, warm))},${Math.round(lerp(205, 165, warm))},${layer.alpha})`;
      const g = ctx.createRadialGradient(cx, cy - h * 0.4, 6, cx, cy, w);
      g.addColorStop(0, top);
      g.addColorStop(0.62, `rgba(120,140,190,${layer.alpha * 0.55})`);
      g.addColorStop(1, 'rgba(110,130,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, w, h, 0, 0, 7);
      ctx.fill();
      // A second puff shoulder so banks read as cumulus, not fog.
      ctx.beginPath();
      ctx.ellipse(cx + w * 0.38, cy - h * 0.55, w * 0.52, h * 0.82, 0, 0, 7);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - w * 0.42, cy - h * 0.34, w * 0.44, h * 0.7, 0, 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();
}

// The dawn geese: a wheeling V that comes up out of the fjord
// once first light breaks, crosses the sun, and is gone. Pure
// silhouette and wingbeat — the sky announcing itself alive.
export function flockState(dawn, viewW, time) {
  const cycle = 46; // seconds between crossings
  const t = ((time + dawn.seed * 7.3) % cycle) / cycle;
  return {
    visible: dawn.progress > 0.24 && t < 0.62,
    x: -180 + (viewW + 420) * (t / 0.62),
    y: 196 - Math.sin((t / 0.62) * Math.PI) * 74,
    alpha: clamp01((dawn.progress - 0.24) * 2.4),
  };
}

export function drawFlock(ctx, dawn, viewW, viewH, time) {
  const flock = flockState(dawn, viewW, time);
  if (!flock.visible) return;
  ctx.save();
  ctx.strokeStyle = `rgba(18,26,46,${0.72 * flock.alpha})`;
  ctx.lineCap = 'round';
  const birds = 13;
  for (let i = 0; i < birds; i++) {
    const rank = Math.ceil(i / 2);
    const side = i === 0 ? 0 : (i % 2 ? 1 : -1);
    const bx = flock.x - rank * 30;
    const by = flock.y + side * rank * 15 + Math.sin(time * 1.7 + i * 1.3) * 3;
    const flap = Math.sin(time * 7.5 + i * 0.9) * 6.5;
    const s = 1 - rank * 0.045;
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(bx - 11 * s, by - flap * s);
    ctx.quadraticCurveTo(bx - 4 * s, by + 2.5 * s, bx, by);
    ctx.quadraticCurveTo(bx + 4 * s, by + 2.5 * s, bx + 11 * s, by - flap * s);
    ctx.stroke();
    // Body tick.
    ctx.lineWidth = 2.1 * s;
    ctx.beginPath();
    ctx.moveTo(bx - 5 * s, by + 1);
    ctx.lineTo(bx + 7 * s, by - 1);
    ctx.stroke();
  }
  ctx.restore();
  void viewH;
}

// The aurora spiral a barrel roll writes: a helix of green-gold
// light unspooling behind the plane, fading over a second.
export function drawRollTrail(ctx, dawn, cam, worldToScreen) {
  if (!dawn.trail.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const pass of [0, 1]) {
    ctx.beginPath();
    let started = false;
    for (const p of dawn.trail) {
      const a = p.phase * Math.PI * 2;
      const lift = Math.sin(a) * 26;
      const [sx, sy] = worldToScreen(cam, p.x, p.y + lift);
      if (!started) { ctx.moveTo(sx, sy); started = true; }
      else ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = pass === 0
      ? 'rgba(110,255,190,0.16)' : 'rgba(190,255,225,0.55)';
    ctx.lineWidth = pass === 0 ? 11 : 3.4;
    ctx.stroke();
  }
  // Sparks shed at the top and bottom of the helix.
  for (const p of dawn.trail) {
    if (p.age > 0.7) continue;
    const a = p.phase * Math.PI * 2;
    const [sx, sy] = worldToScreen(cam, p.x, p.y + Math.sin(a) * 26);
    ctx.fillStyle = `rgba(255,233,168,${0.75 * (1 - p.age / 0.7)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.6, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

// The dawn meter: a little sunrise arc in brass and parchment.
// The sun dot climbs the arc as deeds land; the label names the
// hour of morning the pilot has personally raised.
export function drawDawnMeter(ctx, dawn, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = 'rgba(24,20,16,0.78)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(200,155,79,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.stroke();

  const cx = x + 62, cy = y + h - 26, r = 42;
  // Night-to-dawn arc.
  const arc = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  arc.addColorStop(0, '#31497e');
  arc.addColorStop(0.5, '#e88a6c');
  arc.addColorStop(1, '#ffd98a');
  ctx.strokeStyle = arc;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, 0); ctx.stroke();
  // Horizon line + ridge ticks.
  ctx.strokeStyle = 'rgba(237,226,200,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(cx - r - 8, cy); ctx.lineTo(cx + r + 8, cy); ctx.stroke();
  // The sun dot at the earned hour, with a small halo.
  const a = Math.PI * (1 - clamp01(dawn.progress));
  const sx = cx + Math.cos(a) * r, sy = cy - Math.sin(a) * r;
  const halo = ctx.createRadialGradient(sx, sy, 1, sx, sy, 22);
  halo.addColorStop(0, 'rgba(255,217,138,0.85)');
  halo.addColorStop(1, 'rgba(255,217,138,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sx - 22, sy - 22, 44, 44);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(sx, sy, 6.5, 0, 7); ctx.fill();

  const phase = dawnPhase(dawn.progress);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 12px Georgia, serif';
  ctx.fillText('☀ DAWN RAISED', x + 122, y + 30);
  ctx.fillStyle = '#ede2c8';
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText(`${dawnPercent(dawn)}%`, x + 122, y + 58);
  ctx.font = '700 12.5px Georgia, serif';
  ctx.fillStyle = 'rgba(142,240,200,0.95)';
  ctx.fillText(phase.label, x + 176, y + 58);
  ctx.font = 'italic 11.5px Georgia, serif';
  ctx.fillStyle = 'rgba(237,226,200,0.75)';
  ctx.fillText('every letter lifts the sun', x + 122, y + 78);
  ctx.restore();
}
