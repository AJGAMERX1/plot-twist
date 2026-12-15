# Plot Twist

Plot a curve, punch through the terrain and catch two opponents with one shot. Plot Twist is a browser game for one to eight people, with bots available for any open seat.

## First shot

Choose **Quick Match** to face a randomly chosen Cadet bot. Your first board has varied starting positions and a chance to line up a simple angled shot. Follow the dashed preview as you adjust the slope. **Rematch** draws a new map and opponent. During play, the restart menu lets you retry the same match or start a new one. For a different difficulty or shot mode, open **Multiplayer → Pass & play** and change a seat to AI. Look for an enemy at your height with a clear lane. Type `0` and press **Enter**. To aim higher or lower, hover over a target and divide its height by its forward distance. A target at (12, 3) calls for `0.25x`. At (12, −3), use `-0.25x`.

Your firing soldier is always (0, 0). Positive x points forward, including when you face left. Positive y points up. Enter only the right side of the equation. The up and down arrows recall that soldier’s shots. In Quick Match, Training, and Multiplayer, a dashed blue line previews your entire shot as you type. Online previews stay on your device. Only the host resolves fired shots. Open **Coordinates** for a keyboard-accessible list of targets, and use the keyboard icon beside the expression to show the math keypad. The four themes and text size are available in Settings. Music starts at zero volume.

| Shot | Expression to try | Result |
| --- | --- | --- |
| Graph | `6/(1+e^(-4(x-8)))` | Rise 6 units around x = 8. Increase 4 for a steeper climb. |
| Graph | `5e^(-((x-10)/3)^2)` | Hop over a wall near x = 10. Increase 3 to widen the hop. |
| Graph | `3sin(pi*x/8)` | Weave through the starting height every 8 units. |
| First order | `1-0.1x` | Set the slope directly. The arc peaks at x = 10. |
| Second order | 45° and `-0.1` | Set the change in slope. Return to the starting height at x = 20. |
| Parametric | x(t) = `t`, y(t) = `3sin(t)` | Control both coordinates with one parameter. |

Use radians in trig functions and degrees for the second-order launch angle. In that mode, `v` and `y'` both mean the current slope. The in-game guide lists the supported operators and functions.

## Matches

- **Team Battle** alternates between sides and rotates through living players and soldiers. Defaults are two soldiers per player, 60 seconds per turn, friendly fire on and best of three. The last team with a surviving soldier takes the round. If everyone dies together, the round is a draw. A tied match continues until a sole leader emerges.
- **Free-for-all** gives every player a separate team. Soldiers can spawn anywhere. Choose the firing direction before shooting.
- **Volley** gives each living player one shot in the same window. Every path uses the terrain at the start of the window. Kills and craters resolve together, so a fallen soldier’s submitted shot still counts. If multiple paths reach the same victim or pickup, seat order settles credit.
- **Pass & play** lets one device host up to eight players. Set each seat to Human, AI or Closed. In Team Battle, odd seats are blue and even seats are red.
- Open **How to play** for the interactive tutorial. Use **Training** to test curves, aim for par in **Puzzles** or compare **Daily Challenge** results with friends. Progress and cosmetic unlocks stay in this browser’s local storage. Each 100 XP adds a level. Open **Customize** to equip skins, trails and explosions.

Shots pass through soldiers. Friendly fire includes teammates and excludes the shooter. A wall impact removes a disk of radius 2.25. Aim through the new hole on a later turn. The board spans x = −25 through 25 and y = −15 through 15.

**Map seeds** reproduce the initial layout when the roster, soldier count, team mode and pickup setting match. Copy the seed from the lobby and paste it into another lobby. Later rounds append the round number to the base seed. Seeds beginning with `START-` reserve an open horizontal lane in a two-player team match with two soldiers each.

**Daily Challenge** uses the UTC calendar date. The share text contains the result and a link back to that same date’s board. Puzzle and tutorial targets never take a turn. The three tutorials prefill the example so you can fire immediately or edit it. A failed one-shot puzzle can be retried without going through the menu.

