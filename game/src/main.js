// AURORA POST — game orchestration: screens, input, particles, the
// scarf, and the postal bookkeeping that turns a flight into a route.

import {
  createPlane, stepPlane, airspeed, predictDrop, createParcel, stepParcel,
  gradeDrop, hookCatch, hookProximity, tryLand, approachQuality, landingBonus,
  comboPoints, nextCombo, routeGrade, DIFFICULTIES, clamp, lerp,
} from './engine.js';
import { ROUTES, generateRoute, landmarkNear } from './world.js';
import {
  createSky, stepSky, drawSkyExtras, drawSnow, meteorActive, AURORA_FLARE,
} from './sky.js';
import {
  VIEW_W, VIEW_H, SCALE, drawSky, drawCountry, drawWindRibbons, drawDropArc,
  drawParcel, drawPlane, drawParticles, drawGrainAndVignette, worldToScreen,
  drawHoops, drawRivalTrail, drawSlipstream,
} from './render.js';
import {
  createRace, stepRival, stepRaceBookkeeping, threadHoops,
  hoopsThreaded, nextHoop, slipstreamLabel, raceSummary, VESPER_LINES,
} from './rival.js';
import { drawHUD, drawTitle, drawLogbook, drawResults, drawPaused, formatTime } from './ui.js';
import { PostSound } from './sound.js';
import {
  createEventDirector, stepEvents, eventModifiers, onEventDelivery,
  drawEventOverlay,
} from './aurora-events.js';
import {
  createDawn, setDawn, advanceDawn, stepDawn, dawnPercent,
  dawnBonus, startRoll, rollPhase, recordRollTrail,
  drawSun, drawCloudSea, drawFlock, drawRollTrail, drawDawnMeter,
} from './dawnbreak.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const sound = new PostSound();
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const store = {
  get(k, fallback) {
    try { return JSON.parse(localStorage.getItem(`aurora-post:${k}`)) ?? fallback; }
    catch { return fallback; }
  },
  set(k, v) { try { localStorage.setItem(`aurora-post:${k}`, JSON.stringify(v)); } catch { /* private mode */ } },
};

const game = {
  screen: 'title', // title | flying | results | logbook
  routeIndex: 0,
  difficulty: store.get('difficulty', 'breezy'),
  unlocked: store.get('unlocked', 0),
  best: store.get('best', {}),
  achievements: store.get('achievements', {}),
  world: null, plane: null, sky: null,
  cam: { x: 600, y: 300 },
  keys: new Set(),
  parcelsInAir: [], particles: [], popups: [],
  scarf: [], contrail: [],
  score: 0, combo: 1, delivered: 0, hooksCaught: 0, landings: 0,
  time: 0, aiming: false, prediction: null, prompt: null,
  speedKmh: 0, difficultyLabel: '', result: null,
  stallBeepAt: 0, thunderAt: 0, flash: 0, shake: 0,
  wasIced: false, finished: false,
  race: null, racePos: null, slipStrength: 0, slipLabel: '',
  dawn: null,
  hoopsThreadedCount: 0, hoopsTotal: 0,
  vesperLine: '', vesperLineAt: -99,
  pointer: { active: false, down: false, x: 0, y: 0, at: -99 },
  prevPlane: null, slipSoundAt: -99, lastOvertakes: 0,
};

function loadRoute(index) {
  game.world = generateRoute(ROUTES[index]);
  game.plane = createPlane(ROUTES[index], game.difficulty);
  game.sky = createSky(ROUTES[index].seed, VIEW_W, VIEW_H);
  // Night happenings: the same route seed deals the same sequence of
  // surges, festivals, meteor windows and urgent postmarks.
  game.events = createEventDirector((ROUTES[index].seed || 1) + 7919, {
    villages: game.world.targets.map((t) => t.village),
  });
  // The Vesper race: she starts a wingspan ahead, in sight from
  // the first second, her aurora hoops strung down her line.
  game.race = createRace(ROUTES[index], game.world.groundAt);
  // Dawnbreak: the route starts in the last dark hour and every
  // deed lifts the sun. The title screen poses it at sunrise.
  game.dawn = createDawn(ROUTES[index].seed);
  if (game.screen === 'title' || game.screen === 'logbook') setDawn(game.dawn, 0.82);
  game.racePos = { place: 2, gap: -118, label: '2nd · 118 m back' };
  game.slipStrength = 0;
  game.slipLabel = '';
  game.hoopsThreadedCount = 0;
  game.hoopsTotal = game.race.hoops.length;
  game.vesperLine = VESPER_LINES.start;
  game.vesperLineAt = 0;
  game.prevPlane = null;
  game.lastOvertakes = 0;
  game.landmarksPassed = 0;
  game.hookChimed = false;
  game.wasInThermalIce = false;
  game.difficultyLabel = DIFFICULTIES[game.difficulty].label;
  game.parcelsInAir = [];
  game.particles = [];
  game.popups = [];
  game.score = 0; game.combo = 1; game.delivered = 0;
  game.hooksCaught = 0; game.landings = 0;
  game.time = 0; game.aiming = false; game.prediction = null;
  game.finished = false; game.wasIced = false;
  game.cam = { x: game.plane.x + 160, y: game.plane.y };
  resetScarf();
}

function resetScarf() {
  game.scarf = [];
  for (let i = 0; i < 7; i++) {
    game.scarf.push({ x: game.plane.x - 4 - i * 3.2, y: game.plane.y + 8, px: game.plane.x - 4 - i * 3.2, py: game.plane.y + 8 });
  }
}

function unlock(id) {
  if (game.achievements[id]) return;
  game.achievements[id] = true;
  store.set('achievements', game.achievements);
  popup(VIEW_W / 2, 120, '✦ COMMENDATION EARNED ✦', '#ffd98a', 20);
}

function popup(x, y, text, color = '#ffd98a', size = 22) {
  game.popups.push({ x, y, text, color, size, life: 1.6 });
}

function burst(x, y, n, color, speed = 26, r = 3, alpha = 0.9) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    game.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 8,
      r: r * (0.6 + Math.random() * 0.8), color, alpha,
      life: 0.7 + Math.random() * 0.7, maxLife: 1.4, grow: true,
    });
  }
}

