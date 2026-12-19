// AURORA POST — the three postal routes and their procedural country.
//
// Each route is a seeded strip of snow country: a ridge line to not
// hit, villages with lit windows and chimney thermals, floating
// lantern docks to land on, mailbox targets to drop parcels into,
// sky-hook cables over the gorges, storm cells that ice the wing,
// and — new on every road — the landmarks the post pilots navigate
// by: a lighthouse on the frozen lake, a windmill that never stops
// turning in the ridge wind, an observatory dome, a bell tower.
// Generation is deterministic per seed so the dossier, the tests
// and the screenshots all see the same country.
//
// Generation order is load-bearing: villages, docks, hooks and
// storms draw from the route RNG first, exactly as they always
// have, and the landmarks draw from their own seeded stream
// afterwards — so adding country never moves a mailbox.

import { mulberry32, clamp, lerp } from './engine.js';

export const ROUTES = [
  {
    id: 'dawnmere', name: 'The Dawnmere Run', seed: 1907,
    length: 8600, start: { x: 240, y: 300 }, startParcels: 4,
    wind: [2, 5, 8], par: 1500, parTime: 210,
    brief: 'Four parcels for the lake villages. Gentle wind, warm chimneys, one sky-hook over the narrows.',
    storms: 0, hooks: 1, drops: 4, docks: 3,
    sky: ['#0b1021', '#16283f', '#1b334b'],
    weather: { aurora: 0.9, snow: 0.5, note: 'Clear aurora, light snow' },
  },
  {
    id: 'glass-fjord', name: 'The Glass Fjord', seed: 4411,
    length: 11200, start: { x: 240, y: 330 }, startParcels: 5,
    wind: [-3, 6, 13], par: 2100, parTime: 260,
    brief: 'Five parcels down a fjord where the low wind runs backwards. Mind the first storm cell over the ice.',
    storms: 2, hooks: 2, drops: 5, docks: 4,
    sky: ['#0a0f24', '#14263e', '#1d3a52'],
    weather: { aurora: 0.75, snow: 0.8, note: 'Aurora through fjord mist' },
  },
  {
    id: 'tempest-crown', name: 'The Tempest Crown', seed: 90210,
    length: 13800, start: { x: 240, y: 360 }, startParcels: 6,
    wind: [4, -7, 17], par: 2800, parTime: 320,
    brief: 'Six parcels over the crown of the storm. Every band of wind argues with the next; the thermals are your friends.',
    storms: 4, hooks: 3, drops: 6, docks: 4,
    sky: ['#080d20', '#101f38', '#1a3049'],
    weather: { aurora: 1.0, snow: 1.15, note: 'Full flare between storm cells' },
  },
];

// The postmaster's gazetteer: every village has a keeper who signs
// for the mail and a one-line reputation among the pilots. Shown in
// the delivery popup's village name and kept here so the country
// feels inhabited rather than generated.
const VILLAGE_LORE = [
  { name: 'Dawnmere', keeper: 'Widow Anselm', lore: 'keeps the lake light burning' },
  { name: 'Kettleholm', keeper: 'Old Bram', lore: 'brews tea for any pilot who lands' },
  { name: 'Brinemarket', keeper: 'Sister Pell', lore: 'trades salt fish for postage' },
  { name: 'Owlrest', keeper: 'the Hoot twins', lore: 'only awake after midnight' },
  { name: 'Tallowford', keeper: 'Marta Venn', lore: 'renders candles for the docks' },
  { name: 'Mistral Bay', keeper: 'Captain Yule', lore: 'reads the wind like a letter' },
  { name: 'Copperwick', keeper: 'Joss Tern', lore: 'mends propellers with copper wire' },
  { name: 'Sleetminster', keeper: 'Father Hollis', lore: 'rings the bell for every delivery' },
  { name: 'Hallowbrook', keeper: 'Nan Sorrel', lore: 'grows herbs under glass' },
  { name: 'Fenwick', keeper: 'Piotr Ash', lore: 'maps the marsh lights' },
  { name: 'Glimmerstrand', keeper: 'the Strand sisters', lore: 'collect aurora glass on the shore' },
  { name: 'Rookhaven', keeper: 'Emrys Cole', lore: 'keeps rooks that carry short notes' },
];

