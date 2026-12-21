# Jaraqeh Cloudflare Worker (`jaraqeh-api`)

Secure proxy for APInex (`https://api.apinex.bond/v1/chat/completions`) with:
- Ordered 7-model free failover chain
- `4500ms` per-model `AbortController` timeout
- Browser-compatible WAF headers (`User-Agent`, `Accept`)
- Strict CORS allowlist for `https://dictator-d.github.io` and localhost dev
- `GET /health` and `POST /api/chat`

## Quick Deploy & Secret Setup

Never place `APINEX_API_KEY` in `wrangler.toml`, source code, or git commits.

```bash
cd worker
npm install
npx wrangler login
npx wrangler deploy
npx wrangler secret put APINEX_API_KEY
```

Then set your deployed `https://jaraqeh-api.<your-subdomain>.workers.dev` URL inside the frontend build env (`VITE_JARAQEH_API_URL`) or paste it into the app's Worker endpoint setting.