**Design choices**. Blue soldiers wear a circle and red soldiers a diamond. In bigger rooms the number identifies the player. In a duel it identifies the soldier. FFA starts each soldier facing the center. In local Volley, use the same countdown to lock one shot per human with the pass screen between turns. A live timer continues while you check the guide or settings.

### Party rules

Enable **Sudden death** to take three seconds off the turn clock each turn, down to ten seconds. An untimed game stays untimed. **Pickups** belong to the soldier who collected them. They take effect after the shot resolves.

| Pickup | Effect |
| --- | --- |
| Pierce | Each path on the next shot passes through one obstacle. |
| Mega Crater | The next shot carves craters of radius 4. |
| Shield | The next hit consumes the shield. Simultaneous hits in the same volley share that protection. |
| +15 s | Add 15 seconds to that soldier’s next timed turn, or to the shared Volley window. |
| Twin Shot | Fire the next curve and its vertical reflection together. |

## Run locally

Use Node.js 24 and npm. Run these commands in the directory containing `package.json`.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. Use an HTTP server for the built game too, so the browser can load modules and the AI worker.

| Command | Purpose |
| --- | --- |
| `npm test` | Run Vitest once, including parser, simulation, turn order, networking and bot tests. |
| `npm run build` | Type-check with TypeScript and bundle the static site into `dist/`. |
| `npm run preview` | Serve that production build locally. |
| `npm run benchmark` | Run 200 headless self-play rounds per difficulty. |
| `npm run benchmark -- 20 PRACTICE` | Run a shorter benchmark with a chosen seed prefix. |

See the [self-play report](AI-BENCHMARK.md) for measured hit rates, sample sizes and the test conditions. Difficulty changes the templates, search budget and aiming error. Bots propose ordinary expression strings. A Web Worker scores candidates with the shared simulator, refines the best aim and adds noise before submitting a shot.

## Play online

1. Choose **Multiplayer → Host online** and open a Human seat for each guest. Use the six-character code button to copy the invite link.
2. Guests can open the invite or type the code in **Multiplayer → Join room**. Both browsers should run the same build. The host chooses the rules. Each guest selects **Ready up** after the last settings change.
3. Choose **Start match** once at least two sides are represented. Keep the host tab open. Use the preset emotes to communicate.
4. If a guest disconnects, a bot takes over their reserved seat. Rejoin with the original code in the same browser. Each tab stores a private seat token in `sessionStorage`. If you close the tab, `localStorage` holds a backup for the most recent guest seat. Clearing browser storage removes that token. If the host leaves, the room ends and guests receive a message.

### How synchronization works

PeerJS uses its public signaling service to introduce each guest to the host. The host browser runs the match, timer and bots. Each guest has an ordered, reliable WebRTC data channel to the host. Local modes work independently of signaling.

For a shot, the guest sends only `{soldierId, mode, expression, direction}`. The connection identifies the seat. The host checks turn ownership and shot settings, parses the expression and simulates the result. It sends sampled paths, hits, craters and the resulting match state. Guests animate the received points. A returning guest receives the latest published snapshot. The host is trusted to enforce the rules.

The default build uses Google and Cloudflare STUN for direct connections. On restrictive networks, a TURN server can forward game traffic. The [optional Cloudflare Worker](relay/README.md) issues [short-lived TURN credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/) to the browser. The Worker keeps the secret key, and Cloudflare TURN handles forwarding.

With the Worker configured, each browser requests fresh two-hour credentials when it hosts or joins. Before connecting, open **Multiplayer → Connection settings** to change the public Worker URL or clear it to try a direct connection. Use the HTTPS address ending in `/turn-credentials`. Keep private keys out of the game and invite links.

### Check a room

To test WebRTC in two Chromium processes on one machine, run the optional browser check. It requires internet access for signaling.

```sh
npm install --no-save playwright
npx playwright install chromium
node scripts/check-rtc.mjs
```

To force relay-only mode in the browser check, set the `TURN_WORKER_URL` environment variable to the Worker endpoint and allow `http://127.0.0.1:5376` in the Worker for that test.

