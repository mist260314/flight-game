// AURORA POST — living-sky, landmark and postmaster tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPlane, windBandAt, gustAt, stallMargin, oilRangeKm, iceState,
  comboPoints, nextCombo, hookProximity, approachQuality, landingBonus,
  ACHIEVEMENTS,
} from '../game/src/engine.js';
import { ROUTES, generateRoute, landmarkNear, routeSummary, LANDMARK_KINDS } from '../game/src/world.js';
import {
  createSky, stepSky, auroraIntensity, auroraPalette, snowDensity,
  meteorActive, AURORA_FLARE, SNOW_LAYERS,
} from '../game/src/sky.js';

test('aurora breathes on its cycle and storm cloud dims it', () => {
  let peak = 0, trough = 1;
  for (let t = 0; t < 120; t += 0.5) {
    const v = auroraIntensity(t, 0);
    peak = Math.max(peak, v);
    trough = Math.min(trough, v);
    assert.ok(v >= 0 && v <= 1);
  }
  assert.ok(peak > AURORA_FLARE, `flare reachable (${peak})`);
  assert.ok(trough < peak - 0.25, 'cycle actually swells');
  assert.ok(auroraIntensity(30, 1) < auroraIntensity(30, 0) * 0.35,
    'inside a storm cell the curtains are hidden');
});

test('aurora palette drifts but stays in gamut', () => {
  const seen = new Set();
  for (let t = 0; t < 400; t += 17) {
    const p = auroraPalette(t);
    for (const v of [p.r, p.g, p.b]) assert.ok(v >= 0 && v <= 255);
    assert.match(p.css(0.5), /^rgba\(\d+,\d+,\d+,0\.5\)$/);
    seen.add(`${p.r},${p.g},${p.b}`);
  }
  assert.ok(seen.size > 4, 'palette moves over a long route');
});

test('snow thickens in storm and at altitude', () => {
  assert.ok(snowDensity(1, 300) > snowDensity(0, 300) + 0.5);
  assert.ok(snowDensity(0, 600) > snowDensity(0, 100));
  assert.ok(snowDensity(0, 100) >= 0.2, 'never a perfectly clear night');
});

test('sky simulation is deterministic per seed', () => {
  const a = createSky(1907);
  const b = createSky(1907);
  for (let i = 0; i < 60 * 30; i++) {
    stepSky(a, 1 / 60, { storm: 0.2, altitude: 380, wind: 8 });
    stepSky(b, 1 / 60, { storm: 0.2, altitude: 380, wind: 8 });
  }
  assert.equal(a.meteorsSeen, b.meteorsSeen);
  assert.equal(a.intensity, b.intensity);
  assert.equal(a.flakes.length, SNOW_LAYERS.reduce((s, l) => s + l.count, 0));
  assert.deepEqual(
    a.flakes.map((f) => [Math.round(f.x), Math.round(f.y)]),
    b.flakes.map((f) => [Math.round(f.x), Math.round(f.y)]),
  );
});

test('meteors cross clear sky and hide from storm', () => {
  const clear = createSky(4411);
  let sawActive = false;
  for (let i = 0; i < 60 * 90; i++) {
    stepSky(clear, 1 / 60, { storm: 0, altitude: 400, wind: 6 });
    if (meteorActive(clear)) sawActive = true;
  }
  assert.ok(clear.meteorsSeen >= 2, `meteors scheduled (${clear.meteorsSeen})`);
  assert.ok(sawActive, 'a meteor was visibly crossing');

  const stormy = createSky(4411);
  for (let i = 0; i < 60 * 90; i++) {
    stepSky(stormy, 1 / 60, { storm: 1, altitude: 400, wind: 6 });
  }
  assert.equal(stormy.meteorsSeen, 0, 'no meteors inside the storm');
});

test('every route has landmarks that never move the mail', () => {
  for (const route of ROUTES) {
    const w = generateRoute(route);
    assert.ok(w.landmarks.length >= 5, `${route.id} landmarks`);
    for (const l of w.landmarks) {
      assert.ok(LANDMARK_KINDS[l.kind], `known kind ${l.kind}`);
      assert.ok(l.x > 400 && l.x < route.length - 400);
      assert.equal(l.y, w.groundAt(l.x));
      assert.equal(l.passed, false);
    }
    // Mail country unchanged by landmark generation.
    assert.equal(w.targets.length, route.drops);
    assert.equal(w.docks.length, route.docks);
    const summary = routeSummary(w);
    assert.equal(summary.mailboxes, route.drops);
    assert.equal(summary.landmarks.length, w.landmarks.length);
    assert.equal(summary.windBands.length, 3);
  }
});

