# Agent notes

## Deploying the web app

Deploy **every** change to production once it is made and verified — the
user does not want to be asked each time.

```powershell
# run from the repo root, not web/
npx --yes vercel@latest deploy --prod --yes
```

The Vercel CLI is already authenticated on this machine (project `wordtap`).
Production aliases: **https://wordtap.tech** (canonical, custom domain) and
https://wordtap.vercel.app (kept working so older extension builds do not
break). `www.wordtap.tech` 308-redirects to the apex. Two things matter:

1. The project's **Root Directory is `web`**, so the CLI must run from the
   repo root; deploying from `web/` fails with `Root Directory "web" does not
   exist`.
2. The repo root is not linked. Create `.vercel/project.json` with the same
   `projectId` / `orgId` as `web/.vercel/project.json` (avoid `vercel link`,
   which also drops a `.env.local` and edits `.gitignore`), plus a temporary
   `.vercelignore` that keeps the upload to the web app and its extension download source:

   ```
   *
   !web
   !web/**
   !extension
   !extension/**
   extension/node_modules
   web/node_modules
   web/.next
   web/test-results
   web/.vercel
   ```

   Delete both after the deploy so the repo stays clean.

## Before deploying

From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
The build regenerates the extension ZIP from `../extension`; Vercel must include
source files outside the configured `web` root. Do not commit the generated ZIP.

From the repo root: `node --test desktop-player/*.test.js tests/*.test.mjs` and
`cd translation-service && python -m unittest discover -s tests -v`.

Gotcha: a plain `vercel deploy` uploads more than 100 MB and fails — always pass
`--archive=tgz`.

## Runtime pieces worth knowing

- **Rate limiting** — `src/lib/api-guard.ts`. Three layers: a per-instance
  memory guard, then `guardApiRequestShared`, which uses Upstash Redis when
  `UPSTASH_REDIS_REST_URL`/`_TOKEN` (or `KV_REST_API_*`) are set, otherwise the
  Postgres RPC `bump_rate_limit` (`public.rate_limit_counters`, migration 024).
  The Postgres path needs `SUPABASE_SERVICE_ROLE_KEY`; without any store it
  degrades to per-instance only.
- **Scheduled cleanup** — `web/vercel.json` runs `/api/cron/purge-analytics`
  daily at 04:00 UTC, which calls `purge_old_analytics(90)` with the service
  role. It authenticates with `CRON_SECRET` (set in Vercel production).
- **Client word cache** — `src/lib/words-cache.ts` shares one in-flight/30 s
  `fetchWords()` across client navigations. It is browser-only on purpose:
  server-rendered pages share module scope between users.
