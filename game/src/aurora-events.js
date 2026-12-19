// AURORA POST — the night-shift event director.
//
// A route used to be weather plus geography: the same sky, flown the
// same way, scored the same way. This module gives each flight a
// small cast of timed happenings that ask the pilot to change plans
// mid-route:
//
//   * Aurora surge      — a bright tide of charged air settles into
//                         one altitude band and drifts slowly up and
//                         down. Ride inside the band and the wing
//                         finds extra lift while rime ice quietly
//                         sublimates off it; leave the band and the
//                         gift stops. It rewards altitude discipline.
//   * Shooting-star mail— a meteor crosses and, for a short window,
//                         every parcel signed for is "witnessed":
//                         flat bonus, growing with each delivery in
//                         the window. It rewards tempo.
//   * Village festival  — one village below lights every lantern it
//                         owns. Deliver there while the lamps burn
//                         and the village pays a festival bonus scaled
//                         by how clean the drop was. It rewards
//                         choosing an order of villages on purpose.
//   * Urgent parcel     — the postmaster flags the next delivery as
//                         urgent. Beat the countdown and the bonus
//                         is paid by the seconds to spare; miss it
//                         and nothing is taken away — the mail is
//                         still the mail. It rewards commitment.
//
// Everything here is deterministic: the director carries its own
// seeded generator, so a route seed always deals the same sequence
// of nights, and the pure logic (scheduling, envelopes, modifiers,
// scoring) can be unit-tested without a canvas. Drawing lives at
// the bottom and only reads state; it never advances it.

export const EVENT_KINDS = Object.freeze([
  'aurora-surge',
  'shooting-star-mail',
  'village-festival',
  'urgent-parcel',
]);

// Static tuning for each happening. Durations are seconds of active
// time (after the announcement lead-in). Weights steer how often a
// kind is dealt when several are eligible.
export const EVENT_DEFS = Object.freeze({
  'aurora-surge': Object.freeze({
    kind: 'aurora-surge',
    title: 'AURORA SURGE',
    glyph: '≋',
    color: '#8ef0c8',
    duration: 26,
    announce: 3.2,
    weight: 3,
    blurb: 'Charged air pools in one band — ride it for lift and clear wings.',
  }),
  'shooting-star-mail': Object.freeze({
    kind: 'shooting-star-mail',
    title: 'SHOOTING-STAR MAIL',
    glyph: '✦',
    color: '#ffe9a8',
    duration: 18,
    announce: 2.4,
    weight: 2,
    blurb: 'Deliver while the meteor burns; each signing pays more.',
  }),
  'village-festival': Object.freeze({
    kind: 'village-festival',
    title: 'VILLAGE FESTIVAL',
    glyph: '✿',
    color: '#ffb37a',
    duration: 34,
    announce: 3.6,
    weight: 2,
    blurb: 'One village has lit every lantern. Bring its mail home first.',
  }),
  'urgent-parcel': Object.freeze({
    kind: 'urgent-parcel',
    title: 'URGENT PARCEL',
    glyph: '✉',
    color: '#ff9a7a',
    duration: 30,
    announce: 2.8,
    weight: 2,
    blurb: 'The next delivery is flagged urgent. Beat the postmark clock.',
  }),
});

const DEFAULTS = Object.freeze({
  firstEventAt: 14, // seconds into the flight before the first dealing
  gapMin: 16, // quiet sky between happenings, at minimum
  gapMax: 30, // ...and at most, before the director deals again
  maxConcurrent: 1, // one story at a time keeps the banner honest
});

