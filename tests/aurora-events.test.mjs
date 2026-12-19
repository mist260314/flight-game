// Tests for the night-shift event director: scheduling, envelopes,
// modifiers, scoring hooks, and the overlay's safety with a stub ctx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENT_KINDS,
  EVENT_DEFS,
  createEventDirector,
  eligibleKinds,
  forceEvent,
  stepEvents,
  eventEnvelope,
  surgeBandAt,
  eventModifiers,
  onEventDelivery,
  nextEventIn,
  activeEvent,
  formatCountdown,
  eventSummary,
  drawEventOverlay,
  smoothstep,
} from '../game/src/aurora-events.js';

const VILLAGES = ['Dawnmere', 'Kettleholm', 'Rimewick'];
const CTX = { planeY: 340, landed: false, targetsRemaining: 3, openVillages: VILLAGES };

function director(seed = 42) {
  return createEventDirector(seed, { villages: VILLAGES, firstEventAt: 5 });
}

// Step in small slices until predicate holds or the budget runs out.
function advance(d, seconds, ctx = CTX) {
  const notices = [];
  let left = seconds;
  while (left > 0) {
    const dt = Math.min(0.1, left);
    notices.push(...stepEvents(d, dt, ctx));
    left -= dt;
  }
  return notices;
}

function liveEvent(d, kind, ctx = CTX) {
  const ev = forceEvent(d, kind, ctx);
  assert.ok(ev, `expected ${kind} to be dealt`);
  advance(d, EVENT_DEFS[kind].announce + 0.2, ctx);
  assert.equal(ev.phase, 'active');
  return ev;
}

test('every kind has a complete definition', () => {
  assert.equal(EVENT_KINDS.length, 4);
  for (const kind of EVENT_KINDS) {
    const def = EVENT_DEFS[kind];
    assert.ok(def.title.length > 3);
    assert.ok(def.duration >= 15);
    assert.ok(def.announce > 0);
    assert.ok(def.weight > 0);
    assert.ok(def.blurb.length > 10);
  }
});

test('smoothstep is clamped and symmetric', () => {
  assert.equal(smoothstep(-2), 0);
  assert.equal(smoothstep(3), 1);
  assert.equal(smoothstep(0.5), 0.5);
  assert.ok(smoothstep(0.25) < 0.25);
  assert.ok(smoothstep(0.75) > 0.75);
});

test('the director deals deterministically from its seed', () => {
  const a = director(7);
  const b = director(7);
  const seqA = advance(a, 240).filter((n) => n.type === 'started').map((n) => n.event.kind);
  const seqB = advance(b, 240).filter((n) => n.type === 'started').map((n) => n.event.kind);
  assert.ok(seqA.length >= 3, `expected several events, got ${seqA.length}`);
  assert.deepEqual(seqA, seqB);
});

test('different seeds deal different nights', () => {
  const seq = (seed) =>
    advance(director(seed), 240).filter((n) => n.type === 'started').map((n) => n.event.kind).join(',');
  assert.notEqual(seq(11), seq(99));
});

test('no event is dealt twice in a row when a choice exists', () => {
  const d = director(123);
  const kinds = advance(d, 400).filter((n) => n.type === 'started').map((n) => n.event.kind);
  assert.ok(kinds.length >= 5);
  for (let i = 1; i < kinds.length; i++) assert.notEqual(kinds[i], kinds[i - 1]);
});

test('eligibility respects remaining mail and open villages', () => {
  const d = director();
  const none = eligibleKinds(d, { targetsRemaining: 0, openVillages: [] });
  assert.deepEqual(none, ['aurora-surge']);
  const all = eligibleKinds(d, CTX);
  assert.equal(all.length, 4);
});

test('announcement precedes the active window and sets a banner', () => {
  const d = director();
  const ev = forceEvent(d, 'urgent-parcel', CTX);
  assert.equal(ev.phase, 'announce');
  assert.ok(d.banner);
  assert.equal(d.banner.title, 'URGENT PARCEL');
  assert.equal(eventEnvelope(ev), 0);
  const notices = advance(d, EVENT_DEFS['urgent-parcel'].announce + 0.2);
  assert.ok(notices.some((n) => n.type === 'live'));
  assert.equal(ev.phase, 'active');
});

test('envelope rises, plateaus, and falls', () => {
  const d = director();
  const ev = liveEvent(d, 'aurora-surge');
  ev.age = ev.duration * 0.02;
  const early = eventEnvelope(ev);
  ev.age = ev.duration * 0.5;
  const mid = eventEnvelope(ev);
  ev.age = ev.duration * 0.97;
  const late = eventEnvelope(ev);
  assert.ok(early < mid);
  assert.equal(mid, 1);
  assert.ok(late < 0.4);
});

test('surge band drifts but stays in the cruising sky', () => {
  const d = director();
  const ev = liveEvent(d, 'aurora-surge');
  const centers = new Set();
  for (let t = 0; t < 60; t += 2) {
    const band = surgeBandAt(ev, d.time + t);
    assert.ok(band.low < band.center && band.center < band.high);
    assert.ok(band.center > 120 && band.center < 560);
    centers.add(Math.round(band.center));
  }
  assert.ok(centers.size > 4, 'band should breathe up and down');
});

