// AURORA POST — engine & world tests (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPlane, stepPlane, airspeed, stallSpeed, windAt,
  createParcel, stepParcel, predictDrop, gradeDrop,
  hookCatch, tryLand, routeGrade, DIFFICULTIES,
} from '../game/src/engine.js';
import { ROUTES, generateRoute } from '../game/src/world.js';

const envFor = (world, extra = {}) => ({
  route: world.route,
  groundAt: world.groundAt,
  thermals: world.thermals,
  stormAt: world.stormAt,
  time: 0, gust: 1, iceRate: 1,
  ...extra,
});

test('every route generates its full postal country, deterministically', () => {
  for (const route of ROUTES) {
    const a = generateRoute(route);
    const b = generateRoute(route);
    assert.equal(a.targets.length, route.drops);
    assert.equal(a.docks.length, route.docks);
    assert.equal(a.hooks.length, route.hooks);
    assert.equal(a.storms.length, route.storms);
    assert.ok(a.thermals.length >= route.drops);
    for (const x of [0, 1500, 4000, route.length - 100]) {
      assert.equal(a.groundAt(x), b.groundAt(x));
      assert.ok(a.groundAt(x) > 0 && a.groundAt(x) < 340, `ridge sane at ${x}`);
    }
    assert.equal(a.docks[a.docks.length - 1].final, true);
    for (const t of a.targets) assert.ok(t.x > 400 && t.x < route.length - 200);
  }
});

test('wind layers differ by altitude band', () => {
  const route = ROUTES[2];
  assert.equal(windAt(50, route), route.wind[0]);
  assert.equal(windAt(200, route), route.wind[1]);
  assert.equal(windAt(500, route), route.wind[2]);
  assert.notEqual(route.wind[1], route.wind[2]);
});

test('a cruising plane stays airborne and burns lamp oil', () => {
  const world = generateRoute(ROUTES[0]);
  const plane = createPlane(ROUTES[0], 'breezy');
  const env = envFor(world);
  const oil0 = plane.oil;
  for (let i = 0; i < 60 * 20; i++) {
    env.time = i / 60;
    // Gentle autopilot: hold altitude with pitch.
    const pitchIn = Math.max(-1, Math.min(1, (320 - plane.y) * 0.02 - plane.vy * 0.06));
    stepPlane(plane, { pitch: pitchIn, throttle: plane.throttle < 0.62 ? 1 : 0 }, env, 1 / 60);
  }
  assert.equal(plane.dead, false);
  assert.ok(plane.x > 900, `flew forward to ${plane.x}`);
  assert.ok(plane.oil < oil0, 'oil burned');
  assert.ok(airspeed(plane, ROUTES[0]) > 18);
});

test('hauling the nose up slowly stalls the wing', () => {
  const world = generateRoute(ROUTES[0]);
  const plane = createPlane(ROUTES[0], 'breezy');
  plane.y = 420; plane.vx = 20; plane.throttle = 0.1;
  const env = envFor(world);
  let sawStall = false;
  for (let i = 0; i < 60 * 6; i++) {
    env.time = i / 60;
    stepPlane(plane, { pitch: 1, throttle: -1 }, env, 1 / 60);
    if (plane.stalled) sawStall = true;
  }
  assert.ok(sawStall, 'stall occurred');
});

test('ice raises stall speed and thermals melt it', () => {
  const world = generateRoute(ROUTES[0]);
  const plane = createPlane(ROUTES[0], 'breezy');
  const clean = stallSpeed(plane);
  plane.ice = 1;
  assert.ok(stallSpeed(plane) > clean + 9);
  // Park the plane in a strong thermal and watch the ice shed.
  const t = world.thermals[world.thermals.length - 1];
  plane.x = t.x; plane.y = world.groundAt(t.x) + 120;
  plane.vx = 30; plane.throttle = 0.6;
  const env = envFor(world);
  for (let i = 0; i < 60 * 8; i++) {
    env.time = i / 60;
    plane.x = t.x; // hold station in the column for the test
    stepPlane(plane, { pitch: 0, throttle: 0 }, env, 1 / 60);
  }
  assert.ok(plane.ice < 0.35, `ice melted to ${plane.ice}`);
});

test('storm cloud grows rime ice', () => {
  const world = generateRoute(ROUTES[2]);
  const plane = createPlane(ROUTES[2], 'tempest');
  const s = world.storms[0];
  plane.x = s.x; plane.y = s.y; plane.vx = 36; plane.throttle = 0.7;
  const env = envFor(world, { iceRate: DIFFICULTIES.tempest.iceRate });
  for (let i = 0; i < 60 * 10; i++) {
    env.time = i / 60;
    plane.x = s.x; plane.y = s.y;
    stepPlane(plane, { pitch: 0, throttle: 0 }, env, 1 / 60);
  }
  assert.ok(plane.ice > 0.4, `ice grew to ${plane.ice}`);
});