// Dawnbreak bookkeeping: a deed lifts the sun, a new hour of
// morning is announced once, in gold, over the whole sky.
function liftDawn(kind) {
  if (!game.dawn) return;
  const r = advanceDawn(game.dawn, kind);
  if (r.phaseChanged) {
    popup(VIEW_W / 2, 116, `☀ ${r.phase.label} — DAWN ${dawnPercent(game.dawn)}%`, '#ffe9a8', 27);
    sound.auroraChime();
    burst(game.plane.x + 120, game.plane.y + 60, 30, 'rgba(255,217,138,A)', 42, 3.2);
  }
}

// The barrel roll (R): a full aileron roll writing an aurora
// spiral, shaking rime off the wing. Stunt points, a breath of
// dawn, and Vesper's professional respect.
function tryRoll() {
  if (game.screen !== 'flying' || !game.dawn || game.paused) return;
  if (!startRoll(game.dawn, game.plane, game.time)) return;
  const pts = comboPoints(90, game.combo);
  game.score += pts;
  game.plane.ice = Math.max(0, game.plane.ice - 0.45);
  game.plane.vy += 2.4;
  liftDawn('roll');
  sound.gustWhoosh(0.9);
  sound.hoop(false);
  popup(VIEW_W / 2, 170, `BARREL ROLL +${pts} · ICE SHAKEN LOOSE`, '#8ef0c8', 23);
  game.vesperLine = '“Show-off. …Again.” — Vesper, on the wireless';
  game.vesperLineAt = game.time;
}

// --- Input ---------------------------------------------------------------
const DIFFS = ['calm', 'breezy', 'tempest'];
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  game.keys.add(e.code);
  sound.ensure();

  if (game.screen === 'title') {
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
      const i = Number(e.code.slice(-1)) - 1;
      game.routeIndex = i; loadRoute(i); // every post road is open
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      const d = DIFFS.indexOf(game.difficulty) + (e.code === 'ArrowRight' ? 1 : -1);
      game.difficulty = DIFFS[clamp(d, 0, 2)];
      store.set('difficulty', game.difficulty);
      loadRoute(game.routeIndex);
    }
    if (e.code === 'KeyL') game.screen = 'logbook';
    if (e.code === 'Enter' || e.code === 'Space') startFlight();
  } else if (game.screen === 'logbook') {
    if (e.code === 'KeyL' || e.code === 'Escape') game.screen = 'title';
  } else if (game.screen === 'flying') {
    if (e.code === 'Space' && !game.plane.landed && game.plane.parcels > 0) game.aiming = true;
    if (e.code === 'KeyH' && !game.plane.landed) {
      game.plane.hookOut = !game.plane.hookOut;
      popup(VIEW_W / 2, VIEW_H - 110, game.plane.hookOut ? 'SKY-HOOK OUT' : 'SKY-HOOK IN', '#ede2c8', 17);
    }
    if (e.code === 'KeyR') tryRoll();
    if (e.code === 'KeyP') game.paused = !game.paused;
    if (e.code === 'KeyM') { sound.setMuted(!sound.muted); popup(VIEW_W / 2, 90, sound.muted ? 'SOUND OFF' : 'SOUND ON', '#ede2c8', 16); }
    if (e.code === 'Escape' && game.paused) { game.paused = false; game.screen = 'title'; loadRoute(game.routeIndex); }
  } else if (game.screen === 'results') {
    if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') {
      game.screen = 'title';
      loadRoute(game.routeIndex);
    }
  }
});
addEventListener('keyup', (e) => {
  game.keys.delete(e.code);
  if (e.code === 'Space' && game.screen === 'flying' && game.aiming) {
    game.aiming = false;
    dropParcel();
  }
});
// Pointer flight: mouse and touch fly the same plane. Move the
// pointer and the nose follows its altitude; hold to aim the
// drop arc, release to let the parcel go. On the title screen
// the cards and posting buttons are clickable, and clicking the
// selected route takes off. Keyboard pilots lose nothing.
function pointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * VIEW_W,
    y: (e.clientY - rect.top) / rect.height * VIEW_H,
  };
}
canvas.addEventListener('pointermove', (e) => {
  const p = pointerPos(e);
  game.pointer = { ...game.pointer, active: true, x: p.x, y: p.y, at: game.time + titleTime };
});
canvas.addEventListener('pointerdown', (e) => {
  sound.ensure();
  const p = pointerPos(e);
  game.pointer = { active: true, down: true, x: p.x, y: p.y, at: game.time + titleTime };
  if (game.screen === 'title') {
    for (let i = 0; i < ROUTES.length; i++) {
      const x = 64 + i * 272, y = 268;
      if (p.x >= x && p.x <= x + 252 && p.y >= y && p.y <= y + 168) {
        if (game.routeIndex === i) startFlight();
        else { game.routeIndex = i; loadRoute(i); }
        return;
      }
    }
    DIFFS.forEach((d, i) => {
      const x = 88 + i * 168;
      if (p.x >= x && p.x <= x + 152 && p.y >= 518 && p.y <= 554) {
        game.difficulty = d;
        store.set('difficulty', d);
        loadRoute(game.routeIndex);
      }
    });
    if (p.x >= 896 && p.x <= 1216 && p.y >= 472 && p.y <= 668) game.screen = 'logbook';
  } else if (game.screen === 'logbook') {
    game.screen = 'title';
  } else if (game.screen === 'flying' && !game.plane.landed && game.plane.parcels > 0) {
    game.aiming = true;
  } else if (game.screen === 'results') {
    game.screen = 'title';
    loadRoute(game.routeIndex);
  }
});
canvas.addEventListener('pointerup', () => {
  game.pointer.down = false;
  if (game.screen === 'flying' && game.aiming) {
    game.aiming = false;
    dropParcel();
  }
});
canvas.addEventListener('dblclick', () => { tryRoll(); });
canvas.addEventListener('pointerleave', () => {
  game.pointer.active = false;
  game.pointer.down = false;
});

function startFlight() {
  loadRoute(game.routeIndex);
  game.screen = 'flying';
  game.paused = false;
  popup(VIEW_W / 2, 150, ROUTES[game.routeIndex].name.toUpperCase(), '#ffd98a', 30);
}

