// AURORA POST — the Vesper race: a rival post plane, her aurora
// hoops, and the slipstream between you.
//
// Every route is now flown against Vesper, the night courier who
// has held the snowline record for eleven winters. She starts a
// wingspan ahead of you, visible from the first second, and she
// does not wait: she threads her own line through the country,
// easing off when she is far ahead (couriers get cocky) and
// opening the throttle when you pass her (couriers get proud).
// Beat her to the final dock and the logbook stamps the route
// "Vesper beaten"; lose and she still signs your manifest — the
// race is pressure, not a fail state.
//
// Strung along her line are the aurora hoops: rings of charged
// dawn-light she leaves hanging in the sky. Thread one and it
// bursts into green fire, pays points, feeds your combo and
// shoves a warm gust under your wing. Thread the bright heart of
// one and it pays nearly double. Miss one by a wingspan and it
// greys out behind you — the sky keeps score of near things.
//
// And when you tuck in behind her — close, level, in the churned
// air off her propeller — her slipstream takes hold: drag falls
// away, the scarf snaps straight, and the little biplane surges.
// It is the fastest way past her, and she knows it, which is why
// she weaves.
//
// All of it is pure logic over plain data, seeded per route, so
// the tests, the screenshots and a replay all race the same
// Vesper. Units are metres and seconds, y grows upward, exactly
// like the flight engine.

import { mulberry32, clamp, lerp } from './engine.js';

export const RIVAL_NAME = 'Vesper';
export const RIVAL_TITLE = 'Vesper, keeper of the snowline record';

// Hoop geometry. The ring is generous — threading it should feel
// like flying, not threading a needle — but the bright heart is
// small enough to be a skill shot at speed.
export const HOOP_RADIUS = 42;
export const HOOP_HEART = 0.42; // fraction of radius that counts as centre
export const HOOP_POINTS = { centre: 190, threaded: 110 };
export const HOOP_BOOST = { centre: 7.5, threaded: 4.5 }; // m/s of gust

// Slipstream window: behind her, not beside her, close enough to
// feel the prop wash, far enough not to kiss her tail.
export const SLIP_MIN_GAP = 34;
export const SLIP_MAX_GAP = 205;
export const SLIP_MAX_DY = 46;

// What Vesper says on the wireless, by race state. She is never
// cruel. She is worse: she is encouraging.
export const VESPER_LINES = {
  start: 'Vesper: "Morning, postie. Try to keep my lantern in sight."',
  ahead: 'Vesper: "You are flying well. I shall have to fly better."',
  behind: 'Vesper: "Tuck in behind me if you like. The air is warm there."',
  hoop: 'Vesper: "Clean through the hoop. The sky noticed."',
  centre: 'Vesper: "The very heart of it. Eleven winters, and you do that."',
  slipstream: 'Vesper: "Ah — you found my slipstream. Clever postie."',
  beaten: 'Vesper: "Beaten, fairly, before dawn. The record is yours."',
  wins: 'Vesper: "First to the dock. Your letters still arrived, postie."',
};

// --- Aurora hoops ----------------------------------------------------
// One hoop roughly every kilometre of road, the first inside the
// opening minute so the race teaches itself before the first
// mailbox. Heights ride a slow sine between the valley air and
// the aurora drift, so threading the set means working the whole
// sky — climb, dive, climb — instead of parking at one altitude.
export function generateHoops(route, groundAt = null) {
  const rng = mulberry32((route.seed ^ 0x85eb) >>> 0);
  const count = Math.max(6, Math.floor(route.length / 1020));
  const hoops = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.62) / count;
    const x = 640 + (route.length - 1500) * t + (rng() - 0.5) * 240;
    const wave = Math.sin(i * 1.35 + (route.seed % 7)) * 0.5 + 0.5;
    let y = lerp(238, 472, wave) + (rng() - 0.5) * 44;
    if (groundAt) y = Math.max(y, groundAt(x) + 128);
    y = clamp(y, 190, 540);
    hoops.push({
      id: i,
      x: Math.round(x),
      y: Math.round(y),
      r: HOOP_RADIUS,
      state: 'open', // open | centre | threaded | missed
      spin: rng() * Math.PI * 2,
    });
  }
  hoops.sort((a, b) => a.x - b.x);
  hoops.forEach((h, i) => { h.id = i; });
  return hoops;
}

// The next hoop still worth aiming at from position x.
export function nextHoop(hoops, x) {
  return hoops.find((h) => h.state === 'open' && h.x >= x - 30) || null;
}

export function hoopsThreaded(hoops) {
  return hoops.filter((h) => h.state === 'centre' || h.state === 'threaded').length;
}

