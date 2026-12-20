# flight-game

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/mist260314/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/mist260314/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**AURORA POST — Letters Above the Snowline.** You do not just deliver
the mail. **You deliver the morning.** Every route starts in the last
dark hour, and every letter signed for, hoop threaded and satchel
snatched lifts a giant storybook sun further over the snowline — the
sky itself is the progress bar. Race **Vesper**, the teal night courier
who has held the snowline record for eleven winters, down three postal
routes, barrel-roll through her slipstream writing aurora spirals, and
land at the final dock in a full dawn you raised by hand.

This is real flying, not a shooter in a plane costume. Pitch, throttle,
lift and drag all argue with each other; haul the nose up too slowly and
the wing **stalls** — sooner still when your belly is full of parcels or
**rime ice** has crept over the wing in a storm cell. Dive through a
warm chimney **thermal** to melt the ice and climb for free. Tuck in
behind Vesper and her **slipstream** takes hold — drag falls away, the
air between the two biplanes streaks teal, and the little plane surges
past her. She weaves to shake you off. She is never cruel; she is worse:
she is encouraging, on the wireless, the whole way home.

Five original mechanics carry the routes:

- **Dawnbreak.** The sun is earned. Deliveries (bullseyes most of
  all), aurora hoops, sky-hook snatches, dock landings, landmarks,
  overtakes and barrel rolls each lift the dawn a visible notch:
  stars thin, the aurora pales, god rays fan from a climbing sun,
  the cloud sea turns rose then gold, dawn geese cross in a wheeling
  V, and a brass sunrise meter stamps the hour you have raised —
  LAST DARK HOUR → FIRST LIGHT → SUNRISE → GOLDEN HOUR → FULL DAWN,
  worth up to +300 at the final dock. Press **R** to **barrel-roll**:
  a full aileron roll that writes a helix of aurora light, shakes
  rime ice off the wings and pays stunt points.
- **The Vesper race.** A rival AI post plane on every route, rubber-banded
  with a story: far ahead she eases off and sightsees, passed she opens
  the throttle. Strung down her line are **aurora hoops** — rings of
  charged dawn-light. Thread one for points, combo and a gust under the
  wing; thread the bright heart and it pays nearly double. Beat her to
  the final dock for a postmarked bonus. Race position, hoop count and
  slipstream state live in the HUD; her contrail marks her line through
  the sky.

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

Fly **three postal routes, all open from the first morning** — The
Dawnmere Run, The Glass Fjord (where the low wind runs backwards) and
The Tempest Crown (every wind band argues with the next) — across three
postings (Calm / Breezy / Tempest). No sealed cards: difficulty is the
pilot's choice, never a locked door. Land gently on floating lantern
docks to refuel lamp oil, reload parcels and patch the hull; finish with
a postmarked grade (S/A/B/C/D) in the **Postal Logbook**, with ten
commendations to earn and Vesper's verdict stamped beside your score.

The sky itself is alive: the **aurora breathes** on a slow flare cycle
(deliver under a full flare, or as a **shooting star** crosses, for a
commendation), snowfall thickens as you enter a storm cell, and the
roads are marked by **landmarks** pilots steer by — a lighthouse sweeping
the frozen lake, a ridge windmill, an aurora observatory, a bell tower,
post stones hung with lanterns — each ringing a checkpoint bell as you
pass. Villages have named keepers who sign for the mail; approaches are
graded (feather arrivals pay more); the HUD names your wind band, states
your ice in words and estimates your lamp-oil range.

The last hour before dawn, painted in canvas: indigo melting to a
peach-and-rose eastern horizon, smooth aurora ribbons with bright hems,
snow country lit blue-grey with a warm rim, villages glowing amber.
Brass gauges, a stamped manifest, a route ribbon, a race chip, a verlet
pilot scarf, wingtip contrails and fully synthesised WebAudio sound
(engine putter, wind by airspeed, aurora shimmer, hoop bells, slipstream
hum, ice crackle, combo ladder, thunder) — no assets, no network, no
build step: `index.html` plus nine ES modules, 66 tests
(`node --test tests/*.test.mjs`).

## Controls

| Key | Action |
| --- | --- |
| ↑ / ↓ | Pitch the nose |
| W / S | Throttle up / down |
| SPACE (hold, release) | Aim the drop arc, then drop a parcel |
| H | Sky-hook out / in |
| R | Barrel roll — aurora spiral, shakes off ice, lifts the dawn |
| P | Pause |
| M | Mute |
| 1–3, ←/→, ENTER | Route, posting, take off (title screen) |
| L | Postal Logbook |
| Mouse / touch | Steer with the pointer; hold to aim, release to drop; double-click to barrel-roll; click route cards to choose, click again to take off |

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or serve `game/` with any static server. Tests: `node --test tests/*.test.mjs` (66 tests).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