// ---------------------------------------------------------------------------
// Small deterministic helpers (no Math.random anywhere in the logic).
// ---------------------------------------------------------------------------

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampRange(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Smoothstep easing used for every envelope edge so events swell in
// and sigh out instead of switching like a lamp.
export function smoothstep(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

// Strength of an event across its life: 0 during the announcement,
// a smooth rise, a plateau, then a smooth fall in the last fifth.
export function eventEnvelope(event) {
  if (!event || event.phase === 'announce' || event.phase === 'done') return 0;
  const total = Math.max(0.001, event.duration);
  const t = clamp01(event.age / total);
  const rise = smoothstep(t / 0.14);
  const fall = 1 - smoothstep((t - 0.8) / 0.2);
  return clamp01(Math.min(rise, fall));
}

// A tiny xorshift generator: fast, seedable, and good enough for
// dealing weather. State lives on the director so a saved flight
// could resume the same night.
function nextRandom(director) {
  let s = director.rngState >>> 0;
  if (s === 0) s = 0x9e3779b9;
  s ^= (s << 13) >>> 0;
  s ^= s >>> 17;
  s ^= (s << 5) >>> 0;
  director.rngState = s >>> 0;
  return director.rngState / 4294967296;
}

function randomBetween(director, lo, hi) {
  return lo + nextRandom(director) * (hi - lo);
}

function pickWeighted(director, kinds) {
  let total = 0;
  for (const kind of kinds) total += EVENT_DEFS[kind].weight;
  let roll = nextRandom(director) * total;
  for (const kind of kinds) {
    roll -= EVENT_DEFS[kind].weight;
    if (roll <= 0) return kind;
  }
  return kinds[kinds.length - 1];
}

// ---------------------------------------------------------------------------
// Director construction
// ---------------------------------------------------------------------------

export function createEventDirector(seed = 1, options = {}) {
  const villages = Array.isArray(options.villages)
    ? options.villages.filter((v) => typeof v === 'string' && v.length > 0)
    : [];
  const director = {
    seed: Math.floor(Math.abs(seed)) || 1,
    rngState: (Math.floor(Math.abs(seed)) * 2654435761) >>> 0 || 0x2545f491,
    time: 0,
    villages,
    active: [],
    history: [],
    banner: null,
    nextAt: options.firstEventAt ?? DEFAULTS.firstEventAt,
    gapMin: options.gapMin ?? DEFAULTS.gapMin,
    gapMax: options.gapMax ?? DEFAULTS.gapMax,
    maxConcurrent: Math.max(1, options.maxConcurrent ?? DEFAULTS.maxConcurrent),
    lastKind: null,
    dealt: 0,
    stats: {
      started: 0,
      completed: 0,
      expired: 0,
      bonusPaid: 0,
      surgeSecondsRidden: 0,
      starDeliveries: 0,
      festivalDeliveries: 0,
      urgentBeaten: 0,
      urgentMissed: 0,
    },
    // Decorative motes (festival lanterns, surge sparks). Updated by
    // the logic step so drawing stays a pure read.
    motes: [],
  };
  return director;
}

// Which kinds may be dealt right now. A festival needs a village
// that still waits for mail; an urgent parcel is pointless when
// nothing is left to deliver; a surge wants some sky to pool in.
export function eligibleKinds(director, context = {}) {
  const kinds = [];
  const remaining = context.targetsRemaining ?? 1;
  const openVillages = openVillageNames(director, context);
  for (const kind of EVENT_KINDS) {
    if (kind === 'village-festival' && openVillages.length === 0) continue;
    if (kind === 'urgent-parcel' && remaining <= 0) continue;
    if (kind === 'shooting-star-mail' && remaining <= 0) continue;
    kinds.push(kind);
  }
  // Avoid dealing the same story twice in a row when there is a
  // choice; a repeated surge back-to-back reads as a bug, not fate.
  if (kinds.length > 1 && director.lastKind) {
    const filtered = kinds.filter((k) => k !== director.lastKind);
    if (filtered.length > 0) return filtered;
  }
  return kinds;
}

function openVillageNames(director, context = {}) {
  if (Array.isArray(context.openVillages)) {
    return context.openVillages.filter((v) => typeof v === 'string' && v);
  }
  return director.villages.slice();
}

// ---------------------------------------------------------------------------
// Dealing a new event
// ---------------------------------------------------------------------------

function dealEvent(director, context) {
  const kinds = eligibleKinds(director, context);
  if (kinds.length === 0) return null;
  const kind = pickWeighted(director, kinds);
  const def = EVENT_DEFS[kind];
  director.dealt += 1;
  const event = {
    id: director.dealt,
    kind,
    title: def.title,
    glyph: def.glyph,
    color: def.color,
    blurb: def.blurb,
    phase: 'announce',
    announceLeft: def.announce,
    age: 0,
    duration: def.duration * randomBetween(director, 0.9, 1.15),
    startedAt: director.time,
    deliveries: 0,
    bonusPaid: 0,
    resolved: false,
  };
  if (kind === 'aurora-surge') {
    // The charged band parks somewhere in the cruising sky and then
    // breathes up and down on a slow sine, so holding it is a small
    // act of flying rather than a parking spot.
    event.bandCenter = randomBetween(director, 210, 470);
    event.bandHalfHeight = randomBetween(director, 62, 92);
    event.bandDriftAmp = randomBetween(director, 26, 54);
    event.bandDriftPeriod = randomBetween(director, 11, 17);
    event.bandPhase = randomBetween(director, 0, Math.PI * 2);
    event.liftAccel = randomBetween(director, 2.6, 3.8);
  } else if (kind === 'village-festival') {
    const open = openVillageNames(director, context);
    const idx = Math.floor(nextRandom(director) * open.length) % open.length;
    event.village = open[idx];
    event.baseBonus = 140;
  } else if (kind === 'shooting-star-mail') {
    event.baseBonus = 90;
    event.streakStep = 45;
  } else if (kind === 'urgent-parcel') {
    event.baseBonus = 80;
    event.perSecondBonus = 6;
  }
  director.active.push(event);
  director.lastKind = kind;
  director.stats.started += 1;
  director.banner = bannerFor(event, 'announce');
  return event;
}

function bannerFor(event, mood) {
  const detail =
    event.kind === 'village-festival' && event.village
      ? `${event.village} has lit every lantern`
      : event.blurb;
  return {
    eventId: event.id,
    kind: event.kind,
    title: event.title,
    glyph: event.glyph,
    color: event.color,
    detail,
    mood,
    age: 0,
    life: mood === 'announce' ? EVENT_DEFS[event.kind].announce + 1.6 : 3.4,
  };
}

// Force a specific kind (used by tests and by any future scripted
// route moment). Returns the dealt event or null if ineligible.
export function forceEvent(director, kind, context = {}) {
  if (!EVENT_DEFS[kind]) return null;
  const savedLast = director.lastKind;
  director.lastKind = null;
  const kinds = eligibleKinds(director, context);
  director.lastKind = savedLast;
  if (!kinds.includes(kind)) return null;
  // Deal through the normal path but pin the weighted choice by
  // temporarily narrowing eligibility to the requested kind.
  const original = director.villages;
  const event = (() => {
    const def = EVENT_DEFS[kind];
    director.dealt += 1;
    const ev = {
      id: director.dealt,
      kind,
      title: def.title,
      glyph: def.glyph,
      color: def.color,
      blurb: def.blurb,
      phase: 'announce',
      announceLeft: def.announce,
      age: 0,
      duration: def.duration,
      startedAt: director.time,
      deliveries: 0,
      bonusPaid: 0,
      resolved: false,
    };
    if (kind === 'aurora-surge') {
      ev.bandCenter = 340;
      ev.bandHalfHeight = 78;
      ev.bandDriftAmp = 38;
      ev.bandDriftPeriod = 14;
      ev.bandPhase = 0;
      ev.liftAccel = 3.2;
    } else if (kind === 'village-festival') {
      const open = openVillageNames(director, context);
      ev.village = open[0];
      ev.baseBonus = 140;
    } else if (kind === 'shooting-star-mail') {
      ev.baseBonus = 90;
      ev.streakStep = 45;
    } else if (kind === 'urgent-parcel') {
      ev.baseBonus = 80;
      ev.perSecondBonus = 6;
    }
    return ev;
  })();
  director.villages = original;
  director.active.push(event);
  director.lastKind = kind;
  director.stats.started += 1;
  director.banner = bannerFor(event, 'announce');
  return event;
}

// ---------------------------------------------------------------------------
// Per-frame logic
// ---------------------------------------------------------------------------

// Advance the director. Context describes the flight right now:
// { planeX, planeY, landed, targetsRemaining, openVillages }.
// Returns notices for the caller to announce: started / live /
// ended / expired, each carrying the event snapshot.
export function stepEvents(director, dt, context = {}) {
  const notices = [];
  if (!director || !(dt > 0)) return notices;
  const step = Math.min(dt, 0.25);
  director.time += step;

  if (director.banner) {
    director.banner.age += step;
    if (director.banner.age >= director.banner.life) director.banner = null;
  }

  // Deal a new happening when the sky has been quiet long enough.
  if (
    director.active.length < director.maxConcurrent &&
    director.time >= director.nextAt &&
    (context.targetsRemaining ?? 1) > 0
  ) {
    const dealt = dealEvent(director, context);
    if (dealt) notices.push({ type: 'started', event: dealt });
    else director.nextAt = director.time + 6;
  }

  for (const event of director.active) {
    if (event.phase === 'announce') {
      event.announceLeft -= step;
      if (event.announceLeft <= 0) {
        event.phase = 'active';
        event.age = 0;
        director.banner = bannerFor(event, 'live');
        notices.push({ type: 'live', event });
      }
      continue;
    }
    if (event.phase !== 'active') continue;
    event.age += step;
    if (event.kind === 'aurora-surge') {
      const mods = surgeAt(director, event, context.planeY ?? -9999);
      if (mods.inside && !context.landed) {
        director.stats.surgeSecondsRidden += step;
      }
      spawnSurgeMotes(director, event, step);
    } else if (event.kind === 'village-festival') {
      spawnFestivalMotes(director, event, step);
    } else if (event.kind === 'shooting-star-mail') {
      spawnStarMotes(director, event, step);
    }
    if (event.age >= event.duration) {
      event.phase = 'done';
      const wasResolved = event.resolved;
      director.stats.completed += 1;
      if (!wasResolved && event.kind === 'urgent-parcel') {
        director.stats.urgentMissed += 1;
        director.stats.expired += 1;
        notices.push({ type: 'expired', event });
      } else {
        notices.push({ type: 'ended', event });
      }
      director.history.push({
        kind: event.kind,
        village: event.village ?? null,
        deliveries: event.deliveries,
        bonusPaid: event.bonusPaid,
        resolved: wasResolved,
        endedAt: director.time,
      });
    }
  }

  const before = director.active.length;
  director.active = director.active.filter((e) => e.phase !== 'done');
  if (before > 0 && director.active.length === 0) {
    director.nextAt =
      director.time + randomBetween(director, director.gapMin, director.gapMax);
  }

  stepMotes(director, step);
  return notices;
}

// Where the surge band sits right now, and whether an altitude is
// inside it. `depth` is 1 at the band's heart, 0 at its edges.
export function surgeBandAt(event, time) {
  if (!event || event.kind !== 'aurora-surge') return null;
  const drift =
    Math.sin(((time - event.startedAt) / event.bandDriftPeriod) * Math.PI * 2 +
      event.bandPhase) * event.bandDriftAmp;
  return {
    center: event.bandCenter + drift,
    halfHeight: event.bandHalfHeight,
    low: event.bandCenter + drift - event.bandHalfHeight,
    high: event.bandCenter + drift + event.bandHalfHeight,
  };
}

function surgeAt(director, event, altitude) {
  const band = surgeBandAt(event, director.time);
  if (!band) return { inside: false, depth: 0, band: null };
  const offset = Math.abs(altitude - band.center);
  const depth = clamp01(1 - offset / band.halfHeight);
  return { inside: offset <= band.halfHeight, depth: smoothstep(depth), band };
}

// The combined physical/scoring weather the active events impose.
// The caller applies liftAccel to vertical velocity, iceMelt to the
// wing-ice amount, and reads scoreMultiplier for flavour readouts.
export function eventModifiers(director, context = {}) {
  const mods = {
    liftAccel: 0,
    iceMelt: 0,
    scoreMultiplier: 1,
    surgeDepth: 0,
    surgeBand: null,
    festivalVillage: null,
    urgentSecondsLeft: null,
    starWindow: false,
    labels: [],
  };
  if (!director) return mods;
  for (const event of director.active) {
    if (event.phase !== 'active') continue;
    const strength = eventEnvelope(event);
    if (event.kind === 'aurora-surge') {
      const surge = surgeAt(director, event, context.planeY ?? -9999);
      mods.surgeBand = surge.band;
      mods.surgeDepth = surge.depth * strength;
      if (surge.inside && !context.landed) {
        mods.liftAccel += event.liftAccel * surge.depth * strength;
        mods.iceMelt += 0.045 * surge.depth * strength;
      }
      if (surge.inside) mods.labels.push('riding the surge');
    } else if (event.kind === 'village-festival') {
      mods.festivalVillage = event.village ?? null;
      mods.labels.push(`festival at ${event.village}`);
    } else if (event.kind === 'shooting-star-mail') {
      mods.starWindow = true;
      mods.scoreMultiplier = Math.max(mods.scoreMultiplier, 1.25);
      mods.labels.push('meteor witnessed');
    } else if (event.kind === 'urgent-parcel') {
      mods.urgentSecondsLeft = Math.max(0, event.duration - event.age);
      mods.labels.push('urgent postmark');
    }
  }
  return mods;
}

// ---------------------------------------------------------------------------
// Scoring hooks
// ---------------------------------------------------------------------------

const GRADE_FACTOR = Object.freeze({
  BULLSEYE: 1.5,
  DELIVERED: 1,
  GOOD: 1,
  NEARLY: 0.4,
});

// A parcel was signed for. Pays every active event that cares about
// this delivery and reports the total plus human-readable reasons
// for the popup line. Urgent parcels resolve on first delivery.
export function onEventDelivery(director, delivery = {}) {
  const result = { bonus: 0, reasons: [] };
  if (!director) return result;
  const gradeFactor = GRADE_FACTOR[delivery.grade] ?? 1;
  for (const event of director.active) {
    if (event.phase !== 'active') continue;
    let paid = 0;
    if (event.kind === 'shooting-star-mail') {
      paid = Math.round(
        (event.baseBonus + event.deliveries * event.streakStep) * gradeFactor,
      );
      event.deliveries += 1;
      director.stats.starDeliveries += 1;
      result.reasons.push(`meteor-witnessed +${paid}`);
    } else if (
      event.kind === 'village-festival' &&
      delivery.village &&
      delivery.village === event.village
    ) {
      paid = Math.round(event.baseBonus * gradeFactor);
      event.deliveries += 1;
      event.resolved = true;
      director.stats.festivalDeliveries += 1;
      result.reasons.push(`${event.village} festival +${paid}`);
    } else if (event.kind === 'urgent-parcel' && !event.resolved) {
      const secondsLeft = Math.max(0, event.duration - event.age);
      paid = Math.round(
        (event.baseBonus + secondsLeft * event.perSecondBonus) * gradeFactor,
      );
      event.deliveries += 1;
      event.resolved = true;
      director.stats.urgentBeaten += 1;
      result.reasons.push(`urgent, ${Math.ceil(secondsLeft)}s to spare +${paid}`);
      // The story is told; let the banner bow out early.
      event.age = Math.max(event.age, event.duration - 1.2);
    } else if (event.kind === 'aurora-surge') {
      const surge = surgeAt(director, event, delivery.planeY ?? -9999);
      if (surge.inside) {
        paid = Math.round(60 * surge.depth * eventEnvelope(event) * gradeFactor);
        if (paid > 0) {
          event.deliveries += 1;
          result.reasons.push(`signed inside the surge +${paid}`);
        }
      }
    }
    if (paid > 0) {
      event.bonusPaid += paid;
      director.stats.bonusPaid += paid;
      result.bonus += paid;
    }
  }
  return result;
}

// Seconds until the next dealing, or null while a story is running.
export function nextEventIn(director) {
  if (!director || director.active.length > 0) return null;
  return Math.max(0, director.nextAt - director.time);
}

export function activeEvent(director) {
  if (!director || director.active.length === 0) return null;
  return director.active[0];
}

export function formatCountdown(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0s';
  const whole = Math.ceil(seconds);
  if (whole < 60) return `${whole}s`;
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

// One-line summary for the results screen / logbook.
export function eventSummary(director) {
  if (!director) return 'A quiet night; no happenings were dealt.';
  const s = director.stats;
  const parts = [];
  if (s.bonusPaid > 0) parts.push(`event bonuses +${s.bonusPaid}`);
  if (s.surgeSecondsRidden >= 3) {
    parts.push(`rode the surge ${Math.round(s.surgeSecondsRidden)}s`);
  }
  if (s.starDeliveries > 0) parts.push(`${s.starDeliveries} meteor-witnessed`);
  if (s.festivalDeliveries > 0) parts.push('festival mail delivered');
  if (s.urgentBeaten > 0) parts.push(`${s.urgentBeaten} urgent beaten`);
  if (s.urgentMissed > 0) parts.push(`${s.urgentMissed} urgent missed`);
  if (parts.length === 0) return 'A quiet night; no happenings were dealt.';
  return `Night happenings: ${parts.join(' · ')}.`;
}

// ---------------------------------------------------------------------------
// Decorative motes — lanterns, sparks, meteor glitter. Pure state,
// advanced by stepEvents, painted by drawEventOverlay.
// ---------------------------------------------------------------------------

function spawnMote(director, mote) {
  if (director.motes.length > 140) director.motes.shift();
  director.motes.push(mote);
}

function spawnSurgeMotes(director, event, dt) {
  const band = surgeBandAt(event, director.time);
  if (!band || nextRandom(director) > dt * 14) return;
  spawnMote(director, {
    kind: 'spark',
    x: randomBetween(director, 0, 1), // fraction of view width
    y: band.center + randomBetween(director, -band.halfHeight, band.halfHeight),
    vx: randomBetween(director, 6, 22),
    vy: randomBetween(director, -4, 4),
    life: 0,
    maxLife: randomBetween(director, 1.2, 2.4),
    size: randomBetween(director, 1.2, 2.6),
    worldY: true,
  });
}

function spawnFestivalMotes(director, event, dt) {
  if (nextRandom(director) > dt * 5) return;
  spawnMote(director, {
    kind: 'lantern',
    x: randomBetween(director, 0.06, 0.94),
    y: randomBetween(director, 0.72, 0.98), // fraction of view height
    vx: randomBetween(director, -3, 3),
    vy: randomBetween(director, -14, -8),
    life: 0,
    maxLife: randomBetween(director, 4, 7),
    size: randomBetween(director, 3, 5.5),
    worldY: false,
    sway: randomBetween(director, 0, Math.PI * 2),
  });
}

function spawnStarMotes(director, event, dt) {
  if (nextRandom(director) > dt * 10) return;
  spawnMote(director, {
    kind: 'glitter',
    x: randomBetween(director, 0.1, 0.95),
    y: randomBetween(director, 0.05, 0.4),
    vx: randomBetween(director, -30, -14),
    vy: randomBetween(director, 8, 16),
    life: 0,
    maxLife: randomBetween(director, 0.7, 1.4),
    size: randomBetween(director, 1, 2.2),
    worldY: false,
  });
}

function stepMotes(director, dt) {
  for (const mote of director.motes) {
    mote.life += dt;
    if (mote.worldY) {
      mote.x += (mote.vx * dt) / 960;
      mote.y += mote.vy * dt;
    } else {
      mote.x += (mote.vx * dt) / 960;
      mote.y += (mote.vy * dt) / 540;
      if (mote.kind === 'lantern') {
        mote.x += Math.sin(director.time * 1.7 + (mote.sway ?? 0)) * dt * 0.004;
      }
    }
  }
  director.motes = director.motes.filter((m) => m.life < m.maxLife);
}

// ---------------------------------------------------------------------------
// Canvas overlay — banner, countdown ribbon, surge band hint, motes.
// Reads state only; safe to call with any 2D context.
// ---------------------------------------------------------------------------

function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawBanner(ctx, director, viewW) {
  const banner = director.banner;
  if (!banner) return;
  const fadeIn = smoothstep(banner.age / 0.45);
  const fadeOut = 1 - smoothstep((banner.age - (banner.life - 0.7)) / 0.7);
  const alpha = clamp01(Math.min(fadeIn, fadeOut));
  if (alpha <= 0) return;
  const w = Math.min(520, viewW - 80);
  const h = 54;
  const x = (viewW - w) / 2;
  const y = 74 - (1 - fadeIn) * 10;
  ctx.save();
  ctx.globalAlpha = alpha;
  roundedRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = 'rgba(16, 22, 38, 0.72)';
  ctx.fill();
  ctx.strokeStyle = banner.color;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = banner.color;
  ctx.font = '700 17px Georgia, serif';
  const headline =
    banner.mood === 'announce'
      ? `${banner.glyph}  ${banner.title}  ${banner.glyph}`
      : `${banner.glyph}  ${banner.title} — NOW  ${banner.glyph}`;
  ctx.fillText(headline, viewW / 2, y + 22);
  ctx.fillStyle = 'rgba(237, 226, 200, 0.92)';
  ctx.font = '13px Georgia, serif';
  ctx.fillText(banner.detail, viewW / 2, y + 42);
  ctx.restore();
}

function drawCountdownRibbon(ctx, director, viewW) {
  const event = activeEvent(director);
  if (!event || event.phase !== 'active') return;
  const left = Math.max(0, event.duration - event.age);
  const frac = clamp01(left / event.duration);
  const w = 300;
  const x = (viewW - w) / 2;
  const y = 138;
  ctx.save();
  roundedRect(ctx, x, y, w, 16, 8);
  ctx.fillStyle = 'rgba(16, 22, 38, 0.55)';
  ctx.fill();
  roundedRect(ctx, x + 2, y + 2, Math.max(0, (w - 4) * frac), 12, 6);
  ctx.fillStyle = event.color;
  ctx.globalAlpha = 0.75;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.font = '700 11px Georgia, serif';
  ctx.fillStyle = '#101626';
  const label =
    event.kind === 'village-festival' && event.village
      ? `${event.village} festival · ${formatCountdown(left)}`
      : `${event.title.toLowerCase()} · ${formatCountdown(left)}`;
  ctx.fillText(label, viewW / 2, y + 12);
  ctx.restore();
}

function drawSurgeBandHint(ctx, director, viewW, viewH, camY) {
  const event = activeEvent(director);
  if (!event || event.kind !== 'aurora-surge' || event.phase !== 'active') return;
  const band = surgeBandAt(event, director.time);
  if (!band) return;
  // World Y grows upward in flight space; the camera centres the
  // view, so screen Y is the mirrored offset from the camera.
  const toScreenY = (worldY) => viewH / 2 - (worldY - camY);
  const top = toScreenY(band.high);
  const bottom = toScreenY(band.low);
  if (bottom < -40 || top > viewH + 40) return;
  const strength = eventEnvelope(event);
  ctx.save();
  const grad = ctx.createLinearGradient(0, top, 0, bottom);
  grad.addColorStop(0, 'rgba(142, 240, 200, 0)');
  grad.addColorStop(0.5, `rgba(142, 240, 200, ${0.13 * strength})`);
  grad.addColorStop(1, 'rgba(142, 240, 200, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, top, viewW, bottom - top);
  ctx.strokeStyle = `rgba(142, 240, 200, ${0.35 * strength})`;
  ctx.setLineDash([7, 9]);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, toScreenY(band.center));
  for (let x = 0; x <= viewW; x += 48) {
    const wave = Math.sin(x * 0.012 + director.time * 2.1) * 5;
    ctx.lineTo(x, toScreenY(band.center) + wave);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = `rgba(190, 248, 220, ${0.8 * strength})`;
  ctx.font = '700 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('≋ surge band — ride here', 18, toScreenY(band.center) - 10);
  ctx.restore();
}

function drawMotes(ctx, director, viewW, viewH, camY) {
  if (director.motes.length === 0) return;
  ctx.save();
  for (const mote of director.motes) {
    const t = clamp01(mote.life / mote.maxLife);
    const alpha = Math.sin(t * Math.PI);
    const sx = mote.x * viewW;
    const sy = mote.worldY ? viewH / 2 - (mote.y - camY) : mote.y * viewH;
    if (sy < -20 || sy > viewH + 20) continue;
    if (mote.kind === 'lantern') {
      const flicker = 0.85 + Math.sin(director.time * 9 + mote.sway) * 0.15;
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = '#ffb37a';
      ctx.beginPath();
      ctx.ellipse(sx, sy, mote.size * 0.8, mote.size, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.35 * flicker;
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath();
      ctx.arc(sx, sy, mote.size * 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (mote.kind === 'glitter') {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffe9a8';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - mote.vx * 0.22, sy - mote.vy * 0.22);
      ctx.stroke();
    } else {
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillStyle = '#8ef0c8';
      ctx.beginPath();
      ctx.arc(sx, sy, mote.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Single entry point for the render loop. camY is the camera's
// world-space centre height so the surge band lands on the sky the
// pilot actually sees.
export function drawEventOverlay(ctx, director, viewW, viewH, camY = 300) {
  if (!ctx || !director) return;
  drawSurgeBandHint(ctx, director, viewW, viewH, camY);
  drawMotes(ctx, director, viewW, viewH, camY);
  drawBanner(ctx, director, viewW);
  drawCountdownRibbon(ctx, director, viewW);
}
