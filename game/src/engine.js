// AURORA POST — flight engine (pure logic, no DOM).
//
// A little mail biplane over a snowbound night. The flight model is
// deliberately honest for a 2D game: pitch rotates the nose, thrust
// fights drag, lift grows with airspeed, gravity always wins an
// argument, and if you haul the nose up too slowly the wing stalls —
// worse when rime ice has been building on it in the storm cloud.
// Wind lives in altitude layers, so a parachute parcel bends through
// each band on its way down; the dotted arc you aim with is the same
// integrator that flies the parcel, never a lie.
//
// On top of the core model the engine now also answers the questions
// a postmaster asks mid-flight: which wind band am I in, how hard is
// the gust breathing, how far will the lamp oil take me, how good
// was that dock approach, and what is this delivery worth at the
// current combo. All pure functions, all unit-tested.
//
// Units: metres, seconds. y grows upward; the ground ridge is a
// function of x supplied by world.js.

export const TAU = Math.PI * 2;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

// --- Wind bands --------------------------------------------------------
// Wind in three altitude bands (m/s, + blows toward +x). Later
// routes reverse bands against each other, which is where the
// aiming gets interesting: a parcel can be carried east up high,
// then west through the middle, then east again near the snow.
export const WIND_BANDS = [
  { index: 0, name: 'Valley Air',   floor: 0,   ceiling: 140 },
  { index: 1, name: 'Ridge Wind',   floor: 140, ceiling: 320 },
  { index: 2, name: 'Aurora Drift', floor: 320, ceiling: Infinity },
];

export function windBandAt(y) {
  if (y < WIND_BANDS[1].floor) return WIND_BANDS[0];
  if (y < WIND_BANDS[2].floor) return WIND_BANDS[1];
  return WIND_BANDS[2];
}

export function windAt(y, route) {
  return route.wind[windBandAt(y).index];
}

// Gusts breathe on two slow sines so the plane is never quite on
// rails, but never unfair either: amplitude scales with difficulty.
export function gustAt(x, time, gust) {
  return (Math.sin(time * 0.7 + x * 0.004) * 2.2
    + Math.sin(time * 1.9 + x * 0.011) * 0.7) * gust;
}

export const DIFFICULTIES = {
  calm:    { label: 'Calm Post',    gust: 0.4, iceRate: 0.55, hull: 100, oil: 100 },
  breezy:  { label: 'Breezy Post',  gust: 1.0, iceRate: 1.0,  hull: 100, oil: 92 },
  tempest: { label: 'Tempest Post', gust: 1.7, iceRate: 1.5,  hull: 85,  oil: 84 },
};

export function createPlane(route, difficulty) {
  const d = DIFFICULTIES[difficulty] || DIFFICULTIES.breezy;
  return {
    x: route.start.x, y: route.start.y,
    vx: 34, vy: 0,
    pitch: 0,            // radians, + nose up
    throttle: 0.55,      // 0..1
    oil: d.oil, hull: d.hull,
    parcels: route.startParcels,
    ice: 0,              // 0..1 rime ice on the wing
    stalled: false,
    landed: null,        // dock id while parked
    hookOut: false,
    dead: false,
    inThermal: 0,        // 0..1 thermal strength this step
    inStorm: 0,          // 0..1 storm cover this step
    gustNow: 0,          // m/s of gust this step, for HUD/sound
    scraped: -99,        // time of last ground scrape
  };
}

// Stall speed rises with cargo and with ice: a loaded, frosted wing
// lets go much earlier, which is the whole risk of the high route.
export function stallSpeed(plane) {
  return 15 + plane.parcels * 0.9 + plane.ice * 11;
}

export function airspeed(plane, route) {
  const wx = windAt(plane.y, route);
  return Math.hypot(plane.vx - wx, plane.vy);
}

// How close the wing is to letting go, 0 (comfortable) .. 1 (stall).
// The HUD stall warning and the warning beep both read this, so
// they can never disagree with the physics.
export function stallMargin(plane, route) {
  const speed = airspeed(plane, route);
  const stall = stallSpeed(plane);
  return clamp(1 - (speed - stall) / 14, 0, 1);
}

