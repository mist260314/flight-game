// AURORA POST — the living sky: aurora weather, shooting stars and
// layered snowfall.
//
// The sky is not a backdrop in this game, it is a clock and a mood
// ring. The aurora breathes on a slow cycle — when it flares, the
// whole country is lit emerald and a delivery made under a strong
// flare earns the Aurora Witness commendation. Shooting stars cross
// on a seeded schedule, so the title screen, the screenshots and a
// replay all see the same sky. Snow falls in three parallax layers
// whose density follows the storm cells: fly into a cell and the
// air itself thickens, which is the player's first warning that
// rime ice is coming before the gauge ever moves.
//
// Everything here is deterministic given a seed and a time step:
// stepSky advances plain data, drawSkyExtras only paints it. That
// keeps the module testable headlessly, like the flight engine.

import { mulberry32, clamp, lerp } from './engine.js';

// --- Aurora cycle ------------------------------------------------------
// A slow swell (period ~47 s) layered with a faster shimmer (~11 s).
// Storm cloud dims the curtains: inside a cell you are under the
// weather, not under the aurora.
export function auroraIntensity(time, storm = 0) {
  const swell = 0.5 + 0.5 * Math.sin(time * (Math.PI * 2 / 47) + 1.3);
  const shimmer = 0.5 + 0.5 * Math.sin(time * (Math.PI * 2 / 11) + Math.sin(time * 0.21) * 2.2);
  const clear = clamp(1 - storm * 0.82, 0.08, 1);
  return clamp((0.24 + swell * 0.52 + shimmer * 0.24) * clear, 0, 1);
}

// The palette drifts emerald -> teal -> violet as the cycle turns,
// so a long route never sits under quite the same sky twice.
export function auroraPalette(time) {
  const phase = (Math.sin(time * 0.043 + 0.7) + 1) / 2; // 0..1, very slow
  const stops = [
    [62, 242, 176],   // emerald
    [64, 216, 205],   // teal
    [96, 170, 244],   // arctic blue
    [150, 110, 246],  // violet
  ];
  const pos = phase * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(pos));
  const t = pos - i;
  const mix = (a, b) => Math.round(lerp(a, b, t));
  const [r, g, b] = [0, 1, 2].map((k) => mix(stops[i][k], stops[i + 1][k]));
  return { r, g, b, css: (a) => `rgba(${r},${g},${b},${a})` };
}

// A delivery counts as "under a flare" above this intensity.
export const AURORA_FLARE = 0.78;

// --- Snowfall ----------------------------------------------------------
// Three layers: far motes (slow, tiny), mid flakes, near flakes
// (fast, large, slightly blurred by alpha). Density is driven by
// storm cover and altitude — high cold air carries more snow.
export const SNOW_LAYERS = [
  { count: 90,  speed: 16, size: 1.1, alpha: 0.35, drift: 0.35 },
  { count: 70,  speed: 30, size: 1.9, alpha: 0.55, drift: 0.7 },
  { count: 44,  speed: 52, size: 3.1, alpha: 0.8,  drift: 1.25 },
];

export function snowDensity(storm, altitude) {
  const high = clamp((altitude - 260) / 380, 0, 1) * 0.35;
  return clamp(0.34 + storm * 0.85 + high, 0.2, 1.35);
}

function makeFlake(rng, layer, w, h) {
  return {
    x: rng() * w,
    y: rng() * h,
    layer,
    phase: rng() * Math.PI * 2,
    sway: 6 + rng() * 16,
    spin: 0.6 + rng() * 1.6,
  };
}

// --- Shooting stars ----------------------------------------------------
// Seeded schedule: a meteor every 9–26 s of clear sky. Each one
// carries a head, a fading tail of stored points and a short life.
export function nextMeteorDelay(rng) {
  return 9 + rng() * 17;
}

export function spawnMeteor(rng, w, h) {
  const fromLeft = rng() < 0.72;
  const angle = (fromLeft ? 1 : -1) * (0.32 + rng() * 0.3); // radians below horizontal
  const speed = 620 + rng() * 420;
  return {
    x: fromLeft ? rng() * w * 0.45 : w * (0.55 + rng() * 0.45),
    y: 30 + rng() * h * 0.3,
    vx: Math.cos(angle) * speed * (fromLeft ? 1 : -1),
    vy: Math.abs(Math.sin(angle)) * speed,
    life: 0,
    maxLife: 0.9 + rng() * 0.7,
    trail: [],
  };
}

export function stepMeteor(m, dt) {
  m.life += dt;
  m.trail.unshift({ x: m.x, y: m.y });
  if (m.trail.length > 26) m.trail.pop();
  m.x += m.vx * dt;
  m.y += m.vy * dt;
  return m.life < m.maxLife;
}

// --- Sky state ---------------------------------------------------------
export function createSky(seed, w = 1280, h = 720) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const flakes = [];
  SNOW_LAYERS.forEach((layer, li) => {
    for (let i = 0; i < layer.count; i++) flakes.push(makeFlake(rng, li, w, h));
  });
  return {
    seed,
    w, h,
    rng,
    flakes,
    meteors: [],
    meteorTimer: 4 + rng() * 8,
    meteorsSeen: 0,
    intensity: 0,
    density: 0.4,
    time: 0,
  };
}