test('riding the surge grants lift and melts ice; outside does not', () => {
  const d = director();
  const ev = liveEvent(d, 'aurora-surge');
  advance(d, 4); // reach the envelope plateau
  const band = surgeBandAt(ev, d.time);
  const inside = eventModifiers(d, { planeY: band.center, landed: false });
  assert.ok(inside.liftAccel > 1.5, `lift ${inside.liftAccel}`);
  assert.ok(inside.iceMelt > 0);
  assert.ok(inside.surgeDepth > 0.8);
  const outside = eventModifiers(d, { planeY: band.center + 400, landed: false });
  assert.equal(outside.liftAccel, 0);
  assert.equal(outside.iceMelt, 0);
  const parked = eventModifiers(d, { planeY: band.center, landed: true });
  assert.equal(parked.liftAccel, 0, 'no free lift while docked');
});

test('shooting-star mail pays a growing streak', () => {
  const d = director();
  liveEvent(d, 'shooting-star-mail');
  const first = onEventDelivery(d, { village: 'Dawnmere', grade: 'DELIVERED' });
  const second = onEventDelivery(d, { village: 'Kettleholm', grade: 'DELIVERED' });
  assert.equal(first.bonus, 90);
  assert.equal(second.bonus, 135);
  assert.equal(d.stats.starDeliveries, 2);
  assert.equal(d.stats.bonusPaid, 225);
  assert.ok(eventModifiers(d, CTX).starWindow);
});

test('festival pays only its own village, scaled by grade', () => {
  const d = director();
  const ev = liveEvent(d, 'village-festival');
  assert.ok(VILLAGES.includes(ev.village));
  const wrong = VILLAGES.find((v) => v !== ev.village);
  assert.equal(onEventDelivery(d, { village: wrong, grade: 'BULLSEYE' }).bonus, 0);
  const hit = onEventDelivery(d, { village: ev.village, grade: 'BULLSEYE' });
  assert.equal(hit.bonus, 210);
  assert.equal(d.stats.festivalDeliveries, 1);
  assert.equal(eventModifiers(d, CTX).festivalVillage, ev.village);
});

test('urgent parcel pays by seconds to spare and resolves once', () => {
  const d = director();
  const ev = liveEvent(d, 'urgent-parcel');
  advance(d, 10);
  const left = ev.duration - ev.age;
  const paid = onEventDelivery(d, { village: 'Dawnmere', grade: 'DELIVERED' });
  assert.equal(paid.bonus, Math.round(80 + left * 6));
  assert.equal(d.stats.urgentBeaten, 1);
  assert.equal(onEventDelivery(d, { village: 'Dawnmere', grade: 'DELIVERED' }).bonus, 0);
});

test('an unbeaten urgent parcel expires without penalty', () => {
  const d = director();
  liveEvent(d, 'urgent-parcel');
  const notices = advance(d, EVENT_DEFS['urgent-parcel'].duration + 2);
  assert.ok(notices.some((n) => n.type === 'expired'));
  assert.equal(d.stats.urgentMissed, 1);
  assert.equal(d.stats.bonusPaid, 0);
  assert.equal(activeEvent(d), null);
  assert.ok(nextEventIn(d) > 0);
});

test('surge delivery bonus needs the band, festival lanterns spawn', () => {
  const d = director();
  const ev = liveEvent(d, 'aurora-surge');
  advance(d, 4);
  const band = surgeBandAt(ev, d.time);
  const inside = onEventDelivery(d, { village: 'Dawnmere', grade: 'DELIVERED', planeY: band.center });
  assert.ok(inside.bonus > 30);
  const outside = onEventDelivery(d, { village: 'Dawnmere', grade: 'DELIVERED', planeY: band.center + 500 });
  assert.equal(outside.bonus, 0);
  const f = director(5);
  liveEvent(f, 'village-festival');
  advance(f, 6);
  assert.ok(f.motes.some((m) => m.kind === 'lantern'));
});

test('countdown formatting and summary lines read well', () => {
  assert.equal(formatCountdown(9.2), '10s');
  assert.equal(formatCountdown(75), '1m 15s');
  assert.equal(formatCountdown(-3), '0s');
  const quiet = director();
  assert.match(eventSummary(quiet), /quiet night/);
  liveEvent(quiet, 'shooting-star-mail');
  onEventDelivery(quiet, { village: 'Dawnmere', grade: 'DELIVERED' });
  assert.match(eventSummary(quiet), /meteor-witnessed/);
  assert.match(eventSummary(quiet), /\+90/);
});

test('overlay draws banner, ribbon, band and motes without a real canvas', () => {
  const calls = [];
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy(
    { createLinearGradient: () => gradient },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        return (...args) => calls.push([prop, ...args]);
      },
      set() { return true; },
    },
  );
  const d = director();
  liveEvent(d, 'aurora-surge');
  advance(d, 3);
  drawEventOverlay(ctx, d, 960, 540, 340);
  assert.ok(calls.some(([name]) => name === 'fillText'));
  assert.ok(calls.some(([name]) => name === 'fillRect'));
  drawEventOverlay(ctx, null, 960, 540, 340); // must not throw
  drawEventOverlay(null, d, 960, 540, 340);
});

test('history records finished stories for the logbook', () => {
  const d = director();
  liveEvent(d, 'shooting-star-mail');
  onEventDelivery(d, { village: 'Dawnmere', grade: 'DELIVERED' });
  advance(d, EVENT_DEFS['shooting-star-mail'].duration + 2);
  assert.equal(d.history.length, 1);
  assert.equal(d.history[0].kind, 'shooting-star-mail');
  assert.equal(d.history[0].bonusPaid, 90);
  assert.equal(d.stats.completed, 1);
});