function dropParcel() {
  const plane = game.plane;
  if (plane.parcels <= 0 || plane.landed) return;
  plane.parcels -= 1;
  const p = createParcel(plane);
  game.parcelsInAir.push(p);
  sound.drop();
  setTimeout(() => sound.canopy(), 480);
}

// --- Simulation ------------------------------------------------------------
function step(dt) {
  const { plane, world } = game;
  const route = world.route;
  game.time += dt;

  const input = {
    pitch: (game.keys.has('ArrowUp') ? 1 : 0) - (game.keys.has('ArrowDown') ? 1 : 0),
    throttle: (game.keys.has('KeyW') ? 1 : 0) - (game.keys.has('KeyS') ? 1 : 0),
  };
  // Pointer steering: the nose chases the pointer's altitude,
  // and the throttle eases itself to a cruise the wing likes.
  // Any pitch key overrides instantly — hands on keys win.
  if (game.pointer.active && input.pitch === 0 && !plane.landed) {
    const pointerWorldY = game.cam.y + (VIEW_H * 0.58 - game.pointer.y) / SCALE;
    input.pitch = clamp((pointerWorldY - plane.y) / 85, -1, 1);
    if (input.throttle === 0) {
      input.throttle = clamp((0.68 - plane.throttle) * 3, -1, 1);
    }
  }
  game.prevPlane = { x: plane.x, y: plane.y };

  const wasLanded = plane.landed;
  const prevVy = plane.vy, prevHull = plane.hull;
  stepPlane(plane, input, {
    route,
    groundAt: world.groundAt,
    thermals: world.thermals,
    stormAt: world.stormAt,
    time: game.time,
    gust: DIFFICULTIES[game.difficulty].gust,
    iceRate: DIFFICULTIES[game.difficulty].iceRate,
  }, dt);
  if (wasLanded && !plane.landed) {
    popup(VIEW_W / 2, VIEW_H - 110, 'AIRBORNE', '#ede2c8', 17);
  }
  if (plane.hull < prevHull - 1) {
    sound.scrape();
    game.shake = Math.min(10, (prevHull - plane.hull) * 0.5);
    burst(plane.x, plane.y, 16, 'rgba(220,232,250,A)', 30, 3.4);
    game.combo = 1;
  }

  game.speedKmh = airspeed(plane, route) * 3.6;

  // The Vesper race, stepped with the flight: she flies her
  // line, hoops grade your crossing, her slipstream pulls.
  if (game.race && !plane.dead) {
    stepRival(game.race.rival, plane, route, game.race.hoops,
      world.groundAt, game.time, dt, game.difficulty);
    const { pos, slip } = stepRaceBookkeeping(game.race, plane, game.time, dt);
    game.racePos = pos;
    game.slipStrength = slip.active ? slip.strength : 0;
    game.slipLabel = slipstreamLabel(game.slipStrength);
    if (game.race.overtakes !== game.lastOvertakes) {
      game.lastOvertakes = game.race.overtakes;
      sound.overtake(true);
      liftDawn('overtake');
      popup(VIEW_W / 2, 150, 'PAST VESPER — 1st', '#8ef0c8', 24);
    }
    if (slip.active && !plane.landed) {
      // Drag falls away in her churned air: a real surge, capped
      // so it is a slingshot past her, not a rocket.
      plane.vx = Math.min(plane.vx + slip.strength * 10.5 * dt, 66);
      if (game.time - game.slipSoundAt > 3.2) {
        game.slipSoundAt = game.time;
        sound.slipstream(slip.strength);
      }
      if (Math.random() < dt * 22) {
        burst(plane.x - 18, plane.y, 1, 'rgba(170,255,238,A)', 12, 2.2, 0.55);
      }
    }
    if (game.race.vesperLine !== game.vesperLine) {
      game.vesperLine = game.race.vesperLine;
      game.vesperLineAt = game.time;
    }
    // Aurora hoops: crossing-graded, combo-feeding, gust-giving.
    if (!plane.landed && game.prevPlane) {
      for (const ev of threadHoops(game.race.hoops, game.prevPlane, plane)) {
        if (ev.grade === 'missed') {
          popup(VIEW_W / 2, 196, 'HOOP MISSED BY A WINGSPAN', '#aab6d4', 16);
          continue;
        }
        const pts = comboPoints(ev.points, game.combo);
        game.score += pts;
        game.combo = nextCombo(game.combo, true);
        plane.vx = Math.min(plane.vx + ev.boost, 68);
        plane.vy += ev.grade === 'centre' ? 2.2 : 1.1;
        game.hoopsThreadedCount = hoopsThreaded(game.race.hoops);
        liftDawn(ev.grade === 'centre' ? 'centre' : 'hoop');
        sound.hoop(ev.grade === 'centre');
        if (game.combo > 2) sound.comboUp(game.combo);
        burst(ev.hoop.x, ev.hoop.y, ev.grade === 'centre' ? 42 : 28,
          'rgba(142,240,200,A)', 40, 3.2);
        burst(ev.hoop.x, ev.hoop.y, 16, 'rgba(255,217,138,A)', 30, 2.6);
        popup(VIEW_W / 2, 170,
          ev.grade === 'centre'
            ? `HOOP HEART +${pts} · GUST UNDER THE WING`
            : `AURORA HOOP +${pts}`,
          ev.grade === 'centre' ? '#ffe9a8' : '#8ef0c8',
          ev.grade === 'centre' ? 25 : 22);
        if (ev.grade === 'centre') {
          game.vesperLine = VESPER_LINES.centre;
          game.vesperLineAt = game.time;
        }
      }
    }
  }
  // The living sky: aurora cycle, seeded meteors, layered snow
  // whose density follows the storm the plane is actually in.
  stepSky(game.sky, dt, {
    storm: plane.inStorm || 0,
    altitude: plane.y,
    wind: route.wind[plane.y < 140 ? 0 : plane.y < 320 ? 1 : 2],
  });
  // Dawnbreak: the sun climbs toward what the deeds earned, and
  // a roll in progress writes its aurora spiral.
  if (game.dawn) {
    stepDawn(game.dawn, dt);
    recordRollTrail(game.dawn, plane, game.time);
  }
  // Advance the night's happenings and let them touch the flight:
  // a surge band the wing is riding lends lift and clears rime.
  if (game.events) {
    const openVillages = world.targets.filter((t) => !t.done).map((t) => t.village);
    const notices = stepEvents(game.events, dt, {
      planeY: plane.y,
      landed: !!plane.landed,
      targetsRemaining: openVillages.length,
      openVillages,
    });
    for (const notice of notices) {
      if (notice.type === 'expired') {
        popup(VIEW_W / 2, 196, 'URGENT POSTMARK MISSED — NO PENALTY', '#ff9a7a', 16);
      }
    }
    const mods = eventModifiers(game.events, { planeY: plane.y, landed: !!plane.landed });
    if (!plane.landed && !plane.dead) {
      plane.vy += mods.liftAccel * dt;
      if (mods.iceMelt > 0) plane.ice = Math.max(0, plane.ice - mods.iceMelt * dt);
    }
    game.eventLabels = mods.labels;
  }
  sound.update(plane.throttle, airspeed(plane, route), !plane.landed,
    game.sky.intensity * (route.weather?.aurora ?? 1), plane.gustNow || 0);
  if (Math.abs(plane.gustNow || 0) > 3.4 && Math.random() < dt * 0.7) {
    sound.gustWhoosh(Math.abs(plane.gustNow) / 4);
  }
  if (plane.inStorm > 0.35 && plane.ice < 0.98) sound.iceCrackle(game.time);
  const melting = plane.inThermal > 0.25 && plane.ice > 0.05;
  if (melting && !game.wasInThermalIce) sound.steam();
  game.wasInThermalIce = melting;

  // Landmarks: passing one rings the checkpoint bell and pays a
  // small navigation bonus — the old pilots' waymarks still earn.
  const landmark = landmarkNear(world.landmarks || [], plane);
  if (landmark && !plane.landed) {
    landmark.passed = true;
    game.landmarksPassed += 1;
    game.score += 40;
    liftDawn('landmark');
    sound.landmarkBell();
    popup(VIEW_W / 2, 132, `${landmark.label.toUpperCase()} · +40`, 'rgba(237,226,200,0.95)', 17);
  }

  if (plane.stalled && game.time - game.stallBeepAt > 0.55) {
    game.stallBeepAt = game.time;
    sound.stall();
  }
  if (plane.ice > 0.92) game.wasIced = true;
  if (game.wasIced && plane.ice < 0.08) { unlock('frost'); unlock('melt'); game.wasIced = false; }
  if (plane.inThermal > 0.25 && plane.ice > 0.05 && Math.random() < 0.5) {
    burst(plane.x, plane.y + 6, 2, 'rgba(255,220,190,A)', 9, 4, 0.5); // steam off the wing
  }
  if (plane.inStorm > 0.45 && game.time - game.thunderAt > 4 + Math.random() * 5) {
    game.thunderAt = game.time;
    game.flash = 0.55;
    sound.thunder();
  }

  // Aiming arc: the honest integrator, drawn dotted.
  game.prediction = game.aiming && plane.parcels > 0
    ? predictDrop(plane, route, world.groundAt) : null;

  // Parcels in the air.
  for (const p of game.parcelsInAir) {
    const wasFlying = !p.landed;
    stepParcel(p, route, world.groundAt, dt);
    if (wasFlying && p.landed) settleParcel(p);
  }
  game.parcelsInAir = game.parcelsInAir.filter((p) => !p.landed || game.time - (p.settledAt || 0) < 2.5);

  // Sky-hook snatches. A soft chime warns the window is coming
  // when the hook is out and the cable is close.
  let hookNear = false;
  for (const hook of world.hooks) {
    if (plane.hookOut && hookProximity(plane, hook) > 0.72) hookNear = true;
    if (hookCatch(plane, hook)) {
      hook.taken = true;
      plane.parcels = Math.min(plane.parcels + 2, 8);
      game.hooksCaught += 1;
      liftDawn('hook');
      const pts = comboPoints(250, game.combo);
      game.score += pts;
      game.combo = nextCombo(game.combo, true);
      sound.hook();
      if (game.combo > 2) sound.comboUp(game.combo);
      burst(hook.x, hook.y, 22, 'rgba(255,217,138,A)', 34, 3);
      popup(VIEW_W / 2, 170, `SKY-HOOK SNATCH +${pts} · +2 PARCELS`, '#ffd98a', 24);
      unlock('hook');
      if (meteorActive(game.sky)) { unlock('shooting-star'); sound.auroraChime(); }
    }
  }
  if (hookNear && !game.hookChimed) { game.hookChimed = true; sound.hookReady(); }
  if (!hookNear) game.hookChimed = false;

  // Dock arrivals.
  game.prompt = null;
  if (!plane.landed && !plane.dead) {
    for (const dock of world.docks) {
      const verdict = tryLand(plane, dock);
      if (verdict === 'landed') landOnDock(dock, prevVy);
      else if (verdict === 'hard' && plane.vy < -3) {
        plane.hull -= 9;
        plane.vy = Math.abs(plane.vy) * 0.4;
        sound.scrape();
        game.shake = 7;
        burst(plane.x, dock.y, 18, 'rgba(255,190,120,A)', 30, 3.2);
        popup(VIEW_W / 2, 170, 'HARD ARRIVAL — COME IN SLOWER, LEVEL', '#ff9a7a', 20);
        game.combo = 1;
      }
      // Approach prompt when near a dock.
      if (Math.abs(plane.x - dock.x) < 260 && Math.abs(plane.y - dock.y) < 130 && !plane.landed) {
        game.prompt = dock.final && game.delivered < route.drops
          ? `${dock.name} — ${route.drops - game.delivered} parcel(s) still to deliver`
          : `${dock.name} — slow, level, gentle to land`;
      }
    }
  }
  if (plane.landed) {
    const dock = world.docks[plane.landed];
    game.prompt = dock && dock.final && game.delivered >= route.drops
      ? 'Route complete!'
      : 'Refuelled & reloaded — hold W to roll off and fly';
  }
  // First-minute teaching, in the sky where it is needed: the
  // race and the hoops introduce themselves, then shut up.
  if (!game.prompt && !plane.landed) {
    const hoop = game.race ? nextHoop(game.race.hoops, plane.x) : null;
    if (game.time < 7) {
      game.prompt = '↑↓ pitch · W/S throttle — or steer with the pointer. Vesper is ahead: catch her';
    } else if (game.slipStrength > 0.2) {
      game.prompt = 'In her slipstream — drag is gone, ride it past her';
    } else if (hoop && game.hoopsThreadedCount === 0 && hoop.x - plane.x < 560 && hoop.x > plane.x) {
      game.prompt = 'Thread the aurora hoop — through the bright heart pays nearly double';
    } else if (game.dawn && game.dawn.rolls === 0 && game.delivered >= 1 && game.time < 90) {
      game.prompt = 'Press R to barrel-roll — shake the ice off, write aurora, lift the dawn';
    } else if (game.time < 26 && game.delivered === 0) {
      game.prompt = 'Hold SPACE (or hold the pointer) to aim the drop arc, release to drop';
    }
  }
  if (game.aiming) game.prompt = 'Release to drop — the arc bends with each wind band';

  // Death / completion.
  if (plane.dead && !game.finished) finishRoute(false, 'The little plane came down in the snow.');
  if (plane.oil <= 0 && plane.y <= world.groundAt(plane.x) + 6 && airspeed(plane, route) < 9 && !game.finished) {
    finishRoute(false, 'Out of lamp oil, down in the drifts, post undelivered.');
  }

  updateScarf(dt);
  updateParticles(dt);
  for (const p of game.popups) { p.life -= dt * 0.62; p.y -= dt * 26; }
  game.popups = game.popups.filter((p) => p.life > 0);
  game.flash = Math.max(0, game.flash - dt * 1.8);
  game.shake = Math.max(0, game.shake - dt * 26);

  // Camera: lead the plane, keep the country in frame.
  const targetX = plane.x + clamp(plane.vx * 2.6, -60, 190);
  const targetY = clamp(plane.y + 26, 190, 520);
  game.cam.x = lerp(game.cam.x, targetX, Math.min(1, dt * 2.6));
  game.cam.y = lerp(game.cam.y, targetY, Math.min(1, dt * 2.0));
}