test('landmark announcement triggers once, in range', () => {
  const w = generateRoute(ROUTES[0]);
  const plane = createPlane(ROUTES[0], 'breezy');
  const first = w.landmarks[0];
  plane.x = first.x + 500;
  assert.equal(landmarkNear(w.landmarks, plane), null);
  plane.x = first.x + 40;
  assert.equal(landmarkNear(w.landmarks, plane), first);
  first.passed = true;
  assert.notEqual(landmarkNear(w.landmarks, plane), first);
});

test('villages carry a keeper and a reputation', () => {
  const w = generateRoute(ROUTES[1]);
  for (const v of w.villages) {
    assert.ok(v.name && v.keeper && v.lore, `${v.name} inhabited`);
  }
  for (const t of w.targets) assert.ok(t.keeper, 'mailbox signed for');
});

test('wind bands are named and bounded', () => {
  assert.equal(windBandAt(50).name, 'Valley Air');
  assert.equal(windBandAt(200).name, 'Ridge Wind');
  assert.equal(windBandAt(500).name, 'Aurora Drift');
  assert.equal(windBandAt(140).index, 1);
  assert.equal(windBandAt(320).index, 2);
});

test('gusts breathe within their difficulty budget', () => {
  let maxCalm = 0, maxTempest = 0;
  for (let t = 0; t < 60; t += 0.25) {
    maxCalm = Math.max(maxCalm, Math.abs(gustAt(3000, t, 0.4)));
    maxTempest = Math.max(maxTempest, Math.abs(gustAt(3000, t, 1.7)));
  }
  assert.ok(maxCalm < 1.4, `calm gust ${maxCalm}`);
  assert.ok(maxTempest > maxCalm * 3, 'tempest gusts shoulder harder');
});

test('postmaster readouts agree with the physics', () => {
  const plane = createPlane(ROUTES[0], 'breezy');
  plane.vx = 40; plane.vy = 0;
  assert.ok(stallMargin(plane, ROUTES[0]) < 0.4, 'comfortable at cruise');
  plane.vx = 16;
  assert.ok(stallMargin(plane, ROUTES[0]) > 0.75, 'close to the stall');
  plane.oil = 100; plane.throttle = 0.4;
  const far = oilRangeKm(plane);
  plane.throttle = 1;
  assert.ok(oilRangeKm(plane) < far, 'full throttle burns range');
  plane.ice = 0; assert.equal(iceState(plane).level, 0);
  plane.ice = 0.5; assert.equal(iceState(plane).label, 'RIME BUILDING');
  plane.ice = 0.97; assert.equal(iceState(plane).level, 4);
});

test('combo scoring caps and resets', () => {
  assert.equal(comboPoints(300, 1), 300);
  assert.equal(comboPoints(300, 3), 900);
  assert.equal(comboPoints(300, 99), 1500, 'capped at x5');
  assert.equal(nextCombo(4, true), 5);
  assert.equal(nextCombo(5, true), 5);
  assert.equal(nextCombo(5, false), 1);
});

test('approach quality pays feather arrivals more', () => {
  const w = generateRoute(ROUTES[0]);
  const dock = w.docks[1];
  const plane = createPlane(ROUTES[0], 'breezy');
  plane.x = dock.x; plane.y = dock.y; plane.vx = 22; plane.vy = -1.6; plane.pitch = 0;
  const greased = approachQuality(plane, dock);
  assert.ok(greased > 0.9, `greased ${greased}`);
  assert.equal(landingBonus(greased).label, 'FEATHER ARRIVAL');
  plane.x = dock.x + dock.half * 0.9; plane.vy = -6; plane.pitch = 0.3; plane.vx = 38;
  const rough = approachQuality(plane, dock);
  assert.ok(rough < greased - 0.4);
  assert.ok(landingBonus(rough).points < landingBonus(greased).points);
});

test('hook proximity rises as the cable nears', () => {
  const w = generateRoute(ROUTES[0]);
  const hook = w.hooks[0];
  const plane = createPlane(ROUTES[0], 'breezy');
  plane.x = hook.x - 600; plane.y = hook.y;
  assert.equal(hookProximity(plane, hook), 0);
  plane.x = hook.x - 120;
  const near = hookProximity(plane, hook);
  assert.ok(near > 0.5 && near < 1);
  plane.x = hook.x;
  assert.equal(hookProximity(plane, hook), 1);
  hook.taken = true;
  assert.equal(hookProximity(plane, hook), 0);
});

test('ten commendations, including the two sky ones', () => {
  assert.equal(ACHIEVEMENTS.length, 10);
  const ids = ACHIEVEMENTS.map((a) => a.id);
  assert.ok(ids.includes('aurora-witness'));
  assert.ok(ids.includes('shooting-star'));
  assert.equal(new Set(ids).size, ids.length, 'no duplicate commendations');
});