// Lamp-oil range at the current throttle, in kilometres of still
// air. A planning number, not a promise: headwinds eat it.
export function oilRangeKm(plane) {
  const burnPerSec = 0.55 + Math.max(plane.throttle, 0.35) * 1.5;
  const seconds = plane.oil / burnPerSec;
  const cruise = 30 + plane.throttle * 16; // m/s typical ground speed
  return (seconds * cruise) / 1000;
}

// Ice state in postmaster's words, for the HUD and the logbook.
export function iceState(plane) {
  if (plane.ice < 0.04) return { label: 'CLEAR WING', level: 0 };
  if (plane.ice < 0.3) return { label: 'LIGHT RIME', level: 1 };
  if (plane.ice < 0.62) return { label: 'RIME BUILDING', level: 2 };
  if (plane.ice < 0.9) return { label: 'HEAVY ICE', level: 3 };
  return { label: 'WING ICED SOLID', level: 4 };
}

// One physics step. input: {pitch:-1..1, throttle:-1..1}
// env: {route, groundAt(x), thermals:[{x,r,strength,top}],
//       stormAt(x,y)->0..1, time, gust, iceRate}
export function stepPlane(plane, input, env, dt) {
  const route = env.route;
  if (plane.dead) return plane;
  if (plane.landed) {
    // Parked on a dock: throttle up to roll off the end and fly.
    plane.throttle = clamp(plane.throttle + input.throttle * dt * 0.8, 0, 1);
    plane.inThermal = 0;
    plane.inStorm = 0;
    plane.gustNow = 0;
    if (plane.throttle > 0.72) {
      plane.landed = null;
      plane.vx = 26; plane.vy = 2.5; plane.pitch = 0.12;
    }
    return plane;
  }

  plane.gustNow = gustAt(plane.x, env.time, env.gust);
  const wx = windAt(plane.y, route) + plane.gustNow;
  const relVx = plane.vx - wx;
  const speed = Math.hypot(relVx, plane.vy);
  const stall = stallSpeed(plane);
  plane.stalled = speed < stall && plane.pitch > 0.18;

  // Pitch authority fades at low speed; a stalled wing drops its nose.
  const authority = clamp(speed / 34, 0.25, 1.15);
  plane.pitch += input.pitch * 1.55 * authority * dt;
  if (plane.stalled) plane.pitch -= 1.15 * dt;
  // Gentle weathervane stability toward the velocity vector.
  const velAngle = Math.atan2(plane.vy, Math.max(relVx, 1));
  plane.pitch += clamp(velAngle - plane.pitch, -1, 1) * 0.55 * dt;
  plane.pitch = clamp(plane.pitch, -1.05, 0.95);

  plane.throttle = clamp(plane.throttle + input.throttle * dt * 0.85, 0, 1);
  const thrust = plane.oil > 0 ? plane.throttle * 21 : 0;
  if (plane.oil > 0) plane.oil = Math.max(0, plane.oil - dt * (0.55 + plane.throttle * 1.5));

  const dirX = Math.cos(plane.pitch), dirY = Math.sin(plane.pitch);
  // Lift acts perpendicular to the wing, scaled by speed squared and
  // ruined by ice; drag opposes motion and grows in a dive or climb.
  const liftK = plane.stalled ? 0.004 : 0.0165 * (1 - plane.ice * 0.45);
  const lift = liftK * speed * speed;
  const drag = 0.0016 * speed * speed + Math.abs(Math.sin(plane.pitch)) * 1.6
    + plane.parcels * 0.05; // a full belly is not free

  let ax = dirX * thrust - (relVx / Math.max(speed, 1)) * drag - dirY * lift * 0.92;
  let ay = dirY * thrust - (plane.vy / Math.max(speed, 1)) * drag + dirX * lift - 9.8;

  // Thermals: warm columns over chimneys and geothermal vents. They
  // lift the plane and melt rime ice — the reward for flying low.
  let inThermal = 0;
  for (const t of env.thermals) {
    const dx = plane.x - t.x;
    if (Math.abs(dx) < t.r && plane.y < t.top) {
      const k = (1 - Math.abs(dx) / t.r) * t.strength;
      ay += k * 13;
      inThermal = Math.max(inThermal, k);
    }
  }
  plane.inThermal = inThermal;

  // Icing: storm cloud and high cold air grow rime; thermals and low
  // warm air shed it.
  const storm = env.stormAt(plane.x, plane.y);
  const cold = plane.y > 330 ? (plane.y - 330) / 260 : 0;
  plane.ice = clamp(
    plane.ice + (storm * 0.085 + cold * 0.02) * env.iceRate * dt
      - inThermal * 0.16 * dt - (plane.y < 150 ? 0.012 * dt : 0),
    0, 1,
  );
  plane.inStorm = storm;

  plane.vx += ax * dt;
  plane.vy += ay * dt;
  plane.vx = clamp(plane.vx, -14, 72);
  plane.vy = clamp(plane.vy, -46, 34);
  plane.x += plane.vx * dt;
  plane.y += plane.vy * dt;
  plane.x = clamp(plane.x, 30, route.length - 30);
  if (plane.y > 640) { plane.y = 640; plane.vy = Math.min(plane.vy, 0); }

  // Ground contact: a scrape, not always a crash. Fast or steep
  // arrivals cost hull; slow flat ones just bounce and slow you.
  const ground = env.groundAt(plane.x);
  if (plane.y < ground + 4) {
    plane.y = ground + 4;
    const impact = -plane.vy;
    if (impact > 7 || speed > 46) {
      plane.hull -= (impact - 5) * 4 + Math.max(0, speed - 42);
      plane.vy = Math.abs(plane.vy) * 0.32;
      plane.vx *= 0.62;
      plane.scraped = env.time;
    } else {
      plane.vy = Math.max(plane.vy, 1.2);
      plane.vx *= 0.985;
    }
    if (plane.hull <= 0) { plane.hull = 0; plane.dead = true; }
  }
  return plane;
}

