# URR on school computers

One Cloudflare Worker hosts the game and its room relay at the same address.
Players need a browser, working WebGL, and access to that address; they do not need accounts or installs.

## First deployment

Create a Cloudflare account on the Free plan. From the repository root:

```bash
npm ci
npm --prefix relay ci
npm --prefix relay exec -- wrangler login
npm run deploy
```

The login command opens Cloudflare in your browser. The deploy command builds the game,
installs the locked relay tools, and publishes both the game and relay. Do not enable a paid plan.
Wrangler prints the real HTTPS address; share that address with `/?gfx=low` appended.
Free usage limits apply; monitor requests and Durable Object duration in Cloudflare's dashboard.

Players open the link, choose Multiplayer > Online / Lab Room, and host or join using the
four-character code. The host starts after at least one friend joins and all guests mark Ready.
The host must keep the game tab open. Rooms support 2-4 players, with no AI by default.

## Verify locally or after deployment

```bash
npm run build
npm --prefix relay run dev -- --local --port 8787
```

In another terminal, run `npm run test:mp`. This checks the actual Worker and game assets,
four-player rooms, missing/full rooms, race messages, rematch, room isolation and departures.
For a deployed site, run `npm run test:mp -- https://YOUR-WORKER.workers.dev`.

For a browser playtest, open `http://localhost:8787/?gfx=low&mute` in separate browser windows.
Check driving, guest reset, results, return to lobby, and a second race. Finally test on two,
then four actual school computers; local testing cannot verify school access or hardware performance.

## Connection problems

The connection indicator checks a real WebSocket ping. Retry if it fails. If the school blocks
the site or WebSockets, ask school IT to allow the address. Hosting does not bypass school filters.
An approved custom domain can be attached to the same Worker without changing the game.

Existing separate relays remain supported through Advanced connection settings, saved
Settings, or `?relay=wss://YOUR-RELAY`. URL overrides take priority, followed by saved settings,
the localhost development default, a configured public default, then the game address itself.
The optional Node development relay still runs with `node scripts/mp-relay.mjs`.
