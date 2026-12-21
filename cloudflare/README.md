# Cloudflare staging

This Worker runs the same game and room commands as Vercel. The staging build copies the public assets, marks the browser tab `[Staging]`, asks crawlers to skip the site and omits Vercel Speed Insights. It only targets a `workers.dev` hostname.

| | Live game | Staging |
| --- | --- | --- |
| Host | Vercel, existing game domain | `hk-taiwan-mahjong-staging.<subdomain>.workers.dev` |
| Room handler | `api/room.js` | `cloudflare/worker.js` |
| Upstash key | `room:ABC234` | `staging:room:ABC234` |

Keep the Vercel integration connected. Both sites use the **same database**, share quotas and retain rooms for six hours after the latest successful write. Each host needs a fresh game and invite link. The prefix prevents accidental room collisions. The writable credential can still access the whole database, so restrict deployments to trusted code.

## First deployment

1. In [Workers & Pages](https://dash.cloudflare.com/), create a Hello World Worker named `hk-taiwan-mahjong-staging`. Choose a `workers.dev` subdomain if prompted. Leave the live domain, DNS and Vercel project alone.
2. The staging address is public by default. For a private playtest, open **Settings → Domains & Routes** and [enable Cloudflare Access](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) for the Worker. Allow the testers’ email addresses.
3. Open the existing Redis integration through Vercel or [Upstash](https://upstash.com/docs/redis/features/restapi). Under the Worker’s **Settings → Variables and Secrets**, add the two **Secret** entries below and deploy the change. Use the writable REST token. Keep both values out of Git, browser code and build variables.

   | Worker runtime secret | Existing value |
   | --- | --- |
   | `UPSTASH_REDIS_REST_URL` | HTTPS REST URL, sometimes named `KV_REST_API_URL` |
   | `UPSTASH_REDIS_REST_TOKEN` | REST token, sometimes named `KV_REST_API_TOKEN` |

4. Under **Settings → Builds → Connect**, [link the GitHub repository](https://developers.cloudflare.com/workers/ci-cd/builds/). Use these settings for this Worker.

   | Setting | Value |
   | --- | --- |
   | Repository | `martin0wong/hk-taiwan-mahjong` |
   | Production branch | `cloudflare-workers-staging` during the pilot |
   | Root directory | `cloudflare` |
   | Build command | `npm test` |
   | Deploy command | `npm run deploy` |
   | Preview builds | Off |
   | Build watch paths | All, including changes in `lib/` and `public/` |

   The [production branch setting](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) controls this staging Worker alone. After merge, change it to `main` if staging should track reviewed commits. Keep previews off so unreviewed branches never deploy with the shared database credentials.
5. Run a build for the selected commit. Subsequent pushes on the selected branch trigger automatic builds. The build runs the local `cf` CLI with the Wrangler bundler, then exercises the output in workerd against a simulated Redis service. The deploy command uploads that tested output. The CLI dependencies live in this directory only.

If a fresh Hello World Worker reports a configuration conflict, compare the deployment log with [cloudflare.config.ts](cloudflare.config.ts). Confirm the target is the staging Worker, the changes are expected, the two secrets remain in place and there is no traffic split to preserve. For that initial import only, use `npm run deploy -- --force` as the deploy command. Immediately restore `npm run deploy` after it succeeds. [Cloudflare’s force option](https://developers.cloudflare.com/cf/projects/) replaces the remote configuration and any active traffic split.

## Check a deployment

For a public staging URL, run the optional live check from the repository root. Replace the placeholder with the Worker subdomain. The check requires a staging homepage and API before making writes. It creates one room, joins three guests, starts a hand, discards, restores each seat and leaves. It uses real staging quota. For an Access-protected Worker, use the browser check below.

```sh
node cloudflare/smoke.mjs https://hk-taiwan-mahjong-staging.<subdomain>.workers.dev
```

Open the Worker URL and verify the staging title. Create a room, join from another device, fill the other seats with bots and start. Discard, refresh the same tab and confirm the seat and discard survive. Verify that staging writes use only the `staging:room:` prefix. Never clear the shared database to reset a test.

For a failed request, note its UTC time, status and `cf-ray` response header. The `upstash` value in `Server-Timing` measures cumulative Worker-to-Upstash round trips in milliseconds, including retries. Compare it with browser network duration. Inspect **Workers → Observability** for `room_error` events and sampled traces. Share no request bodies, credentials or room links.

| Symptom | Check |
| --- | --- |
| `503 storage_unconfigured` | Confirm both runtime secret names and the HTTPS URL. The Worker never falls back to local memory. |
| `503 busy` | Inspect the logged error type, call count and storage time. Check REST access, latency and shared quotas. |
| Worker resource error | Check CPU time and the [plan limits](https://developers.cloudflare.com/workers/platform/limits/) before expanding the playtest. |

To stop staging, disable its automatic builds and restrict or disable the Worker URL. Keep the database and Vercel integration in place. Production cutover is a separate decision.

## Local verification

From the repository root with Node.js 26, run the following. No Cloudflare login, live Upstash connection or global CLI is needed.

```sh
npm test
npm --prefix cloudflare ci
npm --prefix cloudflare test
npm --prefix cloudflare run deploy -- --dry-run
```

For an interactive local Worker, run `npm --prefix cloudflare run dev`. The homepage works without secrets. Real room operations require the two runtime values in an ignored `cloudflare/.dev.vars` file, one `NAME=value` per line. This mode uses the same staging keys and quotas as the deployed Worker when given the same credentials. The build tests intercept outbound traffic. The optional live check runs separately.