test('the aiming arc predicts the parcel landing honestly', () => {
  const world = generateRoute(ROUTES[1]);
  const plane = createPlane(ROUTES[1], 'breezy');
  plane.x = 3000; plane.y = 430; plane.vx = 36; plane.vy = 2;
  const prediction = predictDrop(plane, ROUTES[1], world.groundAt);
  const p = createParcel(plane);
  for (let i = 0; i < 60 * 120 && !p.landed; i++) {
    stepParcel(p, ROUTES[1], world.groundAt, 1 / 60);
  }
  assert.ok(p.landed);
  assert.ok(Math.abs(p.x - prediction.landingX) < 6,
    `predicted ${prediction.landingX}, landed ${p.x}`);
  assert.ok(prediction.points.length > 8);
});

test('parachute parcels bend through wind layers', () => {
  const world = generateRoute(ROUTES[2]); // top wind +17, mid -7
  const plane = createPlane(ROUTES[2], 'breezy');
  plane.x = 4000; plane.y = 560; plane.vx = 0; plane.vy = 0;
  const p = createParcel(plane);
  let maxVx = -99, minVx = 99;
  for (let i = 0; i < 60 * 60 && !p.landed; i++) {
    stepParcel(p, ROUTES[2], world.groundAt, 1 / 60);
    if (p.age > 1) { maxVx = Math.max(maxVx, p.vx); minVx = Math.min(minVx, p.vx); }
  }
  assert.ok(maxVx > 6, `blown east up high (${maxVx})`);
  assert.ok(minVx < -2, `blown west in the middle band (${minVx})`);
});

test('drop grading bands', () => {
  const target = { x: 1000, r: 46 };
  assert.equal(gradeDrop(1005, target).grade, 'BULLSEYE');
  assert.equal(gradeDrop(1030, target).grade, 'DELIVERED');
  assert.equal(gradeDrop(1080, target).grade, 'NEARLY');
  assert.equal(gradeDrop(1300, target).grade, 'LOST IN SNOW');
  assert.ok(gradeDrop(1000, target).points > gradeDrop(1040, target).points);
});

test('sky-hook catches only low, fast, hook out', () => {
  const world = generateRoute(ROUTES[0]);
  const hook = world.hooks[0];
  const plane = createPlane(ROUTES[0], 'breezy');
  plane.x = hook.x; plane.y = hook.y; plane.vx = 34;
  assert.equal(hookCatch(plane, hook), false, 'hook stowed');
  plane.hookOut = true;
  assert.equal(hookCatch(plane, hook), true);
  plane.vx = 10;
  assert.equal(hookCatch(plane, hook), false, 'too slow');
  plane.vx = 34; plane.y = hook.y + 40;
  assert.equal(hookCatch(plane, hook), false, 'too high');
  hook.taken = true; plane.y = hook.y;
  assert.equal(hookCatch(plane, hook), false, 'already taken');
});

test('dock landing verdicts: gentle, hard, or nothing', () => {
  const world = generateRoute(ROUTES[0]);
  const dock = world.docks[1];
  const plane = createPlane(ROUTES[0], 'breezy');
  plane.x = dock.x; plane.y = dock.y + 2;
  plane.vx = 24; plane.vy = -2; plane.pitch = 0.05;
  assert.equal(tryLand(plane, dock), 'landed');
  plane.vy = -14;
  assert.equal(tryLand(plane, dock), 'hard');
  plane.vy = -2; plane.x = dock.x + 400;
  assert.equal(tryLand(plane, dock), null);
});

test('cargo weight raises stall speed', () => {
  const plane = createPlane(ROUTES[0], 'breezy');
  plane.parcels = 0;
  const light = stallSpeed(plane);
  plane.parcels = 6;
  assert.ok(stallSpeed(plane) > light + 4);
});

test('route grades scale with par', () => {
  assert.equal(routeGrade(2000, 1500), 'S');
  assert.equal(routeGrade(1500, 1500), 'A');
  assert.equal(routeGrade(1150, 1500), 'B');
  assert.equal(routeGrade(800, 1500), 'C');
  assert.equal(routeGrade(300, 1500), 'D');
});

test('an autopilot can fly the Dawnmere Run end to end', () => {
  const world = generateRoute(ROUTES[0]);
  const plane = createPlane(ROUTES[0], 'calm');
  const env = envFor(world, { gust: DIFFICULTIES.calm.gust });
  let drops = 0;
  for (let i = 0; i < 60 * 420 && plane.x < ROUTES[0].length - 700; i++) {
    env.time = i / 60;
    // Cruise at 330 m, drop when the honest arc lands on a target.
    const pitchIn = Math.max(-1, Math.min(1, (330 - plane.y) * 0.015 - plane.vy * 0.05));
    stepPlane(plane, { pitch: pitchIn, throttle: plane.throttle < 0.66 ? 1 : 0 }, env, 1 / 60);
    if (plane.parcels > 0 && i % 20 === 0) {
      const pred = predictDrop(plane, ROUTES[0], world.groundAt);
      const target = world.targets.find((t) => !t.done);
      if (target && Math.abs(pred.landingX - target.x) < target.r * 0.8) {
        target.done = true;
        plane.parcels -= 1;
        drops += 1;
      }
    }
    if (plane.dead) break;
  }
  assert.equal(plane.dead, false, 'autopilot survived');
  assert.ok(plane.x > ROUTES[0].length - 1600, `reached x=${Math.round(plane.x)}`);
  assert.ok(drops >= 2, `autopilot delivered ${drops} parcels by arc`);
});