function settleParcel(p) {
  p.settledAt = game.time;
  const open = game.world.targets.filter((t) => !t.done);
  if (!open.length) return;
  const target = open.reduce((a, b) => (Math.abs(b.x - p.x) < Math.abs(a.x - p.x) ? b : a));
  const { grade, points, delivered } = gradeDrop(p.x, target);
  const [sx, sy] = worldToScreen(game.cam, p.x, p.y);
  if (delivered) {
    target.done = true;
    game.delivered += 1;
    liftDawn(grade === 'BULLSEYE' ? 'bullseye' : 'delivery');
    const pts = comboPoints(points, game.combo);
    game.score += pts;
    // Night happenings pay on top: festival village, meteor window,
    // urgent postmark, or a signing made inside the surge band.
    if (game.events) {
      const paid = onEventDelivery(game.events, {
        village: target.village, grade, basePoints: pts, planeY: game.plane.y,
      });
      if (paid.bonus > 0) {
        game.score += paid.bonus;
        popup(VIEW_W / 2, 196, paid.reasons.join(' · '), '#8ef0c8', 17);
      }
    }
    game.combo = nextCombo(game.combo, true);
    popup(clamp(sx, 160, VIEW_W - 160), clamp(sy - 70, 120, VIEW_H - 160),
      `${grade} · ${target.village} +${pts}`, grade === 'BULLSEYE' ? '#ffe9a8' : '#bfe8b0', grade === 'BULLSEYE' ? 27 : 22);
    burst(p.x, p.y + 8, 26, 'rgba(255,217,138,A)', 30, 3);
    if (grade === 'BULLSEYE') { sound.bullseye(); unlock('bullseye'); } else sound.delivered();
    if (game.combo > 2) sound.comboUp(game.combo);
    unlock('first-post');
    // Sky commendations: a delivery under a full aurora flare, or
    // while a meteor is crossing, is signed for by the night itself.
    if (game.sky.intensity >= AURORA_FLARE) { unlock('aurora-witness'); sound.auroraChime(); }
    if (meteorActive(game.sky)) { unlock('shooting-star'); sound.auroraChime(); }
  } else {
    game.combo = nextCombo(game.combo, false);
    popup(clamp(sx, 160, VIEW_W - 160), clamp(sy - 70, 120, VIEW_H - 160),
      `${grade}${points ? ` +${points}` : ''}`, '#ff9a7a', 20);
    game.score += points;
    if (grade === 'NEARLY') sound.nearly(); else sound.lost();
  }
}

