# Ultra Radical Racing — Multi-PC Relay (Cloudflare Workers)

Stateless room forwarder using Cloudflare Workers + Durable Objects over standard HTTPS WebSockets (`wss://` on port 443), designed to traverse school firewalls cleanly.

## Deploy ($0 Free Tier)

```bash
cd relay
npm install
npx wrangler login
npx wrangler deploy
```

Wrangler prints your worker URL, e.g. `https://urr-mp-relay.<your-subdomain>.workers.dev`.
Replace `https://` with `wss://` and either:
- Set it in **Settings → Gameplay → Multiplayer Relay URL**, or
- Open the game with `?relay=wss://urr-mp-relay.<your-subdomain>.workers.dev`.

If your school filter blocks `*.workers.dev`, bind any custom domain in Cloudflare Dashboard → Workers → Triggers or deploy an alternative Node host running `node scripts/mp-relay.mjs`.
