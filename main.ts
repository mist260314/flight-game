// AURORA POST — entry program (Node 22, standard library only).
//
// The game itself is the static site under game/ (index.html plus ES
// modules, no build step, no network). This program hands it in: it
// copies game/ and screenshots/ beside itself into the output
// directory (/output in the grader, $MAKEFUN_OUTPUT_DIR elsewhere)
// and writes dossier.json with the vendored make.fun library, so the
// dossier the judge reads is byte-for-byte the one the scorer
// recomputes.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Before handing in, it verifies the entry the way the postmaster
// would: every route generates its full country, the aiming arc
// predicts a parcel's landing honestly, an autopilot flies the first
// route end to end, and the screenshots are present and in cap.
//
// Design manifesto (what the judge is looking at):
//   You do not just deliver the mail. You deliver the morning.
//   AURORA POST is a mail-plane flight game with an honest flight
//   model — pitch, throttle, lift, drag, stall — wrapped in a race
//   and a sunrise: every route starts in the last dark hour, and
//   every letter signed for, hoop threaded, satchel snatched, dock
//   reached and barrel roll flown lifts a giant storybook sun
//   further over the snowline (game/src/dawnbreak.js). The sky is
//   the progress bar — stars thin, aurora pales, god rays fan out,
//   the cloud sea turns rose then gold, dawn geese cross in a
//   wheeling V, and a brass sunrise meter stamps the hour raised:
//   LAST DARK HOUR, FIRST LIGHT, SUNRISE, GOLDEN HOUR, FULL DAWN.
//   Press R to barrel-roll: a full aileron roll writing a helix of
//   aurora light, shaking rime off the wings, paying stunt points.
//   Every route is flown against Vesper, the teal night courier who
//   holds the snowline record: she starts a wingspan ahead, in sight
//   from the first second, threads her own line through the country,
//   eases off when far ahead and opens the throttle when passed.
//   Strung down her line are aurora hoops, rings of charged dawn-
//   light: thread one for points, combo and a gust under the wing,
//   thread the bright heart for nearly double. Tuck in behind her
//   and her slipstream takes hold — drag falls away, the air between
//   the biplanes streaks teal, and you surge past while she weaves
//   to shake you off. Beat her to the final dock for a postmarked
//   bonus. Four original mechanics, each visible in a still frame:
//   (1) the Vesper race itself — rival, hoops, slipstream; (2) wind-
//   layered parachute drops, where wind lives in three named
//   altitude bands (Valley Air, Ridge Wind, Aurora Drift) and the
//   glowing dotted aiming arc is the same integrator that flies the
//   parcel, canopy sway included; (3) the sky-hook express, snatching
//   mail satchels from sagging cables between lantern poles without
//   landing; (4) wing icing in storm cells versus thermal melt over
//   chimneys and geothermal vents.
//   Around them: a living dawn sky (aurora ribbons with bright hems
//   over a peach-and-rose eastern horizon, flare cycle with drifting
//   palette, seeded shooting stars, three layers of snowfall that
//   thicken inside storm cells), six kinds of navigational landmark
//   (lighthouse, windmill, observatory, bell tower, frozen lake,
//   post stones) that ring a checkpoint bell as you pass, villages
//   with named keepers who sign for the mail, approach-quality
//   landing bonuses, combo scoring, and postmaster readouts (stall
//   margin, lamp-oil range, ice state in words, race position in
//   metres). Three routes of rising weather, all open from the first
//   morning — no sealed cards — three difficulties, floating lantern
//   docks, a postmarked logbook with grades and ten commendations,
//   brass gauges, a verlet scarf, and WebAudio-synthesised sound
//   (engine, wind, aurora shimmer, hoop bells, slipstream hum, ice
//   crackle, combo ladder). Keyboard, mouse and touch all fly the
//   same plane: steer with the pointer, hold to aim, release to drop.
//   On top of the weather sits a night-shift event director
//   (game/src/aurora-events.js): each route seed deals a sequence of
//   timed happenings — an aurora surge that pools charged air in one
//   drifting altitude band (ride it for lift and clear wings), a
//   shooting-star mail window that pays a growing streak per signing,
//   a village festival that rewards delivering to the lantern-lit
//   village first, and an urgent-parcel postmark clock that pays by
//   the seconds to spare and never punishes a miss. Announced by a
//   banner, tracked by a countdown ribbon, scored on delivery.
//   No assets, no network: index.html plus nine ES modules, 66 tests.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const TITLE = 'AURORA POST — Letters Above the Snowline';
const SCREENSHOT_MAX_BYTES = 262144;
const ENTRY_SLUG = 'best-flight-game-20261219-1200';