function landOnDock(dock, prevVy) {
  const plane = game.plane;
  const route = game.world.route;
  // Grade the approach before the plane is parked: centred, level,
  // gentle and at a sensible speed pays the feather bonus.
  const quality = approachQuality({ ...plane, vy: prevVy }, dock);
  const arrival = landingBonus(quality);
  plane.landed = dock.id;
  plane.x = clamp(plane.x, dock.x - dock.half + 20, dock.x + dock.half - 20);
  plane.y = dock.y + 13;
  plane.vx = 0; plane.vy = 0; plane.pitch = 0;
  plane.hookOut = false;
  game.landings += 1;
  liftDawn('landing');
  const gentle = arrival.label === 'FEATHER ARRIVAL';
  const bonus = arrival.points;
  game.score += bonus;
  plane.oil = 100;
  plane.hull = Math.min(100, plane.hull + 42);
  plane.ice = 0;
  const needed = route.drops - game.delivered;
  plane.parcels = Math.max(plane.parcels, Math.min(needed, 6));
  sound.land();
  burst(plane.x, dock.y + 4, 20, 'rgba(230,238,252,A)', 22, 4, 0.7);
  popup(VIEW_W / 2, 170, `${dock.name.toUpperCase()} · ${arrival.label} +${bonus}`, '#bfe8b0', 24);
  if (gentle) unlock('gentle');
  if (dock.final && game.delivered >= route.drops && !game.finished) {
    finishRoute(true, 'Every letter home before the aurora faded.');
  }
}

