# Hosting the game on Cloudflare

The existing `hk-taiwan-mahjong` Worker serves the game and `POST /api/room` on `game.martin0wong.com`. The old `workers.dev` URL and preview URLs are disabled.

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

## Production

The Worker serves [public/](../public/) directly. The dashboard manages the [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) `game.martin0wong.com`. To check routing, look for `X-Game-Host: cloudflare` on the homepage and on `GET /api/room`. The homepage should return 200 and the API should return 405 with `Allow: POST`.

Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as Worker runtime secrets for the same [Upstash database](https://upstash.com/docs/redis/features/restapi). The token needs write access. Production rooms use `room:` keys and expire six hours after their last successful write. Switching databases would make active rooms unavailable.

To roll back a code change, revert it in a pull request against `main`. After review and merge, Workers Builds redeploys the game. Keep the custom domain and database settings in place.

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
