// Dawnbreak tests: the morning is earned, deed by deed, and the
// barrel roll is a real stunt with rules — not a free button.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDawn, setDawn, advanceDawn, stepDawn, dawnPhase,
  dawnPercent, dawnBonus, dawnPalette, canRoll, startRoll,
  rollPhase, recordRollTrail, flockState, DAWN_GAINS,
} from '../game/src/dawnbreak.js';

test('a route starts in the last dark hour', () => {
  const dawn = createDawn(1907);
  assert.equal(dawnPhase(dawn.progress).id, 'night');
  assert.ok(dawn.progress > 0 && dawn.progress < 0.28);
});

test('deeds lift the sun and phases announce once', () => {
  const dawn = createDawn(1);
  let changes = 0;
  for (let i = 0; i < 4; i++) {
    const r = advanceDawn(dawn, 'delivery');
    assert.ok(r.gained > 0);
    if (r.phaseChanged) changes += 1;
  }
  assert.ok(dawn.target > 0.6);
  assert.ok(changes >= 2, 'crossing hours of morning is announced');
  assert.equal(advanceDawn(dawn, 'nonsense').gained, 0);
});

test('a clean route can raise the full dawn, and no further', () => {
  const dawn = createDawn(2);
  for (let i = 0; i < 6; i++) advanceDawn(dawn, 'bullseye');
  for (let i = 0; i < 8; i++) advanceDawn(dawn, 'centre');
  advanceDawn(dawn, 'hook');
  assert.equal(dawn.target, 1);
  assert.equal(dawnPhase(dawn.target).id, 'full-dawn');
  assert.equal(dawnPercent(dawn), 100);
  assert.equal(dawnBonus(dawn), 300);
});

test('bullseyes raise more morning than plain deliveries', () => {
  assert.ok(DAWN_GAINS.bullseye > DAWN_GAINS.delivery);
  assert.ok(DAWN_GAINS.centre > DAWN_GAINS.hoop);
});

test('the sun climbs smoothly toward what was earned', () => {
  const dawn = createDawn(3);
  advanceDawn(dawn, 'bullseye');
  const before = dawn.progress;
  stepDawn(dawn, 1 / 60);
  assert.ok(dawn.progress > before, 'morning is visibly on its way');
  assert.ok(dawn.progress < dawn.target, 'but not teleported there');
  for (let i = 0; i < 60 * 30; i++) stepDawn(dawn, 1 / 60);
  assert.equal(dawn.progress, dawn.target);
});

test('setDawn poses an hour for title and screenshots', () => {
  const dawn = setDawn(createDawn(4), 0.72);
  assert.equal(dawn.progress, 0.72);
  assert.equal(dawnPhase(dawn.progress).id, 'sunrise');
  assert.equal(setDawn(dawn, 4).progress, 1);
});

test('palette hands night over to morning', () => {
  const night = dawnPalette(0.05);
  const morning = dawnPalette(0.95);
  assert.ok(morning.starAlpha < night.starAlpha);
  assert.ok(morning.auroraAlpha < night.auroraAlpha);
  assert.ok(morning.moonAlpha < night.moonAlpha);
  assert.ok(morning.sun.yFrac < night.sun.yFrac, 'the sun climbs');
  assert.ok(morning.sun.r > night.sun.r, 'and grows storybook-large');
  assert.notEqual(night.hor, morning.hor);
});

test('barrel roll needs airspeed, altitude and a rested wing', () => {
  const dawn = createDawn(5);
  const flying = { x: 0, y: 300, vx: 34, vy: 2, landed: null, dead: false, stalled: false };
  assert.equal(canRoll(dawn, flying, 10), true);
  assert.equal(canRoll(dawn, { ...flying, landed: 0 }, 10), false, 'dock zero is still a dock');
  assert.equal(canRoll(dawn, { ...flying, stalled: true }, 10), false);
  assert.equal(canRoll(dawn, { ...flying, vx: 4, vy: 0 }, 10), false);
  assert.equal(startRoll(dawn, flying, 10), true);
  assert.equal(dawn.rolls, 1);
  assert.equal(canRoll(dawn, flying, 10.4), false, 'cooldown holds');
  assert.equal(canRoll(dawn, flying, 13), true);
});

test('roll phase runs upright to upright and writes a trail', () => {
  const dawn = createDawn(6);
  const plane = { x: 100, y: 300, vx: 36, vy: 0, landed: null, dead: false, stalled: false };
  startRoll(dawn, plane, 20);
  assert.equal(rollPhase(dawn, 19.9), null);
  assert.ok(Math.abs(rollPhase(dawn, 20) - 0) < 0.01);
  const mid = rollPhase(dawn, 20.475);
  assert.ok(mid > 0.45 && mid < 0.55, 'halfway is inverted');
  assert.equal(rollPhase(dawn, 21.5), null);
  for (let i = 0; i < 20; i++) {
    plane.x += 8;
    recordRollTrail(dawn, plane, 20 + i * 0.04);
  }
  assert.ok(dawn.trail.length > 10);
  for (let i = 0; i < 60 * 3; i++) stepDawn(dawn, 1 / 60);
  assert.equal(dawn.trail.length, 0, 'the spiral fades');
});

test('dawn geese only fly once first light breaks', () => {
  const dark = setDawn(createDawn(7), 0.1);
  assert.equal(flockState(dark, 1280, 5).visible, false);
  const lit = setDawn(createDawn(7), 0.8);
  let seen = false;
  for (let t = 0; t < 46; t += 0.5) {
    if (flockState(lit, 1280, t).visible) seen = true;
  }
  assert.equal(seen, true);
});