// --- Parachute parcels -------------------------------------------------
// A dropped parcel keeps the plane's velocity, opens its canopy after
// half a second, then sinks at ~5 m/s while each wind band pushes it.
// The canopy sways as it sinks — the sway is part of the integrator,
// so predictDrop (which runs the identical code) stays honest.

export function createParcel(plane) {
  return {
    x: plane.x, y: plane.y - 3,
    vx: plane.vx, vy: plane.vy - 1,
    age: 0, landed: false, grade: null,
    swayPhase: (plane.x * 0.37) % TAU, // deterministic per drop point
  };
}

export function stepParcel(p, route, groundAt, dt) {
  if (p.landed) return p;
  p.age += dt;
  const wx = windAt(p.y, route);
  const canopy = p.age > 0.5;
  const sinkTarget = canopy ? -5.2 : -26;
  p.vy += (sinkTarget - p.vy) * Math.min(1, dt * (canopy ? 2.4 : 0.7));
  p.vx += (wx - p.vx) * Math.min(1, dt * (canopy ? 0.85 : 0.12));
  // Pendulum sway under the canopy, damped as it settles.
  const sway = canopy
    ? Math.sin(p.age * 2.1 + p.swayPhase) * 1.35 * Math.exp(-p.age * 0.12)
    : 0;
  p.x += (p.vx + sway) * dt;
  p.y += p.vy * dt;
  const g = groundAt(p.x);
  if (p.y <= g + 1) { p.y = g + 1; p.landed = true; }
  return p;
}

export function predictDrop(plane, route, groundAt) {
  const p = createParcel(plane);
  const points = [{ x: p.x, y: p.y }];
  for (let i = 0; i < 4800 && !p.landed; i++) {
    stepParcel(p, route, groundAt, 1 / 120);
    if (i % 16 === 0) points.push({ x: p.x, y: p.y });
  }
  points.push({ x: p.x, y: p.y });
  return { points, landingX: p.x, landingY: p.y };
}

// Grade a landing against a target mailbox zone.
export function gradeDrop(landingX, target) {
  const d = Math.abs(landingX - target.x);
  if (d <= target.r * 0.38) return { grade: 'BULLSEYE', points: 300, delivered: true };
  if (d <= target.r) return { grade: 'DELIVERED', points: 180, delivered: true };
  if (d <= target.r * 2.1) return { grade: 'NEARLY', points: 60, delivered: false };
  return { grade: 'LOST IN SNOW', points: 0, delivered: false };
}