function finishRoute(won, subtitle) {
  game.finished = true;
  const route = game.world.route;
  const timeBonus = won ? Math.max(0, Math.round((route.parTime - game.time) * 3)) : 0;
  const hullBonus = won ? Math.round(game.plane.hull * 2) : 0;
  // The race settles at the dock: beat Vesper home for a stamp
  // and a bonus worth chasing; lose and she signs the manifest.
  const vesperBeaten = won && game.race
    && (!game.race.rival.finished || game.race.rival.finishTime > game.time);
  const raceBonus = vesperBeaten ? 300 : 0;
  const dawnPts = won && game.dawn ? dawnBonus(game.dawn) : 0;
  const total = game.score + timeBonus + hullBonus + raceBonus + dawnPts;
  const grade = won ? routeGrade(total, route.par) : '—';
  if (won) {
    sound.fanfare();
    setTimeout(() => sound.stamp(), 500);
    if (!game.best[route.id] || total > game.best[route.id].score) {
      game.best[route.id] = { score: total, grade };
      store.set('best', game.best);
    }
    if (game.routeIndex === game.unlocked && game.unlocked < ROUTES.length - 1) {
      game.unlocked += 1;
      store.set('unlocked', game.unlocked);
    }
    if (route.id === 'tempest-crown') unlock('night-owl');
    if (ROUTES.every((r) => game.best[r.id] && game.best[r.id].grade === 'S')) unlock('postmaster');
  } else {
    sound.crash();
  }
  game.result = {
    title: won ? 'ROUTE COMPLETE' : 'ROUTE LOST',
    subtitle,
    grade,
    score: total,
    lines: [
      ['Parcels delivered', `${game.delivered} / ${route.drops}`],
      ['Sky-hook snatches', String(game.hooksCaught)],
      ['Dock landings', String(game.landings)],
      ['Landmarks passed', `${game.landmarksPassed || 0} / ${(game.world.landmarks || []).length}`],
      ['Aurora hoops threaded', game.race ? `${hoopsThreaded(game.race.hoops)} / ${game.race.hoops.length}` : '—'],
      ['The Vesper race', vesperBeaten ? `BEATEN · +${raceBonus}` : 'Vesper first to the dock'],
      ['Dawn raised by hand', game.dawn ? `${dawnPercent(game.dawn)}% · +${dawnPts}` : '—'],
      ['Barrel rolls', game.dawn ? String(game.dawn.rolls) : '0'],
      ['Flight time', `${formatTime(game.time)} (par ${formatTime(route.parTime)})`],
      ['Time bonus', `+${timeBonus}`],
      ['Hull bonus', `+${hullBonus}`],
    ],
    nextLabel: won
      ? (game.routeIndex < ROUTES.length - 1 ? 'ENTER — back to the route board (next road open)' : 'ENTER — back to the route board')
      : 'ENTER — back to the route board',
  };
  game.screen = 'results';
}

function updateScarf(dt) {
  const plane = game.plane;
  const anchor = {
    x: plane.x + Math.cos(plane.pitch) * 1 - Math.sin(plane.pitch) * 11,
    y: plane.y + Math.sin(plane.pitch) * 1 + Math.cos(plane.pitch) * 11,
  };
  const wind = { x: -plane.vx * 0.92, y: -plane.vy * 0.92 - 14 };
  game.scarf[0].x = anchor.x; game.scarf[0].y = anchor.y;
  for (let i = 1; i < game.scarf.length; i++) {
    const p = game.scarf[i];
    const vx = (p.x - p.px) * 0.86 + wind.x * dt * 2.4;
    const vy = (p.y - p.py) * 0.86 + wind.y * dt * 2.4;
    p.px = p.x; p.py = p.y;
    p.x += vx * dt * 8;
    p.y += vy * dt * 8;
  }
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 1; i < game.scarf.length; i++) {
      const a = game.scarf[i - 1], b = game.scarf[i];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const diff = (d - 3.4) / d;
      b.x -= dx * diff; b.y -= dy * diff;
    }
  }
  // Wingtip contrails + exhaust.
  if (!plane.landed && Math.random() < 0.85) {
    for (const off of [-13, 13]) {
      game.particles.push({
        x: plane.x - Math.cos(plane.pitch) * 8, y: plane.y + off * 0.55,
        vx: -plane.vx * 0.24, vy: -plane.vy * 0.24 - 1.5,
        r: 2.6, color: 'rgba(214,230,250,A)', alpha: 0.34,
        life: 0.9, maxLife: 0.9, grow: true,
      });
    }
  }
}

function updateParticles(dt) {
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.grow ? 3.5 : 0) * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