// env: {storm: 0..1, altitude: metres, wind: m/s at the plane}
export function stepSky(sky, dt, env = {}) {
  sky.time += dt;
  const storm = env.storm ?? 0;
  const altitude = env.altitude ?? 300;
  const wind = env.wind ?? 0;
  sky.intensity = auroraIntensity(sky.time, storm);
  sky.density = snowDensity(storm, altitude);

  // Snow: fall, sway, ride the wind a little, wrap around the frame.
  for (const f of sky.flakes) {
    const layer = SNOW_LAYERS[f.layer];
    f.phase += dt * f.spin;
    f.y += layer.speed * (0.75 + sky.density * 0.45) * dt;
    f.x += (Math.sin(f.phase) * f.sway + wind * 7 * layer.drift) * dt;
    if (f.y > sky.h + 6) { f.y = -6; f.x = sky.rng() * sky.w; }
    if (f.x > sky.w + 8) f.x = -8;
    if (f.x < -8) f.x = sky.w + 8;
  }

  // Meteors only cross a reasonably clear sky.
  sky.meteorTimer -= dt;
  if (sky.meteorTimer <= 0) {
    if (storm < 0.45) {
      sky.meteors.push(spawnMeteor(sky.rng, sky.w, sky.h));
      sky.meteorsSeen += 1;
    }
    sky.meteorTimer = nextMeteorDelay(sky.rng);
  }
  sky.meteors = sky.meteors.filter((m) => stepMeteor(m, dt));
  return sky;
}

// True while a meteor is visibly crossing — deliveries and hook
// snatches made in that window earn the Shooting Star commendation.
export function meteorActive(sky) {
  return sky.meteors.some((m) => m.life > 0.08 && m.life < m.maxLife * 0.92);
}

// --- Painting ----------------------------------------------------------
// Drawn between the base sky and the country: aurora glow wash,
// meteors behind the ridges, snow in front of everything except UI
// (drawSnow is called separately, late, by the orchestrator).
export function drawAuroraGlow(ctx, sky, w, h) {
  if (sky.intensity < 0.3) return;
  const pal = auroraPalette(sky.time);
  const strength = (sky.intensity - 0.3) * 0.32;
  const g = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  g.addColorStop(0, pal.css(strength));
  g.addColorStop(0.55, pal.css(strength * 0.42));
  g.addColorStop(1, pal.css(0));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h * 0.62);
  // A brighter core band that wanders with the shimmer.
  const coreY = h * (0.16 + 0.05 * Math.sin(sky.time * 0.37));
  const core = ctx.createLinearGradient(0, coreY - 70, 0, coreY + 90);
  core.addColorStop(0, pal.css(0));
  core.addColorStop(0.5, pal.css(strength * 0.55));
  core.addColorStop(1, pal.css(0));
  ctx.fillStyle = core;
  ctx.fillRect(0, coreY - 70, w, 160);
  ctx.restore();
}

export function drawMeteors(ctx, sky) {
  if (!sky.meteors.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  for (const m of sky.meteors) {
    const fade = Math.sin(Math.PI * clamp(m.life / m.maxLife, 0, 1));
    // Tail: stored points, thinning and dimming backwards.
    for (let i = 1; i < m.trail.length; i++) {
      const t = i / m.trail.length;
      ctx.strokeStyle = `rgba(210,232,255,${(fade * (1 - t) * 0.75).toFixed(3)})`;
      ctx.lineWidth = 2.6 * (1 - t) + 0.4;
      ctx.beginPath();
      ctx.moveTo(m.trail[i - 1].x, m.trail[i - 1].y);
      ctx.lineTo(m.trail[i].x, m.trail[i].y);
      ctx.stroke();
    }
    // Head with a small halo.
    const halo = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 16);
    halo.addColorStop(0, `rgba(255,250,230,${0.95 * fade})`);
    halo.addColorStop(0.35, `rgba(190,224,255,${0.4 * fade})`);
    halo.addColorStop(1, 'rgba(190,224,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(m.x - 16, m.y - 16, 32, 32);
    ctx.fillStyle = `rgba(255,252,240,${fade})`;
    ctx.beginPath(); ctx.arc(m.x, m.y, 2.1, 0, 7); ctx.fill();
  }
  ctx.restore();
}

export function drawSnow(ctx, sky) {
  const visible = clamp(sky.density, 0, 1.35);
  ctx.save();
  for (const f of sky.flakes) {
    const layer = SNOW_LAYERS[f.layer];
    // Density gates how much of each layer is on show: the far
    // layer always snows a little, the near layer only in weather.
    const gate = f.layer === 0 ? 0.45 : f.layer === 1 ? 0.72 : 1.0;
    if (visible < gate && (f.phase * 7.13) % 1 > visible / gate) continue;
    const twinkle = 0.75 + 0.25 * Math.sin(f.phase * 2.3);
    ctx.fillStyle = `rgba(232,240,252,${(layer.alpha * twinkle).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(f.x, f.y, layer.size, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

// One-call convenience for the orchestrator's background pass.
export function drawSkyExtras(ctx, sky, w, h) {
  drawAuroraGlow(ctx, sky, w, h);
  drawMeteors(ctx, sky);
}
