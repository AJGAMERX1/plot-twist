# Optional Cloudflare relay

The game works on a static site with public STUN and PeerJS signaling by default. Some school, office and mobile networks block direct connections. Players on these networks can use a Cloudflare TURN relay. The browsers still exchange the same encrypted WebRTC traffic and the host still runs the match. The Worker only issues temporary relay credentials.

## Set up your Worker

1. Open **Realtime → TURN Server** in the Cloudflare dashboard and create a TURN key. Save its ID and secret securely. Follow [Cloudflare’s credential guide](https://developers.cloudflare.com/realtime/turn/generate-credentials/) for details.
2. Edit `relay/wrangler.jsonc`. Change `ALLOWED_ORIGINS` to your site's exact origin, for example `https://octocat.github.io`. Omit any repository path and trailing slash. Separate multiple origins with commas. For the optional smoke test below, include `http://127.0.0.1:5376` temporarily.
3. In the project folder, run the following commands. Wrangler prompts for the ID, then the **TURN key secret**. Never put either value in a Vite variable, source file, game screen or invitation.

```sh
cd relay
npx wrangler login
npx wrangler deploy
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_API_TOKEN
```

4. Copy the public deployment URL and append `/turn-credentials`. In **Multiplayer → Connection settings**, enter that URL on each browser that should have relay access. To enable it by default, set the public build variable `VITE_TURN_WORKER_URL` to this URL when building the game. Rebuild and redeploy the static site. A player can clear the field to try a direct connection.

When enabled, host and guest each POST to the Worker on entering a room. It requests two-hour credentials from Cloudflare. The browser can still select a direct connection. No relay password is stored in browser storage. For unusually long sessions, start a fresh room before credentials expire. Network or credential errors appear in the multiplayer panel. If a network blocks PeerJS signaling, TURN alone cannot fix it.

## Check a real relay

Install Playwright locally in the game folder for the optional test. With a real Worker URL in `TURN_WORKER_URL`, the script forces both browsers to use TURN and verifies matching shots, bot handoff and reconnect. This may incur relay usage. Omit the variable for the ordinary direct test.

```sh
npm install --no-save playwright
npx playwright install chromium
TURN_WORKER_URL=https://your-worker.workers.dev/turn-credentials node scripts/check-rtc.mjs
```

## Usage limits

The Worker permits exact origins and asks Cloudflare's [rate limiter](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) for up to 24 requests per minute per connecting IP at each location. Those limits are approximate. Origin checks do not authenticate players. Scripts outside a browser can forge the header. Keep the access list narrow, review [TURN usage and pricing](https://developers.cloudflare.com/realtime/turn/), and add authentication before issuing credentials for a private or high-traffic deployment. Rotate or revoke the TURN key if it leaks.