// Combo scoring: consecutive deliveries, hook snatches and feather
// arrivals multiply. The multiplier is capped so one lucky streak
// cannot bury a whole route's par.
export const COMBO_MAX = 5;
export function comboPoints(base, combo) {
  return base * clamp(combo, 1, COMBO_MAX);
}
export function nextCombo(combo, success) {
  return success ? Math.min(combo + 1, COMBO_MAX) : 1;
}

// --- Sky-hook express ---------------------------------------------------
// Outposts with no runway hang a mail satchel from a sagging cable.
// Fly through the catch window low and fast with the hook out and the
// pouch is yours — plus its weight, instantly, mid-climb.

export function hookCatch(plane, line) {
  if (line.taken || !plane.hookOut) return false;
  const dx = plane.x - line.x;
  const dy = plane.y - line.y;
  return Math.abs(dx) < 13 && dy > -9 && dy < 7 && plane.vx > 17;
}

// How close the plane is to a hook window, for the approach prompt
// and the ready-chime: 0 far away, 1 inside the window.
export function hookProximity(plane, line) {
  if (line.taken) return 0;
  const dx = Math.abs(plane.x - line.x);
  const dy = Math.abs(plane.y - line.y);
  return clamp(1 - Math.hypot(dx, dy * 1.6) / 320, 0, 1);
}

// --- Dock landing -------------------------------------------------------
// A good arrival is slow, level and gentle. Returns 'landed',
// 'hard' (bounce + damage) or null (not over a dock).

export function tryLand(plane, dock) {
  if (Math.abs(plane.x - dock.x) > dock.half) return null;
  if (Math.abs(plane.y - dock.y) > 7) return null;
  const gentle = plane.vy > -6.5 && plane.vx > 6 && plane.vx < 40
    && Math.abs(plane.pitch) < 0.34;
  if (gentle) return 'landed';
  if (plane.vy <= -6.5 || Math.abs(plane.pitch) >= 0.34) return 'hard';
  return null;
}

// Score the approach itself, 0..1: centred on the deck, level,
// gentle sink, sensible speed. Drives the landing bonus tiers so a
// greased arrival pays more than a merely survivable one.
export function approachQuality(plane, dock) {
  const centre = 1 - clamp(Math.abs(plane.x - dock.x) / dock.half, 0, 1);
  const level = 1 - clamp(Math.abs(plane.pitch) / 0.34, 0, 1);
  const sink = 1 - clamp(Math.abs(plane.vy + 1.6) / 6.5, 0, 1);
  const speed = 1 - clamp(Math.abs(plane.vx - 22) / 22, 0, 1);
  return clamp(centre * 0.3 + level * 0.3 + sink * 0.25 + speed * 0.15, 0, 1);
}

export function landingBonus(quality) {
  if (quality >= 0.82) return { label: 'FEATHER ARRIVAL', points: 150 };
  if (quality >= 0.58) return { label: 'SMOOTH ARRIVAL', points: 100 };
  return { label: 'LANDED', points: 60 };
}

export function routeGrade(score, par) {
  if (score >= par * 1.25) return 'S';
  if (score >= par) return 'A';
  if (score >= par * 0.72) return 'B';
  if (score >= par * 0.45) return 'C';
  return 'D';
}

export const ACHIEVEMENTS = [
  { id: 'first-post', name: 'First Post', hint: 'Deliver your first parcel' },
  { id: 'bullseye', name: 'Threading the Chimney', hint: 'Land a bullseye drop' },
  { id: 'hook', name: 'Sky-Hook Express', hint: 'Snatch a satchel without landing' },
  { id: 'frost', name: 'Frostbitten', hint: 'Fly with a fully iced wing and live' },
  { id: 'melt', name: 'Warm Chimneys', hint: 'Melt a full coat of ice in a thermal' },
  { id: 'gentle', name: 'Feather Arrival', hint: 'Land with barely a bump' },
  { id: 'night-owl', name: 'Night Owl', hint: 'Finish the Tempest Crown route' },
  { id: 'postmaster', name: 'Postmaster of the Snowline', hint: 'Earn an S on every route' },
  { id: 'aurora-witness', name: 'Aurora Witness', hint: 'Deliver a parcel under a full aurora flare' },
  { id: 'shooting-star', name: 'Shooting Star Post', hint: 'Deliver or snatch while a meteor crosses' },
];