// Crossing test with interpolation: the plane moves tens of
// metres per frame at full chat, so "is the plane inside the
// ring right now" would tunnel straight through hoops. Instead
// we ask where the flight path crossed the hoop's vertical plane
// between the previous and current position, and grade that.
export function threadHoops(hoops, prev, plane) {
  const events = [];
  if (!prev || plane.x <= prev.x) return events;
  for (const hoop of hoops) {
    if (hoop.state !== 'open') continue;
    if (prev.x >= hoop.x || plane.x < hoop.x) continue;
    const t = (hoop.x - prev.x) / Math.max(plane.x - prev.x, 0.001);
    const crossY = lerp(prev.y, plane.y, clamp(t, 0, 1));
    const off = Math.abs(crossY - hoop.y);
    if (off <= hoop.r * HOOP_HEART) {
      hoop.state = 'centre';
      events.push({ hoop, grade: 'centre', off, points: HOOP_POINTS.centre, boost: HOOP_BOOST.centre });
    } else if (off <= hoop.r) {
      hoop.state = 'threaded';
      events.push({ hoop, grade: 'threaded', off, points: HOOP_POINTS.threaded, boost: HOOP_BOOST.threaded });
    } else if (off <= hoop.r * 2.3) {
      // Close enough to see it grey out. Farther away than that
      // the hoop simply stays open behind you — no scolding for
      // a route choice, only for a near miss.
      hoop.state = 'missed';
      events.push({ hoop, grade: 'missed', off, points: 0, boost: 0 });
    }
  }
  return events;
}

// --- Vesper herself ----------------------------------------------------
// She is a plain object in the same shape drawPlane expects, so
// she renders through the identical layered-biplane painter with
// a teal-and-cream palette. No second art path to keep in sync.
export function createRival(route) {
  return {
    name: RIVAL_NAME,
    x: route.start.x + 118,
    y: route.start.y + 52,
    vx: 35, vy: 0,
    pitch: 0.04,
    throttle: 0.66,
    parcels: 3,
    ice: 0,
    stalled: false,
    landed: null,
    hookOut: false,
    dead: false,
    finished: false,
    finishTime: null,
    weavePhase: (route.seed % 13) * 0.7,
    trail: [],
  };
}

// Her cruising line: aim at the next hoop, otherwise ride a slow
// sine across the wind bands. She never aims at mailboxes — she
// already delivered hers, which is the insult and the point.
export function rivalTargetY(rival, hoops, groundAt, time) {
  const hoop = nextHoop(hoops, rival.x + 40);
  let y;
  if (hoop && hoop.x - rival.x < 720) {
    y = hoop.y;
  } else {
    y = 348 + Math.sin(time * 0.16 + rival.weavePhase) * 78;
  }
  if (groundAt) y = Math.max(y, groundAt(rival.x + 160) + 142);
  return clamp(y, 185, 545);
}

// Rubber-banding with a story: far ahead she eases off and
// sightsees; behind you she opens up. The band is wide and the
// speeds are honest biplane speeds, so a good pilot genuinely
// beats her and a sightseeing pilot genuinely loses — she is a
// pacer, not a wall.
export function rivalCruiseSpeed(gap, difficulty = 'breezy') {
  const base = difficulty === 'calm' ? 33.5 : difficulty === 'tempest' ? 39.5 : 36.5;
  if (gap > 900) return base - 6.5;
  if (gap > 450) return base - 3.2;
  if (gap < -520) return base + 6.0;
  if (gap < -180) return base + 3.4;
  return base;
}