For a repeatable **two-network test**, keep Playwright installed and run `node scripts/cross-network.mjs`. This opens a temporary two-seat room on the published Pages site. Within three minutes, open **Actions → Check cross-network play → Run workflow** in your repository and enter the printed test room code. A GitHub-hosted Chromium guest will join, ready up, fire in round two, and check the 2–1 result. Compare its printed SHA-256 with the one on your computer. These digest all points the two canvases drew during the three shots. Run this only with a fresh test room. For a fork, set `PAGES_URL` to your Pages URL when launching the local host.

For a manual cross-network check, host on Wi-Fi and join from a cellular connection. Finish a round, compare the hit feed and craters, then disconnect the guest and watch the bot take a turn. Rejoin in the same tab and compare the board and score. Finally, leave as host and check the guest’s message.

## Deploy to GitHub Pages

Play at [ajgamerx1.github.io/plot-twist](https://ajgamerx1.github.io/plot-twist/). The [Publish Plot Twist workflow](.github/workflows/pages.yml) installs locked dependencies on Node.js 24, runs tests, builds the site and publishes only `dist/`.

1. Keep `package.json`, `package-lock.json` and `.github/workflows/pages.yml` at their existing paths relative to the repository root. On a fork, [enable the workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows) if GitHub has disabled it.
2. Under **Settings → Pages → Build and deployment**, [select GitHub Actions as the source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
3. For the optional relay integration, set the [repository Actions variable](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables) `VITE_TURN_WORKER_URL` to the public Worker URL ending in `/turn-credentials`. For a fork, include the new site’s origin in the Worker’s `ALLOWED_ORIGINS`. Keep private API credentials in the Worker. Anyone can read values bundled into the static game.
4. Push to `main` or open **Actions → Publish Plot Twist → Run workflow**. If a fork uses a different default branch, adjust the push trigger in the workflow. After deployment, follow the link in the deployment job.

A project fork normally publishes under `https://OWNER.github.io/REPOSITORY/`. The Vite base is relative, so changing the repository name needs no asset-path edits. To use another static host, publish the contents of `dist/` over HTTPS.

## Code and numerical limits

| Location | Responsibility |
| --- | --- |
| [src/engine](src/engine) | Pure TypeScript parser, seeded maps, shot simulation and match rules. |
| [src/ai](src/ai) | Candidate generation, scoring, refinement and worker communication. |
| [src/net](src/net) | Lobby, room lifecycle, protocol and PeerJS transport. [The transport interface](src/net/transport.ts) isolates the ordered text channel from room logic. |
| [src/game](src/game) | Browser-facing UI, guide and synthesized audio. |
| [tests](tests) | Headless Vitest checks. |

- The recursive-descent parser accepts only its own operators, variables and allowlisted functions. It constructs display math from validated tokens. Player text never enters `eval` or `new Function`. Expressions have a 200-character budget and a 24-level depth limit. Parametric coordinates share that budget. The second-order angle has a separate short prefix on the wire.
- Graph mode plots `f(x) - f(0)`. Parametric mode offsets both coordinates the same way. An undefined starting value falls back to the value at 0.0000001. The ODE modes start at zero height and integrate with fourth-order Runge–Kutta at a fixed step of 1/32.
- The explicit and parametric samplers bisect steep or curved segments. A persistent jump or nonfinite sample ends the path. Finite sampling can miss features smaller than the resolution limit. Each path is capped at 2,400 points, 200 units of arc length and a bounded subdivision budget. Parametric shots have a time horizon of about 100.
- Collision checks intersect the sampled segments with circles and subtract the union of crater intervals. This lets tiny gaps and steep trajectories work without a pixel mask.

### Art and sound

The original character and terrain renders ship in `public/`. To regenerate them with Blender 5, run `sh scripts/render-art.sh` from the project root. Set `BLENDER` to the executable path if needed. A regular build uses the included renders.

Web Audio generates the effects. The optional music loop adapts the first strain of Scott Joplin’s [The Entertainer](https://www.loc.gov/item/2023864238/) from the 1902 John Stark & Son edition, pages 2–3, Library of Congress, Music Division. The game synthesizes a reduced melody and bass line from the public-domain score.
