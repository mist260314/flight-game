// AURORA POST — tests for the Vesper race: rival, hoops, slipstream.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES, generateRoute } from '../game/src/world.js';
import {
  RIVAL_NAME, HOOP_RADIUS, generateHoops, nextHoop, hoopsThreaded,
  threadHoops, createRival, rivalCruiseSpeed, stepRival,
  racePosition, slipstream, slipstreamLabel, createRace,
  stepRaceBookkeeping, raceSummary,
} from '../game/src/rival.js';

test('hoops are seeded, spread along the road, and clear of the ground', () => {
  for (const route of ROUTES) {
    const world = generateRoute(route);
    const a = generateHoops(route, world.groundAt);
    const b = generateHoops(route, world.groundAt);
    assert.deepEqual(a, b, 'same seed, same hoops');
    assert.ok(a.length >= 6, `${route.id} has a real set of hoops`);
    assert.ok(a[0].x < 1700, 'first hoop arrives inside the opening minute');
    for (const hoop of a) {
      assert.equal(hoop.r, HOOP_RADIUS);
      assert.ok(hoop.y >= world.groundAt(hoop.x) + 120, 'hoop clears the ridge');
      assert.ok(hoop.y <= 540, 'hoop stays in the flying sky');
    }
    for (let i = 1; i < a.length; i++) assert.ok(a[i].x > a[i - 1].x, 'hoops run down the road');
  }
});

test('threading grades the crossing, not the frame', () => {
  const hoops = [{ id: 0, x: 1000, y: 300, r: HOOP_RADIUS, state: 'open', spin: 0 }];
  // Fast plane tunnels across the ring between frames, dead centre.
  let events = threadHoops(hoops, { x: 940, y: 292 }, { x: 1075, y: 308 });
  assert.equal(events.length, 1);
  assert.equal(events[0].grade, 'centre');
  assert.ok(events[0].points > 150 && events[0].boost > 0);
  assert.equal(hoops[0].state, 'centre');
  assert.equal(hoopsThreaded(hoops), 1);

  const edge = [{ id: 0, x: 1000, y: 300, r: HOOP_RADIUS, state: 'open', spin: 0 }];
  events = threadHoops(edge, { x: 970, y: 334 }, { x: 1030, y: 336 });
  assert.equal(events[0].grade, 'threaded');

  const near = [{ id: 0, x: 1000, y: 300, r: HOOP_RADIUS, state: 'open', spin: 0 }];
  events = threadHoops(near, { x: 970, y: 362 }, { x: 1030, y: 364 });
  assert.equal(events[0].grade, 'missed');
  assert.equal(events[0].points, 0);

  const far = [{ id: 0, x: 1000, y: 300, r: HOOP_RADIUS, state: 'open', spin: 0 }];
  events = threadHoops(far, { x: 970, y: 120 }, { x: 1030, y: 118 });
  assert.equal(events.length, 0, 'a route choice far from the hoop is not scolded');
  assert.equal(far[0].state, 'open');
});

test('nextHoop skips what is already settled', () => {
  const hoops = generateHoops(ROUTES[0]);
  hoops[0].state = 'threaded';
  assert.equal(nextHoop(hoops, 0).id, 1);
  assert.equal(nextHoop(hoops, ROUTES[0].length), null);
});

test('Vesper starts in sight, ahead, and in drawPlane shape', () => {
  const rival = createRival(ROUTES[0]);
  assert.equal(rival.name, RIVAL_NAME);
  assert.ok(rival.x > ROUTES[0].start.x && rival.x < ROUTES[0].start.x + 220);
  assert.ok(Math.abs(rival.y - ROUTES[0].start.y) < 90, 'visible from the first second');
  for (const key of ['vx', 'vy', 'pitch', 'throttle', 'parcels', 'ice', 'hookOut']) {
    assert.ok(key in rival, `rival carries ${key} for the painter`);
  }
});