const DOCK_NAMES = ['Lantern Dock', 'Widow’s Rest', 'The Brass Perch', 'Sister Anselm’s Dock'];

// Landmarks the pilots steer by. Each kind paints differently in
// render.js and announces itself the first time you pass it.
export const LANDMARK_KINDS = {
  lighthouse:  { label: 'the Frozen Lake Light', tall: 118 },
  windmill:    { label: 'the Ridge Windmill',    tall: 96 },
  observatory: { label: 'the Aurora Observatory', tall: 74 },
  belltower:   { label: 'the Sleetminster Bell', tall: 104 },
  frozenlake:  { label: 'the Glass Lake',        tall: 0 },
  standingstones: { label: 'the Post Stones',    tall: 44 },
};

function generateLandmarks(route, groundAt) {
  // Own RNG stream: landmarks must never shift the mail country.
  const rng = mulberry32(route.seed ^ 0x51ab3);
  const kinds = ['lighthouse', 'windmill', 'observatory', 'belltower', 'frozenlake', 'standingstones'];
  const count = 4 + Math.floor(route.length / 4200); // 6–7 per route
  const landmarks = [];
  for (let i = 0; i < count; i++) {
    const kind = kinds[(route.seed + i * 2) % kinds.length];
    // Spread along the road, kept clear of the start and final dock.
    const x = 900 + (route.length - 1900) * ((i + 0.5) / count) + (rng() - 0.5) * 520;
    landmarks.push({
      id: i,
      kind,
      label: LANDMARK_KINDS[kind].label,
      x,
      y: groundAt(x),
      tall: LANDMARK_KINDS[kind].tall,
      seed: Math.floor(rng() * 1e9),
      passed: false,
    });
  }
  landmarks.sort((a, b) => a.x - b.x);
  landmarks.forEach((l, i) => { l.id = i; });
  return landmarks;
}

// Nearest unpassed landmark within announcement range, or null.
// The orchestrator calls this each step; passing one is worth a
// small navigation bonus and a line in the flight log.
export function landmarkNear(landmarks, plane, range = 130) {
  for (const l of landmarks) {
    if (!l.passed && Math.abs(plane.x - l.x) < range) return l;
  }
  return null;
}