export function stepRival(rival, player, route, hoops, groundAt, time, dt, difficulty = 'breezy') {
  if (rival.finished) return rival;
  const gap = rival.x - player.x;
  const targetY = rivalTargetY(rival, hoops, groundAt, time);
  // A gentle weave when the player is in her slipstream window:
  // she is trying to shake you off her tail, politely.
  const slip = slipstream(player, rival);
  const weave = slip.active ? Math.sin(time * 1.9 + rival.weavePhase) * 26 : 0;

  const wantVx = rivalCruiseSpeed(gap, difficulty)
    + clamp((targetY - rival.y) * -0.012, -2.4, 2.4); // dives gain, climbs cost
  rival.vx = lerp(rival.vx, wantVx, Math.min(1, dt * 0.55));
  const wantVy = clamp((targetY + weave - rival.y) * 0.42, -17, 15);
  rival.vy = lerp(rival.vy, wantVy, Math.min(1, dt * 1.7));
  rival.x += rival.vx * dt;
  rival.y += rival.vy * dt;
  rival.pitch = lerp(rival.pitch, Math.atan2(rival.vy, Math.max(rival.vx, 8)) * 0.82, Math.min(1, dt * 3));
  rival.throttle = clamp(0.52 + (rival.vx - 30) / 42, 0.4, 0.95);

  if (groundAt) {
    const floor = groundAt(rival.x) + 96;
    if (rival.y < floor) { rival.y = floor; rival.vy = Math.max(rival.vy, 2); }
  }
  rival.y = clamp(rival.y, 150, 585);

  // Contrail breadcrumbs for the painter: her line through the
  // sky stays visible for a few seconds, teal against the dawn.
  // Sampled by distance, not by frame, so the ribbon is hundreds
  // of metres long at any refresh rate.
  const tail = { x: rival.x - 30, y: rival.y - 4 };
  const last = rival.trail[0];
  if (!last || Math.hypot(tail.x - last.x, tail.y - last.y) > 11) {
    rival.trail.unshift(tail);
    if (rival.trail.length > 40) rival.trail.pop();
  }

  if (rival.x >= route.length - 520) {
    rival.x = route.length - 520;
    rival.finished = true;
    rival.finishTime = time;
  }
  return rival;
}

// --- Race state ---------------------------------------------------------
export function racePosition(player, rival) {
  const gap = Math.round(player.x - rival.x);
  return {
    place: gap >= 0 ? 1 : 2,
    gap, // metres, + means you lead
    label: gap >= 0 ? `1st · +${gap} m ahead` : `2nd · ${Math.abs(gap)} m back`,
  };
}

// The slipstream: strength 0..1 by how squarely you sit in the
// churned air behind her. The orchestrator turns strength into
// thrust and a straightened scarf; the HUD turns it into words.
export function slipstream(player, rival) {
  const gap = rival.x - player.x;
  const dy = Math.abs(player.y - rival.y);
  if (player.landed || rival.finished) return { active: false, strength: 0, gap, dy };
  if (gap < SLIP_MIN_GAP || gap > SLIP_MAX_GAP || dy > SLIP_MAX_DY) {
    return { active: false, strength: 0, gap, dy };
  }
  const along = 1 - Math.abs(gap - 108) / 118; // sweet spot ~108 m back
  const across = 1 - dy / SLIP_MAX_DY;
  const strength = clamp(along * 0.55 + across * 0.65, 0, 1);
  return { active: strength > 0.22, strength, gap, dy };
}

export function slipstreamLabel(strength) {
  if (strength >= 0.72) return 'SLIPSTREAM — SURGING';
  if (strength >= 0.42) return 'IN HER SLIPSTREAM';
  if (strength > 0.22) return 'PROP WASH — TUCK IN';
  return '';
}

// One-call race creation for the orchestrator: rival, hoops, and
// the bookkeeping the results screen stamps at the end.
export function createRace(route, groundAt = null) {
  return {
    rival: createRival(route),
    hoops: generateHoops(route, groundAt),
    overtakes: 0,
    wasLeading: false,
    slipSeconds: 0,
    bestGap: 0,
    vesperLine: VESPER_LINES.start,
    lineAt: 0,
  };
}

// Advance the race bookkeeping (not the physics): overtakes,
// slipstream time, and which of Vesper's lines is current.
export function stepRaceBookkeeping(race, player, time, dt) {
  const pos = racePosition(player, race.rival);
  if (pos.place === 1 && !race.wasLeading && time > 4) {
    race.overtakes += 1;
    race.vesperLine = VESPER_LINES.ahead;
    race.lineAt = time;
  }
  if (pos.place === 2 && race.wasLeading && time > 4) {
    race.vesperLine = VESPER_LINES.behind;
    race.lineAt = time;
  }
  race.wasLeading = pos.place === 1;
  race.bestGap = Math.max(race.bestGap, pos.gap);
  const slip = slipstream(player, race.rival);
  if (slip.active) {
    if (race.slipSeconds === 0) {
      race.vesperLine = VESPER_LINES.slipstream;
      race.lineAt = time;
    }
    race.slipSeconds += dt;
  }
  return { pos, slip };
}

export function raceSummary(race, playerWon, hoops) {
  const threaded = hoopsThreaded(hoops);
  const parts = [];
  parts.push(playerWon ? 'Vesper beaten to the final dock' : 'Vesper reached the dock first');
  parts.push(`${threaded}/${hoops.length} aurora hoops threaded`);
  if (race.overtakes > 0) parts.push(`${race.overtakes} overtake${race.overtakes === 1 ? '' : 's'}`);
  if (race.slipSeconds >= 2) parts.push(`${Math.round(race.slipSeconds)}s in her slipstream`);
  return parts.join(' · ');
}