// --- Rendering -------------------------------------------------------------
let titleTime = 0;
function render(now) {
  const time = game.screen === 'flying' || game.screen === 'results' ? game.time + titleTime : titleTime;
  const cam = { ...game.cam };
  if (game.shake > 0) {
    cam.x += (Math.random() - 0.5) * game.shake;
    cam.y += (Math.random() - 0.5) * game.shake;
  }
  drawSky(ctx, game.world, cam, time, game.dawn);
  if (game.dawn) drawSun(ctx, game.dawn, VIEW_W, VIEW_H, time);
  if (game.sky) drawSkyExtras(ctx, game.sky, VIEW_W, VIEW_H);
  drawCountry(ctx, game.world, cam, time, game.dawn);
  if (game.dawn) {
    drawCloudSea(ctx, game.dawn, cam, VIEW_W, VIEW_H, time);
    drawFlock(ctx, game.dawn, VIEW_W, VIEW_H, time);
  }
  drawWindRibbons(ctx, game.world.route, cam, time);
  if (game.race) drawHoops(ctx, cam, game.race.hoops, game.plane.x, time);
  if (game.prediction) drawDropArc(ctx, cam, game.prediction, time);
  for (const p of game.parcelsInAir) drawParcel(ctx, cam, p, time);
  drawParticles(ctx, cam, game.particles);
  // Vesper first, then the churned air between you, then you —
  // the race reads back-to-front like the sky does.
  if (game.race) {
    drawRivalTrail(ctx, cam, game.race.rival);
    drawPlane(ctx, cam, game.race.rival, null, time, { palette: 'rival' });
    drawSlipstream(ctx, cam, game.plane, game.race.rival, game.slipStrength, time);
  }
  if (game.dawn) drawRollTrail(ctx, game.dawn, cam, worldToScreen);
  drawPlane(ctx, cam, game.plane, game.scarf, time, {
    roll: game.dawn ? rollPhase(game.dawn, game.time) : null,
  });
  if (game.flash > 0) {
    ctx.fillStyle = `rgba(220,232,255,${game.flash * 0.5})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  if (game.sky) drawSnow(ctx, game.sky);
  drawGrainAndVignette(ctx, time);

  if (game.screen === 'title') drawTitle(ctx, game, time);
  else if (game.screen === 'logbook') { drawTitle(ctx, game, time); drawLogbook(ctx, game); }
  else if (game.screen === 'flying') {
    drawHUD(ctx, game);
    if (game.dawn) drawDawnMeter(ctx, game.dawn, VIEW_W - 318, VIEW_H - 128, 300, 112);
    if (game.events) drawEventOverlay(ctx, game.events, VIEW_W, VIEW_H, game.cam.y);
    if (game.paused) drawPaused(ctx);
  }
  else if (game.screen === 'results') { drawHUD(ctx, game); drawResults(ctx, game); }
}

// Title backdrop: the plane cruising its own route on autopilot.
function stepTitle(dt) {
  titleTime += dt;
  if (game.dawn) stepDawn(game.dawn, dt);
  if (game.sky) {
    stepSky(game.sky, dt, { storm: 0, altitude: 340, wind: game.world.route.wind[2] });
  }
  const plane = game.plane;
  plane.x += 30 * dt;
  plane.y = 320 + Math.sin(titleTime * 0.5) * 46;
  plane.pitch = Math.cos(titleTime * 0.5) * 0.16;
  plane.vx = 30; plane.vy = Math.cos(titleTime * 0.5) * 23;
  if (plane.x > game.world.route.length - 700) plane.x = 300;
  // Vesper cruises the title sky beside you, a wingspan ahead —
  // the race is the first thing a new pilot sees.
  if (game.race) {
    const rival = game.race.rival;
    rival.x = plane.x + 215 + Math.sin(titleTime * 0.34) * 36;
    rival.y = plane.y + 58 + Math.sin(titleTime * 0.62 + 1.4) * 26;
    rival.vx = 33; rival.vy = Math.cos(titleTime * 0.62 + 1.4) * 16;
    rival.pitch = Math.cos(titleTime * 0.62 + 1.4) * 0.14;
    const tail = { x: rival.x - 30, y: rival.y - 4 };
    const lastTail = rival.trail[0];
    if (!lastTail || Math.hypot(tail.x - lastTail.x, tail.y - lastTail.y) > 11) {
      rival.trail.unshift(tail);
      if (rival.trail.length > 40) rival.trail.pop();
    }
  }
  game.cam.x = lerp(game.cam.x, plane.x + 220, Math.min(1, dt * 2));
  game.cam.y = lerp(game.cam.y, 320, Math.min(1, dt * 2));
  updateScarf(dt);
  updateParticles(dt);
}

// --- Screenshot staging ------------------------------------------------------
// ?shot=race|storm|title|dock poses deterministic scenes for the
// entry screenshots: the same country, race and dawn the judge
// will fly. Gameplay first — the hero frame is the race itself,
// slipstream, hoop, aiming arc and village in one glance.
function poseRival(x, y, pitch = 0.05) {
  const rival = game.race.rival;
  rival.x = x; rival.y = y; rival.pitch = pitch;
  rival.vx = 38; rival.vy = Math.sin(pitch) * 30; rival.throttle = 0.72;
  rival.trail = Array.from({ length: 34 }, (_, i) => ({
    x: x - 30 - i * 13,
    y: y - 4 - Math.sin(i * 0.42) * 5 + i * 0.55,
  }));
}
function poseHoop(index, x, y, state = 'open') {
  const hoop = game.race.hoops[index];
  if (hoop) { hoop.x = x; hoop.y = y; hoop.state = state; }
}
function stageShot(name) {
  if (name === 'race' || name === 'drop') {
    game.routeIndex = 0;
    loadRoute(0);
    const target = game.world.targets[1];
    game.plane.x = target.x - 336;
    game.plane.y = target.y + 335;
    game.plane.vx = 36; game.plane.vy = 2;
    game.plane.pitch = 0.06;
    game.plane.throttle = 0.68;
    game.aiming = true;
    game.prediction = predictDrop(game.plane, game.world.route, game.world.groundAt);
    const mid = createParcel({ ...game.plane, x: target.x - 88, y: target.y + 192, vx: 13, vy: -5 });
    mid.age = 2.2;
    game.parcelsInAir = [mid];
    game.delivered = 1;
    game.world.targets[0].done = true;
    game.score = 760; game.combo = 3; game.time = 96;
    game.speedKmh = 129;
    // Vesper a slipstream ahead, her next hoop beyond her, two
    // hoops already threaded behind you.
    poseRival(game.plane.x + 188, game.plane.y + 40, 0.07);
    poseHoop(0, game.plane.x - 560, game.plane.y - 30, 'centre');
    poseHoop(1, game.plane.x - 485, game.plane.y + 44, 'threaded');
    poseHoop(2, game.plane.x + 372, game.plane.y + 34, 'open');
    game.hoopsThreadedCount = 2;
    game.racePos = { place: 2, gap: -188, label: '2nd · 188 m back' };
    game.slipStrength = 0.68;
    game.slipLabel = 'IN HER SLIPSTREAM';
    game.prompt = 'Release to drop — the arc bends with each wind band';
    // Dawnbreak hero frame: sunrise two-thirds raised by hand,
    // the aurora spiral of a just-finished barrel roll still
    // unspooling behind the plane, geese crossing the sun.
    setDawn(game.dawn, 0.68);
    game.dawn.rolls = 2;
    game.dawn.trail = Array.from({ length: 30 }, (_, i) => ({
      x: game.plane.x - 24 - i * 12,
      y: game.plane.y + 4,
      phase: i / 30,
      age: i * 0.022,
    }));
    game.cam = { x: target.x - 150, y: target.y + 178 };
    titleTime = 22.6;
    resetScarf();
    for (let i = 0; i < 40; i++) updateScarf(1 / 30);
    game.screen = 'flying';
  } else if (name === 'storm') {
    game.routeIndex = 2;
    loadRoute(2);
    const hook = game.world.hooks[1] || game.world.hooks[0];
    const storm = game.world.storms[1] || game.world.storms[0];
    game.plane.x = hook.x - 232;
    game.plane.y = hook.y + 108;
    game.plane.vx = 47; game.plane.vy = -17;
    game.plane.pitch = -0.38;
    game.plane.throttle = 0.86;
    game.plane.ice = 0.78;
    game.plane.hookOut = true;
    game.delivered = 3;
    game.world.targets.slice(0, 3).forEach((t) => { t.done = true; });
    game.score = 1880; game.combo = 3; game.time = 204;
    game.speedKmh = 169;
    game.flash = 0.10;
    poseRival(hook.x + 185, hook.y + 158, -0.12);
    poseHoop(3, hook.x + 42, hook.y + 172, 'open');
    game.race.hoops.slice(0, 3).forEach((h) => { h.state = 'threaded'; });
    game.hoopsThreadedCount = 4;
    game.racePos = { place: 2, gap: -417, label: '2nd · 417 m back' };
    setDawn(game.dawn, 0.22);
    game.prompt = 'Sky-hook out — dive through the catch window';
    game.cam = { x: hook.x - 24, y: hook.y + 58 };
    if (storm) { storm.x = hook.x + 190; storm.y = hook.y + 215; }
    titleTime = 31.4;
    resetScarf();
    for (let i = 0; i < 40; i++) updateScarf(1 / 30);
    game.screen = 'flying';
  } else if (name === 'title') {
    game.routeIndex = 0;
    game.best = {
      dawnmere: { score: 2210, grade: 'S' },
      'glass-fjord': { score: 2680, grade: 'A' },
    };
    game.achievements = { 'first-post': true, bullseye: true, hook: true, gentle: true };
    loadRoute(0);
    setDawn(game.dawn, 0.90);
    game.plane.x = 1500; game.plane.y = 432; game.plane.pitch = 0.08;
    game.plane.vx = 34; game.plane.vy = 4;
    poseRival(1725, 492, 0.06);
    poseHoop(2, 1910, 528, 'open');
    game.cam = { x: 1396, y: 302 };
    titleTime = 14.2;
    resetScarf();
    for (let i = 0; i < 40; i++) updateScarf(1 / 30);
    game.screen = 'title';
  } else if (name === 'dock') {
    game.routeIndex = 1;
    game.best = {
      dawnmere: { score: 2210, grade: 'S' },
      'glass-fjord': { score: 2680, grade: 'S' },
    };
    game.achievements = { 'first-post': true, bullseye: true, hook: true, gentle: true, frost: true };
    loadRoute(1);
    const dock = game.world.docks[game.world.docks.length - 1];
    // Final approach, not a results panel: deck, gasbag, festival
    // banner, Vesper already circling the dock, hoop on the line.
    game.plane.x = dock.x - 268;
    game.plane.y = dock.y + 42;
    game.plane.vx = 24; game.plane.vy = -2;
    game.plane.pitch = -0.05;
    game.plane.throttle = 0.42;
    game.plane.parcels = 0;
    game.delivered = game.world.route.drops;
    game.world.targets.forEach((t) => { t.done = true; });
    game.score = 2640; game.combo = 4; game.time = 238; game.speedKmh = 86;
    poseRival(dock.x + 168, dock.y + 132, 0.10);
    poseHoop(5, dock.x - 96, dock.y + 158, 'open');
    game.race.hoops.slice(0, 5).forEach((h) => { h.state = 'threaded'; });
    game.hoopsThreadedCount = 5;
    game.racePos = { place: 2, gap: -436, label: '2nd · 436 m back' };
    setDawn(game.dawn, 0.96);
    game.dawn.rolls = 3;
    game.prompt = 'Final Dock — slow, level, gentle to land';
    if (game.events) {
      game.events.banner = {
        title: 'VILLAGE FESTIVAL', glyph: '✦', mood: 'live',
        detail: 'Lanterns up over the fjord — the last letters come home by festival light',
        color: '#ffb37a', age: 1.2, life: 7,
      };
    }
    game.cam = { x: dock.x - 118, y: dock.y + 94 };
    titleTime = 40.8;
    resetScarf();
    for (let i = 0; i < 40; i++) updateScarf(1 / 30);
    game.screen = 'flying';
  }
  // Deterministic sky for the stills: a meteor over the race, a
  // full aurora flare behind it, thick snow in the storm.
  if (game.sky) {
    const skyEnv = {
      race: { storm: 0, altitude: 400, wind: 5 },
      drop: { storm: 0, altitude: 400, wind: 5 },
      title: { storm: 0, altitude: 450, wind: 8 },
      storm: { storm: 0.85, altitude: 440, wind: 17 },
      dock: { storm: 0.08, altitude: 340, wind: 6 },
    }[name] || { storm: 0, altitude: 340, wind: 5 };
    for (let i = 0; i < 240; i++) stepSky(game.sky, 1 / 30, skyEnv);
    if (name === 'title' || name === 'race' || name === 'drop') {
      game.sky.intensity = 0.95;
      game.sky.meteors = [{
        x: 905, y: 84, vx: 700, vy: 300, life: 0.42, maxLife: 1.3,
        trail: Array.from({ length: 22 }, (_, i) => ({
          x: 905 - i * 13.5, y: 84 - i * 5.8,
        })),
      }];
    }
    if (name === 'storm') game.sky.density = 1.25;
  }
  game.shotFrozen = true;
}

// --- Main loop ---------------------------------------------------------------
loadRoute(0);
if (SHOT) stageShot(SHOT);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  if (!game.shotFrozen) {
    if (game.screen === 'flying' && !game.paused) {
      // Sub-step for stable physics at any refresh rate.
      const steps = 2;
      for (let i = 0; i < steps; i++) step(dt / steps);
    } else if (game.screen === 'title' || game.screen === 'logbook') {
      stepTitle(dt);
    } else {
      titleTime += dt;
      updateParticles(dt);
    }
  }
  render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__auroraReady = true;