export function generateRoute(route) {
  const rng = mulberry32(route.seed);
  // Ridge line: layered sines plus seeded knolls, flattened near the
  // start so every route opens over forgiving country.
  const knolls = [];
  for (let i = 0; i < 26; i++) {
    knolls.push({ x: rng() * route.length, w: 260 + rng() * 620, h: 20 + rng() * 62 });
  }
  const p1 = rng() * 9, p2 = rng() * 9, p3 = rng() * 9;
  function groundAt(x) {
    let y = 58
      + Math.sin(x * 0.0011 + p1) * 34
      + Math.sin(x * 0.0027 + p2) * 19
      + Math.sin(x * 0.0071 + p3) * 7;
    for (const k of knolls) {
      const d = (x - k.x) / k.w;
      if (Math.abs(d) < 1.6) y += k.h * Math.exp(-d * d * 2.2);
    }
    const ease = clamp(x / 900, 0, 1);
    return Math.min(252, lerp(52, y, ease));
  }

  // Villages along the ridge: houses, a chimney thermal each, and
  // (for the first `drops` of them) a mailbox target in the square.
  const villages = [];
  const vCount = route.drops + 3;
  for (let i = 0; i < vCount; i++) {
    const x = 1100 + (route.length - 2100) * (i / (vCount - 1)) + (rng() - 0.5) * 420;
    const houses = 4 + Math.floor(rng() * 5);
    const lore = VILLAGE_LORE[(route.seed + i * 3) % VILLAGE_LORE.length];
    villages.push({
      x, y: groundAt(x), houses,
      seed: Math.floor(rng() * 1e9),
      name: lore.name, keeper: lore.keeper, lore: lore.lore,
    });
  }
  villages.sort((a, b) => a.x - b.x);

  const targets = villages.slice(0, route.drops).map((v, i) => ({
    id: i, x: v.x, y: v.y, r: 46, village: v.name, keeper: v.keeper, done: false,
  }));
  // Later targets sit further along: re-pick evenly so the route
  // asks you to fly its whole length.
  for (let i = 0; i < targets.length; i++) {
    const v = villages[Math.floor((i + 0.5) * villages.length / targets.length)];
    targets[i] = { id: i, x: v.x, y: v.y, r: 46, village: v.name, keeper: v.keeper, done: false };
  }

  const thermals = villages.map((v) => ({
    x: v.x + 30, r: 74, top: v.y + 430, strength: 0.75 + rng() * 0.4,
  }));
  // A few geothermal vents in the wilds between villages.
  for (let i = 0; i < 3; i++) {
    const x = 700 + rng() * (route.length - 1400);
    thermals.push({ x, r: 58, top: groundAt(x) + 520, strength: 1.05 + rng() * 0.35, vent: true });
  }

  // Floating lantern docks: wooden decks slung under gasbags, the
  // first is home, the last is the route's end.
  const docks = [];
  for (let i = 0; i < route.docks; i++) {
    const x = i === 0 ? 420
      : i === route.docks - 1 ? route.length - 520
      : 600 + (route.length - 1200) * (i / (route.docks - 1)) + (rng() - 0.5) * 500;
    const y = clamp(groundAt(x) + 190 + rng() * 90, 230, 470);
    docks.push({
      id: i, x, y, half: 86,
      name: i === 0 ? 'Home Dock' : i === route.docks - 1 ? 'Final Dock' : DOCK_NAMES[(route.seed + i) % DOCK_NAMES.length],
      final: i === route.docks - 1,
    });
  }
  docks.sort((a, b) => a.x - b.x);
  docks.forEach((d, i) => { d.id = i; });

  // Sky-hook cables strung over gorges between rock spires.
  const hooks = [];
  for (let i = 0; i < route.hooks; i++) {
    const x = route.length * (0.34 + 0.24 * i) + (rng() - 0.5) * 600;
    hooks.push({
      id: i, x, y: clamp(groundAt(x) + 215 + rng() * 60, 260, 460),
      span: 150, taken: false,
    });
  }

  // Storm cells: cold cloud banks that ice the wing.
  const storms = [];
  for (let i = 0; i < route.storms; i++) {
    const x = route.length * (0.3 + 0.55 * (route.storms === 1 ? 0.5 : i / (route.storms - 1))) + (rng() - 0.5) * 500;
    storms.push({ x, y: 400 + rng() * 90, r: 330 + rng() * 160, seed: Math.floor(rng() * 1e9) });
  }
  function stormAt(x, y) {
    let s = 0;
    for (const c of storms) {
      const d = Math.hypot(x - c.x, (y - c.y) * 1.5);
      if (d < c.r) s = Math.max(s, 1 - d / c.r);
    }
    return s;
  }

  // Pine forest + stars, seeded once.
  const pines = [];
  for (let x = 60; x < route.length; x += 26 + rng() * 46) {
    pines.push({ x, s: 0.7 + rng() * 0.9, lean: (rng() - 0.5) * 0.08 });
  }
  const stars = [];
  for (let i = 0; i < 260; i++) stars.push({ x: rng(), y: rng() * 0.72, r: 0.6 + rng() * 1.5, tw: rng() * 9 });

  // Landmarks last, from their own stream (see header note).
  const landmarks = generateLandmarks(route, groundAt);

  return {
    route, groundAt, villages, targets, thermals, docks, hooks,
    storms, stormAt, pines, stars, landmarks,
  };
}

// A one-line country summary for the dossier and the route board:
// what the judge (and the pilot) is looking at, in numbers.
export function routeSummary(world) {
  const { route } = world;
  return {
    id: route.id,
    name: route.name,
    lengthKm: Math.round(route.length / 100) / 10,
    villages: world.villages.length,
    mailboxes: world.targets.length,
    docks: world.docks.length,
    skyHooks: world.hooks.length,
    stormCells: world.storms.length,
    thermals: world.thermals.length,
    landmarks: world.landmarks.map((l) => l.label),
    windBands: [...route.wind],
    weather: route.weather.note,
  };
}