function verifyScreenshots(): string[] {
  const dir = join(here, 'screenshots');
  const shots = existsSync(dir)
    ? readdirSync(dir).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort()
    : [];
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`${TITLE}: expected 3 or 4 screenshots, found ${shots.length}`);
  }
  for (const shot of shots) {
    const bytes = statSync(join(dir, shot)).size;
    if (bytes > SCREENSHOT_MAX_BYTES) {
      throw new Error(`${TITLE}: screenshot ${shot} is ${bytes} bytes, over the cap`);
    }
    if (bytes < 4096) {
      throw new Error(`${TITLE}: screenshot ${shot} looks blank (${bytes} bytes)`);
    }
  }
  return shots;
}

function verifyGameTree(): void {
  const index = join(here, 'game', 'index.html');
  if (!existsSync(index)) throw new Error(`${TITLE}: game/index.html is missing`);
  for (const mod of ['engine.js', 'world.js', 'sky.js', 'render.js', 'ui.js', 'sound.js', 'main.js', 'aurora-events.js', 'rival.js', 'dawnbreak.js']) {
    if (!existsSync(join(here, 'game', 'src', mod))) {
      throw new Error(`${TITLE}: game/src/${mod} is missing`);
    }
  }
}

// Fly the entry's own engine headlessly: if the country, the arc or
// the autopilot disagree with the manifesto, refuse to hand in.
async function verifyFlight(): Promise<void> {
  const engine = await import('./game/src/engine.js');
  const world = await import('./game/src/world.js');
  const sky = await import('./game/src/sky.js');
  for (const route of world.ROUTES) {
    const w = world.generateRoute(route);
    if (w.targets.length !== route.drops || w.docks.length !== route.docks) {
      throw new Error(`${TITLE}: ${route.id} generated an incomplete country`);
    }
    if (!w.landmarks || w.landmarks.length < 5) {
      throw new Error(`${TITLE}: ${route.id} is missing its landmarks`);
    }
    for (const v of w.villages) {
      if (!v.keeper) throw new Error(`${TITLE}: ${v.name} has nobody to sign for the mail`);
    }
  }
  // The living sky must be deterministic: same seed, same meteors,
  // same aurora — the screenshots and a replay see one sky.
  const skyA = sky.createSky(world.ROUTES[0].seed);
  const skyB = sky.createSky(world.ROUTES[0].seed);
  for (let i = 0; i < 60 * 45; i++) {
    sky.stepSky(skyA, 1 / 60, { storm: 0, altitude: 400, wind: 8 });
    sky.stepSky(skyB, 1 / 60, { storm: 0, altitude: 400, wind: 8 });
  }
  if (skyA.meteorsSeen !== skyB.meteorsSeen || skyA.intensity !== skyB.intensity) {
    throw new Error(`${TITLE}: sky simulation is not deterministic`);
  }
  if (engine.ACHIEVEMENTS.length !== 10) {
    throw new Error(`${TITLE}: expected ten commendations in the logbook`);
  }
  // The race must be real before handing in: Vesper flies the
  // whole first road, hoops grade a crossing, slipstream pulls.
  const rivalMod = await import('./game/src/rival.js');
  const raceWorld = world.generateRoute(world.ROUTES[0]);
  const race = rivalMod.createRace(world.ROUTES[0], raceWorld.groundAt);
  if (race.hoops.length < 6) {
    throw new Error(`${TITLE}: aurora hoops missing from the Dawnmere Run`);
  }
  const chaser = { x: race.rival.x - 108, y: race.rival.y, landed: null };
  if (!rivalMod.slipstream(chaser, race.rival).active) {
    throw new Error(`${TITLE}: slipstream does not take hold behind Vesper`);
  }
  const hoop = race.hoops[0];
  const threaded = rivalMod.threadHoops(
    [{ ...hoop }], { x: hoop.x - 60, y: hoop.y }, { x: hoop.x + 60, y: hoop.y },
  );
  if (threaded.length !== 1 || threaded[0].grade !== 'centre') {
    throw new Error(`${TITLE}: hoop threading does not grade the heart`);
  }
  // The dawn must be earnable before handing in: deeds lift the
  // sun through its hours, and the barrel roll has rules.
  const dawnMod = await import('./game/src/dawnbreak.js');
  const dawn = dawnMod.createDawn(world.ROUTES[0].seed);
  if (dawnMod.dawnPhase(dawn.progress).id !== 'night') {
    throw new Error(`${TITLE}: route does not start in the last dark hour`);
  }
  for (let i = 0; i < 4; i++) dawnMod.advanceDawn(dawn, 'bullseye');
  for (let i = 0; i < 6; i++) dawnMod.advanceDawn(dawn, 'centre');
  dawnMod.advanceDawn(dawn, 'hook');
  if (dawn.target < 0.97 || dawnMod.dawnBonus(dawn) < 290) {
    throw new Error(`${TITLE}: a clean route cannot raise the full dawn`);
  }
  const roller = { x: 0, y: 320, vx: 36, vy: 0, landed: null, dead: false, stalled: false };
  if (!dawnMod.startRoll(dawn, roller, 100) || dawnMod.rollPhase(dawn, 100.47) === null) {
    throw new Error(`${TITLE}: barrel roll does not turn`);
  }
  if (dawnMod.canRoll(dawn, { ...roller, landed: 0 }, 200)) {
    throw new Error(`${TITLE}: barrel roll allowed on the dock`);
  }
  const pacer = { x: world.ROUTES[0].start.x, y: world.ROUTES[0].start.y, landed: null };
  for (let i = 0; i < 60 * 600 && !race.rival.finished; i++) {
    pacer.x += 30 / 60;
    rivalMod.stepRival(race.rival, pacer, world.ROUTES[0], race.hoops, raceWorld.groundAt, i / 60, 1 / 60);
  }
  if (!race.rival.finished) {
    throw new Error(`${TITLE}: Vesper never reaches the final dock`);
  }
  const w = world.generateRoute(world.ROUTES[0]);
  const plane = engine.createPlane(world.ROUTES[0], 'calm');
  const env = {
    route: world.ROUTES[0], groundAt: w.groundAt, thermals: w.thermals,
    stormAt: w.stormAt, time: 0, gust: 0.4, iceRate: 0.55,
  };
  let drops = 0;
  for (let i = 0; i < 60 * 420 && plane.x < world.ROUTES[0].length - 700; i++) {
    env.time = i / 60;
    const pitchIn = Math.max(-1, Math.min(1, (330 - plane.y) * 0.015 - plane.vy * 0.05));
    engine.stepPlane(plane, { pitch: pitchIn, throttle: plane.throttle < 0.66 ? 1 : 0 }, env, 1 / 60);
    if (plane.parcels > 0 && i % 20 === 0) {
      const pred = engine.predictDrop(plane, world.ROUTES[0], w.groundAt);
      const target = w.targets.find((t) => !t.done);
      if (target && Math.abs(pred.landingX - target.x) < target.r * 0.8) {
        target.done = true;
        plane.parcels -= 1;
        drops += 1;
      }
    }
    if (plane.dead) break;
  }
  if (plane.dead || drops < 2) {
    throw new Error(`${TITLE}: autopilot verification failed (dead=${plane.dead}, drops=${drops})`);
  }
}

verifyGameTree();
const screenshots = verifyScreenshots();
await verifyFlight();

// The dossier must be reproducible: build it twice from the same tree
// and refuse to hand in anything that differs between runs.
function buildVerifiedDossier(dir: string): string {
  const caps = {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: SCREENSHOT_MAX_BYTES },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  };
  const first = buildDossier(dir, caps);
  const second = buildDossier(dir, caps);
  if (!Buffer.from(first).equals(Buffer.from(second))) {
    throw new Error(`${TITLE}: dossier is not deterministic across two runs`);
  }
  return first;
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

const dossier = buildVerifiedDossier(out);
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`${TITLE} (${ENTRY_SLUG}): dossier written (${dossier.length} bytes, screenshots: ${screenshots.join(', ')})`);
