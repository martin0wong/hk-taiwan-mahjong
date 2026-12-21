import { bindings, defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    // Match the existing Worker connected to this repository in Workers Builds.
    name: 'hk-taiwan-mahjong',
    entrypoint: './worker.js',
    compatibilityDate: '2026-12-16',
    compatibilityFlags: ['nodejs_compat'],
    // The custom domain is managed in the dashboard.
    workersDev: false,
    previewUrls: false,
    assets: { runWorkerFirst: ['/api/*'] },
    env: {
      UPSTASH_REDIS_REST_URL: bindings.secret(),
      UPSTASH_REDIS_REST_TOKEN: bindings.secret(),
    },
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true, headSamplingRate: 0.05 },
    },
  },
})
