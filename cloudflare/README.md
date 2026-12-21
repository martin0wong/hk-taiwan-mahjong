# Hosting the game on Cloudflare

The existing Worker keeps its original service name `hk-taiwan-mahjong-staging` to preserve its build connection and encrypted secrets. It serves the game and `POST /api/room` on `game.martin0wong.com`. The old `workers.dev` URL and preview URLs are disabled.

## How changes ship

[GitHub Actions](../.github/workflows/check.yml) checks branch pushes and PRs. It runs the game tests, builds the Worker, exercises the bundle in workerd with simulated Redis, and checks the deployment package without uploading it. No Cloudflare secrets or local builds are required for these checks. Branches get a check result without a public preview.

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) independently tests and deploys the bundle on pushes to the configured production branch. To enforce a successful GitHub check before merge, mark the check as required in the repository rules.

| Setting | Value |
| --- | --- |
| Repository | `martin0wong/hk-taiwan-mahjong` |
| [Production branch](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) | `main` |
| Root directory | `cloudflare` |
| Build command | `npm test` |
| Deploy command | `npm run deploy` |
| Preview builds | Off |
| Watch paths | All, including `lib/` and `public/` |

## First cutover

1. Merge the hosting PR. In **Settings → Builds → Branch control**, select `main` and leave previews off. Keep the commands above. Confirm the active Worker version contains the merged code. If needed, trigger a build for `main`.
2. Retain the existing runtime secrets `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. These are the writable [Upstash REST connection](https://upstash.com/docs/redis/features/restapi). The Worker uses the same `room:` keys, atomic writes and six-hour expiry as the previous host. Old `staging:room:` entries expire separately.
3. Save the current game DNS record and proxy setting for rollback. In **Settings → Domains & Routes → Add → Custom Domain**, attach only `game.martin0wong.com`. If the game hostname has a conflicting CNAME, remove only that record immediately before adding the custom domain. [Cloudflare manages the new record and certificate](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Leave all other hostnames unchanged.
4. Verify HTTPS and the `X-Game-Host: cloudflare` response header on both the homepage and `GET /api/room`. The API responds to GET with 405 and `Allow: POST`. Keeping the same hostname preserves same-tab seat tokens.
5. Once the site is serving from Cloudflare, disconnect Vercel Git deployments for the game if you want to stop duplicate builds. **Keep the Vercel-provisioned Upstash integration active.** [Removing a native integration can delete its data](https://vercel.com/docs/integrations/install-an-integration/product-integration).

For rollback, keep Vercel’s game domain configured, detach the Worker custom domain and restore the saved game DNS record and proxy setting. Never clear the shared database.

## Diagnostics and local development

Compare the browser network duration with the `upstash` field in `Server-Timing`, measured in milliseconds across all storage calls. For errors, check UTC time, the `cf-ray` header and Worker logs. A 503 with `storage_unconfigured` indicates missing or invalid runtime settings. For `busy`, check the logged error type, storage time, quotas and access. Keep room links, hands and tokens private.

From the repository root with Node.js 26, optional local checks require no Cloudflare login.

```sh
npm test
npm --prefix cloudflare ci
npm --prefix cloudflare test
npm --prefix cloudflare run deploy -- --dry-run
```

Use `npm start` for a local game with in-memory rooms. For the Worker runtime, run `npm --prefix cloudflare run dev` on localhost. Interactive Worker room access requires the two secrets in an ignored `cloudflare/.dev.vars` file as `NAME=value` lines. Local Worker rooms use `dev:room:` keys and consume quota on the configured database.