test('rubber-banding: cocky ahead, proud behind, honest in between', () => {
  assert.ok(rivalCruiseSpeed(1200) < rivalCruiseSpeed(0));
  assert.ok(rivalCruiseSpeed(-800) > rivalCruiseSpeed(0));
  assert.ok(rivalCruiseSpeed(0, 'calm') < rivalCruiseSpeed(0, 'tempest'));
  const cruise = rivalCruiseSpeed(0, 'breezy');
  assert.ok(cruise > 32 && cruise < 42, 'an honest biplane pace a good pilot can beat');
});

test('Vesper flies the whole road and finishes at the final dock', () => {
  const route = ROUTES[0];
  const world = generateRoute(route);
  const race = createRace(route, world.groundAt);
  const player = { x: route.start.x, y: route.start.y, vx: 34, vy: 0, landed: null };
  let time = 0;
  for (let i = 0; i < 60 * 600 && !race.rival.finished; i++) {
    time += 1 / 60;
    player.x += 30 / 60; // a steady but beatable pilot
    stepRival(race.rival, player, route, race.hoops, world.groundAt, time, 1 / 60);
    assert.ok(race.rival.y > world.groundAt(race.rival.x) + 60, 'she never clips the ridge');
  }
  assert.ok(race.rival.finished, 'she reaches the final dock');
  assert.ok(time > 120 && time < 420, `her time is a real race (${Math.round(time)}s)`);
  assert.ok(race.rival.trail.length > 10, 'her contrail is laid down');
});

test('race position names the gap in metres', () => {
  const rival = { x: 1000, y: 300 };
  assert.equal(racePosition({ x: 1120 }, rival).place, 1);
  assert.match(racePosition({ x: 1120 }, rival).label, /1st/);
  assert.equal(racePosition({ x: 880 }, rival).place, 2);
  assert.match(racePosition({ x: 880 }, rival).label, /120 m back/);
});

test('slipstream rewards tucking in behind her, level and close', () => {
  const rival = { x: 1000, y: 320, finished: false };
  const tucked = slipstream({ x: 892, y: 326, landed: null }, rival);
  assert.ok(tucked.active && tucked.strength > 0.6, 'the sweet spot surges');
  assert.match(slipstreamLabel(tucked.strength), /SLIPSTREAM/);
  assert.equal(slipstream({ x: 1100, y: 320, landed: null }, rival).active, false, 'ahead of her is clean air');
  assert.equal(slipstream({ x: 892, y: 430, landed: null }, rival).active, false, 'too far below');
  assert.equal(slipstream({ x: 500, y: 320, landed: null }, rival).active, false, 'too far back');
  assert.equal(slipstream({ x: 980, y: 320, landed: null }, rival).active, false, 'too close to kiss her tail');
  assert.equal(slipstream({ x: 892, y: 320, landed: 1 }, rival).active, false, 'parked planes get no tow');
});

test('bookkeeping counts overtakes and slipstream seconds', () => {
  const route = ROUTES[0];
  const race = createRace(route);
  const player = { x: route.start.x, y: route.start.y, landed: null };
  // Sit in her slipstream for three seconds.
  player.x = race.rival.x - 108;
  player.y = race.rival.y;
  for (let i = 0; i < 180; i++) stepRaceBookkeeping(race, player, 10 + i / 60, 1 / 60);
  assert.ok(race.slipSeconds > 2.8);
  // Pass her, then fall back.
  player.x = race.rival.x + 80;
  stepRaceBookkeeping(race, player, 20, 1 / 60);
  assert.equal(race.overtakes, 1);
  player.x = race.rival.x - 300;
  stepRaceBookkeeping(race, player, 21, 1 / 60);
  assert.match(race.vesperLine, /Vesper/);
  const summary = raceSummary(race, true, race.hoops);
  assert.match(summary, /Vesper beaten/);
  assert.match(summary, /hoops threaded/);
});
