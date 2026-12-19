# flight-game

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/mist260314/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/mist260314/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**AURORA POST — Letters Above the Snowline.** A complete, original flight
game for the desktop browser: pilot a little mail biplane through aurora
skies, delivering parcels to snowbound villages by lantern light.

This is real flying, not a shooter in a plane costume. Pitch, throttle,
lift and drag all argue with each other; haul the nose up too slowly and
the wing **stalls** — sooner still when your belly is full of parcels or
**rime ice** has crept over the wing in a storm cell. Dive through a
warm chimney **thermal** to melt the ice and climb for free.

Three original mechanics carry the routes:

- **Wind-layered parachute drops.** Wind lives in three altitude bands
  (drawn as flowing ribbons). Hold SPACE and a dotted arc — run by the
  exact integrator that will fly the parcel — bends through each layer
  to the mailbox below. Release to drop; bullseyes build your combo.
- **Sky-hook express.** Outposts with no runway hang a mail satchel from
  a sagging cable between lantern poles. Deploy the brass tail-hook
  (H), dive through the catch window, and snatch two parcels mid-air —
  plus their weight, instantly, mid-climb.
- **Icing vs. thermals.** Storm cloud and high cold air frost the wing
  (visible rime, higher stall speed, weaker lift); geothermal vents and
  village chimneys shed the ice in a cloud of steam.

Fly **three postal routes** — The Dawnmere Run, The Glass Fjord (where
the low wind runs backwards) and The Tempest Crown (every wind band
argues with the next) — across three postings (Calm / Breezy / Tempest).
Land gently on floating lantern docks to refuel lamp oil, reload parcels
and patch the hull; finish with a postmarked grade (S/A/B/C/D) in the
**Postal Logbook**, with ten commendations to earn.

The sky itself is alive: the **aurora breathes** on a slow flare cycle
(deliver under a full flare, or as a **shooting star** crosses, for a
commendation), snowfall thickens as you enter a storm cell, and the
roads are marked by **landmarks** pilots steer by — a lighthouse sweeping
the frozen lake, a ridge windmill, an aurora observatory, a bell tower,
post stones hung with lanterns — each ringing a checkpoint bell as you
pass. Villages have named keepers who sign for the mail; approaches are
graded (feather arrivals pay more); the HUD names your wind band, states
your ice in words and estimates your lamp-oil range.

Brass gauges, a stamped manifest, a route ribbon, a verlet pilot scarf,
wingtip contrails and fully synthesised WebAudio sound (engine putter,
wind by airspeed, aurora shimmer, ice crackle, combo ladder, thunder) —
no assets, no network, no build step: `index.html` plus six ES modules,
29 tests (`node --test tests/engine.test.mjs tests/sky.test.mjs`).

## Controls

| Key | Action |
| --- | --- |
| ↑ / ↓ | Pitch the nose |
| W / S | Throttle up / down |
| SPACE (hold, release) | Aim the drop arc, then drop a parcel |
| H | Sky-hook out / in |
| P | Pause |
| M | Mute |
| 1–3, ←/→, ENTER | Route, posting, take off (title screen) |
| L | Postal Logbook |

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` in a desktop browser. Tests: `node --test tests/engine.test.mjs`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
