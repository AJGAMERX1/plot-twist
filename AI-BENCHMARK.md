# Bot self-play

Each tier played 200 complete rounds on the same set of 200 maps. All 800 rounds finished before the safety limit of 100 turns. The host rules, parser and simulator accepted all 4,942 moves.

A hit means a shot killed at least one opposing soldier. A double kill counts once for accuracy. The denominator includes misses, shots that opened a hole in terrain, and shots that only hit allies.

| Tier | Target | Hits / shots | Hit rate | Multi-kill shots | Friendly kills | 95th percentile search |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rookie | 20% | 485 / 2,678 | 18.1% | 15 | 14 | 0.44 ms |
| Cadet | 45% | 493 / 1,132 | 43.6% | 30 | 3 | 1.15 ms |
| Veteran | 70% | 474 / 662 | 71.6% | 56 | 0 | 3.91 ms |
| Mathemagician | 90% | 417 / 470 | 88.7% | 96 | 1 | 9.53 ms |

## Reproduce the run

From the project directory, run `npm ci` and then `npm run benchmark`. For a different sample, `npm run benchmark -- 100 ORBIT` uses 100 maps per tier and the seed prefix `ORBIT`.

- The recorded run used Node.js 26.5.0 on macOS arm64, with seeds `PLOT-DUEL-0` through `PLOT-DUEL-199`. During tuning we used a separate set of seeds prefixed `TUNE`.
- Each round used the ordinary map generator, two same-tier opponents with two soldiers each, explicit functions, alternating turns, friendly fire and no pickups. Headless play skips the turn timer and typing animation. Timing measures search alone.
- Eight bot names rotated through both seats. The script prints each name’s breakdown. Lady Linear stays with straight lines, so her accuracy depends heavily on sight lines. For example, at Mathemagician she hit 21 of 60 shots, while Professor Sine hit 51 of 51. The table pools all shots across the roster.
- Search stops at its candidate or wall-clock budget. On slower devices the cutoff can change a shot and the match that follows. Other seeds, team sizes and game modes can change these rates.

## How bots aim

The worker proposes expressions from lines, quadratic arcs, sine waves and smooth steps. Upper tiers can also search for clear horizontal lanes and connect them with a sum of steep sigmoids. The ODE modes use analytic derivatives of the proposed curve and let the ordinary RK4 integrator trace the shot.

The simulator scores hits, multi-kills, friendly fire, closest approach, expression length and pickup value. A short hill climb adjusts the strongest candidate. The bot then adds seeded aiming error once and sends the resulting expression to the host. The host runs the same validation and simulation as for a human move.
